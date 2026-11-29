'use client';

import React, { Suspense, useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import PreviewModal from '@/components/ui/PreviewModal';
import SubmissionModal from '@/components/ui/SubmissionModal';
import BuildProgressModal from '@/components/ui/BuildProgressModal';
import ReasonPromptModal from '@/components/ui/ReasonPromptModal';
import StructuredReviewDecisionModal from '@/components/ui/StructuredReviewDecisionModal';
import { RevisionReviewModal } from '@/components/review/RevisionReviewModal';
import { IntegrationMethod } from '@/types/miniapp.types';

import {
  MiniAppTabType,
  MiniAppDetailHeader,
  MiniAppLifecycleBanners,
  ChangesRequestedBanner,
  MiniAppSectionContent,
  MiniAppDetailBottomBar,
  MiniAppNotFound,
  RevisionSubmissionModal,
  useMiniAppDetail,
  useMiniAppLifecycle,
} from '@/components/miniapp-detail';
import { getAllowedActions } from '@/components/miniapp-detail/miniappActions';
import { toAccessLevel } from '@/lib/miniappAccess';

const TAB_TITLES: Record<MiniAppTabType, string> = {
  overview: 'General Information',
  legal: 'Legal & Compliance',
  team: 'Team & Collaborators',
  integration: 'Technical Integration',
  permissions: 'Capabilities',
  versions: 'Versions & Releases',
  activity: 'Activity & Audit',
};

function ManageMiniAppContent() {
  const router = useRouter();
  const routeParams = useParams();
  const searchParams = useSearchParams();
  const { user, role, can } = useAuth();

  const id =
    (typeof routeParams?.id === 'string'
      ? routeParams.id
      : Array.isArray(routeParams?.id)
      ? routeParams.id[0]
      : '') || '';

  const validTabs: MiniAppTabType[] = useMemo(
    () => [
      'overview',
      'legal',
      'team',
      'integration',
      'permissions',
      'versions',
      'activity',
    ],
    []
  );

  const getValidTab = useCallback((tabStr: string | null | undefined): MiniAppTabType => {
    return tabStr && validTabs.includes(tabStr as MiniAppTabType)
      ? (tabStr as MiniAppTabType)
      : 'overview';
  }, [validTabs]);

  // Local state for instantaneous 0ms tab transitions
  const [activeTab, setActiveTabState] = useState<MiniAppTabType>(() => {
    const rawTab = searchParams?.get('tab');
    if (rawTab === 'report' || rawTab === 'runs') {
      return 'overview';
    }
    return getValidTab(rawTab);
  });

  useEffect(() => {
    const rawTab = searchParams?.get('tab');
    if (rawTab === 'report' || rawTab === 'runs') {
      router.replace(`/miniapps/${id}/security`);
      return;
    }
    const fromUrl = getValidTab(rawTab);
    if (fromUrl !== activeTab) {
      setActiveTabState(fromUrl);
    }
  }, [searchParams, id, router, getValidTab, activeTab]);

  useEffect(() => {
    const handlePopState = () => {
      const urlParams = new URLSearchParams(window.location.search);
      setActiveTabState(getValidTab(urlParams.get('tab')));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [getValidTab]);

  const setActiveTab = (tab: MiniAppTabType) => {
    if (tab === activeTab) return;
    setActiveTabState(tab);
    if (typeof window !== 'undefined') {
      const currentParams = new URLSearchParams(window.location.search);
      currentParams.set('tab', tab);
      const newUrl = `/miniapps/${id}?${currentParams.toString()}`;
      window.history.replaceState(null, '', newUrl);
    }
  };

  const {
    formData,
    setFormData,
    isLoading,
    isSubmitting,
    setIsSubmitting,
    fetchError,
    fetchApp,
    allErrors,
    isEditable,
    isEditingUnlocked,
    setIsEditingUnlocked,
    latestTestVersion,
    showPreview,
    setShowPreview,
    previewUrl,
    customPermission,
    setCustomPermission,
    modalState,
    setModalState,
    buildModalState,
    setBuildModalState,
    revisionModalOpen,
    setRevisionModalOpen,
    isReviewDiffOpen,
    setIsReviewDiffOpen,
    handleChange,
    handleWebViewChange,
    handleFlutterChange,
    handleUpdateFlutterConfig,
    handleDeepLinkChange,
    handleNativeSdkChange,
    handleUpdateNativeSdkConfig,
    togglePermission,
    handleDomainVerified,
    handlePermissionFieldChange,
    handleSave,
    handleCancelEdit,
    executeSave,
    openSandboxPreview,
  } = useMiniAppDetail(id, can);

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
    setActiveTab,
    role,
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

  return (
    <>
      <div className="w-full min-w-0 animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out pb-12">
        {/* Breadcrumb Context */}
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 px-1">
          <Link href="/miniapps" className="hover:text-brand-600 dark:hover:text-brand-400 transition-colors">
            MiniApps
          </Link>
          <span>/</span>
          <span className="text-slate-700 dark:text-slate-300 font-semibold truncate max-w-xs">
            {formData.name || 'Manage MiniApp'}
          </span>
          <span>/</span>
          <span className="text-brand-600 dark:text-brand-400 font-bold capitalize">
            {TAB_TITLES[activeTab] || 'General Information'}
          </span>
        </div>

        {/* Top Header Card */}
        <MiniAppDetailHeader
          formData={formData}
          role={role}
          can={can}
          latestTestVersion={latestTestVersion}
          isEditingUnlocked={isEditingUnlocked}
          onToggleEditing={() => {
            if (isEditingUnlocked) {
              handleCancelEdit();
            } else {
              setIsEditingUnlocked(true);
              const el = document.querySelector('form') || document.querySelector('input');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }}
          onOpenSandbox={openSandboxPreview}
          actions={actions}
          onLifecycleAction={handleLifecycleAction}
          onDelete={handleDelete}
          onDeletePermanently={() => handleDeletePermanently()}
          isSubmitting={isSubmitting}
        />

        {/* Structured Remediation Banner for Changes Requested, Rejected, or Under Review Verification */}
        {(formData.status === 'CHANGES_REQUESTED' ||
          formData.status === 'REJECTED' ||
          ((formData.status === 'IN_REVIEW' || formData.status === 'SUBMITTED' || formData.status === 'APPROVED') &&
            Boolean((formData as any).structuredFeedback?.checklist?.length))) && (
          <ChangesRequestedBanner
            miniAppId={id}
            status={formData.status}
            structuredFeedback={(formData as any).structuredFeedback}
            legacyReason={(formData as any).rejectionReason || (formData as any).changesRequestedReason}
            isOwnerOrMaintainer={actions.isOwner || actions.submit}
            isSubmitting={isSubmitting}
            compact={true}
            onResubmit={async (resolutions) => {
              await handleLifecycleAction('submit', undefined, { checklistResolutions: resolutions });
            }}
          />
        )}

        {/* Lifecycle Status Banners */}
        <MiniAppLifecycleBanners
          status={formData.status || 'DRAFT'}
          can={can}
          role={role}
          testVersion={formData.activeTestVersion || latestTestVersion || (formData as any).integrationConfig?.superAppTestVersion || 'v0.0.1'}
          isSubmitting={isSubmitting}
          actions={actions}
          suspension={formData.suspension}
          archiveRequest={formData.archiveRequest}
          onLifecycleAction={handleLifecycleAction}
          onOpenReviewDiff={() => router.push(`/miniapps/${id}/review`)}
          pendingRevision={formData.pendingRevision}
          buildStages={formData.buildStages}
          buildStatus={formData.buildStatus}
          buildError={formData.buildError}
          currentReleaseVersion={formData.currentReleaseVersion || ((formData as any).versionHistory?.find((v: any) => v.type === 'PRODUCTION' && v.status === 'ACTIVE')?.version)}
          draftVersion={
            formData.pendingRevision?.version ||
            formData.pendingRevision?.integrationConfig?.packageVersion ||
            (typeof formData.pendingRevision?.integrationConfig?.versionConstraint === 'string'
              ? formData.pendingRevision.integrationConfig.versionConstraint.replace(/^[\^~>=<]+/, '').trim()
              : undefined) ||
            (formData as any).draftVersion ||
            ((formData as any).versionHistory?.find((v: any) => v.type === 'DRAFT')?.version) ||
            formData.version
          }
          hasActiveProduction={Boolean(actions.isLive && ((formData as any).versionHistory?.some((v: any) => v.type === 'PRODUCTION' && (v.status === 'ACTIVE' || v.status === 'PREVIOUS')) || formData.currentReleaseVersion))}
          integrationMethod={formData.integrationMethod}
          onOpenBuildModal={() => {
            const hasRunningStage =
              formData.buildStages &&
              Object.values(formData.buildStages).some((s: any) => s?.status === 'RUNNING');
            const isBuilding =
              formData.status === 'BUILDING' ||
              formData.buildStatus === 'BUILDING' ||
              formData.buildStatus === 'QUEUED' ||
              formData.buildStatus === 'RUNNING' ||
              Boolean(hasRunningStage);
            setBuildModalState({
              isOpen: true,
              status: (formData.status === 'BUILD_FAILED' || formData.buildStatus === 'FAILED' || Boolean(formData.buildError && formData.status !== 'TESTING'))
                ? 'error'
                : isBuilding
                ? 'building'
                : (formData.buildStatus === 'COMPLETED' || formData.buildStatus === 'SUCCESS' || formData.status === 'TESTING')
                ? 'success'
                : 'building',
              stages: formData.buildStages || {},
              releaseVersion: formData.activeTestVersion || (formData.integrationConfig as any)?.superAppTestVersion || 'v1.0.0',
              errorMessage: formData.buildError,
              appId: formData.appId,
              appName: formData.name,
            });
          }}
        />

        {/* Section Contents Router with Smooth Enter Animation */}
        <div key={activeTab} className="tab-panel-enter">
        <MiniAppSectionContent
          activeTab={activeTab}
          id={id}
          formData={formData}
          setFormData={setFormData}
          handleChange={handleChange}
          allErrors={allErrors}
          isEditable={isEditable}
          canEdit={actions.edit}
          canPublish={can('miniapp:approve')}
          onStartEdit={() => setIsEditingUnlocked(true)}
          canStartNewVersion={Boolean(actions.edit && actions.isLive && !formData.pendingRevision)}
          onStartNewVersion={() => {
            setIsEditingUnlocked(true);
            setActiveTab('integration');
          }}
          handleWebViewChange={handleWebViewChange}
          handleFlutterChange={handleFlutterChange}
          onUpdateFlutterConfig={handleUpdateFlutterConfig}
          handleNativeSdkChange={handleNativeSdkChange}
          onUpdateNativeSdkConfig={handleUpdateNativeSdkConfig}
          handleDeepLinkChange={handleDeepLinkChange}
          onDomainVerified={handleDomainVerified}
          togglePermission={togglePermission}
          handlePermissionFieldChange={handlePermissionFieldChange}
          customPermission={customPermission}
          setCustomPermission={setCustomPermission}
          onRefreshApp={() => fetchApp(false, true)}
        />
        </div>

        {/* Save Changes Floating Bottom Bar */}
        <MiniAppDetailBottomBar
          isEditingUnlocked={isEditingUnlocked}
          canEdit={actions.edit}
          activeTab={activeTab}
          isSubmitting={isSubmitting}
          onCancelEdit={handleCancelEdit}
          onSaveDraft={(e) => handleSave(e, true)}
          onSaveAndSubmit={(e) => handleSave(e, false)}
        />

        {/* Sandbox Preview Modal */}
        <PreviewModal
          isOpen={showPreview}
          onClose={() => setShowPreview(false)}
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
          apkUrl={`/api/download-apk?type=test&version=${encodeURIComponent(formData.activeTestVersion || latestTestVersion || (formData as any).integrationConfig?.superAppTestVersion || 'v0.0.1')}`}
          appId={formData.appId || formData.id || (formData as any)._id}
          status={formData.status}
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

      {/* Revision Submission Modal for Active MiniApps */}
      <RevisionSubmissionModal
        isOpen={revisionModalOpen}
        onClose={() => setRevisionModalOpen(false)}
        onSubmit={async (changelog, justification) => {
          setRevisionModalOpen(false);
          await executeSave(false, changelog, justification);
        }}
        isSubmitting={isSubmitting}
      />

      {/* Revision Review Diff Modal */}
      {isReviewDiffOpen && (
        <RevisionReviewModal
          isOpen={isReviewDiffOpen}
          onClose={() => setIsReviewDiffOpen(false)}
          miniAppId={id as string}
          miniAppName={formData.name}
          scanFailed={actions.scanFailed}
          onSuccess={() => {
            setIsReviewDiffOpen(false);
            fetchApp();
          }}
        />
      )}

      {/* Submission & Validation Results Modal */}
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
      />

      {/* Reason Prompt Dialog for Rejections, Changes, and Discards */}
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

      {/* Structured Review Decision Modal (Request Changes / Reject) */}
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

      {/* Fastlane & Jenkins Test Build Progress Modal */}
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
        onOpenSandbox={openSandboxPreview}
      />
    </>
  );
}

export default function ManageMiniAppPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600"></div>
        </div>
      }
    >
      <ManageMiniAppContent />
    </Suspense>
  );
}
