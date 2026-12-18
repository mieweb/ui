/**
 * Web Worker for the offline code lookup: fetches .mcdx shards (with OPFS
 * persistence), holds the parsed typed arrays, answers search queries off the
 * UI thread.
 *
 * Messages in:
 *   { type: 'load', baseUrl: string, domains?: string[], whoBaseUrl?: string }
 *   { type: 'search', id: number, query: string, limit?: number, domains?: string[] }
 * Messages out:
 *   { type: 'progress', domain, loadedBytes, totalBytes }
 *   { type: 'ready', domains: string[], docCount: number, fromCache: boolean, whoUnavailable?: boolean, unavailableDomains?: string[] }
 *   { type: 'results', id, query, results, tookMs }
 *   { type: 'error', message }
 *
 * OPFS persistence: shards are cached under /codify-cache/<key>/ where <key>
 * encodes the baseUrl (so /codify/en and /codify/es cache independently).
 * The network manifest is fetched first. Each standard shard is cached by
 * build, domain and size so concurrent partial loads can share a manifest.
 * If the network is down, the cached manifest and matching shards serve
 * as an offline fallback. Browsers without OPFS just fetch every time.
 *
 * Full pipeline & design docs:
 *   https://github.com/mieweb/ui/blob/main/src/components/CodeLookup/README.md
 *   (local: ./README.md)
 */
/* global FileSystemDirectoryHandle, LockMode */
import {
  parseShard,
  searchShards,
  findByCodes,
  resolveRememberedCodes,
  type CodifyShard,
} from './engine';

const shards = new Map<string, CodifyShard>();

/** Program metadata (kind, periodicity, required orders) — see programs.json
 * in mieweb/codify. Deployments may serve a custom URL via `programsUrl`. */
export interface ProgramMeta {
  kind?: 'surveillance' | 'fitness' | 'credential' | 'quality';
  periodicityMonths?: number;
  ageMin?: number;
  ageMax?: number;
  sex?: 'M' | 'F';
  /** Plain keys, one-of alternatives ({ alt }) or dependent entries
   * ({ key, after }) — see HealthSurveillance/evaluate.ts ProgramOrder */
  orders?: (string | { key?: string; alt?: string[]; after?: string[] })[];
}

/** Every resolvable key in an order set (alternatives flattened). */
function orderKeys(program: ProgramMeta | null): string[] {
  return (program?.orders ?? []).flatMap((o) =>
    typeof o === 'string' ? [o] : (o.alt ?? (o.key ? [o.key] : []))
  );
}

/** CODETYPE|FULLCODE → program metadata (from programs.json, optional) */
let programs: Record<string, ProgramMeta> | null = null;

interface ManifestShard {
  domain: string;
  file: string;
  bytes: number;
  docCount: number;
}

interface Manifest {
  version?: number;
  locale?: string;
  builtAt?: string;
  catalogRelease?: string;
  sourceSha256?: string;
  indexSha256?: string;
  shards: ManifestShard[];
  /** OPFS marker for standard shards stored under build-specific filenames. */
  buildScoped?: boolean;
}

// =============================================================================
// OPFS cache
// =============================================================================

/** Directory-safe cache key for a baseUrl. */
function cacheKey(baseUrl: string): string {
  return encodeURIComponent(baseUrl.replace(/\/+$/, ''));
}

async function getCacheDir(
  baseUrl: string,
  create: boolean
): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory)
      return null;
    const root = await navigator.storage.getDirectory();
    const cacheRoot = await root.getDirectoryHandle('codify-cache', { create });
    return await cacheRoot.getDirectoryHandle(cacheKey(baseUrl), { create });
  } catch {
    return null; // OPFS unavailable (private mode, permissions, …)
  }
}

async function readCachedFile(
  dir: FileSystemDirectoryHandle,
  name: string
): Promise<ArrayBuffer | null> {
  try {
    const handle = await dir.getFileHandle(name);
    const file = await handle.getFile();
    return await file.arrayBuffer();
  } catch {
    return null;
  }
}

