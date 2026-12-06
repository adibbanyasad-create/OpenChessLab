import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    testTimeout: 45_000,
    hookTimeout: 45_000,
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      include: [
        'src/server/**/*.ts',
        'src/shared/**/*.ts',
        // Client logic that runs without rendering. React components and pages are covered by
        // the Playwright suite, which runs in CI. Hooks such as useRemoteJob are also covered there.
        'src/client/benchmarkHistory.ts',
        'src/client/offlineEngine.ts',
        'src/client/onlineSync.ts',
        'src/client/api.ts',
      ],
      exclude: ['src/server/index.ts', 'src/server/desktop.ts'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 80 },
    },
  },
});
