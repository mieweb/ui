import { fireEvent, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { RejectionModal } from './RejectionModal';

it('names the reasons and connects required details to the visible instructions', () => {
  const submit = vi.fn();
  renderWithTheme(
    <RejectionModal
      open
      onOpenChange={vi.fn()}
      onSubmit={submit}
      detailsLabel="Explain your choice"
    />
  );
  const group = screen.getByRole('radiogroup', {
    name: 'Reason for rejection',
  });
  const field = screen.getByRole('textbox', { name: 'Explain your choice' });
  const confirm = screen.getByRole('button', { name: 'Reject' });
  expect(field).not.toBeRequired();
  fireEvent.click(within(group).getByRole('radio', { name: /^Other/ }));
  expect(field).toBeRequired();
  expect(field).toHaveAccessibleDescription(/provide additional details/i);
  expect(field).toBeInvalid();
  fireEvent.change(field, { target: { value: '  ' } });
  expect(confirm).toBeDisabled();
  fireEvent.change(field, { target: { value: ' A new date is needed. ' } });
  expect(field).toBeValid();
  expect(field).not.toHaveAttribute('aria-describedby');
  fireEvent.click(confirm);
  expect(submit).toHaveBeenCalledWith({
    reasonId: 'other',
    details: 'A new date is needed.',
  });
});
