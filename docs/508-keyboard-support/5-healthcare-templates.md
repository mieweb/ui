# 508 keyboard / screen reader audit — Healthcare + Templates (group 5)

Scope: read-only source review. All paths are relative to `src/components/` unless noted.
Shared context that affects several findings:

- Lucide icons (`../Icons` re-exports `lucide-react` ^0.562) add `aria-hidden="true"` automatically when no a11y prop is set, so bare decorative icons are not flagged.
- `src/styles/base.css:478` / `init.css:421` define a global `:focus-visible` outline, so raw `<button>`s without ring classes still get a visible focus indicator. K4 is only flagged where `outline-none` removes it with no replacement.
- `Tooltip` (`Tooltip/Tooltip.tsx:339`) opens on focus and sets `aria-describedby`. It only helps when its child can take focus. Wrapping a non-focusable `<span>`, `<svg>` or `Badge` makes the content mouse-only.
- `RowActionToolbar` (`RowActionToolbar/RowActionToolbar.tsx:109`) is revealed by `focus-within` as well as hover (OK for K5). It has arrow-key nav, but every button stays in the Tab order (no roving tabindex), which differs from the APG toolbar pattern (Minor, shared).

---

## Healthcare (clinical, high priority)

### AllergyList — Healthcare / clinical list (+ AllergyManager)

- **Severity:** Major
- **Interactive?** yes. Grouped allergy list with row action toolbar (Correct/Notes/Remove), NKA toggle, drag and Alt+arrow reorder. `AllergyManager` adds the edit modal.
- **Findings:**
  - S3 `AllergyList/AllergyList.tsx:206-212`: when reordering is enabled the `<li>` gets `tabIndex=0` and `aria-label="{name}. Alt plus arrow keys to reorder."`. Focusing a row therefore announces only the allergen name. **Severity, reaction, intolerance, inactive, onset and note are not announced** in focus mode (browse mode still reads the children). For a drug-allergy list this hides clinically critical data from keyboard and SR users who arrow between rows.
  - S1 `AllergyList/AllergyManager.tsx:179`: `<Label htmlFor="alg-search">` points to no element. The injected `CodeLookup` input has no `id` and a hard-coded `aria-label="Search medical codes"`, so the visible "Allergen" label is not the accessible name (see CodeLookup).
  - S3 `AllergyList/AllergyList.tsx:244-249`: the code's display text is only in `title` on a non-focusable span, so keyboard users can't reach it. Screen readers read only "RxNorm 12345".
  - K3 `AllergyList/AllergyList.tsx:288` (unverified): Remove/Correct unmount or move the row, and nothing returns focus to the list. Focus falls to `<body>` after a remove.
  - S4 `AllergyList/AllergyList.tsx:483`: a polite live region announces reorder. Remove/NKA changes are not announced (the consumer would need to).
  - Note: `eslint-disable jsx-a11y/no-noninteractive-element-interactions, no-noninteractive-tabindex` at `AllergyList.tsx:200` is justified (focusable reorder rows).
- **Fix outline:**
  - Keep row content readable: drop the `aria-label` override. Put the reorder hint in `aria-describedby` and use `aria-keyshortcuts`.
  - Have CodeLookup accept `id` / `aria-labelledby` and wire `alg-search` to it.
  - After remove or status change, move focus to the next or previous row (or the list heading) and announce the change.
- **Keyboard test coverage:** partial. `AllergyList/AllergyMessages.test.tsx:60-83` covers the localized row label and an ArrowDown move.

### Assessment — Healthcare / assessment & plan

- **Severity:** Blocker
- **Interactive?** yes. Ordered list of assessed problems, each with a plan of orders. Drag reorder of problems and orders, move order between problems, inline order edit, add-order form, unified add row.
- **Findings:**
  - K1/K2 `Assessment/Assessment.tsx:1017-1026` plus `1311`: problem-block reorder (`useDragReorder` for concerns) is called **without `keyboard: true`**, and no move-up/down buttons or menu exist for concerns. `toolbarActions` at `:1006` excludes `'move'`. When `onReorderItems` is supplied, **reordering assessed problems is mouse/touch-only** (WCAG 2.1.1). Order rows do have Alt+arrow keys and a Move menu (`:534-545`, `:651-700`).
  - K3 `Assessment/Assessment.tsx:614-626` plus `497-507`: inline order edit unmounts on Save/Cancel/Enter/Escape (`setEditing(null)`) and does not restore focus to the row, so focus drops to `<body>`. The same happens when `AddOrderForm` submits or cancels (`:1449-1464`, `setAddingFor(null)`): focus is not returned to the "Add order" toolbar button.
  - S3 `Assessment/Assessment.tsx:540-547`: focusable order rows get `aria-label` = name plus instructions, which hides the order type, detail and priority in focus mode. Same override pattern as the other clinical lists.
  - S3 `Assessment/Assessment.tsx:397-401`: the order-type icon tooltip is on a non-focusable icon. This is mitigated by the `sr-only` label (good), but sighted keyboard users can't get the type name.
  - K5 `Assessment/Assessment.tsx:1360-1366`: the concern toolbar is forced to `opacity-0` while any nested order has focus-within. That is intentional, but keyboard users can't see concern actions while they're in the plan (Minor).
  - S4 good: the polite live region (`:1724`) announces remove, move and add.
