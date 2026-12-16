'use client';

import React from 'react';
import {
  AlertCircle,
  FileText,
  ShieldAlert,
  UserRound,
  Wrench,
} from 'lucide-react';
import { normalizeSecurityFinding } from '@/lib/security-finding';

export interface SecurityFindingItemData {
  id: string;
  severity: string;
  title: string;
  description?: string;
  engineId?: string;
  category?: string;
  filePath?: string;
  lineNumber?: number;
  recommendation?: string;
  offendingPackages?: string[];
  conflicts?: string[];
  diagnostics?: string[];
  missingEnvVar?: string;
  registryUrl?: string;
  whatHappened?: string;
  whyItFailed?: string[];
  howToFix?: string[];
  requesterAction?: string;
  platformAction?: string;
  responsibleParty?: 'REQUESTER' | 'PLATFORM';
  responsibleLabel?: string;
  responsibilityReason?: string;
  metadata?: Record<string, any>;
}

function labelForEngine(engineId?: string): string | null {
  if (!engineId) return null;
  return engineId
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function SecurityFindingItem({
  finding: rawFinding,
}: {
  finding: SecurityFindingItemData;
}) {
  const finding = normalizeSecurityFinding(rawFinding);
  const severity = String(finding.severity || 'HIGH').toUpperCase();
  const severityClass =
    severity === 'CRITICAL'
      ? 'border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
      : severity === 'HIGH'
        ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
        : severity === 'MEDIUM'
          ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  const severityAccent =
    severity === 'CRITICAL' || severity === 'HIGH'
      ? 'bg-rose-500'
      : severity === 'MEDIUM'
        ? 'bg-amber-500'
        : 'bg-slate-400';
  const whyItems = finding.whyItFailed?.length
    ? finding.whyItFailed
    : [...(finding.diagnostics || []), ...(finding.conflicts || [])];
  const howToFix = finding.howToFix?.length
    ? finding.howToFix
    : finding.recommendation
      ? [finding.recommendation]
      : [];
  const hasChips = Boolean(
    finding.missingEnvVar ||
      finding.registryUrl ||
      (finding.offendingPackages && finding.offendingPackages.length > 0),
  );
  const engineLabel = labelForEngine(finding.engineId);
  const location = finding.filePath
    ? `${finding.filePath}${finding.lineNumber ? `:${finding.lineNumber}` : ''}`
    : null;
  const ownerLabel =
    finding.responsibleLabel ||
    (finding.responsibleParty === 'PLATFORM'
      ? 'Reviewer / Platform team'
      : 'Requester / MiniApp developer');

  return (
    <article className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 w-1 ${severityAccent}`}
      />

      <header className="px-4 py-3.5 pl-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <ShieldAlert className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-semibold leading-relaxed text-slate-900 dark:text-slate-100">
                {finding.title}
              </h4>
              <span
                className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase ${severityClass}`}
              >
                {severity}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono">{finding.id}</span>
              {engineLabel && <span>{engineLabel}</span>}
              {location && (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <FileText className="h-3 w-3 shrink-0" />
                  <span className="truncate font-mono">{location}</span>
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Responsible:</span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
                  finding.responsibleParty === 'PLATFORM'
                    ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
                    : 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200'
                }`}
                title={finding.responsibilityReason}
              >
                <UserRound className="h-3 w-3" />
                <span>{ownerLabel}</span>
              </span>
            </div>
          </div>
        </div>
      </header>

      <div className="space-y-3.5 border-t border-slate-100 px-4 py-3.5 pl-5 dark:border-slate-800">
        {hasChips && (
          <div className="flex flex-wrap items-center gap-2">
            {finding.missingEnvVar && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50/70 px-2 py-1 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <span className="font-medium">Missing env var</span>
                <code className="font-mono font-semibold">{finding.missingEnvVar}</code>
              </span>
            )}
            {finding.registryUrl && (
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <span className="font-medium">Registry</span>
                <code className="truncate font-mono">{finding.registryUrl}</code>
              </span>
            )}
            {finding.offendingPackages?.map((pkg) => (
              <span
                key={pkg}
                className="rounded-md border border-rose-200 bg-rose-50/60 px-2 py-0.5 font-mono text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300"
              >
                {pkg}
              </span>
            ))}
          </div>
        )}

        <section>
          <h5 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            What happened
          </h5>
          <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {finding.whatHappened || finding.description}
          </p>
        </section>

        <div
          className={`grid gap-3 ${
            whyItems.length > 0 && howToFix.length > 0
              ? 'lg:grid-cols-2'
              : 'grid-cols-1'
          }`}
        >
          {whyItems.length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/30">
              <h5 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                <span>Why it failed</span>
              </h5>
              <ul className="mt-2 space-y-1.5">
                {whyItems.slice(0, 8).map((line, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300"
                  >
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-amber-400" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {howToFix.length > 0 && (
            <section className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <h5 className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                <Wrench className="h-3.5 w-3.5" />
                <span>How to fix</span>
              </h5>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-sm leading-relaxed text-emerald-900/90 marker:font-semibold marker:text-emerald-700 dark:text-emerald-200/90 dark:marker:text-emerald-300">
                {howToFix.map((step, idx) => (
                  <li key={idx} className="break-words pl-0.5">
                    {step}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <section className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/30">
          <h5 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <UserRound className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
            <span>Who is responsible</span>
          </h5>
          <ul className="mt-2 space-y-2">
            <li className="flex items-start gap-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-sky-400" />
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    Requester / MiniApp developer:
                  </span>
                  {finding.responsibleParty === 'REQUESTER' && (
                    <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                      Owner
                    </span>
                  )}
                  <span>{finding.requesterAction}</span>
                </p>
              </div>
            </li>
            <li className="flex items-start gap-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-amber-400" />
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    Reviewer / Platform team:
                  </span>
                  {finding.responsibleParty === 'PLATFORM' && (
                    <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                      Owner
                    </span>
                  )}
                  <span>{finding.platformAction}</span>
                </p>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </article>
  );
}
