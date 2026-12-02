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
| `/api/miniapps` *(also `/api/mini-apps`)* | `MiniappsController` | `JwtAuthGuard` + `RbacGuard` + `MiniAppAccess` | CRUD (`GET/POST /`, `GET/PATCH/DELETE :id`), governance (`POST :id/submit`, `rescan`, `cancel-validation`, `approve`, `reject`, `request-changes`, `start-testing`, `pass-testing`, `activate`), revisions & history (`POST :id/publish-revision`, `discard-revision`, `rollback`, `GET :id/diff`, `activities`), availability (`POST :id/suspend`, `resume`, `request-archive`, `archive`, `decline-archive`, `restore`), artifacts & collaborators (`POST :id/publish-package`, `codegen`, `notify-developer`, `GET/POST/DELETE :id/collaborators`) |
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
