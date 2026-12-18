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
    }
  );
  assert.equal(response.status, status, engine + ' ' + operation);
  return response.json();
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
