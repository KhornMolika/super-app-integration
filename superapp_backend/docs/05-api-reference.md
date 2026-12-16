# 05 — API Reference

> Comprehensive index of NestJS REST API controllers in `superapp_backend/src/`.  
> Most controllers are mounted both with and without the `/api` prefix (e.g., `/miniapps` and `/api/miniapps`).  
> Import [superapp-api.postman_collection.json](./postman/superapp-api.postman_collection.json) for interactive testing.

---

## 1. Conventions (Envelope, Errors & Pagination)

### 1.1 Response Envelope (`TransformInterceptor`)
- **Standard success:** `{ success: true, statusCode, message, data, meta?, path, timestamp }`
- **Auth token responses:** Responses containing `access_token` or `refresh_token` preserve root token fields alongside `success`, `statusCode`, `path`, and `timestamp`.
- **Bypassed endpoints (`@BypassTransform()`):** Endpoints such as `GET /api/auth/jwks` and binary/stream downloads (`StreamableFile` / `Buffer`) return raw responses without the envelope.

### 1.2 Error Format (`AllExceptionsFilter`)
```json
{
  "success": false,
  "statusCode": 400,
  "error": "Bad Request",
  "message": "...",
  "code": "BAD_REQUEST",
  "path": "/api/...",
  "timestamp": "2026-12-01T10:00:00.000Z"
}
```
- Upstream failures (Jenkins, Nexus, MinIO, GitLab) map to `503` (`SERVICE_CONNECTION_REFUSED`, `HOST_NOT_FOUND`) or `504` (`GATEWAY_TIMEOUT`).

### 1.3 Pagination (`PaginationQueryDto`)
- Offset-based tables accept `page` (default `1`, min `1`), `limit` (default `20`, max `100`), `search` (max `100` chars), and `SortOrder` (`ASC` / `DESC`).

---

## 2. Auth, Users & Access Control

| Prefix | Controller | Guard / Auth | Key Endpoints |
|---|---|---|---|
| `/api/auth` | `AuthController` | Public (login/register/OTP/JWKS) + `JwtAuthGuard` | `POST login`, `POST register`, `POST refresh`, `POST logout`, `GET jwks`, `POST change-password`, `POST request-otp`, `POST verify-otp`, `POST reset-password`, `GET/POST/DELETE access-tokens` (aliases: `personal-access-tokens`, `developer-tokens`) |
| `/api/users` | `UsersController` | `JwtAuthGuard` + `RbacGuard` | `GET/PUT me`, `POST/DELETE me/avatar`, `GET/POST/PUT/DELETE :id`, `POST :id/approve`, `POST :id/verify-email` |
| `/api/roles` | `RolesController` | `JwtAuthGuard` + `RbacGuard` | `GET/POST/PUT/DELETE /`, `GET permissions` |
| `/api/organizations` | `OrganizationsController` | `JwtAuthGuard` + `RbacGuard` | `GET/POST/PUT/DELETE /` (hierarchical FSA departments & partner orgs) |

---

## 3. MiniApps, Capabilities & SDKs

| Prefix | Controller | Guard / Auth | Key Endpoints |
|---|---|---|---|
| `/api/miniapps` *(also `/api/mini-apps`)* | `MiniappsController` | `JwtAuthGuard` + `RbacGuard` + `MiniAppAccess` | CRUD (`GET/POST /`, `GET/PATCH/DELETE :id`), actions (`GET :id/allowed-actions`), draft lifecycle (`POST :id/submit`, `revert-to-draft`, `rescan`, `cancel-validation`, `revision/delete`), review (`POST :id/approve`, `request-changes`, `start-testing`, `rebuild`), production switch (`POST :id/publish-revision`, `activate`, `rollback`, `decide-rollback`; Super Admin only), rollback requests (`POST :id/rollback-request`, `rollback-request/cancel`), availability (`POST :id/suspend`, `resume`, `request-archive`, `archive`, `decline-archive`, `restore`), artifacts & collaborators (`POST :id/publish-package`, `codegen`, `notify-developer`, `GET/POST/DELETE :id/collaborators`) |
| `/api/capabilities` *(also `/api/permissions`)* | `CapabilitiesController` | `JwtAuthGuard` + `RbacGuard` | Capability catalog CRUD (`capability_definitions`) |
| `/api/capability-proposals` *(also `/api/permission-proposals`)* | `CapabilityProposalsController` | `JwtAuthGuard` + `RbacGuard` | `GET /`, `POST /` (submit proposal), review/approve/reject & codegen status |
| `/api/sdk-artifacts` | `SdkArtifactsController` | `JwtAuthGuard` + `RbacGuard` | `POST inspect/ios`, `POST inspect/android`, `POST :miniAppId/upload/ios`, `POST :miniAppId/upload/android`, `GET :miniAppId/status` |
| `/api/pub` | `PubRegistryProxyController` | PAT / Callback token | Proxied Dart `pub-hosted` registry endpoints for `flutter pub get` |
| `/api/sdk` | `SdkRegistryProxyController` | PAT / Callback token | Proxied Native SDK registry endpoints (`maven-sdk-hosted`, `cocoapods-specs`) |