- **Fix outline:**
  - Pass `keyboard: true` to the concern `useDragReorder`. Also add Move up/down to the concern toolbar (or a Move menu like orders have).
  - After inline edit, add-order submit or cancel, focus the order row or the triggering toolbar button.
  - Move the instruction text from `aria-label` to `aria-describedby`.
- **Keyboard test coverage:** partial. `Assessment/Assessment.test.tsx:434-490` covers order Alt+←/→ re-linking and RTL. Problem reorder and focus return are not covered.

### CaseManagementHeader — Healthcare / header (+ CaseContextBar)

- **Severity:** Minor
- **Interactive?** yes. Back button, Add Case Note / Close Case actions (icon-only below `md`), details disclosure (`dl`).
- **Findings:**
  - S3 `CaseManagementHeader/CaseManagementHeader.tsx:228-233`: the case number is announced as "#S2025-0001". The "Case#" explanation is only in `title` on a non-focusable span, and the status `Badge` (`:234`) has no "Status" label. Neither context reads as label/value pairs, unlike the `dl` details below.
  - S3 `:438`: the patient name `h2` is `truncate`. Screen readers get the full text, but sighted keyboard users see an ellipsis with no way to reveal it (no title or tooltip).
  - S2 `:483`: `aria-controls={detailsId}` refers to an element that only exists while expanded (`:497`). Harmless, but invalid while collapsed. Render the `dl` with `hidden` instead.
  - S2: neither the header nor the context bar has a landmark or label (`div` only). Consider `role="region"` / `aria-label="Case"` or a `<header>`.
  - Good: icon-only buttons are labelled (`:134`, `:222`, `:429`). The disclosure has `aria-expanded`. Details use `dl/dt/dd`. Mobile/desktop button duplicates are hidden with `display:none`, so they're not double-announced.
- **Fix outline:**
  - Add sr-only "Case number" and "Status:" prefixes, or render the context bar as a `dl`.
  - Keep the details `dl` mounted with `hidden` so `aria-controls` always resolves.
- **Keyboard test coverage:** partial. `CaseManagementHeader/CaseManagementHeader.test.tsx:66-89` covers the disclosure `aria-expanded` and toggle via a user click. No Tab-order test.

### CodeLookup — Healthcare / clinical code combobox (shared by Allergy/Medication/Order/Condition editors)

- **Severity:** Major
- **Interactive?** yes. ARIA combobox (input plus portaled listbox) with ↑↓, Enter, Esc, →/← drill-in, a coding-system radiogroup and free-text entry.
- **Findings:**
  - S1 `CodeLookup/CodeLookup.tsx:837-846`: the input's name is a **hard-coded, non-localized `aria-label="Search medical codes"`**. There is no `id`, `aria-labelledby` or `aria-describedby` passthrough (`...props` goes to the wrapper div, `:1087`). Consumers' visible labels (`Label htmlFor="alg-search"`, `"med-search"`, `"ord-search"`, ConditionEditor "Problem name\*") are not associated, and required state can't be expressed. This is a cross-cutting defect in 4 editors.
  - S4 `:1110-1135`: the result count and "N results… ↑↓ navigate" status live region only render in Card mode. In `bare` mode, which every editor uses, result counts, loading % (only in the placeholder, `:735`) and "no results" are not announced.
  - S2 `:983-1000`, `:1011-1017`: the drill-in `<button>` and the "No related entries" `<li>` sit inside `role="listbox"` but are not `option`s (invalid listbox children). Drill-in is keyboard-reachable via →, so this is a semantics issue only. `aria-autocomplete="list"` is missing on the combobox.
  - K4 `:819`, `:865`, `:951`: `focus:outline-none` is paired with `focus:ring-2` on the input and radios (OK). The active option relies on `bg-muted/60` only (low-contrast active indicator, unverified).
  - S3 `:955`: option labels are `truncate`d. Screen readers get the full text, but sighted users can't see long ICD/SNOMED descriptions.
  - Good: roving-tabindex radiogroup with RTL-aware arrows (`:763-797`), Escape layering (`:727-731`), `aria-activedescendant`, and `role="alert"` for index errors (`:1055`).
