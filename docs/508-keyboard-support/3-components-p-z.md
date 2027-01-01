# 508 keyboard / screen reader audit, group 3b (PageHeader to YearTimeline)

Read-only source audit. Paths are relative to `src/components/`. "(unverified)" marks behavior inferred from code that was not run in a browser.

### PageHeader (layout / display)

- **Severity:** Minor
- **Interactive?** no. Renders a title, subtitle, icon and an actions slot.
- **Findings:**
  - S2 `PageHeader/PageHeader.tsx:74` The `<h1>` is hard-coded and there is no `headingLevel` prop. A page that uses PageHeader for sections, or that already has an h1, gets a broken heading outline. RecordHeader already offers `headingLevel`.
  - S3 `PageHeader/PageHeader.tsx:76,83` Title and subtitle use `truncate`. Screen readers still get the full DOM text, but sighted keyboard and low-vision users have no way to see the clipped text: no `title` and no expand.
  - S1 `PageHeader/PageHeader.tsx:66-71` The icon wrapper is not `aria-hidden`, so decorative icons from consumers get announced unless the consumer hides them.
- **Fix outline:** Add `headingLevel` (default h1). Mark the icon slot `aria-hidden`. Offer a wrap or full-text option for long titles.
- **Keyboard test coverage:** none (no test file)

### Pagination (navigation)

- **Severity:** Major
- **Interactive?** yes. First, prev, page-number, next and last buttons.
- **Findings:**
  - K3 `Pagination/Pagination.tsx:157-163,240-247` First, Prev, Next and Last get `disabled` at the ends. If a keyboard user activates Next or Last and reaches the final page, the focused button becomes disabled and focus drops to `<body>` (unverified, standard browser behavior). The same happens with First and Prev on page 1.
  - S4 Changing the page announces nothing. Only `aria-current="page"` moves (`:211`). Neither variant has a live "Page X of Y" region.
  - S1 `Pagination/Pagination.tsx:210` `aria-label={`Go to page ${item}`}` and the SimplePagination labels at `:317,338,329` are hard-coded English and cannot be overridden. The `labels` prop covers only first, prev, next and last.
  - S1 `:160,175` The `aria-label` replaces the sr-only and visible text, which makes the inner `<span className="sr-only">` dead markup. Harmless, but it shows the naming is inconsistent.
  - Good: `<nav aria-label>`, `aria-current="page"`, decorative SVGs hidden, focus-visible ring (`:13`).
- **Fix outline:** Use `aria-disabled` with a no-op instead of `disabled`, or move focus to the current page button after a change. Add a polite live "Page X of Y". Externalize all strings.
- **Keyboard test coverage:** none

### PhiMask (data display / PHI)

- **Severity:** Minor
- **Interactive?** yes. A reveal/hide toggle button for a masked sensitive value.
- **Findings:**
  - S2 `PhiMask/PhiMask.tsx:125-126` The button sets both `aria-pressed` and a label that changes ("Show value"/"Hide value"). The WAI-ARIA APG says a toggle should keep its label fixed when it uses `aria-pressed`, so this reads as "Hide value, toggle button, pressed", which is contradictory.
  - S1 `:16-21` The default toggle name is the generic "Show value". In a patient header with several masked fields (SSN, DOB, MRN), the Buttons list in a screen reader shows identical "Show value" entries. The name should include the field, e.g. "Show SSN".
  - S4 `:109-121,87-91` A reveal swaps the content silently, and `autoHideMs` re-masks silently. The screen reader user has to navigate back to hear the value and is not told when it re-hides.
  - Good: the masked state has sr-only text ("Hidden sensitive value ending in 1234") and the bullets are `aria-hidden`. The toggle has a focus-visible ring.
- **Fix outline:** Keep one fixed label with `aria-pressed`, or drop `aria-pressed` and keep the changing label. Add a `fieldLabel` prop to the toggle name. Optionally move focus to or announce the revealed value.
- **Keyboard test coverage:** partial (`PhiMask/PhiMask.test.tsx` uses clicks only, no keyboard)

### ProductVersion (display)

- **Severity:** Minor
- **Interactive?** optional. Wrapper link (`changelogUrl`) or button (`onClick`).
- **Findings:**
  - S3 `ProductVersion/ProductVersion.tsx:~305-312` (ProductVersionBadge) The environment is cut to 3 characters (`environment.substring(0, 3)`) and the build to 7, with no full text for assistive technology ("sta" is read aloud).
  - S1 `:182-191` The changelog link opens with `target="_blank"` and does not say "opens in new tab".
  - K4 `:176,182-203` The link and button have no focus-visible styles. Only the UA default outline remains, and `hover:opacity-80` has no focus equivalent.
  - S2 `:197-205` The `<button>` wraps a `<div>` (`VersionContent` inline/stacked), which is invalid phrasing content.
- **Fix outline:** Give the badge an sr-only full environment and build, or an `aria-label`. Add a focus-visible ring. Add new-tab text.
- **Keyboard test coverage:** none

### Progress (feedback)

