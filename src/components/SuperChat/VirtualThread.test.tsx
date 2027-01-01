import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { VirtualThread, type VirtualThreadLayout } from './VirtualThread';
import type { SuperChatMessage } from './types';

const items: SuperChatMessage[] = ['m1', 'm2'].map((id, index) => ({
  id,
  participantId: 'peer',
  text: id,
  time: new Date(Date.UTC(2026, 9, 3, 9, index)).toISOString(),
}));

/** Rows measured 300px tall, each, when the thread was last shown. */
const ROW = 300;
/** VirtualThread's first guess at a row it hasn't measured. */
const ESTIMATE = 88;
const stored = (key: string): VirtualThreadLayout => ({
  key,
  offset: 0,
  measurements: items.map((item, index) => ({
    key: item.id,
    index,
    start: index * ROW,
    end: (index + 1) * ROW,
    size: ROW,
    lane: 0,
  })),
});

function Thread({
  layoutKey,
  layout,
  messages = items,
  order = 'asc',
}: {
  layoutKey: string;
  layout: VirtualThreadLayout;
  messages?: SuperChatMessage[];
  order?: 'asc' | 'desc';
}) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const layoutRef = React.useRef<VirtualThreadLayout | undefined>(layout);
  return (
    <VirtualThread
      items={messages}
      order={order}
      renderMessageRow={(message) => message.text}
      scrollRef={scrollRef}
      contentRef={contentRef}
      layoutRef={layoutRef}
      layoutKey={layoutKey}
      containerProps={{ 'data-slot': 'thread' }}
    />
  );
}

const height = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-slot="thread"] > div')!.style
    .height;

describe('VirtualThread', () => {
  it('comes back on the rows it stored under the same key', () => {
    const { container } = render(
      <Thread layoutKey="first" layout={stored('first')} />
    );
    expect(height(container)).toBe(`${items.length * ROW}px`);
  });

  it.each([
    { order: 'asc', position: 'before' },
    { order: 'desc', position: 'before' },
    { order: 'asc', position: 'after' },
  ] as const)(
    'handles an insertion $position the first visible post with a retained day label ($order)',
    ({ order, position }) => {
      // One visible row and some overscan. The reader is 20px into the
      // divider, which stays first even as the previous page is added.
      const height = vi
        .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
        .mockReturnValue(ROW);
      try {
        const divider: SuperChatMessage = {
          ...items[0],
          id: 'day',
          type: 'system',
          dayDivider: true,
        };
        const incoming = { ...items[0], id: 'incoming' };
        const renderPage = (messages: SuperChatMessage[]) => (
          <Thread
            layoutKey="first"
            layout={stored('first')}
            messages={[divider, ...messages]}
            order={order}
          />
        );
        const { container, rerender } = render(renderPage(items));
        const thread = container.querySelector<HTMLElement>(
          '[data-slot="thread"]'
        )!;
        Object.defineProperty(thread, 'scrollHeight', { value: ROW * 4 });
        thread.scrollTop = 20;
        const scroll = vi.fn();
        thread.scrollTo = scroll;
        // A later post in the overscan window can move without any
        // change above the reader, which must not scroll the thread.
        const next = [...items];
        next.splice(position === 'before' ? 0 : 1, 0, incoming);
        rerender(renderPage(next));
        if (order === 'asc' && position === 'before') {
          // The inserted row starts at its estimate until it is measured.
          expect(scroll).toHaveBeenCalledWith(
            expect.objectContaining({ top: ESTIMATE + 20 })
          );
        } else {
          expect(scroll).not.toHaveBeenCalled();
        }
      } finally {
        height.mockRestore();
      }
    }
  );

  it('keeps the visible text when prepending history groups a tall last post', async () => {
    // The first page has one 600px post. The older row adds 78px but
    // removes the 36px wrapped sender line from the retained post.
    const observe = vi.spyOn(window.ResizeObserver.prototype, 'observe');
    const height = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (this.dataset.index == null) return 400;
        if (this.textContent === 'm1') return 78;
        return this.dataset.index === '0' ? 600 : 564;
      });
    try {
      const page = (messages: SuperChatMessage[]) => (
        <Thread
          layoutKey="first"
          layout={stored('other')}
          messages={messages}
        />
      );
      const { container, rerender } = render(page(items.slice(1)));
      const log = container.querySelector<HTMLElement>('[data-slot="thread"]')!;
      const post = log.querySelector<HTMLElement>('[data-index="0"]')!;
      Object.defineProperty(log, 'scrollHeight', { value: 642 });
      const scroll = vi.fn();
      log.scrollTo = scroll;
      log.scrollTop = 120;
      rerender(page(items));
      // The jsdom observer in test/setup fires once per observe(). Repeat
      // that observation after grouping, then let scrollToIndex reconcile.
      const index = observe.mock.calls.findIndex(([node]) => node === post);
      const observer = observe.mock.contexts[
        index
      ] as globalThis.ResizeObserver;
      act(() => observer.observe(post));
      await waitFor(() =>
        expect(scroll).toHaveBeenLastCalledWith(
          expect.objectContaining({ top: 120 + 78 - 36 })
        )
      );
    } finally {
      observe.mockRestore();
      height.mockRestore();
    }
  });

  it('ignores rows stored under another key', () => {
    const { container } = render(
      <Thread layoutKey="second" layout={stored('first')} />
    );
    expect(height(container)).toBe(`${items.length * ESTIMATE}px`);
  });
});
