import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { expect, it } from 'vitest';
import { SuperChat } from './SuperChat';

it('leaves one visible date at the pin line on mount and after switching participants', async () => {
  // In jsdom the only row sits at the top of the log. No scroll or focus
  // has requested a floating replacement.
  const panel = (currentParticipantId: string) => (
    <SuperChat
      currentParticipantId={currentParticipantId}
      floatingDate
      conversation={{
        id: 'plans',
        title: 'Plans',
        participants: [
          { id: 'sam', name: 'Sam', kind: 'human' },
          { id: 'pat', name: 'Pat', kind: 'human' },
        ],
        thread: [
          {
            id: 'day',
            participantId: 'system',
            type: 'system',
            dayDivider: true,
            text: 'Today',
            time: '2026-12-08',
          },
        ],
      }}
    />
  );
  const { container, rerender } = render(panel('sam'));
  await act(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  );
  const log = screen.getByRole('log');
  const original = within(log).getByRole('status');
  expect(original).not.toHaveAttribute('data-pinned');
  fireEvent.scroll(log);
  await waitFor(() => expect(original).toHaveAttribute('data-pinned'));
  const badge = () =>
    container.querySelector('[data-slot="superchat-floating-date"]');
  expect(badge()).toHaveTextContent('Today');

  rerender(panel('pat'));
  const replacement = within(log).getByRole('status');
  expect(replacement).not.toHaveAttribute('data-pinned');
  expect(badge()).toBeNull();

  fireEvent.scroll(log);
  await waitFor(() => expect(replacement).toHaveAttribute('data-pinned'));
  expect(badge()).toHaveTextContent('Today');
});

it('updates the inspected date when the host relabels a day without scrolling or resizing', async () => {
  const time = '2026-12-08T10:30:00';
  const panel = (label: string) => (
    <SuperChat
      floatingDate
      conversation={{
        id: 'plans',
        title: 'Plans',
        participants: [{ id: 'sam', kind: 'human', name: 'Sam' }],
        thread: [
          {
            id: 'day',
            participantId: 'system',
            type: 'system',
            dayDivider: true,
            text: label,
            time,
          },
          { id: 'post', participantId: 'sam', text: 'Ready?', time },
        ],
      }}
    />
  );
  const { container, rerender } = render(panel('Today'));
  // Let the initial ResizeObserver frame finish before changing the label.
  await act(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  );
  const badge = () =>
    container.querySelector('[data-slot="superchat-floating-date"]');
  const copy = screen.getByRole('button', { name: 'Copy message' });
  act(() => copy.focus());
  expect(badge()).toHaveTextContent('Today');

  rerender(panel('Heute'));
  expect(copy).toHaveFocus();
  expect(within(screen.getByRole('log')).getByText('Heute')).toBeVisible();
  await waitFor(() => expect(badge()).toHaveTextContent('Heute'));
  expect(badge()).toBeVisible();
});
