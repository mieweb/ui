import * as React from 'react';

// Element scroll events don't bubble or cross frame boundaries. Capture them
// in each document, ignoring scrolls inside the log and unrelated panels.
function watchAncestorScroll(element: Element, measure: () => void) {
  const view = element.ownerDocument.defaultView;
  if (!view) return;
  const onScroll = ({ target }: Event) => {
    if (target instanceof view.Node && !target.contains(element)) return;
    measure();
  };
  view.addEventListener('scroll', onScroll, true);
  return () => view.removeEventListener('scroll', onScroll, true);
}

// Compare in the current document's coordinates before crossing a frame.
// Every clipping panel hides content above its inner border.
function clippedByPanels(element: Element, threadTop: number) {
  const view = element.ownerDocument.defaultView;
  let inset = 0;
  for (let panel = element.parentElement; panel; panel = panel.parentElement) {
    const overflow = view?.getComputedStyle(panel).overflowY;
    if (!overflow || overflow === 'visible') continue;
    const edge = panel.getBoundingClientRect().top + panel.clientTop;
    inset = Math.max(inset, edge - threadTop);
  }
  return inset;
}

/**
 * Safari can pan the page to reveal the composer without resizing the thread.
 * Inset the log itself so even the first message can reach the visible top.
 * Measure its outer wrapper, which stays put as the inset changes.
 */
export function useTurnLayout(turnId: string | null) {
  const viewportRef = React.useRef<HTMLDivElement>(null);
  const [layout, setLayout] = React.useState<{
    id: string;
    inset: number;
    minHeight: number;
  }>();

  React.useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!turnId || !viewport) return;

    // Only the outer page reports the keyboard pan. frameElement is null
    // when we reach the top or a cross-origin boundary.
    const frames: Element[] = [];
    let doc = viewport.ownerDocument;
    while (doc.defaultView?.frameElement) {
      const frame = doc.defaultView.frameElement;
      frames.push(frame);
      doc = frame.ownerDocument;
    }
    const visual = doc.defaultView?.visualViewport;

    const measure = () => {
      const height = viewport.clientHeight;
      let inset = 0;
      // Panning a pinch-zoomed page should leave the log's size alone.
      if (visual && Math.abs(visual.scale - 1) <= 0.01) {
        // Focus can scroll the document while offsetTop stays zero. Compare
        // page coordinates so Safari's client rects don't double-count a pan.
        let top = viewport.getBoundingClientRect().top;
        inset = clippedByPanels(viewport, top);
        for (const frame of frames) {
          // Each frame clips its contents at its own top edge, even when
          // that edge is lower than the top of the outer page.
          inset = Math.max(inset, -top);
          top += frame.getBoundingClientRect().top + frame.clientTop;
          inset = Math.max(inset, clippedByPanels(frame, top));
        }
        const pageTop = top - doc.documentElement.getBoundingClientRect().top;
        inset = Math.min(
          height,
          Math.round(Math.max(inset, visual.pageTop - pageTop))
        );
      }
      // Resize the reply space with the log, leaving its p-4 padding intact.
      // No second scroll is needed if the keyboard moves again after Send.
      const minHeight = Math.max(0, height - inset - 32);
      setLayout((previous) =>
        previous?.id === turnId &&
        previous.inset === inset &&
        previous.minHeight === minHeight
          ? previous
          : { id: turnId, inset, minHeight }
      );
    };
    measure();
    const observer =
      typeof globalThis.ResizeObserver !== 'undefined'
        ? new globalThis.ResizeObserver(measure)
        : undefined;
    observer?.observe(viewport);
    const stopWatching = [viewport, ...frames].map((element) =>
      watchAncestorScroll(element, measure)
    );
    visual?.addEventListener('resize', measure);
    visual?.addEventListener('scroll', measure);
    return () => {
      observer?.disconnect();
      stopWatching.forEach((stop) => stop?.());
      visual?.removeEventListener('resize', measure);
      visual?.removeEventListener('scroll', measure);
    };
  }, [turnId]);

  return {
    viewportRef,
    turnLayout: layout?.id === turnId ? layout : undefined,
  };
}
