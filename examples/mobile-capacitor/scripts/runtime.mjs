import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const nativeModule =
  /^node_modules\/(@capacitor\/[^/]+|@mieweb\/(capacitor-pulse|mobile-builds|pulse-embed))$/;

// Only native inputs belong here. A changed UI package must still load on
// the same host, while a different Pulse client needs its matching plugin.
export function nativeRuntime() {
  const { packages } = JSON.parse(
    readFileSync(resolve(root, 'package-lock.json'))
  );
  const hash = createHash('sha256');
  for (const path of Object.keys(packages).sort()) {
    if (!nativeModule.test(path)) continue;
    const { version, integrity } = packages[path];
    hash.update(JSON.stringify([path, version, integrity]));
  }
  const files = ['capacitor.config.json', 'scripts/ios.mjs'];
  for (const file of readdirSync(resolve(root, 'native')).sort()) {
    if (file === 'package.json' || file.endsWith('.swift'))
      files.push(`native/${file}`);
  }
  for (const path of files) {
    const source = readFileSync(resolve(root, path), 'utf8');
    // Whitespace in the plugin manifest doesn't change the installed runtime.
    const value = path.endsWith('.json') ? JSON.parse(source) : source;
    hash.update(JSON.stringify([path, value]));
  }
  return `ios-${hash.digest('hex')}`;
}
