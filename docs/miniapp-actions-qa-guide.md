# MiniApp Status, Version Status & Allowed Actions (QA Guide)

## 1. App Status vs. Version Status

Each MiniApp tracks **two independent statuses** so live availability for end users and in-progress updates never conflict:

### A. App Status (`DRAFT`, `LIVE`, `SUSPENDED`, `ARCHIVED`)
Answers: **"Can end users access this MiniApp in the SuperApp?"**

* **`DRAFT`**: Never released; not visible to end users.
* **`LIVE`**: An `ACTIVE` version is published and available to end users.
* **`SUSPENDED`**: Temporarily hidden from end users; can be resumed back to `LIVE`.
* **`ARCHIVED`**: Permanently retired and read-only *(can only be restored to `DRAFT` by a Super Admin)*.

### B. Version Status (8 states total)
Answers: **"Where is this specific version (`v1.0.0`, `v1.1.0`, ...) in its lifecycle?"**

* **Working (5 states)** — version is still being prepared, reviewed, or tested:
  * **`DRAFT`**: Saved by the requester; not yet submitted.
  * **`PENDING_REVIEW`**: Submitted for review *(security scan progress `QUEUED` / `RUNNING` / `PASSED` / `FAILED` is shown on the scan badge)*.
  * **`CHANGES_REQUESTED`**: Reviewer requested fixes with feedback; requester can edit and resubmit.
  * **`TESTING`**: Approved for compiled apps (`Flutter Package` / `Native SDK`) and running/ready in the test build *(build progress `QUEUED` / `BUILDING` / `READY` / `FAILED` is shown on the build badge)*.
  * **`READY_TO_PUBLISH`**: Verified and ready to be published to `ACTIVE`.
* **Released (3 states)** — version has already been published:
  * **`ACTIVE`**: Currently live in production for end users.
  * **`PREVIOUS`**: Replaced by a newer `ACTIVE` version; preserved for rollback.
  * **`DEPRECATED`**: Retired historical version.

> **Why both exist:** A `LIVE` app can still have a new version in `PENDING_REVIEW` or `TESTING`. End users keep using the `ACTIVE` version while the new version goes through review and testing.

### C. Simplified `VersionStatus` Pipeline

```text
DRAFT
  │  (Submit)
  ▼
PENDING_REVIEW  ◄───►  CHANGES_REQUESTED  (Reviewer requests fixes; Requester edits & resubmits)
  │  (Approve; blocked if scan FAILED)
  │
  ├──► [Compiled: Flutter / Native SDK]  ──► TESTING  ──(Pass Testing)──► READY_TO_PUBLISH
  │                                          (build status: QUEUED/BUILDING/READY/FAILED)
  │
  └──► [Non-compiled: WebView / Deep Link] ───────────────────────────────► READY_TO_PUBLISH
                                                                                │
                                                                           (Publish)
                                                                                ▼
                                                                             ACTIVE
                                                                                │
                                                                       (Newer version active)
                                                                                ▼
                                                                            PREVIOUS ──► DEPRECATED
```

### D. What Changed (Old vs. New Stages)

| Old Stages | New Stage | Why |
| :--- | :--- | :--- |
| `SUBMITTED` + `IN_REVIEW` | **`PENDING_REVIEW`** | One clear review state; scan progress (`QUEUED` / `RUNNING` / `PASSED` / `FAILED`) lives on the scan badge. |
| `REJECTED` + `CHANGES_REQUESTED` | **`CHANGES_REQUESTED`** | Non-terminal feedback loop without confusing "rejected" terminology. |
| `APPROVED` | *(Removed — goes straight to `TESTING` or `READY_TO_PUBLISH`)* | Removes the extra idle step between clicking **Approve** and **Start Testing**. |
| `TEST_PASSED` | **`READY_TO_PUBLISH`** | Makes the next action (**Publish** / **Activate**) immediately obvious. |

---

## 2. Actions by App Status

* **`Draft`** *(Never released; not visible to end users)*
  * **Requester / Maintainer:** Controlled by the working version's status below. **Delete** is allowed when the working version is in `Draft` or `Changes requested` *(Owner / App Admin)*.
  * **Reviewer (Super Admin):** Controlled by the working version's status below.
* **`Live`** *(Active version is published and visible to end users)*
  * **Requester / Maintainer:**
    * View, Sandbox Preview, Download Test APK
    * Edit Info *(creates/updates a pending version for Super Admin review; no security scan)*
    * Edit Configuration *(creates/updates a pending version for security scan, review & test build)*
    * Discard Pending Version
    * Rollback *(to a `Previous` version)*
    * Suspend *(if App Admin with `miniapp:suspend`)*
  * **Reviewer (Super Admin):**
    * All above + Review/Test/Publish any pending version
    * Suspend
    * Archive
