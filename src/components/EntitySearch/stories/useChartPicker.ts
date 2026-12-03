import { useCallback, useEffect, useRef, useState } from 'react';
import type { EntitySearchItem } from '../EntitySearch';
import {
  EntitySearchRequestError,
  type EntitySearchCapabilities,
  type EntitySearchDetail,
  type EntitySearchRemoteSource,
  type EntitySearchRow,
  type EntitySearchSession,
} from '../entitySearchClient';
import {
  createLocalRecord,
  sameRecord,
  searchLocal,
  type LocalRecord,
} from './localDirectory';
import {
  clients,
  useDirectorySearch,
  type RecordRef,
} from './useDirectorySearch';
import { useTemporaryAccess } from './useTemporaryAccess';

const directories: EntitySearchRemoteSource[] = ['corporate', 'protected'];
const corporate: EntitySearchRemoteSource[] = ['corporate'];
const noDirectories: EntitySearchRemoteSource[] = [];

function projectionKey(
  record: RecordRef,
  selector: string | undefined,
  revision: number
) {
  return JSON.stringify([record.source, record.ref, selector, revision]);
}

function hasDetail(value: EntitySearchRow): value is EntitySearchDetail {
  return 'canReveal' in value && typeof value.canReveal === 'boolean';
}

function expired(value: EntitySearchRow | EntitySearchSession) {
  return (
    value.expiresAt !== undefined && !(Date.parse(value.expiresAt) > Date.now())
  );
}