- **Fix outline:**
  - Add `inputId`, `aria-labelledby`, `aria-describedby` and `required` props (and localize the default label). Make the editors pass their label id.
  - Always render a visually hidden polite status ("12 results", "No matches", "Loading 40%") in bare mode too.
  - Move drill/empty/free-text items to `role="option"` (or outside the listbox) and add `aria-autocomplete="list"`.
- **Keyboard test coverage:** partial. `CodeLookup/CodeLookup.test.tsx:97-102, 219, 304-317` covers ArrowDown/Enter. Escape, drill, radiogroup arrows and the label association are not covered.

### ConditionEditor — Healthcare / modal editor

- **Severity:** Major
- **Interactive?** yes. Modal for add/refine/revise/observe/relate of a problem: coding rows, severity and certainty toggles, fuzzy onset.
- **Findings:**
  - S1 `ConditionEditor/ConditionEditor.tsx:630-648`: in add mode with a code search, the required "Problem name \*" is a plain `<span>` (asterisk `aria-hidden`), not a label. The input's name is CodeLookup's "Search medical codes", and the required state is not exposed.
  - S2 `:243-292`, `:879-904`: severity and confidence are **mutually exclusive** choices implemented as `aria-pressed` toggle buttons in `role="group"`. Screen readers hear "toggle button, not pressed" per option rather than one-of-N. `radiogroup` semantics would match. The "Unknown" button is only named "Unknown" (group label gives context; OK).
  - S3 `:726-738`: the visual column header row is `aria-hidden`. Each coding input carries its own `aria-label` ("Code 2"), and the Primary radio has a full label (good). Acceptable.
  - S4: invalid save just disables "Save" (`:1006`). No message explains why except the onset date error. Required-field errors are not announced.
  - Good: `fieldset`/`legend` for coding (`:674`), `role="alert"` revise warning (`:566`), labelled remove buttons (`:842`), Modal focus handling (shared Modal).
- **Fix outline:**
  - Wire "Problem name" to the code-search input (needs the CodeLookup `aria-labelledby`/`required` passthrough).
  - Convert severity and confidence to `RadioGroup` (or `role="radiogroup"` with roving focus).
  - Explain disabled Save via `aria-describedby` or an inline error.
- **Keyboard test coverage:** none (`ConditionEditor/ConditionEditor.test.tsx` has no key events).

### EncounterVisit — Healthcare / visit document (composite)

- **Severity:** Minor (its own chrome). It inherits the Major/Blocker issues of the embedded Assessment, ProblemList, MedicationList, AllergyList and CodeLookup.
- **Interactive?** yes. Mode switcher (eSheet/RichEdit/View/Export), section jump `<select>`, error summary with jump buttons, a modal "resolver" dialog, vitals sets, save footer.
- **Findings:**
  - Good: the custom resolver dialog has `role="dialog"`, `aria-modal`, `aria-labelledby` (`EncounterVisit/EncounterVisit.tsx:897-901`), a Tab trap with a portal-aware scope (`:505-578`), Escape via `useEscapeKey` (`:504`), focus restore (`:574-575`), and `inert` on background chrome (`:772`, `:793`, `:839`, `:942`). The error summary is `role="alert"` with buttons that move focus to the section (`:868-887`, `:412-433`).
  - S4 `:953-962`: the footer `role="status" aria-live="polite"` text changes on every response ("{count} observations documented"), which will be chatty while typing (unverified).
  - S1 `:851-855`: the section-jump `<select>` is `sm:hidden`, so desktop keyboard users have no section skip mechanism beyond Tab through the whole form (Minor; headings may suffice, unverified).
  - S3 `EncounterVisit/EncounterVitalsField.tsx:254-262`, `clinicalFieldAdapters.tsx:30-32`: a scrollable raw-answer `<pre tabIndex=0>` with `aria-label` is a justified eslint-disable.
  - K3 `EncounterVitalsField.tsx:298-313` (unverified): removing a vitals set unmounts its fieldset without moving focus.
  - Note: the form body is `EsheetRenderer` and the narrative is `DocumentMdyEditor`/Kerebron (`packages/esheet` submodule and RichTextEsheet). Their keyboard/SR behaviour is outside this folder and not audited here.
- **Fix outline:**
  - Announce only save results or errors. Keep the observation count out of the live region, or debounce it.
  - After removing a vitals set, focus the previous set's heading or the "Add vitals" button.
- **Keyboard test coverage:** partial. `EncounterVisitModes.test.tsx` (~:575) covers focus around the resolver and media dialog. `fields.test.tsx` and `EncounterClinicalFields.test.tsx` have a few key events.

