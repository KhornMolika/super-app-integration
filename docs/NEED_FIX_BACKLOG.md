# Need Fix & UI Redesign Backlog

> **Status:** Tracking list for upcoming fixes (to be combined with QA Tester feedback).
> **Scope:** `superapp_backoffice` & MiniApp lifecycle UX.

---

## 1. Draft Submit & Security Scan Flow

### 1.1 Draft "Submit for Review" Does Not Show Scan Modal
- **Where:**
  - `superapp_backoffice/src/components/miniapp-detail/MiniAppLifecycleBanners.tsx` (line 212)
  - `superapp_backoffice/src/components/miniapp-detail/hooks/useMiniAppLifecycle.ts` (lines 272–303)
- **Current Behavior:** Clicking **Submit for Review** on a Draft calls `handleLifecycleAction('submit')`, which only calls `miniappsApi.triggerAction(id, 'submit')`, shows a toast, and refreshes the app. Unlike `executeSave` in `useMiniAppDetail.ts` (line 959), it never opens `SubmissionModal` (`setModalState`) or enables live scan tracking (`setAwaitingValidation(true)`).
- **Expected Fix:** Pass `setModalState` and `setAwaitingValidation` into `useMiniAppLifecycle` so Draft submission opens `SubmissionModal` and streams live security scan progress.

### 1.2 Redirects to `Versions` Tab Instead of `Security`
- **Where:**
  - `superapp_backoffice/src/components/miniapp-detail/hooks/useMiniAppLifecycle.ts` (lines 280–303)
  - `superapp_backoffice/src/components/miniapp-detail/MiniAppDetailTabs.tsx` (lines 15–22)
- **Current Behavior:** After `submit` or `approve`, `useMiniAppLifecycle` runs:
  ```ts
  if ((action === 'approve' || action === 'submit') && setActiveTab) {
    setActiveTab('versions');
  }
  ```
  Even the `approve` toast says `"Redirecting to Security & Compliance scan..."`, yet it switches to `'versions'`. Note that Security is a dedicated route (`/miniapps/[id]/security`), not a tab in `MiniAppDetailTabs`.
- **Expected Fix:** Navigate to `/miniapps/${id}/security` (`router.push`) after `submit` / `approve` (or upon closing/continuing from `SubmissionModal`).

---

## 2. Tab Switching & Post-Edit Redirect Bugs

### 2.1 `activeTab` Reverts to Stale `searchParams`
- **Where:** `superapp_backoffice/src/app/miniapps/[id]/page.tsx` (lines 79–114)
- **Current Behavior:** `setActiveTab(tab)` updates the URL using `window.history.replaceState` (which does not update Next.js `searchParams`). Meanwhile, the `useEffect` on lines 79–94 includes `activeTab` in its dependency array and compares `getValidTab(searchParams?.get('tab'))` against `activeTab`, reverting `activeTabState` back to the stale URL param (`'overview'` by default).
- **Expected Fix:** Remove `activeTab` from the `searchParams` sync `useEffect` dependency array (sync only when `searchParams` actually changes).

### 2.2 `/edit` and `/environment` Always Reset to `General Info` (`overview`)
- **Where:**
  - `superapp_backoffice/src/app/miniapps/[id]/edit/page.tsx` (lines 218, 238)
  - `superapp_backoffice/src/app/miniapps/[id]/environment/page.tsx` (lines 129, 277, 281)
- **Current Behavior:** Saving or cancelling on `/edit` or `/environment` always calls `router.push(\`/miniapps/${id}\`)` with no tab or `/security` target, dropping the user back onto `General Info` (`overview`).
- **Expected Fix:** After submitting a new version/environment scan in `/environment`, route to `/miniapps/${id}/security` (on continue) or preserve the originating tab on cancel/info-edit.

---

## 3. Diagnostic Classifier Fallback Improvement

### 3.1 Generic "Actionable Resolution" on Unmatched CI Failures
- **Where:** `superapp_backoffice/src/lib/diagnostic-classifier.ts` (lines 164–175)
- **Current Behavior:** Any CI failure that does not match rules 1–8 falls through to:
  - Category: `CI/CD Pipeline Failure`
  - Owner: `Engineering Team`
  - Remedy: `"Inspect the detailed build logs in Jenkins or the Activity Log tab to diagnose the root cause."`
- **Expected Fix:** Add a `PLATFORM_INFRASTRUCTURE` (`Platform Team / DevOps`) rule for CI shell/pipeline script errors (e.g., `Bad substitution`, `script returned exit code 2`, shell syntax/command-not-found errors) with a concrete DevOps remedy.

---

## 4. Draft Validation & Resume Flow (From Registration Review)

- **Draft Resume Experience:** Resuming a saved Draft should open in the registration wizard (or clearly show completed vs. incomplete steps and validation issues) rather than dropping users onto the read-only detail page.
- **Draft Submit Validation:** Submitting a Draft for review must validate that all required fields for the selected integration method are completed before allowing submission.

---

## 5. UI Redesign Backlog (Post-QA Tester Feedback)

The following pages are queued for UI/UX redesign because the current layout and flows are too difficult to understand:
1. **MiniApp Detail Page** (`/miniapps/[id]`)
2. **Edit Info Page** (`/miniapps/[id]/edit`)
3. **Request New Version / Update Environment Page** (`/miniapps/[id]/environment`)

*(To be designed alongside [MINIAPP_REGISTRATION_REDESIGN_SPEC.md](./MINIAPP_REGISTRATION_REDESIGN_SPEC.md) once QA Tester feedback is consolidated.)*

