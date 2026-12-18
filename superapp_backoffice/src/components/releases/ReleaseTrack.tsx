'use client';

import React from 'react';
import { formatVersionLabel } from '@/lib/miniapp-version-display';

export interface ReleaseTrackProps {
  officialVersion: string | null;
  releaseVersion: string;
  readyCount: number;
  previousReleases: Array<{ version: string; releasedAt?: string | null }>;
}

function ReleaseStop({
  label,
  version,
  detail,
  active,
}: {
  label: string;
  version: string;
  detail: string;
  active?: boolean;
}) {
  return (
    <div className="min-w-0 sm:border-l sm:border-slate-200 sm:pl-5 sm:first:border-l-0 sm:first:pl-0 dark:sm:border-slate-800">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
        {label}
      </div>
      <div
        className={`mt-1.5 truncate font-mono text-[22px] font-semibold leading-tight tabular-nums ${
          active
            ? 'text-slate-900 dark:text-white'
            : 'text-slate-600 dark:text-slate-300'
        }`}
        title={version}
      >
        {version}
      </div>
      <p className="mt-1 max-w-[28ch] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {detail}
      </p>
    </div>
  );
}

export function ReleaseTrack({
  officialVersion,
  releaseVersion,
  readyCount,
  previousReleases,
}: ReleaseTrackProps) {
  const previous = previousReleases[0] || null;
  const previousDate = previous?.releasedAt
    ? new Date(previous.releasedAt).toLocaleDateString(undefined, {
        dateStyle: 'medium',
      })
    : null;

  return (
    <div className="grid grid-cols-1 gap-y-5 sm:grid-cols-3 sm:gap-x-6">
      <ReleaseStop
        label="Live now"
        version={officialVersion ? formatVersionLabel(officialVersion) : 'No release yet'}
        detail={
          officialVersion
            ? 'Current official build served to users.'
            : 'Publish the first official release to go live.'
        }
        active={Boolean(officialVersion)}
      />
      <ReleaseStop
        label="Next release"
        version={formatVersionLabel(releaseVersion) || 'Set target version'}
        detail={`${readyCount} eligible MiniApp${readyCount === 1 ? '' : 's'} ready to include.`}
        active={readyCount > 0}
      />
      <ReleaseStop
        label="Previous release"
        version={previous?.version ? formatVersionLabel(previous.version) : 'None yet'}
        detail={
          previous
            ? previousDate
              ? `Released ${previousDate}, kept for rollback.`
              : 'Kept for rollback.'
            : 'Previous official builds appear here after rollout.'
        }
      />
    </div>
  );
}
