# EntitySearch

The Storybook directory simulator registers its mock service worker only for
the actual preview document path, without its query or hash. Local Storybook
uses `iframe.html`; Cloudflare redirects it to `iframe`. Do not hardcode the
unredirected path or use the origin's root scope: the preview must be controlled
without replacing application workers such as the Ozwell model cache. The
loader retires only obsolete registrations for its own distinct worker URL,
checks preview control, and reports a startup error after ten seconds instead
of leaving Storybook loading indefinitely. When the browser does not expose
service workers (for example on a plain HTTP LAN origin), MSW intercepts
fetch/XHR instead; the loader waits for that fallback before mounting the story.
A failed startup stays failed until reload to avoid competing workers in the
shared document. This loader belongs to demo stories, not the published
component's runtime.

Hosts supply an ordered list of currently permitted views, a controlled query and a selection callback. Hosts can offer a source selector and access actions in the directory or chart field. Use the directory for browsing and the picker for selecting an entity in a form. Both preserve the host’s ordering and use the source and opaque reference together to identify a row. A source may match the user’s query against a surname while returning only a masked label.

Create a fresh permitted projection whenever the actor, source, query or access session changes. Replace expired views and discard obsolete requests in the host. Each row carries its permitted label, context, kind, display state and source. Visible rows can also include a `photoUrl` and one `secondary` detail, such as an authorized phone number. Masked views omit both fields. Read the record again to populate its detail card. For a protected portrait, the provider rechecks the original grant when serving the image and sends `Cache-Control: no-store`. Remove the image and any temporary object URL when access ends. Put only displayable data in custom renderers and accessible text.

Detail providers can return `canRemask` when revoking this record's ordinary grant
will hide its identity. Compute it from the grant and the session's coverage of
that record, not from session-wide policy alone. A discovery-only session or a
record outside an identity-enabled session can still offer **Mask again**.

For a person, supply `age` in completed years when the caller can see it, including zero for an infant. Supply `birthDate` as a full calendar date (`YYYY-MM-DD`) only when the person is unmasked and the caller may read it. The provider projects these fields independently for each result and detail read. The host can display a known age while the date is missing or withheld. Re-masking or expiry must replace both the selected detail and its result row.

Pass `contactImport` to enable the built-in Add workflow. The component handles method selection, scan review, duplicate checks, editing and confirmation. The host supplies capture and persistence adapters, writable destinations and currently readable candidates. For an authored registration form, import `EntitySearch` from `@mieweb/ui/esheet` or wrap your existing tree in its `ContactRegistrationProvider`. Pass a native eSheet definition as `contactImport.registrationTemplate` to choose the fields collected by manual or scanned registration. The clinic and phone examples link to their authored YAML in **Search guide**. Existing integrations can pass `onAdd` to open their own editor. [Contact import adapter and examples](../ContactImport/MAINTAINERS.md)

Supply host-owned access controls through `actions` and reauthorize the reference returned to `onSelect` before rendering a detail view. Supply a safe error message and `onRetry` if a source failed. Partial results can coexist with that message.

In directory mode the phone bar keeps the query, optional Add icon and **More options** within thumb reach. More options contains the source selector and the controls supplied through `actions`. Opening it does not start an access session. At 1024 CSS pixels and wider, a directory with two to six sources shows them as one-click radio choices. Larger source lists use a select. Desktop users can open the labeled host actions directly. Source changes go through `onSourceChange` at every width.

Pass translated `labels`, including `moreOptions`, and source names for localized hosts. The compact picker delegates its popup, keyboard handling and optional create row to Autocomplete. The fullscreen phone example uses the library’s `useKeyboardInset` hook to size its scrollable results to the visible viewport and keep actions above the software keyboard.

## Use a chart field in a form

Render `EntitySearch` with `mode="picker"` where the form needs a chart. Associate a visible label with the input through `inputProps.id`. A form that already knows which directories to search can omit the source controls. The default picker starts suggesting after one non-whitespace character. Pass `minQueryLength={0}` if a particular field should browse on focus.

By default, the popup is a listbox. Pass `getItemAction(item)` to use a grid with a separate action button beside eligible matches. Return `undefined` for rows that have no action. Users can tap a chart to select it or tap its button to act on it. From the search field, Down Arrow highlights a result. The arrow toward the action moves to its cell (Right Arrow in English). Enter activates the highlighted cell and Escape dismisses the popup. [WAI-ARIA combobox with a grid popup](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/grid-combo/)

Keep editable display text and the selected chart reference separate. Clear the reference on any edit and require a selection before submitting. Use the opaque reference and its source as the form value. A permitted label can change and multiple charts can have the same label.

```tsx
import { EntitySearch } from '@mieweb/ui/components/EntitySearch';

<>
  <label htmlFor={chartInputId}>Chart</label>
  <EntitySearch
    mode="picker"
    pickerAppearance="pill"
    contactImport={contactImport}
    actions={breakGlassAction}
    inputProps={{ id: chartInputId }}
    selected={selectedChart}
    query={query}
    items={matches}
    loading={loading}
    onQueryChange={(text) => {
      setSelectedChart(undefined);
      setQuery(text);
    }}
    onSelect={({ source, ref, label }) => {
      setSelectedChart({ source, ref });
      setQuery(label);
    }}
  />
</>;
```

