import { randomUUID } from 'node:crypto';
import { createSuperChatServer } from '@mieweb/superchat-server';
import { parseArchive } from './archive.mjs';
import { threadLimit } from './store.mjs';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function expired() {
  fail(404, 'Thread expired. Load the conversation again.');
}

function conflict() {
  fail(409, 'Thread changed. Review the latest version.');
}

function validate(input) {
  try {
    return parseArchive(input);
  } catch (error) {
    // The archive validator supplies plain, input-independent messages.
    fail(400, error.message);
  }
}

function defaultActor(people) {
  return (people.find(({ id }) => id === 'sam') ?? people[1] ?? people[0]).id;
}

// Each action produces a public event. A single edit can also emit a
// confirmation and private notices with the same version and timestamp.
async function roomWriter(backend, store, sourceId, actorId, archive) {
  const events = await backend.eventsSince(actorId, sourceId, 0);
  const clock = new Map(
    events
      .filter((e) => !e.recipientId)
      .map((e) => [e.version, Date.parse(e.time)])
  );
  if (clock.size !== archive.actions.length) expired();
  let version = 0;
  return createSuperChatServer({
    store,
    authorize: () => true,
    now: () => clock.get(++version),
  });
}

export function createSessions(backends, roomStore, databases) {
  const sessions =
    databases?.sessions ??
    new Map(['hono', 'fastify', 'meteor'].map((name) => [name, new Map()]));
  const rooms = sessions.get('rooms') ?? new Map();
  const pending = new Map();

  async function run(engine, operation, body) {
    if (!sessions.has(engine) || !backends[engine])
      fail(404, 'Unknown lab engine.');
    if (
      !['load', 'view', 'act', 'share'].includes(operation) ||
      !body ||
      Object.getPrototypeOf(body) !== Object.prototype
    ) {
      fail(400, 'Invalid lab request.');
    }
    const threadId = operation === 'load' ? randomUUID() : body.threadId;
    if (typeof threadId !== 'string' || !threadId)
      fail(400, 'A thread ID is required.');

    // A fast adapter could otherwise observe the slower adapter's committed
    // snapshot before it has saved the matching archive. Other rooms run freely.
    const next = () => handle(engine, operation, body, threadId);
    const previous = pending.get(threadId);
    const current = previous ? previous.then(next, next) : next();
    pending.set(threadId, current);
    try {
      return await current;
    } finally {
      if (pending.get(threadId) === current) pending.delete(threadId);
    }
  }

  async function handle(engine, operation, body, threadId) {
    const backend = backends[engine];
    const loading = operation === 'load';
    const shared = threadId.startsWith('room-');
    let threads = shared ? rooms : sessions.get(engine);
    if (!loading && threads.has(threadId))
      await databases?.ready(threadId, engine);
    const saved = threads.get(threadId);
    let archive = loading ? validate(body.archive) : saved;
    if (!archive) expired();
    const actorId =
      (loading || (shared && operation === 'view')) &&
      body.actorId === undefined
        ? defaultActor(archive.participants)
        : body.actorId;
    if (!archive.participants.some(({ id }) => id === actorId)) {
      fail(400, 'Choose a participant in this conversation.');
    }

    if (operation === 'act' || operation === 'share') {
      const { expectedVersion } = body;
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0)
        fail(400, 'Invalid thread version.');
      if (expectedVersion !== saved.actions.length) conflict();
    }
    if (operation === 'act') {
      archive = validate({
        ...saved,
        actions: [...saved.actions, { actorId, command: body.command }],
      });
    }
    const promote = operation === 'share' && !shared;
    let writer = backend;
    if (promote) {
      const target = databases?.stores[engine] ?? roomStore;
      if (!target) fail(404, 'Sharing is unavailable.');
      writer = await roomWriter(backend, target, threadId, actorId, archive);
      threadId = 'room-' + randomUUID();
      threads = rooms;
    }

    const writing = loading || promote || operation === 'act';
    if (writing) databases?.prepare(threadId, engine, archive);
    let snapshot;
    try {
      const start = loading || promote ? 0 : saved.actions.length;
      for (let i = start; i < archive.actions.length; i++) {
        const action = archive.actions[i];
        snapshot = await writer.execute(action.actorId, threadId, {
          ...action.command,
          expectedVersion: i,
        });
      }
      snapshot ??= await backend.getThread(actorId, threadId);
      if (shared && !rooms.has(threadId)) expired();
      if (snapshot.version === 0 && archive.actions.length) {
        if (databases) throw new Error('Stored thread is unavailable.');
        threads.delete(threadId);
        expired();
      }
      if (snapshot.version !== archive.actions.length) conflict();

      if (writing && databases) {
        await databases.commit(threadId, engine, archive);
      } else if (writing) {
        threads.delete(threadId);
        threads.set(threadId, archive);
        if (threads.size > threadLimit)
          threads.delete(threads.keys().next().value);
      }
    } catch (error) {
      // A lost response may still have committed the action in the selected database.
      if (writing) await databases?.failed(threadId);
      throw error;
    }
    const events = await backend.eventsSince(actorId, threadId, 0);
    return {
      engine,
      archive: globalThis.structuredClone(archive),
      snapshot,
      actorId,
      events: events.filter((event) => event.version <= snapshot.version),
    };
  }

  run.roomVersion = (id) => rooms.get(id)?.actions.length ?? expired();
  return run;
}