### HealthSurveillance — Healthcare / surveillance list (+ OrdersGrid)

- **Severity:** Major
- **Interactive?** yes. Due/satisfied programs with an expand button revealing order checkboxes and "Add N orders". `OrdersGrid` wraps DataVis NITRO.
- **Findings:**
  - S2 `HealthSurveillance/HealthSurveillance.tsx:255-290`: "one of" alternatives are **checkboxes that behave as radios** (checking one unchecks its siblings, `:281-284`). The "one of" text (`:260`) is a plain div, with no `fieldset`/`legend` or `role="radiogroup"`. Screen reader users aren't told the options are exclusive and will hear siblings silently uncheck.
  - K3/S4 `:307-320`: "Add N orders" calls `setExpanded(null)`, which unmounts the button, so **focus is lost to `<body>`**. Nothing announces that the orders were placed.
  - S3 `:245-252`: order dependency (prerequisite chain) is conveyed by indentation and a start border. Only "after X" in the checkbox description gives it in text. Acceptable but weak.
  - S2 `:348-352`, `:363-366`: the card title "Health surveillance" and the "Done" divider are `<span>`/`<div>`, not headings, so there's no heading navigation. All strings are hard-coded English.
  - S3 `:231`: the program label is `truncate`d (full text is still in the DOM).
  - Note: `OrdersGrid.tsx:155-176` delegates to `DataVisNitroGrid` (`packages/datavis` submodule). Grid keyboard and SR behaviour were not audited here. Group-by chips (`ordersGridShared.tsx:154-166`) are a labelled `role="group"` with `aria-pressed` (OK).
- **Fix outline:**
  - Render alternatives as a `RadioGroup` inside a `fieldset` with a "Choose one" legend.
  - After placing orders, return focus to the program's expand button and announce "N orders added" in a live region.
  - Promote the title and "Done" to headings.
- **Keyboard test coverage:** none (only `evaluate.test.ts` and `orderRows.test.ts`, logic only).

### MedicationList — Healthcare / clinical list (+ MedicationEditor, MedicationReconciliation)

- **Severity:** Major
- **Interactive?** yes. Status-grouped med list with a row toolbar (Open, status toggles, note/task/remove), quick-add chips, drag and Alt+arrow reorder. Modal editor and note/task modal.
- **Findings:**
  - S3 `MedicationList/MedicationList.tsx:280-288`: the same `aria-label` override as AllergyList. A focused row announces only the drug name; **sig, EXPIRED, discontinued date, note and task are not read** in focus mode.
  - K3 `:360-365`: the status toggle buttons (Taking / Not taking / …) move the row to a different status `<section>`/`<ul>`, remounting it (unverified). **Focus is lost to `<body>`** after every reconciliation click, which is the component's core workflow.
  - S1 `MedicationList/MedicationEditor.tsx:390`: `<Label htmlFor="med-search">` is not associated with the CodeLookup input (cross-cutting CodeLookup issue).
  - S3 `MedicationList.tsx:308-313`: the code display is in `title` only.
  - S2 `:358-366`: the status toggles use `aria-pressed` for a mutually exclusive status. They're readable in context ("Taking, pressed"), but a radiogroup or menu would be clearer (Minor).
  - Good: the section `aria-label` per status, polite announcement region (`:599`), and labelled Modal close buttons.
- **Fix outline:**
  - Move the reorder hint to `aria-describedby`.
  - After a status change, focus the moved row (by id) or the next row in the old section, and announce "{drug} marked {status}".
  - Fix the CodeLookup label passthrough.
- **Keyboard test coverage:** none. `MedicationEditor.test.tsx` has no key events.

### OrderEditor — Healthcare / modal editor

- **Severity:** Major
- **Interactive?** yes. Modal form for a lab/imaging/referral order: coded search, priority radios, scheduling and details.
- **Findings:**
  - S1 `OrderEditor/OrderEditor.tsx:283`: `<Label htmlFor="ord-search">Order</Label>` is not associated. The primary field's accessible name is "Search medical codes" (CodeLookup).
  - S4 `:312-318`: the "Coded: … / Uncoded free text" status under the search updates silently. It's not a live region and not linked via `aria-describedby`.
  - S2 `:280`, `:357`, `:392`: `<section aria-label>` plus a visible `h4` duplicate each other (use `aria-labelledby`). All strings are hard-coded English (not localized, unlike sibling editors).
  - Good: the other fields use `Label htmlFor` plus `id`. Priority is a `RadioGroup`. `ModalClose` defaults to `aria-label="Close"` (`Modal/Modal.tsx:443`).
