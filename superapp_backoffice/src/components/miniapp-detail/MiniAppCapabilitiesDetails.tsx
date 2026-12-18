'use client';

import React from 'react';
import { KeyRound } from 'lucide-react';
import {
  DetailChip,
  DetailSection,
  LinkValue,
  type DetailTone,
} from './MiniAppDetailFields';
import type { MiniAppDetailFormData } from './types';

type CapabilityRow = {
  type: string;
  purpose: string;
  required: boolean;
  termsUrl?: string;
  status?: string;
};

function normalizeRow(raw: any, fallbackKey: string): CapabilityRow {
  if (typeof raw === 'string') {
    return { type: raw, purpose: '', required: true };
  }
  return {
    type: String(raw?.type || raw?.key || fallbackKey),
    purpose: String(raw?.purpose || raw?.justification || ''),
    required: raw?.required !== false,
    termsUrl: raw?.termsUrl ? String(raw.termsUrl) : undefined,
    status: raw?.status || raw?.approvalStatus || raw?.reviewStatus || undefined,
  };
}

export function MiniAppCapabilitiesDetails({ formData }: { formData: MiniAppDetailFormData }) {
  const rawPermissions = Array.isArray(formData.permissions) ? formData.permissions : [];
  const rows = rawPermissions
    .map((permission: any, index: number) => normalizeRow(permission, `capability-${index}`))
    .filter((row) => row.type);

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
            const statusLabel = row.status ? String(row.status).replace(/_/g, ' ') : '';
            const statusTone: DetailTone =
              /approved|active|enabled/i.test(statusLabel)
                ? 'success'
                : /reject|denied|failed/i.test(statusLabel)
                  ? 'danger'
                  : /pending|review/i.test(statusLabel)
                    ? 'warning'
                    : 'neutral';

            return (
              <li
                key={`${row.type}-${index}`}
                className="py-4 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="break-all font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {row.type}
                  </code>
                  <div className="flex items-center gap-2">
                    <DetailChip tone={row.required ? 'info' : 'neutral'}>
                      {row.required ? 'Required' : 'Optional'}
                    </DetailChip>
                    {statusLabel ? (
                      <DetailChip tone={statusTone}>
                        {statusLabel.charAt(0).toUpperCase() + statusLabel.slice(1)}
                      </DetailChip>
                    ) : null}
                  </div>
                </div>
                <p className="mt-1.5 max-w-prose break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {row.purpose || '—'}
                </p>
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
