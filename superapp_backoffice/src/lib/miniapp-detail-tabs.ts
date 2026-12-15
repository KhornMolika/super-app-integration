export type MiniAppTabType =
  | 'basic'
  | 'integration'
  | 'capabilities'
  | 'security'
  | 'terms'
  | 'versions';

export const MINIAPP_TAB_LABELS: Record<MiniAppTabType, string> = {
  basic: 'Basic Information',
  integration: 'Integration',
  capabilities: 'Capabilities',
  security: 'Security & Compliance',
  terms: 'Terms & Privacy',
  versions: 'Version History',
};

/**
 * Detail tabs follow the registration steps. Keep old `?tab=` values working
 * so bookmarks and links shared before the redesign still open the right view.
 */
const TAB_ALIASES: Record<string, MiniAppTabType> = {
  basic: 'basic',
  overview: 'basic',
  general: 'basic',
  info: 'basic',
  team: 'basic',
  integration: 'integration',
  capabilities: 'capabilities',
  permissions: 'capabilities',
  security: 'security',
  compliance: 'security',
  terms: 'terms',
  legal: 'terms',
  privacy: 'terms',
  versions: 'versions',
  version: 'versions',
  releases: 'versions',
  activity: 'basic',
};

export function resolveMiniAppTab(raw?: string | null): MiniAppTabType {
  const key = String(raw || '').trim().toLowerCase();
  return TAB_ALIASES[key] || 'basic';
}

const RELEASED_STATUSES = new Set(['ACTIVE', 'PREVIOUS', 'DEPRECATED', 'SUPERSEDED']);
const WORKING_STAGES = new Set([
  'DRAFT',
  'PENDING_REVIEW',
  'CHANGES_REQUESTED',
  'TESTING',
  'READY_TO_PUBLISH',
]);

const up = (value: unknown) => (typeof value === 'string' ? value.trim().toUpperCase() : '');

/**
 * Version History only makes sense when there is something to compare:
 * an older release, more than one release, or a revision on top of a release.
 * Draft-only apps and apps with one live version keep the tab hidden.
 */
export function hasVersionHistory(app: any): boolean {
  if (!app) return false;

  const rows: any[] = Array.isArray(app.versionHistory)
    ? app.versionHistory
    : Array.isArray(app.versions)
      ? app.versions
      : [];
  const statuses = rows.map((row) => up(row?.status));
  const types = rows.map((row) => up(row?.type));

  const hasOlderVersion = statuses.some(
    (status) => status === 'PREVIOUS' || status === 'DEPRECATED',
  );
  const releasedRows = rows.filter(
    (row, index) =>
      RELEASED_STATUSES.has(statuses[index]) || types[index] === 'PRODUCTION',
  );
  const releasedVersions = new Set(
    releasedRows.map((row) => String(row?.version || '').trim()).filter(Boolean),
  );
  const appStatus = up(app.appStatus);

  // `currentReleaseVersion` can be filled from the working row for an
  // unreleased app, so only actual released rows (or a legacy live/suspended
  // app without rows) prove that a release exists.
  const hasRelease =
    releasedRows.length > 0 ||
    (rows.length === 0 && (appStatus === 'LIVE' || appStatus === 'SUSPENDED'));

  if (!hasRelease) return false;
  if (hasOlderVersion || releasedVersions.size > 1) return true;

  const revisionStage = up(app.versionStage);
  const hasRevisionOnRelease =
    Boolean(app.pendingRevision) ||
    statuses.some((status) => WORKING_STAGES.has(status)) ||
    (Boolean(revisionStage) && WORKING_STAGES.has(revisionStage));

  return hasRevisionOnRelease;
}
