# MiniApp Actions Allowed (QA Reference)

> * **App Status** (`Draft`, `Live`, `Suspended`, `Archived`) = Is the MiniApp visible to users on phones?
> * **App Version Status** (`Draft`, `Pending review`, `Changes requested`, `Testing`, `Ready to publish` → `Active`, `Previous`, `Deprecated`) = Where is each version in the pipeline?

---

## MiniApp Actions Allowed for Requester (`MA Developer` / `Org Admin`)

### App Status
* **Draft** *(Never released; controlled by Version Status below)*
  * View
  * Edit (Info & Configuration)
  * Submit for Review
  * Delete *(Owner / Org Admin, when version is `Draft` or `Changes requested`)*
* **Live** *(Available to users on phones)*
  * View, Sandbox Preview, Download Test APK
  * Edit Info *(starts new pending version for review; no scan)*
  * Edit Configuration *(starts new pending version for scan, review & test build)*
  * Discard Pending Version
  * Rollback *(to a `Previous` version)*
  * Suspend *(`Org Admin`)*
* **Suspended** *(Hidden from users)*
  * View
  * Edit Info / Configuration *(updates pending version while app stays hidden)*
  * Rollback
  * Resume *(`Org Admin`)*
  * Request Archive *(`Org Admin`)*
* **Archived** *(Retired & read-only)*
  * View

### App Version Status
* **Draft**
  * View
  * Edit (Info & Configuration)
  * Save as Draft / Save & Submit for Scan
  * Submit for Review
  * Delete *(Owner / Org Admin, unreleased apps)*
* **Pending review** *(Security scan status shown on scan badge)*
  * View
  * Edit Info *(saved directly; no re-scan)*
  * Edit Configuration *(re-runs security scan & restarts review)*
  * Discard Version *(only if App Status is `Live`)*
* **Changes requested**
  * View *(including reviewer feedback & checklist)*
  * Edit (Info & Configuration)
  * Resubmit for Review
  * Delete *(Owner / Org Admin, unreleased apps)*
* **Testing** *(Compiled apps only)*
  * View, Sandbox Preview, Download Test APK
  * Edit Info *(saved directly)*
  * Edit Configuration *(resets back to `Pending review` + scan)*
* **Ready to publish**
  * View, Sandbox Preview, Download Test APK
  * Edit Info *(saved directly)*
  * Edit Configuration *(resets back to `Pending review` + scan)*
* **Active / Previous / Deprecated** *(Released versions)*
  * View Version History
  * Rollback *(to a `Previous` version)*

---

## MiniApp Actions Allowed for Reviewer (`Super Admin`)

### App Status
* **Draft** *(Controlled by Version Status below)*
  * View
* **Live**
  * View, Sandbox Preview, Download Test APK
  * Review / Test / Publish pending version
  * Rollback
  * Suspend
  * Archive
* **Suspended**
  * View
  * Rollback
  * Resume *(back to `Live`)*
  * Archive / Decide Archive *(when archive is requested)*
* **Archived**
  * View
  * Restore *(back to `Draft`)*
  * Delete Permanently *(requires typing App ID)*

### App Version Status
* **Draft**
  * View *(+ Edit / Delete if app access)*
* **Pending review**
  * View
  * Approve *(blocked if scan is `Running` or `Failed`; compiled → `Testing`, non-compiled → `Ready to publish`)*
  * Request Changes *(unreleased → `Changes requested`; `Live` pending version → `Draft`)*
  * Archive *(if not deletable)*
* **Changes requested**
  * View *(waits for Requester to edit & resubmit)*
* **Testing** *(Compiled apps only)*
  * View, Sandbox Preview, Download Test APK
  * Pass Testing *(`Testing` → `Ready to publish`)*
  * Retry / Rebuild Test Build
  * Suspend / Archive
* **Ready to publish**
  * View, Sandbox Preview, Download Test APK
  * Activate *(unreleased app → `Live` + version becomes `Active`)*
  * Publish Revision *(`Live` app → new version becomes `Active`, old becomes `Previous`)*
  * Suspend / Archive
* **Active / Previous / Deprecated** *(Released versions)*
  * View Version History
  * Rollback *(to a `Previous` version)*

---

**Notes:**
* **Draft:** Saved as draft by the Requester (`MA Developer`).
* **Request Changes:** Triggered by a Reviewer (`Super Admin`) to send a submitted version back to the Requester with feedback.
* **Approved / Test passed / Rejected** were removed in the simplified flow (`Approve` moves compiled apps to `Testing` and non-compiled apps to `Ready to publish`).