- **Fix outline:**
  - Pass the label id to CodeLookup and link the coding status via `aria-describedby` (polite).
  - Swap the section `aria-label`s for `aria-labelledby` pointing at the h4s.
- **Keyboard test coverage:** none (no test file).

### PresentingProblems — Healthcare / encounter problem selection

- **Severity:** Major
- **Interactive?** yes. Relevance toolbar per problem (aria-pressed buttons), reorderable selected rows, add-problem input, "No known problems" checkbox.
- **Findings:**
  - K1/S3 `PresentingProblems/PresentingProblems.tsx:482-484`: the explanation for the disabled "No known problems" checkbox is a `Tooltip` around a non-focusable `InfoIcon` (auto `aria-hidden`). **Keyboard and screen reader users can't reach it**, and the disabled checkbox gives no reason.
  - S3 `:309-313`: the `aria-label` override on reorderable rows hides coding chips, comments and the "out of scope" badge in focus mode.
  - S2 `:135-160`: the relevance options are mutually exclusive but implemented as `aria-pressed` toggles. A radiogroup would announce "1 of 3". The buttons have no explicit focus ring (the global `:focus-visible` outline applies, OK).
  - S4 `:380-395`: the scope banner is `role="status"`. It's fine on mount but announces on every scope change. The reorder live region is at `:491`.
  - S1 `:433-447`: the add input relies on `aria-label="Add problem"` plus a placeholder (OK). All strings are hard-coded English.
- **Fix outline:**
  - Put the explanation in visible text or `aria-describedby` on the checkbox, or make the info trigger a focusable button.
  - Use `aria-describedby` for reorder instructions. Consider `role="radiogroup"` for relevance.
- **Keyboard test coverage:** none (no test file).

### ProblemList — Healthcare / clinical list

- **Severity:** Major
- **Interactive?** yes. Grouped concern list. Every row is focusable (↑↓ roving, Enter toggles history, Alt+↑↓ reorder). It has coding chips, history expand, a row toolbar and an add input.
- **Findings:**
  - S3 `ProblemList/ProblemList.tsx:600-607`: the row's `aria-label` (name plus key hints) replaces the content, so **verification status (refuted / entered-in-error / resolved), uncertainty, relationships and codes are not announced** when a keyboard user arrows through rows. This applies always, not only when reorder is on.
  - K1/S3 `:472-479`: `UncertaintyBadge` wraps a non-focusable `Badge` in a Tooltip. The per-field uncertainty detail is mouse-only and has no other text equivalent.
  - K1/S3 `:627-629`: the full concern background tooltip (history, observations, coding) is on the non-focusable name span. Mostly duplicated by the "N assertions" disclosure (`:650-666`), so the impact is partial.
  - S2 `:596-598`, `:620-624`: Enter on the row toggles history, but the row has no `aria-expanded`. Only the inner button does. The comment calls the rows "roving", but every row is `tabIndex=0`, so each row is a Tab stop plus its chips and toolbar buttons (long Tab sequences).
  - Good: `CodingChips` is focusable with a tooltip (`:386-394`, justified eslint-disable). The history disclosure uses `aria-expanded`. Timelines are labelled `<ol>`s (`:487`, `:695`). The reorder live region is at `:956`.
- **Fix outline:**
  - Drop the `aria-label` override (use `aria-describedby` for hints). Make the rows a true roving tabindex (one Tab stop for the list).
  - Make `UncertaintyBadge` focusable (like `CodingChips`) or render its detail as sr-only text.
- **Keyboard test coverage:** none directly (no ProblemList test file. Only exercised indirectly via `EncounterConditionsField.test.tsx`).

### WebChartReportViewer — Healthcare / report launcher + modal (+ ReportTimeRange)

- **Severity:** Major
- **Interactive?** yes. Grid of report cards (`role=button`), modal with a date range, refresh and a results table or HTML.
- **Findings:**
  - S1 `WebChartReportViewer/WebChartReportViewer.tsx:291-306`: the "From:" and "To:" `<label>`s have no `htmlFor`, and the `DateInput`s get no `id`/`aria-label`, so **both date fields are unlabelled**. Same for the custom-range `DateInput`s in `ReportTimeRange` (`:515-530`).
  - S3 `:280-284`: report success/failure in the modal header is **color-only icons** (green Check / yellow AlertTriangle) with no text.
  - S4 `:336-344`: `Spinner` already renders `role="status"` with sr-only text, but the contextual loading text sits outside it, and the arrival of results (success or failure) is not announced.
  - S3 `:247-255`: card names are `truncate`d with the full text in `title`. The `aria-label` on the card exposes it to screen readers, but sighted keyboard users can't see it.
  - S3 `:350-353`: HTML results are injected with `dangerouslySetInnerHTML`. Their accessibility depends on server output (unverified).
  - Good: cards are `role="button"` + `tabIndex=0` + Enter/Space (`:228-243`). The icon-only refresh has `aria-label` (`:329`). The results table uses `TableHead`.
