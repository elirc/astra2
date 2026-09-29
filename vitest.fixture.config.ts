import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/late-game.fixture.test.ts'], maxWorkers: 1, testTimeout: 30_000 },
});
