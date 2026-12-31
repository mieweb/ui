import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createSuperChatServer } from '@mieweb/superchat-server';
import { roomStoreClient } from '../meteor/server/room-store-client.mjs';
import { serveRoomStore } from '../room-store.mjs';
import { labStore } from '../store.mjs';

const secret = randomBytes(32).toString('hex');

async function setup(t) {
  const rooms = labStore();
  const server = serveRoomStore(rooms, secret, 0);
  t.after(() => server.close());
  await once(server, 'listening');
  const { address, port } = server.address();
  assert.equal(address, '127.0.0.1');
  return { rooms, port, client: roomStoreClient(secret, port) };
}

test('gateway and Meteor share one room version, history and event log', async (t) => {
  const { rooms, client } = await setup(t);
  const service = (store) =>
    createSuperChatServer({ store: labStore(store), authorize: () => true });
  const local = service(rooms);
  const remote = service(client);
  const id = 'room-demo';
  assert.equal(await client.read(id), undefined);
  await local.execute('alice', id, {
    type: 'send',
    text: 'Store?',
    expectedVersion: 0,
  });
  await remote.execute('sam', id, {
    type: 'send',
    text: 'Yes',
    expectedVersion: 1,
  });
  const results = await Promise.allSettled(
    [local, remote].map((chat, index) =>
      chat.execute('alice', id, {
        type: 'edit',
        messageId: '1',
        text: ['Lunch?', 'Coffee?'][index],
        expectedVersion: 2,
      })
    )
  );
  assert.equal(
    results.filter((result) => result.status === 'fulfilled').length,
    1
  );
  assert.equal(
    results.find((result) => result.status === 'rejected').reason.status,
    409
  );
  const current = await remote.getThread('sam', id);
  assert.equal(current.version, 3);
  assert.equal(current.messages[0].revisions[0].text, 'Store?');
  assert.deepEqual(await local.getThread('sam', id), current);
  assert.equal(
    (await remote.eventsSince('sam', id, 2)).at(-1).type,
    'reply.context_invalidated'
  );
  assert.equal(await client.compareAndSwap(2, await rooms.read(id)), false);
});

test('authentication failures keep rooms unavailable and ordinary chats local', async (t) => {
  const { rooms, port, client } = await setup(t);
  const invalid = roomStoreClient(randomBytes(32).toString('hex'), port);
  const store = labStore(invalid);
  await assert.rejects(store.read('room-demo'), /Room storage unavailable/);
  await assert.rejects(client.read('private'), /Room storage unavailable/);
  const chat = createSuperChatServer({ store, authorize: () => true });
  const sent = await chat.execute('sam', 'private', {
    type: 'send',
    text: 'Hi',
    expectedVersion: 0,
  });
  assert.deepEqual(await chat.getThread('sam', 'private'), sent);
  assert.equal(await rooms.read('private'), undefined);
});

test('the loopback server rejects malformed or oversized writes', async (t) => {
  const { port, rooms } = await setup(t);
  const post = async (body) => {
    const response = await globalThis.fetch(
      `http://127.0.0.1:${port}/compareAndSwap`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${secret}`,
          'content-type': 'application/json',
        },
        body,
      }
    );
    assert.equal(await response.text(), 'null');
    return response.status;
  };
  assert.equal(await post('{'), 400);
  assert.equal(
    await post('{"expectedVersion":0,"next":{"threadId":"room-demo"}}'),
    400
  );
  assert.equal(await post(' '.repeat(2 * 1024 * 1024 + 1)), 413);
  assert.equal(await rooms.read('room-demo'), undefined);
});
