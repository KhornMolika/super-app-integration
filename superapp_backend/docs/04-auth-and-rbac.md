# 04 — Authentication & RBAC

This document describes the authentication surfaces, token lifecycle, role-based access control (`RbacGuard`), per-MiniApp access policy (`MiniAppAccess`), and target audience scoping across `superapp_backend`, Backoffice, Jenkins, and Mobile.

---

## 1. Authentication Surfaces

| Surface | Mechanism | Guard / Controller |
|---|---|---|
| **Backoffice & Developer Portal** | JWT (`accessToken` + `refreshToken` rotation), OTP password reset (`/api/auth/request-otp`, `/verify-otp`, `/reset-password`), JWKS (`/api/auth/jwks`) | `JwtAuthGuard`, `AuthController` |
| **Developer CLI / Registry Access** | Scoped Personal Access Tokens (`developer_tokens`, default scopes `sdk:read`, `packages:read`), stored as SHA-256 `tokenHash` (`select: false`), managed via `/api/auth/access-tokens` (aliases: `personal-access-tokens`, `developer-tokens`) | `AccessToken` entity, `AuthController` |
| **Mobile End-Users (`ConsumerProfile`)** | Email/password registration & login, email verification (`end_user_email_verification_tokens`), opaque refresh token rotation (`refresh_tokens`), account deletion grace period (`/api/mobile/me/delete`) | `MobileController` (`/api/mobile/*`) |
| **Jenkins → Backend M2M** | Shared secret (`RELEASE_CALLBACK_TOKEN`) passed via `x-callback-token` header, `Authorization: Bearer <token>`, or body/query (`callbackToken`). Enforced strictly in production; fails open with warning in local dev if unset | `CallbackTokenGuard` |
| **SuperApp → MiniApp Token Exchange** | Short-lived MiniApp launch token exchange (`/api/mobile/auth/token-exchange`) and sandbox preview session/exchange (`/api/mobile/auth/preview-session`, `/api/mobile/auth/preview-exchange`) | `MobileController` |

---

## 2. Token Lifecycle, Rotation & Account Security

### 2.1 Refresh Token Rotation (`refresh_tokens`)
- Refresh tokens are opaque tokens stored only as **SHA-256 hashes** (`tokenHash`, `select: false`).
- **Single-use rotation:** Presenting a valid refresh token sets `rotatedAt` and issues a successor within the same `familyId`. Reusing an already-rotated token outside the grace window revokes the entire `familyId`.
- **Global session revocation:** `Identity.sessionsRevokedAt` invalidates any token family whose `familyStartedAt` (or `createdAt`) predates the revocation timestamp.

### 2.2 Identity Security Controls (`identities`)
- **Lowercase email enforcement:** `CHK_identities_email_lowercase` enforces lowercase emails at the database level.
- **Brute-force protection:** Tracks `failedLoginCount` and `lockedUntil`.
- **Forced password change:** Accounts created/reset by an admin set `mustChangePassword = true`, requiring `POST /api/auth/change-password` before normal access.
- **Credential isolation:** `Identity.passwordHash`, `AccessToken.tokenHash`, `RefreshToken.tokenHash`, and `EmailVerificationToken.tokenHash` all use `select: false` so hashes never leak through standard TypeORM queries.

---

## 3. JWT Claims, Headers & Error Semantics

All JWTs are signed with **RS256** (`kid`, `iss`) and verifiable via the public JWKS endpoint (`GET /api/auth/jwks`).

### 3.1 Token Claims (`typ` & `aud` isolation)

| Token Type | Key Claims |
|---|---|
| **Backoffice Access Token** | `sub` (identity UUID), `email`, `name`, `roles`, `permissions`, `organizationId`, `organization`, `organizationCode`, `typ` (`BACK_OFFICE_TYP`), `pwc: true` (if `mustChangePassword`) |
| **Developer PAT (`developer_tokens`)** | `sub`, `email`, `name`, `roles`, `organizationId`, `organizationCode`, `scopes` (e.g., `sdk:read`, `packages:read`), `typ` (`BACK_OFFICE_TYP`) |
| **Mobile End-User Token** | `sub`, `email`, `typ` (`END_USER_TYP`), `aud` (`END_USER_AUDIENCE`) |
| **MiniApp Launch Token** | `sub`, `typ` (`miniapp_token`), `aud` (target MiniApp identifier) |
| **Password Reset Token** | `sub`, `email`, `typ` (`password_reset_token`, 10-minute expiry) |

### 3.2 Auth Headers & Error Semantics

- **Headers:** `Authorization: Bearer <accessToken>` for Backoffice, Mobile, and Developer PATs; `x-callback-token: <RELEASE_CALLBACK_TOKEN>` (or `Authorization: Bearer`) for Jenkins M2M callbacks.
- **`401 Unauthorized`:** Missing, expired, malformed, wrong-`typ`/wrong-`aud`, or revoked token (`sessionsRevokedAt` / rotated refresh family).
- **`403 Forbidden`:** Authenticated session lacks the required `@RequirePermissions(...)` in `RbacGuard` or fails the `MiniAppAccess` organization/collaborator check.

---

## 4. Role-Based Access Control (RBAC)

