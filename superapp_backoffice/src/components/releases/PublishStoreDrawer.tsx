'use client';

import React, { useEffect, useState } from 'react';
import { toast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import {
  AlertTriangleIcon,
  AndroidIcon,
  AppleIcon,
  CheckCircleIcon,
  HashIcon,
  RocketIcon,
  TagIcon,
  XIcon,
} from '@/components/ui/Icons';
import { superAppApi } from '@/api';

export type StorePlatform = 'ANDROID' | 'IOS';
export type StoreSubmissionStatus = 'PENDING' | 'BUILDING' | 'COMPLETED' | 'FAILED';

export interface StoreRelease {
  id: string;
  sourceReleaseVersion: string;
  platform: StorePlatform;
  storeVersionName: string;
  storeBuildNumber: number;
  status: StoreSubmissionStatus;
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

export interface StoreOverview {
  officialReleaseVersion: string | null;
  defaults?: Record<
    StorePlatform,
    { storeVersionName: string; nextBuildNumber: number; track: string }
  >;
  releases: StoreRelease[];
}

export type StorePlatformDefaults = Record<
  StorePlatform,
  { storeVersionName: string; nextBuildNumber: number; track: string }
>;

export const ANDROID_TRACKS = [
  { value: 'internal', label: 'Internal testing' },
  { value: 'alpha', label: 'Closed alpha' },
  { value: 'beta', label: 'Open beta' },
  { value: 'production', label: 'Production' },
];

export const IOS_TRACKS = [
  { value: 'testflight', label: 'TestFlight' },
  { value: 'appstore', label: 'App Store review' },
];

export const FALLBACK_DEFAULTS: StorePlatformDefaults = {
  ANDROID: { storeVersionName: '1.0.0', nextBuildNumber: 1, track: 'internal' },
  IOS: { storeVersionName: '1.0.0', nextBuildNumber: 1, track: 'testflight' },
};

export function storeStatusLabel(status?: StoreSubmissionStatus | string | null) {
  if (status === 'COMPLETED') return 'Submitted';
  if (status === 'FAILED') return 'Failed';
  if (status === 'BUILDING') return 'Building';
  return 'Queued';
}

export function storeStatusTone(status?: StoreSubmissionStatus | string | null) {
  if (status === 'COMPLETED') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'FAILED') return 'text-rose-600 dark:text-rose-400';
  return 'text-sky-600 dark:text-sky-400';
}

export function storeTrackLabel(platform: StorePlatform, track?: string | null) {
  const options = platform === 'ANDROID' ? ANDROID_TRACKS : IOS_TRACKS;
  const key = String(track || '').toLowerCase();
  return options.find((t) => t.value === key)?.label || track || 'Store';
}

export function PublishStoreDrawer({
  open,
  onClose,
  overview,
  onPublished,
}: {
  open: boolean;
  onClose: () => void;
  overview: StoreOverview | null;
  onPublished: () => void | Promise<void>;
}) {
  const confirm = useConfirm();
  const [platform, setPlatform] = useState<StorePlatform>('ANDROID');
  const [versionName, setVersionName] = useState('1.0.0');
  const [track, setTrack] = useState('internal');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const defaults: StorePlatformDefaults = overview?.defaults || FALLBACK_DEFAULTS;
  const officialVersion = overview?.officialReleaseVersion || null;

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    const platformDefaults = defaults[platform] || FALLBACK_DEFAULTS[platform];
    setVersionName(platformDefaults.storeVersionName || '1.0.0');
    setTrack(
      platformDefaults.track || (platform === 'ANDROID' ? 'internal' : 'testflight'),
    );
    // Only re-initialize when the drawer opens or the platform changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, platform]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const platformDefaults = defaults[platform] || FALLBACK_DEFAULTS[platform];
  const nextBuildNumber = platformDefaults.nextBuildNumber || 1;
  const trackOptions = platform === 'ANDROID' ? ANDROID_TRACKS : IOS_TRACKS;
  const actionLabel =
    platform === 'ANDROID'
      ? 'Publish to Google Play'
      : track === 'testflight'
        ? 'Upload to TestFlight'
        : 'Submit to App Store';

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
    const destination =
      platform === 'ANDROID'
        ? `Google Play · ${storeTrackLabel('ANDROID', track)}`
        : `Apple iOS · ${storeTrackLabel('IOS', track)}`;
    const ok = await confirm({
      title: `Publish ${trimmedVersion} (${nextBuildNumber})?`,
      message: `This starts the store publishing pipeline for ${destination} from Live official release ${officialVersion}. Store version and build number are separate from internal release tags.`,
      confirmText: actionLabel,
      confirmVariant: 'primary',
      cancelText: 'Cancel',
    });
    if (!ok) return;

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
        `${destination} publish ${trimmedVersion} (build ${nextBuildNumber}) started from ${officialVersion}.`,
        'Store publish started',
      );
      await onPublished();
      onClose();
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

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-store-title"
        className="flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2
              id="publish-store-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Publish to store
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Store versions are independent from internal release tags.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            title="Close publish dialog"
            aria-label="Close publish dialog"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <XIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!officialVersion ? (
          <div className="m-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
            <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>No Live official release exists yet. Build and verify an official release in Internal builds first.</span>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-1 flex-col">
            <div className="space-y-4 px-5 py-5">
              <div>
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Source Live official release
                </span>
                <div className="mt-1.5 flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 dark:border-slate-700 dark:bg-slate-800/80">
                  <TagIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                    {officialVersion}
                  </span>
                  <span className="ml-auto text-[11px] text-slate-400">Live</span>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Platform
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50/70 p-1 dark:border-slate-700 dark:bg-slate-800/80">
                  {(['ANDROID', 'IOS'] as const).map((p) => {
                    const active = platform === p;
                    const Icon = p === 'ANDROID' ? AndroidIcon : AppleIcon;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setPlatform(p);
                          setFormError(null);
                        }}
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="min-w-0">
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
                    aria-label="Store version"
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs font-semibold tabular-nums text-slate-900 outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Store build number
                  </span>
                  <div className="mt-1.5 flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 dark:border-slate-700 dark:bg-slate-800/80">
                    <HashIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                      {nextBuildNumber}
                    </span>
                    <span className="ml-auto text-[11px] text-slate-400">auto</span>
                  </div>
                </div>
              </div>

              <div className="min-w-0">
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
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {trackOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <p className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                <CheckCircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                <span>
                  Builds with <code className="font-mono">--build-name={versionName || '1.0.0'}</code>{' '}
                  and <code className="font-mono">--build-number={nextBuildNumber}</code> from{' '}
                  <code className="font-mono">{officialVersion}</code>.{' '}
                  {platform === 'IOS'
                    ? 'Requires a macOS Jenkins agent, App Store Connect API key, and Apple signing configured.'
                    : 'Android builds enforce release signing before uploading the AAB to Play.'}
                </span>
              </p>

              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/20 dark:text-rose-300">
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}
            </div>

            <div className="mt-auto flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-4 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RocketIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busy ? 'Starting...' : actionLabel}</span>
              </button>
            </div>
          </form>
        )}
      </aside>
    </div>
  );
}
