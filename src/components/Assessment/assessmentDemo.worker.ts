/** Storybook only. Read the official English archive in the browser so the
 * public preview never has to redistribute a copy of the clinical catalog. */
import { setClinicalSource } from '../CodeLookup/codify.worker';
import { buildPreviewCatalog, archiveHash } from './assessmentDemoSource';

const archiveUrl = 'https://icdcdn.who.int/icd10/claml/icd102019en.xml.zip';

async function verifiedArchive() {
  const cache = await globalThis.caches
    ?.open('assessment-demo-' + archiveHash)
    .catch(() => undefined);
  const previous = await cache?.match(archiveUrl).catch(() => undefined);
  const response =
    previous ??
    (await fetch(archiveUrl, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    }));
  if (!response.ok) throw new Error('WHO download unavailable');
  const data = await response.arrayBuffer();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  if (hex !== archiveHash) {
    await cache?.delete(archiveUrl);
    throw new Error('Unexpected WHO archive');
  }
  if (!previous)
    await cache?.put(archiveUrl, new Response(data)).catch(() => {});
  return new Uint8Array(data);
}

setClinicalSource(async () => buildPreviewCatalog(await verifiedArchive()));
