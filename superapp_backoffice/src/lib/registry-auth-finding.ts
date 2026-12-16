export interface RegistryAuthIssue {
  envVar: string;
  registryUrl?: string;
  diagnostics: string[];
}

/**
 * Detects a Dart/Flutter pub credential failure where a saved token refers to
 * an environment variable that is not defined in the runner process. Shared by
 * stored scan report rendering so legacy misleading host-compatibility reports
 * are shown as a scan environment configuration problem.
 */
export function parseRegistryAuthIssue(
  ...texts: unknown[]
): RegistryAuthIssue | null {
  const text = texts
    .flatMap((value) =>
      Array.isArray(value) ? value.map((v) => String(v ?? '')) : [String(value ?? '')],
    )
    .join('\n');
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
  return {
    envVar,
    ...(registryUrl ? { registryUrl } : {}),
    diagnostics: [
      `The package registry${registryUrl ? ` at ${registryUrl}` : ''} requires credentials from environment variable "${envVar}".`,
      `Environment variable "${envVar}" is not defined in this scan environment.`,
      'Dependency resolution stopped before package versions were checked.',
    ],
  };
}

export function registryAuthFindingCopy(issue: RegistryAuthIssue): {
  title: string;
  description: string;
  recommendation: string;
} {
  return {
    title: 'Registry credential missing on scan runner',
    description:
      `Dependency resolution could not run because the scan runner has no value for environment variable "${issue.envVar}"` +
      `${issue.registryUrl ? ` (needed for the package registry at ${issue.registryUrl})` : ''}. ` +
      'This is a scan environment configuration problem, not a dependency conflict or a defect in the MiniApp.',
    recommendation:
      `Reviewer / Platform team fix: set "${issue.envVar}" in the backend and Jenkins scan environment (the pub gateway token), ` +
      `confirm the registry${issue.registryUrl ? ` at ${issue.registryUrl}` : ''} is reachable, then re-run the scan. ` +
      'Requester / MiniApp developer: no pubspec.yaml change is required for this error.',
  };
}
