# 03 — Platform Workflows

This document describes the state machines and business rules behind the platform's core processes: **MiniApp onboarding & version governance**, **CI Gate 1 security validation**, **`pendingRevision` isolation & rollback**, **SuperApp release assembly**, **suspension & archiving**, **capability proposals**, and **notifications**.

---

## 1. MiniApp Onboarding & Version Governance

Every MiniApp separates **catalog presence** (`mini_apps.status` / `AppStatus`) from **version progress** (`mini_app_versions.status` / `VersionStage` + released states). This lets a MiniApp go `LIVE` once while future updates move independently through review and testing.

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SUBMITTED: submit (CI Gate 1)
    SUBMITTED --> IN_REVIEW: scan PASSED
    SUBMITTED --> CHANGES_REQUESTED: scan FAILED
    IN_REVIEW --> APPROVED: Super Admin approves
    IN_REVIEW --> CHANGES_REQUESTED: request changes
    IN_REVIEW --> REJECTED: reject
    CHANGES_REQUESTED --> DRAFT: developer updates
    APPROVED --> TESTING: start testing (Stage 1)
    TESTING --> TEST_PASSED: QA passed
    TESTING --> CHANGES_REQUESTED: defects found
    TEST_PASSED --> ACTIVE: activate / publish
    ACTIVE --> [*]
```

### 1.1 Version stages & released states

| Status | Scope | Meaning |
|---|---|---|
| `DRAFT` | `VersionStage` | Being authored or updated by the developer; editable; not yet in review |
| `SUBMITTED` | `VersionStage` | Submitted for CI Gate 1 automated security validation |
| `IN_REVIEW` | `VersionStage` | Passed automated scans; awaiting Super Admin governance, capability, and legal sign-off |
| `CHANGES_REQUESTED` | `VersionStage` | Returned by automated scan or reviewer with `structuredFeedback`; developer edits and resubmits |
| `REJECTED` | `VersionStage` | Rejected during governance review with reason |
| `APPROVED` | `VersionStage` | Governance sign-off granted; capabilities marked `APPROVED`; package/codegen prepared |
| `TESTING` | `VersionStage` | Included in Stage 1 SuperApp test build (`buildType=debug`) for sandbox & device QA |
| `TEST_PASSED` | `VersionStage` | Passed QA verification; eligible for production activation |
| `ACTIVE` | Released | Live version served to end users (`mini_apps.liveVersionId` points here; `AppStatus = LIVE`) |
| `PREVIOUS` | Released | Prior live version displaced by a newer `ACTIVE` release; kept for instant rollback |
| `DEPRECATED` | Released | End-of-life historical release retained for audit traceability |

### 1.2 Who can decide & decision effects

| Action | Roles / Access | Effect |
|---|---|---|
| **Create / Edit** | Owner, `DEVELOPER` / `MAINTAINER` collaborator, Org Admin, Super Admin | Updates metadata, `integrationConfig`, `homeWidget`, and `MiniAppVersionCapability` rows (`REQUESTED`). |
| **Submit** | Owner, `MAINTAINER`, Org Admin, Super Admin (`MiniAppAccess.MAINTAIN`) | Locks working stage into `SUBMITTED`, records `submittedAt`, and starts a `MiniAppScan`. |
| **Approve** | Super Admin (`MiniAppAccess.ADMIN`, `miniapp:approve`) | Moves `IN_REVIEW` → `APPROVED`, marks version capabilities `APPROVED`, publishes `FLUTTER_PACKAGE` to Nexus `pub-hosted` (if applicable), or runs `NATIVE_SDK` codegen. |
| **Request Changes / Reject** | Super Admin (`miniapp:reject`) | Stores `structuredFeedback` (category, remediation checklist, notes, `targetFiles`), audits decision, and notifies the developer. |
| **Start / Pass Testing** | Super Admin (`miniapp:approve`) | Advances `APPROVED` → `TESTING` → `TEST_PASSED` after Stage 1 test build QA. |
| **Activate** | Super Admin (`miniapp:approve`) | Promotes `TEST_PASSED` → `ACTIVE`, sets `AppStatus = LIVE`, updates `liveVersionId`, and demotes any prior `ACTIVE` row to `PREVIOUS`. |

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
    F -->|PASSED| G[Stage -> IN_REVIEW<br/>Unlock Super Admin review]
    F -->|FAILED| H[Create MiniAppIssues<br/>Stage -> CHANGES_REQUESTED]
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
    STAGE1 -->|"Publish Revision"| NEWLIVE[(New ACTIVE version<br/>Old -> PREVIOUS)]
    STAGE1 -->|"Discard Revision"| LIVE
    NEWLIVE -->|"Rollback"| PREV[(PREVIOUS -> ACTIVE)]
```

### 3.1 Build segregation

- **`buildType=debug`** (`superapp-test-build`): Includes `DRAFT`/`TESTING` apps and applies `pendingRevision` overrides for `LIVE` apps so QA can verify upcoming changes in the sandbox.
- **`buildType=release`** (`superapp-release-build`): Includes **only** `ACTIVE` apps without `pendingRevision` overrides.

### 3.2 Rollback rules

- Calling `POST /miniapps/:id/rollback` with a `targetVersion` and `reason` switches `mini_apps.liveVersionId` back to a `PREVIOUS` `MiniAppVersion` row, marks it `ACTIVE`, and demotes the faulty version—preserving full audit and version history.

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

---

## 5. Suspension, Archiving & Restoration

App availability transitions (`AppStatus`) are recorded as immutable rows in `mini_app_status_events` (`MiniAppStatusEventType`):

```mermaid
stateDiagram-v2
    LIVE --> SUSPENDED: suspend (stores previousAvailability)
    SUSPENDED --> LIVE: resume (restores previousAvailability)
    LIVE --> ARCHIVED: archive (Super Admin only)
    SUSPENDED --> ARCHIVED: archive (Super Admin only)
    ARCHIVED --> DRAFT: restore (Super Admin only)
```

- **Suspend / Resume** (`ADMIN` or `SUPER_ADMIN`, `miniapp:suspend`): Temporarily hides or restores a MiniApp in the mobile catalog (`SUSPENDED` / `RESUMED` events). Suspend can optionally flag `requestArchive: true`.
- **Request / Decline Archive** (`miniapp:suspend`): Logs `ARCHIVE_REQUESTED` or `ARCHIVE_DECLINED` events for Super Admin review.
- **Archive / Restore** (`SUPER_ADMIN` only): `archive` moves the app to read-only `ARCHIVED` (`ARCHIVED` event); `restore` returns it to `DRAFT` (`RESTORED` event) so it can re-enter governance.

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
