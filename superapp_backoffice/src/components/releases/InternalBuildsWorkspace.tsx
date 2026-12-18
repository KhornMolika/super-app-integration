"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { ArrowUpDown, Trash2 } from 'lucide-react';
import { superAppApi, miniappsApi, MiniApp } from '@/api';
import { SuperAppRebuildPanel } from '@/components/releases/SuperAppRebuildPanel';
import { ReleaseBuildPanel } from '@/components/releases/ReleaseBuildPanel';
import { ReleaseQueueTable } from '@/components/releases/ReleaseQueueTable';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { Pagination } from '@/components/ui/Pagination';
import { useAuth } from '@/lib/auth';
import { forMiniApp, useLiveEvent, useLiveRefresh } from '@/lib/realtime';
import { extractReleaseVerificationIssues, isReleaseQueueEligible, resolveMiniAppPackageName, resolveMiniAppReleaseVersion } from '@/lib/release-assembly.helper';
import { toast } from '@/components/ui/Toast';
import {
  ArrowRightIcon,
  ClockIcon,
  DownloadIcon,
  RefreshIcon,
  SearchIcon,
  ShieldCheckIcon,
  TagIcon,
} from '@/components/ui/Icons';

const RELEASE_ASSEMBLY_STORAGE_KEY = 'superapp_last_release_assembly';

function buildTypeLabel(type?: string) {
  if (type === 'LIVE_OFFICIAL') return 'Official Live';
  if (type === 'ARCHIVED') return 'Previous Official';
  if (type === 'CANDIDATE_ASSEMBLY') return 'Candidate';
  if (type === 'TEST_BUILD') return 'Test snapshot';
  return 'Build';
}

