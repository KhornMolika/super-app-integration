# 02 — Domain Model

> Core entities, enums, relationships, and column definitions in `superapp_backend/src/**/*.entity.ts`.  
> See [ERD.md](./ERD.md) for the standalone diagram and [DATABASE_SCHEMA_MASTER_PLAN.md](./architecture/DATABASE_SCHEMA_MASTER_PLAN.md) for full index/constraint DDL details.

---

## Entity-Relationship Diagram

```mermaid
erDiagram
  organizations ||--o{ organizations : "parentId"
  organizations ||--o{ staff_profiles : "has staff"
  organizations ||--o{ mini_apps : "owns"

  roles ||--o{ staff_profiles : "assigned to"
  roles }o--o{ permissions : "role_permissions"

  identities ||--o| staff_profiles : "1:1 staff"
  identities ||--o| consumer_profiles : "1:1 consumer"
  identities ||--o{ developer_tokens : "owns PATs"
  identities ||--o{ refresh_tokens : "sessions"
  identities ||--o{ end_user_email_verification_tokens : "verifies email"
  identities ||--o{ mini_apps : "owns"
  identities ||--o{ mini_app_collaborators : "collaborates"
  identities ||--o{ notifications : "receives"
  identities ||--o{ capability_proposals : "requests"

  mini_apps ||--o{ mini_app_versions : "has versions"
  mini_apps ||--o{ mini_app_builds : "has builds"
  mini_apps ||--o{ mini_app_scans : "has scans"
  mini_apps ||--o{ mini_app_collaborators : "has collaborators"
  mini_apps ||--o{ mini_app_status_events : "status history"
  mini_apps ||--o{ mini_app_issues : "has issues"
  mini_apps ||--o| mini_app_legal : "terms & privacy"
  mini_apps ||--o{ capability_proposals : "requests"
  mini_apps ||--o{ notifications : "triggers"

  mini_app_versions ||--o{ mini_app_version_capabilities : "declares"
  mini_app_versions ||--o{ mini_app_builds : "built for"
  mini_app_versions ||--o{ mini_app_scans : "scanned for"
```

---

## 1. Identity, Staff & Access Control

| Entity | Table | Purpose |
|---|---|---|
| `Identity` | `identities` | Unified auth identity (email, password hash, status) |
| `StaffProfile` | `staff_profiles` | Backoffice / developer staff linked 1:1 to `Identity`, `Organization`, and `Role` |
| `ConsumerProfile` | `consumer_profiles` | Mobile SuperApp end-user profile |
| `Organization` | `organizations` | Hierarchical FSA departments / external partner orgs (`ACTIVE`, `INACTIVE`, `SUSPENDED`) |
| `Role` | `roles` | Named RBAC role (`SUPER_ADMIN`, `PLATFORM_ADMIN`, `REVIEWER`, `DEVELOPER`, `VIEWER`, etc.) |
| `Permission` | `permissions` | Granular permission keys (`miniapps:create`, `releases:publish`, etc.) |
| `AccessToken` | `developer_tokens` | Scoped developer/CLI personal access tokens (`sdk:read`, `packages:read`) |
| `RefreshToken` | `refresh_tokens` | Opaque JWT refresh token rotation & revocation (`familyId`) |
| `AuthOtp` | `auth_otps` | 6-digit OTP codes for password reset / email verification |
| `EmailVerificationToken` | `end_user_email_verification_tokens` | Single-use SHA-256 email verification tokens (24h expiry) |

### `Identity` (`identities`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `email` | `varchar` | Unique, lowercased + trimmed (`CHK_identities_email_lowercase`) |
| `name` | `varchar` | Display name |
| `honorific` | `varchar` | Nullable (`IdentityHonorific`: `MR`, `MRS`, `MISS`, `HE`, `LOK_CHUMTEAV`, `DR`) |
| `avatarKey` | `varchar` | Nullable; object key in private S3/MinIO bucket |
| `avatarUpdatedAt` | `timestamptz` | Nullable |
| `passwordHash` | `varchar` | `select: false`; cryptographic password hash |
| `status` | `varchar` | Default `ACTIVE` (`IdentityStatus`: `ACTIVE`, `DISABLED`, `PENDING_DELETION`) |
| `emailVerifiedAt` | `timestamptz` | Nullable |
| `failedLoginCount` | `int` | Default `0` |
| `mustChangePassword` | `boolean` | Default `false` |
| `lockedUntil` | `timestamptz` | Nullable |
| `sessionsRevokedAt` | `timestamptz` | Nullable; invalidates older refresh token families |
| `deletionRequestedAt` | `timestamptz` | Nullable |
| `purgeAfter` | `timestamptz` | Nullable |
| `telegramChatId` | `varchar` | Nullable |
| `telegramUsername` | `varchar` | Nullable |
| `telegramConnectedAt` | `timestamptz` | Nullable |
| `createdAt` | `timestamptz` | Auto-managed |
| `updatedAt` | `timestamptz` | Auto-managed |

