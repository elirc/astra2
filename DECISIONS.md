> Historical original-game document. Current voyage-library changes and their verification are documented in [the learning course](astraupskill/README.md) and [its verification record](astraupskill/VERIFICATION.md). The exact original version of this document is preserved in [docs/original/DECISIONS.md](docs/original/DECISIONS.md).

# Decisions

- Use TypeScript, Vite and Three.js with DOM/CSS UI. No backend is required for this single-player game; persistence stays on the device.
- Separate deterministic, mutable simulation from rendering and interface. The engine receives simulation seconds; the application alone applies speed controls.
- Terrain tiles use integer local grid coordinates with two world units spacing. Island centers and ships use world coordinates.
- Build procedural geometric assets and Web Audio sound locally, ensuring a coherent art style and no remote asset dependencies.
- Use one engine implementer and one scene implementer alongside integration work, within the available four-agent capacity. Do not prescribe unavailable concurrency or pretend a text command enables goal tools.
- Task completion requires build, automated or browser evidence. Parallel implementation does not imply a phase has been accepted.
- Measured late-game rendering exposed a GPU/draw-call bottleneck. Batch static geometry by material while preserving building identity for raycasts, cache static shadows, and remove unnecessary HUD blur. The paired measurements improved initial rendering from 17.1 to 42.5 FPS and late-game rendering from 7.7 to 19.3 FPS on Intel UHD 620 graphics.
- Keep remaining simulation simplifications and hardware limits explicit. Verified full progression and meaningful acceptance gates define completion; additional optional polish does not block this release.
