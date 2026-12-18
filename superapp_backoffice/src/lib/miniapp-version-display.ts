import type { StatusSubject } from '@/components/miniapp-detail/MiniAppStatusBadges';
import {
  appStatusOf,
  releaseVersionOf,
  versionStageOf,
} from '@/components/miniapp-detail/MiniAppStatusBadges';

export interface MiniAppVersionRoles {
  /** Version currently released to users. */
  live: string | null;
  /** Next or working version when it differs from the live version. */
  next: string | null;
  /** True when the app has never been released. */
  isUnreleased: boolean;
}

export interface MiniAppVersionLine {
  role: 'live' | 'next' | 'working';
  label: string;
  version: string;
}

const clean = (value: unknown): string | null => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || null;
};

export function formatVersionLabel(value?: string | null): string {
  const text = clean(value);
  if (!text) return '';
  return /^v/i.test(text) ? text : `v${text}`;
}

function versionFromRows(app: StatusSubject, stage: string | null): string | null {
  const rows = Array.isArray(app.versionHistory)
    ? app.versionHistory
    : Array.isArray(app.versions)
      ? app.versions
      : [];
  if (rows.length === 0) return null;
  const wanted = String(stage || '').toUpperCase();
  const rowForStage = rows.find(
    (row) => wanted && String(row?.status || '').toUpperCase() === wanted,
  );
  if (rowForStage?.version) return clean(rowForStage.version);
  const active = rows.find(
    (row) => String(row?.status || '').toUpperCase() === 'ACTIVE',
  );
  if (active?.version) return clean(active.version);
  const first = rows.find((row) => row?.version);
  return first?.version ? clean(first.version) : null;
}

export function miniAppVersionRoles(app: StatusSubject): MiniAppVersionRoles {
  const status = appStatusOf(app);
  const stage = versionStageOf(app);
  const released = releaseVersionOf(app);
  const appVersion =
    clean(app.version) || clean(app.currentReleaseVersion);
  const rowVersion = versionFromRows(app, stage);
  // A Draft app is not available to users yet. Flutter and Native SDK apps
  // keep an Active version row while waiting for an official SuperApp
  // release, so that row must not be labelled Live until the app is Live.
  // Live apps fall back to their current/version row data when no explicit
  // pending revision or released row is present.
  const live =
    status === 'DRAFT'
      ? null
      : released || appVersion || rowVersion;
  const pending = clean(app.pendingRevision?.version);

  let next: string | null = pending;
  if (!next && stage === 'TESTING') {
    // activeTestVersion is kept after activation for preview/history; it is
    // only the working test version while the stage is actually TESTING.
    next = clean((app as { activeTestVersion?: unknown }).activeTestVersion);
  }
  if (!next && status === 'DRAFT' && !live) {
    next = appVersion || rowVersion || released;
  }
  if (!next && live && stage && stage !== 'ACTIVE') {
    const candidate = appVersion || rowVersion;
    if (candidate && candidate !== live) next = candidate;
  }
  if (!live && !next) {
    next = appVersion || rowVersion;
  }
  if (live && next === live) next = null;

  return {
    live,
    next,
    isUnreleased: !live,
  };
}

export function miniAppVersionLines(app: StatusSubject): MiniAppVersionLine[] {
  const { live, next } = miniAppVersionRoles(app);
  const lines: MiniAppVersionLine[] = [];
  if (live) {
    lines.push({
      role: 'live',
      label: 'Live',
      version: formatVersionLabel(live),
    });
  }
  if (next) {
    lines.push({
      role: live ? 'next' : 'working',
      label: live ? 'Next' : 'Working',
      version: formatVersionLabel(next),
    });
  }
  return lines;
}
