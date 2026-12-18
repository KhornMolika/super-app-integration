export interface PubRegistryAuthFailure {
  registryUrl?: string;
  envVar: string;
  diagnostics: string[];
}

export function buildRegistryAuthDiagnostics(
  envVar: string,
  registryUrl?: string,
): string[] {
  return [
    `The package registry${registryUrl ? ` at ${registryUrl}` : ''} requires credentials from environment variable "${envVar}".`,
    `Environment variable "${envVar}" is not defined in this scan environment.`,
    'Dependency resolution stopped before package versions were checked.',
  ];
}

/**
 * Detects a Dart/Flutter pub credential failure where a saved token refers to
 * an environment variable that is not defined in the current runner process.
 * This is a scan environment problem, never a dependency conflict in the app.
 */
export function parsePubRegistryAuthFailure(
  rawOutput: string,
): PubRegistryAuthFailure | null {
  const text = String(rawOutput || '');
  if (!text) return null;

  const envMatch =
    text.match(
      /requires environment variable named\s+["'`]([^"'`\s]+)["'`][^\n]*?not defined/i,
    ) ||
    text.match(/requires environment variable named\s+["'`]([^"'`\s]+)["'`]/i) ||
    text.match(
      /environment variable\s+["'`]([^"'`\s]+)["'`][^\n]*?not defined/i,
    );
  if (!envMatch) return null;

  const urlMatch =
    text.match(/Saved credential for\s+["'`]([^"'`]+)["'`]/i) ||
    text.match(/credential for\s+["'`](https?:\/\/[^"'`]+)["'`]/i);

  const envVar = envMatch[1].trim();
  const registryUrl = urlMatch?.[1]?.trim() || undefined;
  const diagnostics = buildRegistryAuthDiagnostics(envVar, registryUrl);

  return { registryUrl, envVar, diagnostics };
}

export interface RegistryAuthFinding {
  id: 'PUB_REGISTRY_AUTH_ERROR';
  severity: 'HIGH';
  category: 'SCAN_ENVIRONMENT';
  engineId: string;
  title: 'Registry credential missing on scan runner';
  description: string;
  recommendation: string;
  metadata: {
    registryUrl?: string;
    missingEnvVar: string;
    diagnostics: string[];
    offendingPackages: string[];
    conflicts: string[];
    sourceEngine: string;
    responsibleParty: 'PLATFORM';
  };
}

export function buildRegistryAuthFinding(
  failure: PubRegistryAuthFailure,
  options: { engineId?: string; sourceEngine?: string } = {},
): RegistryAuthFinding {
  const envVar = failure.envVar || 'FSA_PUB_TOKEN';
  const registryUrl = failure.registryUrl;
  const registryLabel = registryUrl ? ` for "${registryUrl}"` : '';
  return {
    id: 'PUB_REGISTRY_AUTH_ERROR',
    severity: 'HIGH',
    category: 'SCAN_ENVIRONMENT',
    engineId: options.engineId || 'dependency_scan',
    title: 'Registry credential missing on scan runner',
    description:
      `Dependency resolution could not run because the scan runner has no value for environment variable "${envVar}"` +
      `${registryLabel ? ` (needed for the package registry at ${registryUrl})` : ''}. ` +
      'This is a scan environment configuration problem, not a dependency conflict or a defect in the MiniApp.',
    recommendation:
      `Reviewer / Platform team fix: set "${envVar}" in the backend and Jenkins scan environment (the pub gateway token), ` +
      `confirm the registry${registryUrl ? ` at ${registryUrl}` : ''} is reachable, then re-run the scan. ` +
      'Requester / MiniApp developer: no pubspec.yaml change is required for this error.',
    metadata: {
      ...(registryUrl ? { registryUrl } : {}),
      missingEnvVar: envVar,
      diagnostics: buildRegistryAuthDiagnostics(envVar, registryUrl),
      offendingPackages: [],
      conflicts: [],
      sourceEngine: options.sourceEngine || 'pubspec_precheck',
      responsibleParty: 'PLATFORM',
    },
  };
}
