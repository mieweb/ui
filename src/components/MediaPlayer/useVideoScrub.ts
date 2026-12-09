import * as React from 'react';
import type { UseMediaTransportReturn } from '../../hooks/useMediaTransport';

/** Decode a preview at most twelve times a second, always for the latest target. */
const PREVIEW_INTERVAL_MS = 84;

export function useVideoScrub({
  mediaElement: video,
  seekToMs,
  currentTimeMs,
}: UseMediaTransportReturn) {
  const [displayMs, setDisplayMs] = React.useState<number | null>(null);
  const drag = React.useRef<{
    targetMs: number;
    previewMs?: number;
    wasPlaying: boolean;
  } | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );

  const clearPreview = React.useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  const queuePreview = React.useCallback(() => {
    const session = drag.current;
    if (
      !session ||
      !video ||
      video.seeking ||
      timer.current !== undefined ||
      session.previewMs === session.targetMs
    )
      return;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      if (drag.current !== session || video.seeking) return;
      session.previewMs = session.targetMs;
      seekToMs(session.targetMs);
    }, PREVIEW_INTERVAL_MS);
  }, [seekToMs, video]);

  const finish = React.useCallback(
    (targetMs: number, resume = true) => {
      const session = drag.current;
      if (!session || !video) return;
      drag.current = null;
      clearPreview();
      // A release supersedes any preview still decoding. Keep the thumb at
      // the requested time until the element has completed the final seek.
      if (session.previewMs !== targetMs) seekToMs(targetMs);
      setDisplayMs(video.seeking ? targetMs : null);
      if (resume && session.wasPlaying && document.visibilityState !== 'hidden')
        void video.play()?.catch(() => {});
    },
    [clearPreview, seekToMs, video]
  );

  React.useEffect(() => {
    const reset = () => {
      clearPreview();
      drag.current = null;
      setDisplayMs(null);
    };
    const settled = () => {
      if (video?.seeking) return;
      if (drag.current) queuePreview();
      else setDisplayMs(null);
    };
    const checkpoint = () => {
      // Other listeners save currentTime as the app leaves. Apply any target
      // still waiting for a preview before those listeners read the element.
      if (drag.current) finish(drag.current.targetMs, false);
    };
    const onVisibility = () => {
      if (document.hidden) checkpoint();
    };
    window.addEventListener('pagehide', checkpoint, true);
    document.addEventListener('visibilitychange', onVisibility, true);
    video?.addEventListener('seeked', settled);
    video?.addEventListener('emptied', reset);
    video?.addEventListener('error', reset);
    return () => {
      window.removeEventListener('pagehide', checkpoint, true);
      document.removeEventListener('visibilitychange', onVisibility, true);
      video?.removeEventListener('seeked', settled);
      video?.removeEventListener('emptied', reset);
      video?.removeEventListener('error', reset);
      reset();
    };
  }, [clearPreview, finish, queuePreview, video]);

  function beginDrag() {
    if (!video || drag.current) return;
    drag.current = { targetMs: currentTimeMs, wasPlaying: !video.paused };
    if (!video.paused) video.pause();
  }

  function change(targetMs: number) {
    const session = drag.current;
    if (!session) {
      // Keyboard and assistive-input changes are single, precise seeks.
      setDisplayMs(null);
      seekToMs(targetMs);
      return;
    }
    session.targetMs = targetMs;
    setDisplayMs(targetMs);
    queuePreview();
  }

  return { timeMs: displayMs ?? currentTimeMs, beginDrag, change, finish };
}
