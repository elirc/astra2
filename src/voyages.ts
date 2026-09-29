import { parseSave } from './engine';
import type { GameState } from './types';

export type Slot = 'manual' | 'autosave';
export interface Voyage {
  id: string;
  kind: 'checkpoint' | Slot;
  title: string;
  nameKey: string;
  notes: string;
  archived: boolean;
  revision: number;
  createdAt: string;
  updatedAt: string;
  savedAt: string;
  bytes: number;
  seed: string;
  day: number;
  buildings: number;
}
export class VoyageError extends Error {
  constructor(public code: 'conflict' | 'invalid' | 'missing' | 'storage', message: string) {
    super(message);
    this.name = 'VoyageError';
  }
}
const invalid = (message: string): never => { throw new VoyageError('invalid', message); };
const maxBytes = 50_000_000;
const maxCheckpoints = 50;

function metadata(title: string, notes: string) {
  if (typeof title !== 'string' || typeof notes !== 'string') invalid('Title and notes must be text.');
  title = title.trim().normalize('NFC');
  if (!title || title.length > 80 || /[\u0000-\u001f\u007f]/.test(title)) invalid('Use a title of 1–80 characters without control characters.');
  if (notes.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(notes)) invalid('Notes can contain up to 2,000 characters.');
  return { title, notes, nameKey: 'checkpoint:' + title.toLowerCase() };
}

function snapshot(raw: string, state: GameState = parseSave(raw)) {
  const bytes = new TextEncoder().encode(raw).byteLength;
  if (bytes > 5_000_000) invalid('A voyage must fit within 5 MB.');
  return { raw, bytes, seed: state.seed, day: Math.floor(state.time / 120) + 1,
    buildings: state.islands.reduce((count, island) => count + island.buildings.length, 0) };
}

function checked(value: unknown): Voyage {
  const v = value as Voyage;
  if (!v || typeof v !== 'object' || Array.isArray(v) || !['manual', 'autosave', 'checkpoint'].includes(v.kind) ||
      typeof v.id !== 'string' || (v.kind === 'checkpoint' ? !/^voyage-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v.id) : v.id !== v.kind) ||
      !Number.isSafeInteger(v.revision) || v.revision < 1 || typeof v.archived !== 'boolean' ||
      !Number.isSafeInteger(v.bytes) || v.bytes < 1 || v.bytes > 5_000_000 ||
      !Number.isSafeInteger(v.day) || v.day < 1 || !Number.isSafeInteger(v.buildings) || v.buildings < 0 ||
      typeof v.seed !== 'string' || !v.seed || v.seed.length > 200 ||
      ![v.createdAt, v.updatedAt, v.savedAt].every(date => typeof date === 'string' && Number.isFinite(Date.parse(date)))) {
    invalid('A library record is damaged. Stored data has been left untouched.');
  }
  const fields = metadata(v.title, v.notes);
  if (v.title !== fields.title || v.nameKey !== (v.kind === 'checkpoint' ? fields.nameKey : 'slot:' + v.kind) || (v.kind !== 'checkpoint' && v.archived)) {
    invalid('A library record is incompatible. Stored data has been left untouched.');
  }
  return v;
}

/** Each mutation reads its expected revision and writes both stores in ONE transaction. */
export class VoyageRepository {
  private constructor(private db: IDBDatabase) {}

