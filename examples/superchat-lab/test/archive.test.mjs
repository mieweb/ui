import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createMemoryStore,
  createSuperChatServer,
} from '@mieweb/superchat-server';
import { parseArchive } from '../archive.mjs';
import { samples } from '../samples.mjs';

async function replay(input) {
  const { participants, actions } = parseArchive(input);
  const chat = createSuperChatServer({
    store: createMemoryStore(),
    authorize: (actor) => participants.some(({ id }) => id === actor),
    now: () => 1000,
  });
  let thread = await chat.getThread(participants[0].id, 'fresh');
  for (const [expectedVersion, { actorId, command }] of actions.entries()) {
    thread = await chat.execute(actorId, 'fresh', {
      ...command,
      expectedVersion,
    });
    assert.equal(thread.version, expectedVersion + 1);
  }
  return thread.messages;
}

const [coffee, store, batch] = samples;
const confirm = (actorId, ...messageIds) => ({
  actorId,
  command: { type: 'reconfirm', messageIds },
});

test('all five archives round-trip and replay with new server times and stable IDs', async () => {
  for (const sample of samples) {
    assert.deepEqual(parseArchive(JSON.stringify(sample)), sample);
  }
  const [team, plans, , train, cafe] = await Promise.all(samples.map(replay));
  assert.equal(team[4].id, '6');
  assert.equal(team[4].participantId, 'riley');
  assert.equal(plans[0].revisions[0].text, 'You wanna go to the store?');
  assert.equal(plans[1].text, 'yes');
  assert.equal(plans[1].time, new Date(1001).toISOString());
  assert.equal(train[0].revisions.length, 2);
  assert.ok(train[1].reconfirmation.time < train[0].editedAt);
  assert.equal(cafe[1].reconfirmation.edits[0].editedAt, cafe[0].editedAt);
  assert.equal(cafe[2].reconfirmation.replyVersion, cafe[2].editedAt);
});

test('bulk confirmation survives replay, ignoring supplied identity and server fields', async () => {
  const all = confirm('sam', '2', '3', '4', '5', '6');
  const expected = { ...batch, actions: [...batch.actions, all] };
  const raw = globalThis.structuredClone(expected);
  raw.participants[0].role = 'admin';
  raw.actions[0].command.participantId = 'sam';
  raw.actions[0].command.time = 'spoofed';
  raw.actions.at(-1).command.expectedVersion = 999;
  const clean = parseArchive(raw);
  raw.actions.at(-1).command.messageIds.pop();
  assert.deepEqual(clean, expected);
  const [question, ...replies] = await replay(clean);
  for (const reply of replies) {
    assert.deepEqual(reply.reconfirmation.edits, [
      { messageId: '1', editedAt: question.editedAt },
    ]);
  }
});

test('reject malformed, oversized and unsafe input before replay', () => {
  const [alice] = store.participants;
  for (const value of [
    null,
    '{bad JSON',
    [],
    { ...store, schema: 'superchat/v2' },
    { ...store, title: '<script>alert(1)</script>' },
    { ...store, participants: [alice, alice] },
    { ...store, participants: [{ id: '__proto__', name: 'Alice' }] },
    { ...store, participants: Array(9).fill(alice) },
    { ...store, actions: Array(101).fill(store.actions[0]) },
    { ...store, actions: [null] },
  ])
    assert.throws(() => parseArchive(value), Error);
  for (const text of ['', '  ', 'x'.repeat(2001), '<img src=x>', 'a\0b', 9]) {
    const raw = globalThis.structuredClone(store);
    raw.actions[0].command.text = text;
    assert.throws(() => parseArchive(raw), /plain text/);
  }
});

test('reject unknown authors, wrong owners, missing IDs and no-op actions', () => {
  const answer = coffee.actions[1].command.text;
  for (const extra of [
    [{ actorId: 'absent', command: { type: 'send', text: 'Hi' } }],
    [{ actorId: 'sam', command: { type: 'delete' } }],
    [{ actorId: 'sam', command: { type: 'edit', messageId: '1', text: 'No' } }],
    [
      {
        actorId: 'sam',
        command: { type: 'edit', messageId: '2', text: answer },
      },
    ],
    [confirm('sam', '3')],
    [confirm('sam', '5')],
    [confirm('sam', 2)],
    [confirm('riley', '6')],
    [confirm('sam')],
    [confirm('sam', '2', '2')],
    [confirm('sam', '2'), confirm('sam', '2')],
    [
      { actorId: 'sam', command: { type: 'edit', messageId: '2', text: 'No' } },
      confirm('sam', '2'),
    ],
  ]) {
    assert.throws(
      () => parseArchive({ ...coffee, actions: [...coffee.actions, ...extra] }),
      Error
    );
  }
});
