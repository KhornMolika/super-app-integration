import { MiniAppAccess } from '../access/miniapp-access.policy';
import { computeAllowedActions, AllowedActionsInput } from './allowed-actions';

const permissions = (...list: string[]) => new Set(list);

const DEV_PERMISSIONS = permissions(
  'miniapp:create',
  'miniapp:read',
  'miniapp:update',
  'miniapp:submit',
);

const reviewer: Pick<
  AllowedActionsInput,
  'accessLevel' | 'permissions' | 'isSuperAdmin'
> = {
  accessLevel: MiniAppAccess.ADMIN,
  permissions: permissions('miniapp:read', 'miniapp:approve', 'miniapp:suspend'),
  isSuperAdmin: false,
};

const owner: Pick<
  AllowedActionsInput,
  'accessLevel' | 'permissions' | 'isSuperAdmin'
> = {
  accessLevel: MiniAppAccess.OWN,
  permissions: DEV_PERMISSIONS,
  isSuperAdmin: false,
};

const developer: Pick<
  AllowedActionsInput,
  'accessLevel' | 'permissions' | 'isSuperAdmin'
> = {
  accessLevel: MiniAppAccess.EDIT,
  permissions: DEV_PERMISSIONS,
  isSuperAdmin: false,
};

const staff: Pick<
  AllowedActionsInput,
  'accessLevel' | 'permissions' | 'isSuperAdmin'
> = {
  accessLevel: MiniAppAccess.VIEW,
  permissions: permissions('miniapp:read'),
  isSuperAdmin: false,
};

const superAdmin: Pick<
  AllowedActionsInput,
  'accessLevel' | 'permissions' | 'isSuperAdmin'
> = {
  accessLevel: MiniAppAccess.ADMIN,
  permissions: null,
  isSuperAdmin: true,
};

