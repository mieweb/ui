# 508 keyboard / screen reader audit: base components (group 1: foundations, inputs, pickers)

Scope: source under `src/components/<Name>/` (read-only review, no runtime testing). Paths below are relative to `src/components/`. Anything not seen directly in code is marked "(unverified)".

Lucide icons used across these components get `aria-hidden="true"` by default when no a11y prop is passed (`node_modules/lucide-react/dist/esm/Icon.js:32`, v0.562.0). Lucide-only icons are therefore not flagged as unlabeled.

---

## Foundations

### Colors: foundation

- **Severity:** Pass (N/A)
- **Interactive?** no. The folder has only `Colors.stories.tsx` and no shipped component.
- **Findings:** none. The token swatches are documentation only.
- **Fix outline:** none.
- **Keyboard test coverage:** none (not applicable)

### Icons: foundation

- **Severity:** Pass
- **Interactive?** no. `Icons/index.ts` re-exports lucide-react icons.
- **Findings:**
  - S1 `Icons/index.ts`: re-exported lucide icons are `aria-hidden` by default. Icon-only buttons still depend on the consumer to supply `aria-label`, and that convention is not documented in the file.
- **Fix outline:** Add a JSDoc note: icon-only usage needs an accessible name on the parent control.
- **Keyboard test coverage:** none (not applicable)

### Text: foundation

- **Severity:** Minor
- **Interactive?** no. A polymorphic typography element.
- **Findings:**
  - S3 `Text/Text.tsx:103`: with `truncate`, the clipped text has no full-text fallback. Screen readers still read the full DOM text, but sighted keyboard users cannot reveal it, and Text is a non-focusable `<p>` by default.
  - S3 `Text/Text.tsx:91`: defaults to `<p>`. `variant="destructive"` conveys error by color only unless the consumer adds wording or a role (inferred from the doc example at line 80).
- **Fix outline:** Don't rely on `title` (native tooltips don't appear on keyboard focus). Let essential text wrap, or reveal the full text through a focusable control (X-10). Document that destructive or status text needs textual meaning.
- **Keyboard test coverage:** none

### ThemeProvider (+ ThemeToggle): foundation

- **Severity:** Minor
- **Interactive?** yes. ThemeToggle is a single button that cycles the theme. ThemeProvider renders no UI.
- **Findings:**
  - K4 `ThemeProvider/ThemeToggle.tsx:15`: `focus:outline-none focus:ring-2 focus:ring-primary-500/40`. A 40%-opacity ring is likely below 3:1 non-text contrast (unverified). It also shows on mouse focus, because it uses `focus:` rather than `focus-visible:`.
  - S1 `ThemeProvider/ThemeToggle.tsx:274,285-291`: `aria-label` and Tooltip content are the same string. The Tooltip adds `aria-describedby` while open (`Tooltip/Tooltip.tsx:341`), so the label is announced twice.
  - S2 the label states the next action ("Switch to dark mode") but not the current theme. This is acceptable, but three-way mode never announces "system".
- **Fix outline:** Use the shared `focus-visible:ring-ring` ring. Suppress the tooltip description when it equals the accessible name.
- **Keyboard test coverage:** none

### VisuallyHidden: foundation

- **Severity:** Pass
- **Interactive?** no. Uses the standard clip pattern (`VisuallyHidden/VisuallyHidden.tsx:22-34`).
- **Findings:** none. Note that much of the library uses Tailwind `sr-only` instead, which means two mechanisms do the same job.
- **Fix outline:** none.
- **Keyboard test coverage:** none

### Label: form primitive

- **Severity:** Pass
- **Interactive?** no. A `<label>` with an optional required asterisk.
- **Findings:**
  - S1 `Label/Label.tsx:50-53`: the asterisk is `aria-hidden`. "Required" is conveyed only when the associated control sets `required` or `aria-required`. That is the consumer's job; note it in docs.
- **Fix outline:** Document pairing with `required` on the control.
- **Keyboard test coverage:** none (render tests only, `Label/Label.test.tsx`)

---

## Buttons and toggles

### Button: base primitive

- **Severity:** Major
- **Interactive?** yes. A native `<button>`.
- **Findings:**
  - K3 `Button/Button.tsx:103`: `disabled={disabled || isLoading}`. A focused button that enters the loading state becomes disabled, and focus is dropped to `<body>`. This hits every Save or Submit button, and the keyboard user loses their place.
  - S4 `Button/Button.tsx:104,108-117`: loading is exposed only through `aria-busy` (poorly supported) and a label swap. There is no live announcement of `loadingText`.
  - K4 `Button/button-variants.ts:11`: `focus-visible:ring-2 ring-ring ring-offset-2`. Good.
  - S1 the native `title` is set when the label truncates (`Button/Button.tsx:73-91`). Good, but `title` is not keyboard-revealable (Minor).
- **Fix outline:** While loading, use `aria-disabled="true"` and block clicks instead of the native `disabled`, so focus stays on the button. Add a `role="status"` sr-only region that announces `loadingText`.
- **Keyboard test coverage:** partial (`Button/Button.test.tsx:169`, Enter only)

### ButtonGroup: layout

- **Severity:** Pass
- **Interactive?** no. A flex wrapper around Buttons.
- **Findings:**
  - S2 `ButtonGroup/ButtonGroup.tsx:88-100`: no `role="group"` or name. Consumers can pass these through `...props`. The spacer is correctly `aria-hidden` (line 104).
- **Fix outline:** Optionally default `role="group"` when an `aria-label` is passed.
- **Keyboard test coverage:** none (layout tests only)

### CopyButton: action

- **Severity:** Minor
- **Interactive?** yes. An icon button that copies a value. It is used next to IDs such as the MRN, which matters for patient-header style data.
- **Findings:**
  - S4 `CopyButton/CopyButton.tsx:80-81`: "Copied" is conveyed only by changing `aria-label` and `title` on the focused button. Most screen readers do not re-announce a name change on the focused element.
  - S4 `CopyButton/CopyButton.tsx:70-72`: clipboard failure is silent.
  - S1 the default label is a generic "Copy". It gives no context unless the consumer passes `label` ("Copy MRN").
- **Fix outline:** Add an sr-only `role="status"` that announces `copiedLabel` or a failure message. Make `label` required, or derive it from the value context.
- **Keyboard test coverage:** none (`CopyButton/CopyButton.test.tsx` covers click and propagation only)

