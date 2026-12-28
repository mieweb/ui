'use client';

/**
 * CodeLookup — offline medical-code autocomplete combobox.
 *
 * Full pipeline & design docs:
 *   https://github.com/mieweb/ui/blob/main/src/components/CodeLookup/README.md
 *   (local: ./README.md)
 */

import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils/cn';
import { useMessages } from '../../utils/messages';
import { useAnchoredPosition } from '../../hooks/useAnchoredPosition';
import { isRtl } from '../../hooks/useDirection';
import { Card, CardContent } from '../Card/Card';
import {
  SearchIcon,
  LoaderIcon,
  AlertCircleIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  StarIcon,
} from '../Icons';
import type { CodifyResult } from './engine';
import { codeQueryKey, familyKey, familyTerm } from './engine';
import { useCodeLookupConfig, type CodingPurpose } from './context';
import {
  recordUse,
  scheduleFlush,
  syncFromServer,
  getTopCodes,
  matchMemory,
  setMemoryStorage,
  type MemoryEntry,
} from './memoryStore';

// =============================================================================
// Types
// =============================================================================

export type CodifyDomain =
  | 'condition'
  | 'med'
  | 'lab'
  | 'procedure'
  | 'vaccine'
  | 'occupational'
  | 'quality';

/** One choice in the user-facing coding-system filter (`codetypeOptions`). */
export interface CodetypeOption {
  /** User-visible label (externalize/translate in the consumer), e.g. 'ICD-10' */
  label: string;
  /** Coding systems this option restricts to (e.g. ['ICD10']); omit for "all" */
  codetypes?: string[];
}

/**
 * Per-instance tuning for the "Frequently used" memory picklist: focusing the
 * empty search box lists the user's most-picked codes for this context.
 *
 * Memory turns on by itself once the provider supplies a signed-in
 * `memory.userId` — pass this only to override the bucket or the limits, or
 * `memory={false}` to opt one box out.
 */
export interface CodeLookupMemoryConfig {
  /**
   * Usage context the counts are scoped to (e.g. 'med-orders'). Defaults to
   * this box's `domains`, so a med picker and a problem picker never share a
   * picklist.
   */
  context?: string;
  /** User id for scoping; falls back to the provider default. No id, no memory. */
  userId?: string;
  /** Count-sync endpoint (GET sync + POST deltas); provider default fallback. */
  serverUrl?: string;
  /** Max entries in the picklist (default 8). */
  limit?: number;
}

export interface CodeLookupProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'className' | 'onSelect'
> {
  /** Base URL where per-locale index directories are served */
  indexUrl: string;
  /** Optional host-built module worker implementing the Codify protocol. */
  createWorker?: () => Worker;
  /** Optional release-specific base URL for the English WHO condition catalog. */
  whoIndexUrl?: string;
  /** Override diagnoses only. Omit to retain the standard catalog and filters. */
  codingPurpose?: CodingPurpose;
  /**
   * Locale of the shard set to load: shards are fetched from
   * `{indexUrl}/{locale}/manifest.json`. Non-en locales may be sample
   * subsets (see README). Default: 'en'.
   */
  locale?: string;
  /** Domains to load & search (default: all in the manifest) */
  domains?: CodifyDomain[];
  /**
   * Override the program-metadata sidecar URL (defaults to
   * `{indexUrl}/{locale}/programs.json`). Lets a deployment serve
   * employer-specific protocols — required orders, periodicity — without
   * rebuilding shards. See mieweb/codify programs.json for the format.
   */
  programsUrl?: string;
  /**
   * Restrict searches to these domains at query time without reloading
   * shards (e.g. an order-type filter). Default: all loaded domains.
   */
  searchDomains?: CodifyDomain[];
  /**
   * Rank matches from these domains ahead of the rest (still searched
   * together). E.g. `['condition', 'occupational']` so an "add (auto)" box
   * surfaces concerns before the many med/lab matches.
   */
  preferDomains?: CodifyDomain[];
  /**
   * Boost these coding systems within their domain — e.g. `['ICD10']` so
   * billing codes outrank SNOMED synonyms in an assessment context.
   */
  preferCodetypes?: string[];
  /**
   * Conditions: only billable (leaf) ICD-10 codes — category roots (E11)
   * and SNOMED entries are dropped. Other domains are unaffected.
   */
  billableOnly?: boolean;
  /**
   * Restrict results to these coding systems at query time (e.g. ['ICD10']
   * for an ICD-10-only picker; ['ICD11'] once the shards carry ICD-11 rows).
   * Applies to the drill-down too. Ignored while `codetypeOptions` is
   * rendered — the user's pick wins.
   */
  searchCodetypes?: string[];
  /**
   * Let the user pick the coding-system filter: renders a segmented control
   * above the search box. The first option is selected initially — give it
   * no `codetypes` for "all systems". E.g.
   * `[{ label: 'All' }, { label: 'ICD-10', codetypes: ['ICD10'] }]`.
   */
  codetypeOptions?: CodetypeOption[];
  /** Called when a result is picked */
  onSelect?: (result: CodifyResult) => void;
  /**
   * Seed the search box with this query on mount. By default the search
   * runs as soon as the index is ready and the results open — lets an
   * editor opened on an uncoded entry immediately offer the closest coded
   * matches. Only read once (remount — e.g. via key — to reseed).
   */
  initialQuery?: string;
  /**
   * Whether the seeded `initialQuery` searches on mount (default true).
   * Pass false to just prefill the box — e.g. an already-coded entry whose
   * name should be visible without the results dropdown popping open.
   */
  initialSearch?: boolean;
  /**
   * Allow free-text entry: called when the user presses Enter without a
   * highlighted result, or clicks the "use as free text" footer row.
   */
  onFreeText?: (text: string) => void;
  /** Max results to show */
  limit?: number;
  placeholder?: string;
  /**
   * Render just the search input + dropdown (no card, no status line) for
   * embedding in forms. Loading/error state shows in the placeholder.
   */
  bare?: boolean;
  /**
   * Clear the input after a selection so the next entry can be typed
   * immediately (defaults to true in bare mode, false otherwise).
   */
  clearOnSelect?: boolean;
  /**
   * Tune the "Frequently used" picklist — it is already on wherever the
   * provider names a signed-in `memory.userId`. Pass `false` to opt this box
   * out.
   */
  memory?: false | CodeLookupMemoryConfig;
  /** Additional CSS classes */
  className?: string;
  /** Test ID for testing */
  'data-testid'?: string;
}