describe('allowed actions contract (Phase 0)', () => {
  it('edits and submits only in DRAFT; CHANGES_REQUESTED is view + revert', () => {
    const draft = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'DRAFT',
      ...developer,
    });
    expect(draft.actions.edit).toBe(true);
    expect(draft.actions.submit).toBe(true);
    expect(draft.actions.revertToDraft).toBe(false);

    const inReview = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'PENDING_REVIEW',
      ...developer,
    });
    expect(inReview.actions.edit).toBe(false);
    expect(inReview.actions.submit).toBe(false);
    expect(inReview.actions.revertToDraft).toBe(true);
    expect(inReview.edit).toEqual({ info: 'locked', config: 'locked' });

    const changes = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'CHANGES_REQUESTED',
      ...developer,
    });
    expect(changes.actions.edit).toBe(false);
    expect(changes.actions.submit).toBe(false);
    expect(changes.actions.revertToDraft).toBe(true);
    expect(changes.phase).toBe('changes-requested');
  });

  it('a live app may start a new version only when no working row blocks it', () => {
    const newVersion = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'ACTIVE',
      ...developer,
    });
    expect(newVersion.actions.edit).toBe(true);
    expect(newVersion.edit.config).toBe('new-version');

    const revisionInReview = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'PENDING_REVIEW',
      ...developer,
    });
    expect(revisionInReview.actions.edit).toBe(false);
    expect(revisionInReview.actions.revertToDraft).toBe(true);
  });

  it('publishes a revision while suspended and keeps suspend/resume semantics', () => {
    const publishing = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'READY_TO_PUBLISH',
      scanPassed: true,
      ...superAdmin,
    });
    expect(publishing.actions.publishRevision).toBe(true);
    expect(publishing.actions.suspend).toBe(false);
    // No scan after the suspension yet: fail closed
    expect(publishing.actions.resume).toBe(false);
    expect(publishing.reasons.resume).toMatch(/scan/i);
  });

  it('resume requires a passing scan after suspension and a shipped release when compiled', () => {
    const webview = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      scanPassedAfterSuspension: true,
      integrationMethod: 'WEBVIEW',
      ...superAdmin,
    });
    expect(webview.actions.resume).toBe(true);

    const compiled = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      scanPassedAfterSuspension: true,
      integrationMethod: 'FLUTTER_PACKAGE',
      ...superAdmin,
    });
    expect(compiled.actions.resume).toBe(false);
    expect(compiled.reasons.resume).toMatch(/shipped/i);

    const shipped = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      scanPassedAfterSuspension: true,
      integrationMethod: 'FLUTTER_PACKAGE',
      shippedReleaseVersion: '12.0.0',
      ...superAdmin,
    });
    expect(shipped.actions.resume).toBe(true);
  });

  it('platform admin reviews and suspends but never publishes or rolls back', () => {
    const review = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'PENDING_REVIEW',
      scanPassed: true,
      rollbackTargets: [
        { versionId: 'v1', version: '1.0.0', passedAt: '2026-01-01T00:00:00Z' },
      ],
      ...reviewer,
    });
    expect(review.actions.approve).toBe(true);
    expect(review.actions.requestChanges).toBe(true);
    expect(review.actions.publishRevision).toBe(false);
    expect(review.actions.activate).toBe(false);
    expect(review.actions.rollback).toBe(false);

    const suspended = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      scanPassedAfterSuspension: true,
      ...reviewer,
    });
    expect(suspended.actions.resume).toBe(true);
    expect(suspended.actions.archive).toBe(false);
    expect(suspended.actions.restore).toBe(false);
  });

  it('rollback needs a PREVIOUS target and super admin permission, and stays suspended', () => {
    const noTarget = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      ...superAdmin,
    });
    expect(noTarget.actions.rollback).toBe(false);
    expect(noTarget.reasons.rollback).toMatch(/PREVIOUS/);

    const withTarget = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      rollbackTargets: [
        { versionId: 'v1', version: '1.0.0', passedAt: '2026-01-01T00:00:00Z' },
      ],
      ...superAdmin,
    });
    expect(withTarget.actions.rollback).toBe(true);
    expect(withTarget.targets.rollback).toHaveLength(1);
  });

  it('delete revision only from a DRAFT revision row, never while a release is in flight', () => {
    const ready = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'DRAFT',
      ...owner,
    });
    expect(ready.actions.deleteRevision).toBe(true);

    const inReview = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'PENDING_REVIEW',
      ...owner,
    });
    expect(inReview.actions.deleteRevision).toBe(false);
    expect(inReview.reasons.deleteRevision).toMatch(/DRAFT/);

    const inFlight = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'DRAFT',
      assemblyInFlight: true,
      ...owner,
    });
    expect(inFlight.actions.deleteRevision).toBe(false);
    expect(inFlight.reasons.deleteRevision).toMatch(/release/i);
  });

  it('delete app only while DRAFT and no version moved past DRAFT', () => {
    const freshDraft = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'DRAFT',
      ...owner,
    });
    expect(freshDraft.actions.deleteApp).toBe(true);

    const pastDraft = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'DRAFT',
      hasVersionPastDraft: true,
      ...owner,
    });
    expect(pastDraft.actions.deleteApp).toBe(false);

    const live = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'ACTIVE',
      ...owner,
    });
    expect(live.actions.deleteApp).toBe(false);
  });

  it('archive, restore and purge are reserved to super admin', () => {
    const archived = computeAllowedActions({
      appStatus: 'ARCHIVED',
      ...superAdmin,
    });
    expect(archived.actions.restore).toBe(true);
    expect(archived.actions.purge).toBe(true);
    expect(archived.actions.view).toBe(true);
    expect(archived.actions.edit).toBe(false);

    const live = computeAllowedActions({ appStatus: 'LIVE', stage: 'ACTIVE', ...superAdmin });
    expect(live.actions.archive).toBe(true);
    expect(live.actions.suspend).toBe(true);

    const reviewerLive = computeAllowedActions({ appStatus: 'LIVE', stage: 'ACTIVE', ...reviewer });
    expect(reviewerLive.actions.suspend).toBe(true);
    expect(reviewerLive.actions.archive).toBe(false);
  });

  it('staff never mutates and cannot sandbox an archived app', () => {
    const draft = computeAllowedActions({ appStatus: 'DRAFT', stage: 'DRAFT', ...staff });
    expect(draft.actions.view).toBe(true);
    expect(draft.actions.edit).toBe(false);
    expect(draft.actions.submit).toBe(false);
    expect(draft.actions.deleteApp).toBe(false);
    expect(draft.actions.approve).toBe(false);

    const archived = computeAllowedActions({ appStatus: 'ARCHIVED', ...staff });
    expect(archived.actions.view).toBe(true);
    expect(archived.actions.sandbox).toBe(false);
    expect(archived.actions.restore).toBe(false);
  });

  it('reports the phase and the rollback picker payload', () => {
    expect(
      computeAllowedActions({ appStatus: 'LIVE', stage: 'ACTIVE', ...staff }).phase,
    ).toBe('live');
    expect(
      computeAllowedActions({ appStatus: 'SUSPENDED', stage: 'ACTIVE', ...staff }).phase,
    ).toBe('suspended');
    expect(
      computeAllowedActions({ appStatus: 'DRAFT', stage: 'TESTING', ...staff }).phase,
    ).toBe('testing');
    expect(
      computeAllowedActions({ appStatus: 'DRAFT', stage: 'READY_TO_PUBLISH', ...staff })
        .phase,
    ).toBe('ready-to-publish');
    expect(
      computeAllowedActions({ appStatus: 'ARCHIVED', ...staff }).phase,
    ).toBe('archived');
  });
});
