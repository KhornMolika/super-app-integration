"use client";

import React from 'react';
import Link from 'next/link';
import { DashboardHeaderProps } from './types';

export default function DashboardHeader({
  isManager,
  pendingReviews,
  pendingProposals = 0,
  canCreateMiniApp,
  canReviewPending,
}: DashboardHeaderProps) {
  const reviewHref =
    pendingReviews > 0 || pendingProposals === 0
      ? '/miniapps?stage=PENDING_REVIEW'
      : '/capabilities?tab=proposals';
  const reviewLabel =
    pendingReviews > 0
      ? `Review MiniApps (${pendingReviews})`
      : pendingProposals > 0
        ? `Review Proposals (${pendingProposals})`
        : 'Review Pending (0)';

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h2 className="text-3xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">
          {isManager ? 'MiniApp Developer Workspace' : 'SuperApp Administration'}
        </h2>
        <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">
          {isManager
            ? 'Monitor your registered MiniApps, review statuses, security verification, and direct notifications.'
            : 'Platform overview of MiniApps, users, organizations, and SuperApp releases.'}
        </p>
      </div>

      {/* Action shortcuts */}
      <div className="flex flex-wrap gap-3">
        {canCreateMiniApp && (
          <Link
            href="/miniapps/register"
            className="inline-flex items-center gap-2 px-4 py-2 border border-transparent text-sm font-semibold rounded-xl shadow-sm text-white bg-brand-600 hover:bg-brand-700 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
            </svg>
            <span>Register MiniApp</span>
          </Link>
        )}

        {!isManager && canReviewPending && (
          <Link
            href={reviewHref}
            className="inline-flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-sm font-medium rounded-xl text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{reviewLabel}</span>
          </Link>
        )}

        {!isManager && canReviewPending && pendingReviews > 0 && pendingProposals > 0 && (
          <Link
            href="/capabilities?tab=proposals"
            className="inline-flex items-center gap-2 px-4 py-2 border border-slate-200 dark:border-slate-700 text-sm font-medium rounded-xl text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <span>Capability Proposals ({pendingProposals})</span>
          </Link>
        )}
      </div>
    </div>
  );
}
