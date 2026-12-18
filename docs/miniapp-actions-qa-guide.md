# MiniApp Actions Allowed (QA Reference)

> - **App Status** (`Draft`, `Live`, `Suspended`, `Archived`) = Is the MiniApp visible to users on phones?
> - **App Version Status** (`Draft`, `Pending review`, `Changes requested`, `Testing`, `Ready to publish` → `Active`, `Previous`, `Deprecated`) = Where is each version in the pipeline?

---

## MiniApp Actions Allowed for Requester (`MA Developer` / `Org Admin`)

### App Status

- **Draft** _(Never released; controlled by Version Status below)_
  - View
  - Edit
  - Delete app _(Owner / Org Admin; only while the app is `Draft` and no version ever passed `Draft`)_
- **Live** _(Available to users on phones)_
  - View, Sandbox Preview
  - Request new version _(stages a new `Draft` revision; no scan until Submit)_
  - Delete revision _(only when the revision row is `Draft` and no build is in flight)_
  - Request rollback _(to a `Previous` version that has a passed scan)_
  - Cancel rollback request _(own open request)_
  - Version History (if more than 1 version)
- **Suspended** _(Hidden from users)_
  - View, Request new version _(stages a new `Draft` revision while hidden)_
  - Request rollback, Cancel rollback request
  - _(Resume is a platform reviewer action)_

### App Version Status

- **Draft**
  - View
  - Edit
  - Delete
- **Pending review** _(Security scan status shown on scan badge)_
  - View
  - Revert to Draft
- **Changes requested**
  - View _(including reviewer feedback & checklist)_
  - Revert to Draft
- **Testing** _(All integration methods; a test APK exists only for compiled apps)_
  - View
  - Sandbox Preview
  - Download Test APK _(compiled apps only: Flutter Package / Native SDK)_
  - Pass Testing
- **Ready to publish** (lated version will be built into new SuperApp version)
  - View, Sandbox Preview
- **Active / Previous / Deprecated** _(Released versions)_
  - View
  - Sandbox Preview

---

## MiniApp Actions Allowed for Platform Reviewer (`Platform Admin` / `Super Admin`)

### App Status

- **Draft** _(Controlled by Version Status below)_
  - Platform Admin / Super Admin: View only _(draft apps are edited and deleted only by the app owner or organization admin)_
- **Live**
  - View, Sandbox Preview, Suspend, Archive _(Platform Admin or Super Admin)_
- **Suspended**
  - View
  - Resume _(back to `Live`; needs serving scan `passedAt > suspendedAt`; compiled apps also need `shippedReleaseVersion`) — Platform Admin or Super Admin_
  - Archive _(Platform Admin or Super Admin)_
  - Rollback _(Super Admin only; allowed while suspended and keeps `SUSPENDED`; rollback-and-resume rescans a stale target and resumes on `PASS`)_
  - Decide rollback request _(Super Admin only)_
- **Archived**
  - View; Super Admin: Restore to `Draft`, Delete permanently _(App ID typed to confirm)_

### App Version Status

- **Draft**
  - Platform Admin / Super Admin: View only _(draft versions/revisions are edited and deleted only by the app owner or organization admin)_
- **Pending review**
  - View
  - Approve _(blocked unless scan `PASSED`; every integration method moves to `Testing`; **never publishes**; audits `selfApproved: true`)_
  - Request Changes _(sets the version to `Changes requested`; the requester reverts to `Draft` to edit)_
- **Changes requested**
  - View _(feedback + checklist; requester must revert to `Draft` to edit — no edit or resubmit in this status)_
- **Testing** _(All integration methods; Test APK is compiled-only)_
  - View, Sandbox Preview
  - Download Test APK _(Flutter Package / Native SDK only)_
  - Rebuild Test Build _(compiled apps only; Platform Admin or Super Admin; `Pass Testing` is a developer/editor action)_
- **Ready to publish**
  - View, Sandbox Preview
  - Activate _(Super Admin only; unreleased app → `Live` + version becomes `Active`)_
  - Publish Revision _(Super Admin only; live app → new version becomes `Active`, old becomes `Previous`; suspended app stays `Suspended`)_
