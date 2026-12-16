'use client';

import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Plus,
  Trash2,
  X,
  Bell,
  CheckSquare,
  FileText,
  AlertTriangle,
  RotateCcw,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/inputs';

export interface ReviewChecklistDraftItem {
  id: string;
  description: string;
}

export interface StructuredReviewDecisionPayload {
  notes: string;
  checklist: Array<{
    id: string;
    description: string;
  }>;
  notifyDev?: boolean;
}

export interface StructuredReviewDecisionModalProps {
  isOpen: boolean;
  mode: 'request-changes' | 'reject' | 'fail-testing';
  appName: string;
  appId: string;
  onClose: () => void;
  onSubmit: (payload: StructuredReviewDecisionPayload) => Promise<void> | void;
  isLoading?: boolean;
}

export default function StructuredReviewDecisionModal({
  isOpen,
  mode,
  appName,
  appId,
  onClose,
  onSubmit,
  isLoading = false,
}: StructuredReviewDecisionModalProps) {
  const [notes, setNotes] = useState('');
  const [checklist, setChecklist] = useState<ReviewChecklistDraftItem[]>([]);
  const [newItemText, setNewItemText] = useState('');
  const [notifyDev, setNotifyDev] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNotes('');
      setChecklist([]);
      setNewItemText('');
      setNotifyDev(true);
      setValidationError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isReject = mode === 'reject';
  const isFailTesting = mode === 'fail-testing';
  const isDestructive = isReject || isFailTesting;

  const handleAddChecklistItem = (text?: string) => {
    const itemText = (text || newItemText).trim();
    if (!itemText) return;
    setChecklist((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        description: itemText,
      },
    ]);
    if (!text) setNewItemText('');
    setValidationError(null);
  };

  const handleRemoveChecklistItem = (id: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateChecklistItem = (id: string, newDescription: string) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, description: newDescription } : item))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notes.trim()) {
      setValidationError('Please provide a reason for the developer.');
      return;
    }

    const pendingItem = newItemText.trim();
    const finalChecklist = pendingItem
      ? [
          ...checklist,
          {
            id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            description: pendingItem,
          },
        ]
      : checklist;

    if (finalChecklist.length === 0) {
      setValidationError('Add at least one fix step for the developer.');
      return;
    }

    setValidationError(null);
    await onSubmit({
      notes: notes.trim(),
      checklist: finalChecklist.map((item) => ({
        id: item.id,
        description: item.description.trim(),
      })),
      notifyDev,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="structured-decision-title"
      className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="fixed inset-0" onClick={!isLoading ? onClose : undefined} />

      <div className="relative w-full max-w-2xl max-h-[92vh] flex flex-col bg-white dark:bg-[#0B1120] rounded-2xl shadow-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden animate-in zoom-in-95 duration-150 z-10">
        {/* Top Accent Strip */}
        <div
          className={`h-1 w-full shrink-0 ${
            isDestructive
              ? 'bg-gradient-to-r from-rose-500 via-rose-600 to-red-500'
              : 'bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500'
          }`}
        />

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                isDestructive
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
              }`}
            >
              {isReject ? <ShieldAlert className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                    isDestructive
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/80'
                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/80'
                  }`}
                >
                  {isReject ? 'Formal Rejection' : isFailTesting ? 'Testing Failed' : 'Action Required'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate max-w-[260px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/80">
                  {appId}
                </span>
              </div>
              <h3
                id="structured-decision-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50 mt-0.5 truncate"
              >
                {isReject
                  ? `Reject MiniApp: ${appName}`
                  : isFailTesting
                    ? `Fail Testing: ${appName}`
                    : `Request Changes: ${appName}`}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Primary field 1: Reason */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="review-reason"
                className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>Reason</span>
                <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Shown to the developer and recorded in activity
              </span>
            </div>
            <textarea
              id="review-reason"
              rows={4}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setValidationError(null);
              }}
              placeholder="Explain what failed and why..."
              className="w-full px-3.5 py-2.5 text-xs leading-relaxed rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-300/55 dark:placeholder:text-slate-600/45 placeholder:italic placeholder:font-normal focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all font-sans"
            />
          </div>

          {/* Primary field 2: Fix checklist */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="review-fix-step"
                className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
              >
                <CheckSquare className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>What must the developer fix?</span>
                <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Required before resubmission
              </span>
            </div>

            {checklist.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                {checklist.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 focus-within:border-brand-500/70 focus-within:ring-1 focus-within:ring-brand-500/20 transition-all group"
                  >
                    <span className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => handleUpdateChecklistItem(item.id, e.target.value)}
                      placeholder="Describe the fix step..."
                      className="flex-1 bg-transparent border-0 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-0 placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveChecklistItem(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors opacity-70 group-hover:opacity-100"
                      title="Remove step"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                id="review-fix-step"
                type="text"
                value={newItemText}
                onChange={(e) => {
                  setNewItemText(e.target.value);
                  setValidationError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddChecklistItem();
                  }
                }}
                placeholder="e.g. Fix the login crash on Android 14"
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 text-slate-900 dark:text-slate-100 placeholder:text-slate-300/55 dark:placeholder:text-slate-600/45 placeholder:italic focus:bg-white dark:focus:bg-slate-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500/20 focus:outline-none transition-all"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => handleAddChecklistItem()}
                disabled={!newItemText.trim()}
                className="text-xs px-3 py-2 rounded-xl flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add step</span>
              </Button>
            </div>
          </div>

          {validationError && (
            <div className="p-2.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{validationError}</span>
            </div>
          )}
        </form>

        {/* Modal Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/60 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isLoading}
            className="text-xs px-4 py-2 rounded-xl"
          >
            Cancel
          </Button>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              role="checkbox"
              aria-checked={notifyDev}
              onClick={() => setNotifyDev((prev) => !prev)}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <span
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all ${
                  notifyDev
                    ? 'bg-brand-600 border-brand-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-transparent'
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <Bell className="w-3.5 h-3.5" />
              <span>Notify developer</span>
            </button>

            <Button
              type="button"
              onClick={handleSubmit}
              disabled={isLoading}
              className={`text-xs px-5 py-2 rounded-xl font-bold flex items-center gap-2 text-white shadow-sm transition-all ${
                isDestructive
                  ? 'bg-rose-600 hover:bg-rose-700 focus:ring-rose-500'
                  : 'bg-amber-500 hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500 focus:ring-amber-500'
              }`}
            >
              {isLoading ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                  <span>Submitting Decision...</span>
                </>
              ) : isReject ? (
                <>
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Confirm Rejection</span>
                </>
              ) : isFailTesting ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Fail Testing</span>
                </>
              ) : (
                <>
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Request Changes</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
