import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import {
  RecurringServiceGrid,
  RecurringServiceSetupModal,
  type RecurringServiceSetupModalProps,
} from './RecurringServiceCard';

const service = {
  id: 'schedule',
  serviceName: 'Hearing test',
  serviceId: 'hearing',
  providerId: 'clinic',
  occurrence: 'weekly',
  nextOrder: '2027-01-31',
  quantity: 2,
};
const occurrences = [
  { value: 'weekly', label: 'Semanal' },
  { value: 'daily', label: 'Diaria' },
];

function setup(overrides: Partial<RecurringServiceSetupModalProps> = {}) {
  const props = {
    open: true,
    onClose: vi.fn(),
    onSave: vi.fn(),
    providers: [{ id: 'clinic', name: 'Cedar Clinic' }],
    services: [{ id: 'hearing', name: 'Hearing test' }],
    occurrences,
    schedule: { minDate: '2027-01-15', maxQuantity: 10 },
    showConsentOverride: false,
    initialData: { ...service, overrideConsent: true },
    ...overrides,
  };
  const view = renderWithTheme(<RecurringServiceSetupModal {...props} />);
  return { ...view, props, user: userEvent.setup() };
}

describe('Recurring schedules', () => {
  it('shows the date, quantity and localized interval without edit actions in a read-only grid', () => {
    renderWithTheme(
      <RecurringServiceGrid
        services={[service]}
        occurrences={occurrences}
        labels={{ quantity: 'Cantidad' }}
        formatNextOrder={() => '31 ene 2027'}
      />
    );
    expect(screen.getByText('31 ene 2027')).toBeVisible();
    expect(screen.getByText('Semanal')).toBeVisible();
    expect(screen.getByText('Cantidad')).toBeVisible();
    expect(screen.getByText('2')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('leaves held schedules readable but only allows removal of an editable schedule', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderWithTheme(
      <RecurringServiceGrid
        services={[
          {
            ...service,
            id: 'held',
            serviceName: 'Vision test',
            note: 'Awaiting review',
            readOnly: true,
          },
          service,
        ]}
        onAdd={vi.fn()}
        onDelete={onDelete}
        onEdit={vi.fn()}
        labels={{ add: 'Programar', delete: 'Quitar' }}
      />
    );
    expect(screen.getByText('Awaiting review')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /Vision test/ })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Programar' })).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Quitar Hearing test' })
    );
    expect(onDelete).toHaveBeenCalledWith(service);
  });

  it('blocks invalid first dates and quantities and clears an inherited consent override', async () => {
    const { props, user } = setup({
      labels: { title: 'Review schedule', save: 'Review' },
    });
    expect(
      screen.getByRole('dialog', { name: 'Review schedule' })
    ).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Review' });
    const date = screen.getByLabelText(/first order date/i);
    fireEvent.change(date, { target: { value: '2027-01-14' } });
    expect(save).toBeDisabled();
    fireEvent.change(date, { target: { value: '2027-01-15' } });
    const quantity = screen.getByRole('spinbutton', { name: /quantity/i });
    for (const value of ['', '0', '1.5', '11']) {
      fireEvent.change(quantity, { target: { value } });
      expect(save).toBeDisabled();
    }
    fireEvent.change(quantity, { target: { value: '10' } });
    await user.click(screen.getByRole('combobox', { name: /occurrence/i }));
    await user.click(screen.getByRole('option', { name: 'Diaria' }));
    await user.click(save);
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        occurrence: 'daily',
        quantity: 10,
        nextOrder: '2027-01-15',
        overrideConsent: false,
      })
    );
  });

  it('clears a clinic choice when a ZIP or service changes, even if the clinic appears in both lists', async () => {
    const onPostalCodeChange = vi.fn();
    const onServiceChange = vi.fn();
    const { user } = setup({
      services: [
        { id: 'hearing', name: 'Hearing test' },
        { id: 'vision', name: 'Vision' },
      ],
      providerSearch: {
        postalCode: '85004',
        onPostalCodeChange,
        onServiceChange,
        status: 'One clinic found',
      },
    });
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeEnabled();
    fireEvent.change(screen.getByLabelText(/ZIP code/), {
      target: { value: '85005' },
    });
    expect(onPostalCodeChange).toHaveBeenCalledWith('85005');
    expect(save).toBeDisabled();
    await user.click(screen.getByRole('combobox', { name: /provider/i }));
    await user.click(screen.getByRole('option', { name: 'Cedar Clinic' }));
    expect(save).toBeEnabled();
    await user.click(screen.getByRole('combobox', { name: /service/i }));
    await user.click(screen.getByRole('option', { name: 'Vision' }));
    expect(onServiceChange).toHaveBeenCalledWith('vision');
    expect(save).toBeDisabled();
  });

  it('refuses an option removed during editing and lets the user close with Escape', async () => {
    const { user, props } = setup({ services: [] });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('keeps existing defaults when consumers opt out of dates and the clinic field', async () => {
    const { user, props } = setup({
      initialData: undefined,
      showProviderSelector: false,
      occurrences: undefined,
      schedule: undefined,
      showConsentOverride: undefined,
    });
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: /provider/i })
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: /service/i }));
    await user.click(screen.getByRole('option', { name: 'Hearing test' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.onSave).toHaveBeenCalledWith({
      providerId: '',
      serviceId: 'hearing',
      occurrence: 'monthly',
      overrideConsent: false,
    });
  });
});
