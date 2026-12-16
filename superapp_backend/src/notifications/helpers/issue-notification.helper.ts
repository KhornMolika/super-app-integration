import { STAGE_CATALOG } from '../../integrations/validation/validation-stage.catalog';
import {
  resolveFindingResponsibility,
  type FindingResponsibleParty,
} from '../../common/utils/finding-responsibility.util';
import { buildRegistryAuthDiagnostics } from '../../common/utils/pub-registry-auth.util';
import { formatValidationFinding } from '../../integrations/validation/helpers/scan-report-display.helper';

export interface IssueNotificationFindingInput {
  id?: string;
  severity?: string;
  title?: string;
  description?: string;
  category?: string;
  engineId?: string;
  recommendation?: string;
  metadata?: Record<string, any>;
  [key: string]: any;
}

export interface IssueNotificationItem {
  id?: string;
  title: string;
  description?: string;
  severity?: string;
  category?: string;
  engineId?: string;
  packages: string[];
  conflicts: string[];
  diagnostics?: string[];
  missingEnvVar?: string;
  registryUrl?: string;
  responsibleParty: FindingResponsibleParty;
  responsible: string;
  responsibleLabel?: string;
  responsibilityReason: string;
  whatHappened?: string;
  whyItFailed?: string[];
  howToFix?: string[];
  requesterAction?: string;
  platformAction?: string;
  fix?: string;
}

export interface IssueNotificationBlock {
  checkId: string;
  checkName: string;
  status: 'FAILED';
  issueCount: number;
  findings: IssueNotificationItem[];
}

export interface IssueNotificationModel {
  version: 1;
  appName?: string;
  appVersion?: string;
  blocks: IssueNotificationBlock[];
  action?: { label: string; url?: string };
  occurredAt: string;
}

const CHECK_NAMES: Record<string, string> = {
  capability_gate: 'Host Capability Gatekeeper Audit',
  dependency_scan: 'Dependency Vulnerability Scan (SCA / CVE)',
  secret_scan: 'Secret & API Key Leak Detection',
  sast: 'Static Application Security Testing (SAST)',
  sbom: 'Software Bill of Materials (SBOM)',
  license_compliance: 'Open Source License Compliance',
  malware_scan: 'Malware & Binary Signature Scan',
  ingest: 'Ingestion & Integrity Verification',
  ssrf: 'Pre-Flight & SSRF Defense',
  domain_tls_audit: 'Domain TLS/SSL & Transport Security',
  csp_headers_audit: 'Security Headers & CSP Audit',
  dast_zap: 'Dynamic Application Security Scan (DAST)',
  validation: 'MiniApp Validation',
};

