'use client';

import React from 'react';
import { RegisterWizardBottomBarProps } from './types';
import { STEP_TITLES } from './constants';

/**
 * Previous (left) / Continue or Submit for review (right), pinned to the bottom.
 * On the last step, Submit for review appears only when all required fields are complete.
 */
export function RegisterWizardBottomBar({
  step,
  isSubmitting,
  isCurrentStepComplete = true,
  canSubmitReview = false,
  missing = [],
  onPrevStep,
  onNextStep,
}: RegisterWizardBottomBarProps) {
  const last = step >= STEP_TITLES.length;
  const blocked = !isCurrentStepComplete;
  const disabledHint =
    !last && blocked && missing.length > 0
      ? `Complete required fields: ${missing.join(', ')}`
      : undefined;

  return (
    <div className="sticky bottom-3 sm:bottom-4 z-30 mt-6 px-4 py-3 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-200/80 dark:border-slate-800 shadow-lg">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <button
          type="button"
          onClick={onPrevStep}
          disabled={step === 1 || isSubmitting}
          className={`h-10 px-4 rounded-xl text-sm font-semibold border transition-colors inline-flex items-center gap-1.5 ${
            step === 1 || isSubmitting
              ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-400 dark:text-slate-600 cursor-not-allowed'
              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Previous
        </button>

        {!last ? (
          <button
            key="next"
            type="button"
            onClick={onNextStep}
            disabled={blocked || isSubmitting}
            title={disabledHint}
            className={`h-10 px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors sm:shrink-0 ${
              blocked || isSubmitting
                ? 'bg-slate-100 text-slate-400 border border-slate-200 dark:bg-slate-800/80 dark:text-slate-500 dark:border-slate-700/80 cursor-not-allowed'
                : 'bg-brand-600 hover:bg-brand-700 text-white shadow-sm cursor-pointer'
            }`}
          >
            {isSubmitting ? 'Checking...' : 'Continue'}
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        ) : canSubmitReview ? (
          <button
            key="submit"
            type="submit"
            data-submit-intent="review"
            disabled={isSubmitting}
            className={`h-10 px-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors sm:shrink-0 ${
              isSubmitting
                ? 'bg-slate-100 text-slate-400 border border-slate-200 dark:bg-slate-800/80 dark:text-slate-500 dark:border-slate-700/80 cursor-not-allowed'
                : 'bg-brand-600 hover:bg-brand-700 text-white shadow-sm cursor-pointer'
            }`}
          >
            {isSubmitting ? 'Submitting...' : 'Submit for review'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
