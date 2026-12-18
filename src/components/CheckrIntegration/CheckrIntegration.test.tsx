import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { CheckrIntegration } from './CheckrIntegration';

const packages = [{ id: 'screen', name: 'Screening' }];
const button = (name: string) => screen.getByRole('button', { name });
const openInvite = () => fireEvent.click(button('Invite Candidate'));

function fillForm() {
  fireEvent.change(screen.getByLabelText(/Full Name/), {
    target: { value: '  Test Person ' },
  });
  fireEvent.change(screen.getByLabelText(/Email/), {
    target: { value: 'person@example.test' },
  });
}

it('waits for one submission and clears the form on success', async () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  const send = vi.fn(() => promise);
  renderWithTheme(
    <CheckrIntegration connected packages={packages} onInviteCandidate={send} />
  );
  openInvite();
  expect(button('Send Invitation')).toBeDisabled();
  fillForm();
  fireEvent.click(button('Send Invitation'));
  const busy = button('Sending invitation…');
  expect(busy).toBeDisabled();
  fireEvent.submit(busy.closest('form')!);
  expect(send).toHaveBeenCalledExactlyOnceWith(
    { name: 'Test Person', email: 'person@example.test', phone: undefined },
    'screen'
  );
  await act(async () => resolve());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  openInvite();
  expect(screen.getByLabelText(/Full Name/)).toHaveValue('');
});

it('keeps fields on rejection, hides raw errors and lets the user cancel', async () => {
  const send = vi.fn().mockRejectedValue(new Error('private-message'));
  renderWithTheme(
    <CheckrIntegration
      connected
      packages={packages}
      onInviteCandidate={send}
      labels={{ inviteFailed: 'Revisa los datos' }}
    />
  );
  openInvite();
  fillForm();
  fireEvent.click(button('Send Invitation'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Revisa los datos'
  );
  expect(screen.queryByText('private-message')).toBeNull();
  expect(screen.getByLabelText(/Email/)).toHaveValue('person@example.test');
  expect(button('Send Invitation')).toBeEnabled();
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  openInvite();
  expect(screen.getByLabelText(/Email/)).toHaveValue('');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('requires a valid package and suppresses unavailable reports', () => {
  renderWithTheme(
    <CheckrIntegration
      connected
      onInviteCandidate={vi.fn()}
      showReports={false}
    />
  );
  expect(button('Invite Candidate')).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('No screening packages');
  expect(screen.queryByText(/No background checks|View Reports/)).toBeNull();
  expect(button('Disconnect')).toBeDisabled();
});

it('offers a single connection button and keeps it disabled during loading', () => {
  renderWithTheme(<CheckrIntegration loading onConnect={vi.fn()} />);
  expect(button('Connect Checkr')).toBeDisabled();
});

it('uses a package that arrived after mount and blocks a withdrawn selection', () => {
  const send = vi.fn();
  const show = (items: typeof packages) => (
    <CheckrIntegration connected packages={items} onInviteCandidate={send} />
  );
  const { rerender } = renderWithTheme(show([]));
  expect(button('Invite Candidate')).toBeDisabled();
  rerender(show(packages));
  openInvite();
  fillForm();
  expect(button('Send Invitation')).toBeEnabled();
  rerender(show([{ id: 'new', name: 'Replacement' }]));
  expect(button('Send Invitation')).toBeDisabled();
  expect(send).not.toHaveBeenCalled();
});

it('collects only an email for hosted applications and links to the correct dashboard', async () => {
  const invite = vi.fn();
  const other = vi.fn();
  renderWithTheme(
    <CheckrIntegration
      connected
      packages={packages}
      dashboard="production"
      onInviteCandidate={other}
      onInviteByEmail={invite}
    />
  );
  const link = screen.getByRole('link', { name: 'Open Checkr dashboard' });
  expect(link).toHaveAttribute('href', 'https://dashboard.checkr.com/');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  openInvite();
  expect(screen.queryByLabelText(/Full Name|Phone/)).toBeNull();
  fireEvent.change(screen.getByLabelText(/Email/), {
    target: { value: 'recipient@example.test' },
  });
  fireEvent.click(button('Send Invitation'));
  expect(invite).toHaveBeenCalledExactlyOnceWith(
    'recipient@example.test',
    'screen'
  );
  expect(other).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
