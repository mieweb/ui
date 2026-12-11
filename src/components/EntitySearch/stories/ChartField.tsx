import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  ClipboardList,
  LockKeyhole,
  ShieldAlert,
  ShieldOff,
  UnlockKeyhole,
  X,
} from 'lucide-react';
import { useKeyboardInset } from '../../../hooks/useKeyboardInset';
import { Avatar } from '../../Avatar';
import { Button } from '../../Button';
import { RequiredMark } from '../../Input';
import { TextAreaPlain } from '../../TextAreaPlain';
import type { ContactIdentifierOption } from '../../ContactImport';
import { identifierDetailFields } from '../demo/identifierCatalog';
import { EntitySearch } from '../EntitySearch';
import type {
  EntitySearchDetail,
  EntitySearchRow,
} from '../entitySearchClient';
import { createPersonFormatter } from '../personDemographics';
import { useDirectoryContactImport } from './useDirectoryContactImport';
import type { DemoImportScenario } from '../demo/contactImport';
import { BreakGlassPrompt } from './DirectoryDialogs';
import { SearchGuide } from './SearchGuide';
import { useChartPicker } from './useChartPicker';
import type { RecordRef } from './useDirectorySearch';
import { copyForLocale, type WorkbenchCopy } from './workbenchLabels';
import './chartField.css';

function AccessExpiry({
  at,
  locale,
  copy,
}: {
  at: string;
  locale: string;
  copy: WorkbenchCopy;
}) {
  return (
    <span>
      {copy.expires}{' '}
      <time dateTime={at}>
        {new Date(at).toLocaleTimeString(locale, {
          hour: 'numeric',
          minute: '2-digit',
        })}
      </time>
    </span>
  );
}

