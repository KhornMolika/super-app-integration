# 03 — Platform Workflows

This document describes the state machines and business rules behind the platform's core processes: **MiniApp onboarding & version governance**, **CI Gate 1 security validation**, **`pendingRevision` isolation & rollback**, **SuperApp release assembly**, **suspension & archiving**, **capability proposals**, and **notifications**.

---

## 1. MiniApp Onboarding & Version Governance

Every MiniApp separates **catalog presence** (`mini_apps.status` / `AppStatus`) from **version progress** (`mini_app_versions.status` / `VersionStatus`). This lets a MiniApp go `LIVE` once while future updates move independently through review and testing.

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PENDING_REVIEW: submit (CI Gate 1) — the only transition into review
    PENDING_REVIEW --> CHANGES_REQUESTED: request changes
    PENDING_REVIEW --> DRAFT: revert to draft (scan FAILED also resets to DRAFT)
    CHANGES_REQUESTED --> DRAFT: revert to draft (view feedback only before)
    PENDING_REVIEW --> TESTING: Approve (all integration methods)
    TESTING --> READY_TO_PUBLISH: Pass Testing (developer/editor)
    READY_TO_PUBLISH --> ACTIVE: activate / publish (Super Admin only)
    ACTIVE --> DEPRECATED: displaced by publish or rollback
    DEPRECATED --> ACTIVE: rollback target? no — rollback target is PREVIOUS only
    ACTIVE --> PREVIOUS: publish newer version
    PREVIOUS --> ACTIVE: rollback (displaced ACTIVE becomes DEPRECATED)
