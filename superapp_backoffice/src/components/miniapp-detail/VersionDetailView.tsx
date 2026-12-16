'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Boxes,
  Calendar,
  Code2,
  ExternalLink,
  FileText,
  History,
  Info,
  KeyRound,
  Layers,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import { BackButton } from '@/components/ui/BackButton';
import SecurityFindingItem from '@/components/security/SecurityFindingItem';
import { normalizeSecurityFinding } from '@/lib/security-finding';
import {
  DetailChip,
  DetailField,
  DetailGrid,
  DetailSection,
  LinkValue,
  formatDateTime,
  type DetailTone,
} from './MiniAppDetailFields';

type VersionTab =
  | 'overview'
  | 'integration'
  | 'capabilities'
  | 'security'
  | 'terms'
  | 'metadata';

const STATUS_INFO: Record<string, { label: string; tone: DetailTone }> = {
  ACTIVE: { label: 'Active', tone: 'success' },
  PREVIOUS: { label: 'Previous', tone: 'neutral' },
  DEPRECATED: { label: 'Deprecated', tone: 'muted' },
  SUPERSEDED: { label: 'Superseded', tone: 'muted' },
  ARCHIVED: { label: 'Archived', tone: 'muted' },
  DRAFT: { label: 'Draft', tone: 'neutral' },
  PENDING_REVIEW: { label: 'Pending review', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'danger' },
  TESTING: { label: 'Testing', tone: 'info' },
  READY_TO_PUBLISH: { label: 'Ready to publish', tone: 'success' },
};

