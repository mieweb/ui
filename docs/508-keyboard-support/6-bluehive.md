# Audit group 6: BlueHive product components (keyboard and screen reader)

Scope: 53 BlueHive folders under `src/components/`. Line references point to `<Name>/<Name>.tsx` unless another file is named. I read the source only. Nothing was run in a browser.

Shared base components used here: Modal (has a focus trap, Escape handling and `role=dialog`), Select (a combobox/listbox with arrow keys), Tabs, Dropdown and Switch. **Severities in this file rate each BlueHive component's own code and exclude defects it inherits from those shared components.** The shared components have their own open issues, which every consumer inherits until they're fixed: Modal doesn't return focus on close, Select doesn't close on Tab, and Dropdown's menu is a Blocker (no focus-in, arrow keys or focus return). See [1-foundations-inputs.md](1-foundations-inputs.md) and [2-components-a-m.md](2-components-a-m.md). Most of the BlueHive-specific problems come from hand-rolled replacements for these shared components.

---

### AddContactModal — BlueHive / form modal (Modal)

- **Severity:** Major
- **Interactive?** yes — add or edit a contact form inside the base Modal
- **Findings:**
  - S1 :358-406 — Street, Apt, City, State and ZIP inputs are labelled only by a placeholder, under an `<h3>` "Address". The placeholder disappears when the user types, which fails WCAG 3.3.2.
  - S1 :436-449 — Custom-field "Field name" and "Value" inputs are placeholder-only. Every row repeats the same names.
  - Pass: the main fields use `<label htmlFor>` (:220-343), the remove button has an aria-label (:457), and the base Modal handles focus.
- **Fix outline:** Pass `label` to Input, or use a visually hidden label, for each address and custom-field input. Include the row index in the custom-field names.
- **Keyboard test coverage:** none

### AuthDialog — BlueHive / hand-rolled modal dialog

- **Severity:** Major
- **Interactive?** yes — login, signup, forgot-password and reset flows in a custom overlay
- **Findings:**
  - K3 :157-170 — A custom `role=dialog aria-modal` div does not use the base Modal. It never moves focus into the dialog, does not trap Tab and does not return focus on close. A keyboard user can tab onto the page behind the backdrop.
  - S4 :208-217 — Error and success boxes are plain divs, so a login failure is not announced.
  - K3 — Switching mode (login, signup, forgot) re-renders the form, but focus stays on a button that is unmounted. Focus is lost to `<body>` (unverified).
  - K2 :116-126 and :164 — Escape is handled twice, by a document listener and by the overlay's `onKeyDown`, so `onClose` can fire twice.
  - eslint :157 `jsx-a11y/no-noninteractive-element-interactions` is suppressed to allow the backdrop click.
- **Fix outline:** Rebuild it on the base Modal. Add `role="alert"` to the error and `role="status"` to the success message. Move focus to the new heading or first field when the mode changes.
- **Keyboard test coverage:** none

### BookingDialog — BlueHive / hand-rolled modal plus multi-select

- **Severity:** Major
- **Interactive?** yes — booking form with a service multi-select and consent switches
- **Findings:**
  - K3/K2 :407-428 — The custom `DialogOverlay` has `role=dialog` but no Escape handling, no focus trap, no initial focus and no focus return.
  - S2/K2 :190-250 — The `ServiceSelect` trigger has no `aria-expanded` or `aria-haspopup`, and the panel has no Escape handling. The panel is portaled to `document.body`, so its checkboxes come after everything else in tab order, far from the trigger.
  - S1 :596-602 — The services trigger has no programmatic label. An `<h4>` above it is not linked by `aria-labelledby`.
  - K4 :198 and :307 — `focus:outline-none` with a `focus:ring` replacement is acceptable.
  - Pass: `ConsentSwitch` uses `role=switch` with `aria-checked`, and errors use `role=alert` (:124, :262).
- **Fix outline:** Use the base Modal. Replace `ServiceSelect` with the base Select in `multiple` mode, or add expanded state, Escape handling, focus into the panel and focus return.
- **Keyboard test coverage:** none

### CheckrIntegration — BlueHive / integration panel

- **Severity:** Minor
- **Interactive?** yes — connect or disconnect, list reports, invite a candidate (base Modal)
- **Findings:**
  - S4 :457-460 — The loading spinner is a bare div with no `role=status` or text.
  - S3 :515-533 — Status and result pills show text, so colour is not the only signal. Pass.
  - Pass: the custom selection button uses `role=checkbox` with `aria-checked` and an aria-label (:472-483). The invite modal uses the base Modal and labelled Inputs.
- **Fix outline:** Add `role="status"` and visually hidden "Loading reports" text to the spinner.
- **Keyboard test coverage:** none

### ClaimProviderForm — BlueHive / form

