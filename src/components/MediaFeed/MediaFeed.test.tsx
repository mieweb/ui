import * as React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaFeed, type MediaFeedMedia, type MediaFeedProps } from './index';

interface Update {
  id: string;
  title: string;
  media: MediaFeedMedia;
}

const updates: Update[] = [
  {
    id: 'first',
    title: 'First update',
    media: { kind: 'video', src: 'first.mp4' },
  },
  {
    id: 'second',
    title: 'Second update',
    media: { kind: 'video', src: 'second.mp4' },
  },
  {
    id: 'third',
    title: 'Third update',
    media: { kind: 'video', src: 'third.mp4' },
  },
];

const accessors = {
  getId: (item: Update) => item.id,
  getMedia: (item: Update) => item.media,
  getTitle: (item: Update) => item.title,
};

const observers: IntersectionObserverMock[] = [];

/** The test controls visibility instead of relying on jsdom's absent layout. */
class IntersectionObserverMock implements IntersectionObserver {
  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[];
  readonly targets: Element[] = [];

  constructor(
    readonly callback: globalThis.IntersectionObserverCallback,
    options: globalThis.IntersectionObserverInit = {}
  ) {
    this.root = options.root ?? null;
    this.rootMargin = options.rootMargin ?? '0px';
    this.thresholds = Array.isArray(options.threshold)
      ? options.threshold
      : [options.threshold ?? 0];
    observers.push(this);
  }