- **Severity:** Minor
- **Interactive?** no. Linear and circular `progressbar`.
- **Findings:**
  - S2 `Progress/Progress.tsx:131-137` The visible label is a `<label>` element that is not tied to any form control. It works through `aria-labelledby` but is semantically odd, so a `<span>` would be better.
  - S3 `:226-245` CircularProgress `variant` (success/warning/danger) is conveyed only by stroke color. No status text reaches assistive technology.
  - S4 Neither variant announces completion. That is fine for a progressbar, but the docs should tell consumers to announce "complete" separately.
  - Good: `role="progressbar"` with min, max and now, `aria-valuetext` support, hidden SVG, and a fallback name.
- **Fix outline:** Swap `<label>` for `<span>`. Let `variant` feed `aria-valuetext`, or document that it should.
- **Keyboard test coverage:** none (n/a)

### PropertyList (data display, label/value; relevant to PatientHeader)

- **Severity:** Major
- **Interactive?** yes when items are `editable` (InlineEdit) or `copyable`. Groups are collapsible.
- **Findings:**
  - S3 `PropertyList/PropertyList.tsx:156-174` with `InlineEdit/InlineEdit.tsx:270-273` For editable rows the value sits inside a button with `aria-label={labels.edit(label)}` ("Edit Email"). That aria-label overrides the button content, so on Tab, and in most browse modes, **the current value is never read**. The screen reader user hears "Edit Email, button" but not the email.
  - S3 `:57-58,165-169` with `InlineEdit.tsx:218-221` An empty value renders as "—", which is read as "em dash" or skipped. For editable empty rows the placeholder is "Click to add", which is mouse-specific wording.
  - K4 `InlineEdit/InlineEdit.tsx:291` The pencil affordance is `opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100`, so it does show on focus. OK.
  - Good: real `<dl>/<dt>/<dd>` pairs (`:140-195`). Hint is linked with `aria-describedby`. Group triggers are wrapped in headings (`:262-270`). The empty-field toggle has `aria-expanded` (`:200`). The copy button has a per-field name.
- **Fix outline:** In InlineEdit, drop `aria-label` and use visible value plus sr-only "Edit {label}" so the name contains the value, or use `aria-describedby`. Make the empty-value text a translatable "Not recorded" for screen readers and "Add" as the action.
- **Keyboard test coverage:** partial (`PropertyList/PropertyList.test.tsx` uses userEvent clicks; no Tab or Enter flow)

### RadialExplorer (marketing / interactive showcase)

- **Severity:** Minor
- **Interactive?** yes. Spoke buttons pick a module, and a detail pane updates.
- **Findings:**
  - K1 `RadialExplorer/RadialExplorer.tsx:205-231,268-287` Each module is rendered twice in the tab order, as a ring or chip button and as a dot button. Two `role="group"` blocks share the same `aria-label` "Modules" (`:169-170,270`, and `:239-240` below lg), so every module costs two Tab stops and is announced twice.
  - S2 `:211,249,275` A mutually exclusive choice is modeled as several `aria-pressed` toggles. Tabs, or a radiogroup with arrow keys, fit better.
  - K5 `:122-139` The auto-advance "attract" loop changes the detail content every `attractMs` and has no pause control (WCAG 2.2.2). It stops only after hover or focus engagement.
  - S1 `:100` The default `hint` is "Hover a module to preview", an instruction that only works with a mouse.
  - K4 `:278-283` Dot buttons have no focus-visible style beyond the UA default. Spokes use outline through `group-focus-visible` (`:358`).
  - S4 `:304` The detail pane is `aria-live="polite"` and re-announces the whole Detail, links included, on every focus move. Verbose.
- **Fix outline:** Make the dots `aria-hidden` with `tabIndex=-1`, or drop them for keyboard. Use the tabs pattern with roving focus. Add a pause button or turn the attract loop off by default. Make the hint text neutral.
- **Keyboard test coverage:** none (`RadialExplorer/RadialExplorer.test.tsx` uses clicks only)

### Rating (+ ReviewCard) (form input / display)

- **Severity:** Pass
- **Interactive?** yes when `onChange` is set. A star radiogroup with roving tabindex.
- **Findings:**
  - Good: `role="radiogroup"` and `role="radio"` with `aria-checked`, roving `tabIndex`, Arrow, Home and End keys with RTL inversion, and a focus-visible ring (`Rating/Rating.tsx:124-166`). Read-only mode is `role="img"` with a label (`:100-101`).
  - S3 `Rating/ReviewCard.tsx:103-105` In relative mode the absolute date exists only in `title`, so hover is the only way to see it. Minor.
  - S2 `Rating.tsx:144` `aria-disabled` sits on the group while the radios are also `disabled`, so disabled radios leave the tab order entirely. Acceptable.
- **Fix outline:** Expose the absolute date as sr-only text, or as visible text on focus.
- **Keyboard test coverage:** good (`Rating/Rating.test.tsx` covers arrow keys and clamping)

### ReadingProgressBar (decorative)

- **Severity:** Pass
- **Interactive?** no. Decorative scroll indicator, `aria-hidden` (`ReadingProgressBar/ReadingProgressBar.tsx:62`).
- **Findings:** none.
- **Fix outline:** n/a
- **Keyboard test coverage:** n/a (`ReadingProgressBar/ReadingProgressBar.test.tsx` asserts `aria-hidden`)

