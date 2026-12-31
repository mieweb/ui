import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    exclude: [
      '**/node_modules/**',
      'dist/**',
      '.attic/**',
      'packages/datavis/**',
      'packages/esheet/**',
      'packages/superchat-server/**',
      'examples/superchat-lab/**',
      'artipod-sync/**',
      'tests/visual/**',
      '**/*.spec.ts',
    ],
    coverage: {
      reporter: ['text', 'json', 'json-summary', 'html'],
      exclude: [
        'node_modules/',
        'dist/',
        'packages/datavis/**',
        '.storybook/',
        'src/test/',
        '**/*.stories.tsx',
        '**/*.config.{ts,js}',
        '**/types.ts',
        '**/index.ts',
      ],
      thresholds: {
        global: {
          branches: 80,
          functions: 80,
          lines: 80,
          statements: 80,
        },
      },
    },
  },
  resolve: {
    alias: [
      // jsdom cannot drive ProseMirror (async kit mounts, no real
      // selection/measure), so every unit suite sees the legacy-backed
      // stand-in for the Kerebron TextAreaRich surface — which the
      // main-barrel Textarea now renders. The Kerebron engine itself is
      // verified in the browser (Storybook + visual tests).
      {
        find: /^.*\/TextAreaRichKerebron$/,
        replacement: resolve(
          __dirname,
          'src/test/textAreaRichKerebronStub.tsx'
        ),
      },
      ...['core', 'fields', 'adapters', 'renderer', 'builder'].map((pkg) => ({
        find: new RegExp(`^@esheet/${pkg}$`),
        replacement: resolve(
          __dirname,
          `packages/esheet/packages/${pkg}/src/index.ts`
        ),
      })),
      {
        find: /^@esheet\/styles$/,
        replacement: resolve(
          __dirname,
          'packages/esheet/packages/styles/src/index.ts'
        ),
      },
      {
        find: /^@mieweb\/ui\/components\/(.+)$/,
        replacement: `${resolve(__dirname, 'src/components')}/$1`,
      },
      {
        find: /^@mieweb\/ui\/styles\.css$/,
        replacement: resolve(__dirname, 'src/styles/base.css'),
      },
      {
        find: /^@mieweb\/ui\/utils$/,
        replacement: resolve(__dirname, 'src/utils/index.ts'),
      },
      {
        find: /^@mieweb\/ui$/,
        replacement: resolve(__dirname, 'src/index.ts'),
      },
      {
        find: '@',
        replacement: resolve(__dirname, 'src'),
      },
    ],
    dedupe: ['@mieweb/ui', 'lucide-react', 'react', 'react-dom'],
  },
});
