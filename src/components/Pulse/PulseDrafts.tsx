'use client';

import * as React from 'react';
import type {
  DraftFilter,
  DraftSummary,
  PulseClient,
} from '@mieweb/pulse-embed';
import { useDrafts, usePulseAvailability } from '@mieweb/pulse-embed/react';
import { Film } from 'lucide-react';

import { cn } from '../../utils/cn';
import { useMessages } from '../../utils/messages';
import { Button } from '../Button';

export interface PulseDraftsProps extends Omit<
  React.HTMLAttributes<HTMLUListElement>,
  'onSelect' | 'children'
> {
  /**
   * Defaults to the configured page client. Mount after setAccount and key
   * the owning subtree by its namespace. Unmount before signing out.
   */
  client?: PulseClient;
  /** Pass contextKey to scope the list to one host record. */
  filter?: DraftFilter;
  /** The host decides whether to preview, edit or act on a draft. */
  onSelect: (draft: DraftSummary) => void;
  /** Shown when this host has no native drafts API. */
  fallback?: React.ReactNode;
  labels?: Partial<
    Record<'loading' | 'error' | 'retry' | 'empty' | 'list', string>
  >;
}

const DraftList = React.forwardRef<
  HTMLUListElement,
  Omit<PulseDraftsProps, 'fallback'>
>(function DraftList(
  { client, filter, onSelect, labels, className, ...props },
  ref
) {
  const m = useMessages();
  const { data, loading, error, refresh } = useDrafts(filter, client);
  if (error) {
    return (
      <div role="alert">
        {labels?.error ?? m('Could not load video drafts.')}
        <Button
          type="button"
          variant="link"
          onClick={refresh}
          disabled={loading}
        >
          {labels?.retry ?? m('Try again')}
        </Button>
      </div>
    );
  }
  if (!data)
    return (
      <span role="status">{labels?.loading ?? m('Loading video drafts…')}</span>
    );
  if (!data.length)
    return (
      <span role="status">{labels?.empty ?? m('No video drafts yet.')}</span>
    );
  return (
    <ul
      ref={ref}
      className={cn('flex min-w-0 flex-col gap-2', className)}
      aria-label={labels?.list ?? m('Video drafts')}
      aria-busy={loading}
      {...props}
    >
      {data.map((draft) => (
        <li key={draft.id}>
          <Button
            type="button"
            variant="outline"
            fullWidth
            className="justify-start"
            leftIcon={<Film aria-hidden size={18} />}
            onClick={() => onSelect(draft)}
          >
            <bdi>{draft.name}</bdi>
          </Button>
        </li>
      ))}
    </ul>
  );
});

/** Subscribe to drafts only when the current facade advertises the data API. */
export const PulseDrafts = React.forwardRef<HTMLUListElement, PulseDraftsProps>(
  function PulseDrafts({ fallback, ...props }, ref) {
    const { available, info, loading } = usePulseAvailability(props.client);
    if (loading) return null;
    if (!available || !info?.methods.includes('listDrafts'))
      return <>{fallback}</>;
    return <DraftList {...props} ref={ref} />;
  }
);

PulseDrafts.displayName = 'PulseDrafts';
