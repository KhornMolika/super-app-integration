'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { superAppApi } from '@/api';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { toast } from '@/components/ui/Toast';
import {
  CheckCircleIcon,
  EyeIcon,
  PackageIcon,
  RefreshIcon,
} from '@/components/ui/Icons';
import { useLiveEvent, useLiveRefresh } from '@/lib/realtime';

/**
 * Super Admin: rebuild the Super App on demand, e.g. after testing every case.
 * A test build makes a new APK and web preview from the same source; the web
 * rebuild refreshes only the preview. Neither changes any mini app's stage.
 */

interface WebBuildInfo {
  available: boolean;
  build?: number;
  version?: string;
  commit?: string;
  builtAt?: string;
}

const unwrap = <T,>(res: any): T =>
  res && res.data !== undefined && res.available === undefined ? res.data : res;

function when(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function SuperAppRebuildPanel() {
  const confirm = useConfirm();
  const [web, setWeb] = useState<WebBuildInfo | null>(null);
  const [busy, setBusy] = useState<'test' | 'web' | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [showWeb, setShowWeb] = useState(false);

  const loadWeb = useCallback(async () => {
    try {
      setWeb(unwrap<WebBuildInfo>(await superAppApi.getWebBuildInfo()));
    } catch {
      setWeb({ available: false });
    }
  }, []);

  useEffect(() => {
    loadWeb();
  }, [loadWeb]);
  useLiveEvent('superapp.web_updated', loadWeb);
  useLiveRefresh(['release'], loadWeb);

  const run = async (kind: 'test' | 'web') => {
    const ok = await confirm(
      kind === 'test'
        ? {
            title: 'Start a new test build?',
            message:
              'Builds a new Super App test APK and web preview with every app a test build includes right now: live apps, apps under test and apps being built. Apps with a failed build or a failed scan stay out. No mini app changes stage.',
            confirmText: 'Start test build',
          }
        : {
            title: 'Rebuild the web preview?',
            message:
              'Rebuilds only the web Super App used by the Backoffice preview and /preview/. The test APK stays as it is.',
            confirmText: 'Rebuild preview',
          },
    );
    if (!ok) return;
    setBusy(kind);
    setLastResult(null);
    try {
      const res: any = unwrap(
        kind === 'test'
          ? await superAppApi.rebuildTestBuild()
          : await superAppApi.rebuildWebPreview(),
      );
      if (res?.success === false) {
        throw new Error(res?.message || 'Jenkins did not accept the build.');
      }
      const msg =
        kind === 'test'
          ? `Test build ${res?.version || ''} started. The APK and preview update when Jenkins finishes.`
          : 'Web preview build started. The preview switches to it within a minute of finishing.';
      setLastResult(msg);
      toast.success(msg, 'Build started');
    } catch (e: any) {
      toast.error(e?.message || 'Could not start the build', 'Build not started');
    } finally {
      setBusy(null);
    }
  };

  const webSummary =
    web === null
      ? 'Checking web preview status...'
      : web.available
        ? `Web preview ${web.version || 'build'}${web.build ? ` #${web.build}` : ''}${
            web.builtAt ? `, built ${when(web.builtAt)}` : ''
          }`
        : 'No web preview is currently served';

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Test builds
            </h2>
            <span className="text-xs text-slate-400 dark:text-slate-500">
              Non-production
            </span>
          </div>
          <p className="mt-1 max-w-[44ch] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Build a test APK or refresh the web preview without changing any MiniApp stage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => run('test')}
            disabled={busy !== null}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <PackageIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>{busy === 'test' ? 'Starting...' : 'New test build'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowWeb((v) => !v)}
            aria-expanded={showWeb}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <EyeIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showWeb ? 'Hide web preview' : 'Web preview'}</span>
          </button>
        </div>
      </div>

      {lastResult && (
        <p className="mt-2 inline-flex items-start gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{lastResult}</span>
        </p>
      )}

      {showWeb && (
        <div className="mt-3 flex flex-col gap-3 border-t border-slate-200/80 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <p className="min-w-0 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {webSummary}
            {web?.available ? '. Used by Backoffice preview.' : ''}
          </p>
          <button
            type="button"
            onClick={() => run('web')}
            disabled={busy !== null}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>{busy === 'web' ? 'Starting...' : 'Rebuild web preview'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
