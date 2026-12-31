import * as React from 'react';
import { cn } from '../../utils/cn';
import { Badge } from '../Badge';

const messageSelector = '[data-slot="superchat-message"][data-date-label]';
const metaSelector = '[data-slot="superchat-message-meta"]';

interface Anchor {
  row: HTMLElement;
  inspecting: boolean;
}

/**
 * A temporary copy of the host's day label outside the live log and measured
 * rows. The row carries its own date even after its divider is virtualized out.
 */
export function FloatingDate({
  threadRef,
}: {
  threadRef: React.RefObject<HTMLDivElement | null>;
}) {
  const badge = React.useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = React.useState<Anchor>();
  const [position, setPosition] = React.useState({ fits: false, top: 8 });

  React.useLayoutEffect(() => {
    const viewport = threadRef.current?.parentElement;
    const pill = badge.current;
    if (!viewport || !anchor || !pill) return;
    const { row, inspecting } = anchor;
    const bubble = row.querySelector<HTMLElement>(
      '[data-slot="superchat-bubble"]'
    );
    // Hover and keyboard focus refer to the sender line of the chosen row.
    // Scrolling follows the bubble passing under the top of the viewport.
    const target = inspecting ? row.querySelector(metaSelector) : bubble;
    const bounds = viewport.getBoundingClientRect();
    const rect = target?.getBoundingClientRect();
    if (!rect) {
      setPosition({ fits: false, top: 8 });
      return;
    }
    const fits = row.clientWidth - rect.width >= pill.offsetWidth + 40;
    const top = !inspecting
      ? 8
      : fits
        ? rect.top - bounds.top
        : rect.top - bounds.top - pill.offsetHeight - 4;
    setPosition({
      fits,
      top: Math.max(0, Math.min(top, bounds.height - pill.offsetHeight)),
    });
  }, [anchor, threadRef]);

  React.useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout>;
    const hide = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      setAnchor(undefined);
    };
    const reveal = (target: Element | null, inspecting: boolean) => {
      const row = target?.closest<HTMLElement>(messageSelector);
      if (!row || !thread.contains(row)) return hide();
      clearTimeout(timer);
      setAnchor((old) =>
        old?.row === row && old.inspecting === inspecting
          ? old
          : { row, inspecting }
      );
      if (!inspecting) timer = setTimeout(hide, 1200);
    };
    const scroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const bounds = thread.getBoundingClientRect();
        // Hit testing avoids scanning the thread and handles absolute virtual
        // rows. Sample again when the top point falls in a gap between rows.
        const at = (offset: number) =>
          thread.ownerDocument.elementFromPoint(
            bounds.x + bounds.width / 2,
            bounds.top + offset
          );
        const top = at(16);
        reveal(
          top?.closest(
            messageSelector + ', [data-slot="superchat-system-message"]'
          ) ?? at(34),
          false
        );
      });
    };
    const hover = (event: globalThis.PointerEvent) => {
      if (event.pointerType === 'touch' || !(event.target instanceof Element))
        return;
      const meta = event.target.closest(metaSelector);
      if (meta && !frame) reveal(meta, true);
    };
    const leave = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(metaSelector))
        setAnchor((old) => (old?.inspecting ? undefined : old));
    };
    const focus = (event: FocusEvent) => {
      reveal(event.target instanceof Element ? event.target : null, true);
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    thread.addEventListener('scroll', scroll, { passive: true });
    thread.addEventListener('pointerover', hover);
    thread.addEventListener('pointerout', leave);
    thread.addEventListener('focusin', focus);
    thread.addEventListener('focusout', hide);
    thread.ownerDocument.addEventListener('keydown', dismiss);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      thread.removeEventListener('scroll', scroll);
      thread.removeEventListener('pointerover', hover);
      thread.removeEventListener('pointerout', leave);
      thread.removeEventListener('focusin', focus);
      thread.removeEventListener('focusout', hide);
      thread.ownerDocument.removeEventListener('keydown', dismiss);
    };
  }, [threadRef]);

  if (!anchor) return null;
  return (
    <div
      aria-hidden="true"
      style={{ top: position.top }}
      className={cn(
        'pointer-events-none absolute inset-x-3 z-10 flex',
        !position.fits
          ? 'justify-center'
          : anchor.row.dataset.self === 'true'
            ? 'justify-start'
            : 'justify-end'
      )}
    >
      <Badge
        ref={badge}
        data-slot="superchat-floating-date"
        variant="secondary"
        size="sm"
        className="max-w-full [overflow-wrap:anywhere] shadow-sm"
      >
        <bdi>{anchor.row.dataset.dateLabel}</bdi>
      </Badge>
    </div>
  );
}
