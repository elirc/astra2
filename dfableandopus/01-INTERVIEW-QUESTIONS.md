# Interview questions on the Tidebound voyage library

Every technical answer below cites a path and line in this repository. Levels: **junior** means a reviewer expects the shape of the answer; **mid** means they expect the failure mode and the trade-off.

## Screening

### 1. Describe the data model. (junior)

Two object stores, created together in the upgrade handler at `src/voyages.ts:80-82`. `voyages` holds one `Voyage` record per saved thing: `id`, `kind` (`'checkpoint' | 'manual' | 'autosave'`), `title`, `nameKey`, `notes`, `archived`, `revision`, `createdAt`, `updatedAt`, `savedAt`, `bytes`, `seed`, `day`, `buildings` (`src/voyages.ts:5-20`). `snapshots` holds `{ id, raw }` where `raw` is the whole serialized `GameState` JSON. The split is deliberate: `list()` (`src/voyages.ts:118`) reads only the metadata store, so fifty titles never deserialize fifty worlds.

### 2. Why is `nameKey` a separate column from `title`? (junior)

`metadata()` at `src/voyages.ts:36` returns `nameKey: 'checkpoint:' + title.toLowerCase()` after trimming and `normalize('NFC')`, and the index is declared unique at `src/voyages.ts:81`. Uniqueness is on the normalized key, identity is the UUID. So `Café` and ` CAFE\u0301 ` collide, which `tests/voyages.test.ts:100` asserts by racing two connections and expecting exactly one fulfilled.

### 3. Walk me from a form submit to durable data. (junior)

The dialog's submit listener is `src/voyageLibrary.ts:36`. It calls `event.preventDefault()`, refuses re-entry if `this.busy`, and for the edit view calls `this.repository.edit(this.selected!.id, this.selected!.revision, this.title, this.notes)` at `src/voyageLibrary.ts:46`. `edit` validates metadata then delegates to the private `write` (`src/voyages.ts:168-171`). `write` opens one `readwrite` transaction over both stores (`src/voyages.ts:201`), and the promise resolves in `tx.oncomplete` (`src/voyages.ts:110`), not when `put` succeeds. Only then does the controller set `this.message = 'Change saved.'` (`src/voyageLibrary.ts:56`).

### 4. Where does validation live, and why there? (mid)

At the repository boundary, not the form. `metadata()` (`src/voyages.ts:31-37`) enforces a 1-80 character title with no control characters and notes up to 2000 characters. `snapshot()` (`src/voyages.ts:39-44`) rejects a world over 5,000,000 UTF-8 bytes measured with `TextEncoder`, not `String.length`; `tests/voyages.test.ts:92` proves the difference with 1.7 million `海` characters whose `.length` is under the limit while the byte count is not. `checked()` (`src/voyages.ts:46-62`) re-validates every record read back out of storage, because data already on disk can be older or corrupted.

### 5. What is `revision` and where does a caller get it? (junior)

An integer on the record, incremented exactly once per accepted mutation at `src/voyages.ts:211` (`next.revision = revision + 1`). The caller gets it from the record it loaded into the editor: `src/voyageLibrary.ts:46` passes `this.selected!.revision`. It must not be re-fetched immediately before saving, because that would authorize an old draft to replace a newer record.

### 6. What does the UI own that the database does not? (junior)

`src/voyageLibrary.ts:9-20` lists the controller state: `rows`, `selected`, `view`, draft `title` and `notes`, `query`, `archived` filter, `page`, `busy`, `message`, `failed`. None of it is durable. Search and paging are client-side over the already-loaded array (`src/voyageLibrary.ts:135-137`, eight cards per page).

### 7. How do errors reach the user? (mid)

One error class with four codes: `VoyageError` with `'conflict' | 'invalid' | 'missing' | 'storage'` (`src/voyages.ts:21-26`). The controller does not branch on the code; `perform()` catches, sets `this.failed = true` and shows `error.message` (`src/voyageLibrary.ts:119`), and the message element switches `role` from `status` to `alert` (`src/voyageLibrary.ts:156`). Behind an HTTP API those four codes map to 400/404/409/503 (`astraupskill/08-THE-SAME-REPOSITORY-BEHIND-AN-API.md:9-14`).

