import {
  buildRegistryAuthFinding,
  parsePubRegistryAuthFailure,
} from '../../../common/utils/pub-registry-auth.util';

/**
 * Normalizes a scan-stage failure caused by a missing pub registry credential.
 * Shared by the Jenkins scan report normalizer and validation callback so the
 * same raw pub error always becomes the same actionable finding.
 */
export function buildRegistryAuthFindingFromText(
  rawText: string,
  options: { engineId?: string; sourceEngine?: string } = {},
) {
  const failure = parsePubRegistryAuthFailure(rawText);
  return failure
    ? buildRegistryAuthFinding(failure, {
        engineId: options.engineId || 'dependency_scan',
        sourceEngine: options.sourceEngine || 'scan_report',
      })
    : null;
}
