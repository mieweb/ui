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
function directory(path: string) {
  return {
    getDirectoryHandle: (name: string) => directory(path + '/' + name),
    getFileHandle: (name: string) => ({
      getFile: () => ({ arrayBuffer: () => files.get(path + '/' + name) }),
      createSyncAccessHandle: () => ({
        truncate() {},
        flush() {},
        close() {},
        write: (bytes: Uint8Array) =>
          files.set(path + '/' + name, new Uint8Array(bytes).buffer),
      }),
    }),
  };
}
const fetchMock = vi.fn(async (url: string) => {
  const value = urls.get(url);
  if (!value) return new Response('', { status: 404 });
  return new Response(
    typeof value === 'string' ? value : new Uint8Array(value)
  );
});
beforeEach(() => {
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

async function load(whoBaseUrl?: string, domains?: string[]) {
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
      expect.objectContaining({ type: 'ready' })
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
