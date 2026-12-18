/**
 * Adapter over GET /mini-apps/:id/allowed-actions — the only source of what
 * the UI may show for an app. No rule is re-derived here: every flag below is
 * copied from the server payload (`app.allowedActions`). When the payload is
 * missing nothing destructive is offered.
 *
 * `getMiniAppPhase` without a payload is a display-only fallback (list rows)
 * that reads appStatus / versionStage, never the lifecycleStatus shims.
 */

export type MiniAppPhase =
  | 'draft'
  | 'review'
  | 'changes-requested'
  | 'approved'
  | 'building'
  | 'build-failed'
  | 'testing'
  /** Ready to publish (server phase 'ready-to-publish'). */
  | 'test-passed'
  | 'live'
  | 'suspended'
  | 'archived';

export interface RollbackTarget {
  versionId: string;
  version: string;
  passedAt: string;
}

export interface ServerAllowedActions {
  phase?: string;
  actions?: Record<string, boolean>;
  reasons?: Record<string, string>;
  edit?: { info: 'editable' | 'new-version' | 'locked'; config: 'editable' | 'new-version' | 'locked' };
  targets?: { rollback?: RollbackTarget[] };
}

export interface MiniAppActionSubject {
  /** Server payload from GET /mini-apps/:id/allowed-actions (attached by miniappsApi.getById). */
  allowedActions?: ServerAllowedActions;
  /** Display fallback only (list rows). */
  appStatus?: string;
  versionStage?: string | null;
  integrationMethod?: string;
  ownerId?: string;
  pendingRevision?: unknown;
  archiveRequest?: unknown;
  validationStatus?: string;
}

export interface MiniAppActionUser {
  role?: string;
  userId?: string;
  can: (permission: string) => boolean;
  access?: string;
}

export interface MiniAppAllowedActions {
  phase: MiniAppPhase;
  isLive: boolean;
  isOwner: boolean;
  archiveRequested: boolean;
  scanFailed: boolean;
  // Banner: next step
  submit: boolean;
  approve: boolean;
  requestChanges: boolean;
  /** Removed in the status/action model; always false. */
  reject: boolean;
  startTesting: boolean;
  retryBuild: boolean;
  rebuildTestBuild: boolean;
  passTesting: boolean;
  failTesting: boolean;
  activate: boolean;
  publishRevision: boolean;
  testRevision: boolean;
  needsTestBeforePublish: boolean;
  discardRevision: boolean;
  revertToDraft: boolean;
  resume: boolean;
  decideArchive: boolean;
  restore: boolean;
  // Header menu
  edit: boolean;
  editContact: boolean;
  sandbox: boolean;
  suspend: boolean;
  archive: boolean;
  requestArchive: boolean;
  delete: boolean;
  deletePermanently: boolean;
  rollback: boolean;
  requestRollback: boolean;
  cancelRollbackRequest: boolean;
  decideRollback: boolean;
  downloadTestApk: boolean;
  /** Server reasons for blocked actions, for tooltips/copy. */
  reasons: Partial<Record<string, string>>;
  /** PREVIOUS versions with a PASSED scan, already filtered server-side. */
  rollbackTargets: RollbackTarget[];
  editScopes: { info: string; config: string };
}

function phaseFromServer(phase: string | undefined, app: MiniAppActionSubject): MiniAppPhase {
  switch ((phase || '').toUpperCase()) {
    case 'LIVE':
      return 'live';
    case 'SUSPENDED':
      return 'suspended';
    case 'ARCHIVED':
      return 'archived';
    case 'REVIEW':
      return 'review';
    case 'CHANGES-REQUESTED':
      return 'changes-requested';
    case 'TESTING':
      return 'testing';
    case 'READY-TO-PUBLISH':
      return 'test-passed';
    case 'DRAFT':
      return 'draft';
    default:
      break;
  }
  const status = String(app.appStatus || 'DRAFT').toUpperCase();
  if (status === 'ARCHIVED') return 'archived';
  if (status === 'SUSPENDED') return 'suspended';
  if (status === 'LIVE') return 'live';
  switch (String(app.versionStage || 'DRAFT').toUpperCase()) {
    case 'PENDING_REVIEW':
      return 'review';
    case 'CHANGES_REQUESTED':
      return 'changes-requested';
    case 'TESTING':
      return 'testing';
    case 'READY_TO_PUBLISH':
      return 'test-passed';
    default:
      return 'draft';
  }
}

export function getMiniAppPhase(app: MiniAppActionSubject): MiniAppPhase {
  return phaseFromServer(app.allowedActions?.phase, app);
}

export function canPreviewSandbox(
  app: MiniAppActionSubject,
  phase: MiniAppPhase = getMiniAppPhase(app),
): boolean {
  if (app.allowedActions?.actions) return Boolean(app.allowedActions.actions.sandbox);
  if (phase === 'archived' || phase === 'draft') return false;
  const method = (app.integrationMethod || '').toUpperCase();
  if (method === 'FLUTTER_PACKAGE' || method === 'NATIVE_SDK') {
    return phase === 'testing' || phase === 'test-passed' || phase === 'live';
  }
  return true;
}

export function getAllowedActions(
  app: MiniAppActionSubject,
  user: MiniAppActionUser,
): MiniAppAllowedActions {
  const phase = getMiniAppPhase(app);
  const isOwner = Boolean(user.userId && app.ownerId && user.userId === app.ownerId);
  const archiveRequested = Boolean(app.archiveRequest);
  const scanFailed = String(app.validationStatus || '').toUpperCase() === 'FAILED';
  const p = app.allowedActions;
  const a = p?.actions || {};
  const targets = p?.targets?.rollback || [];

  return {
    phase,
    isLive: phase === 'live',
    isOwner,
    archiveRequested,
    scanFailed,
    submit: Boolean(a.submit),
    approve: Boolean(a.approve),
    requestChanges: Boolean(a.requestChanges),
    reject: false,
    startTesting: Boolean(a.rebuildTestBuild),
    retryBuild: Boolean(a.rebuildTestBuild),
    rebuildTestBuild: Boolean(a.rebuildTestBuild),
    passTesting: Boolean(a.passTesting),
    failTesting: Boolean(a.failTesting),
    activate: Boolean(a.activate),
    publishRevision: Boolean(a.publishRevision),
    testRevision: Boolean(a.rebuildTestBuild),
    needsTestBeforePublish: false,
    discardRevision: Boolean(a.deleteRevision),
    revertToDraft: Boolean(a.revertToDraft),
    resume: Boolean(a.resume),
    decideArchive: Boolean(a.decideArchive),
    restore: Boolean(a.restore),
    edit: Boolean(a.edit),
    editContact: Boolean(a.editContact),
    sandbox: Boolean(a.sandbox),
    suspend: Boolean(a.suspend),
    archive: Boolean(a.archive),
    requestArchive: Boolean(a.requestArchive),
    delete: Boolean(a.deleteApp),
    deletePermanently: Boolean(a.purge),
    rollback: Boolean(a.rollback),
    requestRollback: Boolean(a.requestRollback),
    cancelRollbackRequest: Boolean(a.cancelRollbackRequest),
    decideRollback: Boolean(a.decideRollback),
    downloadTestApk: Boolean(a.downloadTestApk),
    reasons: p?.reasons || {},
    rollbackTargets: targets,
    editScopes: p?.edit || { info: 'locked', config: 'locked' },
  };
}
