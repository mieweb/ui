import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { SidePanel, type SidePanelProps, type SidePanelTab } from './SidePanel';

const tabs: SidePanelTab[] = [
  { id: 'src/app.ts', label: 'app.ts', content: <p>App source</p> },
  {
    id: 'notes with spaces',
    label: 'Notes',
    content: <input aria-label="Draft" defaultValue="" />,
  },
  {
    id: 'pinned',
    label: 'Pinned',
    content: <p>Pinned content</p>,
    closable: false,
  },
];

function setup(props: Partial<SidePanelProps> = {}) {
  const handlers = {
    onActiveTabChange: vi.fn(),
    onTabClose: vi.fn(),
    onOpenChange: vi.fn(),
    onWidthChange: vi.fn(),
  };
  const utils = render(<SidePanel tabs={tabs} open {...handlers} {...props} />);
  return { ...handlers, ...utils };
}

// jsdom has no PointerEvent, and fireEvent.pointer* drops clientX; a
// MouseEvent of the pointer type carries it.
const pointer = (
  el: HTMLElement,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  clientX: number
) => fireEvent(el, new MouseEvent(type, { bubbles: true, button: 0, clientX }));

/** Stubs ResizeObserver so the panel's container reports `width` px. */
function stubContainerWidth(width: number) {
  const observers: { cb: (e: unknown[]) => void }[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(public cb: (e: unknown[]) => void) {
        observers.push(this);
      }
      observe() {
        this.cb([{ contentRect: { width } }]);
      }
      disconnect() {}
    }
  );
  return (next: number) =>
    act(() => {
      for (const o of observers) o.cb([{ contentRect: { width: next } }]);
    });
}

/** Stubs matchMedia: `wide` is whether the md breakpoint matches. */
function stubViewport(wide: boolean) {
  const listeners = new Set<(e: { matches: boolean }) => void>();
  let matches = wide;
  vi.stubGlobal('matchMedia', (media: string) => ({
    get matches() {
      return matches;
    },
    media,
    addEventListener: (_: string, l: (e: { matches: boolean }) => void) =>
      listeners.add(l),
    removeEventListener: (_: string, l: (e: { matches: boolean }) => void) =>
      listeners.delete(l),
  }));
  return (next: boolean) =>
    act(() => {
      matches = next;
      for (const l of listeners) l({ matches: next });
    });
}

