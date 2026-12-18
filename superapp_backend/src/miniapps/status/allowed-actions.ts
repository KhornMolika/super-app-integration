import { MiniAppAccess } from '../access/miniapp-access.policy';
import { IN_PROGRESS_STAGES } from './app-status';

/**
 * What a caller may do with one app, in one place.
 *
 * `GET /miniapps/:id/allowed-actions` returns exactly this shape; the
 * Backoffice renders buttons from it and never re-derives a rule. Gates are
 * evaluated from `appStatus` and the version stage only — never from the
 * `lifecycleStatus` / `availabilityStatus` shims.
 *
 * No Nest imports: the controller supplies the caller's level and permissions,
 * the helper stays a pure function so the role × status matrix is unit-tested.
 */

export const MINIAPP_ACTIONS = [
  'view',
  'sandbox',
  'edit',
  'editContact',
  'submit',
  'revertToDraft',
  'deleteRevision',
  'deleteApp',
  'requestRollback',
  'cancelRollbackRequest',
  'passTesting',
  'failTesting',
  'approve',
  'requestChanges',
  'rebuildTestBuild',
  'suspend',
  'resume',
  'requestArchive',
  'decideArchive',
  'rollback',
  'decideRollback',
  'publishRevision',
  'activate',
  'archive',
  'restore',
  'purge',
  'downloadTestApk',
] as const;

export type MiniAppAction = (typeof MINIAPP_ACTIONS)[number];

export type AllowedActionMap = Record<MiniAppAction, boolean>;

export type AllowedActionsPhase =
  | 'draft'
  | 'review'
  | 'changes-requested'
  | 'testing'
  | 'ready-to-publish'
  | 'live'
  | 'suspended'
  | 'archived';

/** A version the rollback picker may offer: PREVIOUS with a passed scan. */
export interface RollbackTarget {
  versionId: string;
  version: string;
  passedAt: string;
}

/** How the editor may be opened for the app: in place, as a new row, or not. */
export type EditScope = 'editable' | 'new-version' | 'locked';

export interface AllowedActionsInput {
  /** `mini_apps.status`; absent means DRAFT, like the column default. */
  appStatus?: string | null;
  /** Stage of the working row (revision for a live app, working row otherwise). */
  stage?: string | null;
  integrationMethod?: string | null;
  /** A version was, or is, served by a phone. */
  everLive?: boolean;
  hasActiveVersion?: boolean;
  hasWorkingRow?: boolean;
  /** Any version row already left DRAFT. Blocks delete-app. */
  hasVersionPastDraft?: boolean;
  archiveRequested?: boolean;
  rollbackRequested?: boolean;
  /**
   * True when the open rollback request was made by the current caller (or
   * carries no requester id in legacy data). Cancel is an own-request action;
   * another maintainer still sees the request as open and cannot cancel it.
   */
  rollbackRequestedByMe?: boolean;
  /** Latest scan of the row `stage` belongs to passed. */
  scanPassed?: boolean;
  /** Serving version has a PASSED scan after `suspendedAt`. */
  scanPassedAfterSuspension?: boolean;
  /** `shippedReleaseVersion` on the ACTIVE row (compiled apps). */
  shippedReleaseVersion?: string | null;
  buildStatus?: string | null;
  /** A release assembly for this app/version is not released yet. */
  assemblyInFlight?: boolean;
  /** A scan or build for the pending revision is QUEUED/RUNNING. */
  hasRunningJob?: boolean;
  rollbackTargets?: RollbackTarget[];
  /** `MiniAppAccess` level on this app. */
  accessLevel?: number;
  /** `effectivePermissions()`; null means unrestricted (SUPER_ADMIN). */
  permissions?: ReadonlySet<string> | null;
  isSuperAdmin?: boolean;
  /**
   * PLATFORM_ADMIN or SUPER_ADMIN. Platform reviewers handle approve, request
   * changes, testing (pass/fail/rebuild), suspend/resume and publishing;
   * requester-only workflow actions (submit, revert, request rollback) stay
   * with the app's developers and organization admins.
   */
  isPlatformReviewer?: boolean;
}

