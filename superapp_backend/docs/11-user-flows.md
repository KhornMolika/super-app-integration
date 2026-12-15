# 11 — End-to-End User Flows

> Persona-based user journeys across the **Flutter SuperApp Mobile**, **Next.js Backoffice Portal**, and **NestJS Backend API**.  
> For backend state machines (`DRAFT → ACTIVE`) and CI Gate rules, see [03-workflows.md](./03-workflows.md).

---

## 1. Consumer Mobile Journey (`END_USER`)

```mermaid
sequenceDiagram
    autonumber
    actor User as Mobile Consumer
    participant App as Flutter SuperApp
    participant API as Backend (/api/mobile)
    participant MA as MiniApp Runtime

    User->>App: Open SuperApp (Splash -> Force Update Check)
    App->>API: GET /mobile/app-config
    User->>App: Login / Register + OTP (or Biometric unlock)
    API-->>App: Mobile JWT + Refresh Token
    App->>API: GET /mobile/banners & GET /mobile/mini-apps
    App-->>User: Render Home Carousel + Categorized MiniApp Catalog
    User->>App: Tap MiniApp tile (e.g. Banking / Insurance)
    App->>API: POST /mobile/auth/token-exchange (audience = miniAppId)
    API-->>App: Scoped Launch JWT (approved capabilities)
    App->>MA: Launch WebView / Flutter Package / Native SDK / Deep Link
    User->>MA: Trigger hardware feature (e.g. Camera / Biometrics)
    MA->>App: FSASuperApp.requestCapability(key)
    App-->>User: OS JIT Permission Prompt (if approved) or SDK Contract Error
```

### Key Consumer Guardrails
- **Force Update:** If `app-config` returns `minSupportedVersion > currentVersion`, `force_update_screen.dart` blocks entry until updated.
- **Non-Launchable Apps:** If a MiniApp requires a capability not yet supported by the user's SuperApp version, `launchable: false` disables launch and `/mobile/auth/token-exchange` returns `403`.
- **Offline Mode:** When offline, `offline_banner.dart` appears and cached catalog/banner fallback assets remain visible.

---

## 2. Partner Developer Journey (`PARTNER_ADMIN` / `DEVELOPER`)

1. **Account & Token Setup:**
   - Sign up or accept organization invite → complete Email OTP verification → wait for SuperAdmin approval (`PENDING_APPROVAL` → `ACTIVE`).
   - Go to **Settings → Developer Tokens** (`/settings/tokens`) to generate a scoped Personal Access Token (PAT) for private Dart (`pub-hosted`) / Native SDK registries.
2. **MiniApp Registration (`/miniapps/register`):**
   - **Basic Info:** Enter MiniApp Name, auto-generated MiniApp ID, Organization (auto-filled for tenant users), Logo (`<= 2 MB`), and Description.
   - **Integration Method:** Choose `WEBVIEW`, `FLUTTER_PACKAGE` (Artifact or Git Source), `NATIVE_SDK`, or `DEEP_LINK`, and complete Domain Ownership Verification (DNS TXT, HTML Meta, or `.well-known`) for WebView.
   - **Permissions & Security:** Select required device capabilities (or submit a **Capability Proposal** if unlisted), attach Privacy/Terms URLs, and review summary before clicking **Submit for Review** (or **Save as Draft**).
3. **CI Gate 1 & Remediation:**
   - Automated Jenkins validation (`miniapp-validation`) runs secret/SAST/SCA/capability checks.
   - If `CHANGES_REQUESTED`, read the feedback, then **revert to `DRAFT`** (`PENDING_REVIEW`/`CHANGES_REQUESTED` allow no editing or resubmit). Fix in `DRAFT` and submit again — the single `→ PENDING_REVIEW` transition.
4. **Preview & Testing:**
   - Once in `TESTING` / `READY_TO_PUBLISH`, inspect the live embedded `/preview` (`superapp-sandbox`). Compiled apps also get a Stage 1 test APK (`/api/download-apk`); WebView / Deep Link have no test APK build. Pass Testing moves the version to `READY_TO_PUBLISH`.
5. **Revision lifecycle on a live app:**
   - Editing a live/suspended app stages a `DRAFT` revision (no scan until Submit). The developer can delete the revision only while its row is `DRAFT` and no release build is in flight.
   - If review ends in `CHANGES_REQUESTED`, the version is view-only: **Revert to Draft** keeps the content and feedback events, clears `submittedAt`, cancels the scan; the developer edits in `DRAFT` and submits again.
   - **Rollback request:** Org Admin / maintainer asks for a `PREVIOUS` version (passed scan) with a reason; can cancel while open; Super Admin decides.

---

## 3. FSA SuperAdmin / Reviewer Journey (`SUPER_ADMIN` / `FSA_ADMIN`)

1. **Governance Review (`/miniapps/[id]/review`):**
   - Inspect automated security scan reports (`/miniapps/[id]/security`), domain verification proofs, and requested capabilities.
   - **Approve** (`PENDING_REVIEW` -> `TESTING` for every integration method; compiled apps build a test APK, WebView/Deep Link use sandbox QA).
2. **Capability Proposal Approval (`/capabilities`):**
   - Review new capability proposals; approving triggers `CapabilityCodeGeneratorService` to open a GitLab Merge Request (`capa/add-...`) on `super-app` and notify the SuperApp mobile team.
3. **SuperApp Release Assembly (`/releases`):**
   - Verify ecosystem status (`GET /super-app/ecosystem-status`), trigger **Stage 1 Test Build** (`POST /super-app-builds/test`) or **Stage 2 Release Build**, and compare versions (`GET /super-app/releases/compare`).
4. **Emergency Operations:**
   - **Zero-Binary Rollback:** Execute `POST /miniapps/:id/rollback` (Super Admin, `miniapp:rollback`) to a `PREVIOUS` version with a `PASSED` scan; displaced `ACTIVE` becomes `DEPRECATED`, `appStatus` unchanged.
   - **Suspend:** Execute `POST /miniapps/:id/suspend` (only a `LIVE` app) to drop an offending MiniApp from `/mobile/mini-apps` immediately.
   - **Suspend → fix → publish hidden → rescan → resume:** publish a revision while suspended (app stays `SUSPENDED`, hidden); resume requires a `PASSED` scan of the serving `ACTIVE` version with `passedAt > suspendedAt` (rescan if stale), and compiled apps also need `shippedReleaseVersion` from a shipped Super App release.
   - **Rollback request flow:** Org Admin / maintainer requests a `PREVIOUS` target; Super Admin approves (applies rollback-and-resume on a suspended app) or declines; requester can cancel.
