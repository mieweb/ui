import * as React from 'react';
import { describe, it, expect, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { MotionProvider } from '../../motion/MotionProvider';
import { Modal, ModalBody, ModalHeader, ModalTitle } from '../Modal';
import { CountBadge, type CountBadgeItem } from './CountBadge';

const ITEMS: CountBadgeItem[] = [
  { id: '1', label: 'Labs', status: 'active' },
  { id: '2', label: 'Order', status: 'pending' },
  { id: '3', label: 'Meds', status: 'overdue' },
];

// jsdom doesn't move focus on from where a handled Tab leaves it, so these check
// where that is. tests/visual/countbadge-keyboard.spec.ts checks the rest.

const badge = () => screen.getByRole('button', { name: /^Tasks/ });
const list = () => screen.queryByRole('dialog', { name: 'Tasks' });
const dots = (label: string) =>
  screen.getByRole('button', { name: `Actions for ${label}` });
const item = (name: string) => screen.getByRole('menuitem', { name });

/** The badge between two buttons, with items the host can remove. */
function Host({
  deleteAfter,
  ...props
}: Partial<React.ComponentProps<typeof CountBadge>> & {
  /** Removes a deleted item this many ms later, like a server would. */
  deleteAfter?: number;
}) {
  const [items, setItems] = React.useState(props.items ?? ITEMS);
  return (
    <>
      <button>Before</button>
      <CountBadge
        label="Tasks"
        onView={() => {}}
        onEdit={() => {}}
        onDelete={({ id }) => {
          const remove = () =>
            setItems((all) => all.filter((entry) => entry.id !== id));
          if (deleteAfter) setTimeout(remove, deleteAfter);
          else remove();
        }}
        {...props}
        count={items.length}
        items={items}
      />
      <button>After</button>
    </>
  );
}

async function openList(ui = <Host />) {
  const user = userEvent.setup();
  render(ui);
  act(() => badge().focus());
  await user.keyboard('{Enter}');
  return user;
}

describe('CountBadge keyboard', () => {
  it('says it opens a dialog, and names it', async () => {
    const user = userEvent.setup();
    render(<Host />);
    expect(badge()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(badge()).not.toHaveAttribute('aria-controls');
    await user.click(badge());
    expect(list()).toHaveAttribute('id', badge().getAttribute('aria-controls'));
  });

  it('gives its ref the button, and null while it’s hidden', () => {
    const ref = React.createRef<HTMLButtonElement>();
    const { rerender } = render(
      <CountBadge ref={ref} label="Tasks" count={1} />
    );
    expect(ref.current).toBe(badge());
    rerender(<CountBadge ref={ref} label="Tasks" count={0} />);
    expect(ref.current).toBeNull();
    rerender(<CountBadge ref={ref} label="Tasks" count={2} />);
    expect(ref.current).toBe(badge());
  });

  it('stays a plain button without items', () => {
    render(<CountBadge label="Tasks" count={3} />);
    expect(badge()).not.toHaveAttribute('aria-haspopup');
    expect(badge()).not.toHaveAttribute('aria-expanded');
  });

  it('moves focus into the list, and Tab goes through the rows and out', async () => {
    const user = await openList();
    await waitFor(() => expect(dots('Labs')).toHaveFocus());
    await user.tab();
    expect(dots('Order')).toHaveFocus();
    await user.tab();
    expect(dots('Meds')).toHaveFocus();
    fireEvent.keyDown(dots('Meds'), { key: 'Tab' });
    expect(badge()).toHaveFocus();
    expect(list()).toBeNull();
  });

  it('goes back to the badge with Shift+Tab from the first row', async () => {
    const user = await openList();
    await waitFor(() => expect(dots('Labs')).toHaveFocus());
    await user.tab({ shift: true });
    expect(badge()).toHaveFocus();
    expect(list()).toBeNull();
  });

  it('focuses the list itself when opened with the mouse', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(badge());
    await waitFor(() => expect(list()).toHaveFocus());
    await user.tab();
    expect(dots('Labs')).toHaveFocus();
  });

  it('focuses the scrolling part when the rows have no actions', async () => {
    await openList(<Host actions={[]} />);
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute(
        'data-slot',
        'count-badge-menu-scroll'
      )
    );
  });

  it('closes the row menu, then the list, with Escape', async () => {
    const user = await openList();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(item('View')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(item('Edit')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(dots('Order')).toHaveFocus();
    expect(list()).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(badge()).toHaveFocus();
    expect(list()).toBeNull();
  });

  it.each([
    ['Labs', 'the row, for the browser to carry on', 'Actions for Labs', true],
    ['Meds', 'the badge if it’s the last one', /^Tasks/, false],
  ])(
    'closes the row menu of %s with Tab and lands on %s',
    async (row, _, name, listOpen) => {
      const user = await openList();
      act(() => dots(row).focus());
      await user.keyboard('{Enter}{End}');
      fireEvent.keyDown(item('Delete'), { key: 'Tab' });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(screen.getByRole('button', { name })).toHaveFocus();
      expect(list() !== null).toBe(listOpen);
    }
  );

  it('keeps one row menu open at a time, and chooses with the mouse', async () => {
    const user = await openList();
    await user.click(dots('Labs'));
    await user.click(dots('Meds'));
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    await user.click(item('View'));
    expect(
      screen.getByRole('dialog', { name: 'Tasks: Meds' })
    ).toBeInTheDocument();
  });

  it('closes on a press outside, but not inside the row menu', async () => {
    const user = await openList();
    await user.click(dots('Labs'));
    await user.pointer({ target: item('View'), keys: '[MouseLeft>]' });
    expect(list()).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'After' }));
    expect(list()).toBeNull();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
  });

  it('keeps clicks in the row menu from what holds the badge', async () => {
    const onClick = vi.fn();
    const user = await openList(
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
      <div onClick={onClick}>
        <Host />
      </div>
    );
    onClick.mockClear();
    await user.click(dots('Labs'));
    await user.click(item('View'));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('CountBadge focus after a dialog', () => {
  const choose = async (
    user: ReturnType<typeof userEvent.setup>,
    row: string,
    action: string
  ) => {
    act(() => dots(row).focus());
    await user.keyboard('{Enter}');
    act(() => item(action).focus());
    await user.keyboard('{Enter}');
  };
  const confirmDelete = async (user: ReturnType<typeof userEvent.setup>) => {
    act(() => screen.getByRole('button', { name: 'Delete' }).focus());
    await user.keyboard('{Enter}');
  };

  it.each(['View', 'Edit', 'Delete'])(
    'returns to the row when %s closes',
    async (action) => {
      const user = await openList();
      await choose(user, 'Order', action);
      expect(dots('Order')).not.toHaveFocus();
      await user.keyboard('{Escape}');
      expect(dots('Order')).toHaveFocus();
    }
  );

  it('returns to the row after going from View to Edit', async () => {
    const user = await openList();
    await choose(user, 'Order', 'View');
    act(() => screen.getByRole('button', { name: 'Edit' }).focus());
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Label' })).toHaveValue('Order');
    await user.keyboard('{Escape}');
    expect(dots('Order')).toHaveFocus();
  });

  it('returns to the row when a host’s own dialog closes', async () => {
    function CustomHost() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <Host
            actions={[
              { key: 'assign', label: 'Assign', onClick: () => setOpen(true) },
            ]}
          />
          <Modal open={open} onOpenChange={setOpen}>
            <ModalHeader>
              <ModalTitle>Assign</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <input aria-label="Name" />
            </ModalBody>
          </Modal>
        </>
      );
    }
    const user = await openList(<CustomHost />);
    await choose(user, 'Order', 'Assign');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(dots('Order')).toHaveFocus();
  });

  it('returns to the badge when a click in the dialog closed the list', async () => {
    const user = await openList();
    await choose(user, 'Order', 'Edit');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(list()).toBeNull();
    expect(badge()).toHaveFocus();
  });

  it.each([
    ['at once', undefined],
    ['later', 20],
  ])('moves to a row that is left when it’s removed %s', async (_, delay) => {
    const user = await openList(<Host deleteAfter={delay} />);
    await choose(user, 'Order', 'Delete');
    await confirmDelete(user);
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Actions for Order' })
      ).toBeNull()
    );
    await waitFor(() => expect(dots('Meds')).toHaveFocus());
  });

  it.each([
    ['the badge if it’s still shown', true, undefined, /^Tasks/],
    ['the badge if it’s still shown, later', true, 20, /^Tasks/],
    ['the next control if it’s hidden', false, undefined, 'After'],
    ['the next control if it’s hidden, later', false, 20, 'After'],
  ])(
    'moves to %s after the last row is deleted',
    async (_, showZero, delay, name) => {
      const user = await openList(
        <Host items={[ITEMS[0]]} showZero={showZero} deleteAfter={delay} />
      );
      await choose(user, 'Labs', 'Delete');
      await confirmDelete(user);
      await waitFor(() => expect(list()).toBeNull());
      await waitFor(() =>
        expect(screen.getByRole('button', { name })).toHaveFocus()
      );
    }
  );

  it('moves to the next control when a click deletes the last row later', async () => {
    const user = await openList(<Host items={[ITEMS[0]]} deleteAfter={20} />);
    await choose(user, 'Labs', 'Delete');
    // The click closes the list, so focus is on the badge when it goes.
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(badge()).toHaveFocus();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
    );
  });

  it('skips a badge and nearby controls that can’t take focus', async () => {
    function DisablingHost() {
      const [items, setItems] = React.useState([ITEMS[0]]);
      const done = items.length === 0;
      return (
        <>
          <button>Before</button>
          <CountBadge
            label="Tasks"
            count={items.length}
            items={items}
            showZero
            disabled={done}
            onDelete={() => setItems([])}
          />
          <button disabled={done}>After</button>
        </>
      );
    }
    const user = await openList(<DisablingHost />);
    await choose(user, 'Labs', 'Delete');
    await confirmDelete(user);
    expect(badge()).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus()
    );
  });

  it('moves to a row that is left when its menu goes with it', async () => {
    const props = { label: 'Tasks', onView: () => {} };
    const user = userEvent.setup();
    const { rerender } = render(
      <CountBadge {...props} count={3} items={ITEMS} />
    );
    await user.click(badge());
    act(() => dots('Labs').focus());
    await user.keyboard('{Enter}');
    expect(item('View')).toHaveFocus();
    rerender(<CountBadge {...props} count={2} items={ITEMS.slice(1)} />);
    await waitFor(() => expect(dots('Order')).toHaveFocus());
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('keeps the menu closed when a removed row comes back', async () => {
    const props = { label: 'Tasks', onView: () => {} };
    const user = userEvent.setup();
    const { rerender } = render(
      <CountBadge {...props} count={3} items={ITEMS} />
    );
    await user.click(badge());
    await user.click(dots('Labs'));
    expect(item('View')).toBeVisible();
    rerender(<CountBadge {...props} count={2} items={ITEMS.slice(1)} />);
    rerender(<CountBadge {...props} count={3} items={ITEMS} />);
    expect(dots('Labs')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  describe('when a host’s own dialog removes the row', () => {
    /** Removes the row with "Remove", and closes with "Close" or "Both". */
    function RemovingHost({ initial = ITEMS }) {
      const [items, setItems] = React.useState(initial);
      const [target, setTarget] = React.useState<CountBadgeItem | null>(null);
      const remove = () => setItems((all) => all.filter((e) => e !== target));
      return (
        <>
          <CountBadge
            label="Tasks"
            count={items.length}
            items={items}
            actions={[{ key: 'done', label: 'Finish', onClick: setTarget }]}
          />
          <Modal open={!!target} onOpenChange={() => setTarget(null)}>
            <ModalHeader>
              <ModalTitle>Finish</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <button onClick={remove}>Remove</button>
              <button onClick={() => setTarget(null)}>Close</button>
              <button
                onClick={() => {
                  remove();
                  setTarget(null);
                }}
              >
                Both
              </button>
            </ModalBody>
          </Modal>
        </>
      );
    }
    const press = async (
      user: ReturnType<typeof userEvent.setup>,
      name: string
    ) => {
      act(() => screen.getByRole('button', { name }).focus());
      await user.keyboard('{Enter}');
    };

    it('moves to a row that is left when both happen at once', async () => {
      const user = await openList(<RemovingHost />);
      await choose(user, 'Order', 'Finish');
      await press(user, 'Both');
      await waitFor(() => expect(dots('Meds')).toHaveFocus());
    });

    it('waits for the dialog to close when the row goes first', async () => {
      const user = await openList(<RemovingHost />);
      await choose(user, 'Order', 'Finish');
      await press(user, 'Remove');
      expect(screen.getByRole('button', { name: 'Remove' })).toHaveFocus();
      // The dialog keeps focus even if it falls to the page and the host updates.
      act(() => (document.activeElement as HTMLElement).blur());
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
      expect(document.body).toHaveFocus();
      await press(user, 'Close');
      await waitFor(() => expect(dots('Meds')).toHaveFocus());
    });

    it('goes to the badge when a click in the dialog closed the list', async () => {
      const user = await openList(<RemovingHost />);
      await choose(user, 'Order', 'Finish');
      await user.click(screen.getByRole('button', { name: 'Both' }));
      await waitFor(() => expect(badge()).toHaveFocus());
    });

    it('waits for a dialog that animates out', async () => {
      const user = await openList(
        <MotionProvider>
          <RemovingHost />
        </MotionProvider>
      );
      await choose(user, 'Order', 'Finish');
      await press(user, 'Both');
      await waitFor(() => expect(dots('Meds')).toHaveFocus());
      expect(screen.queryByRole('dialog', { name: 'Finish' })).toBeNull();
    });

    it('works when the badge doesn’t render as the dialog closes', async () => {
      const Badge = React.memo(CountBadge);
      const dialog = { show: (_: CountBadgeItem) => {} };
      const actions = [
        {
          key: 'done',
          label: 'Finish',
          onClick: (chosen: CountBadgeItem) => dialog.show(chosen),
        },
      ];
      function Dialog({ onRemove }: { onRemove: (id: string) => void }) {
        const [target, setTarget] = React.useState<CountBadgeItem | null>(null);
        dialog.show = setTarget;
        return (
          <Modal open={!!target} onOpenChange={() => setTarget(null)}>
            <ModalBody>
              <button onClick={() => onRemove(target!.id)}>Remove</button>
              <button onClick={() => setTarget(null)}>Close</button>
            </ModalBody>
          </Modal>
        );
      }
      function SplitHost() {
        const [items, setItems] = React.useState(ITEMS);
        const remove = (id: string) =>
          setItems((all) => all.filter((entry) => entry.id !== id));
        return (
          <>
            <Badge label="Tasks" count={3} items={items} actions={actions} />
            <Dialog onRemove={remove} />
          </>
        );
      }
      const user = await openList(<SplitHost />);
      await choose(user, 'Order', 'Finish');
      await press(user, 'Remove');
      await press(user, 'Close');
      await waitFor(() => expect(dots('Meds')).toHaveFocus());
    });

    it('works with a dialog that stays on the page while hidden', async () => {
      // jsdom has no checkVisibility.
      const { prototype } = HTMLElement;
      prototype.checkVisibility = function () {
        return !this.closest('[hidden]');
      };
      function HidingHost() {
        const [items, setItems] = React.useState(ITEMS);
        const [target, setTarget] = React.useState<CountBadgeItem | null>(null);
        const field = React.useRef<HTMLButtonElement>(null);
        React.useEffect(() => {
          if (target) field.current?.focus();
        }, [target]);
        return (
          <>
            <CountBadge
              label="Tasks"
              count={items.length}
              items={items}
              actions={[{ key: 'done', label: 'Finish', onClick: setTarget }]}
            />
            <div role="dialog" aria-modal="true" hidden={!target}>
              <button
                ref={field}
                onClick={(event) => {
                  setItems((all) => all.filter((entry) => entry !== target));
                  setTarget(null);
                  // Browsers blur what gets hidden.
                  event.currentTarget.blur();
                }}
              >
                Both
              </button>
            </div>
          </>
        );
      }
      try {
        const user = await openList(<HidingHost />);
        await choose(user, 'Order', 'Finish');
        expect(screen.getByRole('button', { name: 'Both' })).toHaveFocus();
        await user.keyboard('{Enter}');
        await waitFor(() => expect(dots('Meds')).toHaveFocus());
      } finally {
        Reflect.deleteProperty(prototype, 'checkVisibility');
      }
    });

    it('moves to the next control when the badge is in a dialog and hides', async () => {
      const user = await openList(
        <Modal open onOpenChange={() => {}}>
          <ModalBody>
            <RemovingHost initial={[ITEMS[0]]} />
            <button>After</button>
          </ModalBody>
        </Modal>
      );
      await choose(user, 'Labs', 'Finish');
      await press(user, 'Both');
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
      );
    });

    it('leaves focus alone once the user has moved on', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<RemovingHost />);
      await user.click(badge());
      await choose(user, 'Order', 'Finish');
      await user.click(screen.getByRole('button', { name: 'Close' }));
      await user.click(document.body);
      rerender(<RemovingHost />);
      expect(document.body).toHaveFocus();
    });
  });

  it('leaves focus alone when rows change while it’s elsewhere', async () => {
    const props = { label: 'Tasks', onView: () => {} };
    const user = userEvent.setup();
    const { rerender } = render(
      <CountBadge {...props} count={3} items={ITEMS} />
    );
    await user.click(badge());
    await user.click(document.body);
    rerender(<CountBadge {...props} count={2} items={ITEMS.slice(1)} />);
    expect(document.body).toHaveFocus();
  });
});
