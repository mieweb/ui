import { Buffer } from 'node:buffer';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CodifyResult } from './engine';

// A one-document MCDX fixture with a code index and no label postings.
// Use the real parser, decompressing and hashing the same bytes as a browser.
function fixture(domain: string, system: string, code: string) {
  const sections: Record<string, [number, number]> = {};
  const buf = Buffer.alloc(1024);
  let pos = 768;
  function append(name: string, value: Buffer | string) {
    const bytes = Buffer.from(value);
    sections[name] = [pos, bytes.length];
    bytes.copy(buf, pos);
    pos += (bytes.length + 3) & ~3;
  }
  for (const section of [
    'tokenBlob',
    'tokenOffsets',
    'postStart',
    'postings',
    'docCodetype',
    'docLen',
  ]) {
    append(section, Buffer.alloc(4));
  }
  sections.docCodetype[1] = 1;
  for (const [name, value] of Object.entries({
    code,
    fullid: system + '|' + code,
    label: 'Test label',
  })) {
    append(name + 'Blob', value);
    const offsets = Buffer.alloc(8);
    offsets.writeUInt32LE(value.length, 4);
    append(name + 'Offsets', offsets);
  }
  const metadata = JSON.stringify({
    domain,
    locale: 'en',
    docCount: 1,
    tokenCount: 0,
    codetypes: [system],
    sections,
  });
  buf.writeUInt32LE(0x4d434458, 0);
  buf.writeUInt32LE(2, 4);
  buf.writeUInt32LE(metadata.length, 8);
  buf.write(metadata, 12);
  return gzipSync(buf);
}

function whoManifest(bytes: Buffer) {
  return {
    locale: 'en',
    version: 2,
    catalogRelease: 'fixture-release',
    indexSha256: createHash('sha256').update(bytes).digest('hex'),
    sourceSha256: 'a'.repeat(64),
    shards: [
      {
        domain: 'condition',
        file: 'condition.mcdx',
        docCount: 1,
        bytes: bytes.length,
      },
    ],
  };
}

const who = fixture('condition', 'ICD10WHO', 'J45');
const cm = fixture('condition', 'ICD10', 'J45.20');
const program = fixture('occupational', 'OSHA', '1910');
const lab = fixture('lab', 'LOINC', '1234');
const standard = {
  shards: [
    {
      domain: 'condition',
      file: 'condition.mcdx',
      docCount: 1,
      bytes: cm.length,
    },
    {
      domain: 'occupational',
      file: 'occupational.mcdx',
      docCount: 1,
      bytes: program.length,
    },
    { domain: 'lab', file: 'lab.mcdx', docCount: 1, bytes: lab.length },
  ],
};
const urls = new Map<string, string | Buffer>();
const files = new Map<string, ArrayBuffer>();
const standardDir = '/codify-cache/%2Fstandard%2Fen/';
const standardManifest = standardDir + 'manifest.json';
const manifestUrl = '/standard/en/manifest.json';
const encode = (manifest: object) =>
  new TextEncoder().encode(JSON.stringify(manifest)).buffer;

