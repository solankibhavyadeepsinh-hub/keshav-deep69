# OptiAlign — Deployment Plan (Planning Only)

> **Status:** Planning document only. **Nothing has been deployed publicly, no paid services have been purchased, and the existing local `backend/optialign.db` must NOT be exposed or uploaded.**
>
> **Data Disclaimer:** `SYNTHETIC SIMULATION — NOT FIELD VALIDATED`.

---

## Option Comparison

| Dimension | Option A: Public Synthetic Demo + Private Local Workspace *(Recommended First Step)* | Option B: Full Authenticated Cloud Deployment |
| :--- | :--- | :--- |
| **Architecture** | Static frontend build (`dist/`) served in demo-only mode (no backend calls, no DB); private Operator workspace stays on local workstation (`127.0.0.1:8000` + local SQLite). | Containerized FastAPI backend + managed PostgreSQL (or single-writer SQLite volume) + reverse proxy/TLS + static frontend bundle. |
| **Public Data Exposure** | Public preset educational simulations only (`src/data/syntheticExperiments.ts`, `SignatureDemoPanel`). **Zero** user accounts, **zero** private SQLite records, **zero** API endpoints exposed. | Authenticated multi-user API over internet; requires strict RBAC, tenant/user isolation, audit logging, and hardened database separation. |
| **Authentication & Security** | No auth needed on static demo; local Operator Argon2id auth stays isolated on localhost. Strong CSP headers + disabled external trackers. | Mandatory Argon2id auth, rate-limiting / IP throttling (beyond current in-memory single-process limiter), CSRF/origin lock, short-lived tokens or HttpOnly Secure cookies, secret rotation, and dependency scanning. |
| **HTTPS / TLS** | Managed automatically by static host (e.g., GitHub Pages / Cloudflare Pages / Netlify). | Mandatory TLS 1.2+ termination at reverse proxy (Caddy/Nginx/managed ingress), HSTS, and strict `OPTIALIGN_CORS_ORIGINS` exact-origin allowlist (no wildcards). |
| **Environment Configuration** | Build-time flag / demo-mode toggle disabling backend API requests; zero secrets required. | Runtime secrets via host secret store (`OPTIALIGN_DB_URL`/`OPTIALIGN_DB_PATH`, `OPTIALIGN_CORS_ORIGINS`, proxy headers, backup encryption key). Never commit `.env`. |
| **Persistence & Migration** | Local SQLite remains strictly on user's machine; optional user-initiated JSON export/import. | Migrate SQLite to managed PostgreSQL (recommended for concurrency & zero file-lock risk), run Alembic migrations, and keep fresh empty cloud DB separate from local `backend/optialign.db`. |
| **Backups & Recovery** | Existing local backup tools (`/api/v1/backup/export`, `/api/v1/backup/sqlite`, `reset_operator_password.py` `.pre-reset-*.db` snapshots). | Automated daily encrypted DB backups + point-in-time recovery (PITR), offsite retention policy, tested quarterly restore drills, and documented RPO/RTO. |
| **Operational Overhead** | Very low (free static hosting tier, zero server patching, zero DB ops, zero credential blast radius). | Moderate to high (server/container patching, monitoring/alerting, TLS renewals, backup verification, incident response, estimated small-team monthly hosting + managed DB spend). |
| **Best Fit** | Portfolio/reviewer demonstrations, educational walkthroughs, and academic presentation links while protecting local research data. | Multi-user remote collaboration requiring shared persistent experiment libraries and server-enforced Operator/Reviewer sessions. |

---

## Mandatory Security & Data Isolation Checklist (Before Any Cloud Deployment)

1. **Never expose `backend/optialign.db` or local backups** (`*.pre-reset-*.db`, `*.pre-recovery-*.db`, `*.backup*.db`). Always initialize a clean cloud database.
2. **Replace single-process in-memory throttling** with shared persistent rate limiting if scaling beyond one backend worker.
3. **Move bearer tokens out of persistent browser storage** if targeting high-assurance internet deployment (prefer `HttpOnly; Secure; SameSite=Lax` session cookies with CSRF protection).
4. **Configure strict HTTPS & CORS:** Terminate TLS at ingress, enforce HTTPS redirects, disable debug/docs routes if unwanted publicly, and restrict `OPTIALIGN_CORS_ORIGINS` to the exact frontend origin.
5. **Preserve synthetic-only disclosures:** Retain `SYNTHETIC SIMULATION — NOT FIELD VALIDATED` banners in all UI views and generated PDF/CSV/JSON exports.
6. **Verify clean restore & account recovery:** Confirm encrypted backup restoration and Operator password recovery procedure in staging before inviting external users.

## Recommended Path

Proceed with **Option A** first if an external live URL is needed for review/presentations: publish only a static synthetic demo (with zero backend connectivity and zero private database exposure) while keeping the full authenticated SQLite workspace local on the workstation. Defer **Option B** until multi-user remote persistence justifies managed database, TLS, monitoring, and ongoing operational maintenance.
