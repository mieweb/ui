/* global process, console */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { meteorClient } from '../../meteor-client.mjs';

const { ROOT_URL, SC_LAB_METEOR_SECRET } = process.env;
const client = meteorClient(ROOT_URL, SC_LAB_METEOR_SECRET);
const denied = meteorClient(ROOT_URL, randomBytes(32).toString('hex'));
const id = randomUUID();
await assert.rejects(denied.getThread('sam', id), { status: 403 });
await assert.rejects(client.getThread('', id), { status: 403 });
assert.equal((await client.getThread('sam', id)).version, 0);
const original = 'You wanna go to the store?';
const edited = 'Want to get a cheeseburger?';
const question = await client.execute('alice', id, {
  type: 'send',
  text: original,
  expectedVersion: 0,
});
const answer = await client.execute('sam', id, {
  type: 'send',
  text: 'yes',
  expectedVersion: 1,
});
const edit = {
  type: 'edit',
  messageId: question.messages[0].id,
  text: edited,
  expectedVersion: 2,
};
await assert.rejects(client.execute('sam', id, edit), { status: 403 });
const current = await client.execute('alice', id, edit);
await assert.rejects(client.execute('alice', id, edit), { status: 409 });
assert.equal(current.messages[0].text, edited);
assert.equal(current.messages[0].revisions[0].text, original);
const [aliceEvents, samEvents] = await Promise.all(
  ['alice', 'sam'].map((actor) => client.eventsSince(actor, id, 2))
);
assert.deepEqual(
  aliceEvents.map((event) => event.type),
  ['message.edited']
);
assert.deepEqual(
  samEvents.map((event) => event.type),
  ['message.edited', 'reply.context_invalidated']
);
const confirmed = await client.execute('sam', id, {
  type: 'reconfirm',
  messageIds: [answer.messages[1].id],
  expectedVersion: 3,
});
assert.deepEqual(confirmed.messages[1].reconfirmation.edits, [
  { messageId: edit.messageId, editedAt: current.messages[0].editedAt },
]);
assert.deepEqual(await client.getThread('alice', id), confirmed);
assert.equal((await client.getThread('alice', randomUUID())).version, 0);
console.log(
  'Meteor DDP passed. Authentication, roles, edits, events, conflict, confirmation and thread isolation.'
);
