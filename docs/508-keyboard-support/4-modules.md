# Audit group 4: composite modules (keyboard + screen reader, Section 508 / WCAG 2.0 A/AA)

Method: AST scan of every non-story/non-test `.tsx` in each folder (non-interactive elements with `onClick`, unlabelled controls, `outline-none` without ring, hover-only opacity, `onMouseEnter`, drag sensors, `eslint-disable jsx-a11y`), then targeted reading of the source around each hit. Each component's "Accessibility as implemented" story notes were cross-checked against the code. All paths are relative to `src/components/`. The project lints with `eslint-plugin-jsx-a11y` (`eslint.config.js:155`), so static role and name errors are rare. Most problems are behavioural: focus management, announcements, and data shown only visually.

---

### AI — chat / voice family

- **Severity:** Major
- **Interactive?** yes. AIChat, AIChatModal, AIMessage, MCPToolCall(Group), ComposerModelSelector, Reconciliation, HeyOzwell voice UI.
- **Findings:**
  - S4 `AI/AIChat.tsx:755`: the message scroller has no `role="log"`/`aria-live`. `AI/AIMessage.tsx` also has no live region, so streamed replies, the typing indicator and errors are silent. Screen reader users must go looking for the reply. The story notes agree, and OzwellChat, AIChatVoice and HandsFreeChat inherit the same gap.
  - S4 HeyOzwell/VisitScribe/VoiceSetup/VoiceManager: changes in phase or status ("Listening…", "Writing the transcript…") are placeholder text or animation only, with no live region (story notes; VisitScribe.tsx).
  - K2 `AI/ComposerModelSelector.tsx:543,652`: hover moves the highlight, so the mouse can change what Enter selects. Provider filter chips can be reached only with Tab, not from the listbox.
  - K1 `AI/AIChatModal.tsx:171`: the backdrop is `role="button" tabIndex=0` ("Close dialog"), an extra tab stop outside the trapped dialog. Minor.
  - Note: MCPToolCallGroup is good: two `role="status"` regions (`MCPToolCallGroup.tsx:1092-1105`), and focus moves to the row trigger when approval buttons disappear.
  - eslint-disable: `media-has-caption` at `ToolCallResultContent.tsx:464` (no justification) and `TranscriptPlayer.tsx:372`. Click-to-seek on `SpeakerLanes.tsx:144` and `TranscriptList.tsx:67` relies on a keyboard alternative (the seek slider or the row play button).
- **Fix outline:**
  - Wrap the AIChat thread in `role="log" aria-live="polite"`, or add a polite region that announces each completed assistant message.
  - Add a `role="status"` line for voice phase changes.
- **Keyboard test coverage:** partial (`AI/ComposerModelSelector.test.tsx`, `AI/ToolCallFollowups.test.tsx`, `AI/AIChat.test.tsx`, `AI/HeyOzwell/TranscriptPlayer/TranscriptPlayer.test.tsx`).

### ActionPlan — record views

- **Severity:** Pass
- **Interactive?** yes. A checklist of steps with a checkbox, an open link or button, and an overdue badge.
- **Findings:** Status is text (badges "In progress"/"Overdue", `ActionPlan.tsx:256-265`). The checkbox is `aria-labelledby` the title, and there is a focus ring. Minor: a failed status change is not announced (there is no live region in the file).
- **Fix outline:** Announce a rolled-back status change.
- **Keyboard test coverage:** none.

### ActivityFeed — record views

- **Severity:** Pass
- **Interactive?** yes. A feed with filter toggles (`aria-pressed`), pin, density toggle and load more.
- **Findings:** Toggles use `aria-pressed` (`ActivityFeed.tsx:450,623,644,670`), icons are `aria-hidden`, and there are live regions. Nothing significant.
- **Fix outline:** none.
- **Keyboard test coverage:** partial (`ActivityFeed/ActivityFeed.test.tsx`).

### AssociationList — record views

- **Severity:** Pass
- **Interactive?** yes. A list of linked records with open, remove and show-more actions.
- **Findings:** Remove buttons are labelled (`AssociationList.tsx:233`) and show-more has `aria-expanded`/`aria-controls` (`:266`). S3 Minor: names truncate (`:166`) and sighted keyboard users can't see the full text.
- **Fix outline:** Let names wrap, or reveal the full name through a focusable control (X-10). A `title` alone doesn't appear on keyboard focus.
- **Keyboard test coverage:** none.

