import { applyCommand, isId, parseCommand } from './commands.js';
import {
  ChatError,
  type ChatOptions,
  type Command,
  type ChatEvent,
  type Delivery,
  type Snapshot,
  type ThreadRecord,
} from './model.js';

export * from './model.js';
export {
  createMemoryStore,
  createMongoStore,
  type ThreadCollection,
} from './store.js';

type Actor = string | null | undefined;
export interface ChatService {
  getThread(actor: Actor, threadId: string): Promise<Snapshot>;
  execute(actor: Actor, threadId: string, command: unknown): Promise<Snapshot>;
  eventsSince(
    actor: Actor,
    threadId: string,
    after: number
  ): Promise<ChatEvent[]>;
  /** Trusted worker only. Checkpoint the returned version after successful delivery. */
  deliverSince(
    threadId: string,
    after: number,
    delivery: Delivery
  ): Promise<number>;
}

function snapshot({ threadId, version, messages }: Snapshot): Snapshot {
  return { threadId, version, messages: structuredClone(messages) };
}
function conflict(): never {
  throw new ChatError(
    409,
    'Thread changed. Fetch the latest version and review your changes.'
  );
}

function pending(record: ThreadRecord, after: number) {
  if (!Number.isSafeInteger(after) || after < 0 || after > record.version) {
    throw new ChatError(400, 'Invalid event cursor');
  }
  return record.batches.slice(after);
}

export function createSuperChatServer(options: ChatOptions): ChatService {
  const { store, authorize, now = Date.now, pushSubscribers } = options;

  async function read(threadId: string): Promise<ThreadRecord> {
    return (
      (await store.read(threadId)) ?? {
        threadId,
        version: 0,
        messages: [],
        batches: [],
      }
    );
  }

  async function checkAccess(
    actor: Actor,
    threadId: string,
    action: 'read' | Command['type'] = 'read'
  ): Promise<string> {
    if (!isId(threadId)) throw new ChatError(400, 'Invalid thread id');
    if (!isId(actor) || (await authorize(actor, threadId, action)) !== true) {
      throw new ChatError(403, 'Thread access denied');
    }
    return actor;
  }

  // Do not pass untrusted thread IDs to storage before access is checked.
  // Membership can also change while a remote read is in progress.
  async function readFor(actor: Actor, threadId: string) {
    const actorId = await checkAccess(actor, threadId);
    const current = await read(threadId);
    await checkAccess(actorId, threadId);
    return current;
  }

  return {
    async getThread(actor, threadId) {
      return snapshot(await readFor(actor, threadId));
    },

    async execute(actor, threadId, input) {
      const actorId = await checkAccess(actor, threadId);
      const command = parseCommand(input);
      await checkAccess(actorId, threadId, command.type);
      const current = await read(threadId);
      await checkAccess(actorId, threadId);
      if (current.version !== command.expectedVersion) conflict();

      // Keep the UI's time-based history strictly ordered even in one clock tick.
      const version = current.version + 1;
      const timestamp = Math.max(
        now(),
        (current.batches.at(-1)?.timestamp ?? -1) + 1
      );
      const next = { ...snapshot(current), version };
      const batch = applyCommand(next, actorId, command, timestamp);
      if (!batch) return snapshot(current);

      if (command.type === 'edit' && pushSubscribers) {
        for (const recipientId of new Set(await pushSubscribers(threadId))) {
          if (!isId(recipientId)) continue;
          batch.pushes.push({
            threadId,
            version,
            recipientId,
            messageId: command.messageId,
          });
        }
      }
      await checkAccess(actorId, threadId, command.type);
      // Keep the outbox together with the new state. No delivery before commit.
      const saved = await store.compareAndSwap(current.version, {
        ...next,
        batches: [...current.batches, batch],
      });
      if (!saved) conflict();
      await checkAccess(actorId, threadId);
      return next;
    },

    async eventsSince(actor, threadId, after) {
      const batches = pending(await readFor(actor, threadId), after);
      return batches.flatMap(({ events }) =>
        events.filter(
          (event) => !('recipientId' in event) || event.recipientId === actor
        )
      );
    },

    async deliverSince(threadId, after, delivery) {
      const record = await read(threadId);
      for (const batch of pending(record, after)) {
        for (const event of batch.events) {
          if (
            !('recipientId' in event) ||
            (await authorize(event.recipientId, threadId, 'read')) === true
          ) {
            await delivery.publish(event);
          }
        }
        if (!batch.pushes.length || !pushSubscribers) continue;
        for (const notice of batch.pushes) {
          if (
            (await authorize(notice.recipientId, threadId, 'read')) === true &&
            (await pushSubscribers(threadId)).includes(notice.recipientId)
          ) {
            await delivery.push(notice);
          }
        }
      }
      return record.version;
    },
  };
}