- **Fix outline:**
  - Give each DateInput an `id`/`aria-label` ("Start date", "End date").
  - Add text ("Report loaded" / "Report failed") next to the status icons and in a polite live region. Pass the contextual loading text to `Spinner`'s label instead of adding a second `role="status"`.
- **Keyboard test coverage:** none (no test file).

---

## Templates (marketing / report sections)

### BenchmarkTableSection — Template / report table

- **Severity:** Minor
- **Interactive?** no (optional row links).
- **Findings:**
  - K1 `BenchmarkTableSection/BenchmarkTableSection.tsx:106-108`: the `overflow-x-auto` scroll container isn't focusable, so keyboard-only users can't scroll a wide table (axe `scrollable-region-focusable`).
  - Good: sr-only `caption`, `th scope=col/row`, bars `aria-hidden` with the value in text (`:196-210`).
- **Fix outline:** add `tabIndex={0}`, `role="region"` and `aria-label` to the scroll wrapper.
- **Keyboard test coverage:** none.

### ComparisonSection — Template / comparison table

- **Severity:** Minor
- **Interactive?** no.
- **Findings:**
  - K1 `ComparisonSection/ComparisonSection.tsx:86-88`: the scrollable wrapper isn't focusable (same as BenchmarkTable).
  - S3 `:110-112`, `:139-141`: `highlightColumn` (recommended plan) is shown by color only.
  - Good: Check/X icons have sr-only "Included" / "Not included" text (`:58-75`), and `th scope` is used.
- **Fix outline:** make the wrapper a focusable region and add sr-only "(recommended)" to the highlighted header.
- **Keyboard test coverage:** none.

### CtaSection — Template

- **Severity:** Pass. `aria-labelledby` section with links/buttons.
- **Interactive?** links only. **Keyboard test coverage:** none.

### FaqSection — Template

- **Severity:** Pass. Native `<details>/<summary>` with a focus-visible ring (`FaqSection/FaqSection.tsx:35-49`) and a chevron `aria-hidden`.
- **Interactive?** yes (native disclosure). **Keyboard test coverage:** none.

### FeatureGridSection — Template

- **Severity:** Pass. `h3` per feature, decorative arrow `aria-hidden` (`:104`).
- **Interactive?** links only. **Keyboard test coverage:** none.

### HeroSection — Template

- **Severity:** Pass. Breadcrumb `nav` with `aria-label` and `aria-current="page"` (`HeroSection/HeroSection.tsx:92-119`), separators `aria-hidden`, images take a required `alt` (`templates/types.ts:13`).
- **Interactive?** links only. **Keyboard test coverage:** none.

### LandingPage — Template / page composer

- **Severity:** Pass (composition only). It inherits the section findings above. The eslint-disable at `LandingPage/LandingPage.tsx:158` is TypeScript `no-explicit-any`, not a11y.
- **Interactive?** no. **Keyboard test coverage:** none (`LandingPage.test.tsx` is rendering-only).

### LeadFormSection — Template / form

- **Severity:** Pass
- **Interactive?** yes. Native form.
- **Findings:** labels are associated via `htmlFor`/`id` (`LeadFormSection/LeadFormSection.tsx:204-233`), native `required`, `autoComplete`, and the form uses `aria-labelledby`. Validation relies on native browser bubbles (acceptable). There's no custom error summary.
- **Keyboard test coverage:** none.

### LinkGroupsSection — Template

- **Severity:** Pass. Headed link lists, icons `aria-hidden` (`:71`).
- **Interactive?** links only. **Keyboard test coverage:** none.

### LogoCloudSection — Template

- **Severity:** Minor
- **Interactive?** links (optional).
- **Findings:**
  - K5 `LogoCloudSection/LogoCloudSection.tsx:105-128` plus `src/styles/effects.css:141-161`: the marquee auto-scrolls indefinitely. It pauses only on hover or focus-within (and stops under reduced motion). There's no pause control for keyboard users when the logos aren't links (WCAG 2.2.2).
  - Good: the duplicate set is `aria-hidden` with `tabIndex=-1` and `alt=""` (`:45`, `:71`, `:115-122`).
- **Fix outline:** add a visible Pause/Play button for the marquee variant.
- **Keyboard test coverage:** none.

### MetricListSection — Template / report

- **Severity:** Minor
- **Interactive?** no.
- **Findings:** S3 `MetricListSection/MetricListSection.tsx:100-102`: the "positive" state is conveyed by a green start border only (the takeaway text may cover it; unverified).
- **Fix outline:** add sr-only status text when `positive`.
- **Keyboard test coverage:** none.

