# MiniApp Workspace Redesign Specification (Detail, Edit & Request New Version)

> **Purpose:** Redesign `/miniapps/[id]`, `/miniapps/[id]/edit`, and `/miniapps/[id]/environment` into one unified, role-aware **MiniApp Workspace** that clearly separates viewing, metadata editing, and versioned releases.  
> **Companion Spec:** [MINIAPP_REGISTRATION_REDESIGN_SPEC.md](./MINIAPP_REGISTRATION_REDESIGN_SPEC.md) · **Backlog:** [NEED_FIX_BACKLOG.md](./NEED_FIX_BACKLOG.md)

---

## 1. Core UX Principles
Every screen must immediately answer three questions:
1. **What is the current state of this MiniApp?** *(Separated into Lifecycle, Availability, Security Scan, and Latest Build.)*
2. **What can I do based on my role and permissions?** *(Six-role RBAC + `myAccess`.)*
3. **Am I editing store metadata directly, or submitting a new release version for review?**

### Status-Based Entry Routing
- `DRAFT` / `CHANGES_REQUESTED` / `REJECTED` → Opens in **Registration Wizard** (`/miniapps/register?draftId=<id>`), not Detail or Edit.
- `SUBMITTED` / `IN_REVIEW` / `APPROVED` / `TESTING` / `ACTIVE` / `SUSPENDED` → Opens in **MiniApp Workspace** (`/miniapps/[id]`).

---

## 2. Shared Workspace Shell & 4 Status Dimensions

### Shared Header (`MiniAppHeader`)
Displays App Icon, Name, `appId`, Organization (`FTC`, `IRC`, etc.), Integration Method badge *(locked)*, Current Version, and role-aware primary actions (**Edit Information**, **Request New Version**, **Sandbox Preview**, **More Actions**).

### Separated Status Strip (4 Independent Dimensions)
Never mix lifecycle, availability, scan, and build into one ambiguous badge:

| Dimension | Values |
| :--- | :--- |
| **Lifecycle** | `DRAFT`, `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED`, `APPROVED`, `REJECTED` |
| **Availability** | `NOT_RELEASED`, `TESTING`, `PRODUCTION`, `SUSPENDED`, `ARCHIVED` |
| **Security Scan** | `NOT_STARTED`, `RUNNING`, `PASSED`, `FAILED` |
| **Latest Build** | `NOT_STARTED`, `BUILDING`, `SUCCESS`, `FAILED` |

---

## 3. Unified 6-Tab Navigation (`/miniapps/[id]`)
Replaces the current 7 tabs + separate `/security` & `/review` full-screen jumps with one predictable tab bar:

| Tab | Responsibility |
| :--- | :--- |
| **Overview** | Read-only dashboard: identity, owner, 4 status dimensions, current version summary, integration & capabilities summary, recent activity & reviewer feedback. **No giant editable form.** |
| **Versions** | Version history, active vs. staged revision, side-by-side version diff, and rollback controls (`SUPER_ADMIN` / `PLATFORM_ADMIN`). |
| **Configuration** | Read-only view of integration config (URLs, package/Git, Native SDK coordinates, Deep Link scheme), target audience, and `Admin tools` *(visible only to `SUPER_ADMIN` / `PLATFORM_ADMIN`)*. |
| **Security** | Automated CI Gate 1 scan results, 7 security engines, findings/remediation, SBOM (CycloneDX), and Jenkins build logs/artifacts. |
| **Review** | Reviewer decisions, structured change-request checklists, diff approval deck, and approval history. |
| **Activity** | Chronological submission, scan, build, approval, and audit log timeline. |

---

## 4. Three Distinct Page Modes

### 4.1 MiniApp Detail (`Overview` Tab — Read-Only)
- Strictly read-only summary with clear CTAs: **Edit Information** and **Request New Version** (shown only when permitted by role & lifecycle state).

