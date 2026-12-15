import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { EntitySearchDetail } from '../entitySearchClient';
import { ContactDetail } from './ContactDetail';
import { clients } from './useDirectorySearch';
import { copyForLocale } from './workbenchLabels';

vi.mock('./useDirectorySearch', () => ({
  clients: { protected: { read: vi.fn(), remask: vi.fn() } },
}));
afterEach(() => vi.restoreAllMocks());

const masked: EntitySearchDetail = {
  ref: 'contact',
  source: 'protected',
  kind: 'person',
  state: 'masked',
  label: 'Sam••• T.',
  canReveal: true,
};
const visible = (expiresAt: string): EntitySearchDetail => ({
  ...masked,
  state: 'visible',
  label: 'Synthetic private identity',
  canReveal: false,
  canRemask: true,
  expiresAt,
  photoUrl: '/synthetic-private-photo',
  birthDate: '1978-03-14',
});
function mount(onReveal = vi.fn(), sessionId?: string) {
  return render(
    <ContactDetail
      record={masked}
      identifierOptions={[]}
      copy={copyForLocale('en')}
      saved={false}
      onToggleSaved={vi.fn()}
      onClose={vi.fn()}
      onAccessChange={vi.fn()}
      onReveal={onReveal}
      sessionId={sessionId}
    />
  );
}

it.each(['read', 'reveal'] as const)(
  'never renders an already-expired %s projection',
  async (path) => {
    let resolve!: (value: EntitySearchDetail) => void;
    const pending = new Promise<EntitySearchDetail>((done) => {
      resolve = done;
    });
    vi.mocked(clients.protected.read).mockReturnValue(
      path === 'read' ? pending : Promise.resolve(masked)
    );
    const reveal = vi.fn(() => pending);
    mount(reveal);
    if (path === 'reveal')
      fireEvent.click(await screen.findByRole('button', { name: 'Unmask' }));
    const mutations: string[] = [];
    const observer = new MutationObserver(() =>
      mutations.push(document.body.innerHTML)
    );
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
    await act(async () =>
      resolve(visible(new Date(Date.now() - 1).toISOString()))
    );
    expect(await screen.findByRole('alert')).toBeVisible();
    observer.disconnect();
    expect(document.body.innerHTML).not.toContain('Synthetic private identity');
    expect(mutations.join('')).not.toContain('Synthetic private identity');
    expect(mutations.join('')).not.toContain('/synthetic-private-photo');
  }
);

it.each([true, false])(
  'uses provider remask eligibility during a session: %s',
  async (canRemask) => {
    vi.mocked(clients.protected.read).mockResolvedValue({
      ...visible(new Date(Date.now() + 60000).toISOString()),
      canRemask,
    });
    vi.mocked(clients.protected.remask).mockResolvedValue(masked);
    mount(vi.fn(), 'discovery-session');
    await screen.findByText('Synthetic private identity');
    const button = screen.queryByRole('button', { name: 'Mask again' });
    if (canRemask) {
      expect(button).toBeVisible();
      fireEvent.click(button!);
      await waitFor(() =>
        expect(clients.protected.remask).toHaveBeenCalledWith(
          'contact',
          'discovery-session'
        )
      );
    } else expect(button).toBeNull();
  }
);
