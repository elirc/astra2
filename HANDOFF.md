> Historical original-game document. Current voyage-library changes and their verification are documented in [the learning course](astraupskill/README.md) and [its verification record](astraupskill/VERIFICATION.md). The exact original version of this document is preserved in [docs/original/HANDOFF.md](docs/original/HANDOFF.md).

# Current handoff

Release complete. The production preview is running at **http://127.0.0.1:5180/**. The build journal is at **http://127.0.0.1:5180/progress.html**.

All 49 checklist outcomes are accepted. Clean install, strict TypeScript, production build, 23 simulation tests and 13 production-browser workflows passed. No page errors occurred in the final browser run. The earned progression test reaches victory at 3,190 simulated seconds without grants.

Run `npm ci`, then `npm run dev` for future development. Build with `npm run build`; `npm run preview` normally uses port 5181. The existing preview was explicitly started on port 5180 to retain the delivered URL. Stop that server before starting development on the same port.

Use README.md for controls and systems, ARCHITECTURE.md for module ownership, ASSET_CREDITS.md for local assets/licenses, and VERIFICATION.md for evidence and limits. `artifacts/late-game-save.json` is a valid earned 101-building/six-ship fixture importable through Settings.

Known material limits: the large benchmark runs around 19–22 FPS on this machine's older Intel UHD 620 integrated graphics; optimized automated progression is not a timed human playthrough. Deliberate simulation simplifications, local-only saves and route reassignment behavior are documented in README.md. No required implementation work remains.
