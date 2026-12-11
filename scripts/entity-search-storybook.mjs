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

const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const env = { ...process.env, ENTITY_SEARCH_STORYBOOK: target };
execFileSync(pnpm, ['run', 'prestorybook'], { stdio: 'inherit', env });
const args =
  command === 'dev'
    ? ['dev', '--port', target === 'ehr' ? '6007' : '6008']
    : ['build', '--output-dir', `storybook-static-${target}`];
execFileSync(pnpm, ['exec', 'storybook', ...args, ...options], {
  stdio: 'inherit',
  env,
});
