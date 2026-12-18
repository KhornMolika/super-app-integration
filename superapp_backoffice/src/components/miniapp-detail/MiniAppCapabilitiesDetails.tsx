'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, KeyRound } from 'lucide-react';
import { miniappsApi } from '@/api';
import {
  DetailChip,
  DetailSection,
  LinkValue,
  type DetailTone,
} from './MiniAppDetailFields';
import type {
  CapabilityGateEvaluation,
  MiniAppDetailFormData,
} from './types';

type CapabilityRow = {
  type: string;
  purpose: string;
  required: boolean;
  termsUrl?: string;
  status?: string;
};

type VersionCapabilityReviewRow = {
  version?: string;
  status?: string;
  reviewStatus?: string | null;
  capabilities?: Array<{ key?: string; status?: string }>;
};

function normalizeRow(raw: any, fallbackKey: string): CapabilityRow {
  if (typeof raw === 'string') {
    return { type: raw, purpose: '', required: true };
  }
  return {
    type: String(raw?.type || raw?.key || raw?.name || fallbackKey),
    purpose: String(raw?.purpose || raw?.justification || ''),
    required: raw?.required !== false,
    termsUrl: raw?.termsUrl ? String(raw.termsUrl) : undefined,
    status: raw?.status || raw?.approvalStatus || raw?.reviewStatus || undefined,
  };
}

function formatVersion(version?: string | null): string {
  const clean = String(version || '').trim().replace(/^v/i, '');
  return clean ? `v${clean}` : '';
}

function unsupportedReasonText(evaluation: CapabilityGateEvaluation): string {
  switch (evaluation.reason) {
    case 'NOT_IN_CATALOG':
      return 'Not provided by the SuperApp host yet.';
    case 'DISALLOWED_BY_POLICY':
      return 'Unavailable: disabled by SuperApp host capability policy.';
    case 'RETIRED':
      return 'Unavailable: retired from the SuperApp host.';
    case 'REQUIRES_NEWER_SUPER_APP': {
      const version = formatVersion(evaluation.availableFrom);
      return version
        ? `Requires SuperApp ${version} or newer.`
        : 'Requires a newer SuperApp version.';
    }
    default:
      return 'Not supported by the current SuperApp host.';
  }
}

function reviewStatusChip(
  status?: string | null,
): { label: string; tone: DetailTone } | null {
  if (!status) return null;
  const normalized = String(status).trim().toUpperCase();
  if (!normalized) return null;
  if (normalized === 'APPROVED') return { label: 'Approved', tone: 'success' };
  if (normalized === 'REQUESTED') return { label: 'Pending review', tone: 'warning' };
  if (normalized === 'REJECTED' || normalized === 'DECLINED' || normalized === 'DENIED') {
    return {
      label: normalized === 'REJECTED' ? 'Rejected' : 'Declined',
      tone: 'danger',
    };
  }
  const label = normalized
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^\w/, (char) => char.toUpperCase());
  return { label, tone: 'neutral' };
}

function gateStatusChip(
  evaluation?: CapabilityGateEvaluation,
): { label: string; tone: DetailTone } | null {
  if (!evaluation) return null;
  return evaluation.supported
    ? { label: 'Supported', tone: 'success' }
    : { label: 'Unsupported', tone: 'danger' };
}

/** Picks the capability review state of the version being prepared or served. */
function selectReviewCapabilities(
  rows: VersionCapabilityReviewRow[],
  hasPendingRevision: boolean,
): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(rows) || rows.length === 0) return map;

  const inProgress = (row: VersionCapabilityReviewRow) =>
    row.status !== 'ACTIVE' && row.status !== 'PREVIOUS';

  let target: VersionCapabilityReviewRow | undefined;
  if (hasPendingRevision) {
    target = rows.find((row) => Boolean(row.reviewStatus)) || rows.find(inProgress);
  }
  if (!target) target = rows.find((row) => row.status === 'ACTIVE');
  if (!target) target = rows.find(inProgress) || rows[0];

  for (const capability of target?.capabilities || []) {
    const key = String(capability?.key || '').trim().toLowerCase();
    if (key && capability?.status) {
      map.set(key, String(capability.status).toUpperCase());
    }
  }
  return map;
}

