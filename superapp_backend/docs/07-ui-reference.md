# 07 — UI Reference

> Screen inventory for the **Next.js Backoffice** (`superapp_backoffice/src/app/`) and **Flutter SuperApp Mobile** (`super-app/lib/`).

---

## 1. Backoffice Portal (`superapp_backoffice`)

### Public & Auth Pages
- `/login`, `/signup`, `/forgot-password`, `/verify-otp`, `/change-password`
- `/legal`, `/legal/privacy`, `/legal/terms`, `/legal/trust-regulator/privacy`, `/legal/trust-regulator/terms`

### Governance & MiniApp Management
- `/` — Platform overview dashboard
- `/miniapps` — MiniApp catalog & lifecycle status list
- `/miniapps/register` — Multi-step MiniApp registration wizard
- `/miniapps/[id]` — MiniApp overview (`edit`, `review`, `pipeline`, `security`, `remediation`, `reports`, `environment`, `legal`, `activity`)
- `/issues` — Cross-app QA & security issues tracker
- `/capabilities`, `/capabilities/[id]` — Device capability catalog & proposals
- `/guidelines` — Developer integration guidelines

### Releases, Preview & Content
- `/releases`, `/releases/compare` — SuperApp release assembly, test/release builds, and version diffing
- `/superapp` — Redirects to `/releases` (SuperApp ecosystem & release hub)
- `/preview` — Embedded `superapp-web` live preview
- `/banners` — Mobile home carousel banner manager
- `/notifications`, `/notifications/[id]` — Notification center

### Administration & Settings
- `/users`, `/users/new`, `/users/[id]`, `/users/[id]/edit` — Staff & user management (roles: `SUPER_ADMIN`, `PLATFORM_ADMIN`, `ORG_ADMIN`, `MA_DEVELOPER`, `STAFF`; `APP_REVIEWER` removed)
- `/roles`, `/roles/create`, `/roles/[id]/edit`, `/permissions` — RBAC roles & permissions (`miniapp:publish`/`miniapp:rollback` Super Admin only; `miniapp:reject` removed)
- `/organizations`, `/organizations/[id]` — Organization hierarchy
- `/audit-logs` — Immutable audit log viewer
- `/settings` — Hub with `/settings/profile`, `/settings/tokens`, `/settings/cicd`, `/settings/retention`, `/settings/telegram`, `/settings/guide`

### MiniApp detail actions (rendered from `GET /miniapps/:id/allowed-actions`)
- **DRAFT**: owner / org admin requester only: Edit, Submit for Review, Delete app when eligible, and Delete revision when a live/suspended app has a Draft revision. Platform Admin / Super Admin: View only.
- **PENDING_REVIEW**: View, Approve (scan `PASSED`), Request Changes; requester only: Revert to Draft. Every method moves to Testing. No Download Test APK.
- **CHANGES_REQUESTED**: View feedback, Revert to Draft (requester only; no Edit, no Submit).
- **TESTING** (all methods): View, Sandbox Preview, Pass Testing (requester/editor); compiled only: Download Test APK and, for Platform Admin / Super Admin, Rebuild Test Build. No Revert to Draft.
- **READY_TO_PUBLISH**: View, Sandbox Preview; Super Admin: Activate / Publish Revision. No Revert to Draft, no Download Test APK, no Rebuild Test Build.
- **LIVE / SUSPENDED**: Edit (stages a new `DRAFT` revision), Delete revision, Suspend/Resume, Request rollback / Cancel rollback request / Decide rollback (Super Admin), Archive (Platform Admin or Super Admin), Rollback (Super Admin).
- **ARCHIVED**: Restore, Delete permanently (Super Admin, App ID typed).
- Version History rollback picker lists only `PREVIOUS` versions with a `PASSED` scan (`targets.rollback`); no client-side rule re-derivation.

---

## 2. Flutter SuperApp Mobile (`super-app`)

- **Startup & Navigation:** `splash_screen.dart`, `force_update_screen.dart`, `router.dart` (`go_router`)
- **Auth:** `login_screen.dart`, `register_screen.dart`, `verify_email_screen.dart`
- **Home & MiniApps:** `home_screen.dart`, `mini_app_layout_screen.dart`, `regulator_apps_screen.dart`, `mini_app_host_screen.dart`
- **Cards & Scanner:** `card_screen.dart`, `card_scanner_screen.dart`
- **Account & Settings:** `account_screen.dart`, `personal_info_screen.dart`, `security_screen.dart`, `change_password_screen.dart`, `settings_screen.dart`, `legal_document_screen.dart`, `delete_account_screen.dart`
