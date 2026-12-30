# OptiAlign — System Architecture

## 1. High-Level Local-First Topology
OptiAlign runs as a single-machine workstation application bound to localhost (`127.0.0.1`), requiring zero cloud services or internet connectivity during operation.

```
[ Browser (React 18 + TS + Vite) ]  <--- HTTP/JSON + Bearer Token --->  [ FastAPI (Uvicorn 127.0.0.1:8000) ]
   - Local @fontsource IBM Plex                                              - Argon2id Auth & Session RBAC
   - Offline localStorage cache                                              - SQLAlchemy 2 + SQLite (optialign.db)
   - Label-blind TS Decision/Benchmark                                       - Zero-dep A4 PDF 1.4 Generator
```

## 2. Frontend Architecture (`src/`)
- **Entry & Code Splitting (`src/App.tsx`, `vite.config.ts`)**: `LandingView` loads in the primary bundle (`136.47 kB` / `36.46 kB` gzip), while workspace modules (`WorkspaceView`, `SimulationLabView`, `ComparisonView`, `JudgeModeView`, `BenchmarkView`, `LibraryView`, `ReportsView`, `SettingsView`, `PresentationDeckView`, `AuthScreen`) and vendor chunks (`vendor-recharts`, `vendor-d3`, `vendor-motion`, `vendor-icons`) are split into lazy chunks.
- **State Management (`src/state/WorkspaceContext.tsx`)**: Unified clock interval (`STEP_SEC = 0.2`), auth session state (`checking | setup-required | login-required | authenticated | offline-local`), and sync safeguards so offline/stale browser cache is never presented as live SQLite data.
- **Deterministic Scientific Modules (`src/data/`, `src/utils/`)**:
  - `syntheticExperiments.ts`: 5 repeatable scenarios (`stable-observation`, `reduced-brightness`, `marker-displacement`, `temporary-obstruction`, `missing-observation`) and preset FSO bench geometry.
  - `decisionEngine.ts`: Pure label-blind rule engine emitting `HOLD`, `CORRECTION SUGGESTED`, `INSPECT`, `NO DATA`, or `VERIFY` alongside qualitative evidence states (`Sufficient evidence`, `Limited evidence`, `Conflicting observations`, `Insufficient data`).
  - `benchmarkEngine.ts`: Seeded Mulberry32 PRNG benchmark harness evaluating Baseline Method A vs. OptiAlign Method B on identical inputs.

## 3. Backend Architecture (`backend/app/`)
- **Configuration & Persistence (`config.py`, `database.py`, `models.py`)**: SQLite with foreign keys enabled (`PRAGMA foreign_keys=ON`). Key tables:
  - `experiments`, `observations`, `decision_history`
  - `benchmark_runs`, `benchmark_failure_cases`
  - `report_snapshots`, `app_settings`
  - `user_accounts`, `session_tokens`, `audit_logs`, `system_errors`
- **Services (`backend/app/services/`)**:
  - `auth_service.py`: Argon2id hashing (`argon2-cffi`), SHA-256 hashed Bearer tokens, TTL expiration (`session_ttl_hours = 8`), `require_authenticated` and `require_operator` FastAPI dependencies.
  - `audit_service.py`: Redacts password/token fragments before recording audit events and system errors.
  - `storage_service.py`, `report_service.py`, `analytics_service.py`, `pdf_generator.py`.
- **Security Boundaries**:
  - CORS restricted to `OPTIALIGN_CORS_ORIGINS` (`http://localhost:5173,http://127.0.0.1:5173`).
  - Read-only `Reviewer` accounts receive HTTP `403` on all mutations, deletions, report writes, settings updates, backup operations, and user provisioning.
