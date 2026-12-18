import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithTheme } from '../../test/test-utils';
import { Button } from '../Button';
import {
  Dropdown,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
  DropdownSubmenu,
} from './Dropdown';

/** Moves the clock past the moment just after opening (openingScrollWindow). */
function pastOpening() {
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + 1000);
}

/** A Dropdown inside a scroller, as in a thread or a list. */
function renderInScroller(searchable = false) {
  renderWithTheme(
    <div data-testid="thread" style={{ overflow: 'auto', height: 100 }}>
      <Dropdown searchable={searchable} trigger={<Button>Open menu</Button>}>
        <DropdownItem>Alpha</DropdownItem>
      </Dropdown>
    </div>
  );
  const thread = screen.getByTestId('thread');
  const trigger = screen.getByRole('button', { name: 'Open menu' });
  return { thread, trigger };
}

describe('Dropdown', () => {
  it('closes an action menu when an item opens another interface', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithTheme(
      <Dropdown trigger={<Button>Actions</Button>}>
        <DropdownItem onClick={onClick}>Edit role</DropdownItem>
      </Dropdown>
    );
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit role' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  afterEach(() => vi.restoreAllMocks());

  it('closes when what holds its trigger scrolls, not for a scroll inside the menu', async () => {
    const user = userEvent.setup();
    const { thread, trigger } = renderInScroller();
    await user.click(trigger);
    fireEvent.scroll(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    pastOpening();
    fireEvent.scroll(thread);
    await vi.waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('stays open for the scroll that arrives just after opening', async () => {
    // A browser sends the scroll that brought the trigger into view (a tap
    // ending a fling, a test scrolling to it) a frame after the tap.
    const user = userEvent.setup();
    const { thread, trigger } = renderInScroller();
    await user.click(trigger);
    fireEvent.scroll(thread);
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('closes on a scroll while the search field has focus', async () => {
    const user = userEvent.setup();
    const { thread, trigger } = renderInScroller(true);
    await user.click(trigger);
    const search = screen.getByRole('searchbox', {
      name: 'Search dropdown items',
    });
    await waitFor(() => expect(search).toHaveFocus());
    pastOpening();
    fireEvent.scroll(thread);
    await vi.waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('stays open for the scroll the on-screen keyboard makes as it opens', async () => {
    // jsdom has no visualViewport; an EventTarget stands in for it.
    const viewport = new window.EventTarget();
    vi.stubGlobal('visualViewport', viewport);
    try {
      const user = userEvent.setup();
      const { thread, trigger } = renderInScroller(true);
      await user.click(trigger);
      await waitFor(() =>
        expect(
          screen.getByRole('searchbox', { name: 'Search dropdown items' })
        ).toHaveFocus()
      );
      pastOpening();
      viewport.dispatchEvent(new Event('resize'));
      fireEvent.scroll(thread);
      expect(screen.getByRole('menu')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('renders a search input when searchable is enabled', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown searchable trigger={<Button>Open menu</Button>}>
        <DropdownItem>Alpha</DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    expect(
      screen.getByRole('searchbox', { name: 'Search dropdown items' })
    ).toBeInTheDocument();
  });

  it('does not render the search input inside the role="menu" element', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown searchable trigger={<Button>Open menu</Button>}>
        <DropdownItem>Alpha</DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    const menu = screen.getByRole('menu');
    const searchInput = screen.getByRole('searchbox', {
      name: 'Search dropdown items',
    });

    expect(menu).not.toContainElement(searchInput);
  });

  it('filters dropdown items based on the search query', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown searchable trigger={<Button>Open menu</Button>}>
        <DropdownLabel>Actions</DropdownLabel>
        <DropdownItem>Alpha</DropdownItem>
        <DropdownItem>Beta</DropdownItem>
        <DropdownSeparator />
        <DropdownItem>Gamma</DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.type(
      screen.getByRole('searchbox', { name: 'Search dropdown items' }),
      'bet'
    );

    expect(screen.getByRole('menuitem', { name: 'Beta' })).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Alpha' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Gamma' })
    ).not.toBeInTheDocument();
    expect(screen.getByText('Actions')).toBeInTheDocument();
  });

  it('renders an empty state when no items match', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown
        searchable
        searchEmptyState="Nothing matched"
        trigger={<Button>Open menu</Button>}
      >
        <DropdownItem>Alpha</DropdownItem>
        <DropdownItem>Beta</DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.type(
      screen.getByRole('searchbox', { name: 'Search dropdown items' }),
      'zzz'
    );

    expect(screen.getByText('Nothing matched')).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Alpha' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Beta' })
    ).not.toBeInTheDocument();
  });

  it('uses custom searchText when provided', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown searchable trigger={<Button>Open menu</Button>}>
        <DropdownItem searchText="new patient intake">Create</DropdownItem>
        <DropdownItem>Archive</DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.type(
      screen.getByRole('searchbox', { name: 'Search dropdown items' }),
      'patient'
    );

    expect(
      screen.getByRole('menuitem', { name: 'Create' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Archive' })
    ).not.toBeInTheDocument();
  });

  it('matches both the visible label and custom searchText when searchText is provided', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown searchable trigger={<Button>Open menu</Button>}>
        <DropdownItem searchText="schedule appointment">
          Schedule Visit
        </DropdownItem>
        <DropdownItem searchText="send secure message">
          Message Patient
        </DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.type(
      screen.getByRole('searchbox', { name: 'Search dropdown items' }),
      'visit'
    );

    expect(
      screen.getByRole('menuitem', { name: 'Schedule Visit' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Message Patient' })
    ).not.toBeInTheDocument();
  });

  it('supports multi-select items with checkbox semantics', async () => {
    const user = userEvent.setup();
    const handleSelectedValuesChange = vi.fn();

    renderWithTheme(
      <Dropdown
        multiSelect
        defaultSelectedValues={['alpha']}
        onSelectedValuesChange={handleSelectedValuesChange}
        trigger={<Button>Open menu</Button>}
      >
        <DropdownItem value="alpha">Alpha</DropdownItem>
        <DropdownItem value="beta">Beta</DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    const alphaItem = screen.getByRole('menuitemcheckbox', { name: 'Alpha' });
    const betaItem = screen.getByRole('menuitemcheckbox', { name: 'Beta' });

    expect(alphaItem).toHaveAttribute('aria-checked', 'true');
    expect(betaItem).toHaveAttribute('aria-checked', 'false');

    await user.click(betaItem);

    expect(betaItem).toHaveAttribute('aria-checked', 'true');
    expect(handleSelectedValuesChange).toHaveBeenCalledWith(['alpha', 'beta']);
  });

  it('keeps multi-select behavior when filtering searchable dropdowns', async () => {
    const user = userEvent.setup();

    function SearchableMultiSelectHarness() {
      const [selectedValues, setSelectedValues] = React.useState<string[]>([]);

      return (
        <Dropdown
          searchable
          multiSelect
          selectedValues={selectedValues}
          onSelectedValuesChange={setSelectedValues}
          trigger={<Button>Open menu</Button>}
        >
          <DropdownItem value="schedule" searchText="schedule appointment">
            Schedule Visit
          </DropdownItem>
          <DropdownItem value="message" searchText="send secure message">
            Message Patient
          </DropdownItem>
        </Dropdown>
      );
    }

    renderWithTheme(<SearchableMultiSelectHarness />);

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.type(
      screen.getByRole('searchbox', { name: 'Search dropdown items' }),
      'secure'
    );

    const messageItem = screen.getByRole('menuitemcheckbox', {
      name: 'Message Patient',
    });

    expect(
      screen.queryByRole('menuitemcheckbox', { name: 'Schedule Visit' })
    ).not.toBeInTheDocument();

    await user.click(messageItem);

    expect(messageItem).toHaveAttribute('aria-checked', 'true');
  });

  it('selects all multi-select items when the select-all control is used', async () => {
    const user = userEvent.setup();

    function MultiSelectHarness() {
      const [selectedValues, setSelectedValues] = React.useState<string[]>([]);

      return (
        <Dropdown
          multiSelect
          showSelectAll
          selectedValues={selectedValues}
          onSelectedValuesChange={setSelectedValues}
          trigger={<Button>Open menu</Button>}
        >
          <DropdownItem value="alpha">Alpha</DropdownItem>
          <DropdownItem value="beta">Beta</DropdownItem>
        </Dropdown>
      );
    }

    renderWithTheme(<MultiSelectHarness />);

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.click(
      screen.getByRole('menuitemcheckbox', { name: 'Select all' })
    );

    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Alpha' })
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Beta' })
    ).toHaveAttribute('aria-checked', 'true');
  });

  it('select all targets only visible searchable items', async () => {
    const user = userEvent.setup();

    function SearchableSelectAllHarness() {
      const [selectedValues, setSelectedValues] = React.useState<string[]>([
        'alpha',
      ]);

      return (
        <Dropdown
          searchable
          multiSelect
          showSelectAll
          selectedValues={selectedValues}
          onSelectedValuesChange={setSelectedValues}
          trigger={<Button>Open menu</Button>}
        >
          <DropdownItem value="alpha" searchText="alpha primary">
            Alpha
          </DropdownItem>
          <DropdownItem value="beta" searchText="beta visible">
            Beta
          </DropdownItem>
          <DropdownItem value="gamma" searchText="gamma visible">
            Gamma
          </DropdownItem>
        </Dropdown>
      );
    }

    renderWithTheme(<SearchableSelectAllHarness />);

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.type(
      screen.getByRole('searchbox', { name: 'Search dropdown items' }),
      'visible'
    );

    const selectAllItem = screen.getByRole('menuitemcheckbox', {
      name: 'Select all',
    });

    expect(selectAllItem).toHaveAttribute('aria-checked', 'false');
    expect(
      screen.queryByRole('menuitemcheckbox', { name: 'Alpha' })
    ).not.toBeInTheDocument();

    await user.click(selectAllItem);

    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Beta' })
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Gamma' })
    ).toHaveAttribute('aria-checked', 'true');
  });

  it('select all includes items nested in a submenu', async () => {
    const user = userEvent.setup();
    const handleSelectedValuesChange = vi.fn();

    renderWithTheme(
      <Dropdown
        multiSelect
        showSelectAll
        selectedValues={[]}
        onSelectedValuesChange={handleSelectedValuesChange}
        trigger={<Button>Open menu</Button>}
      >
        <DropdownItem value="alpha">Alpha</DropdownItem>
        <DropdownSubmenu label="More">
          <DropdownItem value="beta">Beta</DropdownItem>
          <DropdownItem value="gamma">Gamma</DropdownItem>
        </DropdownSubmenu>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.click(
      screen.getByRole('menuitemcheckbox', { name: 'Select all' })
    );

    expect(handleSelectedValuesChange).toHaveBeenCalledWith([
      'alpha',
      'beta',
      'gamma',
    ]);
  });

  it('inverts submenu open/close arrows under RTL', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown trigger={<Button>Open menu</Button>}>
        <DropdownItem value="alpha">Alpha</DropdownItem>
        <DropdownSubmenu label="More">
          <DropdownItem value="beta">Beta</DropdownItem>
        </DropdownSubmenu>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const trigger = screen.getByRole('menuitem', { name: /More/ });
    // jsdom does not cascade dir → direction; set both on the handler element.
    trigger.setAttribute('dir', 'rtl');
    trigger.style.direction = 'rtl';

    // ArrowRight (the LTR open key) must do nothing under RTL…
    fireEvent.keyDown(trigger, { key: 'ArrowRight' });
    expect(screen.queryByRole('menuitem', { name: 'Beta' })).toBeNull();

    // …while ArrowLeft opens toward the inline-end.
    fireEvent.keyDown(trigger, { key: 'ArrowLeft' });
    const submenuItem = await screen.findByRole('menuitem', { name: 'Beta' });

    // The flyout is portaled to document.body, outside the dir override, so
    // its close key must come from the direction sampled at the trigger:
    // ArrowRight closes it again, dispatched on the focused submenu item.
    fireEvent.keyDown(submenuItem, { key: 'ArrowRight' });
    expect(screen.queryByRole('menuitem', { name: 'Beta' })).toBeNull();
  });

  it('carries a local dir island onto the portaled menu', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown trigger={<Button>Open menu</Button>}>
        <DropdownItem value="alpha">Alpha</DropdownItem>
      </Dropdown>
    );

    const trigger = screen.getByRole('button', { name: 'Open menu' });
    // jsdom does not cascade dir → direction (nor inherit it in computed
    // styles); set both directly on the trigger element — the node the
    // Dropdown resolves its direction from. This also covers a `dir` set on
    // the trigger itself rather than an ancestor island.
    act(() => {
      trigger.setAttribute('dir', 'rtl');
      trigger.style.direction = 'rtl';
    });

    await user.click(trigger);
    const menu = await screen.findByRole('menu');
    // `dir` lives on the portaled panel (the scroll container's wrapper),
    // outside the island — the component must carry the direction along.
    const panel = menu.closest('[data-slot="dropdown-menu"]');
    expect(panel).toHaveAttribute('dir', 'rtl');

    // Reactive, not sampled at open: a live dir flip updates the open menu.
    // The hook hears about it via MutationObserver, which delivers async.
    act(() => {
      trigger.setAttribute('dir', 'ltr');
      trigger.style.direction = 'ltr';
    });
    await waitFor(() => expect(panel).toHaveAttribute('dir', 'ltr'));
  });

  it('re-resolves direction when the trigger node is replaced while open', async () => {
    const user = userEvent.setup();

    // jsdom does not cascade dir → direction; pass the inline style too.
    const { rerender } = renderWithTheme(
      <Dropdown trigger={<Button key="ltr">Open menu</Button>}>
        <DropdownItem value="alpha">Alpha</DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = await screen.findByRole('menu');
    const panel = menu.closest('[data-slot="dropdown-menu"]');
    expect(panel).toHaveAttribute('dir', 'ltr');
    const originalTrigger = screen.getByRole('button', { name: 'Open menu' });

    // Keyed replacement: the new trigger node is inserted with `dir` already
    // set, so no attribute mutation ever fires — only the post-commit node
    // identity check can catch it.
    rerender(
      <Dropdown
        trigger={
          <Button key="rtl" dir="rtl" style={{ direction: 'rtl' }}>
            Open menu
          </Button>
        }
      >
        <DropdownItem value="alpha">Alpha</DropdownItem>
      </Dropdown>
    );

    // Confirm this really was a replacement, not an in-place mutation —
    // otherwise the MutationObserver would mask a stale node.
    const newTrigger = screen.getByRole('button', { name: 'Open menu' });
    expect(newTrigger).not.toBe(originalTrigger);

    await waitFor(() => expect(panel).toHaveAttribute('dir', 'rtl'));
  });

  it('shows an indeterminate select-all state when some visible items are selected', async () => {
    const user = userEvent.setup();

    renderWithTheme(
      <Dropdown
        multiSelect
        showSelectAll
        selectedValues={['alpha']}
        trigger={<Button>Open menu</Button>}
      >
        <DropdownItem value="alpha">Alpha</DropdownItem>
        <DropdownItem value="beta">Beta</DropdownItem>
      </Dropdown>
    );

    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Select all' })
    ).toHaveAttribute('aria-checked', 'mixed');
  });
});

describe('keyboard action menus', () => {
  it('opens at either end, skips disabled items, wraps and restores the trigger', async () => {
    const user = userEvent.setup();
    const edit = vi.fn();
    renderWithTheme(
      <>
        <Dropdown focusOnOpen trigger={<Button>Options</Button>}>
          <DropdownItem onClick={edit}>Edit</DropdownItem>
          <DropdownItem disabled>Hidden action</DropdownItem>
          <DropdownSeparator />
          <DropdownItem>Remove</DropdownItem>
        </Dropdown>
        <Button>After</Button>
      </>
    );
    const trigger = screen.getByRole('button', { name: 'Options' });
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Remove' })).toHaveFocus()
    );
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Remove' })).toHaveFocus();
    await user.keyboard('{Home}{End}{Escape}');
    expect(trigger).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus()
    );
    await user.keyboard('{Enter}');
    expect(edit).toHaveBeenCalledOnce();
    expect(trigger).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus()
    );
    // The browser continues from this point. Playwright checks the next tab stop.
    const editAction = screen.getByRole('menuitem', { name: 'Edit' });
    expect(fireEvent.keyDown(editAction, { key: 'Tab' })).toBe(true);
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
