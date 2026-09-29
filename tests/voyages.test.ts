import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { newGame, serializeGame } from '../src/engine';
import { VoyageRepository } from '../src/voyages';

let repository: VoyageRepository;
const connections: VoyageRepository[] = [];
const raw = () => serializeGame(newGame('repository-test'));
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  repository = await VoyageRepository.open('test-library');
  connections.push(repository);
});
afterEach(() => {
  connections.splice(0).forEach(connection => connection.close());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function anotherConnection() {
  const connection = await VoyageRepository.open('test-library');
  connections.push(connection);
  return connection;
}
async function inspectStore(store: string) {
  return new Promise<unknown[]>((resolve, reject) => {
    const opening = indexedDB.open('test-library', 1);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(store, 'readonly');
      const read = tx.objectStore(store).getAll();
      tx.oncomplete = () => { db.close(); resolve(read.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

describe('voyage records and snapshots', () => {
  it('creates a normalized title and an exact independent snapshot', async () => {
    const source = raw();
    const saved = await repository.create('  Before the farm  ', 'Hypothesis: more food', source);
    expect(saved.title).toBe('Before the farm');
    expect(saved.revision).toBe(1);
    expect(saved.id).toMatch(/^voyage-/);
    expect(saved).not.toHaveProperty('raw');
    const loaded = await repository.read(saved.id);
    expect(loaded.raw).toBe(source);
    loaded.state.gold = 0;
    expect((await repository.read(saved.id)).state.gold).toBe(900);
    expect(await repository.list()).toEqual([saved]);
  });

  it('edits details without changing the snapshot or its saved timestamp', async () => {
    const saved = await repository.create('Before', '', raw());
    const changed = await repository.edit(saved.id, 1, 'After review', 'The world is still the earlier world.');
    expect(changed.id).toBe(saved.id);
    expect(changed.revision).toBe(2);
    expect(changed.savedAt).toBe(saved.savedAt);
    expect(changed.createdAt).toBe(saved.createdAt);
    expect((await repository.read(saved.id)).raw).toBe(raw());
  });

  it('replaces only the snapshot and summary while preserving identity and notes', async () => {
    const saved = await repository.create('Experiment', 'Keep this explanation', raw());
    const next = newGame('different-world'); next.time = 121; next.nextEvent = 240;
    const changed = await repository.replace(saved.id, 1, serializeGame(next));
    expect(changed.title).toBe(saved.title);
    expect(changed.notes).toBe(saved.notes);
    expect(changed.day).toBe(2);
    expect(changed.seed).toBe('different-world');
    expect((await repository.read(saved.id)).state).toEqual(next);
  });

  it('returns a missing result instead of an empty or new world', async () => {
    await expect(repository.read('missing')).rejects.toMatchObject({ code: 'missing' });
    expect(await repository.list()).toEqual([]);
  });

  it('rejects malformed imports before creating any record or payload', async () => {
    expect(() => repository.create('Broken', '', '{bad')).toThrow('valid JSON');
    const state = newGame(); state.ships[0].home = 'island-999';
    expect(() => repository.create('Broken reference', '', serializeGame(state))).toThrow();
    expect(await inspectStore('voyages')).toEqual([]);
    expect(await inspectStore('snapshots')).toEqual([]);
  });

  it('bounds input and uses UTF-8 bytes rather than JavaScript character count', async () => {
    expect(() => repository.create(' ', '', raw())).toThrow();
    expect(() => repository.create('x'.repeat(81), '', raw())).toThrow();
    expect(() => repository.create('Title', 'x'.repeat(2001), raw())).toThrow();
    expect(() => repository.create('Line\nbreak', '', raw())).toThrow();
    const oversized = JSON.stringify({ ...newGame(), annotation: '海'.repeat(1_700_000) });
    expect(oversized.length).toBeLessThan(5_000_000);
    expect(() => repository.create('Big', '', oversized)).toThrow('5 MB');
    expect(await repository.list()).toEqual([]);
  });
});

describe('concurrency and atomic outcomes', () => {
  it('allows only one concurrent creator with the same normalized title', async () => {
    const other = await anotherConnection();
    const results = await Promise.allSettled([
      repository.create('Café', '', raw()), other.create(' CAFE\u0301 ', '', raw()),
    ]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect(await inspectStore('voyages')).toHaveLength(1);
    expect(await inspectStore('snapshots')).toHaveLength(1);
  });

  it('allows exactly one writer of a shared expected revision', async () => {
    const saved = await repository.create('Experiment', '', raw());
    const other = await anotherConnection();
    const results = await Promise.allSettled([
      repository.edit(saved.id, 1, 'Winner A', 'A'), other.edit(saved.id, 1, 'Winner B', 'B'),
    ]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(result => result.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason.code).toBe('conflict');
    const current = await repository.read(saved.id);
    expect(current.voyage.revision).toBe(2);
    expect(current.voyage.notes).toBe(current.voyage.title.endsWith('A') ? 'A' : 'B');
  });

  it('does not change metadata or payload after a stale replacement', async () => {
    const saved = await repository.create('Experiment', 'Original', raw());
    await repository.edit(saved.id, 1, 'Current', 'Accepted');
    await expect(repository.replace(saved.id, 1, serializeGame(newGame('loser')))).rejects.toMatchObject({ code: 'conflict' });
    const current = await repository.read(saved.id);
    expect(current.voyage.title).toBe('Current');
    expect(current.raw).toBe(raw());
  });

  it('rolls back an earlier metadata put when the payload write throws', async () => {
    const original = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function(this: IDBObjectStore, ...args) {
      if (this.name === 'snapshots') throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
      return original.apply(this, args);
    });
    await expect(repository.create('Will fail', '', raw())).rejects.toThrow('quota');
    expect(await inspectStore('voyages')).toEqual([]);
    expect(await inspectStore('snapshots')).toEqual([]);
  });

  it('preserves the previous world and revision after a failed replacement', async () => {
    const saved = await repository.create('Keep me', '', raw());
    const original = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function(this: IDBObjectStore, ...args) {
      if (this.name === 'snapshots') throw new Error('Injected late failure');
      return original.apply(this, args);
    });
    await expect(repository.replace(saved.id, 1, serializeGame(newGame('new')))).rejects.toThrow('late failure');
    const retained = await repository.read(saved.id);
    expect(retained.voyage).toEqual(saved);
    expect(retained.raw).toBe(raw());
  });

  it('protects reserved slots and prevents cross-tab slot overwrites', async () => {
    const saved = await repository.saveSlot('autosave', 0, raw());
    const other = await anotherConnection();
    await other.saveSlot('autosave', 1, serializeGame(newGame('other-tab')));
    await expect(repository.saveSlot('autosave', 1, raw())).rejects.toMatchObject({ code: 'conflict' });
    await expect(repository.edit(saved.id, 2, 'New name', '')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repository.archive(saved.id, 2, true)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repository.delete(saved.id, 2)).rejects.toMatchObject({ code: 'invalid' });
    expect((await repository.read('autosave')).state.seed).toBe('other-tab');
  });

  it('keeps an existing manual slot when another page tries initial legacy adoption', async () => {
    await repository.saveSlot('manual', 0, raw());
    await expect(repository.saveSlot('manual', 0, serializeGame(newGame('legacy')))).rejects.toMatchObject({ code: 'conflict' });
    expect((await repository.read('manual')).raw).toBe(raw());
  });
});

describe('archive and delete lifecycle', () => {
  it('requires archive and removes metadata and snapshot together', async () => {
    const saved = await repository.create('Archive me', '', raw());
    await expect(repository.delete(saved.id, 1)).rejects.toThrow('Archive');
    const archived = await repository.archive(saved.id, 1, true);
    expect((await repository.read(saved.id)).raw).toBe(raw());
    await repository.delete(saved.id, archived.revision);
    expect(await inspectStore('voyages')).toEqual([]);
    expect(await inspectStore('snapshots')).toEqual([]);
  });

  it('cannot delete using an archive view after another tab restores the record', async () => {
    const saved = await repository.create('Restored', '', raw());
    await repository.archive(saved.id, 1, true);
    await repository.archive(saved.id, 2, false);
    await expect(repository.delete(saved.id, 2)).rejects.toMatchObject({ code: 'conflict' });
    expect((await repository.read(saved.id)).voyage.archived).toBe(false);
  });

  it('retains archived titles and forbids replacing archived snapshots', async () => {
    const saved = await repository.create('Reserved title', '', raw());
    await repository.archive(saved.id, 1, true);
    await expect(repository.create('reserved TITLE', '', raw())).rejects.toThrow('title');
    await expect(repository.replace(saved.id, 2, raw())).rejects.toThrow('Restore');
    await repository.archive(saved.id, 2, false);
    expect((await repository.read(saved.id)).voyage.revision).toBe(3);
  });

  it('prevents a stale edit from recreating a deleted identity', async () => {
    const saved = await repository.create('Deleted', '', raw());
    await repository.archive(saved.id, 1, true);
    await repository.delete(saved.id, 2);
    await expect(repository.edit(saved.id, 2, 'Resurrection', '')).rejects.toMatchObject({ code: 'conflict' });
    expect(await repository.list()).toEqual([]);
  });

  it('enforces the collection cap inside competing creation transactions', async () => {
    const source = raw();
    for (let n = 0; n < 49; n++) await repository.create('Checkpoint ' + n, '', source);
    const other = await anotherConnection();
    const results = await Promise.allSettled([
      repository.create('Final A', '', source), other.create('Final B', '', source),
    ]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(await repository.list()).toHaveLength(50);
    expect(await inspectStore('snapshots')).toHaveLength(50);
  });
});
