# Worked change: protect a save from another tab

Read [the concepts lesson](02-CONCEPTS.md) first. This walkthrough follows the versioned save implementation in [src/voyages.ts](../src/voyages.ts), its integration in [src/main.ts](../src/main.ts), and the editor in [src/voyageLibrary.ts](../src/voyageLibrary.ts).

## The original behavior

The original application wrote the current world into `tidebound.manual` or `tidebound.autosave` in localStorage. It then wrote a separate date key. That was a useful small-game implementation, but it did not identify which saved version the page had previously read. Two tabs could replace the same key independently. The date write was also separate from the world write.

The preserved original source is in [docs/original/src/main.ts](../docs/original/src/main.ts). Search for `function save`. Do not run the preserved copy or treat it as the current entry point. Use it to explain the original boundary: an unconditional browser key assignment, followed by a separate timestamp assignment.

## Write the user story before the mechanism

“As a learner comparing experiments in two tabs, I want to keep both versions when the same saved voyage changes, so an old tab cannot silently overwrite work I accepted elsewhere.”

Turn that story into observable outcomes:

1. Both tabs can read the same checkpoint.
2. The first edit can commit normally.
3. The second edit must either use the newer revision intentionally or be rejected.
4. Rejection must leave the accepted title, notes, world, and revision unchanged.
5. The losing editor must retain the text the learner typed and explain a recovery choice.

Notice that this story is about preserving information. It does not require pessimistic locks that stop a person from opening a second tab. Optimistic concurrency lets both editors work and resolves the conflict at the write boundary.

## Add the expected revision

The public update method takes the record ID, expected revision, and intended editable fields:

```ts
repository.edit(checkpoint.id, checkpoint.revision, draftTitle, draftNotes);
```

The revision comes from the record loaded into the editor. It must not come from a fresh list request immediately before every save, because that would conceal the fact that the draft was based on an older version. A list refresh is for reviewing current information, not automatically authorizing old content to replace it.

Inside `write`, the transaction reads the record, validates it, compares the stored revision with the caller’s revision, and only then constructs the next value. A successful mutation increments the revision exactly once. Creating a new identity uses revision zero to mean “must not exist.” Reserved save slots also use that rule during initial adoption of legacy saves.

## Keep the comparison and mutation together

Here is an intentionally unsafe alternative:

```ts
const current = await repository.read(id);
if (current.voyage.revision !== expected) throw new Error('Conflict');
await unrelatedWriteTransaction(id, draft);
```

Another writer can commit between those two transactions. Your review comment should point to that gap. The problem is not that the comparison is wrong; the problem is that it no longer constrains the later mutation.

The actual repository uses a single readwrite transaction covering both object stores. It does not await a network request, a timer, or a user dialog inside an IndexedDB request callback. The request chain remains inside the transaction’s lifetime. Read the platform’s [IndexedDB usage guide](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB) for background on request callbacks and transaction activity.

## Preserve the losing draft

In the controller, `title` and `notes` are draft state. Input events update those strings. During a save, controls are disabled and a working message is displayed. If the repository rejects the write, the controller displays the error and renders the same draft strings again. It does not replace them with the selected record’s old strings or the newest server-like value.

This is where correct storage behavior becomes usable product behavior. A rejected update that discards five paragraphs of notes protects the database while still failing the user. Both boundaries matter.

## Verify the invariant, not the line of code

[tests/voyages.test.ts](../tests/voyages.test.ts) opens two repository connections to the same isolated database and submits competing writes with the same expected revision. The test asserts that exactly one succeeds, the losing result is a conflict, and the final record contains one coherent accepted edit. It does not assert which tab always wins; transaction scheduling is not the product contract.

A second regression attempts a stale snapshot replacement after a metadata edit. The old world must remain unchanged, and the accepted metadata must remain current. This catches implementations that validate the revision for one store but accidentally update the other store anyway.

Finish by writing a short PR description: the concrete lost-update problem, the new observed behavior, the transaction boundary, and the tests that exercise it. Avoid claiming this creates cloud synchronization or authorization. Continue with [testing and debugging](04-TESTING-AND-DEBUGGING.md).

## A second worked fix: a refund must not consume existing goods

The same boundary-first reasoning applies inside the game. A warehouse increases an island's capacity while enabled. Pausing it can leave existing inventory above the reduced capacity. That does not mean the game should delete those existing goods.

The original demolition code calculated remaining storage as `capacity - currentInventory`, then used the smaller of that value and the material refund. With 1,000 wood and only 400 current capacity, the calculated room was negative 600. Adding that “refund” removed 600 wood. A side-by-side execution of the preserved original source reproduced exactly that change: 1,000 became 400.

The fix clamps available refund space to zero:

```ts
let room = Math.max(0, capacity - currentInventory);
const refund = Math.min(room, eligibleRefund);
inventory[resource] += refund;
room -= refund;
```

The current execution keeps all 1,000 wood. [tests/demolition.test.ts](../tests/demolition.test.ts) also covers removing an already-paused warehouse and protecting the last harbor when it is paused. A disabled warehouse has already stopped contributing capacity, so removing it must not pretend to subtract another 600 units.

This example transfers to inventory and billing applications. A calculation called `refund`, `available`, or `remaining` does not automatically obey its name. Define its permitted range, test the boundary states that make it negative, and check the final invariant. Here the invariant is that demolition refunds never consume pre-existing inventory, even when current inventory exceeds effective capacity.
