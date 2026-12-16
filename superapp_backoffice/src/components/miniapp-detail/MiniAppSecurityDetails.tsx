'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowUpRight, Lock, ShieldCheck } from 'lucide-react';
import { ALL_SECURITY_CHECKS } from '@/components/forms/SecurityValidationSelector';
import SecurityFindingItem from '@/components/security/SecurityFindingItem';
import {
  normalizeSecurityFinding,
  type DisplaySecurityFinding,
} from '@/lib/security-finding';
import {
  DetailChip,
  DetailField,
  DetailGrid,
  DetailSection,
  formatDateTime,
  type DetailTone,
} from './MiniAppDetailFields';
import type { MiniAppDetailFormData } from './types';

function pick(...values: unknown[]): string {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

function scanStatusInfo(status: string): { label: string; tone: DetailTone } {
  switch (status) {
    case 'PASSED':
      return { label: 'Passed', tone: 'success' };
    case 'FAILED':
      return { label: 'Failed', tone: 'danger' };
    case 'RUNNING':
      return { label: 'Running', tone: 'info' };
    case 'PENDING':
    case 'QUEUED':
      return { label: 'Pending', tone: 'warning' };
    default:
      return { label: status ? status.charAt(0) + status.slice(1).toLowerCase() : 'Not scanned', tone: 'neutral' };
  }
}

export function MiniAppSecurityDetails({
  id,
  formData,
}: {
  id: string;
  formData: MiniAppDetailFormData;
}) {
  const data = formData as any;
  const method = pick(data.integrationMethod, 'WEBVIEW').toUpperCase();
  const isCompiled = method === 'FLUTTER_PACKAGE' || method === 'NATIVE_SDK';

  const selectedIds = (Array.isArray(data.securityChecks) ? data.securityChecks : [])
    .map((check: any) => (typeof check === 'string' ? check : check?.id))
    .filter(Boolean)
    .map((checkId: string) => String(checkId));

  const configuredChecks: Array<{
    id: string;
    name: string;
    description: string;
    tool: string;
  }> = selectedIds.map((checkId: string) => {
    const catalog = ALL_SECURITY_CHECKS as Array<{
      id: string;
      name: string;
      description: string;
      tool: string;
    }>;
    const found = catalog.find((check) => check.id === checkId);
    return (
      found || {
        id: checkId,
        name: checkId.replace(/_/g, ' '),
        description: '',
        tool: '',
      }
    );
  });

  const validationStatus = pick(data.validationStatus).toUpperCase();
  const report = data.validationReport || null;
  const hasScanActivity =
    ['PASSED', 'FAILED', 'RUNNING', 'QUEUED'].includes(validationStatus) ||
    Boolean(report?.completedAt) ||
    Object.keys(data.validationStages || {}).length > 0;
  const isDraftNotSubmitted =
    pick(data.appStatus, 'DRAFT').toUpperCase() === 'DRAFT' &&
    pick(data.versionStage, 'DRAFT').toUpperCase() === 'DRAFT' &&
    !hasScanActivity;
  const scanStatus = isDraftNotSubmitted
    ? { label: 'Not scanned yet', tone: 'neutral' as DetailTone }
    : scanStatusInfo(validationStatus);
  const lastScanAt = pick(
    report?.completedAt,
    report?.scannedAt,
    report?.updatedAt,
    data.validationStages?.RELEASE_ASSEMBLY?.completedAt,
    data.validationStages?.BUILD?.completedAt,
  );
  const reportFindings: DisplaySecurityFinding[] = (
    Array.isArray(report?.findings) ? report.findings : []
  ).map((finding: any) => normalizeSecurityFinding(finding));
  const issuesCount = Array.isArray(data.issues) && data.issues.length > 0
    ? data.issues.length
    : reportFindings.length > 0
      ? reportFindings.length
      : Array.isArray(data.issues)
        ? data.issues.length
        : null;
  const scanScore =
    report?.score ??
    data.validationScore ??
    (validationStatus === 'PASSED' ? 100 : null);
  const failedChecks = Object.entries<any>(report?.checks || {})
    .filter(([, check]) => check?.passed === false)
    .map(([key]) => {
      const catalog = (ALL_SECURITY_CHECKS as Array<{ id: string; name: string }>).find(
        (check) => check.id === key,
      );
      return catalog?.name || key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    });
  const topFinding =
    reportFindings.find(
      (finding) =>
        String(finding.severity || '').toUpperCase() === 'HIGH' ||
        String(finding.severity || '').toUpperCase() === 'CRITICAL',
    ) ||
    reportFindings[0] ||
    null;

  const webViewConfig =
    data.integrationConfigWebView ||
    (method === 'WEBVIEW' ? data.integrationConfig : {}) ||
    {};
  const domainVerified = Boolean(data.isDomainVerified || webViewConfig.isDomainVerified);
  const domainVerifiedAt = pick(data.domainVerifiedAt, webViewConfig.domainVerifiedAt);

  return (
    <div className="space-y-6">
      <DetailSection
        title="Configured checks"
        icon={<ShieldCheck className="h-4 w-4" />}
      >
        {configuredChecks.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No additional security checks are configured.
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {configuredChecks.map((check) => (
              <li
                key={check.id}
                className="flex items-start gap-3 rounded-xl border border-slate-200/70 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/20"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                >
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {check.name}
                  </p>
                  {check.tool ? (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{check.tool}</p>
                  ) : null}
                  {check.description ? (
                    <p className="mt-1 max-w-prose text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {check.description}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-5 flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-950/40 dark:text-slate-300">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span>
            Always runs:{' '}
            {isCompiled ? 'package integrity check (SHA-256)' : 'domain and network safety check'}.
          </span>
        </p>
      </DetailSection>

      <DetailSection
        title="Scan summary"
        icon={<ShieldCheck className="h-4 w-4" />}
        action={
          id ? (
            <Link
              href={`/miniapps/${id}/security`}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 transition-colors hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-brand-300 dark:hover:bg-brand-950/30"
            >
              Open security report
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : undefined
        }
      >
        <DetailGrid>
          <DetailField label="Latest scan status">
            <DetailChip tone={scanStatus.tone}>{scanStatus.label}</DetailChip>
          </DetailField>
          <DetailField label="Last scan" value={formatDateTime(lastScanAt)} />
          <DetailField
            label="Scan score"
            value={scanScore === null ? undefined : `${scanScore}/100`}
          />
          <DetailField
            label="Open issues"
            value={issuesCount === null ? undefined : String(issuesCount)}
          />
          {failedChecks.length > 0 ? (
            <DetailField label="Failed checks" value={failedChecks.join(', ')} />
          ) : null}
          {scanStatus.label === 'Failed' && topFinding ? (
            <DetailField
              label="Finding owner"
              value={topFinding.responsibleLabel}
            />
          ) : null}
          {method === 'WEBVIEW' ? (
            <DetailField label="Domain verification">
              <DetailChip tone={domainVerified ? 'success' : 'warning'}>
                {domainVerified ? 'Verified' : 'Not verified'}
              </DetailChip>
            </DetailField>
          ) : null}
          {method === 'WEBVIEW' && domainVerified && domainVerifiedAt ? (
            <DetailField label="Verified at" value={formatDateTime(domainVerifiedAt)} />
          ) : null}
        </DetailGrid>
        {isDraftNotSubmitted ? (
          <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-950/40 dark:text-slate-300">
            Saving a draft does not start a scan. The security scan starts automatically when you submit the version for review.
          </p>
        ) : scanStatus.label === 'Failed' && topFinding ? (
          <div className="mt-5 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Top finding
            </p>
            <SecurityFindingItem finding={topFinding} />
          </div>
        ) : null}
      </DetailSection>
    </div>
  );
}

export default MiniAppSecurityDetails;
