# 08. The same repository behind an API

[Course index](README.md)

`src/voyages.ts` already has the right shape: a repository with `list`, `read`, `create`, `edit(id, revision, ...)`, `archive`, `replace`, `delete`, and one error type with four codes. Only the transport is missing. Here it is as Express route handlers over SQLite; the repository semantics do not change.

## Error codes to status codes

| `VoyageError.code` | meaning in the repository | HTTP |
|---|---|---|
| `invalid` | the input failed validation before any write | 400 |
| `missing` | the id does not exist (or was deleted) | 404 |
| `conflict` | the revision the caller sent is not the current one, or a duplicate checkpoint | 409 |
| `storage` | the store is unavailable, blocked or closed | 503 (retryable), 500 if it is a bug |

One mapping function, used by every route:

```ts
function send(res: Response, error: unknown) {
  if (error instanceof VoyageError) {
    const status = { invalid: 400, missing: 404, conflict: 409, storage: 503 }[error.code];
    return res.status(status).json({ code: error.code, message: error.message });
  }
  res.status(500).json({ code: 'internal', message: 'Unexpected failure.' });
}
```

## Routes

```ts
app.get('/voyages', async (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page ?? 1) || 1), size = 20;
  const all = (await repo.list()).filter((v) => !q || v.title.toLowerCase().includes(q));
  res.json({ items: all.slice((page - 1) * size, page * size), total: all.length, page, size });
});

app.get('/voyages/:id', async (req, res) => {
  try { const { voyage } = await repo.read(req.params.id); res.set('ETag', `"${voyage.revision}"`).json(voyage); }
  catch (error) { send(res, error); }
});

app.patch('/voyages/:id', express.json({ limit: '16kb' }), async (req, res) => {
  const match = /^"(\d+)"$/.exec(req.get('if-match') ?? '');
  if (!match) return res.status(428).json({ code: 'precondition_required', message: 'Send If-Match with the revision you loaded.' });
  try {
    const voyage = await repo.edit(req.params.id, Number(match[1]), String(req.body.title ?? ''), String(req.body.notes ?? ''));
    res.set('ETag', `"${voyage.revision}"`).json(voyage);
  } catch (error) { send(res, error); }
});
```

`repo.edit` already refuses a stale revision with `conflict`; the route only carries the revision in `If-Match` instead of a form field. On SQLite the repository's IndexedDB transaction becomes `UPDATE voyages SET title = ?, notes = ?, revision = revision + 1 WHERE id = ? AND revision = ?` with `changes === 0` mapped to `conflict`.

## What stays in the browser

Validation for fast feedback, the draft kept on 409, and the "adopt only what the server returned" rule from `voyageLibrary.ts`. What moves: the size limit, the revision check and the storage failure handling, because a client can bypass all three.

## Exercise

Write the four tests (400, 404, 409, 428) with supertest against an in-memory SQLite repository that implements the same `VoyageRepository` interface, then run the existing `tests/voyages.test.ts` against your SQLite implementation: if it passes unchanged, the abstraction was right.
