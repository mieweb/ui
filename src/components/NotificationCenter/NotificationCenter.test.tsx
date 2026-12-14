import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { NotificationCenter, type Notification } from './NotificationCenter';

const notice: Notification = {
  id: 'n1',
  type: 'message',
  title: 'New order message',
  message: 'Open the conversation.',
  timestamp: '2026-01-01T12:00:00Z',
  isRead: false,
};

function setup(item: Notification = notice) {
  const onNotificationClick = vi.fn();
  const onMarkRead = vi.fn();
  const onDismiss = vi.fn();
  renderWithTheme(
    <NotificationCenter
      notifications={[item]}
      onNotificationClick={onNotificationClick}
      onMarkRead={onMarkRead}
      onDismiss={onDismiss}
    />
  );
  return {
    onNotificationClick,
    onMarkRead,
    onDismiss,
    user: userEvent.setup(),
  };
}

describe('NotificationCenter', () => {
  it.each(['{Enter}', ' '])(
    'dismiss with %s never opens or marks the item read',
    async (key) => {
      const { onNotificationClick, onMarkRead, onDismiss, user } = setup();
      const dismiss = screen.getByRole('button', { name: /dismiss/i });
      dismiss.focus();
      await user.keyboard(key);
      expect(onNotificationClick).not.toHaveBeenCalled();
      expect(onMarkRead).not.toHaveBeenCalled();
      expect(onDismiss).toHaveBeenCalledExactlyOnceWith(notice.id);
    }
  );

  it.each(['{Enter}', ' '])(
    'open with %s activates a single native button exactly once',
    async (key) => {
      const { onNotificationClick, onMarkRead, onDismiss, user } = setup();
      const open = screen.getByRole('button', { name: /New order message/ });
      expect(open.tagName).toBe('BUTTON');
      expect(open.querySelector('button,[role=button]')).toBeNull();
      await user.tab();
      expect(open).toHaveFocus();
      await user.keyboard(key);
      expect(onNotificationClick).toHaveBeenCalledExactlyOnceWith(notice);
      expect(onMarkRead).toHaveBeenCalledExactlyOnceWith(notice.id);
      expect(onDismiss).not.toHaveBeenCalled();
    }
  );
});

describe('NotificationCenter host controls', () => {
  it('keeps static notices out of the tab order and names the dismiss action', () => {
    renderWithTheme(
      <NotificationCenter notifications={[notice]} onDismiss={vi.fn()} />
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button')).toHaveAccessibleDescription(
      notice.title
    );
  });

  it('localizes actions, badges, dates and counts independently of the visible page', async () => {
    const open = vi.fn();
    const all = vi.fn();
    const user = userEvent.setup();
    renderWithTheme(
      <NotificationCenter
        notifications={[
          {
            ...notice,
            priority: 'urgent',
            actionLabel: 'Abrir',
            timestamp: new Date(Date.now() - 2 * 60000),
          },
        ]}
        labels={{
          title: 'Avisos',
          markAllRead: 'Marcar todos',
          clearAll: 'Borrar todos',
          dismiss: 'Descartar',
          unread: 'Nuevos',
          seeAll: 'Ver más',
          urgent: 'Urgente',
        }}
        locale="es"
        unreadCount={81}
        seeAllVisibility="always"
        onMarkRead={vi.fn()}
        onNotificationClick={open}
        onDismiss={vi.fn()}
        onMarkAllRead={vi.fn()}
        onClearAll={vi.fn()}
        onSeeAll={all}
      />
    );
    expect(screen.getByRole('heading', { name: 'Avisos' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(/Nuevos\s*81/);
    expect(screen.getByText('Urgente')).toBeVisible();
    expect(screen.getByText(/hace 2/)).toBeVisible();
    for (const name of ['Marcar todos', 'Borrar todos', 'Descartar']) {
      expect(screen.getByRole('button', { name })).toBeVisible();
    }
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(open).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Ver más' }));
    expect(all).toHaveBeenCalledTimes(1);
  });

  it('marks an unread row without opening it and removes a read-only row from the tab order', async () => {
    const read = vi.fn();
    const user = userEvent.setup();
    const { rerender } = renderWithTheme(
      <NotificationCenter
        notifications={[notice]}
        onMarkRead={read}
        onSeeAll={vi.fn()}
      />
    );
    await user.click(screen.getByRole('button', { name: notice.title }));
    expect(read).toHaveBeenCalledExactlyOnceWith('n1');
    rerender(
      <NotificationCenter
        notifications={[{ ...notice, isRead: true }]}
        onMarkRead={read}
        onSeeAll={vi.fn()}
      />
    );
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('does not submit an enclosing form or mark a previously read item twice', async () => {
    const read = vi.fn(),
      open = vi.fn(),
      submit = vi.fn();
    const user = userEvent.setup();
    renderWithTheme(
      <form onSubmit={submit}>
        <NotificationCenter
          notifications={[{ ...notice, isRead: true, timestamp: 'invalid' }]}
          onMarkRead={read}
          onNotificationClick={open}
        />
      </form>
    );
    await user.click(screen.getByRole('button', { name: notice.title }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
  });
});

describe('NotificationCenter focus recovery', () => {
  const items = [notice, { ...notice, id: 'n2', title: 'New reply' }];
  const renderCenter = (notifications: Notification[]) => (
    <NotificationCenter
      notifications={notifications}
      onDismiss={vi.fn()}
      onNotificationClick={vi.fn()}
      onSeeAll={vi.fn()}
      seeAllVisibility="always"
    />
  );

  it('keeps keyboard focus in the list and then on history when an action removes the focused row', async () => {
    const { rerender } = renderWithTheme(renderCenter(items));
    const user = userEvent.setup();
    const buttons = screen.getAllByRole('button', { name: /Dismiss/ });
    buttons[0].focus();
    await user.keyboard('{Enter}');
    rerender(renderCenter(items.slice(1)));
    expect(buttons[1]).toHaveFocus();
    rerender(renderCenter([]));
    expect(screen.getByRole('button', { name: /See all/ })).toHaveFocus();
  });

  it('respects focus moved elsewhere before a late update', () => {
    const view = (notifications: Notification[]) => (
      <>
        <button type="button">Outside</button>
        {renderCenter(notifications)}
      </>
    );
    const { rerender } = renderWithTheme(view(items));
    screen.getAllByRole('button', { name: /Dismiss/ })[0].focus();
    screen.getByText('Outside').focus();
    rerender(view([]));
    expect(screen.getByText('Outside')).toHaveFocus();
  });

  it('focuses the heading after the last notice disappears without a history action', () => {
    const { rerender } = renderWithTheme(
      <NotificationCenter notifications={[notice]} onDismiss={vi.fn()} />
    );
    screen.getByRole('button', { name: /Dismiss/ }).focus();
    rerender(<NotificationCenter notifications={[]} onDismiss={vi.fn()} />);
    expect(
      screen.getByRole('heading', { name: 'Notifications' })
    ).toHaveFocus();
  });
});