```

### 1.1 Version statuses (`VersionStatus`)

| Status | Scope | Meaning |
|---|---|---|
| `DRAFT` | Working | Being authored or updated by the developer; the **only** editable and submittable stage; not yet in review |
| `PENDING_REVIEW` | Working | Submitted for review; automated security scan (`QUEUED`/`RUNNING`/`PASSED`/`FAILED`) and Super Admin governance run here |
| `CHANGES_REQUESTED` | Working | Returned by automated scan or reviewer with feedback; the requester views the feedback and can only revert to `DRAFT` (no editing, no resubmit in this status) |
| `TESTING` | Working | Approved. Compiled apps (`FLUTTER_PACKAGE`, `NATIVE_SDK`) get a Stage 1 SuperApp test build and test APK; WebView / Deep Link use sandbox preview and manual QA without an APK build |
| `READY_TO_PUBLISH` | Working | Approved and passed testing; eligible for production activation |
| `ACTIVE` | Released | Live version served to end users (`mini_apps.liveVersionId` points here; `AppStatus = LIVE`) |
| `PREVIOUS` | Released | Prior live version displaced by a newer `ACTIVE` release; kept for instant rollback |
| `DEPRECATED` | Released | End-of-life historical release retained for audit traceability |

### 1.2 Who can decide & decision effects

| Action | Roles / Access | Effect |
|---|---|---|
| **Create / Edit** | Owner, `DEVELOPER` / `MAINTAINER` collaborator, Org Admin, Super Admin (`miniapp:update` + `EDIT`) | **Draft only**: `DRAFT` version row, or a live/suspended app with nothing in flight (stages a new `DRAFT` revision). 409 `MINIAPP_VERSION_NOT_EDITABLE` in any other stage; `CHANGES_REQUESTED` must be reverted first. Editing never submits and never starts a scan. Draft apps/versions are view-only for Platform Admin and Super Admin. |
| **Submit** | Owner, `DEVELOPER` / `MAINTAINER` collaborator, Org Admin, Super Admin (`miniapp:update` + `EDIT`) | DRAFT-only (`409` otherwise). Moves the version row to `PENDING_REVIEW`, records `submittedAt`, and starts a `MiniAppScan`. The only transition into review. |
| **Approve** | Platform Admin / Super Admin (`MiniAppAccess.ADMIN`, `miniapp:approve`) | Requires `PENDING_REVIEW` and scan `PASSED`. Marks version capabilities `APPROVED`; every integration method moves to `TESTING` (compiled apps build a test APK there, WebView/Deep Link use sandbox preview). **Never publishes** and never changes `liveVersionId`.
| **Request Changes** | Platform Admin / Super Admin (`miniapp:approve`) | Stores the feedback, sets the version row (unreleased working row or live revision row) to `CHANGES_REQUESTED`, audits the decision, and notifies the developer. The requester must revert to `DRAFT` before editing. |
| **Revert to Draft** | Owner / editor (`miniapp:update` + `EDIT`) | Allowed only in `PENDING_REVIEW` / `CHANGES_REQUESTED` (requester only). Keeps the row and its content, sets `status = DRAFT`, clears `submittedAt`, cancels the scan, and audits `REVERTED_TO_DRAFT`. |
| **Pass Testing** | Owner / editor (`miniapp:update` + `EDIT`) | Requires stage `TESTING` and build not `FAILED`; advances the version to `READY_TO_PUBLISH`. |
| **Approve / Request changes** | Platform Admin / Super Admin | See above; review decisions only. |
| **Rebuild Test Build** | Platform Admin / Super Admin (`miniapp:approve`) | Compiled apps only (`FLUTTER_PACKAGE`, `NATIVE_SDK`) in `TESTING`. |
| **Activate / Publish** | **Super Admin only** (`miniapp:publish`) | Requires `READY_TO_PUBLISH` and scan `PASSED`. Promotes to `ACTIVE`, updates `liveVersionId`, and demotes any prior `ACTIVE` row to `PREVIOUS`. Sets `AppStatus = LIVE` only when the app is unreleased `DRAFT`; publishing a revision of a live app keeps `LIVE`, and of a suspended app keeps `SUSPENDED` (hidden until Resume). |
| **Delete revision** | Owner / maintainer (`miniapp:update` + `MAINTAIN`) | Live or suspended app, revision row `DRAFT`, no build in flight (`DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT`). Transactionally deletes scans/builds/capabilities for that version row, then the row; audits `DELETE_REVISION`. |
| **Delete app** | Owner / admin (`miniapp:update` + `OWN`) | App `DRAFT`, never past `DRAFT` (no live/released row, no submitted version), no running scan/build; `409`/`400` otherwise. |

---

## 2. CI Gate 1: Security Validation Pipeline

Automated validation runs before manual governance review on every submission or rescan.

```mermaid
flowchart TB
    A[Developer submits or rescans] --> B[Create MiniAppScan<br/>scope: APP or REVISION]
    B --> C{Scanner}
    C -->|Local| D[LocalSecurityScannerService]
    C -->|Jenkins| E[miniapp-validation pipeline]
    D --> F[Normalize report & findings]
    E -->|POST /validation/stage + callback<br/>x-callback-token| F
    F -->|PASSED| G[validationStatus -> PASSED<br/>Unlock Super Admin review in PENDING_REVIEW]
    F -->|FAILED| H[Create MiniAppIssues<br/>Reset to DRAFT / CHANGES_REQUESTED]
    F -->|Malware detected| I[executeMalwarePurge<br/>Quarantine & alert admins]
```

### 2.1 Rules & guard-rails

- **Scan scoping:** Unreleased apps run with `scope = APP`; updates to a `LIVE` app run with `scope = REVISION` so a failed revision scan never overwrites the live version's scan result.
- **No bypass on failed scans:** `assertRevisionScanPassed` blocks `approve` and `publish-revision` at the API layer if the latest scan did not pass—even if called directly outside the Backoffice UI.
- **Targeted rescan:** Developers can re-run all checks or `failedOnly` checks, or cancel an in-flight validation run.
- **Callback authentication:** External Jenkins callbacks are protected by `CallbackTokenGuard` (`x-callback-token`).

---

## 3. `pendingRevision` Isolation & Rollback

Once a MiniApp is `LIVE` (`ACTIVE`), production users must remain unaffected while new changes are scanned and tested.

```mermaid
flowchart LR
    LIVE[(LIVE App<br/>ACTIVE version)] -->|"Developer edits"| REV["Working DRAFT row<br/>(pendingRevision)"]
    REV -->|"Submit & Scan"| SCAN["REVISION Scan"]
    SCAN -->|"Approve & Test"| STAGE1["Stage 1 Test Build<br/>(buildType=debug applies override)"]
    STAGE1 -->|"Publish Revision (Super Admin)"| NEWLIVE[(New ACTIVE version<br/>Old -> PREVIOUS)]
    STAGE1 -->|"Delete revision (DRAFT only)"| LIVE
    NEWLIVE -->|"Rollback (PREVIOUS + PASSED scan)"| PREV[(PREVIOUS -> ACTIVE<br/>displaced -> DEPRECATED)]
