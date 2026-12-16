'use client';

import React from 'react';
import {
  AlertTriangleIcon,
  CheckIcon,
  DownloadIcon,
  ShieldIcon,
  XIcon,
} from '@/components/ui/Icons';
import { extractReleaseVerificationIssues } from '@/lib/release-assembly.helper';

export interface ReleaseBuildPanelProps {
  gate2Result: any;
  releaseBuildStatus: 'BUILDING' | 'COMPLETED' | 'FAILED' | null;
  releaseBuildStages: Record<string, any> | null;
  releaseBuildError: string | null;
  releaseVersion: string;
  onDismiss: () => void;
}

const BUILD_STEPS = [
  { id: 'preflight', label: 'Preflight' },
  { id: 'compile', label: 'Compile APK & AAB' },
  { id: 'publish', label: 'Publish to Nexus' },
];

function statusLabel(
  gate2Status: unknown,
  buildStatus: ReleaseBuildPanelProps['releaseBuildStatus'],
) {
  if (buildStatus === 'BUILDING') return 'Building';
  if (buildStatus === 'FAILED') return 'Failed';
  if (buildStatus === 'COMPLETED') return 'Completed';
  return String(gate2Status || 'Verified');
}

export function ReleaseBuildPanel({
  gate2Result,
  releaseBuildStatus,
  releaseBuildStages,
  releaseBuildError,
  releaseVersion,
  onDismiss,
}: ReleaseBuildPanelProps) {
  const verificationIssues = extractReleaseVerificationIssues(gate2Result);
  const state = statusLabel(gate2Result?.status, releaseBuildStatus);
  const stateTone =
    state === 'Failed'
      ? 'text-rose-600 dark:text-rose-400'
      : state === 'Building'
        ? 'text-sky-600 dark:text-sky-400'
        : 'text-emerald-700 dark:text-emerald-400';
  const releaseTag = gate2Result?.releaseVersion || releaseVersion;
  const issueCount =
    verificationIssues.conflicts.length +
    verificationIssues.mismatches.length +
    verificationIssues.skipped.length +
    verificationIssues.failedApps.length;

  return (
    <section
      aria-label="Release build activity"
      className="space-y-4 border-y border-slate-200 bg-white/70 px-4 py-4 sm:px-5 dark:border-slate-800 dark:bg-slate-900/30"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <ShieldIcon
            className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Release build
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {releaseTag}
              </span>
              <span className={`text-xs font-medium ${stateTone}`}>{state}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Verified and assembled for official release.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {gate2Result?.apkUrl && releaseBuildStatus === 'COMPLETED' && (
            <a
              href={`/api/download-apk?type=release&version=${encodeURIComponent(releaseTag)}&appName=superapp`}
              download={`superapp-${releaseTag}-release.apk`}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            >
              <DownloadIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download release APK</span>
            </a>
          )}
          {releaseBuildStatus === 'BUILDING' && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Building...
            </span>
          )}
          {releaseBuildStatus === 'FAILED' && (
            <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
              Build failed
            </span>
          )}
          {releaseBuildStatus !== 'BUILDING' && (
            <button
              type="button"
              onClick={onDismiss}
              title="Dismiss release build status"
              aria-label="Dismiss release build status"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <XIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {verificationIssues.hasIssues && (
        <div className="space-y-2 border-t border-rose-200/70 pt-3 text-xs dark:border-rose-900/60">
          <div className="flex items-center gap-2 font-medium text-rose-700 dark:text-rose-300">
            <AlertTriangleIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Verification issues</span>
            <span className="font-mono text-[11px] tabular-nums text-rose-600/80 dark:text-rose-400/80">
              {issueCount}
            </span>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-rose-800 dark:text-rose-200">
            {verificationIssues.conflicts.map((conflict, idx) => (
              <li key={`conflict-${idx}`}>{conflict}</li>
            ))}
            {verificationIssues.mismatches.map((m, idx) => (
              <li key={`mismatch-${idx}`}>
                <span className="font-mono font-semibold">{m.packageName}</span>: {m.message}
              </li>
            ))}
            {verificationIssues.failedApps.map((app, idx) => (
              <li key={app.id || `failed-${idx}`}>
                <span className="font-mono font-semibold">{app.packageName}</span>
                {app.version ? ` (${app.version})` : ''}: checksum mismatch
              </li>
            ))}
            {verificationIssues.skipped.map((s, idx) => (
              <li key={`skipped-${idx}`}>
                <span className="font-mono font-semibold">{s.appId}</span>: {s.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {releaseBuildStages && (
        <div className="grid grid-cols-1 gap-4 border-t border-slate-200/80 pt-3 sm:grid-cols-3 dark:border-slate-800">
          {BUILD_STEPS.map((step) => {
            const raw = releaseBuildStages?.[step.id] || {};
            const st = String(raw.status || 'PENDING').toUpperCase();
            const done = st === 'COMPLETED' || st === 'SUCCESS';
            const running = st === 'RUNNING' || st === 'IN_PROGRESS';
            const failed = st === 'FAILED';
            const stepTone = done
              ? 'text-emerald-700 dark:text-emerald-400'
              : running
                ? 'text-sky-600 dark:text-sky-400'
                : failed
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-400 dark:text-slate-500';
            return (
              <div key={step.id} className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                  {done ? (
                    <CheckIcon
                      className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : failed ? (
                    <AlertTriangleIcon
                      className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        running
                          ? 'bg-sky-500'
                          : 'border border-slate-300 dark:border-slate-600'
                      }`}
                    />
                  )}
                  <span className="truncate">{step.label}</span>
                  <span className={`ml-auto shrink-0 text-[11px] font-medium ${stepTone}`}>
                    {done ? 'Done' : running ? 'Running' : failed ? 'Failed' : 'Pending'}
                  </span>
                </div>
                {raw.details && (
                  <p className="mt-1 line-clamp-2 pl-5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {raw.details}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {releaseBuildError && (
        <p className="border-t border-slate-200/80 pt-3 text-xs text-rose-600 dark:border-slate-800 dark:text-rose-400">
          {releaseBuildError}
        </p>
      )}
    </section>
  );
}
