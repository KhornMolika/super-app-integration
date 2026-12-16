import {
  buildRegistryAuthDiagnostics,
  buildRegistryAuthFinding,
  parsePubRegistryAuthFailure,
} from '../../../common/utils/pub-registry-auth.util';
import { resolveFindingResponsibility } from '../../../common/utils/finding-responsibility.util';

function asArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((v) => String(v ?? '')).filter((v) => v.trim())
    : [];
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
}

function splitFixSteps(recommendation?: string | null): string[] {
  const text = String(recommendation || '').trim();
  if (!text) return [];
  return uniqueStrings(
    text
      .split(/(?<=[.!?])\s+/)
      .map((step) => step.trim())
      .filter(Boolean),
  ).slice(0, 5);
}

function registryAuthFormat(envVar: string, registryUrl?: string) {
  const url = registryUrl ? ` (${registryUrl})` : '';
  return {
    whatHappened:
      'Dependency resolution could not start because the scan runner is missing the registry credential environment variable.',
    whyItFailed: buildRegistryAuthDiagnostics(envVar, registryUrl),
    howToFix: [
      `Set ${envVar} in the backend/Jenkins scan environment.`,
      `Verify the configured pub registry${url} is reachable.`,
      'Re-run the security scan.',
    ],
    requesterAction: 'No pubspec.yaml change is required for this error.',
    platformAction: `Configure "${envVar}" on the scan runner and re-run the scan.`,
  };
}

function hostCompatibilityFormat(
  finding: any,
  offendingPackages: string[],
  conflicts: string[],
  hostConstraints: Record<string, string> = {},
) {
  const rawDescription = String(finding.description || '').trim();
  const whatHappened =
    !rawDescription ||
    /^MiniApp is incompatible with the SuperApp host\.?$/i.test(rawDescription)
      ? 'The MiniApp could not be resolved against the SuperApp host.'
      : rawDescription;
  const diagnostics = uniqueStrings([
    ...asArray(finding.diagnostics),
    ...asArray(finding.metadata?.diagnostics),
  ]);
  const hostConstraintLines = offendingPackages
    .filter((pkg) => hostConstraints[pkg])
    .map((pkg) => `The SuperApp host pins ${pkg} to ${hostConstraints[pkg]}.`);
  const whyItFailed = uniqueStrings([
    ...conflicts,
    ...hostConstraintLines.filter(
      (line) => !conflicts.some((conflict) => conflict.includes(line)),
    ),
    ...offendingPackages
      .filter((pkg) => !hostConstraints[pkg])
      .map(
        (pkg) =>
          `Package ${pkg} conflicts with the SuperApp host dependency constraints.`,
      ),
    ...diagnostics,
  ]);
  if (whyItFailed.length === 0) {
    whyItFailed.push(
      'The MiniApp dependency graph could not be resolved against the SuperApp host constraints.',
      'No specific conflicting package was recorded in this report. Re-run the scan to capture the exact dependency conflict or platform error.',
    );
  }
  const howToFix: string[] = [];
  for (const pkg of offendingPackages) {
    const target = hostConstraints[pkg];
    if (target) {
      howToFix.push(
        `Change ${pkg} in the MiniApp pubspec.yaml (or dependency_overrides) to ${target} to match the SuperApp host.`,
      );
    } else {
      howToFix.push(
        `Upgrade or replace ${pkg} (or the dependency that pulls it in) with a version compatible with the SuperApp host constraints.`,
      );
    }
  }
  if (howToFix.length === 0) {
    howToFix.push(
      'Update the MiniApp pubspec.yaml dependency constraints to match the SuperApp host.',
    );
  }
  howToFix.push(
    'Run flutter pub get locally and confirm it resolves.',
    'Upload the updated package and re-scan.',
  );
  const actionSummary = offendingPackages.length
    ? offendingPackages
        .map((pkg) =>
          hostConstraints[pkg]
            ? `${pkg} → ${hostConstraints[pkg]}`
            : `${pkg} (upgrade or replace)`,
        )
        .join(', ')
    : '';
  return {
    whatHappened,
    whyItFailed,
    howToFix,
    requesterAction: actionSummary
      ? `Update the MiniApp pubspec.yaml constraints to match the SuperApp host: ${actionSummary}.`
      : 'Update the MiniApp pubspec.yaml dependency constraints to match the SuperApp host.',
    platformAction:
      'No action needed unless the SuperApp host constraints must change.',
  };
}