---

## 4. CI/CD, Validation & Release Assembly

| Prefix | Controller | Guard / Auth | Key Endpoints |
|---|---|---|---|
| `/api/release-assembly` | `ReleaseAssemblyVerificationController`, `NativeSdkManifestController` | `JwtAuthGuard` + `RbacGuard` (admin triggers) / `CallbackTokenGuard` (Jenkins) | `POST verify`, `POST stage`, `POST compile-apk` (`LocalBuildsGuard`), `GET build-miniapps`, `GET native-sdk-manifest`, `GET build-git-credentials`, `POST build-stage-update`, `POST build-callback` |
| `/api/super-app` | `SuperAppController` | `JwtAuthGuard` + `RbacGuard` | `GET info`, `GET ecosystem-status`, `GET next-version`, `GET releases/history`, `GET releases/compare`, `GET capabilities` |
| `/api/super-app-builds` | `SuperAppBuildsController` | `JwtAuthGuard` + `RbacGuard` | `POST test` (triggers `superapp-test-build`), `POST web` (triggers `superapp-sandbox-build`) |
| `/api/integrations/validation` | `ValidationCallbackController` | `CallbackTokenGuard` | `POST stage` (incremental scan progress), validation completion callback |
| `/api/integrations/validation/scan-source` | `ScanSourceController` | `CallbackTokenGuard` | Serves scoped source/artifact tickets for Jenkins `miniapp-validation` |
| `/api/integrations/flutter/pubspec` | `PubspecInjectorController` | `JwtAuthGuard` / `CallbackTokenGuard` | `pubspec.yaml` inspection and dependency injection helpers |
| `/api/integrations/git` | `GitIntegrationController` | `JwtAuthGuard` + `RbacGuard` | Git repository validation, branch/tag/commit lookups |
| `/api/integrations/nexus` | `NexusIntegrationController` | `JwtAuthGuard` + `RbacGuard` | Nexus 3 repository inspection and artifact status |

---

## 5. Mobile, Web & Distribution

| Prefix | Controller | Guard / Auth | Key Endpoints |
|---|---|---|---|
| `/api/mobile` | `MobileController` | Public auth routes + Mobile JWT | `POST auth/register`, `auth/verify-email`, `auth/login`, `auth/refresh`, `auth/logout`, `auth/token-exchange`, `auth/preview-session`, `auth/preview-exchange`, `GET/PATCH me`, `POST me/password`, `me/delete`, `POST/GET/DELETE me/avatar`, `GET app-config`, `regulators`, `banners`, `mini-apps`, `GET auth/sso/providers`, `POST auth/sso/callback` |
| `/api/superapp-web` | `SuperAppWebController` | Public / Admin refresh | `GET -/info`, `POST -/refresh`, serves `superapp-web` static bundle |
| `/api/download-apk` | `ApkDownloadController` | Authenticated / Signed | Proxies `.apk` downloads from Nexus (`apk-test-builds` / `apk-releases`) |

---

## 6. Operations, Storage & Notifications

| Prefix | Controller | Guard / Auth | Key Endpoints |
|---|---|---|---|
| `/api/settings` | `SettingsController` | `JwtAuthGuard` + `RbacGuard` | `GET/PUT pipeline-timing`, `GET/PUT artifact-retention`, `POST artifact-retention/run`, `GET/PUT :key` |
| `/api/storage` | `StorageController`, `PublicAssetProxyController` | `JwtAuthGuard` / Public proxy | `GET asset`, `GET presign`, `POST upload`, `POST upload-base64`, `/mini-app-assets/*` |
| `/api/banners` | `BannersController` | `JwtAuthGuard` + `RbacGuard` | Home carousel banner CRUD (`superapp_banners`) |
| `/api/announcements` | `AnnouncementsController` | `JwtAuthGuard` + `RbacGuard` | Platform-wide announcement broadcasts |
| `/api/notifications` | `NotificationsController` | `JwtAuthGuard` | List, mark-read, unread counts for Backoffice users |
| `/api/telegram`, `/api/mail` | `TelegramController`, `MailController` | `JwtAuthGuard` + `RbacGuard` | Telegram bot linking/test & email channel test endpoints |
| `/api/audit-logs` | `AuditController` | `JwtAuthGuard` + `RbacGuard` | Immutable governance & admin audit log queries |
| `/api/health` | `HealthController` | Public | Liveness & readiness health check |

---

## 7. Complete Route Handler Inventory (261 Routes Across 32 Controllers)

