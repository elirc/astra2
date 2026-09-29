# Verification and practical limits

This course accompanies a verified source revision of Tidebound. Testing ran in an isolated copy using synthetic game data and fresh browser contexts. The original Desktop folder is updated through a finite manifest whose before/after hashes are checked separately. Browser profiles used for verification do not read a person's existing save collection.

## Recorded results

| Check | Result | What it establishes |
| --- | --- | --- |
| Current unit/domain suite | 43 unconditional cases passed (four test files, exit 0) + 1 fixture-gated case run separately by `npm run test:fixture` (it needs `artifacts/late-game-save.json`, which the progression test regenerates) | Original simulation behavior plus 18 repository regressions and three demolition regressions |
| New production-library browser suite | 19 of 19 workflows passed | Real IndexedDB, retained drafts, cross-tab edits, CRUD lifecycle, slot integration and storage recovery |
| Original production-game browser suite | 13 of 13 workflows passed | Construction, research, trading, exploration, save/load, import/export, settings, keyboard controls, mobile layout and progress page |
| Normal clean installation | Passed with install scripts enabled | The committed package lock installs with ordinary npm 10.9.2 |
| TypeScript and production build | Passed | Full source/test type checking and both production page entries build |
| Clean-build reconciliation | All 15 emitted files match the browser-tested package byte-for-byte | Reinstallation did not change the verified production assets |
| Dependency audit | Zero known advisories reported | Registry advisory results for the locked dependency tree at verification time |
| Release script | Passed; no external requests or page errors | Original roof selection and original release checklist still work in the production build |
| Demolition source comparison | Original wood 1,000 → 400; current wood 1,000 → 1,000 | The reported negative-refund bug was reproduced and its accounting outcome corrected |

The **76 counted cases** are the 44 unit tests plus 19 library workflows plus 13 gameplay workflows. A workflow contains several related assertions. Repeated runs are not added together, and setup/audit/release/performance commands are additional evidence rather than extra counted cases. The [consolidated evidence](evidence.json) includes the case names, environment, package hashes, source comparison, measurements, and screenshot hashes.

## Reproduce the checks

From the project root, install dependencies, run the current suite, and build:

```powershell
npm ci
npm test
npm run build
npm run test:library
```

The library runner starts a production preview on an available loopback port, uses isolated browser contexts, and stops its own preview and browser. It writes `artifacts/library` by default; set `TIDEBOUND_EVIDENCE_DIR` to keep a separate run. `TIDEBOUND_BROWSER_PATH` selects an installed Chrome/Chromium executable. If no supported local executable is available, install the browser through Playwright as explained in the root README.

The original game scripts require a running game server. For production verification, start `npm run preview` in one terminal. In another PowerShell terminal:

```powershell
$env:TIDEBOUND_URL = 'http://127.0.0.1:5181/'
npm run test:browser
node scripts/release-check.mjs
npm run test:performance
```

Those scripts use fresh browser profiles but write generated evidence into `artifacts`. The release checklist describes the original game's 49 tasks and ten phases; it is not a task count for the new course. Exact original text reports and source are preserved in [docs/original](../docs/original/ORIGINAL_FILES.json).

## Environment and setup investigation

Verification used Node 22.16.0, TypeScript 5.9.3, Vite 7.3.6, Three 0.180.0, Vitest 4.1.11, fake-indexeddb 6.2.5, Playwright 1.63.0, and Chrome 152.0.7977.76 on Windows. Direct package versions and their transitive resolution are pinned in the package files. A normal clean install and rebuild completed successfully; all resulting asset hashes matched the tested build.

The initial older-tooling baseline failed five tests whose recorded durations exceeded their configured wall-clock limits and also timed out during teardown. The current suite retains the original domain assertions, uses one worker, and supplies bounded timeouts appropriate to the complete progression benchmark. It passes all 44 cases with a successful process exit. This does not establish that changing the test runner alone caused a performance improvement; machine load and cold-start costs also affect wall time.

The old Vitest dependency was affected by [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9). The lockfile was regenerated using the patched 4.1.11 version. npm 10 encountered an internal peer-resolution error while generating the new tree, and an npx bootstrap later encountered a shared-cache rename error. A locally extracted, registry-checksum-verified npm 11.19.1 generated the lockfile with normal peer checks and a private cache. Ordinary npm 10.9.2 then installed that lock successfully. No peer checks were disabled and no global npm installation or cache cleanup was required.

If your own installation reports a cache-path EEXIST/ENOENT error, use a fresh project-local cache, for example `npm ci --cache .npm-cache`. Do not clear saved browser data to troubleshoot package installation; they are separate storage systems.

## Browser investigation and visual review

An early browser run stalled when it tried to evaluate the hidden first WebGL tab after opening a second tab. The diagnostic still found the checkpoint in the second tab. The final workflow explicitly activates each tab before interacting, as a person would, then verifies the real competing edit and retained losing draft. The database revision rule was not relaxed to make the test pass.

The [desktop library](images/desktop.png) and [narrow library](images/narrow.png) were visually inspected. Text, notes, status messages and controls are readable; the narrow dialog scrolls vertically without horizontal overflow. Keyboard access from notes to Save and Escape dismissal passed. Additional original-game desktop/mobile captures were inspected, including the transient invalid-import and subsequent successful-import notifications produced by that scenario.

## Simulation and graphics measurements

The earned progression test again reached victory at 3,190 simulation seconds with three settlements, 96 residents, all twelve technologies, the monument, and 43 deliveries. The expanded 101-building/six-ship state processed 300 simulation seconds in 716 ms in the recorded unit run. This is simulation throughput, not a human play time or graphics frame rate.

The browser sampled frame callbacks for five seconds per scene at 1440×1000, device pixel ratio 1, on Intel UHD Graphics 620 through ANGLE/Direct3D11. It recorded 53.8 FPS initially, 27.9 FPS for the 101-building scene with shadows, and 28.6 FPS with shadows disabled. These are short, machine-specific observations. The large scene remains below 30 FPS in this run; no universal performance guarantee or renderer speedup is claimed.

## What this project does not provide

The application is a single-player, origin-local browser workshop. There is no server, account authentication, tenant authorization, cloud synchronization, or automatic off-device backup. Browser data may be cleared or evicted. Exports contain game state, while checkpoint titles and learning notes remain library metadata. Automatic writes are periodic and best-effort when visibility changes; asynchronous persistence is not guaranteed to finish during browser shutdown.

The library enforces 50 checkpoints including archived records, 5 MB per serialized world, and 50 MB of aggregate snapshot bytes. Actual browser quota can be lower. The game still uses its original documented simplifications, including route reassignment that repositions a vessel while preserving cargo. Optional server and conflict-merge exercises in this course are proposals, not implemented features.

Return to the [course index](README.md), [testing guide](04-TESTING-AND-DEBUGGING.md), or [trace lab](07-TRACE-LAB.md) to connect these results to the code and its boundaries.
