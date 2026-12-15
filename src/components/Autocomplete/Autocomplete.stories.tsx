import { useEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';
import { Autocomplete } from './Autocomplete';
import { Button } from '../Button/Button';

interface Employee {
  id: string;
  name: string;
  number: string;
  location: string;
}

const employees: Employee[] = [
  {
    id: 'EMP001',
    name: 'Sarah Johnson',
    number: '100234',
    location: 'Toledo, OH',
  },
  {
    id: 'EMP002',
    name: 'Michael Chen',
    number: '100567',
    location: 'Newark, OH',
  },
  {
    id: 'EMP003',
    name: 'Jennifer Smith',
    number: '100891',
    location: 'Granville, OH',
  },
  {
    id: 'EMP004',
    name: 'David Martinez',
    number: '101024',
    location: 'Toledo, OH',
  },
  {
    id: 'EMP005',
    name: 'Emily Rodriguez',
    number: '101256',
    location: 'Kansas City, KS',
  },
];

const meta: Meta<typeof Autocomplete<Employee>> = {
  id: 'choice-inputs-autocomplete',
  title: 'Inputs/Choice inputs/Autocomplete',
  component: Autocomplete,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `### What it's for

A **data-agnostic combobox**: a text input (\`role="combobox"\`) with a filterable, portaled results listbox and an optional "create new" row. It fetches nothing on its own — you hand it \`items\` and callbacks, so it wires up to any store, API, or static array. Generic over the item type: \`items: T[]\`, \`getItemKey\`, \`renderItem\`, \`onSelect(item)\`. Field anatomy follows \`Input\`: \`label\` (\`labelVariant\` \`stacked\` | \`floating\`), \`required\` + \`requiredVariant\`, \`size\`, plus \`inputProps\` / \`inputRef\` / \`inputClassName\` for the underlying \`<input>\`.

**Prop cheat sheet**

| Concern | Props |
| --- | --- |
| Data in | \`items\`, \`getItemKey\`, \`renderItem\` |
| Filtering | \`filter\` (local) — or omit it and filter upstream via \`onValueChange\` |
| Selection out | \`onSelect\`, \`clearOnSelect\` (default \`true\`) |
| Query control | uncontrolled by default; pass \`value\` + \`onValueChange\` to control |
| "Create new" row | \`createLabel\` + \`onCreate\` (both required to show the row) |
| Popover behavior | \`minQueryLength\` (default 1), \`emptyMessage\` |
| Styling / input | \`size\`, \`className\`, \`inputClassName\`, \`inputProps\`, \`inputRef\` |

### Use it when

- The list is **too large to scroll** (patients, employees, drugs, articles) and the user knows roughly what they are looking for.
- The candidates live behind an API and must be fetched per keystroke.
- "Pick an existing one or create it" flows — \`createLabel\` + \`onCreate\` append the create row.
- The selection is a *search result* (typically cleared after pick, \`clearOnSelect\`), not a value displayed in the field.

### Don't use it when

- The options are a short, known list the user should see at once — \`Select\` (labelled combobox over a listbox, \`multiple\`, error/helper text).
- The items are actions — \`Dropdown\`.
- The value must stay visible in the field after selection and be validated as a form value — \`Select\`, or an \`Input\` with your own state (Autocomplete clears the query by default and has no \`error\` prop).
- A host searches several contact directories or returns masked matches with scoped access controls. Use [EntitySearch](?path=/docs/records-entity-search--docs).
- The user searches commands app-wide — \`CommandPalette\`.
- You need offline medical-code search — \`CodeLookup\` (its own engine, not built on this component).

### Example

**1. Local filtering** — the full list is in memory. Pass \`items\` once and a \`filter\` predicate; the component filters per keystroke.

\`\`\`tsx
import { Autocomplete } from '@mieweb/ui';

<Autocomplete<Employee>
  items={employees}                // your data, any shape
  getItemKey={(e) => e.id}         // stable key per item
  renderItem={(e) => <span>{e.name}</span>}   // row content
  filter={(e, q) => e.name.toLowerCase().includes(q.toLowerCase())}
  onSelect={(e) => setAssignee(e)}
  placeholder="Search employees…"
  emptyMessage="No matches."
  aria-label="Search employees"
/>
\`\`\`

**2. Remote / async source** — the list lives behind an API. **Omit \`filter\`**, listen to \`onValueChange\`, fetch, and re-render with the new \`items\`. Whatever you pass is shown as-is. Debounce and abort stale requests yourself (see the *Live Wikipedia* story for a full recipe with \`setTimeout\` + \`AbortController\` and a loading state through \`emptyMessage\`).

\`\`\`tsx
const [items, setItems] = useState<Patient[]>([]);
const [loading, setLoading] = useState(false);
const timer = useRef<ReturnType<typeof setTimeout>>();
const abort = useRef<AbortController>();

const search = (q: string) => {
  clearTimeout(timer.current);
  abort.current?.abort();
  if (!q) return setItems([]);
  timer.current = setTimeout(async () => {
    const ac = (abort.current = new AbortController());
    setLoading(true);
    try {
      const res = await fetch(\`/api/patients?q=\${encodeURIComponent(q)}\`, { signal: ac.signal });
      setItems(await res.json());
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setItems([]);
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, 250);
};

<Autocomplete<Patient>
  items={items}
  // no filter — the server already filtered
  onValueChange={search}
  getItemKey={(p) => p.id}
  renderItem={(p) => <span>{p.name}</span>}
  onSelect={openChart}
  emptyMessage={loading ? 'Searching…' : 'No patients found.'}
  aria-label="Search patients"
/>
\`\`\`

### Limitations

- Accessibility: \`<input role="combobox" aria-expanded aria-controls aria-autocomplete="list" aria-activedescendant autoComplete="off">\`; the popover is \`role="listbox"\` and rows are \`<button role="option">\`. \`aria-selected\` marks the **keyboard-active** row, not a persisted selection. Keyboard: ↑/↓ move (wrapping), Enter commits, Escape closes; focus opens the list when the query already meets \`minQueryLength\`. Label: \`label\` prop (\`<label htmlFor>\`), or \`aria-label\`, or an external \`Label\` via \`inputProps.id\`.
- The popover opens only once the query reaches \`minQueryLength\` **and** there is something to show (\`items\` or \`emptyMessage\`) — without an \`emptyMessage\` a query with no matches shows nothing.
- No \`error\` / \`helperText\` props and no \`name\`; the input is a search box, not a submitted form value. \`required\` is forwarded to the native input.
- No debounce, loading indicator or request cancellation — the component deliberately leaves that to your \`onValueChange\` handler.
- Rows call \`event.preventDefault()\` on mousedown so the input keeps focus; a custom \`renderItem\` must not contain its own interactive elements.
- The results list renders in a **portal with fixed positioning** (\`useAnchoredPosition\`, width matches the input, max height 300px), so it escapes \`overflow: hidden\` ancestors.
- RTL and theming come from \`Input\`'s \`inputVariants\` / \`floatingLabelVariants\` (logical \`start-*\`, semantic tokens); the popover uses \`bg-card\`, \`border-border\`, \`bg-muted\`, create row \`text-primary-800\`. No built-in strings — \`placeholder\`, \`emptyMessage\` and \`createLabel\` are all yours.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui',
      relationships: [
        {
          type: 'alternative to',
          target: 'choice-inputs-select',
          why: 'Autocomplete is a text field for large or remote lists with a create-new row; Select filters a list it already has.',
        },
        {
          type: 'alternative to',
          target: 'clinical-lists-codelookup',
          why: 'CodeLookup is a purpose-built offline medical-code search with its own worker engine; Autocomplete is the generic combobox you wire to any data.',
        },
        {
          type: 'alternative to',
          target: 'navigation-commandpalette',
          why: 'Autocomplete is a form field that puts a chosen value into the form; CommandPalette is a global ⌘K overlay that runs a command or opens a record.',
        },
        {
          type: 'uses',
          target: 'text-inputs-input',
          why: 'Renders a raw <input> styled with the inputVariants / floatingLabelVariants and RequiredMark exported by Input.',
        },
      ],
    },
  },
  tags: ['autodocs', 'scope:general-purpose', 'maturity:stable'],
};

export default meta;
type Story = StoryObj<typeof meta>;

function BasicExample() {
  const [selected, setSelected] = useState<Employee | null>(null);
  return (
    <div className="max-w-md space-y-3">
      <Autocomplete<Employee>
        items={employees}
        getItemKey={(e) => e.id}
        filter={(e, q) =>
          e.name.toLowerCase().includes(q.toLowerCase()) || e.number.includes(q)
        }
        renderItem={(e) => (
          <div className="flex flex-col">
            <span className="font-medium">{e.name}</span>
            <span className="text-muted-foreground text-xs">
              {e.number} • {e.location}
            </span>
          </div>
        )}
        onSelect={setSelected}
        placeholder="Start typing a name or ID…"
        emptyMessage="No employees found."
        aria-label="Search employees"
      />
      {selected && (
        <p className="text-muted-foreground text-sm">
          Selected: <span className="text-foreground">{selected.name}</span>
        </p>
      )}
    </div>
  );
}

export const Basic: Story = {
  render: () => <BasicExample />,
  parameters: {
    docs: {
      description: {
        story:
          'Pattern 1 — **local filtering**. The full list is passed via `items` and the component filters it per keystroke with your `filter` predicate. Matches on name or employee number here.',
      },
    },
  },
};

function LabelsExample() {
  const shared = {
    items: employees,
    getItemKey: (e: Employee) => e.id,
    filter: (e: Employee, q: string) =>
      e.name.toLowerCase().includes(q.toLowerCase()),
    renderItem: (e: Employee) => <span>{e.name}</span>,
    onSelect: () => {},
  };
  return (
    <div className="max-w-md space-y-6">
      <Autocomplete<Employee>
        {...shared}
        label="Assignee"
        required
        placeholder="Search employees…"
      />
      <Autocomplete<Employee>
        {...shared}
        label="Assignee"
        labelVariant="floating"
        required
      />
      <Autocomplete<Employee>
        {...shared}
        label="Backup assignee (recommended)"
        labelVariant="floating"
        required
        requiredVariant="warning"
      />
    </div>
  );
}

export const Labels: Story = {
  render: () => <LabelsExample />,
  parameters: {
    docs: {
      description: {
        story:
          'Built-in labels: `label` renders stacked by default or inside the field with `labelVariant="floating"`. `required` adds an asterisk — `requiredVariant="warning"` renders it in the warning color for soft requirements.',
      },
    },
  },
};

function CreatableExample() {
  const [items, setItems] = useState<Employee[]>(employees);
  const [selected, setSelected] = useState<Employee | null>(null);
  return (
    <div className="max-w-md space-y-3">
      <Autocomplete<Employee>
        items={items}
        getItemKey={(e) => e.id}
        filter={(e, q) => e.name.toLowerCase().includes(q.toLowerCase())}
        renderItem={(e) => <span>{e.name}</span>}
        onSelect={setSelected}
        onCreate={(q) => {
          const created: Employee = {
            id: `NEW-${items.length + 1}`,
            name: q,
            number: '—',
            location: '—',
          };
          setItems((prev) => [...prev, created]);
          setSelected(created);
        }}
        createLabel={(q) => `Create new contact "${q}"`}
        placeholder="Search or create a contact…"
        emptyMessage="No matches."
        aria-label="Search or create contacts"
      />
      {selected && (
        <p className="text-muted-foreground text-sm">
          Selected: <span className="text-foreground">{selected.name}</span>
        </p>
      )}
    </div>
  );
}

export const Creatable: Story = {
  render: () => <CreatableExample />,
  parameters: {
    docs: {
      description: {
        story:
          'Supply **both** `createLabel` and `onCreate` to append a "create new" row when the query has text. `onCreate` receives the raw query — add the record to your store and (optionally) select it.',
      },
    },
  },
};

/**
 * Pattern 2 — remote/async source. No `filter` prop: `onValueChange` hits the
 * (simulated) server, and whatever comes back is passed as `items` verbatim.
 */
function AsyncExample() {
  const [items, setItems] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Employee | null>(null);
  const pendingRequest = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );

  // Simulated server-side search with latency. Each keystroke cancels the
  // in-flight "request" so stale results never land. In a real app, debounce
  // and fetch from your API here (e.g. with AbortController).
  const search = (q: string) => {
    clearTimeout(pendingRequest.current);
    if (!q) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    pendingRequest.current = setTimeout(() => {
      setItems(
        employees.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()))
      );
      setLoading(false);
    }, 400);
  };

  return (
    <div className="max-w-md space-y-3">
      <Autocomplete<Employee>
        items={items}
        getItemKey={(e) => e.id}
        renderItem={(e) => (
          <div className="flex flex-col">
            <span className="font-medium">{e.name}</span>
            <span className="text-muted-foreground text-xs">{e.location}</span>
          </div>
        )}
        onSelect={setSelected}
        onValueChange={search}
        placeholder="Search the server…"
        emptyMessage={loading ? 'Searching…' : 'No employees found.'}
        aria-label="Search employees (server-side)"
      />
      {selected && (
        <p className="text-muted-foreground text-sm">
          Selected: <span className="text-foreground">{selected.name}</span>
        </p>
      )}
    </div>
  );
}

export const AsyncSource: Story = {
  render: () => <AsyncExample />,
  parameters: {
    docs: {
      description: {
        story:
          'Pattern 2 — **remote/async source**. Omit `filter`; use `onValueChange` to query your API (debounce it in a real app) and re-render with the results as `items`. A loading state can be surfaced through `emptyMessage` while the request is in flight.',
      },
    },
  },
};

interface WikiArticle {
  title: string;
  description: string;
  url: string;
}

/**
 * Pattern 2 against a real third-party API: Wikipedia's opensearch endpoint
 * (CORS-enabled via `origin=*`). Debounced 250ms; each keystroke aborts the
 * previous request, and responses are ignored unless they belong to the
 * current request.
 */
function LiveWikipediaExample() {
  const [items, setItems] = useState<WikiArticle[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<WikiArticle | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  const abortRef = useRef<AbortController | undefined>(undefined);

  // Cleanup on unmount: cancel the pending debounce and in-flight request.
  useEffect(() => {
    return () => {
      clearTimeout(debounceTimer.current);
      abortRef.current?.abort();
    };
  }, []);

  const search = (q: string) => {
    clearTimeout(debounceTimer.current);
    abortRef.current?.abort();
    if (!q) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceTimer.current = setTimeout(async () => {
      const ac = new AbortController();
      abortRef.current = ac;
      try {
        const res = await fetch(
          `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=8&format=json&origin=*`,
          { signal: ac.signal }
        );
        if (!res.ok) throw new Error(`Wikipedia responded ${res.status}`);
        const [, titles, descriptions, urls] = (await res.json()) as [
          string,
          string[],
          string[],
          string[],
        ];
        // Ignore stale responses: only the latest request may update state.
        if (abortRef.current !== ac) return;
        setItems(
          titles.map((title, i) => ({
            title,
            description: descriptions[i],
            url: urls[i],
          }))
        );
        setLoading(false);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        if (abortRef.current !== ac) return;
        setItems([]);
        setLoading(false);
      }
    }, 250);
  };

  return (
    <div className="max-w-md space-y-3">
      <Autocomplete<WikiArticle>
        items={items}
        getItemKey={(a) => a.url}
        renderItem={(a) => (
          <div className="flex flex-col">
            <span className="font-medium">{a.title}</span>
            {a.description && (
              <span className="text-muted-foreground line-clamp-1 text-xs">
                {a.description}
              </span>
            )}
          </div>
        )}
        onSelect={setSelected}
        onValueChange={search}
        clearOnSelect={false}
        placeholder="Search Wikipedia articles…"
        emptyMessage={loading ? 'Searching Wikipedia…' : 'No articles found.'}
        aria-label="Search Wikipedia articles"
      />
      {selected && (
        <p className="text-muted-foreground text-sm">
          Selected:{' '}
          <a
            href={selected.url}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline"
          >
            {selected.title}
          </a>
        </p>
      )}
    </div>
  );
}

export const LiveWikipedia: Story = {
  render: () => <LiveWikipediaExample />,
  parameters: {
    docs: {
      description: {
        story:
          "Pattern 2 against a **real third-party API** — Wikipedia's [opensearch endpoint](https://www.mediawiki.org/wiki/API:Opensearch) (CORS-enabled via `origin=*`). Shows the full production recipe: **debounce** (250 ms) + **AbortController** so stale responses never land, loading state through `emptyMessage`. Requires internet access.",
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Live Data Explorer — a configurable remote-source harness. Mirrors the
// `autocomplete` field type in mieweb/eSheet (see mieweb/eSheet#162): the same
// knobs (data source URL, results path, label/value keys, capture attributes)
// are exposed here as Storybook controls so any JSON API can be tried live.
// ---------------------------------------------------------------------------

interface ExplorerItem {
  label: string;
  value: string;
  raw?: Record<string, unknown>;
}

/** Walk a dot-path (e.g. `suggestionGroup.suggestionList.suggestion`) into an enveloped response. */
function resolveResultsPath(data: unknown, path: string): unknown {
  if (!path) return data;
  return path
    .split('.')
    .reduce<unknown>(
      (acc, key) =>
        acc && typeof acc === 'object'
          ? (acc as Record<string, unknown>)[key]
          : undefined,
      data
    );
}

/**
 * Normalize the three common response shapes into `ExplorerItem`s:
 * OpenSearch arrays (`[term, titles[], …]`), bare string arrays, and object
 * arrays (using `labelKey`/`valueKey`, keeping the raw object for capture).
 */
function parseExplorerItems(
  data: unknown,
  labelKey: string,
  valueKey: string
): ExplorerItem[] {
  if (
    Array.isArray(data) &&
    typeof data[0] === 'string' &&
    Array.isArray(data[1])
  ) {
    // OpenSearch envelope: [query, titles[], descriptions[], urls[]]
    return (data[1] as unknown[])
      .filter((t): t is string => typeof t === 'string')
      .map((t) => ({ label: t, value: t }));
  }
  if (!Array.isArray(data)) return [];
  return data.flatMap((entry): ExplorerItem[] => {
    if (typeof entry === 'string') return [{ label: entry, value: entry }];
    if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const label = obj[labelKey || 'label'];
      if (label == null) return [];
      const value = obj[valueKey || labelKey || 'label'] ?? label;
      return [{ label: String(label), value: String(value), raw: obj }];
    }
    return [];
  });
}

/** Copy the requested comma-separated keys from the selected raw object. */
function captureAttributesFrom(
  raw: Record<string, unknown> | undefined,
  captureAttributes: string
): Record<string, string> {
  const captured: Record<string, string> = {};
  if (!raw) return captured;
  for (const key of captureAttributes
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)) {
    const value = raw[key];
    if (value != null) captured[key] = String(value);
  }
  return captured;
}

interface ExplorerArgs {
  dataSourceUrl: string;
  resultsPath: string;
  labelKey: string;
  valueKey: string;
  captureAttributes: string;
  minQueryLength: number;
}

interface ExplorerPreset {
  name: string;
  hint: string;
  args: Omit<ExplorerArgs, 'minQueryLength'>;
}

/**
 * Public, CORS-open, key-free APIs verified against this parser (and against
 * the matching eSheet field — see mieweb/eSheet#162). Single source of truth
 * for both the on-canvas preset table and the docs table below.
 */
const EXPLORER_PRESETS: ExplorerPreset[] = [
  {
    name: 'Wikipedia REST',
    hint: 'Envelope + captured attributes. Try “toledo”.',
    args: {
      dataSourceUrl:
        'https://en.wikipedia.org/w/rest.php/v1/search/title?q={query}&limit=8',
      resultsPath: 'pages',
      labelKey: 'title',
      valueKey: 'key',
      captureAttributes: 'id, description',
    },
  },
  {
    name: 'Wikipedia OpenSearch',
    hint: 'OpenSearch array format, no keys needed. Try “hypertension”.',
    args: {
      dataSourceUrl:
        'https://en.wikipedia.org/w/api.php?action=opensearch&search={query}&limit=8&format=json&origin=*',
      resultsPath: '',
      labelKey: '',
      valueKey: '',
      captureAttributes: '',
    },
  },
  {
    name: 'RxNorm (NIH)',
    hint: 'Deep results path into a string array. Try “metformi”.',
    args: {
      dataSourceUrl:
        'https://rxnav.nlm.nih.gov/REST/spellingsuggestions.json?name={query}',
      resultsPath: 'suggestionGroup.suggestionList.suggestion',
      labelKey: '',
      valueKey: '',
      captureAttributes: '',
    },
  },
  {
    name: 'Datamuse',
    hint: 'Bare object array. Try “hyperten”.',
    args: {
      dataSourceUrl: 'https://api.datamuse.com/sug?s={query}',
      resultsPath: '',
      labelKey: 'word',
      valueKey: '',
      captureAttributes: '',
    },
  },
  {
    name: 'OpenLibrary',
    hint: 'Envelope + captured attributes (incl. arrays). Try “dune”.',
    args: {
      dataSourceUrl: 'https://openlibrary.org/search.json?q={query}&limit=8',
      resultsPath: 'docs',
      labelKey: 'title',
      valueKey: 'key',
      captureAttributes: 'first_publish_year, author_name',
    },
  },
];

const mdCell = (value: string) => (value ? `\`${value}\`` : '—');

const presetTableMarkdown = [
  '| Source | Data source URL | Results path | Label key | Value key | Capture attributes |',
  '| --- | --- | --- | --- | --- | --- |',
  ...EXPLORER_PRESETS.map(
    ({ name, args }) =>
      `| ${name} | ${mdCell(args.dataSourceUrl)} | ${mdCell(args.resultsPath)} | ${mdCell(args.labelKey)} | ${mdCell(args.valueKey)} | ${mdCell(args.captureAttributes)} |`
  ),
].join('\n');

function LiveExplorerExample({
  dataSourceUrl,
  resultsPath,
  labelKey,
  valueKey,
  captureAttributes,
  minQueryLength,
}: ExplorerArgs) {
  const [items, setItems] = useState<ExplorerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ExplorerItem | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  const abortRef = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    return () => {
      clearTimeout(debounceTimer.current);
      abortRef.current?.abort();
    };
  }, []);

  const search = (q: string) => {
    clearTimeout(debounceTimer.current);
    abortRef.current?.abort();
    setError(null);
    if (!dataSourceUrl.includes('{query}')) {
      // Misconfiguration, not an empty result: say so in the popover.
      setItems([]);
      setLoading(false);
      setError('Data source URL must contain a {query} token.');
      return;
    }
    if (q.length < minQueryLength) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceTimer.current = setTimeout(async () => {
      const ac = new AbortController();
      abortRef.current = ac;
      try {
        const res = await fetch(
          dataSourceUrl.replace('{query}', encodeURIComponent(q)),
          { signal: ac.signal }
        );
        if (!res.ok) throw new Error(`Server responded ${res.status}`);
        const data: unknown = await res.json();
        // Ignore stale responses: only the latest request may update state.
        if (abortRef.current !== ac) return;
        setItems(
          parseExplorerItems(
            resolveResultsPath(data, resultsPath.trim()),
            labelKey.trim(),
            valueKey.trim()
          )
        );
        setLoading(false);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        if (abortRef.current !== ac) return;
        setItems([]);
        setError(`Request failed: ${(err as Error).message}`);
        setLoading(false);
      }
    }, 250);
  };

  const captured = captureAttributesFrom(selected?.raw, captureAttributes);

  return (
    <div className="max-w-md space-y-3">
      <Autocomplete<ExplorerItem>
        items={items}
        getItemKey={(item) => `${item.value}::${item.label}`}
        renderItem={(item) => (
          <div className="flex flex-col">
            <span className="font-medium">{item.label}</span>
            {item.value !== item.label && (
              <span className="text-muted-foreground line-clamp-1 text-xs">
                {item.value}
              </span>
            )}
          </div>
        )}
        onSelect={setSelected}
        onValueChange={search}
        clearOnSelect={false}
        minQueryLength={minQueryLength}
        placeholder="Start typing to search…"
        emptyMessage={error ?? (loading ? 'Searching…' : 'No results.')}
        aria-label="Live data explorer search"
      />
      {selected && (
        <div className="text-muted-foreground space-y-1 text-sm">
          <p>
            Selected: <span className="text-foreground">{selected.label}</span>{' '}
            <span className="text-xs">(value: {selected.value})</span>
          </p>
          {Object.keys(captured).length > 0 && (
            <pre className="bg-muted overflow-auto rounded-lg p-2 text-xs">
              {JSON.stringify({ attributes: captured }, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

export const LiveDataExplorer: StoryObj<ExplorerArgs> = {
  args: {
    ...EXPLORER_PRESETS[0].args,
    minQueryLength: 2,
  },
  argTypes: {
    dataSourceUrl: {
      control: 'text',
      description:
        'Remote endpoint; `{query}` is replaced with the typed text.',
    },
    resultsPath: {
      control: 'text',
      description:
        'Dot-path to the array inside an enveloped response. Empty when the response is the array itself.',
    },
    labelKey: {
      control: 'text',
      description: 'For object responses: key shown to the user.',
    },
    valueKey: {
      control: 'text',
      description:
        'For object responses: key stored as the value. Defaults to the label key.',
    },
    captureAttributes: {
      control: 'text',
      description:
        'Comma-separated keys copied from the selected object into the result.',
    },
    minQueryLength: {
      control: { type: 'number', min: 0, max: 10 },
      description: 'Minimum characters before fetching.',
    },
  },
  render: function LiveDataExplorerStory(args) {
    const [, updateArgs] = useArgs<ExplorerArgs>();
    const isActive = (preset: ExplorerPreset) =>
      preset.args.dataSourceUrl === args.dataSourceUrl;
    // Remount the example when the source config changes so stale
    // items/selection from the previous API never linger.
    const configKey = `${args.dataSourceUrl}|${args.resultsPath}|${args.labelKey}|${args.valueKey}|${args.captureAttributes}`;
    return (
      <div className="space-y-6">
        <LiveExplorerExample key={configKey} {...args} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="text-muted-foreground mb-2 text-left text-sm">
              Verified public data sources — load one, then type to search.
              Every column maps to a control in the Controls panel.
            </caption>
            <thead>
              <tr className="border-border text-muted-foreground border-b">
                <th scope="col" className="py-1.5 pr-3 font-semibold">
                  Source
                </th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">
                  Data source URL
                </th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">
                  Results path
                </th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">
                  Label key
                </th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">
                  Value key
                </th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">
                  Capture attributes
                </th>
                <th scope="col" className="py-1.5">
                  <span className="sr-only">Load preset</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {EXPLORER_PRESETS.map((preset) => (
                <tr
                  key={preset.name}
                  className="border-border/50 border-b align-top"
                >
                  <th
                    scope="row"
                    className="py-2 pr-3 font-medium whitespace-nowrap"
                  >
                    {preset.name}
                    <span className="text-muted-foreground block max-w-[12rem] text-[11px] font-normal whitespace-normal">
                      {preset.hint}
                    </span>
                  </th>
                  <td className="text-muted-foreground max-w-[18rem] py-2 pr-3 font-mono break-all">
                    {preset.args.dataSourceUrl}
                  </td>
                  <td className="text-muted-foreground py-2 pr-3 font-mono break-all">
                    {preset.args.resultsPath || '—'}
                  </td>
                  <td className="text-muted-foreground py-2 pr-3 font-mono">
                    {preset.args.labelKey || '—'}
                  </td>
                  <td className="text-muted-foreground py-2 pr-3 font-mono">
                    {preset.args.valueKey || '—'}
                  </td>
                  <td className="text-muted-foreground py-2 pr-3 font-mono break-all">
                    {preset.args.captureAttributes || '—'}
                  </td>
                  <td className="py-2">
                    <Button
                      size="sm"
                      variant={isActive(preset) ? 'primary' : 'outline'}
                      onClick={() => updateArgs({ ...preset.args })}
                      aria-label={`Load ${preset.name} preset`}
                    >
                      {isActive(preset) ? 'Loaded' : 'Load'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  },
  parameters: {
    controls: {
      include: [
        'dataSourceUrl',
        'resultsPath',
        'labelKey',
        'valueKey',
        'captureAttributes',
        'minQueryLength',
      ],
    },
    docs: {
      description: {
        story: `
A **configurable remote-source harness** — point it at any CORS-enabled JSON API from the
Controls panel, no code changes. It mirrors the \`autocomplete\` field type in
[mieweb/eSheet](https://github.com/mieweb/eSheet/pull/162) and handles the same response
shapes: OpenSearch arrays, bare string arrays, and object arrays (with envelope unwrap via
**results path** and per-selection **capture attributes**).

Verified presets — use the **Load** buttons on the story canvas, or paste into the controls:

${presetTableMarkdown}

All presets are CORS-open and need no API key. Requires internet access.
        `,
      },
    },
  },
};