### MetricStatusBadge — Template / status

- **Severity:** Pass. The status dot is `aria-hidden` and always paired with a text label (`MetricStatusBadge/MetricStatusBadge.tsx:47-52`).
- **Interactive?** no. **Keyboard test coverage:** none.

### PdfEmbedSection — Template

- **Severity:** Pass. `<object aria-label>` with a fallback link and labelled download/open links with `aria-hidden` icons (`PdfEmbedSection/PdfEmbedSection.tsx:82-127`). Embedded PDF accessibility depends on the PDF itself.
- **Interactive?** links. **Keyboard test coverage:** none.

### PricingSection — Template

- **Severity:** Pass. Check icons `aria-hidden` beside feature text. The highlighted plan shows a text `badge` (`:76-78`).
- **Interactive?** links. **Keyboard test coverage:** none.

### ProcessStepsSection — Template

- **Severity:** Pass. `<ol>` steps, decorative connectors and icons `aria-hidden`.
- **Interactive?** no. **Keyboard test coverage:** none.

### RankedListSection — Template / report

- **Severity:** Minor
- **Interactive?** optional links.
- **Findings:** S3 `RankedListSection/RankedListSection.tsx:165`: inline-layout labels `truncate` at `w-28`. The full text is in the DOM, but sighted keyboard users can't see it. Otherwise good: `<ol>`, bars `aria-hidden`, and sr-only value (`:131`, `:186`).
- **Fix outline:** wrap the text, or add `title` plus a focusable reveal.
- **Keyboard test coverage:** none.

### ReportByline — Template

- **Severity:** Pass. `aria-labelledby` section with an sr-only `h2` (`:69-78`) and author links.
- **Interactive?** links. **Keyboard test coverage:** none.

### ReportLegend — Template

- **Severity:** Pass. `dl` of MetricStatusBadge (text) and description (`ReportLegend/ReportLegend.tsx:46-66`).
- **Interactive?** no. **Keyboard test coverage:** none.

### ReportMethodology — Template

- **Severity:** Pass. Headed sections, `safeHref` links.
- **Interactive?** links. **Keyboard test coverage:** none.

### ResourceCardsSection — Template

- **Severity:** Pass. The stretched-link `focus-visible:outline-none` (`:105`) is replaced by the card's `focus-within:ring-2` (`:75`). `line-clamp-3` excerpts remain in the DOM.
- **Interactive?** links. **Keyboard test coverage:** none.

### SplitContentSection — Template

- **Severity:** Pass. `aria-labelledby`, images take a required `alt`, bullet icons `aria-hidden`.
- **Interactive?** links. **Keyboard test coverage:** none.

### StatsSection — Template / report

- **Severity:** Minor
- **Interactive?** no.
- **Findings:** S3 `StatsSection/StatsSection.tsx:113-115`: the trend direction (`up`/`down`) is rendered as an `aria-hidden` TrendingUp/Down icon. That's by design: the prop is documented as decorative, and consumers must state the direction in `label` (`StatsSection.tsx:22`), as the story does ("Less admin time"). Information is lost only when a consumer doesn't. Screen reader users then get the number with no direction, which loses meaning in a report.
- **Fix outline:** optional hardening: a dev warning when `trend` is set and `label` looks direction-neutral, or opt-in sr-only "increased" / "decreased" text (localizable).
- **Keyboard test coverage:** none.

### TestimonialSection — Template

- **Severity:** Pass. Star rating `aria-hidden` with sr-only "Rated N out of 5" (`:80-95`), `figure/blockquote/figcaption`, avatar `alt=""` beside the visible name.
- **Interactive?** no. **Keyboard test coverage:** none.

### TileCartogramSection — Template / report map

- **Severity:** Major
- **Interactive?** no.
- **Findings:**
  - S3 `TileCartogramSection/TileCartogramSection.tsx:104-123`: each state's **bucket/category is color-only** (`bucketClass[bucket]`). The sr-only text has the name plus optional `detail`, but not the bucket's legend label, so screen reader users can't tell the category unless authors repeat it in `detail`.
  - K1 `:106-108`: the per-tile detail is in `title` on a non-focusable `<li>`. Sighted keyboard users can't get it.
  - S3: 50+ tiles in a list give no summary or table alternative (unverified whether stories provide one).
- **Fix outline:** include the legend label in each tile's sr-only text, and offer a visually-hidden or toggleable table of state → bucket → detail.
- **Keyboard test coverage:** none.

### VideoSection — Template

