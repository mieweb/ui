# 508 keyboard / screen reader audit: components A (Accordion through OrbitRing)

Scope: 32 component folders under `src/components/`. Source read directly; line numbers are from `main` at 6d4fbed7. Nothing was run in a browser, so screen reader output is inferred from markup and marked "(unverified)" where it matters.

**Relevance to PatientHeader:** `PatientHeader.tsx` imports `Avatar`, `Badge` and `Modal` from this group, and its stories put `CountBadge`s in the `actions` slot. The CountBadge popover and its row-action menu (Blocker below) are the main reason a keyboard user cannot reach the patient-header menus today.

---

### Accordion — base / disclosure

- **Severity:** Pass
- **Interactive?** yes. Expands and collapses stacked panels.
- **Findings:**
  - K1/S2 Accordion/Accordion.tsx:223-230: native `<button>` inside a heading, with `aria-expanded` and `aria-controls`. The panel is `role="region"` and `aria-labelledby` (258-263). Collapsed panels use `aria-hidden` and `inert`, so they are skipped correctly.
  - K4 Accordion/Accordion.tsx:233: has a focus-visible ring.
  - K2 (optional APG): there is no ArrowUp/ArrowDown/Home/End movement between headers. APG lists this as optional.
- **Fix outline:** Optional: add arrow, Home and End movement between headers.
- **Keyboard test coverage:** partial. Accordion/Accordion.test.tsx checks ARIA wiring and inert, but has no key events.

### Alert — base / feedback

- **Severity:** Minor
- **Interactive?** only the optional dismiss button.
- **Findings:**
  - S4 Alert/Alert.tsx:73: every variant gets `role="alert"`, including static `default` and `info` banners. Each one is announced assertively when it mounts, which is noisy on a page with several. Callers can already override it (`role="status"` is spread after the default), but the default is assertive and the docs don't say so.
  - S3 Alert/Alert.tsx:16-24: the variant (success, warning, danger) is shown only by color and a caller-supplied icon. There is no visually hidden "Warning:" or "Error:" prefix.
  - S2 Alert/Alert.tsx:~120: `AlertTitle` is hard-coded as `h5`, which can break the heading outline.
  - Pass: the dismiss button has `aria-label` and a focus-visible ring (86-98).
- **Fix outline:** Document the `role` override (`role="status"` for non-urgent variants) and consider defaulting non-danger variants to `status`. Add an optional visually hidden variant prefix. Let callers set the heading level.
- **Keyboard test coverage:** none (no test file).

### AlertDialog — base / overlay

- **Severity:** Minor
- **Interactive?** yes. A confirmation dialog built on Modal.
- **Findings:**
  - Pass K3 AlertDialog/AlertDialog.tsx:154-166: captures the opener and restores focus to it, and gives initial focus to Cancel for destructive dialogs. It sets `role="alertdialog"` and is labelled and described.
  - K2 AlertDialog/AlertDialog.tsx:212-213: `closeOnEscape={false}`. APG expects Escape to cancel an alertdialog. Users can still Tab to Cancel, so this is a convenience gap rather than a trap.
  - S4 AlertDialog/AlertDialog.tsx:221: the busy state sets only `aria-busy` and a loading button. Whether the change is announced is (unverified).
- **Fix outline:** Map Escape to Cancel when `hideCancel` is false.
- **Keyboard test coverage:** good. AlertDialog/AlertDialog.test.tsx covers focus on open and return to the opener.

### AppHeader — base / layout

- **Severity:** Major
- **Interactive?** yes. Brand, search trigger, icon buttons and the user-menu trigger.
- **Findings:**
  - S2 AppHeader/AppHeader.tsx:374-384: `AppHeaderUserMenu` takes an `isOpen` prop but renders no `aria-expanded` and no `aria-haspopup`. A screen reader user cannot tell this button opens a menu.
  - S1/S3 AppHeader/AppHeader.tsx:396-421: the user-menu name is the image alt plus the name plus the email, so on large screens it reads "Jane Doe Jane Doe jane@…". On small screens without an avatar it reads only the initials ("JD").
  - S3 AppHeader/AppHeader.tsx:234-247: `AppHeaderIconButton` has `aria-label={label}`, which overrides its contents. The badge count (e.g. "5" unread) is never announced. `isActive` is not exposed through `aria-pressed` or `aria-current`.
  - S2 AppHeader/AppHeader.tsx:301-327: the search trigger has no `aria-haspopup="dialog"` and no `aria-keyshortcuts`. Its accessible name includes the placeholder and the "Ctrl+K" kbd text.
  - S3 AppHeader/AppHeader.tsx:107: the brand name uses `hidden sm:block`, so on mobile it is removed from the accessibility tree as well as from view. It then depends on the logo having alt text.
  - K4 AppHeader/AppHeader.tsx:229,382: uses `focus:outline-none` with a `focus:ring`, which works. The search button (308-315) has no focus style of its own and falls back to the browser outline.
