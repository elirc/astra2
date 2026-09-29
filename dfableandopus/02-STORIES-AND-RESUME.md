# Stories, bullets and the spoken summary

## Story 1: two tabs, one save key

**Situation.** Tidebound persisted the world by assigning `tidebound.manual` or `tidebound.autosave` in localStorage and then writing a separate date key. The preserved original is in `docs/original/src/main.ts`. Nothing recorded which version a page had read, so a second tab left open across a session could overwrite work accepted in the first.

**Task.** Stop silent overwrites without preventing people from opening a second tab.

**Action.** I replaced the key assignment with `VoyageRepository` in `src/voyages.ts`. Every mutation carries an expected revision and funnels into one private `write` that opens a single `readwrite` transaction over the `voyages` and `snapshots` stores (`src/voyages.ts:201`), reads the current record, and throws `VoyageError('conflict', ...)` when `(current?.revision ?? 0) !== revision` (`src/voyages.ts:205`). The accepted write increments the revision exactly once at `src/voyages.ts:211`. In the controller, `perform()` catches the rejection and sets only `message` and `failed` (`src/voyageLibrary.ts:119`), so the draft title and notes are re-rendered unchanged.

**Result.** `tests/voyages.test.ts` carries 18 repository regressions, including `allows exactly one writer of a shared expected revision` at `tests/voyages.test.ts:111`, which races two real connections and asserts one fulfilled, one `conflict`, and a coherent final record at revision 2. The browser suite recorded 19 of 19 library workflows passing against real IndexedDB, including a cross-tab edit with a retained losing draft (`astraupskill/VERIFICATION.md:10`).

## Story 2: the refund that ate the warehouse

**Situation.** Demolishing a building refunds half its material cost, capped by remaining storage room. A warehouse contributes island capacity only while it is enabled, so pausing one can leave existing inventory above effective capacity.

**Task.** Confirm whether the reported inventory loss was real and fix the accounting without changing the intended refund rule.

**Action.** I reproduced it from constructed state: zero every resource on the home island, set wood to 1000, disable the warehouse, remove the lumberyard. Remaining room evaluated to -600, and `inventory[r] += refund` therefore subtracted 600 wood. The fix clamps the room to zero at `src/engine.ts:83` and the per-resource loop at `src/engine.ts:84` decrements `room` as it spends it, so the refund can be zero but never negative. The pre-existing guard at `src/engine.ts:80` that blocks removing an *enabled* warehouse when goods would not fit was left alone; it was never the failing path.

**Result.** A side-by-side execution of the preserved original against the current source records wood 1,000 to 400 versus 1,000 to 1,000 (`astraupskill/VERIFICATION.md:17`). `tests/demolition.test.ts` now holds three cases, starting with the paused-warehouse regression at `tests/demolition.test.ts:5`.

## Story 3: a fixture that made a clean checkout fail

**Situation.** One late-game case depended on `artifacts/late-game-save.json`, a file only the progression test regenerates. On a fresh checkout the default suite could fail for a missing fixture rather than a defect.

**Task.** Keep the coverage while keeping `npm test` honest.

**Action.** I moved the case to `tests/late-game.fixture.test.ts` and excluded it from the default run at `vitest.config.ts:6`, then gave it a dedicated `vitest.fixture.config.ts` behind `npm run test:fixture`.

**Result.** The default run is 43 unconditional cases across four files with exit 0, plus one fixture-gated case run separately, as `astraupskill/VERIFICATION.md:9` states.

## Resume bullets

- Replaced an unconditional localStorage save with a versioned IndexedDB repository (`VoyageRepository`, 227 lines) that commits record metadata and the serialized world in one transaction, eliminating cross-tab lost updates; covered by 18 repository regressions in `tests/voyages.test.ts`.
- Designed a four-code typed error contract (`conflict`, `invalid`, `missing`, `storage`) that drives user-facing recovery text and maps one-to-one onto HTTP 409/400/404/503 for a later server port.
- Fixed a negative-refund defect in building demolition that destroyed 600 units of stored wood when a warehouse was paused; verified by side-by-side execution of the original and current sources and three regression tests.
- Enforced collection limits inside the write transaction (50 checkpoints, 5 MB per world, 50 MB aggregate), including a test that races two creators at the 49-record boundary and asserts exactly 50 records afterwards.
- Stabilised the test suite to 43 unconditional cases with exit 0 by isolating a fixture-dependent late-game case behind its own config and script.

## Sixty-second spoken summary

Tidebound is a browser colony simulator, but the part I rebuilt is an ordinary document CRUD app: you save named snapshots of your world, search them, rename them, replace them, archive and delete them. The original saved by writing a localStorage key, so two tabs silently overwrote each other. I built a repository over IndexedDB with two stores, metadata and payload, so listing fifty checkpoints never loads fifty worlds. Every mutation passes the revision it read; a single readwrite transaction re-reads the record, compares that revision, checks the quota, writes both stores, and the promise resolves on transaction complete rather than on put. A stale write gets a typed conflict and the user keeps their draft. I also fixed an engine bug where a demolition refund could go negative and consume existing inventory. The honest limit is that this is local browser storage: no accounts, no server, no backup, and I can show you which pieces move server-side if it got one.

## What I would do next

Exercise 4 in `astraupskill/05-PRACTICE.md:29` is the real gap: a three-way conflict panel showing the base metadata, the stored metadata and the local draft, with an explicit choice submitted against the reviewed revision. Second, exercise 6 at `astraupskill/05-PRACTICE.md:45`: re-render the library with a framework while `src/voyages.ts` takes no diff and `tests/voyages.test.ts` passes unchanged, which lets `escape()` at `src/voyageLibrary.ts:3` be deleted rather than maintained.