/** Minimal OPFS sync-access typing (lib.dom omits worker-only APIs). */
interface SyncAccessHandle {
  truncate(size: number): void;
  write(buffer: Uint8Array, options?: { at: number }): number;
  flush(): void;
  close(): void;
}

async function writeCachedFile(
  dir: FileSystemDirectoryHandle,
  name: string,
  buf: ArrayBuffer
): Promise<boolean> {
  try {
    const handle = await dir.getFileHandle(name, { create: true });
    // Swap the offline manifest atomically where supported. A failed close
    // must leave the previously published generation available.
    if (name.endsWith('manifest.json') && handle.createWritable) {
      const stream = await handle.createWritable();
      try {
        await stream.write(buf);
        await stream.close();
        return true;
      } catch {
        await stream.abort().catch(() => {});
        return false;
      }
    }
    // createSyncAccessHandle is the most widely supported OPFS write path in
    // dedicated workers (Safari included).
    const access = await (
      handle as unknown as {
        createSyncAccessHandle(): Promise<SyncAccessHandle>;
      }
    ).createSyncAccessHandle();
    try {
      access.truncate(0);
      if (access.write(new Uint8Array(buf), { at: 0 }) !== buf.byteLength)
        return false;
      access.flush();
      return true;
    } finally {
      access.close();
    }
  } catch {
    return false; // A cache failure must not block the in-memory search.
  }
}

async function readCachedManifest(
  dir: FileSystemDirectoryHandle,
  name = 'manifest.json'
): Promise<Manifest | null> {
  const buf = await readCachedFile(dir, name);
  if (!buf) return null;
  try {
    const manifest = JSON.parse(new TextDecoder().decode(buf)) as Manifest;
    return Array.isArray(manifest?.shards) ? manifest : null;
  } catch {
    return null;
  }
}

/**
 * Shards may be stored gzip-compressed (e.g. to stay under a static host's
 * per-file size limit — Cloudflare Pages caps assets at 25 MiB). Detect the
 * gzip magic (`1f 8b`, which never collides with the `MCDX` header) and
 * transparently inflate before parsing. Cached buffers stay compressed, so the
 * OPFS footprint stays small.
 */
async function maybeGunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  if (buf.byteLength < 2) return buf;
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'shard is gzip-compressed but this browser lacks DecompressionStream — serve the .mcdx shards uncompressed for this browser'
    );
  }
  const body = new Response(buf).body;
  if (!body) throw new Error('could not stream shard for gzip decompression');
  const stream = body.pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).arrayBuffer();
}

/** Independent file keys avoid read/modify/write races between concurrent
 * condition, lab and other pickers that share the same standard catalog. */
function standardFilename(manifest: Manifest, sh: ManifestShard) {
  return cacheKey(
    [manifest.version, manifest.builtAt, sh.domain, sh.bytes, sh.file].join('-')
  );
}

function sameBuild(a: Manifest | null, b: Manifest) {
  return (
    !!a &&
    a.version === b.version &&
    a.builtAt === b.builtAt &&
    a.shards.length === b.shards.length &&
    a.shards.every((sh) =>
      b.shards.some(
        (other) =>
          sh.domain === other.domain &&
          sh.file === other.file &&
          sh.bytes === other.bytes &&
          sh.docCount === other.docCount
      )
    )
  );
}

// Standard readers snapshot the manifest and compressed files together.
// WHO uses a separate lock so release checks never block standard lookups.
async function withCacheLock<T>(
  dir: FileSystemDirectoryHandle | null,
  mode: LockMode,
  action: () => Promise<T>,
  namespace = 'codify-cache/'
): Promise<T> {
  return dir && navigator.locks
    ? await navigator.locks.request(namespace + dir.name, { mode }, action)
    : action();
}

interface StandardDownload {
  buf: ArrayBuffer;
  repair: boolean;
}

