import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

it('preserves cross-platform pnpm invocation and prebuild behavior', () => {
  expect(() =>
    execFileSync(
      process.execPath,
      ['--test', resolve('scripts/entity-search-storybook.regression.mjs')],
      { stdio: 'pipe' }
    )
  ).not.toThrow();
});
