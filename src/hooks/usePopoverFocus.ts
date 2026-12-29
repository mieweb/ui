import { useEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useEscapeKey } from './useEscapeKey';
import { tabbablesIn } from './useFocusTrap';
import { useIsomorphicLayoutEffect } from './useIsomorphicLayoutEffect';

/**
 * Frames to wait for a popover that mounts hidden while it is measured: a
 * hidden element can't take focus.
 */
const MAX_FOCUS_FRAMES = 10;

export interface UsePopoverFocusOptions {
  /** Whether the popover is shown. */
  open: boolean;
  /** Called to close it: on Escape, an outside press, or Tab leaving it. */
  onClose: () => void;
  /** The control that opens the popover. */
  triggerRef: RefObject<HTMLElement | null>;
  /**
   * The popover, usually portaled to the body. Give it `tabIndex={-1}` if it
   * may have no controls, so it can take focus itself.
   */
  popoverRef: RefObject<HTMLElement | null>;
  /**
   * What Tab does inside. `'through'` (default) is for a popover with several
   * controls: Tab moves between them, and leaving at either end closes it.
   * `'close'` is for menus and listboxes, where arrow keys move between the
   * items: Tab closes it at once.
   */
  tabBehavior?: 'through' | 'close';
}

/**
 * Keyboard focus for a non-modal popover, which a portal puts at the end of
 * the page, out of Tab's reach.
 *
 * Opening moves focus in, unless something inside already has it. Closing
 * returns focus to the trigger, except after an outside press, where focus
 * stays with what was pressed. Tab carries on from the trigger, as if the
 * popover came right after it. Escape closes only the popover, not a dialog
 * behind it.
 *
 * Pair it with `useAnchoredPosition` for placement. Inside a `Modal`, set
 * `aria-expanded` and `aria-controls` on the trigger so the dialog's focus
 * trap includes the popover. For a modal dialog, use `Modal` or
 * `useFocusTrap` instead.
 */
export function usePopoverFocus({
  open,
  onClose,
  triggerRef,
  popoverRef,
  tabBehavior = 'through',
}: UsePopoverFocusOptions): void {
  const latestOnClose = useRef(onClose);
  useIsomorphicLayoutEffect(() => {
    latestOnClose.current = onClose;
  });

  const pressedOutside = useRef(false);

  useEffect(() => {
    if (!open) return;
    pressedOutside.current = false;
    const popover = popoverRef.current;
    const trigger = triggerRef.current;
    let focusedAtOpen: Element | null = null;
    let cancelled = false;
    let frame = 0;
    let framesLeft = MAX_FOCUS_FRAMES;

    const focusIn = () => {
      const active = document.activeElement;
      // Focus is already inside, or the user moved it while we waited.
      if (!popover || active !== focusedAtOpen || popover.contains(active))
        return;
      // Positioned separately, so the page must not scroll to it.
      (tabbablesIn(popover)[0] ?? popover).focus({ preventScroll: true });
      if (!popover.contains(document.activeElement) && framesLeft-- > 0)
        frame = requestAnimationFrame(focusIn);
    };
    // Once this commit's effects have all run: a dialog opening along with the
    // popover moves focus to its own first control in a later effect.
    queueMicrotask(() => {
      if (cancelled) return;
      focusedAtOpen = document.activeElement;
      focusIn();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if (pressedOutside.current) return;
      const active = document.activeElement;
      // On the page when the popover unmounted with focus inside.
      if (active === document.body || popover?.contains(active))
        trigger?.focus({ preventScroll: true });
    };
  }, [open, popoverRef, triggerRef]);

  useEscapeKey(onClose, open, popoverRef, triggerRef);

  // Not useClickOutside: it listens for mousedown, which never comes when the
  // pressed control cancels pointerdown, as Slider does.
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      pressedOutside.current = true;
      latestOnClose.current();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open, popoverRef, triggerRef]);

  useEffect(() => {
    const popover = popoverRef.current;
    if (!open || !popover) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const trigger = triggerRef.current;
      if (!trigger) return;
      if (tabBehavior === 'through') {
        const stops = tabbablesIn(popover);
        const active = document.activeElement as HTMLElement;
        const atStart = active === popover || active === stops[0];
        const atEnd = active === stops[stops.length - 1] || stops.length === 0;
        if (event.shiftKey ? !atStart : !atEnd) return;
        // The trigger is the stop before the popover, so land on it.
        if (event.shiftKey) event.preventDefault();
      }
      // The browser moves on from wherever focus is when the key is handled,
      // so putting it on the trigger continues from there. Closed right away:
      // a focus trap around the trigger still counts an open popover's
      // controls as the next stops.
      trigger.focus({ preventScroll: true });
      flushSync(() => latestOnClose.current());
    };
    popover.addEventListener('keydown', handleKeyDown);
    return () => popover.removeEventListener('keydown', handleKeyDown);
  }, [open, popoverRef, tabBehavior, triggerRef]);
}
