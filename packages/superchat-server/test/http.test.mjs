import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { Hono } from 'hono';
import { createMemoryStore, createSuperChatServer } from '../dist/index.js';
import { superChatHono } from '../dist/hono.js';
import { superChatFastify } from '../dist/fastify.js';

const path = '/chat/threads/plans';
const send = JSON.stringify({ type: 'send', text: 'hi', expectedVersion: 0 });
const auth = { authorization: 'Bearer session' };
const json = { ...auth, 'content-type': 'application/json; charset=utf-8' };
const sam = { ...json, authorization: 'Bearer second-session' };

function session(token) {
  if (token === 'Bearer broken') throw new Error('private session details');
  if (token === sam.authorization) return 'sam';
  return token === auth.authorization ? 'alice' : null;
}

// Both hosts mount the same API under a prefix and supply their own session.
const adapters = {
  Hono(chat) {
    const app = new Hono().route(
      '/chat',
      superChatHono(chat, (c) => session(c.req.header('authorization')))
    );
    return async (url, init) => {
      const response = await app.request(url, init);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return { status: response.status, body: await response.json() };
    };
  },
  Fastify(chat, t) {
    const app = Fastify();
    t.after(() => app.close());
    app.register(superChatFastify, {
      prefix: '/chat',
      chat,
      identify: async (request) => session(request.headers.authorization),
    });
    return async (url, { method = 'GET', headers, body }) => {
      const response = await app.inject({
        url,
        method,
        headers,
        payload: body,
      });
      assert.equal(response.headers['cache-control'], 'no-store');
      return { status: response.statusCode, body: response.json() };
    };
  },
};

test('both adapters require a host identity resolver at registration', async (t) => {
  const chat = createSuperChatServer({
    store: createMemoryStore(),
    authorize: () => true,
  });
  assert.throws(() => superChatHono(chat), /identify/);
  const app = Fastify();
  t.after(() => app.close());
  app.register(superChatFastify, { chat });
  await assert.rejects(app.ready(), /identify/);
});

for (const [name, mount] of Object.entries(adapters)) {
  test(`${name} returns the saved snapshot, events and version conflicts`, async (t) => {
    const chat = createSuperChatServer({
      store: createMemoryStore(),
      authorize: () => true,
    });
    const request = mount(chat, t);
    const command = { method: 'POST', headers: json, body: send };
    const result = await request(`${path}/commands`, command);
    assert.equal(result.status, 200);
    assert.equal(result.body.threadId, 'plans');
    assert.equal(result.body.version, 1);
    assert.equal(result.body.messages[0].text, 'hi');
    assert.equal(result.body.messages[0].participantId, 'alice');
    assert.deepEqual(await request(path, { headers: auth }), result);
    const events = await chat.eventsSince('alice', 'plans', 0);
    assert.equal(events.length, 1);
    for (const query of ['', '?after=0']) {
      assert.deepEqual(
        await request(`${path}/events${query}`, { headers: auth }),
        {
          status: 200,
          body: events,
        }
      );
    }
    assert.deepEqual(
      await request(`${path}/events?after=1`, { headers: auth }),
      {
        status: 200,
        body: [],
      }
    );
    assert.equal((await request(`${path}/commands`, command)).status, 409);
  });

  test(`${name} validates input and protects identities and internal errors`, async (t) => {
    const chat = createSuperChatServer({
      store: createMemoryStore(),
      authorize: () => true,
    });
    const request = mount(chat, t);
    for (const route of [path, `${path}/events`]) {
      assert.equal((await request(`${route}?actorId=alice`, {})).status, 403);
    }
    const post = (body, headers) =>
      request(`${path}/commands`, { method: 'POST', headers, body });
    assert.equal(
      (await post(send, { 'content-type': 'application/json' })).status,
      403
    );
    for (const after of [
      '',
      '-1',
      '1.5',
      '1e2',
      '9007199254740992',
      '0&after=1',
    ]) {
      assert.equal(
        (await request(`${path}/events?after=${after}`, { headers: auth }))
          .status,
        400,
        after
      );
    }
    const malformed = {
      status: 400,
      body: { error: 'Expected a JSON command' },
    };
    assert.deepEqual(await post('{"secret":', json), malformed);
    assert.deepEqual(
      await post(send, { ...auth, 'content-type': 'text/plain' }),
      malformed
    );
    assert.deepEqual(
      await request(path, { headers: { authorization: 'Bearer broken' } }),
      {
        status: 500,
        body: { error: 'Internal server error' },
      }
    );
  });
}

test('Hono and Fastify share revisions and deliver context changes only to the reply author', async (t) => {
  const chat = createSuperChatServer({
    store: createMemoryStore(),
    authorize: () => true,
  });
  const hono = adapters.Hono(chat);
  const fastify = adapters.Fastify(chat, t);
  const post = (request, headers, command) =>
    request(`${path}/commands`, {
      method: 'POST',
      headers,
      body: JSON.stringify(command),
    });
  const original = 'You wanna go to the store?';
  const question = await post(hono, json, {
    type: 'send',
    text: original,
    expectedVersion: 0,
  });
  const answer = await post(fastify, sam, {
    type: 'send',
    text: 'yes',
    expectedVersion: 1,
  });
  const messageId = question.body.messages[0].id;
  const replyId = answer.body.messages[1].id;
  const changed = await post(hono, json, {
    type: 'edit',
    messageId,
    text: 'Want to get a cheeseburger?',
    expectedVersion: 2,
  });
  assert.equal(changed.body.messages[0].revisions[0].text, original);
  const events = `${path}/events?after=2`;
  const aliceEvents = await hono(events, { headers: auth });
  const samEvents = await fastify(events, { headers: sam });
  assert.deepEqual(
    aliceEvents.body.map((e) => e.type),
    ['message.edited']
  );
  assert.deepEqual(
    samEvents.body.map((e) => e.type),
    ['message.edited', 'reply.context_invalidated']
  );
  const review = {
    type: 'reconfirm',
    messageIds: [replyId],
    expectedVersion: 3,
  };
  assert.equal(
    (await post(hono, json, { ...review, actorId: 'sam' })).status,
    403
  );
  const confirmed = await post(fastify, sam, review);
  assert.deepEqual(confirmed.body.messages[1].reconfirmation.edits, [
    { messageId, editedAt: changed.body.messages[0].editedAt },
  ]);
  assert.deepEqual(await hono(path, { headers: auth }), confirmed);
});