- **Fix outline:** Add `aria-haspopup="menu"` and `aria-expanded={isOpen}` to the user menu, and give it a single clean accessible name (`aria-label` of name plus "account menu", with the visible text `aria-hidden`). Build the icon-button name from the label and the count (e.g. "Notifications, 5 unread"), and add `aria-pressed` or `aria-current` for `isActive`. Add a focus-visible ring to the search trigger.
- **Keyboard test coverage:** none.

### Avatar — base / display

- **Severity:** Minor
- **Interactive?** no.
- **Findings:**
  - S1 Avatar/Avatar.tsx:97-101: the image falls back to alt="Avatar" when there is no name. With an initials fallback (104-107) the text "JD" is read with no full name. The generic icon fallback (108-109) is `aria-hidden` and leaves no name at all.
- **Fix outline:** When rendering initials or the icon, add `role="img"` and `aria-label={name}` on the root. Allow `alt=""` for decorative use, as today.
- **Keyboard test coverage:** none.

### AvatarGroup — base / display

- **Severity:** Pass
- **Interactive?** optional. Each avatar can be a button.
- **Findings:**
  - Pass S1/S3 AvatarGroup/AvatarGroup.tsx:131,188-216: the list has an `aria-label`, each avatar is a button or `role="img"` with a name and presence label, and the "+N" overflow label lists the hidden names (line 126). It has a focus-visible outline (78).
  - K5 AvatarGroup/AvatarGroup.tsx:191,201,215: `title` tooltips are mouse-only, but the same text is in `aria-label`. Minor.
- **Fix outline:** None required.
- **Keyboard test coverage:** none. AvatarGroup.test.tsx has no key events.

### Badge — base / display

- **Severity:** Minor
- **Interactive?** only the optional remove button.
- **Findings:**
  - S1 Badge/Badge.tsx:96,119: the remove button defaults to the generic label "Remove". A list of chips then reads "Remove, Remove, Remove". The JSDoc asks callers to pass a label, but the default does not include the badge text.
  - S3: variant color (success, danger and so on) carries meaning only if the badge text itself states it. The text usually does.
- **Fix outline:** Default `removeLabel` to `Remove ${children}` when `children` is a string.
- **Keyboard test coverage:** none. Badge.test.tsx has no key events.

### Breadcrumb — base / navigation

- **Severity:** Major
- **Interactive?** yes. A list of links.
- **Findings:**
  - K1/S3 Breadcrumb/Breadcrumb.tsx:68,97-103: with `maxItems`, the hidden crumbs are removed from the DOM. The ellipsis is a plain `<span>...</span>`, so no user can reach or hear those ancestors, and a screen reader reads "dot dot dot".
  - S2 Breadcrumb/Breadcrumb.tsx:104,162: any non-last item without an `href` also gets `aria-current="page"`, so several crumbs can claim to be the current page.
  - S1 Breadcrumb/Breadcrumb.tsx:80: `aria-label="Breadcrumb"` is hard-coded English.
  - Pass: `nav` > `ol` > `li`, `aria-hidden` separators, a focus-visible ring on links (106).
- **Fix outline:** Make the ellipsis a button that expands the hidden items (or a disclosure menu listing them), with `aria-label` "Show N more". Set `aria-current` only on the last item. Add a `label` prop.
- **Keyboard test coverage:** none.

### CalendarHeatmap — data-vis

- **Severity:** Minor
- **Interactive?** optional. Day cells are buttons when `onDayClick` is set.
- **Findings:**
  - Pass K2 CalendarHeatmap/CalendarHeatmap.tsx:151-171,182,234-240: when interactive it uses `role="grid"` with a roving tabindex and arrow keys (RTL-aware), and each cell has an sr-only label (date and value).
  - K2 CalendarHeatmap/CalendarHeatmap.tsx:155-164: no Home/End/PageUp/PageDown keys, and arrows stop silently at the range edges.
  - K5 CalendarHeatmap/CalendarHeatmap.tsx:247: in non-interactive mode, sighted keyboard users can read the day detail only from a `title` tooltip, which needs a mouse. Screen reader users get the sr-only text.
  - S3 CalendarHeatmap/CalendarHeatmap.tsx:260: the legend is `aria-hidden`. That is acceptable because each cell carries its value.
- **Fix outline:** Add Home/End (start and end of week) and PageUp/PageDown (month).
- **Keyboard test coverage:** partial. CalendarHeatmap.test.tsx:79-84 covers arrows.

### Card — base / layout

- **Severity:** Major
- **Interactive?** styling only. `interactive` adds hover and focus styles but no behavior.
- **Findings:**
  - K1 Card/Card.tsx:27-33: `interactive` adds `focus-visible:ring` but no `tabIndex`, role or key handler. Consumers attach `onClick` to a `<div>`, which is unreachable by keyboard. Confirmed downstream: ServiceCard/ServiceCard.tsx:266-272 (`AddServiceCard`, a keyboard Blocker) and OrderCard/OrderCard.tsx:176-178.
  - K1/S2 Card/Card.tsx:463-504: `CardCollapsible` hides collapsed content with `grid-rows-[0fr] opacity-0` only. Its links and buttons stay tabbable and are read while collapsed. It has no `aria-controls`.
  - S3 Card/Card.tsx:544-561: `CardStat` shows the trend sign only through color and arrow rotation. The arrow is `aria-hidden` and the text is `Math.abs(value)%`, so "down 12%" is read as "12%".
  - S4 Card/Card.tsx:126,135-142: the loading overlay is three bouncing dots with no text. Children underneath stay focusable.
  - S3 Card/Card.tsx:129-133: the `accent` color bar is `aria-hidden`, so any meaning it carries is lost.
