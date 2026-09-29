import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseSave } from '../src/engine';

// Fixture-gated: this case needs artifacts/late-game-save.json, which tests/progression.test.ts writes when it
// reaches victory. It runs only through `npm run test:fixture`, so the counted suite has no conditional.
describe('late-game fixture', () => {
  it('accepts the previously exported earned late-game fixture', () => {
    if (!existsSync('artifacts/late-game-save.json')) throw new Error('Run `npm test` first: progression.test.ts regenerates artifacts/late-game-save.json');
    const s = parseSave(readFileSync('artifacts/late-game-save.json', 'utf8'));
    expect(s.victory).toBe(true);
    expect(s.ships).toHaveLength(6);
    expect(s.islands.filter((i) => i.settled).reduce((n, i) => n + i.buildings.length, 0)).toBe(101);
  });
});
