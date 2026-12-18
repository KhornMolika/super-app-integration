import {
  parseRegistryAuthIssue,
  registryAuthFindingCopy,
} from './registry-auth-finding';
import {
  resolveFindingResponsibility,
  type FindingResponsibleParty,
} from './finding-responsibility';

export interface DisplaySecurityFinding {
  id: string;
  severity: string;
  title: string;
  description: string;
  engineId?: string;
  category?: string;
  filePath?: string;
  lineNumber?: number;
  cveId?: string;
  recommendation?: string;
  offendingPackages?: string[];
  conflicts?: string[];
  diagnostics?: string[];
  missingEnvVar?: string;
  registryUrl?: string;
  responsibleParty: FindingResponsibleParty;
  responsibleLabel: string;
  responsibilityReason: string;
  whatHappened: string;
  whyItFailed: string[];
  howToFix: string[];
  requesterAction: string;
  platformAction: string;
}

function toStringArray(value: unknown): string[] {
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

/**
 * One normalization path for all Backoffice security finding views: Security
 * page, Scan summary, status badges, and legacy stored reports. Always returns
 * the current structured issue-item shape.
 */
export function normalizeSecurityFinding(input: any): DisplaySecurityFinding {
  const f = input || {};
  const metadata =
    f.metadata && typeof f.metadata === 'object' ? f.metadata : {};
  const rawDescription = String(f.description || '');
  const reportedPackages = metadata.offendingPackages ?? f.offendingPackages;
  const reportedConflicts = metadata.conflicts ?? f.conflicts;
  const hostConstraints: Record<string, string> = {};
  for (const source of [f.hostConstraints, metadata.hostConstraints]) {
    if (source && typeof source === 'object') {
      for (const [pkg, value] of Object.entries(source)) {
        if (typeof value === 'string' && value.trim()) {
          hostConstraints[pkg] = value.trim();
        }
      }
    }
  }
  const title = String(f.title || 'Security Finding');
  const rawCategory = String(f.category || metadata.category || '').toUpperCase();
  const rawId = String(f.id || '').toUpperCase();
  const hostCompat =
    rawId === 'HOST_COMPATIBILITY_ERROR' ||
    rawCategory === 'HOST_COMPATIBILITY' ||
    /host compatibility/i.test(title);

  const parsedRegistry = parseRegistryAuthIssue(
    title,
    rawDescription,
    reportedConflicts,
    reportedPackages,
    metadata.diagnostics ?? f.diagnostics,
    metadata.missingEnvVar ?? f.missingEnvVar,
    metadata.registryUrl ?? f.registryUrl,
  );
  if (parsedRegistry) {
    const registryIssue = {
      ...parsedRegistry,
      envVar:
        parsedRegistry.envVar ||
        String(metadata.missingEnvVar ?? f.missingEnvVar ?? 'FSA_PUB_TOKEN'),
      registryUrl:
        parsedRegistry.registryUrl ||
        metadata.registryUrl ||
        f.registryUrl ||
        undefined,
    };
    const copy = registryAuthFindingCopy(registryIssue);
    const responsibility = resolveFindingResponsibility({
      id: 'PUB_REGISTRY_AUTH_ERROR',
      category: 'SCAN_ENVIRONMENT',
      title: copy.title,
    });
    const registryUrl = registryIssue.registryUrl;
    return {
      id: 'PUB_REGISTRY_AUTH_ERROR',
      severity: 'HIGH',
      title: copy.title,
      description: copy.description,
      engineId: 'dependency_scan',
      category: 'SCAN_ENVIRONMENT',
      filePath: f.filePath || metadata.filePath,
      lineNumber: f.lineNumber || metadata.lineNumber,
      cveId: f.cveId || metadata.cveId,
      recommendation: copy.recommendation,
      offendingPackages: [],
      conflicts: [],
      diagnostics: registryIssue.diagnostics,
      missingEnvVar: registryIssue.envVar,
      ...(registryUrl ? { registryUrl } : {}),
      responsibleParty: responsibility.party,
      responsibleLabel: responsibility.label,
      responsibilityReason: responsibility.reason,
      whatHappened:
        'Dependency resolution could not start because the scan runner is missing the registry credential environment variable.',
      whyItFailed: registryIssue.diagnostics,
      howToFix: [
        `Set ${registryIssue.envVar} in the backend/Jenkins scan environment.`,
        `Verify the configured pub registry${registryUrl ? ` (${registryUrl})` : ''} is reachable.`,
        'Re-run the security scan.',
      ],
      requesterAction: 'No pubspec.yaml change is required for this error.',
      platformAction: `Configure "${registryIssue.envVar}" on the scan runner and re-run the scan.`,
    };
  }

  const packageMatch = rawDescription.match(
    /(?:Conflicting|Affected) packages:\s*([^.\n]+)/i,
  );
  const reasonMatch = rawDescription.match(/(?:Reason|Errors):\s*([\s\S]+)$/i);
  const offendingPackages = uniqueStrings(
    Array.isArray(reportedPackages)
      ? reportedPackages.map(String)
      : packageMatch
        ? packageMatch[1].split(',').map((p: string) => p.trim()).filter(Boolean)
        : [],
  );
  const conflicts = uniqueStrings(
    Array.isArray(reportedConflicts)
      ? reportedConflicts.map(String)
      : reasonMatch
        ? reasonMatch[1]
            .split('|')
            .map((r: string) => r.trim())
            .filter(Boolean)
        : [],
  );
  const diagnostics = uniqueStrings(
    toStringArray(metadata.diagnostics ?? f.diagnostics),
  );
  const description = hostCompat
    ? rawDescription.replace(/\.?\s*(?:Reason|Errors):[\s\S]*$/i, '.').trim()
    : rawDescription;
  const responsibility = resolveFindingResponsibility({
    id: f.id,
    category: f.category || metadata.category,
    engineId: f.engineId || metadata.engineId,
    title,
  });

  const hostConstraintLines = offendingPackages
    .filter((pkg) => hostConstraints[pkg])
    .map((pkg) => `The SuperApp host pins ${pkg} to ${hostConstraints[pkg]}.`);
  const hostWhy = uniqueStrings([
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
  if (hostWhy.length === 0) {
    hostWhy.push(
      'The MiniApp dependency graph could not be resolved against the SuperApp host constraints.',
      'No specific conflicting package was recorded in this report. Re-run the scan to capture the exact dependency conflict or platform error.',
    );
  }
  const hostHow: string[] = [];
  for (const pkg of offendingPackages) {
    const target = hostConstraints[pkg];
    if (target) {
      hostHow.push(
        `Change ${pkg} in the MiniApp pubspec.yaml (or dependency_overrides) to ${target} to match the SuperApp host.`,
      );
    } else {
      hostHow.push(
        `Upgrade or replace ${pkg} (or the dependency that pulls it in) with a version compatible with the SuperApp host constraints.`,
      );
    }
  }
  if (hostHow.length === 0) {
    hostHow.push(
      'Update the MiniApp pubspec.yaml dependency constraints to match the SuperApp host.',
    );
  }
  hostHow.push(
    'Run flutter pub get locally and confirm it resolves.',
    'Upload the updated package and re-scan.',
  );
  const hostActionSummary = offendingPackages
    .map((pkg) =>
      hostConstraints[pkg]
        ? `${pkg} → ${hostConstraints[pkg]}`
        : `${pkg} (upgrade or replace)`,
    )
    .join(', ');
  const hostFormat = hostCompat
    ? {
        whatHappened:
          !description ||
          /^MiniApp is incompatible with the SuperApp host\.?$/i.test(description)
            ? 'The MiniApp could not be resolved against the SuperApp host.'
            : description,
        whyItFailed: hostWhy,
        howToFix: hostHow,
        requesterAction: hostActionSummary
          ? `Update the MiniApp pubspec.yaml constraints to match the SuperApp host: ${hostActionSummary}.`
          : 'Update the MiniApp pubspec.yaml dependency constraints to match the SuperApp host.',
        platformAction:
          'No action needed unless the SuperApp host constraints must change.',
      }
    : null;

  const fixSteps = splitFixSteps(
    f.recommendation || metadata.recommendation,
  );
  const serverWhy = toStringArray(f.whyItFailed);
  const serverHow = toStringArray(f.howToFix);
  const whatHappened = hostFormat
    ? String(f.whatHappened || hostFormat.whatHappened).trim()
    : String(f.whatHappened || description || title).trim();
  const whyItFailed = hostFormat
    ? serverWhy.length
      ? serverWhy
      : hostFormat.whyItFailed
    : serverWhy.length
      ? serverWhy
      : uniqueStrings([...diagnostics, ...conflicts]);
  if (whyItFailed.length === 0) {
    whyItFailed.push(whatHappened);
  }
  const howToFix = hostFormat
    ? serverHow.length
      ? serverHow
      : hostFormat.howToFix
    : serverHow.length
      ? serverHow
      : fixSteps;
  if (howToFix.length === 0) {
    howToFix.push(
      'Review the finding, apply the required fix, then re-run the scan.',
    );
  }
  const requesterAction = hostFormat
    ? String(f.requesterAction || hostFormat.requesterAction)
    : String(
        f.requesterAction ||
          (responsibility.party === 'PLATFORM'
            ? 'No MiniApp change is required for this error.'
            : f.recommendation ||
              metadata.recommendation ||
              'Fix this issue in the MiniApp, then re-submit.'),
      );
  const platformAction = hostFormat
    ? String(f.platformAction || hostFormat.platformAction)
    : String(
        f.platformAction ||
          (responsibility.party === 'PLATFORM'
            ? howToFix[0] ||
              f.recommendation ||
              'Resolve the scan runner/platform configuration, then re-run the scan.'
            : 'No platform action is required.'),
      );

  return {
    id: f.id || 'FINDING',
    severity: String(f.severity || 'HIGH').toUpperCase(),
    title,
    description,
    engineId: f.engineId || metadata.engineId,
    category: f.category || metadata.category,
    filePath: f.filePath || metadata.filePath,
    lineNumber: f.lineNumber || metadata.lineNumber,
    cveId: f.cveId || metadata.cveId,
    recommendation: f.recommendation || metadata.recommendation,
    offendingPackages,
    conflicts,
    ...(diagnostics.length ? { diagnostics } : {}),
    ...(f.missingEnvVar || metadata.missingEnvVar
      ? { missingEnvVar: String(f.missingEnvVar || metadata.missingEnvVar) }
      : {}),
    ...(f.registryUrl || metadata.registryUrl
      ? { registryUrl: String(f.registryUrl || metadata.registryUrl) }
      : {}),
    responsibleParty: responsibility.party,
    responsibleLabel: responsibility.label,
    responsibilityReason: responsibility.reason,
    whatHappened,
    whyItFailed,
    howToFix,
    requesterAction,
    platformAction,
  };
}
