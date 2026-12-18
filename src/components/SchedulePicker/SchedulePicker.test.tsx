import { fireEvent, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { Modal, ModalTitle } from '../Modal';
import { DatePicker, SchedulePicker } from './SchedulePicker';

it('returns focus after choosing a date and closes only the innermost calendar on Escape', () => {
  const date = new Date(2030, 0, 2);
  const onOpenChange = vi.fn();
  const onDateSelect = vi.fn();
  renderWithTheme(
    <Modal open onOpenChange={onOpenChange}>
      <ModalTitle>Schedule</ModalTitle>
      <DatePicker
        dates={[date]}
        selectedDate={date}
        onDateSelect={onDateSelect}
        allowCustomDate
      />
    </Modal>
  );
  const more = screen.getByRole('button', { name: 'More dates' });
  fireEvent.click(more);
  const calendar = within(
    screen.getByRole('dialog', { name: 'Choose a date' })
  );
  expect(calendar.getByRole('button', { pressed: true })).toHaveFocus();
  const day = calendar.getByRole('button', {
    name: 'Saturday, January 12, 2030',
  });
  fireEvent.click(day);
  expect(onDateSelect).toHaveBeenCalledWith(new Date(2030, 0, 12));
  expect(more).toHaveFocus();
  fireEvent.click(more);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog', { name: 'Choose a date' })).toBeNull();
  expect(more).toHaveFocus();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it('focuses the first selectable date if the current selection is disabled', () => {
  const date = new Date(2030, 0, 2);
  renderWithTheme(
    <DatePicker
      dates={[date]}
      selectedDate={date}
      minDate={new Date(2030, 0, 5)}
      onDateSelect={vi.fn()}
      allowCustomDate
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'More dates' }));
  const calendar = within(screen.getByRole('dialog'));
  expect(
    calendar.getByRole('button', { name: 'Saturday, January 5, 2030' })
  ).toHaveFocus();
});

it('uses the provided locale and labels for quick picks and custom dates', () => {
  const date = new Date(2030, 0, 2);
  renderWithTheme(
    <DatePicker
      dates={[date]}
      selectedDate={date}
      allowCustomDate
      locale="es"
      calendarLabels={{
        choose: 'Elige la fecha',
        previous: 'Mes anterior',
        next: 'Mes siguiente',
      }}
      customDateLabel="Más fechas"
      label="Fecha"
    />
  );
  expect(screen.getByRole('button', { name: /ene/i })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Más fechas' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Elige la fecha' }));
  expect(
    dialog.getByRole('button', { name: /miércoles,? 2 de enero de 2030/i })
  ).toHaveFocus();
  expect(dialog.getByText(/enero.*2030/i)).toBeVisible();
  expect(dialog.getByText(/dom/i)).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Mes siguiente' }));
  expect(dialog.getByText(/febrero.*2030/i)).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Mes anterior' })).toBeEnabled();
});

it('names date and time groups and announces each selection', () => {
  const day = new Date(2030, 0, 2);
  renderWithTheme(
    <SchedulePicker
      dates={[day, new Date(2030, 0, 3)]}
      selectedDate={day}
      times={['09:00', '10:00']}
      selectedTime="10:00"
      dateLabel="Fecha"
      timeLabel="Hora"
      locale="es"
    />
  );
  const dates = within(screen.getByRole('group', { name: 'Fecha' }));
  expect(dates.getByRole('button', { pressed: true })).toHaveTextContent('2');
  expect(dates.getByRole('button', { pressed: false })).toHaveTextContent('3');
  const times = within(screen.getByRole('group', { name: 'Hora' }));
  expect(times.getByRole('button', { pressed: true })).toHaveTextContent(
    '10:00'
  );
  expect(times.getByRole('button', { pressed: false })).toHaveTextContent(
    '09:00'
  );
});
