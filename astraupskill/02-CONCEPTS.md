# Concepts that transfer to CRUD web applications

Use [the codebase map](01-CODEBASE-MAP.md) to locate the examples. The point of this lesson is to explain why each mechanism exists, including what it does not guarantee.

## Stable identity, mutable fields, and snapshots

A checkpoint named `Before the farm` may later become `Before the second farm`. Its ID stays the same. Its revision increases. Its snapshot remains unchanged unless the user explicitly replaces the snapshot. This is why `edit` and `replace` are separate operations in [the repository](../src/voyages.ts).

Imagine a document editor that rewrote a document’s content every time its title changed. Users would lose work because two different intentions shared one oversized update operation. Small intent-specific methods make the permitted changes easier to review and test.

The repository stores a serialized world as a string. A read produces newly parsed state. Mutating that returned state must not change the stored snapshot until another explicit write commits. This avoids aliasing: two parts of the application accidentally sharing a mutable object and treating it as an immutable historical copy.

## Atomicity: a record and its contents agree

The library has two object stores. `voyages` holds metadata; `snapshots` holds the full JSON world. A checkpoint create writes both in one transaction. Delete removes both in one transaction. A failed later request aborts the transaction, including earlier successful requests.

Consider this unsafe sequence:

```ts
await saveMetadata({ title: 'After the farm', day: 8 });
await saveWorld(serializedWorld); // fails because storage is full
showSuccess();
```

If those calls use independent transactions, the title and summary might claim a newer world than the actual snapshot. The user sees convincing but false information. The safe design makes one transaction responsible for both stores and reports success only at its completion boundary. See the browser platform’s [transaction completion documentation](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event).

Atomicity is not immortality. Browser storage can be removed, evicted, or lost. A committed local transaction is not a remote backup. Exports provide a portable copy; users must actually keep that copy somewhere appropriate.

## Optimistic concurrency: detect rather than guess

Two tabs read revision 3. Tab A changes the title and commits revision 4. Tab B tries to change the notes using revision 3. The second transaction reads the current record and rejects the mismatch. Both the comparison and the mutation occur inside that write transaction.

```text
Tab A: read v3 ── edit title ── compare v3 ── commit v4
Tab B: read v3 ───────── edit notes ── compare v3 with v4 ── reject
```

Moving the comparison into the controller creates a time-of-check/time-of-use gap. Another tab could commit after your controller checked the revision but before it wrote. Disabling a button prevents some duplicate clicks in one page; it does not coordinate separate tabs. A single-page operation queue and an IndexedDB transaction are complementary tools.

Do not resolve a conflict by automatically adopting the new revision and resending the old draft. That is an overwrite with extra steps. Keep the draft available, explain the conflict, and let the person review the saved version or create a separate checkpoint. A future merge feature would need field-level comparison and explicit choices.

## Uniqueness is different from identity

Checkpoint titles are trimmed and normalized, then compared using a lowercase key. A unique index rejects two checkpoint titles with the same key, including a concurrent attempt. The UUID remains the identity even if the title changes.

This rule applies to archived checkpoints too. Archiving does not release the title. That avoids an ambiguous restore operation in which an old checkpoint cannot regain its name. There are other valid product choices, but they require different acceptance criteria and index design. Explain the chosen behavior before editing the code.

## Archive is a reversible state; delete removes data

Archive retains the record and snapshot while hiding the checkpoint from the active list. Restore reverses that change. Permanent deletion requires the current archived revision. A second tab cannot delete a checkpoint using an old archive screen after someone restored or updated it.

The automatic and manual slots are special records. They cannot be renamed, archived, or deleted through checkpoint operations. The repository enforces this rule, independently of which buttons the UI displays. This is a useful authorization analogy, but it is not actual user authorization: this project has no accounts, server, or multi-tenant access boundary.

## Input validation and safe display solve different problems

The parser establishes whether imported state obeys domain rules. The title/notes validator establishes size and formatting limits. HTML escaping establishes that user-provided strings appear as text rather than executable markup in the dialog. None replaces the others.

For example, `<img src=x onerror=alert(1)>` could be a user’s literal note about a security lesson. Displaying it safely means escaping markup, not assuming that every saved string is trusted. Conversely, escaping a negative inventory quantity does not make that quantity valid.

Continue with [the worked change](03-WORKED-CHANGE.md). Before moving on, give an example of a failure prevented by each mechanism: identity, snapshots, atomicity, revision checks, uniqueness, archive rules, validation, and escaping. If two answers sound identical, revisit the distinction.
