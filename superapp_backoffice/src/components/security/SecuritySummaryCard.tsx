'use client';

import React from 'react';
import { Clock, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/inputs';

export interface SecurityFailedStageSummary {
  id: string;
  title: string;
}

export default function SecuritySummaryCard({
  score,
  valStatus,
  isScanningActive,
  methodLabel,
  completedAt,
  completedStagesCount,
  totalStagesCount,
  failedStages,
  allFindingsCount,
  onViewFindings,
  onReRunFailed,
  canReRunFailed,
  isReScanning,
  isCancelling,
  onCancelScan,
  actions,
}: {
  score: number | null;
  valStatus: string;
  isScanningActive: boolean;
  methodLabel: string;
  completedAt?: string | null;
  completedStagesCount: number;
  totalStagesCount: number;
  failedStages: SecurityFailedStageSummary[];
  allFindingsCount: number;
  onViewFindings: () => void;
  onReRunFailed: () => void;
  canReRunFailed: boolean;
  isReScanning: boolean;
  isCancelling: boolean;
  onCancelScan: () => void;
  actions?: React.ReactNode;
}) {
  const failed = valStatus === 'FAILED';
  const passed = valStatus === 'PASSED';
  const progress =
    totalStagesCount > 0
      ? Math.round((completedStagesCount / totalStagesCount) * 100)
      : 0;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <div
            className={`flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border ${
              failed
                ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300'
                : passed
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {isScanningActive ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span className="mt-1 text-xs font-semibold">{progress}%</span>
              </>
            ) : (
              <>
                <span className="text-xl font-bold tabular-nums">
                  {score !== null ? score : '--'}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70">
                  Score
                </span>
              </>
            )}
          </div>

          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 sm:text-lg">
              {isScanningActive
                ? 'Security scan in progress'
                : failed
                  ? 'Security scan failed'
                  : passed
                    ? 'Security scan passed'
                    : 'Security scan not completed'}
            </h2>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {completedAt && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {new Date(completedAt).toLocaleString()}
                </span>
              )}
              <span>Method: {methodLabel}</span>
            </div>
          </div>
        </div>

        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>

      {isScanningActive && (
        <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              {completedStagesCount} of {totalStagesCount} checks completed
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-slate-500 dark:text-slate-400">{progress}%</span>
              <button
                type="button"
                onClick={onCancelScan}
                disabled={isCancelling || isReScanning}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>{isCancelling ? 'Stopping...' : 'Stop scan'}</span>
              </button>
            </div>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-sky-500 transition-all duration-500"
              style={{ width: `${Math.max(progress, 5)}%` }}
            />
          </div>
        </div>
      )}

      {failed && !isScanningActive && (
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Open <span className="font-medium text-slate-800 dark:text-slate-200">Findings</span> to review issue details and fixes.
            </p>
            {failedStages.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {failedStages.map((stage) => (
                  <span
                    key={stage.id}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {stage.title}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onViewFindings}
              className="h-8 rounded-lg px-3 text-xs font-semibold"
            >
              View {allFindingsCount === 1 ? 'finding' : 'findings'}
            </Button>
            {canReRunFailed && (
              <Button
                type="button"
                onClick={onReRunFailed}
                disabled={isReScanning || isCancelling}
                className="flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Re-run failed checks</span>
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
