import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(
  new URL('./entity-search-storybook.mjs', import.meta.url),
  'utf8'
).replace("import { execFileSync } from 'node:child_process';", '');

function run(
  args,
  npmExecpath,
  { platform = 'linux', failPrebuild = false } = {}
) {
  const calls = [];
  const process = {
    argv: ['node', 'entity-search-storybook.mjs', ...args],
    execPath:
      platform === 'win32'
        ? 'C:\\Program Files\\nodejs\\node.exe'
        : '/usr/bin/node',
    platform,
    env: { npm_execpath: npmExecpath, KEEP_ME: 'inherited' },
  };
  const execute = () =>
    runInNewContext(source, {
      process,
      execFileSync: (...call) => {
        calls.push(call);
        if (failPrebuild) throw new Error('prebuild failed');
      },
    });
  return { calls, process, execute };
}

for (const [platform, entry] of [
  ['linux', '/tools/pnpm/bin/pnpm.cjs'],
  ['win32', 'C:\\Program Files\\pnpm\\bin\\pnpm.cjs'],
]) {
  for (const target of ['ehr', 'device']) {
    for (const command of ['dev', 'build']) {
      test(`${platform}: ${target} ${command} runs prebuild and forwards arguments without a shell`, () => {
        const { calls, process, execute } = run(
          [
            target,
            command,
            '--test-option',
            'value with spaces & shell characters',
          ],
          entry,
          { platform }
        );
        execute();
        assert.equal(calls.length, 2);
        const expected = [
          [entry, 'run', 'prestorybook'],
          [
            entry,
            'exec',
            'storybook',
            ...(command === 'dev'
              ? ['dev', '--port', target === 'ehr' ? '6007' : '6008']
              : ['build', '--output-dir', `storybook-static-${target}`]),
            '--test-option',
            'value with spaces & shell characters',
          ],
        ];
        for (const [index, [executable, args, options]] of calls.entries()) {
          assert.equal(executable, process.execPath);
          assert.deepEqual(Array.from(args), expected[index]);
          assert.equal(options.stdio, 'inherit');
          assert.equal(options.shell, undefined);
          assert.equal(options.env.ENTITY_SEARCH_STORYBOOK, target);
          assert.equal(options.env.KEEP_ME, 'inherited');
        }
        assert.equal(calls[0][2].env, calls[1][2].env);
        assert.equal(process.env.ENTITY_SEARCH_STORYBOOK, undefined);
      });
    }
  }
}

test('prebuild failure prevents starting Storybook', () => {
  const { calls, execute } = run(['ehr', 'dev'], '/tools/pnpm.cjs', {
    failPrebuild: true,
  });
  assert.throws(execute, /prebuild failed/);
  assert.equal(calls.length, 1);
});

for (const entry of [undefined, '/tools/npm-cli.js', 'C:\\tools\\pnpm.cmd']) {
  test(`rejects a missing or non-JS pnpm entry: ${entry}`, () => {
    const { calls, execute } = run(['device', 'build'], entry);
    assert.throws(execute, /Run this script through pnpm/);
    assert.equal(calls.length, 0);
  });
}

for (const args of [[], ['other', 'dev'], ['ehr', 'other']]) {
  test(`rejects invalid CLI arguments: ${args.join(' ')}`, () => {
    const { calls, execute } = run(args, '/tools/pnpm.cjs');
    assert.throws(execute, /Usage:/);
    assert.equal(calls.length, 0);
  });
}
