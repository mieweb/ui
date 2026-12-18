import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { parseShard } from '../CodeLookup/engine';
import { archiveHash, buildPreviewCatalog } from './assessmentDemoSource';

// Use the same approved local input and generated catalog as the worker tests.
// The public repo and CI never download or check in a WHO catalog.
const indexDir = process.env.CODIFY_WHO_INDEX_DIR;
const archive = process.env.CODIFY_WHO_ARCHIVE;
it.runIf(indexDir && archive)(
  'matches the Codify release, identifiers, titles and alias postings in the public demo',
  () => {
    const data = readFileSync(archive!);
    expect(createHash('sha256').update(data).digest('hex')).toBe(archiveHash);
    const preview = buildPreviewCatalog(data);
    const root = join(indexDir!, 'en');
    const manifest = JSON.parse(
      readFileSync(join(root, 'manifest.json'), 'utf8')
    );
    expect(manifest.sourceSha256).toBe(archiveHash);
    expect(preview.catalogRelease).toBe(manifest.catalogRelease);
    const raw = gunzipSync(readFileSync(join(root, 'condition.mcdx')));
    const built = parseShard(Uint8Array.from(raw).buffer);
    expect(preview.codetypes).toEqual(built.codetypes);
    const digest = (array: Uint8Array | Uint32Array | null) =>
      array && createHash('sha256').update(array).digest('hex');
    for (const key of [
      'codeBlob',
      'codeOffsets',
      'fullidBlob',
      'fullidOffsets',
      'labelBlob',
      'labelOffsets',
      'docCodetype',
      'tokenBlob',
      'tokenOffsets',
      'postStart',
      'postings',
      'docLen',
      'docFirstTok',
    ] as const) {
      expect(digest(preview[key]), key).toBe(digest(built[key]));
    }
  }
);