### 4.2 Edit Information (`/miniapps/[id]/edit` — Direct Metadata Form)
- **Purpose:** Update store/listing metadata that does **not** alter the executable release or security posture.
- **Layout:** Simple settings form with **Save Changes** and **Cancel** — **remove** the `1 Your changes → 2 Saved` stepper.
- **Sections:**
  1. **App Listing:** Icon, Name, Tagline, Description
  2. **Support & Team:** Support Email, Team Telegram Chat ID
  3. **Legal & Compliance:** Terms of Service, Privacy Policy
  4. **Identity (Read-Only):** `appId`, URL slug, Organization *(change via Transfer Ownership)*, Integration Method *(locked)*
- **Save Behavior:** Saves directly with audit logging; does **not** reset approvals, test builds, or trigger a security scan.

### 4.3 Request New Version (`/miniapps/[id]/versions/new` — Replaces `Edit Configuration`)
- **Purpose:** Submit a new revision (`v1.2.0 → v1.3.0`) while keeping the active production release untouched until approved & activated.
- **3-Step Guided Flow:**
  1. **Step 1 — Version & Integration Update:**
     - Current version (read-only) + Target version (`1.3.0`) + Release Notes / Changelog.
     - Integration-specific fields **only** for the app's locked method (do **not** show all 4 method cards as switchable).
     - Hide internal `Admin tools` (`Test resolution`, `Sync container`) from `ORG_ADMIN` and `MA_DEVELOPER`.
  2. **Step 2 — Capabilities & Audience:**
     - Highlight capability changes (`Unchanged`, `New request`, `Removed`) with justifications + Target Audience.
  3. **Step 3 — Review Diff & Submit:**
     - Side-by-side summary comparing active version vs. proposed version, **Save Draft Revision**, or **Submit for Review** (triggers CI Gate 1 scan).
- **Review Rules:**
  - Block edits while a submission/revision is in `SUBMITTED` / `IN_REVIEW` (must wait for verdict or `Request Changes`).
  - Keep every submitted version's release notes, package/URL refs, permissions, and review history immutable.

---

## 5. Six-Role Visibility Matrix

| Role | Workspace Detail | Edit Information | Request New Version | Review / Approve | Build / Activate / Admin Tools |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `SUPER_ADMIN` | All apps | All apps *(audited)* | All apps | Yes | Yes |
| `PLATFORM_ADMIN` | All apps | No by default | No by default | No | Yes |
| `APP_REVIEWER` | All apps | No | No | Yes | No |
| `ORG_ADMIN` | Own org | Own org | Own org | No | No *(Suspend own org)* |
| `MA_DEVELOPER` | Assigned apps | Assigned apps | Assigned apps | No | No *(Sandbox only)* |
| `STAFF` | Authorized apps | No | No | No | No |

---

## 6. Target Component Structure & Rollout Order

```text
src/app/miniapps/[id]/
├── page.tsx                 # Unified Workspace (Overview, Versions, Config, Security, Review, Activity)
├── edit/page.tsx            # Simplified Edit Information form
└── versions/new/page.tsx    # 3-step Request New Version wizard (replaces /environment)

src/components/miniapps/
├── MiniAppHeader.tsx
├── MiniAppStatusStrip.tsx   # 4 independent status dimensions
├── MiniAppTabs.tsx
├── MiniAppOverview.tsx
├── MiniAppVersionHistory.tsx
├── MiniAppVersionDiff.tsx
├── MiniAppConfiguration.tsx
├── MiniAppSecurityBuilds.tsx
├── MiniAppReviewPanel.tsx
├── MiniAppActivity.tsx
└── VersionSubmissionWizard.tsx
```

### Recommended Rollout Order
1. Unify `MiniAppHeader`, `MiniAppStatusStrip`, and 6-tab navigation.
2. Convert Detail (`Overview`) to a clean read-only dashboard.
3. Simplify `/edit` (remove fake stepper, metadata-only).
4. Build the 3-step `Request New Version` wizard (locking integration method, hiding admin tools).
5. Enforce 6-role visibility & `myAccess` rules consistently across UI and backend.
