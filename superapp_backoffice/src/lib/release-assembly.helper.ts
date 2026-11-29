export interface ReleaseMiniAppLike {
  id?: string;
  appId?: string;
  name?: string;
  status?: string;
  appStatus?: string;
  versionStage?: string | null;
  lifecycleStatus?: string;
  availabilityStatus?: string;
  version?: string;
  currentReleaseVersion?: string;
  nexusPublishedVersion?: string;
  integrationMethod?: string;
  integrationConfig?: Record<string, unknown> | null;
  permissions?: unknown[];
  capabilities?: unknown[];
}

export interface ReleaseVerificationMismatchItem {
  packageName: string;
  message: string;
  approvedChecksum?: string;
  nexusChecksum?: string;
}

export interface ReleaseVerificationSkippedItem {
  appId: string;
  name?: string;
  packageName?: string;
  reason: string;
}

export interface ReleaseVerificationFailedAppItem {
  id?: string;
  packageName: string;
  version?: string;
  approvedChecksum?: string;
  nexusChecksum?: string;
}

export interface ReleaseVerificationIssues {
  hasIssues: boolean;
  conflicts: string[];
  mismatches: ReleaseVerificationMismatchItem[];
  skipped: ReleaseVerificationSkippedItem[];
  failedApps: ReleaseVerificationFailedAppItem[];
}

function nonEmptyString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function stripSemverPrefix(value: unknown): string {
  const raw = nonEmptyString(value);
  if (!raw || raw.toLowerCase() === 'any' || raw === '*') return '';
  return raw.replace(/^[\^~>=<\s]+/, '').trim();
}

export function resolveMiniAppReleaseVersion(app: ReleaseMiniAppLike | null | undefined): string {
  if (!app) return '';
  const cfg = (app.integrationConfig || {}) as Record<string, unknown>;
  return (
    nonEmptyString(app.currentReleaseVersion) ||
    nonEmptyString(cfg.nexusPublishedVersion) ||
    nonEmptyString(app.nexusPublishedVersion) ||
    nonEmptyString(cfg.packageVersion) ||
    stripSemverPrefix(cfg.versionConstraint) ||
    nonEmptyString(app.version) ||
    ''
  );
}

export function resolveMiniAppPackageName(app: ReleaseMiniAppLike | null | undefined): string {
  if (!app) return 'webview_package';
  const cfg = (app.integrationConfig || {}) as Record<string, unknown>;
  const method = String(app.integrationMethod || '').toUpperCase();

  const published = nonEmptyString(cfg.nexusPublishedPackage);
  if (published) return published;

  const pkg = nonEmptyString(cfg.packageName);
  if (method === 'FLUTTER_PACKAGE') {
    return pkg || nonEmptyString(app.appId);
  }
  if (method === 'NATIVE_SDK') {
    return (
      pkg ||
      nonEmptyString(cfg.androidPackageName) ||
      nonEmptyString(cfg.iosModuleName) ||
      nonEmptyString(app.appId)
    );
  }
  if (method === 'DEEP_LINK') {
    return pkg || nonEmptyString(cfg.urlScheme) || nonEmptyString(app.appId);
  }
  if (method === 'WEBVIEW') {
    return pkg || 'webview_package';
  }
  return pkg || nonEmptyString(app.appId) || 'webview_package';
}

const OLD_LIFECYCLE_STAGE: Record<string, string> = {
  APPROVED_FOR_TESTING: 'APPROVED',
  BUILDING: 'APPROVED',
  BUILDING_STAGE_1: 'APPROVED',
  BUILD_FAILED: 'APPROVED',
  BUILDING_STAGE_2: 'TEST_PASSED',
  QUARANTINE: 'DRAFT',
};

const KNOWN_STAGES = new Set([
  'DRAFT',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'REJECTED',
  'APPROVED',
  'TESTING',
  'TEST_PASSED',
  'ACTIVE',
]);

