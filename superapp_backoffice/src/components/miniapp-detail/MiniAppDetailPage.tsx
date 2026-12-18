'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeSecurityFinding } from '@/lib/security-finding';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import PreviewModal from '@/components/ui/PreviewModal';
import SubmissionModal from '@/components/ui/SubmissionModal';
import BuildProgressModal from '@/components/ui/BuildProgressModal';
import ReasonPromptModal from '@/components/ui/ReasonPromptModal';
import StructuredReviewDecisionModal from '@/components/ui/StructuredReviewDecisionModal';
import { IntegrationMethod } from '@/types/miniapp.types';
import { hasVersionHistory, resolveMiniAppTab, type MiniAppTabType } from '@/lib/miniapp-detail-tabs';
import { miniAppPathKey } from '@/lib/miniapp-routes';
import { toAccessLevel } from '@/lib/miniappAccess';
import { useCanonicalMiniAppPath } from '@/hooks/useCanonicalMiniAppPath';
import MiniAppDetailHeader from './MiniAppDetailHeader';
import MiniAppDetailTabs from './MiniAppDetailTabs';
import MiniAppSectionContent from './MiniAppSectionContent';
import { MiniAppNotFound } from './MiniAppNotFound';
import { getAllowedActions } from './miniappActions';
import { useMiniAppDetail } from './hooks/useMiniAppDetail';
import { useMiniAppLifecycle } from './hooks/useMiniAppLifecycle';

