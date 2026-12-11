import * as React from 'react';
import { Pause, Play } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Button } from '../Button';
import { MediaPlayer, type MediaPlayerState } from '../MediaPlayer';
import {
  overlayButtonClass,
  playBadgeClass,
  playBadgeIconClass,
} from '../MediaPlayer/overlayButton';
import {
  isInPictureInPicture,
  PIP_EVENTS,
  type WebKitVideo,
} from '../MediaPlayer/pictureInPicture';
import { consumeScrubPlaybackEvent } from '../MediaPlayer/useVideoScrub';
import type {
  MediaFeedLabels,
  MediaFeedMedia,
  MediaFeedPlaybackIntent,
} from './types';

interface FeedMediaProps {
  media: MediaFeedMedia;
  title: string;
  active: boolean;
  autoPlay: boolean;
  muted: boolean;
  loop: boolean;
  labels: MediaFeedLabels;
  onActivate: () => void;
  onVideoPlay?: (video: HTMLVideoElement) => void;
  preferNativeFullscreen?: boolean;
  playbackPosition: {
    initialTimeMs?: number;
    initialIntent?: MediaFeedPlaybackIntent | null;
    timeMs?: number;
    intent?: MediaFeedPlaybackIntent | null;
  };
  intentPending: boolean;
  onPlaybackIntentChange?: (intent: MediaFeedPlaybackIntent | null) => void;
  onPlaybackPositionChange?: (timeMs: number) => void;
  playbackRequestId?: string | number;
  /** The feed's `overlay` layout: the player's overlay controls, no button row. */
  overlay: boolean;
}

/** Only ordinary web URLs become links; media resources may use other schemes. */
function sourceHref(src: string): string | undefined {
  try {
    const url = new URL(src, 'https://localhost/');
    return ['http:', 'https:'].includes(url.protocol) ? src : undefined;
  } catch {
    return undefined;
  }
}

function SourceLink({ src, labels }: { src: string; labels: MediaFeedLabels }) {
  const href = sourceHref(src);
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary-700 dark:text-primary-300 focus-visible:ring-ring rounded underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
    >
      {labels.openSource}
    </a>
  ) : null;
}

