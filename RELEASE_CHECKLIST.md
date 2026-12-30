# OptiAlign — Phase 9 Release Readiness Checklist

| Item | Status | Evidence |
|---|---|---|
| Zero hardcoded/default credentials; uninitialized user DB | **VERIFIED** | `backend/optialign.db` contains 0 accounts on clean start; Argon2id first-run setup verified |
| Backend RBAC (`Operator` vs read-only `Reviewer`) enforced | **VERIFIED** | `backend/tests/test_security_phase7.py` + live isolated E2E (`e2e.op` & `e2e.rev`) |
| Isolated SQLite persistence after server restart | **VERIFIED** | `backend/tests/test_end_to_end_phase9.py` + live restart on temp port `8009` |
| SQLite `.db` backup `PRAGMA integrity_check` verification | **VERIFIED** | `test_security_phase7.py` + live Settings backup download & `Audit History` |
| Offline bundled fonts (no Google Fonts CDN dependency) | **VERIFIED** | `index.html` clean; `@fontsource/ibm-plex-*` bundled in `dist/assets/` |
| Data integrity: synthetic labels & zero fabricated results | **VERIFIED** | `N/A` on empty DB; `SYNTHETIC SIMULATION` banners across UI & PDFs |
| Code splitting & performance optimization | **VERIFIED** | Entry JS reduced `1,029.87 kB` -> `136.47 kB`; `vite build` 0 warnings |
| Visual audit & multi-viewport responsiveness | **VERIFIED** | [UI_AUDIT.md](UI_AUDIT.md) + 7 PNGs in [docs/screenshots](docs/screenshots) |
| Backend (`7/7`), Frontend (`20/20`), `typecheck`, `lint`, `build` | **VERIFIED** | Re-run after Phase 9.5 edits with 0 errors and 0 warnings |
| Timestamp clarity, sim terminology & Evidence Package | **VERIFIED** | Independent vs workspace clock labeled + `Sync`; `SIM` labels; sanitized Evidence Package tested |
| Presentation across Offline, Operator & Reviewer modes | **VERIFIED** | Verified live on `5173` (Offline) and isolated `5181`/`8011` (Operator & Reviewer) |
| Local TLS / Hardware drivers / Field validation | **NOT CLAIMED** | Explicitly excluded in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) |
