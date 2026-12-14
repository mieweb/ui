import * as React from 'react';

/** Animate grid reflow without scaling text, icons, or the input caret. */
export function useComposerLayoutAnimation(expanded: boolean) {
  const ref = React.useRef<HTMLDivElement>(null);
  const pending = React.useRef<{
    height: number;
    cells: Map<
      Element,
      {
        x: number;
        y: number;
        width: number;
        height: number;
        padding: string;
      }
    >;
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
          return [
            cell,
            {
              x: rect.x - bounds.x,
              y: rect.y - bounds.y,
              width: rect.width,
              height: rect.height,
              padding:
                grid.ownerDocument.defaultView!.getComputedStyle(cell).padding,
            },
          ];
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
    const timing = { duration: 300, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };
    // Measure every destination before animations remove cells from grid flow.
    const destinations = Array.from(grid.children, (cell) => ({
      cell,
      rect: cell.getBoundingClientRect(),
      padding: grid.ownerDocument.defaultView!.getComputedStyle(cell).padding,
    }));
    for (const { cell, rect, padding } of destinations) {
      const previous = before.cells.get(cell);
      if (!previous) continue;
      animations.current.push(
        cell.animate(
          [
            {
              position: 'absolute',
              gridArea: 'auto',
              left: `${previous.x}px`,
              top: `${previous.y}px`,
              width: `${previous.width}px`,
              height: `${previous.height}px`,
              padding: previous.padding,
              boxSizing: 'border-box',
            },
            {
              position: 'absolute',
              gridArea: 'auto',
              left: `${rect.x - after.x}px`,
              top: `${rect.y - after.y}px`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              padding,
              boxSizing: 'border-box',
            },
          ],
          timing
        )
      );
    }
    animations.current.push(
      grid.animate(
        // Temporarily position cells independently so animated sizes cannot
        // resize grid tracks and introduce a second, unwanted movement.
        [
          { height: `${before.height}px`, position: 'relative' },
          { height: `${after.height}px`, position: 'relative' },
        ],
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