- **Fix outline:** Provide an actionable card pattern (`CardAction` button or link overlay, or `as="button"` support when `onClick` is set) and lint for `<Card onClick>`. Add `inert` and `aria-hidden` (or `hidden`) and `aria-controls` to the collapsed CardCollapsible region. Add a visually hidden "increase" or "decrease" to CardStat and a `role="status"` loading label.
- **Keyboard test coverage:** none.

### ClampedText — base / text

- **Severity:** Minor
- **Interactive?** yes. A Show more / Show less toggle.
- **Findings:**
  - Pass S3 ClampedText/ClampedText.tsx:85-99: clamping is CSS-only, so the full text is always in the accessibility tree.
  - K4 ClampedText/ClampedText.tsx:107: the toggle has no focus-visible style (browser default only) and an 11px target.
  - Pass S2 ClampedText/ClampedText.tsx:102-110: the toggle keeps `aria-expanded`, and a changing "Show more" / "Show less" label is acceptable for a disclosure button. `aria-controls` is optional.
- **Fix outline:** Add a focus-visible ring and a larger target. Optionally add `aria-controls`.
- **Keyboard test coverage:** none. The test has an eslint-disable for a click-only div in a fixture (ClampedText.test.tsx:69).

### CollabStatus — app chrome / status + popover

- **Severity:** Major
- **Interactive?** yes. A status chip that opens a portaled log panel.
- **Findings:**
  - S3 CollabStatus/CollabStatus.tsx:322-331,347: in the default non-compact mode, the trigger's `aria-label` is the static "Live-sync status — open the update log". This overrides the visible "Live"/"Connecting…", the attention text ("Unsaved changes") and who is editing. Screen reader users never hear the connection state.
  - K1/K3 CollabStatus/CollabStatus.tsx:382-390: the panel is portaled to `<body>` with `role="dialog"`, and focus is not moved into it on open. Tab from the trigger goes to the next element on the page, so the wrap and close buttons and the scrollable log (`max-h-72 overflow-y-auto`, 508) are effectively unreachable by keyboard. Escape does close it and returns focus (292-296).
  - S2 CollabStatus/CollabStatus.tsx:341-348: no `aria-haspopup="dialog"`. With `showLog={false}` the trigger is `disabled`, so it is not focusable (still readable in browse mode).
  - S4: no live announcement when the connection drops or recovers.
- **Fix outline:** Keep the visible status in the name (use `aria-describedby` for the "open the update log" hint). On open, move focus into the panel, or render it after the trigger in the DOM. Add `aria-haspopup="dialog"`. Add a polite live region for connected/disconnected changes.
- **Keyboard test coverage:** none. CollabStatus.test.tsx has no key events.

### Collapsible — base / disclosure

- **Severity:** Pass
- **Interactive?** yes. Disclosure primitive.
- **Findings:**
  - Pass K1/S2 Collapsible/Collapsible.tsx:141-157,194-204: native button with `aria-expanded` and `aria-controls`. Content is unmounted, or `hidden` with `forceMount`.
  - K4 Collapsible/Collapsible.tsx:154: the trigger is unstyled (`cn(className)`), so the focus style depends on the consumer.
  - S2 Collapsible/Collapsible.tsx:147: when closed (not force-mounted), `aria-controls` points to an id that is not in the DOM. Harmless.
- **Fix outline:** Optionally ship a default focus-visible ring.
- **Keyboard test coverage:** none. Collapsible.test.tsx has no key events.

### CommandPalette — app chrome / overlay + combobox

- **Severity:** Blocker
- **Interactive?** yes. A ⌘K search dialog with a result list.
- **Findings:**
  - S2 CommandPalette/CommandPalette.tsx:366-376: the container has no `role="dialog"`, no `aria-modal` and no label.
  - S1/S2 CommandPalette/CommandPalette.tsx:384-398: the input is labelled only by its placeholder. Results have no combobox/listbox/option roles, no `aria-activedescendant` and no `aria-selected`. Arrow keys change only a background color, so screen reader users hear nothing as the selection moves (Blocker).
  - K2/K5 CommandPalette/CommandPalette.tsx:296-317: Tab and Shift+Tab in the input are `preventDefault`ed and used to cycle category filters. Keyboard users can never Tab to the clear button, the filter buttons or the results. Only Escape leaves.
  - K3 CommandPalette/CommandPalette.tsx:247,253: there is no focus trap. Focus is set by a 50 ms `setTimeout` plus `autoFocus` (eslint-disable at 391). Focus is not returned to the opener on close.
  - S4 CommandPalette/CommandPalette.tsx:411,466-476: the loading spinner, "No results" and result counts are not in a live region.
  - S2/K4 CommandPalette/CommandPalette.tsx:420-447,545-556: the active category has no `aria-pressed`. Items and filters have no focus-visible style. The `renderItem` path (518-532) wraps caller content in `role="button" tabIndex=0`, which nests interactive content.