async function publishStandard(
  dir: FileSystemDirectoryHandle,
  manifest: Manifest,
  downloads: Map<string, StandardDownload>,
  observedBuild: string | undefined
) {
  await withCacheLock(dir, 'exclusive', async () => {
    // Ignore a stale picker that lost a race to a newer build. A server
    // rollback is still allowed if the cached build hasn't changed.
    const previous = await readCachedManifest(dir);
    if (
      previous?.builtAt &&
      previous.builtAt !== observedBuild &&
      previous.builtAt > (manifest.builtAt ?? '')
    )
      return;
    const unchanged = sameBuild(previous, manifest);
    const staged: string[] = [];
    let published = false;
    try {
      for (const [name, { buf, repair }] of downloads) {
        // A sibling picker may already have populated the same file. Size
        // alone cannot rule out a cached copy that failed validation.
        if (
          !repair &&
          unchanged &&
          (await readCachedFile(dir, name))?.byteLength === buf.byteLength
        )
          continue;
        staged.push(name);
        if (!(await writeCachedFile(dir, name, buf))) return;
      }
      // Leave an identical legacy manifest in place. Existing flat files
      // remain valid and newly downloaded shards have build-specific names.
      if (unchanged) {
        published = true;
        return;
      }
      const bytes = new TextEncoder().encode(
        JSON.stringify({ ...manifest, buildScoped: true })
      );
      published = await writeCachedFile(dir, 'manifest.json', bytes.buffer);
    } finally {
      if (!published) {
        for (const name of staged) await dir.removeEntry(name).catch(() => {});
      }
    }
    // Retire only the previous standard generation after publication. Other
    // pickers may have filled in domains we didn't request for this build.
    if (!published || !previous) return;
    const keep = new Set(
      manifest.shards.map((sh) => standardFilename(manifest, sh))
    );
    for (const sh of previous.shards) {
      const names = [standardFilename(previous, sh)];
      if (
        !previous.buildScoped &&
        sh.file === sh.domain + '.mcdx' &&
        !sh.file.startsWith('who-')
      )
        names.push(sh.file);
      for (const name of names) {
        if (!keep.has(name)) await dir.removeEntry(name).catch(() => {});
      }
    }
  });
}

// =============================================================================
// Loading
// =============================================================================

async function digestMatches(
  buf: ArrayBuffer,
  expected: string
): Promise<boolean> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
  const hex = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
  return hex === expected;
}

/** Clinical releases are published at immutable URLs. Keep their manifest
 * and compressed bytes isolated from the standard index, even if a host
 * accidentally points both URLs at the same location. */
async function loadWho(baseUrl: string): Promise<boolean> {
  if (!baseUrl) throw new Error('WHO index URL missing');
  const dir = await getCacheDir(baseUrl, true);
  // Serialize checks for this release URL: an older in-flight download must
  // not republish its manifest after a sibling has observed a withdrawal.
  return withCacheLock(
    dir,
    'exclusive',
    () => loadWhoRelease(baseUrl, dir),
    'codify-who/'
  );
}

