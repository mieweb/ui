import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdapters } from '../adapters.mjs';
import { samples } from '../samples.mjs';
import { createSessions } from '../sessions.mjs';

function setup(t) {
  const adapters = createAdapters();
  t.after(adapters.close);
  return createSessions(adapters);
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
