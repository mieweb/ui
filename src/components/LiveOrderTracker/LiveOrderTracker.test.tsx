import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { LiveOrderTracker, type LiveOrderItem } from './LiveOrderTracker';

describe('LiveOrderTracker', () => {
  it('keeps translated status, time and keyboard navigation together', () => {
    const order: LiveOrderItem = {
      id: 'abc',
      orderNumber: '123',
      status: 'order_sent',
      employeeName: 'María',
      isFresh: true,
      updatedAt: new Date(Date.now() - 600000),
    };
    const onOrderClick = vi.fn();
    renderWithTheme(
      <LiveOrderTracker
        orders={[order]}
        columns={['order_sent', 'order_completed']}
        onOrderClick={onOrderClick}
        locale="es"
        labels={{
          status: { order_sent: 'Enviada', order_completed: 'Completada' },
          order: (item, status) =>
            `Orden ${item.orderNumber}, ${item.employeeName}, ${status}`,
          column: (status, count) => `${status} (${count})`,
          empty: 'Sin órdenes',
          recentlyUpdated: 'Actualizada recientemente',
        }}
      />
    );
    expect(
      screen.getByRole('group', { name: 'Enviada (1)' })
    ).toHaveTextContent(/hace 10/);
    expect(
      screen.getByRole('group', { name: 'Completada (0)' })
    ).toHaveTextContent('Sin órdenes');
    expect(screen.getByTitle('Actualizada recientemente')).toBeInTheDocument();
    const card = screen.getByRole('button', {
      name: 'Orden 123, María, Enviada',
    });
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(onOrderClick).toHaveBeenCalledExactlyOnceWith(order);
  });
});