- **Severity:** Minor
- **Interactive?** yes — claim-listing form
- **Findings:**
  - S4 :143-155 — The submit error box has no `role=alert`.
  - S1 :269-298 — The terms checkbox is wrapped in a `<label>` that also contains a link. This works, but the link inside the label makes the click target ambiguous.
  - Pass: every field uses an Input or Select `label`.
- **Fix outline:** Add `role="alert"` to the error.
- **Keyboard test coverage:** none

### CreateInvoiceModal — BlueHive / wizard in Modal

- **Severity:** Major
- **Interactive?** yes — two-step invoice creation: choose an employer, then choose orders
- **Findings:**
  - S2 :285-300 — Each order is a toggle `<button>`, but selection is shown only by colour and a check icon. The button has no `aria-pressed` and is not a checkbox, so a screen reader user cannot tell which orders are selected.
  - S4/K3 :439-470 — Changing step neither moves focus nor announces the new step.
  - Pass: the base Select and Input are labelled, and errors use `role=alert` (:194).
- **Fix outline:** Render each order as a real checkbox, or add `aria-pressed`. Focus the step description or heading when the step changes.
- **Keyboard test coverage:** none

### CreateReferralModal — BlueHive / form modal

- **Severity:** Pass
- **Interactive?** yes — the service and priority toggles use `aria-pressed` (:202, :283), and the form uses the base Modal, a labelled Textarea and an error with `role=alert`.

### EditUserRoleModal — BlueHive / form modal

- **Severity:** Pass
- **Interactive?** yes — base Modal plus base Select, and the error has `role=alert` (:116).

### EmployeeForm — BlueHive / form

- **Severity:** Major
- **Interactive?** yes — employee create and edit form
- **Findings:**
  - S1 :443-451 — The "remove phone" button is icon-only (the "✕" character) and has no aria-label. It is announced as "times" or "multiplication".
  - S1 :424-429 — Phone-number inputs after the first get `label={undefined}` and have only a placeholder. The Type select gets an aria-label, but the number input does not.
  - Pass: the other fields use Input and Select labels, and the Switches have `<label htmlFor>`.
- **Fix outline:** Add `aria-label={`Remove phone ${index + 1}`}` to the remove button and give every phone input an accessible name.
- **Keyboard test coverage:** none

### EmployeeProfile — BlueHive / profile card plus tabs

- **Severity:** Major
- **Interactive?** yes — expandable details, photo edit, and a sidebar tab strip
- **Findings:**
  - K1/S3 :274-281 — Collapsed details are hidden only with `max-h-0 opacity-0`, not `hidden` or `inert`. The `tel:` and `mailto:` links inside (:311, :327) stay in tab order and are read while invisible. ServiceAccordion fixed the same pattern with `inert`.
  - K2 :455-480 — The custom `role=tablist` has no arrow, Home or End handling, and every tab is a tab stop. It does not use the base Tabs.
  - S2 :257, :470 and :596 — `aria-controls="employee-details"` and `tab-${id}` are hard-coded ids, so they collide when two profiles render on one page.
  - Pass: the photo-edit button has an aria-label (:208), and the expand button has `aria-expanded`.
- **Fix outline:** Add `inert` (or `hidden`) when collapsed. Switch to the base Tabs, or add a roving tabindex with arrow keys. Generate ids with `useId`.
- **Keyboard test coverage:** none

### EmployerContactCard — BlueHive / card list

- **Severity:** Major
- **Interactive?** yes — contact rows that can be clicked, with email and call buttons
- **Findings:**
  - K1/S2 :136-205 — When `onContactClick` is set, each row is a `div role=button tabIndex=0` that contains the email and call `<button>`s. Interactive controls nested inside a button are flattened or hidden by some screen readers.
  - K2 :143-145 — The row activates on Enter only, not Space.
  - S1 :180 and :205 — The icon buttons are named only by `title`. That works, but an aria-label is more robust.
- **Fix outline:** Make the contact name a real `<button>` or link and keep the action buttons as siblings rather than children. Add `aria-label`.
- **Keyboard test coverage:** none

### EmployerList — BlueHive / list

- **Severity:** Minor
- **Interactive?** yes — searchable, clickable employer rows
- **Findings:**
  - K2 :188-193 — The row is `role=button` and handles Enter but not Space.
  - S1 :125-131 — The search Input has a placeholder only.
  - Pass: rows are focusable, and logos have alt text.
- **Fix outline:** Use a `<button>` element for the row, or handle Space. Add an aria-label to the search input.
- **Keyboard test coverage:** none

### EmployerPricingCard — BlueHive / display card

- **Severity:** Pass
- **Interactive?** minimal — Edit and Remove Buttons have text labels, and their icons are `aria-hidden`.

### EmployerServiceModal — BlueHive / form modal

- **Severity:** Pass
- **Interactive?** yes — base Modal. The Switches have aria-labels, the custom price input has `<label htmlFor>` (:182), and its `focus:outline-none` is replaced by a `focus:ring`.

