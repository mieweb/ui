# Maintaining the PulseKit integration

Keep this module behind `@mieweb/ui/pulse`. The shared client must come from
the host so its React hooks see the same native adapter, account and inbox.
Keep the client external to tsup and optional for consumers. The development
dependency pins the minimum supported JS client from GitHub Releases so
Storybook and tests can run before the first npm publication. The adapter
surface is shared with 0.2.0-rc.2. Use the newer native packages for Cordova
and for the embedded editor's new playback controls.

- The [host contract](https://github.com/mieweb/pulse/blob/main/embed/packages/pulse-embed/src/types.ts)
  defines the request and result types. Check advertised methods and entries
  before displaying actions. A browser without a plugin can still play an
  existing export through `MediaPlayer`.
- Each trigger forwards the result of its own open request. The host owns
  [delivery and recovery](https://github.com/mieweb/pulse/tree/main/docs/embedding).
  Never acknowledge on a button click, preview or attachment insertion.
  Acknowledgment destroys the inbox copy. Keep listeners and pending reads
  at the page level so a closed menu or unmounted editor cannot lose a result.
- Mount account-specific controls after account setup and unmount on sign-out.
  `useDrafts` subscribes to the current account and re-reads on native changes.
- Feed `usePulseCapture().extraCaptures` into both editor surfaces. The
  [composer](../ChatComposer/MAINTAINERS.md#built-in-capture-ribbon) moves the
  action between its menu and dock. Keep the native camera directly reachable
  at phone widths. Hosts with a page-wide recorder use
  `createPulseCaptureAction` to reuse that flow without opening a second one.
  Keep `createPulseAppCaptureAction` (`pulse-app`) distinct from the embedded
  camera (`pulse-record`). The host owns the app link, QR code and upload state
  across changes to the ribbon's layout.
- The chat and editor action types are type-only imports. Keep the SDK fake,
  demo media and full editors in Storybook and tests.

Run `pnpm exec vitest run src/components/Pulse src/index.lazy.test.ts` and
`pnpm build`. Check both module formats and declarations. Only `dist/pulse.*`
should reference `@mieweb/pulse-embed`. Exercise the
[stories](Pulse.stories.tsx) for the two attachment paths and web fallback.
The fake verifies the JS boundary. Use the matching native plugin and a real
host for camera permissions, editing, upload and recovery checks.
