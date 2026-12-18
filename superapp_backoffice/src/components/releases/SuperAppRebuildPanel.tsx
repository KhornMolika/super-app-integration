'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { superAppApi } from '@/api';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { toast } from '@/components/ui/Toast';
import {
  CheckCircleIcon,
  PackageIcon,
  RefreshIcon,
} from '@/components/ui/Icons';
import { useLiveEvent, useLiveRefresh } from '@/lib/realtime';

/**
 * Super Admin: test-build tooling for QA. A test build makes a new APK and
 * web preview from the same source; the web rebuild refreshes only the
 * preview. Neither changes any mini app's stage.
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
            web.builtAt ? ` · Built ${when(web.builtAt)}` : ''
          } · Used by Backoffice preview`
        : 'No web preview is currently served';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => run('test')}
          disabled={busy !== null}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:opacity-100 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:border-brand-400/60 dark:hover:bg-slate-700 dark:hover:text-white dark:disabled:border-slate-700 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500"
        >
          <PackageIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
          <span>{busy === 'test' ? 'Starting...' : 'New test build'}</span>
        </button>
        <button
          type="button"
          onClick={() => run('web')}
          disabled={busy !== null}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 shadow-xs transition-colors hover:border-amber-400 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/40 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:opacity-100 dark:border-amber-500/50 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:border-amber-400 dark:hover:bg-amber-500/20 dark:disabled:border-slate-700 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500"
        >
          <RefreshIcon className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <span>{busy === 'web' ? 'Starting...' : 'Rebuild web preview'}</span>
        </button>
      </div>

      <p
        className="inline-flex flex-wrap items-center gap-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300"
        role="status"
        aria-live="polite"
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            web === null
              ? 'animate-pulse bg-sky-500'
              : web.available
                ? 'bg-emerald-500'
                : 'bg-amber-500'
          }`}
          aria-hidden="true"
        />
        <span>{webSummary}</span>
      </p>

      {lastResult && (
        <p className="inline-flex items-start gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{lastResult}</span>
        </p>
      )}
    </div>
  );
}
