# Trace lab: from a click to a committed checkpoint

This lab joins the [codebase map](01-CODEBASE-MAP.md), [worked change](03-WORKED-CHANGE.md), and [testing guide](04-TESTING-AND-DEBUGGING.md). Use a synthetic voyage and two browser tabs on the same local origin. Export valuable work first if you are using your own browser profile; automated checks should use isolated contexts instead.

## The revision check traces A, B and C all pass through

`src/voyages.ts:199` is the single write path. Note that the comparison happens inside the transaction, on the value just read, and that `revision + 1` is assigned only after it passes — that is why Trace B advances one revision, not two.

```ts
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
```

## Trace A: a successful create

Open Settings, then the voyage library. Opening the library pauses the simulation. Choose a title such as `Before the warehouse` and write a note explaining the experiment. Before submitting, predict the following values: record kind, initial revision, archive state, and whether the stored world should contain the note.

Follow the submit listener in [src/voyageLibrary.ts](../src/voyageLibrary.ts). It sets the pending state, preserves draft strings, captures the current world through the supplied callback, and calls `repository.create`. The world snapshot is serialized game state; the learning note is separate metadata.

In [src/voyages.ts](../src/voyages.ts), `metadata` normalizes and validates text. `snapshot` invokes the game parser, checks the UTF-8 byte size, and calculates the display summary. `create` supplies a new UUID and an expected revision of zero. `write` verifies that this identity is absent, checks the collection limits, and queues the record and payload writes.

The transaction’s `complete` event resolves the promise. The controller then reloads the list and displays success. Write down the exact point where the application is allowed to say “saved.” If you place that point at the click, validation success, or first `put` success, revisit the transaction lesson.

Now open developer tools and inspect the two object stores. Find the shared ID. Confirm that the metadata store has the title and notes, while the snapshot store has serialized game JSON. Close developer tools without editing either record.

## Trace B: a losing update

Open the same checkpoint’s editor in Tab A and Tab B. Record the revision displayed or inspected in each tab. Type different notes. Save Tab B first and wait for its saved result. Then save Tab A.

Predict the database state before looking. Tab B’s notes should remain accepted. Tab A’s draft should remain in the editor. The record should have advanced one revision, not two. There should be one record and one payload for that identity.

Trace the rejection through `write`: the stored revision differs from the caller’s expected revision, a conflict error is raised, and the transaction aborts. Follow that rejection back through the controller’s `perform` method. Explain why retaining the draft requires explicit controller state rather than relying on whatever text happens to remain in a DOM input after re-rendering.

Return to the list and refresh it. That refresh is a review action. It does not silently retry your rejected draft. Describe the separate steps required if you want to apply a chosen version after seeing the current saved content.

## Trace C: archive versus delete

Archive a synthetic checkpoint. It disappears from the active list but remains available in the archived view. Export it from that view and verify that its world still exists. Restore it and check that it returns to the active collection.

Archive it again and enter the delete confirmation. Cancel once and confirm that both record and payload remain. Then confirm deletion. Inspect the stores and verify that neither half remains. The active game should remain playable because deleting a historical checkpoint is not the same operation as replacing live state.

For a concurrency variant, let Tab A open the archived delete confirmation while Tab B restores the checkpoint. Tab A’s old revision must no longer authorize deletion. Explain why checking only `archived === true` in the UI is insufficient.

## Trace D: automatic saves and page lifetime

Read `enqueue`, `save`, and `switchVoyage` in [src/main.ts](../src/main.ts). The operation queue serializes one page’s pending work. Generation checks keep an old queued snapshot from becoming a later world after an intentional load. Expected revisions protect against separate pages. These are distinct scopes of ordering.

Automatic writes occur periodically while the application runs, with a best-effort attempt when the page becomes hidden. The implementation does not promise that an asynchronous database operation can finish after page teardown. A person should wait for a committed save or export before relying on recent progress. Read the visible save status as evidence of an outcome, not merely evidence that a timer fired.

## Your final artifact

Produce a sequence diagram for one successful write and one conflict. Label the controller, repository, transaction, and stored record. Add a short incident note describing what the user sees when storage fails. Include the observed revision numbers and the test or manual steps used to verify them. Consult [the verification record](VERIFICATION.md) for the current implementation’s actual checked scope and limits.
