# Tidebound

A playable 3D archipelago colony and maritime trade simulator, built with **TypeScript, JavaScript, Three.js, Vite, HTML and CSS**. Everything runs locally: the simulation, procedural art, audio, fonts and saves. No backend, account, API key or paid service is required.

## Run

Requires Node.js 22.12 or newer and a browser with WebGL2.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5180/**. The development server uses a fixed port and reports a conflict rather than silently choosing another address.

```sh
npm run build
npm run preview
```

The production preview runs at **http://127.0.0.1:5181/**. The `dist/` directory is a static deployable website; serve it through HTTP rather than opening its HTML files directly.

## Your first voyage

You begin in Hearthwater with a cottage, lumberyard, warehouse, fishery, harbor and the cargo ship **Wayfarer**.

1. Build another **Cottage** to expand your workforce. Choose it in the construction dock, then click an empty island tile. Green previews are valid; red previews explain missing materials or placement restrictions when clicked.
2. Add a **Grain Farm** and **Quarry**. Food supports happiness; timber and stone support construction. Coastal buildings must touch a shore.
3. Open **Research** and discover **Sustainable Forestry**. Place a **Sawmill** from the Production tab to manufacture planks.
4. Open **Fleet** and give Wayfarer a route from Hearthwater to an independent trading port. Select outbound goods, a quantity, and optionally return cargo. Coins pay for purchases at independent ports.
5. Explore new islands. Research **Celestial Navigation**, then establish settlements using provisions from Hearthwater.
6. Build academies, unlock the remaining technologies, and complete the five Chronicles milestones. The Union Monument caps your scenario; sandbox play continues after victory.

The in-game help explains the full loop. An automated planner reaches victory from an ordinary new game in 53 minutes and 10 seconds of simulation time. This is an optimized automated run, not a timed human playthrough; a 60–90 minute first scenario remains a design target.

## Controls

| Control | Action |
| --- | --- |
| Left click / tap | Inspect a building or place the selected construction |
| Right drag | Orbit the camera |
| Middle drag | Pan the camera |
| Mouse wheel / pinch | Zoom |
| One-finger drag | Pan on a touch screen |
| Space | Pause or resume the simulation |
| R | Rotate the view 45 degrees |
| H | Focus Hearthwater |
| B | Collapse or expand construction |
| Escape | Close the panel or cancel construction |
| + / − | Zoom in / out |

The time bar offers 1×, 2× and 4× speed. Management panels do not pause time; pause before opening one when you want to plan. A hidden browser tab does not advance the simulation. Decorative water and birds continue when the economy is paused; Reduced motion freezes them.

## Included systems

- Seven seeded islands, three biomes, three independent trading ports and four possible player settlements.
- Eighteen functional building types and ten physical resources.
- Renewable production chains, proportional workforce allocation, finite storage, food and luxury needs, happiness and tax income.
- Twelve prerequisite-based technologies, academy research and biome-specific production bonuses.
- Shipbuilding, finite cargo holds, two-way automated trade routes, ocean pathfinding and partial unloading without cargo loss.
- Storms, droughts, festivals, driftwood bounties and a synchronized 120-second day/night cycle.
- Settlement and economy views, an interactive atlas, research tree, fleet management, journal, guided introduction and victory objectives.
- Procedural 3D models, ocean effects, ambient music and sound effects; volume, shadows and reduced-motion settings.
- Manual save, 30-second autosave, save export/import and validated recovery.

## Saving

Saves live in browser `localStorage`, separately for each origin. Development port 5180 and preview port 5181 therefore have separate saves. Export and import to move a voyage between them or another device.

Settings contains the manual slot, the autosave slot, import/export and seeded new-game creation. Starting a new voyage replaces the active world and autosave while keeping the manual slot. Invalid imports are rejected before they can replace your world. Storage failures are reported with an export fallback.

## Verify

```sh
npm test
npm run check
npm run build
```

The Vitest suite tests deterministic generation, placement costs, production, labor, storage, needs, research, route accounting, shoreline avoidance, save validation and exact continuation. A complete progression test reaches victory using public actions and earned resources, then builds a 101-building, six-ship settlement for a simulation benchmark.

Browser checks require a running game server:

```sh
npm run test:browser
npm run test:performance
```

The browser helper uses installed Chrome/Chromium when available. Set `TIDEBOUND_BROWSER_PATH` to an executable, or install Playwright Chromium with `npx playwright install chromium`. `TIDEBOUND_URL` overrides the default local address. Screenshots and JSON results are written to `artifacts/`.

To regenerate the earned late-game fixture for performance checks, set `TIDEBOUND_EXPORT_FIXTURE=1` while running `npm test`. PowerShell:

```powershell
$env:TIDEBOUND_EXPORT_FIXTURE = '1'
npm test
Remove-Item Env:TIDEBOUND_EXPORT_FIXTURE
```

See [VERIFICATION.md](VERIFICATION.md) for the actual release evidence and limits, [ARCHITECTURE.md](ARCHITECTURE.md) for the implementation, and [ASSET_CREDITS.md](ASSET_CREDITS.md) for licenses. The [build journal](http://127.0.0.1:5180/progress.html) shows the canonical checklist and recorded completion history.

## Deliberate simplifications

Housing supplies residents immediately; food shortages reduce happiness rather than killing residents. Resources are shared within an island, so roads are visual rather than a transport simulation. Expeditions and direct harbor purchases resolve immediately. Ships carry goods physically on automated routes; assigning a replacement route repositions the ship to its new origin while conserving cargo. Independent ports replenish goods at fixed rates, and prices are fixed with research-dependent fees. There is no multiplayer or cloud save service.

The game has responsive touch controls, but a desktop screen provides the most comfortable view of a large economy. Performance depends on the browser and graphics hardware.
