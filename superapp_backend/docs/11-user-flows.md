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
   - If `CHANGES_REQUESTED`, open `/miniapps/[id]/remediation`, resolve all checklist items, and resubmit.
4. **Preview & Testing:**
   - Once in `TESTING` / `READY_TO_PUBLISH`, inspect the live embedded `/preview` (`superapp-sandbox`) or download the Stage 1 test APK (`/api/download-apk`) before production release.

---

## 3. FSA SuperAdmin / Reviewer Journey (`SUPER_ADMIN` / `FSA_ADMIN`)

1. **Governance Review (`/miniapps/[id]/review`):**
   - Inspect automated security scan reports (`/miniapps/[id]/security`), domain verification proofs, and requested capabilities.
   - **Approve** (`PENDING_REVIEW → TESTING` for compiled apps or `READY_TO_PUBLISH` for non-compiled apps), or **Request Changes** (with structured feedback checklist).
2. **Capability Proposal Approval (`/capabilities`):**
   - Review new capability proposals; approving triggers `CapabilityCodeGeneratorService` to open a GitLab Merge Request (`capa/add-...`) on `super-app` and notify the SuperApp mobile team.
3. **SuperApp Release Assembly (`/releases`):**
   - Verify ecosystem status (`GET /super-app/ecosystem-status`), trigger **Stage 1 Test Build** (`POST /super-app-builds/test`) or **Stage 2 Release Build**, and compare versions (`GET /super-app/releases/compare`).
4. **Emergency Operations:**
   - **Zero-Binary Rollback:** Execute `POST /miniapps/:id/rollback` from Version History to revert to `PREVIOUS` and revoke unapproved capabilities immediately without an app store release.
   - **Suspend:** Execute `POST /miniapps/:id/suspend` to drop an offending MiniApp from `/mobile/mini-apps` immediately.
