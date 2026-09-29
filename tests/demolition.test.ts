import { expect, it } from 'vitest';
import { newGame, parseSave, removeBuilding, serializeGame } from '../src/engine';
import { RESOURCES } from '../src/types';

it('does not consume inventory as a negative refund when a paused warehouse leaves the island over capacity', () => {
  const state = newGame('demolition-regression');
  const home = state.islands[0];
  for (const resource of RESOURCES) home.inventory[resource] = 0;
  home.inventory.wood = 1000;
  home.buildings.find(building => building.type === 'warehouse')!.enabled = false;
  const lumberyard = home.buildings.find(building => building.type === 'lumberyard')!;
  const before = { ...home.inventory };
  expect(removeBuilding(state, home.id, lumberyard.id).ok).toBe(true);
  expect(home.inventory).toEqual(before);
  expect(home.buildings.some(building => building.id === lumberyard.id)).toBe(false);
  expect(parseSave(serializeGame(state))).toEqual(state);
});

it('removes a paused warehouse without pretending it removes another 600 units of capacity', () => {
  const state = newGame();
  const home = state.islands[0];
  const warehouse = home.buildings.find(building => building.type === 'warehouse')!;
  warehouse.enabled = false;
  const before = { ...home.inventory };
  expect(removeBuilding(state, home.id, warehouse.id).ok).toBe(true);
  for (const resource of RESOURCES) expect(home.inventory[resource]).toBeGreaterThanOrEqual(before[resource]);
  expect(parseSave(serializeGame(state))).toEqual(state);
});

it('still protects the last harbor even when that harbor is paused', () => {
  const state = newGame();
  const home = state.islands[0];
  const harbor = home.buildings.find(building => building.type === 'harbor')!;
  harbor.enabled = false;
  const before = serializeGame(state);
  expect(removeBuilding(state, home.id, harbor.id).ok).toBe(false);
  expect(serializeGame(state)).toBe(before);
});