### RolesController (6 routes)
- **Source:** `superapp_backend/src/access-control/roles.controller.ts`
- **Mount Prefixes:** `/roles`, `/api/roles`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/roles` | `findAll()` |
| `GET` | `/roles/permissions` | `findAllPermissions()` |
| `GET` | `/roles/:id` | `findOne()` |
| `POST` | `/roles` | `create()` |
| `PUT` | `/roles/:id` | `update()` |
| `DELETE` | `/roles/:id` | `remove()` |

### UsersController (15 routes)
- **Source:** `superapp_backend/src/access-control/users.controller.ts`
- **Mount Prefixes:** `/users`, `/api/users`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/users/me` | `getProfile()` |
| `PUT` | `/users/me` | `updateProfile()` |
| `POST` | `/users/me/avatar` | `uploadMyAvatar()` |
| `DELETE` | `/users/me/avatar` | `deleteMyAvatar()` |
| `GET` | `/users` | `findAll()` |
| `GET` | `/users/availability` | `availability()` |
| `GET` | `/users/stats` | `getStats()` |
| `GET` | `/users/:id` | `findOne()` |
| `POST` | `/users` | `create()` |
| `PUT` | `/users/:id` | `update()` |
| `POST` | `/users/:id/approve` | `approve()` |
| `POST` | `/users/:id/verify-email` | `verifyEmail()` |
| `DELETE` | `/users/:id` | `remove()` |
| `POST` | `/users/:id/avatar` | `uploadUserAvatar()` |
| `DELETE` | `/users/:id/avatar` | `deleteUserAvatar()` |

### AppController (1 route)
- **Source:** `superapp_backend/src/app.controller.ts`
- **Mount Prefixes:** `/`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/` | `getInfo()` |

### AuditController (2 routes)
- **Source:** `superapp_backend/src/audit/audit.controller.ts`
- **Mount Prefixes:** `/audit-logs`, `/api/audit-logs`, `/audit_log:read`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/audit-logs` | `findAll()` |
| `GET` | `/audit-logs/:id` | `findOne()` |

### AuthController (14 routes)
- **Source:** `superapp_backend/src/auth/auth.controller.ts`
- **Mount Prefixes:** `/auth`, `/api/auth`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `POST` | `/auth/login` | `login()` |
| `POST` | `/auth/register` | `register()` |
| `POST` | `/auth/refresh` | `refresh()` |
| `POST` | `/auth/logout` | `logout()` |
| `GET` | `/auth/jwks` | `getJwks()` |
| `GET` | `/auth/sso/providers` | `listAccessTokens()` |
| `GET` | `/auth/access-tokens` | `listAccessTokens()` |
| `POST` | `/auth/access-tokens` | `createAccessToken()` |
| `POST` | `/auth/access-tokens/:id/rotate` | `rotateAccessToken()` |
| `DELETE` | `/auth/access-tokens/:id` | `revokeAccessToken()` |
| `POST` | `/auth/change-password` | `changePassword()` |
| `POST` | `/auth/request-otp` | `requestOtp()` |
| `POST` | `/auth/verify-otp` | `verifyOtp()` |
| `POST` | `/auth/reset-password` | `resetPassword()` |

### BannersController (8 routes)
- **Source:** `superapp_backend/src/banners/banners.controller.ts`
- **Mount Prefixes:** `/banners`, `/api/banners`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/banners/active` | `getActiveBanners()` |
| `GET` | `/banners` | `findAll()` |
| `GET` | `/banners/:id` | `findOne()` |
| `POST` | `/banners` | `create()` |
| `PUT` | `/banners/:id` | `update()` |
| `PATCH` | `/banners/:id` | `update()` |
| `DELETE` | `/banners/:id` | `remove()` |
| `PATCH` | `/banners/reorder` | `reorder()` |

### CapabilitiesController (10 routes)
- **Source:** `superapp_backend/src/capabilities/capabilities.controller.ts`
- **Mount Prefixes:** `/capabilities`, `/permissions`, `/api/capabilities`, `/api/permissions`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/capabilities` | `findAll()` |
| `POST` | `/capabilities` | `create()` |
| `GET` | `/capabilities/capabilities` | `getCapabilities()` |
| `GET` | `/capabilities/bridge-manifest` | `getBridgeManifest()` |
| `POST` | `/capabilities/sync-gitlab` | `syncGitLab()` |
| `POST` | `/capabilities/sync` | `syncWebhook()` |
| `GET` | `/capabilities/allowed-keys` | `getAllowedKeys()` |
| `GET` | `/capabilities/:id` | `findOne()` |
| `PATCH` | `/capabilities/:id/toggle-allow` | `toggleAllow()` |
| `PATCH` | `/capabilities/:id` | `update()` |

