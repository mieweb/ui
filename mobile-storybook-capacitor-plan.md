# Mobile Storybook and Capacitor implementation plan

Make Storybook reliable for evaluating `@mieweb/ui` on iPhone Safari, then ship a
Capacitor reference app that demonstrates the same controls in Storybook and on
an independent application page. Track implementation in
[issue #841](https://github.com/mieweb/ui/issues/841).

This change adds the plan only. All implementation and validation tasks below
remain open. Check a task when its implementation and supporting evidence are
linked from the issue; check each objective only after its phase exit criteria
are met.

## Starting point and scope

The [reported Textarea story](https://ui.mieweb.org/?path=/story/text-inputs-textarea--default)
clips the Notes field at the right edge in the
[original iPhone Safari screenshot](https://github.com/user-attachments/assets/711e7152-d209-4ae5-8826-8551238abd24).
The screenshot does not establish the root cause. The Default story's fixed
`w-96` wrapper is a candidate to investigate alongside the manager, iframe,
decorators, and component sizing.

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

## Phase 1 Configure and validate Storybook on mobile Safari

**Objective 1**

- [ ] Storybook is configured and verified for mobile Safari, including the
      reported Textarea case, with repeatable regression coverage.

### Investigation and fixes

- [ ] Reproduce the linked production story and the current local static build.
      Record build/commit, device model, iOS/Safari version, CSS viewport,
      orientation, text/zoom settings, and keyboard/browser-toolbar state.
- [ ] Compare the normal manager canvas, mobile sandbox, and fullscreen preview.
      Measure field bounds and document overflow to distinguish story-wrapper,
      decorator, manager/iframe, and component problems before choosing a fix.
- [ ] Audit viewport metadata in both manager and preview documents, responsive
      widths/padding, dynamic viewport heights, safe areas, and toolbar changes.
      Preserve the navigation behavior fixed by #575/#621 and user pinch zoom.
- [ ] Correct the confirmed sizing/configuration problems. Textarea and ordinary
      form controls must fit their available width without clipped content or
      unintended horizontal page scrolling; do not mask defects by globally
      hiding overflow. Document intentional scrolling for wider controls.
- [ ] Exercise text entry, long content, focus/blur, keyboard open/close, scrolling
      to the active field, touch targets, and overlay placement. Include Textarea,
      Input, Select/popover, Modal, and a composed form with accessible labels.

### Regression coverage and phase exit

- [ ] Add meaningful viewport/bounds and interaction assertions to the existing
      browser and Appium/XCUITest suites, starting with the Textarea clipping case.
      Reuse existing infrastructure rather than introduce a second Safari runner.
- [ ] Cover 320, 375, 390, and 430 CSS-pixel portrait widths in browser checks,
      plus landscape. Validate representative iPhone Safari sizes natively with
      browser controls expanded/collapsed, keyboard open/closed, rotation, and
      larger text. Include desktop and existing navigation regression checks.
- [ ] Run native Safari on an iOS simulator first, then verify a physical iPhone's
      keyboard, focus zoom, safe areas, and toolbar behavior. Browser emulation is
      supplemental evidence, not a substitute for native Safari testing.
- [ ] For physical-device work, follow the shared iOS testing skill and
      device-session guard: acquire the global device lease, keep sessions short,
      and verify automation/capture teardown and disconnection before release or
      handoff. Resolve any unverified release before further work or handoff.
- [ ] Publish the supported configuration and test matrix in the mobile testing
      guide. Link before/after screenshots, viewport measurements, test results,
      and known gaps from #841. Keep device identifiers and signing material out
      of committed artifacts.
- [ ] **Phase 1 exit:** the reported Textarea case fits and remains usable in all
      three Storybook presentations at the tested sizes; regression checks pass,
      native Safari evidence is recorded, and remaining limitations are explicit.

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