- **Severity:** Pass. The YouTube iframe has `title`. The native `<video controls>` requires a captions `<track>` (`VideoSection/VideoSection.tsx:53-68`). The YouTube caption quality depends on the uploaded video.
- **Interactive?** native player. **Keyboard test coverage:** none.

---

## Deprecated (one line each)

- **AGGrid:** deprecated in favor of DataVis NITRO (`AGGrid/AGGrid.tsx:160`). Not audited; exclude it from 508 scope and audit `packages/datavis` instead.
- **RichTextEditor:** deprecated in favor of Kerebron `RichEditor` (`RichTextEditor/RichTextEditor.tsx:1831`). It has `aria-label`/`aria-labelledby` passthrough (`:234-236`, `:413`). Not audited further; audit Kerebron instead.
- **TextAreaRich:** legacy deprecated in favor of the Kerebron-engined `TextAreaRich` (`TextAreaRich/TextAreaRich.tsx:40`). Not audited; audit `TextAreaRichKerebron` instead.

---

## Group summary

**Counts (37 audited, plus 3 deprecated skipped):**

| Severity | Count | Components                                                                                                                                                                                                                                                                                                    |
| -------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blocker  | 1     | Assessment                                                                                                                                                                                                                                                                                                    |
| Major    | 10    | AllergyList, CodeLookup, ConditionEditor, HealthSurveillance, MedicationList, OrderEditor, PresentingProblems, ProblemList, WebChartReportViewer, TileCartogramSection                                                                                                                                        |
| Minor    | 8     | StatsSection, CaseManagementHeader, EncounterVisit (own chrome only; it embeds the Major/Blocker lists above), BenchmarkTableSection, ComparisonSection, LogoCloudSection, MetricListSection, RankedListSection                                                                                               |
| Pass     | 18    | CtaSection, FaqSection, FeatureGridSection, HeroSection, LandingPage, LeadFormSection, LinkGroupsSection, MetricStatusBadge, PdfEmbedSection, PricingSection, ProcessStepsSection, ReportByline, ReportLegend, ReportMethodology, ResourceCardsSection, SplitContentSection, TestimonialSection, VideoSection |

Healthcare alone: Blocker 1, Major 9, Minor 2.

**Top cross-cutting patterns**

1. **`aria-label` on focusable clinical rows replaces the row content.** AllergyList `:206`, MedicationList `:282`, ProblemList `:600`, PresentingProblems `:309`, Assessment `:540`. A keyboard user arrowing rows hears only "name. Alt plus arrow keys to reorder". Severity, status, sig, refuted/entered-in-error and codes are skipped. One fix covers all five: put the hint in `aria-describedby`/`aria-keyshortcuts` and keep the content as the name. Better still, a shared `ClinicalListRow` primitive.
2. **CodeLookup can't be labelled by its consumer.** Its input has a hard-coded English `aria-label` and no `id`/`aria-labelledby`/`required` passthrough. Every editor's `<Label htmlFor="*-search">` dangles (AllergyManager `:179`, MedicationEditor `:390`, OrderEditor `:283`, ConditionEditor "Problem name \*"). Bare mode has no live result-count or loading announcement.
3. **Focus is lost when an action unmounts its own trigger or row.** Assessment inline edit and add-order, HealthSurveillance "Add N orders", MedicationList status change, Allergy/Medication remove, vitals-set remove. There's no shared "restore focus to the next logical target" helper. `useFocusTrap`/`useEscapeKey` exist, but non-modal inline flows don't use them.
4. **Tooltip or `title` used on non-focusable content as the only source of information.** ProblemList UncertaintyBadge and name history, PresentingProblems InfoIcon, `title` on allergy/med code spans, TileCartogram tiles, CaseContextBar case number. `CodingChips` (`ProblemList.tsx:386`) shows the right pattern (focusable trigger) and should be reused.
5. **Mutually exclusive choices built as `aria-pressed` toggle groups instead of radios.** PresentingProblems relevance, ConditionEditor severity and confidence, MedicationList status, HealthSurveillance "one of" checkboxes. Drag-only reorder remains in Assessment problem blocks (the `useDragReorder({keyboard:true})` option exists but isn't used there). Related color-only meaning appears in StatsSection trend (only when a consumer's label omits the direction), TileCartogram buckets, the WebChartReportViewer status icon and the ComparisonSection highlight.

Also: keyboard test coverage is thin. Only CodeLookup, Assessment (order re-link), AllergyList (one ArrowDown) and EncounterVisit (resolver focus) have any key-event tests. ProblemList, PresentingProblems, MedicationList, OrderEditor, ConditionEditor, HealthSurveillance and WebChartReportViewer have none. Many healthcare strings are hard-coded English (PresentingProblems, OrderEditor, HealthSurveillance, CodeLookup), which also blocks localized screen reader output.
