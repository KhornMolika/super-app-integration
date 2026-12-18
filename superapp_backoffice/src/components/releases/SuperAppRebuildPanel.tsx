'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { superAppApi } from '@/api';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { toast } from '@/components/ui/Toast';
import {
  CheckCircleIcon,
  PackageIcon,
} from '@/components/ui/Icons';
import { useLiveEvent, useLiveRefresh } from '@/lib/realtime';

/**
 * Super Admin: test-build tooling for QA. A test build makes a new APK and
 * updates the web preview from the same source. Neither changes any mini app's stage.
 */

const WEB_PREVIEW_URL =
  process.env.NEXT_PUBLIC_WEB_PREVIEW_URL ||
  'https://app.fintechcenterfsa.com/preview/';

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
  const [isStarting, setIsStarting] = useState(false);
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

  const startTestBuild = async () => {
    const ok = await confirm({
      title: 'Start a new test build?',
      message:
        'Builds a new Super App test APK and web preview with every app a test build includes right now: live apps, apps under test and apps being built. Apps with a failed build or a failed scan stay out. No mini app changes stage.',
      confirmText: 'Start test build',
    });
    if (!ok) return;
    setIsStarting(true);
    setLastResult(null);
    try {
      const res: any = unwrap(await superAppApi.rebuildTestBuild());
      if (res?.success === false) {
        throw new Error(res?.message || 'Jenkins did not accept the build.');
      }
      const msg = `Test build ${res?.version || ''} started. The APK and preview update when Jenkins finishes.`;
      setLastResult(msg);
      toast.success(msg, 'Build started');
    } catch (e: any) {
      toast.error(e?.message || 'Could not start the build', 'Build not started');
    } finally {
      setIsStarting(false);
    }
  };

  const webLabel =
    web === null
      ? 'Checking web preview...'
      : web.available
        ? `Web preview ${web.version || 'build'}${web.build ? ` #${web.build}` : ''}`
        : 'No web preview served';

  const webTitle =
    web?.available && web.builtAt
      ? `Open web preview · Built ${when(web.builtAt)} · Used by Backoffice preview`
      : 'Open web preview';

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={startTestBuild}
          disabled={isStarting}
          title="Builds a new test APK and updates the web preview"
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:opacity-100 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:hover:border-brand-400/60 dark:hover:bg-slate-700 dark:hover:text-white dark:disabled:border-slate-700 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500"
        >
          <PackageIcon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
          <span>{isStarting ? 'Starting...' : 'New test build'}</span>
        </button>

        {web?.available ? (
          <a
            href={WEB_PREVIEW_URL}
            target="_blank"
            rel="noopener noreferrer"
            title={webTitle}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="tabular-nums">{webLabel}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          </a>
        ) : (
          <span
            className="inline-flex items-center gap-1.5 px-1 text-xs text-slate-500 dark:text-slate-400"
            role="status"
            aria-live="polite"
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                web === null ? 'animate-pulse bg-sky-500' : 'bg-amber-500'
              }`}
              aria-hidden="true"
            />
            <span>{webLabel}</span>
          </span>
        )}
      </div>

      {lastResult && (
        <p className="inline-flex items-start gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{lastResult}</span>
        </p>
      )}
    </div>
  );
}