- **Fix outline:** Rebuild on the APG combobox pattern: `role="combobox"` input with `aria-controls`, `aria-expanded` and `aria-activedescendant`; `role="listbox"` and `role="option"` with `aria-selected`; group labels. Wrap it in Modal (or `useFocusTrap`) with a label, and restore focus on close. Stop hijacking Tab; move category cycling to a different key (e.g. Ctrl+←/→) or make filters a tablist. Add a polite live region for result count and loading.
- **Keyboard test coverage:** partial. CommandPalette.test.tsx:103 covers arrows and Enter, with no screen reader semantics.

### CompletenessMeter — data display

- **Severity:** Pass
- **Interactive?** optional. Missing-field buttons.
- **Findings:**
  - Pass: the Progress bar has `srLabel` and `valueText` (CompletenessMeter.tsx:81-87, via Progress `role="progressbar"`). The group is labelled (110-111). Missing fields are a `<ul>` of real buttons with a focus-visible ring (129-143).
- **Fix outline:** None.
- **Keyboard test coverage:** none (not needed).

### ConnectionStatus — app chrome / status + overlay

- **Severity:** Major
- **Interactive?** yes. Blocking overlays with Reload, Later and Update buttons. The badge and bar are display-only.
- **Findings:**
  - K3 ConnectionStatus/ConnectionStatus.tsx:122-126,218-222: `ConnectionStatusOverlay` and `UpdateAvailableOverlay` are full-screen `role="alertdialog"` elements with no `aria-modal`, no focus moved to the action, no focus trap and no Escape. Keyboard focus stays on now-covered page controls behind the overlay.
  - S3 ConnectionStatus/ConnectionStatus.tsx:342-343,429-437: `ConnectionStatusBadge` with `showLabel={false}` is a color-only dot with no text or `aria-label`.
  - S4 ConnectionStatus/ConnectionStatus.tsx:122-126,387: the live regions are conditionally mounted (the component returns null when connected), so the first announcement may be missed (unverified). `aria-live="assertive"` on the whole overlay plus the changing "Retry attempt #N" text (148) may re-announce on every retry.
  - S1: all strings are hard-coded English ("Reload", "Later", "Connection status").
  - K4 ConnectionStatus/ConnectionStatus.tsx:~165,~250-265: buttons have no focus-visible ring (browser default only).
- **Fix outline:** Render the overlays through Modal (or `useFocusTrap`) with `aria-modal`, initial focus on the primary action, and focus restored afterwards. Add `role="img"` and `aria-label` (or sr-only text) to the dot-only badge. Keep a persistent `role="status"` region mounted and change only its text.
- **Keyboard test coverage:** none.

### CookieConsent — app chrome / banner

- **Severity:** Major
- **Interactive?** yes. Accept, Decline, Customize and policy links.
- **Findings:**
  - K3 CookieConsent/CookieConsent.tsx:153-157,301-303: a non-modal `role="dialog"` banner that never receives focus. Keyboard users must Tab through the whole page to reach the buttons if the host renders it late in the DOM (unverified, depends on placement). There is no Escape handling.
  - S4 CookieConsent/CookieConsent.tsx:156: `aria-live="polite"` on the dialog root re-reads the full banner text on any change.
  - K4 CookieConsent/CookieConsent.tsx:~230-262: buttons and links have no focus-visible style.
  - S1: hard-coded "Cookie consent" label and the "By using … you are agreeing" sentence.
- **Fix outline:** Move focus to the banner (or its heading) on first show, or document that it must be rendered first in the body. Remove `aria-live` from the dialog root. Add focus rings and a `labels` prop.
- **Keyboard test coverage:** none.

### CountBadge — data display / popover + menu (used by PatientHeader)

- **Severity:** Blocker
- **Interactive?** yes. A badge button opens a portaled item table, and each row has a "⋯" action menu.
- **Findings:**
  - K1/K3 CountBadge/CountBadge.tsx:781-791: the item popover is portaled to `<body>`, and focus is not moved into it. Tab from the badge goes to the next control on the page, so the table rows and the row action buttons cannot be reached by keyboard. In PatientHeader this is the item list behind every count badge.
  - K2/K3 CountBadge/CountBadge.tsx:262-306: `RowActionMenu` uses `role="menu"` and `role="menuitem"`, but focus is not moved to the first item. It has no ArrowUp/ArrowDown/Home/End, Escape (240) does not return focus to the "⋯" button, and the menu is portaled, so the menu items are not reachable by Tab either. The share menu in the view modal (504-570) has the same problem.
  - S2 CountBadge/CountBadge.tsx:754-768: the badge has `aria-expanded` but no `aria-haspopup` or `aria-controls`. The popover has no role or accessible name (346-358, eslint-disable `no-static-element-interactions` at 347).
  - K3 CountBadge/CountBadge.tsx:~795-830: Delete and Edit open a Modal from a menu item that has already unmounted. Modal does not restore focus (see Modal), so focus is lost to `<body>` on close.
  - S3 CountBadge/CountBadge.tsx:409-418: the status dot is accompanied by text. Pass.
  - K4 CountBadge/CountBadge.tsx:289-299: menu items have no focus style.