### RecordHeader (header / record summary; sibling of PatientHeader)

- **Severity:** Blocker
- **Interactive?** yes. Back link or button, action buttons, overflow "More actions" Dropdown menu, and meta links.
- **Findings:**
  - K2/K3 `RecordHeader/RecordHeader.tsx:327-345` The overflow menu uses the shared `Dropdown`. In `Dropdown/Dropdown.tsx`, the root menu is portaled to `<body>` (`:656`), focus is moved in only when `searchable` (`:589-592`), and the root `role="menu"` (`:709`) has **no ArrowUp/ArrowDown/Home/End handling** (arrow handling exists only for submenus, `:1178-1260`). Escape closes the menu (`:482`), but `handleClose` (`:435-437`) does not return focus. Result: after a keyboard user opens "More actions", Tab moves to the next element on the page, not the menu. The menu items are reachable only after tabbing past the rest of the page (unverified). **This is the "make it to the menu and read all the items" failure.**
  - S3 `:283-316` Meta items are a single `label` string. The icon that gives each item its meaning (phone, location, calendar) is `aria-hidden` (`:292-297`). The screen reader hears "555-0100" or "Mar 4" with no field name, and the list is a `<ul>`, not `<dl>`, so it has no label/value pairing.
  - K4 `:85-86` `menuLinkClass` uses `focus:outline-none` with only a `focus-visible:bg-muted` background change as the indicator. That is weak and may fail contrast. DropdownItem does the same (`Dropdown.tsx:996-1000`).
  - S3 `:269-273` Badges are plain text. OK, but meaning that depends on color variant alone (e.g. red vs. green "Active") is lost.
  - Good: back control has `aria-label` and a hidden icon. Avatar is `alt=""` because the title names the record. The trigger gets `aria-haspopup`/`aria-expanded` from Dropdown (`Dropdown.tsx:596-601`). Heading level is configurable.
- **Fix outline:** Fix `Dropdown` (shared): on open, focus the first item; add roving Arrow, Home and End keys; return focus to the trigger on close or select; close on Tab. Then all headers inherit the fix. Extend `RecordHeaderMetaItem` with an optional `term` or sr-only label, rendered as `<dl>` or as `<span className="sr-only">{term}: </span>`.
- **Keyboard test coverage:** none (`RecordHeader/RecordHeader.test.tsx` opens the menu by click; no Tab, Arrow or Escape assertions)

### ResizeHandle (internal primitive, window splitter)

- **Severity:** Pass
- **Interactive?** yes. A focusable `role="separator"` changed with arrow keys, Home and End.
- **Findings:**
  - Good: implements the APG window splitter (`ResizeHandle/ResizeHandle.tsx:92-143`): `aria-valuenow/min/max`, label, `tabIndex=0`, focus-visible ring, RTL-aware arrows. The eslint-disables at `:115` (`no-noninteractive-element-interactions`) and `:124` (`no-noninteractive-tabindex`) are justified because a focusable separator is a widget.
  - K2 `:131` Resetting to the default width works only by double-click. There is no keyboard equivalent such as Enter. Minor.
  - S2 `:121` The value is raw pixels with no `aria-valuetext`. Minor.
- **Fix outline:** Map Enter to `onReset`. Optionally add percentage or px valuetext.
- **Keyboard test coverage:** partial (covered indirectly by `SidePanel/SidePanel.test.tsx` "exposes a separator that grows with ArrowLeft")

### ScrollArea (layout)

- **Severity:** Minor
- **Interactive?** focusable scroll container.
- **Findings:**
  - S1 `ScrollArea/ScrollArea.tsx:52` `role="region"` with no required accessible name. An unnamed region is not a landmark, so screen readers announce nothing useful. The name should be a required prop.
  - K1 `:53` It is always `tabIndex=0`, even when the content does not overflow, which adds an empty tab stop. The eslint-disable at `:46/61` (`no-noninteractive-tabindex`) is intentional.
  - K4 There is no explicit focus-visible ring, only the UA default.
- **Fix outline:** Require `aria-label` or `aria-labelledby`. Only set `tabIndex` when it overflows, or document this. Add a focus-visible ring.
- **Keyboard test coverage:** none

### SectionSpyNav (in-page navigation)

- **Severity:** Minor
- **Interactive?** yes. Anchor links to page sections and a CTA.
- **Findings:**
  - K4 `SectionSpyNav/SectionSpyNav.tsx:181-197` Links have no focus-visible styles. The UA outline may be clipped by the `overflow-x-auto` rail (`:176`, unverified).
  - K5 `:154-156` The nav is `sticky top-0 z-30`, so a section heading reached by Tab can sit underneath it (focus obscured). Minor under WCAG 2.0.
  - Good: `<nav aria-label>`, `aria-current="location"`, decorative label and marker hidden.
- **Fix outline:** Add a focus-visible ring inset so it is not clipped. Recommend `scroll-margin-top` on targets.
- **Keyboard test coverage:** none (`SectionSpyNav/SectionSpyNav.test.tsx` uses clicks only)

### Separator (layout)

