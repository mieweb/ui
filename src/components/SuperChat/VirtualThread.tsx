/**
 * VirtualThread — windowed (virtualized) message list for {@link SuperChat}.
 *
 * Renders only the rows near the viewport using `@tanstack/react-virtual` with
 * dynamic measurement, so a thread of thousands of messages mounts ~20-30 DOM
 * subtrees instead of all of them. This keeps first render, memory, and the
 * Markdown parse cost bounded by what is on screen rather than by the total
 * history length.
 *
 * Opt-in via the `virtualized` prop on `SuperChat`/`SuperChatInbox`. The
 * non-virtualized path remains the default for short threads, where the extra
 * absolute-positioning machinery is unnecessary.
 */

import * as React from 'react';
import { useVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import type { SuperChatMessage } from './types';

/** What a remounted thread needs to come back on the same rows. */
export interface VirtualThreadLayout {
  /** Whose rows these are (see {@link VirtualThreadProps.layoutKey}). */
  key?: string;
  measurements: VirtualItem[];
  offset: number;
}

export interface VirtualThreadProps {
  /** The messages to render, already sorted in display order. */
  items: SuperChatMessage[];
  /** Use the ordinary thread's row, including its revision and action state. */
  renderMessageRow: (message: SuperChatMessage) => React.ReactNode;
  /**
   * Host-owned ref for the scroll container. {@link SuperChat} owns all
   * scroll anchoring (bottom-pinning, jump-to-bottom) through this ref.
   */
  scrollRef: React.RefObject<HTMLDivElement | null>;
  /** Host-owned ref for the inner sizer — its growth re-pins the scroll. */
  contentRef: React.RefObject<HTMLDivElement | null>;
  /**
   * Host-owned store for the measured rows and scroll offset, kept across
   * remounts (the media view unmounts the thread) so the thread comes back
   * on the same rows instead of fresh estimates.
   */
  layoutRef?: React.RefObject<VirtualThreadLayout | undefined>;
  /**
   * Whose rows the thread shows (SuperChat: the conversation and its order).
   * A stored layout under another key is someone else's rows, so it isn't
   * reused.
   */
  layoutKey?: string;
  /** Props forwarded to the scroll container (role/aria/tabIndex/className). */
  containerProps: React.HTMLAttributes<HTMLDivElement> & {
    'data-slot'?: string;
  };
}

export function VirtualThread({
  items,
  renderMessageRow,
  scrollRef,
  contentRef,
  layoutRef,
  layoutKey,
  containerProps,
}: VirtualThreadProps) {
  const [initialLayout] = React.useState(() =>
    layoutRef?.current?.key === layoutKey ? layoutRef?.current : undefined
  );
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    // Rough first guess; real heights are measured via measureElement.
    estimateSize: () => 88,
    overscan: 10,
    getItemKey: (index) => items[index]?.id ?? index,
    initialMeasurementsCache: initialLayout?.measurements,
    initialOffset: initialLayout?.offset,
  });
  React.useEffect(
    () => () => {
      if (layoutRef)
        layoutRef.current = {
          key: layoutKey,
          measurements: virtualizer.takeSnapshot(),
          offset: virtualizer.scrollOffset ?? 0,
        };
    },
    [layoutRef, layoutKey, virtualizer]
  );

  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div {...containerProps} ref={scrollRef}>
      <div
        ref={contentRef}
        style={{
          height: virtualizer.getTotalSize(),
          position: 'relative',
          width: '100%',
        }}
      >
        {virtualItems.map((virtualRow) => {
          const message = items[virtualRow.index];
          if (!message) return null;
          return (
            <div
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              style={{
                position: 'absolute',
                top: 0,
                insetInlineStart: 0,
                width: '100%',
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              {/* Bottom padding stands in for the non-virtual `space-y-4` gap
                  and is included in the measured height. */}
              <div className="pb-4">{renderMessageRow(message)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
