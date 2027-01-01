/**
 * ResizeHandle — the draggable divider on one inline edge of a resizable
 * pane (SuperChatInbox's conversation list, SidePanel). Internal: not
 * exported from the package. The owning pane holds the width and passes it in.
 */

import * as React from 'react';
import { cn } from '../../utils/cn';
import { isRtl } from '../../hooks/useDirection';

/** Pixels one arrow-key press moves the divider. */
const KEY_STEP = 16;

export interface ResizeHandleProps {
  /** Current pane width in px. */
  width: number;
  minWidth: number;
  maxWidth: number;
  /** Requested width in px; the owner clamps it. `final` is false while a drag is in progress. */
  onResize: (width: number, final: boolean) => void;
  /** Double-click: restore the default width. */
  onReset: () => void;
  /** Accessible name of the separator. */
  label: string;
  /**
   * Which inline edge of the resized pane the handle sits on. `'end'`: the
   * pane grows as the handle moves toward inline-end (a leading list);
   * `'start'`: it grows toward inline-start (a trailing panel).
   */
  side?: 'start' | 'end';
  /** `data-slot` of the separator. */
  slot?: string;
  className?: string;
}

/**
 * A focusable `role="separator"` (WAI-ARIA window splitter): drag it, or use
 * the arrow keys, Home and End. Directions follow the visual layout: with
 * `side="end"` in LTR, dragging or pressing right widens the pane; RTL and
 * `side="start"` each mirror that.
 */
export function ResizeHandle({
  width,
  minWidth,
  maxWidth,
  onResize,
  onReset,
  label,
  side = 'end',
  slot = 'resize-handle',
  className,
}: ResizeHandleProps) {
  /** True when moving toward visual right grows the pane. */
  const growsRight = (rtl: boolean) => (side === 'end') !== rtl;

  const drag = React.useRef<{
    x: number;
    width: number;
    growsRight: boolean;
    last?: number;
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Keep the drag from selecting text in the list or thread.
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = {
      x: e.clientX,
      width,
      growsRight: growsRight(isRtl(e.currentTarget)),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    // rtl-ignore -- pointer-coordinate math, inverted below for RTL and side
    const dx = e.clientX - start.x;
    start.last = start.width + (start.growsRight ? dx : -dx);
    onResize(start.last, false);
  };

  // pointerup, pointercancel and lostpointercapture all land here; only the
  // first one after a move reports.
  const endDrag = () => {
    const start = drag.current;
    drag.current = null;
    if (start?.last !== undefined) onResize(start.last, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const grow = growsRight(isRtl(e.currentTarget))
      ? 'ArrowRight'
      : 'ArrowLeft';
    const shrink = grow === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
    const next =
      e.key === grow
        ? width + KEY_STEP
        : e.key === shrink
          ? width - KEY_STEP
          : e.key === 'Home'
            ? minWidth
            : e.key === 'End'
              ? maxWidth
              : undefined;
    if (next === undefined) return;
    e.preventDefault();
    onResize(next, true);
  };

  return (
    // A focusable separator is a widget (WAI-ARIA window splitter); the
    // jsx-a11y rules treat every separator as static.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      data-slot={slot}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      className={cn(
        // Zero net width: it straddles the pane's border.
        'group focus-visible:ring-primary-500 relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize touch-none outline-none focus-visible:ring-2',
        className
      )}
    >
      <span
        aria-hidden="true"
        className="group-hover:bg-primary-500 group-focus-visible:bg-primary-600 absolute inset-y-0 start-[3px] w-0.5 bg-transparent transition-colors"
      />
    </div>
  );
}
