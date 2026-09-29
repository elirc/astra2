# Architecture

## Runtime

`src/types.ts` defines the serializable game contract. The single `GameState` contains world geometry, inventories, buildings, ships, routes, technology, event deadlines, logs, settings and victory state. It contains no DOM or Three.js objects.

`src/data.ts` is the data-driven catalog: eighteen building recipes and costs, ten commodities, and twelve technologies with explicit prerequisites.

`src/engine.ts` owns all economic actions. Placement, research, exploration, settlement, shipbuilding and trade return an `ActionResult`. The engine mutates state only after validating an action. Per-island inventories are independent; currencies and knowledge are shared.

The application advances a fixed 0.25-second simulation accumulator. The engine also bounds internal steps to 0.5 seconds for large test advances. Only the application applies speed multipliers. Hidden tabs do not accumulate catch-up time. World generation and event selection use deterministic seed hashes, so saving and resuming reproduces simulation continuation.

Production accounts for inputs and outputs in complete cycles. Workforce shortages proportionally slow all labor demands. Storage checks consider net recipe volume. Ship routes use a visibility graph around conservative circular shorelines and shortest navigable paths. Cargo is unloaded only into available destination storage; undelivered goods remain aboard. NPC purchases and sales change treasury and real inventories.

`parseSave` validates sizes, types, finite bounds, duplicate IDs, world geometry, building tiles, resource inventories, prerequisite consistency, routes, cargo capacity and event clocks before a loaded state reaches the renderer. Version 1 is supported; unknown versions are rejected with a recoverable message.

## Rendering and interface

`src/world.ts` owns a Three.js orthographic scene and OrbitControls. Terrain, buildings, water, trees, ships and atmospheric effects are generated geometrically. Vegetation is instanced. Scene keys avoid rebuilding geometry every frame; terrain identity changes also handle same-seed save imports. Resource cleanup handles detached geometry, material ownership and instanced GPU data.

Buildings and land have separate raycast paths so tall roofs remain selectable. Static geometry is merged by material within each building, preserving its parent identity for raycasts; palms and ship components are also batched. Static shadow maps refresh after geometry or light-focus changes. Construction previews call the engine's placement validator. The world emits callbacks to the application and never grants resources or changes economic rules.

`src/main.ts` owns DOM views, action routing, local save slots, exports/imports, notifications, keyboard controls and the fixed-step application loop. Live management panels refresh without losing scroll or keyboard focus. Dialogs trap focus and make background controls inert. Imports are parsed completely before replacing state.

`src/style.css` provides the responsive paper-and-sea visual system. Fonts are self-hosted in `public/fonts/`, with fallback serif/sans-serif families. `src/icons.ts` generates SVG interface icons and building thumbnails. `src/audio.ts` uses Web Audio to generate filtered ocean noise, ambient tones and interaction notes after the first user gesture.

## Coordination and evidence

The manager integrated UI, persistence controls, audio, documentation and acceptance. One implementer owned simulation/content/tests; a second owned rendering. Shared contracts were established before parallel edits. Integration review found and repaired market API wiring, roof winding, day timing, geometry lifecycle, and modal focus behavior.

`TASKS.json` is the canonical checklist. `src/progress.ts` renders it through the separate `progress.html` build entry. History records actual audit snapshots; it does not infer equal effort from task counts.

`tests/engine.test.ts` covers simulation invariants. `tests/progression.test.ts` uses only normal public actions and earned resources to reach victory and create a late-game benchmark fixture. `scripts/browser-check.mjs` exercises real page controls. `scripts/performance-check.mjs` imports the earned fixture through the UI and measures actual frame callbacks and screenshots.
