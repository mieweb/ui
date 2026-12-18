import { randomUUID } from 'node:crypto';
import { parseArchive } from './archive.mjs';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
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

export function createSessions(backends) {
  const sessions = new Map(
    ['hono', 'fastify', 'meteor'].map((name) => [name, new Map()])
  );
  return async (engine, operation, body) => {
    const threads = sessions.get(engine);
    if (!threads || !backends[engine]) fail(404, 'Unknown lab engine.');
    if (
      !['load', 'view', 'act'].includes(operation) ||
      !body ||
      Object.getPrototypeOf(body) !== Object.prototype
    ) {
      fail(400, 'Invalid lab request.');
    }
    const backend = backends[engine];
    const loading = operation === 'load';
    const threadId = loading ? randomUUID() : body.threadId;
    if (typeof threadId !== 'string' || !threadId)
      fail(400, 'A thread ID is required.');
    const saved = threads.get(threadId);
    let archive = loading ? validate(body.archive) : saved;
    if (!archive) fail(404, 'Thread expired. Load the conversation again.');
    const actorId =
      loading && body.actorId === undefined
        ? defaultActor(archive.participants)
        : body.actorId;
    if (!archive.participants.some(({ id }) => id === actorId)) {
      fail(400, 'Choose a participant in this conversation.');
    }

    if (operation === 'act') {
      const { expectedVersion, command } = body;
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0)
        fail(400, 'Invalid thread version.');
      if (expectedVersion !== saved.actions.length)
        fail(409, 'Thread changed. Review the latest version.');
      archive = validate({
        ...saved,
        actions: [...saved.actions, { actorId, command }],
      });
    }

    // Replay only the new actions. The backend checks each version atomically,
    // so two callers acting on the same version cannot both update the archive.
    let snapshot;
    for (let i = saved?.actions.length ?? 0; i < archive.actions.length; i++) {
      const action = archive.actions[i];
      snapshot = await backend.execute(action.actorId, threadId, {
        ...action.command,
        expectedVersion: i,
      });
    }
    snapshot ??= await backend.getThread(actorId, threadId);
    if (snapshot.version === 0 && archive.actions.length)
      fail(404, 'Thread expired. Load the conversation again.');
    if (snapshot.version !== archive.actions.length)
      fail(409, 'Thread changed. Review the latest version.');

    if (operation !== 'view') {
      threads.delete(threadId);
      threads.set(threadId, archive);
      if (threads.size > 100) threads.delete(threads.keys().next().value);
    }
    // A second writer may commit between reading the snapshot and its events.
    const events = await backend.eventsSince(actorId, threadId, 0);
    return {
      engine,
      archive: globalThis.structuredClone(archive),
      snapshot,
      actorId,
      events: events.filter((event) => event.version <= snapshot.version),
    };
  };
}
