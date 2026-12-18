'use client';

import React from 'react';
import Link from 'next/link';
import { RotateCcw, Search, X } from 'lucide-react';
import type { MiniApp } from '@/api';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import { Pagination } from '@/components/ui/Pagination';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import { ArrowRightIcon } from '@/components/ui/Icons';
import {
  AppStatusBadge,
  RunActivityBadge,
  VersionStageBadge,
  appStatusOf,
  versionStageOf,
} from '@/components/miniapp-detail/MiniAppStatusBadges';
import { miniAppPath } from '@/lib/miniapp-routes';
import { hasVersionHistory } from '@/lib/miniapp-detail-tabs';
import { miniAppVersionLines } from '@/lib/miniapp-version-display';
import { resolveMiniAppPackageName } from '@/lib/release-assembly.helper';
import { ReleaseAttestationDetails } from './ReleaseAttestationDetails';

export interface ReleaseQueueTableProps {
  apps: MiniApp[];
  filteredApps: MiniApp[];
  paginatedApps: MiniApp[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  methodFilter: string;
  onMethodChange: (value: string) => void;
  releaseVersionFilter: string;
  onReleaseVersionChange: (value: string) => void;
  releaseVersionOptions: Array<{ value: string; label: string }>;
  onResetFilters: () => void;
  isFiltered: boolean;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  gate2Result: any;
  attestationOpen: boolean;
  onToggleAttestation: () => void;
  copiedDigest: boolean;
  onCopyDigest: () => void;
}

function VersionCells({ app }: { app: MiniApp }) {
  const lines = miniAppVersionLines(app);
  if (lines.length === 0) {
    return <span className="text-xs text-slate-400">No version</span>;
  }
  return (
    <div className="space-y-1">
      {lines.map((line) => (
        <div
          key={`${line.role}-${line.version}`}
          className="flex items-center gap-1.5 whitespace-nowrap text-xs"
        >
          <span
            className={`text-[11px] font-medium ${
              line.role === 'live'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {line.label}
          </span>
          <span
            className={`font-mono tabular-nums ${
              line.role === 'live'
                ? 'font-semibold text-slate-800 dark:text-slate-200'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {line.version}
          </span>
        </div>
      ))}
    </div>
  );
}

function packageSubtitle(app: MiniApp): string {
  const method = String(app.integrationMethod || '').toUpperCase();
  const pkg = resolveMiniAppPackageName(app);
  return method === 'WEBVIEW' && pkg === 'webview_package' && app.appId
    ? app.appId
    : pkg;
}

function shouldShowStage(app: MiniApp): boolean {
  const stage = versionStageOf(app);
  if (!stage) return false;
  const hasNext = miniAppVersionLines(app).some((line) => line.role === 'next');
  return !(appStatusOf(app) === 'LIVE' && stage === 'ACTIVE' && !hasNext);
}

function methodLabel(app: MiniApp): string {
  return String(app.integrationMethod || '-')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function ReleaseQueueTable({
  apps,
  filteredApps,
  paginatedApps,
  searchQuery,
  onSearchChange,
  methodFilter,
  onMethodChange,
  releaseVersionFilter,
  onReleaseVersionChange,
  releaseVersionOptions,
  onResetFilters,
  isFiltered,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  gate2Result,
  attestationOpen,
  onToggleAttestation,
  copiedDigest,
  onCopyDigest,
}: ReleaseQueueTableProps) {
  return (
    <section
      aria-label="Release queue"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700/80 dark:bg-slate-900"
    >
      <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-5 sm:px-6 dark:border-slate-800">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Release queue
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {filteredApps.length} eligible MiniApp
              {filteredApps.length === 1 ? '' : 's'} for this release
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search MiniApps"
                aria-label="Search MiniApps"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/90 pl-9 pr-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:bg-slate-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  title="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <CleanDropdown
              label="Method"
              value={methodFilter}
              onChange={onMethodChange}
              options={[
                { value: 'ALL', label: 'All methods' },
                { value: 'WEBVIEW', label: 'WebView' },
                { value: 'FLUTTER_PACKAGE', label: 'Flutter Package' },
                { value: 'NATIVE_SDK', label: 'Native SDK' },
                { value: 'DEEP_LINK', label: 'Deep Link' },
              ]}
              dropdownWidth="w-52"
              align="right"
            />

            <CleanDropdown
              label="Version"
              value={releaseVersionFilter}
              onChange={onReleaseVersionChange}
              options={releaseVersionOptions}
              dropdownWidth="w-56"
              align="right"
            />

            {isFiltered && (
              <button
                type="button"
                onClick={onResetFilters}
                title="Reset all filters"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-200/70 px-3 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/30 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <ReleaseAttestationDetails
          filteredApps={filteredApps}
          releaseVersionFilter={releaseVersionFilter}
          gate2Result={gate2Result}
          open={attestationOpen}
          onToggle={onToggleAttestation}
          copiedDigest={copiedDigest}
          onCopyDigest={onCopyDigest}
        />
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
            <tr>
              <th className="px-6 py-3">MiniApp</th>
              <th className="px-6 py-3">Versions</th>
              <th className="px-6 py-3">Method</th>
              <th className="px-6 py-3">Status</th>
              <th className="px-6 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredApps.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  {apps.length === 0
                    ? 'No MiniApps are queued for release.'
                    : 'No MiniApps match your search or filter.'}
                </td>
              </tr>
            ) : (
              paginatedApps.map((app) => {
                const hasHistory = hasVersionHistory(app);
                return (
                  <tr
                    key={app.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-6 py-4">
                      <div className="flex min-w-0 items-center gap-3">
                        <AppLogoAvatar logo={app.logo} name={app.name} size="md" />
                        <div className="min-w-0">
                          <Link
                            href={miniAppPath(app)}
                            className="font-medium text-slate-900 transition-colors hover:text-brand-700 focus-visible:outline-none focus-visible:underline dark:text-white dark:hover:text-brand-300"
                          >
                            {app.name || 'Unknown'}
                          </Link>
                          <div className="max-w-[220px] truncate font-mono text-xs text-slate-400 dark:text-slate-500">
                            {packageSubtitle(app)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <VersionCells app={app} />
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-xs font-medium text-slate-600 dark:text-slate-400">
                      {methodLabel(app)}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AppStatusBadge app={app} />
                        {shouldShowStage(app) && <VersionStageBadge app={app} />}
                        <RunActivityBadge app={app} />
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      {hasHistory ? (
                        <Link
                          href={miniAppPath(app, '?tab=versions')}
                          className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-slate-600 transition-colors hover:text-brand-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:text-slate-300 dark:hover:text-brand-300"
                        >
                          <span>Version History</span>
                          <ArrowRightIcon className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">-</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
        {filteredApps.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {apps.length === 0
              ? 'No MiniApps are queued for release.'
              : 'No MiniApps match your search or filter.'}
          </div>
        ) : (
          paginatedApps.map((app) => {
            return (
              <div key={app.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <AppLogoAvatar logo={app.logo} name={app.name} size="md" />
                    <div className="min-w-0">
                      <Link
                        href={miniAppPath(app)}
                        className="block truncate text-sm font-medium text-slate-900 transition-colors hover:text-brand-700 dark:text-white dark:hover:text-brand-300"
                      >
                        {app.name || 'Unknown'}
                      </Link>
                      <div className="truncate font-mono text-xs text-slate-400 dark:text-slate-500">
                        {packageSubtitle(app)}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {methodLabel(app).toLowerCase()}
                  </span>
                </div>
                <VersionCells app={app} />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <AppStatusBadge app={app} />
                    {shouldShowStage(app) && <VersionStageBadge app={app} />}
                    <RunActivityBadge app={app} />
                  </div>
                  {hasVersionHistory(app) ? (
                    <Link
                      href={miniAppPath(app, '?tab=versions')}
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-600 transition-colors hover:text-brand-700 hover:underline dark:text-slate-300 dark:hover:text-brand-300"
                    >
                      <span>Version History</span>
                      <ArrowRightIcon className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="shrink-0 text-xs text-slate-400 dark:text-slate-500">-</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {filteredApps.length >= 5 && (
        <div className="border-t border-slate-200 px-5 py-3.5 sm:px-6 dark:border-slate-800">
          <Pagination
            currentPage={currentPage}
            totalItems={filteredApps.length}
            pageSize={pageSize}
            pageSizeOptions={[5, 10, 20, 50]}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            showPageSizeSelector
            showTotal
          />
        </div>
      )}
    </section>
  );
}
