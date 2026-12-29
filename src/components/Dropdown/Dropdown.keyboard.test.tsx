import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../Button';
import { Modal, ModalBody } from '../Modal';
import { Sheet } from '../Sheet';
import {
  Dropdown,
  DropdownContent,
  DropdownHeader,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
  DropdownSubmenu,
  type DropdownProps,
} from './Dropdown';

const trigger = () => screen.getByRole('button', { name: 'Open' });
const item = (name: string) => screen.getByRole('menuitem', { name });
const menu = () => screen.queryByRole('menu', { name: 'Open' });

function Fruit(props: Partial<DropdownProps>) {
  return (
    <Dropdown trigger={<Button>Open</Button>} {...props}>
      {props.children ?? (
        <>
          <DropdownItem>Apple</DropdownItem>
          <DropdownItem disabled>Banana</DropdownItem>
          <DropdownItem>Cherry</DropdownItem>
          <DropdownItem>Coconut</DropdownItem>
        </>
      )}
    </Dropdown>
  );
}

/** Opens the menu with `key` on the trigger. */
async function openWith(key: string, ui: React.ReactElement = <Fruit />) {
  const user = userEvent.setup();
  render(ui);
  trigger().focus();
  await user.keyboard(key);
  expect(menu()).toBeInTheDocument();
  return user;
}