### CapabilityProposalsController (8 routes)
- **Source:** `superapp_backend/src/capability-proposals/capability-proposals.controller.ts`
- **Mount Prefixes:** `/capability-proposals`, `/permission-proposals`, `/api/capability-proposals`, `/api/permission-proposals`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/capability-proposals` | `getProposals()` |
| `POST` | `/capability-proposals` | `createProposal()` |
| `GET` | `/capability-proposals/suggest-key` | `suggestKey()` |
| `GET` | `/capability-proposals/target-branches` | `targetBranches()` |
| `GET` | `/capability-proposals/:id/preview` | `previewProposalCode()` |
| `GET` | `/capability-proposals/:id/progress` | `getProgress()` |
| `POST` | `/capability-proposals/:id/review` | `reviewProposal()` |
| `POST` | `/capability-proposals/:id/retry-code-change` | `retryCodeChange()` |

### HealthController (2 routes)
- **Source:** `superapp_backend/src/health/health.controller.ts`
- **Mount Prefixes:** `/health`, `/api/health`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/health` | `check()` |
| `GET` | `/health/liveness` | `liveness()` |

### PubspecInjectorController (10 routes)
- **Source:** `superapp_backend/src/integrations/flutter/pubspec-injector.controller.ts`
- **Mount Prefixes:** `/pubspec`, `/api/pubspec`, `/integrations/pubspec`, `/api/integrations/pubspec`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/pubspec/status` | `getStatus()` |
| `GET` | `/pubspec/package-constraints` | `getPackageConstraints()` |
| `POST` | `/pubspec/precheck-conflicts` | `precheckConflicts()` |
| `POST` | `/pubspec/validate` | `validate()` |
| `POST` | `/pubspec/sync` | `syncApprovedMiniApps()` |
| `POST` | `/pubspec/inject` | `injectDependency()` |
| `POST` | `/pubspec/remove` | `removeDependency()` |
| `POST` | `/pubspec/restore-backup` | `restoreBackup()` |
| `GET` | `/pubspec/sandbox-build/status` | `getSandboxBuildStatus()` |
| `POST` | `/pubspec/sandbox-build/trigger` | `triggerSandboxBuild()` |

### GitIntegrationController (13 routes)
- **Source:** `superapp_backend/src/integrations/git/git-integration.controller.ts`
- **Mount Prefixes:** `/integrations/git`, `/api/integrations/git`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `POST` | `/integrations/git/detect` | `detect()` |
| `POST` | `/integrations/git/repository` | `getRepository()` |
| `POST` | `/integrations/git/branches` | `getBranches()` |
| `POST` | `/integrations/git/tags` | `getTags()` |
| `POST` | `/integrations/git/commits` | `getCommits()` |
| `POST` | `/integrations/git/validate` | `validatePackage()` |
| `POST` | `/integrations/git/widget-candidates` | `widgetCandidates()` |
| `POST` | `/integrations/git/snippet` | `generateSnippet()` |
| `POST` | `/integrations/git/resolve-sha` | `resolveCommitSha()` |
| `GET` | `/integrations/git/deploy-key` | `getDeployKey()` |
| `POST` | `/integrations/git/deploy-key` | `getDeployKeyPost()` |
| `POST` | `/integrations/git/deploy-key/generate` | `generateDeployKey()` |
| `GET` | `/integrations/git/deploy-key/generate` | `generateDeployKeyGet()` |

### NexusIntegrationController (7 routes)
- **Source:** `superapp_backend/src/integrations/nexus/nexus-integration.controller.ts`
- **Mount Prefixes:** `/integrations/nexus`, `/api/integrations/nexus`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/integrations/nexus/packages/:name` | `getPackageInfo()` |
| `POST` | `/integrations/nexus/validate` | `validatePackage()` |
| `POST` | `/integrations/nexus/snippet` | `generateSnippet()` |
| `GET` | `/integrations/nexus/repositories/:repo/components` | `listComponents()` |
| `DELETE` | `/integrations/nexus/components/:id` | `deleteComponent()` |
| `DELETE` | `/integrations/nexus/assets/:id` | `deleteAsset()` |
| `DELETE` | `/integrations/nexus/packages/:name` | `deletePubPackage()` |

### ReleaseAssemblyVerificationController (6 routes)
- **Source:** `superapp_backend/src/integrations/release-assembly/release-assembly-verification.controller.ts`
- **Mount Prefixes:** `/release-assembly`, `/api/release-assembly`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `POST` | `/release-assembly/verify` | `verify()` |
| `POST` | `/release-assembly/stage` | `stageUpdate()` |
| `POST` | `/release-assembly/build-stage-update` | `buildStageUpdate()` |
| `POST` | `/release-assembly/build-callback` | `buildCallback()` |
| `POST` | `/release-assembly/compile-apk` | `compileApk()` |
| `GET` | `/release-assembly/apk-status` | `getApkStatus()` |

### SuperAppBuildsController (2 routes)
- **Source:** `superapp_backend/src/integrations/super-app-builds/super-app-builds.controller.ts`
- **Mount Prefixes:** `/super-app-builds`, `/api/super-app-builds`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `POST` | `/super-app-builds/test` | `rebuildTestBuild()` |
| `POST` | `/super-app-builds/web` | `rebuildWebPreview()` |