export function checkNameForStage(stageId: string): string {
  return (
    STAGE_CATALOG[stageId]?.name ||
    CHECK_NAMES[stageId] ||
    stageId
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function resolveNotificationFindingStage(
  finding: IssueNotificationFindingInput,
): string {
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
  if (id.startsWith('CVE-') || text.includes('dependency') || text.includes('cve')) return 'dependency_scan';
  if (id.startsWith('GITLEAKS-') || text.includes('secret') || text.includes('api key')) return 'secret_scan';
  if (id.startsWith('PERM-') || text.includes('permission') || text.includes('capability')) return 'capability_gate';
  if (id.startsWith('SAST-') || text.includes('ast') || text.includes('sandbox')) return 'sast';
  if (id.startsWith('TLS-') || text.includes('tls') || text.includes('ssl')) return 'domain_tls_audit';
  if (id.startsWith('ZAP-') || text.includes('xss') || text.includes('dast')) return 'dast_zap';
  if (id.startsWith('SSRF-') || text.includes('ssrf')) return 'ssrf';
  return 'validation';
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((v) => String(v).trim()).filter(Boolean)
    : [];
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
}

export function buildIssueNotificationModel(input: {
  appName?: string;
  appVersion?: string;
  findings?: IssueNotificationFindingInput[];
  detailsUrl?: string;
  actionLabel?: string;
  occurredAt?: string;
}): IssueNotificationModel {
  const findings = input.findings || [];
  const blocks = new Map<string, IssueNotificationBlock>();

  for (const rawFinding of findings) {
    const finding = formatValidationFinding(rawFinding);
    const stageId = resolveNotificationFindingStage(finding);
    const rawDescription = String(finding.description || '');
    const metadata = finding.metadata || {};
    const isRegistryAuth =
      String(finding.id || '').toUpperCase() === 'PUB_REGISTRY_AUTH_ERROR' ||
      String(finding.category || '').toUpperCase() === 'SCAN_ENVIRONMENT' &&
        Boolean(metadata.missingEnvVar) ||
      Boolean(metadata.missingEnvVar);
    const isHostCompat =
      stageId === 'capability_gate' &&
      (String(finding.id || '').toUpperCase() === 'HOST_COMPATIBILITY_ERROR' ||
        String(finding.category || '').toUpperCase() === 'HOST_COMPATIBILITY' ||
        /host compatibility/i.test(String(finding.title || '')));

    let packages = isRegistryAuth
      ? []
      : stringArray(metadata.offendingPackages ?? finding.offendingPackages);
    if (packages.length === 0) {
      const match = rawDescription.match(/(?:Conflicting|Affected) packages:\s*([^.\n]+)/i);
      if (match) {
        packages = match[1].split(',').map((p) => p.trim()).filter(Boolean);
      }
    }

    let conflicts = isRegistryAuth
      ? []
      : stringArray(metadata.conflicts ?? finding.conflicts);
    if (!isRegistryAuth && conflicts.length === 0) {
      const reasonMatch = rawDescription.match(/(?:Reason|Errors):\s*([\s\S]+)$/i);
      if (reasonMatch) {
        conflicts = reasonMatch[1]
          .split('|')
          .map((r) => r.trim())
          .filter(Boolean);
      }
    }
    const registryEnvVar = isRegistryAuth
      ? String(metadata.missingEnvVar ?? finding.missingEnvVar ?? '').trim()
      : '';
    const registryUrl = isRegistryAuth
      ? String(metadata.registryUrl ?? finding.registryUrl ?? '').trim()
      : '';
    const diagnostics = isRegistryAuth
      ? buildRegistryAuthDiagnostics(
          registryEnvVar || 'FSA_PUB_TOKEN',
          registryUrl || undefined,
        )
      : stringArray(
          finding.diagnostics ??
            metadata.diagnostics ??
            rawFinding.diagnostics,
        );

    const rawTitle = String(finding.title || 'Security issue');
    const description = isHostCompat
      ? rawDescription.replace(/\.?\s*(?:Reason|Errors):[\s\S]*$/i, '.').trim()
      : rawDescription;
    const detail =
      description &&
      !/^MiniApp is incompatible with the SuperApp host\.?$/i.test(description)
        ? description
        : undefined;
    const missingEnvVar = registryEnvVar;
    const responsibility = resolveFindingResponsibility({
      id: finding.id,
      category: finding.category,
      engineId: finding.engineId,
      title: rawTitle,
    });
    const whatHappened = String(
      finding.whatHappened || detail || rawTitle,
    ).trim();
    const whyItFailed = stringArray(finding.whyItFailed);
    if (whyItFailed.length === 0) {
      whyItFailed.push(...uniqueStrings([...diagnostics, ...conflicts]));
    }
    if (whyItFailed.length === 0) whyItFailed.push(whatHappened);
    const howToFix = stringArray(finding.howToFix);
    if (howToFix.length === 0 && finding.recommendation) {
      howToFix.push(String(finding.recommendation));
    }
    const responsibleLabel = String(
      finding.responsibleLabel || responsibility.label,
    );
    const responsibilityReason = String(
      finding.responsibilityReason || responsibility.reason,
    );
    const requesterAction = String(
      finding.requesterAction ||
        (responsibility.party === 'PLATFORM'
          ? 'No MiniApp change is required for this error.'
          : finding.recommendation ||
            'Fix this issue in the MiniApp, then re-submit.'),
    );
    const platformAction = String(
      finding.platformAction ||
        (responsibility.party === 'PLATFORM'
          ? howToFix[0] ||
            finding.recommendation ||
            'Resolve the scan runner/platform configuration, then re-run the scan.'
          : 'No platform action is required.'),
    );

    const item: IssueNotificationItem = {
      ...(finding.id ? { id: String(finding.id) } : {}),
      title: rawTitle,
      ...(detail ? { description: detail } : {}),
      ...(finding.severity ? { severity: String(finding.severity).toUpperCase() } : {}),
      ...(finding.category ? { category: String(finding.category) } : {}),
      ...(finding.engineId ? { engineId: String(finding.engineId) } : {}),
      packages,
      conflicts,
      ...(diagnostics.length ? { diagnostics } : {}),
      ...(missingEnvVar ? { missingEnvVar } : {}),
      ...(registryUrl ? { registryUrl } : {}),
      responsibleParty: responsibility.party,
      responsible: responsibleLabel,
      responsibleLabel,
      responsibilityReason,
      whatHappened,
      whyItFailed,
      howToFix,
      requesterAction,
      platformAction,
      ...(finding.recommendation ? { fix: String(finding.recommendation) } : {}),
    };

    const existing = blocks.get(stageId);
    if (existing) {
      existing.findings.push(item);
      existing.issueCount = existing.findings.length;
    } else {
      blocks.set(stageId, {
        checkId: stageId,
        checkName: checkNameForStage(stageId),
        status: 'FAILED',
        issueCount: 1,
        findings: [item],
      });
    }
  }

  return {
    version: 1,
    ...(input.appName ? { appName: input.appName } : {}),
    ...(input.appVersion ? { appVersion: input.appVersion } : {}),
    blocks: Array.from(blocks.values()),
    ...(input.detailsUrl
      ? {
          action: {
            label: input.actionLabel || 'View details',
            url: input.detailsUrl,
          },
        }
      : {}),
    occurredAt: input.occurredAt || new Date().toISOString(),
  };
}

export function issueNotificationMetadata(
  model: IssueNotificationModel,
  extra: Record<string, any> = {},
): Record<string, any> {
  const first = model.blocks[0];
  const totalIssues = model.blocks.reduce((sum, b) => sum + b.issueCount, 0);
  return {
    ...extra,
    issueNotification: model,
    issueCount: totalIssues,
    checkName: first?.checkName,
    link: model.action?.url || extra.link || extra.url,
  };
}

export function formatIssueNotificationMessage(
  model: IssueNotificationModel,
): string {
  const first = model.blocks[0];
  const firstFinding = first?.findings[0];
  if (!first) return 'Security validation failed. Review the findings in Backoffice.';
  const totalIssues = model.blocks.reduce((sum, b) => sum + b.issueCount, 0);
  const parts = [
    `${first.checkName} failed with ${totalIssues} issue${totalIssues === 1 ? '' : 's'}.`,
    firstFinding?.title ? `${firstFinding.title}.` : '',
    firstFinding?.missingEnvVar
      ? `Missing registry credential environment variable: ${firstFinding.missingEnvVar}.`
      : '',
    firstFinding?.packages?.length
      ? `Conflicting packages: ${firstFinding.packages.join(', ')}.`
      : '',
    firstFinding?.responsible ? `Responsible: ${firstFinding.responsible}.` : '',
    firstFinding?.fix ? `Fix: ${firstFinding.fix}` : '',
  ];
  return parts.filter(Boolean).join(' ');
}
