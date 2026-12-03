import { useEffect, useState } from 'react';
import {
  createEntitySearchClient,
  EntitySearchRequestError,
  type EntitySearchRow,
  type EntitySearchRemoteSource,
} from '..';
import type { EntitySearchItem } from '../EntitySearch';
import { sameRecord } from './localDirectory';

export const clients = {
  corporate: createEntitySearchClient('corporate'),
  protected: createEntitySearchClient('protected'),
};

export type RecordRef = Pick<EntitySearchItem, 'source' | 'ref'>;

type RemoteResult = {
  requestKey: string;
  items: EntitySearchRow[];
  failed: EntitySearchRemoteSource[];
};

export function useDirectorySearch(
  sources: EntitySearchRemoteSource[],
  query: string,
  {
    bookmarks,
    sessionId,
    revision,
    refresh,
    invalidateSession,
  }: {
    bookmarks?: RecordRef[];
    sessionId?: string;
    revision: string | number;
    refresh: () => void;
    invalidateSession?: () => void;
  }
) {
  const [result, setResult] = useState<RemoteResult>();
  const requestKey = JSON.stringify([
    sources,
    query,
    sessionId,
    revision,
    bookmarks,
  ]);
  useEffect(() => {
    // Repeating a previous query must obtain a fresh authorization projection.
    setResult(undefined);
    if (sources.length === 0) return;
    const controller = new AbortController();
    const readSource = async (source: EntitySearchRemoteSource) => {
      const selector = source === 'protected' ? sessionId : undefined;
      try {
        const items = await clients[source].search(
          query,
          selector,
          controller.signal
        );
        return {
          items: bookmarks
            ? items.filter((row) => bookmarks.some((b) => sameRecord(b, row)))
            : items,
        };
      } catch (error) {
        if (
          !controller.signal.aborted &&
          selector &&
          error instanceof EntitySearchRequestError &&
          error.status === 403
        ) {
          invalidateSession?.();
        }
        return { items: [], failed: source };
      }
    };
    void Promise.all(sources.map(readSource)).then((pages) => {
      if (controller.signal.aborted) return;
      setResult({
        requestKey,
        items: pages.flatMap((page) => page.items),
        failed: pages.flatMap((page) => (page.failed ? [page.failed] : [])),
      });
    });
    return () => controller.abort();
  }, [requestKey, query, sources, sessionId, bookmarks, invalidateSession]);

  const current =
    sources.length > 0 && result?.requestKey === requestKey
      ? result
      : undefined;
  useEffect(() => {
    if (!current) return;
    const deadlines = current.items.flatMap((row) =>
      row.expiresAt ? [Date.parse(row.expiresAt)] : []
    );
    if (!deadlines.length) return;
    const timeout = window.setTimeout(
      refresh,
      Math.max(0, Math.min(...deadlines) - Date.now())
    );
    return () => window.clearTimeout(timeout);
  }, [current, refresh]);
  return {
    items: current?.items ?? [],
    failed: current?.failed ?? [],
    loading: sources.length > 0 && !current,
  };
}
