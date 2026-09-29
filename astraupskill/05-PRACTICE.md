# Practice ladder: ship changes with evidence

Complete these exercises in order. Each one has a product behavior, a code-reading starting point, and a verification requirement. Read [solutions and review](06-SOLUTIONS-AND-REVIEW.md) only after you have written your own approach. Work on your own branch or copy and keep synthetic test data separate from valuable saved voyages.

## Exercise 1: distinguish metadata from a snapshot

Create a checkpoint with a title and notes. Record its ID, revision, saved timestamp, seed, day, and building count. Edit the title and notes, then export the snapshot. Explain which values should change and which should remain identical.

Start in [src/voyages.ts](../src/voyages.ts), comparing `edit` with `replace`. Your acceptance criteria are that the identity remains stable, the revision increases, the metadata changes, and the exported world remains the original world. Add a test that compares the exact serialized snapshot before and after the metadata edit.

Review question: why is an updated timestamp insufficient as the concurrency token? Think about two changes occurring within the same clock resolution and clocks that can move backward.

## Exercise 2: add a learning question to each checkpoint

Extend checkpoint metadata with an optional `question` field of at most 300 characters. Use it to record what the learner was investigating: “Does a second warehouse remove this bottleneck?” Add a labeled field in the editor and display it on the card.

Before coding, decide how records created before this field existed will be read. A TypeScript optional property alone is not a migration policy. Your acceptance criteria must cover old records, new records, validation at the repository boundary, safe display of markup-like text, editing, search behavior, and a conflict that retains the question draft.

Do not copy the question into the game state. It describes the experiment, not the simulation. Keep the world parser independent of learning metadata. Your review should show the exact schema and compatibility decision rather than saying “backward compatible” without evidence.

## Exercise 3: compare two checkpoints without loading either

Add a read-only comparison screen for two selected checkpoints. Show differences in seed, game day, treasury, knowledge, number of buildings, and inventory totals. Keep per-island values separate when comparing resources: moving wood between islands does not necessarily change the total wood owned by the player.

Start from `read` and the game contract in [src/types.ts](../src/types.ts). Define what happens when the two snapshots use different seeds. Your acceptance criteria should require clear labeling rather than implying that a different world is a later version of the same experiment.

Test that viewing a comparison changes neither snapshot, neither revision, nor the active game. Handle a checkpoint deleted before the second read completes. If one read fails, display the missing side explicitly; do not fill it with a newly generated game that looks plausible.

## Exercise 4: build a deliberate conflict-resolution workflow

The current editor retains a losing draft and asks the user to review. Extend it with a comparison panel showing the base metadata, the current stored metadata, and the local draft. Allow the user to choose which title and notes to keep, then submit against the reviewed current revision.

This is a three-way comparison, not an automatic retry. If another write happens after the comparison is shown, the next save must conflict again. Your tests should cover independent field changes, the same field changed differently, deletion during review, an archived record, and a duplicate resulting title.

Write down the relationship between “I have seen revision 8” and “I intend my chosen values to replace revision 8.” The product flow must make that intention explicit. Merely fetching revision 8 in the background is insufficient.

## Exercise 5: design a server-backed version

Write a design proposal before implementing it. Map the local repository operations to HTTP endpoints and relational tables. Include accounts, ownership, authentication, authorization on every request, versioned updates, request-size limits, migrations, backups, and transaction boundaries. Explain how users export and delete their data.

For an update, propose a request carrying an expected version, such as an `If-Match` header. Show the conditional SQL update and the zero-row outcome. The browser’s current revision check does not become server authorization simply because the same TypeScript method name is reused.

Keep the proposal bounded. A single-server application with one transactional database can teach the required behavior. Do not add queues, caches, or microservices without a concrete requirement that makes them useful. Compare at least two alternatives, including their operational cost and failure modes.

## Exercise 6: re-render the library with a framework, repository untouched

Replace the `innerHTML` rendering in `src/voyageLibrary.ts` with a component in a framework of your choice (React, Preact, Svelte) that consumes `VoyageRepository` as-is. Acceptance: `src/voyages.ts` has no diff; `tests/voyages.test.ts` passes unchanged; the conflict path still keeps the draft and shows the message; and `escape()` is deleted because the framework escapes for you. Write one paragraph on what the repository boundary bought you during the swap.

## Finish with a review package

For each implemented exercise, provide a short problem statement, before/after behavior, changed files, meaningful test results, and limits. Include a screenshot when the UI changes. Ask a reviewer to challenge what happens under a failed write or a second tab, not just whether the happy path looks good. Use the [trace lab](07-TRACE-LAB.md) to prepare a concrete demonstration.
