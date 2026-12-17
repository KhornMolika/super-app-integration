'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { superAppApi } from '@/api';
import { toast } from '@/components/ui/Toast';
import {
  AlertTriangleIcon,
  AndroidIcon,
  AppleIcon,
  CheckCircleIcon,
  ClockIcon,
  HashIcon,
  RefreshIcon,
  RocketIcon,
  TagIcon,
} from '@/components/ui/Icons';
import { useLiveRefresh } from '@/lib/realtime';

type StorePlatform = 'ANDROID' | 'IOS';

interface StoreRelease {
  id: string;
  sourceReleaseVersion: string;
  platform: StorePlatform;
  storeVersionName: string;
  storeBuildNumber: number;
  status: 'PENDING' | 'BUILDING' | 'COMPLETED' | 'FAILED';
  track?: string | null;
  playStoreTrack?: string | null;
  appStoreStatus?: string | null;
  triggeredBy?: string | null;
  artifactUrl?: string | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  storePublishedAt?: string | null;
  createdAt?: string;
  displayVersion?: string;
}

interface StoreOverview {
  officialReleaseVersion: string | null;
  defaults?: Record<
    StorePlatform,
    { storeVersionName: string; nextBuildNumber: number; track: string }
  >;
  releases: StoreRelease[];
}

type StorePlatformDefaults = Record<
  StorePlatform,
  { storeVersionName: string; nextBuildNumber: number; track: string }
>;

const ANDROID_TRACKS = [
  { value: 'internal', label: 'Internal testing' },
  { value: 'alpha', label: 'Closed alpha' },
  { value: 'beta', label: 'Open beta' },
  { value: 'production', label: 'Production' },
];

const IOS_TRACKS = [
  { value: 'testflight', label: 'TestFlight' },
  { value: 'appstore', label: 'App Store review' },
];

const FALLBACK_DEFAULTS: StorePlatformDefaults = {
  ANDROID: { storeVersionName: '1.0.0', nextBuildNumber: 1, track: 'internal' },
  IOS: { storeVersionName: '1.0.0', nextBuildNumber: 1, track: 'testflight' },
};

function formatDate(iso?: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function statusLabel(status: StoreRelease['status']) {
  if (status === 'COMPLETED') return 'Submitted';
  if (status === 'FAILED') return 'Failed';
  if (status === 'BUILDING') return 'Building & uploading';
  return 'Queued';
}

function statusTone(status: StoreRelease['status']) {
  if (status === 'COMPLETED') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'FAILED') return 'text-rose-600 dark:text-rose-400';
  return 'text-sky-600 dark:text-sky-400';
}

function trackLabel(platform: StorePlatform, track?: string | null) {
  const options = platform === 'ANDROID' ? ANDROID_TRACKS : IOS_TRACKS;
  return options.find((t) => t.value === track)?.label || track || 'Store';
}

