# MiniApp Registration Redesign Specification (Method-First Flow)

> **Purpose:** Blueprint for designing and prototyping a new **Method-First MiniApp Registration Wizard** in a standalone sample project before integrating back into `superapp_backoffice`.  
> **Backend Contract Reference:** `superapp_backend/src/miniapps/dto/create-miniapp.dto.ts` & `integration-config.ts`.

---

## 1. Recommended 5-Step Flow (`Integration → Technical Config → App Info → Review`)

```mermaid
flowchart LR
    S1["1. Integration Method"] --> S2["2. Integration Setup<br/>(Extract Metadata)"]
    S2 --> S3["3. Capabilities & Security<br/>(Technical Config)"]
    S3 --> S4["4. App Profile & Legal<br/>(Pre-filled from Step 2)"]
    S4 --> S5["5. Review & Submit"]
    S2 -->|"DEEP_LINK (renumbered 1→4)"| S4
```

| Step | Wizard Title | Main Responsibility |
| :---: | :--- | :--- |
| **1** | **Integration Method** | Pick `WEBVIEW`, `FLUTTER_PACKAGE` (`ARTIFACT` or `GIT`), `NATIVE_SDK`, or `DEEP_LINK`. (Supports org-level policy badges/disabling when `REM-04`/`REM-05` is active.) |
| **2** | **Integration Setup** | Configure domain, upload `.zip`/`.aar`/`.xcframework`, connect Git, or set Deep Link. Inspects artifacts & extracts `packageName`, `version`, and `detectedPermissions`. |
| **3** | **Capabilities & Security** | Review auto-detected permissions, request additional capabilities, and view platform CI Gate 1 security checks. **Skipped & wizard dynamically renumbered (`1–4`) for `DEEP_LINK`.** |
| **4** | **App Profile & Legal** | Business & storefront info (`name`, `appId`, `logo`, `organization`, `targetAudience`, `contacts`, `terms`, `privacy`) — pre-filled from Step 2 where applicable (`packageName` / entry classes stay locked). |
| **5** | **Review & Submit** | Full summary with step jump-back links, uniqueness validation (`check-exists`), **Save as Draft**, or **Submit for Review**. |

---

## 2. Step 2 Details — Per Integration Method

### 2.1 `WEBVIEW` (`integrationConfigWebView`)
- **UI Focus:** Live HTTPS endpoints + Domain Ownership Verification (no binary/Git uploaders).
- **Fields:**
  | Field | Type | Required | Notes / Validation |
  | :--- | :--- | :---: | :--- |
  | `productionUrl` | `string (URL)` | Yes | Must be valid `https://` URL |
  | `stagingUrl` | `string (URL)` | No | Optional staging/UAT URL |
  | `allowedDomains` | `string[]` | Yes | Comma-separated or tag input of allowed origins |
  | `bridgeApiVersion` | `string` | No | e.g. `1.0` |
  | `verificationToken` | `string` | Yes | Generated via `GET /api/mini-apps/generate-token` |
  | `isDomainVerified` | `boolean` | Yes (to submit) | Verified via `POST /api/mini-apps/verify-domain` (DNS TXT `fsa-verify=...`, HTML `<meta>`, or `/.well-known/fsa-superapp-token`) |
  | `domainVerifiedAt` | `ISO string` | Auto | Set on successful verification |

### 2.2 `FLUTTER_PACKAGE` (`integrationConfigFlutter`)
- **Sub-mode (`sourceType`):** `ARTIFACT` *(ZIP/tar.gz upload)* or `GIT` *(Repository clone)*.
- **Mode A — `ARTIFACT` (Recommended):**
  - Upload `.zip` / `.tar.gz` to `POST /api/mini-apps/inspect-artifact` (live preview/autofill) and `POST /api/mini-apps/upload-artifact` (MinIO upload + Dart SDK check `SUPERAPP_DART_SDK_VERSION`).
  - **Auto-filled / Stored Fields:** `packageName`, `versionConstraint`, `packageStoragePath`, `packageUrl`, `archiveChecksum`, plus auto-detected `capabilities[]` (`detectedPermissions`).
  - **Validation:** Must pass Dart SDK compatibility (recommended `>=3.0.0 <4.0.0`) and expose `lib/<packageName>.dart` with `MiniAppEntry`.