- **Fix outline:** Move this onto a shared popover/menu primitive: focus into the popover on open (or make it a `role="dialog"` with `aria-labelledby`), with Tab cycling or a trap, Escape closing it and focus returning to the badge. Implement the APG menu-button keyboard model for row actions, or use plain buttons without `role="menu"`. Restore focus to the badge after the edit or delete modal closes.
- **Keyboard test coverage:** none. CountBadge.test.tsx tests only positioning.

### DockablePanel — overlay / panel

- **Severity:** Pass
- **Interactive?** yes. A modal or docked editing panel.
- **Findings:**
  - Pass K3/S4 DockablePanel/DockablePanel.tsx:159,178,183,248,325: background `inert` when full, a Tab trap, Escape (docked-aware), focus parked on restore, and an announced collapse in a live region.
  - S1 DockablePanel/DockablePanel.tsx:286,302: "Restore", "Collapse to dock", "Discard" and "Close" are hard-coded English.
  - eslint-disable `no-noninteractive-element-interactions` at 235 is for the dialog's Tab-trap `onKeyDown`, which is legitimate.
- **Fix outline:** Externalize the labels.
- **Keyboard test coverage:** good. DockablePanel.test.tsx covers focus, Escape and restore.

### ErrorPage — page template

- **Severity:** Minor
- **Interactive?** yes. Action buttons and links.
- **Findings:**
  - S3 ErrorPage/ErrorPage.tsx:174-180: the large error code ("404") is a bare `<div>` before the `<h1>`, read as "404" with no context.
  - S1 ErrorPage/ErrorPage.tsx:399-405: the "Check Status Page →" link opens a new tab (`target="_blank"`) with no warning, and the "→" is read aloud. The link has no focus style.
  - S1: "Take Me Home" and "Go Back" (222) are hard-coded English.
- **Fix outline:** Fold the code into the heading or label it ("Error 404"). Add "(opens in new tab)" as sr-only text and `aria-hidden` the arrow. Externalize the labels.
- **Keyboard test coverage:** none.

### FilterSummaryBar — data display / status

- **Severity:** Minor
- **Interactive?** yes. The Clear all button.
- **Findings:**
  - S4 FilterSummaryBar/FilterSummaryBar.tsx:83,104-108: there is a `role="status"` region, but the whole component returns null when idle. The first filter change mounts the region with content already in it, which screen readers often do not announce (unverified).
  - K3 FilterSummaryBar/FilterSummaryBar.tsx:150-160: activating "Clear all" removes the bar (and the focused button), so focus falls to `<body>`.
- **Fix outline:** Keep a persistent, empty status region mounted. After Clear all, move focus to a caller-provided target (e.g. the search input).
- **Keyboard test coverage:** none.

### FloatingWindow — overlay / window

- **Severity:** Major
- **Interactive?** yes. A modal or draggable window with Minimize, Pop-out and Close.
- **Findings:**
  - K3 FloatingWindow/FloatingWindow.tsx:196-197: the non-draggable mode sets `aria-modal="true"` over a backdrop, but there is no focus trap, no initial focus, no Escape and no focus return. Tab walks into the page behind it.
  - K2 FloatingWindow/FloatingWindow.tsx:230,238,257: dragging and resizing are `onMouseDown` only, with no keyboard alternative (e.g. arrow keys on a focused handle, or a "Move/Resize" menu).
  - K3 FloatingWindow/FloatingWindow.tsx:190,272: Minimize unmounts the window while focus is inside it, so focus is lost to `<body>`. MinimizedWindow does not receive focus.
  - S1 FloatingWindow/FloatingWindow.tsx:384: MinimizedWindow's "Close" does not say which window. The `Square` icon (~371) is not `aria-hidden`.
  - Pass: the body region is focusable for scrolling (`tabIndex=0`, 311, with eslint-disable `no-noninteractive-tabindex` at 306).
- **Fix outline:** Reuse `useFocusTrap` and `useEscapeKey` in modal mode and restore focus to the opener. Move focus to the MinimizedWindow restore button on minimize. Add keyboard move/resize (arrow keys with a modifier) or document it as non-essential.
- **Keyboard test coverage:** none. FloatingWindow.test.tsx tests clicks only.

### FreshnessBadge — data display

- **Severity:** Minor
- **Interactive?** no.
- **Findings:**
  - S3 FreshnessBadge/FreshnessBadge.tsx:151-152: the level (fresh, aging or stale) is conveyed only by color and an `aria-hidden` icon. The text is just "Reviewed 12d ago". "12d" is read as "12 d" (68), and the exact date is not available.
  - Pass FreshnessBadge/FreshnessBadge.tsx:180-186: `FreshnessDot` has `role="img"` and an `aria-label` that includes the level.
