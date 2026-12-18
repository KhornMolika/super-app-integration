export type FindingResponsibleParty = 'REQUESTER' | 'PLATFORM';

export interface FindingResponsibility {
  party: FindingResponsibleParty;
  label: string;
  reason: string;
}

/**
 * Answers "who fixes this issue?" consistently in the Security page and
 * notification cards. Requester owns MiniApp code/dependencies/configuration;
 * Reviewer / Platform owns scan runner environment and platform configuration.
 */
export function resolveFindingResponsibility(finding: {
  id?: string | null;
  category?: string | null;
  engineId?: string | null;
  title?: string | null;
}): FindingResponsibility {
  const id = String(finding?.id || '').toUpperCase();
  const category = String(finding?.category || '').toUpperCase();
  const title = String(finding?.title || '');
  const platformOwned =
    id === 'PUB_REGISTRY_AUTH_ERROR' ||
    category === 'SCAN_ENVIRONMENT' ||
    category === 'SCANNER_ERROR' ||
    category === 'INFRASTRUCTURE' ||
    id.startsWith('SCANNER_ERROR_') ||
    /could not run|scanner did not|scan runner|registry credential/i.test(title);
  if (platformOwned) {
    return {
      party: 'PLATFORM',
      label: 'Reviewer / Platform team',
      reason: 'Scan runner environment, credentials, or platform configuration',
    };
  }
  return {
    party: 'REQUESTER',
    label: 'Requester / MiniApp developer',
    reason: 'MiniApp source code, dependencies, or configuration',
  };
}
