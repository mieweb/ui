import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  useAnchoredPosition,
  type UseAnchoredPositionOptions,
} from './useAnchoredPosition';

// jsdom viewport defaults used throughout: 1024 x 768.
const VIEWPORT_WIDTH = 1024;
const VIEWPORT_HEIGHT = 768;

interface RectInit {
  top: number;
  left: number;
  width: number;
  height: number;
}

function makeRect({ top, left, width, height }: RectInit): globalThis.DOMRect {
  return {
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as globalThis.DOMRect;
}

interface SetupInput {
  options?: Omit<UseAnchoredPositionOptions, 'open'>;
  anchorRect: RectInit;
  /** Natural content size of the floating element */
  floatingSize?: { width: number; height: number };
}

/**
 * Renders the hook closed, attaches mock anchor/floating elements with
 * stubbed layout measurements, then opens it so `update()` runs.
 */
function setup({
  options = {},
  anchorRect,
  floatingSize = { width: 250, height: 200 },
}: SetupInput) {
  const anchor = document.createElement('button');
  anchor.getBoundingClientRect = () => makeRect(anchorRect);

  const floating = document.createElement('div');
  Object.defineProperty(floating, 'scrollHeight', {
    configurable: true,
    get: () => floatingSize.height,
  });
  Object.defineProperty(floating, 'offsetWidth', {
    configurable: true,
    get: () => floatingSize.width,
  });

  const { result, rerender } = renderHook(
    (props: UseAnchoredPositionOptions) => useAnchoredPosition(props),
    { initialProps: { open: false, ...options } }
  );
  result.current.anchorRef.current = anchor;
  result.current.floatingRef.current = floating;
  act(() => rerender({ open: true, ...options }));

  return { result, rerender, anchor, floating, options };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useAnchoredPosition', () => {
  it('hides the floating element while closed, without transitions', () => {
    const { result } = renderHook(() => useAnchoredPosition({ open: false }));
    expect(result.current.style).toMatchObject({
      position: 'fixed',
      visibility: 'hidden',
      transition: 'none',
    });
  });

  it('positions below the anchor for bottom-start', () => {
    const { result } = setup({
      anchorRect: { top: 100, left: 200, width: 150, height: 40 },
    });
    expect(result.current.actualSide).toBe('bottom');
    expect(result.current.style).toMatchObject({
      position: 'fixed',
      top: 140 + 4, // anchor bottom + default offset
      left: 200,
      transition: 'none',
    });
    // Available space below: 768 - 140 - 4 (offset) - 8 (padding)
    expect(result.current.style.maxHeight).toBe(616);
  });

  it('flips above the anchor when there is not enough space below', () => {
    const { result } = setup({
      anchorRect: { top: 600, left: 200, width: 150, height: 40 },
      floatingSize: { width: 250, height: 200 },
    });
    expect(result.current.actualSide).toBe('top');
    expect(result.current.style.top).toBeUndefined();
    // Anchored to the anchor's top edge via `bottom`
    expect(result.current.style.bottom).toBe(VIEWPORT_HEIGHT - 600 + 4);
  });

  it('keeps the preferred top placement when space allows', () => {
    const { result } = setup({
      options: { placement: 'top-start' },
      anchorRect: { top: 600, left: 200, width: 150, height: 40 },
    });
    expect(result.current.actualSide).toBe('top');
  });

  it('clamps the left edge to the viewport padding', () => {
    const { result } = setup({
      options: { placement: 'bottom-end' },
      anchorRect: { top: 100, left: 10, width: 50, height: 40 },
      floatingSize: { width: 250, height: 200 },
    });
    // right-aligned would be 60 - 250 = -190 → clamped to padding
    expect(result.current.style.left).toBe(8);
  });

  it('clamps the right edge to the viewport padding', () => {
    const { result } = setup({
      anchorRect: { top: 100, left: 900, width: 100, height: 40 },
      floatingSize: { width: 250, height: 200 },
    });
    // left-aligned would be 900 → clamped to 1024 - 250 - 8
    expect(result.current.style.left).toBe(VIEWPORT_WIDTH - 250 - 8);
  });

  it('positions beside the anchor for right-start', () => {
    const { result } = setup({
      options: { placement: 'right-start' },
      anchorRect: { top: 100, left: 200, width: 150, height: 40 },
    });
    expect(result.current.actualSide).toBe('right');
    expect(result.current.style).toMatchObject({
      position: 'fixed',
      top: 100, // -start aligns top edges
      left: 350 + 4, // anchor right + default offset
      transition: 'none',
    });
    // Available space to the right: 1024 - 8 (padding) - 350 - 4 (offset)
    expect(result.current.style.maxWidth).toBe(662);
  });

  it('flips to the left when the right side is cramped', () => {
    const { result } = setup({
      options: { placement: 'right-start' },
      anchorRect: { top: 100, left: 700, width: 100, height: 40 },
      floatingSize: { width: 250, height: 200 },
    });
    // Space right: 1016 - 800 - 4 = 212 < 250; space left is larger → flip
    expect(result.current.actualSide).toBe('left');
    expect(result.current.style.left).toBeUndefined();
    // Anchored to the anchor's left edge via `right`
    expect(result.current.style.right).toBe(VIEWPORT_WIDTH - 700 + 4);
  });

  it('clamps a horizontal flyout vertically to the viewport padding', () => {
    const { result } = setup({
      options: { placement: 'right-start' },
      anchorRect: { top: 700, left: 200, width: 150, height: 40 },
      floatingSize: { width: 250, height: 400 },
    });
    // Top-aligned would be 700, but 700 + 400 overflows → 768 - 8 - 400
    expect(result.current.style.top).toBe(360);
  });

  it('matches the anchor width with matchWidth', () => {
    const { result } = setup({
      options: { matchWidth: true },
      anchorRect: { top: 100, left: 200, width: 150, height: 40 },
    });
    expect(result.current.style.width).toBe(150);
  });

  it('uses the anchor width as a minimum with matchMinWidth', () => {
    const { result } = setup({
      options: { matchMinWidth: true },
      anchorRect: { top: 100, left: 800, width: 300, height: 40 },
      floatingSize: { width: 100, height: 200 },
    });
    expect(result.current.style.minWidth).toBe(300);
    // Horizontal clamping accounts for the min width, not offsetWidth
    expect(result.current.style.left).toBe(VIEWPORT_WIDTH - 300 - 8);
  });

  it('caps the height with maxHeight when space allows more', () => {
    const { result } = setup({
      options: { maxHeight: 300 },
      anchorRect: { top: 100, left: 200, width: 150, height: 40 },
      floatingSize: { width: 250, height: 500 },
    });
    expect(result.current.style.maxHeight).toBe(300);
  });

  it('keeps a 300px picker inside a panning software-keyboard viewport on resize and scroll', () => {
    const viewport = Object.assign(new globalThis.EventTarget(), {
      height: 714,
      width: 390,
      offsetLeft: 0,
      offsetTop: 0,
    });
    vi.stubGlobal('visualViewport', viewport);
    let nextFrame: globalThis.FrameRequestCallback = () => {};
    vi.stubGlobal(
      'requestAnimationFrame',
      (callback: globalThis.FrameRequestCallback) => {
        nextFrame = callback;
        return 1;
      }
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const { result } = setup({
      options: { useVisualViewport: true, maxHeight: 300 },
      anchorRect: { top: 137, left: 16, width: 320, height: 44 },
      floatingSize: { width: 320, height: 500 },
    });
    expect(result.current.style.maxHeight).toBe(300);
    act(() => {
      viewport.height = 412;
      viewport.dispatchEvent(new Event('resize'));
      nextFrame(0);
    });
    expect(result.current.style).toMatchObject({ top: 185, maxHeight: 219 });
    act(() => {
      viewport.offsetTop = 50;
      viewport.offsetLeft = 40;
      viewport.dispatchEvent(new Event('scroll'));
      nextFrame(0);
    });
    expect(result.current.style).toMatchObject({
      left: 48,
      top: 185,
      maxHeight: 269,
    });
  });

  it('keeps a short, upward-opening picker against its anchor while the keyboard pans', () => {
    vi.stubGlobal(
      'visualViewport',
      Object.assign(new globalThis.EventTarget(), {
        height: 412,
        width: 390,
        offsetTop: 36,
        offsetLeft: 0,
      })
    );
    const { result } = setup({
      options: { useVisualViewport: true, maxHeight: 300 },
      anchorRect: { left: 16, top: 373, width: 358, height: 46 },
      floatingSize: { width: 358, height: 86 },
    });
    expect(result.current.actualSide).toBe('top');
    expect(result.current.style).toMatchObject({
      top: 283,
    });
    expect(result.current.style.bottom).toBeUndefined();
  });

  it('converts Safari client rectangles to fixed coordinates when its keyboard pans the screen', () => {
    const viewport = Object.assign(new globalThis.EventTarget(), {
      height: 412,
      width: 402,
      offsetTop: 302,
      offsetLeft: 0,
    });
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('innerHeight', 412);
    const measure = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return makeRect({
          top: this.dataset.slot === 'floating-viewport-origin' ? -302 : 0,
          left: 0,
          width: 0,
          height: 0,
        });
      });
    try {
      const { result, anchor } = setup({
        options: { useVisualViewport: true, maxHeight: 300 },
        anchorRect: { left: 16, top: 356, width: 370, height: 46 },
        floatingSize: { width: 370, height: 99 },
      });
      expect(result.current.actualSide).toBe('top');
      const popup = result.current.style;
      expect(popup.transform).toBeUndefined();
      expect(Number(popup.top) + 99 - 302).toBe(352); // Bottom edge is 4px above the input.
      anchor.getBoundingClientRect = () =>
        makeRect({ left: 16, top: 80, width: 370, height: 46 });
      act(() => result.current.update());
      expect(result.current.actualSide).toBe('bottom');
      expect(Number(result.current.style.top) - 302).toBe(130);
    } finally {
      measure.mockRestore();
    }
  });

  it('remeasures when the host docks the same-size anchor on the next keyboard frame', () => {
    const viewport = Object.assign(new globalThis.EventTarget(), {
      height: 780,
      width: 402,
      offsetTop: 0,
      offsetLeft: 0,
    });
    vi.stubGlobal('visualViewport', viewport);
    const frames: globalThis.FrameRequestCallback[] = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      (callback: globalThis.FrameRequestCallback) => frames.push(callback)
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const { result, anchor } = setup({
      options: { useVisualViewport: true, maxHeight: 300 },
      anchorRect: { left: 16, top: 150, width: 370, height: 46 },
      floatingSize: { width: 370, height: 99 },
    });
    act(() => {
      viewport.height = 412;
      viewport.dispatchEvent(new Event('resize'));
      frames.shift()!(0);
    });
    expect(result.current.style.top).toBe(200);
    anchor.getBoundingClientRect = () =>
      makeRect({ left: 16, top: 356, width: 370, height: 46 });
    act(() => frames.shift()!(1));
    expect(result.current.actualSide).toBe('top');
    expect(result.current.style.top).toBe(253);
    expect(frames).toHaveLength(0);
  });

  it('clamps the height to the viewport even without maxHeight', () => {
    const { result } = setup({
      anchorRect: { top: 700, left: 200, width: 150, height: 40 },
      floatingSize: { width: 250, height: 10 },
    });
    // Tiny content prefers bottom; only 768 - 740 - 4 - 8 px available
    expect(result.current.style.maxHeight).toBe(16);
  });

  it('coalesces scroll events into one update per animation frame', () => {
    const rafQueue: globalThis.FrameRequestCallback[] = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      (cb: globalThis.FrameRequestCallback) => {
        rafQueue.push(cb);
        return rafQueue.length;
      }
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const { result, anchor } = setup({
      anchorRect: { top: 100, left: 200, width: 150, height: 40 },
    });
    expect(result.current.style.top).toBe(144);

    // Anchor moves, then several scroll events land in the same frame.
    anchor.getBoundingClientRect = () =>
      makeRect({ top: 50, left: 200, width: 150, height: 40 });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('scroll'));
    });
    expect(rafQueue).toHaveLength(1);
    expect(result.current.style.top).toBe(144); // not yet recomputed

    act(() => rafQueue.forEach((cb) => cb(0)));
    expect(result.current.style.top).toBe(90 + 4);
  });

  it('returns to the hidden style when closed again', () => {
    const { result, rerender } = setup({
      anchorRect: { top: 100, left: 200, width: 150, height: 40 },
    });
    act(() => rerender({ open: false }));
    expect(result.current.style.visibility).toBe('hidden');
  });
});