type Status =
  | { state: 'loading'; pct: number }
  | {
      state: 'ready';
      docCount: number;
      domains: string[];
      whoUnavailable?: boolean;
      unavailableDomains?: (CodifyDomain | 'standard')[];
    }
  | { state: 'error'; message: string };

/** Inverse of the domains-array → key encoding ('' = explicitly none). */
function keyToDomains(key: string | null): string[] | undefined {
  return key === null ? undefined : key === '' ? [] : key.split(',');
}

const DOMAIN_NAMES: Record<CodifyDomain | 'standard', string> = {
  condition: 'diagnoses',
  med: 'medications',
  lab: 'lab tests',
  procedure: 'procedures',
  vaccine: 'vaccines',
  occupational: 'occupational programs',
  quality: 'quality measures',
  standard: 'the standard code catalog',
};

const DOMAIN_TEXT: Record<string, string> = {
  condition: 'text-primary-600 dark:text-primary-400',
  med: 'text-emerald-700 dark:text-emerald-400',
  lab: 'text-amber-700 dark:text-amber-400',
  procedure: 'text-violet-700 dark:text-violet-400',
  vaccine: 'text-muted-foreground',
  occupational: 'text-sky-700 dark:text-sky-400',
  quality: 'text-rose-700 dark:text-rose-400',
};

/** What the drill-down (→) shows, per domain. */
const DETAIL_NOUN: Record<string, string> = {
  med: 'forms & strengths',
  condition: 'specific codes',
  lab: 'related tests',
  procedure: 'related codes',
  vaccine: 'related codes',
  occupational: 'required orders',
  quality: 'measure orders',
};

/** Domains whose drill-down resolves a curated program order set. */
const PROGRAM_DOMAINS = new Set(['occupational', 'quality']);

/** A remembered entry as a result row (`score` carries the pick count). */
function toMemoryResult(e: MemoryEntry): CodifyResult {
  return {
    fullid: e.fullid,
    label: e.label,
    codetype: e.codetype,
    fullcode: e.fullcode,
    domain: e.domain,
    score: e.count,
    viaAlias: false,
    viaMemory: true,
  };
}

// =============================================================================
// CodeLookup
// =============================================================================

/**
 * Offline medical-code autocomplete (proof of concept). Loads pre-built
 * MedicalCodify index shards in a Web Worker and searches them locally:
 * every typed token is a word prefix ("con hea fa" → Congestive heart
 * failure), curated aliases are indexed on the documents (CHF, Lasix ↔
 * furosemide, A1C ↔ HbA1c), and single-token typos fall back to an
 * edit-distance-1 dictionary scan.
 */
