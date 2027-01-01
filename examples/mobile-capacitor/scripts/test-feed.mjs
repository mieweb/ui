import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const sha = '1'.repeat(40);
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'mobile-feed-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = (file) => join(root, file);
  const write = (file, data) => writeFileSync(path(file), data);
  const read = (file) => readFileSync(path(file), 'utf8');
  const catalog = () => JSON.parse(read('feed/catalog.json'));
  for (const dir of ['dist', 'scripts', 'native']) mkdirSync(path(dir));
  for (const file of ['bundle.mjs', 'runtime.mjs', 'ios.mjs']) {
    copyFileSync(join(import.meta.dirname, file), path('scripts/' + file));
  }
  for (const file of ['package-lock.json', 'capacitor.config.json']) {
    copyFileSync(join(import.meta.dirname, '..', file), path(file));
  }
  write('native/Host.swift', '// native');
  write(
    'dist/index.html',
    `<meta name="mobile-build-commit" content="${sha}" />`
  );
  write(
    'dist/storybook.html',
    `<meta name="storybook-build-commit" content="${sha}" />`
  );
  write('dist/iframe.html', '<body></body>');
  write('dist/index.json', '{}');
  for (const dir of ['playground-assets', 'kerebron-wasm']) {
    mkdirSync(path('dist/' + dir));
    write(`dist/${dir}/test.js`, 'test');
  }
  const env = {
    ...process.env,
    MOBILE_PR: '45',
    MOBILE_SHA: sha,
    MOBILE_TITLE: 'Test 🌐',
    MOBILE_AUTHOR: 'tester',
  };
  const run = (...args) =>
    execFileSync(process.execPath, args, {
      cwd: root,
      env,
      stdio: 'pipe',
      encoding: 'utf8',
    });
  const bundle = () => run('scripts/bundle.mjs', 'build');
  const feed = (command, dir = 'feed', key = 'key.pem') =>
    run(
      join(import.meta.dirname, 'feed.mjs'),
      command,
      dir,
      key,
      ...(command === 'add' ? ['build'] : [])
    );
  return { path, write, read, catalog, env, bundle, feed };
}

test('publishes a signed archive and replaces the same PR while preserving other entries', (t) => {
  const { path, read, catalog, env, bundle, feed } = fixture(t);
  const raw = Buffer.from(feed('init').trim(), 'base64');
  assert.equal(raw.length, 32);
  assert.equal(statSync(path('key.pem')).mode & 0o777, 0o600);
  const key = createPublicKey({
    format: 'jwk',
    key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') },
  });
  bundle();
  feed('add');
  const [{ payload, signature }] = catalog();
  const data = Buffer.from(payload, 'base64');
  assert(verify(null, data, key, Buffer.from(signature, 'base64')));
  const build = JSON.parse(data);
  const zip = readFileSync(path(`feed/${build.sha256}.zip`));
  assert.equal(createHash('sha256').update(zip).digest('hex'), build.sha256);
  assert.equal(zip.length, build.bytes);
  assert.equal(build.pr, 45);
  assert.equal(build.title, env.MOBILE_TITLE);
  assert.equal(build.runtime, read('build/runtime.txt').trim());
  // A publisher can extend a downloaded catalog without older ZIPs.
  rmSync(path(`feed/${build.sha256}.zip`));
  env.MOBILE_PR = '0';
  feed('add');
  env.MOBILE_PR = '45';
  env.MOBILE_TITLE = 'Updated';
  feed('add');
  assert.deepEqual(
    catalog().map(
      ({ payload }) => JSON.parse(Buffer.from(payload, 'base64')).title
    ),
    ['Updated', 'Test 🌐']
  );
});

test('rejects key overwrite, keys inside feed, tampering, wrong commits and corrupt archives', (t) => {
  const { write, read, catalog, env, bundle, feed } = fixture(t);
  assert.throws(() => feed('init', 'bad', 'bad/key.pem'), /outside the feed/);
  feed('init');
  const original = read('key.pem');
  assert.throws(() => feed('init', 'another-feed'), /EEXIST/);
  assert.equal(read('key.pem'), original);
  bundle();
  env.MOBILE_SHA = 'a'.repeat(40);
  assert.throws(() => feed('add'), /Wrong build commit/);
  env.MOBILE_SHA = sha;
  feed('add');
  const [entry] = catalog();
  entry.payload = Buffer.from('{}').toString('base64');
  write('feed/catalog.json', JSON.stringify([entry]));
  assert.throws(() => feed('add'), /Invalid catalog signature/);
  write('feed/catalog.json', '[]');
  write('build/bundle.zip', 'corrupt');
  assert.throws(() => feed('add'));
  assert.deepEqual(catalog(), []);
});

test('signing rejects symlinks, an incomplete catalog and stale Storybook revisions', (t) => {
  const { path, write, catalog, bundle, feed } = fixture(t);
  feed('init');
  symlinkSync('index.html', path('dist/link'));
  bundle();
  assert.throws(() => feed('add'), /regular files/);
  rmSync(path('dist/link'));
  write(
    'dist/storybook.html',
    `<meta name="storybook-build-commit" content="${'2'.repeat(40)}" />`
  );
  bundle();
  assert.throws(() => feed('add'), /Wrong build commit in storybook.html/);
  rmSync(path('dist/index.json'));
  bundle();
  assert.throws(() => feed('add'), /Missing index.json/);
  assert.deepEqual(catalog(), []);
});

test('runtime tracks Swift and Pulse changes independently from web assets', (t) => {
  const { write, read, bundle } = fixture(t);
  const fingerprint = () => {
    bundle();
    return read('build/runtime.txt');
  };
  const first = fingerprint();
  assert.match(first.trim(), /^ios-[a-f0-9]{64}$/);
  const config = JSON.parse(read('capacitor.config.json'));
  write('capacitor.config.json', JSON.stringify(config));
  assert.equal(fingerprint(), first);
  write('dist/index.json', '{"stories":{}}');
  assert.equal(fingerprint(), first);
  write('native/Host.swift', '// updated');
  const second = fingerprint();
  assert.notEqual(second, first);
  const lock = JSON.parse(read('package-lock.json'));
  lock.packages['node_modules/@mieweb/pulse-embed'].version = 'next';
  write('package-lock.json', JSON.stringify(lock));
  assert.notEqual(fingerprint(), second);
});
