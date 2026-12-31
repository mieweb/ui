import * as React from 'react';
import { createPortal } from 'react-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Dropdown, DropdownItem } from '../components/Dropdown';
import { Modal, ModalBody } from '../components/Modal';
import {
  usePopoverFocus,
  type UsePopoverFocusOptions,
} from './usePopoverFocus';

/** A trigger whose popover is portaled to the end of the body. */
function Popover({
  tabBehavior,
  controls = ['One', 'Two'],
  defaultOpen = false,
  onClose,
}: {
  tabBehavior?: UsePopoverFocusOptions['tabBehavior'];
  controls?: string[];
  defaultOpen?: boolean;
  onClose?: () => void;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);
  usePopoverFocus({
    open,
    onClose: () => {
      onClose?.();
      setOpen(false);
    },
    triggerRef,
    popoverRef,
    tabBehavior,
  });
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? 'popover' : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        Open
      </button>
      {open &&
        createPortal(
          <div
            id="popover"
            ref={popoverRef}
            tabIndex={-1}
            data-testid="popover"
          >
            Text
            {controls.map((name) => (
              <button
                key={name}
                type="button"
                role={tabBehavior === 'close' ? 'menuitem' : undefined}
              >
                {name}
              </button>
            ))}
            <button type="button" onClick={() => setOpen(false)} tabIndex={-1}>
              Done
            </button>
          </div>,
          document.body
        )}
    </>
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const popover = () => screen.queryByTestId('popover');

async function openPopover(ui: React.ReactElement) {
  const user = userEvent.setup();
  render(ui);
  button('Open').focus();
  await user.keyboard('{Enter}');
  expect(popover()).toBeInTheDocument();
  return user;
}

describe('usePopoverFocus', () => {
  it('moves focus to the first control on open', async () => {
    await openPopover(<Popover />);
    expect(button('One')).toHaveFocus();
  });

  it('focuses the popover itself when it has no controls', async () => {
    await openPopover(<Popover controls={[]} />);
    expect(popover()).toHaveFocus();
  });

  it('leaves focus the popover already took, such as an autofocused field', async () => {
    function WithField() {
      const triggerRef = React.useRef<HTMLButtonElement>(null);
      const popoverRef = React.useRef<HTMLDivElement>(null);
      usePopoverFocus({ open: true, onClose: vi.fn(), triggerRef, popoverRef });
      return (
        <>
          <button ref={triggerRef}>Open</button>
          <div ref={popoverRef}>
            <button>One</button>
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- under test */}
            <input aria-label="Search" autoFocus />
          </div>
        </>
      );
    }
    render(<WithField />);
    expect(screen.getByLabelText('Search')).toHaveFocus();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const user = await openPopover(<Popover />);
    await user.keyboard('{Escape}');
    expect(popover()).toBeNull();
    expect(button('Open')).toHaveFocus();
  });

  it('returns focus to the trigger when a control inside closes it', async () => {
    const user = await openPopover(<Popover />);
    await user.click(button('Done'));
    expect(popover()).toBeNull();
    expect(button('Open')).toHaveFocus();
  });

  it('closes on an outside press and leaves focus where the press put it', async () => {
    const user = await openPopover(
      <>
        <Popover />
        <button type="button">Elsewhere</button>
        <p>Plain text</p>
      </>
    );
    await user.click(button('Elsewhere'));
    expect(popover()).toBeNull();
    expect(button('Elsewhere')).toHaveFocus();

    await user.click(button('Open'));
    expect(button('One')).toHaveFocus();
    await user.click(screen.getByText('Plain text'));
    expect(popover()).toBeNull();
    expect(button('Open')).not.toHaveFocus();
  });

  it('closes when the control pressed outside cancels pointerdown', async () => {
    const user = await openPopover(
      <>
        <Popover />
        <button type="button" onPointerDown={(e) => e.preventDefault()}>
          Elsewhere
        </button>
      </>
    );
    await user.click(button('Elsewhere'));
    expect(popover()).toBeNull();
  });

  it('toggles once when the trigger is pressed while open', async () => {
    const onClose = vi.fn();
    const user = await openPopover(<Popover onClose={onClose} />);
    await user.click(button('Open'));
    expect(popover()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(button('Open')).toHaveFocus();
  });

  describe('Tab', () => {
    it('moves between the controls inside without closing', async () => {
      const user = await openPopover(<Popover />);
      await user.tab();
      expect(button('Two')).toHaveFocus();
      await user.tab({ shift: true });
      expect(button('One')).toHaveFocus();
      expect(popover()).toBeInTheDocument();
    });

    // The browser then moves on from the trigger: covered in
    // tests/visual/popover-keyboard.spec.ts, since jsdom has no Tab order.
    it('closes past the last control, handing Tab on from the trigger', async () => {
      await openPopover(<Popover />);
      button('Two').focus();
      expect(fireEvent.keyDown(button('Two'), { key: 'Tab' })).toBe(true);
      expect(popover()).toBeNull();
      expect(button('Open')).toHaveFocus();
    });

    it('lands on the trigger with Shift+Tab from the first control', async () => {
      await openPopover(<Popover />);
      expect(
        fireEvent.keyDown(button('One'), { key: 'Tab', shiftKey: true })
      ).toBe(false);
      expect(popover()).toBeNull();
      expect(button('Open')).toHaveFocus();
    });

    it.each([false, true])(
      'closes at once in "close" mode (shift: %s)',
      async (shiftKey) => {
        await openPopover(<Popover tabBehavior="close" />);
        expect(
          fireEvent.keyDown(screen.getByRole('menuitem', { name: 'One' }), {
            key: 'Tab',
            shiftKey,
          })
        ).toBe(true);
        expect(popover()).toBeNull();
        expect(button('Open')).toHaveFocus();
      }
    );
  });

  describe('inside a Modal', () => {
    const inModal = (onOpenChange = vi.fn(), defaultOpen = false) => (
      <Modal open onOpenChange={onOpenChange}>
        <ModalBody>
          <Popover defaultOpen={defaultOpen} />
          <button type="button">After</button>
        </ModalBody>
      </Modal>
    );

    it('closes only the popover on Escape', async () => {
      const onOpenChange = vi.fn();
      const user = await openPopover(inModal(onOpenChange));
      await user.keyboard('{Escape}');
      expect(popover()).toBeNull();
      expect(onOpenChange).not.toHaveBeenCalled();
      expect(button('Open')).toHaveFocus();

      await user.keyboard('{Escape}');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('takes focus and the first Escape when both mount open', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      render(inModal(onOpenChange, true));
      await waitFor(() => expect(button('One')).toHaveFocus());
      await user.keyboard('{Escape}');
      expect(popover()).toBeNull();
      expect(onOpenChange).not.toHaveBeenCalled();

      await user.keyboard('{Escape}');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('tabs through the popover and on to the next control in the dialog', async () => {
      const user = await openPopover(inModal());
      await user.tab();
      expect(button('Two')).toHaveFocus();
      fireEvent.keyDown(button('Two'), { key: 'Tab' });
      expect(popover()).toBeNull();
      // Handed on from the trigger: the dialog's trap doesn't take it back.
      expect(button('Open')).toHaveFocus();
    });
  });

  describe('with a Dropdown inside', () => {
    function Nested({ defaultOpen = false }) {
      const [open, setOpen] = React.useState(defaultOpen);
      const [menuOpen, setMenuOpen] = React.useState(defaultOpen);
      const triggerRef = React.useRef<HTMLButtonElement>(null);
      const popoverRef = React.useRef<HTMLDivElement>(null);
      usePopoverFocus({
        open,
        onClose: () => setOpen(false),
        triggerRef,
        popoverRef,
      });
      return (
        <>
          <button ref={triggerRef} onClick={() => setOpen(true)}>
            Open
          </button>
          {open &&
            createPortal(
              <div ref={popoverRef} data-testid="popover">
                <button>One</button>
                <Dropdown
                  open={menuOpen}
                  onOpenChange={setMenuOpen}
                  trigger={<button>Menu</button>}
                >
                  <DropdownItem>First</DropdownItem>
                  <DropdownItem>Last</DropdownItem>
                </Dropdown>
              </div>,
              document.body
            )}
        </>
      );
    }
    const openMenu = async () => {
      const user = userEvent.setup();
      render(<Nested />);
      await user.click(button('Open'));
      await waitFor(() => expect(button('One')).toHaveFocus());
      await user.tab();
      await user.keyboard('{Enter}{End}');
      expect(screen.getByRole('menuitem', { name: 'Last' })).toHaveFocus();
      return user;
    };

    it('closes both when Tab leaves from the menu', async () => {
      await openMenu();
      fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(popover()).toBeNull();
      expect(button('Open')).toHaveFocus();
    });

    it('closes both when they mounted open together', () => {
      render(<Nested defaultOpen />);
      const last = screen.getByRole('menuitem', { name: 'Last' });
      last.focus();
      fireEvent.keyDown(last, { key: 'Tab' });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(popover()).toBeNull();
      expect(button('Open')).toHaveFocus();
    });

    it('closes only the menu with Escape', async () => {
      const user = await openMenu();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('menu')).toBeNull();
      expect(popover()).not.toBeNull();
      expect(button('Menu')).toHaveFocus();
    });
  });
});
