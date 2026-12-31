import * as React from 'react';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { CaptureRibbon } from './CaptureRibbon';
import type { CaptureAction } from './captureCore';

const actions = (): CaptureAction[] => [
  {
    id: 'record-audio',
    label: 'Record audio',
    group: 'record',
    icon: 'A',
    run: vi.fn(),
  },
  { id: 'image', label: 'Capture image', icon: 'I', run: vi.fn() },
  { id: 'file', label: 'Attach files', icon: 'F', run: vi.fn() },
  { id: 'document', label: 'Scan document', icon: 'D', run: vi.fn() },
];

afterEach(() => vi.restoreAllMocks());

describe('CaptureRibbon overflow', () => {
  function measureWidth() {
    let width = 240;
    let resized = () => {};
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
      () => width
    );
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(400);
    vi.spyOn(globalThis, 'ResizeObserver').mockImplementation((callback) => {
      resized = () => callback([], {} as globalThis.ResizeObserver);
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
    });
    return (next: number) =>
      act(() => {
        width = next;
        resized();
      });
  }

  it('keeps image, files and undock visible and runs labeled overflow actions', async () => {
    measureWidth();
    const captures = actions();
    renderWithTheme(<CaptureRibbon captures={captures} onUndock={vi.fn()} />);
    const toolbar = screen.getByRole('toolbar');
    expect(
      within(toolbar).getByRole('button', { name: 'Capture image' })
    ).toBeVisible();
    expect(
      within(toolbar).getByRole('button', { name: 'Attach files' })
    ).toBeVisible();
    expect(
      within(toolbar).getByRole('button', { name: 'Undock capture ribbon' })
    ).toBeVisible();
    expect(
      within(toolbar).queryByRole('button', { name: 'Record audio' })
    ).toBeNull();
    const more = screen.getByRole('button', { name: 'More capture actions' });
    fireEvent.keyDown(more, { key: 'ArrowDown' });
    const audio = await screen.findByRole('menuitem', { name: 'Record audio' });
    expect(audio).toHaveFocus();
    fireEvent.keyDown(audio, { key: 'End' });
    const document = screen.getByRole('menuitem', { name: 'Scan document' });
    expect(document).toHaveFocus();
    fireEvent.click(document);
    expect(captures[3].run).toHaveBeenCalledOnce();
    expect(more).toHaveFocus();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('promotes active recordings and restores the full ribbon when resized', () => {
    const resize = measureWidth();
    const captures = actions();
    const { rerender } = renderWithTheme(<CaptureRibbon captures={captures} />);
    rerender(
      <CaptureRibbon
        captures={[
          {
            ...captures[0],
            active: true,
            label: 'Stop recording',
            badge: '0:01',
          },
          ...captures.slice(1),
        ]}
      />
    );
    expect(
      screen.getByRole('button', { name: 'Stop recording' })
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    expect(captures[0].run).toHaveBeenCalledOnce();
    resize(800);
    expect(
      screen.queryByRole('button', { name: 'More capture actions' })
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'Scan document' })).toBeVisible();
  });

  it('skips disabled buttons and menu items in the compact keyboard order', async () => {
    measureWidth();
    const captures = actions();
    captures[0].disabled = true;
    captures[2].disabled = true;
    renderWithTheme(<CaptureRibbon captures={captures} />);
    const image = screen.getByRole('button', { name: 'Capture image' });
    const file = screen.getByRole('button', { name: 'Attach files' });
    expect(file).toBeDisabled();
    fireEvent.click(file);
    expect(captures[2].run).not.toHaveBeenCalled();
    act(() => image.focus());
    fireEvent.keyDown(image, { key: 'ArrowRight' });
    const more = screen.getByRole('button', { name: 'More capture actions' });
    expect(more).toHaveFocus();
    fireEvent.keyDown(more, { key: 'ArrowDown' });
    const scan = await screen.findByRole('menuitem', { name: 'Scan document' });
    expect(scan).toHaveFocus();
    const audio = screen.getByRole('menuitem', { name: 'Record audio' });
    expect(audio).toBeDisabled();
    fireEvent.click(audio);
    expect(captures[0].run).not.toHaveBeenCalled();
    fireEvent.keyDown(scan, { key: 'Home' });
    expect(scan).toHaveFocus();
  });

  it('moves up from the menu to the last action when disabled items become available', async () => {
    measureWidth();
    const captures = actions();
    const { rerender } = renderWithTheme(
      <CaptureRibbon
        captures={captures.map((c) => ({ ...c, disabled: true }))}
      />
    );
    const more = screen.getByRole('button', { name: 'More capture actions' });
    fireEvent.keyDown(more, { key: 'ArrowDown' });
    const menu = await screen.findByRole('menu');
    expect(menu.contains(document.activeElement)).toBe(true);
    rerender(<CaptureRibbon captures={captures} />);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(
      screen.getByRole('menuitem', { name: 'Scan document' })
    ).toHaveFocus();
  });

  it('lets Escape close an overflow menu with only disabled items', async () => {
    measureWidth();
    const disabled = { ...actions()[0], disabled: true };
    renderWithTheme(<CaptureRibbon captures={[disabled]} />);
    const more = screen.getByRole('button', { name: 'More capture actions' });
    fireEvent.keyDown(more, { key: 'ArrowDown' });
    const item = await screen.findByRole('menuitem');
    expect(item).toBeDisabled();
    expect(screen.getByRole('menu').contains(document.activeElement)).toBe(
      true
    );
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(more).toHaveFocus();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on Escape and excludes unavailable actions', async () => {
    measureWidth();
    renderWithTheme(
      <CaptureRibbon
        captures={[
          ...actions(),
          {
            id: 'hidden',
            label: 'Unavailable',
            icon: null,
            run: vi.fn(),
            available: false,
          },
        ]}
      />
    );
    const more = screen.getByRole('button', { name: 'More capture actions' });
    fireEvent.click(more);
    await screen.findByRole('menuitem', { name: 'Record audio' });
    expect(screen.queryByRole('menuitem', { name: 'Unavailable' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Record audio' }), {
      key: 'Escape',
    });
    expect(more).toHaveFocus();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('does not steal focus after an asynchronous stop when the user moved elsewhere', () => {
    measureWidth();
    const captures = actions().slice(0, 3);
    const { rerender } = renderWithTheme(
      <>
        <button>Outside</button>
        <CaptureRibbon
          captures={captures.map((c) =>
            c.id === 'record-audio'
              ? { ...c, active: true, label: 'Stop recording' }
              : c
          )}
        />
      </>
    );
    const stop = screen.getByRole('button', { name: 'Stop recording' });
    act(() => stop.focus());
    fireEvent.click(stop);
    act(() => screen.getByRole('button', { name: 'Outside' }).focus());
    rerender(
      <>
        <button>Outside</button>
        <CaptureRibbon captures={captures} />
      </>
    );
    expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
  });

  it('focuses Stop when promotion removes the focused overflow trigger', async () => {
    measureWidth();
    function RecordingRibbon() {
      const [active, setActive] = React.useState(false);
      return (
        <CaptureRibbon
          captures={[
            ...actions().slice(1, 3),
            {
              id: 'record-audio',
              label: active ? 'Stop recording' : 'Record audio',
              active,
              icon: 'A',
              run: () => setActive(!active),
            },
          ]}
        />
      );
    }
    renderWithTheme(<RecordingRibbon />);
    const more = screen.getByRole('button', { name: 'More capture actions' });
    fireEvent.keyDown(more, { key: 'ArrowDown' });
    const audio = await screen.findByRole('menuitem', { name: 'Record audio' });
    expect(audio).toHaveFocus();
    fireEvent.click(audio);
    expect(
      screen.queryByRole('button', { name: 'More capture actions' })
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Stop recording' })
    ).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    expect(screen.queryByRole('button', { name: 'Stop recording' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'More capture actions' })
    ).toHaveFocus();
  });
});
