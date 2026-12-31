import { ChatError, type ChatService } from './index.js';

interface Invocation {
  userId: string | null;
}

interface Publication extends Invocation {
  added(collection: string, id: string, fields: Record<string, unknown>): void;
  changed(
    collection: string,
    id: string,
    fields: Record<string, unknown>
  ): void;
  ready(): void;
  onStop(stop: () => void): void;
  error(error: Error): void;
}

/** The server-side subset of Meteor 3 used by the adapter. */
export interface MeteorServer {
  Error: new (code: number, reason: string) => Error;
  methods(handlers: {
    'superchat.getThread'(
      this: Invocation,
      threadId: string
    ): ReturnType<ChatService['getThread']>;
    'superchat.execute'(
      this: Invocation,
      threadId: string,
      command: unknown
    ): ReturnType<ChatService['execute']>;
    'superchat.eventsSince'(
      this: Invocation,
      threadId: string,
      after: number
    ): ReturnType<ChatService['eventsSince']>;
  }): void;
  publish(
    name: string,
    handler: (this: Publication, threadId: string) => Promise<void>
  ): void;
}

export interface SuperChatMeteorOptions {
  /**
   * Watch external commits and access changes for an authorized thread.
   * Register synchronously and return a function that detaches the listener.
   * Notifications carry no data. Every refresh checks the subscriber's access.
   */
  subscribe?: (threadId: string, invalidate: () => void) => () => void;
}

/**
 * Call once on the server with Meteor from `meteor/meteor`. Clients call
 * `superchat.getThread(threadId)`, `superchat.execute(threadId, command)` and
 * `superchat.eventsSince(threadId, after)`. Identity comes from DDP's userId.
 *
 * Subscribe to `superchat.thread` with a thread ID to receive a snapshot in
 * `superchat_threads`, keyed by that ID. Writes through these methods refresh
 * local subscribers. Supply `subscribe` for other writers, multiple processes
 * or permission changes. An authorization failure ends the subscription.
 */
export function registerSuperChat(
  Meteor: MeteorServer,
  chat: ChatService,
  { subscribe }: SuperChatMeteorOptions = {}
): void {
  const listeners = new Map<string, Set<() => void>>();
  const clientError = (error: unknown) =>
    error instanceof ChatError
      ? new Meteor.Error(error.status, error.message)
      : new Meteor.Error(500, 'Internal server error');

  async function call<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      throw clientError(error);
    }
  }

  Meteor.methods({
    'superchat.getThread'(threadId) {
      return call(() => chat.getThread(this.userId, threadId));
    },
    async 'superchat.execute'(threadId, command) {
      const snapshot = await call(() =>
        chat.execute(this.userId, threadId, command)
      );
      for (const invalidate of listeners.get(threadId) ?? []) invalidate();
      return snapshot;
    },
    'superchat.eventsSince'(threadId, after) {
      return call(() => chat.eventsSince(this.userId, threadId, after));
    },
  });

  Meteor.publish('superchat.thread', async function (threadId) {
    const watchers = listeners.get(threadId) ?? new Set<() => void>();
    let unsubscribe: (() => void) | undefined;
    let version: number | undefined;
    let stopped = false;
    let reading = false;
    let dirty = false;

    const stop = () => {
      if (stopped) return;
      stopped = true;
      watchers.delete(refresh);
      if (!watchers.size) listeners.delete(threadId);
      unsubscribe?.();
    };

    const refresh = async () => {
      if (stopped) return;
      dirty = true;
      if (reading) return;
      reading = true;
      try {
        // Check access before passing a client-supplied ID to the host watcher.
        // Read again after registration to cover changes during setup.
        if (subscribe && version === undefined) {
          await chat.getThread(this.userId, threadId);
          if (stopped) return;
          unsubscribe = subscribe(threadId, refresh);
          if (stopped) return unsubscribe();
        }
        while (!stopped && dirty) {
          dirty = false;
          const snapshot = await chat.getThread(this.userId, threadId);
          // A concurrent notification could be a revocation. Discard that read.
          if (stopped || dirty) continue;
          if (version !== undefined && snapshot.version <= version) continue;
          if (version === undefined) {
            this.added('superchat_threads', threadId, { ...snapshot });
            this.ready();
          } else {
            this.changed('superchat_threads', threadId, { ...snapshot });
          }
          version = snapshot.version;
        }
      } catch (error) {
        if (!stopped) {
          this.error(clientError(error));
          stop();
        }
      } finally {
        reading = false;
      }
    };

    watchers.add(refresh);
    listeners.set(threadId, watchers);
    this.onStop(stop);
    await refresh();
  });
}
