import React from 'react';
import {
  normalizeSecurityFinding,
  type DisplaySecurityFinding,
} from '@/lib/security-finding';

/**
 * One status per question (DATABASE_SCHEMA_MASTER_PLAN.md, Phase 6):
 *
 *   Status    mini_apps.status            can users get the app?
 *                                         Draft, Live, Suspended, Archived
 *   Version   mini_app_versions.status    where the version being worked on is
 *                                         (an unreleased app's version, or a
 *                                         live app's next one): Draft, In
 *                                         review, Approved, Testing, ...
 *   Build     the latest build run        shown on the version while its test
 *                                         build runs or after it failed
 *
 * A live app with a new version in review is Live, and that version is In
 * review. Responses still carry lifecycleStatus / availabilityStatus, so an
 * older response (no appStatus) reads the same.
 *
 * Color (60-30-10): chips are neutral; a small dot carries the meaning, and the
 * brand color marks only the live state.
 */

type Tone = 'neutral' | 'progress' | 'ready' | 'attention' | 'success' | 'danger' | 'muted';

const DOT: Record<Tone, string> = {
  neutral: 'bg-slate-400',
  progress: 'bg-sky-500',
  ready: 'bg-teal-500',
  attention: 'bg-amber-500',
  success: 'bg-brand-500',
  danger: 'bg-rose-500',
  muted: 'bg-slate-300 dark:bg-slate-600',
};

export interface StatusSubject {
  status?: string;
  appStatus?: string;
  versionStage?: string | null;
  pendingRevision?: {
    version?: string | null;
    revisionStatus?: string | null;
    validationStatus?: string | null;
    validationReport?: any;
    validationErrors?: any;
    [key: string]: unknown;
  } | null;
  lifecycleStatus?: string;
  availabilityStatus?: string;
  validationStatus?: string;
  validationStages?: any;
  validationErrors?: any;
  validationReport?: any;
  buildStatus?: string;
  buildStages?: any;
  buildError?: string | null;
  currentReleaseVersion?: string;
  version?: string;
  versions?: Array<{ status?: string | null; version?: string | null; type?: string | null }>;
  versionHistory?: Array<{ status?: string | null; version?: string | null; type?: string | null }>;
}

const up = (v: unknown) => String(v || '').toUpperCase();

/** The old lifecycle value (still in every response). */
export function lifecycleOf(app: StatusSubject): string {
  return up(app.lifecycleStatus || app.status || 'DRAFT');
}

// ---- Status: can users get the app?

export type AppStatus = 'DRAFT' | 'LIVE' | 'SUSPENDED' | 'ARCHIVED';

const RELEASED_VERSION_STATUSES = new Set(['ACTIVE', 'PREVIOUS', 'DEPRECATED', 'SUPERSEDED']);

/**
 * The released version currently served, from the actual version rows. An
 * unreleased app's `currentReleaseVersion` may point at its working row, so it
 * is only used as a legacy fallback when no rows are present.
 */
export function releaseVersionOf(app: StatusSubject): string | null {
  const rows = Array.isArray(app.versionHistory)
    ? app.versionHistory
    : Array.isArray(app.versions)
      ? app.versions
      : [];
  const active = rows.find((row) => up(row?.status) === 'ACTIVE');
  if (active?.version) return String(active.version);
  const released = rows.find((row) =>
    RELEASED_VERSION_STATUSES.has(up(row?.status)),
  );
  if (released?.version) return String(released.version);

  const appStatus = appStatusOf(app);
  if (
    rows.length === 0 &&
    (appStatus === 'LIVE' || appStatus === 'SUSPENDED') &&
    app.currentReleaseVersion
  ) {
    return String(app.currentReleaseVersion);
  }
  return null;
}

export function appStatusOf(app: StatusSubject): AppStatus {
  const s = up(app.appStatus);
  if (s === 'DRAFT' || s === 'LIVE' || s === 'SUSPENDED' || s === 'ARCHIVED') return s;
  // An older response: from the old pair
  const lifecycle = lifecycleOf(app);
  const availability = up(app.availabilityStatus);
  if (lifecycle === 'ARCHIVED') return 'ARCHIVED';
  if (lifecycle === 'SUSPENDED' || availability === 'SUSPENDED') return 'SUSPENDED';
  if (lifecycle === 'ACTIVE' || availability === 'PRODUCTION') return 'LIVE';
  return 'DRAFT';
}