```

### 3.1 Build segregation

- **`buildType=debug`** (`superapp-test-build`): Includes `DRAFT`/`TESTING` apps and applies `pendingRevision` overrides for `LIVE` apps so QA can verify upcoming changes in the sandbox.
- **`buildType=release`** (`superapp-release-build`): Includes **only** `ACTIVE` apps without `pendingRevision` overrides.

### 3.2 Rollback rules

- **Super Admin only** (`miniapp:rollback`, per-app `ADMIN`). Target is a `PREVIOUS` version row with a `PASSED` scan (`mini_app_scans.passedAt` set and `versionId` populated). The target becomes `ACTIVE`, `liveVersionId` follows, and the displaced `ACTIVE` row becomes `DEPRECATED` (never `PREVIOUS`). `appStatus` is untouched: a live app stays `LIVE`, a suspended app stays `SUSPENDED`.
- **Rollback while suspended** is rollback-and-resume: resume immediately if the target scan already passed after `suspendedAt`, otherwise rescan the target (`RESCAN`) and resume automatically on `PASS` (`RESUMED` event, `rollbackResumePending` replay). Response `{ rollbackApplied, rescanStarted, resumePending }`; an unavailable target artifact returns `ROLLBACK_TARGET_UNSCANNABLE` (offer rollback-only with `rollbackOnly: true`).
- **Rollback request:** ORG_ADMIN / maintainer (`miniapp:update` + `MAINTAIN`) requests a `PREVIOUS` target with a passed scan and a reason (`POST /miniapps/:id/rollback-request`); events `ROLLBACK_REQUESTED`, `ROLLBACK_DECLINED`, `ROLLBACK_CANCELLED`, `ROLLBACK_APPLIED` replay `rollbackRequest` (no JSON column). Requester cancels (`POST /miniapps/:id/rollback-request/cancel`); Super Admin decides (`POST /miniapps/:id/decide-rollback`).

---

## 4. SuperApp Release Assembly Pipeline

The host Flutter SuperApp is assembled on-demand by Super Admins from Backoffice (`/releases` or `/settings`).

```mermaid
sequenceDiagram
  actor Admin as Super Admin
  participant BE as NestJS Backend
  participant JK as Jenkins CI/CD
  participant NX as Sonatype Nexus 3

  Admin->>BE: Trigger Test Build / Web Preview / Release Build
  BE->>JK: Dispatch Jenkins job (with next SuperApp version)
  JK->>BE: GET /api/release-assembly/build-miniapps?buildType=...
  JK->>BE: GET /api/release-assembly/native-sdk-manifest?buildType=...
  JK->>BE: GET /api/release-assembly/build-git-credentials?buildType=...
  JK->>JK: tool/sync_miniapps.dart -> pubspec.yaml & mini_app_registry.generated.dart
  JK->>JK: Compile APK / AAB / Web bundle
  JK->>NX: Upload artifacts (apk-test-builds / apk-releases / superapp-artifacts)
  JK->>BE: POST /api/release-assembly/build-stage-update
  JK->>BE: POST /api/release-assembly/build-callback
  BE->>Admin: Update MiniAppBuild + Telegram / Email notifications
