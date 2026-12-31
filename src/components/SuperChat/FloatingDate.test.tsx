import { act, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SuperChat } from './SuperChat';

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