- **Active / Previous / Deprecated** _(Released versions)_
  - View, Sandbox Preview
  - Rollback _(Super Admin only, target `Previous` + `PASSED` scan; displaced `Active` becomes `Deprecated`)_

---

**Notes:**

- **Draft:** Saved by the Requester (`MA Developer` / `Org Admin`). Editing and submit exist only in `Draft`; every save stays `Draft`.
- **Request Changes:** Sent by `miniapp:approve` (approve covers both approve and request-changes). `CHANGES_REQUESTED` is view feedback + **Revert to Draft** only.
- **Delete revision** replaces "Discard"; it is only allowed when the revision row itself is `Draft` (error `DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT` while a build is running). `APP_REVIEWER` and `miniapp:reject` are removed; `PLATFORM_ADMIN` never gets `miniapp:publish`/`miniapp:rollback`.
- **Buttons and actions are driven by `GET /miniapps/:id/allowed-actions`** — the UI never re-derives them or reads legacy status shims.
- **Draft ownership:** `PLATFORM_ADMIN` and `SUPER_ADMIN` are view-only on `DRAFT` apps and `DRAFT` versions/revisions. Only the app owner / `ORG_ADMIN` requester edits or deletes them. `PLATFORM_ADMIN` has no `miniapp:update`.

---

## Workflow Gates (all integration methods)

`Submit for review` -> automated security scan `PASSED` -> reviewer **Approve** -> `TESTING` -> **Pass testing** -> `READY_TO_PUBLISH` -> **Activate / Publish revision**

| Gate | Who | What it proves |
|:--|:--|:--|
| Security scan `PASSED` | Automated | Version passed automated security/compliance checks |
| Approve | Platform Admin / Super Admin | Version is accepted for controlled testing |
| Testing | Requester / QA | Sandbox or compiled test APK is manually verified |
| Pass testing | Requester / editor | QA completed successfully |
| Activate / Publish revision | Super Admin | Version goes to production |

- **Approve comes before Testing.** Do not build or distribute a test APK for an unreviewed version.
- **Approve requires `PENDING_REVIEW` and a passed scan for that version row.** While the scan is `RUNNING`, `FAILED`, missing `passedAt`, or not linked to the version row, Approve stays unavailable and the UI shows the reason.
- **Pass testing is not approval.** It confirms the already-approved version worked during Testing.
- **All four integration methods enter `TESTING`.** Compiled apps build a test APK; WebView / Deep Link use sandbox preview and manual QA only.
- **Revert to draft** is a requester action only in `PENDING_REVIEW` and `CHANGES_REQUESTED`. It is not offered in Testing or Ready to publish.

## Testing Actions by Integration Method

| Action | WebView / Deep Link | Flutter Package / Native SDK |
|:--|:--|:--|
| View | Yes | Yes |
| Sandbox preview | Yes | Yes |
| Download test APK | No | Yes |
| Rebuild test build | No | Platform Admin / Super Admin only |
| Pass testing | Requester / editor | Requester / editor |
| Revert to draft | No | No |

**Not run or shown for WebView / Deep Link:** Jenkins test APK build, Rebuild test build, Download test APK.

## Draft Save and Automatic Security Scan

- **Save draft:** no security scan is created or started. The version row stays `DRAFT`.
- Draft Security summary shows **Not scanned yet** and the note: "Saving a draft does not start a scan. The security scan starts automatically when you submit the version for review."
- **Submit for review:** automatically creates the version-linked scan record and starts Jenkins validation, or the local scanner fallback. The register wizard and the detail page use the same submit path.
- Draft saves do not write a `PENDING_REVIEW` version-history record. `mini_app_versions` and `mini_app_scans` are the source of truth.
- If the scan is `RUNNING` or `FAILED`, Approve is unavailable with `reasons.approve`: the detail header explains why, and the MiniApps table dropdown shows Approve disabled with the same reason for Platform Admin / Super Admin. Open the Security / remediation view to resolve it.