export function MiniAppCapabilitiesDetails({
  formData,
  id,
}: {
  formData: MiniAppDetailFormData;
  id?: string;
}) {
  const rawPermissions = Array.isArray(formData.permissions) ? formData.permissions : [];
  const rows = rawPermissions
    .map((permission: any, index: number) => normalizeRow(permission, `capability-${index}`))
    .filter((row) => row.type);

  const availability = formData.capabilityAvailability;
  const miniAppId = String(formData.id || id || '');
  const [versionCapabilityRows, setVersionCapabilityRows] = useState<
    VersionCapabilityReviewRow[]
  >([]);

  useEffect(() => {
    let cancelled = false;
    if (!miniAppId) {
      setVersionCapabilityRows([]);
      return;
    }
    miniappsApi
      .getVersionCapabilities(miniAppId)
      .then((result: any) => {
        if (cancelled) return;
        setVersionCapabilityRows(Array.isArray(result) ? result : []);
      })
      .catch(() => {
        if (!cancelled) setVersionCapabilityRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [miniAppId]);

  const reviewStatusByKey = useMemo(
    () => selectReviewCapabilities(versionCapabilityRows, Boolean(formData.pendingRevision)),
    [versionCapabilityRows, formData.pendingRevision],
  );

  const availabilityByKey = useMemo(() => {
    const map = new Map<string, CapabilityGateEvaluation>();
    (availability?.capabilities || []).forEach((evaluation) => {
      const key = String(evaluation.key || '').trim().toLowerCase();
      if (key) map.set(key, evaluation);
    });
    return map;
  }, [availability]);

  const resolveGateEvaluation = (row: CapabilityRow, index: number) => {
    const direct = availabilityByKey.get(row.type.trim().toLowerCase());
    if (direct) return direct;
    const list = availability?.capabilities || [];
    // Catalog aliases report the canonical catalog key, so preserve declaration order.
    if (list.length === rows.length) return list[index];
    return undefined;
  };

  return (
    <DetailSection
      title="Declared capabilities"
      icon={<KeyRound className="h-4 w-4" />}
      action={
        rows.length > 0 ? (
          <DetailChip tone="muted">{rows.length}</DetailChip>
        ) : undefined
      }
    >
      {availability && availability.launchable === false && availability.unavailableReason ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p>
            <span className="font-semibold">Not launchable yet.</span>{' '}
            {availability.unavailableReason}
          </p>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No capabilities declared
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            This app does not request device capabilities.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200/70 dark:divide-slate-800">
          {rows.map((row, index) => {
            const evaluation = resolveGateEvaluation(row, index);
            const gateChip = gateStatusChip(evaluation);
            const reviewChip = reviewStatusChip(
              reviewStatusByKey.get(row.type.trim().toLowerCase()) || row.status,
            );

            return (
              <li
                key={`${row.type}-${index}`}
                className="py-4 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="break-all font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {row.type}
                  </code>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <DetailChip tone={row.required ? 'info' : 'neutral'}>
                      {row.required ? 'Required' : 'Optional'}
                    </DetailChip>
                    {reviewChip ? (
                      <DetailChip tone={reviewChip.tone}>{reviewChip.label}</DetailChip>
                    ) : null}
                    {gateChip ? (
                      <DetailChip tone={gateChip.tone}>{gateChip.label}</DetailChip>
                    ) : null}
                  </div>
                </div>
                <p className="mt-1.5 max-w-prose break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {row.purpose || '—'}
                </p>
                {evaluation && !evaluation.supported ? (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {unsupportedReasonText(evaluation)}
                  </p>
                ) : null}
                {row.termsUrl ? (
                  <div className="mt-1.5">
                    <LinkValue href={row.termsUrl} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </DetailSection>
  );
}

export default MiniAppCapabilitiesDetails;
