# CodeLookup — offline medical-code autocomplete

Searches the entire WebChart `MedicalCodify_search` dataset (~770K entries across
ICD-10, SNOMED CT, RxNorm, FDB, LOINC, HCPCS, ICD-10-PCS, CVX, and Quest/LabCorp
order compendia) **entirely in the browser**: the index is pre-built offline,
fetched once (then persisted in OPFS), and every keystroke is answered by a Web
Worker in single-digit milliseconds — no server round-trips, works offline.

## Clinical reporting in Assessment

Enable this only when the host can serve an approved English WHO ICD-10
release. The ordinary catalog supplies programs, orders and US billing codes.
Omit `assessmentCoding` to keep the existing Assessment search.

```tsx
<CodeLookupProvider
  component={CodeLookup}
  indexUrl="/codify"
  assessmentCoding={{
    whoIndexUrl: '/codify/who/2019-covid-expanded',
  }}
>
  <EncounterVisit {...visitProps} />
</CodeLookupProvider>
```

- **Assessment → Conditions Only (3–4 characters)** uses the clinical WHO
  catalog with `domains={['condition']}` and no `onFreeText`. Only listed
  categories such as J45 and subcategories such as J45.0 can be selected.
  Searching for benzene excludes surveillance programs. Longer codes are
  never shortened to make them fit.
- **Assessment → Clinical Reporting** also offers programs and orders. It
  searches WHO categories in Add concern and Auto. When ordering is enabled,
  Add concern loads the lab, procedure and vaccine indexes so a program can
  show its required orders. The initial search stays limited to diagnoses
  and programs. Select a related order to add it to the plan.
  Users select a concern and can continue documenting the visit. Preserve
  the original system, code, display, purpose and version of each pick.
  Historical records and their original wording are unaffected.
- Use a separate field on a billing form for ICD-10-CM. The **CodeLookup →
  Billing Diagnosis** story demonstrates a standalone lookup with
  `domains={['condition']}` and `codingPurpose="billing"`. It uses the existing
  leaf-code filter and returns a selection to the billing form. Claim
  eligibility is a separate check. Existing `billableOnly` hosts still work.
- For a controlled Assessment, pass the configuration to Assessment and
  its ConditionEditor. Forward `codingPurpose` and `whoIndexUrl` from
  `renderOrderSearch` to CodeLookup. Use `searchDomains={domains}` for visible
  matches. Set `domains={loadDomains ?? domains}` for clinical downloads only.
  Legacy billing examples load all domains so program orders remain available.
  Return the result's `domain` and `catalogRelease` with the selection.
  EncounterVisit handles Assessment selections directly.
- Serve the versioned root with `en/manifest.json` and the compressed
  `en/condition.mcdx` from Codify's `pnpm import:who` and `pnpm build:who`.
  Serve the file as raw bytes without an HTTP gzip content encoding.
  The worker verifies the compressed SHA-256, stores verified releases
  separately and uses the manifest's `catalogRelease` when saving. Keep the
  previous URL available for rollback. Change URLs without rewriting records.

### Testing the Assessment examples

