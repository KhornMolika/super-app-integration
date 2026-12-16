'use client';

import React from 'react';
import Link from 'next/link';
import SecurityFindingItem, {
  type SecurityFindingItemData,
} from '@/components/security/SecurityFindingItem';
import { normalizeSecurityFinding } from '@/lib/security-finding';
import type { FindingResponsibleParty } from '@/lib/finding-responsibility';

export interface IssueNotificationItem {
  id?: string;
  title: string;
  description?: string;
  severity?: string;
  category?: string;
  engineId?: string;
  packages?: string[];
  conflicts?: string[];
  diagnostics?: string[];
  missingEnvVar?: string;
  registryUrl?: string;
  responsibleParty?: FindingResponsibleParty;
  responsible?: string;
  responsibleLabel?: string;
  responsibilityReason?: string;
  whatHappened?: string;
  whyItFailed?: string[];
  howToFix?: string[];
  requesterAction?: string;
  platformAction?: string;
  fix?: string;
  metadata?: Record<string, any>;
}

export interface IssueNotificationBlock {
  checkId?: string;
  checkName: string;
  status: string;
  issueCount: number;
  findings: IssueNotificationItem[];
}

export interface IssueNotificationModel {
  version?: number;
  appName?: string;
  appVersion?: string;
  blocks: IssueNotificationBlock[];
  action?: { label?: string; url?: string };
  occurredAt?: string;
}

export function isIssueNotificationModel(value: unknown): value is IssueNotificationModel {
  if (!value || typeof value !== 'object') return false;
  const model = value as IssueNotificationModel;
  return Array.isArray(model.blocks) && model.blocks.length > 0;
}

function toFindingItem(
  finding: IssueNotificationItem,
  block: IssueNotificationBlock,
): SecurityFindingItemData {
  const normalized = normalizeSecurityFinding({
    id: finding.id || block.checkId || 'FINDING',
    severity: finding.severity || 'HIGH',
    title: finding.title,
    description: finding.description,
    category: finding.category,
    engineId: finding.engineId || block.checkId,
    recommendation: finding.fix,
    offendingPackages: finding.packages,
    conflicts: finding.conflicts,
    diagnostics: finding.diagnostics,
    missingEnvVar: finding.missingEnvVar,
    registryUrl: finding.registryUrl,
    whatHappened: finding.whatHappened,
    whyItFailed: finding.whyItFailed,
    howToFix: finding.howToFix,
    requesterAction: finding.requesterAction,
    platformAction: finding.platformAction,
    metadata: {
      ...(finding.metadata || {}),
      offendingPackages: finding.packages,
      conflicts: finding.conflicts,
      diagnostics: finding.diagnostics,
      missingEnvVar: finding.missingEnvVar,
      registryUrl: finding.registryUrl,
      responsibleParty: finding.responsibleParty,
      responsibleLabel: finding.responsibleLabel || finding.responsible,
      responsibilityReason: finding.responsibilityReason,
    },
  });
  return normalized as SecurityFindingItemData;
}

export default function IssueNotificationCard({
  model,
}: {
  model: IssueNotificationModel;
}) {
  const actionUrl = model.action?.url;

  return (
    <div className="space-y-4">
      {model.blocks.map((block, blockIdx) => {
        const normalizedFindings = block.findings.map((finding) =>
          toFindingItem(finding, block),
        );
        const hasRegistryAuth = normalizedFindings.some(
          (f) => f.id === 'PUB_REGISTRY_AUTH_ERROR',
        );
        const checkName =
          hasRegistryAuth &&
          (block.checkId === 'capability_gate' ||
            /host capability/i.test(block.checkName))
            ? 'Dependency Vulnerability Scan (SCA / CVE)'
            : block.checkName;
        return (
          <section
            key={`${block.checkName}-${blockIdx}`}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/20"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {checkName}
              </h4>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                {block.status} · {block.issueCount} issue
                {block.issueCount === 1 ? '' : 's'}
              </span>
            </div>

            <div className="space-y-3 p-4">
              {normalizedFindings.map((finding, idx) => (
                <SecurityFindingItem
                  key={`${finding.id || 'finding'}-${idx}`}
                  finding={finding}
                />
              ))}
            </div>
          </section>
        );
      })}

      {actionUrl && (
        <Link
          href={actionUrl}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
        >
          <span>{model.action?.label || 'View findings'}</span>
        </Link>
      )}
    </div>
  );
}
