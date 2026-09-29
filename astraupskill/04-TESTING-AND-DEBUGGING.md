# Testing and debugging the real boundaries

Use the [worked change](03-WORKED-CHANGE.md) as the behavior specification. This lesson explains what each layer of verification can establish. The [verification record](VERIFICATION.md) must record actual results; a command in this lesson is an instruction to run a check, not evidence that it has passed.

## Run the smallest meaningful check first

From the project root:

```powershell
npm run check
npm test -- tests/voyages.test.ts
npm test
npm run build
```

TypeScript checks relationships between typed values and function calls. It does not prove that imported JSON is safe, transactions roll back, or the UI preserves a draft. The repository tests exercise the actual repository against a test implementation of IndexedDB. The complete suite also protects the existing economy and progression behavior. The production build verifies that the application can be bundled with the chosen versions and targets.

Original source snapshots are reading material. The test configuration explicitly includes the active `tests` directory so it does not discover a second suite under `docs/original/tests`. Counting an archived copy of the same tests would inflate evidence without adding coverage.

## Read a regression test as a small experiment

Open [tests/voyages.test.ts](../tests/voyages.test.ts). Find the competing revision test. Identify its arrange, act, and assert steps:

- Arrange a checkpoint and a second connection to the same test database.
- Act by submitting two updates based on the same revision.
- Assert one accepted change, one conflict, and a coherent saved record.

The second connection matters. Testing two function calls against a fake in-memory map that your test controls would not prove how IndexedDB serializes transactions. The test implementation helps exercise the repository quickly, but real-browser tests are still needed to check the platform and interface together.

Avoid brittle assertions such as “Tab A always wins.” The requirement is one winner, not a fixed scheduling order. Conversely, “at least one succeeds” is too weak: both succeeding would permit the lost update you are trying to prevent.

## Inject a failure after an earlier write

The rollback regression intercepts the payload store’s `put` and throws a synthetic quota error. The metadata write has already been requested. The test then reads both stores and requires them to remain empty. A similar replacement test requires the previous record and world to remain intact.

This is a targeted fault injection. Its purpose is to establish that the repository aborts the transaction when a later operation fails. It does not estimate a browser’s actual storage quota. Real quota varies by browser, device, available disk, and policy. Report the tested invariant precisely.

## Debug a failed save in a sensible order

Start with the visible error. Is it a conflict, invalid input, missing record, or storage failure? Then inspect the relevant record in browser developer tools under IndexedDB. Record its ID, revision, title, and archive status. Do not clear storage as a first debugging step; that destroys the evidence and may destroy a learner’s experiments.

Trace the selected revision in the controller, then inspect the revision read inside the write transaction. If those differ, the rejection may be correct. The next question is whether the UI explains it and retains the draft. If they match, follow the write requests and transaction abort event. A constraint error can indicate a duplicate normalized title, including an archived checkpoint.

When an imported world is rejected, reduce the input. Does it parse as JSON? Does it use version 1? Are IDs unique? Does every route reference the correct ship? Does the home island retain a coastal harbor? [src/engine.ts](../src/engine.ts) checks these domain rules before the renderer receives the world.

## Browser checks require isolated data

Use fresh browser contexts for automated checks. A context has its own browser storage, so tests can create and delete synthetic checkpoints without touching a person’s existing collection. The local dev and preview ports are also separate origins. Do not point a test at a public website or reuse your daily browser profile merely because it already has interesting data.

At minimum, verify create, edit, search, snapshot replacement, archive/restore, confirmed deletion, invalid import, manual load, reload after a committed save, and a two-tab conflict. Test a narrow viewport and keyboard navigation. Inspect screenshots for readable error text and reachable controls, not just the absence of horizontal overflow.

## Preserve evidence honestly

Record the command, exit status, package versions, test count, screenshots, and relevant limitations. A test that prints successful assertions but exits nonzero during teardown is not a fully passing run. A historical screenshot is not proof of the current CSS. A development-server check is not a production-build check.

The initial baseline in this improvement pass exposed test failures and a shutdown timeout under the installed tooling. Those are findings to investigate, not numbers to hide by quoting the original release report. The [practice ladder](05-PRACTICE.md) uses these distinctions as part of the review exercise.
