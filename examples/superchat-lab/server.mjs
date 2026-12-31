import { Buffer } from 'node:buffer';
import process from 'node:process';
import { URL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createAdapters } from './adapters.mjs';
import { meteorClient } from './meteor-client.mjs';
import { createSessions } from './sessions.mjs';
import { serveRoomStore } from './room-store.mjs';
import { labStore } from './store.mjs';
import { roomWatches } from './watch.mjs';
import { openDatabases } from './databases.mjs';

const {
  BIND_IP = '127.0.0.1',
  PORT = '8080',
  SC_LAB_METEOR_SECRET,
} = process.env;
const rooms = roomWatches((id) => run.roomVersion(id));
const storage = await openDatabases(process.env, rooms.changed);
const databases = storage
  ? { hono: 'SQLite', fastify: 'ChimeraDB', meteor: 'MongoDB' }
  : { hono: 'Memory', fastify: 'Memory', meteor: 'Memory' };
const roomStore = storage ? null : labStore();
const adapters = createAdapters({ roomStore, stores: storage?.stores });
const meteor =
  SC_LAB_METEOR_SECRET &&
  meteorClient('http://127.0.0.1:4103', SC_LAB_METEOR_SECRET);
if (meteor)
  serveRoomStore(
    storage?.stores.meteor ?? roomStore,
    SC_LAB_METEOR_SECRET,
    4104,
    !!storage
  );
const run = createSessions(
  {
    hono: adapters.hono,
    fastify: adapters.fastify,
    meteor,
  },
  roomStore,
  storage
);
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
let active = 0;

// Each proxy has a different starting engine. All requests stay same-origin.
function handler(defaultEngine) {
  return async (req, res) => {
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'"
    );
    try {
      if (req.method === 'GET') {
        const path = req.url.split('?')[0];
        if (path === '/api/config')
          return json(200, { defaultEngine, hasMeteor: !!meteor, databases });
        const file = path === '/' ? '/index.html' : path;
        if (
          file === '/index.html' ||
          /^\/assets\/[\w.-]+\.(js|css)$/.test(file)
        ) {
          const data = await readFile(
            new URL('./dist' + file, import.meta.url)
          );
          res.setHeader(
            'Content-Type',
            types[file.split('.').pop()] + '; charset=utf-8'
          );
          return res.end(data);
        }
      }
      const route =
        /^\/api\/(hono|fastify|meteor)\/(load|view|act|share|watch)$/.exec(
          req.url
        );
      if (req.method !== 'POST' || !route)
        return json(404, { error: 'Unknown route.' });
      if (
        req.headers['content-type']?.split(';')[0] !== 'application/json' ||
        req.headers['sec-fetch-site'] === 'cross-site'
      ) {
        return json(415, { error: 'Use same-origin JSON.' });
      }
      if (route[1] === 'meteor' && !meteor)
        return json(503, { error: 'Meteor is not configured.' });
      if (active >= 12)
        return json(429, { error: 'The lab is busy. Try again.' });
      active++;
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 1_048_576)
            return json(413, { error: 'Limit the request to 1 MiB.' });
          chunks.push(chunk);
        }
        const body = JSON.parse(Buffer.concat(chunks).toString());
        // A waiting viewer must never occupy a slot needed by a writer.
        if (route[2] === 'watch') return rooms.watch(body, res, json);
        const result = await run(route[1], route[2], body);
        if (!storage && route[2] === 'act') rooms.changed(result.snapshot);
        return json(200, result);
      } finally {
        active--;
      }
    } catch (error) {
      if (error instanceof SyntaxError)
        return json(400, { error: 'Invalid JSON.' });
      if (error.code === 'ENOENT')
        return json(404, { error: 'File not found.' });
      if (error.status >= 400 && error.status < 500)
        return json(error.status, { error: error.message });
      return json(503, {
        error: 'The backend is unavailable. Retry or select another backend.',
      });
    }
  };
}

for (const [offset, engine] of [
  'hono',
  'hono',
  'fastify',
  'meteor',
].entries()) {
  createServer({ requestTimeout: 15_000 }, handler(engine)).listen(
    Number(PORT) + offset,
    BIND_IP
  );
}
