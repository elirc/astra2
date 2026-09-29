> Historical original-game document. Current voyage-library changes and their verification are documented in [the learning course](astraupskill/README.md) and [its verification record](astraupskill/VERIFICATION.md). The exact original version of this document is preserved in [docs/original/PLAN.md](docs/original/PLAN.md).

# Execution plan

1. Foundations: TypeScript/Vite, shared simulation contracts, checklist and architecture.
2. Vertical slice: seeded home island, initial economy, 3D selection/placement and save path.
3. Economy: all production chains, workforce, storage and population feedback.
4. Archipelago: three biomes, exploration and colonization.
5. Shipping: ship construction, automatic cargo transfer and NPC markets.
6. Progression: twelve technologies, four event types and victory objectives.
7. Player experience: onboarding, all management views, visual polish and procedural audio.
8. Persistence: autosave, slots, import/export, validation and recoverable errors.
9. Balance/performance: accelerated progression, accounting tests and actual browser profiling.
10. Release: clean build, browser interaction verification, documentation and evidence.

Root owns integration, UI, persistence UI, audio, documentation and acceptance. The simulation implementer owns engine/content/tests. The world-view implementer owns rendering and scene interaction. Shared interfaces live in src/types.ts; changes require coordination. Independent implementation proceeds in parallel, while acceptance follows integrated evidence.

All ten phases are accepted. See TASKS.json for the 49 verified outcomes, progress.html for recorded completion history, and VERIFICATION.md for the final evidence and material limitations.
