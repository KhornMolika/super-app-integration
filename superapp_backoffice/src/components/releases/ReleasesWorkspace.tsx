'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { superAppApi } from '@/api';
import { StorePublishPanel } from '@/components/releases/StorePublishPanel';
import { useAuth } from '@/lib/auth';
import { useLiveRefresh } from '@/lib/realtime';
import { miniAppPath } from '@/lib/miniapp-routes';
import {
  AndroidIcon,
  AppleIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ClockIcon,
  DownloadIcon,
  PackageIcon,
  RefreshIcon,
  SearchIcon,
  TagIcon,
} from '@/components/ui/Icons';

interface StoreSubmission {
  id: string;
  displayVersion: string;
  status: 'PENDING' | 'BUILDING' | 'COMPLETED' | 'FAILED';
  track?: string | null;
  playStoreTrack?: string | null;
  appStoreStatus?: string | null;
  storePublishedAt?: string | null;
  completedAt?: string | null;
  errorMessage?: string | null;
}

interface SuperAppVersion {
  version: string;
  type: 'LIVE_OFFICIAL' | 'ARCHIVED' | 'CANDIDATE_ASSEMBLY' | 'TEST_BUILD' | string;
  status: string;
  isLive: boolean;
  releasedAt?: string | null;
  assembledAt?: string | null;
  buildMode?: string | null;
  title?: string | null;
  description?: string | null;
  apkUrl?: string | null;
  miniAppCount?: number;
  storeSubmissions?: {
    googlePlay: StoreSubmission | null;
    testFlight: StoreSubmission | null;
    appStore: StoreSubmission | null;
  };
}

interface InventoryMiniApp {
  id: string;
  appId: string;
  name: string;
  logo?: string | null;
  packageName: string;
  integrationMethod?: string | null;
  appStatus: string;
  superAppVersion?: string | null;
  pendingOfficialRelease: boolean;
  shippedMiniAppVersion?: string | null;
  currentLiveVersion?: string | null;
  versionStage?: string | null;
}

interface ReleaseInventory {
  officialReleaseVersion: string | null;
  versions: SuperAppVersion[];
  apps: InventoryMiniApp[];
  total: number;
}

const SUPERAPP_STATUS_TONE: Record<string, string> = {
  LIVE_OFFICIAL:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300',
  ARCHIVED:
    'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  CANDIDATE_ASSEMBLY:
    'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-300',
  TEST_BUILD:
    'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const APP_STATUS_TONE: Record<string, string> = {
  LIVE: 'text-emerald-700 dark:text-emerald-400',
  DRAFT: 'text-amber-700 dark:text-amber-400',
  SUSPENDED: 'text-rose-600 dark:text-rose-400',
  ARCHIVED: 'text-slate-500 dark:text-slate-400',
};

const APP_STATUS_DOT: Record<string, string> = {
  LIVE: 'bg-emerald-500',
  DRAFT: 'bg-amber-500',
  SUSPENDED: 'bg-rose-500',
  ARCHIVED: 'bg-slate-400',
};

const APP_STATUS_LABEL: Record<string, string> = {
  LIVE: 'Live',
  DRAFT: 'Draft',
  SUSPENDED: 'Suspended',
  ARCHIVED: 'Archived',
};

const METHOD_LABEL: Record<string, string> = {
  FLUTTER_PACKAGE: 'Flutter package',
  NATIVE_SDK: 'Native SDK',
  WEBVIEW: 'WebView',
  DEEP_LINK: 'Deep link',
};

const ANDROID_TRACK_LABEL: Record<string, string> = {
  internal: 'Internal testing',
  alpha: 'Closed alpha',
  beta: 'Open beta',
  production: 'Production',
};

function superAppStatusLabel(type?: string) {
  if (type === 'LIVE_OFFICIAL') return 'Live Official';
  if (type === 'ARCHIVED') return 'Previous Official';
  if (type === 'CANDIDATE_ASSEMBLY') return 'Candidate';
  if (type === 'TEST_BUILD') return 'Test snapshot';
  return 'Build';
}

