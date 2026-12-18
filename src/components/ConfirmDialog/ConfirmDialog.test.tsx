import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { ConfirmDialog } from './ConfirmDialog';

it('collects an invitation note as plain text and submits only its trimmed value', () => {
  const onConfirm = vi.fn();
  renderWithTheme(
    <ConfirmDialog
      open
      title="Send invitation"
      messageField={{ label: 'Invitation note', placeholder: 'Add a note' }}
      onOpenChange={vi.fn()}
      onConfirm={onConfirm}
    />
  );
  const note = screen.getByRole('textbox', { name: /Invitation note/ });
  expect(note.tagName).toBe('TEXTAREA');
  fireEvent.change(note, { target: { value: '  Welcome!\nPlease review.  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith('Welcome!\nPlease review.');
});

it('announces the current action while preventing duplicate confirmation', () => {
  const onConfirm = vi.fn();
  renderWithTheme(
    <ConfirmDialog
      open
      isSubmitting
      title="Desconectar"
      submittingLabel="Desconectando…"
      onOpenChange={vi.fn()}
      onConfirm={onConfirm}
    />
  );
  const pending = screen.getByRole('button', { name: 'Desconectando…' });
  expect(pending).toBeDisabled();
  fireEvent.click(pending);
  expect(onConfirm).not.toHaveBeenCalled();
});

it('links independent warning notes to their own translated errors', () => {
  const onConfirm = vi.fn();
  const prompt = (title: string) => (
    <ConfirmDialog
      title={title}
      variant="warning"
      open
      onOpenChange={vi.fn()}
      onConfirm={onConfirm}
      messageField={{
        label: title,
        required: true,
        minLength: 3,
        requiredError: 'Falta el motivo',
        minLengthError: (n) => 'Mínimo ' + n,
      }}
    />
  );
  const first = renderWithTheme(prompt('Nota'));
  const note = screen.getByRole('textbox');
  const button = screen.getByRole('button', { name: 'Confirm' });
  expect(button).toHaveAttribute('data-variant', 'warning');
  fireEvent.click(button);
  expect(note).toHaveAccessibleDescription(/Falta el motivo/);
  fireEvent.change(note, { target: { value: 'xy' } });
  fireEvent.click(button);
  expect(note).toHaveAccessibleDescription(/Mínimo 3/);
  expect(onConfirm).not.toHaveBeenCalled();
  first.unmount();
  renderWithTheme(prompt('Motivo'));
  const other = screen.getByRole('textbox');
  expect(other.id).toBeTruthy();
  expect(other.id).not.toBe(note.id);
});
