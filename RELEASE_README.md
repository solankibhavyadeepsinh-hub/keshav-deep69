# OptiAlign — Local Release README (v1.0.2)

> **SYNTHETIC SIMULATION — NOT FIELD VALIDATED.**
> OptiAlign is a local-first engineering research and educational simulation platform using synthetic data only. It does not control physical hardware and has not undergone physical, optical bench, or field validation.

## 1. System Requirements

- **Operating System:** Windows 10 or Windows 11 (local single-workstation use)
- **Node.js:** **Recommended: `Node.js 22.20.0`** (passed independent verification, including `npm test` with `node --experimental-strip-types`). Also tested locally on `v26.15.1`. **Do not use `Node.js 20.19.2`**, which cannot execute the current test command (`node --experimental-strip-types`).
- **Python:** Tested with `3.14.6` (Python 3.12+ recommended) with `venv`
- **Browser:** Modern Chromium/Edge/Firefox desktop browser
- **Ports:** `127.0.0.1:8000` (FastAPI SQLite backend) and `localhost:5173` (Vite frontend preview / dev)
- **Release Identifiers:** Application release `v1.0.2` (frontend `APP_VERSION`: `v1.0.2`, `package.json`: `1.0.2`, `package-lock.json`: `1.0.2`, backend API: `1.0.2`). Historical algorithm/benchmark rule identifiers (`optialign-rules-v0.4.0`, `optialign-rules-v2.2.0-exp`, `optialign-rules-v2.2-62-exp`) remain explicitly preserved and unchanged.

## 2. Fresh Installation Instructions

Extract `OptiAlign_v1.0.2_Final.zip` (packaged with portable forward-slash ZIP entry paths for Windows, macOS, and Linux extractors) to a local folder (e.g. `C:\Apps\OptiAlign`), open PowerShell in that folder, and run:

### Frontend setup and production build
```powershell
npm ci
npm run build
```
*(If `npm ci` cannot run in an offline environment without cache, use `npm install` instead.)*

### Backend Python virtual environment setup
```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

### Optional backend configuration
Default settings bind to localhost and store data in `backend\optialign.db`. To customize, copy `backend\.env.example` to `backend\.env` (or pass environment variables directly):
```text
OPTIALIGN_HOST=127.0.0.1
OPTIALIGN_PORT=8000
OPTIALIGN_DB_PATH=./optialign.db
OPTIALIGN_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

## 3. Startup and Shutdown Instructions

### Standard launch (portable launcher)
Double-click `Launch OptiAlign.bat` inside the extracted OptiAlign folder (it resolves its own directory via `%~dp0`, so no hardcoded paths are required).

It invokes `node scripts\launch-optialign.mjs`, which:
1. Checks whether `http://127.0.0.1:8000/api/v1/health` is already responding; if not, starts `uvicorn app.main:app --host 127.0.0.1 --port 8000` from `backend\.venv`.
2. Checks whether `http://localhost:5173` is already responding; if not, starts `vite preview --host localhost --port 5173 --strictPort` when `dist\index.html` exists (falling back to Vite dev server otherwise).
3. Waits for both health checks to pass and opens `http://localhost:5173` in your default browser.

### Development launch (single command)
```powershell
npm.cmd run dev:all
```

### Shutdown
In the launcher terminal window, press **`Ctrl+C`** (or close the window) to stop the frontend and backend processes started by the launcher.

## 4. First Operator Setup

1. Open `http://localhost:5173` and click **Open Workspace**.
2. On a fresh database (no accounts exist), OptiAlign presents **First-Run Operator Setup**.
3. Create your local Operator username and strong password (minimum 8 characters). Passwords are hashed locally with Argon2 (`argon2-cffi`). No default credentials or hardcoded passwords exist.
4. Optional read-only **Reviewer** accounts can be managed inside the app while signed in as Operator; Reviewers cannot mutate or delete stored records.

## 5. Password Recovery Instructions

If you lose access to your local Operator password, use the local recovery CLI (accepts **no** plaintext password arguments — input is read privately via `getpass`):

```powershell
.\backend\.venv\Scripts\python.exe backend\scripts\reset_operator_password.py
```

Optional flags:
- `--db <path>`: Target a specific SQLite database file (defaults to configured `backend\optialign.db`).
- `--username <name>`: Required if multiple Operator accounts exist in the database.

What the utility does automatically:
1. Creates a verified online SQLite backup (`<stem>.pre-reset-<UTC-timestamp>.db`) checked with `PRAGMA integrity_check`.
2. Prompts twice privately for the new password (minimum 8 characters).
3. Updates the Operator password hash with Argon2.
4. Revokes all active sessions for that Operator.
5. Writes a sanitized `OPERATOR_PASSWORD_RESET_CLI` audit record while preserving all experiments, benchmarks, and report snapshots.

## 6. Backup and Restoration Instructions

### From the OptiAlign UI (Operator session)
Open **Settings**:
- **Export Verified JSON:** Downloads a validated JSON backup via `/api/v1/backup/export`.
- **Download SQLite Backup:** Downloads a verified online SQLite snapshot via `/api/v1/backup/sqlite` (created in a private temporary file and cleaned up automatically after download/failure).
- **Restore JSON:** Upload a previously exported JSON backup via `/api/v1/backup/restore` with explicit confirmation and duplicate conflict handling (`skip` or `overwrite`). Invalid payloads are rejected before modifying stored records.

### Manual file-level SQLite backup (with backend stopped)
```powershell
Copy-Item backend\optialign.db backend\optialign.manual-backup.db
```
To restore a file-level backup, stop OptiAlign, rename the current `backend\optialign.db` to a safe backup name, and copy the verified backup file to `backend\optialign.db` before restarting.

## 7. Automated Tests

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -q
```

## 8. Known Limitations

- **Simulation only:** All telemetry, offsets, scenarios, benchmarks, and PDF/CSV/JSON reports are generated from synthetic educational models. No real optical hardware, sensors, actuators, or field links are connected.
- **Local single-workstation design:** Defaults to unencrypted local HTTP on `127.0.0.1` / `localhost` with SQLite. **Not ready for public internet deployment** without TLS, reverse proxy hardening, multi-tenant access controls, centralized secret management, and server-grade database operations.
- **Frontend API origin at build time:** The pre-built `dist/` bundle defaults to `http://127.0.0.1:8000/api/v1` unless rebuilt with a custom `VITE_API_BASE_URL` and matching `OPTIALIGN_CORS_ORIGINS`.
- **Algorithm versions:** Default mode is Safety-First (`V2.2-65`); Balanced (`V2.2-62`) is optional. Legacy `V1` historical records retain original attribution and are never silently relabeled as `V2.2`.
- **Offline mode:** Works without internet once dependencies are installed and frontend/backend run locally. Features requiring the backend remain clearly marked unavailable if the backend process is stopped.
- **Windows-specific launcher:** `Launch OptiAlign.bat` and `.venv\Scripts\python.exe` target Windows; macOS/Linux require adjusting the venv path (`backend/.venv/bin/python`) and running `node scripts/launch-optialign.mjs` directly.
- **Public synthetic demo build:** To build a zero-backend static demo into `dist-demo/`, set `$env:VITE_DEMO_ONLY='true'` and run `npx vite build --outDir dist-demo` (no auth, no SQLite, no `/api/v1/*` requests).
