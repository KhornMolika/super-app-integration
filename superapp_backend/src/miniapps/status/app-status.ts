/**
 * One status per question (schema master plan, Phase 6).
 *
 *   Can users get the app?          mini_apps.status (AppStatus)
 *   Where is this version in review
 *   and release?                    mini_app_versions.status (VersionStage,
 *                                   then ACTIVE / PREVIOUS / DEPRECATED)
 *   Is a build or scan running?     mini_app_builds / mini_app_scans
 *
 * The old fields (lifecycleStatus, availabilityStatus) are worked out from
 * these with lifecycleOf() and availabilityOf(), and a write of an old value
 * is turned into the new ones with appStatusOf() and stageOfLifecycle(), so
 * existing code and API responses keep their meaning.
 *
 * No imports: the entities use this module.
 */

export enum AppStatus {
  /** Never released. */
  DRAFT = 'DRAFT',
  /** A version is live on phones. */
  LIVE = 'LIVE',
  /** Hidden from phones by an admin; Resume brings it back. */
  SUSPENDED = 'SUSPENDED',
  /** Retired; read-only. A Super Admin can restore it as a draft. */
  ARCHIVED = 'ARCHIVED',
}

/** Working stages of a version on its way to release (mini_app_versions.status). */
export enum VersionStage {
  DRAFT = 'DRAFT',
  PENDING_REVIEW = 'PENDING_REVIEW',
  CHANGES_REQUESTED = 'CHANGES_REQUESTED',
  TESTING = 'TESTING',
  READY_TO_PUBLISH = 'READY_TO_PUBLISH',
}

/** Version row statuses once a version left the working stages. */
export const RELEASED_VERSION_STATUSES = ['ACTIVE', 'PREVIOUS', 'DEPRECATED'] as const;

/** Unified version status values (working stages + released states). */
export const VersionStatus = {
  ...VersionStage,
  ACTIVE: 'ACTIVE',
  PREVIOUS: 'PREVIOUS',
  DEPRECATED: 'DEPRECATED',
} as const;

export type VersionStatusValue = (typeof VersionStatus)[keyof typeof VersionStatus];

export function isWorkingVersionStatus(status: unknown): boolean {
  return typeof status === 'string' && IN_PROGRESS_STAGES.includes(status);
}

export function isReleasedVersionStatus(status: unknown): boolean {
  return typeof status === 'string' && (RELEASED_VERSION_STATUSES as readonly string[]).includes(status);
}

/** Statuses of the version being worked on (an unreleased app's row, or a live app's revision row). */
export const IN_PROGRESS_STAGES: readonly string[] = Object.values(VersionStage);

export function isInProgressStage(status: unknown): boolean {
  return typeof status === 'string' && IN_PROGRESS_STAGES.includes(status);
}

/**
 * The version row being worked on (any stage, DRAFT ... TEST_PASSED): a live
 * app's revision row, or an unreleased app's working row. Rows are expected
 * newest first.
 */
export function revisionRowOf<T extends { status?: string | null }>(rows: T[] | null | undefined): T | undefined {
  if (!Array.isArray(rows)) return undefined;
  return rows.find((r) => isInProgressStage(r.status));
}

/** The row an app serves: its ACTIVE row, else the row being worked on.
 *  When preferTesting is true (debug/sandbox), a TESTING or TEST_PASSED revision takes precedence. */
export function servingRowOf<T extends { status?: string | null }>(
  rows: T[] | null | undefined,
  preferTesting = false,
): T | undefined {
  if (!Array.isArray(rows)) return undefined;
  if (preferTesting) {
    const testing = rows.find((r) => r.status === 'TESTING' || r.status === 'READY_TO_PUBLISH');
    if (testing) return testing;
  }
  return rows.find((r) => r.status === 'ACTIVE') ?? revisionRowOf(rows);
}

const up = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : '');

/**
 * The version stage an old lifecycle value stands for, 'ACTIVE' for a
 * released one, or null when it says nothing about the stage (SUSPENDED,
 * ARCHIVED, unknown).
 */
export function stageOfLifecycle(lifecycle: unknown): VersionStage | 'ACTIVE' | null {
  switch (up(lifecycle)) {
    case '':
    case 'DRAFT':
    case 'QUARANTINE':
      return VersionStage.DRAFT;
    case 'SUBMITTED':
    case 'IN_REVIEW':
    case 'PENDING_REVIEW':
      return VersionStage.PENDING_REVIEW;
    case 'CHANGES_REQUESTED':
    case 'REJECTED':
      return VersionStage.CHANGES_REQUESTED;
    // Approved/Building/Testing all live in TESTING; build run state lives in mini_app_builds
    case 'APPROVED':
    case 'APPROVED_FOR_TESTING':
    case 'BUILDING':
    case 'BUILDING_STAGE_1':
    case 'BUILD_FAILED':
    case 'TESTING':
      return VersionStage.TESTING;
    case 'TEST_PASSED':
    case 'BUILDING_STAGE_2':
    case 'READY_TO_PUBLISH':
      return VersionStage.READY_TO_PUBLISH;
    case 'ACTIVE':
      return 'ACTIVE';
    default:
      return null;
  }
}

/**
 * The app status the old pair (lifecycleStatus, availabilityStatus) stands
 * for. Same rules as the Phase 6 backfill.
 */
