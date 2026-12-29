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

/** Items that arrow keys move between, which are one Tab stop together. */
const ARROW_KEY_ITEMS = '[role^="menuitem"], [role="option"]';

const NO_REFS: ReadonlyArray<RefObject<HTMLElement | null>> = [];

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
   * Popovers opened from inside this one, such as a submenu, that a portal
   * puts elsewhere on the page. They count as part of it.
   */
  nestedRefs?: ReadonlyArray<RefObject<HTMLElement | null>>;
  /**
   * Asked on open for the control to focus. `null` leaves focus where it is,
   * for a menu opened with the mouse. Default: the first.
   */
  initialFocus?: () => 'first' | 'last' | null;
  /**
   * What Tab does inside. `'through'` (default) is for a popover with several
   * controls: Tab moves between them, and leaving at either end closes it.
   * `'close'` is for menus and listboxes, where arrow keys move between the
   * items: Tab skips the other items, so it closes the popover unless there is
   * another control, such as a search field, to go to.
   */
  tabBehavior?: 'through' | 'close';
  /**
   * Whether an outside press closes it (default). Pass `false` when the caller
   * closes it itself.
   */
  closeOnPressOutside?: boolean;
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
  nestedRefs = NO_REFS,
  initialFocus,
  tabBehavior = 'through',
  closeOnPressOutside = true,
}: UsePopoverFocusOptions): void {
  const latestOnClose = useRef(onClose);
  const latestInitialFocus = useRef(initialFocus);
  const latestNestedRefs = useRef(nestedRefs);
  useIsomorphicLayoutEffect(() => {
    latestOnClose.current = onClose;
    latestInitialFocus.current = initialFocus;
    latestNestedRefs.current = nestedRefs;
  });

  const pressedOutside = useRef(false);

  useEffect(() => {
    if (!open) return;
    pressedOutside.current = false;
    const popover = popoverRef.current;
    const trigger = triggerRef.current;
    const edge = latestInitialFocus.current
      ? latestInitialFocus.current()
      : 'first';
    let entered = false;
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
      const stops = tabbablesIn(popover);
      const target = edge === 'last' ? stops[stops.length - 1] : stops[0];
      (target ?? popover).focus({ preventScroll: true });
      if (!popover.contains(document.activeElement) && framesLeft-- > 0)
        frame = requestAnimationFrame(focusIn);
    };
    const markEntered = () => {
      entered = true;
    };
    if (popover?.contains(document.activeElement)) markEntered();
    popover?.addEventListener('focusin', markEntered);
    // Once this commit's effects have all run: a dialog opening along with the
    // popover moves focus to its own first control in a later effect.
    queueMicrotask(() => {
      if (cancelled || !edge) return;
      focusedAtOpen = document.activeElement;
      focusIn();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      popover?.removeEventListener('focusin', markEntered);
      if (pressedOutside.current) return;
      const active = document.activeElement;
      const inside =
        popover?.contains(active) ||
        latestNestedRefs.current.some((ref) => ref.current?.contains(active));
      // On the page when the popover unmounted with focus inside.
      if (inside || (entered && active === document.body))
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
      pressedOutside.current = ![triggerRef, popoverRef, ...nestedRefs].some(
        (ref) => ref.current?.contains(target)
      );
      if (pressedOutside.current && closeOnPressOutside)
        latestOnClose.current();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [closeOnPressOutside, nestedRefs, open, popoverRef, triggerRef]);

  useEffect(() => {
    const popover = popoverRef.current;
    if (!open || !popover) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target as Node;
      // The popover itself, or the one inside it that focus is in.
      const panel = [popover, ...nestedRefs.map((ref) => ref.current)].find(
        (element) => element?.contains(target)
      );
      if (!panel) return;
      // A press outside that didn't close it no longer decides where focus goes.
      pressedOutside.current = false;
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const trigger = triggerRef.current;
      if (!trigger) return;
      const active = document.activeElement as HTMLElement;
      const stops = tabbablesIn(panel);
      if (tabBehavior === 'close' && active.matches(ARROW_KEY_ITEMS)) {
        const others = stops.filter(
          (stop) => stop === active || !stop.matches(ARROW_KEY_ITEMS)
        );
        const index = others.indexOf(active);
        const next =
          index === -1 ? undefined : others[index + (event.shiftKey ? -1 : 1)];
        if (next) {
          event.preventDefault();
          next.focus();
          return;
        }
      } else {
        const atStart = active === panel || active === stops[0];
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
    // On the body: after React's handlers, which run there for a portal, so the
    // content can handle Tab itself, and before a focus trap's on the document.
    const { body } = document;
    body.addEventListener('keydown', handleKeyDown);
    return () => body.removeEventListener('keydown', handleKeyDown);
  }, [nestedRefs, open, popoverRef, tabBehavior, triggerRef]);
}
