# Now scale it: design follow-ups on the voyage library

Each answer starts from what this code does today, then names the trade-off. The framing question behind all of them: Tidebound's repository has the right shape for a server, and only the transport is missing.

## Where the boundary sits today

```text
 browser tab A                                 browser tab B
 +-------------------------+                   +-------------------------+
 | VoyageLibrary           |                   | VoyageLibrary           |
 |  draft title / notes    |                   |  draft title / notes    |
 |  selected.revision = 3  |                   |  selected.revision = 3  |
 +-----------+-------------+                   +-------------+-----------+
             | edit(id, 3, ...)                              | edit(id, 3, ...)
             v                                               v
      +------+-----------------------------------------------+------+
      |  VoyageRepository.write   src/voyages.ts:199                 |
      |  ONE readwrite tx over ['voyages','snapshots']               |
      |   get(id) -> checked() -> compare revision -> quota -> put   |
      +------+-----------------------------------------------+------+
             | commit (tx.oncomplete)                        | abort
             v                                               v
      +------------------+  +-------------------+     VoyageError('conflict')
      | voyages (meta)   |  | snapshots (raw)   |     draft retained in tab B
      +------------------+  +-------------------+
                     IndexedDB, one origin
```

The whole design hangs on that single box. Everything below is a question about moving it.

## 1. Make it multi-tenant. What changes?

Today there is no tenant at all. The isolation boundary is the browser origin: `src/voyages.ts:68` opens the database named `tidebound.voyage-library`, and `astraupskill/README.md` spells out that port 5180 and port 5181 are separate libraries. `astraupskill/VERIFICATION.md:69` states there is no account authentication or tenant authorization.

Server-side, every record gains an owner and every query gains a predicate. The trap is the unique index: `nameKey` is globally unique here (`src/voyages.ts:81`), which is correct for one person's library and wrong the moment there are two users. It becomes a composite unique key on `(owner_id, name_key)`. The slot guard at `src/voyages.ts:193` looks like authorization but is a `kind` check; real authorization is a separate concern that must run before it, on every request, not once at login. Trade-off: a composite key costs nothing, while row-level tenancy enforced in application code instead of the database will eventually leak through one forgotten `WHERE`.

## 2. Two people edit the same record concurrently. Does the current scheme survive?

Yes, with one change of address. The check at `src/voyages.ts:205` becomes `UPDATE voyages SET title = ?, notes = ?, revision = revision + 1 WHERE id = ? AND revision = ?`, and `changes === 0` maps to `conflict`, as `astraupskill/08-THE-SAME-REPOSITORY-BEHIND-AN-API.md:53` sets out. The revision travels in `If-Match`, and a request without it gets 428 rather than being treated as an unconditional write (`astraupskill/08-THE-SAME-REPOSITORY-BEHIND-AN-API.md:45`).

The trade-off is what you do on a 409. Optimistic concurrency puts the merge cost on the user, which is why the client keeps the draft instead of retrying (`src/voyageLibrary.ts:115-128`). Pessimistic locking would remove the conflict and add a lock lifetime problem: a person who closes their laptop mid-edit holds it. For notes-sized documents, optimistic plus a good conflict screen wins. For a truly collaborative editor you would move to per-field or CRDT merge, which the course explicitly calls a proposal and not an implemented feature (`astraupskill/VERIFICATION.md:71`).

## 3. Pagination at one million rows.

Today `list()` returns every record with `records.getAll()` and sorts in memory by `updatedAt` then `id` (`src/voyages.ts:118-123`), and the controller filters and pages an in-memory array eight at a time (`src/voyageLibrary.ts:135-137`). That is defensible only because `maxCheckpoints` is 50 (`src/voyages.ts:29`).

