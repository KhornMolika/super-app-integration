'use client';

import React, { useCallback, useEffect, useState, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { miniappsApi } from '@/api';
import { toast } from '@/components/ui/Toast';
import ChangesRequestedBanner from '@/components/miniapp-detail/ChangesRequestedBanner';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { versionStageOf } from '@/components/miniapp-detail/MiniAppStatusBadges';
import {
  ArrowLeft,
  AlertTriangle,
  ShieldAlert,
  PencilLine,
} from 'lucide-react';
import { forMiniApp, useLiveRefresh } from '@/lib/realtime';
import { miniAppPathKey } from '@/lib/miniapp-routes';
import { useCanonicalMiniAppPath } from '@/hooks/useCanonicalMiniAppPath';

function MiniAppRemediationPageContent() {
  const params = useParams();
  const id = params?.id as string;

  const [miniApp, setMiniApp] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchApp = useCallback(async (quiet?: boolean) => {
    if (!id) return;
    try {
      if (quiet !== true) setLoading(true);
      setError(null);
      const data = await miniappsApi.getById(id);
      setMiniApp(data);
    } catch (err: any) {
      console.error('Failed to load MiniApp for remediation:', err);
      setError(err?.message || 'MiniApp not found');
    } finally {
      setLoading(false);
    }
  }, [id]);
  useLiveRefresh(forMiniApp([id]), () => fetchApp(true));

  useEffect(() => {
    fetchApp();
  }, [fetchApp]);
  useCanonicalMiniAppPath(id, miniApp);
  const routeKey = miniAppPathKey(miniApp) || id;

  if (loading) {
    return (
      <LoadingScreen
        title="Loading Remediation Checklist..."
        subtitle="Fetching reviewer feedback and action items"
      />
    );
  }

  if (error || !miniApp) {
    return (
      <div className="max-w-2xl mx-auto my-12 p-8 rounded-2xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-rose-900 dark:text-rose-200">
          Remediation Record Unavailable
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {error || 'Unable to retrieve MiniApp change request details.'}
        </p>
        <Link
          href={`/miniapps/${routeKey}`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 transition-colors shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to MiniApp Overview</span>
        </Link>
      </div>
    );
  }

  const stage = versionStageOf(miniApp);
  const isDraftStage = stage === 'DRAFT';
  const needsRevert = stage === 'CHANGES_REQUESTED';

  const handleRevertToDraft = async () => {
    try {
      setIsSubmitting(true);
      await miniappsApi.triggerAction(routeKey, 'revert-to-draft');
      toast.success(
        'Version returned to Draft. Edit the app, then submit it for review again.',
        'Reverted to Draft',
      );
      await fetchApp(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to revert version to Draft.', 'Revert Failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full min-w-0 pb-16 animate-in fade-in duration-300 space-y-6">
      {/* Top Breadcrumb & Return Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Link href="/miniapps" className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors">
            MiniApps
          </Link>
          <span>/</span>
          <Link href={`/miniapps/${routeKey}`} className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors truncate max-w-[150px]">
            {miniApp.name || miniApp.appId}
          </Link>
          <span>/</span>
          <span className="text-brand-600 dark:text-brand-400 font-bold">
            Remediation & Review Feedback
          </span>
        </div>

        <Link
          href={`/miniapps/${routeKey}`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-sm self-start sm:self-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to MiniApp Management</span>
        </Link>
      </div>

      {/* MiniApp Profile Header Card */}
      <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <AppLogoAvatar
            logo={miniApp.logo || miniApp.iconUrl}
            name={miniApp.name || miniApp.appId}
            size="lg"
            className="w-14 h-14 rounded-2xl"
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                {miniApp.name || miniApp.appId}
              </h1>
              {miniApp.currentReleaseVersion && (
                <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold border border-slate-200 dark:border-slate-700">
                  v{miniApp.currentReleaseVersion}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span className="font-mono">{miniApp.appId}</span>
              <span>•</span>
              <span className="capitalize">{miniApp.status?.replace('_', ' ').toLowerCase()}</span>
              {miniApp.organization?.name && (
                <>
                  <span>•</span>
                  <span>{miniApp.organization.name}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>Remediation Workspace</span>
          </span>
          {isDraftStage && (
            <Link
              href={`/miniapps/register?draftId=${encodeURIComponent(String(miniApp.id || routeKey))}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
            >
              <PencilLine className="w-3.5 h-3.5" />
              <span>Edit app</span>
            </Link>
          )}
        </div>
      </div>

      {/* Full Remediation Checklist Banner Component in Standalone Mode */}
      <ChangesRequestedBanner
        status={isDraftStage ? 'CHANGES_REQUESTED' : miniApp.status}
        structuredFeedback={miniApp.structuredFeedback}
        legacyReason={miniApp.rejectionReason || miniApp.changesRequestedReason}
        isSubmitting={isSubmitting}
        requireRevert={needsRevert}
        onRevertToDraft={handleRevertToDraft}
      />
    </div>
  );
}

export default function MiniAppRemediationPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
        </div>
      }
    >
      <MiniAppRemediationPageContent />
    </Suspense>
  );
}
