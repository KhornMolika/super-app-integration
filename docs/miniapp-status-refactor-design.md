# MiniApp Status & Version Lifecycle — Target Design & Refactor Plan

## 1. Purpose & Core Principle

Simplify the MiniApp status model into **two orthogonal concepts** (plus transient CI/scan status on `mini_app_builds` / `mini_app_scans`):

1. **`AppStatus`** (`mini_apps.status`) — *"Can end users open this MiniApp in the SuperApp?"*
   * `DRAFT` — Never released; not visible to end users.
   * `LIVE` — Active version is published and visible to end users.
   * `SUSPENDED` — Temporarily hidden from end users; can be resumed.
   * `ARCHIVED` — Retired and read-only (can only be restored to `DRAFT` by a Super Admin).

2. **`VersionStatus`** (`mini_app_versions.status`) — *"Where is this specific version in its lifecycle?"*
   Unified single enum (replacing separate `VersionStage` vs `RELEASED_VERSION_STATUSES` terminology):
   * **Working (`isWorkingVersion`)**:
     * `DRAFT` — Saved by requester; not yet submitted.
     * `PENDING_REVIEW` — Submitted and awaiting security scan / Super Admin review *(scan progress is tracked on `mini_app_scans`: `QUEUED`, `RUNNING`, `PASSED`, `FAILED`)*.
     * `CHANGES_REQUESTED` — Reviewer requested fixes with structured feedback; the requester can only view the feedback and revert to `DRAFT`. No editing, no resubmit in this status.
     * `TESTING` — Approved for compiled apps (`FLUTTER_PACKAGE` / `NATIVE_SDK`) and running/ready in test build *(build progress is tracked on `mini_app_builds`: `QUEUED`, `BUILDING`, `SUCCESS`, `FAILED`)*.
     * `READY_TO_PUBLISH` — Approved & verified; ready to publish to `ACTIVE` (and set `AppStatus` to `LIVE` if unreleased).
   * **Released (`isReleasedVersion`)**:
     * `ACTIVE` — Currently live in production.
     * `PREVIOUS` — Displaced by a newer `ACTIVE` version; available for rollback.
     * `DEPRECATED` — Retired historical version.

---

## 2. Simplified Version Lifecycle Flow

```text
DRAFT ──(Submit)──► PENDING_REVIEW ──(Request changes)──► CHANGES_REQUESTED
  ▲                        │                                      │
  │                        │ (Approve)                            │
  │                        ▼                                      │
  │      [Compiled] TESTING ──(Pass Testing)──► READY_TO_PUBLISH  │
  │      [Non-compiled] ─────────────────────► READY_TO_PUBLISH   │
  │                                                               │
  └──────────────(Revert to draft: only path back, audited)───────┘

READY_TO_PUBLISH ──(Publish / Activate)──► ACTIVE ──(Superseded)──► PREVIOUS ──► DEPRECATED
```

### Removed / Merged States
| Previous State(s) | Target State | Rationale |
| :--- | :--- | :--- |
| `SUBMITTED` + `IN_REVIEW` | `PENDING_REVIEW` | One review state; scan progress is already shown by `validationStatus` (`QUEUED`/`RUNNING`/`PASSED`/`FAILED`). |
| `REJECTED` + `CHANGES_REQUESTED` | `CHANGES_REQUESTED` | Single non-terminal feedback state. The only forward path is revert to `DRAFT`, then edit and submit again — editing the artifact a reviewer already saw would invalidate the review and its scan. |
| `APPROVED` (idle post-approval state) | `TESTING` *(compiled)* / `READY_TO_PUBLISH` *(non-compiled)* | Eliminates the redundant two-click gap between **Approve** and **Start Testing**. |
| `TEST_PASSED` | `READY_TO_PUBLISH` | Makes the next action (**Publish** / **Activate**) immediately clear. |

---

## 3. Allowed Actions Matrix

