import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  createHash,
  createPrivateKey,
  generateKeyPairSync,
  randomUUID,
  sign,
  verify,
} from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';

const [command, dir, keyPath, bundleDir] = process.argv.slice(2);
const feed = resolve(dir ?? '.');
const catalog = `${feed}/catalog.json`;
const maxZip = 128 * 1024 ** 2;
const maxCatalog = 1024 ** 2;

function checkKeyLocation() {
  const parent = realpathSync(dirname(keyPath));
  const root = realpathSync(feed);
  assert(
    parent !== root && !parent.startsWith(root + '/'),
    'Keep the signing key outside the feed'
  );
}

function init() {
  mkdirSync(feed, { recursive: true });
  checkKeyLocation();
  assert(!existsSync(catalog), 'Feed already exists');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  writeFileSync(keyPath, privateKey.export({ format: 'pem', type: 'pkcs8' }), {
    flag: 'wx',
    mode: 0o600,
  });
  writeFileSync(catalog, '[]\n', { flag: 'wx' });
  // The native host imports a raw 32-byte public key, not an SPKI container.
  const { x } = publicKey.export({ format: 'jwk' });
  console.log(Buffer.from(x, 'base64url').toString('base64'));
}

function checkFile(path, limit) {
  const file = lstatSync(path);
  assert(
    file.isFile() && file.size > 0 && file.size <= limit,
    `Invalid or oversized file: ${path}`
  );
}

// Inspect Info-ZIP's long listing before testing CRCs or reading any HTML.
// Never unpack a PR artifact into the signing runner's filesystem.
function inspectZip(zip, sha) {
  const unzip = (...args) =>
    execFileSync('unzip', args, {
      encoding: 'utf8',
      maxBuffer: 4 * 1024 ** 2,
      timeout: 60_000,
      env: { ...process.env, LC_ALL: 'C' },
    });
  const [, header, ...lines] = unzip('-Z', '-lT', zip).trimEnd().split('\n');
  lines.pop(); // totals
  assert(
    lines.length <= 10000 && header.endsWith(`entries: ${lines.length}`),
    'Invalid ZIP entry count'
  );
  const names = new Set();
  const paths = new Set();
  let expanded = 0;
  for (const line of lines) {
    // Unix permissions, ZIP version, OS, original size, flags, compressed
    // size, compression, timestamp, filename. Only store/deflate are supported.
    const entry =
      /^-\S+\s+\S+ unx\s+(\d+) [bt]\S\s+\d+ (?:stor|def\w) \S+ (.+)$/.exec(
        line
      );
    assert(entry, 'Expected unencrypted regular files from scripts/bundle.mjs');
    const [, bytes, name] = entry;
    const key = name.toLowerCase();
    assert(
      !names.has(key) &&
        !/[\\:\p{Cc}]/u.test(name) &&
        !name.split('/').some((part) => !part || part === '.' || part === '..'),
      'Unsafe or duplicate ZIP path'
    );
    assert(Number(bytes) <= maxZip, 'ZIP entry exceeds 128 MiB');
    names.add(key);
    paths.add(name);
    expanded += Number(bytes);
  }
  assert(expanded <= 512 * 1024 ** 2, 'ZIP expands beyond 512 MiB');
  for (const path of [
    'index.html',
    'storybook.html',
    'index.json',
    'iframe.html',
  ]) {
    assert(paths.has(path), `Missing ${path}`);
  }
  for (const prefix of ['playground-assets/', 'kerebron-wasm/']) {
    assert(
      [...paths].some((path) => path.startsWith(prefix)),
      `Missing ${prefix}`
    );
  }
  unzip('-tqq', zip);
  for (const [file, prefix] of [
    ['index.html', 'mobile'],
    ['storybook.html', 'storybook'],
  ]) {
    const tag = `<meta name="${prefix}-build-commit" content="`;
    const [, value, duplicate] = unzip('-p', zip, file).split(tag);
    assert(
      !duplicate && value?.startsWith(`${sha}"`),
      `Wrong build commit in ${file}`
    );
  }
}