### `StaffProfile` (`staff_profiles`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `identityId` | `uuid` | Unique FK → `identities.id` (`CASCADE`) |
| `organizationId` | `uuid` | FK → `organizations.id` (`RESTRICT`) |
| `roleId` | `uuid` | FK → `roles.id` (`RESTRICT`) |
| `staffId` | `varchar(50)` | Nullable; unique per `(organizationId, staffId)` |
| `position` | `varchar(100)` | Nullable |
| `phoneNumber` | `varchar(30)` | Nullable |
| `externalId` | `varchar` | Nullable |
| `status` | `varchar` | Default `ACTIVE` (`StaffStatus`: `ACTIVE`, `SUSPENDED`, `TERMINATED`) |
| `createdAt` | `timestamptz` | Auto-managed |
| `updatedAt` | `timestamptz` | Auto-managed |

### `ConsumerProfile` (`consumer_profiles`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `identityId` | `uuid` | Unique FK → `identities.id` (`CASCADE`) |
| `phoneNumber` | `varchar(30)` | Nullable |
| `deletionRequestedAt` | `timestamptz` | Nullable; app-store deletion grace period start |
| `purgeAfter` | `timestamptz` | Nullable |
| `createdAt` | `timestamptz` | Auto-managed |
| `updatedAt` | `timestamptz` | Auto-managed |

### `Organization` (`organizations`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `name` | `varchar` | Unique |
| `code` | `varchar` | Unique short agency code (e.g., `FSA`, `SERC`) |
| `parentId` | `uuid` | Nullable FK → `organizations.id` (`SET NULL`) |
| `parentAuthority` | `varchar` | Nullable |
| `description` | `text` | Nullable |
| `logo` | `text` | Nullable |
| `status` | `enum` | `OrganizationStatus`: `ACTIVE` (default), `INACTIVE`, `SUSPENDED` |
| `createdAt` | `timestamptz` | Auto-managed |
| `updatedAt` | `timestamptz` | Auto-managed |

