/**
 * Checks whether a MiniApp's pubspec.yaml package name and dependencies are
 * compatible with the SuperApp host's pubspec.yaml before registration/upload.
 */

export interface PubVersionRange {
  min?: [number, number, number];
  minInclusive: boolean;
  max?: [number, number, number];
  maxInclusive: boolean;
  isAny?: boolean;
}

export interface PubDependencyConflict {
  packageName: string;
  miniAppConstraint: string;
  hostConstraint: string;
  reason: 'incompatible_version' | 'reserved_package_name' | 'local_path_dependency';
}

export interface FlutterPreflightCheckItem {
  code: string;
  passed: boolean;
  title: string;
  message: string;
  suggestion?: string;
  file?: string;
}

export interface PubDependencyCompatibilityResult {
  compatible: boolean;
  conflicts: PubDependencyConflict[];
  message?: string;
}

/**
 * Packages owned or intentionally overridden by the SuperApp host itself:
 * - sdk: flutter packages
 * - fsa_superapp_miniapp_flutter_sdk (explicitly overridden in dependency_overrides)
 */
const IGNORED_SHARED_PACKAGES = new Set([
  'flutter',
  'flutter_test',
  'flutter_localizations',
  'fsa_superapp_miniapp_flutter_sdk',
]);

/** Package names reserved by the SuperApp host that a MiniApp cannot use as its own name. */
const RESERVED_HOST_PACKAGES = new Set([
  'flutter',
  'flutter_test',
  'flutter_localizations',
  'mobile_super_app',
  'fsa_superapp_miniapp_flutter_sdk',
]);

