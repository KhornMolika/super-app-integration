'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';

interface RevisionSubmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (changelog: string, justification: string) => Promise<void>;
  isSubmitting?: boolean;
}

const CHANGELOG_PRESETS = [
  'New package version release',
  'Bug fixes & stability improvements',
  'Updated capabilities / permissions',
  'Security & dependency updates',
];

const JUSTIFICATION_PRESETS = [
  'Scheduled feature release',
  'Resolve production issue for users',
  'Compliance / security hardening',
];

export function RevisionSubmissionModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
}: RevisionSubmissionModalProps) {
  const [changelog, setChangelog] = useState('');
  const [justification, setJustification] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !mounted) return null;

  const canSubmit = !isSubmitting && Boolean(changelog.trim()) && Boolean(justification.trim());

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canSubmit) return;
    await onSubmit(changelog.trim(), justification.trim());
    setChangelog('');
    setJustification('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const appendPreset = (
    current: string,
    setter: React.Dispatch<React.SetStateAction<string>>,
    preset: string,
  ) => {
    const trimmed = current.trim();
    if (!trimmed) {
      setter(preset);
    } else if (!trimmed.includes(preset)) {
      setter(`${trimmed}\n• ${preset}`);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] w-screen h-screen min-h-screen flex items-center justify-center p-4 sm:p-6 bg-slate-950/75 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div
        className="fixed inset-0"
        onClick={!isSubmitting ? onClose : undefined}
      />
      <div className="relative w-full max-w-xl my-auto bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden animate-in zoom-in-95 duration-150 z-10">
        {/* Top accent bar */}
        <div className="h-1 w-full bg-brand-500" />

        <div className="p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-brand-500/10 text-brand-500 dark:text-brand-300 border border-brand-500/20">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  Submit Revision for Review
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Provide release notes and justification for Super Admin review
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              aria-label="Close modal"
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Changelog */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  Release Notes / Changelog <span className="text-rose-500">*</span>
                </label>
                <span className="text-slate-400 font-mono">{changelog.length} chars</span>
              </div>
              <div className="flex flex-wrap gap-1.5 pb-0.5">
                {CHANGELOG_PRESETS.map((preset) => {
                  const selected = changelog.includes(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => appendPreset(changelog, setChangelog, preset)}
                      className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-brand-500/15 border-brand-500/40 text-brand-700 dark:text-brand-200'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/70 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-700/80'
                      }`}
                    >
                      <span className="text-brand-500 dark:text-brand-300 font-bold">
                        {selected ? '✓' : '+'}
                      </span>
                      <span>{preset}</span>
                    </button>
                  );
                })}
              </div>
              <textarea
                rows={3}
                value={changelog}
                onChange={(e) => setChangelog(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="e.g. Upgraded package to v1.1.3, added biometric auth, updated endpoint..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 hover:bg-slate-50 focus:bg-white dark:bg-slate-950/70 dark:hover:bg-slate-950/90 dark:focus:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all resize-y"
              />
            </div>

            {/* Justification */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-700 dark:text-slate-200">
                  Business / Security Justification <span className="text-rose-500">*</span>
                </label>
                <span className="text-slate-400 font-mono">{justification.length} chars</span>
              </div>
              <div className="flex flex-wrap gap-1.5 pb-0.5">
                {JUSTIFICATION_PRESETS.map((preset) => {
                  const selected = justification.includes(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => appendPreset(justification, setJustification, preset)}
                      className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-brand-500/15 border-brand-500/40 text-brand-700 dark:text-brand-200'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/70 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-700/80'
                      }`}
                    >
                      <span className="text-brand-500 dark:text-brand-300 font-bold">
                        {selected ? '✓' : '+'}
                      </span>
                      <span>{preset}</span>
                    </button>
                  );
                })}
              </div>
              <textarea
                rows={3}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="e.g. Required to support quick fingerprint checkout on SuperApp client..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 hover:bg-slate-50 focus:bg-white dark:bg-slate-950/70 dark:hover:bg-slate-950/90 dark:focus:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all resize-y"
              />
            </div>

            {/* Smart Fast-Track Callout */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 text-xs flex items-start gap-2.5">
              <svg className="w-4 h-4 text-brand-500 dark:text-brand-300 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="leading-relaxed">
                General Info edits apply instantly via <strong className="text-slate-900 dark:text-white">Smart Fast-Track</strong>. Security or build configuration changes are staged for Super Admin approval while your live app continues running.
              </span>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-[11px] text-slate-400 dark:text-slate-500 inline-flex items-center gap-1">
                Press
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">Ctrl</kbd>
                +
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">Enter</kbd>
                to submit
              </span>

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="px-5 py-2 text-sm font-semibold rounded-xl bg-brand-500 hover:bg-brand-600 dark:bg-brand-500 dark:hover:bg-brand-400 text-white shadow-sm shadow-brand-500/25 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none dark:disabled:bg-slate-800 dark:disabled:text-slate-500 disabled:cursor-not-allowed inline-flex items-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>{isSubmitting ? 'Submitting...' : 'Submit Revision'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
}
