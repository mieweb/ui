import { access, cp, readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const source = '../../storybook-static';
await cp('node_modules/@kerebron/wasm/assets', 'dist/kerebron-wasm', {
  recursive: true,
});
if (process.argv.includes('--catalog')) {
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  const entry = await readFile('dist/index.html', 'utf8');
  await writeFile(
    'dist/index.html',
    entry.replace(
      '<head>',
      `<head><meta name="mobile-build-commit" content="${sha}" />`
    )
  );
  // The manager and preview must share a directory. Some stories also load
  // root-relative assets, so give only the manager a new filename.
  for (const name of ['index.html', 'index.json', 'iframe.html']) {
    await access(`${source}/${name}`);
  }
  for (const name of await readdir(source)) {
    if (name === 'kerebron-wasm') continue;
    const file = `${source}/${name}`;
    if (name === 'index.html' || name === 'iframe.html') {
      // Keep the packaged catalog offline, including the hosted assistant,
      // analytics, remote fonts and any network-backed demo requests.
      const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'">`;
      const html = await readFile(file, 'utf8');
      if (!html.includes('<head>')) throw new Error(`Missing head in ${file}`);
      await writeFile(
        name === 'index.html' ? 'dist/storybook.html' : 'dist/iframe.html',
        html.replace('<head>', `<head>${policy}`)
      );
    } else {
      await cp(file, `dist/${name}`, {
        recursive: true,
        force: false,
        errorOnExist: true,
      });
    }
  }
}
