# Interview prep built on Tidebound's voyage library

This folder turns the same codebase the `astraupskill/` course teaches into job-readiness material for CRUD web-app roles. The project is Tidebound (`package.json` name `tidebound`), a TypeScript/Vite browser game whose voyage library in `src/voyages.ts` is a complete document CRUD application: create, list, search, edit, replace, archive, restore and delete named world snapshots in IndexedDB, with optimistic concurrency and a typed error contract.

## The pitch, one paragraph

I took a single-player game that saved its world by assigning a localStorage key and replaced that with a versioned repository. `VoyageRepository` in `src/voyages.ts` stores metadata in a `voyages` object store and the serialized world in a separate `snapshots` store, and every mutation goes through one private `write` method that reads the record, compares the caller's expected revision, enforces the 50-checkpoint and 50 MB quotas, and puts both stores inside a single `readwrite` transaction (`src/voyages.ts:201`). A stale write is refused with `VoyageError('conflict', ...)` (`src/voyages.ts:205`) instead of silently overwriting another tab. I also fixed a real accounting bug in the game engine: demolition refunds computed `capacity - inventory` without a floor, so removing a lumberyard while a warehouse was paused destroyed 600 wood; `src/engine.ts:83` now clamps that room to zero. Evidence: 43 unconditional test cases plus one fixture-gated case, 19 browser library workflows and 13 gameplay workflows, recorded in `astraupskill/VERIFICATION.md`.

## Target stacks

Everything here maps to Node/TypeScript roles first. The repository interface (`list`, `read`, `create`, `edit(id, revision, ...)`, `archive`, `replace`, `delete`, four error codes) is transport-agnostic, so `astraupskill/08-THE-SAME-REPOSITORY-BEHIND-AN-API.md` already shows the Express/SQLite version with `If-Match`, 409 and 428.

## Two-week plan

| days | work |
|---|---|
| 1-2 | Re-read `src/voyages.ts` end to end, then answer the screening group in [01-INTERVIEW-QUESTIONS.md](01-INTERVIEW-QUESTIONS.md) out loud |
| 3-4 | Deep-dive group; be able to draw the write transaction from memory |
| 5-6 | [03-CODE-READING-DRILL.md](03-CODE-READING-DRILL.md), timed, answers covered |
| 7-8 | Rehearse [02-STORIES-AND-RESUME.md](02-STORIES-AND-RESUME.md) and cut the 60-second summary to time |
| 9-11 | Do [04-TAKE-HOME.md](04-TAKE-HOME.md) for real and grade yourself against its rubric |
| 12-13 | [05-SYSTEM-DESIGN-FOLLOWUPS.md](05-SYSTEM-DESIGN-FOLLOWUPS.md); practise naming the trade-off, not just the answer |
| 14 | [06-FLASHCARDS.md](06-FLASHCARDS.md) and the behavioral group |

Honesty rule for every answer: this is origin-local browser storage. There is no server, no account, no tenant isolation and no backup. Saying so is the strong answer, not a weakness.