export interface AllowedActionsResult {
  phase: AllowedActionsPhase;
  actions: AllowedActionMap;
  reasons: Partial<Record<MiniAppAction, string>>;
  edit: { info: EditScope; config: EditScope };
  targets: { rollback: RollbackTarget[] };
}

const up = (v: unknown): string =>
  typeof v === 'string' ? v.trim().toUpperCase() : '';

const COMPILED_METHODS = new Set(['FLUTTER_PACKAGE', 'NATIVE_SDK']);

/** Requester-only stages where Revert to draft is offered (QA guide). */
const REVERTABLE_STAGES = new Set<string>([
  'PENDING_REVIEW',
  'CHANGES_REQUESTED',
  'TESTING',
]);

/** Stages a debug/sandbox viewer may open. */
const SANDBOX_STAGES = new Set<string>([
  'TESTING',
  'READY_TO_PUBLISH',
  'ACTIVE',
]);

function phaseOf(appStatus: string, stage: string): AllowedActionsPhase {
  if (appStatus === 'ARCHIVED') return 'archived';
  if (appStatus === 'SUSPENDED') return 'suspended';
  if (appStatus === 'LIVE') return 'live';
  switch (stage) {
    case 'PENDING_REVIEW':
      return 'review';
    case 'CHANGES_REQUESTED':
      return 'changes-requested';
    case 'TESTING':
      return 'testing';
    case 'READY_TO_PUBLISH':
      return 'ready-to-publish';
    default:
      return 'draft';
  }
}

/**
 * The single source of truth for action availability.
 *
 * Structural rules (state, permission, per-app access) are all evaluated here;
 * a controller only collects the inputs.
 */
