'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  NotificationItem,
} from '@/api';
import {
  NotificationCategory,
  NotificationFiltersState,
  NotificationReadStatus,
  NotificationSeverity,
  NotificationTimeframe,
  CATEGORY_DEFINITIONS,
  matchNotification,
  getNotificationCategory,
  countActiveFilters,
} from './notification-filter.types';

export interface NotificationFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  filters: NotificationFiltersState;
  onApply: (newFilters: NotificationFiltersState) => void;
  notifications: NotificationItem[];
}

export function NotificationFilterModal({
  isOpen,
  onClose,
  filters,
  onApply,
  notifications,
}: NotificationFilterModalProps) {
  const [mounted, setMounted] = useState(false);
  const [draft, setDraft] = useState<NotificationFiltersState>(filters);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Sync draft state with incoming filters whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setDraft(filters);
    }
  }, [isOpen, filters]);

  // Handle escape key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Compute live match preview based on current draft settings
  const previewMatchingCount = useMemo(() => {
    return notifications.filter((n) => matchNotification(n, draft)).length;
  }, [notifications, draft]);

  // Counts by status
  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);
  const readCount = useMemo(() => notifications.filter((n) => n.isRead).length, [notifications]);

  // Counts by category
  const categoryCounts = useMemo(() => {
    const counts: Record<NotificationCategory, number> = {
      SECURITY: 0,
      TESTING: 0,
      REVIEW: 0,
      SYSTEM: 0,
    };
    notifications.forEach((n) => {
      const cat = getNotificationCategory(n);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [notifications]);

  if (!mounted || !isOpen) return null;

  const handleToggleCategory = (category: NotificationCategory) => {
    setDraft((prev) => {
      const exists = prev.categories.includes(category);
      let updated: NotificationCategory[];
      if (exists) {
        updated = prev.categories.filter((c) => c !== category);
      } else {
        updated = [...prev.categories, category];
      }
      return { ...prev, categories: updated };
    });
  };

  const handleSelectAllCategories = () => {
    setDraft((prev) => ({
      ...prev,
      categories: ['SECURITY', 'TESTING', 'REVIEW', 'SYSTEM'],
    }));
  };

  const handleClearCategories = () => {
    setDraft((prev) => ({
      ...prev,
      categories: [],
    }));
  };

  const handleReset = () => {
    setDraft({
      readStatus: 'ALL',
      categories: [],
      severity: 'ALL',
      timeframe: 'ALL',
      searchQuery: draft.searchQuery, // keep search query intact
    });
  };

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  const isCategorySelected = (cat: NotificationCategory) => {
    return draft.categories.includes(cat);
  };

  const draftActiveCount = countActiveFilters(draft);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="filter-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6 z-10 animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <h3 id="filter-modal-title" className="text-base font-semibold text-slate-900 dark:text-white tracking-tight">
              Filter notifications
            </h3>
            {draftActiveCount > 0 && (
              <span className="px-2 py-0.5 text-xs font-semibold tabular-nums rounded-full bg-brand-500/10 text-brand-600 dark:text-brand-400 border border-brand-500/20">
                {draftActiveCount} active
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
            title="Close filter modal"
            aria-label="Close filter modal"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto py-4 space-y-5 flex-1 pr-1 -mr-1">
          {/* Section 1: Read Status */}
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Status
            </p>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'ALL' as NotificationReadStatus, label: 'All', count: notifications.length },
                { id: 'UNREAD' as NotificationReadStatus, label: 'Unread', count: unreadCount },
                { id: 'READ' as NotificationReadStatus, label: 'Read', count: readCount },
              ].map((opt) => {
                const isSelected = draft.readStatus === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDraft((prev) => ({ ...prev, readStatus: opt.id }))}
                    className={`h-9 px-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer flex items-center justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
                      isSelected
                        ? 'bg-brand-50/70 dark:bg-brand-950/40 border-brand-500 text-brand-900 dark:text-brand-100'
                        : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                        isSelected
                          ? 'bg-brand-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Categories (Multi-select) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <span>Categories</span>
                {draft.categories.length > 0 && draft.categories.length < 4 && (
                  <span className="text-[11px] font-medium text-brand-600 dark:text-brand-400 tabular-nums">
                    ({draft.categories.length} selected)
                  </span>
                )}
              </p>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAllCategories}
                  className="font-medium text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
                >
                  Select all
                </button>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleClearCategories}
                  className="font-medium text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CATEGORY_DEFINITIONS.map((cat) => {
                const selected = isCategorySelected(cat.id);
                const count = categoryCounts[cat.id] || 0;

                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleToggleCategory(cat.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
                      selected
                        ? 'bg-brand-50/70 dark:bg-brand-950/40 border-brand-500 dark:border-brand-500/80'
                        : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-md border flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors ${
                        selected
                          ? 'bg-brand-600 border-brand-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                      }`}
                    >
                      {selected && (
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {cat.label}
                        </span>
                        <span
                          className={`text-[11px] px-1.5 py-0.5 rounded-full font-semibold tabular-nums shrink-0 ${
                            selected
                              ? 'bg-brand-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {cat.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Severity */}
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Severity
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'ALL' as NotificationSeverity, label: 'All' },
                { id: 'ALERT' as NotificationSeverity, label: 'Alerts', dot: 'bg-rose-500' },
                { id: 'SUCCESS' as NotificationSeverity, label: 'Success', dot: 'bg-emerald-500' },
                { id: 'INFO' as NotificationSeverity, label: 'Info', dot: 'bg-blue-500' },
              ].map((sev) => {
                const isSelected = draft.severity === sev.id;
                return (
                  <button
                    key={sev.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDraft((prev) => ({ ...prev, severity: sev.id }))}
                    className={`h-9 px-3 rounded-xl text-xs font-medium border transition-colors cursor-pointer flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
                      isSelected
                        ? 'bg-brand-50/70 dark:bg-brand-950/40 border-brand-500 text-brand-900 dark:text-brand-100'
                        : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    {sev.dot && <span className={`w-1.5 h-1.5 rounded-full ${sev.dot}`} aria-hidden="true" />}
                    <span>{sev.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 4: Timeframe */}
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Timeframe
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'ALL' as NotificationTimeframe, label: 'All time' },
                { id: 'TODAY' as NotificationTimeframe, label: 'Today (24h)' },
                { id: 'WEEK' as NotificationTimeframe, label: 'Last 7 days' },
                { id: 'MONTH' as NotificationTimeframe, label: 'Last 30 days' },
              ].map((tf) => {
                const isSelected = draft.timeframe === tf.id;
                return (
                  <button
                    key={tf.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDraft((prev) => ({ ...prev, timeframe: tf.id }))}
                    className={`h-9 px-3 rounded-xl text-xs font-medium border transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
                      isSelected
                        ? 'bg-brand-50/70 dark:bg-brand-950/40 border-brand-500 text-brand-900 dark:text-brand-100'
                        : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    {tf.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-shrink-0">
          <button
            type="button"
            onClick={handleReset}
            disabled={draftActiveCount === 0}
            className="px-3 py-2 text-xs font-medium rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          >
            Reset
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 text-xs font-medium rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleApply}
              className="h-9 px-4 text-xs font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 text-white transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer tabular-nums"
            >
              <span>Show {previewMatchingCount} {previewMatchingCount === 1 ? 'result' : 'results'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
