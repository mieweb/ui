import { useEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useEscapeKey } from './useEscapeKey';
import { tabbablesIn, tabStops } from './useFocusTrap';
import { useIsomorphicLayoutEffect } from './useIsomorphicLayoutEffect';

/**
 * Frames to wait for a popover that mounts hidden while it is measured: a
 * hidden element can't take focus.
 */
const MAX_FOCUS_FRAMES = 10;

/** Items that arrow keys move between, which are one Tab stop together. */
const ARROW_KEY_ITEMS = '[role^="menuitem"], [role="option"]';

const NO_REFS: ReadonlyArray<RefObject<HTMLElement | null>> = [];

interface OpenPopover {
  popover: HTMLElement;
  triggerRef: RefObject<HTMLElement | null>;
  handleKeyDown: (event: globalThis.KeyboardEvent) => void;
}

const openPopovers: OpenPopover[] = [];

/**
 * The innermost popover goes first. One opened from inside another, such as a
 * `Dropdown` in a list, closes and puts focus back on its trigger; the outer
 * one then carries on from there. Which holds the other's trigger decides, not
 * which opened first: when both mount open, React runs the inner effect first.
 */
function handleTab(event: globalThis.KeyboardEvent) {
  const waiting = [...openPopovers];
  while (waiting.length > 0) {
    const innermost = waiting.findIndex(
      ({ popover }) =>
        !waiting.some(
          (other) =>
            other.popover !== popover &&
            popover.contains(other.triggerRef.current)
        )
    );
    const [next] = waiting.splice(Math.max(innermost, 0), 1);
    // An inner one's close may have closed it too.
    if (openPopovers.includes(next)) next.handleKeyDown(event);
  }
}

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
   * Asked on open for the control to focus: a ref to it, or the first (default)
   * or last one. With `tabBehavior: 'close'` that's the first or last item, if
   * there are any. `null` leaves focus where it is, for a menu opened with the
   * mouse.
   */
  initialFocus?: () => 'first' | 'last' | RefObject<HTMLElement | null> | null;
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

    const findTarget = () => {
      if (edge && typeof edge === 'object') return edge.current;
      if (!popover) return null;
      const stops = tabbablesIn(popover);
      const items =
        tabBehavior === 'close'
          ? stops.filter((stop) => stop.matches(ARROW_KEY_ITEMS))
          : [];
      return (items.length > 0 ? items : stops).at(edge === 'last' ? -1 : 0);
    };
    const focusIn = () => {
      const active = document.activeElement;
      // Focus is already inside, or the user moved it while we waited.
      if (!popover || active !== focusedAtOpen || popover.contains(active))
        return;
      // Positioned separately, so the page must not scroll to it.
      (findTarget() ?? popover).focus({ preventScroll: true });
      if (!popover.contains(document.activeElement) && framesLeft-- > 0)
        frame = requestAnimationFrame(focusIn);
    };
    const isInside = (element: Element | null) =>
      [popover, ...latestNestedRefs.current.map((ref) => ref.current)].some(
        (panel) => panel?.contains(element)
      );
    const trackFocus = () => {
      if (isInside(document.activeElement)) entered = true;
    };
    trackFocus();
    // On the document, as a nested popover isn't inside this one on the page.
    document.addEventListener('focusin', trackFocus, true);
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
      document.removeEventListener('focusin', trackFocus, true);
      if (pressedOutside.current) return;
      const active = document.activeElement;
      // On the page when the popover unmounted with focus inside.
      if (isInside(active) || (entered && active === document.body))
        trigger?.focus({ preventScroll: true });
    };
  }, [open, popoverRef, tabBehavior, triggerRef]);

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
      // Not the event's target: a popover opened from this one may have just
      // closed and moved focus back here.
      const active = document.activeElement as HTMLElement;
      // The popover itself, or the one inside it that focus is in.
      const panels = [
        popover,
        ...latestNestedRefs.current.map((ref) => ref.current),
      ];
      const panel = panels.find((element) => element?.contains(active));
      if (!panel) return;
      // A press outside that didn't close it no longer decides where focus goes.
      pressedOutside.current = false;
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const trigger = triggerRef.current;
      if (!trigger) return;
      const onItem = tabBehavior === 'close' && active.matches(ARROW_KEY_ITEMS);
      // A nested popover's controls come right after the one that opened it.
      // From an item, the other items are skipped; so are another panel's.
      const stops = tabStops(popover).filter(
        (stop) =>
          stop === active ||
          (panels.some((element) => element?.contains(stop)) &&
            !(
              tabBehavior === 'close' &&
              stop.matches(ARROW_KEY_ITEMS) &&
              (onItem || !panel.contains(stop))
            ))
      );
      const index = stops.indexOf(active);
      // On something Tab doesn't stop at: the browser knows what is next.
      if (index === -1 && !onItem && active !== panel && stops.length > 0)
        return;
      const next =
        index === -1 && onItem
          ? undefined
          : stops[index + (event.shiftKey ? -1 : 1)];
      if (next) {
        // Within a panel, the browser's own order is right.
        if (!onItem && panel.contains(next)) return;
        event.preventDefault();
        next.focus();
        return;
      }
      // The trigger is the stop before the popover, so land on it.
      if (event.shiftKey && !onItem) event.preventDefault();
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
    const entry = { popover, triggerRef, handleKeyDown };
    if (openPopovers.push(entry) === 1)
      body.addEventListener('keydown', handleTab);
    return () => {
      openPopovers.splice(openPopovers.indexOf(entry), 1);
      if (openPopovers.length === 0)
        body.removeEventListener('keydown', handleTab);
    };
  }, [open, popoverRef, tabBehavior, triggerRef]);
}