function NativeFeedMedia({
  media,
  title,
  active,
  autoPlay,
  muted,
  loop,
  labels,
  onActivate,
  onVideoPlay,
  preferNativeFullscreen,
  playbackPosition,
  intentPending,
  onPlaybackIntentChange,
  onPlaybackPositionChange,
  playbackRequestId,
  overlay,
}: FeedMediaProps) {
  const mediaElementRef = React.useRef<
    HTMLVideoElement | HTMLAudioElement | null
  >(null);
  const [state, setState] = React.useState<MediaPlayerState>('idle');
  const [blocked, setBlocked] = React.useState(false);
  const [retryVersion, setRetryVersion] = React.useState(0);
  const intentCallback = React.useRef(onPlaybackIntentChange);
  intentCallback.current = onPlaybackIntentChange;
  const recordIntent = React.useCallback(
    (intent: MediaFeedPlaybackIntent | null) => {
      if (playbackPosition.intent === intent) return;
      playbackPosition.intent = intent;
      intentCallback.current?.(intent);
    },
    [playbackPosition]
  );
  const playbackSettings = React.useRef({ intentPending, playbackRequestId });
  playbackSettings.current = { intentPending, playbackRequestId };
  const handledPlaybackRequest = React.useRef<string | number | undefined>(
    undefined
  );
  const ownershipPause = React.useRef(false);
  const attemptId = React.useRef(0);
  const activeRef = React.useRef(active);
  const canSavePosition = React.useRef(false);
  const positionCallback = React.useRef(onPlaybackPositionChange);
  positionCallback.current = onPlaybackPositionChange;
  const lastReport = React.useRef({ timeMs: -1, at: 0 });
  const savePosition = React.useCallback(
    (element: HTMLMediaElement, checkpoint: boolean) => {
      if (!canSavePosition.current) return;
      const timeMs = element.ended ? 0 : Math.round(element.currentTime * 1000);
      if (!Number.isFinite(timeMs) || timeMs < 0) return;
      // A fresh, untouched element can emit zero while a host is still looking
      // up its viewer. Leave room for that viewer's saved progress to arrive.
      if (
        timeMs === 0 &&
        playbackPosition.timeMs === undefined &&
        !element.ended
      )
        return;
      playbackPosition.timeMs = timeMs;
      const now = Date.now();
      if (
        positionCallback.current &&
        timeMs !== lastReport.current.timeMs &&
        (checkpoint || now - lastReport.current.at >= 5000)
      ) {
        lastReport.current = { timeMs, at: now };
        positionCallback.current(timeMs);
      }
    },
    [playbackPosition]
  );

  const restorePosition = React.useCallback(
    (element: HTMLMediaElement) => {
      const saved = playbackPosition.timeMs ?? playbackPosition.initialTimeMs;
      if (saved !== undefined) {
        // A replaced/shortened source or a fully watched clip starts afresh.
        const target =
          element.duration > 0 && saved >= element.duration * 1000 ? 0 : saved;
        playbackPosition.timeMs = target;
        if (Math.abs(element.currentTime * 1000 - target) >= 1)
          element.currentTime = target / 1000;
      }
      canSavePosition.current = true;
    },
    [playbackPosition]
  );

  // Public viewers can resolve their identity after metadata. Only seed an
  // untouched playhead; the viewer's own playback or seek always wins.
  const initialTimeMs = playbackPosition.initialTimeMs;
  React.useEffect(() => {
    const element = mediaElementRef.current;
    if (
      initialTimeMs !== undefined &&
      playbackPosition.timeMs === undefined &&
      active &&
      element &&
      element.readyState >= 1 &&
      element.paused &&
      element.currentTime === 0
    )
      restorePosition(element);
  }, [active, initialTimeMs, playbackPosition, restorePosition]);

  // The pending attempt autoplay started: that start isn't the viewer asking
  // for playback. A newer attempt, or one that's called off, isn't it.
  const autoAttempt = React.useRef<number | null>(null);
  activeRef.current = active;

  // iOS may deliver page visibility before the presentation-mode event.
  // Give the system a bounded opportunity to float the playing fullscreen
  // video. Normal scrolling/navigation still pause immediately.
  const handoffTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  const allowHandoff = !!onVideoPlay;
  const pauseForOwnership = React.useCallback(
    (element: HTMLMediaElement | null) => {
      if (!element || isInPictureInPicture(element)) return;
      const pause = () => {
        if (element === mediaElementRef.current && !element.paused)
          ownershipPause.current = true;
        element.pause();
      };
      if (
        allowHandoff &&
        document.hidden &&
        !element.paused &&
        element.isConnected &&
        (document.fullscreenElement?.contains(element) ||
          (element as WebKitVideo).webkitPresentationMode === 'fullscreen')
      ) {
        if (handoffTimer.current === undefined) {
          handoffTimer.current = setTimeout(() => {
            handoffTimer.current = undefined;
            if (document.hidden && !isInPictureInPicture(element)) pause();
          }, 1200);
        }
        return;
      }
      pause();
    },
    [allowHandoff]
  );

  React.useEffect(() => {
    if (active) {
      clearTimeout(handoffTimer.current);
      handoffTimer.current = undefined;
    }
    return () => clearTimeout(handoffTimer.current);
  }, [active]);

  const tryPlay = React.useCallback(
    async (automatic = false) => {
      const element = mediaElementRef.current;
      if (!element || !activeRef.current) return;
      const attempt = ++attemptId.current;
      setBlocked(false);
      autoAttempt.current = automatic ? attempt : null;
      try {
        // The native promise can reject when browser autoplay policy requires a
        // gesture. Playback state still comes from native events, never intent.
        await element.play();
        // A delayed request must not start a card that has since left the active
        // surface — unless the viewer floated it into picture in picture while it
        // was starting, which plays on as it does when the feed moves. A newer
        // request for the same active element can finish normally.
        if (
          (!activeRef.current || element !== mediaElementRef.current) &&
          !isInPictureInPicture(element)
        )
          pauseForOwnership(element);
      } catch (error) {
        if (!activeRef.current || attempt !== attemptId.current) return;
        if (error instanceof Error && error.name === 'AbortError') return;
        setBlocked(true);
      } finally {
        if (autoAttempt.current === attempt) autoAttempt.current = null;
      }
    },
    [pauseForOwnership]
  );

  const resumeIfEligible = React.useCallback(() => {
    const element = mediaElementRef.current;
    const { playbackRequestId: request, intentPending: pending } =
      playbackSettings.current;
    if (
      !activeRef.current ||
      !element?.paused ||
      autoAttempt.current === attemptId.current ||
      (request !== undefined && request !== handledPlaybackRequest.current)
    )
      return;
    const intent =
      playbackPosition.intent !== undefined
        ? playbackPosition.intent
        : playbackPosition.initialIntent;
    if (intent === 'play' || (intent == null && !pending && autoPlay))
      void tryPlay(true);
  }, [autoPlay, playbackPosition, tryPlay]);

  React.useEffect(() => {
    const element = mediaElementRef.current;
    const attempts = attemptId;
    const onMetadata = () => {
      if (element && activeRef.current) restorePosition(element);
    };
    const checkpoint = () => {
      if (element && (active || isInPictureInPicture(element)))
        savePosition(element, true);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') checkpoint();
    };
    // A backgrounded clip can enter PiP after the device hides the page.
    // Its element listeners then checkpoint native controls in the floating window.
    element?.addEventListener('seeked', checkpoint);
    element?.addEventListener('pause', checkpoint);
    element?.addEventListener('ended', checkpoint);
    if (element && (active || isInPictureInPicture(element))) {
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('pagehide', checkpoint);
    }
    if (active && element) {
      if (element.readyState >= 1) onMetadata();
      else element.addEventListener('loadedmetadata', onMetadata);
    }
    if (active) {
      resumeIfEligible();
    } else {
      attemptId.current++;
      // Leave a full screen this clip's own player entered: an inactive item
      // has no controls to leave it with.
      const fullscreen = document.fullscreenElement;
      if (
        element &&
        fullscreen &&
        !(allowHandoff && document.hidden) &&
        (fullscreen === element ||
          fullscreen === element.closest('[data-slot="media-player-box"]'))
      )
        void document.exitFullscreen?.()?.catch(() => {});
      pauseForOwnership(element);
      setBlocked(false);
    }
    return () => {
      attempts.current++;
      element?.removeEventListener('loadedmetadata', onMetadata);
      element?.removeEventListener('seeked', checkpoint);
      element?.removeEventListener('pause', checkpoint);
      element?.removeEventListener('ended', checkpoint);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', checkpoint);
      checkpoint();
      pauseForOwnership(element);
    };
  }, [
    active,
    allowHandoff,
    pauseForOwnership,
    retryVersion,
    restorePosition,
    resumeIfEligible,
    savePosition,
  ]);

  // A late viewer lookup can seed a fresh player. If the viewer has already
  // acted, keep the element running (including a hold or an in-progress scrub)
  // and save their newer choice to the account that just became available.
  const wasPending = React.useRef(intentPending);
  React.useEffect(() => {
    if (wasPending.current && !intentPending) {
      if (playbackPosition.intent === undefined) resumeIfEligible();
      else if (playbackPosition.intent !== playbackPosition.initialIntent)
        intentCallback.current?.(playbackPosition.intent);
    }
    wasPending.current = intentPending;
  }, [intentPending, playbackPosition, resumeIfEligible]);

  // A clip left playing in picture in picture when its item stopped being the
  // one on screen comes back with no controls (only the active item has
  // them): pause it when its floating window closes.
  React.useEffect(() => {
    const element = mediaElementRef.current;
    if (!element) return;
    let floating = isInPictureInPicture(element);
    const landed = () => {
      const wasFloating = floating;
      floating = isInPictureInPicture(element);
      if (wasFloating && !floating) savePosition(element, true);
      if (!activeRef.current && !floating) element.pause();
    };
    for (const name of PIP_EVENTS) element.addEventListener(name, landed);
    return () => {
      for (const name of PIP_EVENTS) element.removeEventListener(name, landed);
    };
  }, [retryVersion, savePosition]);

  React.useEffect(() => {
    if (
      !active ||
      playbackRequestId === undefined ||
      playbackRequestId === handledPlaybackRequest.current
    )
      return;
    handledPlaybackRequest.current = playbackRequestId;
    recordIntent('play');
    void tryPlay();
  }, [active, playbackRequestId, recordIntent, tryPlay]);

  const togglePlayback = () => {
    if (state === 'playing') {
      recordIntent('pause');
      mediaElementRef.current?.pause();
    } else {
      recordIntent('play');
      onActivate();
      if (active) void tryPlay();
    }
  };

  // Focus on an inactive item's ▶ (Tab or Shift+Tab into it) makes the item
  // the active one, which swaps the ▶ for the player's controls. Hand focus to
  // their Play so it isn't lost to the page with the ▶.
  const stageRef = React.useRef<HTMLDivElement>(null);
  const badgeFocused = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!active || !badgeFocused.current) return;
    badgeFocused.current = false;
    const stage = stageRef.current;
    if (!stage || stage.contains(document.activeElement)) return;
    if (document.activeElement && document.activeElement !== document.body)
      return;
    stage
      .querySelector<HTMLElement>('[data-slot="media-controls-bar"] button')
      ?.focus({ preventScroll: true });
  }, [active]);

  // In the overlay layout the clip fills the stage at its own shape, upright
  // or sideways, under the player's own controls.
  return (
    <div
      ref={stageRef}
      className={cn(
        'flex h-full min-h-0 w-full flex-col items-center justify-center',
        overlay ? 'relative' : 'gap-3'
      )}
    >
      <MediaPlayer
        src={media.src}
        kind={media.kind === 'audio' ? 'audio' : 'video'}
        mediaElementRef={mediaElementRef}
        muted={muted}
        loop={loop}
        poster={media.poster}
        preload={active ? 'metadata' : 'none'}
        controls={active}
        controlsStyle={overlay ? 'overlay' : 'native'}
        preferNativeFullscreen={preferNativeFullscreen}
        aria-label={title}
        onStateChange={(next) => {
          setState(next);
          const element = mediaElementRef.current;
          if (!element || (next !== 'playing' && next !== 'paused')) return;
          if (consumeScrubPlaybackEvent(element, next)) return;
          const presented =
            isInPictureInPicture(element) ||
            (activeRef.current && !document.hidden) ||
            (!document.hidden &&
              (element as WebKitVideo).webkitPresentationMode === 'fullscreen');
          if (next === 'playing') {
            ownershipPause.current = false;
            // Started by the viewer (the player's own controls, a tap on the
            // picture, Play in the floating window), it resumes when they
            // come back to it. Autoplay's own start leaves that to autoPlay.
            // Either way the blocked-autoplay notice can go.
            setBlocked(false);
            if (
              presented &&
              !element.paused &&
              autoAttempt.current !== attemptId.current
            ) {
              recordIntent('play');
              const video = mediaElementRef.current;
              if (activeRef.current && video instanceof HTMLVideoElement)
                onVideoPlay?.(video);
            }
          }
          if (next === 'paused') {
            // A pause on the active item, or in the floating window, is the
            // viewer's: don't resume it later.
            if (
              presented &&
              element.paused &&
              !element.ended &&
              !ownershipPause.current
            ) {
              recordIntent('pause');
            }
            ownershipPause.current = false;
          }
        }}
        onEnded={() => {
          if (
            activeRef.current ||
            isInPictureInPicture(mediaElementRef.current)
          )
            recordIntent(null);
        }}
        onTimeUpdate={() => {
          const element = mediaElementRef.current;
          if (element && (activeRef.current || isInPictureInPicture(element)))
            savePosition(element, false);
        }}
        onRetry={() => {
          ownershipPause.current = false;
          canSavePosition.current = false;
          setState('idle');
          setBlocked(false);
          setRetryVersion((version) => version + 1);
        }}
        labels={{
          error: labels.mediaError,
          retry: labels.retry,
          play: labels.play,
          pause: labels.pause,
          mute: labels.mute,
          unmute: labels.unmute,
          seek: labels.seek,
          fullscreen: labels.playerFullscreen,
          exitFullscreen: labels.exitPlayerFullscreen,
          pictureInPicture: labels.pictureInPicture,
          exitPictureInPicture: labels.exitPictureInPicture,
          time: labels.time,
          rate: labels.playerRate,
          speed: labels.playerSpeed,
          lockSpeedHint: labels.lockSpeedHint,
          unlockSpeed: labels.unlockSpeed,
          showCaptions: labels.showCaptions,
          hideCaptions: labels.hideCaptions,
        }}
        className="min-h-0 flex-1 [&_video]:h-full [&_video]:w-full"
      />
      {overlay
        ? // An item that isn't the active one has no controls yet: its ▶
          // selects it and starts it.
          !active &&
          state !== 'error' &&
          state !== 'playing' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={labels.play}
                title={labels.play}
                className={cn(
                  overlayButtonClass,
                  playBadgeClass,
                  'pointer-events-auto pointer-fine:h-14 pointer-fine:w-14'
                )}
                onFocus={() => (badgeFocused.current = true)}
                onBlur={() => (badgeFocused.current = false)}
                onClick={togglePlayback}
              >
                <Play className={playBadgeIconClass} aria-hidden="true" />
              </Button>
            </div>
          )
        : state !== 'error' && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={
                state === 'playing' ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )
              }
              onClick={togglePlayback}
            >
              {state === 'playing' ? labels.pause : labels.play}
            </Button>
          )}
      {blocked && state !== 'playing' && (
        <p
          role="status"
          className={cn(
            'm-0 text-center text-sm',
            overlay
              ? // Along the top, clear of the details and actions at the foot
                // and of a host's Back button in the top corner.
                'pointer-events-none absolute inset-x-0 top-3 flex justify-center px-14'
              : 'text-muted-foreground'
          )}
        >
          {overlay ? (
            <span className="rounded bg-black/60 px-2 py-1 text-white">
              {labels.blockedAutoplay}
            </span>
          ) : (
            labels.blockedAutoplay
          )}
        </p>
      )}
      {state === 'error' && <SourceLink src={media.src} labels={labels} />}
    </div>
  );
}