- **Mode B — `GIT`:**
  | Field | Type | Required | Notes |
  | :--- | :--- | :---: | :--- |
  | `gitUrl` | `string` | Yes | GitLab / GitHub HTTPS or SSH URL |
  | `gitBranch` | `string` | Yes | Branch or tag (`gitTag`) |
  | `gitPath` | `string` | No | Subdirectory path for monorepos |
  | `isPrivateRepo` | `boolean` | No | Enables auth fields below |
  | `authMethod` | `'none' \| 'deploy_key' \| 'token'` | If private | Prefer `deploy_key` |
  | `deployKey` / `deployKeyTitle` | `string` | If `deploy_key` | SSH private key (encrypted at rest) |
  | `gitAccessToken` | `string` | If `token` | PAT / access token (encrypted at rest) |

### 2.3 `NATIVE_SDK` (`integrationConfigNativeSdk`)
- **UI Focus:** Android `.aar` and/or iOS `.xcframework.zip` uploaders via `POST /api/sdk-artifacts/inspect/*` & `upload/*`.
- **Android Fields:**
  - `androidArtifactFilename`, `androidPackageName`, `androidObjectName` *(entry class, locked after detection)*, `androidMinSdkVersion`, `androidMavenGroupId`, `androidMavenArtifactId`, `androidMavenVersion`, `androidStoragePath` / `androidMinioKey`, `androidChecksum`, `androidDetectedPermissions[]`.
- **iOS Fields:**
  - `iosArtifactFilename`, `iosModuleName`, `iosTypeName` *(entry class, locked after detection)*, `iosVersion`, `iosStoragePath` / `iosMinioKey`, `iosChecksum`, `iosDetectedPermissions[]`.

### 2.4 `DEEP_LINK` (`integrationConfigDeepLink`)
- **UI Focus:** Custom URI scheme + App Store / Play Store fallbacks (hardware capabilities step skipped).
- **Fields:**
  | Field | Type | Required | Notes |
  | :--- | :--- | :---: | :--- |
  | `urlScheme` | `string` | Yes | Custom scheme (e.g. `taxapp://open`); `http`, `https`, `file`, `javascript` prohibited |
  | `packageName` | `string` | No | Android package ID |
  | `bundleId` / `iosBundleId` | `string` | No | iOS bundle ID |
  | `playStoreUrl` | `string (URL)` | Recommended | Google Play fallback URL |
  | `appStoreUrl` | `string (URL)` | Recommended | Apple App Store fallback URL |
  | `webFallbackUrl` / `fallbackUrl` | `string (URL)` | No | Browser fallback if app unavailable |

---

## 3. Step 3 Details — Capabilities & Security *(Dynamically Skipped for `DEEP_LINK`)*

Conceptually separate **Capabilities** (developer-configured & admin-approved) from **Security Checks** (platform-enforced CI Gate 1 gates — developers view required checks/results rather than manually marking scans as passed):

| Capabilities *(What can the MiniApp access?)* | Security Checks *(How safe is the MiniApp?)* |
| :--- | :--- |
| • Auto-checked from `detectedPermissions` (`FLUTTER_PACKAGE` / `NATIVE_SDK`) | • Secret scanning (Gitleaks) |
| • Canonical host capabilities (`capabilities.json`): `get_location`, `scan_qr_code`, `take_photo`, `photo_library`, `biometric_auth`, `nfc`, `secure_storage` | • SAST (Semgrep) & Dart Analyze |
| • Each entry: `{ type, purpose, required?, termsUrl? }` | • Dependency SCA (Trivy) |
| • Unlisted capabilities via `POST /api/capability-proposals` | • DAST / Origin checks (`WEBVIEW`) & Capability Gate |

---