Route-level permissions are enforced by `RbacGuard` (`superapp_backend/src/access-control/guards/rbac.guard.ts`) against `@RequirePermissions(...)`. Authority is derived strictly from `Role` and `Permission` records—never from email patterns.

### 4.1 Core Platform Roles & Effective Permissions

| Role | Effective Access |
|---|---|
| `SUPER_ADMIN` (`SUPERADMIN`) | Unrestricted platform-wide access (`effectivePermissions()` returns `null`, bypassing permission checks). Includes `miniapp:publish` and `miniapp:rollback` (production switch) and archive/restore/purge. |
| `PLATFORM_ADMIN` | `miniapp:read`, `miniapp:approve` (approve + request changes), `miniapp:suspend` (suspend, resume, archive), `miniapp_permission:approve`, `issue:resolve`, `permission_proposal:read/review/approve`, `super_app:read/manage`, `user:read/manage`, `role:read`, `permission:read/manage`, `organization:read/manage`, `audit_log:read`, `settings:manage`. Resolves to per-app `ADMIN`. **Cannot publish/activate/rollback**; has no `miniapp:update`, so it is view-only on drafts. |
| `ORG_ADMIN` | Organization-scoped MiniApp & user management: `miniapp:create/read/update/submit/delete`, `miniapp_permission:approve`, `issue:resolve`, `permission_proposal:read`, `super_app:read`, `user:read/manage`, `role:read`, `permission:read`, `organization:read/manage`, `audit_log:read`. No `miniapp:suspend`. |
| `MA_DEVELOPER` | `miniapp:create/read/update/submit`, `permission_proposal:read/create`, `permission:read`, `super_app:read`, `organization:read`. |
| `STAFF` | Read only: `miniapp:read`, `super_app:read`, `organization:read`. |

**Removed:** `APP_REVIEWER` (and `REVIEWER` alias) is folded into `PLATFORM_ADMIN`; `miniapp:reject` is deleted (`miniapp:approve` covers approve and request-changes; there is no `miniapp:review`). Four-eyes approval is removed (approve audits `selfApproved: true`; independence is enforced at the `miniapp:publish` / `miniapp:rollback` switch, SUPER_ADMIN only). Migration: `1797100000000-MergeReviewerIntoPlatformAdmin.ts`.

### 4.2 Per-app access resolution
`resolveMiniAppAccess()` maps `PLATFORM_ADMIN` to `ADMIN` on every app (like `SUPER_ADMIN`). Draft apps and draft versions are view-only for `PLATFORM_ADMIN` (lacks `miniapp:update`) and `SUPER_ADMIN` (draft edit/delete actions require requester role). Only the app owner / `ORG_ADMIN` requester edits or deletes drafts.

---

## 5. Per-MiniApp Ownership & Collaborator Policy

While `RbacGuard` decides *which kind* of action a role can perform, `miniapp-access.policy.ts` (`MiniAppAccess`) decides *which MiniApps* the caller may act on:

```text
MiniAppAccess levels: NONE (0) < VIEW (1) < EDIT (2) < MAINTAIN (3) < OWN (4) < ADMIN (5)
```

| Caller | Scope & Access Level |
|---|---|
| `SUPER_ADMIN` | Every MiniApp, every action (`ADMIN`). |
| `PLATFORM_ADMIN` | Every MiniApp at `ADMIN` (review, suspend, resume, archive); draft apps/versions remain view-only because `miniapp:update` is missing for `PLATFORM_ADMIN` and requester gating blocks draft edits for `SUPER_ADMIN`.. |
| Org Admin (`ADMIN`) | Every MiniApp belonging to their own `Organization`. |
| MiniApp Owner | `OWN` on their own MiniApp within their `Organization`. |
| Collaborator (`CollaboratorRole`) | `VIEWER` → `VIEW` (read/download test builds), `DEVELOPER` → `EDIT` (edit metadata/versions, submit, upload artifacts, rescan, revert to draft), `MAINTAINER` → `MAINTAIN` (capabilities, delete revision, rollback request, manage collaborators). |
| **Cross-org / unattached** | **Deny by default:** callers without an `organizationId` (or apps without one) are visible to `SUPER_ADMIN` only; collaboration never crosses organizations. |

---

## 6. Target Audience Scoping

Each `MiniApp` declares `MiniAppTargetAudience` to control mobile catalog visibility:
- **`PUBLIC`** — Visible to all SuperApp users (including guests/consumers).
- **`ALL_FSA_STAFF`** — Restricted to authenticated FSA staff accounts (`StaffProfile`).
- **`ORGANIZATION_ONLY`** — Restricted to staff belonging to the MiniApp's owning `Organization`.

---

## 7. Future FSA SSO (`sso.fsa.gov.kh`) Integration Notes

Currently, authentication verifies credentials strictly against PostgreSQL (`identities`). When integrating **FSA SSO** (`sso.fsa.gov.kh`, which brokers **CamDigiKey**, **Google**, and **Email & Password**):
- Match the verified OIDC `sub` claim to a unique `ssoSub` column on `identities` (or an `external_identities` table if multiple direct providers are later added).
- Keep **authorization (RBAC)** internal in PostgreSQL (`staff_profiles.roleId` → `roles` / `permissions`) and issue standard SuperApp `accessToken` + `refreshToken` pairs after SSO callback verification.
