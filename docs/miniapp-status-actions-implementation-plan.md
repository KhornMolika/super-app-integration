# MiniApp Status & Actions — Implementation Plan

Repo: `D:\Projects\fintect\superapp\superapp-poc` · backend `superapp_backend` · branch `molika`
Base commit: `debc396f` (line numbers below are from this commit and will drift as code changes)
Rules: `pnpm` only · never push · plan first, code in phases · do not touch the uncommitted work in
`docs/miniapp-actions-qa-guide.md`, `DeepLinkIntegrationForm.tsx`, `stepValidation.utils.ts`.

This document is self-contained: an implementation session should not need the design chat that produced it.

---

## 1. Roles & permissions

| Role | Scope | MiniApp permissions |
|:--|:--|:--|
| `SUPER_ADMIN` | everything; bypasses permission checks (`effectivePermissions()` returns `null`) | all |
| `PLATFORM_ADMIN` | platform-wide read; review and suspension; **not** publish/rollback | `miniapp:read`, `miniapp:approve`, `miniapp:suspend` |
| `ORG_ADMIN` | own organization's apps | `miniapp:create/read/update/delete/submit` (no `suspend`) |
| `MA_DEVELOPER` | assigned apps (owner, or collaborator EDIT/MAINTAIN) | `miniapp:create/read/update/submit` |
| `STAFF` | read where granted | `miniapp:read` |

- `APP_REVIEWER` is **removed**, merged into `PLATFORM_ADMIN`. Migration moves profiles + permission rows, then deletes the role.
- `miniapp:reject` is **deleted**. `miniapp:approve` covers **approve and request-changes**. Do not add `miniapp:review`.
- New: `miniapp:publish` → `publish-revision`, `activate` (SUPER_ADMIN only).
- New: `miniapp:rollback` → `rollback`, `decide-rollback` (SUPER_ADMIN only).
- `miniapp:suspend` → suspend, resume, request-archive. Archive / restore / purge additionally require the `SUPER_ADMIN` **role** (checked in the helper, not by permission).
- `pass-testing` → `miniapp:update` + per-app `EDIT`.
- Delete app → `miniapp:update` + per-app `OWN` (owner or org admin).
- Delete revision → `miniapp:update` + per-app `MAINTAIN`.
- **Four-eyes is removed.** A `PLATFORM_ADMIN` may approve an app they own or submitted; the approve audit event records `selfApproved: true`. Independence is enforced at the production switch instead (publish/activate/rollback = SUPER_ADMIN only). If publish is ever granted to `PLATFORM_ADMIN`, a self-approval guard must be added there.
- `PLATFORM_ADMIN` must resolve to per-app `ADMIN`; today it does not (see §9, finding P1).

---

## 2. Statuses

### App — `mini_apps.status` (`appStatus`)

| Status | Meaning | Entered by |
|:--|:--|:--|
| `DRAFT` | not live; includes review/testing/ready and compiled apps activated but not yet shipped | create; restore; legacy unsuspend |
| `LIVE` | serving phones | `activate` (WEBVIEW, DEEP_LINK) by SUPER_ADMIN; release assembly shipping an ACTIVE version (FLUTTER_PACKAGE, NATIVE_SDK) |
| `SUSPENDED` | hidden, not serving; may hold a newer ACTIVE version | `suspend`, **from LIVE only** |
| `ARCHIVED` | internal, read-only, hidden from default lists | archive; restore → DRAFT |

`lifecycleStatus` / `availabilityStatus` stay computed shims for API back-compat reads only.
No gate, no `allowedActions`, no UI branch may read them.

### Version — `mini_app_versions.status`

`DRAFT`, `PENDING_REVIEW`, `CHANGES_REQUESTED`, `TESTING`, `READY_TO_PUBLISH`, `ACTIVE`, `PREVIOUS`, `DEPRECATED`.

`REJECTED` is removed: never written, read-maps to `CHANGES_REQUESTED` (`status/app-status.ts:107-109`).

`CHANGES_REQUESTED` is view-only for the requester: they see the feedback and can revert to `DRAFT`. No edit, no
resubmit in that status. Editing and the single `→ PENDING_REVIEW` submit exist only in `DRAFT`.