export function appStatusOf(lifecycle: unknown, availability: unknown): AppStatus {
  const l = up(lifecycle);
  const a = up(availability);
  if (l === 'ARCHIVED' || l === 'TERMINATED') return AppStatus.ARCHIVED;
  if (l === 'SUSPENDED' || a === 'SUSPENDED') return AppStatus.SUSPENDED;
  if (l === 'ACTIVE' || a === 'PRODUCTION') return AppStatus.LIVE;
  return AppStatus.DRAFT;
}

const BUILD_RUNNING = new Set(['QUEUED', 'BUILDING', 'RUNNING']);

/**
 * The old lifecycle value for an app: its status, the stage of the version
 * it works on (unreleased apps) and whether a version was ever live
 * (suspended apps keep showing ACTIVE, as before). An approved app whose
 * test build runs or failed shows BUILDING / BUILD_FAILED, from its latest
 * build run.
 */
export function lifecycleOf(input: {
  appStatus?: string | null;
  stage?: string | null;
  everLive?: boolean;
  buildStatus?: string | null;
}): string {
  const status = up(input.appStatus);
  if (status === AppStatus.ARCHIVED) return 'ARCHIVED';
  if (status === AppStatus.LIVE) return 'ACTIVE';
  if (status === AppStatus.SUSPENDED && input.everLive) return 'ACTIVE';
  const stage = up(input.stage) || VersionStage.DRAFT;
  if (stage === 'ACTIVE') return 'ACTIVE';
  if (stage === VersionStage.TESTING) {
    const build = up(input.buildStatus);
    if (BUILD_RUNNING.has(build)) return 'BUILDING';
    if (build === 'FAILED') return 'BUILD_FAILED';
  }
  return isInProgressStage(stage) ? stage : VersionStage.DRAFT;
}

/** The old availability value for an app status. */
export function availabilityOf(appStatus: unknown): 'TESTING' | 'PRODUCTION' | 'SUSPENDED' {
  const s = up(appStatus);
  if (s === AppStatus.SUSPENDED || s === AppStatus.ARCHIVED) return 'SUSPENDED';
  if (s === AppStatus.LIVE) return 'PRODUCTION';
  return 'TESTING';
}

/**
 * Which Super App build a phone runs, from its X-Super-App-Build header:
 * 'debug' = a test build (Jenkins MINIAPP_SET test, whatever its Flutter
 * compile mode; the Backoffice sandbox), 'release' = the official build. No
 * header (an older build) counts as release: it sees live apps only.
 */
export type PhoneBuild = 'debug' | 'release';

export function phoneBuildOf(header: unknown): PhoneBuild {
  const v = (Array.isArray(header) ? header[0] : header) as unknown;
  return typeof v === 'string' && ['debug', 'test'].includes(v.trim().toLowerCase()) ? 'debug' : 'release';
}

/** Stages of an unreleased version that test builds carry (including ACTIVE awaiting official release). */
export const TEST_BUILD_STAGES: readonly string[] = [
  VersionStage.TESTING,
  VersionStage.READY_TO_PUBLISH,
  'ACTIVE',
];

/**
 * Whether a phone of this build may list and open the app: the official
 * build only live apps; a test build also apps in testing or test passed.
 */
export function phoneSees(appStatus: unknown, stage: unknown, build: PhoneBuild): boolean {
  const status = up(appStatus);
  if (status === AppStatus.LIVE) return true;
  return build === 'debug' && status === AppStatus.DRAFT && TEST_BUILD_STAGES.includes(up(stage));
}

/**
 * Stage of the version being worked on, straight from the row state:
 * `pendingRevision.revisionStatus` (live app), else `versionStage`, else the
 * serving state. Never reads the `lifecycleStatus` shim.
 */
export function appVersionStage(app: {
  appStatus?: string | null;
  versionStage?: string | null;
  pendingRevision?: any;
} | null | undefined): string {
  const rev = app?.pendingRevision;
  if (rev && typeof rev === 'object') {
    const stage = up(rev.revisionStatus);
    if (stage) return stage;
  }
  const stage = up(app?.versionStage);
  if (stage) return stage;
  const status = up(app?.appStatus);
  return status === AppStatus.LIVE || status === AppStatus.SUSPENDED
    ? 'ACTIVE'
    : VersionStage.DRAFT;
}

/**
 * True while the version being worked on is still in review (before its test
 * build has succeeded). Used by build callbacks: an approval-triggered test
 * build must not move the version to TESTING until the build passes.
 */
export function isPendingReviewVersion(app: {
  pendingRevision?: any;
  versionStage?: string | null;
  appStatus?: string | null;
  lifecycleStatus?: string | null;
} | null | undefined): boolean {
  if (!app) return false;
  const rev = app.pendingRevision;
  if (rev && typeof rev === 'object') {
    const revStatus = up(rev.revisionStatus);
    if (revStatus) return revStatus === VersionStage.PENDING_REVIEW;
  }
  const stage = up(app.versionStage);
  if (stage) return stage === VersionStage.PENDING_REVIEW;
  const lifecycle = up(app.lifecycleStatus);
  const status = up(app.appStatus);
  if (status === AppStatus.LIVE || status === AppStatus.SUSPENDED || status === AppStatus.ARCHIVED) {
    return lifecycle === VersionStage.PENDING_REVIEW;
  }
  return (
    lifecycle === VersionStage.PENDING_REVIEW ||
    lifecycle === 'IN_REVIEW' ||
    lifecycle === 'SUBMITTED'
  );
}

/** Live on phones (not suspended or archived). */
export function isLiveStatus(appStatus: unknown): boolean {
  return up(appStatus) === AppStatus.LIVE;
}
