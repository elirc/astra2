import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', 'tests/late-game.fixture.test.ts'],   // fixture-gated case runs via npm run test:fixture
    // Original source snapshots in docs are reading material, not another test suite.
    maxWorkers: 1,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