const TABS: Array<{ id: VersionTab; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Overview', icon: <Layers className="h-3.5 w-3.5" /> },
  { id: 'integration', label: 'Integration', icon: <Code2 className="h-3.5 w-3.5" /> },
  { id: 'capabilities', label: 'Capabilities', icon: <KeyRound className="h-3.5 w-3.5" /> },
  { id: 'security', label: 'Security', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
  { id: 'terms', label: 'Terms', icon: <Scale className="h-3.5 w-3.5" /> },
  { id: 'metadata', label: 'Metadata', icon: <FileText className="h-3.5 w-3.5" /> },
];

function pick(...values: unknown[]): string {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

function versionLabel(value?: string | null): string {
  const text = pick(value);
  if (!text) return '';
  return /^v/i.test(text) ? text : `v${text}`;
}

function humanizeKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function CapabilityIcon() {
  return <KeyRound className="h-4 w-4" />;
}

export default function VersionDetailView({
  detail,
  miniAppId,
}: {
  detail: any;
  miniAppId: string;
}) {
  const [activeTab, setActiveTab] = useState<VersionTab>('overview');
  const app = detail?.app || {};
  const version = detail?.version || {};
  const security = detail?.security || {};
  const build = detail?.build || {};
  const routeKey = pick(app.slug, app.id, miniAppId);
  const statusKey = String(version.status || 'DRAFT').toUpperCase();
  const statusInfo = STATUS_INFO[statusKey] || {
    label: statusKey.replace(/_/g, ' '),
    tone: 'neutral' as DetailTone,
  };
  const reportFindings = Array.isArray(security.report?.findings)
    ? security.report.findings.map((finding: any) => normalizeSecurityFinding(finding))
    : [];
  const checks = security.report?.checks || {};
  const checkEntries = Object.entries<any>(checks);
  const passedChecks = checkEntries.filter(([, c]) => c?.passed !== false).length;
  const capabilityRows = useMemo(() => {
    const detailed = Array.isArray(version.capabilityDetails)
      ? version.capabilityDetails
      : [];
    if (detailed.length > 0) {
      return detailed.map((c: any) => ({
        key: String(c.key || c.declaration?.type || c.declaration?.key || '—'),
        required: Boolean(c.required ?? c.declaration?.required),
        purpose: c.purpose ?? c.declaration?.purpose ?? null,
        status: c.status ?? null,
      }));
    }
    const declared = Array.isArray(version.capabilities)
      ? version.capabilities
      : [];
    return declared.map((c: any) => {
      if (typeof c === 'string') {
        return { key: c, required: false, purpose: null, status: null };
      }
      return {
        key: String(c?.key || c?.type || c?.capability || '—'),
        required: Boolean(c?.required),
        purpose: c?.purpose ?? null,
        status: c?.status ?? null,
      };
    });
  }, [version.capabilityDetails, version.capabilities]);
  const integrationConfig =
    version.integrationConfig && typeof version.integrationConfig === 'object'
      ? version.integrationConfig
      : {};
  const configEntries = Object.entries(integrationConfig).filter(
    ([, value]) => value !== undefined && value !== null && value !== '',
  );
  const legal = app.legal || {};

  return (
    <div className="space-y-5 pb-12">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <BackButton
              href={`/miniapps/${routeKey}?tab=versions`}
              ariaLabel="Back to Version History"
              className="mt-0.5"
            />
            <AppLogoAvatar
              logo={app.logo}
              name={app.name || app.appId}
              size="md"
              className="shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {app.name || app.appId || 'MiniApp'}
                </h1>
                <DetailChip tone={statusInfo.tone}>{statusInfo.label}</DetailChip>
                <span className="rounded-md border border-brand-500/20 bg-brand-500/10 px-2 py-0.5 font-mono text-xs font-bold text-brand-700 dark:text-brand-300">
                  {versionLabel(version.version)}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                {app.appId && <span className="font-mono">{app.appId}</span>}
                {version.integrationMethod && (
                  <span>{String(version.integrationMethod).replace(/_/g, ' ')}</span>
                )}
                {version.type && <span>{String(version.type)}</span>}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
            <Link
              href={`/miniapps/${miniAppId}/security?version=${encodeURIComponent(version.version || '')}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-brand-500" />
              <span>Open Security Report</span>
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </Link>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/25 dark:text-sky-200">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            You are viewing {versionLabel(version.version)} in read-only mode. Actions such as
            Edit, Submit, Review and Publish stay on the current MiniApp detail page.
          </span>
        </div>

        <div className="mt-4 flex max-w-full items-center gap-1 overflow-x-auto border-t border-slate-100 pt-3 scrollbar-none dark:border-slate-800">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <DetailSection title="Version summary" icon={<Layers className="h-4 w-4" />}>
              <DetailGrid>
                <DetailField label="Version" mono value={versionLabel(version.version)} />
                <DetailField label="Status">
                  <DetailChip tone={statusInfo.tone}>{statusInfo.label}</DetailChip>
                </DetailField>
                <DetailField label="Type" value={version.type || '—'} />
                <DetailField
                  label="Integration method"
                  value={String(version.integrationMethod || '—').replace(/_/g, ' ')}
                />
                <DetailField
                  label="Package / source"
                  mono
                  value={
                    pick(
                      integrationConfig.packageName,
                      integrationConfig.gitUrl,
                      integrationConfig.productionUrl,
                      integrationConfig.urlScheme,
                    ) || '—'
                  }
                />
                <DetailField
                  label="Capabilities"
                  value={`${capabilityRows.length} declared`}
                />
              </DetailGrid>
            </DetailSection>

            <DetailSection
              title="Release information"
              icon={<Calendar className="h-4 w-4" />}
            >
              <DetailGrid>
                <DetailField
                  label="Submitted"
                  value={formatDateTime(version.submittedAt) || '—'}
                />
                <DetailField
                  label="Released"
                  value={formatDateTime(version.releasedAt) || '—'}
                />
                <DetailField label="Released by" value={version.releasedBy || '—'} />
                <DetailField label="Created" value={formatDateTime(version.createdAt) || '—'} />
                <DetailField label="Scan status">
                  <DetailChip
                    tone={
                      String(security.status || '').toUpperCase() === 'PASSED'
                        ? 'success'
                        : String(security.status || '').toUpperCase() === 'FAILED'
                          ? 'danger'
                          : 'neutral'
                    }
                  >
                    {security.status || 'PENDING'}
                  </DetailChip>
                </DetailField>
                <DetailField
                  label="Scan score"
                  value={security.score === null || security.score === undefined ? '—' : `${security.score}/100`}
                />
              </DetailGrid>
            </DetailSection>
          </div>

          <DetailSection title="Changelog" icon={<History className="h-4 w-4" />}>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {version.changelog || 'No changelog was recorded for this version.'}
            </p>
          </DetailSection>
        </div>
      )}

      {activeTab === 'integration' && (
        <div className="space-y-5">
          <DetailSection title="Integration" icon={<Code2 className="h-4 w-4" />}>
            <DetailGrid>
              <DetailField
                label="Integration method"
                value={String(version.integrationMethod || '—').replace(/_/g, ' ')}
              />
              <DetailField label="Source type" value={integrationConfig.sourceType || '—'} />
              {integrationConfig.packageName && (
                <DetailField label="Package name" mono value={integrationConfig.packageName} />
              )}
              {integrationConfig.packageVersion && (
                <DetailField label="Package version" mono value={integrationConfig.packageVersion} />
              )}
              {integrationConfig.gitUrl && (
                <DetailField label="Git URL" mono value={integrationConfig.gitUrl} />
              )}
              {integrationConfig.productionUrl && (
                <DetailField label="Production URL" mono value={integrationConfig.productionUrl} />
              )}
              {integrationConfig.urlScheme && (
                <DetailField label="URL scheme" mono value={integrationConfig.urlScheme} />
              )}
              {integrationConfig.archiveChecksum && (
                <DetailField label="Checksum" mono value={integrationConfig.archiveChecksum} />
              )}
            </DetailGrid>
          </DetailSection>

          <DetailSection title="Configuration snapshot" icon={<Layers className="h-4 w-4" />}>
            {configEntries.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No integration configuration recorded.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {configEntries.map(([key, value]) => {
                  const isComplex =
                    typeof value === 'object' && value !== null;
                  if (isComplex) {
                    return (
                      <div
                        key={key}
                        className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/30"
                      >
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {humanizeKey(key)}
                        </p>
                        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-700 dark:text-slate-300">
                          {formatValue(value)}
                        </pre>
                      </div>
                    );
                  }
                  return (
                    <DetailField
                      key={key}
                      label={humanizeKey(key)}
                      mono={typeof value === 'string' && /[\\/]|^[a-f0-9]{16,}$/i.test(value)}
                      value={formatValue(value)}
                    />
                  );
                })}
              </div>
            )}
          </DetailSection>
        </div>
      )}

      {activeTab === 'capabilities' && (
        <DetailSection title="Capabilities" icon={<CapabilityIcon />}>
          {capabilityRows.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              This version declared no capabilities.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Capability</th>
                    <th className="px-4 py-2.5">Required</th>
                    <th className="px-4 py-2.5">Purpose</th>
                    <th className="px-4 py-2.5">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {capabilityRows.map((cap: any, idx: number) => (
                    <tr key={`${cap.key}-${idx}`}>
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {cap.key}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {cap.required ? 'Yes' : 'No'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {cap.purpose || '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <DetailChip
                          tone={
                            String(cap.status || '').toUpperCase() === 'APPROVED'
                              ? 'success'
                              : 'neutral'
                          }
                        >
                          {cap.status ? String(cap.status).toLowerCase() : '—'}
                        </DetailChip>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DetailSection>
      )}

      {activeTab === 'security' && (
        <div className="space-y-5">
          <DetailSection title="Security summary" icon={<ShieldCheck className="h-4 w-4" />}>
            <DetailGrid>
              <DetailField label="Scan status">
                <DetailChip
                  tone={
                    String(security.status || '').toUpperCase() === 'PASSED'
                      ? 'success'
                      : String(security.status || '').toUpperCase() === 'FAILED'
                        ? 'danger'
                        : 'neutral'
                  }
                >
                  {security.status || 'PENDING'}
                </DetailChip>
              </DetailField>
              <DetailField
                label="Score"
                value={security.score === null || security.score === undefined ? '—' : `${security.score}/100`}
              />
              <DetailField label="Checks passed" value={`${passedChecks} / ${checkEntries.length}`} />
              <DetailField label="Findings" value={String(reportFindings.length)} />
              <DetailField label="Completed" value={formatDateTime(security.completedAt) || '—'} />
              <DetailField label="Build status" value={build.status || 'IDLE'} />
            </DetailGrid>
            <div className="mt-4">
              <Link
                href={`/miniapps/${miniAppId}/security?version=${encodeURIComponent(version.version || '')}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Open full security report</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          </DetailSection>

          <DetailSection title="Security findings" icon={<FileText className="h-4 w-4" />}>
            {reportFindings.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No findings recorded for this version.
              </p>
            ) : (
              <div className="space-y-3">
                {reportFindings.slice(0, 10).map((finding: any, idx: number) => (
                  <SecurityFindingItem
                    key={`${finding.id || 'finding'}-${idx}`}
                    finding={finding}
                  />
                ))}
              </div>
            )}
          </DetailSection>
        </div>
      )}

      {activeTab === 'terms' && (
        <DetailSection title="Terms & privacy" icon={<Scale className="h-4 w-4" />}>
          <div className="space-y-5">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Terms of service URL
              </p>
              <div className="mt-1">
                <LinkValue href={legal.termsUrl} />
              </div>
              {legal.termsDescription && (
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {legal.termsDescription}
                </p>
              )}
            </div>
            <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Privacy policy URL
              </p>
              <div className="mt-1">
                <LinkValue href={legal.privacyPolicyUrl} />
              </div>
              {legal.privacyPolicyDescription && (
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {legal.privacyPolicyDescription}
                </p>
              )}
            </div>
          </div>
        </DetailSection>
      )}

      {activeTab === 'metadata' && (
        <div className="space-y-5">
          <DetailSection title="App snapshot" icon={<Boxes className="h-4 w-4" />}>
            <DetailGrid>
              <DetailField label="App name" value={app.name || '—'} />
              <DetailField label="App ID" mono value={app.appId || '—'} />
              <DetailField label="Tagline" value={app.tagline || '—'} />
              <DetailField label="Support email" value={app.supportEmail || '—'} />
              <DetailField label="Owner" value={app.ownerName || '—'} />
              <DetailField label="Owner email" value={app.ownerEmail || '—'} />
              <DetailField label="Target audience" value={app.targetAudience || '—'} />
              <DetailField
                label="Snapshot source"
                value={
                  version.snapshotSource === 'revision'
                    ? 'Captured revision snapshot'
                    : 'Current app metadata (no revision snapshot stored)'
                }
              />
              <DetailField label="Version row" mono value={version.id || '—'} />
            </DetailGrid>
            {app.description && (
              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Description</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {app.description}
                </p>
              </div>
            )}
          </DetailSection>
        </div>
      )}
    </div>
  );
}