### Scan — `mini_app_scans.status`

`PENDING`, `RUNNING`, `PASSED`, `FAILED`, `CANCELLED`.
- `versionId` is required on all new rows (column exists, writer does not).
- `passedAt` is new, set only on transition to `PASSED`.
- Approving a version requires its latest scan to be `PASSED`. Gate fails closed on `versionId = NULL`.

### Build — `mini_app_builds.buildStatus`

`IDLE`, `QUEUED`, `BUILDING`, `COMPLETED`, `FAILED`.
Normalize legacy writes: `SUCCESS → COMPLETED`, `RUNNING → BUILDING` (write site `miniapp-lifecycle.helper.ts:1843` plus backfill).

---

## 3. Transitions

App:
`DRAFT → LIVE` (activate, or shipment for compiled) · `LIVE → SUSPENDED` · `SUSPENDED → LIVE` (resume) ·
`LIVE/SUSPENDED → ARCHIVED` · `ARCHIVED → DRAFT` (restore).

Version:
`DRAFT → PENDING_REVIEW` (submit) · `PENDING_REVIEW → TESTING` (approve, compiled) or `READY_TO_PUBLISH` (approve, non-compiled) ·
`PENDING_REVIEW → CHANGES_REQUESTED` (request changes) ·
`PENDING_REVIEW/CHANGES_REQUESTED/TESTING/READY_TO_PUBLISH → DRAFT` (revert; the only path back) ·
`DRAFT → PENDING_REVIEW` (submit; the only path into review) · `TESTING → READY_TO_PUBLISH` (pass testing, developer) ·
`READY_TO_PUBLISH → ACTIVE` (publish / activate) · `ACTIVE → PREVIOUS` (publish) ·
`PREVIOUS → ACTIVE` (rollback) · displaced `ACTIVE → DEPRECATED` (rollback) · terminal `DEPRECATED` (force only).

---

## 4. Actions by status and actor

R = requester (ORG_ADMIN org-wide, or MA_DEVELOPER who owns / holds EDIT or MAINTAIN) · PA = PLATFORM_ADMIN · SA = SUPER_ADMIN · S = STAFF.

### App

| App status | R | PA | SA | S |
|:--|:--|:--|:--|:--|
| `DRAFT` | view, edit, submit, delete app¹ | view | view, edit, delete app | view |
| `LIVE` | view, sandbox, prepare new version, submit revision, revert revision, delete revision², request rollback³ | view, sandbox, suspend, request archive, review revision | + publish revision, rollback, archive | view |
| `SUSPENDED` | view, prepare new version, submit revision, revert revision, delete revision², request rollback³ | view, resume, request archive, review revision | + resume, publish revision, rollback, archive, rollback-and-resume | view |
| `ARCHIVED` | view | view | view, restore → DRAFT, purge⁴ | — |

¹ `appStatus = DRAFT` **and** no version row past `DRAFT` **and** no scan/build `RUNNING`/`QUEUED`.
² app `LIVE`/`SUSPENDED` + revision row status `DRAFT` + no release assembly in flight.
³ a `PREVIOUS` version with a `PASSED` scan exists.
⁴ permanent delete, App ID typed to confirm.

### Version

| Version status | R | PA | SA |
|:--|:--|:--|:--|
| `DRAFT` | view, **edit**, **submit**, delete (app rules apply) | view | view |
| `PENDING_REVIEW` | view, **revert to draft** | approve, request changes | both |
| `CHANGES_REQUESTED` | **view feedback**, **revert to draft** | view | view |
| `TESTING` (compiled) | view, sandbox, test APK, pass testing, **revert to draft** | rebuild test build | both |
| `READY_TO_PUBLISH` — unreleased app | view, sandbox, **revert to draft** | view | activate (→ `ACTIVE`) |
| `READY_TO_PUBLISH` — live/suspended revision | view, sandbox, **revert to draft** | view | publish (stays suspended if suspended), delete revision only from `DRAFT` |
| `ACTIVE` | view | view | view |
| `PREVIOUS` | view, request rollback | view | rollback |
| `DEPRECATED` | view | view | force only |

