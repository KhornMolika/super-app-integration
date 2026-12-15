/**
 * Which mini apps a Super App build bundles. One rule for every list the build
 * reads (Flutter packages, Native SDKs, Git credentials).
 *
 *   Test build (debug)  apps users already have (ACTIVE), apps under test
 *                       (TESTING, TEST_PASSED) and the app whose test build is
 *                       running now (APPROVED + build in progress).
 *   Release build       ACTIVE only: what production users may get.
 *
 * Left out of every build: drafts, apps in review, rejected or archived apps,
 * an APPROVED app whose test build failed or never started (it would otherwise
 * ride along in, and can break, everyone else's build), and apps whose security
 * scan failed. Suspended apps stay in: suspension is the runtime gate, so
 * Resume works without a new build.
 */

export type SuperAppBuildType = 'debug' | 'release';

/**
 * Older Jenkins jobs do not send the build type. Default to the test build:
 * its list is a superset of the release list, so nothing a build needed before
 * goes missing.
 */
export function parseBuildType(value: unknown): SuperAppBuildType {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return v === 'release' ? 'release' : 'debug';
}

/** Lifecycle stages a build may include (then filtered by buildExclusionReason). */
const TEST_BUILD_STAGES = [
  'BUILDING',
  'TESTING',
  'READY_TO_PUBLISH',
  'ACTIVE',
];
const RELEASE_BUILD_STAGES = ['ACTIVE'];

export function buildStagesFor(type: SuperAppBuildType): string[] {
  return type === 'release' ? RELEASE_BUILD_STAGES : TEST_BUILD_STAGES;
}

/**
 * mini_apps.status values a build reads candidates from: everything but
 * archived. Which of them a build takes is the stage (inBuildStages, after
 * the runs are attached: a running test build shows as BUILDING).
 */
export const BUILD_CANDIDATE_STATUSES = ['DRAFT', 'LIVE', 'SUSPENDED'];

const BUILD_IN_PROGRESS = new Set(['BUILDING', 'RUNNING', 'QUEUED']);

/**
 * A compiled app approved for testing stays PENDING_REVIEW while its test build
 * runs (it only moves to TESTING when the build succeeds). The test build must
 * bundle that app/revision, but only while the build is actually in progress.
 */
export function isPendingReviewBuildInProgress(
  app: { lifecycleStatus?: string | null; buildStatus?: string | null },
  type: SuperAppBuildType,
): boolean {
  return (
    type === 'debug' &&
    String(app.lifecycleStatus || '').toUpperCase() === 'PENDING_REVIEW' &&
    BUILD_IN_PROGRESS.has(String(app.buildStatus || '').toUpperCase())
  );
}

/** The app's stage is one this build type takes. */
export function inBuildStages(
  app: { lifecycleStatus?: string | null; buildStatus?: string | null },
  type: SuperAppBuildType,
): boolean {
  const stage = String(app.lifecycleStatus || '').toUpperCase();
  return (
    buildStagesFor(type).includes(stage) ||
    isPendingReviewBuildInProgress(app, type)
  );
}

/** Approved but not yet tested: only included while its own test build runs. */
const AWAITING_TEST_BUILD = new Set([
  'BUILDING',
]);

export interface BuildCandidate {
  lifecycleStatus?: string | null;
  buildStatus?: string | null;
  validationStatus?: string | null;
}

/**
 * Why an app (already in one of buildStagesFor(type)) stays out of this build,
 * or null when it is included. The reason goes into the build log.
 */
export function buildExclusionReason(
  app: BuildCandidate,
  type: SuperAppBuildType,
): string | null {
  const stage = String(app.lifecycleStatus || '').toUpperCase();
  const approvalBuild = isPendingReviewBuildInProgress(app, type);
  if (!buildStagesFor(type).includes(stage) && !approvalBuild) {
    return `${stage || 'no'} stage is not part of a ${type === 'release' ? 'release' : 'test'} build`;
  }

  // A live app stays until someone suspends or archives it: a failed rescan
  // must not silently remove it from users' Super App. (validationStatus is the
  // app's own latest scan; a pending revision's scan is kept apart.)
  if (stage === 'ACTIVE') return null;

  if (String(app.validationStatus || '').toUpperCase() === 'FAILED') {
    return 'security scan failed';
  }

  if (approvalBuild) return null;

  const build = String(app.buildStatus || '').toUpperCase();
  if (AWAITING_TEST_BUILD.has(stage)) {
    if (BUILD_IN_PROGRESS.has(build)) return null;
    return build === 'FAILED'
      ? 'its last test build failed (retry the test build for this app)'
      : 'approved, but its test build has not been started';
  }
  if (stage === 'TESTING' && build === 'FAILED') {
    return 'its last test build failed (retry the test build for this app)';
  }
  return null;
}

const TEST_REVISION_STAGES = new Set([
  'TESTING',
  'READY_TO_PUBLISH',
  'BUILDING',
]);

/**
 * Resolves the effective app payload for a build: in 'debug' builds, a pending
 * revision in test/build stages overrides integrationMethod, integrationConfig,
 * homeWidget, and validationStatus while preserving lifecycleStatus and buildStatus.
 * In 'release' builds, the live app definition is returned untouched.
 */
export function resolveEffectiveDebugApp<T extends Record<string, any>>(
  app: T,
  buildType: SuperAppBuildType,
): T {
  const rev = app?.pendingRevision;
  if (buildType !== 'debug' || !rev) return app;
  const revStage = String(rev.revisionStatus || app.versionStage || '').toUpperCase();
  const buildInProgress = BUILD_IN_PROGRESS.has(String(app.buildStatus || '').toUpperCase());
  const stageMatches =
    TEST_REVISION_STAGES.has(revStage) ||
    ((revStage === 'APPROVED' || revStage === 'PENDING_REVIEW') && buildInProgress);
  if (!stageMatches || String(rev.validationStatus || '').toUpperCase() === 'FAILED') {
    return app;
  }
  return {
    ...app,
    lifecycleStatus: app.lifecycleStatus,
    buildStatus: app.buildStatus,
    integrationMethod: rev.integrationMethod ?? app.integrationMethod,
    integrationConfig: rev.integrationConfig ?? app.integrationConfig,
    homeWidget: rev.homeWidget !== undefined ? rev.homeWidget : app.homeWidget,
    validationStatus: rev.validationStatus ?? app.validationStatus,
  };
}