export function computeAllowedActions(
  input: AllowedActionsInput = {},
): AllowedActionsResult {
  const appStatus = up(input.appStatus) || 'DRAFT';
  const stage = up(input.stage);
  const permissions = input.permissions ?? null;
  const unrestricted = input.isSuperAdmin === true || permissions === null;
  const can = (permission: string) =>
    unrestricted || Boolean(permissions?.has(permission));

  const level = input.accessLevel ?? MiniAppAccess.NONE;
  const isAdmin = level >= MiniAppAccess.ADMIN;
  const isEditor = level >= MiniAppAccess.EDIT;
  const isMaintainer = level >= MiniAppAccess.MAINTAIN;
  const isOwner = level >= MiniAppAccess.OWN;
  const canView = level >= MiniAppAccess.VIEW;

  const isLive = appStatus === 'LIVE';
  const isSuspended = appStatus === 'SUSPENDED';
  const isArchived = appStatus === 'ARCHIVED';
  const isServed = isLive || isSuspended;
  const isWorking = IN_PROGRESS_STAGES.includes(stage);
  const compiled = COMPILED_METHODS.has(up(input.integrationMethod));
  const hasTargets = (input.rollbackTargets ?? []).length > 0;
  const scanPassed = input.scanPassed === true;
  const requesterActions = input.isPlatformReviewer !== true;
  const platformReviewer = input.isPlatformReviewer === true && isAdmin;
  const canTest =
    (requesterActions && can('miniapp:update') && isEditor) ||
    (platformReviewer && can('miniapp:approve'));

  // Only requesters may edit drafts/versions. Platform Admin and Super Admin
  // are view-only on DRAFT apps and DRAFT versions/revisions.
  const edit =
    requesterActions &&
    can('miniapp:update') &&
    isEditor &&
    !isArchived &&
    (stage === 'DRAFT' || (isServed && !isWorking));

  // Contact & notification routing (support email, Telegram chat ID) is not
  // part of the versioned app configuration. Requesters may update it while
  // the app exists, except while a served app has a working revision that is
  // not its editable DRAFT.
  const editContact =
    requesterActions &&
    can('miniapp:update') &&
    isEditor &&
    !isArchived &&
    (!isServed || stage === 'DRAFT' || !isWorking);

  const actions: AllowedActionMap = {
    view: canView,
    // Live apps keep sandbox preview even while a new revision is being edited;
    // suspended/archived apps do not (QA guide). Unreleased apps only once the
    // version reaches Testing / Ready to publish.
    sandbox:
      canView &&
      !isArchived &&
      !isSuspended &&
      (isLive || SANDBOX_STAGES.has(stage)),
    // The test APK is a Testing-stage artifact only.
    downloadTestApk:
      canView && !isArchived && compiled && stage === 'TESTING',

    edit,
    editContact,
    submit:
      requesterActions &&
      can('miniapp:update') &&
      isEditor &&
      stage === 'DRAFT',
    revertToDraft:
      requesterActions &&
      can('miniapp:update') &&
      isEditor &&
      REVERTABLE_STAGES.has(stage),

    deleteRevision:
      requesterActions &&
      can('miniapp:update') &&
      isMaintainer &&
      isServed &&
      stage === 'DRAFT' &&
      input.assemblyInFlight !== true &&
      input.hasRunningJob !== true,
    deleteApp:
      requesterActions &&
      can('miniapp:update') &&
      isOwner &&
      appStatus === 'DRAFT' &&
      input.hasVersionPastDraft !== true &&
      input.hasRunningJob !== true,

    requestRollback:
      requesterActions &&
      can('miniapp:update') &&
      isMaintainer &&
      isServed &&
      hasTargets &&
      input.rollbackRequested !== true,
    cancelRollbackRequest:
      requesterActions &&
      can('miniapp:update') &&
      isMaintainer &&
      input.rollbackRequested === true &&
      input.rollbackRequestedByMe !== false,

    passTesting:
      canTest &&
      stage === 'TESTING' &&
      (!compiled || up(input.buildStatus) !== 'FAILED'),
    failTesting: canTest && stage === 'TESTING',

    approve:
      can('miniapp:approve') && isAdmin && stage === 'PENDING_REVIEW' && scanPassed,
    requestChanges:
      can('miniapp:approve') && isAdmin && stage === 'PENDING_REVIEW',
    rebuildTestBuild:
      can('miniapp:approve') &&
      isAdmin &&
      compiled &&
      stage === 'TESTING',

    suspend: can('miniapp:suspend') && isAdmin && isLive,
    resume:
      can('miniapp:suspend') &&
      isAdmin &&
      isSuspended &&
      input.scanPassedAfterSuspension === true &&
      (!compiled || Boolean(input.shippedReleaseVersion)),
    // Archive is the single archive action for Platform Admin and Super Admin.
    // Request Archive / Decide Archive are no longer offered in the UI.
    requestArchive: false,
    decideArchive: false,

    rollback:
      can('miniapp:rollback') && isAdmin && isServed && hasTargets,
    decideRollback:
      can('miniapp:rollback') &&
      isAdmin &&
      input.rollbackRequested === true,

    publishRevision:
      can('miniapp:publish') && isAdmin && isServed && stage === 'READY_TO_PUBLISH' && scanPassed,
    activate:
      can('miniapp:publish') &&
      isAdmin &&
      appStatus === 'DRAFT' &&
      stage === 'READY_TO_PUBLISH' &&
      scanPassed,

    // Platform Admin and Super Admin archive Live or Suspended apps directly.
    archive: can('miniapp:suspend') && isAdmin && isServed,
    restore: input.isSuperAdmin === true && isAdmin && isArchived,
    purge: input.isSuperAdmin === true && isAdmin && isArchived,
  };

  const reasons: Partial<Record<MiniAppAction, string>> = {};
  const block = (action: MiniAppAction, reason: string) => {
    if (!actions[action]) reasons[action] = reason;
  };

  if (!requesterActions) {
    block('edit', 'Platform reviewers can view drafts and draft versions but cannot edit them.');
    block('deleteRevision', 'Only the app owner or organization admin can delete draft versions.');
    block('deleteApp', 'Only the app owner or organization admin can delete draft apps.');
    block('submit', 'Only the app requester can submit versions.');
    block('revertToDraft', 'Only the app requester can revert versions.');
    block('requestRollback', 'Platform reviewers decide rollback requests.');
    block('cancelRollbackRequest', 'Only the requester who opened the rollback request can cancel it.');
    if (!can('miniapp:approve')) {
      block('passTesting', 'Your role cannot pass testing.');
      block('failTesting', 'Your role cannot fail testing.');
    }
  } else if (!can('miniapp:update')) {
    block('edit', 'Your role cannot edit MiniApps.');
    block('submit', 'Your role cannot submit versions.');
    block('revertToDraft', 'Your role cannot revert versions.');
    block('deleteRevision', 'Your role cannot delete revisions.');
    block('deleteApp', 'Your role cannot delete MiniApps.');
    block('requestRollback', 'Your role cannot request a rollback.');
    block('passTesting', 'Your role cannot pass testing.');
    block('failTesting', 'Your role cannot fail testing.');
  } else if (edit === false) {
    block('edit', 'A version is in progress; editing is only allowed in DRAFT.');
  }
  if (!compiled) {
    block('downloadTestApk', 'Test APK download is only available for compiled MiniApps.');
    block('rebuildTestBuild', 'Test builds are only available for compiled MiniApps.');
  }
  if (actions.passTesting === false && stage === 'TESTING' && compiled) {
    block('passTesting', 'The test build failed: run it again before marking testing as passed.');
  }
  if (actions.failTesting === false && stage !== 'TESTING') {
    block('failTesting', 'Only a version in TESTING can fail testing.');
  }
  if (actions.submit === false) {
    block('submit', 'Only a DRAFT version can be submitted.');
  }
  if (actions.revertToDraft === false) {
    block('revertToDraft', 'Only a version in review, with changes requested, or in testing can be reverted.');
  }
  if (actions.deleteRevision === false && isServed) {
    block(
      'deleteRevision',
      input.assemblyInFlight === true
        ? 'A Super App release assembly is in flight.'
        : 'Revert the revision to DRAFT before deleting it.',
    );
  }
  if (actions.deleteApp === false && appStatus === 'DRAFT') {
    block('deleteApp', 'A version has already moved past DRAFT.');
  }
  if (actions.suspend === false) {
    block('suspend', 'Only a LIVE app can be suspended.');
  }
  if (actions.resume === false && isSuspended) {
    block(
      'resume',
      compiled && !input.shippedReleaseVersion
        ? 'The active version is not in a shipped Super App release yet.'
        : 'The serving version needs a security scan that passed after the suspension.',
    );
  }
  if (actions.requestChanges === false) {
    block('requestChanges', 'The version is not awaiting review.');
  }
  if (
    actions.approve === false &&
    stage === 'PENDING_REVIEW' &&
    can('miniapp:approve') &&
    isAdmin
  ) {
    block('approve', 'The version scan has not passed.');
  }
  if (actions.publishRevision === false && isServed && stage === 'READY_TO_PUBLISH') {
    block(
      'publishRevision',
      scanPassed ? 'The app is not in a publishable state.' : 'The revision scan has not passed.',
    );
  }
  if (actions.activate === false && appStatus === 'DRAFT' && stage === 'READY_TO_PUBLISH') {
    block(
      'activate',
      scanPassed ? 'The app is not in an activatable state.' : 'The version scan has not passed.',
    );
  }
  if (actions.rollback === false && isServed) {
    block(
      'rollback',
      hasTargets
        ? 'Your role cannot roll back versions.'
        : 'No PREVIOUS version with a passed scan.',
    );
  }
  if (actions.requestRollback === false && isServed) {
    block(
      'requestRollback',
      hasTargets ? 'A rollback request is already open.' : 'No PREVIOUS version with a passed scan.',
    );
  }

  const editScope: EditScope =
    edit === false ? 'locked' : stage === 'DRAFT' ? 'editable' : 'new-version';

  return {
    phase: phaseOf(appStatus, stage),
    actions,
    reasons,
    edit: { info: editScope, config: editScope },
    targets: { rollback: input.rollbackTargets ?? [] },
  };
}
