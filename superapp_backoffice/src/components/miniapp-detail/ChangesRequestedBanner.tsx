'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/inputs';

export interface StructuredChecklistItem {
  id: string;
  description: string;
}

export interface StructuredFeedbackData {
  notes?: string;
  checklist?: StructuredChecklistItem[];
  createdAt?: string;
}

export interface ChangesRequestedBannerProps {
  status: string;
  structuredFeedback?: StructuredFeedbackData | null;
  legacyReason?: string;
  compact?: boolean;
  /** CHANGES_REQUESTED is view-only until the requester reverts the version to DRAFT. */
  requireRevert?: boolean;
  onRevertToDraft?: () => Promise<void> | void;
  isSubmitting?: boolean;
}

function FeedbackList({ items }: { items: StructuredChecklistItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Required fixes
        </h4>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          {items.length} {items.length === 1 ? 'item' : 'items'}
        </span>
      </div>
      <ol className="space-y-2">
        {items.map((item, idx) => (
          <li
            key={item.id || idx}
            className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {idx + 1}
            </span>
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {item.description}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function ChangesRequestedBanner({
  status,
  structuredFeedback,
  legacyReason,
  compact = false,
  requireRevert = false,
  onRevertToDraft,
  isSubmitting = false,
}: ChangesRequestedBannerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!compact || !isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compact, isOpen]);

  const isRejected = status === 'REJECTED';
  const isChangesRequested = status === 'CHANGES_REQUESTED';
  const isHistory = !isRejected && !isChangesRequested;
  const title = isRejected
    ? 'Submission Rejected'
    : isHistory
      ? 'Reviewer Feedback'
      : 'Changes Requested';
  const notes =
    structuredFeedback?.notes ||
    legacyReason ||
    'Review the requested modifications below.';
  const items = structuredFeedback?.checklist || [];
  const tone = isRejected
    ? {
        card: 'border-rose-200/80 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20',
        icon: 'border-rose-200 bg-rose-100 text-rose-700 dark:border-rose-800 dark:bg-rose-900/50 dark:text-rose-300',
        badge: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
      }
    : isHistory
      ? {
          card: 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40',
          icon: 'border-emerald-200 bg-emerald-100 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300',
          badge: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
        }
      : {
          card: 'border-amber-200/80 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20',
          icon: 'border-amber-200 bg-amber-100 text-amber-700 dark:border-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
          badge: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
        };
  const Icon = isRejected ? ShieldAlert : isHistory ? CheckCircle2 : AlertTriangle;

  if (compact) {
    return (
      <>
        <div className={`mb-5 flex flex-col gap-3 rounded-2xl border px-4 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between ${tone.card}`}>
          <div className="flex min-w-0 items-center gap-3">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${tone.icon}`}>
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {title}
                </span>
                {structuredFeedback?.createdAt && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {new Date(structuredFeedback.createdAt).toLocaleDateString()}
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-slate-600 dark:text-slate-400">
                {notes}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-white sm:self-auto"
          >
            <span>View feedback</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {mounted &&
          isOpen &&
          createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Reviewer feedback"
              className="fixed inset-0 z-[950] flex justify-end bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
            >
              <div className="fixed inset-0" onClick={() => setIsOpen(false)} />
              <div className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl animate-in slide-in-from-right duration-200 dark:border-slate-800 dark:bg-[#0B1120]">
                <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200/80 bg-slate-50/80 px-6 py-4 dark:border-slate-800 dark:bg-slate-900/60">
                  <div className="min-w-0 space-y-1">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${tone.badge}`}>
                      <Icon className="h-3 w-3" />
                      <span>{title}</span>
                    </span>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Reviewer feedback
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    aria-label="Close feedback"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 space-y-5 overflow-y-auto p-6">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Reviewer notes
                    </span>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                      {notes}
                    </p>
                  </div>
                  <FeedbackList items={items} />
                </div>

                <div className="flex shrink-0 justify-end border-t border-slate-200/80 bg-slate-50/80 px-6 py-4 dark:border-slate-800 dark:bg-slate-900/60">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )}
      </>
    );
  }

  return (
    <section className={`overflow-hidden rounded-2xl border shadow-xs ${tone.card}`}>
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tone.icon}`}>
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${tone.badge}`}>
                <Icon className="h-3 w-3" />
                <span>{title}</span>
              </span>
              {structuredFeedback?.createdAt && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <Clock className="h-3 w-3" />
                  <span>{new Date(structuredFeedback.createdAt).toLocaleDateString()}</span>
                </span>
              )}
            </div>
            <p className="max-w-3xl whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {notes}
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <div className="border-t border-slate-200/70 pt-4 dark:border-slate-800">
            <FeedbackList items={items} />
          </div>
        )}

        {requireRevert && onRevertToDraft ? (
          <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Revert to Draft to unlock editing, then fix the app and submit it for review again.
            </p>
            <Button
              type="button"
              onClick={onRevertToDraft}
              disabled={isSubmitting}
              className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
            >
              {isSubmitting ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5 animate-spin" />
                  <span>Reverting...</span>
                </>
              ) : (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Revert to Draft</span>
                </>
              )}
            </Button>
          </div>
        ) : !isHistory ? (
          <div className="border-t border-slate-200/70 pt-4 dark:border-slate-800">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Feedback is for reference. Edit the app, then submit it for review from the app page.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