/**
 * Normalizes a finding to the common issue-item format used by the
 * Backoffice, issue records and notification channels.
 */
export function formatValidationFinding(input: any): any {
  if (!input || typeof input !== 'object') return input;
  const finding = input;
  const metadata =
    finding.metadata && typeof finding.metadata === 'object'
      ? finding.metadata
      : {};
  const offendingPackages = uniqueStrings([
    ...asArray(finding.offendingPackages),
    ...asArray(metadata.offendingPackages),
  ]);
  const conflicts = uniqueStrings([
    ...asArray(finding.conflicts),
    ...asArray(metadata.conflicts),
  ]);
  const diagnostics = uniqueStrings([
    ...asArray(finding.diagnostics),
    ...asArray(metadata.diagnostics),
  ]);

  const parsedRegistryAuth = parsePubRegistryAuthFailure(
    [
      finding.title,
      finding.description,
      ...conflicts,
      ...offendingPackages,
      ...diagnostics,
      metadata.missingEnvVar,
      finding.missingEnvVar,
      metadata.registryUrl,
      finding.registryUrl,
    ]
      .filter(Boolean)
      .join('\n'),
  );
  let base = finding;
  let normalizedMeta = metadata;
  if (parsedRegistryAuth) {
    const registryAuth = {
      ...parsedRegistryAuth,
      envVar:
        parsedRegistryAuth.envVar ||
        String(metadata.missingEnvVar ?? finding.missingEnvVar ?? 'FSA_PUB_TOKEN'),
      registryUrl:
        parsedRegistryAuth.registryUrl ||
        metadata.registryUrl ||
        finding.registryUrl ||
        undefined,
    };
    base = buildRegistryAuthFinding(registryAuth, {
      engineId: 'dependency_scan',
      sourceEngine: metadata.sourceEngine || 'scan_report',
    });
    normalizedMeta = base.metadata || {};
  }

  const responsibility = resolveFindingResponsibility(base);
  const rawId = String(base.id || '').toUpperCase();
  const rawCategory = String(base.category || '').toUpperCase();
  const hostCompatibility =
    rawId === 'HOST_COMPATIBILITY_ERROR' ||
    rawCategory === 'HOST_COMPATIBILITY' ||
    /host compatibility/i.test(String(base.title || ''));
  const isRegistryAuth =
    rawId === 'PUB_REGISTRY_AUTH_ERROR' ||
    Boolean(normalizedMeta.missingEnvVar);
  const packagesForFormat = uniqueStrings([
    ...offendingPackages,
    ...asArray(normalizedMeta.offendingPackages),
  ]);
  const conflictsForFormat = uniqueStrings([
    ...conflicts,
    ...asArray(normalizedMeta.conflicts),
  ]);
  const diagnosticsForFormat = uniqueStrings([
    ...diagnostics,
    ...asArray(normalizedMeta.diagnostics),
  ]);
  const hostConstraints: Record<string, string> = {};
  for (const source of [finding.hostConstraints, metadata.hostConstraints]) {
    if (source && typeof source === 'object') {
      for (const [pkg, value] of Object.entries(source)) {
        if (typeof value === 'string' && value.trim()) {
          hostConstraints[pkg] = value.trim();
        }
      }
    }
  }
  const format = isRegistryAuth
    ? registryAuthFormat(
        String(
          normalizedMeta.missingEnvVar ||
            base.missingEnvVar ||
            'FSA_PUB_TOKEN',
        ),
        normalizedMeta.registryUrl ||
          base.registryUrl ||
          undefined,
      )
    : hostCompatibility
      ? hostCompatibilityFormat(
          base,
          packagesForFormat,
          conflictsForFormat,
          hostConstraints,
        )
      : (() => {
          const whatHappened = String(
            base.description || base.title || 'A security issue was detected.',
          ).trim();
          const fixSteps = splitFixSteps(base.recommendation);
          if (fixSteps.length === 0) {
            fixSteps.push(
              'Review the finding, apply the required fix, then re-run the scan.',
            );
          }
          const whyItFailed = uniqueStrings([
            ...diagnosticsForFormat,
            ...conflictsForFormat,
          ]);
          if (whyItFailed.length === 0) {
            whyItFailed.push(whatHappened);
          }
          if (responsibility.party === 'PLATFORM') {
            return {
              whatHappened,
              whyItFailed,
              howToFix: fixSteps,
              requesterAction: 'No MiniApp change is required for this error.',
              platformAction:
                fixSteps[0] ||
                base.recommendation ||
                'Resolve the scan runner/platform configuration, then re-run the scan.',
            };
          }
          return {
            whatHappened,
            whyItFailed,
            howToFix: fixSteps,
            requesterAction:
              base.recommendation ||
              'Fix this issue in the MiniApp, then re-submit.',
            platformAction: 'No platform action is required.',
          };
        })();

  return {
    ...base,
    whatHappened: format.whatHappened,
    whyItFailed: format.whyItFailed,
    howToFix: format.howToFix,
    requesterAction: format.requesterAction,
    platformAction: format.platformAction,
    responsibleParty: responsibility.party,
    responsibleLabel: responsibility.label,
    responsibilityReason: responsibility.reason,
    ...(packagesForFormat.length ? { offendingPackages: packagesForFormat } : {}),
    ...(conflictsForFormat.length ? { conflicts: conflictsForFormat } : {}),
    ...(diagnosticsForFormat.length ? { diagnostics: diagnosticsForFormat } : {}),
    metadata: {
      ...normalizedMeta,
      responsibleParty: responsibility.party,
      responsibleLabel: responsibility.label,
      responsibilityReason: responsibility.reason,
    },
  };
}