- **Severity:** Pass
- **Interactive?** no. Decorative `role="none"` by default, or semantic `separator` (`Separator/Separator.tsx:46-47`).
- **Findings:** none.
- **Fix outline:** n/a
- **Keyboard test coverage:** n/a

### Sheet (overlay / modal dialog)

- **Severity:** Major
- **Interactive?** yes. Modal side sheet.
- **Findings:**
  - K3 `Sheet/Sheet.tsx:93` with `hooks/useFocusTrap.ts` The trap focuses the first tabbable element on open and cycles Tab. Neither Sheet nor `useFocusTrap` **restores focus to the opener on close**, so when the sheet unmounts (`:108`), focus falls to `<body>`.
  - S1 `:125-126` `aria-labelledby` always defaults to `${sheetId}-title`, even when no `SheetTitle` is rendered, so it can reference an id that doesn't exist. A dangling `aria-labelledby` doesn't override `aria-label` (name computation falls through to it), so a titleless Sheet that passes `aria-label` is still named. The dialog has **no name** only when there is neither a `SheetTitle` nor an `aria-label`. Set `aria-labelledby` only when a title is rendered.
  - S1 `:263` The close button label "Close" is hard-coded.
  - Good: `role="dialog"`, `aria-modal`, Escape closes (`:95-97`), overlay is `aria-hidden`, close icon hidden, focus-visible ring.
- **Fix outline:** Record `document.activeElement` on open and restore it on close (better in `useFocusTrap` so every overlay gets it). Set `aria-labelledby` only when `aria-label` is absent. Externalize "Close".
- **Keyboard test coverage:** partial (`Sheet/Sheet.test.tsx` covers Escape; no Tab-trap or focus-return test)

### SidePanel (layout / tabbed panel)

- **Severity:** Pass
- **Interactive?** yes. Tabs with Delete to close, hide/show toggle, resize separator, and overlay mode below md.
- **Findings:**
  - Good: labelled `aside`, Tabs pattern, `aria-keyshortcuts="Delete"`, a pointer-only × that is `aria-hidden` plus an sr-only "Close {tab}" button that appears on focus (`SidePanel/SidePanel.tsx:329-343`). Inerts siblings and moves focus in below md. Focus returns to the opener. Escape dismisses the overlay (`:394-400`). The eslint-disable at `:368` is justified.
  - K1 Inherits the Tabs issues below: an extra tab stop on the tablist.
  - S3 `:452` Tab labels are truncated at `max-w-[12rem]`. The full text stays in the DOM for screen readers, with no visual tooltip.
- **Fix outline:** None beyond the Tabs fixes.
- **Keyboard test coverage:** good (`SidePanel/SidePanel.test.tsx` covers Delete, Escape, arrow resize and focus restore)

### Sidebar (+ SidebarProvider) (app navigation)

- **Severity:** Major
- **Interactive?** yes. Nav items, collapsible groups, collapse toggle, mobile drawer, and search.
- **Findings:**
  - S2 `Sidebar/Sidebar.tsx:668-790` `SidebarNavItem` takes `isActive` but never sets `aria-current="page"`. The current page is conveyed only by color and weight.
  - K3/K5 `:183-231` The mobile drawer is hidden only by `translate-x-full` (`:216-220`), so closed off-canvas links **stay in the tab order and accessibility tree**, and focus goes off-screen. When open, it does not move focus in, does not trap, and has no Escape (no key handling in `SidebarProvider.tsx`).
  - S1 `:935-947` SidebarSearch `<input>` has a placeholder but no label or `aria-label`.
  - K2 `:905-929` The global "/" shortcut is a single-character shortcut that cannot be turned off (WCAG 2.1.4; advisory for 508).
  - S3 `:742-756` The badge (e.g. an unread count) is removed from the DOM when the rail collapses, and the collapsed `aria-label` is only `label`, so the count is lost.
  - K4 `:745-752` Nav items have no focus-visible style (UA default). Toggles use `focus:outline-none` with a ring (`:816,862`), which is OK. Strings "Main navigation", "Close navigation", "Expand sidebar" and "Open navigation" are hard-coded (`:227,279,819,865`).
- **Fix outline:** Add `aria-current`. Make the mobile drawer `inert`/`hidden` when closed, and when open treat it as a modal (focus in, trap, Escape, restore focus). Label the search box. Include the badge in the collapsed name.
- **Keyboard test coverage:** partial (`Sidebar/Sidebar.test.tsx` covers disclosure focus restore; no drawer or keyboard tests)

### SiteFooter (marketing layout)

- **Severity:** Major
- **Interactive?** yes. Link groups, social links and a newsletter form.
- **Findings:**
  - S1 `SiteFooter/SiteFooter.tsx:243-256` The newsletter `<input type="email">` has a placeholder but **no label**.
  - K4 `:252-253` The input uses `focus:outline-none` with only a border-color change. With the light variant (`border-white/60`) the indicator is very weak.
  - S4 `:228-235` A successful submit clears the field silently, and "Sending..." (`:270`) is not announced. There is no status region.
  - S1 `:305-317,408-417` External links (`target="_blank"`) show only an `aria-hidden` icon, with no "opens in new tab" text. Social links do have names (`:189`).
  - Good: headings for link groups, logos have alt text, decorative icons hidden.