## 4. Step 4 Details — App Profile & Legal

| Group | Fields | Notes / Rules |
| :--- | :--- | :--- |
| **Identity** | `name` *(req, unique)*, `appId` *(req, unique)*, `slug` *(opt)*, `tagline`, `description` / `shortDescription` / `fullDescription`, `currentReleaseVersion` *(default `1.0.0`)* | Pre-filled from Step 2 where available (`packageName` / entry classes stay locked); validate uniqueness via `GET /api/mini-apps/check-exists?appId=...&name=...` |
| **Visuals** | `logo` / `iconUrl`, optional `homeWidget` (`widgetClass`, `viewId`, `url`) | Square `512×512` PNG/JPG/SVG/WebP, max `2 MB`, uploaded to `/api/storage/upload` |
| **Tenancy & Audience** | `organizationId` *(auto-filled for tenant users; dropdown for SuperAdmin)*, `targetAudience` (`PUBLIC`, `ALL_FSA_STAFF`, `ORGANIZATION_ONLY`) | `ORGANIZATION_ONLY` restricts visibility to the owning org |
| **Team & Alerts** | `ownerName`, `ownerEmail`, `supportEmail`, `supportUrl`, `teamName`, `teamTelegramChatId`, `alertTelegramChatId` | Auto-filled from logged-in user where available |
| **Legal** | `termsUrl`, `termsDescription`, `privacyPolicyUrl`, `privacyPolicyDescription` | WebView uses own domain URLs; non-WebView uses org URLs or hosted legal text |

---

## 5. Step 5 Details — Review, Save Draft & Submit

- Display full summary grouped by **Method Config**, **App Profile & Legal**, **Capabilities**, and **Security**, with quick "Edit" links back to each step.
- **Save as Draft:** `POST /api/mini-apps` (status `DRAFT`).
- **Submit for Review:** `POST /api/mini-apps` + `POST /api/mini-apps/:id/submit` (triggers CI Gate 1).
- Prompt confirmation before discarding unsaved changes on **Cancel**.

---

## 6. SuperApp Color Palette & Design System (Green Gold 60-30-10)

Match the official Backoffice theme (`superapp_backoffice/src/app/globals.css` & `10-design-system.md`):

### Brand & Accent Scales
- **Brand Primary (`--color-brand-500`):** `#58761B` (`50: #D4E59C`, `400: #6D8B2C`, `600: #497454`, `700: #396344`, `900: #1A3F22`, `950: #0A1C0E`)
- **Accent Highlight (`--color-accent-500`):** `#D99201` (`50: #FDF3CB`, `400: #E6A71C`, `600: #B47301`, `950: #331E00`)

### 60-30-10 Semantic Tokens
| Role | Token | Light Mode | Dark Mode (`.dark`) |
| :--- | :--- | :---: | :---: |
| **60% Canvas Base** | `--bg-dominant` | `#FAFAFA` | `#090B0A` |
| **30% Surface / Cards** | `--bg-surface` | `#FFFFFF` | `#0F172A` |
| **30% Muted Panels** | `--bg-surface-muted` | `#F8FAFC` | `#1E293B` |
| **30% Borders** | `--border-subtle` | `#E2E8F0` | `#1E293B` |
| **30% Primary Text** | `--text-primary` | `#0F172A` | `#F8FAFC` |
| **30% Secondary Text** | `--text-secondary` | `#475569` | `#CBD5E1` |
| **30% Muted Text** | `--text-muted` | `#94A3B8` | `#64748B` |
| **10% Primary CTA** | `--color-accent-action` | `#58761B` | `#6D8B2C` |
| **10% Warning / Alert** | `--color-accent-highlight` | `#D99201` | `#E6A71C` |

### Typography
- **Sans:** `Google Sans` (`--font-google-sans`), `14px` base, `line-height: 1.5`
- **Mono:** `JetBrains Mono` (`--font-jetbrains-mono`) for `appId`, `packageName`, `urlScheme`, and tokens

---

## 7. Draft Resume, Progress Tracking & Two-Level Validation