function ImageFeedMedia({ media, title, labels }: FeedMediaProps) {
  const [failed, setFailed] = React.useState(false);
  return failed ? (
    <div role="alert" className="flex flex-col gap-3 p-6 text-center">
      <p className="text-muted-foreground m-0">{labels.mediaError}</p>
      <SourceLink src={media.src} labels={labels} />
    </div>
  ) : (
    <img
      src={media.src}
      alt={media.alt ?? title}
      loading="lazy"
      className="h-full max-h-full w-full object-contain"
      onError={() => setFailed(true)}
    />
  );
}

function youtubeId(src: string): string | null {
  const validId = /^[A-Za-z0-9_-]{11}$/;
  if (validId.test(src)) return src;
  try {
    const url = new URL(src);
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split('/').filter(Boolean);
    let id: string | null = null;
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      id = parts[0] ?? null;
    } else if (
      [
        'youtube.com',
        'www.youtube.com',
        'm.youtube.com',
        'youtube-nocookie.com',
        'www.youtube-nocookie.com',
      ].includes(host)
    ) {
      id =
        url.searchParams.get('v') ??
        (['embed', 'shorts', 'live'].includes(parts[0]) ? parts[1] : null);
    }
    return id && validId.test(id) ? id : null;
  } catch {
    return null;
  }
}

