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
  renderMessageRow: (
    message: SuperChatMessage,
    index: number
  ) => React.ReactNode;
  /** Match the regular thread's row gaps inside each measured item. */
  compact?: boolean;
  /** In newest-first mode insertions at the start are new messages. */
  order: 'asc' | 'desc';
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
  compact,
  order,
  scrollRef,
  contentRef,
  layoutRef,
  layoutKey,
  containerProps,
}: VirtualThreadProps) {
  const [initialLayout] = React.useState(() =>
    layoutRef?.current?.key === layoutKey ? layoutRef?.current : undefined
  );
  // Preserve a visible post, even if the first day marker moved to the
  // beginning of an older page. scrollToIndex tracks changing measurements.
  const previous = React.useRef<
    { rows: VirtualItem[]; items: SuperChatMessage[]; key?: string } | undefined
  >(undefined);
  const anchor = React.useMemo(() => {
    const last = previous.current;
    if (
      !last ||
      last.key !== layoutKey ||
      order === 'desc' ||
      items.length <= last.items.length
    )
      return;
    const top = scrollRef.current?.scrollTop ?? 0;
    // Select the reader's post before comparing indices. A later arrival
    // can shift rows in the overscan window without moving this post.
    const row = last.rows.find(
      (r) => r.end > top && !last.items[r.index]?.dayDivider
    );
    if (!row || items[row.index]?.id === row.key) return;
    const index = items.findIndex((item) => item.id === row.key);
    if (index <= row.index) return;
    // The sender header can shrink above the visible text when posts group.
    // Track the bottom of the retained post via the start of the next row.
    return { index: index + 1, inset: row.end - top };
  }, [items, layoutKey, order, scrollRef]);
  const virtualizer = useVirtualizer({
    // Keep the retained keys in the mounted window during the prepend.
    anchorTo: anchor ? 'end' : 'start',
    scrollPaddingStart: anchor?.inset ?? 0,
    // A zero-height end marker lets scrollToIndex track the bottom of a
    // tall final message while the inserted rows are still being measured.
    count: items.length + 1,
    getScrollElement: () => scrollRef.current,
    // Rough first guess; real heights are measured via measureElement.
    estimateSize: (index) => (index === items.length ? 0 : 88),
    overscan: 10,
    getItemKey: React.useCallback(
      (index: number) => items[index]?.id ?? -1,
      [items]
    ),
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

  React.useLayoutEffect(() => {
    if (anchor) virtualizer.scrollToIndex(anchor.index, { align: 'start' });
  }, [anchor, virtualizer]);
  React.useLayoutEffect(() => {
    previous.current = {
      rows: virtualItems,
      items,
      key: layoutKey,
    };
  });

  return (
    <div {...containerProps} ref={scrollRef}>
      <div
        ref={contentRef}
        // The sizer and rows must move in the same frame as scroll anchoring.
        className="motion-reduce:transition-none"
        style={{
          height: virtualizer.getTotalSize(),
          position: 'relative',
          width: '100%',
        }}
      >
        {virtualItems.map((virtualRow) => {
          const message = items[virtualRow.index];
          if (!message) return null; // The end marker has no DOM or gap.
          return (
            <div
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className="motion-reduce:transition-none"
              style={{
                position: 'absolute',
                top: 0,
                insetInlineStart: 0,
                width: '100%',
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              <div
                className={
                  compact
                    ? virtualRow.index < items.length - 1
                      ? 'pb-2'
                      : undefined
                    : 'pb-4'
                }
              >
                {renderMessageRow(message, virtualRow.index)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
