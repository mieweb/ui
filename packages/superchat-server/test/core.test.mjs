import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSuperChatServer,
  createMemoryStore,
  createMongoStore,
} from '../dist/index.js';

const thread = 'coffee';
const send = (text, expectedVersion) => ({
  type: 'send',
  text,
  expectedVersion,
});
const edit = (messageId, text, expectedVersion) => ({
  type: 'edit',
  messageId,
  text,
  expectedVersion,
});
const confirm = (messageIds, expectedVersion) => ({
  type: 'reconfirm',
  messageIds,
  expectedVersion,
});

function fixture(options = {}) {
  const chat = createSuperChatServer({
    store: createMemoryStore(),
    authorize: () => true,
    now: () => 123,
    ...options,
  });
  const run = (actor, command) => chat.execute(actor, thread, command);
  return { chat, run };
}

test('a late reader is affected only by the later correction, even with identical clock ticks', async () => {
  const { chat, run } = fixture();
  await run('Alex', send('Coffee?', 0));
  await run('Sam', send('Absolutely', 1));
  await run('Jordan', send('I’ll cover you', 2));
  await run('Alex', edit('1', 'Fake an emergency?', 3));
  await run('Riley', send('Sam, really?', 4));
  const { messages } = await run('Sam', edit('2', 'Only coffee.', 5));
  const [alex, sam, jordan, riley] = messages;
  assert.deepEqual(alex.revisions, [{ time: alex.time, text: 'Coffee?' }]);
  assert.ok(
    alex.time < sam.time &&
      sam.time < jordan.time &&
      jordan.time < alex.editedAt
  );
  assert.ok(alex.editedAt < riley.time && riley.time < sam.editedAt);
  assert.deepEqual(sam.reconfirmation, {
    time: sam.editedAt,
    replyVersion: sam.editedAt,
    edits: [{ messageId: alex.id, editedAt: alex.editedAt }],
  });
  const changed = async (actor) =>
    (await chat.eventsSince(actor, thread, 0))
      .filter((e) => e.type === 'reply.context_invalidated')
      .map((e) => e.messageId);
  assert.deepEqual(await changed('Riley'), ['2']);
  assert.deepEqual(await changed('Jordan'), ['1', '2']);
  assert.deepEqual(await changed('Alex'), []);
  const reviewed = await run('Riley', confirm(['5'], 6));
  assert.deepEqual(reviewed.messages[3].reconfirmation.edits, [
    { messageId: '2', editedAt: sam.editedAt },
  ]);
  assert.equal((await run('Riley', confirm(['5'], 7))).version, 7);
  assert.equal((await run('Alex', edit('1', alex.text, 7))).version, 7);
  assert.deepEqual(await chat.eventsSince('Riley', thread, 7), []);
});

test('a bulk confirmation is atomic, author-only and tied to the reviewed snapshot', async () => {
  const { chat, run } = fixture();
  await run('Alice', send('Store?', 0));
  for (let i = 1; i <= 5; i++) await run('Sam', send('yes', i));
  await run('Jo', send('no', 6));
  await run('Alice', edit('1', 'Cheeseburger?', 7));
  const ids = ['2', '3', '4', '5', '6'];
  const changes = await chat.eventsSince('Sam', thread, 7);
  assert.equal(changes.length, 2);
  assert.deepEqual(changes[1].replyIds, ids);
  await assert.rejects(run('Sam', confirm([...ids, '7'], 8)), { status: 403 });
  await assert.rejects(run('Sam', edit('1', 'pretend to be Alice', 8)), {
    status: 403,
  });
  const before = await chat.getThread('Sam', thread);
  assert.equal(before.version, 8);
  assert.equal(before.messages[1].reconfirmation, undefined);
  const confirmed = await run('Sam', confirm(ids, 8));
  assert.equal(confirmed.messages.filter((m) => m.reconfirmation).length, 5);
  const latest = await run('Alice', edit('1', 'Something else?', 9));
  assert.equal(latest.messages[0].revisions.length, 2);
  await assert.rejects(run('Sam', confirm(ids, 9)), { status: 409 });
  await assert.rejects(run('Sam', send('stale draft', 9)), { status: 409 });
  assert.notEqual(
    latest.messages[1].reconfirmation.edits[0].editedAt,
    latest.messages[0].editedAt
  );
  assert.equal((await run('Sam', confirm(ids, 10))).version, 11);
});

test('the host authorizes access, input cannot impersonate, and returned snapshots are detached', async () => {
  const { chat, run } = fixture({
    authorize: (actor, id, action) =>
      actor === 'a' && id === thread && action !== 'edit',
  });
  await assert.rejects(chat.getThread(null, thread), { status: 403 });
  await assert.rejects(chat.eventsSince('b', thread, 0), { status: 403 });
  await assert.rejects(chat.getThread('a', 'private'), { status: 403 });
  for (const input of [
    null,
    {},
    send(' ', 0),
    send('hi', -1),
    confirm([], 0),
    { type: 'delete', expectedVersion: 0 },
  ]) {
    await assert.rejects(run('a', input), { status: 400 });
  }
  const first = await run('a', {
    ...send('hello', 0),
    participantId: 'someone else',
    time: 'invalid',
  });
  assert.equal(first.messages[0].participantId, 'a');
  first.messages[0].text = 'malicious mutation';
  const saved = await chat.getThread('a', thread);
  assert.equal(saved.messages[0].text, 'hello');
  assert.deepEqual(Object.keys(saved).sort(), [
    'messages',
    'threadId',
    'version',
  ]);
  await assert.rejects(run('a', edit('1', 'change', 1)), { status: 403 });
  await assert.rejects(chat.eventsSince('a', thread, 2), { status: 400 });
});