### EmployerView — BlueHive / detail page

- **Severity:** Pass
- **Interactive?** yes — composed from base Tabs, Card and Button, all with text labels. Keyboard behaviour comes from the base Tabs.

### HRISProviderSelector — BlueHive / provider grid

- **Severity:** Minor
- **Interactive?** yes — search plus a grid of provider buttons
- **Findings:**
  - S1 :204-212 — The search `<input type=search>` has a placeholder only.
  - S1 :175, :184, :214 and :235 — Font Awesome `<i class="fas …">` icons are not `aria-hidden`. With CSS-only Font Awesome, screen readers may read the glyph (unverified).
  - Pass: providers are real `<button>`s with text names, and logos use `alt=""` next to visible names.
- **Fix outline:** Add an aria-label to the search input and `aria-hidden="true"` to the `<i>` icons.
- **Keyboard test coverage:** none

### HelpSupportPanel — BlueHive / help panel

- **Severity:** Major
- **Interactive?** yes — FAQ accordion, contact form, quick links
- **Findings:**
  - S2 :234-252 — The FAQ question buttons have no `aria-expanded` or `aria-controls`, so a screen reader user cannot tell whether an answer is open.
  - S4 :284-291 — The success message after submit has no `role=status`.
  - K1 :422-482 — The "Quick Links" are `<button>`s with no `onClick`, so they do nothing.
  - S1 :215 — The FAQ search has a placeholder only.
- **Fix outline:** Add `aria-expanded` and `aria-controls` to the FAQ buttons, `role="status"` to the success message, and real links or handlers to the quick links.
- **Keyboard test coverage:** none

### InventoryManager — BlueHive / log table plus update modal

- **Severity:** Major
- **Interactive?** yes — inventory log and an Add/Remove update form in the base Modal
- **Findings:**
  - S2 :313-358 — The Remove/Add segmented toggle is two `<button>`s whose selected state is shown only by colour. There is no `aria-pressed` and no radiogroup.
  - S3 :196-200 — The relative time cell keeps the full date in `title` only, which screen reader users do not get by default.
  - Pass: the table uses `<th>`, and the credit/debit cell has text ("Added" or "Removed").
- **Fix outline:** Use `aria-pressed`, or a radio group with a legend, for the toggle. Expose the absolute date as visually hidden text or `<time dateTime>`.
- **Keyboard test coverage:** none

### InviteUserModal — BlueHive / form modal

- **Severity:** Pass
- **Interactive?** yes — base Modal with labelled Inputs and Select. The textarea has `<label htmlFor>`. eslint :183 suppresses `jsx-a11y/no-autofocus` on the email field, which is acceptable as initial focus for a modal.

### InvoiceList — BlueHive / data table

- **Severity:** Blocker
- **Interactive?** yes — filterable invoice table with clickable rows
- **Findings:**
  - K1 :317-322 — `<tr onClick={onInvoiceClick}>` has no tabIndex, role or key handler, and the row has no other link or button. A keyboard user cannot open an invoice.
  - S2 :187-198 — The status filter buttons show the active filter only by colour. There is no `aria-pressed`.
  - S1 :173-178 — The search Input has a placeholder only.
  - S3 :342-344 — Overdue due dates are shown only in red text. The status badge in the same row says "overdue", which mitigates it.
- **Fix outline:** Put a `<button>` or `<a>` on the invoice number cell, or use the base Table's row-action pattern. Add `aria-pressed` to the filters and a label to the search.
- **Keyboard test coverage:** none

### InvoicePaymentPage — BlueHive / payment page

- **Severity:** Major
- **Interactive?** yes — invoice summary plus a card or ACH payment form
- **Findings:**
  - S2 :364-389 — The "Credit Card" / "Bank Transfer" switch shows the selected method only by colour. There is no `aria-pressed` or radiogroup.
  - S4 :346-354 — The payment error box has no `role=alert`, so a failed payment is not announced.
  - Pass: all inputs use Input `label`, and the table has `<th>`.
- **Fix outline:** Use a radiogroup or `aria-pressed` for the method switch. Add `role="alert"` to the error.
- **Keyboard test coverage:** none

### InvoiceView — BlueHive / detail view

- **Severity:** Pass
- **Interactive?** yes — action Buttons have text, the logo has alt text, and the line-item table uses `<th>`.

### OrderCard — BlueHive / card

- **Severity:** Major
- **Interactive?** yes — clickable order card with View, Reject and Accept actions
- **Findings:**
  - K1 :175-178 — `<Card onClick>` is mouse-only. The card can be opened from the keyboard only when `onView` is also passed (:277-285), so this becomes a Blocker whenever `onClick` is used alone. The cause is in the shared **Card**: `interactive` adds focus-visible styles but no tabIndex, role or key handling (`Card/Card.tsx:27-34`).
  - S2 :176 — The `selected` state is a ring only, with no `aria-selected` or `aria-pressed`.
  - S3 :189-193 — The relative time keeps the full date in `title` only.
