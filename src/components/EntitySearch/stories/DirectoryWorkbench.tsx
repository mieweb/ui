import * as React from 'react';
import { DateTime } from 'luxon';
import {
  BookUser,
  ChevronDown,
  Info,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
} from 'lucide-react';
import './workbench.css';
import { useKeyboardInset } from '../../../hooks/useKeyboardInset';
import { Button } from '../../Button';
import { inputVariants } from '../../Input';
import { EntitySearch } from '../../../esheet-fields/ContactRegistrationProvider';
import {
  EntitySearchRequestError,
  type EntitySearchCapabilities,
  type EntitySearchSession,
  type EntitySearchRemoteSource,
} from '../entitySearchClient';
import { ContactDetail } from './ContactDetail';
import { SearchGuide } from './SearchGuide';
import { useDirectoryContactImport } from './useDirectoryContactImport';
import { createClinicRegistrationClient } from '../demo/contactRegistration';
import {
  registrationDefinition,
  registrationForms,
  type RegistrationExample,
} from '../demo/registrationForms';
import type { DemoImportScenario } from '../demo/contactImport';
import type { NewContact } from '../../ContactImport';
import { BreakGlassPrompt } from './DirectoryDialogs';
import {
  createLocalRecord,
  localRecords,
  sameRecord,
  searchLocal,
  type DevicePermission,
  type DirectoryHost,
  type LocalRecord,
} from './localDirectory';
import {
  clients,
  useDirectorySearch,
  type RecordRef,
} from './useDirectorySearch';
import { useTemporaryAccess } from './useTemporaryAccess';
import { copyForLocale } from './workbenchLabels';

interface Props {
  host: DirectoryHost;
  locale?: string;
  initialQuery?: string;
  initialPermission?: DevicePermission;
  scenario?: DemoImportScenario;
  registration?: RegistrationExample;
}