test('competing writers cannot overwrite each other or enqueue phantom events', async () => {
  const { chat, run } = fixture();
  const results = await Promise.allSettled([
    run('a', send('first', 0)),
    run('b', send('second', 0)),
  ]);
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(results.find((x) => x.status === 'rejected').reason.status, 409);
  assert.equal((await chat.eventsSince('a', thread, 0)).length, 1);
});

test('delivery survives a restart, deduplicates subscribers, and rechecks access and opt-outs on retry', async () => {
  const store = createMemoryStore();
  let subscribed = ['Sam', 'Sam', 'Riley', 'Jo', 'Pat'];
  let revoked = false;
  const options = {
    store,
    authorize: (id) => id !== 'Pat' || !revoked,
    pushSubscribers: () => subscribed,
  };
  const { run } = fixture(options);
  await run('Alice', send('Coffee?', 0));
  await run('Sam', send('Yes', 1));
  await run('Alice', edit('1', 'Lunch?', 2));
  const { chat } = fixture(options);
  const delivered = [];
  const sink = {
    publish: async (e) => {
      delivered.push(e);
    },
    push: async (p) => {
      delivered.push(p);
    },
  };
  await assert.rejects(
    chat.deliverSince(thread, 2, {
      ...sink,
      push: async () => {
        throw new Error('offline');
      },
    }),
    /offline/
  );
  subscribed = ['Sam', 'Riley', 'Pat', 'new reader'];
  revoked = true;
  delivered.length = 0;
  const cursor = await chat.deliverSince(thread, 2, sink);
  assert.deepEqual(
    delivered.map((e) => e.type ?? e.recipientId),
    ['message.edited', 'reply.context_invalidated', 'Sam', 'Riley']
  );
  assert.ok(!JSON.stringify(delivered).includes('Lunch?'));
  assert.equal(await chat.deliverSince(thread, cursor, sink), 3);
  assert.equal(delivered.length, 4);
});

test('Mongo adapter uses an atomic insert or a conditional update, and propagates storage failures', async () => {
  let document;
  const db = {
    async findOne({ _id }) {
      return document?._id === _id ? structuredClone(document) : null;
    },
    async insertOne(next) {
      if (document)
        throw Object.assign(new Error('duplicate'), { code: 11000 });
      document = structuredClone(next);
    },
    async updateOne(filter, update) {
      if (
        filter._id !== document._id ||
        filter['data.version'] !== document.data.version
      )
        return { matchedCount: 0 };
      document.data = structuredClone(update.$set.data);
      return { matchedCount: 1 };
    },
  };
  const store = createMongoStore(db);
  const { run } = fixture({ store });
  await run('Sam', send('hi', 0));
  await run('Sam', edit('1', 'hello', 1));
  assert.equal((await store.read(thread)).messages[0].text, 'hello');
  assert.equal(await store.compareAndSwap(0, document.data), false);
  assert.equal(await store.compareAndSwap(1, document.data), false);
  db.insertOne = async () => {
    throw new Error('database offline');
  };
  await assert.rejects(
    store.compareAndSwap(0, document.data),
    /database offline/
  );
});

test('revocation during storage or subscriber lookup blocks reads and edits', async () => {
  const store = createMemoryStore();
  let member = true;
  let revokeOnRead = false;
  const { chat, run } = fixture({
    store: {
      ...store,
      async read(id) {
        const record = await store.read(id);
        if (revokeOnRead) member = false;
        return record;
      },
    },
    authorize: () => member,
    pushSubscribers: () => {
      member = false;
      return [];
    },
  });
  await run('Alex', send('Coffee?', 0));
  await assert.rejects(run('Alex', edit('1', 'Lunch?', 1)), { status: 403 });
  assert.equal((await store.read(thread)).version, 1);
  revokeOnRead = true;
  member = true;
  await assert.rejects(chat.getThread('Alex', thread), { status: 403 });
  member = true;
  await assert.rejects(chat.eventsSince('Alex', thread, 0), { status: 403 });
});

test('a subscriber can opt out while an earlier push is being delivered', async () => {
  const subscribers = ['Sam', 'Riley'];
  const { chat, run } = fixture({ pushSubscribers: () => subscribers });
  await run('Alex', send('Coffee?', 0));
  await run('Alex', edit('1', 'Lunch?', 1));
  const pushed = [];
  await chat.deliverSince(thread, 1, {
    async publish() {},
    async push({ recipientId }) {
      pushed.push(recipientId);
      subscribers.pop();
    },
  });
  assert.deepEqual(pushed, ['Sam']);
});