/** Backwards-compatible alias used by existing callers/tests. */
export function normalizeStoredValidationFinding(finding: any): any {
  return formatValidationFinding(finding);
}

export function normalizeStoredValidationReport(report: any): any {
  if (!report || typeof report !== 'object') return report;
  const findings = Array.isArray(report.findings)
    ? report.findings.map(formatValidationFinding)
    : report.findings;
  const registryFinding = Array.isArray(findings)
    ? findings.find((f: any) => f?.id === 'PUB_REGISTRY_AUTH_ERROR')
    : null;
  if (!registryFinding) return { ...report, ...(findings ? { findings } : {}) };

  const envVar =
    registryFinding.metadata?.missingEnvVar ||
    registryFinding.missingEnvVar ||
    'FSA_PUB_TOKEN';
  const details = `Dependency resolution could not run: scan runner is missing registry credential "${envVar}".`;
  const checks =
    report.checks && typeof report.checks === 'object'
      ? {
          ...report.checks,
          ...(report.checks.dependency_scan
            ? {
                dependency_scan: {
                  ...report.checks.dependency_scan,
                  passed: false,
                  details,
                },
              }
            : {}),
        }
      : report.checks;

  return {
    ...report,
    ...(findings ? { findings } : {}),
    ...(checks ? { checks } : {}),
  };
}

export function normalizeStoredScanStages(stages: any, report: any): any {
  if (!stages || typeof stages !== 'object') return stages;
  const findings = Array.isArray(report?.findings) ? report.findings : [];
  const registryFinding = findings.find(
    (f: any) => f?.id === 'PUB_REGISTRY_AUTH_ERROR',
  );
  if (!registryFinding) return stages;

  const envVar =
    registryFinding.metadata?.missingEnvVar ||
    registryFinding.missingEnvVar ||
    'FSA_PUB_TOKEN';
  const details = `Dependency resolution could not run: scan runner is missing registry credential "${envVar}".`;
  const out: Record<string, any> = { ...stages };
  for (const key of ['dependency_scan', 'sca']) {
    if (out[key]) {
      out[key] = { ...out[key], status: 'FAILED', details };
    }
  }
  if (
    out.capability_gate?.status === 'FAILED' &&
    /host compatibility|host-merged|merged with SuperApp host|registry credential/i.test(
      String(out.capability_gate.details || ''),
    )
  ) {
    out.capability_gate = {
      ...out.capability_gate,
      status: 'COMPLETED',
      details: 'No capability issues detected.',
    };
  }
  return out;
}