export function MiniAppDetailPage() {
  const router = useRouter();
  const routeParams = useParams();
  const searchParams = useSearchParams();
  const { user, role, can, hasRole } = useAuth();

  const id =
    (typeof routeParams?.id === 'string'
      ? routeParams.id
      : Array.isArray(routeParams?.id)
        ? routeParams.id[0]
        : '') || '';
  const isPlatformAdmin = hasRole('SUPER_ADMIN') || hasRole('PLATFORM_ADMIN');

  const [activeTab, setActiveTabState] = useState<MiniAppTabType>(() =>
    resolveMiniAppTab(searchParams?.get('tab')),
  );

  const {
    formData,
    setFormData,
    isLoading,
    isSubmitting,
    setIsSubmitting,
    fetchError,
    fetchApp,
    latestTestVersion,
    showPreview,
    setShowPreview,
    previewUrl,
    modalState,
    setModalState,
    startValidationWatch,
    buildModalState,
    setBuildModalState,
    openSandboxPreview,
  } = useMiniAppDetail(id, can, isPlatformAdmin);

  const versionsAvailable = useMemo(() => hasVersionHistory(formData), [formData]);
  const routeKey = miniAppPathKey(formData) || id;
  useCanonicalMiniAppPath(id, formData);

  const previewRestoredRef = useRef(false);
  const [previewTab, setPreviewTab] = useState<'sandbox' | 'miniapp'>(
    () => (searchParams?.get('previewTab') === 'miniapp' ? 'miniapp' : 'sandbox'),
  );

  const updatePreviewUrl = useCallback(
    (open: boolean, tab?: 'sandbox' | 'miniapp') => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      if (open) {
        params.set('preview', '1');
        if (tab) params.set('previewTab', tab);
      } else {
        params.delete('preview');
        params.delete('previewTab');
      }
      const query = params.toString();
      window.history.replaceState(
        null,
        '',
        `/miniapps/${routeKey}${query ? `?${query}` : ''}`,
      );
    },
    [routeKey],
  );

  // Restore an open preview after a browser refresh (or from a copied URL).
  useEffect(() => {
    if (previewRestoredRef.current || isLoading || !formData.id) return;
    previewRestoredRef.current = true;
    if (searchParams?.get('preview') === '1') {
      const tab =
        searchParams.get('previewTab') === 'miniapp' ? 'miniapp' : 'sandbox';
      setPreviewTab(tab);
      openSandboxPreview();
    }
  }, [isLoading, formData.id, searchParams, openSandboxPreview]);

  // Any preview opened programmatically (for example from a review flow) also
  // gets a URL marker, so refreshing keeps it open.
  useEffect(() => {
    if (!showPreview || !formData.id || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('preview') === '1') return;
    updatePreviewUrl(true, previewTab);
  }, [showPreview, formData.id, previewTab, updatePreviewUrl]);

  const handleOpenScanModal = useCallback(() => {
    const stages = (formData as any).validationStages || {};
    const validationStatus = String(formData.validationStatus || '').toUpperCase();
    const failed = validationStatus === 'FAILED';
    const firstRawFinding = (formData as any).validationReport?.findings?.[0];
    const firstFinding = firstRawFinding
      ? normalizeSecurityFinding(firstRawFinding)
      : null;
    setModalState((prev) => ({
      ...prev,
      isOpen: true,
      status: failed ? 'failed-scan' : 'loading',
      message: failed
        ? firstFinding?.description || firstFinding?.title || 'Security scan failed. Review the failed checks below.'
        : prev.message,
      stages,
      securityChecks: (formData as any).securityChecks || prev.securityChecks,
      integrationMethod: formData.integrationMethod || prev.integrationMethod,
    }));
  }, [formData, setModalState]);

  const handleOpenSandbox = useCallback(() => {
    setPreviewTab('sandbox');
    openSandboxPreview();
    updatePreviewUrl(true, 'sandbox');
  }, [openSandboxPreview, updatePreviewUrl]);

  const handleClosePreview = useCallback(() => {
    setShowPreview(false);
    setPreviewTab('sandbox');
    updatePreviewUrl(false);
  }, [setShowPreview, updatePreviewUrl]);

  const handlePreviewTabChange = useCallback(
    (tab: 'sandbox' | 'miniapp') => {
      setPreviewTab(tab);
      updatePreviewUrl(true, tab);
    },
    [updatePreviewUrl],
  );

  const setActiveTab = useCallback(
    (tab: MiniAppTabType) => {
      const nextTab = tab === 'versions' && !versionsAvailable ? 'basic' : tab;
      if (nextTab === activeTab) return;
      setActiveTabState(nextTab);
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        params.set('tab', nextTab);
        window.history.replaceState(null, '', `/miniapps/${routeKey}?${params.toString()}`);
      }
    },
    [activeTab, routeKey, versionsAvailable],
  );

  useEffect(() => {
    const rawTab = (searchParams?.get('tab') || '').toLowerCase();

    if (rawTab === 'report' || rawTab === 'runs') {
      router.replace(`/miniapps/${routeKey}/security`);
      return;
    }
    if (rawTab === 'activity') {
      router.replace('/audit-logs');
      return;
    }
    if (searchParams?.get('edit') === 'true') {
      const draftId = String(formData.id || routeKey);
      router.replace(`/miniapps/register?draftId=${encodeURIComponent(draftId)}`);
      return;
    }

    const fromUrl = resolveMiniAppTab(rawTab);
    if (fromUrl === 'versions' && !versionsAvailable) {
      if (formData.id) {
        setActiveTabState('basic');
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          if (params.get('tab') === 'versions') {
            params.set('tab', 'basic');
            window.history.replaceState(null, '', `/miniapps/${routeKey}?${params.toString()}`);
          }
        }
      } else if (rawTab === 'versions') {
        setActiveTabState('versions');
      }
      return;
    }

    if (fromUrl !== activeTab) {
      setActiveTabState(fromUrl);
    }
  }, [searchParams, routeKey, router, activeTab, formData, versionsAvailable]);

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const next = resolveMiniAppTab(params.get('tab'));
      setActiveTabState(next === 'versions' && !versionsAvailable ? 'basic' : next);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [versionsAvailable]);

  const {
    lifecycleReasonModal,
    setLifecycleReasonModal,
    structuredReviewModalState,
    setStructuredReviewModalState,
    handleLifecycleAction,
    handleDelete,
    handleDeletePermanently,
  } = useMiniAppLifecycle({
    id,
    formData,
    setFormData,
    fetchApp,
    setIsSubmitting,
    setBuildModalState,
    role,
    onSubmitStarted: startValidationWatch,
  });

  const actions = getAllowedActions(formData, {
    role,
    userId: user?.id,
    can,
    access: toAccessLevel((formData as any).myAccess),
  });

  if (!formData.id && (isLoading || fetchError)) {
    return (
      <MiniAppNotFound
        id={id}
        isLoading={isLoading}
        fetchError={fetchError}
        onRetry={() => fetchApp(false)}
      />
    );
  }

  const openBuildModal = () => {
    if (!isPlatformAdmin) return;
    const hasRunningStage =
      formData.buildStages &&
      Object.values(formData.buildStages).some((stage: any) => stage?.status === 'RUNNING');
    const isBuilding =
      formData.status === 'BUILDING' ||
      formData.buildStatus === 'BUILDING' ||
      formData.buildStatus === 'QUEUED' ||
      formData.buildStatus === 'RUNNING' ||
      Boolean(hasRunningStage);

    setBuildModalState({
      isOpen: true,
      status:
        formData.status === 'BUILD_FAILED' ||
        formData.buildStatus === 'FAILED' ||
        Boolean(formData.buildError && formData.status !== 'TESTING')
          ? 'error'
          : isBuilding
            ? 'building'
            : formData.buildStatus === 'COMPLETED' ||
                formData.buildStatus === 'SUCCESS' ||
                formData.status === 'TESTING'
              ? 'success'
              : 'building',
      stages: formData.buildStages || {},
      releaseVersion:
        formData.activeTestVersion ||
        (formData.integrationConfig as any)?.superAppTestVersion ||
        'v1.0.0',
      errorMessage: formData.buildError,
      appId: formData.appId,
      appName: formData.name,
    });
  };

  return (
    <>
      <div className="w-full min-w-0 pb-12 animate-in fade-in duration-300">
        <nav
          aria-label="Breadcrumb"
          className="mb-3 flex items-center gap-2 px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
        >
          <Link
            href="/miniapps"
            className="transition-colors hover:text-brand-600 dark:hover:text-brand-400"
          >
            MiniApps
          </Link>
          <span aria-hidden="true">/</span>
          <span className="truncate font-semibold text-slate-700 dark:text-slate-300">
            {formData.name || 'MiniApp'}
          </span>
        </nav>

        <MiniAppDetailHeader
          formData={formData}
          actions={actions}
          onLifecycleAction={handleLifecycleAction}
          onDelete={handleDelete}
          onDeletePermanently={() => handleDeletePermanently()}
          onOpenSandbox={handleOpenSandbox}
          onOpenBuildModal={isPlatformAdmin ? openBuildModal : undefined}
          onOpenScanModal={handleOpenScanModal}
          showBuildActivity={isPlatformAdmin}
          isSubmitting={isSubmitting}
        />

        <MiniAppDetailTabs
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          showVersions={versionsAvailable}
        />

        <div key={activeTab} className="tab-panel-enter">
          <MiniAppSectionContent
            activeTab={activeTab}
            id={routeKey}
            formData={formData}
            canPublish={can('miniapp:approve')}
            canEdit={Boolean(actions.editContact || actions.edit)}
            onRefreshApp={() => fetchApp(false, true)}
            canStartNewVersion={Boolean(actions.edit && actions.isLive && !formData.pendingRevision)}
            onStartNewVersion={() => {
              const draftId = String(formData.id || routeKey);
              router.push(`/miniapps/register?draftId=${encodeURIComponent(draftId)}`);
            }}
          />
        </div>

        <PreviewModal
          isOpen={showPreview}
          onClose={handleClosePreview}
          initialTab={previewTab}
          onTabChange={handlePreviewTabChange}
          url={previewUrl}
          title={formData.name}
          version={
            formData.activeTestVersion ||
            latestTestVersion ||
            (formData as any).integrationConfig?.superAppTestVersion ||
            (formData.integrationConfigFlutter as any)?.packageVersion ||
            formData.integrationConfigFlutter?.versionConstraint ||
            (formData as any).version ||
            'v1.0.0'
          }
          apkUrl={`/api/download-apk?type=test&version=${encodeURIComponent(
            formData.activeTestVersion || latestTestVersion || (formData as any).integrationConfig?.superAppTestVersion || 'v0.0.1',
          )}`}
          appId={formData.appId || formData.id || (formData as any)._id}
          status={formData.status}
          canDownloadApk={actions.downloadTestApk}
          buildCompletedAt={
            (formData as any).validationReport?.completedAt ||
            (formData as any).validationStages?.RELEASE_ASSEMBLY?.completedAt ||
            (formData as any).validationStages?.BUILD?.completedAt ||
            (formData as any).updatedAt
          }
          isFlutter={formData.integrationMethod === IntegrationMethod.FLUTTER_PACKAGE}
          packageName={
            formData.integrationConfigFlutter?.packageName ||
            (formData as any).integrationConfig?.packageName ||
            (formData as any).packageName ||
            formData.name
          }
          integrationMethod={formData.integrationMethod}
        />
      </div>

      <SubmissionModal
        state={modalState}
        mode="manage"
        securityChecks={formData.securityChecks}
        integrationMethod={formData.integrationMethod}
        onClose={() => setModalState((prev) => ({ ...prev, isOpen: false }))}
        onFixLater={() => {
          setModalState((prev) => ({ ...prev, isOpen: false }));
        }}
        onRunInBackground={() => {
          setModalState((prev) => ({ ...prev, isOpen: false }));
        }}
        onSuccessContinue={() => {
          setModalState((prev) => ({ ...prev, isOpen: false }));
          fetchApp();
        }}
        onOpenSecurityReport={() => {
          setModalState((prev) => ({ ...prev, isOpen: false }));
          router.push(`/miniapps/${routeKey}/security`);
        }}
      />

      {lifecycleReasonModal?.isOpen && (
        <ReasonPromptModal
          isOpen={lifecycleReasonModal.isOpen}
          title={lifecycleReasonModal.title}
          description={lifecycleReasonModal.description}
          placeholder={lifecycleReasonModal.placeholder}
          confirmText={lifecycleReasonModal.confirmText}
          confirmVariant={lifecycleReasonModal.confirmVariant}
          quickSuggestions={lifecycleReasonModal.quickSuggestions}
          required={lifecycleReasonModal.required ?? true}
          checkboxLabel={lifecycleReasonModal.checkboxLabel}
          checkboxHint={lifecycleReasonModal.checkboxHint}
          audienceNote={lifecycleReasonModal.audienceNote}
          matchValue={lifecycleReasonModal.matchValue}
          inputLabel={lifecycleReasonModal.inputLabel}
          isLoading={isSubmitting}
          onClose={() => setLifecycleReasonModal(null)}
          onConfirm={(reason, checked) => {
            const action = lifecycleReasonModal.action;
            setLifecycleReasonModal(null);
            if (action === 'delete-permanently') {
              handleDeletePermanently(reason);
              return;
            }
            handleLifecycleAction(
              action,
              reason,
              action === 'suspend' && checked ? { requestArchive: true } : undefined,
            );
          }}
        />
      )}

      {structuredReviewModalState?.isOpen && (
        <StructuredReviewDecisionModal
          isOpen={structuredReviewModalState.isOpen}
          mode={structuredReviewModalState.mode}
          appName={formData.name || formData.appId || 'MiniApp'}
          appId={formData.appId || formData.id || id}
          isLoading={isSubmitting}
          onClose={() => setStructuredReviewModalState(null)}
          onSubmit={async (decisionPayload) => {
            const mode = structuredReviewModalState.mode;
            setStructuredReviewModalState(null);
            await handleLifecycleAction(mode, decisionPayload as any);
          }}
        />
      )}

      {isPlatformAdmin && (
        <BuildProgressModal
          state={buildModalState}
          onClose={() => {
            setBuildModalState((prev) => ({ ...prev, isOpen: false }));
            fetchApp();
          }}
          onRunInBackground={() => {
            setBuildModalState((prev) => ({ ...prev, isOpen: false }));
          }}
          onRetry={() => {
            setBuildModalState((prev) => ({ ...prev, isOpen: false }));
            handleLifecycleAction('start-testing');
          }}
          onOpenSandbox={handleOpenSandbox}
        />
      )}
    </>
  );
}

export default MiniAppDetailPage;
