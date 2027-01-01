import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

import { miewebUIPreset } from './tailwind-preset';

const commonjs = createRequire(import.meta.url)('./tailwind-preset.cjs');

describe.each([
  ['TypeScript', miewebUIPreset],
  ['CommonJS', commonjs],
] as const)('%s Tailwind 3 preset', (_, preset) => {
  it('keeps responsive portal, focus and button utilities available without scanning dependencies', () => {
    expect(preset.safelist).toEqual(
      expect.arrayContaining([
        'focus:z-[100]',
        'sr-only',
        'focus:not-sr-only',
        'focus:bg-primary-600',
        'focus:fixed',
        'focus:start-4',
        'focus:top-3',
        'focus:inline-flex',
        'focus:items-center',
        'focus:rounded-md',
        'focus:px-4',
        'focus:py-2',
        'focus:text-sm',
        'focus:font-semibold',
        'focus:text-white',
        'focus:shadow-lg',
        'focus:ring-primary-500',
        'focus:ring-2',
        'focus:outline-none',
        '[container-type:inline-size]',
        '[@container(min-width:42rem)]:table-cell',
        '[@container(min-width:42rem)]:items-center',
        '[@container(min-width:42rem)]:hidden',
        'motion-reduce:[&_*]:transition-none',
        '[overflow-wrap:anywhere]',
        'bg-emerald-500',
        'xl:grid-cols-4',
        'xl:grid-cols-5',
        'xl:grid-cols-6',
        'bg-warning-300',
        'active:shadow-glow',
        'active:translate-y-0',
        'bg-primary-200/40',
        'dark:bg-primary-700/20',
        'dark:via-neutral-900',
        'from-primary-800',
        'to-primary-950',
        'shadow-primary-500/20',
        'dark:data-[state=checked]:bg-primary-800',
      ])
    );
  });
  it('supplies a translucent background for the tonal primary badge', () => {
    expect(preset.safelist).toContain('bg-primary-500/10');
    expect(preset.theme.extend.backgroundColor).toMatchObject({
      'primary-500/10':
        'color-mix(in srgb, var(--mieweb-primary-500, #27aae1) 10%, transparent)',
    });
  });
});
