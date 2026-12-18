# Operations, Backup & Incident Runbook

> System Engineer operational guide for monitoring, backups, secret rotation, and incident response on the **FSA SuperApp Platform**.  
> Companion docs: [06-deployment.md](../06-deployment.md) · [ENV_AND_PORTS_MATRIX.md](./ENV_AND_PORTS_MATRIX.md)

---

## 1. Health Checks & Service Monitoring

| Service | Health / Status Check | Expected Result |
|---|---|---|
| **NestJS Backend** | `GET /api/health` (port `3000`) | `200 OK` (`status: ok`, DB & Redis reachable) |
| **Next.js Backoffice** | `GET /login` (port `3002`) | `200 OK` |
| **PostgreSQL (`dps_db`)** | `pg_isready -h <DB_HOST> -p 5432 -U <DB_USERNAME>` | `accepting connections` |
| **MinIO (`superapp-storage`)** | `GET http://<MINIO_ENDPOINT>:9000/minio/health/live` | `200 OK` |
| **Sonatype Nexus 3** | `GET http://<NEXUS_HOST>:8081/service/rest/v1/status` | `200 OK` |
| **Jenkins** | `GET http://<JENKINS_HOST>:8085/login` | `200 OK` |

---

## 2. Backup & Disaster Recovery

| Asset | Recommended Schedule | Backup Method |
|---|---|---|
| **PostgreSQL (`dps_db`)** | Daily (`02:00` local) + pre-migration | `pg_dump -Fc -h <DB_HOST> -U <DB_USERNAME> dps_db > dps_db_$(date +%F).dump` |
| **MinIO (`superapp-storage`)** | Daily incremental sync | `mc mirror minio/superapp-storage /backups/minio/superapp-storage` |
| **Nexus 3 Blob Store** | Weekly (after Compact Blob Store task) | Snapshot Nexus `sonatype-work/nexus3/blobs` & `db` volumes |
| **Jenkins Home** | Weekly | Archive `JENKINS_HOME/jobs`, `credentials.xml`, and `secrets/` |

---

## 3. Secret & Credential Rotation Checklist

1. **JWT Keys (`JWT_SECRET`, `JWT_PRIVATE_KEY`, `JWT_KEY_ID`):**
   - Increment `JWT_KEY_ID`, update `JWT_PRIVATE_KEY` in Backend `.env`, restart Backend (`GET /api/auth/jwks` publishes the new key). Existing short-lived access tokens (`BACK_OFFICE_ACCESS_TOKEN_TTL_SECONDS=900`) expire within 15 minutes.
2. **CI/CD Callback Token (`RELEASE_CALLBACK_TOKEN`):**
   - Update `RELEASE_CALLBACK_TOKEN` in Backend `.env` and the matching credential in Jenkins (`x-callback-token`), then restart Backend.
3. **GitLab / Nexus / MinIO / Resend / Telegram Tokens:**
   - Rotate `MOBILE_GIT_TOKEN`, `BACKEND_GIT_TOKEN`, `NEXUS_ADMIN_PASSWORD`, `MINIO_SECRET_KEY`, `RESEND_API_KEY`, `TELEGRAM_BOT_TOKEN` in `.env` and Jenkins Credentials Store, then restart affected containers.
4. **TLS / SSL Certificates:**
   - Renew reverse-proxy / Nginx certificates before expiry and verify HTTPS termination on Backoffice, Backend API, Nexus, Jenkins, and GitLab.

---

## 4. Incident Response Playbooks

### 4.1 Startup Capability Sync Fails (`CapabilitiesService`)
- **Symptom:** Backoffice Capabilities page shows stale/missing host capabilities after startup.
- **Check:** Verify `MOBILE_GIT_REPO_URL`, `MOBILE_GIT_BRANCH` (`development` for local/staging, `main` for production), and `MOBILE_GIT_TOKEN` in `superapp_backend/.env`, and confirm Backend can reach `GITLAB_BASE_URL` over HTTPS.
- **Fix:** Correct `MOBILE_GIT_BRANCH` / `MOBILE_GIT_TOKEN` and restart `superapp_backend`.

### 4.2 Stuck or Failing Jenkins Build (Gate 1 or Stage 1/2)
- **Symptom:** MiniApp remains in `SUBMITTED` or `BUILDING` beyond expected timeout.
- **Check:**
  1. Inspect Jenkins console output for the job (`miniapp-validation`, `superapp-test-build`, or `superapp-release-build`).
  2. Verify Jenkins can reach `CALLBACK_BASE_URL` (`POST /api/integrations/validation/...` or `POST /api/release-assembly/build-callback`) with valid `RELEASE_CALLBACK_TOKEN`.
  3. Confirm port `443` SSH/HTTPS GitLab access from Jenkins build agents.
- **Fix:** Cancel stuck run in Backoffice (`/miniapps/[id]/pipeline` or cancel-validation) and re-trigger after resolving the infrastructure or code defect.

### 4.3 Nexus Disk Space Exhaustion
- **Symptom:** APK or SDK uploads fail with `507` / disk full errors on Nexus host.
- **Fix:**
  1. Run Backoffice **Settings → Retention** (`/settings/retention`) cleanup (`POST /api/settings/artifact-retention/run`).
  2. In Nexus Admin, run **Cleanup service** followed by **Admin - Compact blob store** (never auto-delete `pub-hosted`, `maven-sdk-hosted`, or `cocoapods-specs`).

### 4.4 Emergency MiniApp Kill-Switch (Production Incident)
- **Option A — Instant Zero-Binary Rollback (Super Admin, `miniapp:rollback`):** In Backoffice `/miniapps/[id]` → Version History, click **Rollback** (`POST /api/miniapps/:id/rollback`) to a `PREVIOUS` version with a `PASSED` scan; the displaced `ACTIVE` becomes `DEPRECATED` and new capabilities are revoked immediately. On a suspended app this is rollback-and-resume: if the target scan predates the suspension the app rescans and resumes only on `PASS` (`{ rollbackApplied, rescanStarted, resumePending }`); an unavailable target artifact returns `ROLLBACK_TARGET_UNSCANNABLE` (use `rollbackOnly: true` to stay suspended).
- **Option B — Full Suspension:** Click **Suspend** (`POST /api/miniapps/:id/suspend`) on a `LIVE` app to remove the MiniApp from `/api/mobile/mini-apps` immediately.
- **Suspend → fix → publish hidden → rescan → resume:** Suspend (only `LIVE` apps). A revision may be edited, approved and published while suspended — the app stays `SUSPENDED` and hidden. Resume always targets `LIVE` and serves the current `ACTIVE` version; it requires a `PASSED` scan of that version with `passedAt > suspendedAt` (rescan after the fix if stale, else `RESUME_BLOCKED_SCAN_STALE`). **Compiled caveat:** `FLUTTER_PACKAGE` / `NATIVE_SDK` apps additionally need `shippedReleaseVersion` on the `ACTIVE` version row (written when an official release ships, including for suspended apps); otherwise resume returns `RESUME_BLOCKED_NOT_SHIPPED` and a release rebuild is required. `WEBVIEW` / `DEEP_LINK` need no rebuild.
- **Audit:** `SUSPENDED`, `RESUMED`, `ARCHIVE_REQUESTED/DECLINED`, `ARCHIVED`, `RESTORED`, `ROLLBACK_REQUESTED/DECLINED/CANCELLED/APPLIED`, `ROLLBACK_RESUME_PENDING` events live in `mini_app_status_events`; approve audits `selfApproved: true` (four-eyes removed).
