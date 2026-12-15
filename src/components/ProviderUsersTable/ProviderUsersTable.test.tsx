import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { ProviderUsersTable } from './ProviderUsersTable';

const users = [
  { id: 'me', name: 'Jordan', email: '', role: 'Owner' },
  { id: '2', name: 'Morgan', email: '', role: 'Reviewer', canRemove: false },
  {
    id: '3',
    name: 'Lee',
    email: '',
    role: 'Observer',
    canRemove: false,
    canEditRole: false,
  },
];

it('only offers actions allowed for the named colleague', async () => {
  const edit = vi.fn();
  renderWithTheme(
    <ProviderUsersTable
      users={users}
      currentUserId="me"
      onEditRole={edit}
      onRemove={vi.fn()}
      labels={{
        actionsFor: (name) => 'Opciones de ' + name,
        editRole: 'Editar rol',
      }}
    />
  );
  const button = screen.getByRole('button', { name: 'Opciones de Morgan' });
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(button);
  const option = await screen.findByRole('menuitem', { name: 'Editar rol' });
  expect(screen.getAllByRole('menuitem')).toHaveLength(1);
  fireEvent.click(option);
  expect(edit).toHaveBeenCalledWith(users[1]);
});

it('allows the app to link genuine members, omit activity and localize the directory', () => {
  renderWithTheme(
    <ProviderUsersTable
      users={users}
      labels={{ user: 'Usuario', you: '(tú)' }}
      currentUserId="me"
      showLastActive={false}
      renderUserName={(u) =>
        u.id === '2' ? <a href="/team/2">{u.name}</a> : u.name
      }
    />
  );
  expect(screen.getByRole('link', { name: 'Morgan' })).toHaveAttribute(
    'href',
    '/team/2'
  );
  expect(screen.getByText('(tú)')).toBeVisible();
  expect(screen.getByRole('columnheader', { name: 'Usuario' })).toBeVisible();
  expect(screen.queryByText('Last Active')).not.toBeInTheDocument();
  expect(screen.queryByText('Actions')).not.toBeInTheDocument();
});

it('shows the pending action without granting edit or removal and handles invalid dates', async () => {
  const resend = vi.fn();
  renderWithTheme(
    <ProviderUsersTable
      users={[{ ...users[2], status: 'pending', invitedAt: 'unknown' }]}
      onEditRole={vi.fn()}
      onRemove={vi.fn()}
      onResendInvite={resend}
    />
  );
  expect(screen.queryByText(/Invalid Date/i)).toBeNull();
  fireEvent.click(screen.getByRole('button'));
  const send = await screen.findByRole('menuitem', { name: 'Resend Invite' });
  expect(screen.getAllByRole('menuitem')).toHaveLength(1);
  fireEvent.click(send);
  expect(resend).toHaveBeenCalledOnce();
});
