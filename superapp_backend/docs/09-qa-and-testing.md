# 09 — QA & Testing

> Testing strategy, automated test suites, and manual QA resources across the FSA SuperApp Platform.

---

## 1. Manual QA Resources (`../../docs/qa/` at monorepo root)

- **[TESTER_GUIDE.md](../../docs/qa/TESTER_GUIDE.md)** (also [TESTER_GUIDE.pdf](../../docs/qa/TESTER_GUIDE.pdf)) — Step-by-step manual QA walkthrough on production/staging.
- **[superapp-qa-flow.jpg](../../docs/qa/superapp-qa-flow.jpg)** — Visual end-to-end QA flow diagram.
- **[qa/test-files/](../../docs/qa/test-files/README.md)** — Ready-to-upload sample archives and binaries (`ma_flutter_trust_regulator-*.zip`, `qa-native-sdk-*.aar`, `qa-native-sdk-1.0.0.xcframework.zip`, `app-release.apk`, `sample-icon.png`).

---

## 2. Automated Test Suites

### Backend (`superapp_backend`)
- **Unit & Contract Specs:** `pnpm test` (Jest — e.g. `miniapp-runs.service.spec.ts`, `miniapp-versions.service.spec.ts`, `status/allowed-actions.spec.ts`, `status/status-events.spec.ts`, `helpers/miniapp-retirement.helper.spec.ts`, `access-control/guards/rbac.guard.spec.ts`).
- **Release Pipeline E2E (`test/e2e-release-pipeline/`):**
  - `tier1-feature-coverage.e2e-spec.ts` — Core inclusion, `NATIVE_SDK`, `pendingRevision`, and Jenkinsfile contracts.
  - `tier2-boundary-corners.e2e-spec.ts` — Boundary conditions and fail-fast checks.
  - `tier3-cross-feature.e2e-spec.ts` — Cross-feature `debug` vs `release` isolation.
  - `tier4-real-world-e2e.e2e-spec.ts` — End-to-end release assembly scenarios.

### Backoffice (`superapp_backoffice`)
- **Playwright QA & Visual Regression:** Responsive viewport verification across mobile, tablet, and desktop breakpoints.

### Mobile (`super-app`)
- **Flutter Tests:** `flutter test` for widget, bridge, and capability handler verification.

---

## 3. Status / Action Model — Role × Status Matrix

`GET /miniapps/:id/allowed-actions` is the single source of truth; the Backoffice renders buttons from it and never
re-derives rules. Roles: `SUPER_ADMIN` all; `PLATFORM_ADMIN` review (`miniapp:approve`), suspend/resume/request-archive
(`miniapp:suspend`), per-app `ADMIN`, view-only on drafts; `ORG_ADMIN` / `MA_DEVELOPER` own-app lifecycle
(`miniapp:update`); `STAFF` read only. `APP_REVIEWER` and `miniapp:reject` are removed; four-eyes is removed
(approve audits `selfApproved: true`).

| App / version state | Requester (`ORG_ADMIN` / `MA_DEVELOPER`) | Platform reviewer (`PLATFORM_ADMIN` / `SUPER_ADMIN`) | Production switch (`SUPER_ADMIN` only) |
|---|---|---|---|
| App `DRAFT`, version `DRAFT` | view, edit, submit, delete app (never past `DRAFT`, no running job) | view (PLATFORM_ADMIN); approve/request-changes N/A | — |
| version `PENDING_REVIEW` | view, revert to draft | approve (scan `PASSED`), request changes | — |
| version `CHANGES_REQUESTED` | view feedback, revert to draft (no edit/resubmit) | view | — |
| version `TESTING` | view, sandbox, test APK, pass testing, revert to draft | rebuild test build | — |
| version `READY_TO_PUBLISH` — unreleased app | view, sandbox, revert to draft | view | activate → `LIVE` |
| version `READY_TO_PUBLISH` — live/suspended revision | view, sandbox, revert to draft | view | publish revision (keeps `SUSPENDED` if suspended) |
| app `LIVE` | view, sandbox, edit (stages new `DRAFT` revision), delete revision (revision `DRAFT` only), request/cancel rollback, request archive | view, suspend, request archive | rollback (target `PREVIOUS` + `PASSED` scan), archive |
| app `SUSPENDED` | view, edit (stages revision), delete revision, request/cancel rollback | view, resume (gate), request archive | publish revision, rollback, archive |
| `DRAFT` revision of live/suspended app | delete revision (no build in flight) | — | — |
| app `ARCHIVED` | view | view | restore, purge (typed App ID) |

## 4. Acceptance checks (status/action model)

1. Publish a revision on a suspended app → `appStatus` still `SUSPENDED`, absent from catalog/sandbox; resume serves the new version.
2. Resume with no new revision serves the same `ACTIVE` version as before suspension (after a fresh scan `passedAt > suspendedAt`).
3. Resume blocked when serving scan `passedAt <= suspendedAt`, or `versionId` is NULL (`RESUME_BLOCKED_SCAN_STALE`); compiled apps without `shippedReleaseVersion` get `RESUME_BLOCKED_NOT_SHIPPED`.
4. `PLATFORM_ADMIN` → 403 on publish/activate/rollback/decide-rollback; 200 on approve/request-changes cross-org.
5. `approve` on a live revision never publishes and never changes `liveVersionId`.
6. `REJECTED` is never written and no route returns it.
7. Delete app → `400` unless `DRAFT` and no version past `DRAFT`, no running scan/build.
8. Delete revision → `400` unless the revision row is `DRAFT`; `409 DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT` with a release build in flight; `ACTIVE`/`PREVIOUS` rows untouched.
9. Rollback → `400` without a `PREVIOUS` target (or no `PASSED` scan); displaced `ACTIVE` becomes `DEPRECATED`; app status unchanged.
10. Suspended compiled app included in a release assembly gets `shippedReleaseVersion` and stays `SUSPENDED`.
11. Rollback-and-resume on a stale target returns `{ rescanStarted: true, resumePending: true }` and resumes only after `PASS`.
12. `allowedActions` matches the QA matrix for every role × status pair.
13. Edit or submit on a `PENDING_REVIEW` / `CHANGES_REQUESTED` version → `409 MINIAPP_VERSION_NOT_EDITABLE`; `allowedActions` offers neither; revert keeps the feedback events and revision content and cancels the scan.
