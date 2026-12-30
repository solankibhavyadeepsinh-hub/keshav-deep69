# OptiAlign

**Automatic Optical Axis Alignment for Free Space Optics — Local-First Research, Simulation & Presentation Platform (`v0.8.0-phase8`)**

> **Simulation Notice**: OptiAlign operates exclusively on synthetic educational data (`synthetic_only`). No physical optical hardware, field deployment, or measured experimental recovery telemetry is connected or claimed.

## Key Capabilities (Phases 1–9)
- **Editorial Landing & Presentation Mode**: Asymmetric hero optical schematic, `01`–`04` evidence storytelling, embedded `"One Observation. Multiple Explanations."` demo, product showcase, and 6-slide keyboard/fullscreen presentation deck (`ArrowLeft`/`ArrowRight`/`F`/`Esc`).
- **Simulation Workspace & Lab**: Interactive SVG optical bench (`OpticalBenchCanvas`), paired slider/numeric parameter controls, 5 deterministic scenarios, single-clock playback, Freeze & Inspect, and CSV/JSON export.
- **Explainable Decision Intelligence**: Label-blind deterministic rules (`HOLD`, `CORRECTION SUGGESTED`, `INSPECT`, `NO DATA`, `VERIFY`), qualitative Evidence Inspector, isolated What-If analysis, and Blind Judge Mode.
- **Comparative Benchmarking**: Method A (Brightness-only baseline) vs. Method B (OptiAlign Evidence-Guided) on identical synthetic inputs, seeded PRNG batches, numerator/denominator metrics, and Failure Explorer.
- **Local-First FastAPI + SQLite Persistence & Reports**: Persistent experiment archive, immutable A4 report snapshots, zero-dependency A4 PDF generator (`%PDF-1.4`), Evidence Traceability, and validated SQLite/JSON backup & restore (`PRAGMA integrity_check`).
- **Security, RBAC & Offline Mode**: First-run Operator creation (zero default passwords), Argon2id password hashing, expiring SHA-256 Bearer sessions, read-only `Reviewer` role, non-credential Audit History, System Health diagnostics, and locally bundled `@fontsource` fonts (zero CDN links).

## Setup (Windows)
1. **Install frontend dependencies**:
   ```powershell
   npm.cmd install
   ```
2. **Create Python virtual environment & install backend dependencies**:
   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   copy .env.example .env
   .\.venv\Scripts\python.exe init_db.py
   cd ..
   ```

## Start Application (Single Command)
```powershell
npm.cmd run dev:all
```
- **Landing & App**: `http://localhost:5173/`
- **Backend Health**: `http://127.0.0.1:8000/api/v1/health`
- **API Docs (OpenAPI)**: `http://127.0.0.1:8000/docs`

## Verification Suite
```powershell
.\backend\.venv\Scripts\python.exe -m pytest -v backend/tests
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

## Documentation Index
- [ARCHITECTURE.md](ARCHITECTURE.md) — System components, database schema, security & build structure
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) — Color tokens, typography, spacing, and provenance rules
- [USER_MANUAL.md](USER_MANUAL.md) — Setup, roles, workflows, backup/restore, and troubleshooting
- [DEMO_GUIDE.md](DEMO_GUIDE.md) — Presenter walkthrough for live or offline demonstrations
- [TEST_REPORT.md](TEST_REPORT.md) — Automated, isolated DB, performance, and browser E2E test results
- [UI_AUDIT.md](UI_AUDIT.md) — Phase 8.5 multi-viewport visual audit & screenshot evidence (`docs/screenshots/`)
- [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) — Explicit scope boundaries and unimplemented capabilities
- [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) — Pre-release verification status
