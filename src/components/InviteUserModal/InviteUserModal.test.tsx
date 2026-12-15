import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { InviteUserModal } from './InviteUserModal';

const role = { id: 'read', name: 'Reader' };
const props = { open: true, onOpenChange: vi.fn(), roles: [role] };
function enterEmail() {
  const field = screen.getByRole('textbox', { name: /Email/ });
  fireEvent.change(field, { target: { value: 'jordan@example.test' } });
  return field.closest('form')!;
}

it('requires a role from the current choices even on direct submission', () => {
  const submit = vi.fn();
  const view = renderWithTheme(
    <InviteUserModal {...props} defaultRoleId="read" onSubmit={submit} />
  );
  const form = enterEmail();
  view.rerender(
    <InviteUserModal
      {...props}
      roles={[]}
      defaultRoleId="read"
      onSubmit={submit}
    />
  );
  expect(
    screen.getByRole('button', { name: 'Send Invitation' })
  ).toBeDisabled();
  fireEvent.submit(form);
  expect(submit).not.toHaveBeenCalled();
});

it('does not choose an implicit role or collect names for email-only invites', () => {
  const submit = vi.fn();
  renderWithTheme(
    <InviteUserModal
      {...props}
      showNameFields={false}
      labels={{ title: 'Invitar', role: 'Permiso', send: 'Enviar' }}
      onSubmit={submit}
    />
  );
  const form = enterEmail();
  expect(screen.getByRole('dialog', { name: 'Invitar' })).toBeVisible();
  expect(screen.getByRole('combobox', { name: /Permiso/ })).toHaveAttribute(
    'aria-required',
    'true'
  );
  expect(screen.queryByLabelText(/First Name/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  fireEvent.submit(form);
  expect(submit).not.toHaveBeenCalled();
});

it('announces failure, omits hidden values and blocks another submit while pending', () => {
  const submit = vi.fn();
  const initial = { ...props, onSubmit: submit, defaultRoleId: 'read' };
  const view = renderWithTheme(<InviteUserModal {...initial} />);
  const form = enterEmail();
  fireEvent.change(screen.getByRole('textbox', { name: /First Name/ }), {
    target: { value: 'Hidden' },
  });
  view.rerender(
    <InviteUserModal
      {...initial}
      showNameFields={false}
      errorMessage="Please retry"
    />
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Please retry');
  fireEvent.submit(form);
  expect(submit).toHaveBeenCalledWith({
    email: 'jordan@example.test',
    roleId: 'read',
  });
  view.rerender(<InviteUserModal {...initial} isSubmitting />);
  fireEvent.submit(form);
  expect(submit).toHaveBeenCalledOnce();
});
