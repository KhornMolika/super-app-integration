'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/inputs';
import { EditChip, EditNotice, EditPageShell, EditSummaryRail } from '@/components/miniapp-edit/EditPageShell';
import { configSaveLabel, editPolicy } from '@/lib/miniapp-edit-policy';
import IntegrationForm from '@/components/forms/IntegrationForm';
import CapabilitiesForm from '@/components/forms/CapabilitiesForm';
import { TargetAudienceSelector } from '@/components/forms/TargetAudienceSelector';
import SubmissionModal from '@/components/ui/SubmissionModal';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { MiniAppNotFound, RevisionSubmissionModal, useMiniAppDetail } from '@/components/miniapp-detail';
import { getAllowedActions } from '@/components/miniapp-detail/miniappActions';
import { toAccessLevel } from '@/lib/miniappAccess';
import { environmentChanges, type IntegrationMethodKey } from '@/lib/miniapp-field-registry';

const METHOD_LABEL: Record<string, string> = {
  WEBVIEW: 'WebView',
  FLUTTER_PACKAGE: 'Flutter Package',
  NATIVE_SDK: 'Native SDK',
  DEEP_LINK: 'Deep Link',
};

function UpdateEnvironmentContent() {
  const params = useParams();
  const router = useRouter();
  const confirm = useConfirm();
  const { user, role, can } = useAuth();
  const id = (typeof params?.id === 'string' ? params.id : Array.isArray(params?.id) ? params.id[0] : '') || '';

  const {
    formData,
    setFormData,
    isLoading,
    isSubmitting,
    fetchError,
    fetchApp,
    allErrors,
    isEditable,
    isEditingUnlocked,
    setIsEditingUnlocked,
    hasRemoteChanges,
    customPermission,
    setCustomPermission,
    modalState,
    setModalState,
    revisionModalOpen,
    setRevisionModalOpen,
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
    executeSave,
  } = useMiniAppDetail(id, can);

  // What is live (or saved) when the page opened, to show the changes against.
  // Taken once per app (state set during render when the loaded app changes).
  const [baseline, setBaseline] = useState<{ id: string; data: any } | null>(null);
  if (formData?.id && baseline?.id !== formData.id) {
    setBaseline({ id: formData.id, data: JSON.parse(JSON.stringify(formData)) });
  }

  const actions = formData?.id
    ? getAllowedActions(formData, { role, userId: user?.id, can, access: toAccessLevel((formData as any).myAccess) })
    : null;
  // What saving does at this stage (draft, in review, testing, live...)
  const policy = editPolicy(formData);
  const canEdit = Boolean(actions?.edit) && policy.config !== 'blocked' && policy.config !== 'wait';

  // This page is the editor: keep the form unlocked while the app allows it
  // (a saved draft locks it again in the shared hook)
  useEffect(() => {
    if (canEdit && !isEditingUnlocked) setIsEditingUnlocked(true);
  }, [canEdit, isEditingUnlocked, setIsEditingUnlocked]);

  const changes = useMemo(() => environmentChanges(baseline?.data, formData), [baseline, formData]);
  const method = String(formData?.integrationMethod || '').toUpperCase() as IntegrationMethodKey;

  // Leaving with unsaved changes asks first
  const dirty = changes.length > 0 && !isSubmitting;
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // Someone else changed this app while it was open here
  const reloadFromServer = async () => {
    if (dirty) {
      const ok = await confirm({
        title: 'Load the latest version?',
        message: `Your ${changes.length} unsaved change${changes.length === 1 ? '' : 's'} will be replaced by what is saved now.`,
        confirmText: 'Load latest',
        cancelText: 'Keep my changes',
        confirmVariant: 'warning',
      });
      if (!ok) return;
    }
    setBaseline(null);
    await fetchApp(false, true);
  };

  const leave = async () => {
    if (dirty) {
      const ok = await confirm({
        title: 'Discard changes?',
        message: `You have ${changes.length} unsaved change${changes.length === 1 ? '' : 's'}. They will be lost.`,
        confirmText: 'Discard',
        cancelText: 'Keep editing',
        confirmVariant: 'warning',
      });
      if (!ok) return;
    }
    router.push(`/miniapps/${id}`);
  };

  if (!formData.id && (isLoading || fetchError)) {
    return <MiniAppNotFound id={id} isLoading={isLoading} fetchError={fetchError} onRetry={() => fetchApp(false)} />;
  }

  const isNewVersion = policy.config === 'new-version';
  const title = isNewVersion ? 'Update environment' : 'Edit configuration';
  const noChanges = changes.length === 0;
  const badgeTone = policy.config === 'draft' ? 'neutral' : policy.config === 'blocked' || policy.config === 'wait' ? 'muted' : 'warn';

  return (
    <>
      <EditPageShell
        appId={id}
        appName={formData.name || id}
        title={title}
        chips={
          <>
            <EditChip>{METHOD_LABEL[method] || method}</EditChip>
            <EditChip tone={badgeTone}>{policy.configBadge}</EditChip>
          </>
        }
        description={
          <p>
            What runs on phones: how the app is reached, the capabilities it may use and who can open it. To change only
            the name, description, logo or contacts, use{' '}
            <Link href={`/miniapps/${id}/edit`} className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">
              Edit info
            </Link>
            .
          </p>
        }
        steps={policy.configSteps}
        notices={
          <>
            {!canEdit && (
              <EditNotice>
                {policy.configBlockedReason || 'You can view this mini app but not change it.'}
              </EditNotice>
            )}
            {hasRemoteChanges && (
              <EditNotice
                tone="info"
                action={
                  <Button variant="secondary" size="sm" onClick={reloadFromServer}>
                    Load latest
                  </Button>
                }
              >
                This mini app was changed somewhere else since you opened it.
              </EditNotice>
            )}
          </>
        }
        rail={
          <EditSummaryRail
            meta={
              policy.liveVersion ? (
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">live {policy.liveVersion}</span>
              ) : undefined
            }
            changes={changes}
            note={policy.configNote}
            primary={
              canEdit
                ? {
                    label: configSaveLabel(policy),
                    onClick: () => handleSave({ preventDefault() {} } as any, false),
                    // A draft can be submitted as it is; elsewhere there must be a change
                    disabled: policy.config !== 'draft' && noChanges,
                  }
                : undefined
            }
            secondary={
              canEdit && policy.config === 'draft'
                ? { label: 'Save as draft', onClick: () => handleSave({ preventDefault() {} } as any, true) }
                : undefined
            }
            onCancel={leave}
            busy={isSubmitting}
            busyLabel="Submitting…"
          />
        }
      >
        <Card>
          <CardHeader title="Runtime" />
          <IntegrationForm
            formData={formData}
            handleChange={handleChange}
            allErrors={allErrors}
            handleWebViewChange={handleWebViewChange}
            handleFlutterChange={handleFlutterChange}
            onUpdateFlutterConfig={handleUpdateFlutterConfig}
            handleNativeSdkChange={handleNativeSdkChange}
            onUpdateNativeSdkConfig={handleUpdateNativeSdkConfig}
            handleDeepLinkChange={handleDeepLinkChange}
            onDomainVerified={handleDomainVerified}
            isEditable={isEditable && canEdit}
          />
        </Card>

        <Card>
          <CardHeader title="Capabilities" />
          <CapabilitiesForm
            formData={formData}
            setFormData={setFormData}
            handleChange={handleChange}
            allErrors={allErrors}
            togglePermission={togglePermission}
            handlePermissionFieldChange={handlePermissionFieldChange}
            customPermission={customPermission}
            setCustomPermission={setCustomPermission}
            isEditable={isEditable && canEdit}
          />
        </Card>

        <Card>
          <CardHeader title="Audience" />
          <TargetAudienceSelector
            value={formData.targetAudience}
            onChange={(next) => handleChange({ target: { name: 'targetAudience', value: next } } as any)}
            disabled={!(isEditable && canEdit)}
            error={allErrors.targetAudience}
          />
        </Card>
      </EditPageShell>

      <RevisionSubmissionModal
        isOpen={revisionModalOpen}
        onClose={() => setRevisionModalOpen(false)}
        onSubmit={async (changelog, justification) => {
          setRevisionModalOpen(false);
          await executeSave(false, changelog, justification);
        }}
        isSubmitting={isSubmitting}
      />

      <SubmissionModal
        state={modalState}
        mode="manage"
        securityChecks={formData.securityChecks}
        integrationMethod={formData.integrationMethod}
        onClose={() => setModalState((prev) => ({ ...prev, isOpen: false }))}
        onFixLater={() => setModalState((prev) => ({ ...prev, isOpen: false }))}
        onRunInBackground={() => {
          setModalState((prev) => ({ ...prev, isOpen: false }));
          router.push(`/miniapps/${id}`);
        }}
        onSuccessContinue={() => {
          setModalState((prev) => ({ ...prev, isOpen: false }));
          router.push(`/miniapps/${id}`);
        }}
      />
    </>
  );
}

export default function UpdateEnvironmentPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600" aria-label="Loading" />
        </div>
      }
    >
      <UpdateEnvironmentContent />
    </Suspense>
  );
}
