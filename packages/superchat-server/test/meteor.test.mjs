import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import {
  ChatError,
  createMemoryStore,
  createSuperChatServer,
} from '../dist/index.js';
import { registerSuperChat } from '../dist/meteor.js';

class MeteorError extends Error {
  constructor(code, reason) {
    super(reason);
    this.error = code;
  }
}

function register(chat, options) {
  let handlers;
  let publish;
  registerSuperChat(
    {
      Error: MeteorError,
      methods(methods) {
        handlers = methods;
      },
      publish(name, handler) {
        assert.equal(name, 'superchat.thread');
        publish = handler;
      },
    },
    chat,
    options
  );
  return {
    call(userId, name, ...args) {
      return handlers[`superchat.${name}`].call({ userId }, ...args);
    },
    watch(userId, threadId = 'room') {
      const events = [];
      let stop;
      const done = publish.call(
        {
          userId,
          added: (...args) => events.push(['added', ...args]),
          changed: (...args) => events.push(['changed', ...args]),
          ready: () => events.push(['ready']),
          onStop(callback) {
            stop = callback;
          },
          error(error) {
            events.push(['error', error]);
            stop();
          },
        },
        threadId
      );
      return { events, done, stop: () => stop() };
    },
  };
}

const send = { type: 'send', text: 'hi', expectedVersion: 0 };
const snapshot = (version) => ({ threadId: 'room', version, messages: [] });
const service = () =>
  createSuperChatServer({
    store: createMemoryStore(),
    authorize: (actor) => actor !== 'blocked',
  });

test('methods use only the connection identity and translate public errors', async () => {
  const { call } = register(service());
  const sent = await call('sam', 'execute', 'room', {
    ...send,
    participantId: 'alex',
  });
  assert.equal(sent.messages[0].participantId, 'sam');
  assert.deepEqual(await call('alex', 'getThread', 'room'), sent);
  assert.equal(
    (await call('alex', 'eventsSince', 'room', 0))[0].type,
    'message.sent'
  );
  assert.deepEqual(await call('alex', 'eventsSince', 'room', 1), []);
  for (const [method, arg] of [
    ['getThread'],
    ['eventsSince', 0],
    ['execute', send],
  ]) {
    await assert.rejects(call(null, method, 'room', arg, 'sam'), {
      error: 403,
    });
  }
  await assert.rejects(call('sam', 'execute', 'room', send), { error: 409 });
  await assert.rejects(call('sam', 'eventsSince', 'room', -1), { error: 400 });
});

test('local writes refresh only active subscribers to that thread, under each reader’s own permissions', async () => {
  let revoked = false;
  const chat = createSuperChatServer({
    store: createMemoryStore(),
    authorize: (actor) => !(actor === 'alex' && revoked),
  });
  const { call, watch } = register(chat);
  const sam = watch('sam');
  const alex = watch('alex');
  const other = watch('sam', 'other');
  await Promise.all([sam.done, alex.done, other.done]);
  assert.deepEqual(sam.events, [
    ['added', 'superchat_threads', 'room', snapshot(0)],
    ['ready'],
  ]);
  revoked = true;
  const sent = await call('sam', 'execute', 'room', send);
  await settle();
  assert.deepEqual(sam.events[2], [
    'changed',
    'superchat_threads',
    'room',
    sent,
  ]);
  assert.equal(alex.events[2][1].error, 403);
  assert.equal(other.events.length, 2);
  sam.stop();
  await call('sam', 'execute', 'room', { ...send, expectedVersion: 1 });
  await settle();
  assert.equal(sam.events.length, 3);
  assert.equal(alex.events.length, 3);
  other.stop();
});

test('attach the external watcher only after authorization and cover writes during setup', async () => {
  let version = 0;
  let invalidate;
  let detached = 0;
  const { watch } = register(
    {
      async getThread(actor) {
        if (!actor) throw new ChatError(403, 'Denied');
        return snapshot(version);
      },
    },
    {
      subscribe(id, notify) {
        assert.equal(id, 'room');
        version++;
        invalidate = notify;
        return () => detached++;
      },
    }
  );
  const guest = watch(null);
  await guest.done;
  assert.equal(guest.events[0][1].error, 403);
  assert.equal(invalidate, undefined);
  const reader = watch('sam');
  await reader.done;
  assert.deepEqual(reader.events, [
    ['added', 'superchat_threads', 'room', snapshot(1)],
    ['ready'],
  ]);
  version++;
  invalidate();
  await settle();
  assert.deepEqual(reader.events[2], [
    'changed',
    'superchat_threads',
    'room',
    snapshot(2),
  ]);
  // An older read must not reset the last published version.
  for (version of [1, 2]) {
    invalidate();
    await settle();
  }
  assert.equal(reader.events.length, 3);
  reader.stop();
  assert.equal(detached, 1);
});

test('invalidation during a read discards the stale result before reporting a revocation', async () => {
  let invalidate;
  let detached = 0;
  let read = async () => snapshot(0);
  const { watch } = register(
    { getThread: () => read() },
    {
      subscribe(_id, notify) {
        invalidate = notify;
        return () => detached++;
      },
    }
  );
  const reader = watch('sam');
  await reader.done;
  const pending = Promise.withResolvers();
  read = () => pending.promise;
  invalidate();
  read = async () => {
    throw new ChatError(403, 'Revoked');
  };
  invalidate();
  pending.resolve(snapshot(1));
  await settle();
  assert.deepEqual(
    reader.events.map(([type]) => type),
    ['added', 'ready', 'error']
  );
  assert.equal(reader.events[2][1].error, 403);
  assert.equal(detached, 1);
});

test('disconnect during authorization never starts a watcher or publishes data', async () => {
  const pending = Promise.withResolvers();
  let attached = false;
  const { watch } = register(
    { getThread: () => pending.promise },
    {
      subscribe() {
        attached = true;
        return () => {};
      },
    }
  );
  const reader = watch('sam');
  reader.stop();
  pending.resolve(snapshot(0));
  await reader.done;
  assert.equal(attached, false);
  assert.deepEqual(reader.events, []);
});

test('unexpected errors stay private in both methods and publications', async () => {
  const { call, watch } = register({
    async getThread() {
      throw new Error('private storage details');
    },
  });
  const expected = { error: 500, message: 'Internal server error' };
  await assert.rejects(call('sam', 'getThread', 'room'), expected);
  const reader = watch('sam');
  await reader.done;
  assert.equal(reader.events.length, 1);
  const [[type, error]] = reader.events;
  assert.equal(type, 'error');
  assert.ok(error instanceof MeteorError);
  assert.equal(error.error, 500);
  assert.equal(error.message, expected.message);
});
