# Screen-share code reading drills

Six drills against this repository. Give yourself five minutes each, speaking aloud, before opening the answer.

## Drill 1: explain this function

`src/voyages.ts:99-116`.

```ts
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
```

<details>
<summary>Answer</summary>

It adapts IndexedDB's event API to a promise while keeping every request inside one transaction. Four things to name:

1. `done` does not resolve. It assigns `value`, and the promise resolves in `tx.oncomplete`. A `put` reporting success is not a commit, so the green message would otherwise be a lie.
2. `guard` wraps callback bodies. A throw inside an IndexedDB success handler would otherwise be swallowed by the event loop and the transaction would commit anyway. Here it is captured in `failure` and turned into `tx.abort()`, which rolls back earlier requests in the same transaction.
3. `onabort` prefers the captured `failure`, so a domain `VoyageError` survives. Only when there is no captured error does it synthesise one, and it special-cases `ConstraintError`, which is how the unique `nameKey` index (`src/voyages.ts:81`) surfaces as a duplicate-title message.
4. Both stores are named up front. That is what makes the record and its payload atomic; you cannot widen the scope later.

A weak answer stops at "it promisifies a transaction".
</details>

## Drill 2: explain this function

`src/voyages.ts:203-214`, the body of the private `write`.

```ts
      read.onsuccess = () => guard(() => {
        const current = read.result ? checked(read.result) : undefined;
        if ((current?.revision ?? 0) !== revision) throw new VoyageError('conflict',
          'Another tab changed or deleted this voyage. Your work was not overwritten. Load the saved version or create a separate checkpoint.');
        const next = change(current);
        if (!next) { records.delete(id); payloads.delete(id); done(undefined); return; }
        if (current?.archived && raw !== undefined) invalid('Restore the checkpoint before replacing its snapshot.');
        const now = new Date().toISOString();
        next.id = id; next.revision = revision + 1; next.updatedAt = now;
        delete (next as Voyage & { raw?: string }).raw;
        checked(next);
```

<details>
<summary>Answer</summary>

One code path serves create, edit, archive, replace, slot save and delete. Order matters:

- `checked()` runs on the stored record before it is trusted, so damaged data is reported rather than propagated.
- `current?.revision ?? 0` makes a missing record equivalent to revision 0, which is why `create` passes 0 at `src/voyages.ts:149` and a stale edit after a delete gets `conflict` rather than resurrecting the row (`tests/voyages.test.ts:204`).
- `change(current)` returning `null` is the delete signal; both stores are deleted together.
- The archived guard only fires when `raw` is present, so metadata edits on an archived record still work while a snapshot replacement does not.
- `revision + 1`, not `current.revision + 1`, so creation works with `current === undefined`.
- `delete next.raw` strips the serialized world that `snapshot()` spread into the object, keeping the metadata store small.
- `checked(next)` validates what is about to be written, not only what was read.
</details>

## Drill 3: spot the bug

A mutated copy of `removeBuilding` from `src/engine.ts:76-86`.

```ts
export function removeBuilding(s:GameState,islandId:string,buildingId:string):ActionResult {
  const i=s.islands.find(i=>i.id===islandId);const b=i?.buildings.find(b=>b.id===buildingId);if(!i||!i.settled||!b)return result(false,'Building not found.');
  if(b.type==='harbor'&&b.enabled&&active(i,'harbor')<=1)return result(false,'Keep at least one active harbor on each settled island.');
  if(b.type==='harbor'&&i.buildings.filter(building=>building.type==='harbor').length<=1)return result(false,'Keep at least one harbor on each settled island.');
  if(b.type==='warehouse'&&b.enabled&&total(i.inventory)>getIslandStats(s,i.id).capacity-600)return result(false,'Move goods before removing this warehouse.');
  i.buildings=i.buildings.filter(o=>o.id!==buildingId);let room=getIslandStats(s,i.id).capacity-total(i.inventory);
  for(const r of RESOURCES){const refund=Math.min(room,Math.floor((BUILDINGS[b.type].cost[r]??0)*.5));i.inventory[r]+=refund;room-=refund;}
  return result(true,'Building removed; half its materials recovered where storage permits.');
}
```

<details>
<summary>Answer</summary>

The mutation drops `Math.max(0, ...)` from the `room` calculation, restoring the original defect. The real line is `src/engine.ts:83`.

Why it bites: the guard on the preceding line only blocks removing an **enabled** warehouse. A *paused* warehouse has already stopped contributing capacity, so `total(i.inventory)` can exceed `getIslandStats(s,i.id).capacity`. With 1,000 wood and 400 effective capacity, `room` is -600, `Math.min(-600, 15)` is -600, and `i.inventory.wood += -600` destroys 600 wood. The invariant to state out loud: a refund may be zero but must never consume pre-existing inventory. `tests/demolition.test.ts:5` fails on this mutation.
</details>

## Drill 4: spot the bug

A mutated copy of `metadata` and the identity check inside `checked`, from `src/voyages.ts:31-37` and `src/voyages.ts:58`.

```ts
function metadata(title: string, notes: string) {
  if (typeof title !== 'string' || typeof notes !== 'string') invalid('Title and notes must be text.');
  title = title.trim();
  if (!title || title.length > 80 || /[\u0000-\u001f\u007f]/.test(title)) invalid('Use a title of 1–80 characters without control characters.');
  if (notes.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(notes)) invalid('Notes can contain up to 2,000 characters.');
  return { title, notes, nameKey: 'checkpoint:' + title.toLowerCase() };
}
```

