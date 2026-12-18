import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithTheme } from '../../test/test-utils';
import { OrderCard } from '../OrderCard/OrderCard';
import { OrderList } from './OrderList';

describe('OrderList and OrderCard', () => {
  it('identifies the active filter, search field and the exact order a button opens', () => {
    const onView = vi.fn();
    const onClick = vi.fn();
    renderWithTheme(
      <OrderList
        orders={['AB12']}
        activeTab="expired"
        tabs={[{ id: 'expired', label: 'Vencidos', statuses: ['expired'] }]}
        showSearch
        labels={{ list: 'Mis pedidos', filters: 'Filtros' }}
        searchPlaceholder="Buscar pedidos"
        getOrderStatus={() => 'expired'}
        renderOrder={(id) => (
          <OrderCard
            id={id}
            orderNumber={id}
            status="expired"
            employee={{ id: 'self', firstName: 'Tú', lastName: '' }}
            services={[{ id: 'physical', name: 'Examen' }]}
            labels={{
              status: 'Vencido',
              services: 'Servicios',
              viewDetails: 'Ver detalles',
            }}
            locale="es"
            createdAt={new Date(2025, 5, 1)}
            onView={onView}
            onClick={onClick}
          />
        )}
      />
    );
    expect(screen.getByRole('region', { name: 'Mis pedidos' })).toBeVisible();
    expect(
      screen.getByRole('button', { name: /Vencidos/, pressed: true })
    ).toBeVisible();
    expect(
      screen.getByRole('textbox', { name: 'Buscar pedidos' })
    ).toBeVisible();
    expect(screen.getByText('Vencido')).toBeVisible();
    expect(screen.getByText('Servicios (1)')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles #AB12' }));
    expect(onView).toHaveBeenCalledWith('AB12');
    expect(onClick).not.toHaveBeenCalled();
  });
});
