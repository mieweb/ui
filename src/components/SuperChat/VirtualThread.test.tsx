import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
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

  it.each(['asc', 'desc'] as const)(
    'handles a page inserted after a retained day label (%s)',
    (order) => {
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
        const earlier = { ...items[0], id: 'earlier' };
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
        rerender(renderPage([earlier, ...items]));
        if (order === 'asc') {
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

  it('ignores rows stored under another key', () => {
    const { container } = render(
      <Thread layoutKey="second" layout={stored('first')} />
    );
    expect(height(container)).toBe(`${items.length * ESTIMATE}px`);
  });
});
