/* global URL, process, fetch, console */
// Run against the complete deployment, including the real Meteor process.
import assert from 'node:assert/strict';
import { compareSessions } from './compare.mjs';
import { samples } from './samples.mjs';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:8080');
const engines = ['hono', 'fastify', 'meteor'];

async function call(engine, operation, body, status = 200) {
  const response = await fetch(
    new URL('/api/' + engine + '/' + operation, origin),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      // A watch with a new version should wake before the 20-second idle timeout.
      signal:
        operation === 'watch'
          ? globalThis.AbortSignal.timeout(15_000)
          : undefined,
    }
  );
  assert.equal(response.status, status, engine + ' ' + operation);
  return response.json();
}

async function checkSharedRoom({ snapshot, actorId }) {
  const shared = await call('hono', 'share', {
    threadId: snapshot.threadId,
    actorId,
    expectedVersion: snapshot.version,
  });
  const { threadId, version } = shared.snapshot;
  assert.match(threadId, /^room-/);
  assert.deepEqual(shared.snapshot.messages, snapshot.messages);
  const sam = { threadId, actorId: 'sam' };
  const text = 'Can we still get coffee after standup tomorrow?';

  async function joinAndEdit() {
    for (const engine of ['fastify', 'meteor']) {
      const view = await call(engine, 'view', sam);
      assert.deepEqual(view.snapshot, shared.snapshot);
    }
    return call('fastify', 'act', {
      threadId,
      actorId: 'alex',
      expectedVersion: version,
      command: { type: 'edit', messageId: '1', text },
    });
  }
  const [wake, edited] = await Promise.all([
    call('hono', 'watch', { threadId, after: version }),
    joinAndEdit(),
  ]);
  assert.deepEqual(wake, { version: version + 1 });
  assert.equal(edited.snapshot.messages[0].text, text);
  assert.ok(edited.events.every((event) => !event.recipientId));

  const command = { type: 'reconfirm', messageIds: ['2'] };
  await call('hono', 'act', { ...sam, expectedVersion: version, command }, 409);
  const confirmed = await call('meteor', 'act', {
    ...sam,
    expectedVersion: wake.version,
    command,
  });
  const catchUp = await call('fastify', 'watch', {
    threadId,
    after: wake.version,
  });
  assert.deepEqual(catchUp, { version: version + 2 });
  const current = await call('hono', 'view', sam);
  assert.deepEqual(current.snapshot, confirmed.snapshot);
  assert.deepEqual(current.events, confirmed.events);
  const [question, reply] = current.snapshot.messages;
  assert.deepEqual(reply.reconfirmation.edits, [
    { messageId: '1', editedAt: question.editedAt },
  ]);
  assert.deepEqual(
    current.events
      .filter((event) => event.recipientId)
      .map((event) => [event.recipientId, ...event.replyIds]),
    [
      ['sam', '2'],
      ['sam', '2'],
    ]
  );
  console.log(
    'Shared room, live updates, reconnect, conflict and scoped notices passed.'
  );
}

for (const archive of samples) {
  const runs = await Promise.all(
    engines.map((engine) => call(engine, 'load', { archive }))
  );
  assert.ok(compareSessions(runs), archive.title);
  for (const { id: actorId } of archive.participants) {
    const views = await Promise.all(
      runs.map(({ engine, snapshot }) =>
        call(engine, 'view', { threadId: snapshot.threadId, actorId })
      )
    );
    assert.ok(compareSessions(views), archive.title + ' / ' + actorId);
  }
  console.log(
    'Matched all participants on all three backends — ' + archive.title
  );
  if (archive === samples[0]) await checkSharedRoom(runs[0]);
}

const original = await call('meteor', 'load', { archive: samples[2] });
const bulk = {
  threadId: original.snapshot.threadId,
  actorId: original.actorId,
  expectedVersion: original.snapshot.version,
  command: { type: 'reconfirm', messageIds: ['2', '3', '4', '5', '6'] },
};
const result = await call('meteor', 'act', bulk);
await call('meteor', 'act', bulk, 409);
assert.equal(result.events.at(-1).messageIds.length, 5);
const copy = await call('fastify', 'load', { archive: result.archive });
const returned = await call('hono', 'load', { archive: copy.archive });
assert.ok(compareSessions([result, copy, returned]));
console.log(
  'Bulk confirmation, stale-write rejection and Meteor → Fastify → Hono passed.'
);
