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
  - Edit _(stages a new `Draft` revision; no scan until Submit)_
  - Delete revision _(only when the revision row is `Draft` and no build is in flight)_
  - Request rollback _(to a `Previous` version that has a passed scan)_
  - Cancel rollback request _(own open request)_
  - Version History (if more than 1 version)
- **Suspended** _(Hidden from users)_
  - View, Edit _(stages a new `Draft` revision while hidden)_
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
- **Testing** _(Compiled apps only)_
  - View
  - Sandbox Preview
  - Download Test APK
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
  - Platform Admin: view only (lacks `miniapp:update`); cannot edit or delete drafts
  - Super Admin: View, Edit, Delete app _(only while `Draft` and no version ever passed `Draft`; no running scan/build)_
- **Live**
  - View, Sandbox Preview, Request Archive
  - Suspend _(Platform Admin or Super Admin)_
  - Archive _(Super Admin only)_
- **Suspended**
  - View
  - Resume _(back to `Live`; needs serving scan `passedAt > suspendedAt`; compiled apps also need `shippedReleaseVersion`) — Platform Admin or Super Admin_
  - Request Archive, Decide Archive _(Super Admin)_
  - Rollback _(Super Admin only; allowed while suspended and keeps `SUSPENDED`; rollback-and-resume rescans a stale target and resumes on `PASS`)_
  - Decide rollback request _(Super Admin only)_
- **Archived**
  - View; Super Admin: Restore to `Draft`, Delete permanently _(App ID typed to confirm)_

### App Version Status

- **Draft**
  - View, Edit, Delete revision _(live/suspended app's draft revision; no release build in flight)_
- **Pending review**
  - View
  - Approve _(blocked unless scan `PASSED`; compiled → `Testing`, non-compiled → `Ready to publish`; **never publishes**; audits `selfApproved: true`)_
  - Request Changes _(sets the version to `Changes requested`; the requester reverts to `Draft` to edit)_
- **Changes requested**
  - View _(feedback + checklist; requester must revert to `Draft` to edit — no edit or resubmit in this status)_
- **Testing** _(Compiled apps only)_
  - View, Sandbox Preview, Download Test APK
  - Rebuild Test Build _(Platform Admin or Super Admin; `Pass Testing` is a developer/editor action)_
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

