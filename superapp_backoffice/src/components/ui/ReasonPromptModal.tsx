'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { toast } from '@/components/ui/Toast';

export const ARCHIVE_QUICK_REASONS: string[] = [
  'Partner has ended the service',
  'Serious security issue that cannot be fixed',
  'Replaced by a newer mini app',
  'Test registration, no longer needed',
];

export interface ReasonPromptModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  placeholder?: string;
  confirmText?: string;
  confirmVariant?: 'danger' | 'warning' | 'primary';
  required?: boolean;
  quickSuggestions?: string[];
  /** Optional yes/no option shown under the reason, passed to onConfirm. */
  checkboxLabel?: string;
  checkboxHint?: string;
  /** Who reads the reason, shown under the text box. */
  audienceNote?: string;
  /** When set, renders a single-line confirmation input that must match this exact value. */
  matchValue?: string;
  /** Custom label for the single-line confirmation input. */
  inputLabel?: string;
  onConfirm: (reason: string, checked: boolean) => void;
  onClose: () => void;
  isLoading?: boolean;
}

export default function ReasonPromptModal({
  isOpen,
  title,
  description,
  placeholder = 'Provide detailed feedback or reasons...',
  confirmText = 'Confirm',
  confirmVariant = 'warning',
  required = true,
  quickSuggestions = [],
  checkboxLabel,
  checkboxHint,
  audienceNote = 'This feedback will be notified directly to the developer',
  matchValue,
  inputLabel,
  onConfirm,
  onClose,
  isLoading = false,
}: ReasonPromptModalProps) {
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [mounted, setMounted] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setChecked(false);
      setTimeout(() => {
        if (matchValue) {
          inputRef.current?.focus();
        } else {
          textareaRef.current?.focus();
        }
      }, 100);
    }
  }, [isOpen, matchValue]);

  if (!isOpen || !mounted) return null;

  const isMismatch = Boolean(matchValue && reason.trim() !== matchValue.trim());

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (matchValue && reason.trim() !== matchValue.trim()) {
      toast.warning(`Please type "${matchValue}" to confirm.`, 'Confirmation Required');
      return;
    }
    if (required && !reason.trim()) {
      toast.warning('A reason or description is required.', 'Input Required');
      return;
    }
    onConfirm(reason.trim(), checked);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const handleChipClick = (suggestion: string) => {
    setReason((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return suggestion;
      if (trimmed.includes(suggestion)) return prev;
      return `${trimmed}\n• ${suggestion}`;
    });
    textareaRef.current?.focus();
  };

  const isDanger = confirmVariant === 'danger';
  const isWarning = confirmVariant === 'warning';

  return createPortal(
    <div className="fixed inset-0 z-[9999] w-screen h-screen min-h-screen flex items-center justify-center p-4 sm:p-6 bg-slate-950/75 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div
        className="fixed inset-0"
        onClick={!isLoading ? onClose : undefined}
      />
      <div className="relative w-full max-w-2xl my-auto bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden animate-in zoom-in-95 duration-150 z-10">
        {/* Subtle top accent bar */}
        <div
          className={`h-1 w-full ${
            isDanger
              ? 'bg-gradient-to-r from-rose-500 via-rose-400 to-rose-600'
              : isWarning
              ? 'bg-gradient-to-r from-amber-500 via-orange-400 to-amber-500'
              : 'bg-gradient-to-r from-brand-500 via-emerald-400 to-brand-600'
          }`}
        />

        <div className="p-6 sm:p-7 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border shadow-xs ${
                  isDanger
                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                    : isWarning
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                    : 'bg-brand-500/10 text-brand-600 dark:text-brand-400 border-brand-500/20'
                }`}
              >
                {isDanger ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                ) : isWarning ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  {title}
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {description}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              aria-label="Close modal"
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Quick Suggestions Chips */}
            {quickSuggestions.length > 0 && (
              <div className="space-y-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 p-3.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                  Quick Reasons
                </span>
                <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                  {quickSuggestions.map((s, idx) => {
                    const isSelected = reason.includes(s);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleChipClick(s)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border transition-all text-left cursor-pointer ${
                          isSelected
                            ? isDanger
                              ? 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                              : isWarning
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300'
                              : 'bg-brand-500/15 border-brand-500/40 text-brand-700 dark:text-brand-300'
                            : 'bg-white hover:bg-slate-100 text-slate-700 dark:bg-slate-900/80 dark:hover:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <span
                          className={`font-bold ${
                            isSelected
                              ? 'opacity-100'
                              : isDanger
                              ? 'text-rose-500'
                              : isWarning
                              ? 'text-amber-500'
                              : 'text-brand-500'
                          }`}
                        >
                          {isSelected ? '✓' : '+'}
                        </span>
                        <span className="truncate max-w-[380px]">{s}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Input: single-line match confirmation or multi-line reason */}
            {matchValue ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {inputLabel || 'Type to confirm'}
                  </label>
                  <code className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 font-mono text-xs font-semibold select-all">
                    {matchValue}
                  </code>
                </div>
                <input
                  ref={inputRef}
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={placeholder || matchValue}
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 focus:bg-white dark:bg-slate-950/70 dark:focus:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:border-rose-500 focus:ring-rose-500/20 transition-all"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-slate-700 dark:text-slate-200">
                    Reason / Decision Notes {required && <span className="text-rose-500">*</span>}
                  </label>
                  <span className="text-slate-400 font-mono">{reason.length} chars</span>
                </div>
                <textarea
                  ref={textareaRef}
                  rows={4}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={placeholder}
                  className={`w-full px-4 py-3 text-sm rounded-xl border bg-slate-50/80 hover:bg-slate-50 focus:bg-white dark:bg-slate-950/70 dark:hover:bg-slate-950/90 dark:focus:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 transition-all resize-y leading-relaxed ${
                    isDanger
                      ? 'border-slate-200 dark:border-slate-700/80 focus:border-rose-500 focus:ring-rose-500/20'
                      : isWarning
                      ? 'border-slate-200 dark:border-slate-700/80 focus:border-amber-500 focus:ring-amber-500/20'
                      : 'border-slate-200 dark:border-slate-700/80 focus:border-brand-500 focus:ring-brand-500/20'
                  }`}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    Press
                    <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">Ctrl</kbd>
                    +
                    <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">Enter</kbd>
                    to submit
                  </span>
                  <span>{audienceNote}</span>
                </div>
              </div>
            )}

            {checkboxLabel && (
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>
                  <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">{checkboxLabel}</span>
                  {checkboxHint && (
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{checkboxHint}</span>
                  )}
                </span>
              </label>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
              <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLoading || isMismatch || (!matchValue && required && !reason.trim())}
                className={`px-5 py-2 text-sm font-semibold rounded-xl text-white shadow-sm transition-all inline-flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] ${
                  isDanger
                    ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/20'
                    : isWarning
                    ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/20'
                    : 'bg-brand-600 hover:bg-brand-500 shadow-brand-600/20'
                }`}
              >
                {isDanger ? (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                  </svg>
                ) : isWarning ? (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                  </svg>
                )}
                <span>{isLoading ? 'Submitting...' : confirmText}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
}