export const CodeLookup = React.forwardRef<HTMLDivElement, CodeLookupProps>(
  (
    {
      indexUrl,
      createWorker,
      whoIndexUrl,
      codingPurpose,
      locale = 'en',
      domains,
      searchDomains,
      preferDomains,
      preferCodetypes,
      billableOnly: legacyBillableOnly = false,
      searchCodetypes,
      codetypeOptions,
      programsUrl,
      onSelect,
      onFreeText,
      initialQuery,
      initialSearch = true,
      limit = 15,
      placeholder = 'Search conditions, meds, labs… (try "con hea fa", "chf", "lasix")',
      bare = false,
      clearOnSelect,
      memory,
      className,
      'data-testid': dataTestId,
      ...props
    },
    ref
  ) => {
    const m = useMessages();
    const billableOnly = codingPurpose
      ? codingPurpose === 'billing'
      : legacyBillableOnly;
    const whoBaseUrl =
      codingPurpose === 'clinical'
        ? whoIndexUrl
          ? `${whoIndexUrl.replace(/\/+$/, '')}/en`
          : ''
        : undefined;
    const [retry, setRetry] = React.useState(0);
    const [status, setStatus] = React.useState<Status>({
      state: 'loading',
      pct: 0,
    });
    const [query, setQuery] = React.useState(initialQuery ?? '');
    const [results, setResults] = React.useState<CodifyResult[]>([]);
    const [tookMs, setTookMs] = React.useState<number | null>(null);
    const [activeIndex, setActiveIndex] = React.useState(-1);
    const [open, setOpen] = React.useState(false);
    /** Drill-down into a medication's forms & strengths (→ on a med row) */
    const [drill, setDrill] = React.useState<{
      parent: CodifyResult;
      results: CodifyResult[] | null; // null = loading
    } | null>(null);
    const workerRef = React.useRef<Worker | null>(null);
    const searchIdRef = React.useRef(0);
    const drillIdRef = React.useRef(0);
    const memoryIdRef = React.useRef(0);
    /** Parent of the in-flight drill-down search (for family filtering) */
    const drillParentRef = React.useRef<CodifyResult | null>(null);
    /** billableOnly for the stable openDrill callback */
    const billableOnlyRef = React.useRef(billableOnly);
    billableOnlyRef.current = billableOnly;
    /** Set when a pick writes the query — suppresses the follow-up auto-search.
     * Starts set when a seeded initialQuery should not search on mount. */
    const skipSearchRef = React.useRef(Boolean(initialQuery) && !initialSearch);
    // Per-instance element ids so multiple CodeLookups on a page don't break
    // aria-controls / aria-activedescendant relationships.
    const baseId = React.useId();
    const resultsId = `${baseId}-results`;
    const optionId = (i: number) => `${baseId}-option-${i}`;

    // domain keys keep effects stable without array identity; null means the
    // prop wasn't provided (search/load everything) — distinct from an
    // explicitly empty array, which means "none"
    const domainsKey = domains ? domains.join(',') : null;
    const searchDomainsKey = searchDomains ? searchDomains.join(',') : null;
    const preferDomainsKey = preferDomains ? preferDomains.join(',') : null;
    const preferCodetypesKey = preferCodetypes
      ? preferCodetypes.join(',')
      : null;
    // coding-system filter: the user's segmented-control pick (when
    // codetypeOptions is rendered) overrides the searchCodetypes prop. Guard
    // against an empty options array (falls back to searchCodetypes) and an
    // index left past the end when the options shrink.
    const [codetypeIdx, setCodetypeIdx] = React.useState(0);
    const hasCodetypeOptions = (codetypeOptions?.length ?? 0) > 0;
    const activeCodetypeIdx = hasCodetypeOptions
      ? Math.min(codetypeIdx, codetypeOptions!.length - 1)
      : 0;
    const activeCodetypes = hasCodetypeOptions
      ? codetypeOptions![activeCodetypeIdx]?.codetypes
      : searchCodetypes;
    // empty array = "no filter" (matches the engine); avoids codetypesKey ''
    // decoding to [] and unexpectedly filtering out every result
    const codetypesKey = activeCodetypes?.length
      ? activeCodetypes.join(',')
      : null;
    /** active codetypes for the stable openDrill callback */
    const codetypesRef = React.useRef(activeCodetypes);
    codetypesRef.current = activeCodetypes;

    // ---- memory picklist ("Frequently used" on empty-query focus) ----
    const providerConfig = useCodeLookupConfig();
    const providerMemory =
      providerConfig?.memory === false ? null : providerConfig?.memory;
    // On by default: a provider that names a signed-in user gets the picklist
    // everywhere. `memory={false}` opts out — on the provider for a public
    // kiosk, on the instance for one box.
    const memOff = providerConfig?.memory === false || memory === false;
    const memCfg = memory === false ? null : memory;
    const memUserId = memOff
      ? null
      : (memCfg?.userId ?? providerMemory?.userId ?? null);
    const baseContext = memOff
      ? null
      : (memCfg?.context ?? providerMemory?.context ?? domainsKey ?? 'all');
    const memContext =
      codingPurpose && baseContext
        ? `${baseContext}:${codingPurpose}`
        : baseContext;
    const memServerUrl = memOff
      ? undefined
      : (memCfg?.serverUrl ?? providerMemory?.serverUrl);
    const memLimit = memCfg?.limit || 8;
    const memStorage = providerMemory?.storage ?? 'session';
    const [memoryEntries, setMemoryEntries] = React.useState<CodifyResult[]>(
      []
    );
    const [memoryRevision, setMemoryRevision] = React.useState(0);
    const loadedDomains = status.state === 'ready' ? status.domains : undefined;
    const memoryResults = React.useMemo(() => {
      const allowedDomains = keyToDomains(searchDomainsKey);
      const allowedSystems = keyToDomains(codetypesKey);
      return memoryEntries.filter(
        (r) =>
          loadedDomains?.includes(r.domain) &&
          (!allowedDomains || allowedDomains.includes(r.domain)) &&
          (!allowedSystems || allowedSystems.includes(r.codetype))
      );
    }, [memoryEntries, loadedDomains, searchDomainsKey, codetypesKey]);
    /** Mirror for effects that must not re-run when entries refresh. */
    const memoryCountRef = React.useRef(0);
    memoryCountRef.current = memoryResults.length;

    // Declared first so the store knows the device's trust level before the
    // effect below reads or writes anything.
    React.useLayoutEffect(() => {
      setMemoryStorage(memStorage);
    }, [memStorage]);

    React.useLayoutEffect(() => {
      const id = ++memoryIdRef.current;
      setMemoryEntries([]);
      if (!memUserId || !memContext || status.state !== 'ready') return;
      let cancelled = false;
      const scope = { userId: memUserId, context: memContext };
      void (async () => {
        if (memServerUrl) await syncFromServer(scope, memServerUrl);
        const top = await getTopCodes(scope, memLimit);
        if (cancelled || !top.length) return;
        const entries = top.map(toMemoryResult);
        if (codingPurpose || billableOnly) {
          workerRef.current?.postMessage({
            type: 'memory',
            id,
            entries,
            billableOnly,
          });
        } else {
          setMemoryEntries(entries);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [
      memUserId,
      memContext,
      memServerUrl,
      memLimit,
      memStorage,
      memoryRevision,
      status.state,
      codingPurpose,
      billableOnly,
    ]);

    React.useLayoutEffect(() => {
      // A new worker starts from scratch — reset all search state so a stale
      // "ready" status (from the previous worker) can't trigger searches
      // against the still-loading index or show leftover results.
      setStatus({ state: 'loading', pct: 0 });
      setResults([]);
      setTookMs(null);
      setActiveIndex(-1);
      setOpen(false);
      setDrill(null);
      setMemoryEntries([]);
      drillParentRef.current = null;
      ++searchIdRef.current;
      --drillIdRef.current;
      const worker = createWorker
        ? createWorker()
        : new Worker(new URL('./codify.worker.ts', import.meta.url), {
            type: 'module',
          });
      workerRef.current = worker;
      worker.onmessage = (e: MessageEvent) => {
        if (workerRef.current !== worker) return;
        const msg = e.data;
        if (msg.type === 'progress') {
          setStatus({
            state: 'loading',
            pct: Math.round((msg.loadedBytes / msg.totalBytes) * 100),
          });
        } else if (msg.type === 'ready') {
          setStatus({
            state: 'ready',
            docCount: msg.docCount,
            domains: msg.domains,
            whoUnavailable: msg.whoUnavailable,
            unavailableDomains: msg.unavailableDomains,
          });
        } else if (msg.type === 'memory') {
          if (msg.id === memoryIdRef.current) setMemoryEntries(msg.results);
        } else if (msg.type === 'error') {
          setStatus({ state: 'error', message: msg.message });
        } else if (msg.type === 'results') {
          if (msg.id === searchIdRef.current) {
            setResults(msg.results);
            setTookMs(msg.tookMs);
            setActiveIndex(-1);
            setOpen(true);
          } else if (msg.id === drillIdRef.current) {
            // family members: the parent's forms & strengths / specific
            // codes / test variants, excluding the parent row itself.
            // Occupational drills resolve a curated order set instead — the
            // results already are the members, in curated order.
            const parent = drillParentRef.current;
            let members: CodifyResult[];
            if (parent && PROGRAM_DOMAINS.has(parent.domain)) {
              members = msg.results as CodifyResult[];
            } else {
              const pKey = parent
                ? familyKey(parent.domain, parent.label, parent.fullcode)
                : '';
              members = (msg.results as CodifyResult[])
                .filter(
                  (r) =>
                    parent !== null &&
                    r.domain === parent.domain &&
                    r.fullid !== parent.fullid &&
                    familyKey(r.domain, r.label, r.fullcode) === pKey
                )
                .sort((a, b) => a.label.localeCompare(b.label));
            }
            setDrill((prev) => (prev ? { ...prev, results: members } : prev));
            setActiveIndex(members.length > 0 ? 0 : -1);
          }
        }
      };
      worker.postMessage({
        type: 'load',
        baseUrl: `${indexUrl.replace(/\/+$/, '')}/${locale}`,
        domains: keyToDomains(domainsKey),
        programsUrl,
        whoBaseUrl,
      });
      return () => {
        workerRef.current = null;
        worker.terminate();
      };
    }, [
      createWorker,
      indexUrl,
      locale,
      domainsKey,
      programsUrl,
      whoBaseUrl,
      retry,
    ]);

    // debounced search-as-you-type
    React.useLayoutEffect(() => {
      // Invalidate in-flight searches and drills immediately, before debounce.
      const id = ++searchIdRef.current;
      --drillIdRef.current;
      drillParentRef.current = null;
      setActiveIndex(-1);
      setDrill(null);
      setResults([]);
      if (status.state !== 'ready') return;
      if (skipSearchRef.current) {
        skipSearchRef.current = false;
        return;
      }
      const q = query.trim();
      if (!q) {
        setTookMs(null);
        // With memory entries the empty-query dropdown shows the "Frequently
        // used" picklist instead of closing (open stays as-is: focus opens it).
        if (memoryCountRef.current === 0) setOpen(false);
        return;
      }
      const t = setTimeout(() => {
        workerRef.current?.postMessage({
          type: 'search',
          id,
          query: q,
          limit,
          domains: keyToDomains(searchDomainsKey),
          prefer: keyToDomains(preferDomainsKey),
          boostCodetypes: keyToDomains(preferCodetypesKey),
          codetypes: keyToDomains(codetypesKey),
          billableOnly,
          // one row per med family; variants live in the → drill-down
          collapse: true,
        });
      }, 40);
      return () => clearTimeout(t);
    }, [
      query,
      status.state,
      limit,
      searchDomainsKey,
      preferDomainsKey,
      preferCodetypesKey,
      codetypesKey,
      billableOnly,
      codingPurpose,
    ]);

    /** A row that can be drilled into (→) to list its family members */
    const isDrillable = (r: CodifyResult) =>
      r.codetype !== 'ICD10WHO' && r.domain in DETAIL_NOUN;

    const openDrill = React.useCallback((parent: CodifyResult) => {
      drillParentRef.current = parent;
      setDrill({ parent, results: null });
      const id = --drillIdRef.current; // negative ids: never collide with searches
      if (PROGRAM_DOMAINS.has(parent.domain)) {
        // Programs (occupational surveillance, quality measures) drill into
        // their curated order set (the orders that satisfy the requirement),
        // resolved from whichever shards are loaded — load lab/procedure/
        // vaccine alongside.
        workerRef.current?.postMessage({
          type: 'orders',
          id,
          key: `${parent.codetype}|${parent.fullcode}`,
        });
        return;
      }
      // Search the family term uncollapsed and filter to the parent's family.
      // Aliases make Lasix → furosemide forms work because the parent row
      // already carries the canonical label. (Planned: condition drill-down
      // will also surface suggested orders for the condition via order-sets.)
      workerRef.current?.postMessage({
        type: 'search',
        id,
        query: familyTerm(parent.domain, parent.label) || parent.label,
        limit: 300,
        domains: [parent.domain],
        codetypes: codetypesRef.current,
        billableOnly: billableOnlyRef.current,
      });
    }, []);

    const closeDrill = () => {
      --drillIdRef.current;
      drillParentRef.current = null;
      setDrill(null);
      setActiveIndex(-1);
    };

    const showMemory =
      !drill && query.trim() === '' && memoryResults.length > 0;

    /** While typing, matching remembered codes rank ahead of index hits. */
    const rankedResults = React.useMemo<CodifyResult[]>(() => {
      // Check the query before the worker replies. A label such as "Vitamin
      // B12 deficiency" must never be selectable from memory for code B12.
      if (codingPurpose && codeQueryKey(query)) return results;
      const matches = matchMemory(memoryResults, query.trim());
      if (matches.length === 0) return results;
      const seen = new Set(matches.map((m) => m.fullid));
      return [...matches, ...results.filter((r) => !seen.has(r.fullid))];
    }, [codingPurpose, memoryResults, query, results]);

    const list: CodifyResult[] = drill
      ? (drill.results ?? [])
      : showMemory
        ? memoryResults
        : rankedResults;

    const pick = (r: CodifyResult) => {
      if (memUserId && memContext) {
        const scope = { userId: memUserId, context: memContext };
        void recordUse(scope, r).then(() => {
          if (memServerUrl) scheduleFlush(scope, memServerUrl);
          setMemoryRevision((revision) => revision + 1);
        });
      }
      onSelect?.(r);
      setOpen(false);
      setDrill(null);
      setResults([]);
      setActiveIndex(-1);
      if (clearOnSelect ?? bare) {
        // ready for the next entry
        setQuery('');
      } else {
        skipSearchRef.current = true;
        setQuery(r.label);
      }
    };

    const submitFreeText = () => {
      const text = query.trim();
      if (!text || !onFreeText) return;
      onFreeText(text);
      setOpen(false);
      setDrill(null);
      setResults([]);
      setActiveIndex(-1);
      if (clearOnSelect ?? bare) setQuery('');
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      // Drill-in/out arrows are visual (the drill chevron flips under RTL).
      const rtl = isRtl(e.currentTarget);
      const drillInKey = rtl ? 'ArrowLeft' : 'ArrowRight';
      const drillOutKey = rtl ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setOpen(true);
        setActiveIndex((i) => Math.min(list.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(-1, i - 1));
      } else if (
        e.key === drillInKey &&
        !drill &&
        activeIndex >= 0 &&
        list[activeIndex] &&
        isDrillable(list[activeIndex])
      ) {
        e.preventDefault();
        openDrill(list[activeIndex]);
      } else if (e.key === drillOutKey && drill) {
        e.preventDefault();
        closeDrill();
      } else if (e.key === 'Enter' && activeIndex >= 0 && list[activeIndex]) {
        e.preventDefault();
        pick(list[activeIndex]);
      } else if (e.key === 'Enter' && onFreeText && query.trim()) {
        e.preventDefault();
        submitFreeText();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (drill) closeDrill();
        else if (open) setOpen(false);
        else setQuery('');
      }
    };

    const effectivePlaceholder =
      status.state === 'loading'
        ? `Loading offline index… ${status.pct}%`
        : status.state === 'error'
          ? m('Code index unavailable')
          : placeholder;

    // Single source of truth for dropdown visibility — also drives aria-expanded
    const dropdownOpen =
      open &&
      (Boolean(drill) ||
        list.length > 0 ||
        Boolean(onFreeText && query.trim() !== ''));

    // Portal + fixed positioning so the dropdown escapes overflow-hidden
    // ancestors (Cards, scroll containers, …).
    const { anchorRef, floatingRef, style } = useAnchoredPosition<
      HTMLDivElement,
      HTMLDivElement
    >({ open: dropdownOpen, matchWidth: true });

    // user-facing coding-system filter (e.g. All | ICD-10 | SNOMED)
    const codetypeBtnRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
    const selectCodetype = (i: number) => {
      setCodetypeIdx(i);
      setDrill(null);
    };
    // ARIA radiogroup keyboard model: arrows/Home/End move selection and
    // focus (roving tabIndex); only the checked radio is in the tab order.
    const onCodetypeKeyDown = (
      e: React.KeyboardEvent<HTMLButtonElement>,
      i: number
    ) => {
      const n = codetypeOptions!.length;
      // Roving focus follows the visual order: invert ←/→ under RTL.
      let key = e.key;
      if (isRtl(e.currentTarget)) {
        if (key === 'ArrowRight') key = 'ArrowLeft';
        else if (key === 'ArrowLeft') key = 'ArrowRight';
      }
      let next: number;
      switch (key) {
        case 'ArrowRight':
        case 'ArrowDown':
          next = (i + 1) % n;
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          next = (i - 1 + n) % n;
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = n - 1;
          break;
        default:
          return;
      }
      e.preventDefault();
      selectCodetype(next);
      codetypeBtnRefs.current[next]?.focus();
    };
    const codetypeToggle = hasCodetypeOptions && (
      <div
        role="radiogroup"
        aria-label="Coding system"
        data-slot="code-lookup-codetypes"
        className="flex flex-wrap items-center gap-1"
      >
        {codetypeOptions!.map((opt, i) => (
          <button
            key={i}
            ref={(el) => {
              codetypeBtnRefs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={i === activeCodetypeIdx}
            tabIndex={i === activeCodetypeIdx ? 0 : -1}
            onClick={() => selectCodetype(i)}
            onKeyDown={(e) => onCodetypeKeyDown(e, i)}
            className={cn(
              'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
              'focus:ring-ring focus:ring-2 focus:outline-none',
              i === activeCodetypeIdx
                ? 'border-primary-800 bg-primary-800 dark:border-primary-400 dark:bg-primary-400 dark:text-primary-950 text-white'
                : 'border-border text-muted-foreground hover:text-foreground'
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
    );

    const searchBox = (
      <div data-slot="code-lookup-search" className="relative" ref={anchorRef}>
        <SearchIcon
          size={16}
          className="text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2"
        />
        <input
          type="text"
          role="combobox"
          aria-expanded={dropdownOpen}
          aria-controls={resultsId}
          aria-activedescendant={
            activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          aria-label="Search medical codes"
          value={query}
          onChange={(e) => {
            // User edits always search — clear any pending suppression
            // (unconsumed initialSearch=false seed, or a pick's write-back).
            skipSearchRef.current = false;
            setQuery(e.target.value);
            setDrill(null);
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => list.length > 0 && setOpen(true)}
          onBlur={() => setOpen(false)}
          placeholder={effectivePlaceholder}
          disabled={status.state === 'error'}
          // The shared Input slot: condensed-view.css keys density off it.
          data-slot="input"
          className={cn(
            'border-border bg-background text-foreground placeholder:text-muted-foreground',
            'h-10 w-full rounded-md border ps-9 pe-3 text-sm',
            '[@media(any-pointer:coarse)]:text-[max(16px,0.875rem)]',
            'focus:ring-ring focus:ring-2 focus:outline-none'
          )}
        />
        {/* floating dropdown — portaled so no ancestor can clip it */}
        {dropdownOpen &&
          createPortal(
            <div
              ref={floatingRef}
              style={style}
              role="presentation"
              data-slot="code-lookup-dropdown"
              className={cn(
                'bg-card border-border flex flex-col',
                'overflow-hidden rounded-md border shadow-lg'
              )}
              // keep input focus when clicking inside the dropdown
              onMouseDown={(e) => e.preventDefault()}
            >
              {drill && (
                <div
                  data-slot="code-lookup-drill"
                  className="border-border bg-muted/50 flex shrink-0 items-center gap-1.5 border-b px-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={closeDrill}
                    aria-label="Back to search results"
                    className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs"
                  >
                    <ChevronLeftIcon size={14} className="rtl:-scale-x-100" />
                    Back
                  </button>
                  <span className="text-foreground text-xs font-semibold">
                    {drill.parent.label}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    — {DETAIL_NOUN[drill.parent.domain] ?? 'related codes'}
                    {drill.results === null
                      ? '…'
                      : ` (${drill.results.length})`}
                  </span>
                </div>
              )}

              <ul
                id={resultsId}
                role="listbox"
                aria-label={
                  drill
                    ? `${DETAIL_NOUN[drill.parent.domain] ?? 'related codes'} of ${drill.parent.label}`
                    : showMemory
                      ? 'Frequently used codes'
                      : 'Code search results'
                }
                data-slot="code-lookup-results"
                className="divide-border max-h-80 min-h-0 divide-y overflow-y-auto"
              >
                {showMemory && (
                  <li
                    role="presentation"
                    data-slot="code-lookup-group-header"
                    className="text-muted-foreground bg-muted/50 px-3 py-1 text-[11px] font-semibold tracking-wide uppercase"
                  >
                    Frequently used
                  </li>
                )}
                {list.map((r, i) => (
                  <li
                    key={r.fullid}
                    role="presentation"
                    className="flex items-stretch"
                  >
                    <button
                      type="button"
                      id={optionId(i)}
                      role="option"
                      aria-selected={i === activeIndex}
                      // focus stays on the input (aria-activedescendant); a
                      // tabbable option would be unmounted by the input's
                      // onBlur closing the dropdown, dropping focus
                      tabIndex={-1}
                      onClick={() => pick(r)}
                      onMouseMove={() => activeIndex !== i && setActiveIndex(i)}
                      data-slot="code-lookup-option"
                      className={cn(
                        'flex min-w-0 flex-1 items-baseline gap-2 px-3 py-1.5 text-start text-sm',
                        'hover:bg-muted/60 focus:bg-muted/60 focus:outline-none',
                        i === activeIndex && 'bg-muted/60'
                      )}
                    >
                      <span className="text-foreground min-w-0 flex-1 truncate">
                        {r.label}
                      </span>
                      {r.viaMemory && !showMemory && (
                        <span
                          className="text-primary-600 dark:text-primary-400 flex shrink-0 items-center gap-0.5 text-[11px]"
                          title={`You've used this ${r.score} time${r.score === 1 ? '' : 's'}`}
                        >
                          <StarIcon size={11} aria-hidden="true" />
                          {r.score}
                          <span className="sr-only">
                            frequently used, {r.score} picks
                          </span>
                        </span>
                      )}
                      <span
                        className={cn(
                          'text-muted-foreground shrink-0 text-[11px] whitespace-nowrap',
                          DOMAIN_TEXT[r.domain]
                        )}
                      >
                        {r.codetype === 'ICD10WHO'
                          ? 'ICD-10 (WHO)'
                          : r.codetype}{' '}
                        <span className="font-mono">{r.fullcode}</span>
                      </span>
                    </button>
                    {!drill && isDrillable(r) && (
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={`Show ${DETAIL_NOUN[r.domain] ?? 'related codes'} of ${r.label}`}
                        title={`${DETAIL_NOUN[r.domain] ?? 'Related codes'} (→)`}
                        onClick={() => openDrill(r)}
                        onMouseMove={() =>
                          activeIndex !== i && setActiveIndex(i)
                        }
                        className={cn(
                          'text-muted-foreground hover:text-foreground shrink-0 px-1.5',
                          'hover:bg-muted/60 focus:outline-none',
                          i === activeIndex
                            ? 'bg-muted/60 opacity-100'
                            : 'opacity-40'
                        )}
                      >
                        <ChevronRightIcon
                          size={14}
                          className="rtl:-scale-x-100"
                        />
                      </button>
                    )}
                  </li>
                ))}
                {drill &&
                  drill.results !== null &&
                  drill.results.length === 0 && (
                    <li
                      data-slot="code-lookup-empty"
                      className="text-muted-foreground px-3 py-2 text-sm"
                    >
                      No related entries found — press ← to go back.
                    </li>
                  )}
                {!drill && onFreeText && query.trim() !== '' && (
                  <li role="presentation" className="border-border border-t">
                    <button
                      type="button"
                      // outside the tab order for the same reason as the
                      // options — focus is managed on the input
                      tabIndex={-1}
                      onClick={submitFreeText}
                      data-slot="code-lookup-free-text"
                      className={cn(
                        'text-muted-foreground hover:text-foreground hover:bg-muted/60 w-full px-3 py-1.5 text-start text-sm italic',
                        'focus:bg-muted/60 focus:outline-none'
                      )}
                    >
                      Use “{query.trim()}” as free text…
                    </button>
                  </li>
                )}
              </ul>
            </div>,
            document.body
          )}
      </div>
    );

    const missing =
      status.state === 'ready' ? status.unavailableDomains : undefined;
    const missingCatalogs = missing?.length
      ? new Intl.ListFormat(locale).format(
          missing.map((domain) => m(DOMAIN_NAMES[domain] ?? domain))
        )
      : undefined;
    const whoUnavailable = status.state === 'ready' && status.whoUnavailable;
    const unavailable = (status.state === 'error' ||
      whoUnavailable ||
      missingCatalogs) && (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-2 text-xs text-amber-700 dark:text-amber-400"
      >
        {status.state === 'error' && (
          <>
            <AlertCircleIcon size={12} />
            <span>{m('Code index unavailable')}</span>
          </>
        )}
        {whoUnavailable && (
          <span>{m('WHO ICD-10 diagnoses are unavailable.')}</span>
        )}
        {missingCatalogs && (
          <span>
            {m('Could not load {catalogs}.', { catalogs: missingCatalogs })}
          </span>
        )}
        <button
          type="button"
          className="underline"
          onClick={() => setRetry((n) => n + 1)}
        >
          {m('Retry')}
        </button>
      </div>
    );

    if (bare) {
      return (
        <div
          ref={ref}
          className={cn('w-full space-y-2', className)}
          data-testid={dataTestId}
          {...props}
        >
          {codetypeToggle}
          {searchBox}
          {unavailable}
        </div>
      );
    }

    return (
      <Card
        ref={ref}
        padding="none"
        // Card clips overflow by default — the dropdown must escape it
        className={cn('w-full overflow-visible', className)}
        data-testid={dataTestId}
        {...props}
      >
        <CardContent className="space-y-2 px-4 py-4">
          {codetypeToggle}
          {searchBox}
          {unavailable}

          {/* status line */}
          <div
            data-slot="code-lookup-status"
            className="text-muted-foreground flex items-center gap-2 text-xs"
            aria-live="polite"
          >
            {status.state === 'loading' && (
              <>
                <LoaderIcon size={12} className="animate-spin" />
                Loading offline index… {status.pct}%
              </>
            )}
            {status.state === 'ready' &&
              tookMs === null &&
              status.docCount > 0 && (
                <>
                  Offline index ready — {status.docCount.toLocaleString()}{' '}
                  entries.
                </>
              )}
            {status.state === 'ready' && tookMs !== null && (
              <>
                {list.length} results in {tookMs.toFixed(1)} ms (local) · ↑↓
                navigate · → drill into a row · Enter selects
              </>
            )}
            {status.state === 'error' && (
              <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                {status.message}. See{' '}
                <code className="font-mono">
                  src/components/CodeLookup/README.md
                </code>{' '}
                to rebuild the index.
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }
);

CodeLookup.displayName = 'CodeLookup';

export default CodeLookup;
