'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Card, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/inputs';
import IntegrationForm from '@/components/forms/IntegrationForm';
import CapabilitiesForm from '@/components/forms/CapabilitiesForm';
import { TargetAudienceSelector } from '@/components/forms/TargetAudienceSelector';
import SubmissionModal from '@/components/ui/SubmissionModal';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { MiniAppNotFound, RevisionSubmissionModal, useMiniAppDetail } from '@/components/miniapp-detail';
import { getAllowedActions, getMiniAppPhase } from '@/components/miniapp-detail/miniappActions';
import { toAccessLevel } from '@/lib/miniappAccess';
import { COMPILED_METHODS, environmentChanges, type IntegrationMethodKey } from '@/lib/miniapp-field-registry';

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
  const phase = formData?.id ? getMiniAppPhase(formData) : null;
  const blocked = phase === 'archived' || phase === 'suspended';
  const canEdit = Boolean(actions?.edit) && !blocked;

  // This page is the editor: keep the form unlocked while the app allows it
  // (a saved draft locks it again in the shared hook)
  useEffect(() => {
    if (canEdit && !isEditingUnlocked) setIsEditingUnlocked(true);
  }, [canEdit, isEditingUnlocked, setIsEditingUnlocked]);

  const changes = useMemo(() => environmentChanges(baseline?.data, formData), [baseline, formData]);
  const isLive = Boolean(actions?.isLive);
  const method = String(formData?.integrationMethod || '').toUpperCase() as IntegrationMethodKey;
  const compiled = COMPILED_METHODS.includes(method);
  const steps = [
    'Your changes',
    'Security scan',
    'Super Admin review',
    ...(compiled ? ['Test build on devices'] : []),
    isLive ? 'Publish' : 'Go live',
  ];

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

  const pendingVersion = formData.pendingRevision?.version;
  const liveVersion = formData.currentReleaseVersion;
  const outcome = isLive
    ? pendingVersion
      ? `Updates version ${pendingVersion} in review`
      : 'Creates a new version'
    : 'Goes through the security scan';
  const after = isLive
    ? compiled
      ? `After review, a test build (APK) is made for testing on devices. Once published, the next official release APK includes it. ${liveVersion ? `Version ${liveVersion} keeps serving until then, and Super Admins can roll back to it.` : ''}`
      : `No new APK. After review and publish, phones get the change the next time they open the app. ${liveVersion ? `Version ${liveVersion} keeps serving until then, and Super Admins can roll back to it.` : ''}`
    : compiled
      ? 'After the scan and a Super Admin review, a test build is made for testing on devices before the app goes live.'
      : 'After the scan and a Super Admin review, the app can be tested and then go live.';
  const stillScanning = phase === 'review' && !isLive;

  return (
    <div className="w-full min-w-0 pb-12 animate-in fade-in duration-500">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 px-1">
        <Link href="/miniapps" className="hover:text-brand-600 dark:hover:text-brand-400">MiniApps</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/miniapps/${id}`} className="hover:text-brand-600 dark:hover:text-brand-400 truncate max-w-xs">{formData.name}</Link>
        <span aria-hidden="true">/</span>
        <span className="text-slate-900 dark:text-white font-semibold">{isLive ? 'Update environment' : 'Edit configuration'}</span>
      </nav>

      <div className="mb-5 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isLive ? 'Update environment' : 'Edit configuration'}
          </h1>
          <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2.5 py-0.5 text-xs font-semibold">
            {METHOD_LABEL[method] || method}
          </span>
          <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 px-2.5 py-0.5 text-xs font-semibold">
            {outcome}
          </span>
        </div>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {isLive
            ? `What runs on phones. Changes here start a new version${liveVersion ? `; ${liveVersion} keeps serving while it goes through scan and review` : ''}.`
            : 'What runs on phones. Saved changes go through the security scan and a Super Admin review.'}{' '}
          To change only the name, description, logo or contacts, use{' '}
          <Link href={`/miniapps/${id}/edit`} className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">Edit info</Link>.
        </p>
      </div>

      <ol aria-label="What happens after you submit" className="mb-6 flex flex-wrap items-center gap-2 list-none p-0 m-0">
        {steps.map((s, i) => (
          <li
            key={s}
            className={`inline-flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-xs ${
              i === 0
                ? 'border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-950/30 text-brand-700 dark:text-brand-300 font-semibold'
                : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-medium'
            }`}
          >
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                i === 0 ? 'bg-brand-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>

      {(!canEdit || stillScanning) && (
        <div className="mb-6 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-5 py-4 text-sm text-amber-900 dark:text-amber-200">
          {phase === 'archived'
            ? 'This mini app is archived. A Super Admin must restore it before it can be changed.'
            : phase === 'suspended'
              ? 'This mini app is suspended. Resume it before changing it.'
              : stillScanning || !actions?.edit
                ? 'This mini app is being scanned or reviewed right now. You can change it again once the review has a result.'
                : 'You can view this mini app but not change it.'}
        </div>
      )}

      {hasRemoteChanges && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 text-sm text-slate-700 dark:text-slate-300"
        >
          <span>This mini app was changed somewhere else since you opened it.</span>
          <Button variant="secondary" size="sm" onClick={reloadFromServer}>
            Load latest
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-6 items-start">
        <div className="flex-[999_1_560px] min-w-0 flex flex-col gap-6">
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
        </div>

        <aside className="flex-[1_1_320px] min-w-0 lg:sticky lg:top-4">
          <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Change summary</h2>
              {isLive && liveVersion && (
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">live {liveVersion}</span>
              )}
            </div>
            {changes.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No changes yet. Changed fields will be listed here.</p>
            ) : (
              <ul className="flex flex-col gap-3 list-none p-0 m-0">
                {changes.map((c) => (
                  <li key={c.label} className="text-sm">
                    <p className="font-semibold text-slate-900 dark:text-white">{c.label}</p>
                    {c.from && (
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400 line-through break-all">{c.from}</p>
                    )}
                    {c.to && <p className="font-mono text-xs text-amber-700 dark:text-amber-400 break-all">{c.to}</p>}
                  </li>
                ))}
              </ul>
            )}
            <p className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {after}
            </p>
            <button
              type="button"
              onClick={(e) => handleSave(e as any, false)}
              disabled={!canEdit || isSubmitting || (isLive && changes.length === 0)}
              className="h-11 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-xs disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              {isSubmitting ? 'Submitting…' : isLive ? 'Submit for review' : 'Save & submit for scan'}
            </button>
            {!isLive && (
              <button
                type="button"
                onClick={(e) => handleSave(e as any, true)}
                disabled={!canEdit || isSubmitting}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Save as draft
              </button>
            )}
            <button
              type="button"
              onClick={leave}
              className="h-10 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </section>
        </aside>
      </div>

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
    </div>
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
