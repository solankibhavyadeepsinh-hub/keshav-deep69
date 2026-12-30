# OptiAlign — Phase 9 / 9.5 Test & Verification Report

**Build Version**: `v0.8.0-phase8` (Phase 9.5 Research Integrity Refinement)  
**Test Date**: `2026-12-28`

## 1. Automated Verification Results

| Suite | Command | Scope | Result |
|---|---|---|---|
| Backend Pytest | `backend\.venv\Scripts\python.exe -m pytest -v backend\tests` | 9 tests (`test_api.py`, `test_reports.py`, `test_security_phase7.py`, `test_end_to_end_phase9.py` incl. valid-only strata & multi-seed deduplication reports) | **9/9 PASSED** |
| Frontend Unit Tests | `npm.cmd test` | 22 tests across 5 suites (`simulation`, `decision`, `benchmark`, `reports`, `phase9_5` incl. seeds 2026-2030 deduplication) | **22/22 PASSED** |
| TypeScript Check | `npm.cmd run typecheck` | `tsc --noEmit` strict check | **PASSED (0 errors)** |
| ESLint Check | `npm.cmd run lint` | `eslint .` | **PASSED (0 errors, 0 warnings)** |
| Production Build | `npm.cmd run build` | `tsc -b && vite build` | **PASSED (0 warnings)** |

## 2. Performance & Bundle Optimization (Before vs. After)

- **Bundle Splitting (`src/App.tsx` route lazy loading + `vite.config.ts` manual chunks)**:
  - **Before**: Single monolithic entry `dist/assets/index-*.js` = **1,029.87 kB** (`277.58 kB` gzip) with Vite `> 500 kB` chunk warning.
  - **After**: Initial landing entry `dist/assets/index-u1LeTqHo.js` = **136.47 kB** (`36.46 kB` gzip) (**-86.7% initial payload**); charts lazy-split cleanly into `vendor-recharts` (`468.32 kB` / `130.89 kB` gzip) and `vendor-d3` (`74.94 kB`), with **zero Vite chunk-size warnings**.
- **Repeated Simulation Loop Benchmark (Node)**:
  - Executed **200 full 60s simulations** (`60,200` frames + `evaluateDecision` evaluations) across all 5 scenarios: **113.0 ms** elapsed (`~0.57 ms` per 60s run), bounded transient heap (`+4,318 KB`).
- **Timer & Listener Hygiene**:
  - Single clock interval in `WorkspaceContext.tsx` cleared on pause/unmount; save-notice timeouts in `TopBar.tsx` and `SimulationLabView.tsx` cleaned up via `useRef` on unmount; drag/keyboard listeners cleaned up in `BottomAnalysisPanel.tsx` and `PresentationDeckView.tsx`.

## 3. Isolated Full-Stack SQLite & Live Browser E2E Verification

Verified on an isolated temporary backend (`127.0.0.1:8009`, temporary `phase9_live_e2e.db`, cleaned up afterward) and frontend (`127.0.0.1:5179`):
1. Landing Page (`1440x900`) -> First-Run Operator Setup (`e2e.op`) -> `SQLITE LIVE (OPERATOR)`.
2. Decision Inspector (`Why This Action?`), Simulation Lab brightness override (`52%`) -> `Save Snapshot` (`EXP-SIM-445`) -> confirmed in Experiment Library (`All (6)`, `SQLITE SYNCED`).
3. Benchmark Lab batch (`BM-2026-MY5LQXCH`, 15 cases) -> Reports (`Saved Reports (1)`, `RPT-75D01A35`) -> PDF download (`rpt-75d01a35.pdf`) -> Analytics count update (`6` runs, `1` benchmark).
4. Settings System Health (`ONLINE (127.0.0.1)`, `OK · QUICK CHECK PASS`, `0` backend errors), Audit History, Reviewer provisioning (`e2e.rev`).
5. Sign Out -> Reviewer sign in (`REVIEWER · e2e.rev`), disabled `Save` control, read-only notices, replay of `EXP-SIM-445`, Presentation Mode (`Slide 05` authorized benchmark display), final Sign Out.
6. **Backend Restart Persistence + Browser Refresh**: Restarted Uvicorn against the same temp DB -> signed back in as `e2e.op` -> confirmed `EXP-SIM-445`, `BM-2026-MY5LQXCH`, `RPT-75D01A35`, `e2e.rev`, and Audit History persisted across restart; `page.reload()` recovered active session cleanly without re-login; SQLite `.db` backup passed `PRAGMA integrity_check` (`0` console errors, `0` HTTP `>=400` responses).

## 4. Reliability & Edge Case Coverage

- **Backend Unavailable / Offline Local Mode**: Verified live (`5173` offline demo flow) — falls back cleanly to local presets/`localStorage`, clearly displays `OFFLINE LOCAL MODE`, never displays stale data as live SQLite.
- **Empty Database**: Automated (`test_reports.py`, `test_end_to_end_phase9.py`) + isolated clean first-run DB start — displays `N/A` rates and zero fabricated counts.
- **Invalid Inputs & Failed Exports**: Automated (`test_api.py`, `test_end_to_end_phase9.py`) — out-of-range telemetry (`422`), invalid restore source (`422`), unconfirmed deletes (`400`), missing export/PDF targets (`404`).
- **Interrupted Unsaved Drafts**: Saved snapshots persist across refresh/restart; unsaved in-memory slider adjustments are **not** auto-saved before `Save Snapshot` is clicked (documented in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)).