async function loadWhoRelease(
  baseUrl: string,
  dir: FileSystemDirectoryHandle | null
): Promise<boolean> {
  const manifestName = 'who-manifest.json';
  let response: Response | undefined;
  try {
    response = await fetch(`${baseUrl}/manifest.json`, { cache: 'no-cache' });
  } catch {
    // A network failure may use a previously verified offline release.
  }
  if (response && !response.ok) {
    // Only transient HTTP failures may reuse this URL's verified release.
    // An access denial or an explicitly withdrawn catalog remains unavailable.
    const { status } = response;
    if (dir && [401, 403, 404, 410].includes(status)) {
      // Offline loads require this pointer. The digest-keyed bytes alone do
      // not authorize reuse; a later valid online manifest can restore it.
      await dir.removeEntry(manifestName);
    }
    if (status < 500 && status !== 408 && status !== 429)
      throw new Error('WHO manifest unavailable');
    response = undefined;
  }
  const manifest: Manifest | null = response
    ? await response.json()
    : dir && (await readCachedManifest(dir, manifestName));
  const sh = manifest?.shards?.[0];
  const sha256 = /^[a-f0-9]{64}$/;
  if (
    !manifest ||
    manifest.locale !== 'en' ||
    typeof manifest.catalogRelease !== 'string' ||
    !manifest.catalogRelease.trim() ||
    !manifest.sourceSha256 ||
    !sha256.test(manifest.sourceSha256) ||
    !manifest.indexSha256 ||
    !sha256.test(manifest.indexSha256) ||
    manifest.shards?.length !== 1 ||
    sh?.domain !== 'condition' ||
    sh.file !== 'condition.mcdx' ||
    !(sh.docCount > 0)
  )
    throw new Error('Invalid WHO index manifest');

  const filename = `who-${manifest.indexSha256}.mcdx`;
  let buf = dir && (await readCachedFile(dir, filename));
  if (buf && !(await digestMatches(buf, manifest.indexSha256))) buf = null;
  const fromCache = !!buf;
  if (!buf) {
    if (!response) throw new Error('No verified offline WHO index');
    const res = await fetch(`${baseUrl}/${sh.file}`, { cache: 'no-cache' });
    if (!res.ok) throw new Error('WHO index unavailable');
    buf = await res.arrayBuffer();
    if (!(await digestMatches(buf, manifest.indexSha256))) {
      throw new Error('WHO index checksum mismatch');
    }
  }
  const parsed = parseShard(await maybeGunzip(buf));
  if (
    buf.byteLength !== sh.bytes ||
    parsed.domain !== sh.domain ||
    parsed.locale !== manifest.locale ||
    parsed.docCount !== sh.docCount ||
    parsed.codetypes.length !== 1 ||
    parsed.codetypes[0] !== 'ICD10WHO' ||
    parsed.docCodetype.length !== parsed.docCount ||
    parsed.docCodetype.some((ct) => ct !== 0)
  )
    throw new Error('Invalid WHO condition index');

  if (dir && response) {
    if (fromCache || (await writeCachedFile(dir, filename, buf))) {
      await writeCachedFile(
        dir,
        manifestName,
        new TextEncoder().encode(JSON.stringify(manifest)).buffer
      );
    }
  }
  parsed.catalogRelease = manifest.catalogRelease;
  shards.set('condition', parsed);
  return fromCache;
}

async function parseStandardShard(sh: ManifestShard, buf: ArrayBuffer) {
  if (buf.byteLength !== sh.bytes)
    throw new Error(`Unexpected index size for ${sh.domain}`);
  const parsed = parseShard(await maybeGunzip(buf));
  if (parsed.domain !== sh.domain || parsed.docCount !== sh.docCount)
    throw new Error(`Unexpected index for ${sh.domain}`);
  return parsed;
}

