export const GIT_ONLY_FLUTTER_KEYS = [
  'gitUrl',
  'repoUrl',
  'gitBranch',
  'gitTag',
  'gitPath',
  'path',
  'ref',
  'commitSha',
  'isPrivateRepo',
  'authMethod',
  'deployKey',
  'deployPublicKey',
  'deployKeyFingerprint',
  'hasDeployKey',
  'gitAccessToken',
  'hasGitAccessToken',
  'gitWidgetCandidates',
  'gitEntryPointCandidates',
] as const;

export function clearGitFieldsForArtifact<T extends Record<string, any>>(
  config?: T | null,
): Record<string, any> {
  const next: Record<string, any> = {
    ...(config || {}),
    sourceType: 'ARTIFACT',
  };
  for (const key of GIT_ONLY_FLUTTER_KEYS) {
    delete next[key];
  }
  return next;
}

export function sanitizeFlutterConfigForSubmit<T extends Record<string, any>>(
  config?: T | null,
): Record<string, any> | undefined {
  if (!config) return undefined;
  const sourceType = String(config.sourceType || '').toUpperCase();
  if (sourceType !== 'GIT') {
    return clearGitFieldsForArtifact(config);
  }
  return { ...config };
}
