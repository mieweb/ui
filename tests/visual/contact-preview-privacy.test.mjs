import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

test('production preview head excludes replay before contact stories load', () => {
  expect(() =>
    execFileSync(
      process.execPath,
      [
        '--test',
        fileURLToPath(
          new URL('./contact-preview-privacy.regression.mjs', import.meta.url)
        ),
      ],
      { stdio: 'pipe' }
    )
  ).not.toThrow();
});