function StoreLaneSummary({
  title,
  icon,
  lines,
}: {
  title: string;
  icon: React.ReactNode;
  lines: Array<{
    label: string;
    release: StoreRelease | null;
    destination: string;
  }>;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white/80 p-4 dark:border-slate-800 dark:bg-slate-900/40">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
        {icon}
        <span>{title}</span>
      </div>
      <div className="mt-3 space-y-2">
        {lines.map(({ label, release, destination }) => (
          <div
            key={label}
            className="flex flex-col gap-1 border-t border-slate-100 pt-2 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {label}
                </span>
                {release ? (
                  <>
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                      {release.displayVersion ||
                        `${release.storeVersionName} (${release.storeBuildNumber})`}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      {destination}
                    </span>
                    <span className={`text-[11px] font-medium ${statusTone(release.status)}`}>
                      {statusLabel(release.status)}
                    </span>
                  </>
                ) : (
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    Not submitted yet
                  </span>
                )}
              </div>
              {release?.sourceReleaseVersion && (
                <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                  Source <span className="font-mono">{release.sourceReleaseVersion}</span>
                  {release.completedAt || release.createdAt
                    ? ` · ${formatDate(release.completedAt || release.createdAt)}`
                    : ''}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StorePublishPanel({ canManage }: { canManage: boolean }) {
  const [overview, setOverview] = useState<StoreOverview | null>(null);
  const [platform, setPlatform] = useState<StorePlatform>('ANDROID');
  const [versionName, setVersionName] = useState('1.0.0');
  const [track, setTrack] = useState('internal');
  const [initialized, setInitialized] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await superAppApi.getStoreReleases();
      setOverview(data);
      if (!initialized) {
        const loadedDefaults: StorePlatformDefaults =
          data?.defaults || FALLBACK_DEFAULTS;
        const android = loadedDefaults.ANDROID || FALLBACK_DEFAULTS.ANDROID;
        setVersionName(android.storeVersionName || '1.0.0');
        setTrack(android.track || 'internal');
        setInitialized(true);
      }
    } catch {
      // Keep the last loaded state; the panel shows an empty history.
    } finally {
      setIsLoading(false);
    }
  }, [initialized]);

  useEffect(() => {
    void load();
  }, [load]);
  useLiveRefresh(['release'], load);

  const defaults: StorePlatformDefaults = overview?.defaults || FALLBACK_DEFAULTS;
  const platformDefaults = defaults[platform] || FALLBACK_DEFAULTS[platform];
  const nextBuildNumber = platformDefaults.nextBuildNumber || 1;
  const officialVersion = overview?.officialReleaseVersion || null;
  const releases = overview?.releases || [];
  const androidLatest = releases.find((r) => r.platform === 'ANDROID') || null;
  const iosTestFlightLatest =
    releases.find(
      (r) =>
        r.platform === 'IOS' && (r.track || 'testflight') === 'testflight',
    ) || null;
  const iosAppStoreLatest =
    releases.find((r) => r.platform === 'IOS' && r.track === 'appstore') || null;

  const selectPlatform = (next: StorePlatform) => {
    setPlatform(next);
    setFormError(null);
    const nextDefaults = defaults[next] || FALLBACK_DEFAULTS[next];
    setVersionName(nextDefaults.storeVersionName || '1.0.0');
    setTrack(nextDefaults.track || (next === 'ANDROID' ? 'internal' : 'testflight'));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!officialVersion) {
      toast.error('Build and verify an official release first.', 'No official release');
      return;
    }
    const trimmedVersion = versionName.trim();
    if (!/^\d+\.\d+\.\d+$/.test(trimmedVersion)) {
      setFormError('Store version must be x.y.z without a leading v (e.g. 1.0.0).');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await superAppApi.triggerStorePublish({
        platform,
        storeVersionName: trimmedVersion,
        sourceReleaseVersion: officialVersion,
        track,
      });
      toast.success(
        `${platform === 'ANDROID' ? 'Google Play' : trackLabel('IOS', track)} store publish ${trimmedVersion} (build ${nextBuildNumber}) started from ${officialVersion}.`,
        'Store publish started',
      );
      await load();
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Could not start the store publish pipeline.';
      const text = Array.isArray(msg) ? msg.join(', ') : String(msg);
      setFormError(text);
      toast.error(text, 'Store publish failed');
    } finally {
      setBusy(false);
    }
  };

  const trackOptions = platform === 'ANDROID' ? ANDROID_TRACKS : IOS_TRACKS;
  const actionLabel =
    platform === 'ANDROID'
      ? `Publish to Google Play`
      : track === 'testflight'
        ? 'Upload to TestFlight'
        : 'Submit to App Store';

  return (
    <section
      aria-label="Store publishing"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <RocketIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Store publishing
            </h2>
            <p className="mt-0.5 max-w-[72ch] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Publish the current Live official SuperApp release to Google Play or Apple
              TestFlight / App Store. Store versions are independent from internal release
              tags; the first publish defaults to 1.0.0 build 1.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          title="Refresh store submissions"
          aria-label="Refresh store submissions"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <RefreshIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StoreLaneSummary
          title="Google Play"
          icon={<AndroidIcon className="h-4 w-4 text-slate-400" aria-hidden="true" />}
          lines={[
            {
              label: 'Latest Play submission',
              release: androidLatest,
              destination: trackLabel(
                'ANDROID',
                androidLatest?.track || androidLatest?.playStoreTrack,
              ),
            },
          ]}
        />
        <StoreLaneSummary
          title="Apple iOS"
          icon={<AppleIcon className="h-4 w-4 text-slate-400" aria-hidden="true" />}
          lines={[
            {
              label: 'TestFlight',
              release: iosTestFlightLatest,
              destination: 'TestFlight',
            },
            {
              label: 'App Store',
              release: iosAppStoreLatest,
              destination: 'App Store review',
            },
          ]}
        />
      </div>

      {!officialVersion ? (
        <div className="mt-4 flex items-start gap-2 border-t border-amber-200 pt-4 text-xs text-amber-800 dark:border-amber-900/60 dark:text-amber-200">
          <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>No official release is live yet. Verify and build an official release in Internal builds first.</span>
        </div>
      ) : canManage ? (
        <form onSubmit={submit} className="mt-4 space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
            <div className="min-w-0 space-y-1.5 lg:col-span-3">
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Source official release
              </span>
              <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 dark:border-slate-700 dark:bg-slate-800/80">
                <TagIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                  {officialVersion}
                </span>
                <span className="ml-auto text-[11px] text-slate-400">Live</span>
              </div>
            </div>

            <div className="min-w-0 space-y-1.5 lg:col-span-3">
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Store platform
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50/70 p-1 dark:border-slate-700 dark:bg-slate-800/80">
                {(['ANDROID', 'IOS'] as const).map((p) => {
                  const active = platform === p;
                  const Icon = p === 'ANDROID' ? AndroidIcon : AppleIcon;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => selectPlatform(p)}
                      aria-pressed={active}
                      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                          : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{p === 'ANDROID' ? 'Google Play' : 'Apple iOS'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0 space-y-1.5 lg:col-span-2">
              <label
                htmlFor="store-version-name"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Store version
              </label>
              <input
                id="store-version-name"
                type="text"
                inputMode="decimal"
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                placeholder="1.0.0"
                aria-label="Store marketing version"
                title="Store marketing version (x.y.z, e.g. 1.0.0)"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs font-semibold tabular-nums text-slate-900 outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="min-w-0 space-y-1.5 lg:col-span-2">
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Store build number
              </span>
              <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 dark:border-slate-700 dark:bg-slate-800/80">
                <HashIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                  {nextBuildNumber}
                </span>
                <span className="ml-auto text-[11px] text-slate-400">auto</span>
              </div>
            </div>

            <div className="min-w-0 space-y-1.5 lg:col-span-2">
              <label
                htmlFor="store-track"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                {platform === 'ANDROID' ? 'Play track' : 'iOS destination'}
              </label>
              <select
                id="store-track"
                value={track}
                onChange={(e) => setTrack(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {trackOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {formError && (
            <div className="flex items-start gap-2 border-t border-rose-200 pt-3 text-xs text-rose-700 dark:border-rose-900/60 dark:text-rose-300">
              <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="inline-flex items-start gap-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              <CheckCircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
              <span>
                Builds with <code className="font-mono">--build-name={versionName || '1.0.0'}</code> and{' '}
                <code className="font-mono">--build-number={nextBuildNumber}</code> from{' '}
                <code className="font-mono">{officialVersion}</code>.{' '}
                {platform === 'IOS'
                  ? 'Requires a macOS Jenkins agent, App Store Connect API key, and Apple signing configured.'
                  : 'Android builds enforce release signing before uploading the AAB to Play.'}
              </span>
            </p>
            <button
              type="submit"
              disabled={busy || isLoading}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RocketIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busy ? 'Starting...' : actionLabel}</span>
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-4 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Only Super Admins and Platform Admins can start store publishing.
        </p>
      )}

      <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Recent store submissions
          </h3>
          <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
            {releases.length}
          </span>
        </div>

        {isLoading ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Loading store submissions...
          </p>
        ) : releases.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            No store versions have been published yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200/80 border-t border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
            {releases.map((release) => {
              const Icon =
                release.platform === 'ANDROID' ? AndroidIcon : AppleIcon;
              return (
                <li
                  key={release.id}
                  className="flex flex-col gap-2 py-3 first:pt-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Icon
                      className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                          {release.displayVersion ||
                            `${release.storeVersionName} (${release.storeBuildNumber})`}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {release.platform === 'ANDROID' ? 'Google Play' : 'Apple iOS'}
                        </span>
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          {trackLabel(release.platform, release.track || release.playStoreTrack)}
                        </span>
                        <span className={`text-xs font-medium ${statusTone(release.status)}`}>
                          {statusLabel(release.status)}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          from internal release{' '}
                          <span className="font-mono">{release.sourceReleaseVersion}</span>
                        </span>
                        {(release.completedAt || release.createdAt) && (
                          <span className="inline-flex items-center gap-1">
                            <ClockIcon className="h-3 w-3" aria-hidden="true" />
                            {formatDate(release.completedAt || release.createdAt)}
                          </span>
                        )}
                        {release.appStoreStatus &&
                          release.appStoreStatus !== 'NONE' && (
                            <span>App Store: {release.appStoreStatus}</span>
                          )}
                      </p>
                      {release.errorMessage && (
                        <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                          {release.errorMessage}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
