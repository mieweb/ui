import { Hono, type Context, type Env } from 'hono';
import type { ChatService } from './index.js';
import {
  httpError,
  invalidCommand,
  parseAfter,
  requireIdentityResolver,
  requireJson,
  threadPath,
  type Identify,
} from './http.js';

/** Mount under a host-controlled prefix with app.route('/chat', superChatHono(...)). */
export function superChatHono<E extends Env = Env>(
  chat: ChatService,
  identify: Identify<Context<E>>
): Hono<E> {
  requireIdentityResolver(identify);
  const app = new Hono<E>();
  // A wildcard middleware would also affect unrelated routes on the host.
  const noStore = { 'Cache-Control': 'no-store' };
  app.onError((error, c) => {
    const { status, body } = httpError(error);
    return c.json(body, status, noStore);
  });

  app.get(threadPath, async (c) => {
    const thread = await chat.getThread(
      await identify(c),
      c.req.param('threadId')
    );
    return c.json(thread, 200, noStore);
  });
  app.post(`${threadPath}/commands`, async (c) => {
    requireJson(c.req.header('Content-Type'));
    const command = await c.req.json<unknown>().catch(() => {
      throw invalidCommand();
    });
    const thread = await chat.execute(
      await identify(c),
      c.req.param('threadId'),
      command
    );
    return c.json(thread, 200, noStore);
  });
  app.get(`${threadPath}/events`, async (c) => {
    const events = await chat.eventsSince(
      await identify(c),
      c.req.param('threadId'),
      parseAfter(c.req.queries('after'))
    );
    return c.json(events, 200, noStore);
  });
  return app;
}