```

### 4.1 Build modes

| Mode | Trigger | MiniApp Set | Published Artifacts |
|---|---|---|---|
| **Test Build** | `POST /super-app-builds/test` | `miniAppSet: 'test'` (`LIVE` + `pendingRevision`, `TESTING`, building) | `app-test` `.apk` + `native_sdks.json` → Nexus `apk-test-builds` |
| **Web Preview** | `POST /super-app-builds/web` | Sandbox web preview | Triggers `superapp-sandbox-build` |
| **Release Build** | `POST /release-assembly/verify` / `compile-apk` | `ACTIVE` versions only | Signed `.apk` + `.aab` + `native_sdks.json` → `apk-releases`; `superapp-web.tar.gz` → `superapp-artifacts` |
| **Store Publish** | `POST /release-assembly/store-publish` | Current Live official release only | Store `.aab` / `.ipa` built with separate `storeVersionName` + monotonic `storeBuildNumber` → Google Play / App Store / TestFlight; recorded in `superapp_store_releases` |

### 4.2 Store publishing versioning

Internal release/test versions (`v1.0.0` → `v2.0.0` in `superapp_capabilities.superAppVersion`) never dictate store versions. Store submissions carry their own marketing version (`storeVersionName`, first publish defaults to `1.0.0`) and a per-platform monotonic build number (`storeBuildNumber`, first submission build `1`; Play `versionCode` / Apple `CFBundleVersion`). The pipeline passes them to Flutter as `--build-name` / `--build-number`, and a verified internal release such as `v2.0.0` can be published to stores as `1.0.0 (1)`.

---

## 5. Suspension, Archiving & Restoration

App availability transitions (`AppStatus`) are recorded as immutable rows in `mini_app_status_events` (`MiniAppStatusEventType`):

```mermaid
stateDiagram-v2
    LIVE --> SUSPENDED: suspend (requires appStatus = LIVE; records SUSPENDED event)
    SUSPENDED --> LIVE: resume (needs serving scan passedAt > suspendedAt; compiled also shippedReleaseVersion)
    LIVE --> ARCHIVED: archive (Platform Admin or Super Admin)
    SUSPENDED --> ARCHIVED: archive (Platform Admin or Super Admin)
    ARCHIVED --> DRAFT: restore (Super Admin only)
```

- **Suspend / Resume** (`PLATFORM_ADMIN` or `SUPER_ADMIN`, `miniapp:suspend`, per-app `ADMIN`): Suspend only a `LIVE` app; only the `SUSPENDED` status event marks it hidden, and `suspendedAt` is that event's timestamp (no stored column; legacy `suspension.previousAvailability` is read for old rows only, never for a decision). Resume always targets `LIVE` and serves the current `ACTIVE` version unchanged. Resume gate: latest `PASSED` scan of that `ACTIVE` row with `passedAt > suspendedAt`, plus `shippedReleaseVersion` on the `ACTIVE` row for compiled apps (`RESUME_BLOCKED_SCAN_STALE`, `RESUME_BLOCKED_NOT_SHIPPED`). Suspend does not offer an archive request: Platform Admin and Super Admin use Archive directly.
- **Request / Decline Archive** (`miniapp:suspend`; decline is Super Admin only): Logs `ARCHIVE_REQUESTED` or `ARCHIVE_DECLINED` events for Super Admin review.
- **Archive / Restore:** `archive` (Platform Admin or Super Admin) moves a LIVE or SUSPENDED app to read-only `ARCHIVED` (`ARCHIVED` event; drafts are deleted instead); `restore` (Super Admin only) returns it to `DRAFT` (`RESTORED` event) and opens a new version for review.
- **Release shipping:** when an official Super App release succeeds, `mini_app_versions.shippedReleaseVersion` is written on the `ACTIVE` row of every compiled app in the release, including `SUSPENDED` apps (which stay `SUSPENDED` until Resume).
- **Scan legacy data:** `mini_app_scans.versionId` is written on every new scan (indexed `(miniAppId, versionId, createdAt)`) and `passedAt` only on `PASSED`; resume/rollback gates fail closed when `versionId` is NULL.

---

## 6. Capability Proposal & Host Upgrade

When a MiniApp needs a device/platform capability not yet supported by the SuperApp host:

1. **Propose:** Developer submits `POST /capability-proposals` (`capabilityKey`, `capabilityName`, `description`, `miniAppId`, `targetSuperAppVersion`).
2. **Review & Codegen:** On approval, `CapabilityCodeGeneratorService` generates the host bridge changes and opens a GitLab Merge Request (or creates a GitLab issue with remaining manual steps, tracked in `metadata.codeChange`).
3. **Host Registration:** Once the SuperApp build succeeds, `SuperAppCapability` records the supported capability keys per `superAppVersion` and `platform` (`android`/`ios`), unblocking MiniApps that declare that capability.

---

## 7. Notifications

Platform events notify developers, reviewers, and Super Admins across three channels:

1. **In-app notifications (`notifications` table):** Surfaces submission, review decisions, scan results, build callbacks, and capability proposal updates in Backoffice.
2. **Email (`MailService`):** Sends HTML notifications for governance decisions, OTPs, email verification, and release build outcomes.
3. **Telegram (`TelegramService`):** Delivers real-time alerts to linked identities (`identities.telegramChatId`) and per-MiniApp alert chats (`mini_apps.alertTelegramChatId`), paced by `PipelinePacerService` during CI/CD stages.