### AudioPlayer — media

- **Severity:** Minor
- **Interactive?** yes. A play/pause button, a seek slider and a speed select.
- **Findings:**
  - K2 `AudioPlayer.tsx:253-275`: the compact slider steps 5% with ArrowLeft and ArrowRight only. There is no Home/End or PageUp/PageDown.
  - S2 `AudioPlayer.tsx:547-570`: the waveform slider has no `aria-valuetext`, so the position is read as a bare number. (`aria-valuenow` stays current: the waveform's `timeupdate`/`audioprocess` handlers update parent state, `:415-430, 880-887`.) The `inline` variant has no seek control.
  - S4: no live region for play state or load errors (a missing peer is reported only by `console.error`).
- **Fix outline:** Add Home/End, valuetext and an error `role="alert"`.
- **Keyboard test coverage:** partial (`AudioPlayer/AudioPlayer.test.tsx`).

### AudioRecorder — media

- **Severity:** Minor
- **Interactive?** yes. Record, pause, stop, play and delete buttons.
- **Findings:**
  - S4 `AudioRecorder.tsx:829`: the "Recording"/"Paused" indicator and elapsed time are not announced.
  - S1 `AudioRecorder.tsx:400`: the visualiser `<canvas>` has no `aria-hidden`.
  - Buttons are labelled (`:923-1030`).
- **Fix outline:** Add `role="status"` to the indicator and `aria-hidden` to the canvas.
- **Keyboard test coverage:** none (no test file).

### BoardView — record views

- **Severity:** Pass
- **Interactive?** yes. A kanban board with cards as links or buttons and drag between stages.
- **Findings:**
  - Drag has a keyboard alternative: Ctrl/Cmd+Arrow on a focused card (`BoardView.tsx:435-466`), with a hint in `aria-describedby` and a polite announcer (`:584-592`).
  - Minor: `jsx-a11y/no-noninteractive-tabindex` is disabled at `:513`.
- **Fix outline:** none.
- **Keyboard test coverage:** good (`BoardView/BoardView.test.tsx`).

### CalendarView — record views

- **Severity:** Major
- **Interactive?** yes. A month grid (`role="table"`) with entries as links or buttons and prev/next/today.
- **Findings:**
  - S3/K1 `CalendarView.tsx:306,420-423`: entries past `maxPerDay` collapse into a plain "{count} more" `<li>` that is not interactive. Hidden entries cannot be reached by anyone, keyboard and screen reader users included.
  - K2: the grid has no arrow-key navigation (it is a table, so Tab through entries only). That is acceptable, but slow for big months.
  - Good: the month heading is `aria-live` (`:239`), and range text is given in sr-only (`:403-413`).
- **Fix outline:** Make "N more" a button that expands the day or opens a popover listing every entry.
- **Keyboard test coverage:** none.

### ChatComposer — chat

- **Severity:** Pass
- **Interactive?** yes. Textarea, + menu, agent menu, capture ribbon, mentions listbox.
- **Findings:**
  - Menus support Enter/Space/Arrows/Escape, and the mention combobox uses `aria-activedescendant`.
  - eslint-disables: `ChatComposer.tsx:1914` (delegated keydown for the portaled menu) and `:2232` (pointer-only `onMouseDown` focusing the textarea). Both are justified.
- **Fix outline:** none.
- **Keyboard test coverage:** good (`ChatComposer.test.tsx`, `ChatComposer.rich.test.tsx`, `ChatComposer.capture.test.tsx`).

### ContactImport — forms

- **Severity:** Pass
- **Interactive?** yes. Import dialog, draft editor, method and identifier editors.
- **Findings:**
  - Selects and inputs are wrapped in `<label>` (`ContactDraftEditor.tsx:85,482`, `ContactIdentifierEditor.tsx:457`).
  - 14 live or alert regions.
  - The scrollable details `<section>` is focusable (eslint-disable at `ContactImportDialog.tsx:807`, justified).
- **Fix outline:** none.
- **Keyboard test coverage:** none (tests do not exercise keys).

### CustomizableDashboard — dashboards

- **Severity:** Minor
- **Interactive?** yes. A portlet grid with drag handles, a layout radiogroup and the Customize sheet.
- **Findings:**
  - K2 `CustomizableDashboard.tsx:851-872`: `role="radiogroup"`/`role="radio"` buttons have no arrow-key handling. Each radio is a Tab stop, which does not match the APG radio pattern.
  - S4 `:700-702`: keyboard sorting uses dnd-kit's `KeyboardSensor` with its default English announcements, which cannot be localised.
  - K3 `DashboardCustomizePanel.tsx` (story notes): the Sheet does not return focus to the Customize trigger on close (unverified in Sheet).
- **Fix outline:**
  - Use the shared radio-group roving focus, or plain `aria-pressed` buttons.
  - Pass dnd-kit `accessibility.announcements` built from labels.
- **Keyboard test coverage:** none.

### Dashboard — demo

- **Severity:** Minor
- **Interactive?** n/a. The folder holds only `Dashboard.stories.tsx` and `DashboardWidgets.stories.tsx`, with no component source.
- **Findings:** The Dashboard story turns a11y tests off (`a11y: { test: 'off' }`) because the embedded DataVis NITRO grid emits invalid ARIA and duplicate landmarks. That note is from the story docs and is unverified here.
- **Fix outline:** Re-enable the a11y test once the NITRO issues are fixed.
- **Keyboard test coverage:** none.

### DashboardWidget — dashboards

- **Severity:** Blocker
- **Interactive?** yes. A widget card with a table, clickable rows and a row action menu.
- **Findings:**
  - K1 `DashboardWidget.tsx:400-406`: `<TableRow onClick={onRowClick}>` has no tabIndex, role or key handler. A keyboard user cannot open a row.
  - K3 `DashboardWidget.tsx:529-566`: the row action menu is portalled to `document.body` and focus does not move into it on open. Tab from the trigger skips to the next element on the page, so the menu items can only be reached after tabbing through the whole page.
  - K2 same menu: no Arrow/Home/End, and focus does not return to the trigger on Escape (`:487-494` only closes it).
  - S1 `:521-526`: `MoreHorizontalIcon` is not marked `aria-hidden` (minor). The trigger label is "Row actions for row N", which is generic; it should name the row.
- **Fix outline:**
  - Replace the hand-rolled menu with the shared Dropdown/Menu primitive (focus first item, arrows, Escape returns focus).
  - Make the row action a real button or link in the first cell, or give the row a keyboard handler.
- **Keyboard test coverage:** none.

### Deck — presentation

- **Severity:** Pass
- **Interactive?** yes. A slide deck with arrow/PageDown/Space navigation, slide dots and an outline dialog.
- **Findings:** Arrow keys are RTL-aware (`Deck.tsx:213-217`). The region and slides use `aria-roledescription`. The outline dialog traps focus and closes on Escape (`DeckChrome.tsx:298-330`), and nav buttons are labelled. Minor: only one live region, so slide changes may not be announced (unverified).
- **Fix outline:** Announce "Slide N of M" politely on change.
- **Keyboard test coverage:** good (`Deck/Deck.test.tsx`).

### DictationButton — media

- **Severity:** Minor
- **Interactive?** yes. A mic button with `aria-pressed` and a status region.
- **Findings:** K3: the button is natively `disabled` while transcribing (it reuses RecordButton), which can drop focus to `<body>`. Otherwise it is good: one `role="status"` region.
- **Fix outline:** Use `aria-disabled` instead of `disabled` while processing.
- **Keyboard test coverage:** partial (`DictationButton/DictationButton.test.tsx`).

### DocumentScanner — capture

- **Severity:** Minor
- **Interactive?** yes. Drop zone (`role="button"`, Enter/Space), webcam modal, preview.
- **Findings:**
  - S4 `DocumentScanner.tsx:163`: the "Analyzing…" spinner and the success message are not live, and success auto-dismisses after 2s (`setTimeout`). Errors use `Alert` (role=alert), which is fine.
  - The drop zone is fine (`DropZone.tsx:125`).
- **Fix outline:** Put processing and success text in `role="status"` and don't auto-dismiss it before it is announced.
- **Keyboard test coverage:** partial (`DocumentScanner/DocumentScanner.test.tsx`).

### DropzoneOverlay — capture

- **Severity:** Minor
- **Interactive?** no. A drag overlay with `role="status"`.
- **Findings:** The overlay appears only for pointer drags. Keyboard users depend on the host's `open()` button. `getInputProps()` renders an unlabelled hidden input (story notes).
- **Fix outline:** Document or require an `open()` button, and give the input a default `aria-label`.
- **Keyboard test coverage:** none.

### EmailEditor — editors

- **Severity:** Pass
- **Interactive?** yes. A block canvas with a palette, settings and drag to reorder.
- **Findings:** Drag is pointer-only, but every block has keyboard buttons: Select (`aria-pressed`), Move up/down, Duplicate and Remove (`EmailEditor.tsx:199-239`), and moves are announced. The eslint-disables at `:246` and `:698` are pointer conveniences that have keyboard equivalents.
- **Fix outline:** none.
- **Keyboard test coverage:** none (no key tests in `EmailEditor.test.tsx`).

### EntitySearch — search

- **Severity:** Pass
- **Interactive?** yes. A search toolbar with a source radiogroup, filters and results.
- **Findings:** Source choices are native radios inside labels (`EntitySearchToolbar.tsx:350-365`), and there are 18 live or status regions. The results surface was not fully traced (unverified).
- **Fix outline:** none.
- **Keyboard test coverage:** partial (`EntitySearch/EntitySearch.test.tsx`).

### FieldHistory — record views

- **Severity:** Pass
- **Interactive?** no. Display only: a list of value changes.
- **Findings:** "from" and "to" are in sr-only (`FieldHistory.tsx:196,204`), and the arrow is `aria-hidden`. Minor: the field name truncates (`:174`).
- **Fix outline:** none.
- **Keyboard test coverage:** none.

### FileManager — files

- **Severity:** Blocker
- **Interactive?** yes. An upload drop card, a file table and a row action menu.
- **Findings:**
  - K1 `FileManager.tsx:218-228`: the upload drop card is a `<Card onClick>` with no role, tabIndex or key handler, and `<input type="file" className="hidden">` at `:263-269` has no label. Keyboard users cannot upload a file at all.
  - K3/K2 row menu: portalled to body (`createPortal`), with no focus move on open, no arrows, and no focus return on Escape (`:458-462`). The same pattern as DashboardWidget.
  - S4 `:276-296`: "Uploading…" progress and `errorMessage` are not live regions.
- **Fix outline:**
  - Make the drop zone a `<button>` (or `role="button" tabIndex=0` with Enter/Space) and label the input.
  - Use the shared Dropdown for row actions.
  - Give the error `role="alert"` and progress `role="status"`.
- **Keyboard test coverage:** none (no test file).

### FileViewer — files

- **Severity:** Pass
- **Interactive?** yes. A file document view with a mode toggle group and an editor.
- **Findings:** The scroll region is focusable and labelled (`FileViewer.tsx:138-141`, justified disable). Mode buttons use `aria-pressed`, and status and alert regions exist (`FileDocument.tsx:222,257,318`).
- **Fix outline:** none.
- **Keyboard test coverage:** none.

### GanttView — record views

- **Severity:** Minor
- **Interactive?** yes. Bars as links or buttons.
- **Findings:** S3: the date range of a bar is not in its accessible name, so a bar reads only as its title (story notes). The scroll region is focusable (`GanttView.tsx:274`).
- **Fix outline:** Add the range as sr-only text, as CalendarView does.
- **Keyboard test coverage:** none.

### ListView — record views

- **Severity:** Pass
- **Interactive?** yes. Grouped rows as links or buttons, with collapsible group headers (`aria-expanded`).
- **Findings:** Error is `role=alert`, loading is `role=status`, and there are no phantom tab stops.
- **Fix outline:** none.
- **Keyboard test coverage:** partial (`ListView/ListView.test.tsx`).

### MacroLibrary — editors

- **Severity:** Pass
- **Interactive?** yes. Search plus a list of macro buttons with roving arrow focus.
- **Findings:** Roving focus with Escape is delegated from the container (justified eslint-disable at `MacroLibrary.tsx:274`). Groups have `aria-expanded`, and the search box `aria-controls` the list.
- **Fix outline:** none.
- **Keyboard test coverage:** good (`MacroLibrary/MacroLibrary.test.tsx`).

### Markdown — content

- **Severity:** Major
- **Interactive?** yes. A renderer plus code, CSV, Mermaid and HTML-preview blocks with toolbars.
- **Findings:**
  - K3 `Markdown/HtmlPreviewBlock.tsx:117-140`: the expanded preview is `role="dialog" aria-modal="true"`, but focus is not moved into it, not trapped, and not returned to "Expand preview". Escape works (`:50-57`).
  - S1 `HtmlPreviewBlock.tsx:69-84`: the Code/Eye/Maximize icons are not `aria-hidden` (minor).
  - S4: the lazy block fallback is an unlabelled "Loading…" with no `aria-busy` (story notes).
  - Scrollable code is focusable (`CodeBlock.tsx:28`, `FenceBlock.tsx:123`), which is good.
- **Fix outline:** Use the shared `Modal` for the expanded preview.
- **Keyboard test coverage:** none.

### MediaEditor — media

- **Severity:** Blocker
- **Interactive?** yes. A word-level transcript editor (listbox + `aria-activedescendant`), toolbar and modals.
- **Findings:**
  - K1/K2 `MediaEditor.tsx:1386`: speed markers open only on `onContextMenu` on a word `<span>`. The span never has focus (focus is on the listbox), so the context-menu key does not reach it. Keyboard users cannot add or edit speed markers.
  - Pass K2: the double-click anchor, drag and 500ms long-press gestures (`:1383-1385`) have keyboard equivalents. Shift+Arrow extends the selection, and the long press opens the word editor, which Enter on the cursor (`:1218-1220`) and the toolbar Edit button (`:1607-1614`) also open.
  - S2/S4: `aria-selected={isSelected || isCursor}` (`:1388`) conflates cursor and selection. Deleted or inserted state is visual only, and deleting or pasting is not announced.
  - eslint-disable `click-events-have-key-events, interactive-supports-focus` at `:1364` (justified by the activedescendant design).
- **Fix outline:**
  - Add a keyboard shortcut or toolbar button that opens SpeedMarkerMenu at the cursor.
  - Expose deleted state in the option name ("deleted").
  - Add a polite status for edits.
- **Keyboard test coverage:** partial (`MediaEditor/MediaEditor.test.tsx`).

### MediaFeed — media

- **Severity:** Pass
- **Interactive?** yes. A `role="feed"` with Arrow/PageUp/PageDown item navigation and a fullscreen Modal.
- **Findings:** The feed pattern is implemented (`MediaFeed.tsx:927-945`, justified disables), with `role="status"` regions (`:811,852`). Nothing significant.
- **Fix outline:** none.
- **Keyboard test coverage:** partial (`MediaFeed/MediaFeed.test.tsx`).

### MediaPlayer — media

- **Severity:** Pass
- **Interactive?** yes. Native or overlay controls with a labelled Slider and an error `role=alert`.
- **Findings:**
  - The tap surface `<div onClick>` at `MediaControls.tsx:397` is `aria-hidden` and pointer-only; the bar's Play is the keyboard path.
  - `media-has-caption` is disabled (`MediaPlayer.tsx:244,314`), and the host must supply `<track>`.
  - `controls={false}` leaves no keyboard control (by design).
- **Fix outline:** none (document caption responsibility).
- **Keyboard test coverage:** partial (`MediaPlayer/MediaControls.test.tsx`).

### Messaging — chat

- **Severity:** Major
- **Interactive?** yes. Message list (`role="log"`), bubbles, attachment picker, lightbox, mentions.
- **Findings:**
  - K3 `Messaging/MessageThread.tsx:42-75`: `LightboxModal` is `role="dialog" aria-modal="true"`, but focus is not moved in, not trapped, and not returned to the attachment. Only Escape and scroll lock are handled.
  - K5 `Messaging/AttachmentPicker.tsx:348`: the filename caption is `opacity-0 group-hover:opacity-100`. It is still in the accessibility tree, so screen readers get it, but sighted keyboard users never see it (minor). The remove button correctly shows on focus (`:512-515`).
  - Data loss: when `onSend` fails, attachments are dropped (story notes, unverified).
- **Fix outline:**
  - Use the shared `Modal` for the lightbox.
  - Add `group-focus-within:opacity-100` to the caption.
- **Keyboard test coverage:** partial (`Messaging/MessageThread.test.tsx`, `Messaging/MentionMenu.test.tsx`).

### OrgChart — visualisation

- **Severity:** Pass
- **Interactive?** yes. A canvas plus an accessible List view (an APG tree) and a details panel.
- **Findings:** The tree has `aria-level`, `aria-setsize` and `aria-posinset`, roving focus and RTL arrows (`OrgChartTree.tsx:110-130`). Canvas cards and expanders are buttons (`OrgChartCanvas.tsx:186-212`). The details dialog takes focus and returns it on close (`OrgChart.tsx:335,656`).
- **Fix outline:** none.
- **Keyboard test coverage:** good (`OrgChart/OrgChart.test.tsx`).

### PointMap — visualisation

- **Severity:** Minor
- **Interactive?** no. A Leaflet map plus a text list.
- **Findings:** S3: Leaflet tooltips are hover-only (`PointMap.tsx:128-135`), but the text list under the map (`:166-190`) carries the same data. With `hideList`, the data is not available to screen readers.
- **Fix outline:** Warn in docs or keep an sr-only list when `hideList` is set.
- **Keyboard test coverage:** none.

### Q — forms (wrapper)

- **Severity:** Pass (delegated)
- **Interactive?** yes. A thin wrapper around `@mieweb/q` `AgentConfigGenerator` (`Q.tsx:25-35`).
- **Findings:** No a11y logic here. Compliance depends on `@mieweb/q`, which was not audited (unverified).
- **Fix outline:** Audit `@mieweb/q` separately.
- **Keyboard test coverage:** none.

### QuickLinksCard — navigation

- **Severity:** Minor
- **Interactive?** yes. A card of link buttons.
- **Findings:**
  - S2: items that have an `href` render as `Button`, not `<a>`, so they lose link semantics (story notes).
  - S3 `QuickLinksCard.tsx:~100`: `badge` is an unlabelled number ("12", read with no context).
  - S1: icons are not `aria-hidden`.
- **Fix outline:** Render `<a>` when `href` is set, and add an sr-only badge label.
- **Keyboard test coverage:** none.

### RecordButton — media

- **Severity:** Major
- **Interactive?** yes. A single record toggle with `aria-pressed` and a state label.
- **Findings:**
  - K3 `RecordButton.tsx:734`: `disabled={isDisabled}` during `processing` drops keyboard focus to `<body>` mid-task. This affects DictationButton, AIChat voice and the ChatComposer mic.
  - S4: the duration and "Listening…"/"Transcribing…" captions are plain spans with no live region.
  - The label follows state well.
- **Fix outline:** Use `aria-disabled` and ignore clicks while processing, and add a `role="status"` caption.
- **Keyboard test coverage:** none (no test file).

### RecordLayout — layout

- **Severity:** Pass
- **Interactive?** yes. Sidebar toggle (`aria-expanded`/`aria-controls`), tabs, labelled regions.
- **Findings:** Landmarks are labelled (`RecordLayout.tsx:148,185,196,224`).
- **Fix outline:** none.
- **Keyboard test coverage:** partial (`RecordLayout/RecordLayout.test.tsx`; key coverage unverified).

### ReferenceChip — chips

- **Severity:** Pass
- **Interactive?** yes. A link or static chip.
- **Findings:** Minor: the text truncates (`ReferenceChip.tsx:59`), and the full text can't be revealed by keyboard, especially on static chips, which aren't focusable.
- **Fix outline:** Let the text wrap, or reveal the full text through a focusable control (X-10). A `title` alone doesn't appear on keyboard focus.
- **Keyboard test coverage:** none.

### ReorderableList — lists

- **Severity:** Pass
- **Interactive?** yes. A drag-sortable list with keyboard moves and move up/down buttons.
- **Findings:** It has its own keyboard moves and announcements, with dnd-kit announcements silenced (`ReorderableList.tsx:112,267,306`). The move buttons get their props from `moves.moveButtonProps` (label presumably included, unverified).
- **Fix outline:** none.
- **Keyboard test coverage:** good (`ReorderableList/ReorderableList.test.tsx`).

### ReportDashboard — dashboards

- **Severity:** Blocker
- **Interactive?** minimal. Date-range select and export; mostly display.
- **Findings:**
  - S3 `ReportDashboard.tsx:272-300`: the bar chart is a set of `div`s whose values exist only in `title` tooltips. There is no `role="img"`, text alternative or table. Screen reader and keyboard users cannot read chart values.
  - S3 `:355-358,398-401`: percentage bars have no `role="progressbar"` and no value text.
  - S3: trend direction is conveyed by colour plus the signed number, and the arrows are `aria-hidden`.
  - Structure: renders its own `<h1>` (`:179`). The skeleton has no `aria-busy`.
- **Fix outline:**
  - Add an sr-only data table (or `role="img"` with a summary) for the chart.
  - Add `role="progressbar"` with `aria-valuenow` or visible percentage text.
- **Keyboard test coverage:** none (no test file).

### RichEditor — editors

- **Severity:** Major
- **Interactive?** yes. A contenteditable (Kerebron) with a third-party toolbar.
- **Findings:**
  - S1 `RichEditor.tsx:304-320`: the surface gets `role="textbox" aria-multiline` only when `aria-label` or `aria-labelledby` is passed. Without one it is an unnamed contenteditable `div`, and `<label htmlFor>` cannot associate with it.
  - K2/S2: toolbar buttons, menus and shortcuts come from `@kerebron/extension-menu`, outside this repo (unverified).
- **Fix outline:**
  - Require or default an accessible name.
  - Audit the Kerebron menu.
- **Keyboard test coverage:** partial. `RichEditor.test.tsx:854-874` asserts that a disabled editor is not editable (`RichEditor.tsx:329-370` sets ProseMirror `editable` from `disabled` and `readOnly` and makes the toolbar `inert`), but no test drives it with keys. An earlier draft of this audit flagged disabled editors as keyboard-editable, based on a stale story note. The code shows that's already fixed.

### RichMediaCaptureEditor — editors

- **Severity:** Minor
- **Interactive?** yes. Capture ribbon/dock, Annotate image dialog (Modal) and canvas.
- **Findings:** K2 `AnnotateImageDialog.tsx:398-415`: pen strokes are pointer-only. Text notes have a keyboard path (Enter/Space on the canvas, Alt+Arrows to nudge). The toolbar is labelled with `role="toolbar"`.
- **Fix outline:** Document that freehand drawing has no keyboard equivalent, and consider shape or arrow tools.
- **Keyboard test coverage:** partial (`RichMediaCaptureEditor/CaptureRibbon.test.tsx`).

### RichTextEsheet — editors

- **Severity:** Pass
- **Interactive?** yes. A document editor with modes, a resolver panel and media capture.
- **Findings:** Focus is managed for the resolver (`RichTextEsheet.tsx:411,438,515-529`). It has alert and status regions (`:790,798,831,923`) and a labelled mode group (`:763`).
- **Fix outline:** none.
- **Keyboard test coverage:** partial (`RichTextEsheet/RichTextEsheetModes.test.tsx`).

### SuperChat — chat

- **Severity:** Minor
- **Interactive?** yes. Thread (`role="log"`), inbox, conversation list, revision dialog, media view.
- **Findings:**
  - K3 `SuperChatInbox.tsx:404,473`: on a narrow screen, switching between list and chat hides a pane with `hidden sm:flex` but does not move focus into the newly shown pane.
  - S2 `SuperChatConversations`: items are buttons inside `listitem`s with `aria-current` but no arrow navigation (acceptable), and the preview truncates visually only.
  - Copy menu actions show on hover or `focus-within` (`parts.tsx:348`), which is good.
  - The thread is a focusable live log (`SuperChat.tsx:1807-1811`).
- **Fix outline:** Move focus to the shown pane's heading or composer when the pane switches.
- **Keyboard test coverage:** good (`SuperChat/SuperChat.test.tsx`, `RevisionDialog.test.tsx`, `dictation.test.tsx` and others).

### TranscriptView — media

- **Severity:** Major
- **Interactive?** yes. A segment or word transcript with click to seek.
- **Findings:**
  - K1 `TranscriptView.tsx:268-270`: word mode makes every word a `span role="button" tabIndex=0`, one Tab stop per word. A long transcript is effectively a keyboard trap for page navigation.
  - S4: the active word or segment is signalled only by `aria-current`, with no live region. The container (`:337`) has `aria-label` but no role.
- **Fix outline:** Use a single tab stop with roving focus or `aria-activedescendant` (listbox or grid) and give the container a role.
- **Keyboard test coverage:** partial (`TranscriptView/TranscriptView.test.tsx`).

### VideoCard — media

- **Severity:** Minor
- **Interactive?** yes. A card that is a link or button and previews on hover or focus.
- **Findings:**
  - S3 `VideoCard.tsx:270`: `aria-label: "Watch: {title}"` on the `<a>` or `<button>` overrides all the card's visible text (author, duration, description). Screen readers hear only the title.
  - The preview is triggered on focus as well as hover (`:266-269`), which is good.
- **Fix outline:** Drop the `aria-label` and let the content name it, or add the metadata via `aria-describedby`.
- **Keyboard test coverage:** none.

### ViewSwitcher — navigation

- **Severity:** Pass
- **Interactive?** yes. A radiogroup with roving tab stop, arrows, Home/End and RTL.
- **Findings:** It follows the APG radio pattern (story notes and `onKeyDown` in source).
- **Fix outline:** none.
- **Keyboard test coverage:** good (`ViewSwitcher/ViewSwitcher.test.tsx`).

### DataVisNITRO — grids (wrapper)

- **Severity:** Major (unverified, delegated)
- **Interactive?** yes. Re-exports from `@mieweb/datavis` (`DataVisNITRO.tsx`, `DataVisNitroGraph.tsx`), with no local logic.
- **Findings:** S2: the Dashboard story disables a11y tests because the NITRO grid "emits invalid ARIA and duplicate landmarks" (`Dashboard/Dashboard.stories.tsx`). The `packages/datavis` code was not audited, per the brief.
- **Fix outline:** Open an issue in the datavis repository, then bump the submodule.
- **Keyboard test coverage:** none.

---

## Group summary

**Counts (47 entries):** Blocker 4, Major 8, Minor 13, Pass 22.

- **Blocker (4):** DashboardWidget, FileManager, MediaEditor, ReportDashboard.
- **Major (8):** AI, CalendarView, Markdown, Messaging, RecordButton, RichEditor, TranscriptView, DataVisNITRO (unverified).
- **Minor (13):** AudioPlayer, AudioRecorder, CustomizableDashboard, Dashboard, DictationButton, DocumentScanner, DropzoneOverlay, GanttView, PointMap, QuickLinksCard, RichMediaCaptureEditor, SuperChat, VideoCard.
- **Pass (22):** ActionPlan, ActivityFeed, AssociationList, BoardView, ChatComposer, ContactImport, Deck, EmailEditor, EntitySearch, FieldHistory, FileViewer, ListView, MacroLibrary, MediaFeed, MediaPlayer, OrgChart, Q (delegated), RecordLayout, ReferenceChip, ReorderableList, RichTextEsheet, ViewSwitcher.

**Top cross-cutting patterns**

1. **Hand-rolled portalled row menu ("CountBadge RowActionMenu pattern").** It is used in `DashboardWidget.tsx:444-566` and `FileManager.tsx` (and the code comment names CountBadge as the source). It is `createPortal` to body, with no focus move into the menu, no arrows, and no focus return. The items sit at the end of the DOM, so they cannot practically be reached by keyboard. Replacing it with the shared Dropdown primitive fixes every copy.
2. **Hand-rolled `role="dialog" aria-modal` overlays that skip focus management.** Examples are `Markdown/HtmlPreviewBlock.tsx:117` and `Messaging/MessageThread.tsx:42` (LightboxModal). They handle Escape but do not focus, trap or return. The shared `Modal`/`useFocusTrap` exist and are used elsewhere (AIChatModal, Deck, MediaFeed).
3. **Clickable containers with no keyboard path:** the FileManager drop `Card`, the DashboardWidget `TableRow onClick`, and pointer-only gestures such as the MediaEditor right-click speed markers. The jsx-a11y lint misses these because the `onClick` is on a capitalised component (`Card`, `TableRow`), not on an intrinsic element.
4. **Natively `disabled` buttons during async work drop focus,** in `RecordButton.tsx:734`, which DictationButton and the voice composers inherit. Media and recording state (recording, transcribing, AI streaming, voice phases) is mostly not announced: AIChat has no `role="log"`, and AudioRecorder, RecordButton and HeyOzwell have no live regions.
5. **Data shown only visually:** chart values in `title` tooltips (ReportDashboard), unlabelled numeric badges (QuickLinksCard), "N more" overflow that cannot be reached (CalendarView), a card `aria-label` that overrides its content (VideoCard), and truncated text with no full text (AssociationList, ReferenceChip, FieldHistory). Dense views (TranscriptView word mode) also create one Tab stop per item instead of roving focus.

Positive note: the record-view family (BoardView, ListView, OrgChart, ViewSwitcher, MacroLibrary, ReorderableList, EmailEditor, MediaFeed) consistently uses good patterns: keyboard alternatives to drag, roving focus, polite announcers, and no phantom tab stops. These can serve as reference implementations.
