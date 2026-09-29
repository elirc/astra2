# Read the code in the order data moves

Start at the [course index](README.md). This map is a reading guide, not a request to memorize every file. For each boundary, identify what information enters, what rules apply, what state changes, and what the caller can safely assume afterward.

## 1. The game contract

[src/types.ts](../src/types.ts) defines `GameState`, `Island`, `Building`, `Ship`, and `TradeRoute`. The state contains ordinary data: numbers, strings, booleans, arrays, and nested objects. It does not contain an HTML element, an audio oscillator, or a Three.js mesh. That is why a snapshot can be serialized and later reconstructed.

Trace one building. It has an `id`, a building `type`, grid coordinates, an enabled flag, production progress, and status text. Its recipe is not copied onto every instance. [src/data.ts](../src/data.ts) owns the catalog. This separation resembles an order line referencing a product definition, although the game has its own simulation rules and is not a commerce system.

Notice that island coordinates and tile coordinates describe different spaces. Mistaking them causes placement bugs. In a CRUD application, the analogous mistake might be confusing an internal database ID with a human-facing invoice number. Names and types should expose distinctions that matter.

## 2. Domain actions and validation

[src/engine.ts](../src/engine.ts) owns `newGame`, `placeBuilding`, `trade`, `createRoute`, `tick`, and `parseSave`. Read `trade` before the longer simulation loop. It checks the island, harbor, resource, quantity, direction, money, and capacity before changing balances. The return value is an `ActionResult` with an outcome and a user-facing message.

Then read `parseSave`. A TypeScript type annotation does not make imported JSON trustworthy. The parser checks runtime values, resource bounds, duplicate identifiers, references, prerequisites, route assignments, and geometry before returning `GameState`. Follow one reference from a route’s `shipId` to a ship. Explain why a well-formed JSON object can still be an invalid game.

The deterministic tests in [tests/engine.test.ts](../tests/engine.test.ts) and progression scenario in [tests/progression.test.ts](../tests/progression.test.ts) are executable examples of those domain rules. The progression test earns resources through public actions. That is stronger evidence of a reachable game than setting `victory = true` in a fixture.

## 3. Storage as a separate boundary

[src/voyages.ts](../src/voyages.ts) contains the new `VoyageRepository`. A library record has identity, title, notes, archive status, revision, timestamps, and a small summary of its world. The full serialized world lives in another object store. Listing fifty titles therefore does not need to deserialize fifty worlds.

Read these methods in order: `open`, `list`, `read`, `create`, `edit`, and `write`. The first two establish the storage and query boundaries. `read` returns a snapshot only after checking both the record and the stored world. Public mutation methods express intent. `write` centralizes revision checks, limits, transaction handling, and the atomic record/payload change.

Do not skip `transaction`. It resolves its promise when the transaction completes, not when `put` reports success. That small distinction determines whether a green success message is truthful.

## 4. UI state is not saved state

[src/voyageLibrary.ts](../src/voyageLibrary.ts) owns the native dialog, search query, page number, selected record, current view, draft title, draft notes, pending flag, and feedback message. These values describe the editing experience. They are not automatically durable.

Find the submit listener. It reads the selected record’s revision and calls the repository. If the write fails, the draft strings remain in controller state. It does not silently refresh the selected revision and resubmit. That would turn a protective conflict into an overwrite.

[src/voyages.css](../src/voyages.css) gives the collection a responsive layout, visible focus indicators, wrapping controls, and readable notes. A correct storage layer is insufficient if a phone user cannot reach Delete or see an error. Conversely, a polished dialog cannot repair a non-atomic write.

## About the rendering in `voyageLibrary.ts`

`src/voyageLibrary.ts` renders with `innerHTML` and a hand-rolled `escape()`. That is a deliberate no-framework choice for this project (no build-time dependency for the UI, and the repository boundary is the lesson), and it is *not* the pattern to carry into React work: frameworks escape by default and make the escaping impossible to forget. Practice exercise 6 asks you to re-render the list with a framework while leaving `voyages.ts` untouched; if you can, the boundary was in the right place.

## 5. Integration and rendering

[src/main.ts](../src/main.ts) connects repository storage to automatic and manual slots. It also imports valid legacy localStorage saves without deleting their original keys. Follow `enqueue`, `save`, `switchVoyage`, and `loadState`. The queue serializes operations within one page; the database revision check protects against another page. They solve different problems.

[src/world.ts](../src/world.ts) consumes game state to render a Three.js scene. [src/audio.ts](../src/audio.ts) manages procedural sound. Neither should grant inventory or write voyage records. Their job is to represent the world, not decide its persistence rules.

For your reading notes, draw four boxes: domain state, repository, controller, renderer. Label the arrows with actual data: serialized JSON, `Voyage`, `GameState`, or an action result. If you cannot label an arrow, you probably have not identified its boundary yet. Continue with [the concepts lesson](02-CONCEPTS.md).