- **Fix outline:** Add the level as sr-only text, use the full "12 days ago" or `Intl.RelativeTimeFormat` for spoken text, and wrap the date in `<time dateTime>`.
- **Keyboard test coverage:** none (not needed).

### Globe — showcase / data-vis (separate entry)

- **Severity:** Blocker
- **Interactive?** yes, mouse only. Clicking points opens a callout.
- **Findings:**
  - K1 Globe/Globe.tsx:300-335: points are rendered in a WebGL canvas (`react-globe.gl`), and hover and click are the only way to select one. Keyboard users cannot select points or open the callout.
  - S3 Globe/Globe.tsx:293-298: the frame has no `role="img"`, `aria-label` or text alternative (e.g. a list or table of locations). Screen reader users get nothing.
  - Pass Globe/Globe.tsx:404,436: the callout is a `role="status"` region with a labelled Dismiss button.
- **Fix outline:** Add an accessible label and a visually hidden (or toggleable) list of points with buttons that call `select(p)`. Mark the canvas `aria-hidden`. If the globe is purely decorative, say so and `aria-hidden` the whole thing.
- **Keyboard test coverage:** none.

### GlossaryTooltip — base / popover

- **Severity:** Minor
- **Interactive?** yes. Hover or focus preview; click or Enter pins a definition card.
- **Findings:**
  - Pass K3 GlossaryTooltip/GlossaryTooltip.tsx:130-148,240-245,286: Enter or Space pins, focus moves into the non-modal dialog, Escape closes and returns focus. This is one of the better popover implementations in the group.
  - S3/K5 GlossaryTooltip/GlossaryTooltip.tsx:253-260,282: for linked terms (`href`), Enter navigates and does not pin. The definition card is shown only on focus, is portaled, and is not tied by `aria-describedby`. Screen reader users hear "link, expanded, has popup dialog" but not the definition, and cannot reach links inside the card (unverified).
  - eslint-disable `no-noninteractive-element-interactions` (283) is justified (Enter/Escape on the focused dialog).
- **Fix outline:** For linked terms, add `aria-describedby` to the definition text, or a separate small "define" button that pins.
- **Keyboard test coverage:** good. GlossaryTooltip.test.tsx:108-137 covers Enter, focus and Escape.

### KeyboardShortcutsOverlay — overlay / help

- **Severity:** Minor
- **Interactive?** yes, through Modal.
- **Findings:**
  - K3: inherits Modal's missing focus return (see Modal).
  - S3 KeyboardShortcutsOverlay/KeyboardShortcutsOverlay.tsx:79: symbol keys (`⌘`, `↓`, `⇧`) inside `<kbd>` are read inconsistently by screen readers (often "place of interest sign" or nothing). There is no spoken alternative.
  - S1 KeyboardShortcutsOverlay/KeyboardShortcutsOverlay.tsx:159: passes both `aria-label` and a ModalTitle. This is redundant but harmless.
- **Fix outline:** Map common symbols to `aria-label` text ("Command", "Down arrow") on `Kbd`.
- **Keyboard test coverage:** partial. The test covers Escape only.

### LoadingPage — feedback / page + overlay

- **Severity:** Major
- **Interactive?** no, but LoadingOverlay covers interactive content.
- **Findings:**
  - K1/K3 LoadingPage/LoadingPage.tsx:276-298: `LoadingOverlay` paints over `children` but does not set `inert` or `aria-busy`. Keyboard and screen reader users can still Tab into and activate the controls that are visually blocked while saving.
  - S4 LoadingPage/LoadingPage.tsx:126-133,438: the indeterminate `LoadingBar` and `PulseIndicator` have no role or text. With `indicator="bar"` or `"pulse"`, nothing announces loading. The `message` `<p>` (219, 289) is not in a status region.
  - S4 LoadingPage/LoadingPage.tsx:65-66 plus Spinner: Spinner already announces "Loading", and the visible message is separate, so screen readers can hear "Loading" with no context.
- **Fix outline:** In LoadingOverlay, set `inert` and `aria-busy` on the children wrapper while loading and put the spinner and message in one `role="status"`. Give the indeterminate bar `role="progressbar"` with no `aria-valuenow`, and feed `message` into the Spinner label.
- **Keyboard test coverage:** none.

### MegaMenu — navigation / menu-like

- **Severity:** Major
- **Interactive?** yes. Top-level nav triggers with large link panels.
- **Findings:**
  - S2 MegaMenu/MegaMenu.tsx:273,286 vs 321: the triggers declare `aria-haspopup="true"` (meaning "menu"), but the panel is `role="region"` full of links with no menu keyboard model. Screen readers announce "menu" and users then expect arrow keys.
  - K2 MegaMenu/MegaMenu.tsx:255-259: at desktop widths, focusing the trigger opens the panel automatically. Tab then walks every link in the panel (groups, items, Browse all, CTA, featured) before reaching the next top-level menu. There is no arrow-key move between top-level items and no way to skip the panel.
  - K4 MegaMenu/MegaMenu.tsx:~226-237,306-312: triggers and the chevron toggle have no focus-visible style (browser default only). Item links use `focus-visible:outline-none` with only a faint background tint (466), which is weak visible focus.
  - S1 MegaMenu/MegaMenu.tsx:299: "Toggle … menu" is hard-coded English.
  - Pass: Escape closes and returns focus to the trigger (160-165), there is `aria-current="page"`, and the closed panel is `invisible`, so it is not tabbable.
