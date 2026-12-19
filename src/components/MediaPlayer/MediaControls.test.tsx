import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMediaTransport } from '../../hooks/useMediaTransport';
import { MediaControls } from './MediaControls';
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

function setupScrub() {
  const { video } = renderOverlay();
  loadMetadata(video, 8);
  const track = screen.getByRole('slider', { name: 'Seek' });
  // jsdom has no pointer capture or layout. Give each pixel 20 ms of video.
  track.setPointerCapture = vi.fn();
  track.hasPointerCapture = () => true;
  track.releasePointerCapture = vi.fn();
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(
    new globalThis.DOMRect(0, 0, 400, 24)
  );
  const pointer = (type: string, clientX: number) =>
    fireEvent(track, new MouseEvent(type, { bubbles: true, clientX }));
  const seeking = vi.spyOn(video, 'seeking', 'get');
  const writes = vi.spyOn(video, 'currentTime', 'set');
  return { video, track, pointer, seeking, writes };
}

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

  it('keeps the thumb and time on the latest target while a frame decodes', () => {
    const { video, track, pointer, seeking, writes } = setupScrub();
    pointer('pointerdown', 50);
    expect(writes).toHaveBeenLastCalledWith(1);
    seeking.mockReturnValue(true);
    pointer('pointermove', 370);
    pointer('pointermove', 253);
    fireEvent.timeUpdate(video);
    expect(writes).toHaveBeenCalledTimes(1);
    expect(track).toHaveAttribute('aria-valuenow', '5060');
    expect(screen.getByText('0:05 / 0:08')).toBeInTheDocument();

    seeking.mockReturnValue(false);
    fireEvent.seeked(video);
    expect(writes).toHaveBeenLastCalledWith(5.06);
    pointer('pointermove', 253);
    pointer('pointerup', 253);
    expect(writes).toHaveBeenCalledTimes(2);
    expect(video.paused).toBe(true);
  });

  it('commits a release immediately and never replays a queued preview', () => {
    const { video, track, pointer, seeking, writes } = setupScrub();
    act(() => void video.play());
    pointer('pointerdown', 100);
    seeking.mockReturnValue(true);
    pointer('pointermove', 305);
    pointer('pointermove', 0);
    expect(video.currentTime).toBe(2);
    pointer('pointerup', 0);
    expect(video.currentTime).toBe(0);
    fireEvent.lostPointerCapture(track);
    fireEvent.keyDown(track, { key: 'ArrowRight' });
    expect(video.currentTime).toBe(0.16);
    seeking.mockReturnValue(false);
    fireEvent.seeked(video);
    expect(writes.mock.calls).toEqual([[2], [0], [0.16]]);
    expect(video.paused).toBe(false);
  });

  it('discards an unfinished drag when the video source is emptied', () => {
    const { video, track, pointer, seeking, writes } = setupScrub();
    pointer('pointerdown', 100);
    seeking.mockReturnValue(true);
    pointer('pointermove', 300);
    fireEvent.emptied(video);
    seeking.mockReturnValue(false);
    fireEvent.seeked(video);
    expect(writes).toHaveBeenCalledTimes(1);
    expect(track).toHaveAttribute('aria-valuenow', '2000');
  });

  it('returns to the held position if playback advances before release', () => {
    const { video, pointer } = setupScrub();
    act(() => void video.play());
    pointer('pointerdown', 100);
    video.currentTime = 3;
    fireEvent.timeUpdate(video);
    pointer('pointerup', 100);
    expect(video.currentTime).toBe(2);
    expect(video.paused).toBe(false);
  });

  it('keeps a reversal even when both moves occur before the next render', () => {
    const { video, pointer, seeking } = setupScrub();
    pointer('pointerdown', 100);
    seeking.mockReturnValue(true);
    act(() => {
      pointer('pointermove', 300);
      pointer('pointermove', 100);
    });
    pointer('pointerup', 100);
    expect(video.currentTime).toBe(2);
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
