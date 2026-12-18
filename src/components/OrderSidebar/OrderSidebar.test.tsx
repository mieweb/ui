import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithTheme } from '../../test/test-utils';
import { OrderSidebar } from './OrderSidebar';

describe('OrderSidebar', () => {
  it('moves focus inside, cycles through actions, closes with Escape and restores the trigger', () => {
    const close = vi.fn();
    const makeSidebar = (open: boolean) => (
      <div>
        <button type="button">View order</button>
        <OrderSidebar
          open={open}
          onClose={close}
          actions={[{ id: 'new', label: 'New order', onClick: vi.fn() }]}
        />
      </div>
    );
    const view = renderWithTheme(makeSidebar(false));
    const trigger = screen.getByRole('button', { name: 'View order' });
    trigger.focus();
    view.rerender(makeSidebar(true));
    const first = screen.getByRole('button', { name: 'Close sidebar' });
    const last = screen.getByRole('button', { name: 'New order' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
    view.rerender(makeSidebar(false));
    expect(trigger).toHaveFocus();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('retains the recorded wall time across device time zones', () => {
    renderWithTheme(
      <OrderSidebar
        open
        locale="en-US"
        showScheduledTime
        scheduledDate="2026-12-17T07:30"
        labels={{ scheduled: 'Clinic time' }}
      />
    );
    expect(screen.getByText('Clinic time')).toBeVisible();
    expect(screen.getByText(/Dec 17, 2026.*7:30.*AM/)).toBeVisible();
  });

  it('localizes labels and dates and omits missing personal fields', () => {
    renderWithTheme(
      <OrderSidebar
        open
        locale="es"
        labels={{
          title: 'Detalles del pedido',
          close: 'Cerrar',
          provider: 'Centro',
          created: 'Creado',
          scheduled: 'Cita',
          notSet: 'Sin fecha',
        }}
        providerName="Clínica del Sol"
        createdAt="2026-06-15"
        scheduledDate="invalid"
      />
    );
    expect(
      screen.getByRole('dialog', { name: 'Detalles del pedido' })
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeVisible();
    expect(screen.getByText('Clínica del Sol')).toBeVisible();
    expect(screen.getByText(/jun.*2026/)).toBeVisible();
    expect(screen.getByText('Sin fecha')).toBeVisible();
    expect(screen.queryByText('Patient')).not.toBeInTheDocument();
    expect(screen.queryByText('Notes')).not.toBeInTheDocument();
  });
});
