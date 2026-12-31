import * as React from 'react';
import { toDateTime } from '../../views/types';
import type { SuperChatMessage } from './types';

/** The conversation can be narrow even in a desktop inbox with a wide sidebar. */
export function useCompactThread(
  viewportRef: React.RefObject<HTMLDivElement | null>,
  visible: boolean
) {
  const [compact, setCompact] = React.useState(false);
  React.useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!visible || !viewport) return;
    const measure = () => {
      const width = viewport.clientWidth;
      if (width) setCompact(width < 640);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [viewportRef, visible]);
  return compact;
}

/** Compare neighbors in display order, including across virtual window edges. */
export function continuesGroup(
  message: SuperChatMessage,
  previous?: SuperChatMessage
) {
  if (
    !previous ||
    previous.participantId !== message.participantId ||
    (previous.type ?? 'message') !== 'message' ||
    (message.type ?? 'message') !== 'message'
  )
    return false;

  const day = toDateTime(message.time, 'local')?.toISODate();
  return !!day && day === toDateTime(previous.time, 'local')?.toISODate();
}

/** Reverse the posts, keeping marked headers before their local day's rows. */
export function newestFirst(chronological: SuperChatMessage[]) {
  const rows = chronological.slice().reverse();
  // A divider normally has the earliest time in its day. Move it past
  // only its own day's rows, preserving the relative order of all posts.
  for (let i = 0; i < rows.length; i++) {
    const divider = rows[i];
    if (divider.type !== 'system' || !divider.dayDivider) continue;
    const end = toDateTime(divider.time, 'local')?.endOf('day').toMillis();
    if (end == null) continue;
    let start = i;
    while (start > 0 && new Date(rows[start - 1].time).getTime() <= end) {
      rows[start] = rows[start - 1];
      start--;
    }
    rows[start] = divider;
  }
  return rows;
}

/** Use the host's localized labels even when a divider has scrolled out of the virtual window. */
export function dayLabels(thread: SuperChatMessage[]) {
  const labels = new Map<string, string>();
  for (const message of thread) {
    if (message.type !== 'system' || !message.dayDivider || !message.text)
      continue;
    const day = toDateTime(message.time, 'local')?.toISODate();
    if (day) labels.set(day, message.text);
  }
  return labels;
}
