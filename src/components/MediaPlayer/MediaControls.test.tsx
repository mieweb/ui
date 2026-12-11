import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMediaTransport } from '../../hooks/useMediaTransport';
import { MediaControls } from './MediaControls';
import { consumeScrubPlaybackEvent } from './useVideoScrub';
import { MediaPlayer } from './MediaPlayer';

/** jsdom has no playback: play/pause flip `paused` and fire their events. */
function mockPlayback() {
  const paused = new WeakMap<HTMLMediaElement, boolean>();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(
    function (this: HTMLMediaElement) {
      return paused.get(this) ?? true;
    }
  );
  const play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(function (this: HTMLMediaElement) {
      paused.set(this, false);
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (
    this: HTMLMediaElement
  ) {
    paused.set(this, true);
    this.dispatchEvent(new Event('pause'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  return play;
}

/** A video whose metadata says it runs `seconds`. */
function loadMetadata(video: HTMLVideoElement, seconds: number) {
  Object.defineProperty(video, 'duration', {
    configurable: true,
    value: seconds,
  });
  act(() => {
    video.dispatchEvent(new Event('loadedmetadata'));
  });
}

const renderOverlay = () => {
  const view = render(
    <MediaPlayer src="clip.mp4" controlsStyle="overlay" aria-label="Clip" />
  );
  const video = view.container.querySelector('video') as HTMLVideoElement;
  return { ...view, video };
};

beforeEach(() => {
  mockPlayback();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('MediaPlayer overlay controls', () => {
  it("replace the browser's own controls on a video", () => {
    const { video, container } = renderOverlay();
    expect(video.controls).toBe(false);
    expect(
      container.querySelector('[data-slot="media-controls"]')
    ).not.toBeNull();
  });

  it('keeps the browser controls by default, and on audio', () => {
    const { container, rerender } = render(<MediaPlayer src="clip.mp4" />);
    expect(container.querySelector('video')?.controls).toBe(true);
    rerender(<MediaPlayer src="song.mp3" controlsStyle="overlay" />);
    expect(container.querySelector('audio')?.controls).toBe(true);
    expect(container.querySelector('[data-slot="media-controls"]')).toBeNull();
  });

  it('keeps the same video, playing, when the controls style changes', () => {
    const { container, rerender } = render(
      <MediaPlayer src="clip.mp4" aria-label="Clip" />
    );
    const video = container.querySelector('video')!;
    act(() => void video.play());
    rerender(
      <MediaPlayer src="clip.mp4" controlsStyle="overlay" aria-label="Clip" />
    );
    expect(container.querySelector('video')).toBe(video);
    expect(video.paused).toBe(false);
    expect(video.controls).toBe(false);
    expect(
      container.querySelector('[data-slot="media-controls"]')
    ).not.toBeNull();
    rerender(<MediaPlayer src="clip.mp4" aria-label="Clip" />);
    expect(container.querySelector('video')).toBe(video);
    expect(video.controls).toBe(true);
    // The native layout has no box of its own around the video.
    expect(
      container.querySelector('[data-slot="media-player-box"]')
    ).toBeNull();
  });

  it('plays and pauses from the bar or a tap on the picture', () => {
    const { video, container } = renderOverlay();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(video.paused).toBe(false);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    fireEvent.click(
      container.querySelector('[data-slot="media-controls-surface"]')!
    );
    expect(video.paused).toBe(true);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('shows the time and seeks from the bar, with the time read out', () => {
    const { video } = renderOverlay();
    loadMetadata(video, 83);
    const seek = screen.getByRole('slider', { name: 'Seek' });
    expect(seek).toHaveAttribute('aria-valuetext', '0:00');
    expect(screen.getByText('0:00 / 1:23')).toBeInTheDocument();
    fireEvent.keyDown(seek, { key: 'End' });
    expect(video.currentTime).toBe(83);
    expect(seek).toHaveAttribute('aria-valuetext', '1:23');
  });

  it('leaves speed to a larger player when it is small, keeping play and mute', () => {
    renderOverlay();
    // Under 20rem wide (a card in a chat): a container query hides it. jsdom
    // can't evaluate container queries, so this checks the class; the
    // "small" visual test checks the result in a browser.
    expect(
      screen.getByRole('button', { name: /^Playback speed/ }).className
    ).toContain('@max-xs:hidden');
    for (const name of ['Play', 'Mute']) {
      expect(screen.getByRole('button', { name }).className).not.toContain(
        '@max-xs:hidden'
      );
    }
  });

  it('mutes and unmutes', () => {
    const { video } = renderOverlay();
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(video.muted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(video.muted).toBe(false);
  });

  it("takes the player's box full screen where the browser can", () => {
    Object.defineProperty(document, 'fullscreenEnabled', {
      configurable: true,
      value: true,
    });
    const original = HTMLElement.prototype.requestFullscreen;
    const requestFullscreen = vi.fn(() => Promise.resolve());
    HTMLElement.prototype.requestFullscreen = requestFullscreen;
    try {
      const { container } = renderOverlay();
      fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
      expect(requestFullscreen).toHaveBeenCalledOnce();
      expect(requestFullscreen.mock.contexts[0]).toBe(
        container.querySelector('[data-slot="media-player-box"]')
      );
    } finally {
      HTMLElement.prototype.requestFullscreen = original;
      Object.defineProperty(document, 'fullscreenEnabled', {
        configurable: true,
        value: false,
      });
    }
  });

  it('can open the native video player from an already-fullscreen viewer in WKWebView', () => {
    const page = document.documentElement;
    Object.defineProperties(document, {
      fullscreenEnabled: { configurable: true, value: true },
      fullscreenElement: { configurable: true, value: page },
    });
    const original = HTMLElement.prototype.requestFullscreen;
    const expandBox = vi.fn(async () => {});
    HTMLElement.prototype.requestFullscreen = expandBox;
    try {
      const { container } = render(
        <MediaPlayer
          src="clip.mp4"
          controlsStyle="overlay"
          preferNativeFullscreen
        />
      );
      const video = container.querySelector('video')!;
      const enterNative = vi.fn();
      Object.defineProperties(video, {
        webkitSupportsFullscreen: { value: true },
        webkitEnterFullscreen: { value: enterNative },
      });
      loadMetadata(video, 120);
      expect(enterNative).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
      expect(enterNative.mock.contexts).toEqual([video]);
      expect(expandBox).not.toHaveBeenCalled();
      expect(document.fullscreenElement).toBe(page);

      enterNative.mockImplementationOnce(() => {
        throw new globalThis.DOMException('Changing presentation mode');
      });
      fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
      expect(expandBox).toHaveBeenCalledOnce();
    } finally {
      HTMLElement.prototype.requestFullscreen = original;
      Reflect.deleteProperty(document, 'fullscreenEnabled');
      Reflect.deleteProperty(document, 'fullscreenElement');
    }
  });

  it('opens the system player where only the video can go full screen (an iPhone)', () => {
    Object.defineProperty(document, 'fullscreenEnabled', {
      configurable: true,
      value: false,
    });
    const enter = vi.fn();
    const video = HTMLVideoElement.prototype as HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
      webkitSupportsFullscreen?: boolean;
    };
    video.webkitEnterFullscreen = enter;
    try {
      // Chromium has the method too, but can't use it in a frame that isn't
      // allowed full screen: no button there.
      video.webkitSupportsFullscreen = false;
      const { unmount } = renderOverlay();
      expect(screen.queryByRole('button', { name: 'Full screen' })).toBeNull();
      unmount();
      video.webkitSupportsFullscreen = true;
      renderOverlay();
      fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
      expect(enter).toHaveBeenCalledOnce();
    } finally {
      delete video.webkitEnterFullscreen;
      delete video.webkitSupportsFullscreen;
    }
  });

  describe('picture in picture', () => {
    const setPipSupport = (enabled: boolean) =>
      Object.defineProperty(document, 'pictureInPictureEnabled', {
        configurable: true,
        value: enabled,
      });
    const setPipElement = (element: Element | null) =>
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: element,
      });
    afterEach(() => {
      setPipSupport(false);
      setPipElement(null);
      delete (
        HTMLVideoElement.prototype as { requestPictureInPicture?: unknown }
      ).requestPictureInPicture;
      delete (
        HTMLVideoElement.prototype as {
          webkitSupportsPresentationMode?: unknown;
        }
      ).webkitSupportsPresentationMode;
    });

    it('offers no button where the browser has none', () => {
      setPipSupport(false);
      renderOverlay();
      expect(
        screen.queryByRole('button', { name: 'Picture in picture' })
      ).toBeNull();
    });

    it('floats the video, and says so once it floats', () => {
      setPipSupport(true);
      const request = vi.fn(() =>
        Promise.resolve(
          {} as Awaited<ReturnType<HTMLVideoElement['requestPictureInPicture']>>
        )
      );
      HTMLVideoElement.prototype.requestPictureInPicture = request;
      const { video } = renderOverlay();
      fireEvent.click(
        screen.getByRole('button', { name: 'Picture in picture' })
      );
      expect(request).toHaveBeenCalledOnce();
      expect(request.mock.contexts[0]).toBe(video);
      setPipElement(video);
      act(() => {
        video.dispatchEvent(new Event('enterpictureinpicture'));
      });
      expect(
        screen.getByRole('button', { name: 'Exit picture in picture' })
      ).toBeInTheDocument();
    });

    it("uses Safari's own mode on an iPhone", () => {
      setPipSupport(false);
      const proto = HTMLVideoElement.prototype as HTMLVideoElement & {
        webkitSupportsPresentationMode?: (mode: string) => boolean;
        webkitSetPresentationMode?: (mode: string) => void;
      };
      proto.webkitSupportsPresentationMode = () => true;
      const setMode = vi.fn();
      proto.webkitSetPresentationMode = setMode;
      renderOverlay();
      fireEvent.click(
        screen.getByRole('button', { name: 'Picture in picture' })
      );
      expect(setMode).toHaveBeenCalledWith('picture-in-picture');
      delete proto.webkitSetPresentationMode;
    });

    it("offers the button once Safari's metadata says the video can float", () => {
      setPipSupport(false);
      const proto = HTMLVideoElement.prototype as HTMLVideoElement & {
        webkitSupportsPresentationMode?: (mode: string) => boolean;
      };
      let loaded = false;
      proto.webkitSupportsPresentationMode = () => loaded;
      const { video } = renderOverlay();
      expect(
        screen.queryByRole('button', { name: 'Picture in picture' })
      ).toBeNull();
      loaded = true;
      loadMetadata(video, 10);
      expect(
        screen.getByRole('button', { name: 'Picture in picture' })
      ).toBeInTheDocument();
    });
  });

  it('enters full screen even when the page around it is already full screen', () => {
    Object.defineProperty(document, 'fullscreenEnabled', {
      configurable: true,
      value: true,
    });
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      value: document.body,
    });
    const request = vi.fn(() => Promise.resolve());
    const exit = vi.fn(() => Promise.resolve());
    const original = HTMLElement.prototype.requestFullscreen;
    HTMLElement.prototype.requestFullscreen = request;
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exit,
    });
    try {
      renderOverlay();
      fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
      expect(request).toHaveBeenCalledOnce();
      expect(exit).not.toHaveBeenCalled();
    } finally {
      HTMLElement.prototype.requestFullscreen = original;
      delete (document as { exitFullscreen?: unknown }).exitFullscreen;
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: null,
      });
      Object.defineProperty(document, 'fullscreenEnabled', {
        configurable: true,
        value: false,
      });
    }
  });

  it('lets the seek bar work once a recording reports its length late', () => {
    const { video } = renderOverlay();
    loadMetadata(video, Infinity);
    expect(screen.getByRole('slider', { name: 'Seek' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    Object.defineProperty(video, 'duration', {
      configurable: true,
      value: 12,
    });
    act(() => {
      video.dispatchEvent(new Event('durationchange'));
    });
    expect(screen.getByRole('slider', { name: 'Seek' })).not.toHaveAttribute(
      'aria-disabled'
    );
    expect(screen.getByText('0:00 / 0:12')).toBeInTheDocument();
  });

  it('keeps the bar left to right in an RTL page, so ArrowRight seeks forward', () => {
    const { container } = render(
      <div dir="rtl" style={{ direction: 'rtl' }}>
        <MediaPlayer src="clip.mp4" controlsStyle="overlay" aria-label="Clip" />
      </div>
    );
    const video = container.querySelector('video') as HTMLVideoElement;
    loadMetadata(video, 50);
    const bar = container.querySelector('[data-slot="media-controls-bar"]');
    expect(bar).toHaveAttribute('dir', 'ltr');
    // The time label's text is isolated, for an RTL translation.
    expect(
      container.querySelector('[data-slot="media-controls-time"] > bdi')
    ).not.toBeNull();
    // jsdom has no cascade: give the bar the direction a browser would.
    (bar as HTMLElement).style.direction = 'ltr';
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Seek' }), {
      key: 'ArrowRight',
    });
    expect(video.currentTime).toBe(1);
  });

  describe('pointer gestures', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    function pointer(target: Element, type: string, x: number, y = 0) {
      const event = new MouseEvent(type, {
        bubbles: true,
        clientX: x,
        clientY: y,
      });
      Object.defineProperty(event, 'pointerId', { value: 7 });
      fireEvent(target, event);
    }

    function pictureAndTrack() {
      const view = renderOverlay();
      loadMetadata(view.video, 10);
      const picture = view.container.querySelector<HTMLElement>(
        '[data-slot="media-controls-surface"]'
      )!;
      const track = screen.getByRole('slider', { name: 'Seek' });
      for (const element of [picture, track]) {
        element.setPointerCapture = vi.fn();
        element.releasePointerCapture = vi.fn();
      }
      vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        right: 100,
        width: 100,
      } as globalThis.DOMRect);
      return { ...view, picture, track };
    }

    it.each([true, false])(
      'tracks the finger through pending seeks and restores the prior playing state (%s)',
      (playing) => {
        const { video, track } = pictureAndTrack();
        if (playing) act(() => void video.play());
        let time = 0;
        let seeking = false;
        const writeTime = vi.fn((seconds: number) => {
          time = seconds;
          seeking = true;
        });
        Object.defineProperties(video, {
          currentTime: { configurable: true, get: () => time, set: writeTime },
          seeking: { configurable: true, get: () => seeking },
        });
        pointer(track, 'pointerdown', 20);
        expect(video.paused).toBe(true);
        pointer(track, 'pointermove', 40);
        act(() => vi.advanceTimersByTime(100));
        expect(writeTime.mock.calls).toEqual([[4]]);
        pointer(track, 'pointermove', 60);
        act(() => vi.advanceTimersByTime(200));
        fireEvent.timeUpdate(video);
        expect(track).toHaveAttribute('aria-valuenow', '6000');
        expect(screen.getByText('0:06 / 0:10')).toBeInTheDocument();
        expect(writeTime).toHaveBeenCalledTimes(1);
        seeking = false;
        fireEvent.seeked(video);
        act(() => vi.advanceTimersByTime(100));
        expect(writeTime.mock.calls).toEqual([[4], [6]]);
        // Release can carry the last few pixels even without a pointermove.
        pointer(track, 'pointerup', 80);
        pointer(track, 'lostpointercapture', 80);
        seeking = false;
        fireEvent.seeked(video);
        expect(writeTime.mock.calls).toEqual([[4], [6], [8]]);
        expect(track).toHaveAttribute('aria-valuenow', '8000');
        expect(video.paused).toBe(!playing);
      }
    );

    it('previews on the next frame, uses the latest target, and lands exactly after a fast seek', () => {
      const { video, track } = pictureAndTrack();
      const fastSeek = vi.fn((time: number) => {
        video.currentTime = Math.floor(time);
      });
      Object.defineProperty(video, 'fastSeek', {
        configurable: true,
        value: fastSeek,
      });
      pointer(track, 'pointerdown', 20);
      pointer(track, 'pointermove', 37);
      act(() => vi.advanceTimersToNextFrame());
      expect(fastSeek.mock.calls).toEqual([[3.7]]);
      expect(video.currentTime).toBe(3);
      expect(track).toHaveAttribute('aria-valuenow', '3700');
      pointer(track, 'pointerup', 37);
      expect(video.currentTime).toBe(3.7);
    });

    it('refines a coarse frame when the finger settles, superseding the old target on movement', () => {
      const { video, track } = pictureAndTrack();
      const fast = vi.fn(() => {
        video.currentTime = 0;
      });
      Object.defineProperty(video, 'fastSeek', {
        configurable: true,
        value: fast,
      });
      pointer(track, 'pointerdown', 79);
      act(() => vi.advanceTimersByTime(96));
      expect(fast).toHaveBeenCalledWith(7.9);
      expect(video.currentTime).toBe(0);
      pointer(track, 'pointermove', 63);
      act(() => vi.advanceTimersByTime(64));
      expect(fast).toHaveBeenLastCalledWith(6.3);
      expect(video.currentTime).toBe(0);
      // Even a long-running approximate seek cannot strand the old keyframe.
      Object.defineProperty(video, 'seeking', {
        configurable: true,
        value: true,
      });
      act(() => vi.advanceTimersByTime(90));
      expect(video.currentTime).toBe(6.3);
      pointer(track, 'pointermove', 40);
      pointer(track, 'pointerup', 45);
      act(() => vi.advanceTimersByTime(1000));
      expect(video.currentTime).toBe(4.5);
    });

    it('distinguishes a scrub pause and restart from a manual play or pause', () => {
      const { video, track } = pictureAndTrack();
      const playbackEvents: boolean[] = [];
      video.addEventListener('play', () =>
        playbackEvents.push(consumeScrubPlaybackEvent(video, 'playing'))
      );
      video.addEventListener('pause', () =>
        playbackEvents.push(consumeScrubPlaybackEvent(video, 'paused'))
      );
      act(() => void video.play());
      pointer(track, 'pointerdown', 20);
      pointer(track, 'pointerup', 95);
      act(() => video.pause());
      expect(playbackEvents).toEqual([false, true, true, false]);
    });

    it('applies an unfinished drag before other pagehide listeners save progress', () => {
      const { video, track } = pictureAndTrack();
      act(() => void video.play());
      pointer(track, 'pointerdown', 20);
      pointer(track, 'pointermove', 80);
      expect(video.currentTime).toBe(0); // Still waiting to decode a preview.
      let savedTime = 0;
      window.addEventListener(
        'pagehide',
        () => {
          savedTime = video.currentTime;
        },
        { once: true }
      );
      fireEvent(window, new Event('pagehide'));
      expect(savedTime).toBe(8);
      expect(video.paused).toBe(true);
      act(() => vi.advanceTimersByTime(100));
      expect(video.currentTime).toBe(8);
    });

    it('lands at the last drag target on cancellation and never fires a delayed preview after unmount', () => {
      const { video, track, unmount } = pictureAndTrack();
      pointer(track, 'pointerdown', 40);
      pointer(track, 'pointercancel', 40);
      expect(video.currentTime).toBe(4);
      pointer(track, 'pointerdown', 90);
      unmount();
      act(() => vi.advanceTimersByTime(100));
      expect(video.currentTime).toBe(4);
    });

    it('finishes gestures at the edge when the host has no pointer capture methods', () => {
      const { video, picture, track } = pictureAndTrack();
      for (const element of [picture, track]) {
        Object.defineProperties(element, {
          setPointerCapture: { value: undefined },
          hasPointerCapture: { value: undefined },
          releasePointerCapture: { value: undefined },
        });
      }
      act(() => void video.play());
      pointer(track, 'pointerdown', 40);
      pointer(track, 'pointerout', 40);
      expect(video.currentTime).toBe(4);
      expect(video.paused).toBe(false);
      pointer(picture, 'pointerdown', 0);
      act(() => vi.advanceTimersByTime(600));
      expect(video.playbackRate).toBe(2);
      pointer(picture, 'pointerout', 32);
      expect(video.playbackRate).toBe(1);
    });

    it('temporarily doubles speed, restores the chosen rate, and consumes the release click', () => {
      const { video, picture } = pictureAndTrack();
      fireEvent.click(
        screen.getByRole('button', { name: 'Playback speed 1×' })
      );
      act(() => void video.play());
      pointer(picture, 'pointerdown', 10);
      act(() => vi.advanceTimersByTime(500));
      expect(video.playbackRate).toBe(2);
      expect(picture).toHaveTextContent('2×');
      pointer(picture, 'pointerup', 10);
      fireEvent.click(picture);
      expect(video.playbackRate).toBe(1.5);
      expect(video.paused).toBe(false);
      pointer(picture, 'pointerdown', 10);
      pointer(picture, 'pointerup', 10);
      fireEvent.click(picture);
      expect(video.paused).toBe(true);
    });

    it('allows immediate touch swipes and claims only a stationary hold before locking 2×', () => {
      const { video, picture } = pictureAndTrack();
      const touchMove = (x: number, y: number) => {
        const event = new Event('touchmove', {
          bubbles: true,
          cancelable: true,
        });
        Object.defineProperty(event, 'touches', {
          value: [{ clientX: x, clientY: y }],
        });
        fireEvent(picture, event);
        return event.defaultPrevented;
      };
      fireEvent.click(
        screen.getByRole('button', { name: 'Playback speed 1×' })
      );
      act(() => void video.play());
      pointer(picture, 'pointerdown', 8, 8);
      expect(touchMove(8, 68)).toBe(false);
      act(() => vi.advanceTimersByTime(500));
      expect(video.playbackRate).toBe(1.5);
      pointer(picture, 'pointerup', 8, 68);

      pointer(picture, 'pointerdown', 8, 8);
      act(() => vi.advanceTimersByTime(500));
      expect(
        picture.querySelector('[data-slot="media-controls-hold-speed"]')
      ).toHaveTextContent('Slide down to lock');
      // Both states must use the same fullscreen safe-area inset: the
      // Unlock control is tappable only below the native status bar.
      const badge = picture.querySelector(
        '[data-slot="media-controls-hold-speed"]'
      )!;
      const fullscreenTop = Array.from(badge.classList).find(
        (name) =>
          name.includes(':root:fullscreen') &&
          name.includes('safe-area-inset-top')
      );
      expect(fullscreenTop).toBeDefined();
      expect(badge).toHaveClass('top-3');
      expect(picture.style.userSelect).toBe('none');
      expect(touchMove(8, 24)).toBe(true);
      expect(screen.queryByRole('button', { name: /Unlock speed/ })).toBeNull();
      expect(touchMove(10, 65)).toBe(true);
      pointer(picture, 'pointerup', 10, 65);
      fireEvent.click(picture);
      expect(video.paused).toBe(false);
      expect(video.playbackRate).toBe(2);
      // The next contact can scroll the feed even while the rate is locked.
      pointer(picture, 'pointerdown', 0);
      expect(touchMove(0, 65)).toBe(false);
      pointer(picture, 'pointerup', 0, 65);
      const unlock = screen.getByRole('button', { name: /Unlock speed/ });
      expect(unlock).toHaveClass(fullscreenTop!, 'top-3');
      fireEvent.click(unlock);
      expect(video.playbackRate).toBe(1.5);
      expect(screen.queryByRole('button', { name: /Unlock speed/ })).toBeNull();
    });

    it('locks only on a downward drag and respects a later external rate change', () => {
      const { video, picture } = pictureAndTrack();
      act(() => void video.play());
      pointer(picture, 'pointerdown', 10);
      act(() => vi.advanceTimersByTime(500));
      pointer(picture, 'pointermove', 90, 50);
      pointer(picture, 'pointerup', 90, 50);
      expect(video.playbackRate).toBe(1);
      pointer(picture, 'pointerdown', 10);
      act(() => vi.advanceTimersByTime(500));
      pointer(picture, 'pointermove', 12, 65);
      pointer(picture, 'pointerup', 12, 65);
      expect(video.playbackRate).toBe(2);
      act(() => {
        video.playbackRate = 1.75;
        video.dispatchEvent(new Event('ratechange'));
      });
      expect(screen.queryByRole('button', { name: /Unlock speed/ })).toBeNull();
      expect(video.playbackRate).toBe(1.75);
    });

    it('preserves swipes, restores speed on interrupted holds, and leaves paused clips still', () => {
      const { video, picture, unmount } = pictureAndTrack();
      pointer(picture, 'pointerdown', 0);
      act(() => vi.advanceTimersByTime(600));
      expect(video.paused).toBe(true);
      expect(video.playbackRate).toBe(1);
      act(() => void video.play());
      pointer(picture, 'pointerdown', 0);
      pointer(picture, 'pointermove', 0, 32);
      act(() => vi.advanceTimersByTime(600));
      fireEvent.click(picture);
      expect(video.paused).toBe(false);
      expect(video.playbackRate).toBe(1);
      pointer(picture, 'pointerdown', 0);
      act(() => vi.advanceTimersByTime(600));
      pointer(picture, 'pointercancel', 0);
      expect(video.playbackRate).toBe(1);
      pointer(picture, 'pointerdown', 0);
      act(() => vi.advanceTimersByTime(600));
      unmount();
      expect(video.playbackRate).toBe(1);
    });
  });

  it('cycles the playback speed: 1×, 1.5×, 2× and back', () => {
    const { video } = renderOverlay();
    const speed = () =>
      screen.getByRole('button', { name: /^Playback speed / });
    expect(speed()).toHaveAccessibleName('Playback speed 1×');
    fireEvent.click(speed());
    expect(video.playbackRate).toBe(1.5);
    expect(speed()).toHaveTextContent('1.5×');
    fireEvent.click(speed());
    expect(video.playbackRate).toBe(2);
    fireEvent.click(speed());
    expect(video.playbackRate).toBe(1);
  });

  it('shows a speed set outside the bar, such as in the system player', () => {
    const { video } = renderOverlay();
    act(() => {
      video.playbackRate = 2;
      video.dispatchEvent(new Event('ratechange'));
    });
    expect(
      screen.getByRole('button', { name: /^Playback speed / })
    ).toHaveAccessibleName('Playback speed 2×');
  });

  it('keeps its buttons from submitting a form around the player', () => {
    const submit = vi.fn((event: Event) => event.preventDefault());
    const { container } = render(
      <form onSubmit={(event) => submit(event.nativeEvent)}>
        <MediaPlayer src="clip.mp4" controlsStyle="overlay" aria-label="Clip" />
      </form>
    );
    for (const button of container.querySelectorAll('button'))
      fireEvent.click(button);
    expect(submit).not.toHaveBeenCalled();
  });

  it('offers captions only when the video has a caption or subtitle track', () => {
    const { unmount } = renderOverlay();
    expect(screen.queryByRole('button', { name: 'Show captions' })).toBeNull();
    unmount();

    // jsdom has no text tracks: give videos a list with one caption track.
    const track = {
      kind: 'captions',
      mode: 'disabled',
    } as globalThis.TextTrack;
    const listeners = new Map<string, () => void>();
    const list = Object.assign([track], {
      addEventListener: (name: string, fn: () => void) =>
        listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
    });
    const spy = vi
      .spyOn(HTMLMediaElement.prototype, 'textTracks', 'get')
      .mockReturnValue(list as unknown as globalThis.TextTrackList);
    try {
      renderOverlay();
      const toggle = screen.getByRole('button', { name: 'Show captions' });
      // The label carries the state; aria-pressed as well would read
      // "Hide captions, pressed".
      expect(toggle).not.toHaveAttribute('aria-pressed');
      fireEvent.click(toggle);
      expect(track.mode).toBe('showing');
      act(() => listeners.get('change')?.());
      expect(
        screen.getByRole('button', { name: 'Hide captions' })
      ).not.toHaveAttribute('aria-pressed');
      fireEvent.click(screen.getByRole('button', { name: 'Hide captions' }));
      expect(track.mode).toBe('disabled');
    } finally {
      spy.mockRestore();
    }
  });

  it('lifts captions on the default line above the bar, and leaves placed ones', () => {
    const cues = [{ line: 'auto' }, { line: 2 }];
    let onCueChange: ((event: Event) => void) | undefined;
    const removeCue = vi.fn();
    const addCue = vi.fn();
    const track = {
      kind: 'subtitles',
      mode: 'showing',
      cues,
      // The first cue is on screen: it's redrawn in its new place.
      activeCues: [cues[0]],
      removeCue,
      addCue,
      addEventListener: (name: string, fn: (event: Event) => void) => {
        if (name === 'cuechange') onCueChange = fn;
      },
      removeEventListener: () => {},
    };
    const list = Object.assign([track], {
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    const spy = vi
      .spyOn(HTMLMediaElement.prototype, 'textTracks', 'get')
      .mockReturnValue(list as unknown as globalThis.TextTrackList);
    try {
      renderOverlay();
      act(() => onCueChange?.({ target: track } as unknown as Event));
      expect(cues.map((cue) => cue.line)).toEqual([-4, 2]);
      expect(removeCue).toHaveBeenCalledWith(cues[0]);
      expect(addCue).toHaveBeenCalledWith(cues[0]);
    } finally {
      spy.mockRestore();
    }
  });

  it("lifts captions clear of the bar's controls, however small the player", () => {
    const cues = [{ line: 'auto' }, { line: 2 }];
    let onCueChange: ((event: Event) => void) | undefined;
    const track = {
      kind: 'captions',
      mode: 'showing',
      cues,
      activeCues: [],
      removeCue: vi.fn(),
      addCue: vi.fn(),
      addEventListener: (name: string, fn: (event: Event) => void) => {
        if (name === 'cuechange') onCueChange = fn;
      },
      removeEventListener: () => {},
    };
    const list = Object.assign([track], {
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.spyOn(HTMLMediaElement.prototype, 'textTracks', 'get').mockReturnValue(
      list as unknown as globalThis.TextTrackList
    );
    // jsdom has no layout: a 170px-tall card whose bar is 80px, 8px of it the
    // scrim's transparent top.
    let videoHeight = 170;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const height =
          this.tagName === 'VIDEO'
            ? videoHeight
            : this.getAttribute('data-slot') === 'media-controls-bar'
              ? 80
              : 0;
        return { height } as globalThis.DOMRect;
      }
    );
    const { container } = renderOverlay();
    const bar = container.querySelector<HTMLElement>(
      '[data-slot="media-controls-bar"]'
    )!;
    bar.style.paddingTop = '8px';
    act(() => onCueChange?.({ target: track } as unknown as Event));
    // A line is 5% of 170px (8.5px): 72px of controls take 9 lines, so the cue
    // sits on the 10th from the bottom. A fixed -4 would be under the bar.
    expect(cues.map((cue) => cue.line)).toEqual([-10, 2]);
    // The player grows (full screen): the lifted cue moves, the placed one stays.
    videoHeight = 340;
    act(() => onCueChange?.({ target: track } as unknown as Event));
    expect(cues.map((cue) => cue.line)).toEqual([-6, 2]);
  });

  /**
   * A caption track whose cues the test sets, and a layout (jsdom has none)
   * of a video `size.video` tall under a bar `size.bar` tall.
   */
  function captionsWithLayout(cues: { line: number | string }[]) {
    let onCueChange: ((event: Event) => void) | undefined;
    const track = {
      kind: 'captions',
      mode: 'showing',
      cues,
      activeCues: [] as unknown[],
      removeCue: vi.fn(),
      addCue: vi.fn(),
      addEventListener: (name: string, fn: (event: Event) => void) => {
        if (name === 'cuechange') onCueChange = fn;
      },
      removeEventListener: () => {},
    };
    vi.spyOn(HTMLMediaElement.prototype, 'textTracks', 'get').mockReturnValue(
      Object.assign([track], {
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as globalThis.TextTrackList
    );
    const size = { video: 200, bar: 40 };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const height =
          this.tagName === 'VIDEO'
            ? size.video
            : this.getAttribute('data-slot') === 'media-controls-bar'
              ? size.bar
              : 0;
        return { height } as globalThis.DOMRect;
      }
    );
    const cueChange = () =>
      act(() => onCueChange?.({ target: track } as unknown as Event));
    return { track, size, cueChange };
  }

  it('gives lifted captions back when the controls go, and lifts them again when they return', () => {
    const cues: { line: number | string }[] = [
      { line: 'auto' },
      { line: 'auto' },
    ];
    const { size, cueChange } = captionsWithLayout(cues);
    const player = (controls: boolean) => (
      <MediaPlayer src="clip.mp4" controlsStyle="overlay" controls={controls} />
    );
    const { rerender } = render(player(true));
    // A line is 10px: 40px of bar takes 4 lines, so cues sit on the 5th.
    cueChange();
    expect(cues.map((cue) => cue.line)).toEqual([-5, -5]);
    // The host places the second cue itself.
    cues[1].line = 3;
    rerender(player(false));
    // No bar to clear: the lifted cue goes back to the default line, and the
    // host's stays where the host put it.
    expect(cues.map((cue) => cue.line)).toEqual(['auto', 3]);
    rerender(player(true));
    size.video = 400;
    cueChange();
    expect(cues.map((cue) => cue.line)).toEqual([-3, 3]);
  });

  it('moves a caption on screen when the player changes size, even paused', () => {
    // The test resizes the player: jsdom has no layout to observe.
    const resized: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized.push(callback);
        }
        observe() {}
        disconnect() {}
      }
    );
    const cues: { line: number | string }[] = [{ line: 'auto' }];
    const { track, size, cueChange } = captionsWithLayout(cues);
    render(<MediaPlayer src="clip.mp4" controlsStyle="overlay" />);
    track.activeCues = [cues[0]];
    cueChange();
    expect(cues[0].line).toBe(-5);
    track.removeCue.mockClear();
    // The phone turns: the video is twice as tall, the bar isn't, and no
    // other cue comes along to move this one.
    size.video = 400;
    act(() => resized.forEach((callback) => callback()));
    expect(cues[0].line).toBe(-3);
    expect(track.removeCue).toHaveBeenCalledWith(cues[0]);
  });

  it('cycles the speeds a host chooses', () => {
    const { container } = render(
      <MediaPlayer
        src="clip.mp4"
        controlsStyle="overlay"
        playbackRates={[0.5, 1]}
        aria-label="Clip"
      />
    );
    const video = container.querySelector('video') as HTMLVideoElement;
    const speed = () =>
      screen.getByRole('button', { name: /^Playback speed / });
    expect(speed()).toHaveAccessibleName('Playback speed 1×');
    fireEvent.click(speed());
    expect(video.playbackRate).toBe(0.5);
    fireEvent.click(speed());
    expect(video.playbackRate).toBe(1);
  });

  it('localizes every label', () => {
    render(
      <MediaPlayer
        src="clip.mp4"
        controlsStyle="overlay"
        labels={{ play: 'Lecture', mute: 'Couper le son', seek: 'Position' }}
      />
    );
    expect(screen.getByRole('button', { name: 'Lecture' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Couper le son' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('slider', { name: 'Position' })
    ).toBeInTheDocument();
  });

  it('formats the time through its label, for word order and separators', () => {
    const { container } = render(
      <MediaPlayer
        src="clip.mp4"
        controlsStyle="overlay"
        labels={{ time: (current, duration) => `${current} de ${duration}` }}
      />
    );
    loadMetadata(container.querySelector('video')!, 83);
    expect(screen.getByText('0:00 de 1:23')).toBeInTheDocument();
  });

  it('is a dark surface in every theme', () => {
    const { container } = renderOverlay();
    expect(
      container.querySelector('[data-slot="media-player-box"]')
    ).toHaveAttribute('data-theme', 'dark');
  });
});

describe('MediaControls', () => {
  function Standalone(props: React.ComponentProps<'div'>) {
    const transport = useMediaTransport();
    return (
      <div className="relative">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video ref={transport.setMediaElement} src="clip.mp4" />
        <MediaControls
          transport={transport}
          ref={props.ref}
          data-testid="controls"
          className="custom"
        />
      </div>
    );
  }

  it('forwards its ref, className and other props to its root', () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<Standalone ref={ref} />);
    const root = screen.getByTestId('controls');
    expect(ref.current).toBe(root);
    expect(root).toHaveClass('custom');
    expect(root).toHaveAttribute('data-slot', 'media-controls');
  });
});