**Editing only happens in `DRAFT`.** `CHANGES_REQUESTED` is view feedback + revert; there is no edit and no resubmit
in that status. `DRAFT → PENDING_REVIEW` is the single gated transition into review.

### Gate per action

| Action | Permission | Access | Extra condition |
|:--|:--|:--|:--|
| view | `miniapp:read` | VIEW | — |
| edit | `miniapp:update` | EDIT | **version row is `DRAFT`**; 409 in any other stage, app not `ARCHIVED` |
| submit | `miniapp:update` | EDIT | **version row is `DRAFT`**; the only transition into `PENDING_REVIEW` |
| revert to draft | `miniapp:update` | EDIT | version in `PENDING_REVIEW`/`CHANGES_REQUESTED`/`TESTING`/`READY_TO_PUBLISH`; keep the row and revision content |
| delete revision | `miniapp:update` | MAINTAIN | app `LIVE`/`SUSPENDED`, revision `DRAFT`, no assembly in flight |
| delete app | `miniapp:update` | OWN | DRAFT + never past DRAFT + no running scan/build |
| request rollback | `miniapp:update` | MAINTAIN | `PREVIOUS` + `PASSED` scan |
| cancel rollback request | `miniapp:update` | MAINTAIN | own open request |
| pass testing | `miniapp:update` | EDIT | revision stage `TESTING`, build not `FAILED` |
| approve / request changes | `miniapp:approve` | ADMIN | version `PENDING_REVIEW`; approve also needs scan `PASSED` |
| rebuild test build | `miniapp:approve` | ADMIN | stage `TESTING`, or revision `TESTING`/`READY_TO_PUBLISH` |
| suspend | `miniapp:suspend` | ADMIN | `appStatus = LIVE` |
| resume | `miniapp:suspend` | ADMIN | `appStatus = SUSPENDED` + resume gate (§5) |
| request archive | `miniapp:suspend` | ADMIN | not `ARCHIVED`, no open request |
| publish revision | `miniapp:publish` | ADMIN | revision `READY_TO_PUBLISH`, scan `PASSED` |
| activate | `miniapp:publish` | ADMIN | unreleased app `READY_TO_PUBLISH` |
| rollback | `miniapp:rollback` | ADMIN | target `PREVIOUS` + `PASSED`; allowed while suspended |
| decide / decline rollback request | `miniapp:rollback` | ADMIN | open request |
| archive / restore / purge | `miniapp:suspend` + role SA | ADMIN | archive: not `DRAFT`; restore: `ARCHIVED` |

### Error codes (explicit, for tests and mobile copy)

`MINIAPP_UNAVAILABLE_SUSPENDED` · `DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT` (legacy alias
`DISCARD_BLOCKED_RELEASE_IN_FLIGHT` kept for existing tests only) · `ROLLBACK_TARGET_UNSCANNABLE` ·
`RESUME_BLOCKED_SCAN_STALE` · `RESUME_BLOCKED_NOT_SHIPPED`.

---

## 5. Suspend / publish / resume / rollback

- **Suspend requires `appStatus = LIVE`.** `SUSPENDABLE_LIFECYCLE` is removed (`miniapp-retirement.helper.ts:40,184-191`). Apps still in testing are reverted or deleted instead.
- **Publish while suspended is allowed** and the app stays `SUSPENDED`, hidden. Version rows still switch (new → `ACTIVE`, old → `PREVIOUS`).
- **Resume always serves the current `ACTIVE` version** — the same version that served before suspension if no new revision was published.
- **Resume gate:** ACTIVE version scan `PASSED` and `passedAt > suspendedAt`. `suspendedAt` is the `SUSPENDED` status-event timestamp (replayed, not stored on the app).
- **Compiled apps:** resume additionally requires `shippedReleaseVersion` on the ACTIVE version row (§6). `WEBVIEW`/`DEEP_LINK` need nothing rebuilt.
- **Resume target is always `LIVE`.** `previousAppStatus` is **derived** (`everLive ? LIVE : null`); nothing stored. Legacy `suspension.previousAvailability` is kept for old rows only and never read for a decision.
- **Rollback:** SUPER_ADMIN, target `PREVIOUS` only, target scan `PASSED`, allowed while suspended and keeps `SUSPENDED`. Displaced `ACTIVE` becomes `DEPRECATED` (never `PREVIOUS`). `DEPRECATED` = SUPER_ADMIN force/quarantine only.
- **Rollback and resume** = pointer swap + rescan:
  - if target already has `passedAt > suspendedAt`: resume immediately (audit `ROLLBACK_VERSION` + `RESUMED`);
  - else enqueue a rescan of the target (audit `RESCAN`) and resume asynchronously on `PASS` (audit `RESUMED`);
  - response `{ rollbackApplied, rescanStarted, resumePending }`;
  - target artifact unavailable → `ROLLBACK_TARGET_UNSCANNABLE`, offer rollback-only.
