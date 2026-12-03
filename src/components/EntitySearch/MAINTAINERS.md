# EntitySearch

Hosts supply an ordered list of currently permitted views, a controlled query and a selection callback. Hosts can offer a source selector and access actions in the directory or next to a chart field. Use the directory for browsing and the picker for selecting an entity in a form. Both preserve the host’s ordering and use the source and opaque reference together to identify a row. A source may match the user’s query against a surname while returning only a masked label.

Create a fresh permitted projection whenever the actor, source, query or access session changes. Replace expired views and discard obsolete requests in the host. Each row carries its permitted label, context, kind, display state and source. Visible rows can also include a `photoUrl` and one `secondary` detail, such as an authorized phone number. Masked views omit both fields. Read the record again to populate its detail card. For a protected portrait, the provider rechecks the original grant when serving the image and sends `Cache-Control: no-store`. Remove the image and any temporary object URL when access ends. Put only displayable data in custom renderers and accessible text.

For a person, supply `age` in completed years when the caller can see it, including zero for an infant. Supply `birthDate` as a full calendar date (`YYYY-MM-DD`) only when the person is unmasked and the caller may read it. The provider projects these fields independently for each result and detail read. The host can display a known age while the date is missing or withheld. Re-masking or expiry must replace both the selected detail and its result row.

Pass `onAdd` for destinations that allow creation. The host chooses the destination and opens its editor. Supply host-owned access controls through `actions` and reauthorize the reference returned to `onSelect` before rendering a detail view. Supply a safe error message and `onRetry` if a source failed. Partial results can coexist with that message.

In directory mode the phone bar keeps the query, optional Add icon and **More options** within thumb reach. More options contains the source selector and the controls supplied through `actions`. Opening it does not start an access session. At 1024 CSS pixels and wider, a directory with two to six sources shows them as one-click radio choices. Larger source lists use a select. Desktop users can open the labeled host actions directly. Source changes go through `onSourceChange` at every width.

Pass translated `labels`, including `moreOptions`, and source names for localized hosts. Semantic controls, logical CSS and a scrollable list support keyboard navigation, RTL and narrow screens. The compact picker delegates its listbox, keyboard handling and optional create row to Autocomplete. The fullscreen phone example uses the library’s `useKeyboardInset` hook to size its scrollable results to the visible viewport and keep actions above the software keyboard.

## Use a chart field in a form

Render `EntitySearch` with `mode="picker"` where the form needs a chart. Associate a visible label with the input through `inputProps.id`. A form that already knows which directories to search can omit the source controls. The default picker starts suggesting after one non-whitespace character. Pass `minQueryLength={0}` if a particular field should browse on focus. Typing opens permitted matches in an anchored listbox. Arrow keys highlight a match, Enter chooses it, and Escape dismisses the suggestions. The other fields keep their values.

Keep editable display text and the selected chart reference separate. Clear the reference on any edit and require a selection before submitting. Use the opaque reference and its source as the form value. A permitted label can change and multiple charts can have the same label.

```tsx
import { EntitySearch } from '@mieweb/ui/components/EntitySearch';

<>
  <label htmlFor={chartInputId}>Chart</label>
  <EntitySearch
    mode="picker"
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
</>
```

Start the lookup when the user enters a search term. Discard older responses when the term changes. When a user selects a protected match, call the provider’s `read` operation with its source-scoped reference. A masked selection is a valid form value.

The standalone and encounter examples keep the two access controls visible above the field on desktop and in a bottom action bar on phones. A picker host with a fixed action bar can pass `popupBoundaryRef` to identify the space available for suggestions. The examples size that space above the buttons and the software keyboard.

- **Unmask** acts on the selected chart. Enable it when the detail response grants `canReveal`. Replace the displayed label, portrait and demographics with the projection returned by `reveal`. **Mask again** revokes that grant. Keep the encounter’s selected reference if the chart is still discoverable.
- **Break Glass** uses the source’s capabilities and can start with an empty query or zero matches. Show the offered scope, collect a reason and confirm before starting a session. Refresh the retained query with the session ID. End or expiry removes temporary views and rechecks the selected reference under ordinary access. Clear a selection that the provider can no longer disclose.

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