### 8. Is the game engine allowed to write records? (junior)

No. `src/engine.ts` returns `ActionResult` values from pure-ish state functions such as `trade` (`src/engine.ts:113`) and `removeBuilding` (`src/engine.ts:76`). Persistence is `src/main.ts` and `src/voyages.ts`. `src/world.ts` renders and `src/audio.ts` plays sound; neither grants inventory nor writes voyages.

## Deep dive

### 9. What was the original save and what was wrong with it? (mid)

The original wrote the world into `tidebound.manual` or `tidebound.autosave` in localStorage as an unconditional key assignment, then wrote a separate date key. Two problems: the page never recorded which version it had read, so two tabs could clobber each other, and the world write and the date write were separate operations. The preserved source is in `docs/original/src/main.ts`.

### 10. Why must the revision comparison be inside the write transaction? (mid)

Because a comparison in the controller only describes the past. At `src/voyages.ts:203-206` the same transaction that will `put` first does `records.get(id)`, runs `checked()`, and throws `conflict` when `(current?.revision ?? 0) !== revision`. Pull that check into a separate earlier read and another writer can commit in the gap; the check no longer constrains the mutation. `tests/voyages.test.ts:111` races two connections editing the same record with expected revision 1 and asserts exactly one fulfilled, the rejection's `code === 'conflict'`, and a final revision of 2 whose notes match its own title.

### 11. What breaks if you delete `src/voyages.ts:213`? (mid)

That line is `delete (next as Voyage & { raw?: string }).raw;`. Without it, `replace` and `create` would leave the full serialized world attached to the metadata record, because `snapshot()` returns `{ raw, bytes, seed, day, buildings }` and it is spread into `next` at `src/voyages.ts:153` and `src/voyages.ts:180`. Every `list()` would then load every world. `tests/voyages.test.ts:45` asserts `expect(saved).not.toHaveProperty('raw')`, so the test fails immediately.

### 12. What breaks if you change `src/voyages.ts:211` to `next.revision = current.revision + 1`? (mid)

Nothing on the happy path, because the conflict check has already proven they are equal. It breaks create: `create` passes expected revision 0 with `current === undefined` (`src/voyages.ts:149`), so `current.revision` would throw. Writing it as `revision + 1` keeps one rule for both new and existing identities.

### 13. Why does `create` use revision 0? (mid)

Zero means "must not exist". `write` rejects a negative or non-integer revision at `src/voyages.ts:200`, and the conflict test uses `current?.revision ?? 0`, so a record that already exists at that id fails. The same rule adopts a legacy slot exactly once: `src/main.ts:40` calls `saveSlot(slot, 0, raw)`, and `tests/voyages.test.ts:169` asserts the second page trying the same initial adoption is refused with `conflict` and the first manual slot's world survives.

### 14. How do you know a failed snapshot write does not leave orphan metadata? (mid)

`tests/voyages.test.ts:134` spies on `IDBObjectStore.prototype.put` and throws a synthetic `QuotaExceededError` only for the `snapshots` store. The create rejects, and both `inspectStore('voyages')` and `inspectStore('snapshots')` are empty. Mechanically, `guard()` (`src/voyages.ts:107-109`) catches the throw, stores the failure and calls `tx.abort()`, which rolls back the earlier `records.put(next)` and rejects through `tx.onabort` (`src/voyages.ts:111`).

### 15. Explain the `guard`/`done` pair in `transaction`. (mid)

`src/voyages.ts:99-116`. IndexedDB request callbacks run inside the transaction's lifetime, so you cannot `await` in them without the transaction auto-closing. `guard(work)` runs a callback body in a try/catch and converts any throw into `tx.abort()` with the original error preserved. `done(value)` only stashes the result; the promise resolves in `tx.oncomplete`. That is the difference between a truthful success message and an optimistic one.

### 16. Why does `archive` exist instead of just `delete`? (mid)

Archive is a reversible boolean (`src/voyages.ts:173-176`), and permanent delete refuses an unarchived record at `src/voyages.ts:186`. Because the check runs inside the write against the current record, an old archive screen cannot delete a record another tab restored: `tests/voyages.test.ts:187` archives at revision 1, restores at revision 2, then expects `delete(id, 2)` to reject with `conflict`. Archiving does not release the title either, which `tests/voyages.test.ts:195` pins.