- **Fix outline:** Make the card title a real button or link, or fix the base Card so `interactive` means focusable and operable. Expose the selected state.
- **Keyboard test coverage:** none

### OrderConfirmationWizard — BlueHive / 3-step wizard

- **Severity:** Major
- **Interactive?** yes — verify the employee, record consent and ID, then confirm
- **Findings:**
  - S3/S2 :98-150 — The step indicator is coloured circles with a check icon. There is no `aria-current="step"`, no "completed" text, and no list semantics.
  - K3/S4 :500-560 — Next and Back swap the step body, but focus is not moved and the change is not announced. Focus may remain on a Back button that has been unmounted.
  - S1 :295-296 — The label has `aria-label="Consent Obtained"`, which overrides the visible title and description text. It should be removed.
  - Pass: the checkboxes are wrapped in labels, and the textareas use `<label htmlFor>`.
- **Fix outline:** Render the steps as an `<ol>` with `aria-current` and visually hidden status text. Move focus to the step heading when the step changes.
- **Keyboard test coverage:** none

### OrderList — BlueHive / list shell

- **Severity:** Major
- **Interactive?** yes — filter tabs, search, and a scrollable list
- **Findings:**
  - S2 :130-150 — The filter "tabs" are plain `<button>`s, and the active tab is shown only by colour. There is no `aria-pressed`, no `aria-current` and no tab role.
  - S1 :181-187 — The search `<input>` has a placeholder only.
  - S4 :204-230 — The loading spinner has no status text.
  - eslint :123 and :200 suppress `jsx-a11y/no-noninteractive-tabindex` on scrollable regions. This is a justified use: they are `role=region` with an aria-label.
- **Fix outline:** Add `aria-pressed` to the filters (or use the base Tabs), an aria-label to the search, and `role="status"` to loading.
- **Keyboard test coverage:** none

### OrderLookupForm — BlueHive / form

- **Severity:** Minor
- **Interactive?** yes — order lookup form
- **Findings:**
  - S4 :112-118 — The not-found and error message has no `role=alert`.
  - K1 :196-201 — The "Contact Support" `<button>` has no handler.
  - Pass: the Inputs are labelled.
- **Fix outline:** Add `role="alert"`, and wire up the support button or make it a link.
- **Keyboard test coverage:** none

### OrderSidebar — BlueHive / hand-rolled drawer

- **Severity:** Major
- **Interactive?** yes — order details drawer with actions
- **Findings:**
  - K3/K2 :104-120 — A custom `role=dialog aria-modal` panel has no Escape handling, no focus trap, no initial focus and no focus return. The page behind stays tabbable.
  - K4 :134-138 — The close button has no focus style. The browser default outline is not removed, so this passes.
  - Pass: details use `<dl>/<dt>/<dd>` (:179), and the close button has an aria-label.
- **Fix outline:** Build it on a base Sheet or Drawer, or on Modal, to get the focus trap and Escape handling.
- **Keyboard test coverage:** none

### PaymentHistoryTable — BlueHive / data table

- **Severity:** Blocker
- **Interactive?** yes — payment rows that can be clicked, with invoice-link and refund buttons
- **Findings:**
  - K1 :237-242 — `<tr onClick={onPaymentClick}>` is mouse-only. Payment details cannot be opened from the keyboard. The invoice-number button opens the invoice, not the payment.
  - S1 :297-306 — Every row's "Refund" button has the same name, with no payment context.
  - S3 :269 — The employer name is truncated, and the full text is not available as a tooltip or title.
- **Fix outline:** Add a focusable control for each row, such as a button on the date or amount cell. Add an aria-label such as "Refund payment {id}".
- **Keyboard test coverage:** none

### PaymentMethod — BlueHive / saved card and bank-account tiles

- **Severity:** Minor
- **Interactive?** yes — selectable tiles with "Set as default" and delete controls
- **Findings:**
  - S2 :152-158 and :341-347 — The overlay "Select card ending in X" button does not expose a selected state (no `aria-pressed`). It also duplicates the "Set as default" radio.
  - S1 :210-222 — The "Set as default" radios have `name="default_payment"`, but there is no group label or legend.
  - Pass: the delete buttons have aria-labels, and the brand icons are `aria-hidden`.
- **Fix outline:** Add `aria-pressed` to the overlay button or remove it in favour of the radio. Wrap the radios in a fieldset with a legend.
- **Keyboard test coverage:** none

### PendingClaimsTable — BlueHive / data table