function directory(path: string) {
  return {
    name: path.split('/').at(-1),
    getDirectoryHandle: (name: string) => directory(path + '/' + name),
    removeEntry: async (name: string) => files.delete(path + '/' + name),
    getFileHandle: (name: string) => ({
      getFile: () => ({ arrayBuffer: () => files.get(path + '/' + name) }),
      createWritable: () => {
        let pending: ArrayBuffer;
        return {
          write: (bytes: ArrayBuffer) => {
            pending = bytes;
          },
          close: () => {
            if (shortWrite === name) throw new Error('Quota exceeded');
            files.set(path + '/' + name, pending);
          },
          abort: async () => {},
        };
      },
      createSyncAccessHandle: () => ({
        truncate() {},
        flush() {},
        close() {},
        write: (bytes: Uint8Array) => {
          const length = shortWrite === name ? bytes.length - 1 : bytes.length;
          files.set(path + '/' + name, bytes.slice(0, length).buffer);
          return length;
        },
      }),
    }),
  };
}
let shortWrite: string | undefined;
const fetchMock = vi.fn(async (url: string) => {
  const value = urls.get(url);
  if (!value) return new Response('', { status: 404 });
  return new Response(
    typeof value === 'string' ? value : new Uint8Array(value)
  );
});
beforeEach(() => {
  shortWrite = undefined;
  urls.clear();
  files.clear();
  urls.set('/who/en/manifest.json', JSON.stringify(whoManifest(who)));
  urls.set('/who/en/condition.mcdx', who);
  urls.set('/standard/en/manifest.json', JSON.stringify(standard));
  urls.set('/standard/en/condition.mcdx', cm);
  urls.set('/standard/en/occupational.mcdx', program);
  urls.set('/standard/en/lab.mcdx', lab);
  urls.set(
    '/standard/en/programs.json',
    JSON.stringify({ programs: { 'OSHA|1910': { orders: ['LOINC|1234'] } } })
  );
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('navigator', {
    storage: { getDirectory: () => directory('') },
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function load(
  whoBaseUrl?: string,
  domains?: string[],
  expectError = false
) {
  // Simulate the isolated global of a new module worker on every switch.
  vi.resetModules();
  const postMessage = vi.fn();
  vi.stubGlobal('self', { postMessage });
  await import('./codify.worker');
  const send = (request: object) =>
    self.onmessage!(new MessageEvent('message', { data: request }));
  send({ type: 'load', baseUrl: '/standard/en', whoBaseUrl, domains });
  await vi.waitFor(() =>
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: expectError ? 'error' : 'ready' })
    )
  );
  const reply = () => postMessage.mock.calls.at(-1)![0];
  const results = (request: object): CodifyResult[] => {
    send(request);
    return reply().results;
  };
  return {
    ready: reply(),
    search: (query: string) =>
      results({ type: 'search', query, collapse: true }),
    orders: () => results({ type: 'orders', key: 'OSHA|1910' }),
  };
}

describe('clinical catalog worker', () => {
  const initialBuild = {
    ...standard,
    version: 2,
    builtAt: '2026-12-01T00:00:00Z',
  };
  function legacyCache() {
    files.set(standardManifest, encode(initialBuild));
    files.set(standardDir + 'condition.mcdx', Uint8Array.from(cm).buffer);
    files.set(standardDir + 'lab.mcdx', Uint8Array.from(lab).buffer);
    urls.set(manifestUrl, JSON.stringify(initialBuild));
  }

  it('keeps legacy diagnoses offline across same-build lab and clinical refreshes', async () => {
    legacyCache();
    await load(undefined, ['lab']);
    await load('/who/en');
    const requests = fetchMock.mock.calls.map(([url]) => url);
    expect(requests).not.toContain('/standard/en/condition.mcdx');
    expect(requests).not.toContain('/standard/en/lab.mcdx');
    fetchMock.mockRejectedValue(new Error('offline'));
    const cached = await load();
    expect(cached.search('J45')[0].fullcode).toBe('J45.20');
    expect(cached.orders()[0].codetype).toBe('LOINC');
  });

  it('never substitutes a same-size legacy diagnosis from a different build', async () => {
    legacyCache();
    urls.set(
      manifestUrl,
      JSON.stringify({ ...initialBuild, builtAt: '2026-12-02T00:00:00Z' })
    );
    await load(undefined, ['lab']);
    fetchMock.mockRejectedValue(new Error('offline'));
    const result = await load(undefined, ['condition'], true);
    expect(result.ready.message).toContain('condition.mcdx not cached');
  });

  it('retires superseded standard files without pruning WHO releases, programs or sibling domains', async () => {
    legacyCache();
    await load('/who/en');
    for (const day of [2, 3, 4]) {
      urls.set(
        manifestUrl,
        JSON.stringify({
          ...initialBuild,
          builtAt: `2026-12-0${day}T00:00:00Z`,
        })
      );
      await load(undefined, ['lab']);
      await load(undefined, ['condition', 'occupational']);
    }
    expect(
      [...files.keys()].filter(
        (name) => name.startsWith(standardDir) && name.endsWith('.mcdx')
      )
    ).toHaveLength(3);
    fetchMock.mockRejectedValue(new Error('offline'));
    const clinical = await load('/who/en');
    expect(clinical.search('J45')[0].codetype).toBe('ICD10WHO');
    expect(clinical.orders()[0].codetype).toBe('LOINC');
    expect((await load()).search('J45')[0].fullcode).toBe('J45.20');
  });

  it.each(['shard', 'manifest'])(
    'keeps the prior offline build if saving the %s fails',
    async (file) => {
      urls.set(manifestUrl, JSON.stringify(initialBuild));
      await load();
      const next = { ...initialBuild, builtAt: '2026-12-02T00:00:00Z' };
      urls.set(manifestUrl, JSON.stringify(next));
      const prior = [...files.keys()];
      shortWrite =
        file === 'manifest'
          ? 'manifest.json'
          : encodeURIComponent(`2-${next.builtAt}-lab-${lab.length}-lab.mcdx`);
      expect((await load(undefined, ['lab'])).search('1234')[0].codetype).toBe(
        'LOINC'
      );
      expect([...files.keys()]).toEqual(prior);
      fetchMock.mockRejectedValue(new Error('offline'));
      expect((await load()).search('J45')[0].fullcode).toBe('J45.20');
    }
  );

  it('supports a server rollback when no other picker changed the build', async () => {
    urls.set(
      manifestUrl,
      JSON.stringify({ ...initialBuild, builtAt: '2026-12-03T00:00:00Z' })
    );
    await load(undefined, ['lab']);
    urls.set(manifestUrl, JSON.stringify(initialBuild));
    await load(undefined, ['condition']);
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(
      (await load(undefined, ['condition'])).search('J45')[0].fullcode
    ).toBe('J45.20');
  });

  it('keeps an offline build when a downloaded shard contradicts its manifest', async () => {
    legacyCache();
    urls.set(
      manifestUrl,
      JSON.stringify({
        ...initialBuild,
        builtAt: '2026-12-03T00:00:00Z',
        shards: [{ ...standard.shards[2], docCount: 2 }],
      })
    );
    expect((await load(undefined, ['lab'], true)).ready.message).toContain(
      'Unexpected index for lab'
    );
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(
      (await load(undefined, ['condition'])).search('J45')[0].fullcode
    ).toBe('J45.20');
  });

  it('does not let a delayed picker replace a newer published manifest', async () => {
    const newer = { ...initialBuild, builtAt: '2026-12-03T00:00:00Z' };
    urls.set(manifestUrl, JSON.stringify(newer));
    await load(undefined, ['condition']);
    const current = files.get(standardManifest)!;
    // A new picker publishes while an older one is still downloading.
    files.delete(standardManifest);
    urls.set(manifestUrl, JSON.stringify(initialBuild));
    fetchMock
      .mockImplementationOnce(
        async () => new Response(JSON.stringify(initialBuild))
      )
      .mockImplementationOnce(async () => {
        files.set(standardManifest, current);
        return new Response(Uint8Array.from(lab));
      });
    await load(undefined, ['lab']);
    expect(files.get(standardManifest)).toEqual(current);
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(
      (await load(undefined, ['condition'])).search('J45')[0].fullcode
    ).toBe('J45.20');
  });

  it('returns every available domain when an offline picker needs more than the cached subset', async () => {
    await load('/who/en', ['condition', 'lab']);
    fetchMock.mockRejectedValue(new Error('offline'));
    const clinical = await load('/who/en');
    expect(clinical.ready).toMatchObject({
      domains: expect.arrayContaining(['condition', 'lab']),
      unavailableDomains: ['occupational'],
      whoUnavailable: false,
    });
    expect(clinical.search('J45')[0].codetype).toBe('ICD10WHO');
    expect(clinical.search('1234')[0].codetype).toBe('LOINC');
    const ordinary = await load();
    expect(ordinary.ready.unavailableDomains).toEqual([
      'condition',
      'occupational',
    ]);
    expect(ordinary.search('1234')[0].codetype).toBe('LOINC');
    expect(ordinary.search('J45')).toEqual([]);
  });

  it('keeps verified WHO diagnoses searchable even without a standard manifest', async () => {
    await load('/who/en', ['condition']);
    fetchMock.mockRejectedValue(new Error('offline'));
    const offline = await load('/who/en', ['condition', 'occupational', 'lab']);
    expect(offline.ready).toMatchObject({
      domains: ['condition'],
      unavailableDomains: ['occupational', 'lab'],
      whoUnavailable: false,
    });
    expect(offline.search('J45')[0].codetype).toBe('ICD10WHO');
  });

  it('repairs a corrupt same-size standard file and reuses the replacement offline', async () => {
    await load(undefined, ['condition', 'lab']);
    const path = [...files.keys()].find((name) =>
      name.endsWith('condition.mcdx')
    )!;
    const damaged = new ArrayBuffer(cm.length);
    files.set(path, damaged);
    fetchMock.mockClear();
    urls.delete('/standard/en/condition.mcdx');
    const partial = await load(undefined, ['condition', 'lab']);
    expect(partial.ready.unavailableDomains).toEqual(['condition']);
    expect(partial.search('1234')[0].codetype).toBe('LOINC');
    expect(files.get(path)).toBe(damaged);

    urls.set('/standard/en/condition.mcdx', cm);
    const repaired = await load(undefined, ['condition', 'lab']);
    expect(repaired.ready.unavailableDomains).toEqual([]);
    expect(repaired.search('J45')[0].fullcode).toBe('J45.20');
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain(
      '/standard/en/lab.mcdx'
    );

    fetchMock.mockRejectedValue(new Error('offline'));
    const offline = await load(undefined, ['condition', 'lab']);
    expect(offline.search('J45')[0].fullcode).toBe('J45.20');
    expect(offline.search('1234')[0].codetype).toBe('LOINC');
  });

  it('continues past a failed download and keeps the last good offline manifest', async () => {
    legacyCache();
    urls.set(
      manifestUrl,
      JSON.stringify({ ...initialBuild, builtAt: '2026-12-03T00:00:00Z' })
    );
    urls.delete('/standard/en/occupational.mcdx');
    const partial = await load('/who/en');
    expect(partial.ready.unavailableDomains).toEqual(['occupational']);
    expect(partial.search('1234')[0].codetype).toBe('LOINC');
    expect(files.get(standardManifest)).toEqual(encode(initialBuild));
  });

  it('revalidates a cached WHO release during a temporary HTTP outage', async () => {
    await load('/who/en', ['condition']);
    const unavailable = () => new Response(null, { status: 503 });
    fetchMock.mockResolvedValueOnce(unavailable());
    const cached = await load('/who/en', ['condition']);
    expect(cached.ready).toMatchObject({
      whoUnavailable: false,
      fromCache: true,
    });
    expect(cached.search('J45')[0].catalogRelease).toBe('fixture-release');

    // Transient failures never make unverified bytes usable.
    const shard = [...files.keys()].find((key) => key.endsWith('.mcdx'))!;
    files.set(shard, Uint8Array.from(cm).buffer);
    fetchMock.mockResolvedValueOnce(unavailable());
    const corrupt = await load('/who/en', ['condition']);
    expect(corrupt.ready.whoUnavailable).toBe(true);
    expect(corrupt.search('J45')).toEqual([]);
  });

  it.each([401, 403, 404, 410])(
    'keeps a WHO release unavailable after HTTP %i until verified again',
    async (status) => {
      const reopen = () => load('/who/en', ['condition']);
      expect((await reopen()).search('J45')).toHaveLength(1);
      fetchMock.mockResolvedValueOnce(new Response(null, { status }));
      expect((await reopen()).ready.whoUnavailable).toBe(true);

      fetchMock.mockRejectedValueOnce(new Error('offline'));
      expect((await reopen()).search('J45')).toEqual([]);
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
      expect((await reopen()).ready.whoUnavailable).toBe(true);

      expect((await reopen()).search('J45')).toHaveLength(1);
      fetchMock.mockRejectedValueOnce(new Error('offline'));
      expect((await reopen()).search('J45')).toHaveLength(1);
    }
  );

  it('refetches CM after a clinical lookup cached a newer standard manifest without its conditions', async () => {
    const path = '/standard/en/condition.mcdx';
    const next = fixture('condition', 'ICD10', 'J45.21');
    expect((await load()).search('J45')[0].fullcode).toBe('J45.20');
    urls.set(path, next);
    urls.set(
      '/standard/en/manifest.json',
      JSON.stringify({
        ...standard,
        builtAt: '2026-12-16T00:00:00Z',
        shards: standard.shards.map((sh) =>
          sh.domain === 'condition' ? { ...sh, bytes: next.length } : sh
        ),
      })
    );
    fetchMock.mockClear();
    await load('/who/en');
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain(path);
    expect((await load()).search('J45')[0].fullcode).toBe('J45.21');
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(path);
    fetchMock.mockRejectedValue(new Error('offline'));
    expect((await load()).search('J45')[0].fullcode).toBe('J45.21');
  });

  it('keeps both partial downloads offline when the pickers start from the same manifest', async () => {
    // Simulate concurrent readers by hiding the first manifest from the
    // second worker. Its eventual write must not orphan the first file.
    await load(undefined, ['condition']);
    const manifest = [...files.keys()].find((key) =>
      key.endsWith('/manifest.json')
    )!;
    expect(files.delete(manifest)).toBe(true);
    await load(undefined, ['lab']);
    fetchMock.mockRejectedValue(new Error('offline'));
    const cached = await load(undefined, ['condition', 'lab']);
    expect(cached.search('J45')[0].fullcode).toBe('J45.20');
    expect(cached.search('1234')[0].codetype).toBe('LOINC');
  });

  it('substitutes conditions, retains order sets and uses the verified release offline', async () => {
    const clinical = await load('/who/en');
    expect(clinical.ready).toMatchObject({
      catalogRelease: 'fixture-release',
      whoUnavailable: false,
    });
    expect(clinical.search('J45')).toEqual([
      expect.objectContaining({
        fullcode: 'J45',
        catalogRelease: 'fixture-release',
      }),
    ]);
    expect(clinical.search('1910')[0].codetype).toBe('OSHA');
    expect(clinical.orders()[0].codetype).toBe('LOINC');
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain(
      '/standard/en/condition.mcdx'
    );
    const standardLookup = await load();
    expect(standardLookup.search('J45')[0].fullcode).toBe('J45.20');
    fetchMock.mockRejectedValue(new Error('offline'));
    const offline = await load('/who/en');
    expect(offline.ready.fromCache).toBe(true);
    expect(offline.search('J45')[0].catalogRelease).toBe('fixture-release');
    expect((await load()).search('J45')[0].fullcode).toBe('J45.20');
    expect((await load('/other/en')).ready.whoUnavailable).toBe(true);
    const file = [...files.keys()].find(
      (key) => key.includes('/who-') && key.endsWith('.mcdx')
    )!;
    files.set(file, new ArrayBuffer(1));
    expect((await load('/who/en')).ready.whoUnavailable).toBe(true);
  });

  it.each(['missing', 'corrupt', 'wrong system', 'missing release'])(
    'keeps programs and orders, never CM, when WHO is %s',
    async (failure) => {
      if (failure === 'missing') urls.delete('/who/en/manifest.json');
      if (failure === 'corrupt') urls.set('/who/en/condition.mcdx', cm);
      if (failure === 'wrong system') {
        urls.set('/who/en/condition.mcdx', cm);
        urls.set('/who/en/manifest.json', JSON.stringify(whoManifest(cm)));
      }
      if (failure === 'missing release') {
        urls.set(
          '/who/en/manifest.json',
          JSON.stringify({ ...whoManifest(who), catalogRelease: undefined })
        );
      }
      const degraded = await load('/who/en');
      expect(degraded.ready.whoUnavailable).toBe(true);
      expect(degraded.search('J45')).toEqual([]);
      expect(degraded.search('1910')[0].domain).toBe('occupational');
      expect(degraded.orders()[0].domain).toBe('lab');
    }
  );

  // Point this at Codify's local release root. No WHO assets are checked in.
  const release = process.env.CODIFY_WHO_INDEX_DIR;
  it.runIf(release)(
    'loads the real Codify WHO build and verifies the search contract',
    async () => {
      const path = join(release!, 'en');
      const manifest = JSON.parse(
        readFileSync(join(path, 'manifest.json'), 'utf8')
      );
      urls.set('/who/en/manifest.json', JSON.stringify(manifest));
      urls.set(
        '/who/en/condition.mcdx',
        readFileSync(join(path, 'condition.mcdx'))
      );
      const { ready, search } = await load('/who/en');
      expect(ready.catalogRelease).toBe(manifest.catalogRelease);
      expect(search('J45').map((r) => r.fullcode)).toEqual([
        'J45',
        'J45.0',
        'J45.1',
        'J45.8',
        'J45.9',
      ]);
      for (const [query, code] of Object.entries({
        j450: 'J45.0',
        'J45.0': 'J45.0',
        'low back pain': 'M54.5',
        'Z57.0': 'Z57.0',
        Y96: 'Y96',
        E11: 'E11',
      })) {
        expect(search(query)[0]).toMatchObject({
          fullcode: code,
          catalogRelease: manifest.catalogRelease,
        });
      }
      for (const code of ['E11.9', 'J45.20']) {
        expect(search(code).some((r) => r.fullcode === code)).toBe(false);
      }
    }
  );
});
