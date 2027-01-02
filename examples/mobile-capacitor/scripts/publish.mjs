import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

if (process.argv.length !== 3)
  throw new Error('Usage: node scripts/publish.mjs <bundleDir>');
const env = process.env;
const bucket = env.MOBILE_BUCKET;
assert(
  bucket && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket),
  'Invalid MOBILE_BUCKET'
);
assert(
  /^https:\/\/[a-z0-9-]+\.r2\.cloudflarestorage\.com\/?$/.test(
    env.AWS_ENDPOINT_URL_S3
  ),
  'Invalid R2 endpoint'
);
for (const name of [
  'MOBILE_SIGNING_KEY',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
]) {
  assert(env[name]?.trim(), `Missing ${name}`);
}

// Pass each child only the inputs it needs. Never echo CLI stderr or PR metadata.
function aws(operation, key, ...args) {
  const command = ['s3api', operation, '--bucket', bucket, '--key', key];
  const result = spawnSync('aws', [...command, ...args], {
    encoding: 'utf8',
    env: {
      PATH: env.PATH,
      AWS_ACCESS_KEY_ID: env.AWS_ACCESS_KEY_ID,
      AWS_SECRET_ACCESS_KEY: env.AWS_SECRET_ACCESS_KEY,
      AWS_ENDPOINT_URL_S3: env.AWS_ENDPOINT_URL_S3,
      AWS_DEFAULT_REGION: 'auto',
      AWS_DEFAULT_OUTPUT: 'json',
      AWS_PAGER: '',
      AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required',
    },
  });
  if (result.status === 0) return result.stdout;
  if (
    operation === 'put-object' &&
    /\(PreconditionFailed\)/.test(result.stderr)
  ) {
    if (key.endsWith('.zip')) return null;
    throw new Error(
      'Catalog changed during publication. Retry with the current catalog.'
    );
  }
  throw new Error(`AWS CLI failed to ${operation} ${key}`);
}

function get(key, path, limit) {
  // Request one extra byte so the validator detects a truncated oversized file.
  return aws('get-object', key, '--range', `bytes=0-${limit}`, path);
}

function put(key, type, cache, condition, tag) {
  const headers = ['--content-type', type, '--cache-control', cache];
  const args = ['--body', join(feed, key), ...headers, condition, tag];
  return aws('put-object', key, ...args);
}

const root = mkdtempSync(join(tmpdir(), 'mobile-publish-'));
const feed = join(root, 'feed');
const key = join(root, 'private.pem');
const catalog = join(feed, 'catalog.json');
try {
  mkdirSync(feed);
  // Bootstrap separately with feed.mjs init. A missing catalog must stop publication.
  const metadata = get('catalog.json', catalog, 1024 ** 2);
  const { ETag } = JSON.parse(metadata);
  assert(
    typeof ETag === 'string' && /^"[A-Za-z0-9._-]+"$/.test(ETag),
    'Missing or invalid catalog ETag'
  );

  writeFileSync(key, env.MOBILE_SIGNING_KEY, { flag: 'wx', mode: 0o600 });
  const signer = join(import.meta.dirname, 'feed.mjs');
  const signed = spawnSync(
    process.execPath,
    [signer, 'add', feed, key, resolve(process.argv[2])],
    {
      env: {
        PATH: env.PATH,
        MOBILE_PR: env.MOBILE_PR,
        MOBILE_SHA: env.MOBILE_SHA,
        MOBILE_TITLE: env.MOBILE_TITLE,
        MOBILE_AUTHOR: env.MOBILE_AUTHOR,
      },
    }
  );
  rmSync(key);
  assert(
    signed.status === 0,
    'Catalog or bundle validation and signing failed'
  );

  // feed.mjs puts the newly signed entry first and stages its verified ZIP.
  const [entry] = JSON.parse(readFileSync(catalog));
  const { sha256, bytes } = JSON.parse(Buffer.from(entry.payload, 'base64'));
  const archive = sha256 + '.zip';
  const created = put(
    archive,
    'application/zip',
    'public, max-age=31536000, immutable',
    '--if-none-match',
    '*'
  );
  if (created === null) {
    // After a catalog conflict the ZIP may already exist. Verify before reuse.
    const existing = join(root, 'existing.zip');
    get(archive, existing, bytes);
    const digest = createHash('sha256')
      .update(readFileSync(existing))
      .digest('hex');
    assert(digest === sha256, 'Existing archive does not match its name');
  }
  put('catalog.json', 'application/json', 'no-store', '--if-match', ETag);
  console.log(`Published ${archive} and catalog.json`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
