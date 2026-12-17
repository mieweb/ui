# Mobile Storybook and Capacitor implementation plan

Make Storybook reliable for evaluating `@mieweb/ui` on iPhone Safari, then ship a
Capacitor reference app that demonstrates the same controls in Storybook and on
an independent application page. Track implementation in
[issue #841](https://github.com/mieweb/ui/issues/841).

This change adds the plan only. Implementation and native-device validation
remain open. The investigation below establishes the starting cause and scope.
Check a task when its implementation and supporting evidence are linked from the
issue; check each objective only after its phase exit criteria are met.

## Starting point and scope

The [reported Textarea story](https://ui.mieweb.org/?path=/story/text-inputs-textarea--default)
clips the Notes field at the right edge in the
[original iPhone Safari screenshot](https://github.com/user-attachments/assets/711e7152-d209-4ae5-8826-8551238abd24).
The deployed story reproduces this geometry in a narrow Chromium viewport,
without focusing the input. Both manager and preview already have
`width=device-width, initial-scale=1` viewport metadata. The width failure is
shared preview layout behavior; no additional Safari viewport tag is indicated.

Build on the existing
[mobile sandbox and Safari smoke suite](https://github.com/mieweb/ui/pull/540),
[mobile testing guide](https://github.com/mieweb/ui/blob/main/tests/mobile/README.md),
and [Safari navigation fix](https://github.com/mieweb/ui/pull/621). Coordinate
mobile integration guidance with [policy issue #349](https://github.com/mieweb/ui/issues/349)
and rich-text keyboard fixes with [issue #672](https://github.com/mieweb/ui/issues/672).
The existing sandbox and fullscreen previews still run Storybook fixtures; they
do not satisfy the independent application objective.

iOS Safari and Capacitor's iOS WKWebView are the initial acceptance targets.
Document the Android support decision and any follow-up separately. Component
fixes discovered during testing should stay in focused implementation PRs linked
to #841.

## Root cause and breadth

The centered preview is a flex layout whose `#storybook-root` can retain its
content's intrinsic width. The Textarea fixture requests `w-96` (384px), the
shared brand decorator adds 16px padding on each side, and Storybook's root adds
another 16px on each side: **384 + 32 + 32 = 448px**. At a 390px viewport the
field starts at x=32 and ends at x=416. The source footer follows the expanded
parent. The Textarea component itself fills that fixture with `w-full`.

A diagnostic copy of the deployed assets, with only injected CSS changed,
isolates two constraints: cap the centered root and cap the immediate fixture in
the shared brand frame. A root-only cap leaves 416px of document width; a
fixture-only cap leaves 448px. Together they reduce the document to 390px and the
field to 326px, preserving its 32px inset on both sides.

The smallest shared implementation to validate is one marker on `withBrand`:

```tsx
data-storybook-frame={context.parameters.layout ?? 'padded'}
```

and one rule addressing both missing constraints:

```css
.sb-main-centered #storybook-root,
[data-storybook-frame]:not([data-storybook-frame='fullscreen']) > * {
  max-width: 100%;
}
```

The diagnostic CSS located the existing brand wrapper structurally; a stable
marker avoids depending on translation or sandbox wrapper nesting in production.
Restrict the fixture cap to direct children and preserve fullscreen application
layouts. Do not force a maximum width on every descendant or hide overflow.

A source audit of **278 CSF files** found **171 outer wrapper declarations in 52
files** with literal widths of at least 288px and no parent-width cap. Of these,
122 occur directly in typed story exports and 49 in shared decorators/helpers.
Common examples are `w-80`, `w-96`, and `w-[400px]`. These are candidates rather
than a count of failing stories. Smaller widths, dynamic wrappers, internal
minimum widths, MDX canvases, and the uninitialized datavis submodule are outside
that count. Centered layout appears in 101 declarations across 93 files.

Representative Chromium measurements using the deployed fixtures:

| Story or presentation             | Viewport | Baseline document width | With shared caps |
| --------------------------------- | -------: | ----------------------: | ---------------: |
| Textarea Default, normal canvas   |    390px |                   448px |            390px |
| AudioPlayer Default               |    390px |                   448px |            390px |
| Tabs Underline                    |    390px |                   464px |            390px |
| QuickLinksCard Default            |    320px |                   384px |            320px |
| Input With Label                  |    320px |                   364px |            320px |
| Select Default                    |    320px |                   344px |            320px |
| Textarea mobile sandbox           |    320px |                   400px |            320px |
| Textarea fullscreen preview       |    320px |                   384px |            320px |
| Tabs Underline, narrower viewport |    320px |                   464px |            349px |

Desktop Textarea retains its 384px width and centered x=408 position at 1200px
with either stylesheet. At 390px, QuickLinksCard and Switch SettingsExample
already fit and retain their dimensions with the caps.

The remaining Tabs overflow at 320px comes from content inside its now-constrained
wrapper. ScheduleCalendar Day View likewise retains overflow and its internal
`min-w-[600px]`; coordinate that work with
[calendar issue #539](https://github.com/mieweb/ui/issues/539). Explicit minimum
widths in CommandPalette, the text translation demo, and ESheet also need separate
review. The shared fix addresses fixture containment, not every control's own
responsive behavior.

These measurements establish a reproducible cause matching the reported Safari
clipping. They are Chromium diagnostics, not completed iOS Safari or WKWebView
validation. No production CSS or component implementation has changed.

## Phase 1 Apply the shared preview constraint and validate Safari

**Objective 1**

- [ ] Storybook is configured and verified for mobile Safari, including the
      reported Textarea case, with repeatable regression coverage.

### Minimal shared fix and catalog coverage

- [ ] Add the stable brand-frame marker and the two shared width constraints
      above. Preserve centered desktop dimensions, fullscreen application
      layouts, pinch zoom, and the navigation behavior fixed by #575/#621.
- [ ] Verify the normal manager canvas, embedded docs playgrounds, mobile sandbox,
      and fullscreen component preview. Ensure the rule reaches the fixture
      through decorator nesting rather than constraining only an outer wrapper.
- [ ] Sweep the catalog for document overflow at 320, 375, 390, and 430 CSS pixels,
      starting with the 52 candidate files and smaller Input/Select wrappers.
      Reuse the common fix where it applies; record intentional
      scrolling and distinguish internal component defects from fixture defects.
- [ ] Recheck Tabs at 320px, explicit minimum-width demos, and the calendar case.
      Link focused follow-up fixes instead of overriding all descendant sizes.
      Verify text entry, long content, focus/blur, touch targets, Select/popover,
      Modal, and a composed form after the shared frame changes.

### Regression coverage and phase exit

- [ ] Add viewport/bounds assertions for Textarea and representative shared-frame
      cases to existing browser coverage. Include sandbox and docs nesting,
      desktop sizing, fullscreen exclusions, and a wider control whose scrolling
      must remain usable. Reuse the existing Appium/XCUITest Safari runner.
- [ ] Verify the original case on an iOS simulator, then a physical iPhone.
      Record build/commit, model, iOS/Safari version, CSS viewport, orientation,
      text/zoom settings, and browser-toolbar/keyboard state. Include expanded
      and collapsed browser controls, rotation, larger text, active-field
      visibility, and native focus/keyboard behavior.
- [ ] For physical-device work, follow the shared iOS testing skill and
      device-session guard: acquire the global device lease, keep sessions short,
      and verify automation/capture teardown and disconnection before release or
      handoff. Resolve any unverified release before further work or handoff.
- [ ] Publish the supported configuration and test matrix in the mobile testing
      guide. Link before/after screenshots, viewport measurements, test results,
      and remaining exceptions from #841. Keep device identifiers and signing
      material out of committed artifacts. Browser emulation remains supplemental
      to native Safari evidence.
- [ ] **Phase 1 exit:** the shared containment change fixes the reported Textarea
      case across Storybook presentations; catalog exceptions are documented or
      linked to focused fixes; regression checks pass; native Safari evidence is
      recorded. A broader Safari configuration change requires a separately
      reproduced defect rather than an assumption from this clipping report.

## Phase 2 Build and validate the Capacitor reference app

**Objective 2**

- [ ] A runnable Capacitor app demonstrates `@mieweb/ui` in both a Storybook
      catalog and an independent bare application page.

Use Phase 1's verified layout and integration guidance as the baseline. Validate
WKWebView separately: Safari success alone does not establish native-app behavior.

### App structure and consumer example

- [ ] Add an isolated Capacitor example, preferably under
      `examples/mobile-capacitor/`, with documented dependencies/scripts, an iOS
      target, and a simple way to switch between catalog and bare-page views.
      Keep example-only tooling outside the library's runtime dependencies.
- [ ] Package the built Storybook catalog for browsing component variants in the
      app. Confirm story assets, navigation, themes, and return to the app shell
      work under the Capacitor origin.
- [ ] Create a separately built bare React page with no Storybook manager, iframe,
      runtime, or decorators. Render Textarea and the same representative controls
      from Phase 1 in a usable form. Share fixture data/composition where helpful
      without importing Storybook into the bare bundle.
- [ ] Consume a built `@mieweb/ui` package through public exports, including
      required CSS, theme/providers, and editor assets. Verify installation from a
      package artifact rather than relying only on Storybook's source aliases.
- [ ] Demonstrate responsive field sizing, viewport and safe-area setup, visible
      focus, keyboard-aware scrolling, and on-screen overlays in the app shell.
      Serve the bare page directly in a browser for Safari comparison.
- [ ] Bundle both views' web assets for the native reference build. Verify the app
      launches and local examples work without a development server or network;
      distinguish optional network-backed stories and development live reload.

### Validation, deployment guidance, and phase exit

- [ ] Run the shared control scenarios in both Capacitor views and the bare Safari
      page. Compare layout, long text, focus/keyboard behavior, rotation, safe
      areas, large text, light/dark themes, and RTL. Reuse the Phase 1 width matrix
      where applicable and document the actual native devices/viewports tested.
- [ ] Add repeatable smoke checks for launching the packaged app, switching views,
      completing the form, and opening/dismissing overlays. Verify the bare page
      builds and runs without Storybook assets or runtime dependencies.
- [ ] Complete iOS simulator coverage before physical-iPhone WKWebView checks.
      Apply the same global lease and verified-release procedure as Phase 1, and
      link screenshots, measurements, build/OS details, and results from #841.
- [ ] Document clean-checkout install, library/package build, catalog and bare-page
      build, Capacitor sync, simulator/device run, signing prerequisites, and
      native build/deployment steps. Keep credentials, signing files, and local
      machine/device settings outside version control.
- [ ] Publish consumer guidance explaining which viewport, CSS, provider, asset,
      safe-area, and keyboard responsibilities belong to the host app. Link the
      example and guidance from Storybook and the mobile testing guide; state the
      tested library revision, supported platforms, and known limitations.
- [ ] **Phase 2 exit:** a clean checkout can produce the documented native build;
      catalog and independent bare-page flows pass the recorded iOS matrix; the
      packaged build works without a development server; consumers have a usable
      example of building and deploying mobile controls.