### By `AppStatus`
* **`DRAFT`**: Controlled by the working version's `VersionStatus`. Delete app only while the app is `DRAFT` and no version ever passed `DRAFT`.
* **`LIVE`**: `View`, `Sandbox`, `Download Test APK`, `Edit` (creates a new `DRAFT` revision), `Delete Revision` (revision row `DRAFT` only), `Request Rollback` (a `PREVIOUS` version with a passed scan), `Suspend` (`miniapp:suspend` + App Admin), `Archive` (Super Admin).
* **`SUSPENDED`**: `View`, `Resume`, `Edit` (creates a new `DRAFT` revision while hidden), `Request Rollback`, `Request Archive`, `Archive` / `Decide Archive` (Super Admin).
* **`ARCHIVED`**: `View` (read-only); Super Admin can `Restore` (to `DRAFT`) or `Delete Permanently`.

### By `VersionStatus`
**Editing and submit exist only in `DRAFT`.** Revert to draft is the single audited path from any later working stage back
to `DRAFT`; `CHANGES_REQUESTED` is view-feedback + revert only.

`GET /miniapps/:id/allowed-actions` is the single source of truth for what a UI may show; gates read `appStatus` and the
version stage only, never `lifecycleStatus`/`availabilityStatus`.

| VersionStatus | Requester / Maintainer Actions | Approve / Request changes (`miniapp:approve`, ADMIN) | Production switch (`SUPER_ADMIN` only) |
| :--- | :--- | :--- | :--- |
| **`DRAFT`** | View, Edit, Submit for Review, Delete app *(unreleased, no running job)*, Delete revision *(live/suspended app's draft revision, no build in flight)* | View | View |
| **`PENDING_REVIEW`** | View, Revert to Draft | Approve *(scan `PASSED`; compiled → `TESTING`, non-compiled → `READY_TO_PUBLISH`; never publishes)*, Request Changes *(→ `CHANGES_REQUESTED`)* | View |
| **`CHANGES_REQUESTED`** | View feedback, Revert to Draft | View | View |
| **`TESTING`** | View, Sandbox, Test APK, Pass Testing, Revert to Draft | Rebuild Test Build | View |
| **`READY_TO_PUBLISH`** | View, Sandbox, Revert to Draft | View | Publish / Activate *(→ `ACTIVE`; makes an unreleased app `LIVE`, keeps a suspended app `SUSPENDED`)* |
| **`ACTIVE`** | View, Sandbox, Edit *(stages a new `DRAFT` revision)* | View | Suspend / Archive / Rollback |
| **`PREVIOUS`** | View, Request Rollback | View | Rollback *(displaced `ACTIVE` becomes `DEPRECATED`)* |
| **`DEPRECATED`** | View | View | Force only |

### Roles and permissions (summary)
* `SUPER_ADMIN` — all permissions, including `miniapp:publish` and `miniapp:rollback` (production switch), archive/restore/purge.
* `PLATFORM_ADMIN` — review (`miniapp:approve`: approve + request changes), suspend/resume/request-archive (`miniapp:suspend`); resolves to per-app `ADMIN`; view-only on drafts (no `miniapp:update`). Cannot publish, activate or roll back.
* `ORG_ADMIN` / `MA_DEVELOPER` — own-app lifecycle (`miniapp:create/read/update/submit/delete`); ORG_ADMIN is org-wide.
* `STAFF` — read only. `APP_REVIEWER` is removed (folded into `PLATFORM_ADMIN`); `miniapp:reject` is deleted.
* Four-eyes approval is removed: approve records `selfApproved: true` in the audit; independence is enforced at the production switch.

### Suspend, publish, resume, rollback
* **Suspend** requires `appStatus = LIVE`; only live apps can be suspended.
* **Publish while suspended** is allowed: version rows switch, `appStatus` stays `SUSPENDED` (hidden) until Resume.
* **Resume** always serves the current `ACTIVE` version and requires a `PASSED` scan of that version with `passedAt > suspendedAt` (`suspendedAt` is the `SUSPENDED` event timestamp); compiled apps additionally need `shippedReleaseVersion` on the ACTIVE row. Errors: `RESUME_BLOCKED_SCAN_STALE`, `RESUME_BLOCKED_NOT_SHIPPED`.
* **Rollback** targets only `PREVIOUS` versions with a `PASSED` scan; allowed while suspended and keeps `SUSPENDED`. Displaced `ACTIVE` becomes `DEPRECATED` (never `PREVIOUS`). While suspended it is rollback-and-resume: resume immediately if the target already passed after `suspendedAt`, else rescan the target and resume on `PASS` (`{ rollbackApplied, rescanStarted, resumePending }`); an unavailable target artifact returns `ROLLBACK_TARGET_UNSCANNABLE`.
* **Rollback request**: ORG_ADMIN / maintainer requests a target; a Super Admin approves or declines; the requester can cancel. Event-sourced (`ROLLBACK_REQUESTED`, `ROLLBACK_DECLINED`, `ROLLBACK_CANCELLED`, `ROLLBACK_APPLIED`, `ROLLBACK_RESUME_PENDING`).
* Other error codes: `MINIAPP_VERSION_NOT_EDITABLE` (409 edit/submit outside DRAFT), `MINIAPP_UNAVAILABLE_SUSPENDED` (mobile), `DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT` (legacy alias `DISCARD_BLOCKED_RELEASE_IN_FLIGHT`).

---

## 4. Migration & Backfill Mapping

When migrating existing `mini_app_versions.status` rows:
* `SUBMITTED`, `IN_REVIEW` → `PENDING_REVIEW`
* `REJECTED` → `CHANGES_REQUESTED`
* `APPROVED` → `TESTING` *(if compiled method)* or `READY_TO_PUBLISH` *(if non-compiled)*
* `TEST_PASSED` → `READY_TO_PUBLISH`
* `ACTIVE`, `PREVIOUS`, `DEPRECATED`, `DRAFT`, `CHANGES_REQUESTED`, `TESTING` → unchanged

Legacy compatibility helpers (`stageOfLifecycle`, `lifecycleOf`) accept both legacy values and new `VersionStatus` values during transition so existing clients and payloads remain safe.

---

## 5. Implementation Plan

1. **Backend Core Status & Migration**
   * Update [app-status.ts](file:///d:/Projects/fintect/superapp/superapp-poc/superapp_backend/src/miniapps/status/app-status.ts) and [miniapp-version.entity.ts](file:///d:/Projects/fintect/superapp/superapp-poc/superapp_backend/src/miniapps/entities/miniapp-version.entity.ts) to define unified `VersionStatus` (keeping `VersionStage` alias if needed internally during rollout).
   * Add TypeORM migration to backfill `mini_app_versions.status` (`SUBMITTED`/`IN_REVIEW` → `PENDING_REVIEW`, `REJECTED` → `CHANGES_REQUESTED`, `APPROVED` → `TESTING`/`READY_TO_PUBLISH`, `TEST_PASSED` → `READY_TO_PUBLISH`) and update `status-sql.ts`.
2. **Backend Lifecycle & Consumers**
   * Update `miniapp-lifecycle.helper.ts`, `miniapp-mutation.helper.ts`, `miniapp-versions.service.ts`, `scan-finalizer.service.ts`, `build-inclusion.ts`, `release-assembly-verification.service.ts`, `mobile-auth.service.ts`, and notification helpers.
   * Key behavioral change in `approve()`:
     * Compiled methods (`FLUTTER_PACKAGE`, `NATIVE_SDK`) transition directly to `TESTING` (and trigger the test build if not already running/passed), or `READY_TO_PUBLISH` for `infoOnly` / non-compiled apps (`WEBVIEW`, `DEEP_LINK`).
3. **Backoffice UI & Policy**
   * Update `miniappActions.ts`, `miniapp-edit-policy.ts`, `MiniAppStatusBadges.tsx`, `MiniAppLifecycleBanners.tsx`, `LifecycleFlow.tsx`, `VersionHistoryTab.tsx`, `miniapps/page.tsx`, `releases/page.tsx`, dashboard analytics/tables, and `miniapp.types.ts`.
4. **Docs & Verification**
   * Sync [miniapp-actions-qa-guide.md](file:///d:/Projects/fintect/superapp/superapp-poc/docs/miniapp-actions-qa-guide.md).
   * Update & run backend Jest tests and backoffice Vitest/TypeScript/ESLint checks, plus `graphify update .`.
