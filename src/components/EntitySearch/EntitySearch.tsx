'use client';

import * as React from 'react';
import {
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronRight,
  ListFilter,
  LoaderCircle,
  LockKeyhole,
  Search,
  SearchX,
  UserRoundPlus,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { Autocomplete } from '../Autocomplete';
import { Avatar } from '../Avatar';
import { Badge } from '../Badge';
import { Button } from '../Button';
import { Input, inputVariants } from '../Input';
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
}

export interface EntitySearchSource {
  id: string;
  label: string;
}

export interface EntitySearchLabels {
  search: string;
  placeholder?: string;
  source: string;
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

export interface EntitySearchProps extends Omit<
  React.HTMLAttributes<HTMLElement>,
  'children' | 'onSelect'
> {
  mode?: 'directory' | 'picker';
  /** Ordered, currently permitted rows from the selected source(s). */
  items: EntitySearchItem[];
  query: string;
  onQueryChange: (query: string) => void;
  sources: readonly EntitySearchSource[];
  source: string;
  onSourceChange: (source: string) => void;
  onSelect: (item: EntitySearchItem) => void;
  selected?: Pick<EntitySearchItem, 'source' | 'ref'>;
  loading?: boolean;
  /** May accompany successful rows when only some sources responded. */
  error?: React.ReactNode;
  onRetry?: () => void;
  /** Supplied only when an authorized creation destination is available. */
  onAdd?: (query: string) => void;
  /** Host controls such as starting or ending a Break Glass session. */
  actions?: React.ReactNode;
  renderItem?: (item: EntitySearchItem) => React.ReactNode;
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
      items,
      query,
      onQueryChange,
      sources,
      source,
      onSourceChange,
      onSelect,
      selected,
      loading = false,
      error,
      onRetry,
      onAdd,
      actions,
      renderItem,
      labels,
      classNames,
      className,
      lang,
      ...rest
    },
    ref
  ) {
    const text = { ...defaultEntitySearchLabels, ...labels };
    const picker = mode === 'picker';
    const formatPerson = React.useMemo(
      () => createPersonFormatter(lang, 'medium'),
      [lang]
    );
    const sourceId = React.useId();
    const displayNames = React.useMemo(
      () => new Map(sources.map((entry) => [entry.id, entry.label])),
      [sources]
    );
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
          </span>
          {sourceLabel && (
            <Badge
              size="sm"
              variant={masked ? 'warning' : 'secondary'}
              data-slot="entity-search-source-badge"
              className="max-w-[40%] text-end break-words"
            >
              {sourceLabel}
            </Badge>
          )}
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
        data-mode={mode}
        aria-label={text.search}
        data-slot="entity-search"
        className={cn(
          'flex min-w-0 flex-col gap-2',
          !picker &&
            'max-sm:min-h-[min(32rem,75dvh,var(--mieweb-visual-viewport-height,100dvh))]',
          className
        )}
        {...rest}
      >
        <div
          data-slot="entity-search-controls"
          className={cn(
            'bg-background flex flex-wrap items-end gap-2',
            !picker &&
              'max-sm:border-border max-sm:sticky max-sm:bottom-[var(--mieweb-keyboard-inset,0px)] max-sm:z-10 max-sm:order-last max-sm:mt-auto max-sm:grid max-sm:grid-cols-2 max-sm:border-t max-sm:py-2 max-sm:pb-[max(0.5rem,env(safe-area-inset-bottom))]',
            classNames?.controls
          )}
        >
          <div
            data-slot="entity-search-query"
            className="relative min-w-0 flex-[2_1_12rem]"
          >
            <Search
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 z-10 size-4 -translate-y-1/2"
            />
            {picker ? (
              <Autocomplete
                items={items}
                getItemKey={itemKey}
                renderItem={rowContent}
                value={query}
                onValueChange={onQueryChange}
                onSelect={onSelect}
                clearOnSelect={false}
                minQueryLength={0}
                aria-label={text.search}
                placeholder={text.placeholder ?? text.search}
                inputClassName="min-h-11 ps-10"
                inputProps={{ dir: 'auto', spellCheck: false }}
                createLabel={onAdd ? () => text.add : undefined}
                onCreate={onAdd}
              />
            ) : (
              <Input
                type="search"
                dir="auto"
                aria-label={text.search}
                placeholder={text.placeholder ?? text.search}
                value={query}
                onChange={(event) => onQueryChange(event.currentTarget.value)}
                autoComplete="off"
                spellCheck={false}
                className="min-h-11 ps-10"
              />
            )}
          </div>
          {sources.length > 0 && (
            <div
              data-slot="entity-search-source"
              className="relative min-w-0 flex-[1_1_8rem]"
            >
              <label htmlFor={sourceId} className="sr-only">
                {text.source}
              </label>
              <ListFilter
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
              />
              <select
                id={sourceId}
                value={source}
                onChange={(event) => onSourceChange(event.currentTarget.value)}
                className={cn(
                  inputVariants(),
                  'min-h-11 appearance-none ps-10 pe-9'
                )}
              >
                {sources.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2"
              />
            </div>
          )}
          {!picker && onAdd && (
            <Button
              type="button"
              variant="primary"
              data-action="add"
              className="h-auto min-h-11 px-3 py-2 text-sm [&_[data-slot=button-label]]:whitespace-normal"
              leftIcon={<UserRoundPlus aria-hidden className="size-4" />}
              onClick={() => onAdd(query)}
            >
              {text.add}
            </Button>
          )}
          {actions}
        </div>
        <div
          data-slot="entity-search-summary"
          data-empty={(!items.length && !error && !picker) || undefined}
          className={cn(
            'flex min-w-0 items-center gap-2',
            !picker && items.length > 0 && 'justify-between',
            !picker &&
              !items.length &&
              !error &&
              'bg-muted min-h-32 flex-col justify-center rounded-lg text-center'
          )}
        >
          {!picker &&
            !items.length &&
            !error &&
            (loading ? (
              <LoaderCircle
                aria-hidden
                className="text-muted-foreground size-5 motion-safe:animate-spin"
              />
            ) : (
              <SearchX aria-hidden className="text-muted-foreground size-5" />
            ))}
          {!picker && items.length > 0 && (
            <h2 className="font-semibold">{text.results}</h2>
          )}
          <p
            role="status"
            aria-atomic="true"
            data-slot="entity-search-status"
            className={cn('text-muted-foreground text-sm', classNames?.status)}
          >
            {status}
          </p>
        </div>
        {error && (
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