<details>
<summary>Answer</summary>

`.normalize('NFC')` has been removed from the real line `src/voyages.ts:33`.

Without it, `Café` written with a precomposed `é` and `Cafe\u0301` written with a combining accent produce different `nameKey` values, so the unique index at `src/voyages.ts:81` lets both exist as separate checkpoints with titles that render identically. `tests/voyages.test.ts:100` races exactly those two spellings across two connections and asserts one fulfilled, one rejected, and one row in each store; that test fails on this mutation.

The second-order effect is nastier: `checked()` recomputes `metadata(v.title, v.notes)` and compares `v.nameKey` at `src/voyages.ts:58`, so records written under one normalization rule and read under another are reported as incompatible.
</details>

## Drill 5: predict the outcome

The repository is open and empty. Predict each result, including the `VoyageError.code`, and the HTTP status each would carry behind the routes in `astraupskill/08-THE-SAME-REPOSITORY-BEHIND-AN-API.md`.

```ts
const a = await repo.create('Before the farm', 'more food?', raw);   // (1)
await repo.create('  BEFORE THE FARM  ', '', raw);                   // (2)
await repo.edit(a.id, 1, 'After the farm', 'built it');              // (3)
await repo.replace(a.id, 1, otherRaw);                               // (4)
await repo.delete(a.id, 2);                                          // (5)
await repo.read('voyage-does-not-exist');                            // (6)
```

<details>
<summary>Answer</summary>

1. Resolves. `title` is trimmed, `revision` is 1 (`src/voyages.ts:152`), `id` matches `/^voyage-/`, and the returned object has no `raw`.
2. Rejects. Trim plus lowercase gives the same `nameKey`, the unique index raises `ConstraintError`, and `onabort` converts it to a `storage`-coded error whose message is "A checkpoint with that title already exists." (`src/voyages.ts:111-112`). Note the honest detail: the code is `storage`, not `conflict`, because the constraint surfaces through the abort path rather than the revision check. Behind the API that mapping sends 503, which is the one row of the status table worth arguing about in an interview; a server implementation would catch the unique violation and return 409.
3. Resolves at revision 2. `savedAt` and `createdAt` are unchanged and the snapshot is untouched (`tests/voyages.test.ts:53`).
4. Rejects with `code: 'conflict'`. The stored revision is now 2 and the caller presented 1 (`src/voyages.ts:205`). HTTP 409. The stored world and the accepted title survive; `tests/voyages.test.ts:125` asserts exactly that.
5. Rejects with `code: 'invalid'` and the message "Archive a checkpoint before deleting it." The revision 2 is current, so it passes the conflict check and fails the archive rule at `src/voyages.ts:186`. HTTP 400.
6. Rejects with `code: 'missing'` (`src/voyages.ts:130`). HTTP 404.
</details>

## Drill 6: review this diff

A colleague proposes this change to the library controller. Find the defects.

```diff
--- a/src/voyageLibrary.ts
+++ b/src/voyageLibrary.ts
@@ submit handler
-        if (this.view === 'edit') await this.repository.edit(this.selected!.id, this.selected!.revision, this.title, this.notes);
+        if (this.view === 'edit') {
+          const fresh = (await this.repository.list()).find(row => row.id === this.selected!.id)!;
+          await this.repository.edit(fresh.id, fresh.revision, this.title, this.notes);
+        }
@@ perform()
-    try { await action(); } catch (error) { this.failed = true; this.message = errorText(error); }
+    try { await action(); } catch (error) {
+      this.failed = true; this.message = errorText(error);
+      this.title = this.selected!.title; this.notes = this.selected!.notes;
+    }
@@ render()
-          <h3>${escape(row.title)}</h3><p class="voyage-notes">${escape(row.notes || 'No notes yet.')}</p>
+          <h3>${row.title}</h3><p class="voyage-notes">${escape(row.notes || 'No notes yet.')}</p>
```

<details>
<summary>Answer</summary>

Three defects, worst first.

1. **The refetch destroys the whole concurrency design.** Reading the current revision immediately before writing means the expected revision no longer describes what the editor was based on, so a stale draft always overwrites a newer accepted edit. The replaced line is `src/voyageLibrary.ts:46`; the rule it encodes is that the revision comes from the record loaded into the editor. It also reintroduces a time-of-check gap, because `list()` and `edit()` are separate transactions. No repository test catches this, because `tests/voyages.test.ts` exercises `VoyageRepository` directly; the regression is only visible in the browser workflow or a controller test.
2. **The catch block throws away the user's typing.** `perform()` at `src/voyageLibrary.ts:115-128` deliberately leaves `this.title` and `this.notes` alone so the losing draft is re-rendered at `src/voyageLibrary.ts:153`. Resetting them to `this.selected` values means a conflict costs the user their notes, up to 2,000 characters of them. It also dereferences `this.selected!` on paths where nothing is selected, such as a failed `create`.
3. **The unescaped title is an injection.** `src/voyageLibrary.ts:3` exists because the dialog is built with `innerHTML` at `src/voyageLibrary.ts:156`. Titles are user input bounded only to 80 characters with no control characters (`src/voyages.ts:34`); markup is allowed. Say the general point too: a hand-rolled `escape()` is one forgotten call site away from this, which is the argument for the framework swap in `astraupskill/05-PRACTICE.md:45`.
</details>
