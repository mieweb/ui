import * as React from 'react';

/** Animate grid reflow without scaling text, icons, or the input caret. */
export function useComposerLayoutAnimation(expanded: boolean) {
  const ref = React.useRef<HTMLDivElement>(null);
  const pending = React.useRef<{
    height: number;
    cells: Map<Element, { x: number; y: number }>;
  } | null>(null);
  const animations = React.useRef<globalThis.Animation[]>([]);

  const capture = () => {
    const grid = ref.current;
    if (!grid) return;
    const bounds = grid.getBoundingClientRect();
    pending.current = {
      height: bounds.height,
      cells: new Map(
        Array.from(grid.children, (cell) => {
          const rect = cell.getBoundingClientRect();
          return [cell, { x: rect.x - bounds.x, y: rect.y - bounds.y }];
        })
      ),
    };
  };

  React.useLayoutEffect(() => {
    const grid = ref.current;
    const before = pending.current;
    pending.current = null;
    animations.current.forEach((animation) => animation.cancel());
    animations.current = [];
    if (
      !grid ||
      !before ||
      !grid.animate ||
      grid.ownerDocument.defaultView?.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches
    )
      return;
    const after = grid.getBoundingClientRect();
    // Desktop keeps the same row placement and needs no transition.
    if (Math.abs(before.height - after.height) < 1) return;
    const timing = { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
    for (const cell of Array.from(grid.children)) {
      const previous = before.cells.get(cell);
      if (!previous) continue;
      const rect = cell.getBoundingClientRect();
      const x = previous.x - (rect.x - after.x);
      const y = previous.y - (rect.y - after.y);
      animations.current.push(
        cell.animate(
          [
            { transform: `translate(${x}px, ${y}px)` },
            { transform: 'translate(0, 0)' },
          ],
          timing
        )
      );
    }
    animations.current.push(
      grid.animate(
        [{ height: `${before.height}px` }, { height: `${after.height}px` }],
        timing
      )
    );
  }, [expanded]);

  React.useLayoutEffect(
    () => () => {
      animations.current.forEach((animation) => animation.cancel());
    },
    []
  );

  return { ref, capture };
}