Start the lookup when the user enters a search term. Discard older responses when the term changes. When a user selects a protected match, call the provider’s `read` operation with its source-scoped reference. A masked selection is a valid form value.

Set `pickerAppearance="pill"` on a chart field to share one rounded bar across screen sizes. It contains the search input, an optional person-plus button for Add and a horizontal **More options** button for host actions. The suggestions anchor to the width of the bar. A form can also supply `popupBoundaryRef` when it needs to constrain the suggestion list.

- **Add local contact** opens from the person-plus button. Enter a person or organization manually, or review and edit a business card, contact QR code or driver’s license before saving. The standalone lookup and encounter form connect the same workflow to the local directory. A successful save selects the new chart when it is readable. The encounter keeps its other field values and submits the source and reference on its own Save action.
- **Break Glass** is the first action under **More options**, including with an empty query or zero matches. Show the source’s offered scope, collect a reason and confirm before starting a session. Refresh the retained query with the session ID. End or expiry removes temporary views and rechecks the selected reference under ordinary access.
- **Unmask** can appear on a suggestion before selection. When a search row offers `ordinaryAction: "reveal"`, request the grant and refresh the search. Display only the name, portrait and demographics permitted in the new search response. Keep the popup open and the typed query intact. Selecting the result is a separate action. Offer **Mask again** when the row returns `ordinaryAction: "remask"`. Each grant has its own deadline.
- **Unmask all** in **More options** uses the same ordinary reveal operation. Take the distinct protected references offering `"reveal"` from every page of the current search. The provider checks access for each request. Skip existing grants so their deadlines stay intact. Refresh the search to display permitted identities and leave selection to the user. If only some requests succeed, retry the failed references that the current search still marks eligible.
- A provider can omit `ordinaryAction`. The selected chart still uses its detail response’s `canReveal` to offer **Unmask**. A discovery-only Break Glass session can add a masked result whose identity the user cannot reveal.

The encounter reason and the justification for Break Glass are separate fields. Only the former belongs to the saved encounter. The shared implementation demonstrates these operations with the fixture HTTP client. [Chart field source](./stories/ChartField.tsx) · [Standalone lookup](http://localhost:6007/?path=/story/records-entity-search--playground) · [Encounter form](http://localhost:6007/?path=/story/records-entity-search--chart-field-in-a-form)

## Connect a web or on-device host

Use the same HTTP client for the EHR and the device’s protected source. Configure the deployment’s API root and supply a bearer token from the host’s authenticated session when the provider requires one. The client appends the source segment to the root. A webview can continue to supply its local address-book rows from its device adapter.

```tsx
import { createEntitySearchClient } from '@mieweb/ui/components/EntitySearch';

const protectedDirectory = createEntitySearchClient(
  'protected',
  'https://ehr.example.org/api/entity-search',
  accessToken
);

const items = await protectedDirectory.search(query, undefined, abortSignal);
// Pass items unchanged to EntitySearch and resolve its onSelect callback.
const onSelect = (row: (typeof items)[number]) =>
  protectedDirectory.read(row.ref);
```

Call `read` when the host needs the current authorized chart details. For paged lists, `searchPage` returns `items` and an optional `nextCursor`. `search` collects all pages and rejects a cyclic continuation with `EntitySearchProtocolError`. An unsuccessful HTTP response throws `EntitySearchRequestError` with the provider’s status. The host owns session confirmation, expiry, cancellation and clearing affected views. The Storybook handlers load fictional records during development. [HTTP contract](../../../docs/masked-entity-search/openapi.yaml)

## Authority-qualified lookup

Send the typed query through the same source-scoped search operation. For example, POST `{"q":"EH-1826648"}` to `/api/entity-search/protected/search`. The provider resolves `EH` in its own numbering-system registry and matches the entire string value `1826648` in that namespace. Preserve leading zeros, case and punctuation in the value. A FHIR adapter can translate the resolved pair into an `identifier=system|value` token search using its normal URL encoding. [FHIR R4 token search](https://hl7.org/fhir/R4/search.html#token) · [Authority registration and UUID/OID mapping](../ContactImport/MAINTAINERS.md#identifiers-and-assigning-authorities)

For a local directory, the public `createContactIdentifierLookup(query, identifierOptions)` helper returns a predicate for a registered short name and `undefined` for ordinary free text. Run the predicate on each readable record’s identifiers.

Apply the caller’s source, discovery and field-search policy before matching. A caller allowed to discover the chart by its identifier may still receive a masked row. Return the normal opaque reference, permitted display fields and available actions. A separate authorized detail read can include `identifiers` for a visible record. A device provider applies the same rule within the address book the user has granted it permission to read. [OpenAPI search and detail contract](../../../docs/masked-entity-search/openapi.yaml)
