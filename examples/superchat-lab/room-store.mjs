import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

// Meteor runs in another process. Keep the database credentials in the gateway
// and expose only the store operations over authenticated loopback HTTP.
export function serveRoomStore(store, secret, port = 4104, persistent = false) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32)
    throw new Error('A private lab secret is required.');
  const auth = Buffer.from(`Bearer ${secret}`);

  return createServer({ requestTimeout: 5000 }, async (req, res) => {
    function reply(status, value = null) {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    }
    const supplied = Buffer.from(req.headers.authorization ?? '');
    if (supplied.length !== auth.length || !timingSafeEqual(supplied, auth))
      return reply(403);
    const read = req.url === '/read';
    if (req.method !== 'POST' || (!read && req.url !== '/compareAndSwap'))
      return reply(404);

    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        // A record includes revision history and events as well as chat text.
        if (size > 2 * 1024 * 1024) return reply(413);
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const threadId = read ? body?.threadId : body?.next?.threadId;
      if (
        typeof threadId !== 'string' ||
        (!threadId.startsWith('room-') &&
          !(persistent && /^[a-f0-9-]{36}$/.test(threadId)))
      )
        return reply(400);
      if (read) return reply(200, await store.read(threadId));

      const { expectedVersion, next } = body;
      if (
        !Number.isSafeInteger(expectedVersion) ||
        expectedVersion < 0 ||
        next.version !== expectedVersion + 1 ||
        !Array.isArray(next.messages) ||
        !Array.isArray(next.batches) ||
        next.batches.length !== next.version
      )
        return reply(400);
      return reply(200, await store.compareAndSwap(expectedVersion, next));
    } catch (error) {
      return reply(error instanceof SyntaxError ? 400 : 503);
    }
  }).listen(port, '127.0.0.1');
}
