import type { EntitySearchItem } from '../EntitySearch';

export type DirectorySource = 'corporate' | 'protected';
export interface SessionPolicy {
  discoveryScope: 'myPartitions' | 'enterprise' | 'normal';
  mayRevealIdentity: boolean;
}
export interface DirectorySession {
  id: string;
  expiresAt: string;
  sessionPolicy: SessionPolicy;
}
export interface DirectoryCapabilities {
  supportsNormalReveal: boolean;
  sessionPolicy: SessionPolicy | null;
}
export interface DirectoryRow extends EntitySearchItem {
  expiresAt?: string;
}
export interface DirectoryDetail extends DirectoryRow {
  notes?: string[];
  phone?: string;
  email?: string;
  age?: number;
  appointment?: string;
  complaint?: string;
  canReveal: boolean;
}
export interface DirectoryPage {
  items: DirectoryRow[];
  nextCursor?: string;
}
export const directoryBaseUrl = '/api/entity-search';
export const sessionHeader = 'X-Break-Glass-Session';

export class DirectoryRequestError extends Error {
  constructor(public readonly status: number) {
    super(`Directory request failed (${status})`);
  }
}

/** One instance per source. Authentication belongs to the host's HTTP context. */
export function createDirectoryClient(
  source: DirectorySource,
  baseUrl = directoryBaseUrl,
  bearerToken?: string
) {
  const root = `${baseUrl.replace(/\/$/, '')}/${source}`;
  async function request<T>(
    path: string,
    {
      session,
      body,
      method = 'GET',
      signal,
    }: {
      session?: string;
      body?: unknown;
      method?: string;
      signal?: AbortSignal;
    } = {}
  ): Promise<T> {
    const headers = new globalThis.Headers();
    if (bearerToken) headers.set('Authorization', `Bearer ${bearerToken}`);
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (session) headers.set(sessionHeader, session);
    const response = await fetch(root + path, {
      method,
      redirect: 'error',
      headers,
      signal,
      cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new DirectoryRequestError(response.status);
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }
  const entity = (ref: string) => `/entities/${encodeURIComponent(ref)}`;
  function searchPage(
    query: string,
    options: {
      cursor?: string;
      pageSize?: number;
      session?: string;
      signal?: AbortSignal;
    } = {}
  ) {
    const { cursor, pageSize, session, signal } = options;
    return request<DirectoryPage>('/search', {
      method: 'POST',
      body: { q: query, cursor, pageSize },
      session,
      signal,
    });
  }
  return {
    capabilities: (signal?: AbortSignal) =>
      request<DirectoryCapabilities>('/capabilities', { signal }),
    searchPage,
    async search(query: string, session?: string, signal?: AbortSignal) {
      const rows: DirectoryRow[] = [];
      let cursor: string | undefined;
      do {
        const page = await searchPage(query, { cursor, session, signal });
        rows.push(...page.items);
        cursor = page.nextCursor;
      } while (cursor);
      return rows;
    },
    read: (ref: string, session?: string, signal?: AbortSignal) =>
      request<DirectoryDetail>(entity(ref), { session, signal }),
    reveal: (ref: string, session?: string) =>
      request<DirectoryDetail>(`${entity(ref)}/reveal`, {
        method: 'POST',
        session,
      }),
    remask: (ref: string, session?: string) =>
      request<DirectoryDetail>(`${entity(ref)}/reveal`, {
        method: 'DELETE',
        session,
      }),
    startSession: (justification: string, confirmedPolicy: SessionPolicy) =>
      request<DirectorySession>('/break-glass-sessions', {
        method: 'POST',
        body: { justification, confirmedPolicy },
      }),
    endSession: (id: string) =>
      request<void>(`/break-glass-sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  };
}
