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
     * `CHANGES_REQUESTED` — Reviewer requested fixes with structured feedback; requester can edit and resubmit.
     * `TESTING` — Approved for compiled apps (`FLUTTER_PACKAGE` / `NATIVE_SDK`) and running/ready in test build *(build progress is tracked on `mini_app_builds`: `QUEUED`, `BUILDING`, `SUCCESS`, `FAILED`)*.
     * `READY_TO_PUBLISH` — Approved & verified; ready to publish to `ACTIVE` (and set `AppStatus` to `LIVE` if unreleased).
   * **Released (`isReleasedVersion`)**:
     * `ACTIVE` — Currently live in production.
     * `PREVIOUS` — Displaced by a newer `ACTIVE` version; available for rollback.
     * `DEPRECATED` — Retired historical version.

---

## 2. Simplified Version Lifecycle Flow

```text
DRAFT
  │  (Submit)
  ▼
PENDING_REVIEW  ◄────►  CHANGES_REQUESTED
  │  (Approve; blocked if scan FAILED)
  │
  ├──► [Compiled: FLUTTER_PACKAGE / NATIVE_SDK] ──► TESTING ──(Pass Testing)──► READY_TO_PUBLISH
  │
  └──► [Non-compiled: WEBVIEW / DEEP_LINK] ───────────────────────────────────► READY_TO_PUBLISH
                                                                                      │
                                                                                 (Publish / Activate)
                                                                                      ▼
                                                                                   ACTIVE
                                                                                      │
                                                                             (Superseded by newer version)
                                                                                      ▼
                                                                                  PREVIOUS ──► DEPRECATED
```

### Removed / Merged States
| Previous State(s) | Target State | Rationale |
| :--- | :--- | :--- |
| `SUBMITTED` + `IN_REVIEW` | `PENDING_REVIEW` | One review state; scan progress is already shown by `validationStatus` (`QUEUED`/`RUNNING`/`PASSED`/`FAILED`). |
| `REJECTED` + `CHANGES_REQUESTED` | `CHANGES_REQUESTED` | Single non-terminal feedback loop; avoids misleading "rejected" state when edits/resubmission are allowed. |
| `APPROVED` (idle post-approval state) | `TESTING` *(compiled)* / `READY_TO_PUBLISH` *(non-compiled)* | Eliminates the redundant two-click gap between **Approve** and **Start Testing**. |
| `TEST_PASSED` | `READY_TO_PUBLISH` | Makes the next action (**Publish** / **Activate**) immediately clear. |

---

## 3. Allowed Actions Matrix

### By `AppStatus`
* **`DRAFT`**: Controlled by working version's `VersionStatus`. `Delete` allowed in `DRAFT` / `CHANGES_REQUESTED` (Owner / App Admin).
* **`LIVE`**: `View`, `Sandbox`, `Download Test APK`, `Edit Info` / `Edit Configuration` (creates/updates working version), `Discard Pending Version`, `Rollback`, `Suspend` (`miniapp:suspend` + App Admin), `Archive` (Super Admin).
* **`SUSPENDED`**: `View`, `Resume`, `Edit Info` / `Edit Configuration` (creates/updates working version while hidden), `Rollback`, `Request Archive` (non-Super Admin), `Archive` / `Decide Archive` (Super Admin).
* **`ARCHIVED`**: `View` (read-only); Super Admin can `Restore` (to `DRAFT`) or `Delete Permanently`.

### By `VersionStatus`
| VersionStatus | Requester / Maintainer Actions | Reviewer (Super Admin) Actions |
| :--- | :--- | :--- |
| **`DRAFT`** | View, Edit Info, Edit Config, Save as Draft, Submit for Review, Delete *(unreleased)* | View *(+ Edit/Delete if app access)* |
| **`PENDING_REVIEW`** | View, Edit Info *(direct)*, Edit Config *(re-scans)*, Discard Version *(if `LIVE`)* | View, Approve *(blocked if scan `FAILED`; compiled → `TESTING` + starts test build, non-compiled → `READY_TO_PUBLISH`)*, Request Changes *(→ `CHANGES_REQUESTED`)* |
| **`CHANGES_REQUESTED`** | View feedback, Edit Info, Edit Config, Resubmit, Delete *(unreleased)* | View |
| **`TESTING`** | View, Sandbox Preview, Download Test APK, Edit Info *(direct)*, Edit Config *(resets to `PENDING_REVIEW`)* | Pass Testing *(→ `READY_TO_PUBLISH`)*, Retry / Rebuild Test Build, Suspend / Archive |
| **`READY_TO_PUBLISH`** | View, Sandbox Preview, Download Test APK, Edit Info *(direct)*, Edit Config *(resets to `PENDING_REVIEW`)* | Publish / Activate *(→ `ACTIVE`, app becomes `LIVE`)*, Suspend / Archive |
| **`ACTIVE`** | View, Sandbox, Download Test APK, Edit *(starts new working version)* | Same + Suspend / Archive / Rollback |
| **`PREVIOUS`** | View history, Rollback *(restores as `ACTIVE`)* | View history, Rollback |
| **`DEPRECATED`** | View history *(read-only)* | View history *(read-only)* |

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