function compareSemver(a: [number, number, number], b: [number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

function parseSemverTuple(raw: string): [number, number, number] | null {
  const m = raw.trim().match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

/**
 * Parses common Dart pub version constraints:
 * `any`, `^1.2.3`, `^0.2.3`, `^0.0.3`, `1.2.3`, `>=1.0.0 <2.0.0`, `>1.0.0 <=2.0.0`.
 * Returns null when the constraint is non-semver (e.g., git/path object) so we don't false-positive.
 */
export function parseDartVersionRange(constraint: unknown): PubVersionRange | null {
  if (typeof constraint !== 'string') return null;
  const trimmed = constraint.trim();
  if (!trimmed || trimmed === 'any') {
    return { minInclusive: true, maxInclusive: true, isAny: true };
  }

  // Caret syntax: ^x.y.z
  const caret = trimmed.match(/^\^\s*(\d+(?:\.\d+){0,2})/);
  if (caret) {
    const min = parseSemverTuple(caret[1]);
    if (!min) return null;
    let max: [number, number, number];
    if (min[0] > 0) {
      max = [min[0] + 1, 0, 0];
    } else if (min[1] > 0) {
      max = [0, min[1] + 1, 0];
    } else {
      max = [0, 0, min[2] + 1];
    }
    return { min, minInclusive: true, max, maxInclusive: false };
  }

  // Exact version: 1.2.3
  if (/^\d+(?:\.\d+){0,2}(?:[+-][0-9A-Za-z.-]+)?$/.test(trimmed)) {
    const exact = parseSemverTuple(trimmed);
    if (!exact) return null;
    return { min: exact, minInclusive: true, max: exact, maxInclusive: true };
  }

  // Range syntax: >=1.0.0 <2.0.0 (or single bound)
  const bounds = Array.from(trimmed.matchAll(/(>=|<=|>|<)\s*(\d+(?:\.\d+){0,2})/g));
  if (bounds.length === 0) return null;

  const range: PubVersionRange = { minInclusive: true, maxInclusive: true };
  for (const b of bounds) {
    const op = b[1];
    const ver = parseSemverTuple(b[2]);
    if (!ver) continue;
    if (op === '>=' || op === '>') {
      range.min = ver;
      range.minInclusive = op === '>=';
    } else {
      range.max = ver;
      range.maxInclusive = op === '<=';
    }
  }
  return range;
}

/**
 * Returns true when two Dart pub version constraints have at least one version in common.
 */
export function arePubConstraintsCompatible(
  hostConstraint: unknown,
  miniAppConstraint: unknown,
): boolean {
  const hostRange = parseDartVersionRange(hostConstraint);
  const appRange = parseDartVersionRange(miniAppConstraint);

  // If either is "any" or unparsed (e.g. git/sdk map), treat as compatible
  if (!hostRange || !appRange || hostRange.isAny || appRange.isAny) {
    return true;
  }

  // Effective lower bound = max(host.min, app.min)
  let low: [number, number, number] | undefined;
  let lowInc = true;
  if (hostRange.min && appRange.min) {
    const cmp = compareSemver(hostRange.min, appRange.min);
    if (cmp > 0) {
      low = hostRange.min;
      lowInc = hostRange.minInclusive;
    } else if (cmp < 0) {
      low = appRange.min;
      lowInc = appRange.minInclusive;
    } else {
      low = hostRange.min;
      lowInc = hostRange.minInclusive && appRange.minInclusive;
    }
  } else if (hostRange.min) {
    low = hostRange.min;
    lowInc = hostRange.minInclusive;
  } else if (appRange.min) {
    low = appRange.min;
    lowInc = appRange.minInclusive;
  }

  // Effective upper bound = min(host.max, app.max)
  let high: [number, number, number] | undefined;
  let highInc = true;
  if (hostRange.max && appRange.max) {
    const cmp = compareSemver(hostRange.max, appRange.max);
    if (cmp < 0) {
      high = hostRange.max;
      highInc = hostRange.maxInclusive;
    } else if (cmp > 0) {
      high = appRange.max;
      highInc = appRange.maxInclusive;
    } else {
      high = hostRange.max;
      highInc = hostRange.maxInclusive && appRange.maxInclusive;
    }
  } else if (hostRange.max) {
    high = hostRange.max;
    highInc = hostRange.maxInclusive;
  } else if (appRange.max) {
    high = appRange.max;
    highInc = appRange.maxInclusive;
  }

  if (!low || !high) return true;
  const cmp = compareSemver(low, high);
  if (cmp < 0) return true;
  if (cmp > 0) return false;
  return lowInc && highInc;
}

/**
 * Compares a MiniApp's package name and pubspec.yaml dependencies against
 * the SuperApp host's pubspec.yaml constraints.
 */
export function checkMiniAppDependenciesAgainstHost(
  miniAppDeps: Record<string, unknown> = {},
  hostConstraints: Record<string, string> = {},
  miniAppPackageName?: string,
): PubDependencyCompatibilityResult {
  const conflicts: PubDependencyConflict[] = [];

  const normalizedPkg = String(miniAppPackageName || '').trim().toLowerCase();
  if (normalizedPkg && (RESERVED_HOST_PACKAGES.has(normalizedPkg) || normalizedPkg in hostConstraints)) {
    conflicts.push({
      packageName: normalizedPkg,
      miniAppConstraint: normalizedPkg,
      hostConstraint: hostConstraints[normalizedPkg] || 'reserved by SuperApp host',
      reason: 'reserved_package_name',
    });
  }

  for (const [depName, depVal] of Object.entries(miniAppDeps || {})) {
    const key = depName.trim();
    if (!key || IGNORED_SHARED_PACKAGES.has(key)) continue;

    // Reject local path: dependencies in packaged MiniApps
    if (depVal && typeof depVal === 'object' && 'path' in (depVal as Record<string, unknown>)) {
      conflicts.push({
        packageName: key,
        miniAppConstraint: `path: ${String((depVal as Record<string, unknown>).path)}`,
        hostConstraint: 'hosted / Nexus version',
        reason: 'local_path_dependency',
      });
      continue;
    }

    const hostConstraint = hostConstraints[key];
    if (!hostConstraint) continue;

    // Only compare string version constraints; skip sdk/git maps
    if (typeof depVal !== 'string') continue;

    if (!arePubConstraintsCompatible(hostConstraint, depVal)) {
      conflicts.push({
        packageName: key,
        miniAppConstraint: depVal.trim(),
        hostConstraint: hostConstraint.trim(),
        reason: 'incompatible_version',
      });
    }
  }

  if (conflicts.length === 0) {
    return { compatible: true, conflicts: [] };
  }

  const versionConflicts = conflicts.filter((c) => c.reason === 'incompatible_version');
  const reservedConflicts = conflicts.filter((c) => c.reason === 'reserved_package_name');
  const pathConflicts = conflicts.filter((c) => c.reason === 'local_path_dependency');

  const parts: string[] = [];
  if (versionConflicts.length > 0) {
    const details = versionConflicts
      .map((c) => `"${c.packageName}" (${c.miniAppConstraint} vs host ${c.hostConstraint})`)
      .join(', ');
    const fixTargets = versionConflicts
      .map((c) => `${c.packageName}: ${c.hostConstraint}`)
      .join(', ');
    parts.push(
      `Incompatible pub package version: ${details}. Action: Update pubspec.yaml dependencies (${fixTargets}), run "flutter pub get" & "flutter analyze" locally, and re-upload your package.`,
    );
  }
  if (reservedConflicts.length > 0) {
    const names = reservedConflicts.map((c) => `"${c.packageName}"`).join(', ');
    parts.push(
      `Incompatible pub package name: ${names} conflicts with a SuperApp host package. Action: Rename your package in pubspec.yaml and re-upload your package.`,
    );
  }
  if (pathConflicts.length > 0) {
    const names = pathConflicts.map((c) => `"${c.packageName}"`).join(', ');
    parts.push(
      `Local path dependency not allowed: ${names}. Action: Replace local path: dependencies in pubspec.yaml with a hosted or Nexus package version.`,
    );
  }

  return {
    compatible: false,
    conflicts,
    message: parts.join(' '),
  };
}

/**
 * Builds the 5-item structured pre-flight compatibility checklist for Flutter packages.
 */
export function buildFlutterCompatibilityChecks(input: {
  packageName?: string;
  sdkCheck: { compatible: boolean; hostDartSdk: string; message?: string };
  depCheck: PubDependencyCompatibilityResult;
  entryCandidates?: string[];
  hasMainLibrary?: boolean;
}): { compatible: boolean; checks: FlutterPreflightCheckItem[] } {
  const pkg = String(input.packageName || '').trim();
  const pathConflicts = input.depCheck.conflicts.filter(
    (c) => c.reason === 'local_path_dependency',
  );
  const depConflicts = input.depCheck.conflicts.filter(
    (c) => c.reason !== 'local_path_dependency',
  );
  const hasEntry =
    input.hasMainLibrary !== false &&
    (!input.entryCandidates || input.entryCandidates.length > 0);

  const checks: FlutterPreflightCheckItem[] = [
    {
      code: pkg ? 'PUBSPEC_VALID' : 'MISSING_PUBSPEC',
      passed: Boolean(pkg),
      title: 'pubspec.yaml & package name',
      message: pkg
        ? `Detected package "${pkg}".`
        : 'pubspec.yaml is missing a valid package name.',
      ...(pkg ? {} : { suggestion: 'Define a snake_case name in pubspec.yaml.' }),
      file: 'pubspec.yaml',
    },
    {
      code: input.sdkCheck.compatible ? 'DART_SDK_OK' : 'DART_SDK_MISMATCH',
      passed: input.sdkCheck.compatible,
      title: `Dart SDK (${input.sdkCheck.hostDartSdk})`,
      message: input.sdkCheck.compatible
        ? `Compatible with host Dart ${input.sdkCheck.hostDartSdk}.`
        : input.sdkCheck.message || 'Dart SDK constraint is incompatible with host.',
      ...(input.sdkCheck.compatible
        ? {}
        : {
            suggestion: `Set environment: sdk: ">=${input.sdkCheck.hostDartSdk.split('.')[0]}.0.0 <${Number(input.sdkCheck.hostDartSdk.split('.')[0]) + 1}.0.0" in pubspec.yaml.`,
          }),
      file: 'pubspec.yaml',
    },
    {
      code: hasEntry ? 'ENTRYPOINT_VERIFIED' : 'MISSING_ENTRYPOINT',
      passed: hasEntry,
      title: 'MiniAppEntry exported',
      message: hasEntry
        ? `Entrypoint found in lib/${pkg || 'app'}.dart.`
        : `No MiniAppEntry widget found in lib/${pkg || 'app'}.dart.`,
      ...(hasEntry
        ? {}
        : {
            suggestion: `Export MiniAppEntry (or typedef MiniAppEntry = YourEntryWidget;) from lib/${pkg || 'app'}.dart.`,
          }),
      file: `lib/${pkg || 'app'}.dart`,
    },
    {
      code: depConflicts.length === 0 ? 'DEPS_COMPATIBLE' : 'DEPENDENCY_CONFLICT',
      passed: depConflicts.length === 0,
      title: 'Host dependency precheck',
      message:
        depConflicts.length === 0
          ? 'No dependency conflicts against SuperApp container.'
          : depConflicts
              .map((c) => `${c.packageName} (${c.miniAppConstraint} vs host ${c.hostConstraint})`)
              .join(', '),
      ...(depConflicts.length === 0
        ? {}
        : {
            suggestion: `Update ${depConflicts.map((c) => `${c.packageName}: ${c.hostConstraint}`).join(', ')} in pubspec.yaml.`,
          }),
      file: 'pubspec.yaml',
    },
    {
      code: pathConflicts.length === 0 ? 'NO_LOCAL_PATH' : 'LOCAL_PATH_DEP',
      passed: pathConflicts.length === 0,
      title: 'No local path: dependencies',
      message:
        pathConflicts.length === 0
          ? 'All dependencies resolve from hosted or Nexus registries.'
          : `Local path dependencies not allowed: ${pathConflicts.map((c) => c.packageName).join(', ')}.`,
      ...(pathConflicts.length === 0
        ? {}
        : {
            suggestion: 'Replace local path: dependencies with a hosted or Nexus version.',
          }),
      file: 'pubspec.yaml',
    },
  ];

  return {
    compatible: checks.every((c) => c.passed),
    checks,
  };
}
