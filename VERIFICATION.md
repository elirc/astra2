> Historical original-game document. Current voyage-library changes and their verification are documented in [the learning course](astraupskill/README.md) and [its verification record](astraupskill/VERIFICATION.md). The exact original version of this document is preserved in [docs/original/VERIFICATION.md](docs/original/VERIFICATION.md).

# Release verification

## Functional evidence

The game is implemented in TypeScript/JavaScript with Three.js and Vite. Browser verification used local headless Google Chrome because the app-provided browser connection failed during bootstrap. Screenshots were visually inspected, including desktop gameplay, research, a large settlement, the 390px mobile layout and mobile settings.

`artifacts/browser-report.json` records thirteen successful workflows against the production build with no page errors: initial WebGL rendering, island construction, inspection and production controls, research and unlocks, market buys/sells, two-way route creation/replacement, exploration/navigation gates, save/reload/settings, export/import and invalid-file recovery, keyboard/help, mobile layout, new-voyage confirmation/manual-save preservation, and the standalone progress dashboard.

All 23 automated simulation tests pass. They cover resource accounting, workforce, storage, deterministic worlds, research prerequisites, shoreline avoidance, partial unloading, paused routes, save continuation, malformed IDs, home-island validation, and the earned late-game fixture. Final clean-install results are recorded below.

## Genuine scenario progression

`tests/progression.test.ts` starts with `newGame('release-progression')` and uses ordinary public game actions, trade, and simulation time. It never grants money, inventory, research, routes, or victory flags.

Victory is reached at **3,190 simulation seconds (53m10s)** with three settlements, 96 residents, all twelve technologies, a Union Monument and 43 earned cargo deliveries. The optimized planner completes education at 1,050 seconds, navigation at 1,980 seconds, and architecture/the monument at 3,180 seconds.

This verifies a complete reachable progression path. It does not establish human enjoyment or a measured 60–90 minute human playthrough. Faster game-speed controls also change real elapsed play time.

The same earned game is expanded to 101 player buildings and six ships. Its validated save is `artifacts/late-game-save.json`; the progression and CPU benchmark are `artifacts/simulation-report.json`. The recorded CPU run processes 300 simulation seconds in 1,013ms under concurrent workload. This is engine throughput, not a graphics frame rate.

## Measured graphics performance

Test environment: Windows, Intel Core i7-8665U, Intel UHD Graphics 620 using ANGLE/Direct3D11, headless Chrome 152.0.7977.76, 1440 × 1000 viewport, device pixel ratio 1. Each scenario records frame callbacks for five seconds. These paired graphics measurements used the development server; production functionality was verified separately with the same renderer.

| Scene | Before optimization | After optimization |
| --- | ---: | ---: |
| Initial settlement | 17.1 FPS | 42.5 FPS |
| 101 buildings, six ships, shadows | 7.7 FPS | 19.3 FPS |
| Same large scene, shadows off | 12.3 FPS | 21.7 FPS |

Evidence: `artifacts/performance-baseline.json` and `artifacts/performance-report.json`.

The renderer now batches static geometry by material, including the many grain meshes in farms; batches palms and ship parts; caches static shadows until geometry or light focus changes; uses a 1024px shadow map; and avoids expensive blur behind nearly opaque HUD panels. Building groups retain their identity for accurate raycasting.

Large settlements remain below 30 FPS on this older integrated GPU. Disabling shadows offers a modest improvement. These measurements are specific to this machine and short sampling window; they are not a universal frame-rate guarantee.

## Scope and persistence limits

The complete single-player release includes the specified core systems. Deliberate simulation simplifications are documented in README.md: immediate population and construction, shared intra-island inventory, cosmetic roads, immediate expeditions/direct harbor purchases, fixed market pricing, and route reassignment that repositions its vessel while preserving cargo. There is no multiplayer or cloud save service.

Only save schema version 1 is supported. Unsupported or malformed imports are rejected before state replacement. Save identifiers are validated against strict entity-specific numeric patterns before they can reach HTML attributes. Browser storage remains origin-specific and can be cleared by the user/browser; export provides a portable backup.

## Final clean-install gate

- `npm ci`: passed; 67 packages audited, zero reported vulnerabilities.
- `npm test`: 23/23 tests passed across two test files in 11.81 seconds.
- `npm run build`: strict TypeScript check and both production page entries passed.
- `node scripts/browser-check.mjs` against the production preview: 13/13 workflows passed; zero page errors.
- `node scripts/release-check.mjs`: production roof raycasting, the final 49/49 checklist and all ten phase gates passed. Blocking every non-local request recorded zero attempted external requests. See `artifacts/release-report.json`.
- Production JavaScript: approximately 639 KB, or 172 KB gzipped, including Three.js. Vite reports its ordinary advisory for a chunk larger than 500 KB.
- The clean-install progression rerun again reached victory at 3,190 simulation seconds. Its 101-building/six-ship simulation benchmark processed 300 simulation seconds in 704ms.

Evidence is recorded in `artifacts/final-checks.json`, `artifacts/browser-report.json`, the paired performance reports, and the inspected screenshots. The 49-task checklist is fully accepted. The production preview is left running at http://127.0.0.1:5180/.
