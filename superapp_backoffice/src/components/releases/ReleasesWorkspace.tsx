'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpDown, Layers } from 'lucide-react';
import { superAppApi } from '@/api';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from '@/components/ui/Toast';
import { useAuth } from '@/lib/auth';
import { useLiveRefresh } from '@/lib/realtime';
import { miniAppPath } from '@/lib/miniapp-routes';
import {
  AndroidIcon,
  AppleIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ClockIcon,
  PackageIcon,
  RefreshIcon,
  RocketIcon,
  SearchIcon,
  TagIcon,
} from '@/components/ui/Icons';
import {
  PublishStoreDrawer,
  storeStatusLabel,
  storeStatusTone,
  storeTrackLabel,
  type StoreOverview,
  type StoreRelease,
} from '@/components/releases/PublishStoreDrawer';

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
    googlePlay: StoreRelease | null;
    testFlight: StoreRelease | null;
    appStore: StoreRelease | null;
  };
}

interface InventoryMiniApp {
  id: string;
  appId: string;
  name: string;
  packageName: string;
  integrationMethod?: string | null;
  appStatus: string;
  superAppVersion?: string | null;
  pendingOfficialRelease: boolean;
  shippedMiniAppVersion?: string | null;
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

function superAppStatusLabel(type?: string) {
  if (type === 'LIVE_OFFICIAL') return 'Current live';
  if (type === 'ARCHIVED') return 'Previous';
  return 'Release';
}

function formatDate(iso?: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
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

function submissionDestination(release: StoreRelease) {
  if (release.platform === 'ANDROID') {
    return `Google Play · ${storeTrackLabel(
      'ANDROID',
      release.track || release.playStoreTrack,
    )}`;
  }
  return `Apple iOS · ${storeTrackLabel('IOS', release.track || 'testflight')}`;
}

function StoreStatusLine({ version }: { version: SuperAppVersion | null }) {
  if (!version) return null;
  const submissions = version.storeSubmissions;
  const lanes: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    release: StoreRelease | null;
  }> = [
    {
      key: 'googlePlay',
      label: 'Google Play',
      icon: <AndroidIcon className="h-3.5 w-3.5" aria-hidden="true" />,
      release: submissions?.googlePlay || null,
    },
    {
      key: 'testFlight',
      label: 'TestFlight',
      icon: <AppleIcon className="h-3.5 w-3.5" aria-hidden="true" />,
      release: submissions?.testFlight || null,
    },
    {
      key: 'appStore',
      label: 'App Store',
      icon: <AppleIcon className="h-3.5 w-3.5" aria-hidden="true" />,
      release: submissions?.appStore || null,
    },
  ];
  const submitted = lanes.filter((lane) => lane.release);
  if (submitted.length === 0) {
    return (
      <span className="text-xs text-slate-500 dark:text-slate-400">
        Not published to any store yet
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
      {submitted.map((lane) => {
        const release = lane.release as StoreRelease;
        return (
          <span key={lane.key} className="inline-flex items-center gap-1.5" title={submissionDestination(release)}>
            <span className="text-slate-400 dark:text-slate-500">{lane.icon}</span>
            <span className="font-medium">{lane.label}</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {release.displayVersion ||
                `${release.storeVersionName} (${release.storeBuildNumber})`}
            </span>
            <span className="text-slate-400 dark:text-slate-500">
              {lane.key === 'googlePlay'
                ? storeTrackLabel(
                    'ANDROID',
                    release.track || release.playStoreTrack,
                  )
                : lane.label}
            </span>
            <span className={storeStatusTone(release.status)}>
              · {storeStatusLabel(release.status)}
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
  const [storeOverview, setStoreOverview] = useState<StoreOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);

  const [selectedVersion, setSelectedVersion] = useState('');
  const [activeTab, setActiveTab] = useState<'apps' | 'submissions'>('apps');

  const [searchQuery, setSearchQuery] = useState('');
  const [appStatusFilter, setAppStatusFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [appSort, setAppSort] = useState<'name_asc' | 'name_desc'>('name_asc');
  const [appPage, setAppPage] = useState(1);
  const [appPageSize, setAppPageSize] = useState(10);

  const [submissionSearch, setSubmissionSearch] = useState('');
  const [submissionPlatformFilter, setSubmissionPlatformFilter] = useState('ALL');
  const [submissionStatusFilter, setSubmissionStatusFilter] = useState('ALL');
  const [submissionSort, setSubmissionSort] = useState<'newest' | 'oldest'>('newest');
  const [submissionPage, setSubmissionPage] = useState(1);
  const [submissionPageSize, setSubmissionPageSize] = useState(10);

  const load = useCallback(async (opts?: { notify?: boolean }) => {
    if (opts?.notify) setIsRefreshing(true);
    try {
      const [inventoryData, overviewData] = await Promise.all([
        superAppApi.getReleaseInventory({ scope: 'official' }),
        superAppApi.getStoreReleases(),
      ]);
      setInventory(inventoryData);
      setStoreOverview(overviewData);
      setSelectedVersion((prev) => {
        const versions = inventoryData?.versions || [];
        if (
          prev &&
          (prev === 'ALL' || versions.some((v: SuperAppVersion) => v.version === prev))
        ) {
          return prev;
        }
        return (
          inventoryData?.officialReleaseVersion ||
          versions[0]?.version ||
          'ALL'
        );
      });
      if (opts?.notify) {
        toast.success('Releases and MiniApps are up to date.', 'Refreshed');
      }
    } catch {
      if (opts?.notify) {
        toast.error('Could not refresh releases.', 'Refresh failed');
      }
      // Keep the last loaded data; the empty state is shown if none loaded.
    } finally {
      setIsLoading(false);
      if (opts?.notify) setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useLiveRefresh(['release', 'miniapp', 'version'], load);

  const versions: SuperAppVersion[] = useMemo(
    () => inventory?.versions || [],
    [inventory],
  );
  const allApps: InventoryMiniApp[] = useMemo(
    () => inventory?.apps || [],
    [inventory],
  );
  const officialVersionSet = useMemo(
    () => new Set(versions.map((v) => v.version)),
    [versions],
  );

  const versionOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All official versions' },
      ...versions.map((v) => ({
        value: v.version,
        label: `${v.version} · ${superAppStatusLabel(v.type)}`,
      })),
    ],
    [versions],
  );

  const selectedSummaryVersion = useMemo(() => {
    if (!versions.length) return null;
    return (
      versions.find((v) => v.version === selectedVersion) ||
      versions.find((v) => v.isLive) ||
      versions[0]
    );
  }, [versions, selectedVersion]);

  const selectedVersionMeta =
    selectedVersion !== 'ALL'
      ? versions.find((v) => v.version === selectedVersion) || null
      : null;

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allApps.filter((app) => {
      // Store Releases only tracks MiniApps shipped in an official SuperApp release.
      if (!app.superAppVersion || !officialVersionSet.has(app.superAppVersion)) {
        return false;
      }
      if (selectedVersion !== 'ALL' && app.superAppVersion !== selectedVersion) {
        return false;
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
    return [...list].sort((a, b) => {
      const cmp = (a.name || '').localeCompare(b.name || '');
      return appSort === 'name_desc' ? -cmp : cmp;
    });
  }, [
    allApps,
    officialVersionSet,
    selectedVersion,
    appStatusFilter,
    methodFilter,
    searchQuery,
    appSort,
  ]);

  const pagedApps = useMemo(() => {
    const start = (appPage - 1) * appPageSize;
    return filteredApps.slice(start, start + appPageSize);
  }, [filteredApps, appPage, appPageSize]);

  const allSubmissions: StoreRelease[] = useMemo(
    () => storeOverview?.releases || [],
    [storeOverview],
  );
  const filteredSubmissions = useMemo(() => {
    const q = submissionSearch.trim().toLowerCase();
    const list = allSubmissions.filter((release) => {
      if (submissionPlatformFilter !== 'ALL') {
        if (submissionPlatformFilter === 'ANDROID') {
          if (release.platform !== 'ANDROID') return false;
        } else if (submissionPlatformFilter === 'IOS_TESTFLIGHT') {
          if (
            release.platform !== 'IOS' ||
            (release.track || 'testflight') !== 'testflight'
          ) {
            return false;
          }
        } else if (submissionPlatformFilter === 'IOS_APPSTORE') {
          if (release.platform !== 'IOS' || release.track !== 'appstore') {
            return false;
          }
        }
      }
      if (
        submissionStatusFilter !== 'ALL' &&
        release.status !== submissionStatusFilter
      ) {
        return false;
      }
      if (q) {
        const haystack = `${release.storeVersionName || ''} ${release.sourceReleaseVersion || ''} ${release.platform || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const ta = new Date(a.completedAt || a.startedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.completedAt || b.startedAt || b.createdAt || 0).getTime();
      return submissionSort === 'oldest' ? ta - tb : tb - ta;
    });
  }, [allSubmissions, submissionSearch, submissionPlatformFilter, submissionStatusFilter, submissionSort]);

  const pagedSubmissions = useMemo(() => {
    const start = (submissionPage - 1) * submissionPageSize;
    return filteredSubmissions.slice(start, start + submissionPageSize);
  }, [filteredSubmissions, submissionPage, submissionPageSize]);

  const liveOfficialVersion = storeOverview?.officialReleaseVersion || null;
  const canPublish = Boolean(liveOfficialVersion);

  if (isLoading) {
    return (
      <div className="w-full space-y-4">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800" />
        <div className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white/60 dark:border-slate-800 dark:bg-slate-900/40" />
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white/60 dark:border-slate-800 dark:bg-slate-900/40" />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px] dark:text-white">
            Store Releases
          </h1>
          <p className="mt-1.5 max-w-[74ch] text-sm text-slate-500 dark:text-slate-400">
            Track live MiniApps by official SuperApp release and publish to Google Play, TestFlight and the App Store.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canManageStore && (
            <Link
              href="/releases/internal-builds"
              className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:border-brand-400/60 dark:hover:bg-brand-500/15 dark:hover:text-brand-200"
            >
              <span>Internal builds</span>
              <ArrowRightIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setPublishOpen(true)}
            disabled={!canManageStore || !canPublish}
            title={
              !canPublish
                ? 'Build an official release in Internal builds first'
                : 'Publish the Live official release to a store'
            }
            className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-600 px-4 text-xs font-semibold text-white shadow-sm shadow-brand-600/25 transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:opacity-100 disabled:shadow-none dark:bg-brand-500 dark:shadow-black/30 dark:hover:bg-brand-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
          >
            <RocketIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Publish to store</span>
          </button>
        </div>
      </div>

      {versions.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-5 py-10 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <PackageIcon className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            No official SuperApp release yet
          </h2>
          <p className="mx-auto mt-1 max-w-[52ch] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Build and verify an official release in Internal builds first. Store publishing becomes available once a Live official release exists.
          </p>
          <Link
            href="/releases/internal-builds"
            className="mt-4 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:border-brand-400/60 dark:hover:bg-brand-500/15 dark:hover:text-brand-200"
          >
            <span>Open Internal builds</span>
            <ArrowRightIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <>
          <section
            aria-label="Selected official release"
            className="rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-xs sm:px-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <CleanDropdown
                  compact
                  highlightActive={false}
                  label="SuperApp release"
                  menuTitle="Inspect a SuperApp release"
                  icon={<TagIcon className="h-3.5 w-3.5" />}
                  value={selectedSummaryVersion?.version || ''}
                  onChange={(value) => {
                    setSelectedVersion(value);
                    setAppPage(1);
                  }}
                  options={versions.map((version) => ({
                    value: version.version,
                    label: `${version.version} · ${superAppStatusLabel(version.type)}`,
                    count:
                      typeof version.miniAppCount === 'number'
                        ? version.miniAppCount
                        : undefined,
                    dotColor:
                      version.type === 'LIVE_OFFICIAL'
                        ? 'bg-emerald-500'
                        : 'bg-slate-400',
                  }))}
                  valueClassName="max-w-none font-mono tabular-nums text-slate-900 dark:text-white"
                  dropdownWidth="w-72"
                />
                {selectedSummaryVersion && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <ClockIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Built {formatDate(selectedSummaryVersion.releasedAt || selectedSummaryVersion.assembledAt) || '—'}
                  </span>
                )}
                {selectedSummaryVersion && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    ·{' '}
                    {typeof selectedSummaryVersion.miniAppCount === 'number'
                      ? `${selectedSummaryVersion.miniAppCount} bundled MiniApp${selectedSummaryVersion.miniAppCount === 1 ? '' : 's'}`
                      : '—'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void load({ notify: true })}
                disabled={isRefreshing}
                aria-busy={isRefreshing}
                title="Refresh releases and MiniApps"
                aria-label="Refresh releases and MiniApps"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center self-end rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 disabled:cursor-wait disabled:opacity-60 lg:self-auto dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <RefreshIcon
                  className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-brand-600 dark:text-brand-400' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-200/80 pt-3 dark:border-slate-800">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Published to stores:
              </span>
              <StoreStatusLine version={selectedSummaryVersion} />
              {liveOfficialVersion &&
                selectedSummaryVersion?.version !== liveOfficialVersion && (
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    · Store publishing uses current live release{' '}
                    <span className="font-mono">{liveOfficialVersion}</span>
                  </span>
                )}
            </div>
          </section>

          <section
            aria-label="Official release details"
            className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div
              role="tablist"
              aria-label="Official release details tabs"
              className="flex items-center gap-1 border-b border-slate-200 px-3 pt-2 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'apps'}
                onClick={() => setActiveTab('apps')}
                className={`inline-flex h-10 items-center gap-2 border-b-2 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 ${
                  activeTab === 'apps'
                    ? 'border-brand-600 text-slate-900 dark:border-brand-400 dark:text-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span>MiniApps</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                  {filteredApps.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'submissions'}
                onClick={() => setActiveTab('submissions')}
                className={`inline-flex h-10 items-center gap-2 border-b-2 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 ${
                  activeTab === 'submissions'
                    ? 'border-brand-600 text-slate-900 dark:border-brand-400 dark:text-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span>Store submissions</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                  {allSubmissions.length}
                </span>
              </button>
            </div>

            {activeTab === 'apps' ? (
              <div>
                <div className="border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <label className="flex h-9 w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 sm:max-w-[260px] dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
                      <SearchIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setAppPage(1);
                        }}
                        placeholder="Search MiniApp"
                        aria-label="Search MiniApp"
                        className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                      <CleanDropdown
                        compact
                        label="Version"
                        menuTitle="Filter by SuperApp version"
                        icon={<TagIcon className="h-3.5 w-3.5" />}
                        value={selectedVersion}
                        onChange={(value) => {
                          setSelectedVersion(value);
                          setAppPage(1);
                        }}
                        options={versionOptions}
                        valueClassName="max-w-none font-mono tabular-nums text-slate-900 dark:text-white"
                        dropdownWidth="w-64"
                        align="right"
                      />
                      <CleanDropdown
                        compact
                        label="Status"
                        icon={<PackageIcon className="h-3.5 w-3.5" />}
                        value={appStatusFilter}
                        onChange={(value) => {
                          setAppStatusFilter(value);
                          setAppPage(1);
                        }}
                        options={[
                          { value: 'ALL', label: 'All statuses' },
                          { value: 'LIVE', label: 'Live' },
                          { value: 'SUSPENDED', label: 'Suspended' },
                          { value: 'ARCHIVED', label: 'Archived' },
                        ]}
                        dropdownWidth="w-48"
                        align="right"
                      />
                      <CleanDropdown
                        compact
                        label="Method"
                        icon={<Layers className="h-3.5 w-3.5" />}
                        value={methodFilter}
                        onChange={(value) => {
                          setMethodFilter(value);
                          setAppPage(1);
                        }}
                        options={[
                          { value: 'ALL', label: 'All methods' },
                          { value: 'FLUTTER_PACKAGE', label: 'Flutter package' },
                          { value: 'NATIVE_SDK', label: 'Native SDK' },
                          { value: 'WEBVIEW', label: 'WebView' },
                          { value: 'DEEP_LINK', label: 'Deep link' },
                        ]}
                        dropdownWidth="w-52"
                        align="right"
                      />
                      <CleanDropdown
                        compact
                        highlightActive={false}
                        label="Sort"
                        menuTitle="Sort MiniApps"
                        icon={<ArrowUpDown className="h-3.5 w-3.5" />}
                        value={appSort}
                        onChange={(value) => {
                          setAppSort(value === 'name_desc' ? 'name_desc' : 'name_asc');
                          setAppPage(1);
                        }}
                        options={[
                          { value: 'name_asc', label: 'Name (A–Z)' },
                          { value: 'name_desc', label: 'Name (Z–A)' },
                        ]}
                        dropdownWidth="w-44"
                        align="right"
                      />
                    </div>
                  </div>
                  {selectedVersionMeta && (
                    <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
                      Showing MiniApps shipped in SuperApp {selectedVersionMeta.version} ({superAppStatusLabel(selectedVersionMeta.type)}).
                    </p>
                  )}
                </div>

                {filteredApps.length === 0 ? (
                  <p className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No MiniApps match these filters.
                  </p>
                ) : (
                  <>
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
                          {pagedApps.map((app) => {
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
                                      <p className="mt-0.5 max-w-[280px] truncate text-[11px] text-slate-400 dark:text-slate-500" title={app.packageName}>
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
                                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                      APP_STATUS_TONE[status] || 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${APP_STATUS_DOT[status] || 'bg-slate-400'}`} />
                                    {APP_STATUS_LABEL[status] || status}
                                  </span>
                                </td>
                                <td className="whitespace-nowrap px-3 py-3 font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                                  {app.superAppVersion}
                                </td>
                                <td className="whitespace-nowrap px-3 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                                  {app.shippedMiniAppVersion || '—'}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-right sm:px-5">
                                  <Link
                                    href={miniAppPath({ id: app.id, appId: app.appId })}
                                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
                                  >
                                    <span>Open</span>
                                    <ArrowUpRightIcon className="h-3 w-3" aria-hidden="true" />
                                  </Link>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {filteredApps.length >= 5 && (
                      <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                        <Pagination
                          currentPage={appPage}
                          totalItems={filteredApps.length}
                          pageSize={appPageSize}
                          pageSizeOptions={[10, 20, 50]}
                          onPageChange={setAppPage}
                          onPageSizeChange={(size) => {
                            setAppPageSize(size);
                            setAppPage(1);
                          }}
                          showPageSizeSelector
                          showTotal
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div>
                <div className="border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <label className="flex h-9 w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 sm:max-w-[260px] dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
                      <SearchIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <input
                        type="search"
                        value={submissionSearch}
                        onChange={(e) => {
                          setSubmissionSearch(e.target.value);
                          setSubmissionPage(1);
                        }}
                        placeholder="Search store version"
                        aria-label="Search store submissions"
                        className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                      <CleanDropdown
                        compact
                        label="Store"
                        icon={<RocketIcon className="h-3.5 w-3.5" />}
                        value={submissionPlatformFilter}
                        onChange={(value) => {
                          setSubmissionPlatformFilter(value);
                          setSubmissionPage(1);
                        }}
                        options={[
                          { value: 'ALL', label: 'All stores' },
                          { value: 'ANDROID', label: 'Google Play' },
                          { value: 'IOS_TESTFLIGHT', label: 'TestFlight' },
                          { value: 'IOS_APPSTORE', label: 'App Store' },
                        ]}
                        dropdownWidth="w-48"
                        align="right"
                      />
                      <CleanDropdown
                        compact
                        label="Status"
                        icon={<TagIcon className="h-3.5 w-3.5" />}
                        value={submissionStatusFilter}
                        onChange={(value) => {
                          setSubmissionStatusFilter(value);
                          setSubmissionPage(1);
                        }}
                        options={[
                          { value: 'ALL', label: 'All statuses' },
                          { value: 'PENDING', label: 'Queued' },
                          { value: 'BUILDING', label: 'Building' },
                          { value: 'COMPLETED', label: 'Submitted' },
                          { value: 'FAILED', label: 'Failed' },
                        ]}
                        dropdownWidth="w-48"
                        align="right"
                      />
                      <CleanDropdown
                        compact
                        highlightActive={false}
                        label="Sort"
                        menuTitle="Sort by date"
                        icon={<ArrowUpDown className="h-3.5 w-3.5" />}
                        value={submissionSort}
                        onChange={(value) => {
                          setSubmissionSort(value === 'oldest' ? 'oldest' : 'newest');
                          setSubmissionPage(1);
                        }}
                        options={[
                          { value: 'newest', label: 'Newest first' },
                          { value: 'oldest', label: 'Oldest first' },
                        ]}
                        dropdownWidth="w-44"
                        align="right"
                      />
                    </div>
                  </div>
                </div>

                {filteredSubmissions.length === 0 ? (
                  <p className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No store submissions match these filters. Use Publish to store to start a submission.
                  </p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-400">
                          <tr>
                            <th className="whitespace-nowrap px-4 py-2.5 sm:px-5">Store version</th>
                            <th className="whitespace-nowrap px-3 py-2.5">Store</th>
                            <th className="whitespace-nowrap px-3 py-2.5">Source release</th>
                            <th className="whitespace-nowrap px-3 py-2.5">Status</th>
                            <th className="whitespace-nowrap px-4 py-2.5 text-right sm:px-5">Updated</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                          {pagedSubmissions.map((release) => (
                            <tr key={release.id} className="align-middle">
                              <td className="whitespace-nowrap px-4 py-3 sm:px-5">
                                <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                                  {release.displayVersion ||
                                    `${release.storeVersionName} (${release.storeBuildNumber})`}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-slate-600 dark:text-slate-300">
                                <span className="inline-flex items-center gap-1.5">
                                  {release.platform === 'ANDROID' ? (
                                    <AndroidIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                  ) : (
                                    <AppleIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                  )}
                                  {submissionDestination(release)}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                                {release.sourceReleaseVersion}
                              </td>
                              <td className="px-3 py-3">
                                <span className={`text-xs font-medium ${storeStatusTone(release.status)}`}>
                                  {storeStatusLabel(release.status)}
                                </span>
                                {release.errorMessage && (
                                  <p className="mt-0.5 max-w-[320px] text-[11px] text-rose-600 dark:text-rose-400">
                                    {release.errorMessage}
                                  </p>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right text-[11px] text-slate-500 sm:px-5 dark:text-slate-400">
                                {formatDate(release.completedAt || release.createdAt) || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {filteredSubmissions.length >= 5 && (
                      <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                        <Pagination
                          currentPage={submissionPage}
                          totalItems={filteredSubmissions.length}
                          pageSize={submissionPageSize}
                          pageSizeOptions={[10, 20, 50]}
                          onPageChange={setSubmissionPage}
                          onPageSizeChange={(size) => {
                            setSubmissionPageSize(size);
                            setSubmissionPage(1);
                          }}
                          showPageSizeSelector
                          showTotal
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        </>
      )}

      <PublishStoreDrawer
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        overview={storeOverview}
        onPublished={load}
      />
    </div>
  );
}