* **`Suspended`** *(Temporarily hidden from end users)*
  * **Requester / Maintainer:**
    * View
    * Resume *(back to `Live`, if App Admin with `miniapp:suspend`)*
    * Edit Info / Configuration *(creates/updates a pending version while app stays hidden)*
    * Rollback
    * Request Archive *(non-Super Admin with `miniapp:suspend`)*
  * **Reviewer (Super Admin):**
    * Resume *(back to `Live`)*
    * Archive / Decide Archive *(when an archive request is pending)*
    * Rollback
* **`Archived`** *(Permanently retired; read-only)*
  * **Requester / Maintainer:**
    * View only *(all edits, rollback, sandbox, and suspend are disabled)*
  * **Reviewer (Super Admin):**
    * View
    * Restore *(back to `Draft`)*
    * Delete Permanently *(requires typing App ID)*

---

## 3. Actions by Version Status

### Working Stages (In Progress)

* **`Draft`** *(Saved as draft by Requester)*
  * **Requester / Maintainer:**
    * View
    * Edit Info & Configuration
    * Save as Draft / Save & Submit for Scan
    * Submit for Review
    * Delete *(Owner / App Admin, for unreleased apps)*
  * **Reviewer (Super Admin):**
    * View *(plus Edit/Delete if they have app access)*
* **`Pending review`** *(Waiting on security scan or Super Admin review — scan badge shows `Queued` / `Running` / `Passed` / `Failed`)*
  * **Requester / Maintainer:**
    * View
    * Edit Info *(saved directly; no re-scan)*
    * Edit Configuration *(re-runs security scan & restarts review)*
    * Discard Version *(only if App Status is `Live` with a pending version)*
  * **Reviewer (Super Admin):**
    * View
    * Approve *(blocked if security scan is `Running` or `Failed`; compiled apps move to `Testing` + start test build, non-compiled apps move straight to `Ready to publish`)*
    * Request Changes *(sets unreleased version to `Changes requested`, or `Live` pending version back to `Draft`)*
    * Archive *(if not deletable)*
* **`Changes requested`** *(Reverted by Reviewer for fixes)*
  * **Requester / Maintainer:**
    * View *(including reviewer feedback & checklist)*
    * Edit Info & Configuration
    * Resubmit for Review
    * Delete *(Owner / App Admin, for unreleased apps)*
  * **Reviewer (Super Admin):**
    * View *(waits for Requester to edit & resubmit)*
* **`Testing`** *(Compiled test build running/ready on devices & sandbox)*
  * **Requester / Maintainer:**
    * View, Sandbox Preview, Download Test APK
    * Edit Info *(saved directly)*
    * Edit Configuration *(resets back to `Pending review` + scan)*
  * **Reviewer (Super Admin):**
    * Pass Testing *(`Testing` → `Ready to publish`)*
    * Retry / Rebuild Test Build
    * Suspend / Archive
* **`Ready to publish`** *(Verified and ready to go live)*
  * **Requester / Maintainer:**
    * View, Sandbox Preview, Download Test APK
    * Edit Info *(saved directly)*
    * Edit Configuration *(resets back to `Pending review` + scan)*
  * **Reviewer (Super Admin):**
    * Activate *(unreleased app → `Live` + version becomes `Active`)* / Publish Revision *(`Live` app → new version becomes `Active`, old becomes `Previous`)*
    * Suspend / Archive

### Released States (After Publishing)

* **`Active`** *(Currently live on phones)*
  * **Requester / Maintainer & Reviewer:**
    * View, Sandbox Preview, Download Test APK
    * Edit Info / Configuration *(starts a new working version without affecting the `Active` version until published)*
    * App-level actions depend on **App Status** (`Live` / `Suspended` / `Archived`)
* **`Previous`** *(Replaced by a newer `Active` version)*
  * **Requester / Maintainer & Reviewer:**
    * View version history
    * Rollback *(restores this version as `Active`)*
* **`Deprecated`** *(Retired historical version)*
  * **Requester / Maintainer & Reviewer:**
    * View version history *(read-only)*

---

> **Note:**
> * **`Draft`**: Saved as draft by the Requester.
> * **`Request Changes`**: Triggered by a Reviewer (Super Admin with approve/reject permission) to send a submitted version back for edits with feedback.
