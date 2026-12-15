import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

import { miewebUIPreset } from './tailwind-preset';

const commonjs = createRequire(import.meta.url)('./tailwind-preset.cjs');

describe.each([
  ['TypeScript', miewebUIPreset],
  ['CommonJS', commonjs],
] as const)('%s Tailwind 3 preset', (_, preset) => {
  it('supplies a translucent background for the tonal primary badge', () => {
    expect(preset.safelist).toContain('bg-primary-500/10');
    expect(preset.theme.extend.backgroundColor).toMatchObject({
      'primary-500/10':
        'color-mix(in srgb, var(--mieweb-primary-500, #27aae1) 10%, transparent)',
    });
  });
});