- **Fix outline:** Use the APG disclosure-navigation pattern: drop `aria-haspopup`, keep `aria-expanded` and `aria-controls`, and do not auto-open on focus (open on Enter, Space or ArrowDown). Optionally add Left/Right arrows across top-level triggers in MegaMenuBar. Add strong focus rings.
- **Keyboard test coverage:** partial. MegaMenu.test.tsx:103 covers Escape and focus return.

### Modal — base / overlay (shared by AlertDialog, KeyboardShortcutsOverlay, CountBadge and others)

- **Severity:** Major
- **Interactive?** yes. The modal dialog primitive.
- **Findings:**
  - K3 Modal/Modal.tsx:194 + hooks/useFocusTrap.ts:101-168: focus is trapped and moved in, but nothing restores focus to the trigger on close, so focus falls to `<body>`. AlertDialog patches this locally (AlertDialog.tsx:154-160), but every other consumer inherits the bug (KeyboardShortcutsOverlay, the CountBadge edit and delete dialogs, and others).
  - K3 Modal/Modal.tsx:269-320: the modal renders in place, not portaled, and the rest of the page is not `inert` or `aria-hidden`. It relies only on `aria-modal="true"`, which some screen reader and browser combinations ignore in browse mode (unverified).
  - S1 Modal/Modal.tsx:306: `aria-labelledby` defaults to `${modalId}-title` even when no ModalTitle is rendered, so it can point to an id that does not exist.
  - S1 Modal/Modal.tsx:444: ModalClose forces `aria-label="Close"` (English) before `{...props}`. Text passed as children is overridden unless the caller also passes `aria-label`.
  - Pass: Escape with nested-layer ownership (useEscapeKey), Tab wrap including portaled popups (useFocusTrap.ts:53-72), and a focus-visible ring on close.
- **Fix outline:** Add restore-focus-on-deactivate to `useFocusTrap` (capture `document.activeElement` on enable and refocus it on cleanup if it is still connected). That fixes every trap user at once. Optionally set `inert` on siblings, as DockablePanel does. Set `aria-labelledby` only when a title is present, and localize ModalClose.
- **Keyboard test coverage:** partial. Modal.test.tsx covers Escape layering only, not the trap or focus return.

### NotificationCenter — app chrome / list

- **Severity:** Major
- **Interactive?** yes. Clickable notification rows with action and dismiss buttons.
- **Findings:**
  - K1/S2 NotificationCenter/NotificationCenter.tsx:288-310,377-404: each row is a `div role="button" tabIndex=0` that contains real `<Button>`s (the action link and Dismiss). These are nested interactive controls. `role="button"` makes its children presentational, so screen readers may flatten the whole row into one long button name and drop the inner buttons in browse mode (unverified).
  - K2 NotificationCenter/NotificationCenter.tsx:304-310: the row handles Enter only, not Space. The row has no focus-visible style.
  - S3 NotificationCenter/NotificationCenter.tsx:355-357: unread is shown by a blue dot only (no text). Unread is also signalled by bold text and background color.
  - S1 NotificationCenter/NotificationCenter.tsx:392-399: Dismiss is "Dismiss notification" with no title, and its glyph is "×". It is hover-revealed (`opacity-0 group-hover:opacity-100 focus:opacity-100`), which is acceptable because it shows on focus.
  - S4 NotificationCenter/NotificationCenter.tsx:217-226,244: the loading skeleton has no status text, and the unread count badge is not live.
  - S1: "Notifications", "Mark all read" and "Clear all" are hard-coded English.
- **Fix outline:** Use a list (`ul`/`li`), with the title as the primary button or link and action and dismiss as sibling buttons, not nested. Add sr-only "Unread" and the title in the Dismiss label. Add a status region for loading and the unread count.
- **Keyboard test coverage:** none.

### OnboardingWizard — flow / full-screen

- **Severity:** Major
- **Interactive?** yes. A multi-step wizard with Back, Next, Skip and option buttons.
- **Findings:**
  - K3/S4 OnboardingWizard/OnboardingWizard.tsx:106-112,185-187: on Next or Back, the step content changes but focus stays on the button and nothing is announced. Screen reader users do not know the step changed. The step heading is rendered by the content, and focus is not moved to it.
  - S2 OnboardingWizard/OnboardingWizard.tsx:332-341: `OnboardingStepQuestion` options show the selected state only by variant color. There is no `aria-pressed`, radio or checkbox semantics.
  - K3 OnboardingWizard/OnboardingWizard.tsx:121-127: it is a `fixed inset-0 z-50` full-screen layer with no `role="dialog"`, no `aria-modal` and no inert background. If it is used over an app, Tab can reach hidden content behind it.
  - S1 OnboardingWizard/OnboardingWizard.tsx:226,254,305: FontAwesome `<i>` icons are not `aria-hidden`. The header uses `<nav>` for branding only (131).
  - Pass: the Progress has label "Step N of M", and the error uses an Alert (`role="alert"`).
