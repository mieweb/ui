import { defineConfig } from 'vitest/config';

// Runs the validator in Node to prove it has no DOM dependency.
export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: [],
    include: ['src/prescribing/**/*.test.ts'],
  },
});