- **Rollback request** (ORG_ADMIN / owner): event-sourced like `archiveRequest`; SUPER_ADMIN decides or declines; requester can cancel.

---

## 6. Data model changes

| Change | Where | Notes |
|:--|:--|:--|
| `mini_app_scans.passedAt` | new column | set only on transition to `PASSED`; backfill `completedAt WHERE status='PASSED'` |
| `mini_app_scans.versionId` | exists, unused | set in `recordScan()`; carry through `promoteRevisionScan()`; index `(miniAppId, versionId, createdAt)`; fail gate closed on NULL |
| `mini_app_versions.shippedReleaseVersion` | new column | set by release assembly when that ACTIVE row ships; read by compiled resume gate |
| `mini_app_status_events.targetVersionId` | new column (or `metadata jsonb`) | carrier for rollback requests; events `ROLLBACK_REQUESTED`, `ROLLBACK_DECLINED`, `ROLLBACK_CANCELLED` |
| suspension fields | **no schema change** | `suspension` is replayed from status events (`miniapp.entity.ts:354-381`, `status/status-events.ts`); `suspendedAt` = event `createdAt` |
| legacy suspension sweep | migration | `SUSPENDED` rows with `previousAvailability='TESTING'`: reclassify to `LIVE` if `everLive()`, else clear suspension → `DRAFT`; emit the app-ID list |
| `ROLLBACK_REQUESTED` replay | `status/status-events.ts` | mirror `archiveRequest` |
| build normalization | writers + backfill | `SUCCESS→COMPLETED`, `RUNNING→BUILDING` |
| role/permission migration | migration | move `APP_REVIEWER` profiles → `PLATFORM_ADMIN`, delete `miniapp:reject` (role_permissions first), add `miniapp:publish`/`miniapp:rollback` |
| four-eyes removal | code + env | delete helper/spec/calls; remove `FOUR_EYES_APPROVAL` from `.env.example`, `.env.production.example` |

No suspension columns. No `rollbackRequest` JSONB column.

---

## 7. Invariants

1. `appStatus` is written only by `suspend`, `resume`, `archive`/`restore`, `activate`, and release-shipment promotion.
2. `publishRevision`, `deleteRevision`, `rollback` are version-pointer actions and never write `appStatus`/`availability`.
3. `approve` never publishes. It only finishes review.
4. `REJECTED` is never written and never returned.
5. No action gate, `allowedActions` computation, `phoneSees`, or UI branch reads `lifecycleStatus`/`availabilityStatus`.
6. Irreversible actions require an at-rest object: delete app needs `DRAFT` + never past draft; delete revision needs the revision in `DRAFT`; purge needs `ARCHIVED`.
7. Editing and submit are valid only on a `DRAFT` version. `CHANGES_REQUESTED` allows view feedback + revert only; no edit, no resubmit.
8. `GET /miniapps/:id/allowed-actions` is the only source of what a UI may show.

---

## 8. Delete semantics

| Object | Label | Route | Audit | Rule |
|:--|:--|:--|:--|:--|
| whole app | **Delete app** | `DELETE /miniapps/:id` | `DELETE_MINI_APP` | app `DRAFT`, no version past `DRAFT`, no running scan/build |
| live/suspended app's pending revision | **Delete revision** | `POST /miniapps/:id/revision/delete` (reason in body) | `DELETE_REVISION` (legacy `DISCARD_REVISION` read-mapped) | app `LIVE`/`SUSPENDED`; revision row `DRAFT`; no assembly in flight |
| archived app, permanent | **Delete permanently** | `DELETE /miniapps/:id?confirm=<appId>` | `PURGE_MINI_APP` | role SUPER_ADMIN, typed App ID |