- **Severity:** Minor
- **Interactive?** yes — View, Reject and Approve Buttons on each row and card
- **Findings:**
  - S1 :171-198 and :247-275 — The row buttons repeat the same names in every row ("View", "Reject", "Approve") with no claimant context.
  - Pass: it is a native table with `<th>`, and the controls are real Buttons.
- **Fix outline:** Add aria-labels that include the claimant or provider name.
- **Keyboard test coverage:** none

### ProviderCard — BlueHive / search-result card

- **Severity:** Major
- **Interactive?** yes — clickable provider card with a phone link and badges that have tooltips
- **Findings:**
  - S3/S2 :319-323 — The whole card is `role=button` with `aria-label="View {name}"`. The aria-label replaces the card's content (address, distance, services, badges), and a `role=button` flattens its children. A screen reader user hears only "View X, button".
  - K1 :401-412 — The `tel:` link is nested inside the `role=button`, which gives nested interactive content.
  - K5 :158 and :181 — The `Tooltip`s wrap a non-focusable `<div>` and `<span>`, so the tooltip text cannot be reached from the keyboard. The cause is in the shared **Tooltip**, which only adds focus handlers to the child and never makes it focusable (`Tooltip/Tooltip.tsx:338-342`).
- **Fix outline:** Use a link on the provider name with a CSS stretched-link instead of `role=button` on the card. Make tooltip triggers focusable, or put the tooltip text in visually hidden text.
- **Keyboard test coverage:** none

### ProviderDetailHeader — BlueHive / provider page header

- **Severity:** Minor
- **Interactive?** yes — action bar, breadcrumb, social links, Book button
- **Findings:**
  - S1 :96-106 and :406-418 — `target="_blank"` links have no "opens in new tab" cue.
  - S4 — Share and Copy Link give no announced confirmation in this component. That is left to the consumer (unverified).
  - S3 :453-470 — The verified check icon has no `aria-hidden`, but text follows it, so this is fine.
  - Pass: `<nav aria-label="Breadcrumb">`, social icons have `sr-only` text, and `<address>` is used.
- **Fix outline:** Add visually hidden "(opens in new tab)" text. Document that consumers should announce copy and share results.
- **Keyboard test coverage:** none

### ProviderOverview — BlueHive / dashboard

- **Severity:** Minor
- **Interactive?** yes — stat cards, quick actions, activity feed
- **Findings:**
  - K2 :461-465 and :389-394 — `StatCard` and the activity rows are `role=button` divs that handle Enter only, not Space.
  - S2 :260-326 — `onClick` is always passed to `StatCard`, even when `onStatClick` is undefined. The cards therefore always render as focusable buttons that do nothing.
  - Pass: quick actions are real `<button>`s, and activity status has text.
- **Fix outline:** Use `<button>` elements, and pass `onClick` only when a handler exists.
- **Keyboard test coverage:** none

### ProviderSearchBar — BlueHive / search form

- **Severity:** Minor
- **Interactive?** yes — ZIP search, geolocate, results summary
- **Findings:**
  - S4 :170-202 — Geolocation success and error are shown only by icon colour and tooltip text. The status is not announced.
  - K2 :258-286 — The results summary is a `role=button` div. It handles Enter and Space, which is fine, but a `<button>` element would be simpler.
  - S2 :469 and :497 — The hard-coded `id="search-error"` collides when two search bars render on one page.
  - Pass: `role=search`, a labelled input, icon buttons with aria-labels, and the error uses `role=alert`.
- **Fix outline:** Announce the geolocation status through `role=status`. Generate the error id with `useId`.
- **Keyboard test coverage:** none

### ProviderSearchFilters — BlueHive / filters plus custom multi-select

- **Severity:** Major
- **Interactive?** yes — search fields, radius, and a services multi-select
- **Findings:**
  - K2/K3 :383-389 and :438-500 — The services panel is portaled to body. Escape is handled only on the trigger, so pressing Escape in the panel's search field does nothing. Options are `<button role=option>` reached by Tab, with no arrow keys, and focus is not returned when the panel closes.
  - S2 :447-452 — The `role=listbox` contains a text `<input>` and buttons, which is invalid listbox content.
  - S1 :400 and :424 — The `<label>` is not linked to the trigger. When there is no label, `aria-labelledby="services-label"` points to an id that does not exist.
  - S1 :763-795 — The compact bar's "Search providers" and "ZIP" inputs have placeholders only.
- **Fix outline:** Replace the multi-select with the base Select (`multiple searchable`). Add labels to the compact inputs.
- **Keyboard test coverage:** none

### ProviderSelector — BlueHive / custom dropdown picker