function storeSubmissionTone(status?: StoreSubmission['status']) {
  if (status === 'COMPLETED') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'FAILED') return 'text-rose-600 dark:text-rose-400';
  return 'text-sky-600 dark:text-sky-400';
}

function storeSubmissionLabel(status?: StoreSubmission['status']) {
  if (status === 'COMPLETED') return 'Submitted';
  if (status === 'FAILED') return 'Failed';
  if (status === 'BUILDING') return 'Building';
  return 'Queued';
}

function formatDate(iso?: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

function methodLabel(method?: string | null) {
  if (!method) return '—';
  return (
    METHOD_LABEL[method.toUpperCase()] ||
    method
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/^\w/, (c) => c.toUpperCase())
  );
}

function VersionStoreStatus({
  version,
}: {
  version: SuperAppVersion;
}) {
  const store = version.storeSubmissions;
  if (!store) return null;
  const items: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    submission: StoreSubmission | null;
    destination?: string;
  }> = [
    {
      key: 'android',
      label: 'Google Play',
      icon: <AndroidIcon className="h-3 w-3" aria-hidden="true" />,
      submission: store.googlePlay,
    },
    {
      key: 'testflight',
      label: 'TestFlight',
      icon: <AppleIcon className="h-3 w-3" aria-hidden="true" />,
      submission: store.testFlight,
    },
    {
      key: 'appstore',
      label: 'App Store',
      icon: <AppleIcon className="h-3 w-3" aria-hidden="true" />,
      submission: store.appStore,
    },
  ].filter((entry) => entry.submission);

  if (items.length === 0) return null;

  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {items.map((entry) => {
        const submission = entry.submission as StoreSubmission;
        const destination =
          entry.key === 'android'
            ? ANDROID_TRACK_LABEL[
                String(
                  submission.playStoreTrack || submission.track || '',
                ).toLowerCase()
              ] ||
              submission.playStoreTrack ||
              submission.track
            : entry.label;
        return (
          <span
            key={entry.key}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            title={`${entry.label}: ${submission.displayVersion}${destination ? ` · ${destination}` : ''}`}
          >
            {entry.icon}
            <span>{entry.label}</span>
            <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-100">
              {submission.displayVersion}
            </span>
            <span className={storeSubmissionTone(submission.status)}>
              · {storeSubmissionLabel(submission.status)}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function ReleasesWorkspace() {
  const { hasRole } = useAuth();
  const canManageStore =
    hasRole('SUPER_ADMIN') || hasRole('PLATFORM_ADMIN');

  const [inventory, setInventory] = useState<ReleaseInventory | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedVersion, setSelectedVersion] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [appStatusFilter, setAppStatusFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');

  const loadInventory = useCallback(async () => {
    try {
      const data = await superAppApi.getReleaseInventory();
      setInventory(data);
      setSelectedVersion((prev) => {
        if (prev) return prev;
        return data?.officialReleaseVersion || 'ALL';
      });
    } catch {
      // Keep the last loaded data; the page shows the empty state if none.
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);
  useLiveRefresh(['release', 'miniapp', 'version'], loadInventory);

  const versions: SuperAppVersion[] = useMemo(
    () => inventory?.versions || [],
    [inventory],
  );
  const apps: InventoryMiniApp[] = useMemo(
    () => inventory?.apps || [],
    [inventory],
  );

  const versionOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All SuperApp versions' },
      { value: 'PENDING', label: 'Not shipped yet' },
      ...versions.map((v) => ({ value: v.version, label: v.version })),
    ],
    [versions],
  );

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return apps.filter((app) => {
      if (selectedVersion && selectedVersion !== 'ALL') {
        if (selectedVersion === 'PENDING') {
          if (!app.pendingOfficialRelease) return false;
        } else if (app.superAppVersion !== selectedVersion) {
          return false;
        }
      }
      if (appStatusFilter !== 'ALL' && app.appStatus !== appStatusFilter) {
        return false;
      }
      if (
        methodFilter !== 'ALL' &&
        String(app.integrationMethod || '').toUpperCase() !== methodFilter
      ) {
        return false;
      }
      if (q) {
        const haystack = `${app.name || ''} ${app.appId || ''} ${app.packageName || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [apps, selectedVersion, appStatusFilter, methodFilter, searchQuery]);

  const selectedVersionMeta =
    selectedVersion && selectedVersion !== 'ALL' && selectedVersion !== 'PENDING'
      ? versions.find((v) => v.version === selectedVersion) || null
      : null;

  const isFiltered =
    searchQuery.trim() !== '' ||
    appStatusFilter !== 'ALL' ||
    methodFilter !== 'ALL' ||
    (selectedVersion !== '' && selectedVersion !== 'ALL');

  const resetFilters = () => {
    setSearchQuery('');
    setAppStatusFilter('ALL');
    setMethodFilter('ALL');
    setSelectedVersion('ALL');
  };

  if (isLoading) {
    return (
      <div className="flex justify-center mt-32">
        <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6">
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px] dark:text-white">
            SuperApp Releases
          </h1>
          <p className="mt-1.5 max-w-[74ch] text-sm text-slate-500 dark:text-slate-400">
            Track LIVE MiniApps in each SuperApp version and publish official releases to Google Play, TestFlight and the App Store.
          </p>
        </div>

        {canManageStore && (
          <Link
            href="/internal-builds"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
          >
            <span>Internal builds</span>
            <ArrowRightIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          </Link>
        )}
      </div>

      {canManageStore && <StorePublishPanel canManage={canManageStore} />}

      <section
        aria-label="SuperApp versions"
        className="space-y-3"
      >
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              SuperApp versions
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Select a SuperApp version to see the MiniApps shipped in it. Badges above the table are SuperApp statuses; MiniApp statuses are separate.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadInventory()}
            title="Refresh SuperApp versions and MiniApps"
            aria-label="Refresh SuperApp versions and MiniApps"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <RefreshIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {versions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No SuperApp versions are recorded yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {versions.map((version) => {
              const active = selectedVersion === version.version;
              const isRelease = version.buildMode === 'release';
              return (
                <div
                  key={version.version}
                  role="button"
                  tabIndex={0}
                  aria-pressed={active}
                  onClick={() => setSelectedVersion(version.version)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedVersion(version.version);
                    }
                  }}
                  className={`cursor-pointer rounded-xl border p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 ${
                    active
                      ? 'border-brand-500/80 bg-brand-50/40 shadow-xs dark:border-brand-500/60 dark:bg-brand-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                          {version.version}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            SUPERAPP_STATUS_TONE[version.type] ||
                            SUPERAPP_STATUS_TONE.TEST_BUILD
                          }`}
                        >
                          {superAppStatusLabel(version.type)}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <ClockIcon className="h-3 w-3" aria-hidden="true" />
                          {formatDate(version.releasedAt || version.assembledAt) || '—'}
                        </span>
                        <span>
                          {typeof version.miniAppCount === 'number'
                            ? `${version.miniAppCount} MiniApp${version.miniAppCount === 1 ? '' : 's'}`
                            : '—'}
                        </span>
                      </p>
                    </div>
                    {active && (
                      <span className="shrink-0 rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        Selected
                      </span>
                    )}
                  </div>

                  <VersionStoreStatus version={version} />

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                    {isRelease && version.apkUrl ? (
                      <a
                        href={version.apkUrl}
                        download
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
                      >
                        <DownloadIcon className="h-3 w-3" aria-hidden="true" />
                        <span>Download official APK</span>
                      </a>
                    ) : (
                      <Link
                        href="/internal-builds"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex h-8 items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        <span>Test snapshot — downloads in Internal builds</span>
                      </Link>
                    )}
                    <span className="ml-auto text-[11px] text-slate-400 dark:text-slate-500">
                      {isRelease ? 'Official release' : 'Test build'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section
        aria-label="MiniApps in SuperApp versions"
        className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {selectedVersionMeta
                  ? `MiniApps in SuperApp ${selectedVersionMeta.version}`
                  : selectedVersion === 'PENDING'
                    ? 'MiniApps not shipped in a SuperApp version yet'
                    : 'All MiniApps by SuperApp version'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {filteredApps.length} MiniApp{filteredApps.length === 1 ? '' : 's'}
                {selectedVersionMeta
                  ? ` · SuperApp status: ${superAppStatusLabel(selectedVersionMeta.type)}`
                  : ''}
                {selectedVersionMeta?.isLive
                  ? ' · Store publishing source is this Live official release'
                  : ''}
              </p>
            </div>
            {selectedVersionMeta && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    SUPERAPP_STATUS_TONE[selectedVersionMeta.type] ||
                    SUPERAPP_STATUS_TONE.TEST_BUILD
                  }`}
                >
                  SuperApp version · {superAppStatusLabel(selectedVersionMeta.type)}
                </span>
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
            <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
              <SearchIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search MiniApp, appId or package"
                aria-label="Search MiniApp"
                className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
              />
            </label>

            <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
              <TagIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="whitespace-nowrap text-[11px] font-medium text-slate-500 dark:text-slate-400">
                SuperApp version
              </span>
              <select
                value={selectedVersion || 'ALL'}
                onChange={(e) => setSelectedVersion(e.target.value)}
                aria-label="Filter by SuperApp version"
                className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 outline-none dark:text-white"
              >
                {versionOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
              <PackageIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="whitespace-nowrap text-[11px] font-medium text-slate-500 dark:text-slate-400">
                MiniApp status
              </span>
              <select
                value={appStatusFilter}
                onChange={(e) => setAppStatusFilter(e.target.value)}
                aria-label="Filter by MiniApp status"
                className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 outline-none dark:text-white"
              >
                <option value="ALL">All statuses</option>
                <option value="LIVE">Live</option>
                <option value="DRAFT">Draft</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </label>

            <div className="flex items-center gap-2">
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
                <span className="whitespace-nowrap text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Method
                </span>
                <select
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value)}
                  aria-label="Filter by integration method"
                  className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 outline-none dark:text-white"
                >
                  <option value="ALL">All methods</option>
                  <option value="FLUTTER_PACKAGE">Flutter package</option>
                  <option value="NATIVE_SDK">Native SDK</option>
                  <option value="WEBVIEW">WebView</option>
                  <option value="DEEP_LINK">Deep link</option>
                </select>
              </label>
              {isFiltered && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="h-10 shrink-0 rounded-lg px-2 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {filteredApps.length === 0 ? (
          <p className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No MiniApps match these filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-400">
                <tr>
                  <th className="whitespace-nowrap px-4 py-2.5 sm:px-5">MiniApp</th>
                  <th className="whitespace-nowrap px-3 py-2.5">Method</th>
                  <th className="whitespace-nowrap px-3 py-2.5">MiniApp status</th>
                  <th className="whitespace-nowrap px-3 py-2.5">SuperApp version</th>
                  <th className="whitespace-nowrap px-3 py-2.5">MiniApp version</th>
                  <th className="whitespace-nowrap px-4 py-2.5 text-right sm:px-5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {filteredApps.map((app) => {
                  const status = String(app.appStatus || 'DRAFT').toUpperCase();
                  return (
                    <tr key={app.id} className="align-middle">
                      <td className="px-4 py-3 sm:px-5">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <PackageIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                          <div className="min-w-0">
                            <Link
                              href={miniAppPath({ id: app.id, appId: app.appId })}
                              className="font-medium text-slate-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-300"
                            >
                              {app.name || app.appId || 'MiniApp'}
                            </Link>
                            <p className="mt-0.5 max-w-[320px] truncate text-[11px] text-slate-400 dark:text-slate-500" title={app.packageName}>
                              {app.packageName || app.appId}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600 dark:text-slate-300">
                        {methodLabel(app.integrationMethod)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                            APP_STATUS_TONE[status] || 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              APP_STATUS_DOT[status] || 'bg-slate-400'
                            }`}
                          />
                          {APP_STATUS_LABEL[status] || status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {app.superAppVersion ? (
                          <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {app.superAppVersion}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">
                            Not shipped yet
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {app.shippedMiniAppVersion || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right sm:px-5">
                        <Link
                          href={miniAppPath({ id: app.id, appId: app.appId })}
                          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
                        >
                          <span>Open MiniApp</span>
                          <ArrowUpRightIcon className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
