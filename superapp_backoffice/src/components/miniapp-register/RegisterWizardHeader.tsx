'use client';

import React from 'react';
import { X, Save, Send } from 'lucide-react';
import { RegisterWizardHeaderProps } from './types';
import { STEP_TITLES } from './constants';

/**
 * Unified registration header: title, Cancel / Save draft / Submit for review
 * actions, and a clickable 6-step topbar rail with completion & error states.
 */
export function RegisterWizardHeader({
  step,
  stepTitle,
  stepDescription,
  miniAppName,
  isSubmitting = false,
  completedSteps = {},
  errorSteps = {},
  onSelectStep,
  onCancel,
  onSaveDraft,
  onSubmitReview,
  canSubmitReview = false,
}: RegisterWizardHeaderProps) {
  const total = STEP_TITLES.length;

  return (
    <header className="mb-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Register MiniApp
          </h1>
          {miniAppName?.trim() && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 truncate max-w-[260px] sm:max-w-xs">
              {miniAppName.trim()}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="h-9 px-3.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4 shrink-0" />
            <span>Cancel</span>
          </button>
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={isSubmitting}
            className="h-9 px-3.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 border border-sky-300/90 dark:border-sky-700/70 bg-sky-50/90 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 shadow-2xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>Save draft</span>
          </button>
          {step === total && canSubmitReview && onSubmitReview && (
            <button
              type="button"
              onClick={onSubmitReview}
              disabled={isSubmitting}
              className="h-9 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 bg-brand-600 hover:bg-brand-700 text-white shadow-sm disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>{isSubmitting ? 'Submitting...' : 'Submit for review'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Unified Segmented Stepper */}
      <nav aria-label="Registration steps" className="mt-4">
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1 p-1 rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
          {STEP_TITLES.map((title, idx) => {
            const stepNum = idx + 1;
            const isActive = step === stepNum;
            const isCompleted = Boolean(completedSteps[stepNum]);
            const hasError = Boolean(errorSteps[stepNum]);
            const allPrevCompleted = Array.from({ length: stepNum - 1 }, (_, i) => Boolean(completedSteps[i + 1]) && !errorSteps[i + 1]).every(Boolean);
            const canSelect =
              !isSubmitting &&
              (isActive ||
                stepNum < step ||
                (allPrevCompleted && !errorSteps[step]));

            return (
              <li key={title}>
                <button
                  type="button"
                  onClick={() => canSelect && onSelectStep(stepNum)}
                  disabled={!canSelect}
                  aria-current={isActive ? 'step' : undefined}
                  className={`w-full px-3 py-2 rounded-xl transition-all flex items-center justify-center gap-2 ${
                    isActive
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700 cursor-default'
                      : !canSelect
                        ? 'text-slate-400 dark:text-slate-600 opacity-60 cursor-not-allowed'
                        : hasError
                          ? 'text-rose-700 dark:text-rose-300 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 cursor-pointer'
                          : isCompleted
                            ? 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 cursor-pointer'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-white/40 dark:hover:bg-slate-800/30 cursor-pointer'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                      isActive
                        ? 'bg-brand-600 text-white'
                        : hasError
                          ? 'bg-rose-600 text-white'
                          : isCompleted
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isCompleted && !hasError ? (
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      stepNum
                    )}
                  </span>
                  <span className="text-xs font-semibold truncate">{title}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="mt-3 flex items-center gap-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              Step {step} of {total} ·{' '}
            </span>
            {stepTitle}
          </p>
          {step === 5 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700">
              Optional
            </span>
          )}
        </div>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{stepDescription}</p>
      </nav>
    </header>
  );
}