### ScanSourceController (2 routes)
- **Source:** `superapp_backend/src/integrations/validation/scan-source.controller.ts`
- **Mount Prefixes:** `/integrations/validation/scan-source`, `/api/integrations/validation/scan-source`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/integrations/validation/scan-source/:miniAppId/archive` | `archive()` |
| `GET` | `/integrations/validation/scan-source/:miniAppId/git` | `git()` |

### ValidationCallbackController (3 routes)
- **Source:** `superapp_backend/src/integrations/validation/validation-callback.controller.ts`
- **Mount Prefixes:** `/integrations/validation`, `/api/integrations/validation`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `POST` | `/integrations/validation/stage` | `handleStageUpdate()` |
| `POST` | `/integrations/validation/scan-report` | `handleScanReport()` |
| `POST` | `/integrations/validation/callback` | `handleValidationCallback()` |

### ApkDownloadController (2 routes)
- **Source:** `superapp_backend/src/miniapps/apk-download.controller.ts`
- **Mount Prefixes:** `/download-apk`, `/api/download-apk`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/download-apk` | `downloadApkByQuery()` |
| `GET` | `/download-apk/:filename` | `downloadApkByFilename()` |

### MiniappsController (54 routes)
- **Source:** `superapp_backend/src/miniapps/miniapps.controller.ts`
- **Mount Prefixes:** `/mini-apps`, `/miniapps`, `/api/mini-apps`, `/api/miniapps`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/mini-apps/issues/all` | `getAllIssues()` |
| `POST` | `/mini-apps/draft` | `createDraft()` |
| `POST` | `/mini-apps` | `create()` |
| `GET` | `/mini-apps` | `findAll()` |
| `GET` | `/mini-apps/check-url` | `checkUrl()` |
| `GET` | `/mini-apps/check-exists` | `checkExists()` |
| `GET` | `/mini-apps/generate-token` | `generateToken()` |
| `POST` | `/mini-apps/verify-domain` | `verifyDomainStandalone()` |
| `POST` | `/mini-apps/inspect-artifact` | `inspectArtifact()` |
| `POST` | `/mini-apps/upload-artifact` | `uploadArtifact()` |
| `POST` | `/mini-apps/detect-permissions` | `detectPermissions()` |
| `POST` | `/mini-apps/:id/verify-domain` | `verifyDomain()` |
| `GET` | `/mini-apps/:id/allowed-actions` | `getAllowedActions()` — the only source of UI actions; returns `{ phase, actions, reasons, edit, targets: { rollback } }` |
| `POST` | `/mini-apps/:id/submit` | `submitForReview()` — `miniapp:update` + `EDIT`; DRAFT only (409 `MINIAPP_VERSION_NOT_EDITABLE`); creates the version-linked scan and starts Jenkins/local scanner |
| `POST` | `/mini-apps/:id/revert-to-draft` | `revertToDraft()` — `miniapp:update` + `EDIT` (requester only, PENDING_REVIEW / CHANGES_REQUESTED); keeps content/feedback, clears `submittedAt`, cancels scan, audits `REVERTED_TO_DRAFT` |
| `POST` | `/mini-apps/:id/rescan` | `rescan()` |
| `POST` | `/mini-apps/:id/publish-package` | `publishPackage()` |
| `POST` | `/mini-apps/:id/cancel-validation` | `cancelValidation()` |
| `POST` | `/mini-apps/:id/approve` | `approve()` — `miniapp:approve` + `ADMIN`; `PENDING_REVIEW` + scan `PASSED`; never publishes; audits `selfApproved: true` |
| `POST` | `/mini-apps/:id/codegen` | `rerunCodegen()` |
| `POST` | `/mini-apps/:id/request-changes` | `requestChanges()` — `miniapp:approve` + `ADMIN`; sets `CHANGES_REQUESTED` (view feedback + revert only) |
| `POST` | `/mini-apps/:id/start-testing` | `startTesting()` — `miniapp:approve` + `ADMIN` (rebuild test build); compiled apps only in TESTING; rejects WebView / Deep Link |
| `POST` | `/mini-apps/:id/pass-testing` | `passTesting()` — `miniapp:update` + `EDIT`; stage `TESTING`, build not `FAILED`; compiled only build-failure gate; WebView/Deep Link allowed without build |
| `POST` | `/mini-apps/:id/activate` | `activate()` — **`miniapp:publish` (Super Admin)** + `ADMIN`; unreleased `READY_TO_PUBLISH` → `LIVE` |
| `POST` | `/mini-apps/:id/publish-revision` | `publishRevision()` — **`miniapp:publish` (Super Admin)** + `ADMIN`; revision `READY_TO_PUBLISH` + scan `PASSED`; suspended app stays `SUSPENDED` |
| `POST` | `/mini-apps/:id/revision/delete` | `deleteRevision()` — `miniapp:update` + `MAINTAIN`; app `LIVE`/`SUSPENDED`, revision row `DRAFT`, no build in flight (`DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT`); body `{ reason? }`; audits `DELETE_REVISION` |
| `POST` | `/mini-apps/:id/discard-revision` | Legacy alias of `revision/delete` (remove after Backoffice rollout) |
| `POST` | `/mini-apps/:id/rollback-request` | `requestRollback()` — `miniapp:update` + `MAINTAIN`; body `{ targetVersionId, reason }`; target `PREVIOUS` + `PASSED` scan |
| `POST` | `/mini-apps/:id/rollback-request/cancel` | `cancelRollbackRequest()` — requester (or Super Admin) cancels an open request |
| `POST` | `/mini-apps/:id/decide-rollback` | `decideRollback()` — `miniapp:rollback` + `ADMIN`; body `{ decision: 'approve' | 'decline', note? }` |
| `POST` | `/mini-apps/:id/suspend` | `suspend()` — `miniapp:suspend` + `ADMIN`; `appStatus = LIVE` only |
| `POST` | `/mini-apps/:id/resume` | `resume()` — `miniapp:suspend` + `ADMIN`; serving scan `passedAt > suspendedAt`; compiled also `shippedReleaseVersion` |
| `POST` | `/mini-apps/:id/request-archive` | `requestArchive()` - legacy; the UI uses `archive` for Platform Admin / Super Admin |
| `POST` | `/mini-apps/:id/archive` | `archive()` — Platform Admin or Super Admin; LIVE or SUSPENDED |
| `POST` | `/mini-apps/:id/decline-archive` | `declineArchive()` — Super Admin only (legacy open request) |
| `POST` | `/mini-apps/:id/restore` | `restore()` — Super Admin only |
| `GET` | `/mini-apps/:id/activities` | `getActivities()` |
| `GET` | `/mini-apps/:id/collaborators` | `getCollaborators()` |
| `POST` | `/mini-apps/:id/collaborators` | `addCollaborator()` |
| `DELETE` | `/mini-apps/:id/collaborators/:userId` | `removeCollaborator()` |
| `POST` | `/mini-apps/:id/transfer-ownership` | `transferOwnership()` |
| `POST` | `/mini-apps/:id/preview-token` | `getPreviewTokenPost()` |
| `GET` | `/mini-apps/:id/preview-token` | `getPreviewTokenGet()` |
| `GET` | `/mini-apps/:id` | `findOne()` |
| `PATCH` | `/mini-apps/:id/info` | `updateInfo()` — 409 `MINIAPP_VERSION_NOT_EDITABLE` outside `DRAFT` |
| `PATCH` | `/mini-apps/:id` | `update()` — 409 `MINIAPP_VERSION_NOT_EDITABLE` outside `DRAFT`; edits never submit/scan |
| `DELETE` | `/mini-apps/:id` | `remove()` — `DELETE_MINI_APP` only when `DRAFT`, never past `DRAFT`, no running scan/build; archived apps purge with `confirm=<appId>` (Super Admin, `PURGE_MINI_APP`) |
| `GET` | `/mini-apps/:id/versions` | `getVersions()` |
| `GET` | `/mini-apps/:id/version-capabilities` | `getVersionCapabilities()` |
| `GET` | `/mini-apps/:id/scans` | `getScans()` |
| `GET` | `/mini-apps/:id/builds` | `getBuilds()` |
| `GET` | `/mini-apps/:id/versions/:version/report` | `getVersionReport()` |
| `GET` | `/mini-apps/:id/diff` | `getDiff()` |
| `POST` | `/mini-apps/:id/rollback` | `rollback()` — `miniapp:rollback` + `ADMIN`; body `{ targetVersion | targetVersionId, reason?, rollbackOnly? }`; returns `{ ...app, rollbackApplied, rescanStarted, resumePending }` |
| `POST` | `/mini-apps/:id/notify-developer` | `notifyDeveloper()` |
| `POST` | `/mini-apps/:id/invite-token` | `createInviteToken()` |
| `GET` | `/mini-apps/:id/artifacts/test-apk` | `downloadTestApk()` |
| `GET` | `/mini-apps/:id/artifacts/release-apk` | `downloadReleaseApk()` |
| `GET` | `/mini-apps/:id/artifacts/download` | `downloadArtifact()` |

**Removed routes:** `POST /mini-apps/:id/reject` (use `/request-changes` with `miniapp:approve`).

**Error codes:** `MINIAPP_VERSION_NOT_EDITABLE` (409) · `MINIAPP_UNAVAILABLE_SUSPENDED` (403 mobile) · `DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT` (409; legacy alias `DISCARD_BLOCKED_RELEASE_IN_FLIGHT`) · `ROLLBACK_TARGET_UNSCANNABLE` (400) · `RESUME_BLOCKED_SCAN_STALE` (400) · `RESUME_BLOCKED_NOT_SHIPPED` (400).

### MobileController (21 routes)
- **Source:** `superapp_backend/src/mobile/mobile.controller.ts`
- **Mount Prefixes:** `/mobile`, `/api/mobile`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `POST` | `/mobile/auth/register` | `register()` |
| `POST` | `/mobile/auth/verify-email` | `verifyEmail()` |
| `POST` | `/mobile/auth/login` | `login()` |
| `POST` | `/mobile/auth/refresh` | `refresh()` |
| `POST` | `/mobile/auth/logout` | `logout()` |
| `POST` | `/mobile/auth/token-exchange` | `tokenExchange()` |
| `POST` | `/mobile/auth/preview-session` | `createPreviewSession()` |
| `POST` | `/mobile/auth/preview-exchange` | `previewExchange()` |
| `GET` | `/mobile/app-config` | `getAppConfig()` |
| `GET` | `/mobile/me` | `me()` |
| `PATCH` | `/mobile/me` | `updateMe()` |
| `POST` | `/mobile/me/password` | `changePassword()` |
| `POST` | `/mobile/me/delete` | `deleteAccount()` |
| `POST` | `/mobile/me/avatar` | `uploadAvatar()` |
| `GET` | `/mobile/me/avatar` | `getAvatar()` |
| `DELETE` | `/mobile/me/avatar` | `deleteAvatar()` |
| `GET` | `/mobile/regulators` | `regulatorList()` |
| `GET` | `/mobile/banners` | `banners()` |
| `GET` | `/mobile/mini-apps` | `miniApps()` |
| `GET` | `/mobile/auth/sso/providers` | `getSsoProviders()` |
| `POST` | `/mobile/auth/sso/callback` | `ssoCallback()` |

### NativeSdkManifestController (3 routes)
- **Source:** `superapp_backend/src/native-sdk-codegen/native-sdk-manifest.controller.ts`
- **Mount Prefixes:** `/release-assembly`, `/api/release-assembly`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/release-assembly/native-sdk-manifest` | `manifest()` |
| `GET` | `/release-assembly/build-miniapps` | `buildMiniApps()` |
| `GET` | `/release-assembly/build-git-credentials` | `buildGitCredentials()` |

