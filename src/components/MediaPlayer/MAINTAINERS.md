# MediaPlayer / MediaControls — Maintainer Notes

> **Provider notes** — how to _change_ the player. Consumers should read the
> [Modules/Media/MediaPlayer](MediaPlayer.stories.tsx) story. General
> conventions: [CONTRIBUTING.md](../../../CONTRIBUTING.md).

## What's in here

- [MediaPlayer.tsx](MediaPlayer.tsx) — the `<video>`/`<audio>` surface, the ref
  handle and the error panel. Transport comes from
  [`useMediaTransport`](../../hooks/useMediaTransport.ts).
- [MediaControls.tsx](MediaControls.tsx) — the overlay controls
  (`controlsStyle="overlay"`). Public, for hosts that build their own box.
- [pictureInPicture.ts](pictureInPicture.ts) and
  [overlayButton.ts](overlayButton.ts) — internal, shared with `MediaFeed` and
  `SuperChat`. Not exported from the package; keep it that way.

## Design contract (don't break these)

- **Two picture-in-picture APIs.** Chrome, Edge, Android Chrome and desktop
  Safari use the standard `requestPictureInPicture`. iPhone Safari only has
  `webkitSetPresentationMode`. `isInPictureInPicture` and `PIP_EVENTS` cover
  both; use them rather than checking `document.pictureInPictureElement`. The
  button hides where neither exists, or when the video sets
  `disablePictureInPicture`.
- **Two full-screen APIs.** The box (video plus controls) goes full screen with
  `requestFullscreen`, so the controls come along. A host can set
  `preferNativeFullscreen` to open the same video in Apple's system player via
  `webkitEnterFullscreen` during the user's tap. This works in WKWebView even
  when the document is already fullscreen for automatic PiP. The system
  player also handles fullscreen where the box API is unavailable. Exit only a full
  screen these controls entered; a page already full screen (a kiosk) stays.
- **Support is read after mount.** Browser capabilities go into state in an
  effect, so server and first client render match (no hydration mismatch).
- **Speed and captions follow the element.** The speed button cycles
  `playbackRates` through the transport's `setPlaybackRate`. The captions
  toggle reads `video.textTracks` (captions and subtitles only), listens for
  `addtrack`/`removetrack`/`change`, and switches the first track on or all
  off, so a host that changes tracks itself stays in sync. Its label (Show
  captions / Hide captions) carries the state, so it has no `aria-pressed`.
  Cues left on the default line are lifted just above the bar's controls as
  they become active, and again when the video or bar is resized (a
  `ResizeObserver`; turning a phone brings no `cuechange`).
  `cueLineAboveBar` counts lines from the bar's measured height, since a cue
  line is about 5% of the video's height and the bar doesn't scale with it
  (a fixed line put captions under a small card's two-row bar). Cues the host positioned keep their place. The controls
  remember the line they gave each cue, so a cue the host moves afterwards
  is the host's, and cues still on that line go back to the default when the
  controls unmount (`MediaFeed` unmounts them on every inactive item while
  the video stays). Several caption
  languages need `native`, which has a menu.
- **Holding the playing picture** temporarily sets the rate to 2×. Release restores the previous speed. Sliding down after the hold locks 2× for that clip; its corner button restores the previous speed. A swipe before the hold scrolls normally. Only an engaged hold prevents touch scrolling. Text selection and the WebKit callout are disabled on the picture.
- **Scrubbing** pauses a playing clip during a drag. The displayed time follows the finger independently of native time updates. The next animation frame seeks to the latest target once the decoder is free. Browsers with fastSeek can preview a nearby keyframe. A stationary thumb refines to the exact frame after 120 ms, and releasing commits the final target immediately. Scrub pauses and restarts preserve the viewer’s playback intent. Keyboard seeking remains immediate.
- **The tap surface is `aria-hidden`.** It duplicates the bar's Play for
  pointers. Keyboard and screen-reader users use the bar; don't make the
  surface focusable.
- **The bar is `dir="ltr"` in every language.** Playback controls and the
  timeline follow the media, not the reading direction, so they don't mirror
  (Material's bidirectionality guidance). The labels inside still render in
  their own direction. Don't remove it to "fix" RTL.
- **One video element across both styles.** A video always sits in the
  same box; with `native` controls the box is `display: contents` (no
  `data-slot` or theme), so the native layout is as if it weren't there.
  Switching `controlsStyle` then keeps the element, so its time, playback
  and any picture-in-picture window survive. Don't render the video in
  different places per style.
- **The box is a dark surface** (`data-theme="dark"`). The scrims are raw
  black on purpose: they sit over arbitrary video frames.
- **Floating clips and their hosts.** A browser closes the picture-in-picture
  window when its video leaves the DOM. `MediaFeed` keeps a floating clip
  playing when its item stops being active, and `SuperChat` keeps its media
  view mounted while one floats; changes to how they pause or unmount media
  must keep that.

## Gotchas

- The narrow-player layout is a container query (`@container`, `@max-md:`):
  under 28rem the seek bar takes its own row, and under 20rem (`@max-xs:`, a
  card in a chat) speed and picture in picture drop out, leaving play, time,
  seek, mute and full screen on two short rows. The touch sizing uses
  `pointer-coarse:`/`pointer-fine:`. Both need
  Tailwind 4.1 or the prebuilt `styles.css`; Tailwind 3 preset consumers get
  the wide layout and the default button sizes.
- The seek bar's pointer step is 0.1s, so a tap or drag lands where it's put;
  arrow keys move 2% of the clip (`Slider`'s `keyboardStep`), so they stay
  useful on short and long clips alike. `Slider` reads the time out through
  `formatValue`, which also sets `aria-valuetext`.
- The track sets `dark:bg-white/30` as well as `bg-white/30`: inside the dark
  box, `Slider`'s own `dark:` track colour would otherwise win.
- jsdom has no media playback or full-screen support: the tests stub
  `play`/`pause`, `duration` and the full-screen and picture-in-picture APIs.
  Real behaviour, especially on an iPhone, needs a manual check.
- New class strings are safelisted in both `src/tailwind-preset.ts` and
  `src/tailwind-preset.cjs` (the media block). Keep the two in sync.
