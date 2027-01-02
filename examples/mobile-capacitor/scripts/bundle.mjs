import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { nativeRuntime } from './runtime.mjs';

if (process.argv.length !== 3)
  throw new Error('Usage: node scripts/bundle.mjs <outDir>');
const dist = resolve(import.meta.dirname, '../dist');
const out = resolve(process.argv[2]);
if (out === dist || out.startsWith(dist + '/'))
  throw new Error('Choose an output directory outside dist');
const runtime = nativeRuntime();
mkdirSync(out, { recursive: true });
// Always start a new archive. Updating an existing one retains deleted assets.
const staging = mkdtempSync(`${out}/.bundle-`);
try {
  const zip = `${staging}/bundle.zip`;
  execFileSync('zip', ['-qXDry', '-MM', zip, '.'], { cwd: dist });
  renameSync(zip, `${out}/bundle.zip`);
  writeFileSync(`${out}/runtime.txt`, runtime + '\n');
} finally {
  rmSync(staging, { recursive: true, force: true });
}
