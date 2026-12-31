import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { roomWatches } from '../watch.mjs';

test('only the matching room wakes, with no private event data', async () => {
  const { watch, changed } = roomWatches(() => 4, 30);
  const poll = (threadId, after) =>
    new Promise((resolve) =>
      watch({ threadId, after }, new EventEmitter(), (status, data) =>
        resolve([status, data])
      )
    );
  const a = poll('room-a', 4);
  const b = poll('room-a', 4);
  const other = poll('room-b', 4);
  changed({ threadId: 'room-a', version: 5, messages: ['private'] });
  for (const response of [a, b])
    assert.deepEqual(await response, [200, { version: 5 }]);
  assert.deepEqual(await other, [200, { version: 4 }]);
  assert.deepEqual(await poll('room-b', 2), [200, { version: 4 }]);
  assert.equal((await poll('room-b', 5))[0], 400);
});

test('disconnecting releases the watch and stops delivery', () => {
  const { watch, changed } = roomWatches(() => 0);
  for (let i = 0; i < 300; i++) {
    const res = new EventEmitter();
    watch({ threadId: 'room-a', after: 0 }, res, () =>
      assert.fail('unexpected response')
    );
    res.emit('close');
    assert.equal(res.listenerCount('close'), 0);
  }
  changed({ threadId: 'room-a', version: 1 });
});