- **Severity:** Major
- **Interactive?** yes — searchable provider picker
- **Findings:**
  - S1/S2 :145-168 — The `<label>` is not linked to the trigger button. The trigger has no `aria-expanded` or `aria-haspopup`.
  - K3 :86-95 and :115-118 — Escape or selecting an option unmounts the focused element without returning focus to the trigger, so focus falls to `<body>`. The Escape listener is global and always active, so it also closes a parent Modal.
  - K2 :302-310 — Options are Tab-only buttons, with no arrow keys and no `aria-selected` or pressed state for the current provider.
  - eslint :287 suppresses `jsx-a11y/no-autofocus` on the search field, which is acceptable for a popup.
- **Fix outline:** Rebuild it on the base Select or Combobox with custom option rendering, or add expanded state, focus return and roving focus.
- **Keyboard test coverage:** none

### ProviderSettings — BlueHive / settings tabs

- **Severity:** Pass
- **Interactive?** yes — base Tabs, `<label htmlFor>` on every Input, and Switches with aria-labels.

### ProviderUsersTable — BlueHive / data table

- **Severity:** Minor
- **Interactive?** yes — user table with a Dropdown menu on each row
- **Findings:**
  - S1 :82 — Every row's menu trigger has `aria-label="Row actions"`, so the menus cannot be told apart. It should include the user's name.
  - Pass: base Table, Dropdown and Badge, with an `sr-only` "Actions" header (:208).
- **Fix outline:** Use `aria-label={`Actions for ${user.name}`}`.
- **Keyboard test coverage:** none (depends on `Dropdown.test.tsx`)

### RecurringServiceCard — BlueHive / cards plus hand-rolled modal

- **Severity:** Major
- **Interactive?** yes — recurring-service cards and a create/edit modal
- **Findings:**
  - K3/S2 :468-475 — The modal is a `fixed inset-0` div with no `role=dialog`, no `aria-modal`, no label, no Escape handling, no focus trap, no initial focus and no focus return.
  - S3 :118-190 and :222-225 — Card state (success, active, warning, disabled) is shown only by border colour and an unlabelled icon.
  - S1 :300 — The Font Awesome `<i>` icon has no `aria-hidden`. :307-330 — "Delete" does not say which service.
  - Pass: there is an explicit edit button with an aria-label (:244-249), and the modal selects use `<label htmlFor>`.
- **Fix outline:** Use the base Modal. Add visually hidden state text next to the icon. Use `aria-label={`Delete ${serviceName}`}`.
- **Keyboard test coverage:** none

### RejectionModal — BlueHive / form modal

- **Severity:** Major
- **Interactive?** yes — base Modal with reason radios and a details textarea
- **Findings:**
  - S1 :202-215 — The details `<label>` is a sibling of the `<textarea>`, with no `htmlFor` or `id`, so the textarea has no accessible name (only a placeholder). It is required when the reason needs details.
  - S2 :162-196 — The reason radios are grouped under a `<span>`, not `<fieldset>/<legend>` or `role=radiogroup`.
- **Fix outline:** Link the label to the textarea with `htmlFor`/`id`. Wrap the radios in a fieldset with a legend.
- **Keyboard test coverage:** none

### ResultsEntryForm — BlueHive / results entry (Modal)

- **Severity:** Major
- **Interactive?** yes — pass/fail radios, dates, file upload, contacts
- **Findings:**
  - S1 :398-405 — The remove-file button is icon-only (`<X>`) with no aria-label.
  - S1 :364-369 — The read-only file-name Input has a placeholder only.
  - K1 :474-479 — The "Add provider contact" `<button>` has no handler.
  - S3 :296-307 — Each date shows a visible `<span>` label and also passes `label` to Input, so the label is duplicated (minor).
  - Pass: base RadioGroup and Checkbox, and the error uses `role=alert` (:489).
- **Fix outline:** Use `aria-label={`Remove ${file.name}`}`, label the file field, and wire up the contact button.
- **Keyboard test coverage:** none

### SSOConfigForm — BlueHive / settings form

- **Severity:** Blocker
- **Interactive?** yes — SSO URLs, certificate upload, switches
- **Findings:**
  - K1/K2 :247-288 — The certificate `<input type=file>` has `className="hidden"` (display:none), so it cannot be focused. The visible "Select file" `<Button type=button>` sits inside the `<label>` but has no `onClick`. Activating it does not open the file picker, because a click on interactive content inside a label does not activate the label. A keyboard user cannot upload the certificate.
  - S4 :291-296 — The certificate error uses `role=alert`. Pass.
  - Pass: the URL Inputs and Switches are labelled.
- **Fix outline:** Add `onClick={() => fileInputRef.current?.click()}` to the button, or make the input `sr-only` instead of `hidden`.
- **Keyboard test coverage:** none

### ServiceAccordion — BlueHive / category accordion

- **Severity:** Pass
- **Interactive?** yes — the disclosure buttons have `aria-expanded` and `aria-controls` (:244, :337), collapsed panels use `inert` (:263, :376), links are real `<a href>`, and focus-visible rings are present.

### ServiceBadge — BlueHive / badge family

