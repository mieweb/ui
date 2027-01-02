import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, verify } from 'node:crypto';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// Run a local aws executable against files in a temporary bucket.
function fakeAws() {
  const fs = require('node:fs');
  const assert = require('node:assert/strict');
  const [, , service, operation, ...args] = process.argv;
  const option = (flag) => args[args.indexOf(flag) + 1];
  const key = option('--key');
  const object = 'bucket/' + key;
  assert.equal(service, 's3api');
  assert.equal(option('--bucket'), 'ui-test');
  assert.equal(process.env.MOBILE_SIGNING_KEY, undefined);
  assert.equal(process.env.AWS_SECRET_ACCESS_KEY, 'secret-value');
  assert.equal(process.env.AWS_DEFAULT_REGION, 'auto');
  assert.equal(
    process.env.AWS_ENDPOINT_URL_S3,
    'https://test.r2.cloudflarestorage.com'
  );
  assert.doesNotMatch(args.join(' '), /secret-value|access-value|PRIVATE KEY/);
  fs.appendFileSync('calls', operation + ' ' + key + '\n');
  const conflict = () => {
    console.error(
      'An error occurred (PreconditionFailed) when calling PutObject'
    );
    process.exit(254);
  };
  if (operation === 'get-object') {
    if (!fs.existsSync(object)) {
      console.error('Access denied', process.env.AWS_SECRET_ACCESS_KEY);
      process.exit(254);
    }
    fs.copyFileSync(object, args.at(-1));
    console.log(
      JSON.stringify({ ETag: fs.existsSync('no-tag') ? '*' : '"revision-1"' })
    );
    return;
  }
  assert.equal(operation, 'put-object');
  if (key === 'catalog.json') {
    assert.equal(option('--if-match'), '"revision-1"');
    assert.equal(option('--cache-control'), 'no-store');
    if (fs.existsSync('race')) {
      fs.writeFileSync(object, '[]\n\n');
      conflict();
    }
  } else {
    assert.match(key, /^[a-f0-9]{64}\.zip$/);
    assert.equal(option('--if-none-match'), '*');
    if (fs.existsSync(object)) conflict();
  }
  fs.copyFileSync(option('--body'), object);
  console.log('{}');
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'test-publish-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = (name) => join(root, name);
  const write = (file, data = '') => writeFileSync(path(file), data);
  const read = (name) => readFileSync(path(name), 'utf8');
  const sha = '1'.repeat(40);
  // Isolate PATH so even a broken mock cannot fall through to the real CLI.
  mkdirSync(path('bin'));
  symlinkSync(process.execPath, path('bin/node'));
  const unzip = execFileSync('which', ['unzip'], { encoding: 'utf8' }).trim();
  symlinkSync(unzip, path('bin/unzip'));
  writeFileSync(
    path('bin/aws'),
    `#!/usr/bin/env node\n(${fakeAws.toString()})();`,
    { mode: 0o700 }
  );
  execFileSync(
    process.execPath,
    [join(import.meta.dirname, 'feed.mjs'), 'init', 'bucket', 'private.pem'],
    { cwd: root }
  );
  for (const dir of ['playground-assets', 'kerebron-wasm']) {
    mkdirSync(path(dir));
    write(dir + '/asset', 'fixture');
  }
  write('index.html', `<meta name="mobile-build-commit" content="${sha}">`);
  write(
    'storybook.html',
    `<meta name="storybook-build-commit" content="${sha}">`
  );
  write('iframe.html', 'test');
  write('index.json', '{}');
  write('runtime.txt', 'ios-' + 'b'.repeat(64));
  execFileSync(
    'zip',
    [
      '-qXDr',
      'bundle.zip',
      'index.html',
      'storybook.html',
      'iframe.html',
      'index.json',
      'playground-assets',
      'kerebron-wasm',
    ],
    { cwd: root }
  );
  const hash = createHash('sha256')
    .update(readFileSync(path('bundle.zip')))
    .digest('hex');
  const env = {
    PATH: path('bin'),
    MOBILE_SIGNING_KEY: read('private.pem'),
    MOBILE_AUTHOR: 'tester',
    MOBILE_PR: '0',
    MOBILE_SHA: sha,
    MOBILE_TITLE: 'Main',
    MOBILE_BUCKET: 'ui-test',
    AWS_ACCESS_KEY_ID: 'access-value',
    AWS_SECRET_ACCESS_KEY: 'secret-value',
    AWS_ENDPOINT_URL_S3: 'https://test.r2.cloudflarestorage.com',
    AWS_DEFAULT_REGION: 'auto',
  };
  const publish = () => {
    const result = spawnSync(
      process.execPath,
      [join(import.meta.dirname, 'publish.mjs'), '.'],
      { cwd: root, env, encoding: 'utf8' }
    );
    assert.doesNotMatch(
      result.stdout + result.stderr,
      /secret-value|access-value|PRIVATE KEY/
    );
    return result;
  };
  return { env, hash, path, read, write, publish };
}

test('signs the ZIP and publishes it before the conditional catalog update', (t) => {
  const { publish, read, path, hash, env } = fixture(t);
  const result = publish();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    read('calls'),
    `get-object catalog.json\nput-object ${hash}.zip\nput-object catalog.json\n`
  );
  const [entry] = JSON.parse(read('bucket/catalog.json'));
  const payload = Buffer.from(entry.payload, 'base64');
  assert(
    verify(
      null,
      payload,
      read('private.pem'),
      Buffer.from(entry.signature, 'base64')
    )
  );
  assert.equal(JSON.parse(payload).sha256, hash);
  assert.deepEqual(
    readFileSync(path('bucket/' + hash + '.zip')),
    readFileSync(path('bundle.zip'))
  );
  env.MOBILE_PR = '43';
  assert.equal(publish().status, 0);
  assert.deepEqual(
    JSON.parse(read('bucket/catalog.json')).map(
      (item) => JSON.parse(Buffer.from(item.payload, 'base64')).pr
    ),
    [43, 0]
  );
});

test('stops on a concurrent catalog update, then verifies the existing ZIP on retry', (t) => {
  const { publish, read, write, path, hash } = fixture(t);
  write('race');
  assert.match(publish().stderr, /Catalog changed/);
  assert.equal(read('bucket/catalog.json'), '[]\n\n');
  rmSync(path('race'));
  assert.equal(publish().status, 0);
  const catalog = read('bucket/catalog.json');
  write('bucket/' + hash + '.zip', 'corrupt');
  assert.match(publish().stderr, /Existing archive/);
  assert.equal(read('bucket/catalog.json'), catalog);
});

test('requires a bootstrapped, valid catalog and strong ETag before uploading', (t) => {
  const { publish, write, path, read } = fixture(t);
  rmSync(path('bucket/catalog.json'));
  assert.match(publish().stderr, /failed to get-object/);
  write('bucket/catalog.json', '[{}]');
  assert.match(publish().stderr, /validation/);
  write('bucket/catalog.json', '[]');
  write('no-tag');
  assert.match(publish().stderr, /invalid catalog ETag/);
  assert.doesNotMatch(read('calls'), /put-object/);
});

test('rejects a bucket path or a non-R2 destination', (t) => {
  const { publish, env } = fixture(t);
  env.MOBILE_BUCKET = 'ui-test/subdir';
  assert.match(publish().stderr, /Invalid MOBILE_BUCKET/);
  env.MOBILE_BUCKET = 'ui-test';
  env.AWS_ENDPOINT_URL_S3 += '.example.org';
  assert.match(publish().stderr, /Invalid R2 endpoint/);
});