### `Role` (`roles`) & `Permission` (`permissions`)
| Table | Column | Type | Notes |
|---|---|---|---|
| `roles` | `id` | `uuid` | PK |
| `roles` | `name` | `varchar` | Unique role name |
| `roles` | `description` | `text` | Nullable |
| `roles` | `isActive` | `boolean` | Default `true` |
| `roles` | `createdAt` / `updatedAt` | `timestamptz` | Auto-managed; joined to `permissions` via `role_permissions(roleId, permissionId)` |
| `permissions` | `id` | `uuid` | PK |
| `permissions` | `name` | `varchar` | Unique permission key |
| `permissions` | `description` | `varchar` | Nullable |
| `permissions` | `resource` | `varchar` | Nullable |
| `permissions` | `action` | `varchar` | Nullable |
| `permissions` | `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `AccessToken` (`developer_tokens`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `identityId` | `uuid` | Indexed FK → `identities.id` (`CASCADE`; entity property `userId`) |
| `name` | `varchar` | Token label |
| `tokenPrefix` | `varchar` | Display prefix |
| `tokenHash` | `varchar` | `select: false`; SHA-256 of token |
| `scopes` | `jsonb` | Default `["sdk:read", "packages:read"]` |
| `expiresAt` | `timestamptz` | Nullable |
| `lastUsedAt` | `timestamptz` | Nullable |
| `isActive` | `boolean` | Default `true` |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `RefreshToken` (`refresh_tokens`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `familyId` | `uuid` | Indexed token rotation family |
| `tokenHash` | `varchar` | Unique index, `select: false`; SHA-256 |
| `identityId` | `uuid` | Indexed FK → `identities.id` (`CASCADE`; entity property `endUserId`) |
| `userAgent` | `varchar` | Nullable |
| `expiresAt` | `timestamptz` | Expiration timestamp |
| `rotatedAt` | `timestamptz` | Nullable |
| `revokedAt` | `timestamptz` | Nullable |
| `familyStartedAt` | `timestamptz` | Nullable |
| `createdAt` | `timestamptz` | Auto-managed |

### `AuthOtp` (`auth_otps`) & `EmailVerificationToken` (`end_user_email_verification_tokens`)
| Table | Column | Type | Notes |
|---|---|---|---|
| `auth_otps` | `id` | `uuid` | PK |
| `auth_otps` | `email` | `varchar` | Indexed |
| `auth_otps` | `code` | `varchar(6)` | 6-digit OTP |
| `auth_otps` | `purpose` | `varchar` | Default `PASSWORD_RESET` (`PASSWORD_RESET` \| `EMAIL_VERIFICATION`) |
| `auth_otps` | `expiresAt` | `timestamptz` | Expiration timestamp |
| `auth_otps` | `isUsed` / `usedAt` | `boolean` / `timestamptz` | Default `false` / nullable |
| `auth_otps` | `attempts` | `int` | Default `0` |
| `auth_otps` | `createdAt` | `timestamptz` | Auto-managed |
| `end_user_email_verification_tokens` | `id` | `uuid` | PK |
| `end_user_email_verification_tokens` | `userId` | `uuid` | Indexed FK → `identities.id` (`CASCADE`) |
| `end_user_email_verification_tokens` | `tokenHash` | `varchar` | Unique index, `select: false`; SHA-256 |
| `end_user_email_verification_tokens` | `expiresAt` | `timestamptz` | 24h expiry |
| `end_user_email_verification_tokens` | `failedAttempts` | `int` | Default `0` |
| `end_user_email_verification_tokens` | `usedAt` | `timestamptz` | Nullable |
| `end_user_email_verification_tokens` | `createdAt` | `timestamptz` | Auto-managed |

---

## 2. MiniApp Governance & Versions

| Entity | Table | Purpose |
|---|---|---|
| `MiniApp` | `mini_apps` | Master MiniApp record (integration type, target audience, catalog `AppStatus`, `pendingRevision`) |
| `MiniAppVersion` | `mini_app_versions` | Versioned release snapshots (`VersionStage`: `DRAFT` → `TEST_PASSED`, then `ACTIVE` → `PREVIOUS` → `DEPRECATED`) |
| `MiniAppVersionCapability` | `mini_app_version_capabilities` | Declared & approved capabilities per `MiniAppVersion` |
| `MiniAppCollaborator` | `mini_app_collaborators` | Per-MiniApp collaborator role assignments |
| `MiniAppBuild` | `mini_app_builds` | Jenkins build records for Stage 1 (`debug`) / Stage 2 (`release`) (`buildStatus`: `IDLE`, `QUEUED`, `BUILDING`, `COMPLETED`, `FAILED`) |
| `MiniAppScan` | `mini_app_scans` | Security scan runs (`MiniAppScanStatus`: `PENDING`, `RUNNING`, `PASSED`, `FAILED`, `CANCELLED`) |
| `MiniAppStatusEvent` | `mini_app_status_events` | Immutable history of suspend, resume, archive request/decline/archive, and restore events |
| `MiniAppIssue` | `mini_app_issues` | QA / security remediation issues raised during review or testing |
| `MiniAppLegal` | `mini_app_legal` | Terms of Service & Privacy Policy per MiniApp |

### Key `MiniApp` Enums
- **`AppStatus`** (`mini_apps.status` — catalog presence on phones): `DRAFT`, `LIVE`, `SUSPENDED`, `ARCHIVED`
- **`VersionStage`** (`mini_app_versions.status` — working/review stages): `DRAFT`, `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED`, `REJECTED`, `APPROVED`, `TESTING`, `TEST_PASSED`
- **`MiniAppVersionStatus`** (full `mini_app_versions.status` taxonomy = `VersionStage` + released states): `DRAFT`, `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED`, `REJECTED`, `APPROVED`, `TESTING`, `TEST_PASSED`, `ACTIVE`, `PREVIOUS`, `DEPRECATED`
- **`MiniAppTargetAudience`:** `PUBLIC`, `ALL_FSA_STAFF`, `ORGANIZATION_ONLY`
- **`CollaboratorRole`:** `VIEWER`, `DEVELOPER`, `MAINTAINER`
- **`MiniAppStatusEventType`:** `SUSPENDED`, `RESUMED`, `ARCHIVE_REQUESTED`, `ARCHIVE_DECLINED`, `ARCHIVED`, `RESTORED`
- **`VersionCapabilityStatus`:** `REQUESTED`, `APPROVED`

> **Deprecated legacy enums:** `MiniAppLifecycleStatus` and `MiniAppAvailabilityStatus` in `miniapp.entity.ts` are `@deprecated` Phase 1–5 shims; `status/app-status.ts` maps them to `AppStatus` and `VersionStage` for backward compatibility.

### `MiniApp` (`mini_apps`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `appId` | `varchar` | Unique reverse-domain / package identifier |
| `slug` | `varchar` | Unique, nullable |
| `name` | `varchar` | Display name |
| `tagline` | `text` | Nullable |
| `description` | `text` | Nullable |
| `logo` | `text` | Nullable |
| `organizationId` | `uuid` | FK → `organizations.id` (`RESTRICT`) |
| `ownerId` | `uuid` | Nullable FK → `identities.id` (`SET NULL`) |
| `supportEmail` | `varchar` | Nullable |
| `alertTelegramChatId` | `varchar` | Nullable |
| `targetAudience` | `varchar` | Default `PUBLIC` (`MiniAppTargetAudience`) |
| `status` | `varchar(20)` | Default `DRAFT` (`AppStatus`; entity property `appStatus`) |
| `liveVersionId` | `uuid` | Nullable; `ACTIVE` `mini_app_versions.id` |
| `activeTestVersion` | `varchar` | Nullable; SuperApp test build version |
| `integrationMethod` | `varchar` | Nullable (`WEBVIEW`, `FLUTTER_PACKAGE`, `NATIVE_SDK`, `DEEP_LINK`) |
| `securityChecks` | `jsonb` | Default `[]` |
| `structuredFeedback` | `jsonb` | Nullable; reviewer category, checklist, notes, targetFiles |
| `createdAt` | `timestamptz` | Auto-managed |
| `updatedAt` | `timestamptz` | Auto-managed |

### `MiniAppVersion` (`mini_app_versions`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `miniAppId` | `uuid` | Indexed FK → `mini_apps.id` (`CASCADE`) |
| `version` | `varchar` | Semantic version string |
| `status` | `varchar` | Default `DRAFT` (`MiniAppVersionStatus`: `VersionStage` or `ACTIVE` / `PREVIOUS` / `DEPRECATED`) |
| `changelog` | `text` | Nullable |
| `releasedAt` | `timestamptz` | Nullable |
| `releasedBy` | `varchar` | Nullable |
| `integrationMethod` | `varchar(30)` | Nullable |
| `integrationConfig` | `jsonb` | Nullable; URL, package, SDK, or deep link config |
| `homeWidget` | `jsonb` | Nullable; Home Widget Slot configuration |
| `revision` | `jsonb` | Nullable; staged revision for a live app (never serialized) |
| `submittedAt` | `timestamptz` | Nullable |
| `createdAt` | `timestamptz` | Auto-managed |
| `updatedAt` | `timestamptz` | Auto-managed |

### `MiniAppVersionCapability` (`mini_app_version_capabilities`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `miniAppId` | `uuid` | Indexed FK → `mini_apps.id` (`CASCADE`) |
| `versionId` | `uuid` | FK → `mini_app_versions.id` (`CASCADE`); unique `(versionId, capabilityKey)` |
| `capabilityKey` | `varchar(100)` | Lowercased capability key |
| `required` | `boolean` | Default `false` |
| `purpose` | `text` | Nullable |
| `declaration` | `jsonb` | Raw capability declaration |
| `position` | `int` | Default `0`; sort order |
| `status` | `varchar(20)` | Default `REQUESTED` (`VersionCapabilityStatus`: `REQUESTED`, `APPROVED`) |
| `approvedById` | `uuid` | Nullable |
| `approvedAt` | `timestamptz` | Nullable |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `MiniAppCollaborator` (`mini_app_collaborators`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `miniAppId` | `uuid` | FK → `mini_apps.id` (`CASCADE`); unique `(miniAppId, identityId)` |
| `identityId` | `uuid` | FK → `identities.id` (`CASCADE`; entity property `userId`) |
| `role` | `varchar` | Default `DEVELOPER` (`CollaboratorRole`: `VIEWER`, `DEVELOPER`, `MAINTAINER`) |
| `createdAt` | `timestamptz` | Auto-managed |

### `MiniAppBuild` (`mini_app_builds`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `miniAppId` | `uuid` | Indexed FK → `mini_apps.id` (`CASCADE`) |
| `versionId` | `uuid` | Indexed, nullable FK → `mini_app_versions.id` (`SET NULL`) |
| `version` | `varchar` | Nullable |
| `buildType` | `varchar` | Nullable (`debug` \| `release`) |
| `buildStatus` | `varchar` | Default `IDLE` (`IDLE`, `QUEUED`, `BUILDING`, `COMPLETED`, `FAILED`) |
| `buildStages` | `jsonb` | Default `{}` |
| `buildError` | `text` | Nullable |
| `jenkinsJobUrl` | `varchar` | Nullable |
| `actorId` | `varchar` | Nullable |
| `startedAt` / `completedAt` | `timestamptz` | Nullable |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `MiniAppScan` (`mini_app_scans`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `miniAppId` | `uuid` | Indexed FK → `mini_apps.id` (`CASCADE`) |
| `versionId` | `uuid` | Nullable FK → `mini_app_versions.id` (`SET NULL`) |
| `version` | `varchar` | Nullable |
| `scope` | `varchar` | Default `APP` (`MiniAppScanScope`: `APP` \| `REVISION`) |
| `status` | `varchar` | Default `PENDING` (`MiniAppScanStatus`: `PENDING`, `RUNNING`, `PASSED`, `FAILED`, `CANCELLED`) |
| `stages` | `jsonb` | Default `{}` |
| `report` / `errors` | `jsonb` | Nullable |
| `checks` | `jsonb` | Default `[]` |
| `actorId` | `uuid` | Nullable |
| `startedAt` / `completedAt` | `timestamptz` | Nullable |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `MiniAppStatusEvent` (`mini_app_status_events`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `miniAppId` | `uuid` | Indexed FK → `mini_apps.id` (`CASCADE`) |
| `type` | `varchar(30)` | `MiniAppStatusEventType` |
| `reason` | `text` | Nullable |
| `actorId` | `varchar(64)` | Nullable (no FK; preserved if user is deleted) |
| `actorName` | `varchar` | Nullable |
| `previousAvailability` | `varchar(20)` | Nullable; restored on `RESUMED` |
| `createdAt` | `timestamptz` | Auto-managed |

### `MiniAppIssue` (`mini_app_issues`) & `MiniAppLegal` (`mini_app_legal`)
| Table | Column | Type | Notes |
|---|---|---|---|
| `mini_app_issues` | `id` | `uuid` | PK |
| `mini_app_issues` | `miniAppId` | `uuid` | FK → `mini_apps.id` (`CASCADE`) |
| `mini_app_issues` | `type` | `varchar` | Issue type |
| `mini_app_issues` | `severity` | `varchar` | Default `HIGH` |
| `mini_app_issues` | `description` | `text` | Issue details |
| `mini_app_issues` | `status` | `varchar` | Default `OPEN` |
| `mini_app_issues` | `classification` | `varchar` | Default `MINI_APP_ISSUE` |
| `mini_app_issues` | `metadata` | `jsonb` | Nullable |
| `mini_app_issues` | `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |
| `mini_app_legal` | `id` | `uuid` | PK |
| `mini_app_legal` | `miniAppId` | `uuid` | Unique index FK → `mini_apps.id` (`CASCADE`) |
| `mini_app_legal` | `termsUrl` / `termsDescription` | `varchar` / `text` | Nullable |
| `mini_app_legal` | `privacyPolicyUrl` / `privacyPolicyDescription` | `varchar` / `text` | Nullable |
| `mini_app_legal` | `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

---

## 3. Capabilities & Platform Operations

| Entity | Table | Purpose |
|---|---|---|
| `CapabilityDefinition` | `capability_definitions` | Master catalog of device/platform capabilities (e.g., `camera`, `biometric_auth`, `location`, `nfc`) |
| `SuperAppCapability` | `superapp_capabilities` | Capabilities supported per SuperApp mobile version & platform (`android`/`ios`) |
| `CapabilityProposal` | `capability_proposals` | Developer requests for new SuperApp capabilities |
| `SuperAppBanner` | `superapp_banners` | Mobile home carousel banners (`BannerActionType`: `NONE`, `MINI_APP`, `EXTERNAL_URL`, `IN_APP_ROUTE`) |
| `Notification` | `notifications` | In-app Backoffice notifications |
| `AuditLog` | `audit_logs` | Immutable governance & admin action trail |
| `SystemSetting` | `system_settings` | Platform configuration (`pipeline-timing`, `artifact-retention`, etc.) |

### `CapabilityDefinition` (`capability_definitions`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `key` | `varchar` | Unique capability key |
| `name` | `varchar` | Human-readable name |
| `description` | `text` | Nullable |
| `category` | `varchar` | Nullable |
| `isActive` | `boolean` | Default `true` |
| `isAllowed` | `boolean` | Default `true` |
| `isDeprecated` | `boolean` | Default `false` |
| `introducedInVersion` / `deprecatedInVersion` | `varchar` | Nullable |
| `minSuperAppVersion` / `maxSuperAppVersion` | `varchar` | Nullable |
| `aliases` | `jsonb` | Default `[]` |
| `detectionRules` | `jsonb` | Default `{}` (`pubspecPackages`, `androidPermissions`, `iosPlistKeys`, `jsBridgeKeywords`, `defaultPurpose`) |
| `storeMapping` | `jsonb` | Default `{}` (`iosKey`, `androidPermission`, `defaultAction`) |
| `metadata` | `jsonb` | Nullable |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `SuperAppCapability` (`superapp_capabilities`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `superAppVersion` | `varchar` | Host SuperApp version |
| `platform` | `varchar` | Default `android` (`android` / `ios`) |
| `capabilities` | `simple-array` | Supported capability keys |
| `publishedAt` | `timestamptz` | Nullable; set when test/release APK is published |
| `isRelease` | `boolean` | Default `false`; `true` for official release build |
| `releasedAt` | `timestamptz` | Nullable; newest released row is Live |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `CapabilityProposal` (`capability_proposals`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `capabilityKey` | `varchar` | Proposed capability key |
| `capabilityName` | `varchar` | Nullable |
| `description` | `text` | Nullable |
| `miniAppId` | `uuid` | Nullable FK → `mini_apps.id` (`CASCADE`) |
| `requestedById` | `uuid` | Nullable FK → `identities.id` (`SET NULL`) |
| `status` | `varchar` | Default `PENDING_REVIEW` |
| `adminDecisionReason` | `text` | Nullable |
| `targetSuperAppVersion` | `varchar` | Nullable |
| `implementedInSuperAppVersion` | `varchar` | Nullable |
| `metadata` | `jsonb` | Nullable |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `SuperAppBanner` (`superapp_banners`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `title` | `varchar(255)` | Banner title |
| `description` | `text` | Nullable |
| `imageUrl` | `varchar(500)` | Image URL / key |
| `actionType` | `varchar(50)` | Default `NONE` (`BannerActionType`: `NONE`, `MINI_APP`, `EXTERNAL_URL`, `IN_APP_ROUTE`) |
| `actionValue` | `varchar(500)` | Nullable |
| `displayOrder` | `int` | Default `0` |
| `isActive` | `boolean` | Default `true` |
| `startDate` / `endDate` | `timestamptz` | Nullable |
| `targetAudience` | `varchar(50)` | Default `PUBLIC` (`BannerAudience`: `PUBLIC`, `ALL_FSA_STAFF`) |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `Notification` (`notifications`)
| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `type` | `varchar` | Notification type |
| `title` | `varchar` | Title |
| `message` | `text` | Body |
| `isRead` | `boolean` | Default `false` |
| `metadata` | `jsonb` | Nullable |
| `identityId` | `uuid` | Nullable FK → `identities.id` (`CASCADE`; entity property `userId`) |
| `miniAppId` | `uuid` | Nullable FK → `mini_apps.id` (`CASCADE`) |
| `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |

### `AuditLog` (`audit_logs`) & `SystemSetting` (`system_settings`)
| Table | Column | Type | Notes |
|---|---|---|---|
| `audit_logs` | `id` | `uuid` | PK |
| `audit_logs` | `actorId` / `actorName` / `actorEmail` / `actorRole` | `varchar` | Nullable actor snapshot |
| `audit_logs` | `action` | `varchar` | Action identifier |
| `audit_logs` | `resourceType` / `resourceId` | `varchar` | Target resource (`resourceId` nullable) |
| `audit_logs` | `oldValue` / `newValue` / `metadata` | `jsonb` | Nullable before/after snapshots |
| `audit_logs` | `ipAddress` / `userAgent` | `varchar` | Nullable request metadata |
| `audit_logs` | `createdAt` | `timestamptz` | Auto-managed |
| `system_settings` | `key` | `varchar` | PK |
| `system_settings` | `value` | `jsonb` | Configuration payload |
| `system_settings` | `description` | `varchar` | Nullable |
| `system_settings` | `createdAt` / `updatedAt` | `timestamptz` | Auto-managed |