beforeEach(() => {
  stubViewport(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function Host({ open }: { open: boolean }) {
  return (
    <div>
      <button type="button">Opener</button>
      <main data-testid="primary">Primary</main>
      <div data-testid="host-inert" inert>
        Already inert
      </div>
      <SidePanel
        tabs={tabs}
        open={open}
        onActiveTabChange={() => {}}
        onOpenChange={() => {}}
      />
    </div>
  );
}

describe('SidePanel', () => {
  it('renders a labelled aside with a tab per item, first active by default', () => {
    setup();
    expect(
      screen.getByRole('complementary', { name: 'Side panel' })
    ).toHaveAttribute('data-slot', 'side-panel');
    expect(screen.getByRole('tablist', { name: 'Open items' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'app.ts' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByRole('tabpanel')).toHaveTextContent('App source');
  });

  it('reports the original id, including "/" and spaces, on selection', () => {
    const { onActiveTabChange } = setup();
    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }));
    expect(onActiveTabChange).toHaveBeenCalledWith('notes with spaces');
    fireEvent.click(screen.getByRole('tab', { name: 'app.ts' }));
    expect(onActiveTabChange).toHaveBeenLastCalledWith('src/app.ts');
  });

  it('closes a tab from its close button and from Delete / Backspace', () => {
    const { onTabClose } = setup({ activeTabId: 'notes with spaces' });
    fireEvent.click(screen.getByTitle('Close app.ts'));
    expect(onTabClose).toHaveBeenLastCalledWith('src/app.ts');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Notes' }), {
      key: 'Delete',
    });
    expect(onTabClose).toHaveBeenLastCalledWith('notes with spaces');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'app.ts' }), {
      key: 'Backspace',
    });
    expect(onTabClose).toHaveBeenLastCalledWith('src/app.ts');
  });

  it('moves focus to a neighbour once the host removes the closed tab', () => {
    const closable = tabs.slice(0, 2);
    function ClosingHost() {
      const [open, setOpen] = React.useState(closable);
      return (
        <SidePanel
          tabs={open}
          open
          onActiveTabChange={() => {}}
          onOpenChange={() => {}}
          onTabClose={(id) => setOpen((t) => t.filter((x) => x.id !== id))}
        />
      );
    }
    render(<ClosingHost />);
    const first = screen.getByRole('tab', { name: 'app.ts' });
    first.focus();
    fireEvent.keyDown(first, { key: 'Delete' });
    expect(document.activeElement).toBe(
      screen.getByRole('tab', { name: 'Notes' })
    );

    // Closing the last tab leaves the toggle as the only place to land.
    fireEvent.keyDown(document.activeElement!, { key: 'Delete' });
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Hide panel' })
    );
  });

  it('leaves focus outside the panel when the host removes a tab later', () => {
    const renderPanel = (panelTabs: SidePanelTab[]) => (
      <div>
        <button type="button">Primary action</button>
        <SidePanel
          tabs={panelTabs}
          open
          onActiveTabChange={() => {}}
          onOpenChange={() => {}}
          onTabClose={() => {}}
        />
      </div>
    );
    const { rerender } = render(renderPanel(tabs));
    const tab = screen.getByRole('tab', { name: 'app.ts' });
    tab.focus();
    fireEvent.keyDown(tab, { key: 'Delete' });
    const primary = screen.getByRole('button', { name: 'Primary action' });
    primary.focus();
    rerender(renderPanel(tabs.slice(1)));
    expect(document.activeElement).toBe(primary);
  });

  it('offers a close button for the active tab outside the tablist', () => {
    const { onTabClose } = setup({ activeTabId: 'notes with spaces' });
    const close = screen.getByRole('button', { name: 'Close Notes' });
    expect(screen.getByRole('tablist').contains(close)).toBe(false);
    fireEvent.click(close);
    expect(onTabClose).toHaveBeenCalledWith('notes with spaces');
  });

  it('gives a non-closable tab no close button and ignores Delete on it', () => {
    const { onTabClose } = setup({ activeTabId: 'pinned' });
    expect(screen.queryByTitle('Close Pinned')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close Pinned' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Pinned' })).not.toHaveAttribute(
      'aria-keyshortcuts'
    );
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Pinned' }), {
      key: 'Delete',
    });
    expect(onTabClose).not.toHaveBeenCalled();
  });

  it('keeps the tab list to tabs, advertising Delete instead of close buttons', () => {
    setup({ activeTabId: 'notes with spaces' });
    const tablist = screen.getByRole('tablist');
    expect(within(tablist).queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByRole('tab', { name: 'Notes' })).toHaveAttribute(
      'aria-keyshortcuts',
      'Delete'
    );
    expect(screen.getByTitle('Close Notes')).toHaveAttribute('tabindex', '-1');
  });

  it('keeps tab content mounted across tab switches and hide / show', () => {
    const { rerender, ...handlers } = setup({
      activeTabId: 'notes with spaces',
    });
    const draft = screen.getByRole<HTMLInputElement>('textbox', {
      name: 'Draft',
    });
    fireEvent.change(draft, { target: { value: 'unsaved text' } });

    const renderWith = (p: Partial<SidePanelProps>) =>
      rerender(
        <SidePanel
          tabs={tabs}
          open
          onActiveTabChange={handlers.onActiveTabChange}
          onOpenChange={handlers.onOpenChange}
          onTabClose={handlers.onTabClose}
          {...p}
        />
      );
    renderWith({ activeTabId: 'src/app.ts' });
    renderWith({ activeTabId: 'src/app.ts', open: false });
    renderWith({ activeTabId: 'notes with spaces', open: true });

    const after = screen.getByRole<HTMLInputElement>('textbox', {
      name: 'Draft',
    });
    expect(after).toBe(draft);
    expect(after.value).toBe('unsaved text');
  });

  it('collapses to a rail with only the show button, keeping content mounted', () => {
    const { container, onOpenChange } = setup({ open: false });
    const aside = container.querySelector('[data-slot="side-panel"]')!;
    expect(aside).not.toHaveAttribute('hidden');
    expect(aside).toHaveTextContent('App source');
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
    const content = container.querySelector('[data-slot="side-panel-content"]');
    expect(content?.closest('[inert]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show panel' }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('calls onOpenChange(false) from the hide button', () => {
    const { onOpenChange } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Hide panel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('does not submit an enclosing form from the hide button', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <SidePanel
          tabs={tabs}
          open
          onActiveTabChange={() => {}}
          onOpenChange={() => {}}
        />
      </form>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Hide panel' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('renders the empty slot when there are no tabs', () => {
    setup({ tabs: [], empty: <p>Nothing open</p> });
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('Nothing open')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide panel' })).toBeTruthy();
  });

  it('exposes a separator that grows with ArrowLeft in LTR and clamps', () => {
    const { onWidthChange } = setup({
      defaultWidth: 300,
      minWidth: 280,
      maxWidth: 310,
    });
    const handle = screen.getByRole('separator', { name: 'Resize panel' });
    expect(handle).toHaveAttribute('aria-valuenow', '300');
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(onWidthChange).toHaveBeenLastCalledWith(310);
    expect(handle).toHaveAttribute('aria-valuenow', '310');
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(onWidthChange).toHaveBeenLastCalledWith(280);
    fireEvent.keyDown(handle, { key: 'End' });
    expect(onWidthChange).toHaveBeenLastCalledWith(310);
    fireEvent.doubleClick(handle);
    expect(onWidthChange).toHaveBeenLastCalledWith(300);
  });

  it('reports the final clamped width once when a drag ends', () => {
    const { onWidthChange } = setup({ defaultWidth: 400 });
    const handle = screen.getByRole('separator');
    pointer(handle, 'pointerdown', 500);
    pointer(handle, 'pointermove', 400);
    expect(handle).toHaveAttribute('aria-valuenow', '500');
    expect(onWidthChange).not.toHaveBeenCalled();
    pointer(handle, 'pointermove', -2000);
    pointer(handle, 'pointerup', -2000);
    expect(onWidthChange).toHaveBeenCalledTimes(1);
    expect(onWidthChange).toHaveBeenCalledWith(960);
  });

  it('inverts drag and arrow keys in RTL', () => {
    const { onWidthChange } = setup({ defaultWidth: 400 });
    const handle = screen.getByRole('separator');
    // jsdom doesn't inherit `direction` from `dir`; set it on the handle.
    handle.style.direction = 'rtl';
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(onWidthChange).toHaveBeenLastCalledWith(416);
    pointer(handle, 'pointerdown', 500);
    pointer(handle, 'pointermove', 550);
    expect(handle).toHaveAttribute('aria-valuenow', '466');
  });

  it('caps the width at what leaves the host content 320px', () => {
    const resizeContainer = stubContainerWidth(1000);
    const { onWidthChange } = setup({ defaultWidth: 400 });
    const handle = screen.getByRole('separator');
    expect(handle).toHaveAttribute('aria-valuemax', '680');
    fireEvent.keyDown(handle, { key: 'End' });
    expect(onWidthChange).toHaveBeenLastCalledWith(680);
    expect(handle).toHaveAttribute('aria-valuenow', '680');

    // Shrinking the container re-clamps the rendered width, never below min.
    resizeContainer(800);
    expect(handle).toHaveAttribute('aria-valuemax', '480');
    expect(handle).toHaveAttribute('aria-valuenow', '480');
    resizeContainer(400);
    expect(handle).toHaveAttribute('aria-valuemax', '280');
    expect(handle).toHaveAttribute('aria-valuenow', '280');
  });

  it('below md, inerts siblings and moves focus in while open', () => {
    const setWide = stubViewport(false);
    const { rerender } = render(<Host open={false} />);
    const opener = screen.getByRole('button', { name: 'Opener' });
    opener.focus();
    const primary = screen.getByTestId('primary');
    expect(primary).not.toHaveAttribute('inert');

    rerender(<Host open />);
    expect(primary).toHaveAttribute('inert');
    expect(opener).toHaveAttribute('inert');
    expect(document.activeElement).toBe(
      screen.getByRole('tab', { name: 'app.ts' })
    );

    rerender(<Host open={false} />);
    expect(primary).not.toHaveAttribute('inert');
    expect(screen.getByTestId('host-inert')).toHaveAttribute('inert');
    expect(document.activeElement).toBe(opener);

    // Widening past md while open releases the siblings and keeps focus.
    rerender(<Host open />);
    expect(primary).toHaveAttribute('inert');
    setWide(true);
    expect(primary).not.toHaveAttribute('inert');
    expect(document.activeElement).toBe(
      screen.getByRole('tab', { name: 'app.ts' })
    );
  });

  it('returns focus to the opener on hide after the breakpoint changes', () => {
    const setWide = stubViewport(false);
    const { rerender } = render(<Host open={false} />);
    const opener = screen.getByRole('button', { name: 'Opener' });
    opener.focus();
    rerender(<Host open />);
    setWide(true);
    setWide(false);
    setWide(true);
    rerender(<Host open={false} />);
    expect(document.activeElement).toBe(opener);
  });

  it('from md, returns focus to the opener when hidden from inside', () => {
    const { rerender } = render(<Host open={false} />);
    const opener = screen.getByRole('button', { name: 'Opener' });
    opener.focus();
    rerender(<Host open />);
    screen.getByRole('tab', { name: 'app.ts' }).focus();
    rerender(<Host open={false} />);
    expect(document.activeElement).toBe(opener);
  });

  it('keeps focus on the toggle when it collapses the panel', () => {
    const { rerender } = render(<Host open />);
    const toggle = screen.getByRole('button', { name: 'Hide panel' });
    toggle.focus();
    rerender(<Host open={false} />);
    expect(document.activeElement).toBe(toggle);
    expect(toggle).toHaveAccessibleName('Show panel');
  });

  it('returns focus to the current toggle after the first tab arrives', () => {
    const renderPanel = (open: boolean, panelTabs: SidePanelTab[]) => (
      <SidePanel
        tabs={panelTabs}
        open={open}
        onActiveTabChange={() => {}}
        onOpenChange={() => {}}
      />
    );
    const { rerender } = render(renderPanel(false, []));
    screen.getByRole('button', { name: 'Show panel' }).focus();
    rerender(renderPanel(true, []));
    rerender(renderPanel(true, tabs));
    screen.getByRole('tab', { name: 'app.ts' }).focus();
    rerender(renderPanel(false, tabs));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Show panel' })
    );
  });

  it('keeps focus on the toggle while the first tab arrives and the last leaves', () => {
    const renderPanel = (panelTabs: SidePanelTab[]) => (
      <SidePanel
        tabs={panelTabs}
        open
        onActiveTabChange={() => {}}
        onOpenChange={() => {}}
      />
    );
    const { rerender } = render(renderPanel([]));
    const toggle = screen.getByRole('button', { name: 'Hide panel' });
    toggle.focus();
    rerender(renderPanel(tabs));
    expect(document.activeElement).toBe(toggle);
    rerender(renderPanel([]));
    expect(document.activeElement).toBe(toggle);
  });

  it('below md, hides on an unhandled Escape', () => {
    const setWide = stubViewport(false);
    const onKeyDown = vi.fn();
    const { onOpenChange } = setup({ onKeyDown });
    const tab = screen.getByRole('tab', { name: 'app.ts' });

    fireEvent.keyDown(tab, { key: 'Escape' });
    expect(onKeyDown).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);

    // A handled Escape, or one from md up, leaves the panel open.
    onOpenChange.mockClear();
    onKeyDown.mockImplementation((e: React.KeyboardEvent) =>
      e.preventDefault()
    );
    fireEvent.keyDown(tab, { key: 'Escape' });
    onKeyDown.mockReset();
    setWide(true);
    fireEvent.keyDown(tab, { key: 'Escape' });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('below md, inerts a sibling the host adds while the panel is open', async () => {
    stubViewport(false);
    const Swapping = ({ view }: { view: string }) => (
      <div>
        <main key={view} data-testid={view}>
          {view}
        </main>
        <SidePanel
          tabs={tabs}
          open
          onActiveTabChange={() => {}}
          onOpenChange={() => {}}
        />
      </div>
    );
    const { rerender } = render(<Swapping view="first" />);
    expect(screen.getByTestId('first')).toHaveAttribute('inert');

    rerender(<Swapping view="second" />);
    // MutationObserver callbacks run as a microtask.
    await act(async () => {});
    expect(screen.getByTestId('second')).toHaveAttribute('inert');
  });

  it('below md, two open panels in one container do not inert each other', () => {
    stubViewport(false);
    render(
      <div>
        <main data-testid="primary">Primary</main>
        <SidePanel
          tabs={tabs}
          open
          onActiveTabChange={() => {}}
          onOpenChange={() => {}}
        />
        <SidePanel
          tabs={tabs}
          open
          onActiveTabChange={() => {}}
          onOpenChange={() => {}}
        />
      </div>
    );
    expect(screen.getByTestId('primary')).toHaveAttribute('inert');
    for (const aside of screen.getAllByRole('complementary')) {
      expect(aside).not.toHaveAttribute('inert');
    }
  });

  it('from md, leaves siblings and focus alone', () => {
    const { rerender } = render(<Host open={false} />);
    const opener = screen.getByRole('button', { name: 'Opener' });
    opener.focus();
    rerender(<Host open />);
    expect(screen.getByTestId('primary')).not.toHaveAttribute('inert');
    expect(document.activeElement).toBe(opener);
  });

  it('follows a controlled width', () => {
    setup({ width: 500 });
    expect(screen.getByRole('separator')).toHaveAttribute(
      'aria-valuenow',
      '500'
    );
  });

  it('does not produce duplicate DOM ids across two panels', () => {
    const { container } = render(
      <>
        <SidePanel
          tabs={tabs}
          open
          onActiveTabChange={() => {}}
          onOpenChange={() => {}}
        />
        <SidePanel
          tabs={tabs}
          open
          onActiveTabChange={() => {}}
          onOpenChange={() => {}}
        />
      </>
    );
    const ids = Array.from(container.querySelectorAll('[id]'), (el) => el.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tab of screen.getAllByRole('tab')) {
      const panel = document.getElementById(tab.getAttribute('aria-controls')!);
      expect(panel).toHaveAttribute('aria-labelledby', tab.id);
    }
  });

  it('keeps ids distinct across roots whose prefixes differ by punctuation', () => {
    const markup = ['app-', 'app_']
      .map((identifierPrefix) =>
        renderToString(
          <SidePanel
            tabs={tabs}
            open
            onActiveTabChange={() => {}}
            onOpenChange={() => {}}
          />,
          { identifierPrefix }
        )
      )
      .join('');
    const ids = Array.from(markup.matchAll(/ id="([^"]+)"/g), (m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
