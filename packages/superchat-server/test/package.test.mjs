import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

test('the packed server installs alone and exposes the physical entries Meteor resolves', async (t) => {
  // Run outside the checkout so the UI and dev dependencies cannot mask missing files.
  const cwd = mkdtempSync(join(tmpdir(), 'superchat-consumer-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const tarball = execFileSync(
    'npm',
    ['pack', '--silent', '--ignore-scripts', '--pack-destination', cwd],
    { encoding: 'utf8' }
  ).trim();
  writeFileSync(join(cwd, 'package.json'), '{"private":true}');
  execFileSync(
    'npm',
    [
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      './' + tarball,
    ],
    { cwd }
  );
  const modules = join(cwd, 'node_modules');
  assert.deepEqual(
    readdirSync(modules).filter((name) => !name.startsWith('.')),
    ['@mieweb']
  );
  assert.deepEqual(readdirSync(join(modules, '@mieweb')), ['superchat-server']);

  const root = join(modules, '@mieweb', 'superchat-server');
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const load = (file) => import(pathToFileURL(join(root, file)).href);
  const core = await load(manifest.main);
  const meteor = await load('meteor.js');
  assert.equal(typeof core.createSuperChatServer, 'function');
  assert.equal(typeof meteor.registerSuperChat, 'function');
  assert.equal(
    meteor.registerSuperChat,
    (await load(manifest.exports['./meteor'])).registerSuperChat
  );
});
