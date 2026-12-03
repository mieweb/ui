# EntitySearch

Hosts supply an ordered list of currently permitted views, a controlled query, the selected source and action callbacks. Use the directory for browsing and the picker for selecting an entity in a form. Both preserve the host’s ordering and use the source and opaque reference together to identify a row. A source may match the user’s query against a surname while returning only a masked label.

Create a fresh permitted projection whenever the actor, source, query or access session changes. Replace expired views and discard obsolete requests in the host. The component displays only the label, optional context, permitted kind, masked state and source label. Put only displayable data in custom renderers and accessible text.

Pass `onAdd` for destinations that allow creation. The host chooses the destination and opens its editor. Supply host-owned access controls through `actions` and reauthorize the reference returned to `onSelect` before rendering a detail view. Supply a safe error message and `onRetry` if a source failed. Partial results can coexist with that message.

Pass translated `labels` and source names for localized hosts. Semantic controls, logical CSS and a scrollable list support keyboard navigation, RTL and narrow screens. The compact picker delegates its listbox, keyboard handling and optional create row to Autocomplete.