- **Fix outline:** Add a visually-hidden label, a focus ring and a `role="status"` message. Add sr-only "(opens in new tab)".
- **Keyboard test coverage:** none

### SiteHeader (marketing / app header)

- **Severity:** Blocker
- **Interactive?** yes. Logo, nav, MegaMenuBar, user menu, mobile menu, and the CompactHeader back control.
- **Findings:**
  - S1 `SiteHeader/SiteHeader.tsx:878-892` The CompactHeader back `<a>` and `<button>` are icon-only and have **no accessible name**, so they are read as "link" or "button".
  - K3/S2 `:556-700` MobileMenuPanel is a full-screen overlay with no `role="dialog"`, no focus move on open, no trap, no Escape and no focus return. It renders after the header, so focus stays on the toggle behind the backdrop. Its `<nav>` (`:587`) has no `aria-label`.
  - K2/S2 `:345-438` UserMenu: `aria-haspopup="true"` (meaning menu), but the popup has no `role="menu"` and no menuitems. No Escape, no arrow keys, and outside-close is mouse-only (`mousedown`, `:283-292`). The initials-only avatar (`:367-378`) makes the button's name "JD", with no "Account menu" text.
  - S1 `:73-76` The text-logo `alt` is `${logoAlt} Text` ("Logo Text"), which duplicates and is meaningless. It should be `alt=""` when the name is shown next to it. The letter fallback (`:69`) is read as a bare letter.
  - K4 Nav links, user-menu items and the mobile toggle have no focus-visible styles (`:129-134,409-433,465-470`).
  - Good: `<nav aria-label>`, `aria-current` in the mobile menu, decorative SVGs hidden, `aria-expanded` on toggles.
- **Fix outline:** Add `aria-label` to the CompactHeader back control. Build the mobile menu on Sheet or Modal (focus trap, Escape, restore). Rebuild UserMenu on the shared Dropdown (after the Dropdown fix) or as a disclosure without `aria-haspopup`. Add focus rings.
- **Keyboard test coverage:** none

### Skeleton (loading placeholder)

- **Severity:** Pass
- **Interactive?** no. Every variant is `aria-hidden` (`Skeleton/Skeleton.tsx:69,116,169,221`).
- **Findings:**
  - S4 Loading state is not announced. That is correct for a decorative placeholder, but the docs should tell consumers to set `aria-busy` on the container or add a Spinner/`role="status"`.
- **Fix outline:** Add a docs note, or an optional `loadingLabel` that renders an sr-only status.
- **Keyboard test coverage:** n/a

### SourceTip (citation hovercard)

- **Severity:** Major
- **Interactive?** yes. A `role="button"` span that opens a hover card, or a pinned non-modal dialog with source links.
- **Findings:**
  - S3 `SourceTip/SourceTip.tsx:226-229` The trigger has `aria-label={`${heading} — show source`}`, which **replaces the wrapped text**. Children of `role="button"` are also presentational. A screen reader user hears "Uptime — show source" instead of the cited claim, e.g. "99.98% uptime".
  - K3 `:233-245` The pinned card is portaled to `<body>`. Tabbing past its last link leaves the document end, and blur then closes it (unverified). Focus does return on Escape (`:118-127`).
  - S1 `:229` "show source" is hard-coded English.
  - K4 `:211-231` The trigger span has no focus-visible style (UA default only).
  - Good: Enter/Space pins and moves focus into the dialog, Escape closes and restores focus, focus also opens the card, `aria-expanded` and `aria-haspopup`. The eslint-disable at `:234` is justified.
- **Fix outline:** Keep the children as the name and add a visually-hidden " (show source)" suffix, or put the hint in `aria-describedby`. Externalize strings. Add a focus ring.
- **Keyboard test coverage:** good (`SourceTip/SourceTip.test.tsx` covers focus, Enter, Space, Escape and focus return)

### Sparkline (data viz)

- **Severity:** Major
- **Interactive?** optional. Bars become toggle buttons when `onSelect` is set.
- **Findings:**
  - K1 `Sparkline/Sparkline.tsx:127-139` In interactive mode **every bar is its own tab stop** (30 days means 30 Tab presses). It should be one composite with arrow keys.
  - K5/S3 `:133,145` A bar's label and value are shown only through the native `title` tooltip, which appears on mouse hover only. Sighted keyboard users cannot see values. In read-only mode the bars are not focusable at all.
  - S3 `:143-148` Read-only bars are each `role="img"`, so a screen reader reads N separate images with no summary such as total, range or trend.
  - Good: group label, per-bar names with formatted values, `aria-pressed`, focus ring.
- **Fix outline:** Use a roving tabindex inside a single group or listbox with Left/Right arrows, and show a visible value callout on focus. Add a summary (`aria-describedby`) or a visually-hidden data table.
- **Keyboard test coverage:** partial (`Sparkline/Sparkline.test.tsx` covers click toggle and names; no keyboard)

### Spinner (feedback)

