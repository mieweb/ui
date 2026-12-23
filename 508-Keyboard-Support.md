# Section 508 keyboard and screen reader support plan

- **Status:** draft plan, the first sweep (22 Dec 2026). No code changed yet.
- **Goal:** every `@mieweb/ui` component, base components first, can be fully operated with a keyboard alone and read by screen readers (NVDA, JAWS, VoiceOver), meeting Section 508.
- **Priority 1:** [PatientHeader, Dropdown and everything they're built from](#priority-1-the-patientheader-and-dropdown-component-set). They are needed first for another product integration. In [PatientHeader](#patientheader-detailed-review), a keyboard user must be able to tab into it, read every piece of patient data, reach the ⋮ menu and read every item in it.

> **How this was produced.** This was a static audit: every folder under `src/components/` was read from source (`main` at 6d4fbed7) against the checklist below. Nothing has been run in a browser or with a screen reader yet. Findings that couldn't be confirmed from code are marked "(unverified)" in the detail files. Severity was assigned by reading the code, so treat this as the work list, not a conformance report. A runtime pass with assistive technology (Phase 0) comes before any compliance claim.

## Standard and checklist

Section 508 (the 2017 refresh) incorporates **WCAG 2.0 Level A and AA**. The checklist below applies the keyboard and screen reader parts of that standard to component code:

| ID  | Check                                                                                                                                                                                                      | Main WCAG criteria  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| K1  | Every interactive element can be reached by keyboard: Tab reaches each control or composite widget, and arrow keys reach the items inside a composite (menu, tabs, radio group, grid) through roving focus | 2.1.1 Keyboard      |
| K2  | Enter or Space activates. Escape closes overlays. Arrow keys work inside composite widgets, per the [WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/)                                                       | 2.1.1               |
| K3  | Focus moves into dialogs and menus when they open, is trapped in modal dialogs, and returns to the trigger on close. Focus is never lost to `<body>`                                                       | 2.4.3 Focus Order   |
| K4  | Focus is visible                                                                                                                                                                                           | 2.4.7 Focus Visible |
| K5  | No keyboard traps, and nothing appears on hover only                                                                                                                                                       | 2.1.2, 1.4.13 (2.1) |
| S1  | Every control, image and icon button has an accessible name                                                                                                                                                | 1.1.1, 4.1.2, 3.3.2 |
| S2  | Correct roles and states (`aria-expanded`, `-selected`, `-checked`, `-pressed`, `-current`, `-controls`)                                                                                                   | 4.1.2               |
| S3  | Data can be read: label/value pairs are associated, meaning is never carried by color or an icon alone, truncated text is available in full                                                                | 1.3.1, 1.4.1        |
| S4  | Dynamic updates (toasts, errors, loading, results) are announced                                                                                                                                           | 4.1.3 (2.1), 3.3.1  |

## Results at a glance

246 component folders audited. "Base" means the general-purpose Foundations, Inputs and Components tiers.

| Tier                                   | Audited | Blocker |  Major |  Minor |        Pass | Details                                                                          |
| -------------------------------------- | ------: | ------: | -----: | -----: | ----------: | -------------------------------------------------------------------------------- |
| Foundations + Inputs (base)            |      44 |       5 |     12 |     14 | 11 (+2 n/a) | [1-foundations-inputs.md](docs/508-keyboard-support/1-foundations-inputs.md)     |
| Components A–M (base)                  |      32 |       3 |     12 |     12 |           5 | [2-components-a-m.md](docs/508-keyboard-support/2-components-a-m.md)             |
| Components P–Z (base)                  |      32 |       4 |     12 |      9 |           7 | [3-components-p-z.md](docs/508-keyboard-support/3-components-p-z.md)             |
| Modules                                |      47 |       4 |      8 |     13 |          22 | [4-modules.md](docs/508-keyboard-support/4-modules.md)                           |
| Healthcare + Templates (+3 deprecated) |      37 |       1 |     10 |      8 |          18 | [5-healthcare-templates.md](docs/508-keyboard-support/5-healthcare-templates.md) |
| BlueHive                               |      53 |       5 |     21 |     13 |          14 | [6-bluehive.md](docs/508-keyboard-support/6-bluehive.md)                         |
| PatientHeader (deep dive)              |       1 |       1 |      — |      — |           — | [below](#patientheader-detailed-review)                                          |
| **Total**                              | **246** |  **23** | **75** | **69** |      **77** |                                                                                  |

**Severity:** a **Blocker** means a keyboard or screen reader user cannot reach, operate or read something. A **Major** issue leaves the task possible but broken or confusing. A **Minor** issue is polish.

**The good news:** the foundations are solid. `eslint-plugin-jsx-a11y` (recommended rules) runs on all source. axe runs on every story through `.storybook/test-runner.ts`. `useFocusTrap`, `useEscapeKey` and `useLiveAnnouncement` already exist, and lucide icons are `aria-hidden` by default. Several components already work well and can serve as reference implementations: **SidePanel**, **AlertDialog** (it restores focus), **Select**, **Autocomplete**, **TagEditor**, **Rating**, **BoardView**, **ListView**, **OrgChart**, **ReorderableList**, **MacroLibrary** and **CreateReferralModal**. Most failures are about behavior (focus management, announcements, data that is only visible), which axe and lint can't catch.

## Priority 1: the PatientHeader and Dropdown component set

**Why first (product owner, 22 Dec 2026):** PatientHeader and Dropdown are going into another product integration that is being brought up to Section 508 support. Everything they are built from gets fixed before the rest of the library. This set is the first group of tickets under the epic.

**What they're built from** (traced from imports, 22 Dec 2026):

```mermaid
flowchart TD
  PH["PatientHeader<br/>(Blocker)"] --> DD["Dropdown<br/>(Blocker)"]
  PH --> CB["CountBadge, in the actions slot<br/>(Blocker)"]
  PH --> MO["Modal (Major)"]
  PH --> BU["Button (Major)"]
  PH --> AV["Avatar (Minor)"]
  PH --> BA["Badge (Minor)"]
  PH --> IN["Input (Pass)"]
  PH --> IC["Icons (Pass)"]
  CB --> MO
  CB --> BU
  CB --> IN
  DD --> IN
  MO --> FT["useFocusTrap<br/>(no focus restore)"]
  DD --> HK["useEscapeKey · useClickOutside<br/>useAnchoredPosition · useDirection"]
  PH --> HK
  CB --> HK
  classDef blocker fill:#fecaca,stroke:#b91c1c,color:#111;
  classDef major fill:#fde68a,stroke:#b45309,color:#111;
  classDef ok fill:#d1fae5,stroke:#047857,color:#111;
  class PH,DD,CB,FT blocker;
  class MO,BU major;
  class AV,BA,IN,IC,HK ok;
```

PatientHeader moves its ⋮ menu onto `Dropdown` (PH-1 to PH-8), so Dropdown becomes a dependency of PatientHeader too. Shared hooks the fixes need: `useFocusTrap` (restore focus), a new popover focus hook (X-2) and `useLiveAnnouncement`.

**Work order.** Each step depends only on the steps above it:

| Step | Component                                                    | Severity today | What to fix                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Audit notes                                                                  |
| ---- | ------------------------------------------------------------ | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1a   | `useFocusTrap` → **Modal**                                   | Major          | Restore focus to the opener on close, with a fallback when the opener has been removed (X-3). Set `aria-labelledby` only when a `ModalTitle` exists. Localize `ModalClose` so it stops forcing `aria-label="Close"`. Consider `inert` on the rest of the page.                                                                                                                                                                                                                                                                                                                                                                                                  | [Modal](docs/508-keyboard-support/2-components-a-m.md)                       |
| 1b   | **Button**                                                   | Major          | While loading, use `aria-disabled` instead of native `disabled` so focus isn't dropped, and announce `loadingText` through a status region (X-8).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | [Button](docs/508-keyboard-support/1-foundations-inputs.md)                  |
| 1c   | Popover focus hook (new, X-2)                                | —              | Focus into the popover on open, Escape or close returns focus to the trigger. In multi-control popovers, Tab moves through the controls and the popover closes when focus leaves it. In roving-focus menus, Tab closes immediately. Built on `useEscapeKey`, `useClickOutside` and `useAnchoredPosition`.                                                                                                                                                                                                                                                                                                                                                       | [X-2](#x-2-focus-handling-for-every-portaled-popover-usepopover)             |
| 2    | **Dropdown** (+ DropdownItem, Submenu, Header, Label)        | Blocker        | The APG menu button pattern: focus the first item on open (the last item on ArrowUp), ArrowUp/Down, Home/End, type-ahead, roving tabindex. Escape closes the menu and returns focus to the trigger. Tab and Shift+Tab close it and continue through the surrounding tab order. Activating an item closes the menu. DropdownHeader and DropdownLabel become `role="group"` labels so their content is read. Add a visible focus ring to items. Write root-menu keyboard tests; there are none today.                                                                                                                                                             | [Dropdown](docs/508-keyboard-support/1-foundations-inputs.md)                |
| 3    | **CountBadge**                                               | Blocker        | Move the "⋯" row and share menus onto Dropdown. Use the popover hook for the item list, in multi-control mode so Tab reaches every row action before closing (or make it a labelled `role="dialog"`). Add `aria-haspopup` and `aria-controls` to the badge. Return focus after the Edit and Delete modals explicitly: 1a doesn't cover it, because `RowActionMenu` closes and removes the focused item before calling Edit or Delete (`CountBadge.tsx:300-303`). Pass a return target (the row's "⋯" button, or the badge), with a fallback to the badge, or the next focusable control if deleting the last item hides the badge. Test both cancel and delete. | [CountBadge](docs/508-keyboard-support/2-components-a-m.md)                  |
| 3b   | **Select** ([#753](https://github.com/mieweb/ui/issues/753)) | Major          | Before PatientHeader's forms move onto it (PH-21): give the search field `role="combobox"` with `aria-expanded`, close the list on Tab, and move "no results" out of the listbox into a `role="status"`. Keep the existing empty-result keyboard regression tests (`Select.test.tsx`).                                                                                                                                                                                                                                                                                                                                                                          | [Select](docs/508-keyboard-support/1-foundations-inputs.md)                  |
| 4    | **PatientHeader**                                            | Blocker        | Move the ⋮ menu onto Dropdown. Put the DOM in the specified tab order with one tab stop per field (PH-22, PH-23). Add `<dl>` semantics, expanded abbreviations, allergy severity and a "+N more" button (PH-9 to PH-16). Use `useId` and fix the modal forms (PH-17 to PH-21).                                                                                                                                                                                                                                                                                                                                                                                  | [below](#patientheader-detailed-review)                                      |
| 5    | **Avatar**, **Badge**                                        | Minor          | Avatar: when it shows initials or the icon fallback, add `role="img"` and name it with the full name. Badge: the remove button's default label includes the badge text ("Remove Penicillins").                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | [2-components-a-m.md](docs/508-keyboard-support/2-components-a-m.md)         |
| 6    | **Input**, **Icons**                                         | Pass           | Keyboard tests only. Document that icon-only buttons need an accessible name. Floating-label Input drops a caller's placeholder (Minor).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | [1-foundations-inputs.md](docs/508-keyboard-support/1-foundations-inputs.md) |

**Pulled in by PatientHeader's modal forms (PH-18, PH-21).** Replace the hand-styled `<select>` and `<textarea>` with **Select**, once step 3b has fixed it, and **TextAreaPlain** (Pass). Don't use `Textarea`, which is the rich editor by default. Keep the DOB field as an `Input` with a linked format hint rather than **DateInput**, which is itself a Blocker and is not in this set.

**Integration risk.** Other products already call Dropdown, Button and Modal, so their behavior changes are visible to consumers: items close the menu when chosen, focus moves into the menu, and a loading Button stays focusable. List each change in the release notes. Where a consumer relies on the menu staying open, add a prop to keep it open (for example `closeOnSelect={false}`) rather than leaving the default inaccessible.

**Done means:** every component in this set meets the [definition of done](#phased-plan), and the [PatientHeader acceptance test](#acceptance-test-for-patientheader-add-as-patientheadertesttsx-plus-a-playwright-story-test) passes in NVDA + Firefox, JAWS + Chrome and VoiceOver + Safari. A dropdown with a header, labels, a submenu and checkbox items is checked in all three.

## Cross-cutting fixes, highest leverage first

Most Blockers trace back to a few shared primitives. Fixing these first fixes dozens of components at once, so they lead the plan.

### X-1. A real menu primitive, in `Dropdown`

The `Dropdown` root menu declares `role="menu"`, but it doesn't move focus in on open, has no ArrowUp/Down/Home/End or type-ahead, doesn't close on Tab, and doesn't return focus to the trigger (`Dropdown.tsx:435, 589-592, 656, 709`). Only submenus have arrow-key handling. Because the menu is portaled to the end of `<body>`, Tab from the trigger never reaches it.

- **Fix:** implement the APG [menu button pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) once in `Dropdown`, adding `aria-controls` and `role="group"` + `aria-labelledby` for section headings. Then replace the hand-built menus (PatientHeader, CountBadge, DashboardWidget, FileManager, MediaEditor `SpeedMarkerMenu`, the SiteHeader user menu) with `Dropdown`.
- **Fixes or unblocks:** **PatientHeader** ⋮ menu, **RecordHeader** "More actions" (already uses Dropdown), **CountBadge** (row and share menus), **DashboardWidget** and **FileManager** row menus (copied from CountBadge), the **BusinessHoursEditor** copy menu, **MediaEditor** `SpeedMarkerMenu`, the **SiteHeader** user menu, plus about 14 other Dropdown consumers. **MegaMenu** is not in this list: it renders navigation links in a region (`MegaMenu.tsx:269-321, 453-462`), not an action menu, so it gets the disclosure-navigation fix from its audit entry instead (decision 3).
- **Not separate menus:** the other `role="menu"` matches in the source are Dropdown consumers or selectors that bridge focus to Dropdown's portaled menu. RichTextEditor, TextAreaRichKerebron and ChatComposer render `Dropdown`, and ChatComposer delegates some keyboard handling to it (`ChatComposer.tsx:1934`). EncounterVisit (`:544-564`), RichTextEsheet (`:532-558`) and Textarea (`:413-431`) query `[role="menu"]` to keep a portaled Dropdown menu inside their focus scope. They get the fix through Dropdown and need no migration, but each needs a check that its focus bridge still works once Dropdown moves focus into the menu.

### X-2. Focus handling for every portaled popover (`usePopover`)

Popovers are rendered with `createPortal(…, document.body)`, so they sit at the end of the page. That's only a problem when focus isn't moved into them on open, and when Tab, Escape and closing don't bring focus back. The gaps differ by component:

- **Focus never moves in on open,** so Tab from the trigger skips the popover: **CountBadge** popover, **CollabStatus**, **DateInput**, **DateRangePicker** (desktop) and **LanguageSelector**.
- **Focus moves in, but closing and focus return are incomplete:** **CountryCodeDropdown** and **PillSelect** focus their search field or option on open (`CountryCodeDropdown.tsx:269`, `PillSelect.tsx:121`). **ProviderSelector** and the **ProviderSearchFilters** multi-select autofocus their search fields (`ProviderSelector.tsx:288`, `ProviderSearchFilters.tsx:463`). See the tier files for each one's remaining gaps.

- **Fix:** one shared hook (with `useEscapeKey` and `useClickOutside`) that moves focus into the popover on open and returns focus to the trigger on Escape or close. Tab depends on the content. In a **multi-control popover** (several buttons or fields, such as CountBadge's item list with a row-action button per item), Tab and Shift+Tab move between the controls inside, and the popover closes only when focus leaves it at either end. In a **roving-focus menu or listbox**, where arrow keys move between items, Tab closes it immediately and focus moves on. GlossaryTooltip and the `aria-controls` bridging in `useFocusTrap` (`hooks/useFocusTrap.ts:53-72`) already solve part of this.

### X-3. Dialogs must restore focus, and hand-rolled dialogs must use `Modal`

Verified: `useFocusTrap` (`hooks/useFocusTrap.ts:108-169`) and `Modal` never return focus to the element that opened them. Only `AlertDialog` does this itself (`AlertDialog.tsx:158`). Separately, many overlays don't use the trap at all.

- **Fix:** add restore-focus to `useFocusTrap`, with a fallback target for when the opener was removed, as in the PatientHeader menu. Then move these to `Modal`, `Sheet` or `SidePanel`: **AuthDialog**, **BookingDialog**, **OrderSidebar**, the **RecurringServiceCard** modal, the **SiteHeader** mobile menu, **Timeline** OrderConfirmation, the **Sidebar** mobile drawer, the **Markdown** HTML preview, the **Messaging** lightbox, **FloatingWindow**, **OnboardingWizard**, **CookieConsent**, the **ConnectionStatus** overlays, LoadingOverlay, and **CommandPalette**, which also needs dialog and listbox roles.

### X-4. Clickable cards and table rows

`Card` with `interactive` adds hover and focus styling but no `tabIndex`, role or key handling (`Card.tsx:27-34`). `<tr onClick>` and `<TableRow onClick>` have no keyboard path. jsx-a11y misses these because the `onClick` is on a capitalized component.

- **Fix:** have `interactive` cards render a real `<button>` or `<a>` (or a "stretched link" child), and add a row-action pattern to `Table`, such as a primary link cell or a row-level button. Configure jsx-a11y `settings.components` so `Card` and `TableRow` are checked like native elements.
- **Fixes:** **InvoiceList**, **PaymentHistoryTable**, **ServiceCard**, **ServiceGrid**, AddServiceCard, **OrderCard**, **DashboardWidget** rows and the **FileManager** upload card. These are all Blockers.

### X-5. An `aria-label` must not replace the data it describes

An `aria-label` overrides the element's content, so the screen reader announces the label and the value is lost: **Table** sort headers ("Sort column ascending" becomes the column header), **InlineEdit** and **PropertyList** ("Edit Email" hides the email), **SourceTip**, **StepIndicator**, **CountryDropdown**, **CountryCodeDropdown**, **LanguageSelector**, **VideoCard**, **CollabStatus**, **AppHeader** icon-button counts, and the focusable rows in **AllergyList**, **MedicationList**, **ProblemList**, **PresentingProblems** and **Assessment** (severity, sig, codes and status are never read).

- **Rule:** the visible text is the name. Put action hints in `aria-describedby` or visually-hidden text, and build names with `aria-labelledby` from the label id and value id. This is also WCAG 2.5.3 (Label in Name).

### X-6. Label/value data semantics

Headers and summaries show "LABEL value" as sibling `<span>`s, so the label isn't tied to the value. `PropertyList` already uses `<dl>`, so adopt that pattern in **PatientHeader**, **RecordHeader** (whose meta items use an icon as the only field name), **CaseManagementHeader** and **ProviderDetailHeader**.

### X-7. State and meaning carried by color or an icon alone

Selected toggles, filters and segmented controls don't set `aria-pressed` or `aria-selected` (about 7 BlueHive components; **CreateReferralModal** shows the right way). Status shown only by a dot or icon: **ConnectionDot**, the **NotificationCenter** unread dot, the CardStat trend, **FreshnessBadge**, Alert variant, Toast variant, the **ProductVersion** environment, calendar days and schedule chips, **StatsSection** trend arrows when the consumer's `label` doesn't state the direction (the arrow is documented as decorative), **TileCartogramSection** buckets and **WebChartReportViewer** icons. Several one-of-N choices are built as toggles or checkboxes rather than radios (relevance, severity, confidence, medication status).

### X-8. Focus lost when a control disables or removes itself

`Button` sets native `disabled` while loading, which drops focus to `<body>`. **RecordButton**, **DictationButton**, the voice composers, the **Pagination** end buttons, **Toast** dismiss, and remove-row actions in PhoneInput, WebsiteInput, AdditionalFields, BusinessHoursEditor and the clinical lists do the same.

- **Fix:** use `aria-disabled` while loading or processing, and move focus to a defined next target after a removal.

### X-9. Announcements

`useLiveAnnouncement` exists but is rarely used. Add announcements for AIChat streaming, recording and transcribing state, wizard step changes, form errors and successes, async search results (CodeLookup compact mode), and add/save confirmations. Toasts that auto-dismiss need pause on hover and focus (WCAG 2.2.1).

### X-10. Visible focus and hover-only content

Menu and list items use `focus-visible:outline-none` with only a faint `bg-muted/50` tint. Standardize on a token focus ring. **Tooltip** never makes its trigger focusable, so content in tooltips or `title` attributes is mouse-only: ProblemList uncertainty, the PresentingProblems info icon, allergy and medication codes, ReportDashboard bar values, and ProviderCard. ProblemList's `CodingChips` shows the right approach.

## Blockers

| Component                         | Tier       | Problem                                                                                                                                                   | Fixed by                                  |
| --------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **PatientHeader**                 | Healthcare | Tab skips all patient data and goes straight to ⋮ (observed). The ⋮ menu can't be reached or moved through by keyboard. Hidden medications can't be read. | X-1, [PH](#patientheader-detailed-review) |
| **Dropdown**                      | Inputs     | Menu: no focus-in, arrow keys or focus return. Portaled past the tab order.                                                                               | X-1                                       |
| **DateInput**                     | Inputs     | Month, time and datetime fields can't be typed into, and focus never enters the picker.                                                                   | X-2 + text entry                          |
| **DateRangePicker**               | Inputs     | Desktop calendar never receives focus. No typed entry.                                                                                                    | X-2 + text entry                          |
| **LanguageSelector**              | Inputs     | Options can't be focused.                                                                                                                                 | X-2                                       |
| **BusinessHoursEditor**           | Inputs     | Inherits the DateInput and Dropdown problems.                                                                                                             | X-1, X-2                                  |
| **CountBadge**                    | Components | Popover and "⋯" menus are portaled and never focused. No arrow keys.                                                                                      | X-1, X-2                                  |
| **CommandPalette**                | Components | No dialog or listbox roles, selection isn't announced, Tab is taken over.                                                                                 | X-3                                       |
| **Globe**                         | Components | Points can only be selected by mouse. No text alternative.                                                                                                | own                                       |
| **RecordHeader**                  | Components | "More actions" uses Dropdown.                                                                                                                             | X-1                                       |
| **SiteHeader**                    | Components | Unnamed back button. Mobile menu has no dialog behavior. User menu has no menu behavior or Escape.                                                        | X-1, X-3                                  |
| **Table**                         | Components | The sort button's `aria-label` replaces the column header name (`Table.tsx:188`).                                                                         | X-5                                       |
| **Timeline**                      | Components | Steps sit inside `role="progressbar"`, which hides them (`Timeline.tsx:175`). OrderConfirmation modal has no focus handling.                              | own, X-3                                  |
| **Assessment**                    | Healthcare | Problems can be reordered only by drag (`Assessment.tsx:1017`).                                                                                           | own (keyboard reorder)                    |
| **DashboardWidget**               | Modules    | Row click and row menu are mouse-only.                                                                                                                    | X-1, X-4                                  |
| **FileManager**                   | Modules    | Upload card and row menu are mouse-only.                                                                                                                  | X-1, X-4                                  |
| **MediaEditor**                   | Modules    | Speed markers open only by right-clicking a word that can't take focus.                                                                                   | own                                       |
| **ReportDashboard**               | Modules    | Bar values exist only in `title`. Bars have no progressbar role or value.                                                                                 | X-7, X-10                                 |
| **InvoiceList**                   | BlueHive   | `<tr onClick>` is the only way to open an invoice (`InvoiceList.tsx:317-320`).                                                                            | X-4                                       |
| **PaymentHistoryTable**           | BlueHive   | Same mouse-only row.                                                                                                                                      | X-4                                       |
| **SSOConfigForm**                 | BlueHive   | The certificate input is hidden and the visible "Select file" button does nothing.                                                                        | own                                       |
| **ServiceCard** / **ServiceGrid** | BlueHive   | The cards are mouse-only.                                                                                                                                 | X-4                                       |

## Guardrails: a PR keyboard check and a keyboard-support agent

**Proposed 22 Dec 2026.** Fixing 246 components is only half the job. New code must not reintroduce these problems, and the backlog needs a steady way to get worked down. There are two parts: a PR check that catches regressions, and an agent that finds, prioritizes and fixes keyboard support. Both run before Phase 1, so the Priority 1 work is held to them from its first PR.

### What already runs on PRs

| Check                                        | Where                                                                                              | What it catches                                                                                                                                                                                                                                             | What it misses                                                                                                                                                                |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `eslint-plugin-jsx-a11y` (recommended rules) | `pnpm lint` (CI: Lint and Type Check)                                                              | Static role and name errors on **native** elements                                                                                                                                                                                                          | `onClick` on `Card`, `TableRow` and other components, and all behavior                                                                                                        |
| axe on every story                           | `.storybook/test-runner.ts` → `pnpm test:storybook` (CI: Storybook tests, PRs to main and develop) | Missing names, invalid ARIA, contrast, in each enabled story's **final state**: after it renders and after its `play` function, if it has one. Stories with `a11y: { disable: true }` or `test: 'off'` are skipped (`.storybook/test-runner.ts:5-8, 20-21`) | Intermediate states (an open menu or dialog is scanned only if `play` leaves it open), and anything that needs a key press: focus order, menus, popovers, traps, focus return |
| `rtl:scan`, `catalog:check`                  | CI: Lint and Type Check                                                                            | A model to follow: **ratchet** guards with a JSON baseline that fail only on regressions                                                                                                                                                                    | —                                                                                                                                                                             |

### Part 1: the PR keyboard check (three layers, cheapest first)

**Layer A: `pnpm a11y:keyboard-scan`, a static ratchet guard.** Modeled on `scripts/rtl-scan.mjs`. It records current offenders in `scripts/a11y-keyboard-baseline.json` and fails only when a file gets worse or a new file offends, so the backlog doesn't block CI. A line can opt out with `// a11y-ignore -- <reason>`. It runs in the existing Lint and Type Check job and takes seconds.

| Rule | Flags                                                                                                                                                                | Why lint misses it                         |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| KB-1 | `onClick` on a capitalized component (`Card`, `TableRow`, `Box`) or on `tr`, `td` or `li`, with no `onKeyDown` and no native interactive child                       | jsx-a11y only checks native elements (X-4) |
| KB-2 | `createPortal(` or `role="menu"`, `"listbox"` or `"dialog"` in a file that doesn't use the shared primitives (`Dropdown`, `Modal`, `useFocusTrap`, the popover hook) | Lint can't see behavior (X-1, X-2, X-3)    |
| KB-3 | `role="menu"`, `"menubar"`, `"listbox"`, `"tablist"`, `"radiogroup"` or `"grid"` with no arrow-key handling in the same file                                         | Required by the APG keyboard contract      |
| KB-4 | `outline-none` with no `ring-` or `focus-visible:` replacement in the same class string                                                                              | Visible focus (X-10)                       |
| KB-5 | `onMouseEnter` or `group-hover:` reveal with no matching `onFocus` or `group-focus-within:`                                                                          | Hover-only content (X-10)                  |
| KB-6 | A **new** `eslint-disable … jsx-a11y` with no `-- reason`                                                                                                            | 68 already exist and should stay justified |

**Layer B: interactive components must have keyboard tests (ratchet).** If a PR changes the source of an interactive component (anything KB-1 to KB-3 recognizes, a native control, an `onClick` or `onKeyDown` handler, or an interactive widget role such as `button`, `menu`, `listbox` or `tab`; static roles such as `alert`, `status` or `separator` don't count on their own), its `*.test.tsx` must contain keyboard interaction (`user.keyboard`, `user.tab`, `fireEvent.keyDown`). Components that have keyboard tests today can't lose them. A component without tests passes while it's in the baseline, but new interactive components must ship with them. Start as a PR warning comment, then make it required once Phase 0's test helpers exist.

**Layer C: a keyboard walk on every story at runtime.** Extend the `postVisit` hook in `.storybook/test-runner.ts`, which already runs axe on every story in CI, with a generic Tab walk through the story root. It fails when:

- focus falls to `<body>` partway through,
- a focused element has no accessible name,
- a focused element has no visible focus indicator. The check looks at the focused element **and** the elements that legitimately draw its indicator: ancestors with a `focus-within` ring, and a label or sibling styled by `peer-focus-visible`. It fails only when none of them changes `outline`, `box-shadow` or `border` on focus. Examples it must not fail: ResourceCardsSection's parent ring (`ResourceCardsSection.tsx:75, 105`) and LogoUploader's label ring (`LogoUploader.tsx:111, 274-293`).
- or Tab can't leave the story (a trap, unless the story opts in with `a11y: { keyboard: { trap: true } }`).

Stories opt out the same way they opt out of axe (`a11y: { keyboard: 'off' }`). For example: canvas-only showcases (Globe). Component-specific contracts, such as "ArrowDown walks the menu", live in each component's `play` function or Playwright spec, using the Phase 0 helpers.

**And for reviewers:** add a "Keyboard and screen reader" line to the PR description rules in `AGENTS.md` (there's no PR template file). It should state the keyboard contract tested and the screen reader used, or "n/a: no interactive change". The `/code-review` and `/validate` flows then pick it up.

### Part 2: a keyboard-support agent

A **maintainer** agent that changes library source. It is separate from the consumer-facing `agent/agents/mieweb-ui-a11y.agent.md`, which is a read-only auditor shipped to apps. It reuses that agent's `mieweb-ui-a11y-checklist` skill, so the two share one checklist. It follows the repo's existing wiring, with the rules in one place:

- `.github/prompts/a11y-keyboard.prompt.md` holds the shared workflow (the source of truth).
- `.claude/commands/a11y.md` is the Claude Code wrapper (`/a11y`), like `/fix` and `/validate`.
- `.github/agents/a11y-keyboard.agent.md` is the Copilot agent, with a handoff to apply fixes, like `style.agent.md`.

| Mode                       | What it does                                                                                                                                                                                                                                      | Output                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `find <component or diff>` | Runs `a11y:keyboard-scan`, reads the source against checklist K1 to S4, and checks for keyboard tests. On a PR diff, it reviews only the changed components.                                                                                      | Updates that component's entry in `docs/508-keyboard-support/`: severity, findings with file:line, fix outline. |
| `prioritize`               | Ranks open work by **severity × reach**. Reach is how many components import it, plus whether it's in the Priority 1 set. Shared primitives first, then their dependents.                                                                         | The next item to fix with its reasons, and an updated work-order table in this doc.                             |
| `fix <component>`          | Fixes **one** component, or one shared primitive, per PR: implements the keyboard contract, adds keyboard tests with the Phase 0 helpers, runs the quality gates and `test:storybook`, lowers the baseline, and updates the audit entry to Fixed. | A PR with Storybook links and screenshots per `AGENTS.md`, and the epic sub-issue updated.                      |

**Agent guardrails:**

- Never edits `packages/*` submodules. It files an issue in that repository instead.
- Preserves public props.
- Lists behavior changes for the release notes.
- Doesn't mark anything "508 compliant". Only the manual AT pass in Phase 0 and the definition of done can do that.
- Stops and asks before an architectural change, such as a new shared hook or an API change.

**Order:** Layer A and the agent's `find` and `prioritize` modes first. They're cheap and immediately useful for Priority 1. Then Layer C, then Layer B (required) and the agent's `fix` mode once the Phase 0 test helpers have landed.

## Phased plan

```mermaid
flowchart LR
  P0["Phase 0<br/>Decisions + test harness"] --> P1["Phase 1 · Priority 1<br/>PatientHeader + Dropdown set<br/>(X-1, X-2, X-3)"]
  P1 --> P2["Phase 2<br/>Base Inputs + Components<br/>X-4, Blockers, then Majors"]
  P2 --> P3["Phase 3<br/>Healthcare"]
  P3 --> P4["Phase 4<br/>Modules, BlueHive, Templates"]
  classDef now fill:#fde68a,stroke:#b45309,color:#111;
  class P0,P1 now;
```

**Phase 0: decisions and test harness**

- Build the [guardrails](#guardrails-a-pr-keyboard-check-and-a-keyboard-support-agent): the `a11y:keyboard-scan` ratchet guard and the keyboard-support agent's `find` and `prioritize` modes first, then the Tab walk in the Storybook test runner and required keyboard tests.

- Settle the [open decisions](#decisions-needed).
- Write a keyboard-test helper for Vitest with `@testing-library/user-event` (open, arrow, Escape, Tab out, check focus) and one for Playwright story tests. Many components have some keyboard test (about 60 component folders call `user.keyboard`, `user.tab` or `fireEvent.keyDown`), but often only partially: Dropdown, for example, tests submenu arrows but not its main menu. Build the ratchet's baseline from an inventory that marks each component's coverage as none, partial or complete.
- Configure jsx-a11y `settings.components` (Card, TableRow, Button) and review the 68 `eslint-disable … jsx-a11y` comments in component source.
- Set up a manual assistive-technology matrix: NVDA + Firefox, JAWS + Chrome, VoiceOver + Safari (macOS), with VoiceOver on iOS as a stretch goal. Run it on PatientHeader first to confirm this audit.
- Add an "Accessibility" section to each component's Storybook docs listing its keyboard contract. Several already have "Accessibility as implemented" notes.

**Phase 1: the [Priority 1 set](#priority-1-the-patientheader-and-dropdown-component-set).** In order: useFocusTrap and Modal, Button, the popover hook, Dropdown, CountBadge, Select, PatientHeader, then Avatar, Badge, Input and Icons. This also delivers the shared fixes X-1, X-2 and X-3 that the rest of the library needs. Ship it to the product integration as soon as it passes the AT matrix.

**Phase 2: base tiers.** X-4 (`Card` interactive mode and the `Table` row-action pattern), then RecordHeader and the other Dropdown consumers, then the remaining Blockers and Majors in Foundations, Inputs and Components, applying X-5 to X-10 along the way.

**Phase 3: Healthcare.** The clinical lists (X-5 row names), CodeLookup labelling, keyboard reordering in Assessment, and focus after remove.

**Phase 4: Modules, BlueHive and Templates.** Most of these are fixed by moving to the primitives from Phase 1.

**Definition of done for each component**

- Has a keyboard contract written in its docs, and a test that runs it: Tab order, activation keys, Escape, arrow keys where relevant, and focus return.
- 0 axe violations on every story. This is already enforced in CI.
- No `aria-label` hiding visible data. No state shown only by color.
- Checked manually with at least one screen reader (NVDA or VoiceOver) by reading the whole component in browse mode and in focus mode.
- RTL and text-expansion stories still pass (see AGENTS.md).

## Decisions needed

1. **Target version.** The legal floor for Section 508 is WCAG 2.0 AA. VA projects commonly target **WCAG 2.1 AA**, which adds Reflow, Non-text Contrast 3:1, Content on Hover or Focus and Status Messages. We recommend targeting 2.1 AA.
2. ~~"Tab to every piece of data" in PatientHeader~~ **Decided (22 Dec 2026):** every field is its own tab stop, in the order top-level info, then active count badges, then ⋮, then sub info. See [PatientHeader](#patientheader-detailed-review).
3. **Menu or disclosure.** For navigation-style menus (MegaMenu, SiteHeader nav) we recommend disclosure semantics, which means buttons and links with no `role="menu"`, and the full `menu` pattern only for action menus.
4. **Submodules.** `packages/esheet`, `packages/datavis` and `packages/ychart` are separate repositories and were **not** audited here. EncounterVisit's narrative editor and the OrdersGrid table depend on them. They need their own audit and their own tickets in those repositories.
5. **Deprecated components** (AGGrid, RichTextEditor, TextAreaRich): we recommend leaving them out of scope and documenting that they are not 508-supported.

## Suggested ticket breakdown

1. **Epic:** Section 508 keyboard and screen reader support (links this doc).
2. Phase 0: keyboard test helpers, jsx-a11y component settings and the assistive-technology test matrix.
   - Guardrails: the `a11y:keyboard-scan` PR check (Layer A), the story Tab walk and required keyboard tests (Layers B and C), and the keyboard-support agent (`find`, `prioritize`, `fix`).
3. **Priority 1, the PatientHeader and Dropdown set,** in this order:
   1. `useFocusTrap` and `Modal`: restore focus and fix labelling (X-3).
   2. `Button`: stays focusable while loading, and announces it.
   3. Shared popover focus hook (X-2).
   4. `Dropdown`: the APG menu button pattern, readable header and label content, and tests (X-1).
   5. `CountBadge`: menus on Dropdown, and popover focus.
   6. `PatientHeader`: the specified tab order, `<dl>` semantics, the menu on Dropdown, hidden medications, allergy severity, and the modal forms (PH-0 to PH-23).
   7. `Avatar`, `Badge`, `Input`, `Icons`: small fixes and keyboard tests.
   8. `Select` (#753): before PatientHeader's forms move onto it. The search field gets `role="combobox"`, Tab closes the list, and the existing empty-result keyboard regression tests stay green.
4. X-4: `Card` interactive and `Table` row actions.
5. Move the remaining hand-built menus to Dropdown (DashboardWidget, FileManager, SpeedMarkerMenu, the SiteHeader user menu). Then check the Dropdown consumers whose focus bridges depend on its menu: RecordHeader, EncounterVisit, RichTextEsheet, Textarea, RichTextEditor, TextAreaRichKerebron and ChatComposer.
   - MegaMenu, separately: the APG disclosure-navigation pattern, per its audit entry and decision 3. It does not move onto Dropdown.
6. Popover hook rollout: DateInput, DateRangePicker, LanguageSelector, CountryCodeDropdown, PillSelect, CollabStatus.
7. One ticket per remaining Blocker with its own fix (Globe, Timeline, Assessment, MediaEditor, ReportDashboard, SSOConfigForm, CommandPalette).
8. Tickets for X-5 to X-10 by tier.
9. Submodule audits: esheet, datavis and ychart.

## PatientHeader: detailed review

**Source:** [PatientHeader.tsx](src/components/PatientHeader/PatientHeader.tsx) · **Tier:** Healthcare / Encounter & orders · **Keyboard tests:** none (there is no `PatientHeader.test.tsx`)

**Goal (from the request):** a keyboard user can tab into the header, read every piece of patient data, reach the ⋮ overflow menu and read every item in it.

**Observed in the browser (product owner, 22 Dec 2026):** tabbing into the header goes **straight to the ⋮ menu**. It skips the patient's name, status, MRN, age and sex, DOB, employer, allergies, medications, alerts, providers and flags. None of the patient content can be reached with the keyboard.

**Verdict:** **Blocker.** Tab skips every piece of patient data, the menu can't be used from the keyboard, and some data (hidden medications) can't be reached by anyone.

### Tab order (observed)

| #     | Check      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Where                                                  |
| ----- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| PH-22 | K1/S3      | **Blocker (confirmed at runtime).** The patient data has no tab stops. The name `<h2>`, demographics `<span>`s, allergy and medication `Badge`s, alert text, provider `DetailItem`s and the flag ribbon are all non-focusable, so the first Tab stop in the header is the ⋮ trigger, or Back if it's shown. A keyboard-only user never lands on any patient data, and a screen reader user tabbing through hears "Patient actions menu, button" with no patient context.                                         | `PatientHeader.tsx:204-283, 493-505, 685-752, 789-797` |
| PH-23 | K1 (2.4.3) | **Major.** The DOM order doesn't match what's on screen. The ⋮ menu comes before the `actions` slot (count badges) in the DOM, but on md+ screens CSS `order` draws it after them (`order-2 md:order-3` against `order-4 md:order-2`). The demographics are also reordered with CSS. Tab therefore goes to ⋮ first, then jumps back left to the badges. Put the elements in the DOM in the specified order (top-level info, then count badges, then ⋮, then sub info) and stop reordering them with CSS `order`. | `PatientHeader.tsx:683-752`                            |

### Overflow menu (⋮ "Patient actions")

| #    | Check | Finding                                                                                                                                                                                                                                                                                                                                                          | Where                                                    |
| ---- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| PH-0 | K1/K3 | **Blocker (inherited).** The count badges consumers put in the `actions` slot (Tasks, Open Enc, Due List, Order Req, eSign) are `CountBadge`s. Their item popover and "⋯" row menus have the same portal and focus defects as PH-1 and PH-2. See [CountBadge](docs/508-keyboard-support/2-components-a-m.md).                                                    | `CountBadge.tsx`, used at `PatientHeader.stories.tsx:49` |
| PH-1 | K1/K3 | **Blocker.** The menu is portaled to the end of `<body>`. Focus stays on the ⋮ trigger when it opens, so Tab goes on to the next element on the page. A keyboard user reaches the 16 menu items only after tabbing through the rest of the page, if at all. Nothing moves focus into the menu on open.                                                           | `PatientHeader.tsx:366-487`                              |
| PH-2 | K2    | **Blocker.** `role="menu"` is declared, but there is no ArrowUp/ArrowDown/Home/End or type-ahead handling. Screen readers in application mode expect arrow keys inside a `menu`, so JAWS and NVDA users get a menu they can't move through.                                                                                                                      | `PatientHeader.tsx:369-379`                              |
| PH-3 | K3    | **Major.** Escape closes the menu (`useEscapeKey`), but focus doesn't return to the ⋮ trigger. Choosing an item unmounts the focused button and opens a Modal, so when that Modal closes there is no trigger to give focus back to and focus drops to `<body>`.                                                                                                  | `PatientHeader.tsx:336-344`                              |
| PH-4 | S2    | **Major.** The trigger has `aria-haspopup` and `aria-expanded` but no `aria-controls`. The shared `useFocusTrap` relies on `aria-controls` to find portaled popups, so the menu can't join any trap, which matters inside dialogs.                                                                                                                               | `PatientHeader.tsx:354-364`                              |
| PH-5 | S1/S2 | **Major.** The "Quick Actions" and "Add" headings are plain `<span>`s inside `role="menu"`, so screen readers skip them or read them without a role. The items under "Add" are announced as just "Task", "Allergy", "Vitals", with no "Add". Fix: wrap each column in `role="group"` with `aria-labelledby`, or give the items accessible names like "Add task". | `PatientHeader.tsx:384-388, 426-481`                     |
| PH-6 | S2    | **Minor.** The column divider is an unlabelled `<div>`. It should be `role="separator"`.                                                                                                                                                                                                                                                                         | `PatientHeader.tsx:422`                                  |
| PH-7 | K4    | **Minor.** Menu items use `focus-visible:outline-none` and show focus only with `bg-muted/50`, a background tint that may not meet the 3:1 non-text contrast needed for a visible focus cue. Add a ring.                                                                                                                                                         | `PatientHeader.tsx:303`                                  |
| PH-8 | K2    | **Minor.** On md+ screens the "Add" items sit in a 2-column grid, so their visual order is row by row while arrow order would follow the DOM. Keep up/down as the single linear order and don't introduce 2-D navigation.                                                                                                                                        | `PatientHeader.tsx:431`                                  |

**Fix:** rebuild this menu on the shared `Dropdown` menu primitive rather than its own popup, once that primitive has full keyboard support (see cross-cutting item X-1). Then PatientHeader gets focus-on-open, arrow keys, Home/End, type-ahead, Tab-to-close, focus return and `aria-controls` from one place.

### Patient data (reading with keyboard and screen reader)

| #     | Check | Finding                                                                                                                                                                                                                                                                                                                                                     | Where                                         |
| ----- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| PH-9  | S3    | **Blocker.** Medications beyond `maxVisibleMeds` (default 4) are dropped from the DOM and replaced by a "+N more" `<span>`. The hidden medications can't be read or expanded by anyone. Make "+N more" a button that expands the list (`aria-expanded`), or keep every medication in the DOM.                                                               | `PatientHeader.tsx:257-279`                   |
| PH-10 | S3    | **Major.** `AllergyItem.severity` is in the data model but never rendered, so every allergy shows as an identical red badge. Severity is safety-critical. Render it as text (for example "Penicillin, severe") rather than color alone.                                                                                                                     | `PatientHeader.tsx:225-247`                   |
| PH-11 | S3    | **Major.** Demographics are separate `<span>`s with abbreviations a screen reader reads literally: "77 y/o M" is spoken as "77 y slash o M", and "MRN:" and "DOB:" are read letter by letter or as words depending on verbosity settings. Use a `<dl>` (or visually-hidden expansions): "Age 77 years, Sex Male, Date of birth …, Medical record number …". | `PatientHeader.tsx:714-752`                   |
| PH-12 | S3    | **Major.** Label/value pairs (Allergies, Meds, Alert, Attending, Family MD) are sibling `<span>`s with no programmatic association, so in browse mode the label and values read as one undifferentiated stream. Use `<dl>/<dt>/<dd>`, or a `role="group"` with `aria-labelledby` for each row.                                                              | `PatientHeader.tsx:204-222, 225-283, 493-505` |
| PH-13 | S2    | **Major.** The header has no landmark or region. Wrap it in `<section aria-labelledby={nameId}>` (or `role="region"`) so screen reader users can jump to "Patient Hart, William" from the landmarks or regions list. The `<h2>` name is good, but the heading level should be configurable, because host pages differ.                                      | `PatientHeader.tsx:644-655, 685`              |
| PH-14 | S3    | **Minor.** The name uses `truncate`. The full text is still in the DOM for screen readers, but sighted keyboard and low-vision users can't see the truncated part. Add `title` text or wrap at narrow widths.                                                                                                                                               | `PatientHeader.tsx:685`                       |
| PH-15 | S3    | **Minor.** The flag ribbon ("Duplicate · Vip") is plain text with no label. Prefix it with visually-hidden "Patient flags:", and consider `role="note"`. Flags are also re-cased, so "VIP" becomes "Vip".                                                                                                                                                   | `PatientHeader.tsx:789-797`                   |
| PH-16 | S3    | **Minor.** The status dot is correctly `aria-hidden` and the status is shown as text. Prefix it with "Status:" for context.                                                                                                                                                                                                                                 | `PatientHeader.tsx:727-735`                   |

**Requirement (confirmed 22 Dec 2026): Tab must reach all patient content, and screen readers must announce all of it.** This goes beyond the WCAG minimum, which doesn't require static text to be focusable. It is also stricter than checklist K1, which allows roving focus inside composites: PatientHeader's one-stop-per-field rule is a product decision for this component only. For PatientHeader it is a product requirement: clinicians using only a keyboard must be able to step through the record shown in the header. Both parts are required:

1. **Semantics, so a screen reader reads everything:** a landmark region labelled with the patient name, a heading, `<dl>`/`<dt>`/`<dd>` for every label and value, expanded abbreviations ("Age 77 years, Sex Male"), allergy severity as text, and every medication in the DOM (PH-9 to PH-16). NVDA, JAWS and VoiceOver then read the whole header in browse mode, by heading (H) and by landmark (D/R).
2. **Keyboard reach: every field is its own tab stop, in this order (specified by the product owner, 22 Dec 2026).** On by default, not opt-in. Each stop gets a visible focus ring and a full accessible name that includes its label.

   | Order                                          | Tab stop                                              | Announced as (example)                       |
   | ---------------------------------------------- | ----------------------------------------------------- | -------------------------------------------- |
   | 1                                              | Back button (only if `showBackButton`)                | "Go back, button"                            |
   | **Top-level patient info**                     |                                                       |                                              |
   | 2                                              | Patient name                                          | "Patient: Hart, William"                     |
   | 3                                              | Status                                                | "Status: Active"                             |
   | 4                                              | MRN                                                   | "Medical record number: MRN-000001"          |
   | 5                                              | Age and sex                                           | "Age 77 years, Male"                         |
   | 6                                              | Date of birth                                         | "Date of birth: April 3, 1948"               |
   | 7                                              | Employer (if present)                                 | "Employer: Better Corp."                     |
   | **Actions**                                    |                                                       |                                              |
   | 8…                                             | Each **active** count badge (zero counts stay hidden) | "Tasks, 3, button"                           |
   | next                                           | ⋮ overflow menu                                       | "Patient actions, menu button, collapsed"    |
   | **Sub info (the info box under the main row)** |                                                       |                                              |
   | next                                           | Each allergy                                          | "Allergy: Penicillins, severe"               |
   | next                                           | Each visible medication                               | "Medication: Aspirin Oral"                   |
   | next                                           | "+N more" (now a button)                              | "Show 2 more medications, button, collapsed" |
   | next                                           | Alert                                                 | "Alert: Do not release info to siblings."    |
   | next                                           | Attending                                             | "Attending provider: Selenium Selenium"      |
   | next                                           | Family MD                                             | "Family doctor: John M. Sample, M.D."        |
   | last                                           | Flag ribbon (if shown)                                | "Patient flags: Duplicate"                   |
   - **How:** fields are `<dd tabIndex={0}>` named through `aria-labelledby` that references **both** the `<dt>` id and the field's own value id (for example `aria-labelledby="ph-allergy-dt ph-allergy-1"`), so the name read out is the visible label plus the value. Keep the focus target on the `<dd>`: a plain `<span>` has the generic role, which can't be named with `aria-labelledby`. Referencing only the `<dt>` would name the field "Allergy" and drop the value. This is not an `aria-label` that could drift from the screen (X-5). Do **not** give them `role="button"`; they are read-only. Each sub-info row is a `role="group"` labelled "Allergies" or "Medications", so screen readers announce the group as focus enters it.
   - **DOM order = Tab order.** Build the DOM in exactly this order and drop the CSS `order` tricks (PH-23). The info box already comes after the main row in the DOM, which matches "sub info last".
   - Expanding "+N more" inserts the extra medications right after the last visible one, which puts them before the button, and **moves focus to the first newly shown medication**, so the next Tab continues through the rest of the list. The button's name changes to "Show fewer medications". Collapsing moves focus back to the button.
   - The focused item must stay visible below the sticky header (WCAG 2.4.11 in 2.2) and be read in full, including truncated values (PH-14).
   - Trade-off accepted: this adds about 12–25 tab stops on a patient page. To let users skip past them, the region landmark and the `<h2>` already allow jumping (D/R/H in screen readers). Consider a "Skip patient details" link if usability testing asks for one.

### Modals launched from the menu

| #     | Check | Finding                                                                                                                                                                                                                                                                       | Where                                   |
| ----- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| PH-17 | S2    | **Major.** Hard-coded ids (`ph-add-status`, `ph-edit-sex`, and others) collide when two PatientHeaders render on one page, for example in a split view, which breaks label association. Use `React.useId()`.                                                                  | `PatientHeader.tsx:887-1117`            |
| PH-18 | S1    | **Minor.** The "Date of Birth" format appears only in the placeholder (`MM-DD-YYYY`), and placeholders disappear on input and aren't reliably announced. Move the format into a hint linked with `aria-describedby`. Don't switch to `DateInput` yet: it is a Blocker itself. | `PatientHeader.tsx:1092-1099`           |
| PH-19 | —     | **Minor.** Read-only MRN and Employer fields use `opacity-70` plus `cursor-not-allowed`, which may fail 4.5:1 text contrast. They are `readOnly`, not `disabled`, so they still take focus, which is correct. Check their contrast.                                           | `PatientHeader.tsx:1104-1165`           |
| PH-20 | S4    | **Minor.** The Add and Save buttons close the modal without any announcement. Use `useLiveAnnouncement` to confirm, for example "Allergy added".                                                                                                                              | `PatientHeader.tsx:990-1003, 1200-1208` |
| PH-21 | —     | **Minor.** Native `<select>` and `<textarea>` are restyled by hand instead of using the library's `Select` and `TextAreaPlain` (not `Textarea`, which is the rich editor), which duplicates focus and contrast styling in 4 places.                                           | `PatientHeader.tsx:892-976, 1075-1135`  |

### Acceptance test for PatientHeader (add as `PatientHeader.test.tsx` plus a Playwright story test)

1. Tab from before the header visits, in order: Back (if shown), name, status, MRN, age and sex, DOB, employer, each active count badge, ⋮, then each allergy, each medication, "+N more", alert, attending, family MD and flags. Each stop is announced with its label. Focus never goes straight to ⋮ (the PH-22 and PH-23 regression). Shift+Tab walks the same order backwards.
2. Activating "+N more" reveals every remaining medication and moves focus to the first one shown. Tab then reaches each of the rest before moving on to the alert.
3. Enter, Space or ArrowDown on ⋮ opens the menu with focus on "Edit Patient". ArrowDown walks all 16 items in order, Home and End jump to the ends, and typing "V" jumps to "Vitals".
4. Escape closes the menu and focus returns to ⋮. Tab while the menu is open closes it and moves on.
5. Choosing "Allergy" opens "Add Allergy" with focus inside. Cancel returns focus to ⋮.
6. An axe scan of every PatientHeader story with the menu open and closed reports 0 violations.
7. Manual pass with NVDA + Firefox, JAWS + Chrome and VoiceOver + Safari: every value in the patient record is announced with its label.
