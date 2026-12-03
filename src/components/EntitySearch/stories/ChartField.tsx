import * as React from 'react';
import { ClipboardList, X } from 'lucide-react';
import { Button } from '../../Button';
import { RequiredMark } from '../../Input';
import { TextAreaPlain } from '../../TextAreaPlain';
import { EntitySearch, type EntitySearchItem } from '../EntitySearch';
import type { EntitySearchRemoteSource } from '../entitySearchClient';
import { sameRecord } from './localDirectory';
import { useDirectorySearch, type RecordRef } from './useDirectorySearch';
import { copyForLocale } from './workbenchLabels';

const directories: EntitySearchRemoteSource[] = ['corporate', 'protected'];
const noDirectories: EntitySearchRemoteSource[] = [];

interface ChartFieldProps {
  locale: string;
  id: string;
  required?: boolean;
  invalid?: boolean;
  onChange?: () => void;
}

/** The display label is editable. Only an accepted option supplies the form value. */
function ChartField({
  locale,
  id,
  required,
  invalid,
  onChange,
}: ChartFieldProps) {
  const copy = copyForLocale(locale);
  const [query, setQuery] = React.useState('');
  const [selected, setSelected] = React.useState<
    RecordRef & { expiresAt?: string }
  >();
  const [revision, setRevision] = React.useState(0);
  const refresh = React.useCallback(() => setRevision((n) => n + 1), []);
  const searching = !selected && query.trim().length > 0;
  const remote = useDirectorySearch(
    searching ? directories : noDirectories,
    query.trim(),
    { revision, refresh }
  );
  const edit = React.useCallback(
    (value: string) => {
      setSelected(undefined);
      setQuery(value);
      onChange?.();
    },
    [onChange]
  );

  React.useEffect(() => {
    if (!selected?.expiresAt) return;
    const timer = window.setTimeout(
      () => edit(''),
      Math.max(0, Date.parse(selected.expiresAt) - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [selected, edit]);

  function accept(item: EntitySearchItem) {
    const row = remote.items.find((candidate) => sameRecord(candidate, item));
    if (!row || (row.expiresAt && Date.parse(row.expiresAt) <= Date.now()))
      return;
    setSelected({ source: row.source, ref: row.ref, expiresAt: row.expiresAt });
    setQuery(row.label);
    onChange?.();
  }

  return (
    <div className="chart-field grid gap-1.5">
      <label
        id={id + '-label'}
        htmlFor={id}
        className="text-foreground text-sm font-medium"
      >
        {copy.chart}
        {required && <RequiredMark />}
      </label>
      <div className="chart-field__controls flex items-start gap-2">
        <EntitySearch
          mode="picker"
          lang={locale}
          dir={locale.startsWith('ar') ? 'rtl' : 'ltr'}
          className="min-w-0 flex-1"
          items={remote.items}
          sources={directories.map((source) => ({
            id: source,
            label: copy[source],
          }))}
          query={query}
          onQueryChange={edit}
          onSelect={accept}
          selected={selected}
          loading={remote.loading}
          error={
            remote.failed.length
              ? copy.failed +
                ' · ' +
                remote.failed.map((source) => copy[source]).join(', ')
              : undefined
          }
          onRetry={refresh}
          inputProps={{
            id,
            required,
            'aria-labelledby': id + '-label',
            'aria-invalid': invalid || undefined,
            'aria-describedby': invalid ? id + '-error' : undefined,
          }}
          labels={{
            search: copy.chart,
            placeholder: copy.chartPlaceholder,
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
        {selected && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            leftIcon={<X aria-hidden="true" size={16} />}
            onClick={() => {
              edit('');
              document.getElementById(id)?.focus();
            }}
          >
            {copy.clearChart}
          </Button>
        )}
      </div>
      {invalid && (
        <p id={id + '-error'} className="text-destructive text-sm" role="alert">
          {copy.chooseChart}
        </p>
      )}
      {required && selected && (
        <>
          <input type="hidden" name="chart.source" value={selected.source} />
          <input type="hidden" name="chart.ref" value={selected.ref} />
        </>
      )}
    </div>
  );
}

export function StandaloneChartLookup({ locale }: { locale: string }) {
  const id = React.useId();
  return (
    <main
      lang={locale}
      dir={locale.startsWith('ar') ? 'rtl' : 'ltr'}
      className="chart-lookup mx-auto w-full max-w-xl px-4 py-6 sm:py-12"
    >
      <ChartField id={id} locale={locale} />
    </main>
  );
}

interface Encounter {
  chart: RecordRef;
  reason: string;
}

export function EncounterChartForm({ locale }: { locale: string }) {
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
        <div className="encounter-chart-form__fields grid gap-5 px-5 py-6 sm:px-7">
          <ChartField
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
