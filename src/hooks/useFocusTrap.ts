import { useEffect, useRef, useState, type RefObject } from 'react';
import { isStorybookDocsMode } from '../utils/environment';
import { useIsomorphicLayoutEffect } from './useIsomorphicLayoutEffect';

const CANDIDATES =
  'button, a[href], area[href], input, select, textarea, iframe, [tabindex], [contenteditable="true"]';

/** Whether no CSS (display: none, visibility: hidden) hides `element`. */
export function isShown(element: Element): boolean {
  return element.checkVisibility?.({ visibilityProperty: true }) ?? true;
}

/** Whether Tab can land on `element`: enabled, in the tab order, not inert, shown. */
export function isTabbable(element: HTMLElement): boolean {
  if (element.tabIndex < 0 || element.matches(':disabled')) return false;
  return !element.closest('[inert]') && isShown(element);
}

/** The elements under `root` that Tab can reach, in document order. */
export function tabbablesIn(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(CANDIDATES)).filter(
    isTabbable
  );
}

/** The focused element, or `null` on the server. */
function focusedElement(): Element | null {
  return typeof document === 'undefined' ? null : document.activeElement;
}

/** The traps that are on, so a portaled key goes to the innermost owner. */
const activeTraps = new Set<HTMLElement>();

/**
 * All of a portaled popup: its top-level wrapper under the body, so a search
 * field beside a menu comes with it. A popup rendered in the page itself is
 * just itself.
 */
function popupRoot(popup: HTMLElement): HTMLElement {
  let root = popup;
  while (root.parentElement && root.parentElement !== document.body)
    root = root.parentElement;
  return root.parentElement === document.body ? root : popup;
}

/**
 * The elements a control's `aria-controls` names. The attribute is a list of
 * ids, so a control can open more than one (a combobox's field and listbox).
 */
export function controlledElements(control: Element): HTMLElement[] {
  const ids = control.getAttribute('aria-controls')?.split(/\s+/) ?? [];
  return ids
    .map((id) => (id ? document.getElementById(id) : null))
    .filter((element): element is HTMLElement => !!element);
}

/**
 * The stops in `container`, in Tab order. A popup that a control inside opened
 * elsewhere on the page (a `Dropdown` portals its menu to the body) comes
 * right after that control, found through its `aria-expanded` and
 * `aria-controls`; so do popups opened from that popup (a submenu).
 */
export function tabStops(container: HTMLElement): HTMLElement[] {
  const stops = new Set<HTMLElement>();
  const visited = new Set<HTMLElement>([container]);
  const visit = (root: HTMLElement) => {
    for (const element of tabbablesIn(root)) {
      stops.add(element);
      if (element.getAttribute('aria-expanded') !== 'true') continue;
      for (const popup of controlledElements(element)) {
        if (container.contains(popup)) continue;
        const popupWrapper = popupRoot(popup);
        if (visited.has(popupWrapper) || popupWrapper.contains(container))
          continue;
        visited.add(popupWrapper);
        visit(popupWrapper);
      }
    }
  };
  visit(container);
  return Array.from(stops);
}

/**
 * Hook that traps focus within a container element.
 * Essential for accessibility in modals and dialogs.
 *
 * Tab and Shift+Tab wrap between the first and last controls Tab can reach.
 * A popup opened from inside (a `Dropdown`'s portaled menu, through its
 * trigger's `aria-expanded` and `aria-controls`) is part of the trap.
 *
 * @param enabled - Whether focus trapping is active
 * @param options - `initialFocus`: focus the first focusable element when the
 *   trap turns on (default `true`). Pass `false` when the caller moves focus
 *   itself, e.g. to a selected item.
 *   `restoreFocus`: when the trap turns off, move focus back to the element
 *   that had it when the trap turned on (default `false`). Focus the user
 *   moved elsewhere on the page is left where it is.
 *   `returnFocusRef`: with `restoreFocus`, the element to focus instead, for
 *   when the opener may be gone. The opener is the fallback.
 * @returns ref to attach to the container element
 *
 * @example
 * ```tsx
 * function Modal({ isOpen }: { isOpen: boolean }) {
 *   const containerRef = useFocusTrap<HTMLDivElement>(isOpen);
 *   return (
 *     <div ref={containerRef} role="dialog" aria-modal="true">
 *       <button>First focusable</button>
 *       <button>Last focusable</button>
 *     </div>
 *   );
 * }
 * ```
 */