### AnnouncementsController (2 routes)
- **Source:** `superapp_backend/src/notifications/announcements.controller.ts`
- **Mount Prefixes:** `/announcements`, `/api/announcements`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/announcements` | `getAnnouncements()` |
| `GET` | `/announcements/unread` | `getUnreadAnnouncements()` |

### MailController (1 route)
- **Source:** `superapp_backend/src/notifications/channels/mail.controller.ts`
- **Mount Prefixes:** `/mail`, `/api/mail`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `POST` | `/mail/test` | `sendTestEmail()` |

### TelegramController (18 routes)
- **Source:** `superapp_backend/src/notifications/channels/telegram.controller.ts`
- **Mount Prefixes:** `/telegram`, `/api/telegram`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/telegram/status` | `getStatus()` |
| `GET` | `/telegram/connect-url` | `getConnectUrl()` |
| `GET` | `/telegram/add-group-url` | `getAddGroupUrl()` |
| `POST` | `/telegram/webhook` | `handleWebhook()` |
| `GET` | `/telegram/recent-groups` | `getRecentGroups()` |
| `GET` | `/telegram/recent-chats` | `getRecentChats()` |
| `GET` | `/telegram/user-groups` | `getUserGroups()` |
| `GET` | `/telegram/validate-chat` | `validateChat()` |
| `POST` | `/telegram/check-sync` | `checkSync()` |
| `POST` | `/telegram/manual-connect` | `manualConnect()` |
| `POST` | `/telegram/update-connection` | `updateConnection()` |
| `POST` | `/telegram/save-team-chat` | `saveTeamChat()` |
| `POST` | `/telegram/disconnect` | `disconnect()` |
| `POST` | `/telegram/test-user` | `testUserAlert()` |
| `POST` | `/telegram/test-team` | `testTeamAlert()` |
| `POST` | `/telegram/reassign-group` | `reassignGroup()` |
| `POST` | `/telegram/assign-app-group` | `assignAppGroup()` |
| `POST` | `/telegram/cleanup-inactive` | `cleanupInactive()` |