function resolveStatusUpper(app: ReleaseMiniAppLike): 'DRAFT' | 'LIVE' | 'SUSPENDED' | 'ARCHIVED' {
  const s = String(app.appStatus || '').toUpperCase();
  if (s === 'DRAFT' || s === 'LIVE' || s === 'SUSPENDED' || s === 'ARCHIVED') {
    return s;
  }
  const lifecycle = String(app.lifecycleStatus || app.status || 'DRAFT').toUpperCase();
  const availability = String(app.availabilityStatus || '').toUpperCase();
  if (lifecycle === 'ARCHIVED') return 'ARCHIVED';
  if (lifecycle === 'SUSPENDED' || availability === 'SUSPENDED') return 'SUSPENDED';
  if (lifecycle === 'ACTIVE' || availability === 'PRODUCTION') return 'LIVE';
  return 'DRAFT';
}

function resolveStageUpper(app: ReleaseMiniAppLike, status: string): string | null {
  if (app.versionStage !== undefined) {
    return app.versionStage ? String(app.versionStage).toUpperCase() : null;
  }
  if (status !== 'DRAFT') return null;
  const lifecycle = String(app.lifecycleStatus || app.status || 'DRAFT').toUpperCase();
  return OLD_LIFECYCLE_STAGE[lifecycle] ?? (KNOWN_STAGES.has(lifecycle) ? lifecycle : 'DRAFT');
}

export function isReleaseQueueEligible(app: ReleaseMiniAppLike | null | undefined): boolean {
  if (!app) return false;
  const status = resolveStatusUpper(app);
  if (status === 'LIVE') return true;
  if (status === 'SUSPENDED' || status === 'ARCHIVED') return false;
  const stage = resolveStageUpper(app, status);
  return stage === 'ACTIVE';
}

export function extractReleaseVerificationIssues(result: any): ReleaseVerificationIssues {
  if (!result || typeof result !== 'object') {
    return { hasIssues: false, conflicts: [], mismatches: [], skipped: [], failedApps: [] };
  }

  const conflicts: string[] = Array.isArray(result.conflicts)
    ? result.conflicts.map((c: unknown) => String(c || '').trim()).filter(Boolean)
    : [];

  const mismatches: ReleaseVerificationMismatchItem[] = Array.isArray(result.mismatches)
    ? result.mismatches
        .filter(Boolean)
        .map((m: any) => {
          if (typeof m === 'string') {
            return { packageName: 'unknown', message: m };
          }
          const packageName = String(m.packageName || m.appId || m.name || 'unknown');
          const message = String(
            m.message ||
              m.reason ||
              (m.expected || m.actual
                ? `Expected ${m.expected || 'unknown'}, found ${m.actual || 'missing'}`
                : 'Verification mismatch'),
          );
          return {
            packageName,
            message,
            approvedChecksum: m.approvedChecksum,
            nexusChecksum: m.nexusChecksum,
          };
        })
    : [];

  const skipped: ReleaseVerificationSkippedItem[] = Array.isArray(result.skipped)
    ? result.skipped
        .filter(Boolean)
        .map((s: any) => ({
          appId: String(s.appId || s.packageName || s.name || 'unknown'),
          name: s.name ? String(s.name) : undefined,
          packageName: s.packageName ? String(s.packageName) : undefined,
          reason: String(s.reason || 'Skipped from release build plan'),
        }))
    : [];

  const failedApps: ReleaseVerificationFailedAppItem[] = Array.isArray(result.verifiedApps)
    ? result.verifiedApps
        .filter((a: any) => a && (a.checksumMatched === false || a.digestMatched === false))
        .map((a: any) => ({
          id: a.id ? String(a.id) : undefined,
          packageName: String(a.packageName || a.id || 'unknown'),
          version: a.version ? String(a.version) : undefined,
          approvedChecksum: a.approvedChecksum ? String(a.approvedChecksum) : undefined,
          nexusChecksum: a.nexusChecksum ? String(a.nexusChecksum) : undefined,
        }))
    : [];

  const failedStatus =
    result.passed === false || String(result.status || '').toUpperCase() === 'FAILED';

  const hasIssues =
    failedStatus ||
    conflicts.length > 0 ||
    mismatches.length > 0 ||
    skipped.length > 0 ||
    failedApps.length > 0;

  return {
    hasIssues,
    conflicts,
    mismatches,
    skipped,
    failedApps,
  };
}