function SelectedChart({
  detail,
  identifierOptions,
  locale,
  copy,
  showExpiry,
  action,
}: {
  detail: EntitySearchDetail;
  identifierOptions: readonly ContactIdentifierOption[];
  locale: string;
  copy: WorkbenchCopy;
  showExpiry: boolean;
  action?: React.ReactNode;
}) {
  const visible = detail.state === 'visible';
  const { age, birthDate } = createPersonFormatter(locale, 'long')(detail);
  return (
    <section
      className="chart-field__projection"
      aria-label={copy.selectedChart}
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="chart-field__profile">
        <Avatar
          size="lg"
          aria-hidden={!visible || !detail.photoUrl || undefined}
          alt={visible ? detail.label : ''}
          src={visible ? detail.photoUrl : undefined}
          name={visible ? detail.label : undefined}
          fallback={visible ? undefined : <LockKeyhole className="size-5" />}
          className={
            visible ? 'shrink-0' : 'bg-warning-100 text-warning-900 shrink-0'
          }
        />
        <div className="chart-field__demographics grid min-w-0 gap-1 text-sm">
          <p className="text-foreground font-medium">
            {copy.protected}
            {!visible && ' · ' + copy.masked}
          </p>
          {birthDate && (
            <dl>
              <div>
                <dt>{copy.birthDate}</dt>{' '}
                <dd>
                  <time dateTime={detail.birthDate}>{birthDate}</time>
                </dd>
              </div>
            </dl>
          )}
          {visible && detail.identifiers?.length ? (
            <dl>
              {identifierDetailFields(
                detail.identifiers,
                identifierOptions
              ).map(([label, number], index) => (
                <div key={index}>
                  <dt>{label}</dt>{' '}
                  <dd>
                    <bdi>{number}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {!visible && !detail.canReveal && (
            <p className="text-muted-foreground text-xs">{copy.maskedOnly}</p>
          )}
          {showExpiry && detail.expiresAt && (
            <p className="text-muted-foreground text-xs">
              <AccessExpiry copy={copy} at={detail.expiresAt} locale={locale} />
            </p>
          )}
        </div>
      </div>
      {(age || action) && (
        <div className="chart-field__age-access">
          {age && (
            <dl>
              <div>
                <dt>{copy.age}</dt> <dd>{age}</dd>
              </div>
            </dl>
          )}
          {action}
        </div>
      )}
    </section>
  );
}

interface ChartFieldProps {
  importScenario?: DemoImportScenario;
  keyboardBoundary?: React.RefObject<HTMLElement | null>;
  locale: string;
  id: string;
  required?: boolean;
  invalid?: boolean;
  onChange?: () => void;
}

/** The display label is editable. Only an accepted option supplies the form value. */
function ChartField({
  importScenario,
  keyboardBoundary,
  locale,
  id,
  required,
  invalid,
  onChange,
}: ChartFieldProps) {
  const copy = copyForLocale(locale);
  const { isKeyboardOpen } = useKeyboardInset();
  const picker = useChartPicker(onChange, copy.updatingAccess);
  const { selected, detail, session, remote } = picker;
  const field = React.useRef<HTMLDivElement>(null);
  const previousPrompt = React.useRef(false);
  const direction = locale.startsWith('ar') ? 'rtl' : 'ltr';
  const canUnmask =
    detail?.source === 'protected' &&
    detail.state === 'masked' &&
    detail.canReveal;
  const focusField = React.useCallback(
    (control: 'query' | 'more') => {
      requestAnimationFrame(() => {
        if (!field.current || document.visibilityState === 'hidden') return;
        const trigger = field.current.querySelector<HTMLButtonElement>(
          'button[data-action="more"]'
        );
        // The modal may have restored its own opener. Leave a newer, deliberate
        // focus alone if the user has already started typing or moved elsewhere.
        const active = document.activeElement;
        if (active && active !== document.body && active !== trigger) return;
        const target =
          control === 'query' ? document.getElementById(id) : trigger;
        target?.focus({ preventScroll: true });
      });
    },
    [id]
  );

  React.useEffect(() => {
    const justClosed = previousPrompt.current && !picker.promptOpen;
    previousPrompt.current = picker.promptOpen;
    if (justClosed) focusField(session ? 'query' : 'more');
  }, [focusField, picker.promptOpen, session]);

  function clearChart() {
    picker.edit('');
    focusField('query');
  }
  function unmaskAll(retryFailed = false) {
    // The toolbar closes More before dispatching this command. Synchronous
    // focus reopens the live suggestions and preserves the phone keyboard.
    document.getElementById(id)?.focus({ preventScroll: true });
    void picker.unmaskAll(retryFailed);
  }
  const outcome = picker.bulkOutcome;
  const unconfirmedRefs = new Set(outcome?.failed);
  const unconfirmedRows = picker.items.filter(
    (row) => row.source === 'protected' && unconfirmedRefs.has(row.ref)
  );
  const contactImport = useDirectoryContactImport({
    locale,
    local: picker.localContacts,
    remote: picker.duplicateRows,
    sessionId: picker.session?.id,
    scenario: importScenario,
    onSave: picker.addLocal,
    onExisting: picker.selectExisting,
  });

  return (
    <div className="chart-field" ref={field}>
      <div className="chart-field__header">
        <div className="chart-field__label">
          <label
            id={id + '-label'}
            htmlFor={id}
            className="text-foreground text-sm font-medium"
          >
            {copy.chart}
            {required && <RequiredMark />}
          </label>
          <SearchGuide context={required ? 'form' : 'picker'} locale={locale} />
        </div>
        {(picker.bulkRunning || outcome) && (
          <p
            className="chart-field__bulk-result text-muted-foreground text-sm"
            role="status"
            aria-label={copy.unmaskAll}
            aria-atomic="true"
          >
            {picker.bulkRunning
              ? copy.unmaskingAll
              : outcome &&
                copy.bulkSummary(
                  outcome.total - outcome.failed.length,
                  outcome.total,
                  locale
                )}
          </p>
        )}
      </div>
      <div className="chart-field__controls flex min-w-0 items-start gap-2">
        <EntitySearch
          mode="picker"
          pickerAppearance="pill"
          popupBoundaryRef={isKeyboardOpen ? keyboardBoundary : undefined}
          lang={locale}
          dir={direction}
          className="min-w-0 flex-1"
          items={picker.items}
          getItemAction={(row: EntitySearchRow) => {
            if (row.source !== 'protected' || !row.ordinaryAction) return;
            const unmask = row.ordinaryAction === 'reveal';
            return {
              label: unmask ? copy.unmask : copy.remask,
              icon: unmask ? (
                <UnlockKeyhole aria-hidden="true" size={16} />
              ) : (
                <LockKeyhole aria-hidden="true" size={16} />
              ),
              disabled: picker.pending,
              onClick: () => picker.applyRowAction(row),
            };
          }}
          sources={[
            { id: 'local', label: copy.local },
            { id: 'corporate', label: copy.corporate },
            { id: 'protected', label: copy.protected },
          ]}
          query={picker.query}
          onQueryChange={picker.edit}
          onSelect={picker.accept}
          contactImport={contactImport}
          actions={
            <>
              <Button
                type="button"
                variant="ghost"
                data-action="access"
                aria-haspopup={session ? undefined : 'dialog'}
                disabled={!session && (picker.pending || !picker.policy)}
                leftIcon={
                  session ? (
                    <ShieldOff aria-hidden="true" size={18} />
                  ) : (
                    <ShieldAlert aria-hidden="true" size={18} />
                  )
                }
                onClick={session ? picker.end : picker.openPrompt}
              >
                {session ? copy.end : copy.start}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={picker.pending || !picker.bulkEligible}
                leftIcon={<UnlockKeyhole aria-hidden="true" size={18} />}
                onClick={() => unmaskAll()}
              >
                {copy.unmaskAll}
              </Button>
              {picker.retryEligible > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={picker.pending}
                  onClick={() => unmaskAll(true)}
                >
                  {copy.retryUnmask}
                </Button>
              )}
              {selected && (
                <Button
                  type="button"
                  variant="ghost"
                  leftIcon={<X aria-hidden="true" size={18} />}
                  onClick={clearChart}
                >
                  {copy.clearChart}
                </Button>
              )}
              {unconfirmedRows.length > 0 && (
                <details className="chart-field__unconfirmed text-sm">
                  <summary>{copy.unconfirmed}</summary>
                  <ul>
                    {unconfirmedRows.map((row) => (
                      <li key={row.ref}>
                        <bdi>{row.label}</bdi>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          }
          selected={selected}
          loading={remote.loading && !picker.items.length}
          error={
            remote.failed.length
              ? copy.failed +
                ' · ' +
                remote.failed.map((source) => copy[source]).join(', ')
              : undefined
          }
          onRetry={picker.refresh}
          inputProps={{
            id,
            required,
            'aria-labelledby': id + '-label',
            'aria-invalid': invalid || undefined,
            'aria-describedby': invalid ? id + '-error' : undefined,
          }}
          labels={{
            search: copy.chart,
            placeholder: copy.searchPlaceholder,
            add: copy.add,
            moreOptions: copy.moreOptions,
            loading: copy.loading,
            empty: copy.empty,
            retry: copy.retry,
            masked: copy.masked,
            source: copy.source,
            results: copy.results,
            age: copy.age,
            birthDate: copy.birthDate,
          }}
        />
      </div>
      <span className="sr-only" role="status" aria-atomic="true">
        {picker.updatedSuggestion && (
          <>
            {picker.updatedSuggestion.state === 'visible'
              ? copy.unmasked
              : copy.masked}
            {' · '}
            <bdi>{picker.updatedSuggestion.label}</bdi>
          </>
        )}
      </span>
      {picker.policy === null && (
        <p className="text-muted-foreground text-sm" id={id + '-access-policy'}>
          {copy.noBreakGlass}
        </p>
      )}
      {session && (
        <p
          role="status"
          aria-label={copy.start}
          className="chart-field__session"
        >
          <ShieldAlert aria-hidden="true" size={16} />
          <span>
            <strong>{copy.scope}</strong>
            {' · '}
            {copy[session.sessionPolicy.discoveryScope]}
            {' · '}
            {session.sessionPolicy.mayRevealIdentity
              ? copy.revealEnabled
              : copy.discoverOnly}{' '}
            <AccessExpiry at={session.expiresAt} locale={locale} copy={copy} />
          </span>
        </p>
      )}
      {detail?.source === 'protected' && (
        <SelectedChart
          detail={detail}
          identifierOptions={contactImport.identifierOptions}
          locale={locale}
          copy={copy}
          showExpiry={detail.expiresAt !== session?.expiresAt}
          action={
            (canUnmask || picker.canRemask) && (
              <Button
                className="chart-field__unmask"
                type="button"
                variant={picker.canRemask ? 'outline' : 'primary'}
                disabled={picker.pending}
                leftIcon={
                  picker.canRemask ? (
                    <LockKeyhole aria-hidden="true" size={16} />
                  ) : (
                    <UnlockKeyhole aria-hidden="true" size={16} />
                  )
                }
                onClick={picker.canRemask ? picker.remask : picker.reveal}
              >
                {picker.canRemask ? copy.remask : copy.unmask}
              </Button>
            )
          }
        />
      )}
      {picker.accessError && !picker.promptOpen && (
        <div className="chart-field__error flex flex-wrap items-center gap-3">
          <p role="alert" className="text-destructive text-sm">
            {picker.revealDenied ? copy.revealDenied : copy.rejected}
          </p>
          <Button
            className="min-h-11"
            variant="outline"
            type="button"
            onClick={picker.retryAccess}
          >
            {copy.retry}
          </Button>
        </div>
      )}
      {picker.promptOpen &&
        picker.policy &&
        createPortal(
          <div
            lang={locale}
            dir={direction}
            className="chart-field__dialog"
            onSubmit={(event) => event.stopPropagation()}
          >
            <BreakGlassPrompt
              policy={picker.policy}
              pending={picker.pending}
              error={picker.accessError}
              copy={copy}
              onConfirm={picker.start}
              onClose={picker.cancelPrompt}
            />
          </div>,
          document.body
        )}
      {invalid && (
        <p id={id + '-error'} className="text-destructive text-sm" role="alert">
          {copy.chooseChart}
        </p>
      )}
      {required && picker.formReference && (
        <>
          <input
            type="hidden"
            name="chart.source"
            value={picker.formReference.source}
          />
          <input
            type="hidden"
            name="chart.ref"
            value={picker.formReference.ref}
          />
        </>
      )}
    </div>
  );
}

interface ChartStoryProps {
  locale: string;
  importScenario?: DemoImportScenario;
}

export function StandaloneChartLookup({
  locale,
  importScenario,
}: ChartStoryProps) {
  const id = React.useId();
  return (
    <main
      lang={locale}
      dir={locale.startsWith('ar') ? 'rtl' : 'ltr'}
      className="chart-lookup mx-auto w-full max-w-xl px-4 py-6 sm:py-12"
    >
      <ChartField id={id} locale={locale} importScenario={importScenario} />
    </main>
  );
}

interface Encounter {
  chart: RecordRef;
  reason: string;
}

export function EncounterChartForm({
  locale,
  importScenario,
}: ChartStoryProps) {
  const fields = React.useRef<HTMLDivElement>(null);
  const copy = copyForLocale(locale);
  const id = React.useId();
  const [invalidChart, setInvalidChart] = React.useState(false);
  const [invalidReason, setInvalidReason] = React.useState(false);
  const [saved, setSaved] = React.useState<Encounter>();
  const chartEdited = React.useCallback(() => {
    setInvalidChart(false);
    setSaved(undefined);
  }, []);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const source = String(data.get('chart.source') ?? '');
    const ref = String(data.get('chart.ref') ?? '');
    const reason = String(data.get('reason') ?? '').trim();
    setInvalidChart(!ref || !source);
    setInvalidReason(!reason);
    if (!ref || !source || !reason) {
      document.getElementById(!ref || !source ? id : id + '-reason')?.focus();
      return;
    }
    // Simulate saving this encounter locally, keeping only a source-scoped chart reference.
    setSaved({ chart: { source, ref }, reason });
  }

  return (
    <main
      lang={locale}
      dir={locale.startsWith('ar') ? 'rtl' : 'ltr'}
      className="encounter-chart-form mx-auto w-full max-w-2xl px-4 py-6 sm:py-12"
    >
      <form
        aria-labelledby={id + '-heading'}
        noValidate
        onSubmit={submit}
        className="bg-card text-card-foreground border-border rounded-xl border shadow-sm"
      >
        <header className="encounter-chart-form__heading border-border flex items-center gap-2.5 border-b px-5 py-4 sm:px-7">
          <ClipboardList
            aria-hidden="true"
            className="text-muted-foreground size-5 shrink-0"
          />
          <h1
            id={id + '-heading'}
            className="text-xl font-semibold tracking-tight"
          >
            {copy.encounter}
          </h1>
        </header>
        <div
          ref={fields}
          className="encounter-chart-form__fields grid gap-5 px-5 py-6 sm:px-7"
        >
          <ChartField
            keyboardBoundary={fields}
            importScenario={importScenario}
            id={id}
            locale={locale}
            required
            invalid={invalidChart}
            onChange={chartEdited}
          />
          <TextAreaPlain
            id={id + '-reason'}
            name="reason"
            label={copy.encounterReason}
            required
            rows={3}
            autoResize={false}
            error={invalidReason ? copy.enterReason : undefined}
            onChange={() => {
              setInvalidReason(false);
              setSaved(undefined);
            }}
          />
        </div>
        <footer className="encounter-chart-form__actions border-border flex flex-wrap items-center justify-end gap-3 border-t px-5 py-4 sm:px-7">
          <p role="status" className="text-foreground me-auto text-sm">
            {saved && copy.encounterSaved}
          </p>
          <Button type="submit" className="min-h-11">
            {copy.saveEncounter}
          </Button>
        </footer>
      </form>
    </main>
  );
}