- **Fix outline:** After a step change, focus the step heading (`tabIndex=-1`) or announce "Step N of M: title" through a live region. Use `aria-pressed` (multi) or a radiogroup (single) for options. Add `aria-hidden` to icon `<i>`s.
- **Keyboard test coverage:** none.

### OrbitRing — showcase / decorative

- **Severity:** Minor
- **Interactive?** optional. Satellites can be links or buttons.
- **Findings:**
  - K5/2.2.2 OrbitRing/OrbitRing.tsx:154-156,184-186: continuous rotation stops only with `prefers-reduced-motion` or on hover or focus-within. There is no visible pause control, which WCAG 2.2.2 (Pause, Stop, Hide) requires for motion longer than 5 seconds.
  - K1 (unverified): Tab order follows array order while positions rotate, so focus jumps around the ring visually. The focus outline is present (188).
  - Pass: satellites have `aria-label={s.name}` (164), and decorative rings are `aria-hidden` (96-121).
- **Fix outline:** Add a pause/play toggle button, or default to paused.
- **Keyboard test coverage:** none.

---

## Group summary

**Severity counts (32 components):**

- **Blocker: 3.** CommandPalette, CountBadge, Globe.
- **Major: 12.** AppHeader, Breadcrumb, Card, CollabStatus, ConnectionStatus, CookieConsent, FloatingWindow, LoadingPage, MegaMenu, Modal, NotificationCenter, OnboardingWizard.
- **Minor: 12.** Alert, AlertDialog, Avatar, Badge, CalendarHeatmap, ClampedText, ErrorPage, FilterSummaryBar, FreshnessBadge, GlossaryTooltip, KeyboardShortcutsOverlay, OrbitRing.
- **Pass: 5.** Accordion, AvatarGroup, Collapsible, CompletenessMeter, DockablePanel.

**Top cross-cutting patterns:**

1. **Portaled popovers with no focus bridge.** Panels rendered with `createPortal(…, document.body)` (CountBadge popover, CountBadge RowActionMenu and share menu, CollabStatus log) never receive focus, so Tab skips them because they sit at the end of `<body>`. GlossaryTooltip and `useFocusTrap`'s `aria-controls` bridging (hooks/useFocusTrap.ts:53-72) already solve this. Extract a shared `usePopover` (focus in on open, Tab out returns to the trigger's next sibling, Escape restores focus) and use it everywhere. This is the root cause of the PatientHeader count-badge menus being unreachable.
2. **`role="menu"` / `aria-haspopup` without the menu keyboard contract.** CountBadge (two menus) and MegaMenu announce "menu", but there is no focus-first-item, no arrow/Home/End and no roving tabindex. Either implement the APG menu-button pattern once in a shared primitive (check Dropdown, audited elsewhere) or use disclosure semantics (plain buttons and links, `aria-expanded`, no `role="menu"`).
3. **Overlay focus contract is inconsistent.** Modal/`useFocusTrap` never restores focus to the trigger (only AlertDialog patches it). FloatingWindow, ConnectionStatus overlays, CommandPalette, OnboardingWizard, CookieConsent and LoadingOverlay do not use the trap or `inert` at all. Add restore-focus to `useFocusTrap` and route every full-screen or blocking layer through it (DockablePanel's `claimInert` is the best model).
4. **Status shown by color or icon only, or a static `aria-label` that hides live data.** ConnectionDot, NotificationCenter unread dot, CardStat trend sign, FreshnessBadge level and Alert variant have no text. CollabStatus trigger, AppHeaderIconButton (badge count) and ModalClose override visible text with a fixed `aria-label` (also WCAG 2.5.3 Label in Name). Fix: sr-only status text, and build names from label plus data.
5. **Clickable non-buttons and fake affordances.** Card `interactive` styles focus but adds no tabIndex or keys, so consumer `<Card onClick>` is a keyboard Blocker (ServiceCard `AddServiceCard`, OrderCard). NotificationCenter and CommandPalette `renderItem` nest buttons inside `role="button"`. Add an actionable-card API and an ESLint rule against `onClick` on Card/div.

Also notable:

- Hard-coded English accessible names: Breadcrumb, ModalClose, ConnectionStatus, DockablePanel, MegaMenu, NotificationCenter, CommandPalette, FloatingWindow, ErrorPage, CookieConsent.
- Conditionally mounted live regions (FilterSummaryBar, ConnectionStatusBar) whose first announcement may be missed.
- Keyboard tests exist only for AlertDialog, DockablePanel, GlossaryTooltip, CalendarHeatmap (arrows), MegaMenu, Modal and KeyboardShortcutsOverlay (Escape), and CommandPalette (arrows). The other 24 have none.
