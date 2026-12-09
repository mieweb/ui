import * as React from 'react';
import { isInPictureInPicture } from '../MediaPlayer/pictureInPicture';

/**
 * In iOS WKWebView, element fullscreen puts its playing video on standby for
 * system-initiated PiP. Asking for PiP after visibilitychange is too late and
 * would turn a system preference into a manual request. Keep the host controls
 * in the fullscreen element so normal playback and navigation still work.
 */
export function usePlaybackFullscreen(
  getTarget?: (video: HTMLVideoElement) => HTMLElement | null
) {
  const requested = React.useRef<HTMLElement | null>(null);
  const enabled = !!getTarget;

  React.useEffect(() => {
    if (!enabled) return;
    return () => {
      const target = requested.current;
      requested.current = null;
      if (target && document.fullscreenElement === target)
        void document.exitFullscreen().catch(() => {});
    };
  }, [enabled]);

  return (video: HTMLVideoElement) => {
    if (
      !getTarget ||
      requested.current ||
      !document.fullscreenEnabled ||
      document.fullscreenElement ||
      document.hidden ||
      navigator.userActivation?.isActive === false ||
      isInPictureInPicture(video)
    )
      return;

    const target = getTarget(video);
    if (!target?.requestFullscreen || !target.contains(video)) return;
    // Once per presentation. Exiting via iOS's Done or the system controls is
    // intentional; playing again in the same feed should stay inline.
    requested.current = target;
    void target
      .requestFullscreen()
      .then(() => {
        // Navigation can unmount the feed before WebKit finishes the animation.
        if (
          requested.current !== target &&
          document.fullscreenElement === target
        )
          return document.exitFullscreen();
      })
      .catch(() => {
        // A policy denial (e.g. an expired activation) does not count as an
        // explicit exit. A later play gesture may succeed.
        if (requested.current === target) requested.current = null;
      });
  };
}