- **Severity:** Minor
- **Interactive?** sometimes — a badge, link or button, optionally removable
- **Findings:**
  - K1 :122-139 — When `removable` is combined with `href` or `onClick`, the remove `<button>` is nested inside an `<a>` or `<button>`, which is invalid nested interactive content.
  - S1 :135 — The ``aria-label={`Remove ${children}`}`` label becomes "Remove [object Object]" when `children` is not a string.
- **Fix outline:** Render the remove button as a sibling, and take a `label` string prop for its name.
- **Keyboard test coverage:** none

### ServiceCard — BlueHive / card plus AddServiceCard

- **Severity:** Blocker
- **Interactive?** yes — clickable service card, an Add Service card, and edit/delete/manage buttons
- **Findings:**
  - K1 :262-271 — `AddServiceCard` is a `<Card onClick>` with no button, tabIndex or key handler. A keyboard user cannot add a service.
  - K1 :122 — `ServiceCard`'s `<Card onClick>` is mouse-only. The shared **Card** has the same gap described under OrderCard.
  - S1 :216 and :227 — Every card has `aria-label="Edit service"` and "Delete service" with no service name.
  - S2 :118 — The `selected` ring is visual only.
- **Fix outline:** Render `AddServiceCard` as a `<button>`, and give `ServiceCard` a real primary control. Include the service name in the edit and delete labels.
- **Keyboard test coverage:** none

### ServiceGeneralSettings — BlueHive / settings form

- **Severity:** Pass
- **Interactive?** yes — labelled Inputs and Select, `<label htmlFor>` on the raw inputs, and Switches with aria-labels.

### ServiceGrid — BlueHive / grid of ServiceCard

- **Severity:** Blocker (inherited)
- **Interactive?** yes — it renders `AddServiceCard` (:132) and `ServiceCard`, so it inherits the mouse-only Add card. Fixing ServiceCard fixes this. **Keyboard test coverage:** none

### ServicePicker — BlueHive / grouped checkbox or radio picker

- **Severity:** Minor
- **Interactive?** yes — search, expandable groups, and selection inputs
- **Findings:**
  - K2 :494-504 — The single-select radios have no `name`. Each is its own group, so arrow keys do not move between them and every radio is a separate tab stop.
  - S3 :388-394 — The "Has selected items" dot is a `<span aria-label>` with no role. Many screen readers ignore aria-label on a generic span.
  - S1 :248-252 — The search Input has a placeholder only.
  - Pass: the group buttons have `aria-expanded`, and the inputs are wrapped in labels.
- **Fix outline:** Give the radios a shared `name`. Replace the dot with visually hidden text. Label the search.
- **Keyboard test coverage:** none

### ServicePricingManager — BlueHive / pricing table plus modals

- **Severity:** Major
- **Interactive?** yes — inline note editor, category filter, edit and bulk-adjust modals
- **Findings:**
  - S2 :377-395 and :654-667 — The category filter and the bulk "percent/fixed" choice show the selected option only through the Button variant. There is no `aria-pressed`.
  - S1 :670-680 — The bulk "Adjustment" `<label>` has no `htmlFor`, so its Input is unlabelled.
  - S1 :369-374 — The search has a placeholder only.
  - Pass: the inline note editor manages focus well (:115-118), handles Enter and Escape, and uses `aria-disabled` and `aria-busy`. The expand button has `aria-expanded` and `aria-controls`.
- **Fix outline:** Add `aria-pressed` to the toggles, `htmlFor`/`id` to the bulk label, and an aria-label to the search.
- **Keyboard test coverage:** partial — `ServicePricingManager.test.tsx` covers Enter and Escape on the note editor only.

### ServiceShippingSettings — BlueHive / settings form

- **Severity:** Pass
- **Interactive?** yes — labelled Inputs and Selects, Switches with aria-labels, and a textarea with `<label htmlFor>`.

### SetupServiceModal — BlueHive / form modal

- **Severity:** Pass
- **Interactive?** yes — base Modal, labelled fields, and Switches with aria-labels.

### StripeBadge — BlueHive / branding

- **Severity:** Pass
- **Interactive?** minimal — the link has an aria-label, and the SVG badges are `role=img` with aria-labels.

### ViewSet — BlueHive / view container

- **Severity:** Pass
- **Interactive?** yes — it delegates to ViewSwitcher, ListView, BoardView, CalendarView and GanttView, which belong to other audit groups. Its own markup is a toolbar and an `<aside>`. Minor: the `<aside>` detail slot has no label.
- **Keyboard test coverage:** partial — `ViewSet.test.tsx` checks the named view-switcher radiogroup (`:184-195`) and Ctrl+ArrowRight board movement (`:214-224`); other views are click-driven.

---

## Group summary

