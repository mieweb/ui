import * as React from 'react';
import { cn } from '../../utils/cn';
import { Badge } from '../Badge';

const inset = 8;
const metaSelector = '[data-slot="superchat-message-meta"]';
const rowSelector =
  '[data-slot="superchat-message"],[data-slot="superchat-system-message"],[data-slot="superchat-reference"]';

/**
 * Find the last row to cross the sticky line. Searching the mounted rows by
 * position works in a gap, inside a tall message and after a virtualized
 * divider has unmounted. The following row can push this date off the top.
 */
function atLine(content: Element, line: number) {
  const rows = content.children;
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (rows[mid].getBoundingClientRect().top <= line) low = mid + 1;
    else high = mid;
  }
  const rowAt = (index: number) => {
    const item = rows[index] as HTMLElement | undefined;
    if (!item) return;
    // Virtual rows contain positioning and spacing wrappers.
    return item.matches(rowSelector)
      ? item
      : item.querySelector<HTMLElement>(rowSelector);
  };
  const current = rows[low - 1];
  // A locally sent turn wraps the last group of ordinary rows.
  if (current?.matches('[data-slot="superchat-turn"]'))
    return atLine(current, line);
  return { current: rowAt(low - 1), next: rowAt(low) };
}

interface StickyDay {
  key: string;
  divider?: HTMLElement;
  logOffset: number;
  nextTop?: number;
}

/** The inline divider retains its size and accessible name while pinned. */
export function FloatingDate({
  labels,
  threadRef,
  contentRef,
}: {
  labels: ReadonlyMap<string, string>;
  threadRef: React.RefObject<HTMLDivElement | null>;
  contentRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [day, setDay] = React.useState<StickyDay>();
  const [fading, setFading] = React.useState(false);

  React.useLayoutEffect(() => {
    const thread = threadRef.current;
    const content = contentRef.current;
    const viewport = thread?.parentElement;
    if (!thread || !content || !viewport) return;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout>;
    let mode: 'scroll' | 'inspect' | undefined;
    let hovered: Element | null = null;
    let focused: Element | null = null;

    const hide = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      mode = undefined;
      setDay(undefined);
    };
    const update = (target?: Element) => {
      const bounds = thread.getBoundingClientRect();
      const { top } = bounds;
      const { current, next } = atLine(content, top + inset);
      const key = current?.dataset.dateKey;
      if (target) {
        // A virtualized control can unmount, or a focused action can scroll
        // out of view. Never replace a different day's visible divider.
        if (
          !thread.contains(target) ||
          !key ||
          target.closest<HTMLElement>(rowSelector)?.dataset.dateKey !== key
        )
          return false;
        const rect = target.getBoundingClientRect();
        if (bounds.height && (rect.bottom <= top || rect.top >= bounds.bottom))
          return false;
        clearTimeout(timer);
        mode = 'inspect';
        setFading(false);
      }
      if (!key || !mode) {
        setDay(undefined);
        return false;
      }
      // Keyboard panning can inset the log inside its viewport. Move its
      // clipping edge and its pill together, including on resize without scroll.
      const divider = current?.dataset.dayDivider ? current : undefined;
      const logOffset = top - viewport.getBoundingClientRect().top;
      const nextTop = next?.dataset.dayDivider
        ? next.getBoundingClientRect().top - top
        : undefined;
      setDay((old) =>
        old?.key === key &&
        old.divider === divider &&
        old.nextTop === nextTop &&
        old.logOffset === logOffset
          ? old
          : { key, divider, nextTop, logOffset }
      );
      return true;
    };
    const inspect = () => {
      if ((hovered && update(hovered)) || (focused && update(focused)))
        return true;
      if (mode === 'inspect') hide();
      return false;
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (mode === 'inspect') inspect();
        else update();
      });
    };
    const scroll = () => {
      mode = 'scroll';
      setFading(false);
      schedule();
      clearTimeout(timer);
      timer = setTimeout(() => {
        // A small scroll need not end a hover or keyboard inspection.
        if (inspect()) return;
        mode = undefined;
        // Hand a visible divider straight back to the row. A detached
        // pill can fade without leaving a blank or overlapping label.
        setDay((old) => (old?.divider ? undefined : old));
        setFading(true);
      }, 1200);
    };
    const hover = (event: globalThis.PointerEvent) => {
      if (event.pointerType === 'touch' || !(event.target instanceof Element))
        return;
      hovered = event.target.closest(metaSelector);
      if (hovered) inspect();
    };
    const leave = (event: globalThis.PointerEvent) => {
      if (
        !(event.target instanceof Element) ||
        !hovered?.contains(event.target)
      )
        return;
      hovered = null;
      inspect();
    };
    const focus = (event: FocusEvent) => {
      focused =
        event.type === 'focusin' && event.target instanceof Element
          ? event.target
          : null;
      inspect();
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      hovered = null;
      focused = null;
      hide();
    };
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(schedule);
    observer?.observe(thread);
    observer?.observe(content);
    thread.addEventListener('scroll', scroll, { passive: true });
    thread.addEventListener('pointerover', hover);
    thread.addEventListener('pointerout', leave);
    thread.addEventListener('focusin', focus);
    thread.addEventListener('focusout', focus);
    thread.ownerDocument.addEventListener('keydown', dismiss);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      observer?.disconnect();
      thread.removeEventListener('scroll', scroll);
      thread.removeEventListener('pointerover', hover);
      thread.removeEventListener('pointerout', leave);
      thread.removeEventListener('focusin', focus);
      thread.removeEventListener('focusout', focus);
      thread.ownerDocument.removeEventListener('keydown', dismiss);
    };
  }, [threadRef, contentRef]);

  // Read the current translation on render, even when changing the locale
  // leaves every row the same size and no scroll or resize event fires.
  const label = day && labels.get(day.key);
  // Hide the original only while its replacement is actually mounted.
  const divider = label ? day?.divider : undefined;
  React.useLayoutEffect(() => {
    if (!divider) return;
    divider.setAttribute('data-pinned', 'true');
    return () => divider.removeAttribute('data-pinned');
  }, [divider]);

  if (!day || !label) return null;
  return (
    <div
      aria-hidden="true"
      style={{ top: day.logOffset }}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      <div
        className={cn(
          'absolute inset-x-3 flex justify-center transition-opacity duration-150',
          fading && 'opacity-0'
        )}
        onTransitionEnd={(event) => {
          if (event.propertyName === 'opacity' && fading) setDay(undefined);
        }}
        style={{
          top: inset,
          // Leave one gap above the approaching divider. The percentage is
          // the actual badge height, including a wrapped or enlarged label.
          transform:
            day.nextTop === undefined
              ? undefined
              : `translateY(min(0px, calc(${day.nextTop - inset * 2}px - 100%)))`,
        }}
      >
        {/* Extend the pill with a ring so the label keeps the inline
            divider's line height and baseline as it docks. */}
        <Badge
          data-slot="superchat-floating-date"
          variant="outline"
          size="sm"
          className="bg-muted/90 text-foreground ring-muted/90 max-w-full border-0 py-0 font-normal [overflow-wrap:anywhere] shadow-sm ring-2 backdrop-blur-sm"
        >
          <bdi>{label}</bdi>
        </Badge>
      </div>
    </div>
  );
}
