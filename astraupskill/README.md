# Tidebound: from a game to durable CRUD engineering

This course uses a real browser application to teach skills you will reuse in ordinary CRUD web development. Tidebound is a colony and shipping simulator. Its voyage library is a small document application inside that game: you create named snapshots, read and search a collection, update titles and learning notes, replace a saved world, archive records, restore them, and delete archived records. The domain remains a game; the engineering problems are the same ones found in a notes app, project tracker, document editor, or inventory tool.

**Verified implementation:** 44 unit/domain tests and 32 real-browser workflows passed. A normal clean install rebuilt the same assets used in the browser checks. Read the [verification record](VERIFICATION.md) for additional gates, exact scope and limits. Older reports in `artifacts` describe their recorded versions; their claims are not substituted for current evidence.

## Time and hardware budget

| chapter | minutes |
|---|---|
| 01 map | 40 |
| 02 concepts | 60 |
| 03 worked change | 90 |
| 04 testing | 45 |
| 05 practice | 60-90 per exercise |
| 06 solutions | 40 |
| 07 trace lab | 45 |

`npm ci` and `npm run build` take about 4 minutes together on a laptop. `npm run test:library` and `test:browser` need Chrome with WebGL2 (the game renders to a canvas); on a machine without it, skip them and rely on `npm test`. The `$env:TIDEBOUND_URL` lines in the browser checks are PowerShell; on macOS/Linux use `TIDEBOUND_URL=http://127.0.0.1:4173 npm run test:library`.

## Prerequisites and glossary

**Prerequisites:** functions, arrays and objects; basic TypeScript annotations; HTML forms and `async`/`await`; promises that reject. No Three.js needed, so leave the renderer alone at first. The `buildsql` course here is a natural predecessor.

| term | meaning | where in this project |
| --- | --- | --- |
| record | one saved entity with a stable identity; renaming it keeps that identity | `Voyage` in `src/voyages.ts` |
| snapshot | world state frozen at a moment, stored apart from its record | the `snapshots` object store and `snapshot(raw)` in `src/voyages.ts` |
| revision | which saved version the editor read; not a timestamp, not a game day | `revision` on `Voyage`, incremented in `VoyageRepository.write` |
| expected revision | the revision a caller must present for a write to be accepted | the `revision` argument of `edit`, `replace` and `delete` in `src/voyages.ts` |
| conflict | the rejection when the stored revision no longer matches | `new VoyageError('conflict', ...)` in `VoyageRepository.write` |
| transaction boundary | revision check, record and snapshot commit together or not at all | `this.db.transaction(['voyages', 'snapshots'], mode)` in `src/voyages.ts` |
| validation | the shape and rule check on every read and write | `metadata(title, notes)` and the record guard in `src/voyages.ts` |
| name key | the normalized title used as a unique index, so duplicates fail | `store.createIndex('nameKey', 'nameKey', { unique: true })` in `src/voyages.ts` |
| typed error code | the cause carried with a failure so the dialog offers the right recovery | `VoyageError` with codes conflict, invalid, missing and storage in `src/voyages.ts` |
| archive and restore | a reversible soft state; only archived records may be deleted | `archive(id, revision, archived)` in `src/voyages.ts`, driven from `src/voyageLibrary.ts` |
| quota guard | count and byte limits refused before a write, not discovered on failure | `maxCheckpoints` and `maxBytes` in `VoyageRepository.write` |
| origin | the port and hostname deciding which storage area you are looking at | the database opened in `src/voyages.ts`; port 5180 and 5181 are separate libraries |

## Start locally

Read the project’s [run instructions](../README.md), then run these commands from the project root:

```powershell
npm ci
npm run dev
```

Open `http://127.0.0.1:5180/` in a WebGL2-capable browser. The game starts with an inhabited home island. Pause the simulation, open Settings, and enter the voyage library. Save a checkpoint named `Before the first farm`. In its notes, describe your hypothesis: for example, “Adding a farm should increase food production, but it also consumes workers.” Close the library, build the farm, then create another checkpoint. You now have two comparable experiments with independent identities.

Keep the origin stable. A different port or hostname is a different browser storage area. `localhost:5180`, `127.0.0.1:5180`, and `127.0.0.1:5181` do not share these records. This is an application boundary, not an installation failure. Export a snapshot if you need to move it.

## A learning sequence with concrete outcomes

1. Follow the [codebase map](01-CODEBASE-MAP.md). Draw the path from a form submission to the repository and back to a visible success message. Your output is a one-page explanation with actual function names.
2. Work through [concepts](02-CONCEPTS.md). Use two browser tabs to distinguish a stale write from a duplicate title. Your output is a table of expected database outcomes, including rejected operations.
3. Read the [worked change](03-WORKED-CHANGE.md). Explain why the version check belongs inside the write transaction. Your output is a short review comment on an intentionally unsafe alternative.
4. Run the [testing and debugging](04-TESTING-AND-DEBUGGING.md) labs. Inspect a failing assertion and establish whether it concerns domain rules, storage, the controller, or rendering.
5. Complete the [practice ladder](05-PRACTICE.md) without reading the [solutions and review](06-SOLUTIONS-AND-REVIEW.md) first. Preserve the acceptance criteria and bring evidence to your review.
6. Finish the [trace lab](07-TRACE-LAB.md). Trace both a successful save and a losing concurrent save. Use the [verification record](VERIFICATION.md) to distinguish checked behavior from known limitations.

## What counts as mid-level understanding

Completing a form is the beginning. You should also be able to answer what happens if the user double-clicks, another tab updates the record, storage fills up, an import contains a broken reference, a browser closes during a write, or a list refresh completes after the user has moved to another screen. Do not answer these with “the button is disabled.” The repository must protect data even when UI assumptions fail.

Your final explanation should name the authoritative state, the commit boundary, the source of the expected revision, and the recovery choice offered to the user. It should also be honest about the boundary of this project: IndexedDB is local browser storage. It is not server authentication, tenant isolation, a cloud backup, or a guarantee that data survives browser eviction. Learning where a design stops is part of learning to design it well.

## The verified library

The production interface was exercised with real browser storage and inspected at both sizes. The narrow dialog scrolls vertically to keep its controls reachable.

![Desktop voyage library](images/desktop.png)

[View the narrow library screenshot](images/narrow.png).
