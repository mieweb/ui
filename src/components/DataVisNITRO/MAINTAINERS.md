# DataVisNITRO — Maintainer Notes

> **Provider notes** — how to _change_ the DataVis NITRO grid. Consumers should
> read the Storybook stories and use `@mieweb/ui/datavis`. General conventions:
> [CONTRIBUTING.md](../../../CONTRIBUTING.md).

## What's in here

Compatibility re-exports for MIE's **datavis** engine, exported from a **separate entry** ([src/datavis.ts](../../datavis.ts) → `@mieweb/ui/datavis`). The Storybook examples live in the datavis submodule at [packages/datavis/stories/](https://github.com/mieweb/datavis/tree/main/stories) and are globbed into this repo's Storybook by [.storybook/main.ts](../../../.storybook/main.ts):

- `DataVisNitroSource` — declares a data source (`type: 'http' | 'local' | 'file'`)
  and publishes a view through `DataVisNitroContext`.
- `DataVisNitroGrid` — consumes the context and renders the grid/table.
- `DataVisNitroContext` — the shared view context.

The implementation lives in `packages/datavis/src/components/DataVisNitro.tsx` and `DataVisNitroGraph.tsx`. [DataVisNITRO.tsx](DataVisNITRO.tsx) and [DataVisNitroGraph.tsx](DataVisNitroGraph.tsx) preserve local import compatibility by re-exporting those public DataVis components.

### Host language and exports

Import `setDataVisLanguage`, `useView`, `DataVisNitroContext` and the grid from
`@mieweb/ui/datavis`. This entry bundles the DataVis engine. A second copy of
the package can create a separate language store and a separate context.
When a host changes languages, call `await setDataVisLanguage('es-MX')` for
the shared controls and pass `locale="es-MX"` for number and date formatting.
The same entry exports the view and preference types for saved perspectives.

To check a change, open the language example, select a date format from a
column menu, then compare the displayed calendar date with **Download CSV**
and **Copy to Clipboard**. Both exports use the chosen format. The exporter
preserves formula-like text as literal text and retains numeric values.

## Prefer NITRO over AGGrid

NITRO DataVis is the **default** choice for tables and data grids. It's lighter
than AG Grid and avoids the `ag-grid-*` peer dependencies. Only fall back to
[AGGrid](../AGGrid/MAINTAINERS.md) when NITRO genuinely lacks a needed capability —
and when that happens, treat the gap as a NITRO feature request so usages can move
back here later.

## Dependencies — two moving parts

1. **`datavis-ace`** — the data engine (fetch/parse/type-inference + aggregation
   math; provides `Source`, `ComputedView`). Kept **external** in the bundle (it
   drags in core-js/moment/UMD deps that must not be inlined) but declared as a
   regular **dependency** of `@mieweb/ui`, so consumers get it automatically and
   never install or import it directly. It is a hard runtime requirement of
   `DataVisNitroSource` (`datavis_ace.Source is not a constructor` if missing).
2. **`@mieweb/datavis`** (the bundled implementation, developed in the `packages/datavis` git submodule) — owns the high-level source/grid/graph wrappers and lower-level DataVis components. Local development links the submodule; published consumers get the surface **bundled into** `@mieweb/ui/datavis` (no separate install) and receive `datavis-ace` transitively via `@mieweb/ui`'s `dependencies` (kept external in the bundle) — they never install either package themselves.

## Gotchas

- **Ozwell Assistant story.** The `OzwellAssistant` story wires `GridAssistant`
  (from `@mieweb/datavis`) to the grid's shared view. It needs an Ozwell API key +
  base URL at runtime — set `localStorage['ozwellConfig']` as described in
  [../AI/OZWELL-BACKEND.md](../AI/OZWELL-BACKEND.md); without it the chat falls
  back to a "not configured" reply.
- **ESM and styles.** `@mieweb/datavis` ships ESM and publishes its semantic grid/graph styles as `@mieweb/datavis/styles.css`. The ui base stylesheet imports that entry so DataVis owns its selectors while ui supplies the design tokens.
- Source/Grid are **coupled through React context** — a `DataVisNitroGrid` must be
  rendered inside a `DataVisNitroSource`. Don't refactor one without the other.
- Configure grouped or aggregated views declaratively with `DataVisNitroSource`'s `groupBy` and `aggregates` props; consumers should not reach into `DataVisNitroContext` to call `setGroup` or `setAggregate`.
- View instances are tagged (`_dvType` / `_dvUrl`) for tracking; preserve those
  when touching `useView` wiring.
- A `TranslateFn` hook is threaded for i18n — keep labels translatable, don't
  hardcode strings.
- `DataVisNitroGridProps` deliberately `Omit`s `view`/`children`/`allColumns` from
  the underlying `DataGridProps` and re-adds a curated set. Keep that surface
  intentional when the submodule's props change.
