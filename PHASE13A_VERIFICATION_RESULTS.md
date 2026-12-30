# OptiAlign Phase 13A Verification Results

**Scope & Provenance:** Educational free-space optical alignment simulation workspace (`SYNTHETIC SIMULATION ONLY — NOT PHYSICALLY OR FIELD VALIDATED`). Frozen V1/V2/V2.1/V2.2 engines, `benchmarkEngine.ts`, and `latentTruthModel.ts` preserved unmodified.

## Verified Fixes Implemented
1. **Python Rx-Deficit Rounding Parity (`backend/app/services/decision_summary.py`)**:
   - Aligned `_compute_rx_deficit_db` (`compute_observable_rx_deficit_db`) with `src/utils/decisionEngineV2.ts`: `brightness_loss_db = 24.0 if brightness_pct <= 0.0 else 10.0 * log10(100 / max(5, brightness_pct))` and JS half-up hundredths rounding (`math.floor(raw * 100.0 + 0.5) / 100.0`) before `>= 6.0 dB` comparison.
   - Verified boundary `(59.9 urad pitch, 0 yaw, 100% brightness, 0.05 scint, -25.25 dBm Rx)` -> `6.0 dB` -> `INSPECT` (`Conflicting observations`, `null` trims) identically in both Python and TypeScript.
2. **Atomic Decision History Refresh & Non-Action Trim Safeguards (`backend/app/database.py`, `models.py`, `storage_service.py`, `WorkspaceContext.tsx`)**:
   - Added idempotent SQLite migration for `pitch_trim_urad`, `yaw_trim_urad`, and `proposed_residual_urad` on `decision_history`.
   - `PATCH /experiments/{id}` with changed `algorithmVersion` and omitted `frames` atomically refreshes `DecisionHistoryORM` from existing `observations` inside the same database transaction without modifying `observations` or saved immutable `ReportSnapshotORM` snapshots.
   - Non-action states (`VERIFY`, `INSPECT`, `NO DATA`) always persist and return `null` trims/residual (`SUPPRESSED (Non-action state)` in UI; `UNAVAILABLE` in CSV).
3. **Preserved Historical V1 Attribution & Separated Re-evaluation (`decision_summary.py`, `storage_service.py`, `simulationEngineSelector.ts`, `WorkspaceContext.tsx`, `ComparisonView.tsx`, `InspectorPanel.tsx`, `BottomAnalysisPanel.tsx`, `LibraryView.tsx`)**:
   - Unversioned legacy payloads/SQLite rows/offline drafts and `optialign-rules-v0.4.0` records preserve `algorithmVersion = "optialign-rules-v0.4.0"` (`isLegacyAlgorithm = true`), never silently relabeled as `V2.2`.
   - UI and exports cleanly separate preserved historical V1 decisions from live V2.2-65 / V2.2-62 re-evaluations.
4. **Mixed-Algorithm Report & Benchmark Separation (`report_service.py`, `pdf_generator.py`, `reportEngine.ts`, `analytics_service.py`, `ReportsView.tsx`)**:
   - Reports include per-experiment `algorithmVersion` in `experimentSnapshots`, `decisionSummary`, `experimentRuleVersions`, `experimentRuleSummary` (`MIXED (...)` when distinct rules coexist), and separate `benchmarkRuleVersion` across JSON, CSV, HTML preview, and A4 PDF tables.

## Verification Commands & Observed Results (Executed After Final Code Edit)
- `npm.cmd test`: **63/63 passed** across **12 suites** (includes Phase 13A boundary, atomic refresh, legacy separation, and mixed-report tests in `tests/phase13Integration.test.ts`).
- `npm.cmd run typecheck` (`tsc --noEmit`): **0 errors**.
- `npm.cmd run lint` (`eslint .`): **0 errors, 0 warnings**.
- `npm.cmd run build` (`vite build`): **Clean build in 8.21s**.
- `backend\.venv\Scripts\python.exe -m pytest backend\tests -q`: **15/15 passed** (includes `backend/tests/test_phase13_algorithms.py` covering Rx rounding parity, DB restart + atomic refresh, SQLite column migration, historical snapshot immutability, and mixed CSV/JSON/PDF reports).
- **Live Browser Smoke Check (`http://localhost:5173`, `1440x900`)**: Verified Offline Local Mode launch, default `Safety-First (V2.2-65)` selector, `Why This Action` modal (`optialign-rules-v2.2.0-exp`), switching cleanly to `Balanced (V2.2-62)` (`Decision History` + `Inspector` updated to `optialign-rules-v2.2-62-exp`), `Simulation Lab`, `Experiment Library`, and `Reports` (`EXP RULE(S)` & separate `BENCHMARK: None (Separate)`); **0 console errors, 0 page errors**.