  observe(target: Element) {
    if (!this.targets.includes(target)) this.targets.push(target);
  }
  unobserve(target: Element) {
    const index = this.targets.indexOf(target);
    if (index !== -1) this.targets.splice(index, 1);
  }
  disconnect() {
    this.targets.length = 0;
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

function feedVisibility(visible: boolean) {
  const viewportObserver = observers.find(
    (candidate) => candidate.root === null && candidate.targets.length === 1
  );
  if (viewportObserver) {
    const target = viewportObserver.targets[0];
    act(() =>
      viewportObserver.callback(
        [
          {
            target,
            isIntersecting: visible,
            intersectionRatio: visible ? 1 : 0,
            boundingClientRect: target.getBoundingClientRect(),
            intersectionRect: target.getBoundingClientRect(),
            rootBounds: null,
            time: 0,
          },
        ],
        viewportObserver
      )
    );
  }
}

function visibility(ratios: number[]) {
  feedVisibility(true);
  const observer = [...observers]
    .reverse()
    .find((candidate) => candidate.targets.length === ratios.length);
  expect(observer, 'the feed observes each item').toBeDefined();
  const entries = observer!.targets.map((target, index) => ({
    target,
    isIntersecting: ratios[index] > 0,
    intersectionRatio: ratios[index],
    boundingClientRect: target.getBoundingClientRect(),
    intersectionRect: target.getBoundingClientRect(),
    rootBounds: null,
    time: 0,
  }));
  act(() => observer!.callback(entries, observer!));
}

function provider(
  _media: MediaFeedMedia,
  context: Parameters<NonNullable<MediaFeedProps<Update>['renderMedia']>>[1]
) {
  return (
    <div role="img" aria-label={`${context.item.title} player`}>
      {context.active ? 'Playing' : 'Stopped'} {context.item.title}
    </div>
  );
}

function renderFeed(props: Partial<MediaFeedProps<Update>> = {}) {
  return render(<MediaFeed items={updates} {...accessors} {...props} />);
}

function preferReducedMotion() {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

let pageVisible: boolean;
let play: ReturnType<typeof vi.spyOn>;
let pause: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  observers.length = 0;
  pageVisible = true;
  vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() =>
    pageVisible ? 'visible' : 'hidden'
  );
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => !pageVisible);
  play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(function (this: HTMLMediaElement) {
      Object.defineProperty(this, 'paused', {
        configurable: true,
        value: false,
      });
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
  pause = vi
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(function (this: HTMLMediaElement) {
      if (!this.paused) {
        Object.defineProperty(this, 'paused', {
          configurable: true,
          value: true,
        });
        this.dispatchEvent(new Event('pause'));
      }
    });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});

afterEach(() => {
  // Keep browser mocks installed while unmount effects stop their players.
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('MediaFeed', () => {
  it('moves the only playing native clip to the most visible item', async () => {
    const { container } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const clips = [...container.querySelectorAll('video')];
    await waitFor(() => expect(clips[0].paused).toBe(false));
    expect(clips.filter((clip) => !clip.paused)).toEqual([clips[0]]);

    visibility([0.1, 0.9, 0]);
    await waitFor(() => expect(clips[1].paused).toBe(false));
    expect(clips.filter((clip) => !clip.paused)).toEqual([clips[1]]);
    expect(pause).toHaveBeenCalled();
  });

  it('keeps uncontrolled selection attached to identity when records reorder', () => {
    const onActiveItemChange = vi.fn();
    const { rerender } = renderFeed({
      defaultActiveItemId: 'second',
      onActiveItemChange,
      renderMedia: provider,
    });
    visibility([0, 0.9, 0]);
    expect(
      screen.getByRole('article', { name: 'Second update' })
    ).toHaveAttribute('data-active', 'true');
    rerender(
      <MediaFeed
        items={[updates[2], updates[1], updates[0]]}
        {...accessors}
        defaultActiveItemId="second"
        onActiveItemChange={onActiveItemChange}
        renderMedia={provider}
      />
    );
    expect(
      screen.getByRole('article', { name: 'Second update' })
    ).toHaveAttribute('data-active', 'true');
    expect(onActiveItemChange).not.toHaveBeenCalled();
  });

  it('reports controlled selection requests and waits for the host update', () => {
    const onActiveItemChange = vi.fn();
    const { rerender } = renderFeed({
      activeItemId: 'first',
      onActiveItemChange,
      renderMedia: provider,
    });
    visibility([0.1, 0.9, 0]);
    expect(onActiveItemChange).toHaveBeenLastCalledWith(updates[1]);
    expect(
      screen.getByRole('article', { name: 'First update' })
    ).toHaveAttribute('tabindex', '0');
    expect(
      screen.getByRole('article', { name: 'Second update' })
    ).toHaveAttribute('tabindex', '-1');
    rerender(
      <MediaFeed
        items={updates}
        {...accessors}
        activeItemId="second"
        onActiveItemChange={onActiveItemChange}
        renderMedia={provider}
      />
    );
    expect(
      screen.getByRole('article', { name: 'Second update' })
    ).toHaveAttribute('data-active', 'true');
  });

  it('scopes arrow navigation to the feed and preserves embedded controls', () => {
    const onActiveItemChange = vi.fn();
    render(
      <>
        <button>Outside action</button>
        <MediaFeed
          items={updates}
          {...accessors}
          renderMedia={provider}
          onActiveItemChange={onActiveItemChange}
          renderActions={(item) => (
            <>
              <input aria-label={`${item.title} reply`} />
              <button>React to {item.title}</button>
            </>
          )}
        />
      </>
    );

    const outside = screen.getByRole('button', { name: 'Outside action' });
    outside.focus();
    fireEvent.keyDown(outside, { key: 'ArrowDown' });
    const input = screen.getByRole('textbox', { name: 'First update reply' });
    input.focus();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const action = screen.getByRole('button', {
      name: 'React to First update',
    });
    action.focus();
    fireEvent.keyDown(action, { key: 'ArrowDown' });
    expect(onActiveItemChange).not.toHaveBeenCalled();

    const feed = screen.getByRole('feed');
    feed.focus();
    fireEvent.keyDown(feed, { key: 'ArrowDown' });
    expect(onActiveItemChange).toHaveBeenLastCalledWith(updates[1]);
    expect(
      screen.getByRole('article', { name: 'Second update' })
    ).toHaveAttribute('tabindex', '0');
  });

  it('pauses native media when the document is hidden and resumes when visible', async () => {
    const { container } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const clips = [...container.querySelectorAll('video')];
    await waitFor(() => expect(clips[0].paused).toBe(false));

    pageVisible = false;
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(clips.every((clip) => clip.paused)).toBe(true));
    pageVisible = true;
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(clips[0].paused).toBe(false));
    expect(clips.filter((clip) => !clip.paused)).toEqual([clips[0]]);
  });

  it('pauses the current clip when the entire host feed leaves the page viewport', async () => {
    const { container } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const clips = [...container.querySelectorAll('video')];
    await waitFor(() => expect(clips[0].paused).toBe(false));
    feedVisibility(false);
    await waitFor(() => expect(clips.every((clip) => clip.paused)).toBe(true));
    feedVisibility(true);
    await waitFor(() => expect(clips[0].paused).toBe(false));
  });

  it('leaves an autoplayed clip to autoPlay when the viewer comes back to it', async () => {
    const { container, rerender } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const clip = container.querySelector('video') as HTMLVideoElement;
    await waitFor(() => expect(clip.paused).toBe(false));
    rerender(<MediaFeed items={updates} {...accessors} autoPlay={false} />);
    feedVisibility(false);
    await waitFor(() => expect(clip.paused).toBe(true));
    feedVisibility(true);
    await act(async () => {});
    expect(clip.paused).toBe(true);
  });

  it('counts a Play from the bar after a called-off autoplay as the viewer’s', async () => {
    let reject = (_error: Error) => {};
    play.mockImplementationOnce(
      () => new Promise<void>((_resolve, fail) => (reject = fail))
    );
    const { container, rerender } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const clip = container.querySelector('video') as HTMLVideoElement;
    // Autoplay is turned off while its start is still pending, which then
    // fails.
    rerender(<MediaFeed items={updates} {...accessors} autoPlay={false} />);
    await act(async () => {
      reject(new globalThis.DOMException('Interrupted', 'AbortError'));
    });
    // The viewer presses Play on the player's own bar.
    act(() => void clip.play());
    expect(clip.paused).toBe(false);
    feedVisibility(false);
    await waitFor(() => expect(clip.paused).toBe(true));
    feedVisibility(true);
    await waitFor(() => expect(clip.paused).toBe(false));
  });

  it('prepares the host presentation on manual video play once and releases it on Back', async () => {
    let fullscreen: Element | null = null;
    const target = document.documentElement;
    const request = vi.fn(async () => {
      fullscreen = target;
    });
    const exit = vi.fn(async () => {
      fullscreen = null;
    });
    Object.defineProperty(target, 'requestFullscreen', {
      configurable: true,
      value: request,
    });
    Object.defineProperties(document, {
      fullscreenEnabled: { configurable: true, value: true },
      fullscreenElement: { configurable: true, get: () => fullscreen },
      exitFullscreen: { configurable: true, value: exit },
    });
    try {
      const { container, unmount } = renderFeed({
        layout: 'overlay',
        getPlaybackFullscreenTarget: () => target,
      });
      visibility([0.9, 0.1, 0]);
      const video = container.querySelector('video')!;
      await waitFor(() => expect(video.paused).toBe(false));
      expect(request).not.toHaveBeenCalled(); // scroll/autoplay
      request.mockRejectedValueOnce(new Error('User activation expired'));
      act(() => video.pause());
      await act(() => video.play());
      expect(fullscreen).toBeNull();
      act(() => video.pause());
      await act(() => video.play());
      expect(fullscreen).toBe(target);
      expect(request).toHaveBeenCalledTimes(2);

      // The user can exit and keep watching inline.
      await exit();
      act(() => video.pause());
      await act(() => video.play());
      expect(request).toHaveBeenCalledTimes(2);
      unmount();
      expect(exit).toHaveBeenCalledOnce();

      observers.length = 0;
      const next = renderFeed({
        autoPlay: false,
        layout: 'overlay',
        getPlaybackFullscreenTarget: () => target,
        playbackRequest: { itemId: 'first', requestId: 'card tap' },
      });
      visibility([0.9, 0.1, 0]);
      await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
      next.unmount();
      expect(exit).toHaveBeenCalledTimes(2);
    } finally {
      Reflect.deleteProperty(target, 'requestFullscreen');
      Reflect.deleteProperty(document, 'fullscreenEnabled');
      Reflect.deleteProperty(document, 'fullscreenElement');
      Reflect.deleteProperty(document, 'exitFullscreen');
    }
  });

  it.each([
    { native: false, floats: true },
    { native: false, floats: false },
    { native: true, floats: true },
    { native: true, floats: false },
  ])(
    'allows iOS fullscreen to hand off or decline automatic PiP (native: $native, floats: $floats)',
    async ({ native, floats }) => {
      vi.useFakeTimers();
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: native ? null : document.documentElement,
      });
      try {
        const { container } = renderFeed({
          layout: 'overlay',
          getPlaybackFullscreenTarget: () => document.documentElement,
        });
        visibility([0.9, 0.1, 0]);
        const video = container.querySelector('video')!;
        Object.defineProperty(video, 'webkitPresentationMode', {
          configurable: true,
          value: native ? 'fullscreen' : 'inline',
        });
        expect(video.paused).toBe(false);
        pageVisible = false;
        fireEvent(document, new Event('visibilitychange'));
        expect(video.paused).toBe(false);
        if (floats) {
          Object.defineProperty(video, 'webkitPresentationMode', {
            value: 'picture-in-picture',
          });
          fireEvent(video, new Event('webkitpresentationmodechanged'));
        }
        await act(() => vi.advanceTimersByTimeAsync(2000));
        expect(video.paused).toBe(!floats);
      } finally {
        Reflect.deleteProperty(document, 'fullscreenElement');
        vi.useRealTimers();
      }
    }
  );

