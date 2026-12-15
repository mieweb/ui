import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { StatCard } from './StatCard';

it('names interactive cards with their value unless the caller supplies a summary', () => {
  const props = { label: 'Employees', value: 14, onClick: vi.fn() };
  const { rerender } = renderWithTheme(<StatCard {...props} />);
  expect(screen.getByRole('button')).toHaveAccessibleName('Employees 14');
  rerender(<StatCard {...props} ariaLabel="View all 14 employees" />);
  expect(screen.getByRole('button')).toHaveAccessibleName(
    'View all 14 employees'
  );
});