function formatBuildDate(iso?: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function InternalBuildsWorkspace() {
  // Rebuilding the Super App is super_app:manage: Super Admin only
  const { hasRole, can } = useAuth();
  const isPlatformAdmin = hasRole('SUPER_ADMIN');
  const canDeleteBuilds = can('super_app:manage');
  const confirm = useConfirm();
  const [inventoryVersions, setInventoryVersions] = useState<any[]>([]);
  const [apps, setApps] = useState<MiniApp[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [releaseVersion, setReleaseVersion] = useState('v0.0.3');
  const [isAssembling, setIsAssembling] = useState(false);
  const [gate2Result, setGate2Result] = useState<any>(null);
  const [releaseBuildStages, setReleaseBuildStages] = useState<Record<string, any> | null>(null);
  const [releaseBuildStatus, setReleaseBuildStatus] = useState<'BUILDING' | 'COMPLETED' | 'FAILED' | null>(null);
  const [releaseBuildError, setReleaseBuildError] = useState<string | null>(null);
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [attestationOpen, setAttestationOpen] = useState(false);
  const [ecosystemStatus, setEcosystemStatus] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [releaseVersionFilter, setReleaseVersionFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [activeTab, setActiveTab] = useState<'builds' | 'queue'>('builds');
  const [buildTypeFilter, setBuildTypeFilter] = useState('ALL');
  const [buildSort, setBuildSort] = useState<'newest' | 'oldest'>('newest');
  const [buildSearch, setBuildSearch] = useState('');
  const [buildPage, setBuildPage] = useState(1);
  const [buildPageSize, setBuildPageSize] = useState(10);
  const [deletingVersion, setDeletingVersion] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const releaseVersionOptions = useMemo(() => {
    const versions = new Set<string>();
    let hasPending = false;
    for (const app of apps) {
      const ver = app.integrationConfig?.superAppReleaseVersion;
      if (ver) {
        versions.add(String(ver));
      } else {
        hasPending = true;
      }
    }
    const sorted = Array.from(versions).sort((a, b) =>
      b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }),
    );
    return [
      { value: 'ALL', label: 'All versions' },
      ...(hasPending ? [{ value: 'PENDING', label: 'Pending official release' }] : []),
      ...sorted.map((v) => ({ value: v, label: v })),
    ];
  }, [apps]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return apps.filter((app) => {
      if (q) {
        const name = (app.name || '').toLowerCase();
        const appId = (app.appId || '').toLowerCase();
        const pkg = String(app.integrationConfig?.packageName || '').toLowerCase();
        if (!name.includes(q) && !appId.includes(q) && !pkg.includes(q)) {
          return false;
        }
      }
      if (methodFilter !== 'ALL' && app.integrationMethod !== methodFilter) {
        return false;
      }
      if (releaseVersionFilter !== 'ALL') {
        const saReleaseVer = app.integrationConfig?.superAppReleaseVersion || '';
        if (releaseVersionFilter === 'PENDING') {
          if (saReleaseVer) return false;
        } else if (saReleaseVer !== releaseVersionFilter) {
          return false;
        }
      }
      return true;
    });
  }, [apps, searchQuery, methodFilter, releaseVersionFilter]);

  const paginatedApps = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredApps.slice(start, start + pageSize);
  }, [filteredApps, currentPage, pageSize]);

  const filteredBuilds = useMemo(() => {
    const q = buildSearch.trim().toLowerCase();
    const timeOf = (build: any) => {
      const t = new Date(build.releasedAt || build.assembledAt || 0).getTime();
      return Number.isNaN(t) ? 0 : t;
    };
    return inventoryVersions
      .filter((build: any) => {
        const isRelease = build.buildMode === 'release';
        if (buildTypeFilter === 'TEST' && isRelease) return false;
        if (buildTypeFilter === 'OFFICIAL' && !isRelease) return false;
        if (q && !String(build.version || '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a: any, b: any) =>
        buildSort === 'newest'
          ? timeOf(b) - timeOf(a)
          : timeOf(a) - timeOf(b),
      );
  }, [inventoryVersions, buildTypeFilter, buildSearch, buildSort]);

  const pagedBuilds = useMemo(() => {
    const start = (buildPage - 1) * buildPageSize;
    return filteredBuilds.slice(start, start + buildPageSize);
  }, [filteredBuilds, buildPage, buildPageSize]);

  const fetchNextVersion = () => {
    superAppApi
      .getNextVersion()
      .then((data) => {
        const ver = (data as any)?.nextReleaseVersion || data?.nextVersion;
        if (ver) {
          setReleaseVersion(ver);
        }
      })
      .catch(() => {});
  };

  // Release status and the queue of apps; refreshed live when apps or releases change
  const loadReleaseData = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent === true;
      if (!silent) setIsRefreshing(true);
      try {
        const [ecoResult, invResult, appsResult] = await Promise.allSettled([
          superAppApi.getEcosystemStatus(),
          superAppApi.getReleaseInventory(),
          miniappsApi.getAll({ limit: 100 }),
        ]);

        if (ecoResult.status === 'fulfilled') {
          setEcosystemStatus(ecoResult.value);
        }
        if (invResult.status === 'fulfilled') {
          setInventoryVersions(invResult.value?.versions || []);
        }
        if (appsResult.status === 'fulfilled') {
          const res = appsResult.value;
          const list = Array.isArray(res) ? res : (res?.data ?? []);
          // Only Live apps and non-suspended/non-archived apps with an Active version stage
          // are eligible for Official SuperApp Release assembly.
          const eligible = list.filter(isReleaseQueueEligible);
          setApps(eligible);

          // Rehydrate active/recent release build card across page refreshes
          const buildingApp = eligible.find(
            (a: any) => String(a?.buildStatus || '').toUpperCase() === 'BUILDING',
          );
          try {
            const raw = sessionStorage.getItem(RELEASE_ASSEMBLY_STORAGE_KEY);
            let savedRehydrated = false;
            if (raw) {
              const saved = JSON.parse(raw);
              const savedFailed =
                saved &&
                typeof saved === 'object' &&
                (String(saved.releaseBuildStatus || '').toUpperCase() === 'FAILED' ||
                  saved.gate2Result?.passed === false ||
                  String(saved.gate2Result?.status || '').toUpperCase() === 'FAILED');
              if (savedFailed) {
                sessionStorage.removeItem(RELEASE_ASSEMBLY_STORAGE_KEY);
              } else if (saved && typeof saved === 'object') {
                savedRehydrated = true;
                setGate2Result((prev: any) => prev ?? saved.gate2Result ?? null);
                if (saved.releaseBuildStages) {
                  setReleaseBuildStages((prev) => prev ?? saved.releaseBuildStages);
                }
                if (saved.releaseBuildStatus) {
                  setReleaseBuildStatus((prev) => prev ?? saved.releaseBuildStatus);
                }
              }
            }
            if (!savedRehydrated && buildingApp) {
              const ver =
                (buildingApp as any)?.integrationConfig?.superAppReleaseVersion ||
                releaseVersion;
              setGate2Result(
                (prev: any) =>
                  prev ?? {
                    status: 'PASSED',
                    releaseVersion: ver,
                    timestamp: new Date().toISOString(),
                    apkUrl: `/api/download-apk?type=release&version=${encodeURIComponent(ver)}&appName=superapp`,
                    verifiedApps: [
                      {
                        id: buildingApp.id,
                        packageName: resolveMiniAppPackageName(buildingApp),
                      },
                    ],
                  },
              );
              setReleaseBuildStages(
                (prev) => prev ?? (buildingApp as any).buildStages ?? null,
              );
              setReleaseBuildStatus((prev) => prev ?? 'BUILDING');
            }
          } catch {
            // Ignore sessionStorage errors
          }
        }

        const failed =
          ecoResult.status === 'rejected' ||
          invResult.status === 'rejected' ||
          appsResult.status === 'rejected';
        if (!silent) {
          if (failed) {
            toast.error(
              'Some build data could not be refreshed. Showing the latest available data.',
              'Refresh incomplete',
            );
          } else {
            toast.success(
              'Builds and release status are up to date.',
              'Refreshed',
            );
          }
        }
      } finally {
        setIsLoading(false);
        if (!silent) setIsRefreshing(false);
      }
    },
    [releaseVersion],
  );

  useEffect(() => {
    void loadReleaseData({ silent: true });
    fetchNextVersion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLiveRefresh(['release', 'miniapp', 'version'], () => {
    void loadReleaseData({ silent: true });
  });

  // The release build, followed live through the tracked app's build updates
  const trackedId: string | undefined = gate2Result?.verifiedApps?.[0]?.id;
  const followBuild = releaseBuildStatus === 'BUILDING' && Boolean(trackedId);
  const checkReleaseBuild = useCallback(async () => {
    if (!trackedId) return;
    try {
      const app = await miniappsApi.getById(trackedId);
      if (app?.buildStages) {
        setReleaseBuildStages(app.buildStages);
      }
      const bStatus = String(app?.buildStatus || '').toUpperCase();
      const publishDone =
        String(app?.buildStages?.publish?.status || '').toUpperCase() === 'COMPLETED';
      if (bStatus === 'COMPLETED' || publishDone) {
        setReleaseBuildStatus('COMPLETED');
        superAppApi.getEcosystemStatus().then(setEcosystemStatus).catch(() => {});
        fetchNextVersion();
        try {
          const raw = sessionStorage.getItem(RELEASE_ASSEMBLY_STORAGE_KEY);
          if (raw) {
            const saved = JSON.parse(raw);
            sessionStorage.setItem(
              RELEASE_ASSEMBLY_STORAGE_KEY,
              JSON.stringify({
                ...saved,
                releaseBuildStages: app?.buildStages ?? saved.releaseBuildStages,
                releaseBuildStatus: 'COMPLETED',
              }),
            );
          }
        } catch {}
      } else if (bStatus === 'FAILED') {
        const errText =
          (app as any)?.buildError || 'Release build failed in Jenkins.';
        setReleaseBuildStatus('FAILED');
        setReleaseBuildError(errText);
        try {
          const raw = sessionStorage.getItem(RELEASE_ASSEMBLY_STORAGE_KEY);
          if (raw) {
            const saved = JSON.parse(raw);
            sessionStorage.setItem(
              RELEASE_ASSEMBLY_STORAGE_KEY,
              JSON.stringify({
                ...saved,
                releaseBuildStages: app?.buildStages ?? saved.releaseBuildStages,
                releaseBuildStatus: 'FAILED',
              }),
            );
          }
        } catch {}
      } else if (app?.buildStages) {
        try {
          const raw = sessionStorage.getItem(RELEASE_ASSEMBLY_STORAGE_KEY);
          if (raw) {
            const saved = JSON.parse(raw);
            sessionStorage.setItem(
              RELEASE_ASSEMBLY_STORAGE_KEY,
              JSON.stringify({
                ...saved,
                releaseBuildStages: app.buildStages,
                releaseBuildStatus: 'BUILDING',
              }),
            );
          }
        } catch {}
      }
    } catch {
      // Ignore transient poll errors while Jenkins is building
    }
  }, [trackedId]);

  useLiveRefresh(forMiniApp([trackedId], ['build', 'miniapp']), checkReleaseBuild, {
    enabled: followBuild,
    debounceMs: 250,
  });
  useEffect(() => {
    if (followBuild) {
      void checkReleaseBuild();
    }
  }, [followBuild, checkReleaseBuild]);
  const onTrackedBuild = useCallback(
    (data: any) => {
      if (data && trackedId && (data.miniAppId === trackedId || data.appId === trackedId)) {
        void checkReleaseBuild();
      }
    },
    [trackedId, checkReleaseBuild],
  );
  useLiveEvent('miniapp.build_stage_updated', onTrackedBuild, followBuild);
  useLiveEvent('miniapp.build_completed', onTrackedBuild, followBuild);

  const handleVerifyClick = () => {
    if (isAssembling) {
      toast.info(
        'Release verification is already in progress. Please wait for it to finish.',
        'Release Build',
      );
      return;
    }
    if (releaseBuildStatus === 'BUILDING') {
      toast.info(
        'Official release build is already in progress. Please wait for it to finish.',
        'Release Build',
      );
      return;
    }
    void handleRunGate2();
  };

  const handleRunGate2 = async () => {
    setIsAssembling(true);
    try {
      const payload = {
        releaseVersion,
        miniApps: apps.map((a) => ({
          id: a.id,
          name: a.name || 'MiniApp',
          packageName: resolveMiniAppPackageName(a),
          version: resolveMiniAppReleaseVersion(a),
          declaredPermissions: a.permissions || a.capabilities || [],
        })),
      };

      const data = await superAppApi.verifyReleaseAssembly(payload);
      const buildStarted =
        Boolean(data?.buildTriggered) || data?.status === 'ASSEMBLY_STARTED';
      if (!buildStarted && !data?.passed) {
        setGate2Result(null);
        setReleaseBuildStages(null);
        setReleaseBuildStatus(null);
        setReleaseBuildError(null);
        try {
          sessionStorage.removeItem(RELEASE_ASSEMBLY_STORAGE_KEY);
        } catch {}
        const issues = extractReleaseVerificationIssues(data);
        const summary = [
          ...issues.conflicts,
          ...issues.mismatches.map((m) => `${m.packageName}: ${m.message}`),
          ...issues.skipped.map((s) => `${s.appId}: ${s.reason}`),
          ...issues.failedApps.map(
            (a) =>
              `${a.packageName}${a.version ? ` (${a.version})` : ''}: checksum mismatch`,
          ),
        ];
        toast.error(
          summary.length > 0
            ? summary.join(' · ')
            : data?.message || 'Release verification failed.',
          'Release Verification Failed',
        );
        return;
      }
      setGate2Result(data);
      const nextStages = buildStarted ? data.buildStages || null : null;
      const nextStatus = buildStarted ? 'BUILDING' : 'COMPLETED';
      setReleaseBuildStages(nextStages);
      setReleaseBuildStatus(nextStatus);
      if (data?.buildTriggered) {
        setReleaseBuildError(null);
      }
      try {
        sessionStorage.setItem(
          RELEASE_ASSEMBLY_STORAGE_KEY,
          JSON.stringify({
            gate2Result: data,
            releaseBuildStages: nextStages,
            releaseBuildStatus: nextStatus,
          }),
        );
      } catch {}
      if (data?.success || data?.status === 'ASSEMBLY_STARTED') {
        fetchNextVersion();
      }
    } catch (err: any) {
      console.error('Failed to run Gate 2 assembly', err);
      const raw =
        err?.response?.data?.message ||
        err?.message ||
        'Failed to verify release assembly.';
      const msg = Array.isArray(raw) ? raw.join(', ') : String(raw);
      toast.error(msg, 'Release Verification Failed');
    } finally {
      setIsAssembling(false);
    }
  };

  const handleDeleteBuild = async (build: any) => {
    if (build.canDelete === false) {
      toast.error(
        build.deleteBlockedReason || 'This build cannot be deleted.',
        'Cannot delete build',
      );
      return;
    }
    const isRelease = build.buildMode === 'release';
    const ok = await confirm({
      title: `Delete ${isRelease ? 'official release' : 'test build'} ${build.version}?`,
      message: `Permanently deletes the ${isRelease ? 'official release' : 'test build'} APK artifact from Nexus and removes its build record. This cannot be undone.`,
      confirmText: 'Delete build',
      confirmVariant: 'danger',
      cancelText: 'Cancel',
    });
    if (!ok) return;
    setDeletingVersion(build.version);
    try {
      const result = await superAppApi.deleteReleaseBuild(build.version);
      toast.success(
        result?.message || `${build.version} was deleted.`,
        'Build deleted',
      );
      setInventoryVersions((prev) => {
        const next = prev.filter((item: any) => item.version !== build.version);
        setBuildPage((page) =>
          Math.min(page, Math.max(1, Math.ceil(next.length / buildPageSize))),
        );
        return next;
      });
      void loadReleaseData({ silent: true });
      fetchNextVersion();
    } catch (err: any) {
      const raw =
        err?.response?.data?.message ||
        err?.message ||
        'Could not delete this build.';
      const msg = Array.isArray(raw) ? raw.join(', ') : String(raw);
      toast.error(msg, 'Delete failed');
    } finally {
      setDeletingVersion(null);
    }
  };

  if (isLoading) {
    return (
      <div className="w-full space-y-4">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800" />
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white/60 dark:border-slate-800 dark:bg-slate-900/40" />
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white/60 dark:border-slate-800 dark:bg-slate-900/40" />
      </div>
    );
  }

  const officialVer: string | null = ecosystemStatus?.officialReleaseVersion || null;
  const isFiltered =
    searchQuery.trim() !== '' ||
    methodFilter !== 'ALL' ||
    releaseVersionFilter !== 'ALL';

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px] dark:text-white">
              Internal Builds
            </h1>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              QA &amp; direct distribution
            </span>
          </div>
          <p className="mt-1.5 max-w-[74ch] text-sm text-slate-500 dark:text-slate-400">
            Build, verify and download test builds and internal official release APKs. Store publishing is managed in Store Releases.
          </p>
        </div>

        <Link
          href="/releases"
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:border-brand-400/60 dark:hover:bg-brand-500/15 dark:hover:text-brand-200"
        >
          <ArrowRightIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
          <span>Store Releases</span>
        </Link>
      </div>

      <section
        aria-label="Internal release status and actions"
        className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs sm:px-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span>Live official:</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {officialVer || 'None yet'}
            </span>
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span>Eligible MiniApps:</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {apps.length}
            </span>
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
              <TagIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="whitespace-nowrap text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Target version
              </span>
              <input
                type="text"
                value={releaseVersion}
                onChange={(e) => setReleaseVersion(e.target.value)}
                className="w-[4.5rem] bg-transparent text-center font-mono text-xs font-semibold tabular-nums text-slate-900 outline-none dark:text-white"
                title="Target internal release version tag"
                aria-label="Target release version"
              />
            </label>
            <button
              type="button"
              onClick={handleVerifyClick}
              aria-disabled={
                isAssembling || releaseBuildStatus === 'BUILDING' || undefined
              }
              title={
                releaseBuildStatus === 'BUILDING'
                  ? 'An official release build is already in progress'
                  : isAssembling
                    ? 'Release verification is already in progress'
                    : 'Verify MiniApps and build the official release used for Store Releases'
              }
              className={`inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
                isAssembling || releaseBuildStatus === 'BUILDING'
                  ? 'cursor-not-allowed bg-slate-200 text-slate-400 shadow-none dark:bg-slate-800 dark:text-slate-500'
                  : 'cursor-pointer bg-brand-600 text-white hover:bg-brand-700 dark:bg-brand-500 dark:hover:bg-brand-400'
              }`}
            >
              <ShieldCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isAssembling
                  ? 'Verifying...'
                  : releaseBuildStatus === 'BUILDING'
                    ? 'Building...'
                    : 'Verify & build official release'}
              </span>
            </button>
          </div>
          {isPlatformAdmin && <SuperAppRebuildPanel />}
        </div>
      </section>

      {gate2Result && releaseBuildStatus !== 'FAILED' && (
        <ReleaseBuildPanel
          gate2Result={gate2Result}
          releaseBuildStatus={releaseBuildStatus}
          releaseBuildStages={releaseBuildStages}
          releaseBuildError={releaseBuildError}
          releaseVersion={releaseVersion}
          onDismiss={() => {
            setGate2Result(null);
            setReleaseBuildStages(null);
            setReleaseBuildStatus(null);
            setReleaseBuildError(null);
            try {
              sessionStorage.removeItem(RELEASE_ASSEMBLY_STORAGE_KEY);
            } catch {}
          }}
        />
      )}

      <section
        aria-label="Internal builds and release queue"
        className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div
          role="tablist"
          aria-label="Internal builds tabs"
          className="flex items-center gap-1 border-b border-slate-200 px-3 pt-2 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'builds'}
            onClick={() => setActiveTab('builds')}
            className={`inline-flex h-10 items-center gap-2 border-b-2 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 ${
              activeTab === 'builds'
                ? 'border-brand-600 text-slate-900 dark:border-brand-400 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <span>Builds &amp; downloads</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
              {inventoryVersions.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'queue'}
            onClick={() => setActiveTab('queue')}
            className={`inline-flex h-10 items-center gap-2 border-b-2 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 ${
              activeTab === 'queue'
                ? 'border-brand-600 text-slate-900 dark:border-brand-400 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <span>Release queue</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
              {apps.length}
            </span>
          </button>
        </div>

        {activeTab === 'builds' ? (
          <div>
            <div className="border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex h-9 w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 sm:max-w-[260px] dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
                  <SearchIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <input
                    type="search"
                    value={buildSearch}
                    onChange={(e) => {
                      setBuildSearch(e.target.value);
                      setBuildPage(1);
                    }}
                    placeholder="Search internal version"
                    aria-label="Search internal builds"
                    className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                  <CleanDropdown
                    compact
                    label="Build type"
                    icon={<TagIcon className="h-3.5 w-3.5" />}
                    value={buildTypeFilter}
                    onChange={(value) => {
                      setBuildTypeFilter(value);
                      setBuildPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: 'All builds' },
                      { value: 'TEST', label: 'Test builds' },
                      { value: 'OFFICIAL', label: 'Official releases' },
                    ]}
                    dropdownWidth="w-52"
                    align="right"
                  />
                  <CleanDropdown
                    compact
                    highlightActive={false}
                    label="Sort"
                    menuTitle="Sort by date"
                    icon={<ArrowUpDown className="h-3.5 w-3.5" />}
                    value={buildSort}
                    onChange={(value) => {
                      setBuildSort(value === 'oldest' ? 'oldest' : 'newest');
                      setBuildPage(1);
                    }}
                    options={[
                      { value: 'newest', label: 'Newest first' },
                      { value: 'oldest', label: 'Oldest first' },
                    ]}
                    dropdownWidth="w-48"
                    align="right"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      fetchNextVersion();
                      void loadReleaseData();
                    }}
                    disabled={isRefreshing}
                    aria-busy={isRefreshing}
                    title="Reload builds and releases"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 disabled:cursor-wait disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
                  >
                    <RefreshIcon
                      className={`h-3.5 w-3.5 text-slate-400 ${
                        isRefreshing ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
                  </button>
                </div>
              </div>
            </div>

            {filteredBuilds.length === 0 ? (
              <p className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No internal builds match these filters.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-400">
                      <tr>
                        <th className="whitespace-nowrap px-4 py-2.5 sm:px-5">Internal version</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Type</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Status</th>
                        <th className="whitespace-nowrap px-3 py-2.5">MiniApps</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Date</th>
                        <th className="whitespace-nowrap px-4 py-2.5 text-right sm:px-5">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                      {pagedBuilds.map((build: any) => {
                        const isRelease = build.buildMode === 'release';
                        const canDelete = build.canDelete !== false;
                        const deleteBlockedReason =
                          build.deleteBlockedReason ||
                          (canDelete ? '' : 'This build cannot be deleted.');
                        const downloadHref =
                          build.apkUrl ||
                          `/api/download-apk?type=${isRelease ? 'release' : 'test'}&version=${encodeURIComponent(build.version)}&appName=superapp`;
                        return (
                          <tr key={build.version} className="align-middle">
                            <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold tabular-nums text-slate-900 sm:px-5 dark:text-white">
                              {build.version}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                  isRelease
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isRelease ? 'bg-emerald-500' : 'bg-slate-400'
                                  }`}
                                />
                                {isRelease ? 'Official release' : 'Test build'}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-slate-600 dark:text-slate-300">
                              {buildTypeLabel(build.type)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                              {typeof build.miniAppCount === 'number' ? build.miniAppCount : '—'}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-slate-500 dark:text-slate-400">
                              <span className="inline-flex items-center gap-1.5">
                                <ClockIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                {formatBuildDate(build.releasedAt || build.assembledAt) || '—'}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right sm:px-5">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <a
                                  href={downloadHref}
                                  download
                                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
                                >
                                  <DownloadIcon className="h-3 w-3" aria-hidden="true" />
                                  <span>{isRelease ? 'Download official APK' : 'Download test APK'}</span>
                                </a>
                                {canDeleteBuilds && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteBuild(build)}
                                    disabled={deletingVersion !== null}
                                    aria-disabled={!canDelete || deletingVersion !== null || undefined}
                                    title={
                                      canDelete
                                        ? `Delete ${build.version}`
                                        : deleteBlockedReason
                                    }
                                    aria-label={
                                      canDelete
                                        ? `Delete build ${build.version}`
                                        : `Cannot delete build ${build.version}: ${deleteBlockedReason}`
                                    }
                                    className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/30 ${
                                      !canDelete || deletingVersion !== null
                                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-500'
                                        : 'border-rose-200 bg-white text-rose-700 hover:border-rose-300 hover:bg-rose-50 dark:border-rose-900/60 dark:bg-slate-800 dark:text-rose-300 dark:hover:border-rose-800 dark:hover:bg-rose-950/30'
                                    }`}
                                  >
                                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                                    <span>
                                      {deletingVersion === build.version ? 'Deleting...' : 'Delete'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                  <Pagination
                    currentPage={buildPage}
                    totalItems={filteredBuilds.length}
                    pageSize={buildPageSize}
                    pageSizeOptions={[10, 20, 50]}
                    onPageChange={setBuildPage}
                    onPageSizeChange={(size) => {
                      setBuildPageSize(size);
                      setBuildPage(1);
                    }}
                    showPageSizeSelector
                    showTotal
                  />
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="p-2 sm:p-4">
            <ReleaseQueueTable
              apps={apps}
              filteredApps={filteredApps}
              paginatedApps={paginatedApps}
              searchQuery={searchQuery}
              onSearchChange={(value) => {
                setSearchQuery(value);
                setCurrentPage(1);
              }}
              methodFilter={methodFilter}
              onMethodChange={(value) => {
                setMethodFilter(value);
                setCurrentPage(1);
              }}
              releaseVersionFilter={releaseVersionFilter}
              onReleaseVersionChange={(value) => {
                setReleaseVersionFilter(value);
                setCurrentPage(1);
              }}
              releaseVersionOptions={releaseVersionOptions}
              isFiltered={isFiltered}
              onResetFilters={() => {
                setSearchQuery('');
                setMethodFilter('ALL');
                setReleaseVersionFilter('ALL');
                setCurrentPage(1);
              }}
              currentPage={currentPage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
              gate2Result={gate2Result}
              attestationOpen={attestationOpen}
              onToggleAttestation={() => setAttestationOpen((v) => !v)}
              copiedDigest={copiedDigest}
              onCopyDigest={() => {
                const digest = gate2Result?.manifest?.integrityDigest;
                if (!digest) return;
                navigator.clipboard?.writeText(`sha256:${digest}`);
                setCopiedDigest(true);
                setTimeout(() => setCopiedDigest(false), 1500);
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}

