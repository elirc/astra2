# Solutions, review questions, and engineering judgment

Use this after attempting [the practice ladder](05-PRACTICE.md). These are explanations of suitable approaches, not claims that the optional exercises have already been implemented. Keep the distinction between delivered behavior and suggested extensions explicit in your own reports.

## Solution 1: metadata has its own change boundary

After editing a title and notes, the ID and original creation time remain unchanged. The revision increases. The update time reflects the metadata mutation. The snapshot’s saved time, exact JSON, seed, day, and building summary remain tied to the stored world. Replacing the snapshot changes those snapshot-related values while preserving the identity, title, and notes.

A good regression compares the raw snapshot string, not just the number of buildings. Two different worlds can have the same building count. The narrower assertion could pass while the application accidentally replaced the world. Conversely, comparing every timestamp for exact equality after a mutation would encode the wrong contract.

Timestamps are useful information for people. Revisions are useful preconditions for writers. Do not force one field to serve both purposes. A monotonically increasing revision under the transaction’s control avoids relying on wall-clock precision or ordering.

## Solution 2: a new field requires a compatibility policy

For the optional learning-question field, a reasonable policy is to treat its absence on old records as an empty string while rejecting an explicitly invalid value. Place this normalization at the repository read boundary. Then persist the normalized field on future writes. Document whether the database version changes and why.

An alternative is a schema upgrade that rewrites old metadata in an upgrade transaction. That can make later reads simpler, but it introduces a migration path and blocked-upgrade behavior that also require tests. Neither approach is automatically superior. The appropriate choice depends on the complexity and volume of existing data.

The form should keep question text in draft state alongside title and notes. On conflict, preserve all three fields. Add the field to escaping and search deliberately. Verify that an old record loads, a new record round-trips, an oversized value fails without mutation, and markup-like text is displayed literally.

## Solution 3: comparison is a query, not a mutation

A comparison should obtain independent parsed snapshots, calculate display values, and leave the active game alone. Avoid calling `loadState` merely to reuse an existing HUD function. That would make a read-only feature unexpectedly change the game.

Separate comparison data from HTML generation. For example, a pure function can return rows containing a label, the left value, and the right value. That function is easy to test with small worlds. The UI then handles missing checkpoints, labels different seeds, and presents units clearly.

Inventory totals need a domain decision. NPC goods are not the player’s inventory, and ship cargo should not disappear from a player-owned total simply because it is at sea. Read [the engine’s resource accounting](../src/engine.ts) before defining the comparison. A mathematically correct sum of the wrong set of entities is still a product bug.

## Solution 4: review the current version before replacing it

A three-way comparison requires the base values used to start editing, the current saved values, and the local draft. For a field changed only locally, retaining the draft is a reasonable default. For a field changed only remotely, retaining the remote value is a reasonable default. When both changed the same field differently, require a deliberate choice.

Once the user reviews the result, submit it using the revision of the current record shown in that comparison. If it conflicts again, repeat the review. Do not hide that second conflict behind a retry loop. The person’s intent referred to a particular reviewed state, not every future version.

Deletion needs its own outcome. An absent identity is not an empty record waiting to be recreated. Offer creation of a new checkpoint if the learner wants to preserve the local experiment. Keep the new identity explicit.

## Solution 5: moving to a server adds new trust boundaries

A plausible relational design has a checkpoint table with an owner ID, revision, normalized title, archive state, and metadata, plus a snapshot table keyed by checkpoint ID. A transaction creates, replaces, or deletes the related data. A unique constraint can enforce the chosen title policy within an owner’s collection.

An update might use a conditional statement resembling:

```sql
UPDATE checkpoints
SET title = @title, notes = @notes, revision = revision + 1
WHERE id = @id AND owner_id = @owner AND revision = @expected;
```

The owner comes from the authenticated server context, not a trusted browser field. A zero-row result requires an intentional missing/unauthorized/conflict response policy. Snapshot replacement and metadata updates must share a transaction when both change. Parameterization prevents SQL injection; it does not decide who owns the record.

## Review rubric

A strong review package demonstrates correct accepted outcomes and correct rejected outcomes. It explains the expected revision’s source, proves that late failure leaves earlier data intact, and shows that the UI retains the losing draft. It distinguishes browser storage from server authorization and historical reports from current test evidence.

Ask the author to trace one action without saying “then it saves.” Which method validates? Which transaction commits? Which event resolves the promise? Which state makes the message appear? If those answers are concrete, the author is beginning to reason at the level expected of a mid-level engineer. Finish with [the trace lab](07-TRACE-LAB.md).
