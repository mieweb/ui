import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { it } from 'vitest';

it('packages default declarations without requiring the optional eSheet peer', async () => {
  try {
    await promisify(execFile)(
      process.execPath,
      ['--test', resolve('tests/packaging/optional-esheet.regression.mjs')],
      {
        maxBuffer: 4 * 1024 * 1024,
      }
    );
  } catch (error) {
    throw new Error(
      `Optional eSheet packaging regression failed:\n${error.stdout ?? ''}\n${error.stderr ?? ''}`,
      { cause: error }
    );
  }
}, 300_000);
