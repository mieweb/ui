'use client';

import * as React from 'react';
import {
  AlertCircle,
  Building2,
  ChevronRight,
  LoaderCircle,
  LockKeyhole,
  SearchX,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { Autocomplete, type AutocompleteProps } from '../Autocomplete';
import { Avatar } from '../Avatar';
import { Badge } from '../Badge';
import { Button } from '../Button';
import { Input } from '../Input';
import {
  ContactImportDialog,
  type ContactImportDialogProps,
  type ContactImportCloseReason,
} from '../ContactImport/ContactImportDialog';
import { contactEmail, contactPhone } from '../ContactImport/contactDraft';
import { EntitySearchToolbar } from './EntitySearchToolbar';
import { createPersonFormatter } from './personDemographics';

/** A view the host is authorized to display. References are local to a source. */
export interface EntitySearchItem {
  ref: string;
  source: string;
  kind?: 'person' | 'organization';
  state: 'masked' | 'visible';
  label: string;
  /** Display context that the source permits at the current access level. */
  context?: string;
  /** Additional identity details for visible rows only. */
  secondary?: string;
  /** Portrait supplied by the source for a visible row. */
  photoUrl?: string;
  /** Permitted age in completed years for a person, including zero. */
  age?: number;
  /** A visible person's permitted full civil date, in YYYY-MM-DD form. */
  birthDate?: string;
  /** Deadline of a temporarily authorized identity, including during duplicate review. */
  expiresAt?: string;
}

export interface EntitySearchSource {
  id: string;
  label: string;
}

const emptySources: readonly EntitySearchSource[] = [];

export interface EntitySearchLabels {
  search: string;
  placeholder?: string;
  source: string;
  moreOptions?: string;
  results: string;
  add: string;
  retry: string;
  loading: string;
  empty: string;
  masked: string;
  age?: string;
  birthDate?: string;
  count: (count: number) => string;
}

export const defaultEntitySearchLabels: EntitySearchLabels = {
  search: 'Search contacts',
  source: 'Directory',
  moreOptions: 'More options',
  results: 'Search results',
  add: 'Add contact',
  retry: 'Try again',
  loading: 'Searching…',
  empty: 'No matches',
  masked: 'Protected identity',
  age: 'Age',
  birthDate: 'Date of birth',
  count: (count) => (count === 1 ? '1 result' : `${count} results`),
};

export type EntitySearchSlot = 'controls' | 'results' | 'item' | 'status';

/** Configure the built-in Add workflow with the host's capture and save operations. */
export type EntitySearchContactImport = Omit<
  ContactImportDialogProps,
  'initialName' | 'onClose'
> &
  Pick<Partial<ContactImportDialogProps>, 'onClose'>;

export interface EntitySearchProps extends Omit<
  React.HTMLAttributes<HTMLElement>,
  'children' | 'onSelect'
> {
  mode?: 'directory' | 'picker';
  /** In picker mode, place Add and More options inside a single search pill at every width. */
  pickerAppearance?: 'field' | 'pill';
  /** Ordered, currently permitted rows from the selected source(s). */
  items: EntitySearchItem[];
  query: string;
  onQueryChange: (query: string) => void;
  /** Optional source names for result badges and, with onSourceChange, a directory chooser. */
  sources?: readonly EntitySearchSource[];
  source?: string;
  onSourceChange?: (source: string) => void;
  /** Picker defaults to one non-whitespace character. Set to zero to browse on focus. */
  minQueryLength?: number;
  /** Visible region available to an anchored picker popup (e.g. above a phone action bar). */
  popupBoundaryRef?: React.RefObject<HTMLElement | null>;
  /** Native field labeling and validation. Keep a submitted reference separate from the query. */
  inputProps?: Pick<
    React.InputHTMLAttributes<HTMLInputElement>,
    | 'id'
    | 'aria-label'
    | 'aria-labelledby'
    | 'aria-describedby'
    | 'aria-errormessage'
    | 'aria-invalid'
    | 'aria-required'
    | 'required'
    | 'disabled'
    | 'onBlur'
    | 'onFocus'
  >;
  onSelect: (item: EntitySearchItem) => void;
  /** In picker mode a committed selection suppresses suggestions until the host clears it on edit. */
  selected?: Pick<EntitySearchItem, 'source' | 'ref'>;
  loading?: boolean;
  /** May accompany successful rows when only some sources responded. */
  error?: React.ReactNode;
  onRetry?: () => void;
  /** Open the shared manual-entry and scanned-contact workflow from Add. Takes precedence over onAdd. */
  contactImport?: EntitySearchContactImport;
  /** Use a host-owned Add flow when contactImport is omitted. */
  onAdd?: (query: string) => void;
  /** Host controls such as starting or ending a Break Glass session. */
  actions?: React.ReactNode;
  renderItem?: (item: EntitySearchItem) => React.ReactNode;
  /** Picker-only secondary command. Supplying this opts into a grid popup with a separate action cell. */
  getItemAction?: AutocompleteProps<EntitySearchItem>['getItemAction'];
  labels?: Partial<EntitySearchLabels>;
  classNames?: Partial<Record<EntitySearchSlot, string>>;
}

function itemKey(item: EntitySearchItem) {
  return `${encodeURIComponent(item.source)}:${encodeURIComponent(item.ref)}`;
}

export const EntitySearch = React.forwardRef<HTMLElement, EntitySearchProps>(
  function EntitySearch(
    {
      mode = 'directory',
      pickerAppearance = 'field',
      items,
      query,
      onQueryChange,
      sources = emptySources,
      source = sources[0]?.id ?? '',
      minQueryLength = 1,
      popupBoundaryRef,
      inputProps,
      onSourceChange,
      onSelect,
      selected,
      loading = false,
      error,
      onRetry,
      onAdd,
      contactImport,
      actions,
      renderItem,
      getItemAction,
      labels,
      classNames,
      className,
      lang,
      dir,
      ...rest
    },
    ref
  ) {
    const text = { ...defaultEntitySearchLabels, ...labels };
    const picker = mode === 'picker';
    const pill = picker && pickerAppearance === 'pill';
    const barRef = React.useRef<HTMLDivElement>(null);
    const {
      required,
      disabled,
      'aria-label': ariaLabel,
      ...nativeProps
    } = inputProps ?? {};
    // A host label associated via htmlFor must take precedence over the fallback name.
    const fieldLabel = ariaLabel ?? (nativeProps.id ? undefined : text.search);
    const [importDraft, setImportDraft] = React.useState<{
      name: string;
      opener: 'add' | 'query';
    }>();
    const canImport =
      !!contactImport &&
      !disabled &&
      (contactImport.destinations === undefined ||
        contactImport.destinations.some(({ kinds }) => kinds.length > 0));
    // Discard the workflow when a host withdraws creation permission.
    React.useEffect(() => {
      if (!canImport) setImportDraft(undefined);
    }, [canImport]);
    function openImport(value: string, opener: 'add' | 'query') {
      setImportDraft({
        name: selected ? '' : value,
        opener,
      });
    }
    function addFrom(opener: 'add' | 'query') {
      if (!contactImport) return onAdd;
      return canImport
        ? (value: string) => openImport(value, opener)
        : undefined;
    }
    const add = addFrom('add');
    const candidates = React.useMemo(() => {
      if (!importDraft || contactImport?.candidates)
        return contactImport?.candidates;
      return items
        .filter((item) => item.state === 'visible')
        .map((item) => {
          const phone = contactPhone(item.secondary);
          const email = contactEmail(item.secondary);
          return {
            ...item,
            phones: phone ? [phone] : undefined,
            emails: email ? [email] : undefined,
          };
        });
    }, [importDraft, contactImport?.candidates, items]);

    function closeImport(reason: ContactImportCloseReason) {
      setImportDraft(undefined);
      contactImport?.onClose?.(reason);
      const bar = barRef.current;
      if (!bar) return;
      const button = bar.querySelector<HTMLButtonElement>(
        '[data-action="add"]'
      );
      const input = bar.querySelector<HTMLInputElement>('input');
      requestAnimationFrame(() => {
        if (!bar.isConnected || bar.ownerDocument.visibilityState === 'hidden')
          return;
        // Leave a newly opened detail dialog, or the user's next control, in focus.
        const active = bar.ownerDocument.activeElement;
        if (
          active &&
          active !== bar.ownerDocument.body &&
          active !== button &&
          active !== input
        )
          return;
        const overlays = bar.ownerDocument.querySelectorAll(
          '[role="dialog"][aria-modal="true"], dialog[open]'
        );
        if (Array.from(overlays).some((overlay) => !overlay.contains(bar)))
          return;
        (reason === 'cancel' && importDraft?.opener === 'add' && button
          ? button
          : input
        )?.focus({
          preventScroll: true,
        });
      });
    }
    const pickerEligible = !selected && query.trim().length >= minQueryLength;
    const popupError = error && !onRetry && items.length === 0;
    let pickerFeedback: React.ReactNode;
    if (pickerEligible) {
      if (loading) pickerFeedback = <span role="status">{text.loading}</span>;
      else if (popupError) pickerFeedback = <span role="alert">{error}</span>;
      else if (!error) pickerFeedback = <span role="status">{text.empty}</span>;
    }
    const formatPerson = React.useMemo(
      () => createPersonFormatter(lang, 'medium'),
      [lang]
    );
    const displayNames = React.useMemo(
      () => new Map(sources.map((entry) => [entry.id, entry.label])),
      [sources]
    );
    const activeScope =
      sources.length === 1 || source !== sources[0]?.id
        ? displayNames.get(source)
        : undefined;
    const status = loading
      ? text.loading
      : items.length
        ? text.count(items.length)
        : error
          ? ''
          : text.empty;

    function rowContent(item: EntitySearchItem) {
      if (renderItem) return renderItem(item);
      const { age, birthDate } = formatPerson(item);
      const masked = item.state === 'masked';
      const organization = item.kind === 'organization';
      const sourceLabel = displayNames.get(item.source);
      const actionGrid = picker && !!getItemAction;
      const badge = sourceLabel && (
        <Badge
          size="sm"
          variant={masked ? 'warning' : 'secondary'}
          data-slot="entity-search-source-badge"
          className={cn(
            'text-end break-words',
            actionGrid ? 'max-w-full' : 'max-w-[40%]'
          )}
        >
          {sourceLabel}
        </Badge>
      );
      return (
        <div
          data-slot="entity-search-row"
          data-source={item.source}
          data-state={item.state}
          className="flex min-w-0 items-center gap-3"
        >
          <Avatar
            aria-hidden="true"
            alt=""
            src={masked ? undefined : item.photoUrl}
            name={masked ? undefined : item.label}
            fallback={
              masked ? (
                <LockKeyhole className="size-5" />
              ) : organization ? (
                <Building2 className="size-5" />
              ) : undefined
            }
            className={cn(
              'size-11 shrink-0',
              masked &&
                'bg-warning-100 text-warning-900 dark:bg-warning-900 dark:text-warning-100'
            )}
          />
          <span
            data-slot="entity-search-identity"
            className="min-w-0 flex-1 break-words"
          >
            <span
              data-slot="entity-search-name"
              className="flex min-w-0 items-start font-semibold"
            >
              <bdi dir="auto">{item.label}</bdi>
              {masked && <span className="sr-only">{text.masked}</span>}
            </span>
            <span
              data-slot="entity-search-meta"
              className="text-muted-foreground flex flex-wrap items-baseline gap-x-1.5 text-sm"
            >
              {item.context && (
                <bdi dir="auto" data-slot="entity-search-context">
                  {item.context}
                </bdi>
              )}
              {!masked && item.secondary && (
                <>
                  {item.context && (
                    <span
                      aria-hidden="true"
                      data-slot="entity-search-separator"
                    >
                      ·
                    </span>
                  )}
                  <bdi dir="auto" data-slot="entity-search-secondary">
                    {item.secondary}
                  </bdi>
                </>
              )}
            </span>
            {(age || birthDate) && (
              <span
                data-slot="entity-search-demographics"
                className="text-muted-foreground col-span-2 flex flex-wrap gap-x-3 text-sm"
              >
                {age && (
                  <span>
                    {text.age} <bdi>{age}</bdi>
                  </span>
                )}
                {birthDate && (
                  <span>
                    {text.birthDate}{' '}
                    <time dateTime={item.birthDate}>{birthDate}</time>
                  </span>
                )}
              </span>
            )}
            {actionGrid && badge}
          </span>
          {!actionGrid && badge}
          {!picker && (
            <ChevronRight
              aria-hidden
              className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
            />
          )}
        </div>
      );
    }

    return (
      <section
        ref={ref}
        lang={lang}
        dir={dir}
        data-mode={mode}
        data-picker-appearance={picker ? pickerAppearance : undefined}
        aria-label={picker ? undefined : text.search}
        data-slot="entity-search"
        className={cn(
          'flex min-w-0 flex-col gap-2',
          !picker &&
            'max-sm:min-h-[min(32rem,75dvh,var(--mieweb-visual-viewport-height,100dvh))]',
          className
        )}
        {...rest}
      >
        <EntitySearchToolbar
          picker={picker}
          pill={pill}
          barRef={barRef}
          popupBoundaryRef={popupBoundaryRef}
          dir={dir}
          sources={sources}
          source={source}
          onSourceChange={onSourceChange}
          onAdd={add}
          addOpensDialog={canImport}
          query={query}
          actions={actions}
          labels={text}
          className={classNames?.controls}
        >
          {(inputClassName) =>
            picker ? (
              <Autocomplete
                items={pickerEligible && !loading ? items : []}
                getItemKey={itemKey}
                renderItem={rowContent}
                getItemAction={getItemAction}
                value={query}
                onValueChange={onQueryChange}
                onSelect={onSelect}
                clearOnSelect={false}
                dismissOnEnter
                minQueryLength={minQueryLength}
                emptyMessage={pickerFeedback}
                listLabel={text.results}
                popupAnchorRef={pill ? barRef : undefined}
                popupBoundaryRef={popupBoundaryRef}
                aria-label={fieldLabel}
                required={required}
                disabled={disabled}
                lang={lang}
                dir={dir}
                placeholder={text.placeholder ?? text.search}
                inputClassName={inputClassName}
                inputProps={{ dir: 'auto', spellCheck: false, ...nativeProps }}
                createLabel={add ? () => text.add : undefined}
                onCreate={
                  !pill && pickerEligible && !loading && !error
                    ? addFrom('query')
                    : undefined
                }
              />
            ) : (
              <Input
                {...nativeProps}
                required={required}
                disabled={disabled}
                type="search"
                dir="auto"
                aria-label={fieldLabel}
                placeholder={text.placeholder ?? text.search}
                value={query}
                onChange={(event) => onQueryChange(event.currentTarget.value)}
                autoComplete="off"
                spellCheck={false}
                className={inputClassName}
              />
            )
          }
        </EntitySearchToolbar>
        {canImport && contactImport && importDraft !== undefined && (
          <ContactImportDialog
            {...contactImport}
            locale={contactImport.locale ?? lang}
            dir={contactImport.dir ?? dir}
            title={contactImport.title ?? text.add}
            initialName={importDraft.name}
            candidates={candidates}
            onViewExisting={
              contactImport.onViewExisting ??
              ((candidate) => {
                const match = items.find(
                  (item) =>
                    item.source === candidate.source &&
                    item.ref === candidate.ref &&
                    item.state === 'visible' &&
                    (item.expiresAt === undefined ||
                      Date.parse(item.expiresAt) > Date.now())
                );
                if (!match) return false;
                onSelect(match);
                return true;
              })
            }
            onClose={closeImport}
          />
        )}
        {!picker && (
          <div
            data-slot="entity-search-summary"
            data-empty={(!items.length && !error) || undefined}
            className={cn(
              'flex min-w-0 items-center gap-2',
              items.length > 0 && 'justify-between',
              !items.length &&
                !error &&
                'bg-muted min-h-32 flex-col justify-center rounded-lg text-center'
            )}
          >
            {!items.length &&
              !error &&
              (loading ? (
                <LoaderCircle
                  aria-hidden
                  className="text-muted-foreground size-5 motion-safe:animate-spin"
                />
              ) : (
                <SearchX aria-hidden className="text-muted-foreground size-5" />
              ))}
            {items.length > 0 && (
              <h2 className="font-semibold">{text.results}</h2>
            )}
            {activeScope && (
              <Badge
                size="sm"
                variant="secondary"
                data-slot="entity-search-active-source"
                className="min-w-0 break-words sm:hidden"
              >
                {activeScope}
              </Badge>
            )}
            <p
              role="status"
              aria-atomic="true"
              data-slot="entity-search-status"
              className={cn(
                'text-muted-foreground text-sm',
                classNames?.status
              )}
            >
              {status}
            </p>
          </div>
        )}
        {error && (!picker || (pickerEligible && !loading && !popupError)) && (
          <div
            data-slot="entity-search-error"
            className="flex flex-wrap items-center gap-2"
          >
            <AlertCircle
              aria-hidden
              className="text-destructive size-5 shrink-0"
            />
            <div role="alert" className="text-destructive text-sm">
              {error}
            </div>
            {onRetry && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={onRetry}
              >
                {text.retry}
              </Button>
            )}
          </div>
        )}
        {!picker && items.length > 0 && (
          <ul
            aria-label={text.results}
            aria-busy={loading}
            data-slot="entity-search-results"
            className={cn(
              'divide-border border-border max-h-[55dvh] divide-y overflow-y-auto rounded-lg border',
              classNames?.results
            )}
          >
            {items.map((item) => {
              const current =
                selected?.ref === item.ref && selected.source === item.source;
              return (
                <li key={itemKey(item)}>
                  <button
                    type="button"
                    aria-current={current || undefined}
                    onClick={() => onSelect(item)}
                    data-slot="entity-search-item"
                    className={cn(
                      'text-foreground hover:bg-muted focus-visible:ring-ring min-h-11 w-full px-3 py-2.5 text-start focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset',
                      current && 'bg-muted',
                      classNames?.item
                    )}
                  >
                    {rowContent(item)}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }
);
