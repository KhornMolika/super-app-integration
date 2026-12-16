export interface SecurityFindingLike {
  id?: string | null;
  title?: string | null;
  category?: string | null;
  engineId?: string | null;
  description?: string | null;
}

/**
 * Maps a scan finding to the security check that owns it. Host compatibility
 * findings belong to the Host Capability Gatekeeper Audit even when an older
 * scan report stored them under dependency_scan.
 */
export function resolveFindingStageId(finding: SecurityFindingLike): string {
  const id = String(finding?.id || '').toUpperCase();
  const category = String(finding?.category || '').toUpperCase();
  const title = String(finding?.title || '');
  if (
    id === 'HOST_COMPATIBILITY_ERROR' ||
    category === 'HOST_COMPATIBILITY' ||
    /host compatibility/i.test(title)
  ) {
    return 'capability_gate';
  }

  const engine = String(finding?.engineId || '').trim().toLowerCase();
  if (engine) return engine;

  const text = `${title} ${finding?.description || ''}`.toLowerCase();
  if (id.startsWith('CVE-') || text.includes('dependency') || text.includes('cve')) {
    return 'dependency_scan';
  }
  if (id.startsWith('GITLEAKS-') || text.includes('secret') || text.includes('api key')) {
    return 'secret_scan';
  }
  if (id.startsWith('PERM-') || text.includes('permission') || text.includes('capability')) {
    return 'capability_gate';
  }
  if (id.startsWith('SAST-') || text.includes('ast') || text.includes('sandbox')) {
    return 'sast';
  }
  if (id.startsWith('TLS-') || text.includes('tls') || text.includes('ssl')) {
    return 'domain_tls_audit';
  }
  if (id.startsWith('ZAP-') || text.includes('xss') || text.includes('dast')) {
    return 'dast_zap';
  }
  if (id.startsWith('SSRF-') || text.includes('ssrf')) {
    return 'ssrf';
  }
  return 'general';
}

export function isHostCompatibilityFinding(finding: SecurityFindingLike): boolean {
  return resolveFindingStageId(finding) === 'capability_gate' &&
    (String(finding?.id || '').toUpperCase() === 'HOST_COMPATIBILITY_ERROR' ||
      String(finding?.category || '').toUpperCase() === 'HOST_COMPATIBILITY' ||
      /host compatibility/i.test(String(finding?.title || '')));
}
