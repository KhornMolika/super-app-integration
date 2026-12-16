'use client';

import React, { useCallback, useEffect, useState, Suspense } from 'react';
import { useParams } from 'next/navigation';
import { History } from 'lucide-react';
import { miniappsApi } from '@/api';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { BackButton } from '@/components/ui/BackButton';
import VersionDetailView from '@/components/miniapp-detail/VersionDetailView';

function MiniAppVersionDetailContent() {
  const params = useParams();
  const id = String(params?.id || '');
  const version = decodeURIComponent(String(params?.version || ''));
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDetail = useCallback(async () => {
    if (!id || !version) return;
    try {
      setError(null);
      const data = await miniappsApi.getVersionDetail(id, version);
      setDetail(data);
    } catch (err: any) {
      setError(err?.message || 'Could not load this version.');
    } finally {
      setLoading(false);
    }
  }, [id, version]);

  useEffect(() => {
    void fetchDetail();
  }, [fetchDetail]);

  if (loading) {
    return (
      <LoadingScreen
        title="Loading version details"
        subtitle="Retrieving the read-only version snapshot, capabilities and security summary..."
      />
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto my-12 max-w-2xl space-y-4 rounded-2xl border border-rose-200 bg-rose-50/50 p-8 text-center dark:border-rose-900/50 dark:bg-rose-950/20">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-300">
          <History className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-rose-900 dark:text-rose-200">
          Version Details Unavailable
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {error || `Version ${version} could not be found.`}
        </p>
        <div className="flex justify-center">
          <BackButton
            href={`/miniapps/${id}?tab=versions`}
            ariaLabel="Back to Version History"
          />
        </div>
      </div>
    );
  }

  return <VersionDetailView detail={detail} miniAppId={id} />;
}

export default function MiniAppVersionDetailPage() {
  return (
    <Suspense
      fallback={
        <LoadingScreen
          title="Loading version details"
          subtitle="Preparing the version snapshot..."
        />
      }
    >
      <MiniAppVersionDetailContent />
    </Suspense>
  );
}
