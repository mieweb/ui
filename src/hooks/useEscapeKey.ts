import { useRef, type RefObject } from 'react';
import { useIsomorphicLayoutEffect } from './useIsomorphicLayoutEffect';

interface ExclusiveOverlay {
  element: () => Element | null;
  /** What opened the overlay, for one rendered outside its parent overlay. */
  trigger: () => Element | null;
}

/** Currently open exclusive overlays, in effect registration order. */
const exclusiveOverlays: ExclusiveOverlay[] = [];

/**
 * Escape ownership resolved once per keypress. A synchronous close (legacy
 * root or flushSync) unregisters the inner owner while the event is still
 * dispatching; without this freeze a later listener on the same event would
 * recompute "topmost" and dismiss its own layer too — one Escape, two closes.
 *
 * Cleared in a microtask after the dispatch so the cache never retains the
 * event (and, through its target, a detached dialog subtree) once the
 * keypress is over — and a redispatched event re-resolves ownership fresh.
 */
let frozenOwner: {
  event: globalThis.KeyboardEvent;
  owner: ExclusiveOverlay | undefined;
} | null = null;

function ownerFor(
  event: globalThis.KeyboardEvent
): ExclusiveOverlay | undefined {
  if (frozenOwner?.event !== event) {
    frozenOwner = { event, owner: topmostOverlay() };
    queueMicrotask(() => {
      frozenOwner = null;
    });
  }
  return frozenOwner.owner;
}

/**
 * The overlay that owns Escape: the last registered overlay not covered by
 * another overlay rendered or opened from inside it. DOM containment outranks
 * registration order because React mounts child effects before the parent's —
 * nested overlays opening in the same commit register child-first, so
 * registration alone would hand ownership to the outer layer. A portaled
 * overlay sits outside its parent, so its trigger stands in for it.
 */
function topmostOverlay(): ExclusiveOverlay | undefined {
  for (let i = exclusiveOverlays.length - 1; i >= 0; i--) {
    const entry = exclusiveOverlays[i];
    const element = entry.element();
    const covered =
      element !== null &&
      exclusiveOverlays.some((other) => {
        if (other === entry) return false;
        const otherElement = other.element();
        if (otherElement === element) return false;
        return (
          element.contains(otherElement) || element.contains(other.trigger())
        );
      });
    if (!covered) return entry;
  }
  return exclusiveOverlays[exclusiveOverlays.length - 1];
}

/**
 * Hook that triggers a callback when the Escape key is pressed.
 * Useful for closing modals, dropdowns, and other overlays.
 *
 * @param callback - Function to call when Escape is pressed
 * @param enabled - Whether the listener is active (default: true)
 * @param exclusive - Claim exclusive Escape ownership while enabled: only the
 *   topmost exclusive consumer fires, so stacked overlays (modal → resolver →
 *   nested modal) dismiss one layer at a time instead of all closing on a
 *   single keypress. Pass a ref to the overlay element so depth is resolved
 *   from the DOM; `true` opts in on registration order alone. Non-exclusive
 *   consumers are unaffected.
 * @param triggerRef - The element that opened an exclusive overlay. Pass it
 *   when the overlay is portaled, so it still ranks above the overlay its
 *   trigger is in.
 *
 * @example
 * ```tsx
 * function Modal({ onClose }: { onClose: () => void }) {
 *   useEscapeKey(onClose);
 *   return <div>Modal content</div>;
 * }
 * ```
 */
export function useEscapeKey(
  callback: () => void,
  enabled = true,
  exclusive: boolean | RefObject<Element | null> = false,
  triggerRef?: RefObject<Element | null>
): void {
  // Ref'd so a new callback identity (inline arrows re-created per render)
  // does not re-register the listener — re-registering would pop and re-push
  // the exclusive entry, hoisting a re-rendering overlay above newer ones.
  const latest = useRef(callback);
  latest.current = callback;

  // Layout effect, not passive: the listener attaches in the same commit that
  // puts the overlay on screen. A passive effect runs after paint, leaving a
  // window where the dialog is visible but Escape goes nowhere — a keypress
  // in that window is silently lost (seen as CI-only test timeouts).
  // Layout effect, not passive: the listener attaches in the same commit that
  // puts the overlay on screen. A passive effect runs after paint, leaving a
  // window where the dialog is visible but Escape goes nowhere — a keypress
  // in that window is silently lost (seen as CI-only test timeouts).
  useIsomorphicLayoutEffect(() => {
    if (!enabled) return;
    const entry: ExclusiveOverlay = {
      element: () => (typeof exclusive === 'object' ? exclusive.current : null),
      trigger: () => triggerRef?.current ?? null,
    };
    if (exclusive) exclusiveOverlays.push(entry);
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (exclusive && ownerFor(event) !== entry) return;
      latest.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (exclusive) {
        const index = exclusiveOverlays.indexOf(entry);
        if (index !== -1) exclusiveOverlays.splice(index, 1);
      }
    };
  }, [enabled, exclusive, triggerRef]);
}
