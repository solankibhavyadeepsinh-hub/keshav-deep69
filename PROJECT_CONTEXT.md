# OPTIALIGN — Project Context (Phase 8)

## Purpose
**OptiAlign** is an interactive local-first engineering research and educational simulation workspace for **Automatic Optical Axis Alignment in Free Space Optics (FSO)** using synthetic educational datasets only.

## Completed Phases

### Phase 1 — Precision Engineering Workstation Shell
- Design tokens (`src/styles/tokens.css`, `src/styles/global.css`), `IBM Plex Sans` + `IBM Plex Mono` tabular numerals, multi-panel workspace, Focus Mode, Presentation Mode, Before & After Comparison.

### Phase 2 — Interactive Simulation Lab
- Dynamic SVG schematic (`OpticalBenchCanvas.tsx`), paired slider/numeric controls, 5 repeatable educational scenarios, single-clock playback engine, Freeze & Inspect snapshot, and CSV/JSON export.

### Phase 3 — Explainable Decision Intelligence
- Label-blind decision & qualitative evidence engine (`src/utils/decisionEngine.ts`), contextual `Why This Action?` + `Evidence Inspector`, isolated `What-If Analysis`, `Interactive Judge Mode`, and `Decision History`.

### Phase 4 — Comparative Analysis and Benchmarking
- Method A (Brightness Baseline) vs. Method B (OptiAlign Evidence-Guided) on identical label-blind synthetic inputs (`src/utils/benchmarkEngine.ts`, `src/views/BenchmarkView.tsx`), seeded PRNG batches, numerator/denominator metrics, Failure Explorer, and CSV/JSON export.

### Phase 5 — Backend and Persistent Data Management
- FastAPI + SQLite persistence (`backend/app/`) for experiments, observations, decision history, benchmark runs, failure cases, and settings; safe browser storage migration, Library filtering, and SQLite/JSON backup/restore.

### Phase 6 — Professional Reports and Research Analytics
- **A4 PDF Generator (`backend/app/services/pdf_generator.py`)**: Zero-dependency multi-page A4 PDF 1.4 generator with vector branding, tables, comparison bar chart, `"SYNTHETIC SIMULATION — NOT FIELD VALIDATED"` labeling, and page numbers.
- **Reports & Analytics Backend (`report_service.py`, `analytics_service.py`, `routers/reports.py`)**: `/api/v1/analytics` and `/api/v1/reports` endpoints storing immutable `ReportSnapshotORM` records with full **Evidence Traceability** (`sourceExperimentId`, `datasetSource`, `ruleVersion`, `benchmarkSeed`, `calculationMethod`, `numerator`, `denominator`, `executionTimestamp`).
- **Reports Workspace (`src/views/ReportsView.tsx`, `src/utils/reportEngine.ts`)**: Single/Comparative/Failure report builder, section/note customization, live A4 preview, PDF/CSV/JSON download, clickable source-experiment traceability links, stored research analytics charts, and searchable/filterable Report Archive.

### Phase 7 — Security, Reliability and Offline Mode
- **Local Authentication & RBAC (`backend/app/services/auth_service.py`, `routers/auth.py`, `src/components/auth/AuthScreen.tsx`)**: First-run Operator creation (zero default/hardcoded credentials), Argon2id password hashing (`argon2-cffi`), SHA-256 hashed Bearer session tokens with configurable expiration (`session_ttl_hours`), logout revocation, and backend-enforced `Operator` vs. read-only `Reviewer` permissions.
- **Offline Demonstration Mode (`index.html`, `src/main.tsx`, `StatusBar.tsx`)**: Removed external Google Fonts CDN links and bundled `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono` locally; preserves saved browser experiments when disconnected while clearly flagging cached/offline state so stale data is never presented as live.
- **Audit History & System Health (`backend/app/services/audit_service.py`, `routers/system.py`, `src/views/SettingsView.tsx`)**: Non-credential audit trail for login/logout, denied access, experiment saves/deletes/exports, report generation/exports, settings updates, and SQLite/JSON backups (`PRAGMA integrity_check` verified snapshots); live System Health panel showing backend availability, SQLite connectivity/integrity, DB size, last verified backup, offline asset readiness, and recorded backend errors.
- **Presentation Reviewer Mode (`TopBar.tsx`, `LibraryView.tsx`, `ReportsView.tsx`, `SettingsView.tsx`)**: Read-only role view allowing Reviewers to inspect experiments, compare runs, replay demonstrations, inspect archived reports, and export PDF/CSV/JSON while mutations/deletions/administration are disabled in UI and rejected (`403`) on the backend.

### Phase 8 — Landing Page and Presentation Experience
- **Editorial Landing Experience (`src/views/LandingView.tsx`, `HeroOpticalDiagram.tsx`)**: Swiss typographic navigation (`Overview`, `Technology`, `Interactive Demo`, `Research`, `Presentation`, `Open Workspace`), asymmetric hero with custom interactive technical SVG optical bench diagram, and ordered `01`–`04` storytelling plates without scroll hijacking.
- **Signature Interactive Demo & Product Showcase (`SignatureDemoPanel.tsx`, `ProductShowcase.tsx`)**: Embedded `"One Observation. Multiple Explanations."` demonstrator wired directly to `evaluateDecision()`, and 5-tab showcase built with real components (`OpticalBenchCanvas`, Decision Inspector, Comparative Analysis, Failure Explorer, Research Reports) using public educational presets without exposing private SQLite records.
- **Distraction-Free Presentation Mode (`PresentationDeckView.tsx`)**: 6-section presentation deck with keyboard navigation (`ArrowLeft`/`ArrowRight`/`PageUp`/`PageDown`/`F`/`Escape`), Fullscreen API toggle with clean fallback, embedded live demonstrator, permission-aware SQLite benchmark display, and `Exit Presentation`.

## Known Limitations
- Local authentication is workstation-scoped (HTTP on `127.0.0.1` without TLS/HTTPS); not suitable for untrusted networks and makes no security certification claims.
- All experiments, diagnostics, and reports remain strictly synthetic educational simulations without physical hardware telemetry.

## Explicit Non-Goals
- No physical hardware drivers, external cloud services, or fabricated field results.
