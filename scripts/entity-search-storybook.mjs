import { execFileSync } from 'node:child_process';

const [target, command, ...options] = process.argv.slice(2);
if (
  !['ehr', 'device'].includes(target) ||
  !['dev', 'build'].includes(command)
) {
  throw new Error(
    'Usage: entity-search-storybook.mjs <ehr|device> <dev|build>'
  );
}

// Package scripts receive pnpm's JS entry point, including on Windows where
// execFileSync cannot launch the pnpm.cmd shell shim without a shell.
const pnpm = process.env.npm_execpath;
if (!pnpm || !/(?:^|[\\/])pnpm\.(?:c?js|mjs)$/iu.test(pnpm)) {
  throw new Error(
    'Run this script through pnpm so npm_execpath points to pnpm JS.'
  );
}
const env = { ...process.env, ENTITY_SEARCH_STORYBOOK: target };
execFileSync(process.execPath, [pnpm, 'run', 'prestorybook'], {
  stdio: 'inherit',
  env,
});
const args =
  command === 'dev'
    ? ['dev', '--port', target === 'ehr' ? '6007' : '6008']
    : ['build', '--output-dir', `storybook-static-${target}`];
execFileSync(
  process.execPath,
  [pnpm, 'exec', 'storybook', ...args, ...options],
  {
    stdio: 'inherit',
    env,
  }
);