- **Severity:** Pass
- **Interactive?** no. `role="status"` with a label.
- **Findings:**
  - S4 `Spinner/Spinner.tsx:55-63` It has both `aria-label` and the same sr-only text, which can cause double reading. A status region that already has content at mount is often not announced (unverified), so the docs should recommend mounting a live region early.
  - S4 `:150-170` In FullPageSpinner the visible `text` sits outside the status region, so it is not announced.
- **Fix outline:** Drop the `aria-label` and keep the sr-only text. Put FullPageSpinner `text` inside the status.
- **Keyboard test coverage:** none

### StepIndicator (wizard progress)

- **Severity:** Major
- **Interactive?** optional. Step circles are buttons, clickable when `onStepClick` is set.
- **Findings:**
  - S3 `StepIndicator/StepIndicator.tsx:139,141-148,153-154` Step state (completed, upcoming, error) is conveyed only by color and an `aria-hidden` check or icon. The name is "Step 2: Shipping" with no "completed" or "error". `hasError` is color-only.
  - K1/S3 `:136` Steps that cannot be clicked are `disabled` buttons, and in display-only mode all of them are. Disabled buttons drop out of the tab order and are read as "dimmed". The wrong semantics for status information.
  - S2 `:203-207,259-263` Steps are `<div>`s inside `<nav aria-label="Progress">`, not an `<ol>`, so there is no "step 2 of 5" list context. "Progress" is hard-coded. The visible label is duplicated by the button's `aria-label`.
  - K4 `:140` `focus:outline-none` with a `focus:ring-2` replacement. OK.
- **Fix outline:** Render `<ol>` with an `<li>` per step plus sr-only status text ("completed", "current", "error"). Use buttons only for clickable steps and plain text otherwise. Externalize labels.
- **Keyboard test coverage:** none

### Table (data display)

- **Severity:** Blocker
- **Interactive?** optional. Sortable headers.
- **Findings:**
  - S1/S3 `Table/Table.tsx:178-193` The sortable header button has `aria-label={`Sort column ${...}`}`, which **replaces the column name**. The `<th>` accessible name becomes "Sort column ascending", so screen readers announce that as the column header for **every cell in that column**, and every sortable column sounds identical.
  - K1 `:51-53` The responsive wrapper is `overflow-auto` but not focusable and has no region name, so a keyboard-only user cannot scroll a wide table horizontally (unverified for tables with no focusable cells).
  - S2 `:130-147` `TableRow selected` sets only `data-selected` and a background. No `aria-selected` is exposed.
  - S2 `:198-216` There is no `scope` on `<th>`. That is fine for simple tables, but row headers in TableCell have no option.
  - Good: `aria-sort` on `<th>` (`:202-210`), focus-visible ring on the sort button, `<caption>` component, SortIcon hidden.
- **Fix outline:** Drop the `aria-label` and keep the header text as the name, with an optional sr-only hint via `aria-describedby`. `aria-sort` already conveys state. Make the responsive wrapper `tabIndex=0` with `role="region"` and a label when it overflows. Forward `aria-selected` when selected.
- **Keyboard test coverage:** none

### TableOfContents (in-page navigation)

- **Severity:** Major
- **Interactive?** yes. Anchor links to page headings.
- **Findings:**
  - K3 `TableOfContents/TableOfContents.tsx:257-288` The click handler calls `preventDefault()` and then only scrolls. **Focus stays in the TOC**, so the next Tab goes to the next TOC link and the screen reader's reading position does not move to the section (Enter fires the same click, `e.button === 0`).
  - K4 `:344-355` Links have no focus-visible styles (UA default only).
  - S1 `:302` "Table of contents" is hard-coded. A visible `title` (`:303`) is a `<p>`, not tied to the nav's name.
  - `:267` Smooth scrolling ignores `prefers-reduced-motion`.
  - Good: `<nav>`, nested `<ul>`, `aria-current="location"`.
- **Fix outline:** After scrolling, focus the target: set `tabIndex=-1` if needed and call `focus({preventScroll:true})`. Externalize the label and use `aria-labelledby` with the title. Respect reduced motion.
- **Keyboard test coverage:** none

### Tabs (navigation / composite)

- **Severity:** Major
- **Interactive?** yes. Tablist with arrows, Home and End, and manual activation.
- **Findings:**
  - K1 `Tabs/Tabs.tsx:217` `TabsList` has `tabIndex={0}`, so the tablist itself is an **extra tab stop** before the selected tab. Users press Tab once and land on an unnamed "tab list".
  - S2 `:291-292,340-342` The ids `tab-${value}` and `tabpanel-${value}` are not scoped per instance. Two Tabs on one page with common values (e.g. "overview") produce duplicate ids, and the `aria-controls`/`aria-labelledby` links break.
  - S2 `:332-336` Panels that are not selected and not `forceMount` are unmounted, so `aria-controls` points at missing ids.
  - K2 `:290-297` `{...props}` after `onClick` means a consumer `onClick` replaces tab selection. The same applies to `onKeyDown` on TabsList (`:218` and the spread at `:220`), which would remove arrow navigation.
  - Good: roles, `aria-selected`, roving tabindex, RTL arrows, focusable panel with focus ring.