## 5. Module Status Matrix

| Module | Status | Evidence Summary |
|---|---|---|
| Landing Page & Navigation | **PASS** | Inspected across `1920`, `1440`, `1366`, `768`, `390`; 0 console errors; [docs/screenshots](docs/screenshots) |
| First-Run Auth, RBAC & Audit | **PASS** | `pytest` (2 security tests) + live isolated full-stack E2E (`e2e.op` / `e2e.rev`) |
| Simulation Workspace & Lab | **PASS** | `npm test` (5 simulation tests) + live browser E2E + uniform X-axis ticks |
| Decision Engine & Inspector / Judge | **PASS** | `npm test` (5 decision tests) + live Interactive Demo 4-state verification |
| Comparative Analysis & Benchmarking | **PASS** | `npm test` (5 benchmark tests) + live Split-Wipe & Batch Benchmark E2E |
| Experiment Library & Backup/Restore | **PASS** | `pytest` CRUD/restore + restart persistence + verified `PRAGMA integrity_check` `.db` |
| Reports & A4 PDF Export | **PASS** | `pytest` (2 report tests) + `npm test` (2 report tests) + live PDF download |
| Presentation Mode | **PASS** | Live keyboard (`ArrowLeft`/`ArrowRight`), Slide 03 Demo & Slide 05 RBAC check across all 3 modes |
| Unsaved Crash Auto-Draft Recovery | **NOT TESTED / OUT OF SCOPE** | Manual `Save Snapshot` required; documented in `KNOWN_LIMITATIONS.md` |

## 6. Phase 9.5 Research Integrity & Multi-Mode Presentation Verification

- **Timestamp Consistency**: Confirmed `ComparisonView` Before & After uses an independent scrub cursor (`inspectTime = 8.4s`) distinct from the Workspace playback clock (`WORKSPACE: FROZEN @ 7.6 s` in `StatusBar`); explicitly labeled both clocks and added `Sync (7.6s)` button + regression test (`tests/phase9_5.test.ts`).
- **Metric Transparency**: Surfaced `Sample Size (N)`, `Evaluation Unit`, `Synthetic Source`, `Rule Version`, `Random Seed`, `Excluded Observations`, `Unresolved Cases`, and explicit zero-error small-sample disclosure across `BenchmarkView`, `ReportsView` (`Analytics`), CSV, and JSON exports.
- **Simulation Terminology**: Updated `OpticalBenchCanvas` schematic labels (`TX-01 · SIM COLLIMATOR`, `SIM LD`, `FSM SIM LOOP / SIM OPEN`, `RX-01 · SIM APERTURE`, `Ø 120 mm · SIM QPD`, `SIM QPD RETICLE`, `SIMULATION ONLY · NO HARDWARE CONNECTED`).
- **Presentation Readiness (3 Modes)**: Verified live across Offline Local Mode (`http://localhost:5173/` with explicit unavailable SQLite/audit disclosure), Connected Operator SQLite (`p95.op`), and Read-Only Reviewer SQLite (`p95.rev` on isolated `5181`/`8011`) with `0` console/HTTP errors.
- **Sanitized Evidence Package**: Verified `/api/v1/reports/{id}/evidence-package` and UI download (`Evidence Package`) embed benchmark config, experiment records, comparison results, definitions, failure cases, app version, and base64 `%PDF-1.4` bytes with zero credentials/personal data.

## 7. Metric Integrity & Observation Stratum Eligibility Rules

To prevent excluded observations from distorting rate denominators, all dashboard metrics, analytics API responses, CSV/JSON exports, and A4 PDF reports enforce identical eligibility definitions:

- **Observation Strata Classification**:
  - **Valid Observations (`valid`)**: `observationAvailable === true`, `obstructionActive === false`, and `markerObservationUrad !== null`.
  - **Unavailable Observations (`unavailable`)**: `observationAvailable === false` (excluded from shift/non-shift rate denominators; expected behavior `NO DATA`).
  - **Obstructed Observations (`obstructed`)**: `observationAvailable === true` and `obstructionActive === true` (excluded from shift/non-shift rate denominators; expected behavior `INSPECT`).
- **Rate Denominator Eligibility (Valid Only)**:
  - **False Correction Recommendation Rate**: Numerator counts `CORRECTION SUGGESTED` outputs; Denominator includes only **valid unobstructed non-shifted** observations (`stratum === 'valid' && !expectedShiftPresent`). Unavailable and obstructed cases are excluded.
  - **Missed Simulated Shift Rate**: Numerator counts non-correction/non-verify outputs; Denominator includes only **valid unobstructed shifted** observations (`stratum === 'valid' && expectedShiftPresent`).
- **Oracle Independence**: `deriveExpectedGroundTruth(frame)` computes `expectedInterpretation` and `expectedShiftPresent` solely from input telemetry state (`observationAvailable`, `obstructionActive`, `dataValid`, `relativeBrightnessPct`, `totalAngularErrUrad`, `scintillationIndex`) with zero access to `methodA` or `methodB` outputs.
- **Outcome Taxonomy (`Disagreements & Uncertainty`)**: Explicitly separates `incorrect_recommendation` (deviation from expected state), `correct_uncertainty` (matching `INSPECT`, `VERIFY`, or `NO DATA` on obstructed/conflicting/unavailable inputs), `method_disagreement` (Method A ≠ Method B), and unresolved observations (`INSPECT`, `VERIFY`, `NO DATA`).
