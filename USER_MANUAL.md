# OptiAlign — User Manual

## 1. Starting the Workstation
1. Start backend & frontend via `npm.cmd run dev:all` inside the project root.
2. Open `http://localhost:5173/` in a local browser.
3. Visitors first land on the **Overview Landing Page**, where they can inspect the hero schematic, `01`–`04` evidence flow, interactive `"One Observation. Multiple Explanations."` demo, Research summary, Product Showcase, or launch **Presentation Mode**.

## 2. First-Run Operator Setup & Roles
- Click **Open Workspace** from the Landing navigation bar.
- On a fresh database (`user_accounts` empty), OptiAlign prompts for **First-Run Operator Account Setup** (minimum 8-character password; no default credentials exist).
- Inside **Settings -> Local Users & Presentation Reviewer Mode Accounts**, an `Operator` can provision additional `Operator` or read-only `Reviewer` accounts.
- **Reviewer Permissions**: Reviewers can inspect stored experiments, replay trajectories, explore comparisons, inspect archived reports, export CSV/JSON/PDF, view System Health, and run Presentation Mode. Save, rename, delete, settings write, report generation, and backup restore are blocked in UI and return `403` on the API.

## 3. Core Engineering Workflows
- **Workspace**: Scrub or play telemetry (`Space` play/pause, `←`/`→` step frames), hover Signal Timeline to inspect frames, click chart points to Freeze & Inspect, and open **Why This Action?** for rule traces.
- **Simulation Lab**: Select 1 of 5 scenarios, adjust synthetic sliders (`Relative Brightness`, `Marker Position`, `Duration`, `Obstruction`, `Availability`), and click **Save Snapshot**.
- **Comparison & What-If / Judge Mode / Benchmark Lab**: Compare Before/After runs via side-by-side or Split-Wipe overlay, modify isolated What-If copies, test Blind Judge Mode without scenario labels, or run seeded Comparative Benchmarks and inspect Failure Explorer cases.
- **Experiment Library**: Filter by ID, scenario, date, or favorites; replay, compare, export CSV/JSON, rename, or delete saved runs (with confirmation).
- **Reports & Analytics**: Generate Single, Comparative, or Failure reports, inspect Evidence Traceability links, save immutable snapshots, download A4 PDFs, and review Stored Research Analytics.

## 4. Offline Local Mode & Backups
- If the backend is unavailable—or by clicking **Continue in Offline Local Mode**—the workspace uses browser storage (`localStorage`) for locally saved runs while clearly displaying `OFFLINE LOCAL MODE` in the Status Bar.
- **Settings -> Backup & Restore** exports verified SQLite `.db` snapshots (`PRAGMA integrity_check`) or validated JSON bundles and restores with `Skip` or confirmed `Overwrite` duplicate handling.
