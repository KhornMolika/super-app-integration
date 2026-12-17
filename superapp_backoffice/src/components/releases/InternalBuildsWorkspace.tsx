"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { superAppApi, miniappsApi, MiniApp } from '@/api';
import { SuperAppRebuildPanel } from '@/components/releases/SuperAppRebuildPanel';
import { ReleaseTrack } from '@/components/releases/ReleaseTrack';
import { ReleaseBuildPanel } from '@/components/releases/ReleaseBuildPanel';
import { ReleaseQueueTable } from '@/components/releases/ReleaseQueueTable';
import { useAuth } from '@/lib/auth';
import { forMiniApp, useLiveEvent, useLiveRefresh } from '@/lib/realtime';
import { isReleaseQueueEligible, resolveMiniAppPackageName, resolveMiniAppReleaseVersion } from '@/lib/release-assembly.helper';
import { toast } from '@/components/ui/Toast';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ClockIcon,
  DownloadIcon,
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
  const { hasRole } = useAuth();
  const isPlatformAdmin = hasRole('SUPER_ADMIN');
  const [inventoryVersions, setInventoryVersions] = useState<any[]>([]);
  const [apps, setApps] = useState<MiniApp[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [releaseVersion, setReleaseVersion] = useState('v0.0.3');
  const [isAssembling, setIsAssembling] = useState(false);
  const [gate2Result, setGate2Result] = useState<any>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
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
  const loadReleaseData = useCallback(() => {
    superAppApi
      .getEcosystemStatus()
      .then((data) => setEcosystemStatus(data))
      .catch(() => {});
    superAppApi
      .getReleaseInventory()
      .then((data) => setInventoryVersions(data?.versions || []))
      .catch(() => {});
    miniappsApi
      .getAll({ limit: 100 })
      .then((res) => {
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
          if (raw) {
            const saved = JSON.parse(raw);
            if (saved && typeof saved === 'object') {
              setGate2Result((prev: any) => prev ?? saved.gate2Result ?? null);
              if (saved.releaseBuildStages) {
                setReleaseBuildStages((prev) => prev ?? saved.releaseBuildStages);
              }
              if (saved.releaseBuildStatus) {
                setReleaseBuildStatus((prev) => prev ?? saved.releaseBuildStatus);
              }
            }
          } else if (buildingApp) {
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
        setIsLoading(false);
      })
      .catch(() => setIsLoading(false));
  }, [releaseVersion]);

  useEffect(() => {
    loadReleaseData();
    fetchNextVersion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLiveRefresh(['release', 'miniapp', 'version'], loadReleaseData);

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

  const handleRunGate2 = async () => {
    setIsAssembling(true);
    setVerifyError(null);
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
      setGate2Result(data);
      const nextStages = data?.buildTriggered ? data.buildStages || null : null;
      const nextStatus = data?.buildTriggered
        ? 'BUILDING'
        : data?.passed
          ? 'COMPLETED'
          : 'FAILED';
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
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Failed to verify release assembly.';
      setVerifyError(msg);
      toast.error(msg, 'Release Verification Failed');
    } finally {
      setIsAssembling(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center mt-32">
        <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // From the release registry: null until the first official release succeeds
  const officialVer: string | null = ecosystemStatus?.officialReleaseVersion || null;
  const previousReleases: Array<{ version: string; releasedAt?: string | null }> =
    ecosystemStatus?.previousReleases || [];

  const isFiltered =
    searchQuery.trim() !== '' || methodFilter !== 'ALL' || releaseVersionFilter !== 'ALL';

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6">
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px] dark:text-white">
              Internal Builds
            </h1>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              QA &amp; direct distribution
            </span>
          </div>
          <p className="mt-1.5 max-w-[72ch] text-sm text-slate-500 dark:text-slate-400">
            Build, verify and download internal test builds and official internal release APKs. Store publishing is managed in Store releases.
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 xl:w-auto xl:shrink-0">
          <Link
            href="/releases"
            className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
          >
            <ArrowRightIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Store releases</span>
          </Link>
          <label className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 transition-colors focus-within:border-brand-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500/15 sm:flex-initial dark:border-slate-700 dark:bg-slate-800/80 dark:focus-within:bg-slate-900">
            <TagIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="whitespace-nowrap text-xs font-medium text-slate-500 dark:text-slate-400">
              Target version
            </span>
            <input
              type="text"
              value={releaseVersion}
              onChange={(e) => setReleaseVersion(e.target.value)}
              className="w-[4.5rem] bg-transparent text-center font-mono text-xs font-semibold tabular-nums text-slate-900 outline-none dark:text-white"
              title="Target release version tag"
              aria-label="Target release version"
            />
          </label>

          <button
            type="button"
            onClick={handleRunGate2}
            disabled={isAssembling}
            className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
          >
            <ShieldCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAssembling ? 'Verifying...' : 'Verify & build release'}</span>
          </button>
        </div>
      </div>

      <section
        aria-label="Release overview"
        className="border-y border-slate-200 bg-white/70 dark:border-slate-800 dark:bg-slate-900/30"
      >
        <div
          className={`grid grid-cols-1 ${
            isPlatformAdmin ? 'xl:grid-cols-12' : ''
          }`}
        >
          <div
            className={`px-5 py-5 sm:px-6 sm:py-6 ${
              isPlatformAdmin
                ? 'border-b border-slate-200 xl:col-span-7 xl:border-b-0 xl:border-r dark:border-slate-800'
                : ''
            }`}
          >
            <ReleaseTrack
              officialVersion={officialVer}
              releaseVersion={releaseVersion}
              readyCount={apps.length}
              previousReleases={previousReleases}
            />
          </div>
          {isPlatformAdmin && (
            <div className="px-5 py-5 sm:px-6 sm:py-6 xl:col-span-5">
              <SuperAppRebuildPanel />
            </div>
          )}
        </div>
      </section>

      <section
        aria-label="Internal builds and downloads"
        className="border-y border-slate-200 bg-white/70 px-4 py-5 sm:px-6 dark:border-slate-800 dark:bg-slate-900/30"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Internal builds &amp; downloads
            </h2>
            <p className="mt-0.5 max-w-[68ch] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Test builds are QA snapshots (prunable). Official releases are internal direct-distribution APKs and the source for store publishing.
            </p>
          </div>
          <span className="text-[11px] font-medium tabular-nums text-slate-400">
            {inventoryVersions.length} build{inventoryVersions.length === 1 ? '' : 's'}
          </span>
        </div>

        {inventoryVersions.length === 0 ? (
          <p className="mt-4 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No internal builds are recorded yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto border-t border-slate-200 pt-1 dark:border-slate-800">
            <table className="min-w-full text-left text-xs">
              <thead className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="whitespace-nowrap px-2 py-2">Internal version</th>
                  <th className="whitespace-nowrap px-2 py-2">Build</th>
                  <th className="whitespace-nowrap px-2 py-2">Date</th>
                  <th className="whitespace-nowrap px-2 py-2">MiniApps</th>
                  <th className="whitespace-nowrap px-2 py-2 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {inventoryVersions.map((build: any) => {
                  const isRelease = build.buildMode === 'release';
                  const isTest = !isRelease;
                  const downloadHref =
                    build.apkUrl ||
                    `/api/download-apk?type=${isRelease ? 'release' : 'test'}&version=${encodeURIComponent(build.version)}&appName=superapp`;
                  return (
                    <tr key={build.version} className="align-middle">
                      <td className="whitespace-nowrap px-2 py-3">
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {build.version}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            build.type === 'LIVE_OFFICIAL'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                              : build.type === 'CANDIDATE_ASSEMBLY'
                                ? 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-300'
                                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {buildTypeLabel(build.type)}
                          <span className="text-slate-400">·</span>
                          {isRelease ? 'Official release' : 'Test build'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <ClockIcon className="h-3 w-3" aria-hidden="true" />
                          {formatBuildDate(build.releasedAt || build.assembledAt) || '—'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                        {typeof build.miniAppCount === 'number' ? build.miniAppCount : '—'}
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-right">
                        <a
                          href={downloadHref}
                          download
                          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
                        >
                          <DownloadIcon className="h-3 w-3" aria-hidden="true" />
                          <span>{isTest ? 'Download test APK' : 'Download official APK'}</span>
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {verifyError && (
        <div className="flex items-start justify-between gap-3 border-y border-rose-200 bg-rose-50/70 px-4 py-3 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/20 dark:text-rose-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangleIcon
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-rose-800 dark:text-rose-100">
                Release verification failed
              </p>
              <p className="mt-1">{verifyError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setVerifyError(null)}
            className="shrink-0 rounded-lg px-2 py-1 font-medium text-rose-600 transition-colors hover:bg-rose-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/30 dark:text-rose-300 dark:hover:bg-rose-950/40"
          >
            Dismiss
          </button>
        </div>
      )}

      {gate2Result && (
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
  );
}