Rename from `discardRevision` / "Discard": the action is a delete; the noun disambiguates the object.
`PREVIOUS` / `DEPRECATED` versions are never deletable — do not label anything "Delete version".

Delete revision, inside one transaction:
`mini_app_scans.versionId = revision.id` → `mini_app_builds.versionId = revision.id` →
`mini_app_version_capabilities.versionId = revision.id` → the `mini_app_versions` row.
Snapshot the revision into the audit `oldValue` first. Re-check the assembly guard inside the transaction and raise
`DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT`. Until `versionId` is populated, fall back to `scope='REVISION'` — never match by
`miniAppId` alone (it would delete the ACTIVE version's scan history).

---

## 9. Shim inventory and code findings

`formatMiniAppResponse` sets `status: lifecycleStatus || status` (`miniapp-response.helper.ts:62,69`), so the Backoffice's
`app.status` **is the shim** — this is why `miniappActions.ts` reads a suspended app as active.

Migrate to `appStatus`:
`mobile-auth.service.ts:758,766` (phone gate) · `miniapps.controller.ts:195` (edit guard) · `miniapp-mutation.helper` delete guard ·
`retirement.helper.ts:40,184-191` (suspend gate) · `release-assembly-verification.service.ts:988` (only for `DRAFT`) ·
`super-app.service.ts:650` (live membership).

Migrate to `versionStage` / `version.status`:
`build-inclusion.ts:51,74` · `native-sdk-codegen.service.ts:254` · `super-app.service.ts:372,395,735` ·
`scan-finalizer.service.ts:131-236` · `validation-callback.controller.ts:429-634` · `miniapp-validation.helper.ts:604-626` ·
`release-assembly-verification.service.ts:96,753-763,1115`.

Delete writes:
`miniapp-lifecycle.helper.ts:2315` (publish) and `:2494` (rollback) — the two un-suspend bugs.

Display / back-compat only (keep, documented):
`miniapp-response.helper.ts` · `registration-progress.helper.ts:243` · `artifact-distribution.helper.ts:141` ·
`telegram-group.helper.ts:90` · `mobile-catalog.service.ts:217`.

Backoffice: delete branches in `miniappActions.ts`, `VersionHistoryTab.tsx`, `LifecycleFlow.tsx`; `miniapp-edit-policy.ts`
keeps copy but is driven by the API payload.

Findings to fix while implementing:

- **P1** `resolveMiniAppAccess()` has no `PLATFORM_ADMIN` branch (`access/miniapp-access.policy.ts:89-118`); platform
  admins get `NONE` → **404** on other orgs' apps (`miniapp-access.service.ts:83-91`), while `scopeMiniAppQuery` lists
  platform-wide. Add the branch in Phase 2.
- **P2** `effectivePermissions()` fallbacks (`access-control/guards/rbac.guard.ts:66-140`) lack `miniapp:approve` for
  `PLATFORM_ADMIN`, still give `ORG_ADMIN` `miniapp:suspend`, and still contain the `APP_REVIEWER` block.
- **P3** `build-inclusion.ts` deliberately keeps suspended apps in release builds, but the release verifier's candidate
  query is `appStatus IN (DRAFT, LIVE)` (`release-assembly-verification.service.ts:973-979`). Suspended compiled apps are
  bundled but never get `shippedReleaseVersion`. Select by `versionStage = ACTIVE`; write `shippedReleaseVersion` for all;
  write `appStatus = LIVE` only when the row was `DRAFT`.
- **P4** `activate` and the release verifier are the two allowed go-live writers for compiled apps. Document them, or
  someone will "fix" them in Phase 6.
- **P5** `previousAppStatus` cannot be stored in the replayed `suspension` object without a carrier; derive it.

---

## 10. `allowedActions` contract (Phase 0)

`GET /miniapps/:id/allowed-actions` →

```json
{
  "phase": "live",
  "actions": { "view": true, "publishRevision": true, "rollback": false, "...": false },
  "reasons": { "rollback": "No PREVIOUS version with a passed scan." },
  "edit": { "info": "new-version", "config": "new-version" },
  "targets": { "rollback": [{ "versionId": "uuid", "version": "1.2.0", "passedAt": "2026-01-01T00:00:00Z" }] }
}
```

- Action vocabulary (keys): `view, sandbox, edit, submit, revertToDraft, deleteRevision, deleteApp,
  requestRollback, cancelRollbackRequest, passTesting, approve, requestChanges, rebuildTestBuild, suspend, resume,
  requestArchive, decideArchive, rollback, decideRollback, publishRevision, activate, archive, restore, purge,
  downloadTestApk`.
- There is no `resubmit` key: revert returns the row to `DRAFT`, where the single `submit` action applies.
- `targets.rollback` is already filtered server-side (`PREVIOUS` + `PASSED`). The client never re-filters.
- The full version-history endpoint stays unchanged for the history tab; `targets` feeds only the picker.
- No client-side rules remain; `miniappActions.ts` becomes a thin adapter over this payload.

---

## 11. Phases

| # | Work | Main files | Exit criteria |
|:--|:--|:--|:--|
| 0 | Contract: action vocabulary, `allowed-actions.helper.ts`, DTO, route | `status/app-status.ts`, new helper/DTO, `miniapps.controller.ts` | Endpoint returns the payload above; contract test covers role × status |
| 1 | Schema + writers: `passedAt`, `shippedReleaseVersion`, event `targetVersionId`, scan `versionId` writer + index, build normalization, legacy-suspension sweep, `REJECTED` cleanup | `entities/*`, `migrations/*`, `miniapp-runs.service.ts` | No `REJECTED` writes; new scans carry `versionId`; sweep report lists app IDs |
| 2 | Roles/permissions: remove `APP_REVIEWER`, delete `miniapp:reject`, add publish/rollback, PLATFORM_ADMIN per-app ADMIN (P1), fallback map (P2), remove four-eyes | `seeder.service.ts`, `guards/rbac.guard.ts`, `access/miniapp-access.policy.ts`, `helpers/four-eyes.ts`, migration | Platform admin approves cross-org; cannot publish/rollback; no four-eyes code or env |
| 3 | Lifecycle: split approve/publish, `revertToDraft`, edit/submit DRAFT-only guards, transactional delete-revision, developer `passTesting` (revision-aware), delete-app guard | `miniapp-lifecycle.helper.ts`, `miniapp-mutation.helper.ts`, controller | Approve never publishes; edit/submit 409 outside `DRAFT`; delete app only DRAFT + never past DRAFT; delete revision only from DRAFT |
| 4 | Suspend/publish/resume + scan gate + mobile shim reads | `miniapp-retirement.helper.ts`, versions service, `mobile-auth.service.ts`, `mobile-catalog.service.ts` | Publish on suspended keeps SUSPENDED; resume blocked when `passedAt <= suspendedAt`; resume serves the same version when no new revision |
| 5 | Rollback: PREVIOUS-only, DEPRECATED displacement, request/decide/cancel, rollback-and-resume, shipped-release writer (P3/P4) | controller, versions service, `release-assembly-verification.service.ts`, `status/status-events.ts` | Suspended stays SUSPENDED; suspended compiled app gets `shippedReleaseVersion`; resume then passes without rebuild |
| 6 | Backoffice from `allowedActions`; remove shim branches (§9) | `miniappActions.ts`, `VersionHistoryTab.tsx`, `LifecycleFlow.tsx`, `miniapp.types.ts`, `miniapp-edit-policy.ts`, `lib/auth.tsx` | No gate or status branch reads a shim; buttons match §4 |
| 7 | Tests + docs | `pnpm test`, `pnpm lint`, `pnpm build` (backend and backoffice), docs §12 | All acceptance checks green; docs consistent |

Run `pnpm` in each workspace: backend and backoffice have separate scripts, there is no root aggregate.

---

## 12. Acceptance checks

1. Publish a revision on a suspended app → `appStatus` still `SUSPENDED`, absent from catalog/sandbox; resume serves the new version.
2. Resume with no new revision serves the same `ACTIVE` version as before suspension.
3. Resume blocked when serving scan `passedAt <= suspendedAt`, or `versionId` is NULL.
4. `PLATFORM_ADMIN` → 403 on publish/activate/rollback/decide-rollback; 200 on approve/request-changes cross-org.
5. `approve` on a live revision never publishes and never changes `liveVersionId`.
6. `REJECTED` never written; no route returns it.
7. Delete app → 400 unless `DRAFT` and no version past `DRAFT`; 400 with a running scan/build.
8. Delete revision → 400 unless revision row is `DRAFT`; 400 with a release assembly in flight; ACTIVE/PREVIOUS rows untouched.
9. Rollback → 400 without a `PREVIOUS` target; displaced `ACTIVE` becomes `DEPRECATED`; app status unchanged.
10. Suspended compiled app included in a release assembly gets `shippedReleaseVersion` and stays `SUSPENDED`.
11. Rollback-and-resume on a stale target returns `{ rescanStarted: true, resumePending: true }` and resumes only after `PASS`.
12. `allowedActions` matches the UI and the QA matrix for every role × status pair.
13. Edit or submit on a `PENDING_REVIEW` / `CHANGES_REQUESTED` version → 409; `allowedActions` offers neither; revert keeps the feedback events and the revision content.

---

## 13. Documentation to update

Product docs (`docs/`):

1. `miniapp-actions-qa-guide.md` — rewrite from §4/§8; remove duplicate role sections and the pasted "FTC Admin" block. Preserve the existing uncommitted direction; fix the "delete when Draft or Changes requested" line.
2. `miniapp-status-refactor-design.md` — align enums, transitions, permissions, suspend/publish/resume, rollback.
3. `qa/TESTER_GUIDE.md` — remove Reject; add revert/delete-revision/pass-testing by developer/rollback request; then regenerate `qa/TESTER_GUIDE.pdf` (no generator script exists — manual step).

Backend docs (`superapp_backend/docs/`):

4. `02-domain-model.md` — enums; event-sourced suspension; `passedAt`, `shippedReleaseVersion`, `targetVersionId`; drop `REJECTED`.
5. `03-workflows.md` — new version; revert vs delete-revision; suspended publish and resume gate; rollback request.
6. `04-auth-and-rbac.md` — role merge, permissions, PLATFORM_ADMIN per-app ADMIN, four-eyes removal.
7. `05-api-reference.md` — remove `/reject`; add `/allowed-actions`, `/revert-to-draft`, `/revision/delete`, `/rollback-request(+cancel)`, `/decide-rollback`; permission changes on publish/activate/rollback/pass-testing/request-changes; error codes.
8. `09-qa-and-testing.md` — role × status matrix and §12.
9. `11-user-flows.md` — suspend → fix → publish hidden → resume; rollback request; revert/delete.
10. `07-ui-reference.md` — buttons per state, from `allowedActions`.
11. `deployment/OPERATIONS_AND_INCIDENT_RUNBOOK.md` — suspend → fix → publish hidden → rescan → resume; compiled release caveat.

Reconcile only: `docs/NEED_FIX_BACKLOG.md` (close 7.2/7.3), enum sections of `docs/SRS.md` and `docs/architecture/DATABASE_SCHEMA_MASTER_PLAN.md`.

Config: remove `FOUR_EYES_APPROVAL` from `.env.example` and `.env.production.example`.

---

## 14. Non-goals

No suspension kinds or trigger taxonomy. No clearance attestation. No public/end-user suspension reason. No four-eyes.
No new mobile feature beyond the unavailable error state. No deletion of `PREVIOUS`/`DEPRECATED` versions.

---

## 15. Known wording corrections to the earlier spec

- `PLATFORM_ADMIN` does **not** edit or delete drafts: it lacks `miniapp:update`. Treat it as view-only on drafts (plus review/suspend/resume/request-archive). If PA must delete spam drafts, grant `miniapp:delete` and keep the guard.
- Delete revision requires the **revision row** to be `DRAFT`; it is not enough for the app to be `LIVE`.
- "Discard" is renamed "Delete revision".
- `CHANGES_REQUESTED` does **not** allow editing or resubmitting: view feedback + revert to `DRAFT` only. Feedback lives
  in `mini_app_status_events.reason`, so revert keeps the events and only clears the version's `submittedAt`, cancels the
  scan, and sets `status = DRAFT`.