### NotificationsController (10 routes)
- **Source:** `superapp_backend/src/notifications/notifications.controller.ts`
- **Mount Prefixes:** `/notifications`, `/mini-apps/notifications`, `/api/notifications`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/notifications` | `getNotifications()` |
| `GET` | `/notifications/mine` | `getMyNotifications()` |
| `GET` | `/notifications/:id` | `getNotification()` |
| `POST` | `/notifications/mark-all-read` | `markAllNotificationsRead()` |
| `POST` | `/notifications/read-all` | `readAllNotifications()` |
| `POST` | `/notifications/bulk-read` | `markBulkAsRead()` |
| `DELETE` | `/notifications/bulk` | `deleteBulkNotifications()` |
| `DELETE` | `/notifications/:id` | `deleteNotification()` |
| `PATCH` | `/notifications/:id/read` | `markNotificationRead()` |
| `POST` | `/notifications/:id/mark-read` | `markNotificationReadPost()` |

### OrganizationsController (7 routes)
- **Source:** `superapp_backend/src/organizations/organizations.controller.ts`
- **Mount Prefixes:** `/organizations`, `/api/organizations`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/organizations` | `findAll()` |
| `GET` | `/organizations/stats` | `getStats()` |
| `GET` | `/organizations/:id` | `findOne()` |
| `POST` | `/organizations/:id/logo` | `uploadLogo()` |
| `POST` | `/organizations` | `create()` |
| `PATCH` | `/organizations/:id` | `update()` |
| `DELETE` | `/organizations/:id` | `remove()` |