function YouTubeFeedMedia({
  media,
  title,
  active,
  autoPlay,
  muted,
  loop,
  labels,
  onActivate,
  playbackRequestId,
}: FeedMediaProps) {
  const id = youtubeId(media.src);
  const [requestedPlayback, setRequestedPlayback] = React.useState(false);
  const handledPlaybackRequest = React.useRef<string | number | undefined>(
    undefined
  );
  const pendingPlayback =
    active &&
    playbackRequestId !== undefined &&
    playbackRequestId !== handledPlaybackRequest.current;
  React.useEffect(() => {
    if (!active) setRequestedPlayback(false);
    else if (
      playbackRequestId !== undefined &&
      playbackRequestId !== handledPlaybackRequest.current
    ) {
      handledPlaybackRequest.current = playbackRequestId;
      setRequestedPlayback(true);
    }
  }, [active, playbackRequestId]);
  const embedUrl = new URL(
    `https://www.youtube-nocookie.com/embed/${id ?? ''}`
  );
  for (const [key, value] of Object.entries({
    autoplay: autoPlay || requestedPlayback || pendingPlayback ? '1' : '0',
    mute: muted ? '1' : '0',
    controls: '1',
    playsinline: '1',
    rel: '0',
    loop: loop ? '1' : '0',
    ...(loop && id ? { playlist: id } : {}),
  }))
    embedUrl.searchParams.set(key, value);
  const [failed, setFailed] = React.useState(false);
  return (
    <div className="flex h-full min-h-0 w-full flex-col items-center gap-3">
      {active && id && !failed ? (
        <iframe
          src={embedUrl.href}
          title={title}
          className="min-h-0 w-full flex-1 border-0"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-4">
          {media.poster && (
            <img
              src={media.poster}
              alt=""
              loading="lazy"
              className="min-h-0 max-w-full flex-1 object-contain"
            />
          )}
          {id && !failed ? (
            <Button
              type="button"
              variant="secondary"
              leftIcon={<Play className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setRequestedPlayback(true);
                onActivate();
              }}
            >
              {labels.play}
            </Button>
          ) : (
            <p role="alert" className="text-muted-foreground m-0">
              {labels.mediaError}
            </p>
          )}
        </div>
      )}
      <p className="text-muted-foreground m-0 text-center text-sm">
        {labels.youtubeNotice}
      </p>
      <SourceLink
        src={id ? `https://www.youtube.com/watch?v=${id}` : media.src}
        labels={labels}
      />
    </div>
  );
}

/** Native resources share UI transport; external embeds retain their controls. */
export function FeedMedia(props: FeedMediaProps) {
  if (props.media.kind === 'image') return <ImageFeedMedia {...props} />;
  if (props.media.kind === 'youtube') return <YouTubeFeedMedia {...props} />;
  return <NativeFeedMedia {...props} />;
}
