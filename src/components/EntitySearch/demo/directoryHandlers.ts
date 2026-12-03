import { http, HttpResponse } from 'msw';
import type { EntitySearchRemoteSource } from '../entitySearchClient';
import { directoryBaseUrl, sessionHeader } from '../entitySearchClient';
import {
  createFixtureDirectory,
  DirectoryProblem,
  type DirectoryMockOptions,
} from './fixtureDirectory';

export type { DirectoryMockOptions } from './fixtureDirectory';

const headers = { 'Cache-Control': 'no-store' };
const failureTitles: Record<number, string> = {
  400: 'Invalid request',
  403: 'Access denied',
  404: 'Unavailable',
  409: 'Policy changed',
};
function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new DirectoryProblem(400);
  return value as Record<string, unknown>;
}
async function readBody(request: globalThis.Request) {
  if (
    request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !==
    'application/json'
  ) {
    throw new DirectoryProblem(400);
  }
  try {
    return object(await request.json());
  } catch {
    throw new DirectoryProblem(400);
  }
}

type Params = {
  source: EntitySearchRemoteSource;
  ref: string;
  selector?: string;
  request: globalThis.Request;
};
function route(operation: (args: Params) => Response | Promise<Response>) {
  return async ({
    request,
    params,
  }: {
    request: globalThis.Request;
    params: Record<string, string | readonly string[] | undefined>;
  }) => {
    try {
      const source = params.source;
      if (source !== 'corporate' && source !== 'protected')
        throw new DirectoryProblem(404);
      return await operation({
        request,
        source,
        ref: typeof params.ref === 'string' ? params.ref : '',
        selector: request.headers.get(sessionHeader) ?? undefined,
      });
    } catch (error) {
      if (!(error instanceof DirectoryProblem)) throw error;
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: failureTitles[error.status],
          status: error.status,
        },
        {
          status: error.status,
          headers: { ...headers, 'Content-Type': 'application/problem+json' },
        }
      );
    }
  };
}

export function createDirectoryMock(options: DirectoryMockOptions = {}) {
  let directory = createFixtureDirectory(options);
  const root = `${(options.baseUrl ?? directoryBaseUrl).replace(/\/$/, '')}/:source`;
  const handlers = [
    http.get(
      `${root}/capabilities`,
      route(({ source }) =>
        HttpResponse.json(directory.capabilities(source), { headers })
      )
    ),
    http.post(
      `${root}/search`,
      route(async ({ source, request, selector }) => {
        const { q = '', cursor, pageSize = 25 } = await readBody(request);
        if (
          typeof q !== 'string' ||
          (cursor !== undefined && typeof cursor !== 'string') ||
          typeof pageSize !== 'number' ||
          !Number.isInteger(pageSize) ||
          pageSize < 1 ||
          pageSize > 100
        ) {
          throw new DirectoryProblem(400);
        }
        return HttpResponse.json(
          directory.search(source, q, pageSize, cursor, selector),
          { headers }
        );
      })
    ),
    http.get(
      `${root}/photos/:ref`,
      route(({ source, ref, selector }) => {
        const data = directory.readPhoto(source, ref, selector);
        const bytes = Uint8Array.from(
          globalThis.atob(data.slice(data.indexOf(',') + 1)),
          (c) => c.charCodeAt(0)
        );
        return new HttpResponse(bytes, {
          headers: {
            ...headers,
            'Content-Type': 'image/jpeg',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
          },
        });
      })
    ),
    http.get(
      `${root}/entities/:ref`,
      route(({ source, ref, selector }) =>
        HttpResponse.json(directory.read(source, ref, selector), { headers })
      )
    ),
    http.post(
      `${root}/entities/:ref/reveal`,
      route(({ source, ref, selector }) =>
        HttpResponse.json(directory.reveal(source, ref, selector), { headers })
      )
    ),
    http.delete(
      `${root}/entities/:ref/reveal`,
      route(({ source, ref, selector }) =>
        HttpResponse.json(directory.remask(source, ref, selector), { headers })
      )
    ),
    http.post(
      `${root}/break-glass-sessions`,
      route(async ({ source, request }) => {
        const { justification, confirmedPolicy } = await readBody(request);
        if (typeof justification !== 'string') throw new DirectoryProblem(400);
        const confirmed = object(confirmedPolicy);
        const { session, created } = directory.start(
          source,
          justification,
          confirmed
        );
        return HttpResponse.json(session, {
          status: created ? 201 : 200,
          headers,
        });
      })
    ),
    http.delete(
      `${root}/break-glass-sessions/:ref`,
      route(({ source, ref }) => {
        directory.end(source, ref);
        return new HttpResponse(null, { status: 204, headers });
      })
    ),
  ];
  return {
    handlers,
    readAudit: () => directory.readAudit(),
    reset: () => {
      directory = createFixtureDirectory(options);
    },
  };
}

/** Register a newly created set for each story or test to isolate grants and cursors. */
export function createDirectoryHandlers(options?: DirectoryMockOptions) {
  return createDirectoryMock(options).handlers;
}
