# Take-home: duplicate a checkpoint

Time box: 3 to 4 hours. Work in this repository. Do not run installs or change the dependency set; everything you need is already in `package.json`.

## Background we give the candidate

`VoyageRepository` in `src/voyages.ts` stores checkpoint metadata in the `voyages` object store and the serialized world in `snapshots`. Titles are unique on a normalized `nameKey` (`src/voyages.ts:36`, unique index at `src/voyages.ts:81`). The library caps at 50 checkpoints and 50 MB of aggregate snapshot bytes, enforced inside the write transaction at `src/voyages.ts:215-219`.

## The feature

Learners branch experiments. Today the only way to fork a saved checkpoint is to load it, which replaces the active world, and then save a new one. Add a **Duplicate** action that copies an existing checkpoint's snapshot, title and notes into a new record without touching the active game.

Required behaviour:

1. A new public repository method `duplicate(id: string, revision: number, title: string): Promise<Voyage>`.
2. The new record gets a fresh `voyage-` UUID, `revision: 1`, `archived: false`, its own `createdAt` and `updatedAt`, and the **source's** `savedAt`, because the world inside it was captured then, not now. Say in your notes why you chose that or chose otherwise.
3. The new record's `bytes`, `seed`, `day` and `buildings` must be derived from the copied snapshot, not copied from the source record.
4. The notes are copied verbatim. The title is supplied by the caller and validated exactly like any other title.
5. A `Duplicate` button on each active card in `src/voyageLibrary.ts`, opening a view that pre-fills the title with something the user can edit, and a `duplicate` case in the submit handler alongside the existing `create`, `edit`, `delete`, `replace` and `load` cases at `src/voyageLibrary.ts:45-55`.

Required rejections, each with the right `VoyageError.code`:

- `missing` when the source id does not exist.
- `conflict` when the supplied `revision` is not the source's current revision.
- `invalid` when the source is an `autosave` or `manual` slot (reuse the rule at `src/voyages.ts:193`), or when the title fails `metadata()`.
- A duplicate title must be refused. State in your notes which code the caller actually receives and why.
- The 50-checkpoint cap and the 50 MB aggregate cap must both be enforced for the copy.

Duplicating an archived checkpoint is your call. Whichever you choose, write the test and one sentence of reasoning.

## Acceptance criteria

- The source record and its snapshot are byte-identical before and after a successful duplicate, and its revision is unchanged.
- `(await repo.read(copy.id)).raw === (await repo.read(source.id)).raw`.
- The returned `Voyage` has no `raw` property.
- A failed duplicate leaves zero new rows in both stores.
- The active game is not touched; `switchVoyage` and `loadState` in `src/main.ts` are not called.
- `npx tsc --noEmit` is clean.
- `npm test` passes, including the existing 43 cases.

## What to submit

A branch or patch containing your source changes, new tests appended to `tests/voyages.test.ts`, and a `NOTES.md` of at most one page covering: the transaction boundary you chose, the duplicate-title code question above, the `savedAt` decision, and anything you knowingly left out.

Test file: `tests/voyages.test.ts`. Command: `npm test`. That runs `vitest run` under `vitest.config.ts`, which pins `maxWorkers: 1` and excludes `tests/late-game.fixture.test.ts`. The existing suite stubs `indexedDB` with `fake-indexeddb` in `beforeEach` (`tests/voyages.test.ts:10`), gives you `anotherConnection()` for a second writer (`tests/voyages.test.ts:19`) and `inspectStore()` for raw store contents (`tests/voyages.test.ts:24`). Use them; do not build a new harness.

## Grading rubric

| Criterion | Strong | Weak |
|---|---|---|
| Transaction boundary | States plainly whether the source read and the copy write are in one transaction or two, and what a concurrent edit to the source can do in the gap. If two, the `revision` argument is what makes the outcome defensible | Silently does a `read` then a `create` and calls it atomic |
| Error codes | All four codes exercised by assertions on `code`, matching the style of `rejects.toMatchObject({ code: 'conflict' })` at `tests/voyages.test.ts:128` | Asserts only that a promise rejected, or invents a fifth code |
| Quota enforcement | The copy is counted inside the write, so two concurrent duplicates at 49 records cannot both land; test mirrors `tests/voyages.test.ts:212` | Counts `(await repo.list()).length` in the controller before calling the repository |
| Derived summary | `bytes`, `seed`, `day`, `buildings` recomputed via `snapshot()` so `read`'s consistency check at `src/voyages.ts:138-140` cannot trip | Spreads the source record's summary fields onto the copy |
| Failure atomicity | A test injects a `snapshots` `put` failure the way `tests/voyages.test.ts:134` does and asserts no orphan metadata | Only happy-path tests |
| UI boundary | Reuses `perform()` so busy state, focus restoration and the `role="alert"` message all work; keeps the draft title on a rejection | Adds its own try/catch and a `window.alert`, or leaves the button enabled while busy |
| Escaping | Every new interpolated value goes through `escape()` from `src/voyageLibrary.ts:3` | A raw `${...}` of user text inside the `innerHTML` template |

## Reviewer's notes

First thing checked: the tests. We read `tests/voyages.test.ts` before the implementation, and we look for the rejection cases before the happy path. A submission with six happy-path assertions and no `code` assertions scores below one with three tests that all probe failure.

Second: the seam between reading the source snapshot and writing the copy. There is a real design choice here and we want it named. Doing both inside one `readwrite` transaction over both stores is the strongest answer and is possible with the existing `transaction` helper at `src/voyages.ts:99`, but it means duplicating logic that `write` already owns. Reading first and then creating is acceptable if the candidate says out loud that the source could change in between, and explains why passing the source `revision` makes that detectable rather than silent.

Third: the duplicate-title path. The honest answer is that a colliding title surfaces as a `ConstraintError` on the unique index, which reaches the caller through `tx.onabort` as a `storage`-coded error with the message "A checkpoint with that title already exists." (`src/voyages.ts:111-112`), not as `conflict`. A candidate who notices that quirk, tests the message rather than the code the way `tests/voyages.test.ts:198` does, and mentions that a server port would map the unique violation to 409, is showing exactly the reading we want.

Fourth: what did not change. `src/engine.ts`, `src/world.ts` and `src/audio.ts` should have no diff. A duplicate is a storage operation; if the renderer or the simulation needed editing, the boundary was crossed.

We do not grade styling, and we do not expect the browser suites (`npm run test:library`, `npm run test:browser`) to be run; they need Chrome with WebGL2.