The public Storybook preview loads the pinned [WHO ICD-10 2019 archive with
COVID-19 updates](https://icdcdn.who.int/icd10/index.html) directly in a
worker on first use. It verifies the ZIP and builds the English category
index locally. Search terms stay in the browser. The full archive and
derived index are excluded from this repo. This demo path needs access to
WHO's CDN on first load and does not run in the library's default worker.

For an end-to-end test with the ordinary worker, serve the generated Codify
release and set `VITE_ASSESSMENT_WHO_INDEX_URL` to its root before starting
Storybook. Open either Assessment example above or **EncounterVisit →
Clinical Reporting**. Try J45, J45.0 and low back pain, then inspect the saved diagnosis.

During an update, compare the demo's release, titles, codes and alias postings
with the approved local build. Update the demo pin and parser only after
reviewing the new source. From this repo, with Codify in a sibling checkout,
run the following checks.

```sh
export CODIFY_WHO_INDEX_DIR="$PWD/../codify/data/generated/who/2019-covid-expanded"
export CODIFY_WHO_ARCHIVE="$PWD/../codify/data/imports/who/2019-covid-expanded/source.zip"
pnpm exec vitest run src/components/CodeLookup src/components/Assessment
```

## Source files

The build pipeline and server-side lookup live in an **external `codify`
repo** (private / not yet published — ask the MIE team for access), which is
**not tracked here** (`packages/codify/` is gitignored). Only the browser
engine/component live in this repo; the committed `.mcdx` shards under
`.storybook/public/codify/` are the build output. Clone `codify` locally into
`packages/codify/` (see [§1](#1-build-pipeline-external-codify-repo)) to
regenerate them — the links below only resolve once it is present.

| File | Role |
|---|---|
| [`packages/codify/scripts/extract.mjs`](../../../packages/codify/scripts/extract.mjs) | MariaDB → `codify.tsv` dump |
| [`packages/codify/scripts/build-index.mjs`](../../../packages/codify/scripts/build-index.mjs) | TSV → `.mcdx` v2 shards + `manifest.json` (per locale, with usage priors) |
| [`packages/codify/scripts/build-all.mjs`](../../../packages/codify/scripts/build-all.mjs) | builds the `en` (full) + `es` (sample) shard sets |
| [`packages/codify/scripts/build-sqlite.mjs`](../../../packages/codify/scripts/build-sqlite.mjs) | TSV → SQLite FTS5 db for the MCP server |
| [`packages/codify/src/mcp-server.ts`](../../../packages/codify/src/mcp-server.ts) | MCP stdio server: `lookup_code`, `get_code`, `medication_forms` |
| [`packages/codify/aliases.json`](../../../packages/codify/aliases.json) / [`aliases-es.json`](../../../packages/codify/aliases-es.json) | curated synonym groups per locale |
| [`packages/codify/data-samples/usage-sample.tsv`](../../../packages/codify/data-samples/usage-sample.tsv) | simulated top-200 meds/diagnoses/procedures usage |
| [`packages/codify/data-samples/labels-es.tsv`](../../../packages/codify/data-samples/labels-es.tsv) | curated Spanish sample translations |
| [`engine.ts`](./engine.ts) | shard parsing + prefix/BM25 search + priors |
| [`codify.worker.ts`](./codify.worker.ts) | Web Worker: fetch/OPFS-cache shards, answer queries |
| [`CodeLookup.tsx`](./CodeLookup.tsx) | combobox UI component |

```
        build time (Node, packages/codify)         run time (browser)
┌─────────────────────────────┐        ┌─────────────────────────────────────┐
│ MariaDB rxdb_utf8           │        │ <CodeLookup locale="en">            │
│  MedicalCodify_search       │        │   │ query, ↑↓ → keys    UI thread   │
│      │ extract.mjs          │        │   ▼                                 │
│      ▼                      │        │ codify.worker.ts      Web Worker    │
│ codify.tsv (770K rows)      │  HTTP  │   │ manifest check → OPFS cache     │
│      │ build-all.mjs        │ ─────▶ │   │ or fetch + persist              │
│      ▼   + aliases + usage  │        │   ▼                                 │
│ {locale}/{domain}.mcdx      │        │ engine.ts                           │
│ {locale}/manifest.json      │        │   prefix search + BM25-ish scoring  │
│      │ build-sqlite.mjs     │        │   + usage priors + alias + typo     │
│      ▼                      │        └─────────────────────────────────────┘
│ codify.db ──▶ mcp-server.ts │ ◀──── MCP clients (agent loops): lookup_code
└─────────────────────────────┘
```

## 1. Build pipeline (external `codify` repo)

The `.mcdx` shards are committed to this repo (via git-lfs) and ship with
Storybook, so **you only need this step when regenerating them** for testing.
The pipeline is **not tracked here** — clone the external repo (private / not
yet published; ask the MIE team for the location) into `packages/codify/`
(gitignored) first:

```sh
git clone <codify-repo-url> packages/codify
```

Then run its scripts directly with Node to rebuild the shards:

```sh
node packages/codify/scripts/extract.mjs      # MariaDB (docker: wclocal-wcdb-1) → packages/codify/data/codify.tsv
node packages/codify/scripts/build-all.mjs    # TSV → .storybook/public/codify/{en,es}/{domain}.mcdx + manifest.json
node packages/codify/scripts/build-sqlite.mjs # TSV → packages/codify/data/codify.db (SQLite FTS5, for MCP)
```

The extracted TSV and SQLite db are gitignored (regenerated from the rxdb
database, source of truth: `/Volumes/Case/wcrc/rxdb`). The built `.mcdx`
shards **are committed to this repo via git-lfs** and ship with Storybook
(`.storybook/public/codify/{locale}/`).

> **Shards are gzip-compressed.** `build-index.mjs` writes every shard
> gzip-compressed under its `.mcdx` filename (e.g. `en/med` ~34 MB → ~14 MB),
> which shrinks the git-lfs footprint and download size and keeps each asset
> under the Storybook host's per-file cap (Cloudflare Pages: **25 MiB**). The
> worker detects the gzip magic (`1f 8b`, which never collides with the `MCDX`
> header) and inflates transparently; the manifest `bytes` is the compressed
> on-disk size. No manual step — just rebuild and commit.

### extract.mjs
Dumps `fullid, codetype, fullcode, label` for 12 codetypes via
`docker exec … mysql --batch`. Tabs/newlines are stripped from labels so the TSV
stays rectangular (~57 MB).

### build-index.mjs
Groups rows into **five domain shards** so consumers can load only what they
need (a condition picker doesn't pay for 80K ICD-10-PCS rows):

| Shard | Codetypes | Docs | Size |
|---|---|---|---|
| `condition.mcdx` | ICD10, SNOMED US | 103K | 14 MB |
| `med.mcdx` | RxNORM, FDB, FDB MEDNAME | 382K | 34 MB |
| `lab.mcdx` | LOINC, LOINC Hierarchy, Quest Order, LabCorp Order | 185K | 21 MB |
| `procedure.mcdx` | ICD10PCS, HCPCS | 100K | 13 MB |
| `vaccine.mcdx` | CVX | 608 | 64 KB |

Labels are **normalized** (lowercase → NFD diacritic strip → non-alphanumerics
to spaces) and tokenized. The same `normalize()` lives in `engine.ts` — the two
must stay in sync or lookups miss.

### Usage priors (`data-samples/usage-sample.tsv`)
Each doc gets a **u8 usage prior** (`docPrior` section): rows are matched by
exact code (`domain \t code \t CODETYPE|FULLCODE \t rank`) or by contained
phrase (`\t phrase \t <name> \t rank`), counts are simulated Zipf
(`1e6/rank`) over the top-200 medications, top-200 ICD-10 diagnoses, and
top-200 SNOMED procedures, then log-quantized:
`prior = round(255·ln(1+count)/ln(1+maxCount))`. Replace the sample TSV with a
real production usage export (same format) and rebuild — nothing else changes.

### Locales (`--locale`, `--labels`)
One shard set is built **per locale** into `<out>/<locale>/`. `en` indexes the
full TSV; other locales index **only rows present in the translation file**
(`data-samples/labels-es.tsv`: full-label replacement by `code` key, or
`exact` normalized-label match for med ingredient names), with their own alias
sets (`aliases-es.json`: `hta`, `dm2`, `ic`…). The Spanish set is a curated
~500-row sample demonstrating the pipeline.

### Aliases (`aliases.json`)
Curated groups, e.g. `["chf", "congestive heart failure"]`,
`["lasix", "furosemide"]`, `["a1c", "hba1c", "hemoglobin a1c", …]`. At build
time, any document whose normalized label contains **any phrase** in a group
gets every **single-word member** of the group indexed as an *alias token*
(flagged in the postings, scored slightly lower than a label hit). This is what
makes the mapping symmetric: searching `lasix` finds furosemide products and
vice versa, `chf` finds Congestive heart failure, and typing the full name still
surfaces the abbreviation rows.

Grow this list from zero-result search telemetry. (The production plan replaces
much of it with RxNorm RXCUI grouping and FDB synonym joins — see §6.)

## 2. The `.mcdx` binary format

Little-endian, sections 4-byte aligned. Header: `u32 magic 'MCDX'`,
`u32 version=2`, `u32 metaLen`, then a JSON meta blob
(`domain, locale, docCount, tokenCount, codetypes[], sections{name: [offset, length]}`).
The section offsets depend on the meta's own length, so the builder iterates the
layout until it is stable. The engine also reads v1 shards (no `locale`, no
`docPrior` — priors treated as 0).

| Section | Type | Purpose |
|---|---|---|
| `tokenBlob` / `tokenOffsets` | utf8 + `u32[t+1]` | sorted token dictionary; a *prefix* resolves to a contiguous token-id range via binary search |
| `postStart` | `u32[t+1]` | posting-list start per token (df = `postStart[t+1] − postStart[t]`) |
| `postings` | `u32[p]` | `docId << 1 \| aliasFlag`, deduped per doc |
| `labelBlob/Offsets`, `codeBlob/Offsets`, `fullidBlob/Offsets` | utf8 + `u32[d+1]` | O(1) random access to result payloads — only the top-k get decoded |
| `docCodetype` | `u8[d]` | index into `meta.codetypes` |
| `docLen` | `u8[d]` | token count, for BM25 length normalization |
| `docPrior` | `u8[d]` | log-quantized usage prior (v2) |

Everything is consumed zero-copy: `parseShard()` wraps the fetched
`ArrayBuffer` in typed-array views; nothing is deserialized row by row.

## 3. Search algorithm (`engine.ts`)

Per keystroke, in the worker:

1. **Normalize** the query and split into tokens (max 8). **Every token is a
   word prefix** — `con hea fa` matches *CONgestive HEArt FAilure*.
2. For each token, binary-search the dictionary for the prefix's token-id range
   and take up to 128 expansions.
3. **Score** each expansion's postings into a reusable `Float32Array` keyed by
   docId (no per-query allocation):
   `idf(token) × prefixCompleteness × aliasFactor` where
   `idf = ln(1 + (N − df + 0.5)/(df + 0.5))`,
   `prefixCompleteness = 0.5 + 0.5·(qLen/tokenLen)` (typing the whole word beats
   a short prefix), `aliasFactor = 0.85` for alias-flagged postings.
   A `Uint8Array` bitmask tracks which query tokens hit each doc — a doc only
   qualifies if **all** tokens matched (AND semantics), and only the first
   (lexicographically shortest = most complete) expansion per query token
   counts, preventing double-scoring.
4. **Typo fallback**: a token whose prefix range is empty retries against
   dictionary tokens within Damerau-Levenshtein distance 1 (substitution,
   insert, delete, transposition — `congestve` → `congestive`,
   `metfromin` → `metformin`), scored ×0.6.
5. Final score is length-normalized (`docLen`) so short canonical labels beat
   verbose ones, then boosted by the usage prior:
   `score ×= (1 + 0.5·prior/255)` — *Essential (primary) hypertension* (top-3
   diagnosis) outranks rarer hypertension variants with equal text relevance.
   Top-k selected with a bounded array; only winners' labels are decoded from
   the blobs.

Measured: 0.6–30 ms per query over all 770K docs, most under 5 ms.

## 4. Loading & OPFS persistence (`codify.worker.ts`)

The component spawns a module worker which loads `{indexUrl}/{locale}/`:

1. `manifest.json` is always fetched **network-first** (`cache: 'no-cache'`).
2. In OPFS each standard shard has its own filename keyed by the build
   timestamp, format version, domain, size and source filename. Concurrent
   pickers can download different domains without losing each other's files.
3. The worker reads legacy files only when their manifest matches the build
   and all shard descriptors. A lab-only refresh of that build preserves
   offline access to previously cached diagnoses. On a new build, skipped
   domains remain unavailable until downloaded.
4. The worker saves a new standard manifest after the requested files have
   been parsed and written. It then removes the superseded standard files.
   Web Locks coordinate reads and publication for the same catalog URL.
   WHO releases at their own versioned URLs and program metadata are kept
   separately. Cache storage is best effort if the browser runs out of space.
5. If some requested files are missing, available domains stay searchable.
  Frequently used suggestions, including matches while typing, are limited
  to loaded domains. Retry makes stored picks available again when their
  catalog is restored.
   The lookup names the unavailable catalogs and offers **Retry**, even when
   the entire index fails to load. Retry preserves the query. With a fresh
   manifest, the worker downloads a replacement for any standard file that
   fails to parse or match its descriptor and validates it before caching.
   A verified WHO release works even if the standard manifest is unavailable.
   If the WHO manifest request fails over the network or returns HTTP 408,
   429 or 5xx, the worker can reuse the cached release at that URL after
  checksum validation. A WHO manifest response of 401, 403, 404 or 410
  invalidates that URL's offline manifest. The release stays unavailable
  through offline restarts and transient outages until verified online again.
   The host must make its application and worker scripts available offline.
   Browsers without OPFS fetch again.

`progress` events drive the UI percentage; `ready` reports `fromCache`.
Shards stay in worker memory (~80 MB for all five `en` domains; load only the
domains you need).

## 5. Component (`CodeLookup.tsx`)

Combobox-pattern autocomplete (`role="combobox"` + floating `role="listbox"`):

- **↑/↓** move the active option (hover moves it too, via `mousemove` so a
  stationary cursor never fights the keyboard); **Enter** selects, filling the
  input and closing the dropdown; **Esc** backs out (drill → dropdown → clear).
- **→ on a medication row** (or the chevron) drills into **forms & strengths**:
  the worker re-searches the med shard by the row's name and the results are
  filtered to dosed FDB/RxNORM entries and alphabetized. Aliases apply here
  too — drilling *Lasix* lists all furosemide forms. **←** goes back.
- Rows render *label first*, then `codetype code` right-aligned in small,
  domain-tinted text.
- `onSelect` receives `{ fullid, label, codetype, fullcode, domain, score }` —
  `fullid` is the `MedicalCodify_search` primary key, ready to persist (e.g. as
  a `ConditionCoding` on a `ConditionAssertion`, or an `IndicationLink`).

```tsx
<CodeLookup
  indexUrl="/codify"            // per-locale dirs: {indexUrl}/{locale}/manifest.json
  locale="en"                   // 'es' loads the sample Spanish shard set
  domains={['condition']}       // optional; default = all shards in manifest
  onSelect={(r) => attachCoding(r)}
/>
```

In Storybook, the 🌐 **Language** toolbar global switches the locale for the
`Healthcare/CodeLookup` stories.

> **Library note:** not exported from `src/index.ts` yet — the
> `new Worker(new URL(...))` pattern needs bundler configuration in the tsup
> build. Storybook (Vite) handles it natively; see `Healthcare/CodeLookup`.

### Memory — "Frequently used" picklist

**On by default** wherever the provider names a signed-in user: focusing the
**empty** search box lists that user's most-picked codes for that context
(count desc, most-recent tiebreak). One decision at the mount point, nothing
per instance:

```tsx
<CodeLookupProvider
  component={CodeLookup}
  indexUrl="/codify"
  memory={{ userId: currentUser.id, storage: 'local' }}
>
  <App /> {/* every CodeLookup below here remembers */}
</CodeLookupProvider>
```

The bucket defaults to the box's own `domains` (`med`, `condition`, …), so two
lookups over different domains never share a list. The `memory` prop only
tunes that default — or turns one box off:

```tsx
<CodeLookup
  indexUrl="/codify"
  memory={{
    context: 'med-orders',      // default: this box's `domains`
    userId: currentUser.id,     // default: provider `memory.userId`. No id, no memory
    serverUrl: '/api/code-memory', // count sync; provider default fallback
    limit: 8,                   // picklist size (default 8)
  }}
  onSelect={…}
/>
```

- **Scope = (userId, context)** — buckets never mix across users sharing a
  browser or across contexts (`med-orders` vs `presenting-meds`). Rows carry
  `viaMemory: true`.
- **Two gates, both fail closed.** Nothing is remembered unless *both* open:
  1. **A signed-in user.** Placeholder ids (`anonymous`, `guest`, `kiosk`,
     `unknown`, empty) are rejected rather than pooled into one shared bucket,
     so forgetting to wire auth disables the feature instead of showing the
     last kiosk visitor's codes to the next one.
  2. **A storage mode** (below) that permits it.
- **Storage — a property of the *machine*, never guessed.** No browser signal
  distinguishes a kiosk from a workstation, so the app declares it once on the
  provider and the library defaults to the safe answer:

  | `memory.storage` | cache | for |
  | --- | --- | --- |
  | `'session'` *(default)* | RAM, dies with the tab | public/shared kiosks |
  | `'local'` | IndexedDB (`mieweb-codelookup-memory` / `usage`), keyed `userId\|context\|fullid` | a per-user machine secured by a browser login |
  | `'none'` | nothing | opted out |

  Writing to *this* disk therefore needs an affirmative `storage: 'local'` in
  the app source — greppable at review time, and forgetting it costs a
  round-trip rather than a disclosure. `'local'` without IndexedDB (SSR)
  degrades to no-ops.
- **The server is the source of truth**; the local store is its cache. With
  `serverUrl`:
  - revalidate per scope, at most once a minute:
    `GET {serverUrl}?user={userId}&context={context}` →
    `[{fullid, label, codetype, fullcode, domain, count}]`, taken as
    authoritative — a server count may move a local one **down**;
  - picks accumulate deltas flushed lazily:
    `POST {serverUrl}` body
    `{user, context, deltas: [{fullid, label, codetype, fullcode, domain, delta}]}`
    (debounced — shorter in `'session'` mode, which has no durable cache to
    retry from; `navigator.sendBeacon` on `pagehide`). Failed flushes keep
    their deltas for the next attempt.
  - `count` = the server's total **plus** unflushed local picks, so
    `pendingDelta` is the only locally-authoritative field and a sync can never
    drop a pick that hasn't landed yet.
  - **The server must take identity from the session** (cookie/bearer), not
    from the `user` parameter — otherwise any user reads any other's list by
    editing a query string. Treat `user` as a value to *validate* against the
    session and reject on mismatch. Requests are sent with
    `credentials: 'include'`.
- **Provider defaults** — `CodeLookupProvider` accepts
  `memory={{ userId, serverUrl, context, storage }}` so apps decide identity,
  sync and device trust once; naming a `userId` is all an instance needs.
  `memory={false}` on the provider **disables memory everywhere below it**,
  overriding any component's own config — that's the one-line kiosk switch.
- **Disable / reset** — pass `memory={false}` (on the provider, or on one
  instance) to disable; `clearMemory({ userId, context })` empties one bucket
  and `clearAllMemory()` wipes every bucket whatever the current mode, for
  logout, kiosk session reset, or a device downgraded from trusted to public.
- **While typing** — remembered codes matching the query (same word-prefix
  rule as the index) are pinned above the index hits and marked with a ☆ and
  their pick count, so typing `f` keeps *Flonase* on top instead of dropping
  it for the generic matches. In clinical and billing mode, a code-shaped
  query such as `B12` uses only catalog results, even while the search is
  pending. Typing `vitamin B12` still matches remembered labels.

Storybook's **Signed in as** / **Device** toolbar globals feed exactly these
two gates through the ambient provider in `.storybook/preview.tsx`, which
doubles as the reference for wiring them in an app: one decision at the mount
point, not per component.

#### Import / export (`memoryYaml.ts`)

Buckets round-trip through YAML — back up a picklist, move it between
machines, or ship a curated starter set for a context:

```ts
import { exportMemoryYaml, importMemoryYaml } from '…/CodeLookup';

const yaml = await exportMemoryYaml({ userId: 'alice', context: 'med-orders' });
await exportMemoryYaml();                       // every bucket in this browser
await importMemoryYaml(yaml);                   // into the buckets it names
await importMemoryYaml(yaml, { scope });        // …or all into one bucket
```

```yaml
version: 1
exported: 2026-07-31T19:00:00.000Z
buckets:
  - user: alice
    context: med-orders
    codes:
      - fullid: FDBMEDNAME3722
        label: Lasix
        codetype: FDB MEDNAME
        fullcode: '3722'
        domain: med
        count: 3
        lastUsed: 2026-07-31T18:00:00.000Z
```

- Import **merges**: `count`/`lastUsed` keep the larger value and pending
  server deltas are untouched, so re-importing the same file is a no-op and
  local usage is never lost. `{ scope }` retargets every bucket into one.
- Only `fullid` is required per code (`count` defaults to 1) — a hand-written
  starter list is a valid import. Unusable rows are skipped and counted in the
  result; a document without a `buckets` list, or a newer `version`, throws.
- `js-yaml` is an **optional peer dependency**, imported lazily on first use,
  so apps that never import/export don't pay for it.

## 6. Health surveillance — programs.json

The **occupational** (OSHA/FMCSA/NFPA/FAA/OPM/USCG/MSHA/NIOSH/NRC/DOE/USCIS/
DOD programs) and **quality** (CMS eCQM) domains form the *health
surveillance* umbrella. Their shared metadata ships as a `programs.json`
sidecar next to the shards (copied per locale by `build-index.mjs`):

```jsonc
{
  "programs": {
    "OSHA|1910.95": {
      "kind": "surveillance",        // surveillance | fitness | credential | quality
      "periodicityMonths": 12,        // omitted = one-time / event-driven
      "orders": ["HCPCS|92551", "…"]  // CODETYPE|FULLCODE refs into the shards
    },
    "eCQM|CMS125": {
      "kind": "quality",
      "periodicityMonths": 24,
      "sex": "F", "ageMin": 40, "ageMax": 74,
      "orders": ["HCPCS|77057"]
    }
  }
}
```

- The worker loads it network-first with OPFS caching (legacy
  `order-sets.json` `{ sets: {…} }` still accepted) and resolves a program's
  order refs against the loaded shards via `findByCodes()` for the → drill.
- **`programsUrl` prop** overrides the sidecar URL so a deployment can serve
  employer-specific protocols without rebuilding shards.
- A `{ type: 'programs' }` worker message returns the full map — used by the
  `HealthSurveillance` component's due engine
  (`src/components/HealthSurveillance/`), which evaluates a `PatientHistory`
  against these programs for due/overdue/pending/satisfied status.

## 7. Server-side lookup (MCP)

`packages/codify` also builds a **SQLite FTS5** database
(`node packages/codify/scripts/build-sqlite.mjs`)
from the same TSV + aliases + usage + translations, and wraps it in an MCP
stdio server (`packages/codify/src/mcp-server.ts`) so agent loops can resolve
names → codes quickly: `lookup_code` (BM25 adjusted by usage:
`bm25 − 0.5·ln(1+usage)`), `get_code`, and `medication_forms` (mirrors the UI
drill-down). See `packages/codify/README.md` for client config.

## 8. Known limits / production roadmap

- **No concept grouping yet** — Lasix and furosemide appear as separate rows
  rather than one grouped concept; the plan is RXCUI grouping (RxNorm),
  FDB `rxdb_diseases_synonyms`, and LOINC related-names at build time.
  Drill-down would then follow real ingredient→product relationships instead of
  the current label-text heuristic.
- **Usage data is simulated** — top-200 meds/diagnoses/procedures with Zipf
  counts; swap in a real per-code usage export (same TSV format) when available.
- **Spanish is a sample** — ~500 curated rows; a full locale needs a real
  translated terminology source.
- **Licensing** — confirm FDB/LOINC redistribution terms before shipping shards
  to arbitrary browsers.
