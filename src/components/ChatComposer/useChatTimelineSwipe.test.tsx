import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useChatTimelineSwipe } from './useChatTimelineSwipe';
import { focusDismissalVersion } from '../RichEditor/focusRestoration';

function Chat({ rich = false }: { rich?: boolean }) {
  const swipe = useChatTimelineSwipe();
  return (
    <section data-mieweb-chat="">
      <div {...swipe}>
        History <input type="range" aria-label="Volume" />
      </div>
      {rich ? (
        <div data-mieweb-chat-input="">
          <div role="textbox" contentEditable suppressContentEditableWarning>
            my draft
          </div>
        </div>
      ) : (
        <textarea data-mieweb-chat-input="" defaultValue="my draft" />
      )}
    </section>
  );
}

const touch = (clientX: number, clientY: number) => ({
  identifier: 1,
  clientX,
  clientY,
});
afterEach(() => {
  document.documentElement.removeAttribute('data-keyboard-source');
  document.documentElement.removeAttribute('data-keyboard-open');
});

describe('chat timeline touch gestures', () => {
  it.each([false, true])(
    'releases focus during the first vertical pan, including rich=%s',
    (rich) => {
      render(<Chat rich={rich} />);
      const input = screen.getByRole('textbox');
      input.focus();
      expect(input).toHaveFocus();
      const version = focusDismissalVersion(input);
      const timeline = screen.getByText('History');
      fireEvent.touchStart(timeline, { touches: [touch(10, 60)] });
      expect(input).toHaveFocus();
      // A true result means the move wasn't canceled; the browser owns the scroll.
      expect(fireEvent.touchMove(timeline, { touches: [touch(12, 40)] })).toBe(
        true
      );
      expect(input).not.toHaveFocus();
      expect(focusDismissalVersion(input)).toBe(version + 1);
      if (rich) expect(input).toHaveTextContent('my draft');
      else expect(input).toHaveValue('my draft');
    }
  );

  it('leaves taps, horizontal gestures, canceled touches and pinch zoom alone', () => {
    render(<Chat />);
    const input = screen.getByRole('textbox');
    const timeline = screen.getByText('History');
    input.focus();
    for (const move of [
      [touch(2, 3)],
      [touch(40, 3)],
      [touch(0, 60), touch(20, 100)],
    ]) {
      fireEvent.touchStart(timeline, { touches: [touch(0, 0)] });
      fireEvent.touchMove(timeline, { touches: move });
      fireEvent.touchEnd(timeline);
      expect(input).toHaveFocus();
    }
    fireEvent.touchStart(timeline, { touches: [touch(0, 0)] });
    fireEvent.touchCancel(timeline);
    fireEvent.touchMove(timeline, { touches: [touch(0, 80)] });
    expect(input).toHaveFocus();
  });

  it('keeps editing during programmatic scrolling, gestures on controls or in another chat', () => {
    render(
      <>
        <Chat />
        <Chat />
      </>
    );
    const [timeline, otherTimeline] = screen.getAllByText('History');
    const input = screen.getAllByRole('textbox')[0];
    input.focus();
    fireEvent.scroll(timeline);
    for (const surface of [
      input,
      screen.getAllByRole('slider')[0],
      otherTimeline,
    ]) {
      fireEvent.touchStart(surface, { touches: [touch(0, 0)] });
      fireEvent.touchMove(surface, { touches: [touch(1, 100)] });
    }
    expect(input).toHaveFocus();
  });

  it('keeps native hardware keyboard focus and releases it with the software keyboard open', () => {
    render(<Chat />);
    document.documentElement.setAttribute('data-keyboard-source', 'native');
    const input = screen.getByRole('textbox');
    const timeline = screen.getByText('History');
    input.focus();
    const swipe = () => {
      fireEvent.touchStart(timeline, { touches: [touch(0, 0)] });
      fireEvent.touchMove(timeline, { touches: [touch(2, 30)] });
    };
    swipe();
    expect(input).toHaveFocus();
    document.documentElement.setAttribute('data-keyboard-open', '');
    swipe();
    expect(input).not.toHaveFocus();
  });
});
