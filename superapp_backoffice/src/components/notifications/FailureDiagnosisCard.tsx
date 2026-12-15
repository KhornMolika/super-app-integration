'use client';

import React from 'react';
import Link from 'next/link';

export interface FailureFix {
  audience: 'DEVELOPER' | 'PLATFORM';
  text: string;
}

export interface FailureDiagnosis {
  version?: number;
  code?: string;
  stage?: string;
  title: string;
  summary: string;
  causes?: string[];
  fixes?: FailureFix[];
  technicalDetails?: string;
  action?: { label?: string; url?: string };
  occurredAt?: string;
}

export function isFailureDiagnosis(value: unknown): value is FailureDiagnosis {
  if (!value || typeof value !== 'object') return false;
  const diagnosis = value as FailureDiagnosis;
  return Boolean(diagnosis.title && diagnosis.summary);
}

export default function FailureDiagnosisCard({
  diagnosis,
  compact = false,
}: {
  diagnosis: FailureDiagnosis;
  compact?: boolean;
}) {
  const causes = diagnosis.causes?.filter(Boolean) || [];
  const fixes = diagnosis.fixes?.filter((fix) => fix?.text) || [];
  const actionUrl = diagnosis.action?.url;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 p-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v4m0 4h.01M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
              What happened
            </p>
            <h4 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              {diagnosis.title}
            </h4>
            <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {diagnosis.summary}
            </p>
          </div>
        </div>
      </div>

      {causes.length > 0 && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="m21 21-4.35-4.35M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" />
            </svg>
            Why it happened
          </p>
          <ul className="space-y-1.5">
            {causes.slice(0, compact ? 2 : 5).map((cause, idx) => (
              <li key={idx} className="flex gap-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                <span>{cause}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {fixes.length > 0 && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="m9 12 2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
            Recommended fix
          </p>
          <ul className="space-y-2.5">
            {fixes.map((fix, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                <span
                  className={`mt-0.5 inline-flex shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    fix.audience === 'PLATFORM'
                      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  }`}
                >
                  {fix.audience === 'PLATFORM' ? 'Platform' : 'Developer'}
                </span>
                <span>{fix.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {actionUrl && (
        <Link
          href={actionUrl}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
        >
          <span>{diagnosis.action?.label || 'View details'}</span>
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      )}

      {!compact && diagnosis.technicalDetails && (
        <details className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/40">
          <summary className="cursor-pointer px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Technical details for platform troubleshooting
          </summary>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-slate-200 px-4 py-3 font-mono text-[11px] leading-relaxed text-slate-600 dark:border-slate-700 dark:text-slate-400">
            {diagnosis.technicalDetails}
          </pre>
        </details>
      )}
    </div>
  );
}
