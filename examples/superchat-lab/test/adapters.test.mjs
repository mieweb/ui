import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdapters } from '../adapters.mjs';
import { samples } from '../samples.mjs';

test('replaying a Hono conversation on Fastify retains revisions and the earlier confirmation', async (t) => {
  const { hono, fastify, close } = createAdapters();
  t.after(close);
  const { actions } = samples.find(
    (s) => s.title === 'The train changed twice'
  );
  const id = 'train';
  const actor = actions[1].actorId;

  for (const engine of [hono, fastify]) {
    // The second engine must start empty even though the thread ID is identical.
    assert.equal((await engine.getThread(actor, id)).version, 0);
    for (const [expectedVersion, { actorId, command }] of actions.entries()) {
      await engine.execute(actorId, id, { ...command, expectedVersion });
    }
    const {
      messages: [question, reply],
      version,
    } = await engine.getThread(actor, id);
    assert.equal(version, actions.length);
    assert.deepEqual(
      question.revisions.map((r) => r.text),
      [actions[0].command.text, actions[2].command.text]
    );
    assert.equal(question.text, actions[4].command.text);
    assert.deepEqual(reply.reconfirmation.edits, [
      { messageId: question.id, editedAt: question.revisions[1].time },
    ]);
    const events = await engine.eventsSince(actor, id, 4);
    assert.deepEqual(
      events.map((e) => e.type),
      ['message.edited', 'reply.context_invalidated', 'message.sent']
    );
    await assert.rejects(
      engine.execute(actor, id, { ...actions[1].command, expectedVersion: 0 }),
      { status: 409 }
    );
  }
});

test('the lab evicts the oldest written thread after 100 threads', async (t) => {
  const { hono, close } = createAdapters();
  t.after(close);
  for (let i = 0; i <= 100; i++) {
    await hono.execute('sam', String(i), {
      type: 'send',
      text: 'Hi',
      expectedVersion: 0,
    });
  }
  assert.equal((await hono.getThread('sam', '0')).version, 0);
  assert.equal((await hono.getThread('sam', '1')).version, 1);
});
