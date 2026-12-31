import { createSuperChatServer } from '@mieweb/superchat-server';
import { superChatFastify } from '@mieweb/superchat-server/fastify';
import { superChatHono } from '@mieweb/superchat-server/hono';
import Fastify from 'fastify';
import { labStore } from './store.mjs';

// Only the gateway selects a demo persona. Neither app listens on a socket.
const actorHeader = 'x-lab-actor';

function client(request) {
  async function call(actorId, threadId, suffix, command) {
    const path = `/threads/${encodeURIComponent(threadId)}${suffix}`;
    const headers = actorId ? { [actorHeader]: actorId } : {};
    const options = { method: 'GET', headers };
    if (command !== undefined) {
      options.method = 'POST';
      headers['content-type'] = 'application/json';
      options.body = JSON.stringify(command);
    }
    const response = await request(path, options);
    const status = response.status ?? response.statusCode;
    const data = await response.json();
    if (status >= 400) throw Object.assign(new Error(data.error), { status });
    return data;
  }

  return {
    getThread: (actor, id) => call(actor, id, ''),
    execute: (actor, id, command) =>
      call(actor, id, '/commands', command ?? null),
    eventsSince: (actor, id, after) =>
      call(actor, id, `/events?after=${after}`),
  };
}

export function createAdapters({ now, roomStore, stores } = {}) {
  const chat = (engine) =>
    createSuperChatServer({
      store: stores?.[engine] ?? labStore(roomStore),
      authorize: () => true,
      now,
    });
  const hono = superChatHono(chat('hono'), (c) => c.req.header(actorHeader));
  const fastify = Fastify();
  fastify.register(superChatFastify, {
    chat: chat('fastify'),
    identify: (req) => req.headers[actorHeader],
  });
  return {
    hono: client((path, options) => hono.request(path, options)),
    fastify: client((url, { method, headers, body }) =>
      fastify.inject({ url, method, headers, payload: body })
    ),
    close: () => fastify.close(),
  };
}
