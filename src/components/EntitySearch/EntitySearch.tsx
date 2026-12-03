'use client';

import * as React from 'react';
import { Building2, LockKeyhole, Plus, UserRound } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Autocomplete } from '../Autocomplete';
import { Button } from '../Button';
import { Input, inputVariants } from '../Input';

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
}

export interface EntitySearchSource {
  id: string;
  label: string;
}

export interface EntitySearchLabels {
  search: string;
  source: string;
  results: string;
  add: string;
  retry: string;
  loading: string;
  empty: string;
  masked: string;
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
      ...rest
    },
    ref
  ) {
    const text = { ...defaultEntitySearchLabels, ...labels };
    const picker = mode === 'picker';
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
      const masked = item.state === 'masked';
      const Icon = masked
        ? LockKeyhole
        : item.kind === 'organization'
          ? Building2
          : item.kind === 'person'
            ? UserRound
            : undefined;
      return (
        <span className="flex min-w-0 items-center gap-3">
          {Icon && (
            <Icon
              aria-hidden
              className="text-muted-foreground size-5 shrink-0"
            />
          )}
          <span className="min-w-0 flex-1 break-words">
            <bdi dir="auto" className="block font-medium">
              {item.label}
            </bdi>
            {masked && <span className="sr-only">{text.masked}</span>}
            {item.context && (
              <bdi dir="auto" className="text-muted-foreground block text-sm">
                {item.context}
              </bdi>
            )}
          </span>
          {displayNames.has(item.source) && (
            <span className="text-muted-foreground max-w-[40%] text-end text-xs break-words">
              {displayNames.get(item.source)}
            </span>
          )}
        </span>
      );
    }

    return (
      <section
        ref={ref}
        aria-label={text.search}
        data-slot="entity-search"
        className={cn(
          'flex min-w-0 flex-col gap-2',
          !picker && 'max-sm:min-h-[min(32rem,75dvh)]',
          className
        )}
        {...rest}
      >
        <div
          data-slot="entity-search-controls"
          className={cn(
            'bg-background flex flex-wrap items-end gap-2',
            !picker &&
              'max-sm:border-border max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:order-last max-sm:mt-auto max-sm:border-t max-sm:py-2 max-sm:pb-[max(0.5rem,env(safe-area-inset-bottom))]',
            classNames?.controls
          )}
        >
          <div className="min-w-0 flex-[2_1_12rem]">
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
                label={text.search}
                inputClassName="min-h-11"
                inputProps={{ dir: 'auto', spellCheck: false }}
                createLabel={onAdd ? () => text.add : undefined}
                onCreate={onAdd}
              />
            ) : (
              <Input
                type="search"
                dir="auto"
                label={text.search}
                value={query}
                onChange={(event) => onQueryChange(event.currentTarget.value)}
                autoComplete="off"
                spellCheck={false}
                className="min-h-11"
              />
            )}
          </div>
          {sources.length > 0 && (
            <div className="min-w-0 flex-[1_1_8rem]">
              <label
                htmlFor={sourceId}
                className="text-foreground mb-1.5 block text-sm font-medium"
              >
                {text.source}
              </label>
              <select
                id={sourceId}
                value={source}
                onChange={(event) => onSourceChange(event.currentTarget.value)}
                className={cn(inputVariants(), 'min-h-11')}
              >
                {sources.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {!picker && onAdd && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              leftIcon={<Plus aria-hidden className="size-4" />}
              onClick={() => onAdd(query)}
            >
              {text.add}
            </Button>
          )}
          {actions}
        </div>
        <p
          role="status"
          aria-atomic="true"
          data-slot="entity-search-status"
          className={cn('text-muted-foreground text-sm', classNames?.status)}
        >
          {status}
        </p>
        {error && (
          <div className="flex flex-wrap items-center gap-2">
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
                      'text-foreground hover:bg-muted focus-visible:ring-ring min-h-11 w-full px-3 py-2 text-start focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset',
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
