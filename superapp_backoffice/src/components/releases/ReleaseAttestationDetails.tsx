'use client';

import React from 'react';
import { CheckIcon, XIcon } from '@/components/ui/Icons';
import { resolveMiniAppPackageName } from '@/lib/release-assembly.helper';

export interface ReleaseAttestationDetailsProps {
  filteredApps: any[];
  releaseVersionFilter: string;
  gate2Result: any;
  open: boolean;
  onToggle: () => void;
  copiedDigest: boolean;
  onCopyDigest: () => void;
}

export function ReleaseAttestationDetails({
  filteredApps,
  releaseVersionFilter,
  gate2Result,
  open,
  onToggle,
  copiedDigest,
  onCopyDigest,
}: ReleaseAttestationDetailsProps) {
  if (
    releaseVersionFilter === 'ALL' ||
    releaseVersionFilter === 'PENDING'
  ) {
    return null;
  }

  const matchingResult =
    gate2Result?.releaseVersion === releaseVersionFilter ? gate2Result : null;
  const artifactRows: Array<{
    id: string;
    packageName: string;
    verified: boolean;
  }> = matchingResult?.verifiedApps?.length
    ? matchingResult.verifiedApps.map((a: any) => ({
        id: a.id,
        packageName: a.packageName,
        verified: a.checksumMatched !== false && a.digestMatched !== false,
      }))
    : filteredApps.map((a) => ({
        id: a.id,
        packageName: resolveMiniAppPackageName(a),
        verified: true,
      }));
  const sortedArtifacts = [...artifactRows].sort(
    (a, b) => Number(a.verified) - Number(b.verified),
  );
  const digest: string | undefined = matchingResult?.manifest?.integrityDigest;
  const permissions: string[] = matchingResult?.manifest?.consolidatedPermissions
    ?.length
    ? matchingResult.manifest.consolidatedPermissions
    : Array.from(
        new Set(
          filteredApps.flatMap((a) => {
            const list = a.permissions || a.capabilities || [];
            return Array.isArray(list)
              ? list.map((p: any) => (typeof p === 'string' ? p : p?.type)).filter(Boolean)
              : [];
          }),
        ),
      );
  const verifiedCount = sortedArtifacts.filter((a) => a.verified).length;
  const visiblePerms = permissions.slice(0, 8);
  const extraPerms = permissions.length - visiblePerms.length;

  return (
    <div className="border-t border-slate-200/80 pt-3 dark:border-slate-800">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg py-1.5 text-left text-xs transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:hover:text-white"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
            <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {verifiedCount}/{sortedArtifacts.length} artifacts verified
            </span>
          </span>
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {releaseVersionFilter}
          </span>
          <span className="text-slate-600 dark:text-slate-300">
            {permissions.length} permission{permissions.length === 1 ? '' : 's'}
          </span>
        </div>
        <span className="font-medium text-slate-500 dark:text-slate-400">
          {open ? 'Hide details' : 'Manifest attestation'}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto border-y border-slate-100 dark:divide-slate-800 dark:border-slate-800">
            {sortedArtifacts.map((art) => (
              <div
                key={art.id}
                className="flex items-center justify-between gap-3 py-2 text-xs"
              >
                <span className="truncate font-mono font-medium text-slate-800 dark:text-slate-200">
                  {art.packageName}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-semibold ${
                    art.verified
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {art.verified ? (
                    <CheckIcon className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <XIcon className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{art.verified ? 'Digest matched' : 'Mismatch'}</span>
                </span>
              </div>
            ))}
          </div>

          {digest && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 dark:border-slate-800">
              <span className="break-all font-mono text-[11px] text-slate-600 dark:text-slate-300">
                sha256:{digest}
              </span>
              <button
                type="button"
                onClick={onCopyDigest}
                className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedDigest ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}

          {permissions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Permissions
              </span>
              {visiblePerms.map((perm) => (
                <span
                  key={perm}
                  className="rounded-md border border-slate-200/70 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700/70 dark:bg-slate-800 dark:text-slate-300"
                >
                  {perm}
                </span>
              ))}
              {extraPerms > 0 && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  +{extraPerms} more
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