  it("leaves a full screen the host page entered, not the clip's player", () => {
    const exit = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      value: document.documentElement,
    });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exit,
    });
    try {
      renderFeed();
      visibility([0.9, 0.1, 0]);
      visibility([0.1, 0.9, 0]);
      expect(exit).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: null,
      });
      delete (document as { exitFullscreen?: unknown }).exitFullscreen;
    }
  });

  it("leaves the clip's own full screen when its item stops being active", () => {
    const exit = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exit,
    });
    try {
      renderFeed({ layout: 'overlay' });
      visibility([0.9, 0.1, 0]);
      const box = screen
        .getByRole('article', { name: 'First update' })
        .querySelector('[data-slot="media-player-box"]');
      expect(box).not.toBeNull();
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: box,
      });
      visibility([0.1, 0.9, 0]);
      expect(exit).toHaveBeenCalledOnce();
    } finally {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: null,
      });
      delete (document as { exitFullscreen?: unknown }).exitFullscreen;
    }
  });

  it("hands focus from an overlay item's ▶ to its player's Play when focus makes it active", () => {
    renderFeed({ layout: 'overlay', autoPlay: false });
    visibility([0.9, 0.1, 0]);
    const second = screen.getByRole('article', { name: 'Second update' });
    const badge = within(second).getByRole('button', { name: 'Play' });
    expect(second.querySelector('[data-slot="media-controls-bar"]')).toBeNull();
    // Shift+Tab or Tab lands on its ▶; the feed scrolls to it, and it's active.
    act(() => badge.focus());
    visibility([0.1, 0.9, 0]);
    expect(badge).not.toBeInTheDocument();
    const bar = second.querySelector('[data-slot="media-controls-bar"]');
    expect(bar).not.toBeNull();
    expect(bar!.contains(document.activeElement)).toBe(true);
  });

  it('pauses the inline player for fullscreen and restores trigger focus on Escape', async () => {
    const { container } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const inline = container.querySelector('video') as HTMLVideoElement;
    await waitFor(() => expect(inline.paused).toBe(false));
    const trigger = within(
      screen.getByRole('article', { name: 'First update' })
    ).getByRole('button', { name: 'Open fullscreen' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    const fullscreen = dialog.querySelector('video') as HTMLVideoElement;
    await waitFor(() => expect(fullscreen.paused).toBe(false));
    expect(inline.paused).toBe(true);
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(trigger).toHaveFocus();
    await waitFor(() => expect(inline.paused).toBe(false));
  });

  it('passes provider renderers one active item and suspends all inline renderers for fullscreen', () => {
    renderFeed({ renderMedia: provider });
    visibility([0.1, 0.9, 0]);
    const inlineFeed = screen.getByRole('feed');
    expect(
      screen.getByRole('img', { name: 'First update player' })
    ).toHaveTextContent('Stopped');
    expect(
      screen.getByRole('img', { name: 'Second update player' })
    ).toHaveTextContent('Playing');
    expect(
      screen.getByRole('img', { name: 'Third update player' })
    ).toHaveTextContent('Stopped');

    fireEvent.click(
      within(screen.getByRole('article', { name: 'Second update' })).getByRole(
        'button',
        { name: 'Open fullscreen' }
      )
    );
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByRole('img', { name: 'Second update player' })
    ).toHaveTextContent('Playing');
    expect(
      within(inlineFeed)
        .getAllByRole('img')
        .every((player) => player.textContent?.startsWith('Stopped'))
    ).toBe(true);
  });

  it('continues native playback from the shared position across fullscreen and back', async () => {
    const { container } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const inline = container.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(inline, 'readyState', {
      configurable: true,
      value: 1,
    });
    fireEvent.loadedMetadata(inline);
    inline.currentTime = 6;
    fireEvent.timeUpdate(inline);
    fireEvent.click(
      within(screen.getByRole('article', { name: 'First update' })).getByRole(
        'button',
        { name: 'Open fullscreen' }
      )
    );
    const fullscreen = screen
      .getByRole('dialog')
      .querySelector('video') as HTMLVideoElement;
    Object.defineProperty(fullscreen, 'readyState', {
      configurable: true,
      value: 1,
    });
    fireEvent.loadedMetadata(fullscreen);
    expect(fullscreen.currentTime).toBe(6);
    fullscreen.currentTime = 12;
    fireEvent.timeUpdate(fullscreen);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(inline.currentTime).toBe(12);
  });

  it('reopens a fresh feed on its saved seek and ignores inactive copies', () => {
    let saved = 12000;
    const save = vi.fn((_item: Update, ms: number) => {
      saved = ms;
    });
    const props = {
      autoPlay: false,
      getInitialPlaybackTimeMs: () => saved,
      onPlaybackPositionChange: save,
    };
    let view = renderFeed(props);
    visibility([1, 0, 0]);
    const [video, inactive] = view.container.querySelectorAll('video');
    Object.defineProperty(video, 'readyState', {
      configurable: true,
      value: 1,
    });
    fireEvent.loadedMetadata(video);
    expect(video.currentTime).toBe(12);
    video.currentTime = 2.125;
    fireEvent.seeked(video);
    expect(save).toHaveBeenLastCalledWith(updates[0], 2125);
    inactive.currentTime = 99;
    fireEvent.timeUpdate(inactive);
    expect(saved).toBe(2125);
    // Leaving during a second seek can precede the browser's seeked event.
    video.currentTime = 8.75;
    window.dispatchEvent(new Event('pagehide'));
    expect(saved).toBe(8750);
    view.unmount();
    observers.length = 0;
    view = renderFeed(props);
    visibility([1, 0, 0]);
    const reopened = view.container.querySelector('video')!;
    fireEvent.loadedMetadata(reopened);
    expect(reopened.currentTime).toBe(8.75);
    Object.defineProperty(reopened, 'ended', {
      configurable: true,
      value: true,
    });
    fireEvent.ended(reopened);
    expect(save).toHaveBeenLastCalledWith(updates[0], 0);
  });

  it('restores the viewer’s pause when the page returns or the feed reopens, and accepts a new Play', async () => {
    let intent: 'play' | 'pause' | null = null;
    const save = vi.fn((_item: Update, next: typeof intent) => {
      intent = next;
    });
    const props = {
      getInitialPlaybackIntent: () => intent,
      onPlaybackIntentChange: save,
    };
    let view = renderFeed(props);
    visibility([1, 0, 0]);
    let video = view.container.querySelector('video')!;
    await waitFor(() => expect(video.paused).toBe(false));
    expect(save).not.toHaveBeenCalled(); // The feed started it automatically.
    act(() => video.pause());
    expect(intent).toBe('pause');
    act(() => {
      pageVisible = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => {
      pageVisible = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(video.paused).toBe(true);
    view.unmount();
    observers.length = 0;
    view = renderFeed(props);
    visibility([1, 0, 0]);
    video = view.container.querySelector('video')!;
    expect(video.paused).toBe(true);
    act(() => void video.play());
    expect(intent).toBe('play');
    act(() => {
      pageVisible = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(video.paused).toBe(true);
    expect(intent).toBe('play');
    act(() => {
      pageVisible = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(video.paused).toBe(false));
    expect(save.mock.calls.map(([, state]) => state)).toEqual([
      'pause',
      'play',
    ]);
  });

  it('keeps an active Play uninterrupted when a viewer lookup returns an older pause', () => {
    let saved: 'pause' | undefined;
    const save = vi.fn();
    const props = {
      items: updates,
      ...accessors,
      getInitialPlaybackIntent: () => saved,
      onPlaybackIntentChange: save,
    };
    const view = render(<MediaFeed {...props} />);
    visibility([1, 0, 0]);
    const video = view.container.querySelector('video')!;
    act(() => void video.play());
    const pauseEvent = vi.fn();
    video.addEventListener('pause', pauseEvent);
    play.mockClear();
    save.mockClear();
    saved = 'pause';
    view.rerender(<MediaFeed {...props} />);
    expect(pauseEvent).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
    expect(video.paused).toBe(false);
    expect(save).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith(updates[0], 'play');
  });

  it.each([
    ['play', false, true],
    ['pause', true, false],
    [null, true, true],
    [null, false, false],
  ] as const)(
    'applies late intent %s with autoplay %s to an untouched player',
    (stored, autoPlay, shouldStart) => {
      let initial: 'play' | 'pause' | null | undefined;
      const props = {
        items: updates,
        ...accessors,
        autoPlay,
        getInitialPlaybackIntent: () => initial,
      };
      const view = render(<MediaFeed {...props} />);
      visibility([1, 0, 0]);
      expect(play).not.toHaveBeenCalled();
      initial = stored;
      view.rerender(<MediaFeed {...props} />);
      expect(view.container.querySelector('video')!.paused).toBe(!shouldStart);
      expect(play).toHaveBeenCalledTimes(shouldStart ? 1 : 0);
    }
  );

  it('waits for initial intent, isolates a replaced source, and honors native PiP controls when hidden', () => {
    let initial: 'play' | 'pause' | null | undefined;
    const save = vi.fn();
    const props = {
      items: updates,
      ...accessors,
      getInitialPlaybackIntent: () => initial,
      onPlaybackIntentChange: save,
    };
    const view = render(<MediaFeed {...props} />);
    visibility([1, 0, 0]);
    const video = view.container.querySelector('video')!;
    expect(play).not.toHaveBeenCalled();
    initial = 'pause';
    view.rerender(<MediaFeed {...props} />);
    expect(video.paused).toBe(true);
    // A fresh explicit gesture overrides the saved pause.
    act(() => void video.play());
    (
      video as HTMLVideoElement & { webkitPresentationMode: string }
    ).webkitPresentationMode = 'picture-in-picture';
    act(() => {
      pageVisible = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => video.pause());
    expect(save).toHaveBeenLastCalledWith(updates[0], 'pause');
    act(() => {
      pageVisible = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(video.paused).toBe(true);
    initial = null;
    view.rerender(
      <MediaFeed
        {...props}
        getMedia={(item) => ({ ...accessors.getMedia(item), src: 'new.mp4' })}
      />
    );
    const next = view.container.querySelector('video')!;
    expect(next).not.toBe(video);
    expect(next.paused).toBe(false);
  });

  it('accepts a late saved position before watching, and keeps a viewer’s own seek', () => {
    let saved: number | undefined;
    const getInitialPlaybackTimeMs = () => saved;
    const props = {
      items: updates,
      ...accessors,
      getInitialPlaybackTimeMs,
      autoPlay: false,
    };
    const view = render(<MediaFeed {...props} />);
    visibility([1, 0, 0]);
    const videos = view.container.querySelectorAll('video');
    for (const video of videos)
      Object.defineProperty(video, 'readyState', {
        configurable: true,
        value: 1,
      });
    fireEvent.loadedMetadata(videos[0]);
    videos[0].currentTime = 3;
    fireEvent.seeked(videos[0]);
    visibility([0, 1, 0]);
    saved = 12500;
    view.rerender(<MediaFeed {...props} />);
    expect(videos[1].currentTime).toBe(12.5);
    visibility([1, 0, 0]);
    expect(videos[0].currentTime).toBe(3);
  });

  it('shows localized empty, loading, and retry states without mounting players', async () => {
    const onRetry = vi.fn().mockResolvedValue(undefined);
    const props = {
      labels: {
        empty: 'No updates',
        loading: 'Fetching updates',
        retry: 'Reconnect',
      },
      onRetry,
    };
    const { container, rerender } = renderFeed({ ...props, items: [] });
    expect(screen.getByText('No updates')).toBeInTheDocument();
    expect(container.querySelector('video')).toBeNull();
    rerender(<MediaFeed items={updates} {...accessors} {...props} loading />);
    expect(screen.getByText('Fetching updates')).toBeInTheDocument();
    expect(container.querySelector('video')).toBeNull();
    rerender(
      <MediaFeed items={updates} {...accessors} {...props} error="Offline" />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Offline');
    expect(container.querySelector('video')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    await waitFor(() => expect(onRetry).toHaveBeenCalledOnce());
  });

  it('offers Show more when the title or caption is cut off, and shows them in full', () => {
    // jsdom has no layout: say the long caption and the long title overflow.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(
      function (this: HTMLElement) {
        return this.textContent?.startsWith('A long') ? 80 : 20;
      }
    );
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(32);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(
      function (this: HTMLElement) {
        return this.textContent === 'Third update' ? 400 : 100;
      }
    );
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
    renderFeed({
      layout: 'overlay',
      getCaption: (item) =>
        item.id === 'first' ? (
          <>
            A long message with <a href="https://example.com">a link</a>
          </>
        ) : (
          'Short'
        ),
    });
    const first = screen.getByRole('article', { name: 'First update' });
    const more = within(first).getByRole('button', { name: 'Show more' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(first.querySelector('[data-slot="caption"]')).toHaveClass(
      'line-clamp-2'
    );
    fireEvent.click(more);
    expect(
      within(first).getByRole('button', { name: 'Show less' })
    ).toHaveAttribute('aria-expanded', 'true');
    expect(first.querySelector('[data-slot="caption"]')).not.toHaveClass(
      'line-clamp-2'
    );
    // Links in a host caption still work.
    expect(within(first).getByRole('link', { name: 'a link' })).toBeVisible();
    // A short caption with a title that fits needs no toggle.
    const second = screen.getByRole('article', { name: 'Second update' });
    expect(
      within(second).queryByRole('button', { name: 'Show more' })
    ).toBeNull();
    // A title cut off on its one line gets one too.
    const third = screen.getByRole('article', { name: 'Third update' });
    expect(
      within(third).getByRole('button', { name: 'Show more' })
    ).toBeInTheDocument();
  });

  it('leaves out a caption that is empty or repeats the title', () => {
    renderFeed({
      layout: 'overlay',
      getCaption: (item) =>
        item.id === 'first'
          ? 'First update'
          : item.id === 'second'
            ? ''
            : 'Said',
    });
    const caption = (name: string) =>
      screen
        .getByRole('article', { name })
        .querySelector('[data-slot="caption"]')?.textContent;
    expect(caption('First update')).toBeUndefined();
    expect(caption('Second update')).toBeUndefined();
    expect(caption('Third update')).toBe('Said');
  });

  it('keeps the stacked card layout by default', () => {
    const { container } = renderFeed();
    const root = container.querySelector('[data-component="media-feed"]');
    expect(root).not.toHaveAttribute('data-theme');
    const first = screen.getByRole('article', { name: 'First update' });
    expect(first.firstElementChild).toHaveAttribute('data-slot', 'media');
    expect(within(first).getByRole('button', { name: 'Play' })).toBeVisible();
    expect(container.querySelector('[data-slot="media-controls"]')).toBeNull();
  });

  it('lays the overlay out as a dark stage, details first for focus order', () => {
    const { container } = renderFeed({ layout: 'overlay' });
    const root = container.querySelector('[data-component="media-feed"]');
    expect(root).toHaveAttribute('data-theme', 'dark');
    const first = screen.getByRole('article', { name: 'First update' });
    expect(first.firstElementChild).toHaveAttribute('data-slot', 'details');
    // Host text takes its own direction, so English truncates at its end
    // in an RTL page, and the other way round.
    expect(first.querySelector('[data-slot="title"]')).toHaveAttribute(
      'dir',
      'auto'
    );
    expect(
      screen.getByRole('button', { name: 'Previous item' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next item' })).toBeEnabled();
  });

  it("sets the overlay details on the active player's bar, not over it", async () => {
    // jsdom has no layout: the player's bar is 48px tall.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const bar = this.getAttribute('data-slot') === 'media-controls-bar';
        return { height: bar ? 48 : 0 } as globalThis.DOMRect;
      }
    );
    renderFeed({
      layout: 'overlay',
      renderActions: () => <button type="button">Share</button>,
    });
    const details = (name: string) =>
      screen
        .getByRole('article', { name })
        .querySelector<HTMLElement>('[data-slot="details"]')!;
    visibility([0.9, 0.1, 0]);
    await waitFor(() =>
      expect(details('First update').style.bottom).toBe('48px')
    );
    // An inactive item has no bar: its details sit at the very foot.
    expect(details('Second update').style.bottom).toBe('0px');
    visibility([0.1, 0.9, 0]);
    await waitFor(() =>
      expect(details('Second update').style.bottom).toBe('48px')
    );
    expect(details('First update').style.bottom).toBe('0px');
    // The host's actions sit in the details, beside the text.
    expect(
      within(
        details('First update').querySelector<HTMLElement>(
          '[data-slot="actions"]'
        )!
      ).getByRole('button', { name: 'Share' })
    ).toBeInTheDocument();
  });

  it('keeps opened details within the item above the bar, scrolling the text', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const bar = this.getAttribute('data-slot') === 'media-controls-bar';
        return { height: bar ? 48 : 0 } as globalThis.DOMRect;
      }
    );
    // A title too long for its line, so Show more is offered.
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
    renderFeed({ layout: 'overlay', getCaption: () => 'A long caption' });
    visibility([0.9, 0.1, 0]);
    const first = screen.getByRole('article', { name: 'First update' });
    const details = first.querySelector<HTMLElement>('[data-slot="details"]')!;
    await waitFor(() => expect(details.style.bottom).toBe('48px'));
    // Capped at the item's height above the bar, so it can't run off its top.
    expect(details.style.maxHeight).toBe('calc(100% - 48px)');
    const more = within(first).getByRole('button', { name: 'Show more' });
    const text = document.getElementById(more.getAttribute('aria-controls')!);
    expect(text).not.toHaveClass('overflow-y-auto');
    fireEvent.click(more);
    // jsdom can't lay it out: check that the text column, not the caption
    // alone, is what fills the cap and scrolls, and that it takes the
    // scroll gesture (the details layer lets taps through to the player).
    expect(text).toHaveClass(
      'self-stretch',
      'min-h-0',
      'overflow-y-auto',
      'pointer-events-auto'
    );
    expect(first.querySelector('[data-slot="caption"]')).not.toHaveClass(
      'overflow-y-auto'
    );
  });

  it('keeps the position counter in order in an RTL page', () => {
    renderFeed({ layout: 'overlay', dir: 'rtl' });
    // Isolated, so its numbers don't take the page's direction.
    expect(screen.getByText('1 / 3').tagName).toBe('BDI');
  });

  it('names an untitled overlay item for assistive tech only', () => {
    renderFeed({ layout: 'overlay', getTitle: () => '' });
    const first = screen.getByRole('article', { name: 'Media item 1 of 3' });
    expect(first.querySelector('[data-slot="title"]')).toBeNull();
  });

  it('leaves the full-screen viewer out of the overlay unless asked', () => {
    const { rerender } = renderFeed({ layout: 'overlay' });
    expect(
      screen.queryByRole('button', { name: 'Open fullscreen' })
    ).toBeNull();
    rerender(
      <MediaFeed
        items={updates}
        {...accessors}
        layout="overlay"
        allowFullscreen
      />
    );
    expect(
      screen.getAllByRole('button', { name: 'Open fullscreen' }).length
    ).toBeGreaterThan(0);
  });

  it('closes the viewer when the host turns allowFullscreen off', () => {
    const { rerender } = renderFeed();
    visibility([0.9, 0.1, 0]);
    fireEvent.click(
      within(screen.getByRole('article', { name: 'First update' })).getByRole(
        'button',
        { name: 'Open fullscreen' }
      )
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    rerender(
      <MediaFeed items={updates} {...accessors} allowFullscreen={false} />
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    // The inline feed is live again: its first clip is the active one.
    expect(
      screen.getByRole('article', { name: 'First update' })
    ).toHaveAttribute('data-active', 'true');
  });

  it('brings a floating clip back before opening the viewer', async () => {
    renderFeed();
    visibility([0.9, 0.1, 0]);
    const card = screen.getByRole('article', { name: 'First update' });
    const exit = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, 'pictureInPictureElement', {
      configurable: true,
      value: card.querySelector('video'),
    });
    Object.defineProperty(document, 'exitPictureInPicture', {
      configurable: true,
      value: exit,
    });
    try {
      fireEvent.click(
        within(card).getByRole('button', { name: 'Open fullscreen' })
      );
      expect(exit).toHaveBeenCalledOnce();
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
    } finally {
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: null,
      });
    }
  });

  it("brings back a clip floating in Safari's own picture in picture", async () => {
    renderFeed();
    visibility([0.9, 0.1, 0]);
    const card = screen.getByRole('article', { name: 'First update' });
    const video = card.querySelector('video') as HTMLVideoElement & {
      webkitPresentationMode?: string;
      webkitSetPresentationMode?: (mode: string) => void;
    };
    video.webkitPresentationMode = 'picture-in-picture';
    video.webkitSetPresentationMode = vi.fn((mode: string) => {
      video.webkitPresentationMode = mode;
      video.dispatchEvent(new Event('webkitpresentationmodechanged'));
    });
    fireEvent.click(
      within(card).getByRole('button', { name: 'Open fullscreen' })
    );
    expect(video.webkitSetPresentationMode).toHaveBeenCalledWith('inline');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('pauses a clip that stays floating, rather than play it beside the viewer', async () => {
    const { container } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const video = container.querySelector('video') as HTMLVideoElement & {
      webkitPresentationMode?: string;
      webkitSetPresentationMode?: (mode: string) => void;
    };
    await waitFor(() => expect(video.paused).toBe(false));
    // Safari is asked to bring it back, and never does or says so.
    video.webkitPresentationMode = 'picture-in-picture';
    video.webkitSetPresentationMode = vi.fn();
    vi.useFakeTimers();
    try {
      fireEvent.click(
        within(screen.getByRole('article', { name: 'First update' })).getByRole(
          'button',
          { name: 'Open fullscreen' }
        )
      );
      await act(() => vi.advanceTimersByTimeAsync(1000));
    } finally {
      vi.useRealTimers();
    }
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(video.paused).toBe(true);
  });

  it('can leave out the full-screen viewer', () => {
    renderFeed({ allowFullscreen: false });
    expect(
      screen.queryByRole('button', { name: 'Open fullscreen' })
    ).toBeNull();
  });

  it('remembers a pause made in the floating window', async () => {
    const { container } = renderFeed({ autoPlay: false });
    visibility([0.9, 0.1, 0]);
    const clips = [...container.querySelectorAll('video')];
    fireEvent.click(
      within(screen.getByRole('article', { name: 'First update' })).getByRole(
        'button',
        { name: 'Play' }
      )
    );
    await waitFor(() => expect(clips[0].paused).toBe(false));
    Object.defineProperty(document, 'pictureInPictureElement', {
      configurable: true,
      value: clips[0],
    });
    try {
      // Scroll on with it floating, then pause it from the floating window.
      visibility([0.1, 0.9, 0]);
      await waitFor(() =>
        expect(
          screen.getByRole('article', { name: 'Second update' })
        ).toHaveAttribute('data-active', 'true')
      );
      act(() => clips[0].pause());
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: null,
      });
      act(() => {
        clips[0].dispatchEvent(new Event('leavepictureinpicture'));
      });
      // Back to it: the viewer paused it, so it stays paused.
      visibility([0.9, 0.1, 0]);
      await waitFor(() =>
        expect(
          screen.getByRole('article', { name: 'First update' })
        ).toHaveAttribute('data-active', 'true')
      );
      expect(clips[0].paused).toBe(true);
    } finally {
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: null,
      });
    }
  });

  it('remembers a Play made in the floating window after a pause there', async () => {
    const { container } = renderFeed({ autoPlay: false });
    visibility([0.9, 0.1, 0]);
    const clips = [...container.querySelectorAll('video')];
    fireEvent.click(
      within(screen.getByRole('article', { name: 'First update' })).getByRole(
        'button',
        { name: 'Play' }
      )
    );
    await waitFor(() => expect(clips[0].paused).toBe(false));
    Object.defineProperty(document, 'pictureInPictureElement', {
      configurable: true,
      value: clips[0],
    });
    try {
      // Scroll on with it floating; pause it and play it again from there.
      visibility([0.1, 0.9, 0]);
      await waitFor(() =>
        expect(
          screen.getByRole('article', { name: 'Second update' })
        ).toHaveAttribute('data-active', 'true')
      );
      act(() => clips[0].pause());
      await act(() => clips[0].play());
      // Its window closes, which stops it in the feed (no controls there).
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: null,
      });
      act(() => {
        clips[0].dispatchEvent(new Event('leavepictureinpicture'));
      });
      expect(clips[0].paused).toBe(true);
      // Back to it: the viewer's last word was Play, so it plays on.
      visibility([0.9, 0.1, 0]);
      await waitFor(() => expect(clips[0].paused).toBe(false));
    } finally {
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: null,
      });
    }
  });

  it('lets a clip floating in picture in picture play on when the feed moves, and pauses it when it lands', async () => {
    const { container } = renderFeed();
    visibility([0.9, 0.1, 0]);
    const clips = [...container.querySelectorAll('video')];
    await waitFor(() => expect(clips[0].paused).toBe(false));
    Object.defineProperty(document, 'pictureInPictureElement', {
      configurable: true,
      value: clips[0],
    });
    try {
      // The viewer scrolls on: the next clip plays, and the floating one with it.
      visibility([0.1, 0.9, 0]);
      await waitFor(() => expect(clips[1].paused).toBe(false));
      expect(clips[0].paused).toBe(false);
      // Its window closed: it's back in the feed, not the active item, with no
      // controls of its own — so it stops.
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: null,
      });
      act(() => {
        clips[0].dispatchEvent(new Event('leavepictureinpicture'));
      });
      expect(clips[0].paused).toBe(true);
      expect(clips[1].paused).toBe(false);
    } finally {
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: null,
      });
    }
  });

  it('keeps a manual play control when autoplay is blocked', async () => {
    play.mockImplementation(() =>
      Promise.reject(
        new globalThis.DOMException('Gesture required', 'NotAllowedError')
      )
    );
    renderFeed({
      labels: { play: 'Start clip', blockedAutoplay: 'Tap to start' },
    });
    visibility([0.9, 0.1, 0]);
    await waitFor(() =>
      expect(screen.getByText('Tap to start')).toBeInTheDocument()
    );
    expect(
      within(screen.getByRole('article', { name: 'First update' })).getByRole(
        'button',
        { name: 'Start clip' }
      )
    ).toBeInTheDocument();
  });

  it('retries a failed native clip and resumes only that active item', async () => {
    const { container } = renderFeed({
      labels: { mediaError: 'Clip unavailable', retry: 'Reload clip' },
    });
    visibility([0.9, 0.1, 0]);
    const failedClip = container.querySelector('video') as HTMLVideoElement;
    await waitFor(() => expect(failedClip.paused).toBe(false));
    fireEvent.error(failedClip);
    expect(screen.getByRole('alert')).toHaveTextContent('Clip unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Reload clip' }));
    await waitFor(() => {
      const clips = [...container.querySelectorAll('video')];
      expect(clips).toHaveLength(3);
      expect(clips[0]).not.toBe(failedClip);
      expect(clips[0].paused).toBe(false);
      expect(clips.filter((clip) => !clip.paused)).toEqual([clips[0]]);
    });
  });

  it('suppresses automatic playback for reduced motion while keeping manual playback available', () => {
    preferReducedMotion();
    renderFeed();
    visibility([0.9, 0.1, 0]);
    expect(play).not.toHaveBeenCalled();
    const firstItem = screen.getByRole('article', { name: 'First update' });
    fireEvent.click(within(firstItem).getByRole('button', { name: 'Play' }));
    expect(play).toHaveBeenCalledOnce();
  });

  it('waits for the explicitly requested clip to be selected and visible before playing under reduced motion', () => {
    preferReducedMotion();
    const onActiveItemChange = vi.fn();
    const props = {
      autoPlay: false,
      activeItemId: 'second',
      playbackRequest: { itemId: 'second', requestId: 1 },
      onActiveItemChange,
    };
    const { container } = renderFeed(props);
    expect(play).not.toHaveBeenCalled();
    visibility([0.9, 0.1, 0]);
    expect(play).not.toHaveBeenCalled();
    expect(onActiveItemChange).toHaveBeenLastCalledWith(updates[0]);
    visibility([0.1, 0.9, 0]);
    const clips = [...container.querySelectorAll('video')];
    expect(play).toHaveBeenCalledOnce();
    expect(clips.filter((clip) => !clip.paused)).toEqual([clips[1]]);
  });

  it('consumes a request once, preserves playback when cleared, and requires a fresh token after user pause', () => {
    preferReducedMotion();
    const props = { autoPlay: false, activeItemId: 'first' };
    const request = { itemId: 'first', requestId: 'gesture-1' };
    const { container, rerender } = renderFeed({
      ...props,
      playbackRequest: request,
    });
    visibility([0.9, 0.1, 0]);
    const first = container.querySelector('video') as HTMLVideoElement;
    expect(first.paused).toBe(false);
    rerender(<MediaFeed items={updates} {...accessors} {...props} />);
    expect(first.paused).toBe(false);
    act(() => first.pause());
    rerender(
      <MediaFeed
        items={updates}
        {...accessors}
        {...props}
        playbackRequest={request}
      />
    );
    expect(first.paused).toBe(true);
    expect(play).toHaveBeenCalledOnce();
    fireEvent.click(
      within(screen.getByRole('article', { name: 'First update' })).getByRole(
        'button',
        { name: 'Open fullscreen' }
      )
    );
    const modalClip = screen
      .getByRole('dialog')
      .querySelector('video') as HTMLVideoElement;
    expect(modalClip.paused).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(first.paused).toBe(true);
    rerender(
      <MediaFeed
        items={updates}
        {...accessors}
        {...props}
        playbackRequest={{ itemId: 'first', requestId: 'gesture-2' }}
      />
    );
    expect(first.paused).toBe(false);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('transfers ongoing explicit playback to fullscreen without replaying a consumed request on a replacement source', () => {
    preferReducedMotion();
    const props = {
      autoPlay: false,
      activeItemId: 'first',
      playbackRequest: { itemId: 'first', requestId: 1 },
    };
    const { container, rerender } = renderFeed(props);
    visibility([0.9, 0.1, 0]);
    const inline = container.querySelector('video') as HTMLVideoElement;
    fireEvent.click(
      within(screen.getByRole('article', { name: 'First update' })).getByRole(
        'button',
        { name: 'Open fullscreen' }
      )
    );
    const fullscreenClip = screen
      .getByRole('dialog')
      .querySelector('video') as HTMLVideoElement;
    expect(inline.paused).toBe(true);
    expect(fullscreenClip.paused).toBe(false);
    act(() => fullscreenClip.pause());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(inline.paused).toBe(true);
    const changedSource = [
      {
        ...updates[0],
        media: { kind: 'video' as const, src: 'replacement.mp4' },
      },
      ...updates.slice(1),
    ];
    rerender(<MediaFeed items={changedSource} {...accessors} {...props} />);
    const replacement = container.querySelector('video') as HTMLVideoElement;
    expect(replacement).not.toBe(inline);
    expect(replacement.paused).toBe(true);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('does not consume a pending Play request while loading or error content is shown', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const props = {
      autoPlay: false,
      playbackRequest: { itemId: 'first', requestId: 1 },
    };
    const { container, rerender } = renderFeed({ autoPlay: false });
    expect(play).not.toHaveBeenCalled();
    rerender(<MediaFeed items={updates} {...accessors} {...props} loading />);
    expect(container.querySelector('video')).toBeNull();
    rerender(
      <MediaFeed items={updates} {...accessors} {...props} error="Offline" />
    );
    expect(play).not.toHaveBeenCalled();
    rerender(<MediaFeed items={updates} {...accessors} {...props} />);
    expect((container.querySelector('video') as HTMLVideoElement).paused).toBe(
      false
    );
    expect(play).toHaveBeenCalledOnce();
  });

  it('can retry an explicitly requested clip after its token has been consumed', () => {
    preferReducedMotion();
    const { container } = renderFeed({
      autoPlay: false,
      playbackRequest: { itemId: 'first', requestId: 1 },
    });
    visibility([0.9, 0.1, 0]);
    const failed = container.querySelector('video') as HTMLVideoElement;
    expect(failed.paused).toBe(false);
    fireEvent.error(failed);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    const retried = container.querySelector('video') as HTMLVideoElement;
    expect(retried).not.toBe(failed);
    expect(retried.paused).toBe(false);
    expect(
      [...container.querySelectorAll('video')].filter((clip) => !clip.paused)
    ).toEqual([retried]);
    act(() => retried.pause());
    feedVisibility(false);
    feedVisibility(true);
    expect(retried.paused).toBe(true);
  });

  it('passes a pending manual token only to the matching active custom renderer', () => {
    preferReducedMotion();
    const renderer = vi.fn(provider);
    const props = {
      activeItemId: 'second',
      autoPlay: false,
      renderMedia: renderer,
      playbackRequest: { itemId: 'second', requestId: 1 },
    };
    const { rerender } = renderFeed(props);
    expect(
      renderer.mock.calls.every(
        ([, context]) => context.playbackRequestId === undefined
      )
    ).toBe(true);
    renderer.mockClear();
    visibility([0.1, 0.9, 0]);
    const pending = renderer.mock.calls.filter(
      ([, context]) => context.playbackRequestId !== undefined
    );
    expect(pending).toHaveLength(1);
    expect(pending[0][1]).toMatchObject({
      item: updates[1],
      active: true,
      autoPlay: false,
      playbackRequestId: 1,
    });
    renderer.mockClear();
    rerender(<MediaFeed items={updates} {...accessors} {...props} />);
    expect(
      renderer.mock.calls.every(
        ([, context]) => context.playbackRequestId === undefined
      )
    ).toBe(true);
  });

  it('applies a manual YouTube request once without replaying it after the embed leaves view', () => {
    preferReducedMotion();
    const youtubeItems = [
      {
        ...updates[0],
        media: {
          kind: 'youtube' as const,
          src: 'https://youtu.be/M7lc1UVf-VE',
        },
      },
      ...updates.slice(1),
    ];
    const { container } = renderFeed({
      items: youtubeItems,
      autoPlay: false,
      playbackRequest: { itemId: 'first', requestId: 1 },
    });
    visibility([0.9, 0.1, 0]);
    expect(
      new URL(
        (container.querySelector('iframe') as HTMLIFrameElement).src
      ).searchParams.get('autoplay')
    ).toBe('1');
    expect(play).not.toHaveBeenCalled();
    feedVisibility(false);
    expect(container.querySelector('iframe')).toBeNull();
    feedVisibility(true);
    expect(
      new URL(
        (container.querySelector('iframe') as HTMLIFrameElement).src
      ).searchParams.get('autoplay')
    ).toBe('0');
    expect(play).not.toHaveBeenCalled();
  });

  it('stops a stale playback attempt that completes after the item became inactive', async () => {
    const attempts: { element: HTMLMediaElement; start: () => void }[] = [];
    play.mockImplementation(function (this: HTMLMediaElement) {
      return new Promise<void>((resolve) => {
        attempts.push({
          element: this,
          start: () => {
            Object.defineProperty(this, 'paused', {
              configurable: true,
              value: false,
            });
            this.dispatchEvent(new Event('play'));
            resolve();
          },
        });
      });
    });
    renderFeed();
    visibility([0.9, 0.1, 0]);
    expect(attempts).toHaveLength(1);
    visibility([0.1, 0.9, 0]);
    expect(attempts).toHaveLength(2);
    await act(async () => attempts[0].start());
    expect(attempts[0].element.paused).toBe(true);
    await act(async () => attempts[1].start());
    expect(attempts[1].element.paused).toBe(false);
  });

  it('lets a clip floated into picture in picture while it was starting play on after the feed moves', async () => {
    const attempts: { element: HTMLMediaElement; start: () => void }[] = [];
    play.mockImplementation(function (this: HTMLMediaElement) {
      return new Promise<void>((resolve) => {
        attempts.push({
          element: this,
          start: () => {
            Object.defineProperty(this, 'paused', {
              configurable: true,
              value: false,
            });
            this.dispatchEvent(new Event('play'));
            resolve();
          },
        });
      });
    });
    renderFeed();
    visibility([0.9, 0.1, 0]);
    expect(attempts).toHaveLength(1);
    // Still buffering, it's floated; then the viewer scrolls on.
    Object.defineProperty(document, 'pictureInPictureElement', {
      configurable: true,
      value: attempts[0].element,
    });
    try {
      visibility([0.1, 0.9, 0]);
      expect(attempts).toHaveLength(2);
      await act(async () => attempts[0].start());
      expect(attempts[0].element.paused).toBe(false);
      await act(async () => attempts[1].start());
      expect(attempts[1].element.paused).toBe(false);
    } finally {
      Object.defineProperty(document, 'pictureInPictureElement', {
        configurable: true,
        value: null,
      });
    }
  });
});