### 17. What stops replacing an archived checkpoint's world? (mid)

`src/voyages.ts:209`: `if (current?.archived && raw !== undefined) invalid('Restore the checkpoint before replacing its snapshot.')`. `raw` is only defined for `create`, `saveSlot` and `replace`, so metadata edits on an archived record still work. `tests/voyages.test.ts:199` asserts the rejection message contains `Restore`.

### 18. Where are the quotas enforced, and why there? (mid)

Inside the same transaction, after the record has been validated: `src/voyages.ts:215-219` does a second `records.getAll()`, counts checkpoints against `maxCheckpoints = 50` (`src/voyages.ts:29`) and sums `bytes` against `maxBytes = 50_000_000` (`src/voyages.ts:28`), subtracting the record being replaced. Checking the cap outside the transaction would let two concurrent creators both see 49. `tests/voyages.test.ts:212` creates 49, then races two creations and asserts one wins and the library holds exactly 50.

### 19. `read` does more than fetch. What else, and why? (mid)

`src/voyages.ts:126-145` reads the record, runs `checked()`, reads the payload, re-parses the raw world with `parseSave`, recomputes the summary and rejects with `invalid` when `bytes`, `seed`, `day` or `buildings` disagree (`src/voyages.ts:138-140`). A record that claims day 40 over a day-2 world is worse than a missing record, because the user would act on it. The message deliberately says stored data was left untouched.

### 20. Why is `parseSave` needed if `GameState` is typed? (mid)

Types are erased at runtime. `src/engine.ts:212` onwards checks JSON shape, resource bounds, duplicate identifiers across every id namespace, tile geometry, route-to-ship back-references, research prerequisites and log bounds, and only then returns `v as GameState`. A well-formed JSON object can still be an invalid game: `tests/voyages.test.ts:81` sets `state.ships[0].home = 'island-999'` and expects the create to throw before anything is stored.

### 21. Describe the demolition refund bug and the fix. (mid)

`removeBuilding` refunds half the building's material cost, capped by remaining storage room. The original computed `capacity - total(inventory)` with no floor. A warehouse contributes capacity only while enabled, so pausing one can leave inventory above effective capacity: with 1,000 wood and 400 capacity the room was -600, and `inventory[r] += refund` subtracted 600 wood. The fix is the `Math.max(0, ...)` at `src/engine.ts:83`, with the loop at `src/engine.ts:84` decrementing `room` per resource. `tests/demolition.test.ts:5` reproduces the exact scenario and asserts the whole inventory is unchanged; `astraupskill/VERIFICATION.md:17` records the side-by-side comparison, original 1,000 to 400 versus current 1,000 to 1,000.

### 22. Why does `src/main.ts` have both a queue and a database revision check? (mid)

`enqueue` (`src/main.ts:26-30`) chains operations on one promise so a single page never runs two saves concurrently. It says nothing about other tabs. The revision check in `write` handles the cross-tab case. When a slot save comes back `conflict`, `src/main.ts:203` adds the slot to `blockedSlots` so autosave stops hammering it, and `src/main.ts:190-194` reports "Save needs review" instead of retrying.

### 23. `save()` captures `generation` before awaiting. Why? (mid)

`src/main.ts:186` snapshots `generation` and a `saveSequence` number, then the queued body bails out at `src/main.ts:189` if `generation` changed. `switchVoyage` bumps `generation` when it loads a different world (`src/main.ts:228`). Without that check a save queued against the old world could land after the user loaded a different voyage. `saveSequence` does the same job for the status text, so a late response cannot overwrite a newer message.

### 24. The list renders with `innerHTML`. Defend or attack it. (mid)

Attack it honestly. `src/voyageLibrary.ts:3` is a hand-rolled `escape()` covering `& < > " '`, applied to every interpolated value in `render()` such as `escape(row.title)` at `src/voyageLibrary.ts:145`. It is correct today, but correctness depends on never forgetting a call site. A framework escapes by default. The course says so in `astraupskill/01-CODEBASE-MAP.md:39` and exercise 6 asks you to swap the renderer while `src/voyages.ts` stays byte-identical.

## Behavioral, STAR

### 25. Tell me about a bug you found that the tests did not catch. (junior)