  static open(name = 'tidebound.voyage-library'): Promise<VoyageRepository> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = () => {
        settled = true;
        clearTimeout(timer);
        reject(new VoyageError('storage', 'Voyage storage is unavailable or blocked. Close older Tidebound tabs and retry. You can still play and export.'));
      };
      const timer = setTimeout(fail, 8000);
      let request: IDBOpenDBRequest;
      try { request = indexedDB.open(name, 1); } catch { fail(); return; }
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('voyages', { keyPath: 'id' });
        store.createIndex('nameKey', 'nameKey', { unique: true });
        request.result.createObjectStore('snapshots', { keyPath: 'id' });
      };
      request.onerror = fail;
      request.onblocked = fail;
      request.onsuccess = () => {
        clearTimeout(timer);
        if (settled) { request.result.close(); return; }
        settled = true;
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(new VoyageRepository(db));
      };
    });
  }

  close() { this.db.close(); }

  private transaction<T>(mode: IDBTransactionMode, body: (records: IDBObjectStore, payloads: IDBObjectStore,
    done: (value: T) => void, guard: (work: () => void) => void) => void): Promise<T> {
    return new Promise((resolve, reject) => {
      let tx: IDBTransaction;
      try { tx = this.db.transaction(['voyages', 'snapshots'], mode); }
      catch { reject(new VoyageError('storage', 'Storage connection closed. Export your active voyage, then reload.')); return; }
      let value: T;
      let failure: unknown;
      const guard = (work: () => void) => {
        try { work(); } catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(failure ?? new VoyageError('storage', tx.error?.name === 'ConstraintError'
        ? 'A checkpoint with that title already exists. Choose another title.'
        : 'The save did not commit. Storage may be full or unavailable. Export your voyage before leaving.'));
      guard(() => body(tx.objectStore('voyages'), tx.objectStore('snapshots'), result => { value = result; }, guard));
    });
  }

  list(): Promise<Voyage[]> {
    return this.transaction('readonly', (records, _payloads, done, guard) => {
      const request = records.getAll();
      request.onsuccess = () => guard(() => done(request.result.map(checked).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))));
    });
  }

  read(id: string): Promise<{ voyage: Voyage; state: GameState; raw: string }> {
    return this.transaction('readonly', (records, payloads, done, guard) => {
      const request = records.get(id);
      request.onsuccess = () => guard(() => {
        if (!request.result) throw new VoyageError('missing', 'This voyage no longer exists. Refresh the library.');
        const voyage = checked(request.result);
        const payload = payloads.get(id);
        payload.onsuccess = () => guard(() => {
          const raw = payload.result?.raw;
          if (typeof raw !== 'string') invalid('The saved snapshot is missing. Stored data was left untouched.');
          const state = parseSave(raw);
          const summary = snapshot(raw, state);
          if (summary.bytes !== voyage.bytes || summary.seed !== voyage.seed || summary.day !== voyage.day || summary.buildings !== voyage.buildings) {
            invalid('The snapshot does not match its library record. Stored data was left untouched.');
          }
          done({ voyage, raw, state });
        });
      });
    });
  }

  create(title: string, notes: string, raw: string): Promise<Voyage> {
    const fields = metadata(title, notes), data = snapshot(raw);
    return this.write('voyage-' + crypto.randomUUID(), 0, current => {
      if (current) throw new VoyageError('conflict', 'That checkpoint already exists.');
      const now = new Date().toISOString();
      return { id: '', kind: 'checkpoint', ...fields, archived: false, revision: 1,
        createdAt: now, updatedAt: now, savedAt: now, ...data };
    }, data.raw);
  }

  saveSlot(slot: Slot, revision: number, raw: string): Promise<Voyage> {
    if (slot !== 'manual' && slot !== 'autosave') invalid('Unknown save slot.');
    const data = snapshot(raw);
    return this.write(slot, revision, current => {
      const now = new Date().toISOString();
      return { id: slot, kind: slot, title: slot === 'manual' ? 'Captain’s save' : 'Automatic save',
        notes: '', nameKey: 'slot:' + slot, archived: false, revision: (current?.revision ?? 0) + 1,
        createdAt: current?.createdAt ?? now, updatedAt: now, savedAt: now, ...data };
    }, data.raw);
  }

  edit(id: string, revision: number, title: string, notes: string): Promise<Voyage> {
    const fields = metadata(title, notes);
    return this.write(id, revision, current => ({ ...this.checkpoint(current), ...fields }));
  }

  archive(id: string, revision: number, archived: boolean): Promise<Voyage> {
    if (typeof archived !== 'boolean') invalid('Choose archive or restore.');
    return this.write(id, revision, current => ({ ...this.checkpoint(current), archived }));
  }

  replace(id: string, revision: number, raw: string): Promise<Voyage> {
    const data = snapshot(raw);
    return this.write(id, revision, current => ({ ...this.checkpoint(current), ...data, savedAt: new Date().toISOString() }), raw);
  }

  delete(id: string, revision: number): Promise<void> {
    return this.write(id, revision, current => {
      const row = this.checkpoint(current);
      if (!row.archived) invalid('Archive a checkpoint before deleting it.');
      return null;
    });
  }

  private checkpoint(current: Voyage | undefined): Voyage {
    if (!current) throw new VoyageError('missing', 'This checkpoint was deleted. Your draft is still available.');
    if (current.kind !== 'checkpoint') invalid('Automatic and manual slots cannot be renamed, archived or deleted.');
    return current;
  }

  private write(id: string, revision: number, change: (current: Voyage | undefined) => null): Promise<void>;
  private write(id: string, revision: number, change: (current: Voyage | undefined) => Voyage, raw?: string): Promise<Voyage>;
  private write(id: string, revision: number, change: (current: Voyage | undefined) => Voyage | null, raw?: string): Promise<Voyage | void> {
    if (!Number.isSafeInteger(revision) || revision < 0) invalid('A valid saved revision is required.');
    return this.transaction<Voyage | void>('readwrite', (records, payloads, done, guard) => {
      const read = records.get(id);
      read.onsuccess = () => guard(() => {
        const current = read.result ? checked(read.result) : undefined;
        if ((current?.revision ?? 0) !== revision) throw new VoyageError('conflict',
          'Another tab changed or deleted this voyage. Your work was not overwritten. Load the saved version or create a separate checkpoint.');
        const next = change(current);
        if (!next) { records.delete(id); payloads.delete(id); done(undefined); return; }
        if (current?.archived && raw !== undefined) invalid('Restore the checkpoint before replacing its snapshot.');
        const now = new Date().toISOString();
        next.id = id; next.revision = revision + 1; next.updatedAt = now;
        // Do not duplicate the large serialized world in the metadata store.
        delete (next as Voyage & { raw?: string }).raw;
        checked(next);
        const all = records.getAll();
        all.onsuccess = () => guard(() => {
          const rows = all.result.map(checked);
          if (!current && next.kind === 'checkpoint' && rows.filter(v => v.kind === 'checkpoint').length >= maxCheckpoints) invalid('The library holds up to 50 checkpoints, including archived ones. Export and delete one first.');
          if (rows.reduce((sum, row) => sum + row.bytes, 0) - (current?.bytes ?? 0) + next.bytes > maxBytes) invalid('The library has reached its 50 MB limit. Export and delete an archived checkpoint first.');
          records.put(next);
          if (raw !== undefined) payloads.put({ id, raw });
          done(next);
        });
      });
    });
  }
}