const APP_STATUS: Record<AppStatus, { label: string; tone: Tone; hint: string }> = {
  DRAFT: { label: 'Draft', tone: 'neutral', hint: 'Never released: not available to users yet.' },
  LIVE: { label: 'Live', tone: 'success', hint: 'Users can open it in the Super App.' },
  SUSPENDED: { label: 'Suspended', tone: 'danger', hint: 'Taken down: hidden from users until resumed.' },
  ARCHIVED: { label: 'Archived', tone: 'muted', hint: 'Retired and read-only.' },
};

// ---- Version: the version being worked on

const STAGE: Record<string, { label: string; tone: Tone; pulse?: boolean }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  PENDING_REVIEW: { label: 'Pending review', tone: 'attention' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'danger' },
  TESTING: { label: 'Testing', tone: 'progress' },
  READY_TO_PUBLISH: { label: 'Ready to publish', tone: 'ready' },
  ACTIVE: { label: 'Active', tone: 'success' },
};

const OLD_LIFECYCLE_STAGE: Record<string, string> = {
  BUILDING: 'TESTING',
  BUILD_FAILED: 'TESTING',
  QUARANTINE: 'DRAFT',
};

/** Stage of the version being worked on, or null when nothing is in progress. */
export function versionStageOf(app: StatusSubject): string | null {
  const status = appStatusOf(app);
  // A live/suspended app's pending revision is the source of truth. The
  // response's versionStage can lag behind a just-completed action (for
  // example requester Fail Testing moving the revision to DRAFT).
  const revStage = up(app.pendingRevision?.revisionStatus);
  if (revStage && status !== 'DRAFT') return revStage;
  if (app.versionStage !== undefined) return app.versionStage ? up(app.versionStage) : null;
  // An older response: an unreleased app's lifecycle is its version's stage
  if (status !== 'DRAFT') return null;
  const lifecycle = lifecycleOf(app);
  return OLD_LIFECYCLE_STAGE[lifecycle] ?? (STAGE[lifecycle] ? lifecycle : 'DRAFT');
}

export function versionStageInfo(app: StatusSubject): { label: string; tone: Tone; pulse?: boolean } | null {
  const stage = versionStageOf(app);
  if (!stage) {
    if (appStatusOf(app) === 'LIVE') {
      const ver = app.currentReleaseVersion || app.version;
      return {
        label: ver ? `Live (${ver})` : 'Released',
        tone: 'success',
      };
    }
    return null;
  }
  return STAGE[stage] ?? { label: stage.replace(/_/g, ' ').toLowerCase(), tone: 'neutral' };
}