export function useFocusTrap<T extends HTMLElement>(
  enabled = true,
  options: {
    initialFocus?: boolean;
    restoreFocus?: boolean;
    returnFocusRef?: RefObject<HTMLElement | null>;
  } = {}
): RefObject<T | null> {
  const { initialFocus = true, restoreFocus = false, returnFocusRef } = options;
  const containerRef = useRef<T>(null);

  // The element that had focus when the trap turned on. Read during render,
  // before commit: a field inside that autofocuses takes focus during commit,
  // before any effect could look.
  const [opener, setOpener] = useState<Element | null>(() =>
    enabled ? focusedElement() : null
  );
  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (wasEnabled !== enabled) {
    setWasEnabled(enabled);
    if (enabled) setOpener(focusedElement());
  }

  // The caller's latest restore options, kept out of the restore effect's
  // dependencies: changing one while the trap is on must not run its cleanup
  // and pull focus out.
  const latestRestore = useRef({ restoreFocus, returnFocusRef });
  useIsomorphicLayoutEffect(() => {
    latestRestore.current = { restoreFocus, returnFocusRef };
  });

  useEffect(() => {
    if (!enabled || isStorybookDocsMode()) return;
    const container = containerRef.current;
    return () => {
      // Read now, as the trap turns off: both may have changed while it was on.
      const { restoreFocus, returnFocusRef } = latestRestore.current;
      if (!restoreFocus) return;
      const active = document.activeElement;
      // Focus the user moved elsewhere on the page stays there. Focus inside,
      // in a popup the trap owns (a portaled menu opened from inside), or
      // dropped to the page when the content unmounted, comes back.
      const owned =
        !!container &&
        (container.contains(active) ||
          (container.isConnected &&
            tabStops(container).includes(active as HTMLElement)));
      if (active && active !== document.body && !owned) return;
      const target = [returnFocusRef?.current, opener].find(
        (element): element is HTMLElement =>
          element instanceof HTMLElement &&
          element.isConnected &&
          !container?.contains(element)
      );
      target?.focus();
    };
  }, [enabled, opener]);

  useEffect(() => {
    // Skip focus trap in Storybook docs mode to prevent auto-scroll
    if (!enabled || !containerRef.current || isStorybookDocsMode()) return;

    const container = containerRef.current;

    // Focus the first element when trap is enabled
    if (initialFocus) tabbablesIn(container)[0]?.focus();

    // Read the stops on every Tab: content inside can change while it's on.
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const active = document.activeElement as HTMLElement | null;
      const stops = tabStops(container);
      const index = active ? stops.indexOf(active) : -1;
      if (index === -1) {
        // Focus fell to the page: what held it was hidden or removed (the
        // control that opened a covering panel), or the key came before the
        // caller's own first focus. Tab comes back in at the start, Shift+Tab
        // at the end. Focus on anything else outside is left where it is.
        if (stops.length === 0 || (active && active !== document.body)) return;
        event.preventDefault();
        stops[event.shiftKey ? stops.length - 1 : 0].focus();
        return;
      }
      const step = event.shiftKey ? -1 : 1;
      const wraps = index + step < 0 || index + step >= stops.length;
      const target = stops[(index + step + stops.length) % stops.length];
      // The browser's own order is right inside the container. Take over at
      // the ends, and into, through or out of a popup that lives elsewhere.
      if (!wraps && container.contains(active) && container.contains(target))
        return;
      event.preventDefault();
      target.focus();
    };
    // Keys in a portaled popup, or with focus fallen to the page, don't pass
    // through the container. When traps nest (a dialog inside the panel), the
    // innermost one that owns the popup takes them, as it does for keys
    // inside it; with focus on the page, the innermost takes it back.
    const handleOutsideKeyDown = (event: globalThis.KeyboardEvent) => {
      if (container.contains(event.target as Node)) return;
      const active = document.activeElement as HTMLElement | null;
      for (const inner of activeTraps)
        if (
          inner !== container &&
          container.contains(inner) &&
          active &&
          (active === document.body || tabStops(inner).includes(active))
        )
          return;
      handleKeyDown(event);
    };

    activeTraps.add(container);
    container.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keydown', handleOutsideKeyDown);
    return () => {
      activeTraps.delete(container);
      container.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keydown', handleOutsideKeyDown);
    };
  }, [enabled, initialFocus]);

  return containerRef;
}
