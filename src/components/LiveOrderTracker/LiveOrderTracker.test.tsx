import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { LiveOrderTracker, type LiveOrderItem } from './LiveOrderTracker';

describe('LiveOrderTracker', () => {
  it.each([false, true])(
    'uses the requested number of columns while loading is %s',
    (loading) => {
      const columns: LiveOrderItem['status'][] = [
        'order_sent',
        'order_accepted',
        'order_in_progress',
        'order_results_ready',
        'order_completed',
        'order_refused',
      ];
      const view = renderWithTheme(
        <LiveOrderTracker columns={columns} orders={[]} loading={loading} />
      );
      for (let count = 1; count <= 6; count++) {
        view.rerender(
          <LiveOrderTracker
            columns={columns.slice(0, count)}
            orders={[]}
            loading={loading}
          />
        );
        const grid = view.container.querySelector('.grid')!;
        expect(grid.children).toHaveLength(count);
        expect(grid.classList.contains('sm:grid-cols-2')).toBe(count >= 2);
        expect(grid.classList.contains('lg:grid-cols-3')).toBe(count >= 3);
        expect(
          [...grid.classList].filter((value) =>
            value.startsWith('xl:grid-cols-')
          )
        ).toEqual(count > 3 ? ['xl:grid-cols-' + count] : []);
      }
    }
  );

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
    expect(screen.queryByText(/no orders/i)).toBeNull();
    expect(screen.getByTitle('Actualizada recientemente')).toBeInTheDocument();
    const card = screen.getByRole('button', {
      name: 'Orden 123, María, Enviada',
    });
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(onOrderClick).toHaveBeenCalledExactlyOnceWith(order);
  });
});
