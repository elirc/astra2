> Historical original-game document. Current voyage-library changes and their verification are documented in [the learning course](astraupskill/README.md) and [its verification record](astraupskill/VERIFICATION.md). The exact original version of this document is preserved in [docs/original/PROJECT_SPEC.md](docs/original/PROJECT_SPEC.md).

# Tidebound

A complete, local single-player 3D archipelago colony and maritime trade game, implemented primarily in TypeScript and JavaScript. Build a settlement, connect production chains, explore islands, establish shipping routes, research technologies, and unite the archipelago.

## Release scope

Seeded islands in three biomes; 18 building types; ten physical resources; constrained workforce and storage; population needs and happiness; ship construction and two-way automated cargo routes; three NPC trading settlements; twelve technologies; four event types; day/night atmosphere; a guided first settlement; scenario objectives and continued sandbox; pause and speed controls; local saves, autosave and export/import; settings and procedural audio.

## Acceptance

- A fresh install builds and runs locally without credentials or paid services.
- Core settlement, exploration, trade, research and victory behavior is real simulation state.
- Resource accounting, route unloading, deterministic worlds, workforce constraints and save validation have executable tests.
- UI is exercised in a browser and visual layout inspected at desktop and smaller viewport sizes.
- Performance measurements identify actual environment and distinguish accelerated simulation from a human playthrough.
- No known critical crash, cargo duplication or save corruption remains.
- Optional enhancements and limitations are disclosed.

## Experience

Quiet, tactile, readable. Cream paper panels float above a teal sea; miniature buildings and softly faceted islands invite exploration. Core controls and resource shortages remain legible. The initial world is already alive, with a small working settlement and visible expansion possibilities.

## Boundaries

No multiplayer, external accounts, real-money transactions or required network services. Target a 60–90 minute scenario, but report measured progression evidence separately from an unperformed human playthrough.