### Toggle: base primitive

- **Severity:** Pass
- **Interactive?** yes. A native button with `aria-pressed` (`Toggle/Toggle.tsx:91`).
- **Findings:**
  - S1 icon-only toggles need a consumer `aria-label`. This is documented in the example at line 52.
- **Fix outline:** none.
- **Keyboard test coverage:** none (`Toggle/Toggle.test.tsx` uses clicks)

### Switch: base primitive

- **Severity:** Minor
- **Interactive?** yes. A `<button role="switch" aria-checked>`.
- **Findings:**
  - S1 `Switch/Switch.tsx:164`: without `label`, the switch has no accessible name unless the consumer passes `aria-label`. There is no fallback or dev warning.
  - K4 `Switch/Switch.tsx:10`: focus-visible ring present. Good.
- **Fix outline:** Warn in dev when there is no label or aria-label. (The custom Enter/Space handler calls `preventDefault()` before toggling, `Switch.tsx:120-122`, which suppresses the native click, so it doesn't double-toggle. An earlier draft of this audit flagged it, wrongly.)
- **Keyboard test coverage:** none (no test file)

### QuickAction: action card

- **Severity:** Minor
- **Interactive?** yes. A card button or link with an icon, title, and subtitle.
- **Findings:**
  - K1/S2 `QuickAction/QuickAction.tsx:145-156`: the `as="a"` + `disabled` path keeps `href` and only adds `aria-disabled`, so Enter still navigates.
  - S1 `QuickAction/QuickAction.tsx:122-127`: the icon slot is not `aria-hidden`. Custom non-lucide icons would be announced (unverified per consumer).
  - S3 the title and subtitle are divs inside the button. The accessible name is title plus subtitle concatenated. This is acceptable.
- **Fix outline:** When disabled, drop `href` and add `tabIndex=-1`, or render a `<span>`. Wrap the icon in `aria-hidden`.
- **Keyboard test coverage:** none

### RowActionToolbar: row actions

- **Severity:** Minor
- **Interactive?** yes. `role="toolbar"` with arrow-key navigation and hover reveal.
- **Findings:**
  - K5 `RowActionToolbar/RowActionToolbar.tsx:124-140`: hidden with `opacity-0` on fine pointers but revealed on `focus-within` and `group-focus-within`. Good, no hover-only trap.
  - K2 `RowActionToolbar/RowActionToolbar.tsx:15-41`: arrows work, but every button stays in the Tab order (no roving tabindex). The APG toolbar pattern uses one tab stop, which matters when many rows each add N stops.
  - S1 `RowActionToolbar/RowActionToolbar.tsx:178`: `aria-label` plus a Tooltip with the same text gives a duplicate description (see ThemeToggle).
- **Fix outline:** Add roving tabindex: only the active button gets `tabIndex=0`.
- **Keyboard test coverage:** partial (`RowActionToolbar/RowActionToolbar.test.tsx`, arrow nav)

---

## Text inputs

### Input: base primitive

- **Severity:** Pass
- **Interactive?** yes. Native input with stacked, floating, or hidden label.
- **Findings:**
  - S1/S4 `Input/Input.tsx:236-257,296-304`: label `htmlFor`, `aria-invalid`, `aria-describedby` (error and helper), and an error with `role="alert"`. Good.
  - K4 `Input/Input.tsx:12`: `focus:ring-2 ring-ring` replaces the outline. Good.
  - Minor `Input/Input.tsx:255`: floating mode forces `placeholder=" "`, so any user placeholder or hint is dropped silently.
- **Fix outline:** none required.
- **Keyboard test coverage:** none (`Input/Input.test.tsx` covers ARIA wiring only)

### TextAreaPlain: base primitive

- **Severity:** Pass
- **Interactive?** yes. Native textarea.
- **Findings:**
  - S4 `TextAreaPlain/TextAreaPlain.tsx:440-448`: the character counter is in `aria-describedby` but is not a live region. Reaching the max is announced only on re-focus (Minor).
  - Labels, error alert, and focus ring are fine (lines 357-358, 383-423, 13).
- **Fix outline:** Announce a near-limit or at-limit message politely.
- **Keyboard test coverage:** partial (`TextAreaPlain/TextAreaPlain.test.tsx`)

### Textarea (rich by default): input

- **Severity:** Minor
- **Interactive?** yes. Wraps the TextAreaRich (Kerebron/ProseMirror) contenteditable, with a plain fallback.
- **Findings:**
  - S1 `Textarea/Textarea.tsx:534-543`: the visible `<label>` has no `htmlFor` because the editable is a contenteditable. The name is supplied through `aria-label={label}` (lines 599, 639), but clicking the internal label does not focus the editor.
  - K1/K2 the rich surface adds a block gutter menu and editor chrome (`Textarea/Textarea.tsx:413-431`). Its keyboard model lives in TextAreaRich and was not audited here (unverified).
  - `eslint-disable jsx-a11y/no-static-element-interactions` at `Textarea/Textarea.tsx:545`: suppressed on a wrapper div that only re-dispatches focus, blur, and key events. Justified.
  - S4 the character count has the same behavior as TextAreaPlain (not live).
- **Fix outline:** Give the internal label an id and `aria-labelledby`, plus a click handler that calls `focusEditor`, as is already done for external labels (lines 369-385). Audit the TextAreaRich gutter menu separately.
- **Keyboard test coverage:** partial (`Textarea/Textarea.test.tsx`, focus redirection)

### InlineEdit: data display and edit

- **Severity:** Major
- **Interactive?** yes. A display button switches to an input, select, or textarea. This is directly relevant to patient-header "read every value".
- **Findings:**
  - S3/S1 `InlineEdit/InlineEdit.tsx:273`: the display button has `aria-label={labels.edit(label)}` ("Edit Phone"), which overrides its content. Tabbing to it, a screen reader user hears "Edit Phone, button" and never hears the current value.
  - S3 `InlineEdit/InlineEdit.tsx:241-257`: the read-only mode renders a bare `<div>` with the value and does not render `label` at all. In browse mode the value has no label association.
  - K5 `InlineEdit/InlineEdit.tsx:292`: the pencil icon is revealed on hover and on `group-focus-visible`. OK.
  - K3 good: focus moves to the field on edit and back to the display on commit or cancel (lines 151-157).
  - S4 good: saving status uses `role="status"` with sr-only text (lines 282-288), and errors use `role="alert"`.
- **Fix outline:** Build the name from the label and value, for example `aria-label={\`${label}: ${value || empty}\`}`with "Edit" in`aria-describedby`, or use `aria-labelledby`pointing at a label span and the value span. In read-only mode, render label and value as a `<dl>`pair (a bare`<div>` has the generic role and can't take an accessible name).
- **Keyboard test coverage:** partial (`InlineEdit/InlineEdit.test.tsx`, Enter/Escape)

### PhoneInput (+ PhoneInputGroup): input

- **Severity:** Major
- **Interactive?** yes. A formatted tel Input. The group adds a type select and add/remove buttons.
- **Findings:**
  - S1 `PhoneInput/PhoneInput.tsx:238-239`: in PhoneInputGroup, only row 0 gets `label`. Rows 2+ render an Input with no label at all; the placeholder "(555) 555-5555" is the only cue.
  - S1 `PhoneInput/PhoneInput.tsx:250-254`: the type `<select>` ids are `phone-type-${index}`, not instance-unique. Two groups on a page produce duplicate ids, so labels bind to the wrong control.
  - S1 `PhoneInput/PhoneInput.tsx:301,332`: every row says "Remove phone number" or "Add phone number" with no row context. The type label is the same "Phone type" in every row.
  - K3 `PhoneInput/PhoneInput.tsx:214-217,323`: removing a row unmounts the focused button and focus falls to `<body>`. Add does not move focus to the new row.
  - S4 `PhoneInput/PhoneInput.tsx:83`: validation errors flow through Input's `role="alert"`. Good, but the error text is hard-coded English.
- **Fix outline:** Give every row an accessible name ("Phone 2") through `aria-label` or a hidden label. Use `useId` for the select ids. After remove, focus the previous row or the add button. After add, focus the new input. Wrap the group in a `fieldset`/`legend`.
- **Keyboard test coverage:** none (no test file)

### WebsiteInput (+ WebsiteInputGroup): input

- **Severity:** Major
- **Interactive?** yes. Same pattern as PhoneInputGroup.
- **Findings:**
  - S1 `WebsiteInput/WebsiteInput.tsx:273-281`: rows 2+ have no label (`label={index === 0 ? label : undefined}`).
  - S1 `WebsiteInput/WebsiteInput.tsx:286-290`: duplicate-prone ids (`website-type-${index}`).
  - S1 `WebsiteInput/WebsiteInput.tsx:333,362`: generic "Add website" and "Remove website" with no row context.
  - K3 removing a row loses focus to `<body>` (same pattern as PhoneInput).
- **Fix outline:** Same as PhoneInput. Extract a shared "repeatable row group" primitive so both are fixed once.
- **Keyboard test coverage:** none

### AdditionalFields: input group

- **Severity:** Minor
- **Interactive?** yes. Repeatable name/value Input pairs with a collapsible header.
- **Findings:**
  - S1 `AdditionalFields/AdditionalFields.tsx:133,145,157`: every row is labelled "Field name", "Field value", and "Remove field". These are identical across rows, with no row index or name context.
  - K3 `AdditionalFields/AdditionalFields.tsx:155`: remove unmounts the focused button, so focus is lost to `<body>`. Add does not focus the new row.
  - S2 `AdditionalFields/AdditionalFields.tsx:198-223`: the collapsible header has `aria-expanded` and `aria-controls`. Good. The count badge reads as a bare number ("Additional fields 3").
- **Fix outline:** Name rows ("Field 2 name"). Manage focus after add and remove. Give the count an sr-only "fields" suffix.
- **Keyboard test coverage:** none

### TagEditor: input

- **Severity:** Minor
- **Interactive?** yes. A combobox input with suggestions and removable tag badges.
- **Findings:**
  - S2 `TagEditor/TagEditor.tsx:268-283`: correct combobox, listbox, and activedescendant wiring. Good.
  - S4 `TagEditor/TagEditor.tsx:187-188`: Backspace on an empty input silently deletes the last tag, with no announcement of what was removed.
  - K4 `TagEditor/TagEditor.tsx:297`: the input is `outline-none` and relies on the container's `focus-within` ring (containerVariants). The container should be checked to confirm it has the ring (unverified).
  - S4 errors use `role="alert"` and saving uses `role="status"` (lines 304-321). Good.
- **Fix outline:** Announce "Removed {tag}" through a polite status region.
- **Keyboard test coverage:** good (`TagEditor/TagEditor.test.tsx`)

### Autocomplete: input

- **Severity:** Pass
- **Interactive?** yes. An APG combobox with listbox or grid popup, aria-activedescendant, arrows, Enter, Escape, and Tab.
- **Findings:**
  - K2/S2 `Autocomplete/Autocomplete.tsx:281-347,384-404`: complete keyboard model, including grid row actions (`AutocompleteGridRow.tsx:33-74`). Good.
  - S4 `Autocomplete/Autocomplete.tsx:454-462`: `emptyMessage` renders in a plain div. "No results" and result counts are not announced (Minor).
- **Fix outline:** Add a polite status with the result count or empty message.
- **Keyboard test coverage:** good (`Autocomplete/Autocomplete.test.tsx`)

### Address (+ AddressCard, AddressForm): display and input

- **Severity:** Minor
- **Interactive?** partly. The address display can be a maps link. AddressForm is built on Input.
- **Findings:**
  - S3 `Address/Address.tsx:267-271`: the maps link uses `target="_blank"` with no "opens in new tab" text.
  - K4 `Address/Address.tsx:363-371`: the AddressCard phone link has no focus style (browser default only). The phone icon is `aria-hidden`. Good.
  - S1 `Address/AddressForm.tsx:316-426`: all fields go through Input with labels. Good. There is no `fieldset`/`legend` grouping. The Google Places dropdown (`AddressForm.tsx:222-311`) is third-party markup whose keyboard and screen reader behavior is not controlled here (unverified).
- **Fix outline:** Add sr-only "(opens in new tab)" text. Wrap AddressForm in a fieldset with a legend.
- **Keyboard test coverage:** none

### LogoUploader: input

- **Severity:** Pass
- **Interactive?** yes. A sr-only file input with a label drop target and a remove button.
- **Findings:**
  - K1/K4 `LogoUploader/LogoUploader.tsx:260-274,111`: a real file input reached by Tab, with a `peer-focus-visible` ring on the visible target. Good.
  - K3 `LogoUploader/LogoUploader.tsx:200-206,246`: after remove, focus returns to the input. Good.
  - S4 `role="status"` for uploading and removing, `role="alert"` for errors (lines 310-321, 341-349). Good.
- **Fix outline:** none.
- **Keyboard test coverage:** none (`LogoUploader/LogoUploader.test.tsx` covers upload flow, no keyboard)

### CSVColumnMapper: workflow

- **Severity:** Major
- **Interactive?** yes. Column cards with Select mapping, ignore toggles, a file picker, and an import progress overlay.
- **Findings:**
  - S3 `CSVColumnMapper/CSVColumnMapper.tsx:271-301`: mapped and needs-mapping status is shown only by a colored circle icon (both `aria-hidden`) and the border color. A screen reader user cannot tell which columns still need mapping.
  - K3/S4 `CSVColumnMapper/CSVColumnMapper.tsx:106-127`: the "modal" import overlay is a fixed div with no `role="dialog"`, no focus move or trap, and no `role="progressbar"` or live text. The background stays tabbable while it is shown.
  - S1 `CSVColumnMapper/CSVColumnMapper.tsx:533`: the Font Awesome `<i className="fas fa-file-csv">` is not `aria-hidden`.
  - S4 `CSVColumnMapper/CSVColumnMapper.tsx:524-530`: "Processing file..." is not announced (no status role). Hard-coded `id="csv-file-upload"` at line 521 is duplicate-prone.
  - S3 `CSVColumnMapper/CSVColumnMapper.tsx:302-325`: column names and sample values are truncated, with `title` as the only fallback.
- **Fix outline:** Add sr-only status text per card ("Mapped" or "Needs mapping"). Render the progress in Modal with `role="progressbar"` and `aria-valuenow`. Add `aria-hidden` to decorative icons and a `role="status"` for processing.
- **Keyboard test coverage:** none (no test file)

---

## Choice controls

### Checkbox (+ CheckboxGroup): base primitive

- **Severity:** Minor
- **Interactive?** yes. A native checkbox with an overlay icon.
- **Findings:**
  - S2 `Checkbox/Checkbox.tsx:249-257,236-245`: CheckboxGroup nests an unnamed `role="group"` div inside a `<fieldset>`. This is a redundant, unnamed group, and some screen readers announce "group" twice.
  - S1 `Checkbox/Checkbox.tsx:112`: consumer `aria-describedby` passed via props replaces the internal description and error ids instead of merging with them.
  - K4 `Checkbox/Checkbox.tsx:16`: focus-visible ring present. `indeterminate` is set on the DOM (line 87). Good.
- **Fix outline:** Drop the inner `role="group"`. Merge `aria-describedby` the way Input does (`Input/Input.tsx:223-229`).
- **Keyboard test coverage:** none (`Checkbox/Checkbox.test.tsx` covers ARIA only)

### Radio (+ RadioGroup): base primitive

- **Severity:** Minor
- **Interactive?** yes. Native radios, so arrow keys work natively.
- **Findings:**
  - S2 `Radio/Radio.tsx:167-176`: `<fieldset role="radiogroup">`. Overriding the fieldset role can break legend-based naming in some AT/browser pairs (unverified). A native fieldset of radios needs no role.
  - S2 `Radio/Radio.tsx:227-240,311-324`: a group `error` does not set `aria-invalid` on the radios. The error is only described on the fieldset.
  - S1 a Radio without `label` is unnamed unless the consumer passes `aria-label`.
- **Fix outline:** Remove `role="radiogroup"`, or keep it with `aria-labelledby` pointing at the legend id. Propagate `aria-invalid` through context.
- **Keyboard test coverage:** none (`Radio/Radio.test.tsx`)

### PillSelect: choice

- **Severity:** Major
- **Interactive?** yes. A pill trigger opening a portaled `role="listbox"` of option buttons.
- **Findings:**
  - K2 `PillSelect/PillSelect.tsx:165-206`: the popup is `role="listbox"`, but there is no ArrowUp/Down, Home, or End handling. Options are separate Tab stops. Screen readers in listbox (focus) mode tell users to use arrows, which do nothing.
  - K3/K5 `PillSelect/PillSelect.tsx:163-209`: the listbox is portaled to the end of `<body>`. Tabbing past the last option leaves the popup open and moves focus to whatever follows `<body>` content. There is no Tab-to-close.
  - K3 good: focus moves into the list on open (lines 117-125). Escape closes and returns focus (line 127).
  - S2 `PillSelect/PillSelect.tsx:141`: "No options" is hard-coded English.
- **Fix outline:** Add roving focus with arrows, Home, and End, and close on Tab. Alternatively, reuse Select's listbox logic.
- **Keyboard test coverage:** partial (`PillSelect/PillSelect.test.tsx`, 1 keyboard case)

### Select: base primitive

- **Severity:** Major
- **Interactive?** yes. A `role="combobox"` button with a portaled listbox, optional search, multi-select, and typeahead.
- **Findings:**
  - S2 `Select/Select.tsx:723-740`: the search input sets `aria-activedescendant`, `aria-controls`, and `aria-autocomplete` but has no `role="combobox"`. `aria-activedescendant` is allowed on a textbox, and `aria-controls` does point it at the listbox, so this is not invalid ARIA. It is a mismatch with the APG combobox pattern, which screen readers are tuned for, so the highlighted option may not be announced as the user arrows from the search field (unverified: confirm with NVDA, JAWS and VoiceOver in Phase 0). See also #753 item 3.
  - K3/K5 `Select/Select.tsx:475-518,682-760`: there is no Tab handling. Tab from the trigger or search leaves the portaled popup open, and focus moves to the next page element while the list floats.
  - S4 `Select/Select.tsx:754-757`: the "no results" item is a bare `<li>` inside `role="listbox"` (not an option), and the filtered count is never announced.
  - K2/S2 good: arrows, Home, End, Enter/Space, typeahead, and Escape with focus return (lines 363-368, 415-527). Trigger combobox wiring (lines 612-633) and `aria-selected` and `aria-disabled` on options (lines 897-911) are in place.
  - S1 `Select/Select.tsx:736,749`: "Search options" and "Options" are hard-coded English.
- **Fix outline:** Give the search input `role="combobox"` with `aria-expanded`, to match the APG combobox pattern. Close on Tab. Move the empty state out of the listbox into a `role="status"`.
- **Keyboard test coverage:** good (`Select/Select.test.tsx`)

### CountryCodeDropdown: choice

- **Severity:** Major
- **Interactive?** yes. A trigger button with a portaled listbox of option buttons and a search field.
- **Findings:**
  - K3 `CountryCodeDropdown/CountryCodeDropdown.tsx:247-250,263`: Escape and selection call `close()`, which does not refocus the trigger. Focus sits on an unmounted option or input and falls to `<body>`.
  - S3/S1 `CountryCodeDropdown/CountryCodeDropdown.tsx:202,330`: the trigger's `aria-label="Select country code"` overrides its content, so the selected dial code or country is never announced. It also overrides any `<label htmlFor={id}>`, which the `id` prop (line 54) exists to support.
  - S2 `CountryCodeDropdown/CountryCodeDropdown.tsx:390-426`: `role="listbox"` wraps the search `<input>`, which is not an allowed child of a listbox. The search box does not use combobox or activedescendant.
  - K4 `CountryCodeDropdown/CountryCodeDropdown.tsx:450,454`: options are `focus:outline-none` with only a `bg-neutral-100` tint as the focus indicator. This is low contrast.
  - K5 the portaled panel has no Tab handling, so Tab past the last option leaves it open (same as Select).
  - S4 `CountryCodeDropdown/CountryCodeDropdown.tsx:435-437`: "No countries found" is not announced and is hard-coded English.
- **Fix outline:** Refocus the trigger on close. Use `aria-labelledby` for the label plus the selected value instead of a fixed `aria-label`. Restructure as a dialog containing a search combobox and a listbox, or reuse Select with `searchable`. Use the shared focus ring on options.
- **Keyboard test coverage:** none (`CountryCodeDropdown/CountryCodeDropdown.test.tsx` has no keyboard cases)

### CountryDropdown: choice

- **Severity:** Major
- **Interactive?** yes. A thin wrapper over `CountryDropdownBase` (`CountryDropdown/CountryDropdown.tsx:25-38`).
- **Findings:**
  - Inherits every CountryCodeDropdown finding. `aria-label` defaults to "Select country" (line 26), which hides the selected country name from screen readers.
- **Fix outline:** Fixed by the CountryCodeDropdown fixes.
- **Keyboard test coverage:** none (`CountryDropdown/CountryDropdown.test.tsx`, render only)

### LanguageSelector (+ Native, Inline): choice

- **Severity:** Blocker
- **Interactive?** yes. A custom listbox popup, plus native-select and inline variants.
- **Findings:**
  - K1/K2 `LanguageSelector/LanguageSelector.tsx:230-254`: options are `<li role="option">` with `onClick` and an Enter-only `onKeyDown`, but they have no `tabIndex`. There is no arrow handling, and focus is never moved into the list. A keyboard user can open the popup but cannot reach or choose any language.
  - K3 `LanguageSelector/LanguageSelector.tsx:161-168`: the Escape listener is always attached (empty deps), closes without refocusing, and the popup is portaled to the end of `<body>`.
  - S3 `LanguageSelector/LanguageSelector.tsx:191`: the trigger `aria-label={label}` overrides the selected language name. Flag emoji (lines 200-201, 246-247) are not `aria-hidden`, so they are read as "flag: United States".
  - K2 `LanguageSelector/LanguageSelector.tsx:389-421`: LanguageSelectorInline uses `role="radiogroup"` with `role="radio"` buttons. Every button is a Tab stop, there is no arrow-key roving, there is no focus style, and the visible text is the code ("EN"), which is spelled out letter by letter.
  - LanguageSelectorNative (lines 318-340) is accessible (native select).
- **Fix outline:** Rebuild the popup on Select, or add roving focus, arrows, Enter/Space, and Escape with refocus. Use `aria-labelledby` (label plus value) on the trigger. Add `aria-hidden` to flags. Give the inline radiogroup roving tabindex, arrows, and full language names as `aria-label`.
- **Keyboard test coverage:** none (no test file)

### UserPicker: choice

- **Severity:** Pass
- **Interactive?** yes. Trigger button plus popup with a search combobox and listbox.
- **Findings:**
  - K2/K3 `UserPicker/UserPicker.tsx:239-259,326-333`: arrows, Home, End, Enter, Escape (refocus), and Tab-close are all handled. Search has `role="combobox"` with activedescendant (lines 375-394). Good.
  - S3 `UserPicker/UserPicker.tsx:277-286`: with multiple selections the trigger reads "3 selected" and hides the names. Minor; consider `aria-describedby` with the names.
- **Fix outline:** Optional: expose the selected names in the description.
- **Keyboard test coverage:** partial (`UserPicker/UserPicker.test.tsx`)

### Dropdown (+ DropdownItem, DropdownSubmenu, DropdownHeader, DropdownLabel): menu primitive

- **Severity:** Blocker
- **Interactive?** yes. A cloned trigger with a portaled `role="menu"`. Used by RecordHeader (the patient header), DateRangeFilter, BusinessHoursEditor, ChatComposer, ProviderUsersTable, and others.
- **Findings:**
  - K2/K3 `Dropdown/Dropdown.tsx:584-602,707-744`: `role="menu"` has no ArrowUp/Down, Home, End, or typeahead handling, and focus is not moved into the menu on open (only the search field is focused, when `searchable`). Because the menu is portaled to the end of `<body>` (line 748), Tab from the trigger goes to the next page control, not the menu. A keyboard user effectively cannot reach menu items. This is the patient-header "make it to the menu and read all the items" blocker.
  - K3 `Dropdown/Dropdown.tsx:435-437,482`: Escape and click-outside call `handleClose`, which never returns focus to the trigger. Focus is lost to `<body>` when the menu unmounts.
  - S3 `Dropdown/Dropdown.tsx:785-823,1304-1323`: DropdownHeader (avatar, title, subtitle, such as user name and email) and DropdownLabel are plain divs inside `role="menu"`. In menu (focus) mode, screen readers skip non-menuitem content, so that data is never read.
  - K4 `Dropdown/Dropdown.tsx:996,1157`: items are `focus:outline-none` with only a `bg-neutral-100` focus tint and no ring. This is weak or low contrast in light mode.
  - K2 `Dropdown/Dropdown.tsx:596-601`: `cloneElement` overwrites the trigger's own `onClick` and does not add ArrowDown/ArrowUp-to-open on the trigger. Items do not close the menu on activation (no close call in `DropdownItem.handleClick`, lines 958-981; unverified whether consumers rely on this).
  - Good: the submenu has arrow open and close and refocus (lines 1124-1137, 1178-1262). `menuitemcheckbox` and `aria-checked` (including mixed) are set (lines 987-990). The trigger gets `aria-haspopup`, `aria-expanded`, and `aria-controls`.
- **Fix outline:** Implement the APG menu button pattern: on open, focus the first item (last on ArrowUp). Arrows, Home, End, and typeahead move between `[role^=menuitem]` with roving tabindex. Escape closes and refocuses the trigger. Tab and Shift+Tab close the menu and continue through the surrounding tab order. Activation closes the menu. Expose header and label content as `role="group"` with `aria-labelledby` (header text as the group label), or move user info out of the menu. Use the shared `focus-visible:ring` on items.
- **Keyboard test coverage:** partial (`Dropdown/Dropdown.test.tsx`, submenu RTL arrows only; no root-menu keyboard tests)

---

## Date, time, and scheduling

### DateInput: input with picker

- **Severity:** Blocker (for `inputType` month, time, and datetime-local; Major for date)
- **Interactive?** yes. A text input plus a calendar or time popup (`role="dialog"`) portaled to `<body>`.
- **Findings:**
  - K1/K3 `DateInput/DateInput.tsx:1122,1178`: for month, time, and datetime-local the input is `readOnly`, so the popup is the only way to set a value. The popup is portaled to the end of `<body>`, and focus is never moved into it (the only `.focus()` is the Escape refocus at line 614). From the trigger, Tab goes to the next page control. Keyboard users cannot set month, time, or datetime values. BusinessHoursEditor's rules variant inherits this.
  - S1/S2 `DateInput/DateInput.tsx:877-900`: day buttons are named only "15", with no month, year, or weekday. Selected and today states are color or border only (no `aria-pressed` or `aria-current="date"`). There is no grid semantics or arrow-key navigation; the grid has up to 42 Tab stops. Weekday headers "Su" and "Mo" (lines 867-874) are not associated with the cells.
  - K4 `DateInput/DateInput.tsx:1162`: the calendar trigger is `focus:outline-none` with only a text color change on focus, so there is no visible focus indicator.
  - K3 `DateInput/DateInput.tsx:1006,643,667`: Done and selection close the popup without refocusing the trigger or input.
  - S2 month buttons (lines 847-861) show "Jan" with selection by color only.
  - S4 `DateInput/DateInput.tsx:1180-1188`: the error has `role="alert"`. Good. The error color is an inline `#ef4444` (contrast unverified).
- **Fix outline:** Move focus into the dialog on open (selected day or today), trap focus or close on Tab, and refocus the trigger on every close. Implement the APG date-picker grid: `role="grid"`, arrows, PageUp/PageDown, Home/End, full date `aria-label`, `aria-selected`, and `aria-current`. Allow typed entry for time and month (or use native inputs). Add a focus ring to the trigger.
- **Keyboard test coverage:** partial (`DateInput/DateInput.test.tsx`, typing only; no picker keyboard tests)

### DateRangePicker (+ DateRangeFilter): picker

- **Severity:** Blocker
- **Interactive?** yes. A trigger button with a `role="dialog"` popup (portaled) containing presets and a two-month grid. There is a mobile bottom-sheet variant.
- **Findings:**
  - K1/K3 `DateRangePicker/DateRangePicker.tsx:832-848`: the desktop popup is portaled to `<body>` and focus is not moved into it, so Tab from the trigger skips it. There is no text-entry alternative, so a keyboard user cannot pick a range. (The mobile sheet does use `useFocusTrap`, lines 367 and 745-758.)
  - S1/S2 `DateRangePicker/DateRangePicker.tsx:658-692`: day buttons are named only by the day number. Start, end, in-range, and today states are styling only. There is no grid or arrow navigation (42 or 84 Tab stops).
  - S2 `DateRangePicker/DateRangePicker.tsx:860-873`: the active preset is shown by color only (no `aria-pressed`).
  - S1 `DateRangePicker/DateRangePicker.tsx:757,766`: hard-coded `id="mobile-date-range-title"` collides across instances.
  - S2 `DateRangePicker/DateRangePicker.tsx:1015-1036`: DateRangeFilter builds on Dropdown and inherits its Blocker. The active preset is color-only (line 1031).
  - `eslint-disable jsx-a11y/click-events-have-key-events, no-static-element-interactions` at line 731: on the mobile backdrop click-to-close. Acceptable, because Escape closes (line 412).
- **Fix outline:** Focus the start-date cell on open. Add grid roles, arrows, full-date labels, and `aria-selected` for start and end. Close on Tab and refocus the trigger. Add `aria-pressed` to presets. Use `useId` for the title id. Consider start and end text inputs.
- **Keyboard test coverage:** none (`DateRangePicker/DateRangePicker.test.tsx`, no keyboard)

### BusinessHours (+ CompactHours, HoursSummary, OpenStatusBadge): data display

- **Severity:** Minor
- **Interactive?** mostly no. HoursSummary has a disclosure button.
- **Findings:**
  - S3 `BusinessHours/BusinessHours.tsx:404-438`: day and hours pairs are generic divs and spans. Rows are readable linearly but not as label and value pairs (no `<dl>` or table), and "9:00 AM - 5:00 PM" is read with a literal hyphen.
  - S3 `BusinessHours/BusinessHours.tsx:600-606,626-632`: the title is a div, not a heading, so it does not appear in heading navigation.
  - S2 `BusinessHours/BusinessHours.tsx:767-776`: the HoursSummary button has `aria-expanded` but no `aria-controls`, and contains block `<div>`s. It has no focus-visible style (browser default only).
  - S3 OpenStatusBadge has text ("Open Now" or "Closed") alongside the colored dot (`aria-hidden`). Good. The strings are hard-coded English.
- **Fix outline:** Render the schedule as `<dl>` (dt for day, dd for hours) or a table. Use "to" or an en dash with an sr-only "to". Make the title a heading with a level prop.
- **Keyboard test coverage:** none (`BusinessHours/BusinessHours.test.tsx`, render only)

### BusinessHoursEditor: editor

- **Severity:** Blocker (rules variant with the default `timeEntry="picker"`, and the per-day Copy menu); days variant otherwise Minor
- **Interactive?** yes. Per-day time slots, or rule rows with day toggles.
- **Findings:**
  - K1 `BusinessHoursEditor/BusinessHoursEditor.tsx:700-711,731-742`: the rules variant uses `DateInput inputType="time"` (readOnly, with an unreachable picker; see DateInput) when `timeEntry` is "picker" (default at line 220). Keyboard users cannot set times.
  - K2 `BusinessHoursEditor/BusinessHoursEditor.tsx:355-382`: the Copy to all days / weekdays action uses Dropdown and inherits its Blocker.
  - S1 `BusinessHoursEditor/BusinessHoursEditor.tsx:656,771`: every rule fieldset legend is the identical "Availability rule", and the remove button is the generic "Remove availability rule" with no rule index or days.
  - K3 `BusinessHoursEditor/BusinessHoursEditor.tsx:516-523,764-771`: removing a slot or rule unmounts the focused button, so focus falls to `<body>`.
  - Good: the days variant uses native `type="time"` Inputs with day-specific `aria-label` (lines 432-446). Rule day toggles use `aria-pressed` with full day names (lines 666-683).
- **Fix outline:** Fix DateInput and Dropdown, or default the rules variant to `timeEntry="text"`. Number the legends ("Rule 2: Mon–Fri"). Manage focus after remove.
- **Keyboard test coverage:** partial (`BusinessHoursEditor/BusinessHoursEditor.test.tsx`)

### ScheduleCalendar: data display and actions

- **Severity:** Major
- **Interactive?** yes. A day or week time grid with focusable hour cells and appointment blocks.
- **Findings:**
  - S3 `ScheduleCalendar/ScheduleCalendar.tsx:374-375`: the appointment `aria-label` is "{name}, {time}". Status (confirmed, pending, completed, cancelled) is conveyed only by background color (`getStatusColor`), and the legend (lines 406-426) is a color key.
  - S1 `ScheduleCalendar/ScheduleCalendar.tsx:338-342`: hour cells are named "Add appointment at 9 AM" with no day or date. In week view, seven identical names repeat per hour.
  - K2 `ScheduleCalendar/ScheduleCalendar.tsx:333-363`: every hour cell is a separate Tab stop (7 days × N hours plus appointments) with no grid or roving navigation. These are `div role="button"` with no explicit focus style (browser default only; global resets unverified).
  - S1 `ScheduleCalendar/ScheduleCalendar.tsx:198,219`: "Previous" and "Next" do not say "week" or "day". The heading change (lines 241-250) is not announced. The locale is hard-coded `en-US`.
  - S3 week-view day headers (lines 266-296) are divs, not associated with columns. Today is color-only.
- **Fix outline:** Add the status to the appointment name (and a visible text or icon). Give cell labels the full date. Use `role="grid"` with roving tabindex and arrow keys, or make cells non-tabbable and provide an "Add appointment" button with a date/time form. Label navigation with the unit and announce the new range in a polite status.
- **Keyboard test coverage:** none (no test file)

### SchedulePicker (+ DateButton, TimeButton, RadioOption): choice

- **Severity:** Major
- **Interactive?** yes. Date chips, a time grid, and radio-like cards.
- **Findings:**
  - S2/S3 `SchedulePicker/SchedulePicker.tsx:40-61,110-121,276-285,349-358`: date and time buttons show selection by styling only. There is no `aria-pressed`, `aria-checked`, or `aria-selected`.
  - S2 `SchedulePicker/SchedulePicker.tsx:171-184`: RadioOption is `div role="button"` with no `aria-checked`. It should be `role="radio"` within a radiogroup, or a native radio. Its focus style relies on `focus-within` variants (line 135).
  - S1 `SchedulePicker/SchedulePicker.tsx:265-270,335-340`: `<label>` elements are not associated with anything (no `htmlFor` or `aria-labelledby`), so the date and time groups are unnamed.
  - S4 `SchedulePicker/SchedulePicker.tsx:441-449`: the time picker appears after a date is chosen, with no announcement. The `en-US` weekday and month format is hard-coded (line 54).
- **Fix outline:** Use `role="radiogroup"` with `aria-labelledby` and roving arrows, and `role="radio"` with `aria-checked` on chips (or `aria-pressed` if toggle semantics are intended). Convert RadioOption to a native radio and label. Announce when times load.
- **Keyboard test coverage:** none (no test file)

---

## Range inputs

### Slider: base primitive

- **Severity:** Minor
- **Interactive?** yes. A custom `role="slider"` div with arrows, Home, and End, plus a hidden native range for forms.
- **Findings:**
  - K2 `Slider/Slider.tsx:302-324`: no PageUp/PageDown (an APG-recommended larger step).
  - S1 `Slider/Slider.tsx:350-368,441-447`: the visible label's `htmlFor` targets the hidden `aria-hidden tabIndex=-1` range input. Clicking the label focuses an aria-hidden element. The label also contains the live value, so the accessible name changes as the value changes.
  - Good: valuemin, valuemax, valuenow, and valuetext, the `aria-labelledby` fallback, a focus-visible ring (line 399), and RTL arrow inversion.
- **Fix outline:** Point the label at the slider (`aria-labelledby` only, no `htmlFor`). Move the value out of the label. Add PageUp/PageDown.
- **Keyboard test coverage:** partial (`Slider/Slider.test.tsx`)

### SliderCalculator: composite

- **Severity:** Pass
- **Interactive?** yes. Several Sliders, a result, and a "show the math" disclosure.
- **Findings:**
  - S4 `SliderCalculator/SliderCalculator.tsx:247-259,320-322`: a debounced polite live region announces the result. Good.
  - S2 `SliderCalculator/SliderCalculator.tsx:367-380`: the disclosure has `aria-expanded` and `aria-controls`. It has no focus-visible style on a dark background, and the browser default outline may be low contrast (Minor).
  - Inherits Slider's Minor items.
- **Fix outline:** Add a light focus ring for the dark panel.
- **Keyboard test coverage:** partial (`SliderCalculator/SliderCalculator.test.tsx`)

---

## Other

### PermissionsEditor: editor

- **Severity:** Major
- **Interactive?** yes. Collapsible permission groups with nested checkboxes and an employer list.
- **Findings:**
  - S2 `PermissionsEditor/PermissionsEditor.tsx:319-333`: the group header toggle has no `aria-expanded` or `aria-controls`, so collapsed or expanded state is not announced.
  - S3 `PermissionsEditor/PermissionsEditor.tsx:119-177`: parent, child, and grandchild hierarchy is conveyed only by indentation (`ms-4`). There is no nested `role="group"` with a name, or tree semantics. Children become disabled when the parent is unchecked (line 147) with no explanation.
  - S1 `PermissionsEditor/PermissionsEditor.tsx:143-161`: Checkbox is rendered without `label` plus a separate `<label htmlFor>`. This works, but it duplicates the Checkbox's own label API.
  - K4 `PermissionsEditor/PermissionsEditor.tsx:122-125,319-322`: toggle buttons have only hover styles and no focus ring (browser default).
  - S3 the employer address is separated by "|" and "-" characters (lines 419-420), which are read literally.
- **Fix outline:** Add `aria-expanded` and `aria-controls` to group headers. Wrap children in `role="group"` with `aria-labelledby` set to the parent label. Add `aria-describedby` ("Requires {parent}") on disabled children.
- **Keyboard test coverage:** none (no test file)

### ESheet (wrapper): integration

- **Severity:** Pass (N/A)
- **Interactive?** n/a. `src/components/ESheet/` contains only `EsheetBuilder.stories.tsx`, `EsheetRenderer.stories.tsx`, and `MAINTAINERS.md`. There is no wrapper source. The renderer and builder live in the `packages/esheet` submodule, which is out of scope.
- **Findings:** none in this repo. The esheet submodule needs its own audit (unverified).
- **Fix outline:** Audit `packages/esheet` in its own repository.
- **Keyboard test coverage:** none

---

## Group summary

**Counts (44 assigned folders): 5 Blocker, 12 Major, 14 Minor, 11 Pass, 2 N/A (no source).**

- **Blocker (5):** Dropdown, LanguageSelector, DateInput, DateRangePicker, BusinessHoursEditor (inherited from DateInput and Dropdown).
- **Major (12):** Button, InlineEdit, PhoneInput, WebsiteInput, CSVColumnMapper, PillSelect, Select, CountryCodeDropdown, CountryDropdown, ScheduleCalendar, SchedulePicker, PermissionsEditor.
- **Minor (14):** Text, ThemeProvider/ThemeToggle, CopyButton, Switch, QuickAction, RowActionToolbar, Textarea, AdditionalFields, TagEditor, Address, Checkbox, Radio, BusinessHours, Slider.
- **Pass (11):** Icons, VisuallyHidden, Label, ButtonGroup, Toggle, Input, TextAreaPlain, Autocomplete, LogoUploader, UserPicker, SliderCalculator.
- **N/A (2):** Colors (stories only) and ESheet (stories only; source is in the `packages/esheet` submodule).

**Top cross-cutting patterns**

1. **Portaled popups without focus management.** Dropdown, DateInput, DateRangePicker (desktop), Select, CountryCodeDropdown, PillSelect, and LanguageSelector all `createPortal(..., document.body)`. Several never move focus in (Dropdown, DateInput, DateRangePicker, LanguageSelector). Most never close on Tab, and several do not return focus on close (Dropdown, CountryCodeDropdown, LanguageSelector, DateInput Done). Because the portal sits at the end of `<body>`, sequential Tab can never reach the popup. A shared `usePopoverFocus` hook, combined with `useEscapeKey` and `useClickOutside` (focus first on open, Tab closes, refocus the trigger), would fix most Blockers at once.
2. **Dropdown is the menu Blocker for the patient header.** RecordHeader and about 14 other components consume Dropdown. It has `role="menu"` without arrow-key, roving, or typeahead handling, without focus-on-open, and without focus return. DropdownHeader and DropdownLabel content inside `role="menu"` is invisible to screen readers in focus mode. Fixing `Dropdown.tsx` unblocks DateRangeFilter, the BusinessHoursEditor copy menu, and RecordHeader menus.
3. **`aria-label` overriding visible values.** InlineEdit ("Edit {label}"), CountryCodeDropdown, CountryDropdown, and LanguageSelector triggers each replace the displayed value with a static label, so screen reader users tabbing through data never hear the value. This is the core patient-header "read every piece of data" risk. Prefer `aria-labelledby` (label id plus value id) over `aria-label` on controls that display data.
4. **State conveyed by color only.** Calendar days and presets (DateInput, DateRangePicker), SchedulePicker chips, ScheduleCalendar appointment status, CSVColumnMapper mapped status, and the Dropdown, Country, and PillSelect focus tint (`focus:outline-none` plus a background tint, no ring). Add `aria-pressed`, `aria-selected`, or `aria-current` and sr-only status text. Standardize on the `focus-visible:ring-2 ring-ring` token already used by Button, Checkbox, Switch, and Toggle.
5. **Repeatable rows and removable items lose focus and names.** PhoneInputGroup, WebsiteInputGroup, AdditionalFields, and BusinessHoursEditor have unlabeled or identically labeled rows, index-based duplicate ids (`phone-type-${index}`), and remove buttons that unmount while focused, which drops focus to `<body>`. A shared repeatable-field-group helper (unique ids via `useId`, row-numbered names, focus the neighbor after remove and the new row after add) would fix all four. Button's `disabled` during `isLoading` is the same focus-loss bug in the base primitive.

Other notes: the only `jsx-a11y` suppressions in scope are `DateRangePicker.tsx:731` (mobile backdrop, justified) and `Textarea.tsx:545` (event-delegating wrapper, justified). Full keyboard tests exist mainly for Select, Autocomplete, and TagEditor. Coverage is partial for Dropdown (submenu arrows only, `Dropdown.test.tsx:456-468`; no main-menu navigation), PillSelect (Escape and focus return, `PillSelect.test.tsx:85-104`; no option navigation), and DateInput (keyboard editing, `DateInput.test.tsx:117-124`; no picker navigation). DateRangePicker, LanguageSelector, Country*, Switch, Schedule*, PermissionsEditor, and CSVColumnMapper have no keyboard tests.
