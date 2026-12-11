import * as React from 'react';
import type { UseMediaTransportReturn } from '../../hooks/useMediaTransport';

const HOLD_MS = 450;
const SWIPE_DISTANCE_PX = 10;
const LOCK_DISTANCE_PX = 48;

/** A swipe scrolls the feed. Once a hold engages, sliding down locks its rate. */
export function usePlaybackHold({
  mediaElement: video,
  setPlaybackRate,
  togglePlay,
}: UseMediaTransportReturn) {
  const surfaceRef = React.useRef<HTMLDivElement>(null);
  const [mode, setMode] = React.useState<'idle' | 'holding' | 'locked'>('idle');
  const previousRate = React.useRef<number | null>(null);
  const locked = React.useRef(false);
  const consumeClick = React.useRef(false);
  const hold = React.useRef<{
    id: number;
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  const unlock = React.useCallback(() => {
    const rate = previousRate.current;
    if (rate === null) return;
    previousRate.current = null;
    locked.current = false;
    // A change made in PiP or with the speed control takes precedence.
    if (video?.playbackRate === 2) {
      setPlaybackRate(rate);
      // React may have detached the transport's ref during cleanup.
      if (video.playbackRate !== rate) video.playbackRate = rate;
    }
    setMode('idle');
  }, [setPlaybackRate, video]);

  const release = React.useCallback(() => {
    if (!hold.current) return;
    clearTimeout(hold.current.timer);
    hold.current = null;
    if (!locked.current) unlock();
  }, [unlock]);

  const move = React.useCallback(
    (x: number, y: number) => {
      const session = hold.current;
      if (!session) return;
      const dx = x - session.x;
      const dy = y - session.y;
      if (previousRate.current === null) {
        if (Math.hypot(dx, dy) > SWIPE_DISTANCE_PX) {
          consumeClick.current = true;
          release();
        }
      } else if (
        !locked.current &&
        dy >= LOCK_DISTANCE_PX &&
        dy > Math.abs(dx)
      ) {
        locked.current = true;
        setMode('locked');
      }
    },
    [release]
  );

  React.useEffect(() => {
    const surface = surfaceRef.current;
    const onTouchMove = (event: globalThis.TouchEvent) => {
      if (event.touches.length !== 1) {
        release();
        return;
      }
      if (!hold.current) return;
      // A stationary long press has already claimed this contact. Suppress
      // native scrolling only now. Changing touch-action mid-contact cannot
      // prevent WebKit from cancelling the pointer and starting a feed swipe.
      if (previousRate.current !== null && event.cancelable)
        event.preventDefault();
      const touch = event.touches[0];
      move(touch.clientX, touch.clientY);
    };
    const onVisibility = () => {
      if (document.hidden) release();
    };
    const onRateChange = () => {
      if (previousRate.current !== null && video?.playbackRate !== 2) {
        release();
        unlock();
      }
    };
    const reset = () => {
      release();
      unlock();
    };
    surface?.addEventListener('touchmove', onTouchMove, {
      passive: false,
      capture: true,
    });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', release);
    video?.addEventListener('pause', release);
    video?.addEventListener('ratechange', onRateChange);
    video?.addEventListener('emptied', reset);
    return () => {
      surface?.removeEventListener('touchmove', onTouchMove, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', release);
      video?.removeEventListener('pause', release);
      video?.removeEventListener('ratechange', onRateChange);
      video?.removeEventListener('emptied', reset);
      reset();
    };
  }, [move, release, unlock, video]);

  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.isPrimary === false) return;
    release();
    consumeClick.current = false;
    if (!video || video.paused || locked.current) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    hold.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      timer: setTimeout(() => {
        if (!hold.current || video.paused) return;
        previousRate.current = video.playbackRate;
        consumeClick.current = true;
        setPlaybackRate(2);
        setMode('holding');
      }, HOLD_MS),
    };
  }

  function pointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    if (hold.current?.id === event.pointerId) release();
  }

  return {
    mode,
    unlock,
    surfaceRef,
    surfaceEvents: {
      onPointerDown: pointerDown,
      onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
        if (hold.current?.id === event.pointerId)
          move(event.clientX, event.clientY);
      },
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
