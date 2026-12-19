import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdapters } from '../adapters.mjs';
import { samples } from '../samples.mjs';
import { createSessions } from '../sessions.mjs';
import { labStore } from '../store.mjs';

function setup(t, configure) {
  const roomStore = labStore();
  const adapters = createAdapters({ roomStore, now: () => 1000 });
  t.after(adapters.close);
  configure?.(adapters);
  return createSessions(adapters, roomStore);
}

const [, store] = samples;

test('load, switch personas, confirm and replay on a different engine', async (t) => {
  const run = setup(t);
  const { snapshot, actorId, events } = await run('hono', 'load', {
    archive: store,
  });
  const { threadId, version } = snapshot;
  assert.equal(actorId, 'sam');
  assert.equal(events.at(-1).recipientId, 'sam');
  const alice = await run('hono', 'view', { threadId, actorId: 'alice' });
  assert.ok(alice.events.every((e) => !e.recipientId));
  await assert.rejects(run('fastify', 'view', { threadId, actorId }), {
    status: 404,
  });

  const { archive } = await run('hono', 'act', {
    threadId,
    actorId,
    expectedVersion: version,
    command: { type: 'reconfirm', messageIds: ['2'], expectedVersion: 99 },
  });
  assert.deepEqual(archive.actions.at(-1), {
    actorId,
    command: { type: 'reconfirm', messageIds: ['2'] },
  });
  const copy = await run('fastify', 'load', { archive, actorId: 'alice' });
  assert.notEqual(copy.snapshot.threadId, threadId);
  assert.equal(copy.actorId, 'alice');
  const [question, reply] = copy.snapshot.messages;
  assert.equal(question.revisions[0].text, store.actions[0].command.text);
  assert.equal(reply.reconfirmation.edits[0].editedAt, question.editedAt);
});

test('rejects invalid archives, personas and actions without changing the thread', async (t) => {
  const run = setup(t);
  const invalid = { status: 400 };
  await assert.rejects(run('hono', 'load', { archive: 'bad' }), invalid);
  await assert.rejects(
    run('hono', 'load', { archive: store, actorId: 'other' }),
    invalid
  );
  const { snapshot, actorId } = await run('hono', 'load', { archive: store });
  const request = {
    threadId: snapshot.threadId,
    actorId,
    expectedVersion: snapshot.version,
  };
  await assert.rejects(
    run('hono', 'view', { ...request, actorId: 'other' }),
    invalid
  );
  await assert.rejects(
    run('hono', 'act', {
      ...request,
      command: { type: 'edit', messageId: '1', text: 'No' },
    }),
    invalid
  );
  await assert.rejects(run('hono', 'act', { ...request, expectedVersion: 0 }), {
    status: 409,
  });
  assert.deepEqual((await run('hono', 'view', request)).snapshot, snapshot);
});

test('concurrent actions only append the winning command', async (t) => {
  const run = setup(t);
  const { snapshot, actorId } = await run('fastify', 'load', {
    archive: samples[3],
  });
  assert.equal(actorId, 'kim');
  const { threadId, version } = snapshot;
  const results = await Promise.allSettled(
    ['A', 'B'].map((text) =>
      run('fastify', 'act', {
        threadId,
        actorId,
        expectedVersion: version,
        command: { type: 'send', text },
      })
    )
  );
  assert.equal(results.find((r) => r.status === 'rejected').reason.status, 409);
  const current = await run('fastify', 'view', { threadId, actorId });
  assert.equal(current.snapshot.version, version + 1);
  assert.equal(
    current.archive.actions.at(-1).command.text,
    current.snapshot.messages.at(-1).text
  );
});

test('empty conversations also expire within the per-engine session limit', async (t) => {
  const run = setup(t);
  const archive = {
    ...store,
    participants: store.participants.slice(0, 1),
    actions: [],
  };
  const { actorId, snapshot } = await run('hono', 'load', { archive });
  assert.equal(actorId, 'alice');
  for (let i = 0; i < 100; i++) await run('hono', 'load', { archive });
  await assert.rejects(
    run('hono', 'view', { threadId: snapshot.threadId, actorId }),
    { status: 404 }
  );
});

