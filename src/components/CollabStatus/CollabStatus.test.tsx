import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '../Modal';
import { CollabStatus, type CollabLogEntry } from './CollabStatus';
import { useYjsCollabStatus } from './useYjsCollabStatus';
import { LocalYjsRoom } from './storyData';

describe('CollabStatus', () => {
  it('renders the connection state and who else is editing', () => {
    render(
      <CollabStatus
        connected
        peers={[{ name: 'Ann' }, { name: 'Bo' }, { name: 'Bo' }]}
      />
    );

    expect(screen.getByRole('button')).toHaveTextContent('Live');
    // Two windows of the same person collapse into "Bo (2)".
    expect(screen.getByRole('button')).toHaveTextContent(
      'Ann, Bo (2) are editing'
    );
  });

  it('counts a person as editing unless every window is viewing', () => {
    render(
      <CollabStatus
        connected
        peers={[
          { name: 'Ann' },
          { name: 'Ann', mode: 'viewing' },
          { name: 'Bo', mode: 'viewing' },
          { name: 'Bo', mode: 'viewing' },
        ]}
      />
    );
    expect(screen.getByRole('button')).toHaveTextContent('Ann (2) is editing');
    expect(screen.getByRole('button')).not.toHaveTextContent('Bo');
  });

  it('shows "Connecting…" before the initial sync', () => {
    render(<CollabStatus connected={false} />);
    expect(screen.getByRole('button')).toHaveTextContent('Connecting…');
  });

  it('renders a dot-only trigger when compact, keeping the status accessible', () => {
    render(<CollabStatus connected compact peers={[{ name: 'Ann' }]} />);

    const trigger = screen.getByRole('button');
    expect(trigger).toHaveTextContent('');
    expect(trigger).toHaveAccessibleName(/Live — Ann is editing/);
  });

  it('lists who is in the room in the panel', async () => {
    const user = userEvent.setup();
    render(
      <CollabStatus connected peers={[{ name: 'Ann' }, { name: 'Bo' }]} />
    );

    await user.click(screen.getByRole('button', { name: /Live-sync status/ }));

    const panel = await screen.findByRole('dialog');
    expect(panel).toHaveTextContent('In the room (2)');
    const list = within(panel).getByRole('list', { name: 'In the room (2)' });
    expect(within(list).getByRole('img', { name: 'Ann' })).toBeTruthy();
    expect(within(list).getByRole('img', { name: 'Bo' })).toBeTruthy();
  });

  it('shows peer modes as avatar presence and only counts editors as editing', async () => {
    const user = userEvent.setup();
    render(
      <CollabStatus
        connected
        peers={[
          { name: 'Ann', mode: 'viewing' },
          { name: 'Bo', mode: 'viewing' },
          { name: 'Bo', mode: 'editing' },
        ]}
      />
    );

    const trigger = screen.getByRole('button');
    expect(trigger).toHaveTextContent('Bo (2) is editing');
    expect(trigger).not.toHaveTextContent('Ann');

    await user.click(trigger);
    const panel = await screen.findByRole('dialog');
    expect(
      within(panel).getByRole('img', { name: 'Bo (2) is editing' })
    ).toBeTruthy();
    expect(
      within(panel).getByRole('img', { name: 'Ann is viewing' })
    ).toBeTruthy();
  });

  it('says so when nobody else is in the room', async () => {
    const user = userEvent.setup();
    render(<CollabStatus connected />);

    await user.click(screen.getByRole('button', { name: /Live-sync status/ }));

    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'You are the only one here.'
    );
  });

  it('shares the dot with an app-level attention state', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CollabStatus connected compact attention="Unsaved changes" />
    );

    const trigger = screen.getByRole('button');
    expect(trigger).toHaveAccessibleName(/Live — Unsaved changes/);
    expect(
      container.querySelector('[data-slot="collab-status-dot"]')
    ).toHaveClass('bg-warning-500');

    await user.click(trigger);
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Unsaved changes'
    );
  });

  it('keeps the full text of clipped values in a hover tooltip', async () => {
    const user = userEvent.setup();
    const url = 'ws://localhost:5173/yorm/ws/Patient/p-demo?mode=editor';
    render(
      <CollabStatus
        connected
        room={{ name: 'Patient/p-demo', url }}
        log={[{ id: 'e1', at: 0, kind: 'patch', detail: 'edited family' }]}
      />
    );

    await user.click(screen.getByRole('button', { name: /Live-sync status/ }));

    const panel = await screen.findByRole('dialog');
    expect(panel.querySelector(`[title="${url}"]`)).not.toBeNull();
    expect(panel.querySelector('[title="edited family"]')).not.toBeNull();
  });

  it('unclips every value when the wrap toggle is pressed', async () => {
    const user = userEvent.setup();
    const url = 'ws://localhost:5173/yorm/ws/Patient/p-demo?mode=editor';
    render(
      <CollabStatus
        connected
        room={{ name: 'Patient/p-demo', url }}
        log={[{ id: 'e1', at: 0, kind: 'patch', detail: 'edited family' }]}
      />
    );

    await user.click(screen.getByRole('button', { name: /Live-sync status/ }));
    const panel = await screen.findByRole('dialog');
    expect(panel.querySelectorAll('.truncate').length).toBeGreaterThan(0);

    const wrap = screen.getByRole('button', { name: 'Wrap long values' });
    await user.click(wrap);

    expect(wrap).toHaveAttribute('aria-pressed', 'true');
    expect(panel.querySelectorAll('.truncate')).toHaveLength(0);
  });

  describe('keyboard', () => {
    const log: CollabLogEntry[] = [
      { id: 'e1', at: 0, kind: 'patch', detail: 'edited family' },
    ];
    const trigger = () =>
      screen.getByRole('button', { name: /Live-sync status/ });
    const openPanel = async (ui: React.ReactElement) => {
      const user = userEvent.setup();
      render(ui);
      await user.tab();
      await user.keyboard('{Enter}');
      // Hidden until it has been measured.
      await screen.findByRole('dialog');
      return user;
    };

    it('ties the trigger to the panel it opens', async () => {
      render(<CollabStatus connected log={log} />);
      expect(trigger()).toHaveAttribute('aria-haspopup', 'dialog');
      expect(trigger()).not.toHaveAttribute('aria-controls');

      await userEvent.click(trigger());
      expect(trigger()).toHaveAttribute(
        'aria-controls',
        (await screen.findByRole('dialog')).id
      );
    });

    it('moves into the panel on open and reaches the log', async () => {
      const user = await openPanel(<CollabStatus connected log={log} />);
      expect(
        screen.getByRole('button', { name: 'Wrap long values' })
      ).toHaveFocus();
      await user.tab();
      expect(
        screen.getByRole('button', { name: 'Close update log' })
      ).toHaveFocus();
      await user.tab();
      // The log scrolls, so it takes focus for the arrow keys.
      expect(screen.getByRole('list', { name: /log/i })).toHaveFocus();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('returns focus to the trigger on Escape and Close', async () => {
      const user = await openPanel(<CollabStatus connected log={log} />);
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(trigger()).toHaveFocus();

      await user.keyboard('{Enter}');
      await user.click(
        await screen.findByRole('button', { name: 'Close update log' })
      );
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(trigger()).toHaveFocus();
    });

    it('closes when Tab leaves the panel', async () => {
      await openPanel(<CollabStatus connected />);
      const close = screen.getByRole('button', { name: 'Close update log' });
      close.focus();
      fireEvent.keyDown(close, { key: 'Tab' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(trigger()).toHaveFocus();
    });

    it('closes alone on Escape inside a dialog', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();
      render(
        <Modal open onOpenChange={onOpenChange}>
          <CollabStatus connected log={log} />
        </Modal>
      );
      await user.click(trigger());
      await user.keyboard('{Escape}');
      expect(trigger()).toHaveAttribute('aria-expanded', 'false');
      expect(onOpenChange).not.toHaveBeenCalled();
    });
  });
});

describe('useYjsCollabStatus', () => {
  it('reports sync, peers and remote updates from a Yjs room', async () => {
    const room = new LocalYjsRoom('case/4');
    const self = room.join(0);
    const peer = room.join(0);

    const { result } = renderHook(() =>
      useYjsCollabStatus({
        doc: self.doc,
        provider: self.provider,
        user: { name: 'Me' },
      })
    );

    await waitFor(() => expect(result.current.connected).toBe(true));

    act(() => peer.awareness.setLocalStateField('user', { name: 'Ann' }));
    await waitFor(() =>
      expect(result.current.peers).toEqual([{ name: 'Ann', color: undefined }])
    );

    act(() => LocalYjsRoom.type(peer, 'hello'));
    await waitFor(() =>
      expect(
        result.current.log.some(
          (e) => e.kind === 'doc' && e.origin === 'remote'
        )
      ).toBe(true)
    );

    expect(result.current.room?.name).toBe('case/4');

    act(() => {
      self.leave();
      peer.leave();
    });
  });

  it('stays inert without a doc or provider', () => {
    const { result } = renderHook(() =>
      useYjsCollabStatus({ doc: null, provider: null })
    );

    expect(result.current.connected).toBe(false);
    expect(result.current.room).toBeNull();
  });
});
