'use client';

import React, { Suspense } from 'react';
import { useRouter } from 'next/navigation';
import {
  STEP_TITLES,
  STEP_DESCRIPTIONS,
  TOTAL_STEPS,
  RegisterWizardHeader,
  RegisterWizardBottomBar,
  RegisterWizardStepContent,
  RegisterModals,
  useMiniAppRegister,
} from '@/components/miniapp-register';

function RegisterMiniAppContent() {
  const router = useRouter();
  const {
    formData,
    setFormData,
    step,
    setStep,
    selectStep,
    nextStep,
    prevStep,
    isCurrentStepComplete,
    missingForStep,
    completionMap,
    errorSteps,
    isSubmitting,
    modalState,
    setModalState,
    allErrors,
    customPermission,
    setCustomPermission,
    showPreview,
    setShowPreview,
    previewUrl,
    showUnsupportedModal,
    setShowUnsupportedModal,
    handleChange,
    handleWebViewChange,
    handleFlutterChange,
    handleUpdateFlutterConfig,
    handleNativeSdkChange,
    handleUpdateNativeSdkConfig,
    handleDeepLinkChange,
    handleDomainVerified,
    togglePermission,
    handlePermissionFieldChange,
    handleSaveDraft,
    handleSubmit,
    handleConfirmUnsupported,
    handleFixLater,
    hasRestoredDraft,
    draftSavedAt,
    handleDiscardDraft,
    allowedCapabilityKeys,
  } = useMiniAppRegister();

  const canSubmitReview =
    step === TOTAL_STEPS &&
    [1, 2, 3, 4, 5].every((s) => Boolean(completionMap[s])) &&
    Object.keys(allErrors).length === 0;

  return (
    <>
      <div className="w-full min-w-0 min-h-[calc(100dvh-7.5rem)] flex flex-col pb-2">
        {hasRestoredDraft && (
          <div className="mb-4 px-3.5 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
              <span>
                Restored form
                {draftSavedAt ? ` · saved ${new Date(draftSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors cursor-pointer ml-3"
            >
              Clear saved form
            </button>
          </div>
        )}

        <RegisterWizardHeader
          step={step}
          stepTitle={STEP_TITLES[step - 1]}
          stepDescription={STEP_DESCRIPTIONS[step - 1]}
          miniAppName={formData.name}
          isSubmitting={isSubmitting}
          completedSteps={completionMap}
          errorSteps={errorSteps}
          onSelectStep={selectStep}
          onCancel={() => router.push('/miniapps')}
          onSaveDraft={handleSaveDraft}
          onSubmitReview={() => handleSubmit()}
          canSubmitReview={canSubmitReview}
        />

        <form
          className="flex-1 flex flex-col justify-between gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            // Only the explicit "Submit for review" button may submit; this blocks
            // stray submits (e.g. a re-used Continue button) from skipping review.
            const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
            if (step === TOTAL_STEPS && submitter?.dataset.submitIntent === 'review') handleSubmit(e);
          }}
        >
          <div className="flex-1">
            <RegisterWizardStepContent
              step={step}
              formData={formData}
              setFormData={setFormData}
              handleChange={handleChange}
              allErrors={allErrors}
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
              setStep={setStep}
            />
          </div>

          <RegisterWizardBottomBar
            step={step}
            isSubmitting={isSubmitting}
            isCurrentStepComplete={isCurrentStepComplete}
            canSubmitReview={canSubmitReview}
            missing={missingForStep}
            onPrevStep={prevStep}
            onNextStep={nextStep}
          />
        </form>
      </div>

      <RegisterModals
        showPreview={showPreview}
        setShowPreview={setShowPreview}
        previewUrl={previewUrl}
        formData={formData}
        showUnsupportedModal={showUnsupportedModal}
        setShowUnsupportedModal={setShowUnsupportedModal}
        modalState={modalState}
        setModalState={setModalState}
        onConfirmUnsupported={handleConfirmUnsupported}
        onFixLater={handleFixLater}
        allowedCapabilityKeys={allowedCapabilityKeys}
      />
    </>
  );
}

export default function RegisterMiniAppPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600" />
        </div>
      }
    >
      <RegisterMiniAppContent />
    </Suspense>
  );
}
