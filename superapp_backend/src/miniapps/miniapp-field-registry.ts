/**
 * Which mini app fields can change how, after the app exists.
 *
 * - LOCKED: never changes after registration (App ID and slug are generated
 *   from the name at registration, then fixed: phones, stored builds and links
 *   point to them).
 * - INFO: how the app is listed. Applied immediately, no review
 *   (PATCH /mini-apps/:id/info, and the fast-track of PATCH /mini-apps/:id).
 * - Everything else is ENVIRONMENT: on a live app it starts a new version
 *   (security scan, Super Admin review).
 *
 * The rule is an allowlist on purpose: a field nobody classified needs a new
 * version. Found on prod: the old rule listed the config keys that needed
 * review, so Deep Link store URLs, every Native SDK field, the Flutter entry
 * point and the audience went live with no scan or review.
 *
 * The Back Office keeps a mirror of these lists in
 * superapp_backoffice/src/lib/miniapp-field-registry.ts (it is a separate
 * repository); the backend is the authority and rejects anything else.
 */
import { isMaskedCredential } from '../common/utils/credential-cipher.util';

export const LOCKED_FIELDS = [
  'appId',
  'slug',
  'organizationId',
  'integrationMethod',
] as const;

/** Request keys accepted by PATCH /mini-apps/:id/info (aliases included). */
export const INFO_FIELDS = [
  'name',
  'tagline',
  'shortDescription',
  'description',
  'fullDescription',
  'logo',
  'iconUrl',
  'supportEmail',
  'alertTelegramChatId',
  'teamTelegramChatId',
  'termsUrl',
  'termsDescription',
  'privacyPolicyUrl',
  'privacyPolicyDescription',
] as const;
export type InfoField = (typeof INFO_FIELDS)[number];

/** Environment fields every method has, outside the integration config. */
export const SHARED_ENVIRONMENT_FIELDS = [
  'permissions',
  'capabilities',
  'homeWidget',
  'targetAudience',
] as const;

/** The runtime fields of each integration method (integrationConfig keys). */
export const ENVIRONMENT_FIELDS: Record<string, readonly string[]> = {
  WEBVIEW: [
    'productionUrl',
    'stagingUrl',
    'allowedDomains',
    'verificationToken',
    'bridgeApiVersion',
  ],
  FLUTTER_PACKAGE: [
    'sourceType',
    'gitUrl',
    'repoUrl',
    'gitBranch',
    'gitTag',
    'gitRef',
    'gitPath',
    'commitSha',
    'lockedCommitSha',
    'isPrivateRepo',
    'authMethod',
    'deployKey',
    'gitAccessToken',
    'packageName',
    'versionConstraint',
    'packageStoragePath',
    'packageUrl',
    'archiveChecksum',
    'archiveFilename',
    'entryPoint',
  ],
  NATIVE_SDK: [
    'androidArtifactFilename',
    'androidMinioKey',
    'androidSha256',
    'androidChecksum',
    'androidMavenGroupId',
    'androidMavenArtifactId',
    'androidMavenVersion',
    'androidPackageName',
    'androidObjectName',
    'androidMinSdkVersion',
    'minSdkVersion',
    'iosArtifactFilename',
    'iosMinioKey',
    'iosSha256',
    'iosChecksum',
    'iosModuleName',
    'iosTypeName',
    'iosVersion',
  ],
  DEEP_LINK: [
    'urlScheme',
    'packageName',
    'bundleId',
    'iosBundleId',
    'playStoreUrl',
    'appStoreUrl',
    'webFallbackUrl',
    'fallbackUrl',
  ],
};

/**
 * Config keys the backend fills in itself (verification results, build and
 * publish bookkeeping, detection results, masked-credential flags). The Back
 * Office sends the stored config back as it read it, so these never count as a
 * change by the person editing.
 */
export const BACKEND_MANAGED_CONFIG_KEYS = new Set<string>([
  'hasDeployKey',
  'hasGitAccessToken',
  'deployPublicKey',
  'deployKeyFingerprint',
  'isDomainVerified',
  'domainVerifiedAt',
  'superAppTestVersion',
  'superAppReleaseVersion',
  'nexusPublishCheckedAt',
  'nexusPublishError',
  'nexusPublishedAt',
  'nexusPublishedPackage',
  'nexusPublishedVersion',
  'androidNexusMavenUrl',
  'androidMinioUrl',
  'iosMinioUrl',
  'androidEntryCandidates',
  'androidEntryDetection',
  'androidDetectedPermissions',
  'iosDetectedPermissions',
  'iosEntryCandidates',
  'entryPointCandidates',
  'gitEntryPointCandidates',
  'widgetCandidates',
  'gitWidgetCandidates',
  'mainLibraryExists',
  'isScanningGitWidgets',
  'isSanitized',
  'isArchiveSubmission',
  'archiveSize',
  'archiveOriginalSize',
  'archiveStrippedFilesCount',
  'androidSize',
  'iosSize',
  'codegenPrUrl',
  'codegenMrIid',
  'codegenBranch',
]);

/** Credentials come back masked; a masked or empty value means "keep the stored one". */
const CREDENTIAL_CONFIG_KEYS = new Set([
  'deployKey',
  'gitAccessToken',
  'token',
]);
const looksMasked = (v: unknown) =>
  typeof v === 'string' && isMaskedCredential(v);

function normalize(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') {
    const s = v.trim();
    return s === '' ? null : s;
  }
  if (Array.isArray(v)) {
    const items = v
      .map((x) => normalize(x))
      .filter((x): x is string => x !== null);
    return items.length ? JSON.stringify([...items].sort()) : null;
  }
  if (typeof v === 'object') {
    const keys = Object.keys(v as object).sort();
    return JSON.stringify(keys.map((k) => [k, normalize((v as any)[k])]));
  }
  return String(v);
}

/** Integration config keys whose value the request changes. */
export function changedConfigKeys(
  base: Record<string, any> | null | undefined,
  target: Record<string, any> | null | undefined,
): string[] {
  const b = base || {};
  const t = target || {};
  const changed: string[] = [];
  for (const key of Object.keys(t)) {
    if (BACKEND_MANAGED_CONFIG_KEYS.has(key)) continue;
    const next = t[key];
    if (next === undefined) continue;
    if (
      CREDENTIAL_CONFIG_KEYS.has(key) &&
      (looksMasked(next) || normalize(next) === null)
    )
      continue;
    // allowedDomains may come as "a.com, b.com"
    const n =
      key === 'allowedDomains' && typeof next === 'string'
        ? normalize(next.split(',').map((s) => s.trim()))
        : normalize(next);
    const o =
      key === 'allowedDomains' && typeof b[key] === 'string'
        ? normalize(
            String(b[key])
              .split(',')
              .map((s) => s.trim()),
          )
        : normalize(b[key]);
    if (n !== o) changed.push(key);
  }
  return changed;
}

export const normalizeAudience = (v: unknown) =>
  String(v || 'PUBLIC')
    .trim()
    .toUpperCase();

/** Request keys a PATCH /mini-apps/:id/info may not carry. */
export function nonInfoKeys(
  body: Record<string, unknown> | null | undefined,
): string[] {
  const allowed = new Set<string>(INFO_FIELDS);
  return Object.keys(body || {}).filter((k) => !allowed.has(k));
}
