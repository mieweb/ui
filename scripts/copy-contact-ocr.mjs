// Package the worker, its two CPU builds and the language models under one origin.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { gunzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const output = resolve(process.argv[2]);
const runtime = dirname(require.resolve('tesseract-wasm'));
mkdirSync(output, { recursive: true });
for (const file of [
  'tesseract-worker.js',
  'tesseract-core.wasm',
  'tesseract-core-fallback.wasm',
]) {
  copyFileSync(join(runtime, file), join(output, file));
}
for (const language of ['eng', 'ara']) {
  const data = dirname(require.resolve(`@tesseract.js-data/${language}`));
  const filename = `${language}.traineddata`;
  const compressed = readFileSync(
    join(data, '4.0.0_best_int', filename + '.gz')
  );
  writeFileSync(join(output, filename), gunzipSync(compressed));
}
copyFileSync(
  join(runtime, '../LICENSE.md'),
  join(output, 'LICENSE-tesseract-wasm.md')
);
copyFileSync(
  new URL('./contact-ocr-notices.txt', import.meta.url),
  join(output, 'NOTICES.txt')
);
