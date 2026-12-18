import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { PhoneNumber, toTelHref } from './PhoneNumber';

it.each([
  'not-a-number',
  '+',
  '—',
  'call 555',
  'abc123',
  'call 3175550123',
  '++15551234567',
  '12345',
  '+0123456789',
  '+1234567890123456',
])('keeps %s visible as plain text', (value) => {
  renderWithTheme(<PhoneNumber value={value} />);
  expect(screen.getByText(value)).toBeVisible();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

it.each(['3175550123', '13175550123', '+13175550123'])(
  'dials %s globally and keeps digits in reading order',
  (value) => {
    renderWithTheme(
      <div dir="rtl">
        <PhoneNumber value={value} extension="42" />
      </div>
    );
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', 'tel:+13175550123;ext=42');
    const number = value.length === 10 ? '(317) 555-0123' : '+1 (317) 555-0123';
    expect(screen.getByText(number)).toHaveAttribute('dir', 'ltr');
  }
);

it('does not infer a US country code for an international phone number', () => {
  expect(toTelHref('call 555')).toBe('');
  expect(toTelHref('3175550123', '42 or 43')).toBe('');
  expect(toTelHref('555-0123')).toBe('tel:5550123');
  expect(toTelHref('+44 20 7946 0123', ' ')).toBe('tel:+442079460123');
});

it('honors localized missing number and dial labels', () => {
  const labels = {
    unavailable: 'Sin teléfono',
    call: 'Llamar',
    extension: 'extensión',
    shortExtension: 'anexo',
  };
  const { rerender } = renderWithTheme(
    <PhoneNumber value={null} fallback="—" labels={labels} />
  );
  expect(screen.getByText('Sin teléfono')).toBeInTheDocument();
  rerender(<PhoneNumber value="3175550123" extension="42" labels={labels} />);
  expect(screen.getByRole('link')).toHaveAccessibleName(
    'Llamar (317) 555-0123 extensión 42'
  );
  expect(screen.getByText('anexo 42')).toBeVisible();
});
