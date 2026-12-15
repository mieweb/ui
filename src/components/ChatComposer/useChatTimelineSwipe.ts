import { useRef, type TouchEvent } from 'react';
import { dismissEditorFocus } from '../RichEditor/focusRestoration';
import {
  KEYBOARD_OPEN_ATTRIBUTE,
  KEYBOARD_SOURCE_ATTRIBUTE,
} from '../../hooks/useKeyboardInset';

// Allow a little finger movement on taps, links and message selections.
const PAN_THRESHOLD = 10;

export function focusedChatInput(scope: Element): HTMLElement | null {
  const input = scope.ownerDocument.activeElement;
  if (
    !(input instanceof HTMLElement) ||
    !scope.contains(input) ||
    !input.matches('textarea, [contenteditable="true"]') ||
    !input.closest('[data-mieweb-chat-input]')
  ) {
    return null;
  }
  return input;
}

/** Release this chat's composer on a one-finger vertical timeline pan.
 * Touch handlers never cancel the event, so the original gesture still scrolls.
 */
export function useChatTimelineSwipe() {
  const start = useRef<{ x: number; y: number; input: HTMLElement } | null>(
    null
  );

  const reset = () => {
    start.current = null;
  };

  return {
    onTouchStart(event: TouchEvent<HTMLElement>) {
      reset();
      if (event.touches.length !== 1) return;
      const scope = event.currentTarget.closest('[data-mieweb-chat]');
      const target = event.target as Element;
      if (
        !scope ||
        target.closest('[data-mieweb-chat]') !== scope ||
        target.closest(
          'input, textarea, select, [contenteditable="true"], [role="slider"], video'
        )
      )
        return;
      const root = scope.ownerDocument.documentElement;
      // A native host can distinguish a software keyboard from a hardware one.
      if (
        root.getAttribute(KEYBOARD_SOURCE_ATTRIBUTE) === 'native' &&
        !root.hasAttribute(KEYBOARD_OPEN_ATTRIBUTE)
      )
        return;
      const input = focusedChatInput(scope);
      if (!input || input.closest('[data-mieweb-chat]') !== scope) return;
      const { clientX: x, clientY: y } = event.touches[0];
      start.current = { x, y, input };
    },
    onTouchMove(event: TouchEvent<HTMLElement>) {
      const origin = start.current;
      if (!origin) return;
      if (event.touches.length !== 1) {
        reset();
        return;
      }
      const touch = event.touches[0];
      const dx = Math.abs(touch.clientX - origin.x);
      const dy = Math.abs(touch.clientY - origin.y);
      if (Math.max(dx, dy) < PAN_THRESHOLD) return;
      reset();
      if (
        dy > dx &&
        origin.input === origin.input.ownerDocument.activeElement
      ) {
        dismissEditorFocus(origin.input);
      }
    },
    onTouchEnd: reset,
    onTouchCancel: reset,
  };
}
