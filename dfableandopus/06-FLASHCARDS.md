# Flashcards: Tidebound voyage library

Cover the right column. Forty cards.

| Question | Answer |
|---|---|
| Which two object stores does the library create? | `voyages` (metadata) and `snapshots` (raw world), both created at `src/voyages.ts:80-82` |
| What is the database name? | `tidebound.voyage-library`, the default argument of `VoyageRepository.open` at `src/voyages.ts:68` |
| The four `VoyageError` codes? | `conflict`, `invalid`, `missing`, `storage` (`src/voyages.ts:22`) |
| HTTP status for each code behind the Express port? | 400 invalid, 404 missing, 409 conflict, 503 storage (`astraupskill/08-THE-SAME-REPOSITORY-BEHIND-AN-API.md:9-14`) |
| What status does a PATCH without `If-Match` return? | 428, precondition required |
| Line that rejects a stale write? | `src/voyages.ts:205`, `(current?.revision ?? 0) !== revision` |
| How much does an accepted write increment the revision? | Exactly one, at `src/voyages.ts:211`, written as `revision + 1` not `current.revision + 1` |
| Why `revision + 1`? | `create` passes expected revision 0 with `current === undefined` (`src/voyages.ts:149`) |
| What does expected revision 0 mean? | The record must not exist |
| Maximum title length? | 80 characters, after trim and NFC normalization (`src/voyages.ts:34`) |
| Maximum notes length? | 2,000 characters (`src/voyages.ts:35`) |
| Maximum size of one serialized world? | 5,000,000 UTF-8 bytes, measured with `TextEncoder` at `src/voyages.ts:40-41` |
| Checkpoint cap, and does it include archived records? | 50, including archived (`maxCheckpoints`, `src/voyages.ts:29`) |
| Aggregate snapshot byte cap? | 50,000,000 (`maxBytes`, `src/voyages.ts:28`) |
| Where are those caps checked? | Inside the write transaction after a second `getAll()`, `src/voyages.ts:215-219` |
| What makes titles unique? | The `nameKey` unique index at `src/voyages.ts:81`, over `'checkpoint:' + title.toLowerCase()` |
| Why `normalize('NFC')` on the title? | So `Café` and `Cafe` plus a combining accent collapse to one key (`src/voyages.ts:33`) |
| What error does a duplicate title actually produce? | A `storage`-coded error from the `ConstraintError` branch of `tx.onabort` (`src/voyages.ts:111-112`), not `conflict` |
| Does archiving release the title? | No; `tests/voyages.test.ts:195` pins that |
| Precondition for permanent delete? | The record must be archived (`src/voyages.ts:186`) |
| How does `write` signal a delete? | The `change` callback returns `null` (`src/voyages.ts:208`) |
| Can you replace an archived checkpoint's snapshot? | No, `src/voyages.ts:209` requires restoring it first |
| Which operations cannot touch the `manual`/`autosave` slots? | edit, archive, delete, via `checkpoint()` at `src/voyages.ts:193` |
| When does the transaction promise resolve? | In `tx.oncomplete` (`src/voyages.ts:110`), not when `put` succeeds |
| What does `guard()` do? | Wraps a callback body, captures a throw into `failure`, calls `tx.abort()` (`src/voyages.ts:107-109`) |
| Why is `delete next.raw` needed at `src/voyages.ts:213`? | `snapshot()` spreads `raw` into the record; without it the whole world lands in the metadata store |
| What consistency check does `read` perform? | Recomputes the summary from the payload and rejects if `bytes`, `seed`, `day` or `buildings` disagree (`src/voyages.ts:138-140`) |
| Timeout on opening the database? | 8000 ms, `src/voyages.ts:76` |
| Checkpoint id format? | `voyage-` plus a v4 UUID, enforced by the regex at `src/voyages.ts:49` |
| Sort order of `list()`? | `updatedAt` descending, ties broken by `id` (`src/voyages.ts:122`) |
| Page size in the dialog? | 8 cards (`src/voyageLibrary.ts:137`) |
| What does the search box match on? | Title, notes and seed concatenated and lowercased, in memory (`src/voyageLibrary.ts:136`) |
| What survives a rejected save in the controller? | The draft `title` and `notes`; `perform()` sets only `failed` and `message` (`src/voyageLibrary.ts:119`) |
| Purpose of `enqueue` in `src/main.ts:26`? | Serializes operations within one page; it does nothing about other tabs |
| What happens to a slot after a `conflict` on save? | It is added to `blockedSlots` and autosave stops for it (`src/main.ts:203`) |
| The demolition bug in one line? | `capacity - inventory` had no floor, so a paused warehouse made the refund negative and consumed stock; fixed by `Math.max(0, ...)` at `src/engine.ts:83` |
| Numbers the demolition comparison recorded? | Original wood 1,000 to 400; current 1,000 to 1,000 (`astraupskill/VERIFICATION.md:17`) |
| Counted verification evidence? | 43 unconditional cases plus 1 fixture-gated, 19 library browser workflows, 13 gameplay workflows |
| Which test file is excluded from `npm test`, and how is it run? | `tests/late-game.fixture.test.ts`, excluded at `vitest.config.ts:6`, run by `npm run test:fixture` |
| Name the honest limit in one sentence. | Origin-local browser storage: no server, no accounts, no tenant isolation, no backup, and data can be evicted (`astraupskill/VERIFICATION.md:69`) |
