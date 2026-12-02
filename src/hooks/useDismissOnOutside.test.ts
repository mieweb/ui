import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, renderHook } from '@testing-library/react';
import { useDismissOnOutside } from './useDismissOnOutside';

describe('useDismissOnOutside', () => {
  const inside = document.createElement('div');
  const outside = document.createElement('div');
  document.body.append(inside, outside);
  const isInside = (node: Node) => inside.contains(node);

  afterEach(() => vi.clearAllMocks());

  it.each([
    ['a press', (el: Element) => fireEvent.pointerDown(el)],
    ['a wheel scroll', (el: Element) => fireEvent.wheel(el)],
    ['a touch drag', (el: Element) => fireEvent.touchMove(el)],
  ])('dismisses on %s outside', (_, gesture) => {
    const onDismiss = vi.fn();
    renderHook(() => useDismissOnOutside(true, isInside, onDismiss));
    gesture(outside);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('ignores gestures inside, and a plain scroll event', () => {
    const onDismiss = vi.fn();
    renderHook(() => useDismissOnOutside(true, isInside, onDismiss));
    fireEvent.pointerDown(inside);
    fireEvent.wheel(inside);
    // The input scrolling itself to the caret is not the user leaving.
    fireEvent.scroll(outside);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('listens only while open', () => {
    const onDismiss = vi.fn();
    const { rerender } = renderHook(
      ({ open }) => useDismissOnOutside(open, isInside, onDismiss),
      { initialProps: { open: false } }
    );
    fireEvent.pointerDown(outside);
    rerender({ open: true });
    rerender({ open: false });
    fireEvent.pointerDown(outside);
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
