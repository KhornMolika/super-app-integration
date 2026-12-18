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
  'accessLevel' | 'permissions' | 'isSuperAdmin' | 'isPlatformReviewer'
> = {
  accessLevel: MiniAppAccess.ADMIN,
  permissions: permissions('miniapp:read', 'miniapp:approve', 'miniapp:suspend'),
  isSuperAdmin: false,
  isPlatformReviewer: true,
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
  'accessLevel' | 'permissions' | 'isSuperAdmin' | 'isPlatformReviewer'
> = {
  accessLevel: MiniAppAccess.ADMIN,
  permissions: null,
  isSuperAdmin: true,
  isPlatformReviewer: true,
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
    expect(suspended.actions.archive).toBe(true);
    expect(suspended.actions.requestArchive).toBe(false);
    expect(suspended.actions.decideArchive).toBe(false);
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

  it('platform admin and super admin get only Archive; restore and purge stay super admin', () => {
    const archived = computeAllowedActions({
      appStatus: 'ARCHIVED',
      ...superAdmin,
    });
    expect(archived.actions.restore).toBe(true);
    expect(archived.actions.purge).toBe(true);
    expect(archived.actions.view).toBe(true);
    expect(archived.actions.edit).toBe(false);

    for (const actor of [reviewer, superAdmin]) {
      for (const appStatus of ['LIVE', 'SUSPENDED']) {
        const served = computeAllowedActions({
          appStatus,
          stage: 'ACTIVE',
          ...actor,
        });
        expect(served.actions.archive).toBe(true);
        expect(served.actions.requestArchive).toBe(false);
        expect(served.actions.decideArchive).toBe(false);
      }
    }

    const live = computeAllowedActions({ appStatus: 'LIVE', stage: 'ACTIVE', ...superAdmin });
    expect(live.actions.archive).toBe(true);
    expect(live.actions.suspend).toBe(true);

    const reviewerLive = computeAllowedActions({ appStatus: 'LIVE', stage: 'ACTIVE', ...reviewer });
    expect(reviewerLive.actions.suspend).toBe(true);
    expect(reviewerLive.actions.archive).toBe(true);
    expect(reviewerLive.actions.requestArchive).toBe(false);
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

  it('keeps requester-only actions off platform reviewers', () => {
    const reviewerPending = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'PENDING_REVIEW',
      scanPassed: true,
      ...reviewer,
    });
    expect(reviewerPending.actions.approve).toBe(true);
    expect(reviewerPending.actions.requestChanges).toBe(true);
    expect(reviewerPending.actions.revertToDraft).toBe(false);
    expect(reviewerPending.actions.submit).toBe(false);

    const superPending = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'PENDING_REVIEW',
      scanPassed: true,
      ...superAdmin,
    });
    expect(superPending.actions.approve).toBe(true);
    expect(superPending.actions.requestChanges).toBe(true);
    expect(superPending.actions.revertToDraft).toBe(false);
    expect(superPending.actions.submit).toBe(false);

    const requesterPending = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'PENDING_REVIEW',
      scanPassed: true,
      ...developer,
    });
    expect(requesterPending.actions.revertToDraft).toBe(true);
    expect(requesterPending.actions.approve).toBe(false);

    const superTesting = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'TESTING',
      integrationMethod: 'FLUTTER_PACKAGE',
      ...superAdmin,
    });
    expect(superTesting.actions.passTesting).toBe(true);
    expect(superTesting.actions.failTesting).toBe(true);
    expect(superTesting.actions.revertToDraft).toBe(false);
    expect(superTesting.actions.rebuildTestBuild).toBe(true);

    const webviewTesting = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'TESTING',
      integrationMethod: 'WEBVIEW',
      accessLevel: MiniAppAccess.ADMIN,
      permissions: permissions('miniapp:read', 'miniapp:approve', 'miniapp:suspend'),
      isSuperAdmin: false,
      isPlatformReviewer: true,
    });
    expect(webviewTesting.actions.sandbox).toBe(true);
    expect(webviewTesting.actions.rebuildTestBuild).toBe(false);
    expect(webviewTesting.actions.downloadTestApk).toBe(false);

    const webviewRequester = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'TESTING',
      integrationMethod: 'WEBVIEW',
      ...developer,
    });
    expect(webviewRequester.actions.passTesting).toBe(true);
    expect(webviewRequester.actions.failTesting).toBe(true);
    expect(webviewRequester.actions.downloadTestApk).toBe(false);

    const flutterRequester = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'TESTING',
      integrationMethod: 'FLUTTER_PACKAGE',
      ...developer,
    });
    expect(flutterRequester.actions.downloadTestApk).toBe(true);

    const failedBuildRequester = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'TESTING',
      integrationMethod: 'FLUTTER_PACKAGE',
      buildStatus: 'FAILED',
      ...developer,
    });
    expect(failedBuildRequester.actions.passTesting).toBe(false);
    expect(failedBuildRequester.actions.failTesting).toBe(true);

    const failedLegacyBuildWebview = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'TESTING',
      integrationMethod: 'WEBVIEW',
      buildStatus: 'FAILED',
      ...developer,
    });
    expect(failedLegacyBuildWebview.actions.passTesting).toBe(true);
  });

  it('matches the QA guide for method, revision and suspended-app edge cases', () => {
    const liveDraftRevision = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      ...owner,
    });
    expect(liveDraftRevision.actions.sandbox).toBe(true);
    expect(liveDraftRevision.actions.deleteRevision).toBe(true);

    const liveDraftRevisionBuilding = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      hasRunningJob: true,
      ...owner,
    });
    expect(liveDraftRevisionBuilding.actions.deleteRevision).toBe(false);

    const suspended = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      integrationMethod: 'WEBVIEW',
      ...developer,
    });
    expect(suspended.actions.sandbox).toBe(false);
    expect(suspended.actions.edit).toBe(true);

    const liveCompiled = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'ACTIVE',
      integrationMethod: 'FLUTTER_PACKAGE',
      ...developer,
    });
    expect(liveCompiled.actions.sandbox).toBe(true);
    expect(liveCompiled.actions.downloadTestApk).toBe(false);

    const testingRequester = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'TESTING',
      integrationMethod: 'WEBVIEW',
      ...developer,
    });
    expect(testingRequester.actions.passTesting).toBe(true);
    expect(testingRequester.actions.failTesting).toBe(true);
    expect(testingRequester.actions.revertToDraft).toBe(true);

    const readyRequester = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'READY_TO_PUBLISH',
      integrationMethod: 'FLUTTER_PACKAGE',
      ...developer,
    });
    expect(readyRequester.actions.revertToDraft).toBe(false);
    expect(readyRequester.actions.sandbox).toBe(true);
    expect(readyRequester.actions.downloadTestApk).toBe(false);

    const testingReviewer = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'TESTING',
      integrationMethod: 'FLUTTER_PACKAGE',
      ...reviewer,
    });
    expect(testingReviewer.actions.passTesting).toBe(true);
    expect(testingReviewer.actions.failTesting).toBe(true);
    expect(testingReviewer.actions.rebuildTestBuild).toBe(true);
    expect(testingReviewer.actions.downloadTestApk).toBe(true);

    const readyReviewer = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'READY_TO_PUBLISH',
      integrationMethod: 'FLUTTER_PACKAGE',
      ...reviewer,
    });
    expect(readyReviewer.actions.rebuildTestBuild).toBe(false);
    expect(readyReviewer.actions.downloadTestApk).toBe(false);

    const liveActiveSuper = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'ACTIVE',
      integrationMethod: 'WEBVIEW',
      ...superAdmin,
    });
    expect(liveActiveSuper.actions.edit).toBe(false);
    expect(liveActiveSuper.actions.sandbox).toBe(true);

    const liveWithDraftRevisionSuper = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      ...superAdmin,
    });
    expect(liveWithDraftRevisionSuper.actions.archive).toBe(true);
    expect(liveWithDraftRevisionSuper.actions.edit).toBe(false);
    expect(liveWithDraftRevisionSuper.actions.deleteRevision).toBe(false);

    const liveActiveRequester = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'ACTIVE',
      integrationMethod: 'WEBVIEW',
      ...owner,
    });
    expect(liveActiveRequester.actions.edit).toBe(true);

    const suspendedNoRequestSuper = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      integrationMethod: 'WEBVIEW',
      ...superAdmin,
    });
    expect(suspendedNoRequestSuper.actions.archive).toBe(true);
    expect(suspendedNoRequestSuper.actions.requestArchive).toBe(false);
    expect(suspendedNoRequestSuper.actions.decideArchive).toBe(false);

    const suspendedRequestSuper = computeAllowedActions({
      appStatus: 'SUSPENDED',
      stage: 'ACTIVE',
      integrationMethod: 'WEBVIEW',
      archiveRequested: true,
      ...superAdmin,
    });
    expect(suspendedRequestSuper.actions.requestArchive).toBe(false);
    expect(suspendedRequestSuper.actions.decideArchive).toBe(false);
    expect(suspendedRequestSuper.actions.archive).toBe(true);

    const otherUsersRollbackRequest = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'ACTIVE',
      integrationMethod: 'WEBVIEW',
      rollbackRequested: true,
      rollbackRequestedByMe: false,
      ...developer,
    });
    expect(otherUsersRollbackRequest.actions.cancelRollbackRequest).toBe(false);
  });

  it('platform admin and super admin are view-only on draft apps and draft versions', () => {
    for (const actor of [reviewer, superAdmin]) {
      const draft = computeAllowedActions({
        appStatus: 'DRAFT',
        stage: 'DRAFT',
        integrationMethod: 'WEBVIEW',
        ...actor,
      });
      expect(draft.actions.view).toBe(true);
      expect(draft.actions.edit).toBe(false);
      expect(draft.actions.deleteApp).toBe(false);
      expect(draft.actions.submit).toBe(false);
      expect(draft.actions.revertToDraft).toBe(false);

      const liveDraftRevision = computeAllowedActions({
        appStatus: 'LIVE',
        stage: 'DRAFT',
        integrationMethod: 'WEBVIEW',
        ...actor,
      });
      expect(liveDraftRevision.actions.view).toBe(true);
      expect(liveDraftRevision.actions.edit).toBe(false);
      expect(liveDraftRevision.actions.deleteRevision).toBe(false);
      expect(liveDraftRevision.actions.sandbox).toBe(true);
      expect(liveDraftRevision.actions.publishRevision).toBe(false);
      expect(liveDraftRevision.actions.rollback).toBe(false);
      expect(liveDraftRevision.actions.requestRollback).toBe(false);
    }

    const liveDraftRevisionReviewer = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      ...reviewer,
    });
    expect(liveDraftRevisionReviewer.actions.suspend).toBe(true);
    expect(liveDraftRevisionReviewer.actions.archive).toBe(true);
    expect(liveDraftRevisionReviewer.actions.requestArchive).toBe(false);

    const requesterDraft = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      ...owner,
    });
    expect(requesterDraft.actions.edit).toBe(true);
    expect(requesterDraft.actions.deleteApp).toBe(true);

    const requesterLiveDraftRevision = computeAllowedActions({
      appStatus: 'LIVE',
      stage: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      ...owner,
    });
    expect(requesterLiveDraftRevision.actions.edit).toBe(true);
    expect(requesterLiveDraftRevision.actions.deleteRevision).toBe(true);
  });

  it('gives the blocked-approve reason only to reviewers who can approve', () => {
    for (const reviewerActor of [reviewer, superAdmin]) {
      const blocked = computeAllowedActions({
        appStatus: 'DRAFT',
        stage: 'PENDING_REVIEW',
        scanPassed: false,
        ...reviewerActor,
      });
      expect(blocked.actions.approve).toBe(false);
      expect(blocked.actions.requestChanges).toBe(true);
      expect(blocked.reasons.approve).toBe('The version scan has not passed.');
    }

    const requesterBlocked = computeAllowedActions({
      appStatus: 'DRAFT',
      stage: 'PENDING_REVIEW',
      scanPassed: false,
      ...developer,
    });
    expect(requesterBlocked.actions.approve).toBe(false);
    expect(requesterBlocked.reasons.approve).toBeUndefined();
  });

  it('owner and org admin can view, edit, submit and delete a DRAFT app with a DRAFT version', () => {
    const orgAdmin = {
      accessLevel: MiniAppAccess.ADMIN,
      permissions: permissions(
        'miniapp:read',
        'miniapp:update',
        'miniapp:submit',
        'miniapp:delete',
      ),
      isSuperAdmin: false,
    };
    for (const actor of [owner, orgAdmin]) {
      const draft = computeAllowedActions({
        appStatus: 'DRAFT',
        stage: 'DRAFT',
        integrationMethod: 'DEEP_LINK',
        hasVersionPastDraft: false,
        hasRunningJob: false,
        ...actor,
      });
      expect(draft.actions.view).toBe(true);
      expect(draft.actions.edit).toBe(true);
      expect(draft.actions.submit).toBe(true);
      expect(draft.actions.deleteApp).toBe(true);
      expect(draft.actions.deleteRevision).toBe(false);
    }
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
