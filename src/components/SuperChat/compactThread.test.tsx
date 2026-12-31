import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatTime } from './parts';
import { SuperChat } from './SuperChat';
import { SuperChatInbox } from './SuperChatInbox';
import type { SuperChatConversation, SuperChatMessage } from './types';

const first = {
  id: '1',
  participantId: 'sam',
  text: 'Ready?',
  time: '2026-12-08T23:58:00',
};
const second = {
  ...first,
  id: '2',
  text: 'Hello?',
  time: '2026-12-08T23:59:00',
};
const tomorrow = {
  ...first,
  id: '3',
  text: 'Morning!',
  time: '2026-12-09T00:01:00',
};
const conversation: SuperChatConversation = {
  id: 'plans',
  title: 'Plans',
  participants: [
    { id: 'sam', kind: 'human', name: 'Sam' },
    { id: 'lee', kind: 'human', name: 'Lee' },
  ],
  thread: [first, second, tomorrow],
};

describe('compact SuperChat threads', () => {
  let width: number;
  beforeEach(() => {
    width = 390;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
      function (this: HTMLElement) {
        return this.dataset.slot === 'superchat-thread-viewport' ? width : 0;
      }
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('groups consecutive messages until local midnight and restores authors on wider panes', () => {
    let resize!: () => void;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private callback: () => void) {}
        observe(target: HTMLElement) {
          if (target.dataset.slot === 'superchat-thread-viewport')
            resize = this.callback;
        }
        unobserve() {}
        disconnect() {}
      }
    );
    render(<SuperChat conversation={conversation} showHeader={false} />);
    const rows = screen.getAllByRole('article');
    const authors = () => rows.map((row) => !!within(row).queryByText('Sam'));
    expect(authors()).toEqual([true, false, true]);
    expect(rows[1].querySelector('[data-slot="avatar"]')).toBeNull();
    const time = formatTime(second.time);
    expect(within(rows[1]).getByText(time)).toBeVisible();
    expect(rows[1]).toHaveAccessibleName(`Sam, ${time}`);
    expect(
      within(rows[1]).getByRole('button', { name: 'Copy message' })
    ).toBeEnabled();

    width = 640;
    act(() => resize());
    expect(authors()).toEqual([true, true, true]);
    expect(rows[1].querySelector('[data-slot="avatar"]')).toBeInTheDocument();
  });

  it('shows the author on the first displayed message of a newest-first group', () => {
    render(<SuperChat conversation={conversation} order="desc" />);
    const [, latest, earlier] = screen.getAllByRole('article');
    expect(within(latest).getByText('Sam')).toBeVisible();
    expect(within(earlier).queryByText('Sam')).toBeNull();
  });

  it.each<Partial<SuperChatMessage>>([
    { participantId: 'lee' },
    { type: 'system' },
    { type: 'ref', ref: { refType: 'doc', refId: 'note', title: 'Note' } },
  ])('starts a new group after %o', (change) => {
    const between = { ...first, id: 'between', text: 'Update', ...change };
    render(
      <SuperChat
        conversation={{ ...conversation, thread: [first, between, second] }}
      />
    );
    expect(
      within(screen.getAllByRole('article').at(-1)!).getByText('Sam')
    ).toBeVisible();
  });

  it('repeats only marked day labels on inbox hover and focus, and only when enabled', () => {
    const day = {
      ...first,
      id: 'day',
      type: 'system' as const,
      dayDivider: true,
      text: 'mar. 8 déc.',
    };
    const notice = {
      ...tomorrow,
      id: 'notice',
      type: 'system' as const,
      text: 'Lee joined',
    };
    const conversations = [
      { ...conversation, thread: [day, first, notice, tomorrow] },
    ];
    const inbox = (enabled: boolean) => (
      <SuperChatInbox
        conversations={conversations}
        showSidebar={false}
        floatingDate={enabled}
      />
    );
    const { container, rerender } = render(inbox(false));
    const badge = () =>
      container.querySelector<HTMLElement>(
        '[data-slot="superchat-floating-date"]'
      );
    const hover = () =>
      fireEvent.pointerOver(
        screen
          .getAllByRole('article')[0]
          .querySelector('[data-slot="superchat-message-meta"]')!
      );
    hover();
    expect(badge()).toBeNull();

    rerender(inbox(true));
    const content = screen.getByRole('log').firstElementChild!;
    let offset = 0;
    Array.from(content.children).forEach((row, index) => {
      row.getBoundingClientRect = () =>
        new window.DOMRect(0, 16 + index * 60 - offset, 390, 52);
    });
    // No duplicate while the date still travels with the first post.
    hover();
    expect(badge()).toBeNull();
    offset = 80;
    hover();
    expect(badge()).toHaveTextContent(day.text);
    expect(
      screen.getByRole('article', { name: /mar. 8 déc./ })
    ).toHaveTextContent(first.text);
    expect(screen.getByRole('log')).not.toContainElement(badge());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(badge()).toBeNull();

    const actions = screen.getAllByRole('button', { name: 'Copy message' });
    act(() => actions[0].focus());
    expect(badge()).toHaveTextContent(day.text);
    act(() => actions[1].focus());
    expect(badge()).toBeNull();
  });
});
