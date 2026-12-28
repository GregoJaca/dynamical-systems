import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.ts'],
    exclude: ['tests/e2e.spec.ts'],
    testTimeout: 60_000,
    isolate: false,
    fileParallelism: false,
    maxWorkers: 1,
  },
});
