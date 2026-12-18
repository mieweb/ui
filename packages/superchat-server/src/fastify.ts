import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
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

type ThreadRoute = { Params: { threadId: string } };

/** Register with the host's session resolver and an optional Fastify prefix. */
export const superChatFastify: FastifyPluginAsync<{
  chat: ChatService;
  identify: Identify<FastifyRequest>;
}> = async (app, { chat, identify }) => {
  requireIdentityResolver(identify);
  app.addHook('onRequest', async (_, reply) => {
    reply.header('Cache-Control', 'no-store');
  });
  app.setErrorHandler((error, _, reply) => {
    // Fastify parses the request before the route handler runs.
    const code =
      error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return reply.code(413).send({ error: 'Request too large' });
    }
    const malformed =
      code === 'FST_ERR_CTP_INVALID_JSON_BODY' ||
      code === 'FST_ERR_CTP_EMPTY_JSON_BODY' ||
      code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE';
    const { status, body } = httpError(malformed ? invalidCommand() : error);
    return reply.code(status).send(body);
  });

  app.get<ThreadRoute>(threadPath, async (request) =>
    chat.getThread(await identify(request), request.params.threadId)
  );
  app.post<ThreadRoute>(`${threadPath}/commands`, async (request) => {
    requireJson(request.headers['content-type']);
    return chat.execute(
      await identify(request),
      request.params.threadId,
      request.body
    );
  });
  app.get<ThreadRoute & { Querystring: { after?: string | string[] } }>(
    `${threadPath}/events`,
    async (request) =>
      chat.eventsSince(
        await identify(request),
        request.params.threadId,
        parseAfter(request.query.after)
      )
  );
};
