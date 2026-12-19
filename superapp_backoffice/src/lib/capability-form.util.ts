export function deriveCapabilityKey(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function parseCsvList(value: string): string[] {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export interface CapabilityCategoryOption {
  value: string;
  label: string;
}

export const CAPABILITY_CATEGORY_OPTIONS: CapabilityCategoryOption[] = [
  { value: 'MEDIA_HARDWARE', label: 'Media & Hardware' },
  { value: 'LOCATION', label: 'Location' },
  { value: 'SECURITY', label: 'Security & Identity' },
  { value: 'CONNECTIVITY', label: 'Connectivity' },
  { value: 'PLATFORM', label: 'Platform' },
  { value: 'DYNAMIC_EXTENSION', label: 'Dynamic Extension' },
];

export const DEFAULT_CAPABILITY_CATEGORY = 'PLATFORM';

export function normalizeCapabilityCategory(category?: string | null): string {
  return String(category || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Stable filter key for a capability category. Uses the stored catalog
 * category when present, falling back to the visual category for legacy rows.
 */
export function getCapabilityCategoryKey(
  category?: string | null,
  fallback?: string | null,
): string {
  const normalized = normalizeCapabilityCategory(category);
  if (normalized) return normalized;
  return String(fallback || '').trim() || DEFAULT_CAPABILITY_CATEGORY;
}

export function formatCapabilityCategory(
  category?: string | null,
  fallback?: string | null,
): string {
  const raw = String(category || '').trim();
  if (!raw) return String(fallback || '').trim() || 'Platform';
  const normalized = normalizeCapabilityCategory(raw);
  const known = CAPABILITY_CATEGORY_OPTIONS.find((option) => option.value === normalized);
  if (known) return known.label;
  // Already a display label (for example a legacy visual category).
  if (raw !== normalized) return raw;
  return normalized
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ');
}

export function inferCapabilityCategory(
  key?: string | null,
  name?: string | null,
  description?: string | null,
): string {
  const haystack = `${key || ''} ${name || ''} ${description || ''}`.toLowerCase();
  if (/location|gps|geo|map/.test(haystack)) return 'LOCATION';
  if (/biometric|security|auth|storage|vault|keychain|keystore|face|fingerprint/.test(haystack)) {
    return 'SECURITY';
  }
  if (/bluetooth|wireless|connectivity|network|wifi|ble/.test(haystack)) {
    return 'CONNECTIVITY';
  }
  if (/camera|photo|qr|nfc|hardware|audio|mic|voice|scan|barcode/.test(haystack)) {
    return 'MEDIA_HARDWARE';
  }
  return 'PLATFORM';
}

export function getCapabilityCategoryOptions(
  current?: string | null,
): CapabilityCategoryOption[] {
  const normalized = normalizeCapabilityCategory(current);
  if (
    !normalized ||
    CAPABILITY_CATEGORY_OPTIONS.some((option) => option.value === normalized)
  ) {
    return CAPABILITY_CATEGORY_OPTIONS;
  }
  return [
    ...CAPABILITY_CATEGORY_OPTIONS,
    { value: normalized, label: formatCapabilityCategory(normalized) },
  ];
}

export interface StoreMappingInput {
  iosKey?: string;
  androidPermission?: string;
  defaultAction?: string;
  iosPlistKeys?: string[];
  androidPermissions?: string[];
  defaultPurpose?: string;
}

/**
 * Store/privacy mapping defaults to the first platform permission and the
 * default purpose, while allowing an explicit admin override.
 */
export function resolveStoreMapping(input: StoreMappingInput): {
  iosKey?: string;
  androidPermission?: string;
  defaultAction?: string;
} {
  const iosKey = (input.iosKey || '').trim() || input.iosPlistKeys?.[0];
  const androidPermission =
    (input.androidPermission || '').trim() || input.androidPermissions?.[0];
  const defaultAction =
    (input.defaultAction || '').trim() || (input.defaultPurpose || '').trim();
  return {
    ...(iosKey ? { iosKey } : {}),
    ...(androidPermission ? { androidPermission } : {}),
    ...(defaultAction ? { defaultAction } : {}),
  };
}

export interface CapabilityDetectionRulesPayload {
  pubspecPackages: string[];
  androidPermissions: string[];
  iosPlistKeys: string[];
  jsBridgeKeywords: string[];
  defaultPurpose?: string;
}

export interface CapabilityDetectionRulesInput {
  pubspecPackages?: string[];
  androidPermissions?: string[];
  iosPlistKeys?: string[];
  jsBridgeKeywords?: string[];
  defaultPurpose?: string;
}

/** Normalizes detection rules for the create and update payloads. */
export function buildDetectionRulesPayload(
  rules?: CapabilityDetectionRulesInput | null,
): CapabilityDetectionRulesPayload {
  const defaultPurpose = String(rules?.defaultPurpose || '').trim();
  return {
    pubspecPackages: Array.isArray(rules?.pubspecPackages) ? rules.pubspecPackages : [],
    androidPermissions: Array.isArray(rules?.androidPermissions)
      ? rules.androidPermissions
      : [],
    iosPlistKeys: Array.isArray(rules?.iosPlistKeys) ? rules.iosPlistKeys : [],
    jsBridgeKeywords: Array.isArray(rules?.jsBridgeKeywords) ? rules.jsBridgeKeywords : [],
    ...(defaultPurpose ? { defaultPurpose } : {}),
  };
}

const PUBSPEC_PACKAGE_PATTERN = /^[a-z][a-z0-9_]*$/;

export interface PubspecValidationResult {
  errors: string[];
  warnings: string[];
}

/**
 * Flutter detection matches exact pub.dev dependency names from pubspec.yaml.
 * Reject versions, package: URIs, and display names; warn on short tokens that
 * are prone to substring false positives.
 */
export function validatePubspecPackages(
  value: string | string[],
): PubspecValidationResult {
  const tokens = Array.isArray(value)
    ? value.map((item) => String(item || '').trim()).filter(Boolean)
    : parseCsvList(value);
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenErrors = new Set<string>();
  const seenWarnings = new Set<string>();

  for (const token of tokens) {
    if (!PUBSPEC_PACKAGE_PATTERN.test(token)) {
      const message = `"${token}" is not a valid pub.dev package name. Use lowercase letters, digits, and underscores only (no versions or package: URIs).`;
      if (!seenErrors.has(message)) {
        seenErrors.add(message);
        errors.push(message);
      }
    }
  }

  const shortTokens = Array.from(
    new Set(tokens.filter((token) => PUBSPEC_PACKAGE_PATTERN.test(token) && token.length < 4)),
  );
  for (const token of shortTokens) {
    const message = `"${token}" is a short package name and may match unintended dependencies as a substring. Prefer exact package names.`;
    if (!seenWarnings.has(message)) {
      seenWarnings.add(message);
      warnings.push(message);
    }
  }

  return { errors, warnings };
}

function versionParts(value: string): number[] {
  return String(value || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .slice(0, 3)
    .map((part) => parseInt(part, 10) || 0);
}

export function compareCapabilityVersions(a: string, b: string): number {
  const [pa, pb] = [versionParts(a), versionParts(b)];
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function validateVersionRange(
  minVersion?: string | null,
  maxVersion?: string | null,
): string | null {
  const min = String(minVersion || '').trim();
  const max = String(maxVersion || '').trim();
  if (!min || !max) return null;
  if (compareCapabilityVersions(max, min) < 0) {
    return `Available until SuperApp version (${max}) must be greater than or equal to Available from SuperApp version (${min}).`;
  }
  return null;
}