function Chip({
  tone,
  pulse,
  title,
  children,
  size = 'sm',
}: {
  tone: Tone;
  pulse?: boolean;
  title?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap ${
        size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full ${DOT[tone]} ${pulse ? 'animate-pulse' : ''}`}
      />
      {children}
    </span>
  );
}

/** Can users get the app? Draft, Live, Suspended or Archived. */
export function AppStatusBadge({
  app,
  size,
  showPrefix = false,
}: {
  app: StatusSubject;
  size?: 'sm' | 'md';
  showPrefix?: boolean;
}) {
  const info = APP_STATUS[appStatusOf(app)];
  return (
    <Chip tone={info.tone} size={size} title={`App Status: ${info.hint}`}>
      <span className="sr-only">App Status: </span>
      {showPrefix && (
        <span className="font-normal text-slate-400 dark:text-slate-500 mr-1">App:</span>
      )}
      {info.label}
    </Chip>
  );
}

export interface RunActivity {
  kind: 'scan' | 'build';
  label: string;
  tone: Tone;
  pulse?: boolean;
  title: string;
}

function stageProgress(stages: unknown): {
  total: number;
  completed: number;
  runningName: string;
} {
  const list =
    stages && typeof stages === 'object'
      ? (Object.values(stages as Record<string, unknown>) as any[])
      : [];
  const completed = list.filter((s) =>
    ['COMPLETED', 'SUCCESS', 'PASSED'].includes(up(s?.status)),
  ).length;
  const running = list.find((s) => up(s?.status) === 'RUNNING');
  return {
    total: list.length,
    completed,
    runningName: String(running?.name || running?.id || ''),
  };
}

/**
 * Stages a version only reaches after its security scan has passed. A stale
 * RUNNING/PENDING scan payload must never paint "Scanning…" next to them.
 */
const POST_SCAN_STAGES = new Set([
  'PENDING_REVIEW',
  'CHANGES_REQUESTED',
  'TESTING',
  'READY_TO_PUBLISH',
  'ACTIVE',
]);

/**
 * Transient run state shown as an activity chip next to the stage. It is
 * derived from the latest scan/build run, never from a lifecycle status:
 * scanning/building must not advance the canonical version stage.
 */
export function runActivityOf(
  app: StatusSubject,
  options: { includeBuild?: boolean } = {},
): RunActivity | null {
  const revisionActive =
    appStatusOf(app) !== 'DRAFT' &&
    app.pendingRevision &&
    typeof app.pendingRevision === 'object';
  const validation = up(
    revisionActive ? app.pendingRevision?.validationStatus : app.validationStatus,
  );
  const stage = versionStageOf(app);
  const scan = stageProgress(app.validationStages);
  const scanActive =
    !(stage && POST_SCAN_STAGES.has(stage)) &&
    (validation === 'RUNNING' ||
      validation === 'QUEUED' ||
      (validation !== 'PASSED' &&
        validation !== 'FAILED' &&
        Boolean(scan.runningName)));
  if (scanActive) {
    const progress = scan.total > 0 ? `${scan.completed} of ${scan.total} checks verified` : '';
    const detail = [progress, scan.runningName].filter(Boolean).join(' — ');
    return {
      kind: 'scan',
      label: 'Scanning…',
      tone: 'progress',
      pulse: true,
      title: `Security scan in progress${detail ? `: ${detail}` : ''}`,
    };
  }

  const scanFailed =
    validation === 'FAILED' && !(stage && POST_SCAN_STAGES.has(stage));
  if (scanFailed) {
    const source: any = revisionActive ? app.pendingRevision : app;
    const findings: DisplaySecurityFinding[] = Array.isArray(
      source?.validationReport?.findings,
    )
      ? source.validationReport.findings.map((finding: any) =>
          normalizeSecurityFinding(finding),
        )
      : [];
    const first =
      findings.find(
        (f) =>
          (up(f.severity) === 'CRITICAL' || up(f.severity) === 'HIGH') &&
          f.title,
      ) || findings.find((f) => f.title);
    const errorKeys =
      source?.validationErrors && typeof source.validationErrors === 'object'
        ? Object.keys(source.validationErrors)
        : [];
    const reason = first?.title || (errorKeys.length ? String(errorKeys[0]).replace(/_/g, ' ') : '');
    return {
      kind: 'scan',
      label: 'Scan failed',
      tone: 'danger',
      title: reason
        ? `Security scan failed: ${reason}. Open scan details to review the issue.`
        : 'Security scan failed. Open scan details to review the findings.',
    };
  }

  // Build runs include SuperApp release assembly runs on each included app.
  // They are platform-admin activity, so non-admin viewers only get scan
  // activity here.
  if (options.includeBuild === false) return null;

  const build = up(app.buildStatus);
  const legacyStatus = up(app.status);
  const buildInfo = stageProgress(app.buildStages);
  const buildFailed =
    build === 'FAILED' ||
    legacyStatus === 'BUILD_FAILED' ||
    (Boolean(app.buildError) && build !== 'COMPLETED' && build !== 'SUCCESS');
  const buildActive =
    !buildFailed &&
    (['BUILDING', 'QUEUED', 'RUNNING'].includes(build) ||
      ['BUILDING', 'QUEUED', 'RUNNING'].includes(legacyStatus) ||
      (!['COMPLETED', 'SUCCESS', 'FAILED'].includes(build) &&
        Boolean(buildInfo.runningName)));

  if (buildActive) {
    return {
      kind: 'build',
      label: 'Building APK…',
      tone: 'progress',
      pulse: true,
      title: `Test build running${buildInfo.runningName ? `: ${buildInfo.runningName}` : ''}`,
    };
  }
  if (buildFailed) {
    return {
      kind: 'build',
      label: 'Build failed',
      tone: 'danger',
      title: app.buildError
        ? `Test build failed: ${app.buildError}`
        : 'Test build failed. Retry the build to continue.',
    };
  }
  return null;
}

function ActivitySpinner() {
  return (
    <svg
      aria-hidden="true"
      className="w-3 h-3 animate-spin text-sky-500 dark:text-sky-400"
      viewBox="0 0 24 24"
      fill="none"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
        className="opacity-25"
      />
      <path
        d="M4 12a8 8 0 018-8v8H4z"
        fill="currentColor"
        className="opacity-75"
      />
    </svg>
  );
}

/** Small transient chip: Scanning… / Building APK… / Build failed. */
export function RunActivityBadge({
  app,
  size,
  showPrefix = false,
  includeBuild = true,
  onClick,
}: {
  app: StatusSubject;
  size?: 'sm' | 'md';
  showPrefix?: boolean;
  /** Show build-kind activity (platform-admin only). Scan activity always shows. */
  includeBuild?: boolean;
  onClick?: (activity: RunActivity) => void;
}) {
  const info = runActivityOf(app, { includeBuild });
  if (!info) return null;

  const content = (
    <>
      {info.pulse ? (
        <ActivitySpinner />
      ) : (
        <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${DOT[info.tone]}`} />
      )}
      <span className="sr-only">{info.kind === 'scan' ? 'Scan: ' : 'Build: '}</span>
      {showPrefix && (
        <span className="font-normal text-slate-400 dark:text-slate-500 mr-1">
          {info.kind === 'scan' ? 'Scan:' : 'Build:'}
        </span>
      )}
      {info.label}
    </>
  );

  const className = `inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap ${
    size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-xs'
  }`;

  if (onClick) {
    return (
      <button
        type="button"
        title={info.title}
        onClick={(event) => {
          event.stopPropagation();
          onClick(info);
        }}
        className={`${className} cursor-pointer hover:border-sky-300 hover:bg-sky-50 dark:hover:border-sky-700 dark:hover:bg-sky-950/30 transition-colors`}
      >
        {content}
      </button>
    );
  }

  return (
    <span title={info.title} className={className}>
      {content}
    </span>
  );
}

