import * as React from 'react';

/**
 * Closes a floating list when the user turns away from it: a press outside,
 * or a scroll gesture (wheel, touch drag) outside, its input and the list.
 *
 * Gestures rather than `scroll` events: an input scrolls itself to keep the
 * caret in view as the user types, and that must not close the list the
 * typing just opened. A scroll inside the list itself keeps it open.
 *
 * @param open While true, the listeners are attached.
 * @param isInside Whether a node belongs to the input or the list.
 * @param onDismiss Called once per gesture outside.
 */
export function useDismissOnOutside(
  open: boolean,
  isInside: (node: Node) => boolean,
  onDismiss: () => void
): void {
  // Read through refs, so a host passing new closures each render doesn't
  // re-attach the listeners.
  const isInsideRef = React.useRef(isInside);
  isInsideRef.current = isInside;
  const onDismissRef = React.useRef(onDismiss);
  onDismissRef.current = onDismiss;

  React.useEffect(() => {
    if (!open) return;
    const handle = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && isInsideRef.current(target)) return;
      onDismissRef.current();
    };
    const options = { capture: true, passive: true };
    const events = ['pointerdown', 'wheel', 'touchmove'] as const;
    for (const type of events) document.addEventListener(type, handle, options);
    return () => {
      for (const type of events)
        document.removeEventListener(type, handle, options);
    };
  }, [open]);
}