describe('Dropdown keyboard support', () => {
  describe('opening', () => {
    it.each(['{Enter}', ' ', '{ArrowDown}'])(
      'focuses the first item when opened with "%s"',
      async (key) => {
        await openWith(key);
        await waitFor(() => expect(item('Apple')).toHaveFocus());
      }
    );

    it('focuses the last item when opened with ArrowUp', async () => {
      await openWith('{ArrowUp}');
      await waitFor(() => expect(item('Coconut')).toHaveFocus());
    });

    it.each(['{Enter}', '{ArrowDown}'])(
      'opens with "%s" from a button inside a wrapper',
      async (key) => {
        await openWith(
          key,
          <Fruit
            trigger={
              <span>
                <Button>Open</Button>
              </span>
            }
          />
        );
        await waitFor(() => expect(item('Apple')).toHaveFocus());
      }
    );

    it.each([
      ['{Enter}', 'Apple'],
      ['{ArrowUp}', 'Cherry'],
    ])('goes to an item, not a field, with "%s"', async (key, name) => {
      await openWith(
        key,
        <Fruit>
          <input aria-label="Before" />
          <DropdownItem>Apple</DropdownItem>
          <DropdownItem>Cherry</DropdownItem>
          <input aria-label="After" />
        </Fruit>
      );
      await waitFor(() => expect(item(name)).toHaveFocus());
    });

    it('goes to the first field when there are no items', async () => {
      await openWith(
        '{Enter}',
        <Fruit>
          <input aria-label="Name" />
          <Button>Save</Button>
        </Fruit>
      );
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus()
      );
    });

    it('leaves focus on the trigger when opened with the mouse', async () => {
      const user = userEvent.setup();
      render(<Fruit />);
      // A real mouse click counts its presses; user-event's does too.
      await user.click(trigger());
      expect(menu()).toBeInTheDocument();
      expect(trigger()).toHaveFocus();
    });

    it.each([
      ['{ArrowDown}', 'Apple'],
      ['{ArrowUp}', 'Coconut'],
      ['{Tab}', 'Apple'],
    ])('then %s goes into the menu', async (key, name) => {
      const user = userEvent.setup();
      render(<Fruit />);
      await user.click(trigger());
      await user.keyboard(key);
      expect(item(name)).toHaveFocus();
    });

    it('leaves focus alone when the consumer opens it', () => {
      const { rerender } = render(<Fruit open={false} />);
      rerender(<Fruit open />);
      expect(menu()).toBeInTheDocument();
      expect(document.body).toHaveFocus();
    });

    it.each([
      ['disabled', <Fruit key="a" disabled />],
      ['loading', <Fruit key="b" trigger={<Button isLoading>Open</Button>} />],
    ])('stays closed on ArrowDown when %s', (_state, ui) => {
      render(ui);
      fireEvent.keyDown(trigger(), { key: 'ArrowDown' });
      expect(menu()).toBeNull();
    });

    it("leaves a key the trigger's own handler took", () => {
      const onOpenChange = vi.fn();
      render(
        <Fruit
          onOpenChange={onOpenChange}
          trigger={
            <Button onKeyDown={(event) => event.preventDefault()}>Open</Button>
          }
        />
      );
      fireEvent.keyDown(trigger(), { key: 'ArrowDown' });
      expect(onOpenChange).not.toHaveBeenCalled();
    });
  });

  describe('moving between items', () => {
    it('uses the arrow keys, Home and End, skipping disabled items', async () => {
      const user = await openWith('{Enter}');
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{ArrowDown}');
      expect(item('Cherry')).toHaveFocus();
      await user.keyboard('{End}');
      expect(item('Coconut')).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(item('Apple')).toHaveFocus();
      await user.keyboard('{ArrowUp}');
      expect(item('Coconut')).toHaveFocus();
      await user.keyboard('{Home}');
      expect(item('Apple')).toHaveFocus();
    });

    it('goes to the item that starts with the typed letters', async () => {
      const user = await openWith('{Enter}');
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('co');
      expect(item('Coconut')).toHaveFocus();
    });

    it('starts a new search in a submenu', async () => {
      const user = await openWith(
        '{Enter}',
        <Fruit>
          <DropdownItem>Apple</DropdownItem>
          <DropdownSubmenu label="More">
            <DropdownItem>Lemon</DropdownItem>
            <DropdownItem>Peach</DropdownItem>
          </DropdownSubmenu>
        </Fruit>
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('m{ArrowRight}');
      await waitFor(() => expect(item('Lemon')).toHaveFocus());
      await user.keyboard('p');
      expect(item('Peach')).toHaveFocus();
    });

    it('cycles through items when a letter is repeated', async () => {
      const user = await openWith('{Enter}');
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('c');
      expect(item('Cherry')).toHaveFocus();
      await user.keyboard('c');
      expect(item('Coconut')).toHaveFocus();
      await user.keyboard('c');
      expect(item('Cherry')).toHaveFocus();
    });

    it('leaves a key an item handler took', async () => {
      const user = await openWith(
        '{Enter}',
        <Fruit>
          <DropdownItem onKeyDown={(event) => event.preventDefault()}>
            Apple
          </DropdownItem>
          <DropdownItem>Cherry</DropdownItem>
        </Fruit>
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{ArrowDown}');
      expect(item('Apple')).toHaveFocus();
    });

    it("doesn't pass handled keys on to what is around the trigger", async () => {
      const onKeyDown = vi.fn();
      const user = await openWith(
        '{Enter}',
        <div role="toolbar" onKeyDown={(event) => onKeyDown(event.key)}>
          <Fruit />
        </div>
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      onKeyDown.mockClear();
      await user.keyboard('{ArrowDown}');
      expect(onKeyDown).not.toHaveBeenCalled();
    });

    it('moves within a submenu, and Tab from it closes everything', async () => {
      const user = await openWith(
        '{Enter}',
        <Fruit>
          <DropdownSubmenu label="More">
            <DropdownItem disabled>Kiwi</DropdownItem>
            <DropdownItem>Lemon</DropdownItem>
            <DropdownItem>Mango</DropdownItem>
          </DropdownSubmenu>
          <DropdownItem>Apple</DropdownItem>
        </Fruit>
      );
      await waitFor(() => expect(item('More')).toHaveFocus());
      await user.keyboard('{ArrowRight}');
      await waitFor(() => expect(item('Lemon')).toHaveFocus());
      expect(screen.getByRole('menu', { name: 'More' })).toBeInTheDocument();
      await user.keyboard('{ArrowDown}');
      expect(item('Mango')).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(item('Lemon')).toHaveFocus();
      await user.keyboard('{ArrowLeft}');
      expect(item('More')).toHaveFocus();

      await user.keyboard('{ArrowRight}');
      await waitFor(() => expect(item('Lemon')).toHaveFocus());
      fireEvent.keyDown(item('Lemon'), { key: 'Tab' });
      expect(screen.queryAllByRole('menu')).toHaveLength(0);
      expect(trigger()).toHaveFocus();
    });
  });

  describe('fields in the menu', () => {
    it('keeps their keys, and Tab goes through them', async () => {
      const user = await openWith(
        '{Enter}',
        <Fruit>
          <DropdownItem>Apple</DropdownItem>
          <DropdownItem>Cherry</DropdownItem>
          <input aria-label="Name" />
        </Fruit>
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{Tab}');
      const field = screen.getByRole('textbox', { name: 'Name' });
      expect(field).toHaveFocus();
      await user.keyboard('ac{ArrowUp}{Home}');
      expect(field).toHaveFocus();
      expect(field).toHaveValue('ac');
      fireEvent.keyDown(field, { key: 'Tab' });
      expect(menu()).toBeNull();
      expect(trigger()).toHaveFocus();
    });

    it('goes through the fields of a submenu, then closes everything', async () => {
      const user = await openWith(
        '{Enter}',
        <Fruit>
          <DropdownItem>Apple</DropdownItem>
          <DropdownSubmenu label="More">
            <DropdownItem>Lemon</DropdownItem>
            <DropdownItem>Lime</DropdownItem>
            <input aria-label="Other" />
          </DropdownSubmenu>
        </Fruit>
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{ArrowDown}{ArrowRight}');
      await waitFor(() => expect(item('Lemon')).toHaveFocus());

      fireEvent.keyDown(item('Lemon'), { key: 'Tab' });
      const field = screen.getByRole('textbox', { name: 'Other' });
      expect(field).toHaveFocus();

      fireEvent.keyDown(field, { key: 'Tab' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(trigger()).toHaveFocus();
    });

    it('goes from a submenu to the fields after it in the menu', async () => {
      const user = await openWith(
        '{Enter}',
        <Fruit>
          <DropdownItem>Apple</DropdownItem>
          <DropdownSubmenu label="More">
            <DropdownItem>Lemon</DropdownItem>
            <input aria-label="Inner" />
          </DropdownSubmenu>
          <DropdownItem>Zucchini</DropdownItem>
          <input aria-label="Outer" />
        </Fruit>
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{ArrowDown}{ArrowRight}');
      await waitFor(() => expect(item('Lemon')).toHaveFocus());

      const field = (name: string) => screen.getByRole('textbox', { name });
      fireEvent.keyDown(item('Lemon'), { key: 'Tab' });
      expect(field('Inner')).toHaveFocus();
      fireEvent.keyDown(field('Inner'), { key: 'Tab' });
      expect(field('Outer')).toHaveFocus();

      fireEvent.keyDown(field('Outer'), { key: 'Tab' });
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(trigger()).toHaveFocus();
    });

    it('starts in the search field, and ArrowDown goes to the results', async () => {
      const user = await openWith('{Enter}', <Fruit searchable />);
      const search = screen.getByRole('searchbox');
      await waitFor(() => expect(search).toHaveFocus());
      await user.keyboard('co');
      expect(search).toHaveValue('co');
      await user.keyboard('{ArrowDown}');
      expect(item('Coconut')).toHaveFocus();
      await user.tab({ shift: true });
      expect(search).toHaveFocus();
    });
  });

  describe('closing', () => {
    it('returns focus to the trigger on Escape', async () => {
      const user = await openWith('{Enter}');
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{Escape}');
      expect(menu()).toBeNull();
      expect(trigger()).toHaveFocus();
    });

    it.each([false, true])(
      'closes on Tab and carries on from the trigger (shift: %s)',
      async (shiftKey) => {
        await openWith('{Enter}');
        await waitFor(() => expect(item('Apple')).toHaveFocus());
        // Not prevented, so the browser moves on from the trigger.
        expect(fireEvent.keyDown(item('Apple'), { key: 'Tab', shiftKey })).toBe(
          true
        );
        expect(menu()).toBeNull();
        expect(trigger()).toHaveFocus();
      }
    );

    it('leaves Tab to an item handler that took it', async () => {
      await openWith(
        '{Enter}',
        <Fruit>
          <DropdownItem onKeyDown={(event) => event.preventDefault()}>
            Apple
          </DropdownItem>
        </Fruit>
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      fireEvent.keyDown(item('Apple'), { key: 'Tab' });
      expect(menu()).toBeInTheDocument();
      expect(item('Apple')).toHaveFocus();
    });

    /** A menu that closes on a choice, and may send focus somewhere itself. */
    function Choosing({ onChoose }: { onChoose?: () => void }) {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <Fruit open={open} onOpenChange={setOpen}>
            <DropdownItem
              onClick={() => {
                setOpen(false);
                onChoose?.();
              }}
            >
              Apple
            </DropdownItem>
          </Fruit>
          <input aria-label="Elsewhere" />
        </>
      );
    }

    it('returns focus to the trigger when a choice closes it', async () => {
      const user = await openWith('{Enter}', <Choosing />);
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{Enter}');
      expect(menu()).toBeNull();
      expect(trigger()).toHaveFocus();
    });

    it('returns focus after a click in a submenu opened by hovering', async () => {
      function Menu() {
        const [open, setOpen] = React.useState(false);
        return (
          <Fruit open={open} onOpenChange={setOpen}>
            <DropdownItem>Apple</DropdownItem>
            <DropdownSubmenu label="More">
              <DropdownItem onClick={() => setOpen(false)}>Lemon</DropdownItem>
            </DropdownSubmenu>
          </Fruit>
        );
      }
      const user = userEvent.setup();
      render(<Menu />);
      await user.click(trigger());
      await user.hover(item('More'));
      await user.click(await screen.findByRole('menuitem', { name: 'Lemon' }));
      await waitFor(() =>
        expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      );
      expect(trigger()).toHaveFocus();
    });

    it('leaves focus where the consumer put it after a choice', async () => {
      const elsewhere = () =>
        screen.getByRole('textbox', { name: 'Elsewhere' });
      const user = await openWith(
        '{Enter}',
        <Choosing onChoose={() => elsewhere().focus()} />
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{Enter}');
      expect(menu()).toBeNull();
      expect(elsewhere()).toHaveFocus();
    });

    it("doesn't take focus when clicking elsewhere closes it", async () => {
      const user = await openWith(
        '{Enter}',
        <>
          <Fruit />
          <p>Plain text</p>
        </>
      );
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.click(screen.getByText('Plain text'));
      expect(menu()).toBeNull();
      expect(trigger()).not.toHaveFocus();
    });

    it.each([
      [
        'Modal',
        (onOpenChange: () => void) => (
          <Modal open onOpenChange={onOpenChange}>
            <ModalBody>
              <Fruit />
            </ModalBody>
          </Modal>
        ),
      ],
      [
        'Sheet',
        (onOpenChange: () => void) => (
          <Sheet open onOpenChange={onOpenChange} side="right" aria-label="S">
            <Fruit />
          </Sheet>
        ),
      ],
    ])('closes without the %s behind it on Escape', async (_name, wrap) => {
      const onOpenChange = vi.fn();
      const user = await openWith('{Enter}', wrap(onOpenChange));
      await waitFor(() => expect(item('Apple')).toHaveFocus());
      await user.keyboard('{Escape}');
      expect(menu()).toBeNull();
      expect(onOpenChange).not.toHaveBeenCalled();
      expect(trigger()).toHaveFocus();
      await user.keyboard('{Escape}');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('names', () => {
    it("keeps the trigger's own id", () => {
      render(<Fruit open trigger={<Button id="mine">Open</Button>} />);
      expect(trigger()).toHaveAttribute('id', 'mine');
      expect(menu()).toHaveAttribute('aria-labelledby', 'mine');
    });

    it('names a group after each label, up to the next separator', () => {
      render(
        <Fruit open>
          <DropdownLabel>Account</DropdownLabel>
          <DropdownItem>Profile</DropdownItem>
          <DropdownSeparator />
          <DropdownItem>Sign out</DropdownItem>
        </Fruit>
      );
      const group = screen.getByRole('group', { name: 'Account' });
      expect(group).toContainElement(item('Profile'));
      expect(group).not.toContainElement(item('Sign out'));
    });

    it('looks through fragments for a label and its items', () => {
      render(
        <Fruit open>
          <>
            <DropdownLabel>Citrus</DropdownLabel>
          </>
          <DropdownItem>Lemon</DropdownItem>
          <>
            <DropdownItem>Lime</DropdownItem>
            <DropdownSeparator />
            <DropdownItem>Apple</DropdownItem>
          </>
        </Fruit>
      );
      const group = screen.getByRole('group', { name: 'Citrus' });
      expect(group).toContainElement(item('Lemon'));
      expect(group).toContainElement(item('Lime'));
      expect(group).not.toContainElement(item('Apple'));
    });

    it('names the items after a header, with labels inside grouped too', () => {
      render(
        <Fruit open>
          <DropdownHeader title="Ann Lee" subtitle="ann@example.com" />
          <DropdownContent>
            <DropdownLabel>Account</DropdownLabel>
            <DropdownItem>Profile</DropdownItem>
          </DropdownContent>
        </Fruit>
      );
      const header = screen.getByRole('group', {
        name: 'Ann Lee ann@example.com',
      });
      const account = screen.getByRole('group', { name: 'Account' });
      expect(header).toContainElement(account);
      expect(account).toContainElement(item('Profile'));
    });
  });
});
