import { ChatError } from './index.js';

export const threadPath = '/threads/:threadId';

/** Resolve an authenticated host session. An actor never comes from a command. */
export type Identify<Request> = (
  request: Request
) => string | null | undefined | Promise<string | null | undefined>;

export function requireIdentityResolver(identify: unknown) {
  if (typeof identify !== 'function') {
    throw new TypeError('SuperChat requires an identify function');
  }
}

/** Hono gives us an array. Fastify gives us a string or, for duplicates, an array. */
export function parseAfter(value: unknown): number {
  if (value === undefined) return 0;
  const raw = Array.isArray(value) && value.length === 1 ? value[0] : value;
  if (
    typeof raw !== 'string' ||
    !/^\d+$/.test(raw) ||
    !Number.isSafeInteger(Number(raw))
  ) {
    throw new ChatError(400, 'Invalid event cursor');
  }
  return Number(raw);
}

export function requireJson(contentType: string | undefined) {
  if (
    contentType?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json'
  ) {
    throw invalidCommand();
  }
}

export function invalidCommand() {
  return new ChatError(400, 'Expected a JSON command');
}

/** Only the core's public errors can include details in client responses. */
export function httpError(cause: unknown) {
  return cause instanceof ChatError
    ? { status: cause.status, body: { error: cause.message } }
    : { status: 500 as const, body: { error: 'Internal server error' } };
}