function validate(build) {
  assert(Number.isSafeInteger(build.pr) && build.pr >= 0, 'Invalid PR number');
  assert.match(build.sha, /^[a-f0-9]{40}$/);
  assert.match(build.runtime, /^ios-[a-f0-9]{64}$/);
  assert.match(build.sha256, /^[a-f0-9]{64}$/);
  for (const text of [build.title, build.author]) {
    assert(
      typeof text === 'string' &&
        text.trim() &&
        text.length <= 256 &&
        !/\p{Cc}/u.test(text),
      'Invalid title or author'
    );
  }
  assert(
    Number.isInteger(build.bytes) && build.bytes > 0 && build.bytes <= maxZip,
    'Invalid ZIP size'
  );
  assert(
    typeof build.builtAt === 'string' &&
      Number.isFinite(Date.parse(build.builtAt)),
    'Invalid build time'
  );
}

function readCatalog(key) {
  checkFile(catalog, maxCatalog);
  const entries = JSON.parse(readFileSync(catalog, 'utf8'));
  assert(Array.isArray(entries) && entries.length <= 256, 'Invalid catalog');
  return entries.map((entry) => {
    const payload = Buffer.from(entry.payload, 'base64');
    const signature = Buffer.from(entry.signature, 'base64');
    assert(
      payload.toString('base64') === entry.payload &&
        signature.toString('base64') === entry.signature,
      'Invalid base64'
    );
    if (key)
      assert(
        verify(null, payload, key, signature),
        'Invalid catalog signature'
      );
    const build = JSON.parse(payload);
    validate(build);
    return { build, entry };
  });
}

function add() {
  checkKeyLocation();
  const key = createPrivateKey(readFileSync(keyPath));
  assert.equal(key.asymmetricKeyType, 'ed25519');
  const previous = readCatalog(key);
  const { MOBILE_PR, MOBILE_SHA, MOBILE_TITLE, MOBILE_AUTHOR } = process.env;
  assert.match(MOBILE_PR, /^(0|[1-9]\d*)$/);
  const zip = resolve(bundleDir, 'bundle.zip');
  const runtime = resolve(bundleDir, 'runtime.txt');
  checkFile(zip, maxZip);
  checkFile(runtime, 128);

  const staged = `${feed}/.${randomUUID()}`;
  try {
    // Check, hash and publish the very same copy.
    copyFileSync(zip, staged);
    const data = readFileSync(staged);
    const build = {
      pr: Number(MOBILE_PR),
      sha: MOBILE_SHA,
      title: MOBILE_TITLE,
      author: MOBILE_AUTHOR,
      runtime: readFileSync(runtime, 'utf8').trim(),
      sha256: createHash('sha256').update(data).digest('hex'),
      bytes: data.length,
      builtAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    };
    validate(build);
    inspectZip(staged, build.sha);
    const payload = Buffer.from(JSON.stringify(build));
    const entries = [
      {
        payload: payload.toString('base64'),
        signature: sign(null, payload, key).toString('base64'),
      },
      ...previous
        .filter((old) => old.build.pr !== build.pr)
        .map((old) => old.entry),
    ];
    const output = JSON.stringify(entries) + '\n';
    assert(
      entries.length <= 256 && Buffer.byteLength(output) <= maxCatalog,
      'Catalog full'
    );
    renameSync(staged, `${feed}/${build.sha256}.zip`);
    writeFileSync(staged, output, { flag: 'wx' });
    renameSync(staged, catalog);
  } finally {
    rmSync(staged, { force: true });
  }
}

function serve() {
  createServer((request, response) => {
    try {
      const index = request.url === '/catalog.json';
      const allowed = readCatalog().some(
        ({ build }) => request.url === `/${build.sha256}.zip`
      );
      assert((index || allowed) && ['GET', 'HEAD'].includes(request.method));
      const path = feed + request.url;
      checkFile(path, index ? maxCatalog : maxZip);
      response.writeHead(200, {
        'Content-Type': index ? 'application/json' : 'application/zip',
        'Cache-Control': 'no-store',
        'Content-Length': lstatSync(path).size,
      });
      if (request.method === 'HEAD') response.end();
      else
        createReadStream(path)
          .on('error', () => response.destroy())
          .pipe(response);
    } catch {
      response.writeHead(404).end();
    }
  }).listen(4199, '127.0.0.1', () =>
    console.log('http://127.0.0.1:4199/catalog.json')
  );
}

if (command === 'init' && process.argv.length === 5) init();
else if (command === 'add' && process.argv.length === 6) add();
else if (command === 'serve' && process.argv.length === 4) serve();
else
  throw new Error(
    'Usage: feed.mjs init <feedDir> <keyPath> | add <feedDir> <keyPath> <bundleDir> | serve <feedDir>'
  );