### 7.1 Status-Based Navigation Rules
A saved draft is an unfinished registration application, not a completed MiniApp. Separate **Registration Wizard**, **Edit Mode**, and **Detail Page** by lifecycle status:

| Application Status | Where It Opens | Main Action |
| :--- | :--- | :--- |
| Not created | Registration Wizard (`/miniapps/register`) | **Register MiniApp** |
| `DRAFT` | Registration Wizard (`/miniapps/register?draftId=<id>`) | **Continue Registration** |
| `SUBMITTED` / `PENDING_REVIEW` | Detail Page (`/miniapps/[id]`) | **View Submission** |
| `IN_REVIEW` | Detail Page (`/miniapps/[id]`) | **View Review Progress** |
| `REJECTED` / `CHANGES_REQUESTED` | Registration Wizard (`/miniapps/register?draftId=<id>`) | **Fix & Resubmit** |
| `APPROVED` | Detail Page (`/miniapps/[id]`) | **View Details** |
| `ACTIVE` | Detail Page (`/miniapps/[id]`) | **Manage MiniApp** *(Edit Info / Update Environment)* |

- **Registration Wizard:** Creating or completing an application (`DRAFT`, `REJECTED`, `CHANGES_REQUESTED`).
- **Edit Mode:** Modifying an existing post-registration application, subject to lifecycle & permissions.
- **Detail Page:** Viewing submitted info, approval history, security reports, and lifecycle actions.

### 7.2 Registration Progress Tracking (Computed, Not Static)
Compute progress dynamically from actual saved data and validation rules (never trust a static frontend counter):

- **4 Step States:**
  | State | Meaning |
  | :--- | :--- |
  | `NOT_STARTED` | No meaningful information entered |
  | `IN_PROGRESS` | Some information entered, but requirements incomplete |
  | `COMPLETED` | All required fields and step validations passed |
  | `NEEDS_ATTENTION` | Previously entered info now has validation errors or was invalidated *(e.g. changing Integration Method invalidates Step 2 config)* |

- **Field Classification:** Distinguish between **Required** fields (block submission), **Optional** fields (may remain empty), and **Warnings** (advisory, do not block submission).
- **Free Step Navigation + Auto-Jump:** Allow developers to navigate freely between steps (don't block browsing), auto-open the **first incomplete or `NEEDS_ATTENTION` step** on resume, and show step-level error summaries in Step 5 with **"Fix in Step X"** jump links.
- **Important Distinction:** Do not confuse *configuration completed* (Steps 1–4 filled) with *submission requirements satisfied* (strict validation passed) or *security checks passed* (CI Gate 1 completed after submit).

### 7.3 Two-Level Validation (Draft vs. Submission)
| User Action | Validation Level | Expected Result |
| :--- | :--- | :--- |
| **Save Draft** | **Level 1 — Permissive** | Save partial data anytime; validate formats when present; preserve progress & errors |
| **Continue Registration** | Step validation | Highlight missing fields & `NEEDS_ATTENTION` items per step |
| **Submit for Review** | **Level 2 — Strict** | Enforce all required fields, `name`/`appId` uniqueness, domain/artifact checks, capability purposes, and security gates; return `422` structured step/field errors if anything fails |

### 7.4 Recommended Backend APIs & Response Shapes
| Endpoint | Responsibility |
| :--- | :--- |
| `POST /api/mini-apps` | Create a new `DRAFT` |
| `PATCH /api/mini-apps/:id` | Save partial draft changes (Level 1 permissive) |
| `GET /api/mini-apps/:id/registration` | Return saved registration data + server-computed `registrationStep`, `registrationProgress`, and `stepValidation` |
| `POST /api/mini-apps/:id/validate` | Validate registration and return errors grouped by step |
| `POST /api/mini-apps/:id/submit` | Enforce Level 2 strict server-side validation; return `422` `{ statusCode, message, errors: [{ step, field, message }] }` on failure, or advance to `SUBMITTED` / `IN_REVIEW` |