At a million rows, `getAll` plus client filtering is the first thing to die. The replacement is keyset pagination on the sort key that already exists: `WHERE (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT 20`. The compound tiebreaker is not decoration; `src/voyages.ts:122` already breaks `updatedAt` ties with `id`, because two records saved in the same millisecond would otherwise page unstably. Trade-off: keyset pagination gives stable pages and constant cost but cannot jump to page 400, while `OFFSET` can and degrades linearly and shows duplicates when rows shift. The current UI shows "Page n of m", so adopting keyset means giving up that exact affordance.

## 4. Search over notes.

`src/voyageLibrary.ts:136` lowercases and `includes`-matches the concatenation of title, notes and seed. Over 50 records in memory that is instant and exactly right. Over a million it is a full scan.

Progression: a trigram or full-text index on title and notes in Postgres handles most of it and keeps search transactional with writes. Only once you need relevance ranking across tenants and typo tolerance does a separate search index earn its cost, and it buys you a new failure mode, because the index is now eventually consistent with the database and a user who just renamed a checkpoint may not find it. The cheapest honest answer in an interview is to keep search in the database until a measured requirement says otherwise.

## 5. Background jobs.

There are none today, and that is a deliberate property: the promise resolves on `tx.oncomplete` (`src/voyages.ts:110`), so a success message means the data is committed, not queued. The nearest thing to a background writer is the periodic autosave, which `astraupskill/VERIFICATION.md:69` describes as best-effort on visibility change, with no guarantee it finishes during browser shutdown.

Server-side, the jobs appear immediately: snapshot compaction, export generation, quota recalculation, retention. The rule to state is that none of them may be the thing that makes a user-visible write durable. If you do need a write plus a side effect, the side effect goes in the same transaction as an outbox row and a worker drains it. Trade-off: an outbox adds a table, a worker and at-least-once delivery semantics that downstream consumers must tolerate. Firing the side effect after commit is simpler and silently loses work when the process dies in between.

## 6. Auth.

The application has none (`astraupskill/VERIFICATION.md:69`). The interesting part is what does *not* move to the server. Validation stays in both places: `metadata()` (`src/voyages.ts:31`) and `snapshot()`'s 5 MB limit (`src/voyages.ts:41`) stay client-side for fast feedback and must be re-run server-side because a client can bypass all of it. What must move is the size limit, the revision check and storage failure handling, exactly as `astraupskill/08-THE-SAME-REPOSITORY-BEHIND-AN-API.md:57` states. Trade-off: duplicated validation drifts unless the rules live in one shared module.

## 7. Observability.

Today the only signals are user-facing strings: the status text in `src/main.ts:199-204` and the dialog message with `role` flipping to `alert` on failure (`src/voyageLibrary.ts:156`). Failures are visible to one person and to nobody else.

The four `VoyageError` codes (`src/voyages.ts:22`) are already the right metric dimension. Count writes by code, and alert on the ratio rather than the absolute: a rising `conflict` rate means people are genuinely colliding or a client is refetching revisions before writing, while a rising `storage` rate means quota or a blocked upgrade. Latency belongs on transaction commit, not on `put`. Trade-off: per-error-code counters are cheap; full request tracing across a browser storage layer is not, and log lines containing a checkpoint title carry user content.

## 8. What would you keep if you ported this to Node and Postgres tomorrow?

The interface. `list`, `read`, `create`, `edit(id, revision, ...)`, `archive`, `replace`, `delete`, four error codes, one `write` that owns the revision comparison and the quota check. The proof that the abstraction was right is the exercise at `astraupskill/08-THE-SAME-REPOSITORY-BEHIND-AN-API.md:61`: run the existing `tests/voyages.test.ts` against a SQLite implementation of the same interface, and if it passes unchanged, only the transport moved.

What I would drop: the client-side sort and filter in `src/voyageLibrary.ts`, the `getAll()` quota recount at `src/voyages.ts:215` (a counter column with a constraint is cheaper than re-reading the collection on every write), and `escape()` at `src/voyageLibrary.ts:3`, because a framework renders that hazard structurally impossible.
