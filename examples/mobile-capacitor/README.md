# MIE UI on iPhone

Use this app to compare the same **Notes** field in a plain React form, the
Storybook catalog, and Safari. The **Pulse** tab exercises the native capture
ribbon. All three views ship in one Capacitor 8 app. Use sample data only.

To compare branches on the same iPhone, [configure PR switching](PR-BUILDS.md)
before the first sync. The native picker loads one signed revision across
all three views. The bundled example also works without a feed.

## Build from a checkout

Use Node 24, npm 10 or later, pnpm 10.29.1, Git LFS and the repository's
[submodules](../../CONTRIBUTING.md#prerequisites--setup). Start at the repository root.

```sh
pnpm install --frozen-lockfile
pnpm mobile:build
```

This builds the library and Storybook, installs the isolated example with
`npm ci --ignore-scripts`, and builds its static site in
`examples/mobile-capacitor/dist`. The local `file:../..` dependency and
[`install-links=true`](.npmrc) make npm pack the library's published files into
the example. No source aliases or linked React copies are needed. Re-run
`pnpm mobile:build` after library or catalog changes. For edits inside the
example alone, run `npm --prefix examples/mobile-capacitor run build`.

### Run on iOS

Use macOS with Xcode 26 or later, its command line tools and an iPhone
simulator runtime for iOS 16.4 or later. See the
[PulseKit 0.2.0-rc.2 Capacitor guide](https://github.com/mieweb/pulse/blob/pulsekit-v0.2.0-rc.2/docs/embedding/capacitor.md)
for the full requirements. The first build needs internet access for npm
and Swift Package Manager to download Capacitor and PulseKit.

```sh
pnpm mobile:sync
cd examples/mobile-capacitor
npm run ios:run     # select an iPhone simulator
# Or open the generated App project and press Run in Xcode
npm run ios:open
```

[The sync script](scripts/ios.mjs) generates the ignored `ios/` project on
first use, sets the deployment target, supplies camera, microphone and Photos
purpose strings, registers the `pulsecam` query scheme and runs `cap sync ios`.
Run sync again after a web build. The app loads its assets from
`capacitor://localhost` with no live server. The embedded catalog keeps
`iframe.html` and its static files at the origin root, with the manager renamed
to `storybook.html`. The packaged pages restrict scripts and resources to
local sources. Remote services, the hosted assistant, fonts and some demos
will be unavailable. Use the regular Storybook build for those.

For a physical phone, enable Developer Mode, trust the Mac and select the
device in Xcode. Under **Signing & Capabilities**, select a development team
and a unique bundle identifier covered by your profile. Build and run the
**App** scheme. To distribute a signed test build, select a device destination,
then **Product → Archive** and **Distribute App** for your team. Keep signing
files and team settings local. Android needs a separate native project,
[PulseKit's Android setup](https://github.com/mieweb/pulse/blob/main/docs/embedding/android.md)
and its own WebView validation.

### Run in Safari or build without Storybook

From `examples/mobile-capacitor`, run `npm run preview` and open
[the preview](http://127.0.0.1:4173/) on the Mac or simulator. For a phone on
the same network, use `npm run preview -- --host 0.0.0.0` and the Mac's LAN
address. This server is for browser comparisons only.

To skip the catalog entirely, run the following from the repository root after
the frozen install. This build contains just the form, Pulse and their assets.
Rebuild the full example before native sync.

```sh
pnpm build
cd examples/mobile-capacitor
npm ci --ignore-scripts
npm run build:bare
npm run preview
```

## What to exercise

- **Playground** renders the library's public Input, Select, rich Textarea,
  Button and Modal. Type a title and a long note, change the category, review,
  cancel, then save. The last saved note lives in memory until reload. Switch
  language, reading direction and theme above the form. A draft survives a
  visit to the catalog.
- **Storybook** opens Textarea → Default. Search for **Pulse Chat Attachment**
  to exercise the simulated recorder and standalone app actions. Storybook
  owns its own language and theme controls. Switch back with the top navigation.
- **Pulse** loads the matching [PulseKit 0.2.0-rc.2](https://github.com/mieweb/pulse/releases/tag/pulsekit-v0.2.0-rc.2)
  client and Capacitor plugin. The camera opens the embedded recorder through
  `usePulseCapture`. Save a draft, select it, then use **Edit video** and
  export. The separate **Open Pulse app** action uses
  `createPulseAppCaptureAction` and `pulsecam://` to bring Pulse Camera to the
  foreground. Install it separately to test that path. It receives no account,
  pairing link or media from the demo. In a browser, choose a local video and
  preview the message instead. No message or recording is sent.

[The host](src/Pulse.tsx) uses a separate demo account for each PR and file mode.
PulseKit can retain drafts on the device. Export results remain available
across reloads until **Dismiss** acknowledges them and removes the temporary
inbox copy. A production host must scope the account to its signed-in user and
save or upload files before acknowledging them. See the
[PulseKit integration guide](https://github.com/mieweb/pulse/tree/main/docs/embedding).

## Host responsibilities

- [Set the viewport](index.html) to device width with `viewport-fit=cover`,
  preserve zoom and use safe-area padding on every edge. The shell uses
  `100dvh` and a scrollable main region. Only the catalog mounts an iframe.
- [Load the UI styles, brand, Kerebron CSS and ThemeProvider](src/main.tsx).
  The [asset script](scripts/assets.mjs) copies Kerebron's WASM assets to
  `/kerebron-wasm`. Keep the ProseMirror versions aligned with the
  [consumer guidance](../../MIGRATION.md).
- The Keyboard plugin resizes the native WebView. `useKeyboardInset` tracks
  the resulting visual viewport and Safari's keyboard pan. The shell uses
  its height and offset directly without subtracting keyboard height twice.
- [Use MessagesProvider](src/Pulse.tsx) from `@mieweb/ui` for the capture
  ribbon's shared labels and announcements. The Pulse tab pairs these with
  translated action labels when you switch between English and Spanish.

## Verification

From the example after a full build, run `npx playwright install chromium webkit`
and `npm test`. Run `npm run test:bare` to rebuild without the catalog and
repeat the independent tests. For iOS use the
[shared Appium instructions](../../tests/mobile/README.md#capacitor-reference-app).

Test baseline is [UI 0.12.1 at 707db525](https://github.com/mieweb/ui/commit/707db5259a1e87a8a326c502588e211c5c05fe0a)
from [#935](https://github.com/mieweb/ui/pull/935). The build always consumes the checkout.

| Environment                                             | Coverage                                                                                                                                                                                                                                                       |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Playwright Chromium and WebKit                          | Form and overlay bounds at 320, 375, 390, 430 and 844×390 CSS pixels, long multilingual content, Spanish, RTL, 125% text and dark theme. Offline catalog navigation and Pulse ribbon. Local video and SDK fake for draft, edit, export recovery and dismissal. |
| iPhone 15 Pro simulator, iOS 17.5, Safari and WKWebView | Portrait at 393 CSS pixels, landscape at 852, keyboard open and closed, 1× focus scale, Select, review, save, packaged Textarea and return. Native Pulse actions and browser fallback.                                                                         |
| Physical iPhone                                         | Pending. Check safe areas, keyboard and rotation with larger system text, Safari controls expanded and collapsed, real recording, import, export and opening an installed Pulse Camera app.                                                                    |