**S** The game refunded materials when a building was demolished. **T** Verify the accounting on an island whose warehouse was paused. **A** I built the state directly: zeroed the island inventory, set wood to 1000, disabled the warehouse, then removed the lumberyard, and watched wood drop to 400. I traced it to the unfloored `capacity - inventory` expression and clamped it at `src/engine.ts:83`. **R** Wood stays at 1,000 in the current build, the original still shows 400, and `tests/demolition.test.ts` now has three cases including the paused-warehouse removal and the paused-last-harbor guard.

### 26. Tell me about a time you chose the harder design. (mid)

**S** Two browser tabs could overwrite the same save. **T** Stop silent data loss without locking people out of a second tab. **A** I chose optimistic concurrency: an expected revision on every mutation, compared and applied inside one transaction (`src/voyages.ts:201-224`), with the losing draft kept in controller state rather than replaced. **R** `tests/voyages.test.ts` holds 18 repository regressions, and the browser suite recorded 19 of 19 library workflows passing including a real cross-tab edit with a retained losing draft (`astraupskill/VERIFICATION.md:10`).

### 27. Tell me about a time a test failed for an environmental reason. (mid)

**S** Five cases failed on the older tooling baseline by exceeding their wall-clock limits and timing out in teardown. **T** Separate a real regression from machine noise. **A** I kept the original domain assertions, pinned one worker and set bounded timeouts sized for the full progression benchmark. **R** 43 unconditional cases pass with exit 0. I do not claim the runner change caused a speedup; `astraupskill/VERIFICATION.md:49` says machine load and cold start also affect wall time.

### 28. Tell me about scoping something down. (mid)

**S** The late-game case needed `artifacts/late-game-save.json`, which only the progression test regenerates, so a clean checkout could fail for a missing fixture. **T** Keep the coverage without a flaky default run. **A** I moved it to `tests/late-game.fixture.test.ts`, excluded it in `vitest.config.ts:6`, and gave it its own `npm run test:fixture` config. **R** The default suite is 43 unconditional cases, the fixture case runs separately, and `astraupskill/VERIFICATION.md:9` states both numbers rather than one blended count.

## Follow-ups an interviewer asks next

### 29. "You said the draft survives a conflict. Show me." (mid)

`perform()` at `src/voyageLibrary.ts:115-128` only sets `failed` and `message` in its catch. `this.title` and `this.notes` are untouched, and `render()` re-emits them at `src/voyageLibrary.ts:153` through `value="${escape(this.title)}"`. Nothing re-reads the record on failure. The one place the code refuses to proceed on a version change is load, at `src/voyageLibrary.ts:51`, which is a read, not an overwrite.

### 30. "Then why not just retry with the fresh revision?" (mid)

That is an overwrite with extra steps. The fresh revision proves you have seen the new value; it does not mean you intend your draft to replace it. The stated product behavior is to keep the draft, explain the conflict and let the person load the saved version or create a separate checkpoint, which is exactly the message text at `src/voyages.ts:206`.

### 31. "Is this optimistic concurrency the same as server authorization?" (mid)

No, and the course says so. There is no account, no server, no tenant boundary and no backup (`astraupskill/VERIFICATION.md:69`). The slot guard at `src/voyages.ts:193` reads like authorization but is a kind check inside one origin's database. Behind an API you would add `If-Match`, return 428 when it is absent, and map zero affected rows from `UPDATE ... WHERE id = ? AND revision = ?` to 409.

### 32. "What is the weakest part of this design?" (mid)

Search and paging. `src/voyageLibrary.ts:135-136` filters the full in-memory array with `String.includes` on title, notes and seed, and pages it eight at a time at `src/voyageLibrary.ts:137`. That is fine because `maxCheckpoints` is 50 (`src/voyages.ts:29`), and it is exactly the code you would have to replace first if the cap moved.

### 33. "What happens if IndexedDB never responds?" (mid)

`open()` arms an 8000 ms timer at `src/voyages.ts:76` and rejects with a `storage` error naming the recovery: close older tabs, and you can still play and export. `onblocked` and `onerror` share that path, and a late `onsuccess` closes the handle it was given (`src/voyages.ts:88`). `src/main.ts:55-58` then runs the app with `repository = null` and a recovery message, so the game is playable without saves.