**Counts (53 components):** Blocker 5, Major 21, Minor 13, Pass 14. These rate each component's own code. "Pass" means no local defects found, not full keyboard support: Modal, Select and Dropdown defects are inherited until the shared fixes land.

- **Blocker:** InvoiceList, PaymentHistoryTable, SSOConfigForm, ServiceCard, ServiceGrid (inherited from ServiceCard)
- **Major:** AddContactModal, AuthDialog, BookingDialog, CreateInvoiceModal, EmployeeForm, EmployeeProfile, EmployerContactCard, HelpSupportPanel, InventoryManager, InvoicePaymentPage, OrderCard, OrderConfirmationWizard, OrderList, OrderSidebar, ProviderCard, ProviderSearchFilters, ProviderSelector, RecurringServiceCard, RejectionModal, ResultsEntryForm, ServicePricingManager
- **Minor:** CheckrIntegration, ClaimProviderForm, EmployerList, HRISProviderSelector, OrderLookupForm, PaymentMethod, PendingClaimsTable, ProviderDetailHeader, ProviderOverview, ProviderSearchBar, ProviderUsersTable, ServiceBadge, ServicePicker
- **Pass:** CreateReferralModal, EditUserRoleModal, EmployerPricingCard, EmployerServiceModal, EmployerView, InviteUserModal, InvoiceView, ProviderSettings, ServiceAccordion, ServiceGeneralSettings, ServiceShippingSettings, SetupServiceModal, StripeBadge, ViewSet

**Top cross-cutting patterns**

1. **Mouse-only clickable containers.** These are `<tr onClick>` (InvoiceList, PaymentHistoryTable) and `<Card onClick>` (OrderCard, ServiceCard, AddServiceCard). The shared **Card** contributes: `interactive` adds focus-visible styles and a pointer cursor, but no tabIndex, role or key handling (`Card/Card.tsx:27-34`), so callers assume it is handled. Fix the base Card (or add a stretched-link pattern), and add a row-action pattern to the base Table. Several Blockers come from this.
2. **Hand-rolled dialogs and popovers instead of the base Modal or Select.** These are AuthDialog, BookingDialog (plus `ServiceSelect`), OrderSidebar, the RecurringServiceCard modal, ProviderSelector and the ProviderSearchFilters multi-select. They share missing focus traps, missing initial focus and focus return, missing or global Escape handling, and portaled panels that land at the end of the tab order. Components built on the base Modal or Select avoided these local defects, so moving the others onto them clears most Majors here. They still inherit Modal's missing focus return and Select's missing Tab dismissal until those shared fixes land (epic #914 steps 1.1 and 1.8), so each migration depends on those fixes.
3. **Toggle and segmented "selected" state shown only by colour.** These are the InvoiceList filters, OrderList tabs, InvoicePaymentPage method, InventoryManager add/remove, ServicePricingManager category and bulk type, CreateInvoiceModal orders, and the PaymentMethod overlay. None sets `aria-pressed` or `aria-selected`. CreateReferralModal already does this correctly and can serve as the model. A shared ToggleGroup or SegmentedControl primitive would stop this from recurring.
4. **Missing or unlinked labels.** These are placeholder-only fields (address and custom fields, phone rows, many search boxes), `<label>`s without `htmlFor` (RejectionModal, the ServicePricingManager bulk field, ProviderSelector, ProviderSearchFilters), and icon-only buttons with no name (EmployeeForm "✕", ResultsEntryForm remove-file). Repeated generic names also appear: "Edit service", "Row actions", "Refund".
5. **Errors, success and step changes not announced, and `role=button` divs.** Error and success boxes without `role=alert` or `role=status` appear in AuthDialog, ClaimProviderForm, InvoicePaymentPage, OrderLookupForm and HelpSupportPanel. Wizards (CreateInvoiceModal, OrderConfirmationWizard) do not move focus or announce the step. `role=button` divs handle Enter but not Space (EmployerList, EmployerContactCard, ProviderOverview) and sometimes contain nested buttons or links (EmployerContactCard, ProviderCard). The shared **Tooltip** does not make a non-focusable trigger focusable, so ProviderCard's tooltips are hover-only.

**Test coverage:** Only ServicePricingManager and ViewSet have tests, and both are partial. ServicePricingManager tests Enter and focus return on the note editor (`ServicePricingManager.test.tsx:40-61`). ViewSet tests Ctrl+ArrowRight board movement and the named radiogroup (`ViewSet.test.tsx:184-195,214-224`). No other BlueHive component has keyboard or screen reader assertions.

**eslint-disable:** There are 6 disables, all jsx-a11y. They cover autofocus in InviteUserModal, ProviderSelector and ProviderSearchFilters, `no-noninteractive-tabindex` on OrderList's two scroll regions (justified), and `no-noninteractive-element-interactions` on AuthDialog's backdrop. The lint setup did not flag the `<tr onClick>` or `<Card onClick>` cases (unverified why).