---

## 6. Block App Updates During Review Stage (`SUBMITTED` / `IN_REVIEW`)

- **Where:**
  - `superapp_backoffice/src/components/miniapp-detail/miniappActions.ts` (lines 92–95, 210)
  - `superapp_backoffice/src/app/miniapps/page.tsx` (line 511)
  - `superapp_backoffice/src/lib/miniapp-edit-policy` (and corresponding backend update guard)
- **Current Behavior:** `NOT_EDITABLE` is set to `['ARCHIVED']` (and the listing page only checks `status !== 'ARCHIVED'`), so MiniApps currently in `SUBMITTED` or `IN_REVIEW` still allow **Edit info** and **Edit configuration** while a Super Admin is reviewing them.
- **Expected Fix:** Disallow editing/updating a MiniApp while it is in the review stage (`SUBMITTED` / `IN_REVIEW`) in both the UI (`actions.edit`, listing row actions, `/edit`, `/environment` guards) and backend update policy; developers should wait for review completion or **Request Changes** before making edits.

---

## 7. Access Control & Ownership Boundaries

### 7.1 Listing Page `...` Menu Ignores `myAccess`
- **Where:** `superapp_backoffice/src/app/miniapps/page.tsx` (line 511)
- **Current Behavior:** `canUpdate` only checks global role permission (`can('miniapp:update') && status !== 'ARCHIVED'`) without checking `app.myAccess`, so **Edit info** and **Edit configuration** appear on other developers' apps in the `Organization` tab even when the user only has `VIEW` access.
- **Expected Fix:** Gate `canUpdate` (and other per-app actions) in `miniapps/page.tsx` using `app.myAccess` (`hasAccess(app.myAccess, 'EDIT')`), matching `miniappActions.ts`.

### 7.2 Align 6-Role Authority & Edit Boundaries
- **Where:**
  - `superapp_backend/src/miniapps/access/miniapp-access.policy.ts` (lines 95, 99, 107)
  - `superapp_backoffice/src/components/miniapp-detail/miniappActions.ts` (lines 133, 210)
- **Current Behavior:** `resolveMiniAppAccess` returns `MiniAppAccess.ADMIN` for `SUPER_ADMIN` (all apps), `APP_REVIEWER` (all apps), and `ORG_ADMIN` (all org apps), blurring global visibility, review authority, platform operations, and edit ownership.
- **Expected Policy:**
  - **`SUPER_ADMIN`:** Global platform authority across all orgs (approve, build, test, activate, suspend, archive, ownership transfer, and emergency edit with immutable audit logging + optional audited self-approval check for production).
  - **`PLATFORM_ADMIN`:** Global platform operations (build, test, activate, suspend, archive, policies) without unrestricted cross-org editing unless explicitly granted.
  - **`APP_REVIEWER`:** Global read + review/approve/reject/request-changes only — **never** direct edit access on submitted/other org apps (use **Request Changes**).
  - **`ORG_ADMIN`:** Scoped to own organization's MiniApps, users, and collaborators (no platform-level approve/activate).
  - **`MA_DEVELOPER`:** Scoped to owned or collaborator-assigned (`VIEWER` / `DEVELOPER` / `MAINTAINER`) MiniApps.
  - **`STAFF`:** Read/use authorized internal & public MiniApps only.

### 7.3 Separate Approval (`APP_REVIEWER`) from Build / Test / Activation (`PLATFORM_ADMIN`)
- **Where:**
  - `superapp_backend/src/miniapps/miniapps.controller.ts` (lines 564–581)
  - `superapp_backend/src/miniapps/access/miniapp-access.policy.ts` (line 99)
  - `superapp_backend/src/access-control/seeder.service.ts` (lines 114–158)
  - `superapp_backoffice/src/components/miniapp-detail/miniappActions.ts` (lines 125, 135–136, 156–168)
- **Current Behavior:**
  1. Backend `POST :id/start-testing`, `POST :id/pass-testing`, and `POST :id/activate` all check `@RequirePermissions('miniapp:approve')` — the same permission as `POST :id/approve`, so an `APP_REVIEWER` with `miniapp:approve` is not blocked by the API from triggering builds or activating apps.
  2. `miniapp-access.policy.ts` returns `MiniAppAccess.ADMIN` for `APP_REVIEWER`.
  3. Frontend `miniappActions.ts` gates `canApprove` and `canReject` behind `isSuper` (`SUPER_ADMIN || PLATFORM_ADMIN`), which blocks `APP_REVIEWER` from seeing **Approve** and **Request Changes** buttons in the UI.
- **Expected Fix:**
  1. Introduce/assign dedicated operational permissions (e.g., `miniapp:build`, `miniapp:test`, `miniapp:activate` or `super_app:manage`) for `start-testing`, `pass-testing`, and `activate`, granted to `SUPER_ADMIN` and `PLATFORM_ADMIN` (removing default `miniapp:approve` / `miniapp:reject` from `PLATFORM_ADMIN` if strict separation is desired).
  2. Tighten `APP_REVIEWER` in `miniapp-access.policy.ts` so reviewers get global read/review access without `EDIT`/`OWN` privileges.
  3. Update `miniappActions.ts` so `APP_REVIEWER` sees **Approve** and **Request Changes** (`canApprove` / `canReject`), while **Build (`startTesting`)**, **Pass Testing (`passTesting`)**, and **Activate (`activate`)** remain gated to `PLATFORM_ADMIN` and `SUPER_ADMIN`.