/** Keep the form's reference separate from each revocable, server-projected display value. */
export function useChartPicker(onChange?: () => void) {
  const [draft, setDraft] = useState('');
  const [additions, setAdditions] = useState<LocalRecord[]>([]);
  const [selected, setSelected] = useState<RecordRef>();
  const [projection, setProjection] = useState<{
    key: string;
    value: EntitySearchRow | EntitySearchDetail;
  }>();
  const [readError, setReadError] = useState<string>();
  const [capabilities, setCapabilities] = useState<EntitySearchCapabilities>();
  const [capabilityError, setCapabilityError] = useState(false);
  const [capabilityRevision, setCapabilityRevision] = useState(0);
  const [revocation, setRevocation] = useState<{
    ref: string;
    selector?: string;
    failed?: boolean;
  }>();
  const [session, setSession] = useState<EntitySearchSession>();
  const [foreground, setForeground] = useState(
    () =>
      typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );
  const [promptOpen, setPromptOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  // Cancel late mutations even if the transport has already received their response.
  const notify = useRef(onChange);
  notify.current = onChange;
  const epoch = useRef(0);
  const invalidate = useCallback(() => {
    epoch.current++;
  }, []);
  const mutation = useRef(false);
  const {
    sessionRef,
    reveal: grant,
    remask: revoke,
    close,
    status,
  } = useTemporaryAccess();
  const end = useCallback(() => {
    invalidate();
    setSession(undefined);
    setRevocation(undefined);
    setPromptOpen(false);
    setActionError(false);
    setProjection(undefined);
    refresh();
    void close();
  }, [close, refresh, invalidate]);

  useEffect(() => {
    function visibility() {
      const visible = document.visibilityState !== 'hidden';
      setForeground(visible);
      if (!visible) end();
    }
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      invalidate();
      void close();
    };
  }, [end, close, invalidate]);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(
      end,
      Math.max(0, Date.parse(session.expiresAt) - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [session, end]);

  const protectedAvailable = foreground && status === 'ready' && !revocation;
  useEffect(() => {
    if (!protectedAvailable) return;
    const abort = new AbortController();
    setCapabilities(undefined);
    setCapabilityError(false);
    void clients.protected.capabilities(abort.signal).then(
      (value) => {
        if (!abort.signal.aborted) setCapabilities(value);
      },
      () => {
        if (!abort.signal.aborted) setCapabilityError(true);
      }
    );
    return () => abort.abort();
  }, [protectedAvailable, capabilityRevision]);
  const policy = protectedAvailable ? capabilities?.sessionPolicy : undefined;
  const invalidSelector = useCallback(() => {
    sessionRef.current = undefined;
    end();
  }, [sessionRef, end]);
  const searching = foreground && !selected && !!draft.trim();
  const remote = useDirectorySearch(
    !searching ? noDirectories : protectedAvailable ? directories : corporate,
    draft.trim(),
    {
      revision,
      refresh,
      sessionId: session?.id,
      invalidateSession: invalidSelector,
    }
  );
  const localMatches = searching ? searchLocal(additions, draft) : [];
  const items = [...localMatches, ...remote.items];
  const local =
    selected?.source === 'local'
      ? additions.find((record) => sameRecord(record, selected))
      : undefined;
  const selector = selected?.source === 'protected' ? session?.id : undefined;
  const key = selected && projectionKey(selected, selector, revision);
  const readable =
    foreground && (selected?.source !== 'protected' || protectedAvailable);
  const remoteValue =
    readable &&
    projection &&
    projection.key === key &&
    !expired(projection.value)
      ? projection.value
      : undefined;
  const value = (foreground && local) || remoteValue;
  const detail =
    remoteValue && hasDetail(remoteValue) ? remoteValue : undefined;

  const edit = useCallback(
    (text: string) => {
      invalidate();
      setSelected(undefined);
      setProjection(undefined);
      setActionError(false);
      setReadError(undefined);
      setDraft(text);
      if (selected && !session) void close();
      notify.current?.();
    },
    [selected, session, close, invalidate]
  );

  function commit(row: EntitySearchRow) {
    invalidate();
    if (selected?.source === 'protected' && !session) void close();
    const record = { source: row.source, ref: row.ref };
    const id = row.source === 'protected' ? session?.id : undefined;
    setSelected(record);
    setProjection({ key: projectionKey(record, id, revision), value: row });
    setActionError(false);
    setReadError(undefined);
    notify.current?.();
  }

  function accept(item: EntitySearchItem) {
    const row = items.find((candidate) => sameRecord(candidate, item));
    if (row && !expired(row)) commit(row);
  }
  function addLocal(name: string, kind: 'person' | 'organization') {
    if (!name.trim()) return;
    const row = createLocalRecord(name.trim(), kind);
    setAdditions((records) => [...records, row]);
    setDraft('');
    commit(row);
  }

  useEffect(() => {
    if (!key || !selected || !readable || selected.source === 'local') return;
    const controller = new AbortController();
    const atStart = epoch.current;
    const client = clients[selected.source as EntitySearchRemoteSource];
    void client
      .read(selected.ref, selector, controller.signal)
      .then((record) => {
        if (controller.signal.aborted || atStart !== epoch.current) return;
        if (
          !sameRecord(record, selected) ||
          !hasDetail(record) ||
          expired(record)
        ) {
          setProjection(undefined);
          setReadError(key);
          return;
        }
        setReadError(undefined);
        setProjection({ key, value: record });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || atStart !== epoch.current) return;
        setProjection(undefined);
        if (error instanceof EntitySearchRequestError) {
          if (selector && error.status === 403) {
            invalidSelector();
            return;
          }
          if (error.status === 404 || (!selector && error.status === 403)) {
            edit(draft);
            return;
          }
        }
        setReadError(key);
      });
    return () => controller.abort();
  }, [key, selected, readable, selector, invalidSelector, edit, draft]);
  useEffect(() => {
    if (!remoteValue?.expiresAt) return;
    const timer = window.setTimeout(
      refresh,
      Math.max(0, Date.parse(remoteValue.expiresAt) - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [remoteValue, refresh]);

  function openPrompt() {
    if (!policy || session || mutation.current) return;
    setActionError(false);
    setPromptOpen(true);
  }
  async function start(reason: string) {
    if (!promptOpen || !policy || mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setActionError(false);
    const atStart = epoch.current;
    try {
      const next = await clients.protected.startSession(reason, policy);
      if (atStart !== epoch.current || expired(next)) {
        // A hidden or unmounted host may already be closing an ordinary grant.
        // Finish that operation before registering the late session for revocation.
        await close();
        sessionRef.current = next.id;
        await close();
        return;
      }
      sessionRef.current = next.id;
      setSession(next);
      setPromptOpen(false);
      refresh();
    } catch (error) {
      if (atStart === epoch.current) {
        setActionError(true);
        if (error instanceof EntitySearchRequestError && error.status === 409) {
          // The next confirmation must describe the provider's current policy.
          setPromptOpen(false);
          setCapabilities(undefined);
          setCapabilityRevision((n) => n + 1);
        }
      }
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }
  async function reveal() {
    if (
      detail?.source !== 'protected' ||
      !detail.canReveal ||
      !key ||
      mutation.current
    )
      return;
    mutation.current = true;
    setBusy(true);
    setActionError(false);
    const atStart = epoch.current;
    try {
      const result = await grant(detail.ref, selector);
      if (atStart !== epoch.current) return;
      if (!sameRecord(detail, result) || expired(result)) {
        refresh();
      } else {
        setProjection({ key, value: result });
      }
    } catch (error) {
      if (atStart !== epoch.current) return;
      if (
        selector &&
        error instanceof EntitySearchRequestError &&
        error.status === 403
      )
        invalidSelector();
      else {
        setActionError(true);
        refresh();
      }
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  const canRemask = !!(
    detail?.source === 'protected' &&
    detail.state === 'visible' &&
    detail.expiresAt &&
    !session?.sessionPolicy.mayRevealIdentity
  );
  async function revokeOrdinary(target: { ref: string; selector?: string }) {
    if (mutation.current) return;
    mutation.current = true;
    setRevocation(target);
    setProjection(undefined);
    setActionError(false);
    refresh();
    try {
      await revoke(target.ref, target.selector);
      setRevocation((current) => (current === target ? undefined : current));
    } catch (error) {
      if (
        target.selector &&
        error instanceof EntitySearchRequestError &&
        error.status === 403
      ) {
        invalidSelector();
      } else {
        setRevocation((current) =>
          current === target ? { ...target, failed: true } : current
        );
      }
    } finally {
      mutation.current = false;
    }
  }
  function remask() {
    if (canRemask && detail) void revokeOrdinary({ ref: detail.ref, selector });
  }
  function retryAccess() {
    setActionError(false);
    if (status === 'failed') void close();
    else if (revocation?.failed)
      void revokeOrdinary({
        ref: revocation.ref,
        selector: revocation.selector,
      });
    else if (capabilityError) setCapabilityRevision((n) => n + 1);
    else refresh();
  }
  return {
    query: selected ? (value?.label ?? '') : draft,
    selected,
    formReference: value ? selected : undefined,
    detail,
    remote,
    items,
    addLocal,
    edit,
    accept,
    refresh,
    session,
    policy,
    promptOpen,
    openPrompt,
    cancelPrompt: () => setPromptOpen(false),
    start,
    end,
    reveal,
    remask,
    canRemask,
    retryAccess,
    pending:
      busy || status === 'closing' || (!!revocation && !revocation.failed),
    detailLoading:
      !!selected && !local && readable && !detail && readError !== key,
    accessError:
      actionError ||
      status === 'failed' ||
      !!revocation?.failed ||
      capabilityError ||
      (!!key && readError === key),
  };
}
