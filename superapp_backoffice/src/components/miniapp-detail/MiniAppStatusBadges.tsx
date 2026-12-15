import React from 'react';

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
  lifecycleStatus?: string;
  availabilityStatus?: string;
  buildStatus?: string;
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
  if (app.versionStage !== undefined) return app.versionStage ? up(app.versionStage) : null;
  // An older response: an unreleased app's lifecycle is its version's stage
  if (appStatusOf(app) !== 'DRAFT') return null;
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
  // A version in testing: reflect the latest build run if building/failed
  if (stage === 'TESTING') {
    const build = up(app.buildStatus);
    if (build === 'BUILDING' || build === 'RUNNING' || build === 'QUEUED') {
      return { label: 'Building', tone: 'progress', pulse: true };
    }
    if (build === 'FAILED') return { label: 'Build failed', tone: 'danger' };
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
  const hasNext = live && versionStageOf(app) !== null;
  return (
    <Chip
      tone={info.tone}
      pulse={info.pulse}
      size={size}
      title={
        hasNext
          ? 'Next version stage: where it is in review, approval and testing'
          : live
          ? 'Current active release version'
          : 'Version stage: where it is in review, approval and testing'
      }
    >
      <span className="sr-only">{hasNext ? 'Next version: ' : 'Version stage: '}</span>
      {showPrefix ? (
        <span className="font-normal text-slate-400 dark:text-slate-500 mr-1">
          {hasNext ? 'Next Stage:' : 'Stage:'}
        </span>
      ) : (
        hasNext && <span className="font-normal text-slate-500 dark:text-slate-400 mr-0.5">Next: </span>
      )}
      {info.label}
    </Chip>
  );
}