function reference({ actorId, snapshot }) {
  return {
    actorId,
    threadId: snapshot.threadId,
    expectedVersion: snapshot.version,
  };
}

test('sharing preserves history and actor-scoped events while the source stays private', async (t) => {
  const run = setup(t);
  const original = await run('hono', 'load', { archive: samples[3] });
  const source = reference(original);
  assert.throws(() => run.roomVersion(source.threadId), { status: 404 });
  await assert.rejects(
    run('hono', 'share', { ...source, expectedVersion: 0 }),
    { status: 409 }
  );
  const room = await run('hono', 'share', source);
  const { threadId } = room.snapshot;
  assert.match(threadId, /^room-[a-f0-9-]{36}$/);
  assert.deepEqual(room.snapshot, { ...original.snapshot, threadId });
  assert.deepEqual(
    room.events,
    original.events.map((e) => ({ ...e, threadId }))
  );
  assert.equal(run.roomVersion(threadId), original.snapshot.version);
  const joined = await run('fastify', 'view', { threadId });
  assert.deepEqual(joined, { ...room, engine: 'fastify' });
  assert.deepEqual(await run('fastify', 'share', reference(joined)), joined);
  const author = await run('hono', 'view', { threadId, actorId: 'jo' });
  assert.ok(author.events.every((e) => !e.recipientId));
  await assert.rejects(run('hono', 'view', { threadId, actorId: 'unknown' }), {
    status: 400,
  });
  await run('fastify', 'act', {
    ...reference(joined),
    command: { type: 'reconfirm', messageIds: ['2'] },
  });
  assert.equal(run.roomVersion(threadId), room.snapshot.version + 1);
  assert.deepEqual(await run('hono', 'view', source), original);
});

test('a slow commit response cannot split a room snapshot from its archive', async (t) => {
  const committed = Promise.withResolvers();
  const release = Promise.withResolvers();
  const run = setup(t, ({ fastify }) => {
    const execute = fastify.execute;
    fastify.execute = async (...args) => {
      const snapshot = await execute(...args);
      committed.resolve();
      await release.promise;
      return snapshot;
    };
  });
  const source = await run('hono', 'load', { archive: store });
  const room = await run('hono', 'share', reference(source));
  const request = reference(room);
  const writing = run('fastify', 'act', {
    ...request,
    command: { type: 'send', text: 'first' },
  });
  await committed.promise;
  const stale = assert.rejects(
    run('hono', 'act', {
      ...request,
      command: { type: 'send', text: 'second' },
    }),
    { status: 409 }
  );
  const reading = run('hono', 'view', request);
  // Other threads remain usable while this room is waiting on the adapter.
  await run('hono', 'view', reference(source));
  release.resolve();
  const [written, viewed] = await Promise.all([writing, reading, stale]);
  assert.deepEqual(viewed, { ...written, engine: 'hono' });
  assert.equal(viewed.archive.actions.at(-1).command.text, 'first');
  assert.equal(run.roomVersion(request.threadId), request.expectedVersion + 1);
});

test('empty rooms have version zero and expire independently of private loads', async (t) => {
  const run = setup(t);
  const load = () =>
    run('hono', 'load', { archive: { ...store, actions: [] } });
  const room = await run('hono', 'share', reference(await load()));
  const { threadId } = room.snapshot;
  for (let i = 0; i < 100; i++) await load();
  assert.equal(run.roomVersion(threadId), 0);
  for (let i = 0; i < 100; i++)
    await run('hono', 'share', reference(await load()));
  assert.throws(() => run.roomVersion(threadId), { status: 404 });
  await assert.rejects(run('fastify', 'view', { threadId }), { status: 404 });
});