/**
 * Where the version being worked on is (review, approval, test build).
 * `empty` is shown when nothing is in progress (a non-live app with no new
 * version); omit it to render nothing.
 */
export function VersionStageBadge({
  app,
  size,
  empty,
  showPrefix = false,
}: {
  app: StatusSubject;
  size?: 'sm' | 'md';
  empty?: React.ReactNode;
  showPrefix?: boolean;
}) {
  const info = versionStageInfo(app);
  if (!info) return <>{empty ?? null}</>;
  const live = appStatusOf(app) !== 'DRAFT';
  const hasRevision = live && versionStageOf(app) !== null;
  const revisionVersion = app.pendingRevision?.version
    ? String(app.pendingRevision.version)
    : null;
  return (
    <Chip
      tone={info.tone}
      pulse={info.pulse}
      size={size}
      title={
        hasRevision
          ? `Pending revision${revisionVersion ? ` ${revisionVersion}` : ''}: the live version stays available while this revision moves through review and testing`
          : live
          ? 'Current active release version'
          : 'Version stage: where it is in review, approval and testing'
      }
    >
      <span className="sr-only">{hasRevision ? 'Revision: ' : 'Version stage: '}</span>
      {showPrefix ? (
        <span className="font-normal text-slate-400 dark:text-slate-500 mr-1">
          {hasRevision ? 'Revision:' : 'Stage:'}
        </span>
      ) : (
        hasRevision && <span className="font-normal text-slate-500 dark:text-slate-400 mr-0.5">Revision: </span>
      )}
      {info.label}
      {hasRevision && revisionVersion && (
        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
          {revisionVersion}
        </span>
      )}
    </Chip>
  );
}
