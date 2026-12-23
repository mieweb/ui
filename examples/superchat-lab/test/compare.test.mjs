import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAdapters } from '../adapters.mjs';
import { compareSessions } from '../compare.mjs';
import { samples } from '../samples.mjs';
import { createSessions } from '../sessions.mjs';

const train = samples.find(
  (sample) => sample.title === 'The train changed twice'
);

function setup(t) {
  let now = 0;
  const adapters = createAdapters({ now: () => (now += 1000) });
  t.after(adapters.close);
  const request = createSessions(adapters);
  return (engine, archive = train) => request(engine, 'load', { archive });
}

test('fresh clocks, thread IDs and object key order preserve the same replay', async (t) => {
  const replay = setup(t);
  const a = await replay('hono');
  const b = await replay('fastify');
  assert.notEqual(a.events[0].time, b.events[0].time);
  b.events = b.events.map((event) =>
    Object.fromEntries(Object.entries(event).reverse())
  );
  assert.equal(compareSessions([a, b]), true);
  for (const change of [
    ({ snapshot }) => snapshot.messages[0].revisions.reverse(),
    ({ snapshot }) =>
      (snapshot.messages[1].reconfirmation.edits[0].editedAt =
        snapshot.messages[0].editedAt),
    ({ events }) => (events[3].replyIds = ['1']),
    ({ events }) => events.reverse(),
  ]) {
    const altered = globalThis.structuredClone(b);
    change(altered);
    assert.equal(compareSessions([a, altered]), false);
  }
});

test('two genuine edits with the same final question can have different histories', async (t) => {
  const replay = setup(t);
  const changed = globalThis.structuredClone(train);
  changed.actions[2].command.text = 'Can you meet the 7:00 train?';
  const a = await replay('hono');
  const b = await replay('fastify', changed);
  assert.equal(a.snapshot.messages[0].text, b.snapshot.messages[0].text);
  assert.equal(compareSessions([a, b]), false);
});

test('identical invalid streams cannot pass by matching each other', async (t) => {
  const session = await setup(t)('hono');
  for (const change of [
    ({ events }) => (events[3].recipientId = 'jo'),
    ({ events }) => (events[3].threadId = 'other'),
    ({ events }) => (events[3].time = events[0].time),
    ({ snapshot }) => (snapshot.messages[0].time = 'unrelated'),
    ({ snapshot }) => snapshot.messages[0].revisions.reverse(),
  ]) {
    const broken = globalThis.structuredClone(session);
    change(broken);
    assert.equal(compareSessions([broken, broken]), false);
  }
});