- **Fix outline:** Remove `tabIndex` from the list. Prefix ids with `useId()`. Compose consumer handlers instead of overriding them.
- **Keyboard test coverage:** partial (`Tabs/Tabs.test.tsx` covers ArrowRight and RTL; no Home/End or Tab-order test)

### Timeline (TimelineProgress, TimelineEventList, OrderConfirmation)

- **Severity:** Blocker
- **Interactive?** mostly display. OrderConfirmation is a modal with a "Got It" button.
- **Findings:**
  - S3 `Timeline/Timeline.tsx:171-179` TimelineProgress puts `role="progressbar"` on the wrapper. Progressbar children are presentational, so **all step labels, timestamps and error states are hidden from screen readers**. The user hears only "Timeline progress, 2" with no `aria-valuetext`.
  - K3 `:515-563` OrderConfirmation has `role="dialog" aria-modal="true"` but does not move focus in, does not trap, has no Escape and does not restore focus. `aria-modal` hides the page while focus is still on it. The hard-coded id `order-confirmation-title` (`:520,535`) duplicates when rendered twice. `animate-bounce` (`:529`) ignores reduced motion.
  - S3 `:428-463` TimelineEventList: event type (status, message, assignment) is conveyed only by an `aria-hidden` icon and color. Items are `<div>`s, not a list. `<h4>` is hard-coded. `<time>` has no `dateTime` (`:453`).
  - S3 `:226-268` Step state (completed, current, pending, error) is color and icon only.
  - S1 "No activity yet.", "Order Submitted!", "Got It" and "Timeline progress" are hard-coded.
- **Fix outline:** Render steps as an `<ol>` with sr-only state text, and keep a separate small progressbar, or set `aria-valuetext`="Step 2 of 5: Shipped". Build OrderConfirmation on Modal (focus, trap, Escape, restore). Use `<ol>` for events, add sr-only type text, a configurable heading level and `dateTime`.
- **Keyboard test coverage:** none

### Toast (+ ToastProvider) (live feedback)

- **Severity:** Major
- **Interactive?** yes. Optional action and dismiss buttons.
- **Findings:**
  - K5/S4 `Toast/ToastProvider.tsx:156-159` Toasts auto-dismiss after 5s (7s for errors) through `setTimeout`, with **no pause on hover or focus** and no way to extend the time (WCAG 2.2.1). A toast's action button can vanish before a keyboard user reaches it. There is also no hotkey or landmark to jump to toasts.
  - S4 `Toast/Toast.tsx:159,305-306` Every toast is `role="alert"`, which is assertive even for success or info, and sits inside an `aria-live="polite" aria-atomic="true"` container. Nested live regions plus `aria-atomic` on the stack can re-announce every visible toast on each new one (unverified, screen-reader dependent).
  - K3 Dismissing a toast that has focus, or auto-dismissing it, unmounts the button and focus is lost to `<body>`.
  - S3 `:166-169` Variant (success, error, warning) is conveyed by an `aria-hidden` icon and color only when no `title` is given.
  - `:183,195` The buttons have no `type="button"`.
- **Fix outline:** Pause timers on hover or focus within, and keep toasts that have actions until dismissed. Use `role="status"` for non-errors and `alert` for errors, with no nested live regions and no atomic on the stack. Add sr-only variant text. Move focus sensibly on dismiss.
- **Keyboard test coverage:** none

### Tooltip (overlay)

- **Severity:** Major
- **Interactive?** shows on hover or focus of its child.
- **Findings:**
  - K5 `Tooltip/Tooltip.tsx:405-411,338-342` It opens on focus only if the child can take focus. Wrapping a non-focusable child (text, Badge, icon, truncated value) makes the content **mouse-only**. Nothing enforces or warns about this.
  - K2 There is no Escape to dismiss (no `useEscapeKey`), and `pointer-events-none` (`:432`) means the tooltip cannot be hovered (WCAG 1.4.13; advisory for 508 2.0).
  - S2 `:338-342` `cloneElement` overwrites the child's own `onFocus`, `onBlur` and `aria-describedby`, so a consumer's describedby, such as an error message, is lost while the tooltip is open.
  - S1 The tooltip supplies a description, not a name, so icon-only triggers still need `aria-label`. The docs should say this.
  - Good: `role="tooltip"`, `aria-describedby` wiring, respects reduced motion.
- **Fix outline:** Add Escape, merge handlers and describedby ids, and drop `pointer-events-none` so the tooltip can be hovered. Warn in dev, or add `tabIndex=0`, when the child cannot take focus.
- **Keyboard test coverage:** none (`Tooltip/Tooltip.test.tsx` covers placement and RTL only)

### YChart (story-only wrapper; engine in packages/ychart, out of scope)

- **Severity:** Minor
- **Interactive?** yes, but only in Storybook. It is not exported and does not ship (`YChart/MAINTAINERS.md`).
- **Findings:**
  - S1/K1 `YChart/YChart.stories.tsx:358-427` Accessibility is **patched after render** in the story: it labels generated buttons, hides SVGs, and makes the CodeMirror scroller a focusable region. The engine's own DOM is not accessible, and consumers who promote YChart would not get these fixes.
  - Keyboard access to org-chart nodes and the SVG canvas was not checked (unverified; engine code is out of scope).