### PubRegistryProxyController (2 routes)
- **Source:** `superapp_backend/src/sdk-artifacts/pub-registry-proxy.controller.ts`
- **Mount Prefixes:** `/pub`, `/api/pub`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/pub/api/packages/:packageName` | `getPackageMetadata()` |
| `GET` | `/pub/packages/:packageName/versions/:versionArchive` | `getPackageArchive()` |

### SdkArtifactsController (5 routes)
- **Source:** `superapp_backend/src/sdk-artifacts/sdk-artifacts.controller.ts`
- **Mount Prefixes:** `/sdk-artifacts`, `/api/sdk-artifacts`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `POST` | `/sdk-artifacts/inspect/ios` | `inspectIos()` |
| `POST` | `/sdk-artifacts/inspect/android` | `inspectAndroid()` |
| `POST` | `/sdk-artifacts/:miniAppId/upload/ios` | `uploadIos()` |
| `POST` | `/sdk-artifacts/:miniAppId/upload/android` | `uploadAndroid()` |
| `GET` | `/sdk-artifacts/:miniAppId/status` | `status()` |

### SdkRegistryProxyController (3 routes)
- **Source:** `superapp_backend/src/sdk-artifacts/sdk-registry-proxy.controller.ts`
- **Mount Prefixes:** `/api/sdk`, `/sdk`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/api/sdk/:scope/:pkgName` | `getScopedPackument()` |
| `GET` | `/api/sdk/:scope/:pkgName/-/:tarball` | `getScopedTarball()` |
| `GET` | `/api/sdk/:encodedPkg` | `getEncodedPackument()` |

### SettingsController (7 routes)
- **Source:** `superapp_backend/src/settings/settings.controller.ts`
- **Mount Prefixes:** `/settings`, `/api/settings`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/settings/pipeline-timing` | `getPipelineTiming()` |
| `PUT` | `/settings/pipeline-timing` | `updatePipelineTiming()` |
| `GET` | `/settings/artifact-retention` | `getArtifactRetention()` |
| `PUT` | `/settings/artifact-retention` | `updateArtifactRetention()` |
| `POST` | `/settings/artifact-retention/run` | `runImmediatePruning()` |
| `GET` | `/settings/:key` | `getSetting()` |
| `PUT` | `/settings/:key` | `setSetting()` |

### StorageController (7 routes)
- **Source:** `superapp_backend/src/storage/storage.controller.ts`
- **Mount Prefixes:** `/storage`, `/api/storage`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/storage/asset` | `getAsset()` |
| `GET` | `/storage/presign` | `getPresignedUrl()` |
| `GET` | `/storage/license-status` | `getLicenseStatus()` |
| `POST` | `/storage/update-license` | `updateLicense()` |
| `POST` | `/storage/upload` | `uploadFile()` |
| `POST` | `/storage/upload-base64` | `uploadBase64()` |
| `GET` | `/storage/*path` | `serveAsset()` |

### SuperAppController (7 routes)
- **Source:** `superapp_backend/src/super-app/super-app.controller.ts`
- **Mount Prefixes:** `/super-app`, `/api/super-app`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/super-app/info` | `getSuperAppInfo()` |
| `GET` | `/super-app/ecosystem-status` | `getEcosystemStatus()` |
| `GET` | `/super-app/next-version` | `getNextVersion()` |
| `GET` | `/super-app/releases/history` | `getReleaseHistory()` |
| `GET` | `/super-app/releases/compare` | `compareReleases()` |
| `GET` | `/super-app/capabilities` | `getAllCapabilities()` |
| `GET` | `/super-app/capabilities/:version` | `getCapabilities()` |

### SuperAppWebController (4 routes)
- **Source:** `superapp_backend/src/superapp-web/superapp-web.controller.ts`
- **Mount Prefixes:** `/superapp-web`, `/api/superapp-web`

| Method | Path (Primary Prefix) | Handler |
| :--- | :--- | :--- |
| `GET` | `/superapp-web/-/info` | `info()` |
| `POST` | `/superapp-web/-/refresh` | `triggerRefresh()` |
| `GET` | `/superapp-web` | `root()` |
| `GET` | `/superapp-web/*path` | `file()` |
