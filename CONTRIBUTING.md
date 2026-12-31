# Contributing to `@mieweb/ui`

> **This is the provider (maintainer) guide** — for people who _build and change_ the
> library. If you only _consume_ `@mieweb/ui` in an app, you want the
> [README](README.md), the [Storybook](https://ui.mieweb.org), and the
> [`lessons/`](lessons/README.md) adoption guides instead.

## Who is this for?

This repository serves two distinct developer audiences. Keep the distinction in
mind whenever you write docs or code comments.

| Audience                        | "I want to…"                                     | Read                                                                                      |
| ------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| **Consumer** (app developer)    | Use a component, theme it, migrate an app        | [README.md](README.md), [Storybook](https://ui.mieweb.org), [lessons/](lessons/README.md) |
| **Provider / Maintainer** (you) | Add/change a component, fix a bug, cut a release | **This file** + per-component [`MAINTAINERS.md`](#per-component-maintainer-notes)         |

Rule of thumb: **consumer docs answer "why should I choose it, when should I not,
and how does it fit" as well as "how do I use it"; provider docs answer "how do I
change it."** Keep component guidance in Storybook and internals in this guide
and per-component `MAINTAINERS.md` files.

## Documentation ownership

- **Shared introduction:** edit [README.md](README.md). GitHub and npm display it;
  [src/Introduction.mdx](src/Introduction.mdx) imports it as raw Markdown and renders
  it in Storybook. Keep that wrapper free of a second copy of onboarding prose.
- **Portable content:** use ordinary Markdown and absolute links to published
  documentation or GitHub files. Repository-relative links break when rendered
  inside Storybook. Heading anchors must work in both renderers.
- **Component guidance:** keep rationale, limitations, alternatives, related
  components, and composition examples with the component's stories. Link to
  detailed guidance from the introduction instead of maintaining another copy.
- **Agent setup:** the introduction links to [agent/](agent/README.md). Agent rules
  and component policy must agree; this shared introduction does not itself
  synchronize those separate documents or enforce PR review.
- **Contributor setup and releases:** maintain them here, not in the README.

When changing the README, check the Introduction page in local Storybook,
including code blocks, tables, heading links, and mobile layout. The README is
included in the npm package's `files` list. GitHub shows changes on the selected
branch; Storybook and npm show the content from their latest deployment or
release, not necessarily the latest Git commit.

## Repository layout

```
src/
  index.ts              # Public barrel — the main entry point
  ag-grid.ts            # Deprecated entry retained for existing consumers only
  datavis.ts            # Separate entry: @mieweb/ui/datavis (optional datavis-ace dep)
  esheet.ts             # Separate entry: @mieweb/ui/esheet (optional @esheet/* deps)
  kerebron.ts           # Separate entry: @mieweb/ui/kerebron (optional @kerebron/* deps)
  q.ts                  # Separate entry: @mieweb/ui/q (optional @mieweb/q dep)
  tailwind-preset.ts    # Tailwind preset consumers extend
  brands/               # BrandConfig (*.ts) + CSS variable themes (*.css)
  catalog/              # One MDX landing page per component family (see README there)
  components/<Name>/     # One folder per component (see "Anatomy" below)
  hooks/  utils/  styles/  types/
  test/setup.ts         # Vitest setup
packages/               # Git submodules with heavy/optional implementations
  datavis/  esheet/  ychart/
.storybook/             # Storybook (react-vite) config
  taxonomy.json         # Sidebar tiers/families + tag vocabulary (single source of truth)
  CatalogDocsPage.tsx   # Autodocs template that renders the catalog metadata
scripts/catalog-check.mjs  # CI guard + manifest for the catalog (see "Stories & documentation")
tests/visual/           # Playwright visual-regression specs + snapshots
lessons/                # Consumer-facing adoption + policy docs
```

## Prerequisites & setup

This repo uses **pnpm** (`packageManager: pnpm@10.29.1`) and **git submodules**.

```bash
git clone --recurse-submodules https://github.com/mieweb/ui.git
cd ui
pnpm install          # preinstall runs `git submodule update --init --recursive`
pnpm storybook        # http://localhost:6006
```

If you cloned without `--recurse-submodules`, run
`git submodule update --init --recursive` and re-run `pnpm install`.

Use Node.js 24 (the version used by CI) and the pnpm version declared in
`package.json`. The `prestorybook` hook builds eSheet when its required artifacts
are missing or its submodule revision changes. Local `@esheet/*` development
dependencies link to that checkout, and Storybook uses its shared stylesheet.
To rebuild updated eSheet sources explicitly:

```bash
pnpm build:esheet
```

Storybook uses HMR for source and documentation edits. Do not restart it after
each edit; restart when configuration or dependencies change.

### Validate lockfiles after updating from main

After merging or rebasing onto main, validate the resulting lockfile with the
pinned pnpm version before committing, even if Git reports no conflicts:

```bash
pnpm install --frozen-lockfile
```

Run this in the intended checkout, preferably a clean checkout or isolated
worktree when checking another PR. Confirm the working directory first. This
uses the same frozen-lockfile validation as CI; keep that enforcement enabled.

Git merges text, not dependency graphs. An independent dependency bump can add
a new version record while main replaces an older record with that same version,
leaving duplicate YAML keys in `packages` or `snapshots`. In
[PR #865](https://github.com/mieweb/ui/pull/865), this happened when incorporating
the DOMPurify security upgrade from
[PR #866](https://github.com/mieweb/ui/pull/866).

For identical duplicate records, retain one complete record per key in each
mapping. Different version keys are valid and must not be removed merely because
they belong to the same package. If duplicate records differ, reconcile their
contents and dependency references rather than discarding one blindly. Preserve
security overrides and transitive upgrades, inspect the diff for unrelated churn,
then repeat the frozen install and relevant quality gates. Do not bypass the
failure with a non-frozen install or regenerate unrelated dependencies just to
make the merge pass.

A valid main lockfile does not repair malformed lockfiles already committed on
other PR branches. Inspect and repair each affected branch separately; do not
assume every open PR is affected. See
[issue #867](https://github.com/mieweb/ui/issues/867) for the repair checklist.

## Everyday commands

| Command                           | Purpose                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm dev`                        | `tsup --watch` — rebuild the library on change                                                   |
| `pnpm storybook`                  | Storybook dev server on `:6006` (primary dev surface)                                            |
| `pnpm typecheck`                  | `tsc --noEmit`                                                                                   |
| `pnpm lint` / `pnpm lint:fix`     | ESLint over `src/**/*.{ts,tsx}`                                                                  |
| `pnpm format` / `pnpm format:fix` | Prettier check / write                                                                           |
| `pnpm test` / `pnpm test:watch`   | Vitest unit tests                                                                                |
| `pnpm test:coverage`              | Vitest with coverage (80% thresholds)                                                            |
| `pnpm test:visual`                | Playwright visual regression (serves `storybook-static`; run `pnpm build-storybook` first)       |
| `pnpm catalog:check`              | Catalog guard: taxonomy, tags, ids, descriptions, relationship reciprocity (runs in CI)          |
| `pnpm catalog:manifest`           | Same check, plus writes `storybook-static/catalog-manifest.json` (also run by `build-storybook`) |
| `pnpm build`                      | Full library build (tsup + CSS + brand CSS)                                                      |

`pnpm dev` rebuilds the library for locally linked consumers; it does not start
Storybook. To try a local build in another application, build the library and use
your package manager's local linking or `file:` dependency support. Import the
same public entry points as a published consumer, including
`@mieweb/ui/styles.css`.

For a static Storybook build, run `pnpm build-storybook`; output is written to
`storybook-static`. Do not hand-edit generated output.

### AI story configuration

For Ozwell-backed stories, follow
[the Ozwell backend guide](src/components/AI/OZWELL-BACKEND.md) for endpoint,
browser-local configuration, and proxy options. Never commit API keys or embed
them in a public Storybook build.

## Quality gates (must pass before opening a PR)

```bash
pnpm typecheck && pnpm lint && pnpm format && pnpm test
```

Visual tests (`pnpm test:visual`) are required when you change anything that
affects rendering. See [Testing](#testing).

## Anatomy of a component

Each component lives in `src/components/<Name>/` and follows this shape:

```
src/components/MyWidget/
├── index.ts              # Re-exports the component + its public types
├── MyWidget.tsx          # Implementation
├── MyWidget.stories.tsx  # Storybook story (autodocs)
├── MyWidget.test.tsx     # Vitest unit test (optional but encouraged)
└── MAINTAINERS.md        # Provider notes — only for non-trivial modules
```

Coding conventions (the full standard lives in
[lessons/component-policy.md](lessons/component-policy.md) → _Tier 2_):

- **Variants** via `class-variance-authority` (CVA); merge classes with the
  `cn()` helper (`clsx` + `tailwind-merge`) from [src/utils](src/utils).
- **`forwardRef`** on anything that wraps a DOM node; forward `className` and
  `...rest`.
- **Theme tokens only** — colors come from `--mieweb-*` CSS variables / Tailwind
  theme utilities (`bg-primary-500`, `text-foreground`, `border-border`). **Never
  hardcode hex colors.** Support dark mode and brand switching.
- **Accessibility** — semantic roles, `aria-*`, keyboard operability, visible
  focus. Modal/overlay components trap focus and close on `Escape`.
- **RTL-safe styling** — logical properties, flipped directional icons,
  direction-aware arrow keys. See
  [RTL & direction-agnostic styling](#rtl--direction-agnostic-styling).
- **Icons** from `lucide-react`; dates via `luxon`.

For new date parsing, formatting, and comparisons, use Luxon's `DateTime`. Keep
business timezones explicit with IANA identifiers such as `America/New_York`;
prefer ISO-8601 values in storage and transport and localize at the UI boundary.

After adding a component, export it from [src/index.ts](src/index.ts)
and (if it should be individually importable) add a `tsup` entry — see
[Exports & tree-shaking](#exports-entry-points--tree-shaking).

### Modules: headless data components

A component under the **Modules** tier renders a collection the caller owns — a
list, board, calendar, inbox or thread of records. It knows what an order or a
conversation _looks like_; it must not know where one comes from. That line is
what lets `SuperChatInbox` ship in a library while an app's inbox page cannot.

- **No data access.** No fetching, subscriptions, stores, routers, or app
  framework imports. `meteor/*`, `next/*`, `react-router*`, `@tanstack/react-query`
  and `@fortawesome/*` are blocked by `no-restricted-imports`; data arrives as
  `items` / `loading` / `error` props.
- **Mutations leave as callbacks** typed `(…args) => void | Promise<void>`. The
  module shows the pending state, awaits, and restores the previous state when the
  promise rejects — see `SuperChat`'s `onMessageSent`.
- **Navigation is a prop**: `onOpen(id)` and/or `getHref(id)`, never a router hook.
- **Generic over the item** — `<T>` plus accessor props or a config array, so an
  app's own types never have to match the library's.
- **Extension points follow `ChatComposer`**: `labels` for every user-facing
  string, `classNames` keyed by the component's `data-slot` names, and `render*`
  slots for domain content. Colour is a token _name_, never a class string.
- **Declare it** with `parameters.catalog.collection: true`. `pnpm catalog:check`
  then requires an `Empty`, `Loading` and `Error` story, because those three states
  are part of the module's API and no props table shows whether they are handled.
  Group `argTypes` under `Data` / `Callbacks` / `Slots`, and add a `Mobile` story.

The full rationale lives in
[lessons/component-policy.md → Tier 2.5](lessons/component-policy.md#tier-25-headless-modules);
the agent rules restate it as Rule 14. Keep the three in agreement.

## RTL & direction-agnostic styling

Components must render correctly in right-to-left locales
(`<html dir="rtl">`). Write direction-agnostic code by default; reach for
`rtl:` overrides only where a logical property cannot express the behavior.

- **Logical Tailwind utilities, never physical ones** — `ms-`/`me-`,
  `ps-`/`pe-`, `start-`/`end-`, `text-start`/`text-end`,
  `rounded-s`/`rounded-e`, `border-s`/`border-e`. A `space-x-*` or
  `divide-x-*` utility needs its paired `rtl:space-x-reverse` /
  `rtl:divide-x-reverse` on the same element.
- **Logical inline styles** — in `style={{ … }}` use `insetInlineStart`,
  `marginInlineStart`, `paddingInlineEnd`, `textAlign: 'start'`, … — never
  `left`, `marginLeft`, `textAlign: 'left'`.
- **Directional icons flip with `rtl:-scale-x-100`** — arrows and chevrons
  that point along the reading direction (navigation, "more", breadcrumb,
  back/forward) get `className="rtl:-scale-x-100"`. Use this idiom
  consistently — not `rtl:rotate-180`. Icons with fixed physical meaning
  (media play/seek triangles, trig or chart geometry) do **not** flip.
- **Keyboard arrows invert** — `ArrowLeft`/`ArrowRight` handling must follow
  the reading direction. Use the `useDirection()` hook from
  [src/hooks/useDirection.ts](src/hooks/useDirection.ts), or
  `getComputedStyle(element).direction` inside an event handler (see
  [BoardView](src/components/BoardView/BoardView.tsx) for the pattern).
- **Safelist new class strings** — any new `rtl:*` or logical utility a
  component emits must be added to **both**
  [src/tailwind-preset.ts](src/tailwind-preset.ts) and
  [src/tailwind-preset.cjs](src/tailwind-preset.cjs).
- **LTR islands for inherently left-to-right content** — phone numbers,
  dates, URLs, dial codes and numeric table cells keep their character order
  with an explicit `dir="ltr"` on the element (see PhoneInput, DateInput,
  WebsiteInput, CountryCodeDropdown's dial-code spans, `TableCell numeric`,
  and the AudioPlayer waveform). Inside an island, logical utilities resolve
  LTR — `text-end` is the physical right. Add a short comment saying why the
  island exists, and mention it in the story's RTL note.
- **Genuinely physical code is exempt, with a reason** — pointer-coordinate
  math, overlays anchored to an SVG coordinate space, LTR-by-convention
  charts. Annotate the line (or the line above) with
  `// rtl-ignore -- <reason>`.

### The RTL guard

CI runs `pnpm rtl:scan`, which flags physical-direction Tailwind classes and
inline-style properties in `src/components`. It is a ratchet against
[scripts/rtl-baseline.json](scripts/rtl-baseline.json): pre-existing debt is
allowed, new offenses fail. `node scripts/rtl-scan.mjs --list` prints every
match; after migrating a file, tighten the ratchet with
`pnpm rtl:scan:update`.

### Testing in RTL

Use the **direction** toolbar global in Storybook to preview any story in
RTL. In Playwright visual tests, load the story with
`gotoStory(page, storyId, { globals: 'direction:rtl' })` — and pair the
screenshot with computed-style or geometry assertions (e.g.
`getComputedStyle(el).scale === '-1 1'` for a flipped icon, or
`getBoundingClientRect()` alignment checks), because the screenshot
comparison's 5% pixel tolerance can swallow icon-sized regressions.

## Stories & documentation (autodocs convention)

Consumer-facing component docs are generated by Storybook **autodocs** through the
template in [.storybook/CatalogDocsPage.tsx](.storybook/CatalogDocsPage.tsx), and
`pnpm catalog:check` ([scripts/catalog-check.mjs](scripts/catalog-check.mjs)) fails
CI when a story breaks the contract below. The same script emits the catalog
manifest that the cross-repository catalog ([mieweb/ui#421](https://github.com/mieweb/ui/issues/421))
ingests, so **the story is the record of truth and the manifest is derived from it**.

### Metadata contract (every `Meta`)

| Field                                   | Rule                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                    | Stable, kebab-case `<family>-<component>` (e.g. `grids-table`). Deep links use `?path=/docs/<id>--docs`; never link by title.                                                                                                                                                                                                                            |
| `title`                                 | `Tier/Family/Component` using only the tiers and families in [.storybook/taxonomy.json](.storybook/taxonomy.json). A family holds at most 10 components; adding an 11th means splitting the family or merging variants into one page.                                                                                                                    |
| `tags`                                  | `'autodocs'` plus exactly one `scope:*` and one `maturity:*` from the vocabulary in `taxonomy.json`. Scope must match the tier (`Inputs`/`Components`/`Modules` = general-purpose, `Healthcare` = domain-specific, `BlueHive` = product-specific).                                                                                                       |
| `parameters.docs.description.component` | Markdown in the five-heading template below. New stories fail CI without it; existing gaps are grandfathered in `scripts/catalog-baseline.json`, which can only shrink.                                                                                                                                                                                  |
| `parameters.catalog.entry` / `peers`    | Import path (`@mieweb/ui`, `@mieweb/ui/datavis`, `/esheet`, `/kerebron`, `/pulse`, `/q`, `/templates`, `/ag-grid`, `/org-chart`, `/deck`, `/maps`) and optional peer packages. Rendered as the **Install / entry point** block.                                                                                                                                     |
| `parameters.catalog.collection`         | `true` when the component renders a collection the caller owns — see [Modules: headless data components](#modules-headless-data-components). Requires an `Empty`, `Loading` and `Error` story.                                                                                                                                                           |
| `parameters.catalog.relationships[]`    | `{ type, target, why }` where `type` is one of `alternative to`, `composes with`, `supersedes`, `superseded by`, `contains`, `uses`, `depends on`; `target` is another Meta `id`; `why` is one line. Rendered as **Related**. `alternative to` and `composes with` must be declared on **both** pages; `supersedes` must be answered by `superseded by`. |
| `argTypes`                              | A `description` for every meaningful prop.                                                                                                                                                                                                                                                                                                               |

`maturity:` and `scope:` drive the sidebar badge and the banner at the top of the
page (deprecated, experimental, product-specific, demo-only), so a component never
needs a hand-written status notice.

`maturity:deprecated` and `maturity:retired` additionally **hide the entry from
the sidebar and search** (the `tags` option in [.storybook/main.ts](.storybook/main.ts),
[mieweb/ui#731](https://github.com/mieweb/ui/issues/731)); the docs page stays
built and reachable by direct URL. When deprecating a component, in the same PR:
move its `title` under the flat `Deprecated/` tier and add its row (status,
replacement, why) to the directory at [src/catalog/Deprecated.mdx](src/catalog/Deprecated.mdx).

### Description template

Write `description.component` under these headings, in this order. Keep each
bullet a decision aid, not a feature list:

1. **What it's for** — the user problem and what the component renders; name the
   exported sub-components.
2. **Use it when** — concrete situations.
3. **Don't use it when** — the neighbouring component to reach for instead, with the
   distinguishing criterion.
4. **Example** — a realistic composition showing state ownership.
5. **Limitations** — accessibility facts as implemented (roles, focus, live regions),
   responsive/RTL behaviour, theming, i18n defaults, dependencies.
6. **Motion** — _only for components that respond to
   [`<MotionProvider>`](src/motion/MAINTAINERS.md)._ What changes under the opt-in
   and what does not, plus any consequence a demo cannot show — chiefly that motion
   writes a `transform`, making the element a containing block for `position: fixed`
   descendants. Keep it to what the story cannot demonstrate: pair it with a
   `Motion` story on the same page rather than narrating the animation in prose.
   Cover **every layout the component has** — a responsive component usually has a
   distinct animation per breakpoint, and each needs its own story at the viewport
   where it applies. Omit the heading entirely for components that ignore the
   provider.

**Related** and **Install / entry point** are rendered from `parameters.catalog`;
do not duplicate them in prose.

### Family landing pages

Each family has one `src/catalog/<Family>.mdx` titled `<Tier>/<Family>/Overview`
with the comparison table every member's Related list leads to. Family-level policy
sentences live there and are quoted verbatim elsewhere.

### Other conventions

- One `Meta` default export per component (one component per CSF file — a file
  can't drive two autodocs pages).
- Put **shared fixtures in a non-story file** (e.g. `storyData.ts`) so Storybook
  doesn't try to load it as stories. See
  [src/components/AI/storyData.ts](src/components/AI/storyData.ts) and the AI
  story files for the reference pattern.
- Storybook parses `storySort` statically, so the order in
  [.storybook/preview.tsx](.storybook/preview.tsx) is a literal; `catalog:check`
  fails if it drifts from `taxonomy.json` and prints the command to regenerate it.

## Exports, entry points & tree-shaking

- The public API is the barrel [src/index.ts](src/index.ts). Everything a
  consumer can `import { X } from '@mieweb/ui'` must be re-exported there.
- **Heavy/optional integrations get their own subpath entry** so they stay out
  of the default bundle: `@mieweb/ui/datavis`, `@mieweb/ui/esheet`,
  `@mieweb/ui/kerebron` (RichEditor / CodeEditor; needs the `@kerebron/*` peers,
  `@mieweb/ui/kerebron.css` and `@kerebron/wasm/assets` served at `/kerebron-wasm`)
  and `@mieweb/ui/q` (needs `@mieweb/q/style.css`) map to `src/datavis.ts`,
  `src/esheet.ts`, `src/kerebron.ts`, `src/q.ts` and dedicated `tsup` entries.
  `@mieweb/ui/pulse` (`src/pulse.ts`) uses the optional `@mieweb/pulse-embed` client.
  The deprecated `@mieweb/ui/ag-grid` entry remains for existing consumers only;
  do not use it as a starting point for new integrations.
- **`@mieweb/ui/templates`** (`src/templates.ts`) is the Server-Component-safe
  entry for the Templates tier. Nothing reachable from it may use client-only
  React APIs (`useState`, `useEffect`, `createContext`, …) or `'use client'`;
  `src/templates/server-safe.test.ts` enforces this.
- Individually tree-shakeable components are listed explicitly in the entry
  map in [tsup.entries.mjs](tsup.entries.mjs) (shared by the JS and
  declaration builds). Add yours there if it should be
  importable as `@mieweb/ui/components/<Name>`.
- `package.json` `sideEffects` is `["**/*.css"]` — CSS is intentionally
  side-effectful so it isn't tree-shaken away. Keep JS/TS modules side-effect
  free (the deprecated AGGrid integration's `ModuleRegistry` call is a legacy
  exception, not a pattern for new components).

## Build & bundle

- **Bundler:** [tsup](tsup.config.ts) → dual **ESM + CJS**, `target: es2022`,
  sourcemaps, `treeshake` + `splitting` on. JSX is `automatic`.
  Types build against [tsconfig.build.json](tsconfig.build.json).
- **Declarations:** `pnpm build:dts` ([scripts/build-dts.mjs](scripts/build-dts.mjs))
  emits `.d.ts` / `.d.cts` after the JS build, in sequential batches of entries
  (one tsup process each). A single pass over every entry exhausts an 8 GB heap;
  batches peak around 2 GB. `datavis` builds alone because it is the only entry
  that inlines dependency types (`dts.resolve`). `pnpm dev` (`tsup --watch`)
  rebuilds JS only; run `pnpm build:dts` when you need fresh declarations.
- **External:** `react`, `react-dom`, `datavis-ace`, and `@esheet/*` are never
  bundled (they're peers). Legacy `ag-grid-*` peers remain external for compatibility.
- **CSS:** `pnpm build:css` compiles `src/styles/base.css` → `dist/styles.css`
  via the Tailwind CLI; brand CSS is copied into `dist/brands/`.
- **Submodule builds:** `prebuild` runs `build:esheet` and `build:datavis`,
  which build the `@esheet/*` packages (nx) and the `@mieweb/datavis` submodule
  before the main build. The full build runs with `--max-old-space-size=8192`
  because the type graph is large.

## Testing

- **Unit (Vitest, jsdom):** setup in [src/test/setup.ts](src/test/setup.ts),
  alias `@ → src`. Coverage thresholds are **80%** (branches/functions/lines/
  statements). `packages/esheet`, `tests/visual`, and `*.spec.ts` are excluded.
- **Visual regression (Playwright):** specs in [tests/visual](tests/visual).
  Run `pnpm build-storybook` to generate `storybook-static`, then `pnpm test:visual`
  to serve it on `:6006` and compare Chromium screenshots (tolerance `maxDiffPixelRatio: 0.05`).
  - **Updating baselines is a deliberate act.** Only run
    `pnpm test:visual --update-snapshots` when you intentionally changed
    rendering, and review the image diffs in the PR. Never blanket-update to make
    a failing test pass.
- **Storybook a11y:** `pnpm test:storybook` runs the test-runner against a
  running Storybook. It checks each story with axe, then
  [uses it with the keyboard](#the-keyboard-check).

### The keyboard check

axe reads the markup but never presses a key. So on every story,
`pnpm test:storybook` also does this (CI: Accessibility Tests):

1. **Presses Tab from start to end.** Focus must not get lost or stuck, and
   each stop needs a name and a visible change when it has focus.
2. **Opens each popup button** (`aria-haspopup`) with Enter, then presses
   Escape. Focus must move into the popup and come back to the button.
3. **Runs axe on the open popup,** which the first axe run can't see.

A failure names the story, the control and the fix. Plain text doesn't need a
Tab stop: screen reader users read it with the screen reader's own keys, so
don't add `tabIndex` to text to satisfy this check.

Two patterns pass by design. A listbox may keep focus on its button if it sets
`aria-activedescendant`, and a menu in an editor's toolbar may give focus back to
the text.

Repeated buttons, such as one in every table row, are checked once. A story with
more than 250 Tab stops or 20 different popup buttons is checked up to that
point, and the CI log names it.

Failures that existed when the check was added are in
[baseline.json](.storybook/keyboard-check/baseline.json). They don't fail CI;
new ones do. When you fix one, delete its line. CI prints the lines that are no
longer needed. After a full run, `pnpm a11y:keyboard-baseline --update` deletes
them for you.

If a rule really doesn't apply to a story, turn it off there and say why:

```ts
parameters: {
  a11y: {
    keyboard: { off: ['tab-trap'], reason: 'Shows the trap this hook prevents.' },
  },
},
```

The check can't tell whether a screen reader reads something well. Test that by
hand. It also doesn't try arrow keys, so cover those in the component's tests.

## Brands & theming

- A brand is a `BrandConfig` in `src/brands/<brand>.ts` plus a CSS variable
  theme in `src/brands/<brand>.css`, re-exported from
  [src/brands/index.ts](src/brands/index.ts).
- Components must look correct under **at least two brands** and in **dark mode**.
  Test brand switching via `ThemeProvider`.
- Deep reference: [lessons/tailwind4-integration.md](lessons/tailwind4-integration.md).

## Submodules (datavis, esheet, ychart)

Three heavy capabilities live in **git submodules** under `packages/`, not in
`src/`. This is the most common source of "it builds on CI but not locally"
confusion, so know which is which:

| Submodule          | Backs                              | Exposed as           | Notes                                                                                                                                                                           |
| ------------------ | ---------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/datavis` | `DataVisNITRO` wrappers + styles   | `@mieweb/ui/datavis` | Built by `build:datavis` before the main build; bundled into the entry (consumers do not install `@mieweb/datavis`); its `datavis-ace` engine ships as a transitive dependency. |
| `packages/esheet`  | `EsheetBuilder` / `EsheetRenderer` | `@mieweb/ui/esheet`  | nx monorepo (`core/fields/adapters/builder/renderer`); built by `build:esheet` before the main build.                                                                           |
| `packages/ychart`  | `YChart` (Storybook only)          | _not exported_       | A vanilla editor class dynamically imported by the story only.                                                                                                                  |

DataVis NITRO is bundled into `@mieweb/ui/datavis` from the `packages/datavis`
submodule: consumers do **not** install `@mieweb/datavis` separately, and its
`datavis-ace` engine ships as a regular (transitive) dependency of `@mieweb/ui`
rather than a peer they must add.

If a submodule-backed component fails to resolve, run
`git submodule update --init --recursive` then `pnpm install`.

## Optional peer dependencies

`react` / `react-dom` are required peers. Since 0.12 the `@kerebron/*` runtime
packages (`editor`, `editor-kits`, `extension-basic-editor`, `extension-menu`,
`wasm`) are required too: the main-barrel `Textarea` rides the Kerebron engine,
and bundling it instead would duplicate `prosemirror-state` in consumer apps
(ProseMirror breaks when two copies meet). Only the collab stack
(`@kerebron/extension-yjs`, `yjs`, `y-protocols`) stays optional. Everything
else heavy is **optional**:
`datavis-ace`, `@mieweb/datavis`, `@esheet/core`, `@esheet/fields`, `@esheet/builder`, `@esheet/renderer`,
`@mieweb/pulse-embed`, `@mieweb/q`, `wavesurfer.js`, `@xyflow/react`, `elkjs`. Components that need optional peers must live behind a
subpath entry (not the main barrel) so consumers who don't use them aren't forced
to install them.

> **Tables and data grids start with DataVis NITRO.** Use `Table` only for a few
> static rows the user will not sort, filter, page or export. Never hand-roll grid
> features on a plain table; `AGGrid` is deprecated.

That sentence is the library's grid policy; it is repeated verbatim in
[agent/mieweb-ui.instructions.md](agent/mieweb-ui.instructions.md),
[lessons/component-policy.md](lessons/component-policy.md) and the Grids family
page ([src/catalog/Grids.mdx](src/catalog/Grids.mdx)). `ag-grid-community` and
`ag-grid-react` remain optional peers only for existing consumers; see
[DataVisNITRO](src/components/DataVisNITRO/MAINTAINERS.md) (`@mieweb/ui/datavis`).

## Per-component maintainer notes

Non-trivial modules carry a `MAINTAINERS.md` next to the code with the internals a
maintainer needs: invariants, extension points, gotchas, and test/baseline notes.
**Consumers never need these; they document how to _change_ the module, not how to
use it.** Add one when a component has hidden coupling, an optional peer dep, a
submodule, a module-level side effect, or a non-obvious extension point.

Current notes:

| Module                                                                       | Why it has notes                                                                                                                                                                                                |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [AI](src/components/AI/MAINTAINERS.md)                                       | `renderTextContent` extension point; host owns sanitization; reuses `ChatComposer` (legacy composerProps keys mapped)                                                                                           |
| [ActivityFeed](src/components/ActivityFeed/MAINTAINERS.md)                   | Day grouping, optimistic overrides and record-state helpers shared with FieldHistory, AssociationList and ActionPlan; localStorage filter/density persistence                                                   |
| [AGGrid (deprecated)](src/components/AGGrid/MAINTAINERS.md)                  | Legacy maintenance only; retained for existing consumers. Use [DataVis NITRO](src/components/DataVisNITRO/MAINTAINERS.md) for new work.                                                                         |
| [ChatComposer](src/components/ChatComposer/MAINTAINERS.md)                   | Object-URL lifecycle with an `attachmentsRef` mirror; pure state updaters; controlled menus; stable `onError` reason keys                                                                                       |
| [CountryCodeDropdown](src/components/CountryCodeDropdown/MAINTAINERS.md)     | Base shared with `CountryDropdown` with diverging defaults (US vs. empty); empty-state contract; lazy `google-libphonenumber` singletons                                                                        |
| [CustomizableDashboard](src/components/CustomizableDashboard/MAINTAINERS.md) | Ported portlet grid; `@dnd-kit` is a regular dependency; layout persistence and widget registry coupling                                                                                                        |
| [ESheet](src/components/ESheet/MAINTAINERS.md)                               | Implementation is a pnpm submodule; revision-aware `build:esheet`; shared styles; Storybook-only `src`                                                                                                                                  |
| [DataVisNITRO](src/components/DataVisNITRO/MAINTAINERS.md)                   | Implementation is the `packages/datavis` submodule (`@mieweb/datavis`, bundled) + the `datavis-ace` dependency (transitive, external); needs `build:datavis`; context/source/grid wiring                        |
| [Deck](src/components/Deck/MAINTAINERS.md) | Client-only `@mieweb/ui/deck` entry; JSON slide schema + `satisfies` renderer registry; CSS-only reveal gated on `data-ready`/`data-seen`; renderers resolve tone with `toneOf`; window key handler yields to inputs and tabs |
| [DictationButton](src/components/DictationButton/MAINTAINERS.md) | Session-guarded mic lifecycle; `transcribe` extension point; default provider shares the Whisper worker (shared model setting, English-only, no mid-decode cancel) |
| [EmailEditor](src/components/EmailEditor/MAINTAINERS.md) | Canvas preview (`EmailBlockPreview`) and MJML renderer (`renderEmailMjml`) must change together (validate with strict `mjml`); one DOMPurify policy (`sanitizeEmailHtml`) sanitises every output and pasted input — stored documents are never normalised in place |
| [EncounterVisit](src/components/EncounterVisit/MAINTAINERS.md) | One eSheet response store across form, RichEdit and View; coded clinical adapters, MCP validation, protected MDY links and empty-report rendering invariants |
| [FileViewer](src/components/FileViewer/MAINTAINERS.md) | Separate entry for SuperChat's optional Markdown peers; sanitising belongs to the default renderer only; LTR code safelist in both presets; FileDocument draft sync and single-flight Save/Cancel |
| [FloatingWindow](src/components/FloatingWindow/MAINTAINERS.md)               | Manual drag/resize math; modal vs. floating modes; fully controlled                                                                                                                                             |
| [Globe](src/components/Globe/MAINTAINERS.md)                                 | Optional `three`/`react-globe.gl` peers isolated to the `@mieweb/ui/globe` entry; WebGL palette + escaped tooltip HTML; pointer-only canvas (hosts add the keyboard path via `selectedId`)                      |
| [MediaFeed](src/components/MediaFeed/MAINTAINERS.md)                         | Imported `news-widget` history (merge, don't squash); host owns data/navigation; feed-owned visibility via IntersectionObserver with hydration-safe fallback; consume-once `playbackRequest`; shares `MediaPlayer` with SuperChat thread previews; `stacked`/`overlay` layouts (dark by `data-theme` scoping, condensed rules scoped to stacked) |
| [MediaPlayer](src/components/MediaPlayer/MAINTAINERS.md) | Overlay controls span two picture-in-picture and two full-screen APIs (standard and iPhone Safari); support read after mount; internal PiP helpers shared with MediaFeed and SuperChat |
| [MegaMenu](src/components/MegaMenu/MAINTAINERS.md)                           | Shared open state across `MegaMenuBar`; viewport re-clamping incl. featured-layout swaps; `normalizePath` shared with `SiteHeader`'s mobile drawer                                                              |
| [Messaging](src/components/Messaging/MAINTAINERS.md)                         | Shared @mention module consumed by both `MessageComposer` and `ChatComposer` (run all affected suites — see notes); `DragDropZone` reused as a pure drop target                                                 |
| [Motion](src/motion/MAINTAINERS.md)                                          | Optional `motion` peer isolated to the `@mieweb/ui/motion` entry; cross-entry context pinned to `globalThis`; CSS fallback contract                                                                             |
| [Nemotron diarization](src/components/AI/HeyOzwell/nemotron/MAINTAINERS.md) | Experimental shared worker/session with serialised requests and per-request cache reset; voiceprints are speaker-cache frames tied to the pinned checkpoint, preprocessing and lane order; CDN/Hugging Face assets; port validation steps |
| [OrgChart](src/components/OrgChart/MAINTAINERS.md)                           | Optional `@xyflow/react` + `elkjs` peers isolated to `@mieweb/ui/org-chart`; consumer imports the React Flow CSS; accessible tree view is the keyboard path; elk mocked in tests                                |
| [OrbitRing](src/components/OrbitRing/MAINTAINERS.md)                         | Pure-CSS rotation with counter-spinning chips; `motion-safe` reduced-motion contract; container-driven sizing; safelisted arbitrary-value utilities                                                             |
| [PointMap](src/components/PointMap/MAINTAINERS.md) | Optional `leaflet` peer isolated to the `@mieweb/ui/maps` entry and loaded dynamically; cancellation + `map.remove()` cleanup contract; runtime token colours; the text list carries the data; no unit test (stories only) |
| [Pulse](src/components/Pulse/MAINTAINERS.md) | Optional PulseKit client, native capability checks and ownership of result files |
| [RadialExplorer](src/components/RadialExplorer/MAINTAINERS.md)               | Controlled/uncontrolled `activeId` (attract loop never runs controlled); trig geometry exempt from RTL flipping; safelisted radius math                                                                         |
| [Sidebar](src/components/Sidebar/MAINTAINERS.md)                             | `SidebarNavGroup` unmounts its items by design (a11y + measured-height collapse); focus must be captured before the panel goes, via two recorders; `forceMount` sits outside the rail gate and does not animate |
| [SliderCalculator](src/components/SliderCalculator/MAINTAINERS.md)           | `values`-keyed notify effect via `notifyRef` (inline `compute`/`onChange` must not loop); settled-only live announcement; `AnimatedNumber` reduced-motion branch                                                |
| [SuperChat](src/components/SuperChat/MAINTAINERS.md)                         | Conversation/inbox/panel surfaces, sanitization contract, plugin dependencies; design rationale in its Mission section; opt-in overlay media view (phone dialog, safe-area insets); keeps the media view mounted while a clip floats in picture in picture |
| [Templates](src/templates/MAINTAINERS.md)                                    | Server-Component-safe `@mieweb/ui/templates` entry (test + CI guard); JSON-only block data; `components`/`trackingId` threading; tone contrast tuned against axe; marquee CSS side effect; TW3 safelist block   |
| [Views](src/views/MAINTAINERS.md)                                            | Shared accessor contract across six layouts; wall-date handling via `toDateTime`; accent tokens carry no text colour; ViewSet-owned shared props; board keyboard move is not dnd-kit's                          |
| [VideoCard](src/components/VideoCard/MAINTAINERS.md)                         | YouTube IFrame API lifecycle in `useYouTubeHoverPreview` (shared promise with error/timeout retry); dwell-hover contract; touch/reduced-motion opt-outs                                                         |
| [YChart](src/components/YChart/MAINTAINERS.md)                               | Vanilla editor in a submodule, dynamically imported; not in the public API                                                                                                                                      |
| [YearTimeline](src/components/YearTimeline/MAINTAINERS.md)                   | Cadence-driven lanes with inferred defaults; SSR-safe playhead; brand-token `color-mix` fills; deliberate 800-shade contrast; separate mobile visual baseline                                                   |

## Commits, versioning & releases

- Follow [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat:`, `fix:`, `docs:`, `chore:`, …).
- Semantic versioning: **major** = breaking API, **minor** = backwards-compatible
  features, **patch** = backwards-compatible fixes.
- `prepublishOnly` runs a full build. Never publish from a dirty/un-built tree.
- **Never publish without explicit confirmation.**

### Release channels

| Channel             | Install                       | Source                                        |
| ------------------- | ----------------------------- | --------------------------------------------- |
| Stable (`latest`)   | `npm install @mieweb/ui`      | Stable version tags                           |
| Prerelease (`next`) | `npm install @mieweb/ui@next` | Eligible pushes to `main` and prerelease tags |

The [release workflow](.github/workflows/release.yml) defines the triggers and
path exclusions. A push changing only root-level Markdown files (such as
`README.md`) does not trigger a `main` prerelease, so a README-only update reaches
npm with the next release. Markdown in subdirectories, such as `lessons/`, is not
excluded by `*.md` and can trigger a prerelease. Changes under `.github/` are also
excluded, except for the release workflow itself.

For a stable release, use GitHub Actions' **Create Stable Release** workflow and
select the semantic version bump. It updates the package version and creates the
tag that triggers publishing. Maintainers can also publish through a deliberate
`v*` tag; inspect the workflow and obtain approval before creating or pushing one.

## Developing Components From a Consuming Application

Before proposing a new component, read this guide and audit the component
catalog, related examples, and existing composition patterns. Evaluate candidates
by behavior and user need, not only by name. Document why using, configuring,
composing, or extending existing components does not adequately solve the problem.
Present the gap and supporting evidence before implementation.

When a reusable gap remains, develop the component so it can be contributed
upstream. Follow the [component checklist](#adding-a-new-component-checklist),
including documentation, accessibility, internationalization, theming, and tests.
Keep application-specific data access and business rules in the consuming
application; expose reusable behavior through a clear public API. Do not invent a
generic abstraction solely to make project-specific code contributable.

### Coordinated Development With a Submodule

1. Obtain approval before introducing a submodule or changing the consuming
   project's dependency strategy. Reuse an existing checkout when available;
   otherwise add `mieweb/ui` as a Git submodule using the project's vendor-directory
   convention and an upstream repository or fork accessible to collaborators.
2. Create a focused feature branch in the submodule for development and the
   upstream PR. A submodule pins an **exact commit**, not a branch; branch tracking
   does not replace the commit recorded by the consuming repository.
3. Configure the application to consume the submodule checkout through its
   established build and dependency tooling. Adding a submodule alone does not
   replace an installed npm dependency. Verify that the application actually uses
   the changed build and does not load a second React runtime.
4. Implement and test the reusable change in the submodule, then verify its
   integration in the consuming application. With the required approvals, commit
   and push the submodule change before recording its tested revision in the
   consumer. The pinned commit must be fetchable by collaborators and CI.
5. Open the upstream and consumer PRs using the process below. After upstream
   release, update the consumer to the released package or corresponding submodule
   commit according to its dependency policy, removing temporary overrides.

### Opening the Pull Requests

Follow each repository's approval requirements for commits, pushes, and PR
creation. This guide is not authorization to publish changes.

1. Run the [quality gates](#quality-gates-must-pass-before-opening-a-pr) and the
   integration checks relevant to the change. Record results and known gaps.
2. Push the feature branch to the upstream repository, or your fork if you lack
   write access. Open a PR targeting `mieweb/ui`'s `main` branch using GitHub's
   **Compare & pull request** flow or `gh pr create`. For a fork, select
   `mieweb/ui:main` as the base and your fork's feature branch as the head.
3. Supply the rationale and evidence below. Use a draft PR while the API, examples,
   or required checks are incomplete. Request maintainer review.
4. Open a separate consumer PR for the integration and pinned submodule revision.
   Link the two PRs in both directions and state any merge or release dependency.
   Do not include application-specific code or private data in the upstream PR.

### Component PR Rationale and Evidence

Every new or materially extended reusable component PR must explain:

- **Problem:** the user need and why it belongs in a shared library.
- **Alternatives:** existing components considered and why reuse, composition,
  or extension was insufficient.
- **Relationships:** what it complements, overlaps with, or replaces, with links
  and selection guidance discoverable from the affected component pages.
- **Boundaries:** when not to use it, known limitations, and application-owned
  responsibilities.
- **Evidence:** a realistic composition example and verification of interactions,
  mobile and desktop layouts, light and dark themes, brand switching,
  accessibility, translated text expansion, and RTL behavior. Explain any
  inapplicable checks or unverified requirements.
- **Compatibility:** API impact, dependencies, and migration guidance where needed.

Put enduring guidance in the component documentation and link to it from the PR.
Use the PR description for change-specific reasoning and verification evidence,
not a second copy of the documentation. Reviewers should be able to understand
why to choose the component, when to choose something else, and how it fits with
the rest of the library without reading its implementation.

### Reviewing Component Guidance

Human and Copilot reviewers should apply the
[rationale and evidence requirements](#component-pr-rationale-and-evidence),
not just check for section headings:

1. Identify the new or materially changed components. Read their implementation,
   consumer-facing docs, stories, and relevant alternatives. Check whether the
   stated rationale is supported by actual behavior; props documentation alone
   does not explain why to choose a component or when not to use it.
2. Follow related-component links and verify their targets. Each relationship
   should explain the choice or composition, not just say "see also." Check that
   the guidance is discoverable from both affected component pages, either through
   reciprocal links or a shared comparison linked from each. Do not require
   arbitrary links when no meaningful relationship exists; assess the author's
   explanation of the alternatives considered.
3. Check that examples support the claimed composition, including state ownership
   and limitations. Similar appearance does not establish duplication: for example,
   ReadingProgressBar and TableOfContents may serve complementary needs. Do not
   invent a replacement recommendation or deprecation without evidence.
4. Report each actionable gap with a file or story reference, the unmet requirement,
   its effect on a developer's choice, and a concrete correction. Distinguish
   verified findings from questions and unavailable evidence. Keep enduring
   guidance in component docs, with links from the PR rather than copied prose.

Apply these checks to the change and affected relationships, not all historical
documentation debt. A documentation-only PR should be checked for inaccurate
guidance and broken links without requiring a new component or composition story.

### Requesting Copilot Review

Our [repository instructions](AGENTS.md) direct agents, including Copilot
PR review on GitHub.com, to the requirements above. On the GitHub PR, request
**Copilot** under **Reviewers**, alongside a human maintainer. After addressing
feedback, request another review or enable automatic review of new pushes.
See [Using GitHub Copilot code review](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/use-code-review).

Repository administrators can configure
[automatic reviews and Review new pushes](https://docs.github.com/en/copilot/how-tos/copilot-on-github/set-up-copilot/configure-automatic-review).
Instruction files alone do not enable automatic review or block merging. Use
repository rulesets for required checks and approvals, and retain human judgment
for component selection and documented exceptions. Copilot comments alone are
not proof that the contribution requirements have been satisfied.

GitHub currently reads custom review instructions from the PR's head branch, so
instruction changes can be tested in the same PR. Review changes to these rules
and this guide explicitly; they are not a tamper-proof enforcement boundary.

## Adding a new component (checklist)

First complete the [alternatives audit and contribution workflow](#developing-components-from-a-consuming-application).
For work directly in this repository, the consumer submodule steps apply only
when a consuming application is involved; the audit and PR requirements still apply.

1. `src/components/<Name>/` with `index.ts`, `<Name>.tsx`, `<Name>.stories.tsx`.
2. Follow the [anatomy](#anatomy-of-a-component) conventions (CVA, `cn`,
   `forwardRef`, theme tokens, a11y) and
   [RTL conventions](#rtl--direction-agnostic-styling) (`pnpm rtl:scan` must
   pass).
3. Autodocs story that satisfies the
   [metadata contract](#stories--documentation-autodocs-convention): stable `id`,
   taxonomy `title`, `scope:`/`maturity:` tags, the five-heading description,
   `parameters.catalog` relationships declared on both pages. `pnpm catalog:check`
   must pass.
4. Export from [src/index.ts](src/index.ts); add a
   `tsup` entry if it should be individually importable.
5. Add a unit test; add a visual story baseline if it has notable rendering.
6. Add a `MAINTAINERS.md` if it's non-trivial (see criteria above).
7. Run the [quality gates](#quality-gates-must-pass-before-opening-a-pr).

## Adding a new brand (checklist)

1. `src/brands/<brand>.ts` (`BrandConfig`) and `src/brands/<brand>.css`
   (CSS variables).
2. Export from [src/brands/index.ts](src/brands/index.ts).
3. Add a `tsup` entry if the brand should be individually importable.
4. Verify representative components in the new brand, light **and** dark.