async function loadStandard(
  baseUrl: string,
  domains: string[] | undefined,
  programsUrl: string | undefined,
  omitConditions: boolean
) {
  const dir = await getCacheDir(baseUrl, true);
  const observedBuild = dir
    ? (await readCachedManifest(dir))?.builtAt
    : undefined;
  // Network-first manifest, with a consistent offline snapshot on failure.
  let fresh: Manifest | null = null;
  let networkError: unknown;
  try {
    const res = await fetch(`${baseUrl}/manifest.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`manifest: HTTP ${res.status}`);
    fresh = (await res.json()) as Manifest;
  } catch (err) {
    networkError = err;
  }
  const offline = !fresh;
  const { manifest, wanted, cached, unchanged } = await withCacheLock(
    dir,
    'shared',
    async () => {
      const previous = dir && (await readCachedManifest(dir));
      const manifest = fresh ?? previous;
      if (!manifest) throw networkError;
      const unchanged = sameBuild(previous, manifest);
      const wanted = manifest.shards.filter(
        (sh) =>
          (!domains || domains.includes(sh.domain)) &&
          !(omitConditions && sh.domain === 'condition')
      );
      const cached = new Map<string, ArrayBuffer>();
      if (dir) {
        for (const sh of wanted) {
          const name = standardFilename(manifest, sh);
          let buf = await readCachedFile(dir, name);
          if (!buf && unchanged && !previous?.buildScoped) {
            buf = await readCachedFile(dir, sh.file);
          }
          if (buf?.byteLength === sh.bytes) cached.set(name, buf);
        }
      }
      return { manifest, wanted, cached, unchanged };
    }
  );
  const downloads = new Map<string, StandardDownload>();
  const totalBytes = wanted.reduce((n, sh) => n + sh.bytes, 0);
  let loadedBytes = 0;
  let anyFromNetwork = false;
  const unavailableDomains: string[] = [];
  let firstError: unknown;

  for (const sh of wanted) {
    try {
      const filename = standardFilename(manifest, sh);
      const prior = cached.get(filename);
      cached.delete(filename);
      let parsed;
      if (prior) {
        try {
          parsed = await parseStandardShard(sh, prior);
        } catch (error) {
          if (offline) throw error;
          // A matching file size does not guarantee the cache is readable.
          // With a fresh manifest we can repair just this domain.
        }
      }
      if (!parsed) {
        if (offline) throw new Error(`Offline and ${sh.file} not cached`);
        const res = await fetch(`${baseUrl}/${sh.file}`, { cache: 'no-cache' });
        if (!res.ok)
          throw new Error(`Failed to fetch ${sh.file}: ${res.status}`);
        const buf = await res.arrayBuffer();
        parsed = await parseStandardShard(sh, buf);
        anyFromNetwork = true;
        if (dir) downloads.set(filename, { buf, repair: Boolean(prior) });
      }
      shards.set(sh.domain, parsed);
    } catch (error) {
      // One missing or corrupt file must not hide unrelated cached domains.
      firstError ??= error;
      unavailableDomains.push(sh.domain);
      continue;
    }
    loadedBytes += sh.bytes;
    self.postMessage({
      type: 'progress',
      domain: sh.domain,
      loadedBytes,
      totalBytes,
    });
  }

  if (
    firstError &&
    unavailableDomains.length === wanted.length &&
    !omitConditions
  )
    throw firstError;
  // Never replace a working offline build with a failed refresh.
  if (
    dir &&
    !offline &&
    !unavailableDomains.length &&
    wanted.length &&
    (downloads.size || !unchanged)
  ) {
    await publishStandard(dir, manifest, downloads, observedBuild);
  }

  // Optional programs sidecar (surveillance programs → required orders +
  // kind/periodicity metadata). `programsUrl` lets a deployment override the
  // index's copy with employer-specific protocols. Network first, OPFS-cached
  // for offline; absence is not an error. Falls back to the legacy
  // order-sets.json shape ({ sets: { key: [orders] } }).
  try {
    const sources = programsUrl
      ? [programsUrl]
      : [`${baseUrl}/programs.json`, `${baseUrl}/order-sets.json`];
    let parsed: {
      programs?: Record<string, ProgramMeta>;
      sets?: Record<string, string[]>;
    } | null = null;
    for (const url of sources) {
      const cacheName = `programs-${cacheKey(url)}.json`;
      let buf: ArrayBuffer | null = null;
      if (!offline) {
        try {
          const res = await fetch(url, { cache: 'no-cache' });
          if (res.ok) {
            buf = await res.arrayBuffer();
            if (dir) await writeCachedFile(dir, cacheName, buf);
          }
        } catch {
          /* try cache below */
        }
      }
      if (!buf && dir) buf = await readCachedFile(dir, cacheName);
      if (!buf) continue;
      parsed = JSON.parse(new TextDecoder().decode(buf));
      break;
    }
    if (parsed?.programs) {
      programs = parsed.programs;
    } else if (parsed?.sets) {
      programs = Object.fromEntries(
        Object.entries(parsed.sets).map(([k, orders]) => [k, { orders }])
      );
    }
  } catch {
    programs = null;
  }

  return { fromCache: !anyFromNetwork, unavailableDomains };
}

// A host-owned worker entry point can supply a different verified source.
// The standard worker always uses the versioned Codify manifest.
let loadClinical = loadWho;
export function setClinicalSource(loadSource: () => Promise<CodifyShard>) {
  loadClinical = async () => {
    const shard = await loadSource();
    shards.set('condition', shard);
    return false;
  };
}

async function load(
  baseUrl: string,
  domains?: string[],
  programsUrl?: string,
  whoBaseUrl?: string
) {
  // Undefined selects the normal condition shard. An explicitly empty URL
  // means clinical was requested without a source and must fail closed.
  const clinical =
    whoBaseUrl !== undefined && (!domains || domains.includes('condition'));
  let whoUnavailable = false;
  const [standard, whoCached] = await Promise.all([
    clinical && domains?.every((domain) => domain === 'condition')
      ? { fromCache: true, unavailableDomains: [] }
      : loadStandard(baseUrl, domains, programsUrl, clinical).catch((error) => {
          // WHO can be verified independently even on a device that has
          // never downloaded the standard manifest.
          if (!clinical) throw error;
          return {
            fromCache: false,
            unavailableDomains: domains?.filter(
              (domain) => domain !== 'condition'
            ) ?? ['standard'],
          };
        }),
    clinical
      ? loadClinical(whoBaseUrl).catch(() => {
          whoUnavailable = true;
          return false;
        })
      : true,
  ]);
  self.postMessage({
    type: 'ready',
    domains: [...shards.keys()],
    docCount: [...shards.values()].reduce((n, s) => n + s.docCount, 0),
    fromCache: standard.fromCache && whoCached,
    unavailableDomains: standard.unavailableDomains,
    whoUnavailable,
    catalogRelease: shards.get('condition')?.catalogRelease,
  });
}

self.onmessage = (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'load') {
    load(msg.baseUrl, msg.domains, msg.programsUrl, msg.whoBaseUrl).catch(
      (err) =>
        self.postMessage({
          type: 'error',
          message: String(err?.message ?? err),
        })
    );
  } else if (msg.type === 'memory') {
    self.postMessage({
      type: 'memory',
      id: msg.id,
      results: resolveRememberedCodes(
        msg.entries,
        shards,
        msg.billableOnly === true
      ),
    });
  } else if (msg.type === 'search') {
    const t0 = performance.now();
    const active = msg.domains
      ? [...shards.values()].filter((s) => msg.domains.includes(s.domain))
      : [...shards.values()];
    const limit = msg.limit ?? 20;
    const collapse = msg.collapse === true;
    const opts = {
      boostCodetypes: msg.boostCodetypes as string[] | undefined,
      codetypes: msg.codetypes as string[] | undefined,
      billableOnly: msg.billableOnly === true,
    };
    let results;
    const prefer: string[] | undefined = msg.prefer;
    if (prefer && prefer.length > 0) {
      // Rank preferred domains ahead of the rest, in the order given — e.g.
      // ['occupational', 'condition']: a surveillance-program hit (rare but
      // high-value) outranks generic condition matches, and both outrank
      // med/lab noise. Scores aren't comparable across shards, so each tier
      // is searched separately and concatenated. Preferred matches get at
      // least half the slots (more when the rest has few matches) without
      // ever fully starving the rest.
      const rest = active.filter((s) => !prefer.includes(s.domain));
      const firstAll = prefer
        .flatMap((domain) =>
          searchShards(
            active.filter((s) => s.domain === domain),
            msg.query,
            limit,
            collapse,
            opts
          )
        )
        // a typo-corrected match isn't worth jumping the queue for ("chf"
        // must not surface fuzzy "ch…" programs above the CHF alias hit)
        .filter((r) => !r.viaFuzzy);
      const restAll = searchShards(rest, msg.query, limit, collapse, opts);
      const firstCap =
        restAll.length === 0
          ? limit
          : Math.max(Math.ceil(limit / 2), limit - restAll.length);
      results = firstAll.slice(0, firstCap).concat(restAll).slice(0, limit);
    } else {
      results = searchShards(active, msg.query, limit, collapse, opts);
    }
    self.postMessage({
      type: 'results',
      id: msg.id,
      query: msg.query,
      results,
      tookMs: performance.now() - t0,
    });
  } else if (msg.type === 'orders') {
    // Resolve a program's order set (e.g. an OSHA program's required orders)
    // into labeled results from whichever shards are loaded.
    const t0 = performance.now();
    const program = programs?.[msg.key] ?? null;
    const results = findByCodes([...shards.values()], orderKeys(program));
    self.postMessage({
      type: 'results',
      id: msg.id,
      query: msg.key,
      results,
      program,
      tookMs: performance.now() - t0,
    });
  } else if (msg.type === 'programs') {
    // Full metadata map — used by the due-evaluation engine.
    self.postMessage({ type: 'programs', id: msg.id, programs });
  }
};