export function DirectoryWorkbench({
  host,
  locale = 'en',
  initialQuery = '',
  initialPermission,
  scenario,
  registration,
}: Props) {
  useKeyboardInset();
  const language = locale.startsWith('ar') ? 'ar' : 'en';
  const copy = copyForLocale(locale);
  const [registrationClient] = React.useState(createClinicRegistrationClient);
  const template = React.useMemo(
    () => registration && registrationDefinition(registration, locale),
    [registration, locale]
  );
  const device = host === 'device' || host === 'connected';
  const connected = host === 'ehr' || host === 'connected';
  const [query, setQuery] = React.useState(initialQuery);
  const [source, setSource] = React.useState(connected ? 'all' : 'local');
  const [permission, setPermission] = React.useState<DevicePermission>(
    initialPermission ?? (device ? 'prompt' : 'full')
  );
  const [additions, setAdditions] = React.useState<LocalRecord[]>([]);
  const [bookmarks, setBookmarks] = React.useState<RecordRef[]>([]);
  const [selected, setSelected] = React.useState<RecordRef>();
  const [savedOutsideAccess, setSavedOutsideAccess] = React.useState(false);
  const [promptOpen, setPromptOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [actionError, setActionError] = React.useState(false);
  const [capabilities, setCapabilities] =
    React.useState<EntitySearchCapabilities>();
  const [session, setSession] = React.useState<EntitySearchSession>();
  const [revision, setRevision] = React.useState(0);
  const [foreground, setForeground] = React.useState(true);
  const authorityEpoch = React.useRef(0);
  const searchRef = React.useRef<HTMLElement>(null);
  const refresh = React.useCallback(() => setRevision((n) => n + 1), []);
  const invalidateOutstanding = React.useCallback(() => {
    authorityEpoch.current++;
  }, []);
  const resetAccess = React.useCallback(() => {
    invalidateOutstanding();
    setSession(undefined);
    setSelected(undefined);
    setPromptOpen(false);
    setActionError(false);
    refresh();
  }, [refresh, invalidateOutstanding]);
  const {
    sessionRef,
    reveal,
    close,
    status: closeStatus,
  } = useTemporaryAccess();
  const expire = React.useCallback(() => {
    resetAccess();
    void close();
  }, [resetAccess, close]);
  React.useEffect(() => {
    function visibility() {
      if (document.visibilityState === 'hidden') {
        expire();
        setForeground(false);
      } else {
        setForeground(true);
        refresh();
      }
    }
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      invalidateOutstanding();
      void close();
    };
  }, [refresh, expire, close, invalidateOutstanding]);
  React.useEffect(() => {
    if (!session) return;
    const timeout = window.setTimeout(
      expire,
      Math.max(0, Date.parse(session.expiresAt) - Date.now())
    );
    return () => window.clearTimeout(timeout);
  }, [session, expire]);

  const local = React.useMemo(() => {
    if (!foreground) return [];
    const permitted = localRecords(host, permission);
    return device && permission !== 'full'
      ? permitted
      : permitted.concat(additions);
  }, [host, permission, foreground, additions, device]);
  const sources = [
    ...(connected ? [{ id: 'all', label: copy.all }] : []),
    { id: 'local', label: device ? copy.phone : copy.local },
    ...(host === 'ehr' ? [{ id: 'corporate', label: copy.corporate }] : []),
    ...(connected ? [{ id: 'protected', label: copy.protected }] : []),
    { id: 'saved', label: copy.saved },
  ];
  const remotes = React.useMemo((): EntitySearchRemoteSource[] => {
    if (!foreground || !connected) return [];
    const available: EntitySearchRemoteSource[] =
      host === 'ehr' ? ['corporate'] : [];
    if (closeStatus === 'ready') available.push('protected');
    if (source === 'all') return available;
    if (source === 'saved')
      return available.filter((id) => bookmarks.some((b) => b.source === id));
    return available.filter((id) => id === source);
  }, [connected, foreground, host, source, bookmarks, closeStatus]);
  const invalidSelector = React.useCallback(() => {
    // A foreign or revoked selector is already unusable. Retry at ordinary access.
    sessionRef.current = undefined;
    expire();
  }, [sessionRef, expire]);
  const remote = useDirectorySearch(remotes, query, {
    bookmarks: source === 'saved' ? bookmarks : undefined,
    sessionId: session?.id,
    revision,
    refresh,
    invalidateSession: invalidSelector,
  });
  const protectedEnabled = remotes.includes('protected');
  React.useEffect(() => {
    setCapabilities(undefined);
    if (!protectedEnabled) return;
    const abort = new AbortController();
    void clients.protected
      .capabilities(abort.signal)
      .then((c) => {
        if (!abort.signal.aborted) setCapabilities(c);
      })
      .catch(() => {
        if (!abort.signal.aborted) setCapabilities(undefined);
      });
    return () => abort.abort();
  }, [protectedEnabled, revision]);
  const policy = protectedEnabled ? capabilities?.sessionPolicy : undefined;
  const localDetail =
    selected?.source === 'local'
      ? local.find((r) => sameRecord(r, selected))
      : undefined;
  const selectedAvailable =
    selected && (selected.source !== 'local' || !!localDetail);
  function restoreFocus(action?: 'access') {
    requestAnimationFrame(() => {
      const toolbar = searchRef.current;
      if (!toolbar) return;
      // The phone access command lives inside a disclosure that closes before its dialog opens.
      const trigger =
        action &&
        Array.from(
          toolbar.querySelectorAll<HTMLButtonElement>(
            '[data-action="access"], [data-action="more"]'
          )
        ).find((button) => button.getClientRects().length > 0);
      (
        trigger ||
        toolbar.querySelector<HTMLInputElement>(
          '[data-slot="entity-search-query"] input'
        )
      )?.focus();
    });
  }
  function closeDetail() {
    setSelected(undefined);
    restoreFocus();
  }
  function changeSource(next: string) {
    setSelected(undefined);
    setPromptOpen(false);
    setSource(next);
  }
  function changePermission(value: DevicePermission) {
    setSelected(undefined);
    setPermission(value);
    setSavedOutsideAccess(false);
  }
  function openPrompt() {
    setSelected(undefined);
    setActionError(false);
    setPromptOpen(true);
  }
  async function start(reason: string) {
    if (pending || !policy) return;
    const epoch = authorityEpoch.current;
    setPending(true);
    setActionError(false);
    try {
      const next = await clients.protected.startSession(reason, policy);
      if (
        epoch !== authorityEpoch.current ||
        !(
          DateTime.fromISO(next.expiresAt).toMillis() >
          DateTime.now().toMillis()
        )
      ) {
        await close();
        sessionRef.current = next.id;
        await close();
        return;
      }
      sessionRef.current = next.id;
      setSession(next);
      setPromptOpen(false);
      refresh();
      restoreFocus();
    } catch (error) {
      if (epoch === authorityEpoch.current) {
        setActionError(true);
        if (error instanceof EntitySearchRequestError && error.status === 409) {
          // A new confirmation must describe the provider's current policy.
          setPromptOpen(false);
          setCapabilities(undefined);
          refresh();
        }
      }
    } finally {
      setPending(false);
    }
  }
  function end() {
    resetAccess();
    void close();
    restoreFocus();
  }
  function toggleBookmark() {
    if (!selected) return;
    setBookmarks((list) =>
      list.some((b) => sameRecord(b, selected))
        ? list.filter((b) => !sameRecord(b, selected))
        : [...list, { ref: selected.ref, source: selected.source }]
    );
  }
  async function createLocal(contact: NewContact, signal: AbortSignal) {
    const receipt =
      registration === 'clinic'
        ? await registrationClient.save(contact, signal)
        : undefined;
    if (signal.aborted || document.visibilityState === 'hidden') return false;
    const saved = receipt
      ? {
          ...contact,
          draft: { ...contact.draft, identifiers: receipt.identifiers },
        }
      : contact;
    const record = createLocalRecord(
      saved,
      device ? 'device' : 'local',
      receipt?.ref
    );
    setAdditions((records) => [
      ...records.filter((item) => !sameRecord(item, record)),
      record,
    ]);
    if (device && permission !== 'full') {
      setSavedOutsideAccess(true);
      return;
    }
    setSavedOutsideAccess(false);
    setSource('local');
    setSelected({ ref: record.ref, source: record.source });
  }
  const contactImport = useDirectoryContactImport({
    locale,
    local,
    remote: remote.items,
    sessionId: session?.id,
    scenario,
    allowNewIdentifierSystems: host !== 'ehr',
    onSave: createLocal,
    onExisting(row) {
      setSavedOutsideAccess(false);
      setSource(row.source);
      setSelected({ source: row.source, ref: row.ref });
    },
  });
  const includeLocal =
    source === 'all' || source === 'local' || source === 'saved';
  const localMatches = includeLocal
    ? searchLocal(local, query, contactImport.identifierOptions).filter(
        (row) => source !== 'saved' || bookmarks.some((b) => sameRecord(row, b))
      )
    : [];
  const results = [...localMatches, ...remote.items];
  const warning =
    closeStatus === 'failed'
      ? copy.rejected
      : remote.failed.length
        ? `${copy.failed} · ${remote.failed.map((id) => copy[id]).join(', ')}`
        : undefined;
  return (
    <main
      lang={locale}
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className="entity-workbench"
    >
      <header className="entity-workbench__masthead">
        <span aria-hidden="true" className="entity-workbench__mark">
          <BookUser />
        </span>
        <h1 className="entity-workbench__heading">{copy[host]}</h1>
      </header>
      <SearchGuide
        context={registration ?? host}
        templateUrl={registration && registrationForms[registration].url}
        locale={locale}
        mayRevealIdentity={
          session?.sessionPolicy.mayRevealIdentity ?? policy?.mayRevealIdentity
        }
      />
      {savedOutsideAccess && (
        <p role="status" className="entity-workbench__notice">
          <Info aria-hidden="true" />
          {copy.savedOutsideAccess}
        </p>
      )}
      {device &&
        includeLocal &&
        (permission === 'prompt' || permission === 'denied') && (
          <p role="status" className="entity-workbench__notice">
            <Info aria-hidden="true" />
            {permission === 'prompt' ? copy.permissionHint : copy.deniedHint}
          </p>
        )}
      {session && (
        <p
          role="status"
          aria-label={copy.start}
          className="entity-workbench__notice entity-workbench__notice--access"
        >
          <ShieldCheck aria-hidden="true" />
          <span>
            <strong>{copy.start}</strong> · {copy.scope} ·{' '}
            {copy[session.sessionPolicy.discoveryScope]} · {copy.expires}{' '}
            {new Date(session.expiresAt).toLocaleTimeString(locale)}
          </span>
        </p>
      )}

      <EntitySearch
        lang={locale}
        ref={searchRef}
        className="entity-workbench__search"
        source={source}
        sources={sources}
        query={query}
        onQueryChange={setQuery}
        onSourceChange={changeSource}
        items={results}
        selected={selected}
        loading={remote.loading || closeStatus === 'closing'}
        error={warning}
        onRetry={closeStatus === 'failed' ? end : refresh}
        onSelect={({ source: origin, ref }) =>
          setSelected({ source: origin, ref })
        }
        contactImport={{
          ...contactImport,
          registrationTemplate: template,
          onClose: registrationClient.reset,
        }}
        labels={{
          search: copy.search,
          placeholder: copy.searchPlaceholder,
          source: copy.source,
          results: copy.results,
          retry: copy.retry,
          loading: copy.loading,
          empty: copy.empty,
          masked: copy.masked,
          age: copy.age,
          birthDate: copy.birthDate,
          add: copy.add,
          moreOptions: copy.moreOptions,
          ...(language === 'ar'
            ? {
                count: (n: number) => `عدد النتائج ${n.toLocaleString(locale)}`,
              }
            : {}),
        }}
        actions={
          session || policy || device ? (
            <>
              {session ? (
                <Button
                  type="button"
                  variant="outline"
                  data-action="access"
                  leftIcon={<ShieldOff aria-hidden="true" size={18} />}
                  onClick={end}
                >
                  {copy.end}
                </Button>
              ) : (
                policy && (
                  <Button
                    type="button"
                    variant="outline"
                    data-action="access"
                    leftIcon={<ShieldAlert aria-hidden="true" size={18} />}
                    onClick={openPrompt}
                  >
                    {copy.start}
                  </Button>
                )
              )}
              {device && (
                <label className="entity-workbench__permission">
                  <span className="entity-workbench__permission-label">
                    <Smartphone aria-hidden="true" size={16} />
                    {copy.access}
                  </span>
                  <span className="entity-workbench__permission-control">
                    <select
                      className={inputVariants()}
                      value={permission}
                      onChange={(e) =>
                        changePermission(e.target.value as DevicePermission)
                      }
                    >
                      {(
                        [
                          'prompt',
                          'full',
                          'rachel',
                          'rachel-monica',
                          'denied',
                        ] as const
                      ).map((p) => (
                        <option key={p} value={p}>
                          {copy[p]}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={16} aria-hidden="true" />
                  </span>
                </label>
              )}
            </>
          ) : undefined
        }
      />
      {selectedAvailable && selected && (
        <ContactDetail
          key={JSON.stringify([selected, session?.id])}
          record={selected}
          locale={locale}
          localDirectory={device ? 'phone' : 'local'}
          identifierOptions={contactImport.identifierOptions}
          local={localDetail}
          sessionId={selected.source === 'protected' ? session?.id : undefined}
          copy={copy}
          saved={bookmarks.some((b) => sameRecord(b, selected))}
          onToggleSaved={toggleBookmark}
          onClose={closeDetail}
          onAccessChange={refresh}
          onReveal={reveal}
          onBreakGlass={
            selected.source === 'protected' && !session && policy
              ? openPrompt
              : undefined
          }
        />
      )}
      {promptOpen && policy && (
        <BreakGlassPrompt
          copy={copy}
          policy={policy}
          pending={pending}
          error={actionError}
          onClose={() => {
            setPromptOpen(false);
            restoreFocus('access');
          }}
          onConfirm={start}
        />
      )}
    </main>
  );
}
