import * as React from 'react';
import type { UseMediaTransportReturn } from '../../hooks/useMediaTransport';

const HOLD_MS = 450;
const SWIPE_DISTANCE_PX = 10;

/** A stationary hold temporarily speeds up a playing clip. Panning belongs to the feed. */
export function usePlaybackHold({
  mediaElement: video,
  setPlaybackRate,
  togglePlay,
}: UseMediaTransportReturn) {
  const [accelerating, setAccelerating] = React.useState(false);
  const consumeClick = React.useRef(false);
  const hold = React.useRef<{
    id: number;
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
    previousRate?: number;
  } | null>(null);

  const release = React.useCallback(() => {
    const session = hold.current;
    if (!session) return;
    hold.current = null;
    clearTimeout(session.timer);
    if (session.previousRate !== undefined) {
      // An external speed change (for example from PiP) takes precedence.
      if (video?.playbackRate === 2) {
        setPlaybackRate(session.previousRate);
        // React detaches media refs before effect cleanup on unmount.
        // Give the originating element its rate back even after detachment.
        if (video.playbackRate !== session.previousRate)
          video.playbackRate = session.previousRate;
      }
      setAccelerating(false);
    }
  }, [setPlaybackRate, video]);

  React.useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) release();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', release);
    video?.addEventListener('pause', release);
    video?.addEventListener('emptied', release);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', release);
      video?.removeEventListener('pause', release);
      video?.removeEventListener('emptied', release);
      release();
    };
  }, [release, video]);

  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.isPrimary === false) return;
    release();
    consumeClick.current = false;
    if (!video || video.paused) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    hold.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      timer: setTimeout(() => {
        const session = hold.current;
        if (!session || video.paused) return;
        session.previousRate = video.playbackRate;
        consumeClick.current = true;
        setPlaybackRate(2);
        setAccelerating(true);
      }, HOLD_MS),
    };
  }

  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const session = hold.current;
    if (!session || session.id !== event.pointerId) return;
    if (
      Math.hypot(event.clientX - session.x, event.clientY - session.y) >
      SWIPE_DISTANCE_PX
    ) {
      consumeClick.current = true;
      release();
    }
  }

  function pointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    if (hold.current?.id === event.pointerId) release();
  }

  return {
    accelerating,
    surfaceEvents: {
      onPointerDown: pointerDown,
      onPointerMove: pointerMove,
      onPointerUp: pointerEnd,
      onPointerLeave: (event: React.PointerEvent<HTMLDivElement>) => {
        if (!event.currentTarget.hasPointerCapture?.(event.pointerId))
          pointerEnd(event);
      },
      onPointerCancel: pointerEnd,
      onLostPointerCapture: pointerEnd,
      onContextMenu: (event: React.MouseEvent) => {
        if (hold.current) event.preventDefault();
      },
      onClick: () => {
        if (!consumeClick.current) togglePlay();
        consumeClick.current = false;
      },
    },
  };
}
