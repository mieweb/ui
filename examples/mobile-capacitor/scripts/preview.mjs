// Build a specific checkout, including branches that predate this native picker.
// Never give this process publishing credentials. The checkout runs its own scripts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

const [, , checkout, output] = process.argv;
assert(
  checkout && output,
  'Usage: node scripts/preview.mjs <checkout> <output>'
);
const root = resolve(checkout);
const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
}).trim();
if (process.env.MOBILE_SHA)
  assert.equal(sha, process.env.MOBILE_SHA, 'Unexpected checkout');
const run = (cwd, command, ...args) =>
  execFileSync(command, args, {
    cwd,
    stdio: 'inherit',
    // Storybook otherwise records the synthetic pull_request merge commit.
    env: { ...process.env, GITHUB_SHA: sha, CF_PAGES_COMMIT_SHA: '' },
  });
const examples = join(root, 'examples');
const app = join(examples, 'mobile-capacitor');
run(root, 'pnpm', 'install', '--frozen-lockfile');
run(root, 'pnpm', 'build');
run(root, 'pnpm', 'build-storybook');
mkdirSync(examples, { recursive: true });
const legacy = !existsSync(join(app, 'scripts/runtime.mjs'));
const host = legacy ? mkdtempSync(join(examples, '.preview-')) : app;
try {
  if (legacy) {
    // Only borrow the harness. The package and the catalog come from the target.
    for (const file of [
      'package.json',
      'package-lock.json',
      '.npmrc',
      'capacitor.config.json',
      'index.html',
      'tsconfig.json',
      'src',
      'native',
      'scripts',
    ]) {
      cpSync(resolve(import.meta.dirname, '..', file), join(host, file), {
        recursive: true,
      });
    }
    // Never substitute newer components into an older PR. These fallbacks
    // affect only the temporary copy of the host.
    const hasExport = (entry, name) => {
      const path = join(root, 'dist', entry + '.d.ts');
      return existsSync(path) && readFileSync(path, 'utf8').includes(name);
    };
    if (!hasExport('pulse', 'createPulseAppCaptureAction')) {
      cpSync(
        join(host, 'scripts/legacy/Pulse.tsx'),
        join(host, 'src/Pulse.tsx')
      );
    }
    if (!hasExport('index', 'MessagesProvider')) {
      cpSync(
        join(host, 'scripts/legacy/CaptureMessages.tsx'),
        join(host, 'src/CaptureMessages.tsx')
      );
    }
  }
  run(host, 'npm', 'ci', '--ignore-scripts');
  run(host, 'npm', 'run', 'build');
  run(host, process.execPath, 'scripts/bundle.mjs', resolve(output));
} finally {
  if (legacy) rmSync(host, { recursive: true, force: true });
}