- **Fix outline:** Move the normalization into `packages/ychart` before YChart is promoted to a component.
- **Keyboard test coverage:** partial (story `play` waits for the named textbox and focusable region, `:537-546`)

### YearTimeline (display)

- **Severity:** Minor
- **Interactive?** optional. Item titles can be links.
- **Findings:**
  - S2 `YearTimeline/YearTimeline.tsx:331-339` Cadence group titles are styled `<div>`s, not headings, and rows are `<div>`s, not a list. Screen reader users cannot jump between lanes or items.
  - S3 `:382-412` The bar's month span is visual only. Scheduled items have a caption, but the caption is `hidden md:inline` (`:409`, display:none below md, so hidden from screen readers too). The `period` text (`:369`) does cover this in most cases.
  - S3 `:364-371` Period text is colored with the tone color through inline `style`, so contrast is not guaranteed (unverified). The item icon is not `aria-hidden`.
  - K4 `:373-381` Title links have no focus-visible style.
- **Fix outline:** Use headings for lanes and `<ul>/<li>` for rows. Hide the icon. Add a focus ring.
- **Keyboard test coverage:** none

## Group summary

**Counts (32 components):** Blocker 4 · Major 12 · Minor 9 · Pass 7. Pass means no keyboard or screen reader failures; some Pass entries still list minor nits.

- **Blocker:** RecordHeader (overflow menu inherited from Dropdown), SiteHeader, Table, Timeline
- **Major:** Pagination, PropertyList, Sheet, Sidebar, SiteFooter, SourceTip, Sparkline, StepIndicator, TableOfContents, Tabs, Toast, Tooltip
- **Minor:** PageHeader, PhiMask, ProductVersion, Progress, RadialExplorer, ScrollArea, SectionSpyNav, YChart (story-only), YearTimeline
- **Pass:** Rating, ReadingProgressBar, ResizeHandle, Separator, SidePanel, Skeleton, Spinner

**Top cross-cutting patterns**

1. **`aria-label` replaces the content it should describe.** Seen in Table sort headers ("Sort column ascending" becomes the column header), SourceTip ("heading — show source" hides the cited text), InlineEdit/PropertyList ("Edit Email" hides the value), and StepIndicator. This is the main reason label/value data cannot be read. Rule: the visible text is the name, and the action hint goes in sr-only text or `aria-describedby`.
2. **The shared `Dropdown` root menu is not a keyboard menu.** It is portaled to body, moves no focus on open, has no Arrow, Home or End keys, and does not return focus (`Dropdown/Dropdown.tsx:435,589-592,656,709`). RecordHeader inherits this, and PatientHeader probably does too (unverified, audited separately). SiteHeader's UserMenu rebuilds a worse version. Fixing Dropdown once fixes every header's "More actions".
3. **Overlays without the full dialog contract.** `useFocusTrap` never restores focus to the opener (`hooks/useFocusTrap.ts`), which affects Sheet. Hand-rolled overlays (SiteHeader MobileMenuPanel, Timeline OrderConfirmation, Sidebar mobile drawer, SiteHeader UserMenu) lack focus-in, trap, Escape and restore. SidePanel shows the correct pattern. Adding restore to `useFocusTrap` and building the others on Modal or Sheet would close this.
4. **Status and meaning conveyed by color or `aria-hidden` icons only.** RecordHeader meta icons (the field name), StepIndicator and Timeline step state, TimelineEventList type, Toast variant, ProductVersion environment, CircularProgress variant. For PatientHeader and RecordHeader, label/value data should use `<dl>` (as PropertyList does) or sr-only field names. Never rely on an icon as the label.
5. **Focus visibility and stray tab stops.** Many links have no focus-visible style (SiteHeader, SiteFooter, TOC, SectionSpyNav, Sidebar items, ProductVersion, YearTimeline). `focus:outline-none` has weak replacements (DropdownItem/RecordHeader menu links, SiteFooter input). There are extra or excess tab stops: the Tabs tablist `tabIndex=0`, duplicate RadialExplorer dots, one Sparkline stop per bar, and an always-focusable ScrollArea. Focus is lost to `<body>` when the focused control becomes disabled or unmounts (Pagination end buttons, Toast dismiss, TOC never moving focus). Also common: placeholder-only inputs (SidebarSearch, NewsletterForm) and hard-coded English accessible names.

**eslint-disable (jsx-a11y) in this group:** ResizeHandle `:115` (`no-noninteractive-element-interactions`) and `:124` (`no-noninteractive-tabindex`); ScrollArea `:46/61` (`no-noninteractive-tabindex`); SidePanel `:368` and SourceTip `:234` (`no-noninteractive-element-interactions`, Escape handling). All are justified. RadialExplorer `:139` disables `react-hooks/exhaustive-deps`, which is not an a11y rule.

**Keyboard test coverage:** good for Rating, SidePanel and SourceTip. Partial for Tabs, Sheet, Sidebar, PropertyList, Sparkline, PhiMask and ResizeHandle (via SidePanel). None for the rest, including all four Blockers.
