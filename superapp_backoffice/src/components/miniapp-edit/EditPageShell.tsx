'use client';

import React from 'react';
import Link from 'next/link';

/**
 * Shared frame of the two mini app edit pages (Edit info, Edit configuration):
 * breadcrumb, title with its chips, one line on what saving does, the steps
 * that follow, then the form on the left and a sticky summary with the
 * actions on the right. Both pages look and behave the same way.
 */

export type ChipTone = 'neutral' | 'good' | 'warn' | 'muted';

const CHIP_TONE: Record<ChipTone, string> = {
  neutral: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  good: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  warn: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  muted: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
};

export function EditChip({ tone = 'neutral', children }: { tone?: ChipTone; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${CHIP_TONE[tone]}`}>
      {children}
    </span>
  );
}

export interface EditPageShellProps {
  appId: string;
  appName: string;
  /** Last breadcrumb item and page title. */
  title: string;
  chips?: React.ReactNode;
  description: React.ReactNode;
  steps?: string[];
  /** Notices shown above the form (blocked, waiting, changed elsewhere). */
  notices?: React.ReactNode;
  rail: React.ReactNode;
  children: React.ReactNode;
}

export function EditPageShell({
  appId,
  appName,
  title,
  chips,
  description,
  steps = [],
  notices,
  rail,
  children,
}: EditPageShellProps) {
  return (
    <div className="w-full min-w-0 pb-12 animate-in fade-in duration-500">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 px-1">
        <Link href="/miniapps" className="hover:text-brand-600 dark:hover:text-brand-400">
          MiniApps
        </Link>
        <span aria-hidden="true">/</span>
        <Link href={`/miniapps/${appId}`} className="hover:text-brand-600 dark:hover:text-brand-400 truncate max-w-xs">
          {appName}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-slate-900 dark:text-white font-semibold">{title}</span>
      </nav>

      <header className="mb-5 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          {chips}
        </div>
        <div className="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">{description}</div>
      </header>

      {steps.length > 0 && (
        <ol aria-label="What happens after you save" className="mb-6 flex flex-wrap items-center gap-2 list-none p-0 m-0">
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
      )}

      {notices}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <div className="min-w-0 flex flex-col gap-6">{children}</div>
        <aside className="min-w-0 lg:sticky lg:top-4">{rail}</aside>
      </div>
    </div>
  );
}

export function EditNotice({
  tone = 'warn',
  children,
  action,
}: {
  tone?: 'warn' | 'info';
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const style =
    tone === 'warn'
      ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
      : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300';
  return (
    <div role="status" className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-sm ${style}`}>
      <span className="min-w-0">{children}</span>
      {action}
    </div>
  );
}

export interface SummaryChange {
  label: string;
  from?: string;
  to?: string;
}

export interface SummaryAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export function EditSummaryRail({
  meta,
  changes,
  note,
  primary,
  secondary,
  onCancel,
  busy,
  busyLabel = 'Saving…',
}: {
  meta?: React.ReactNode;
  changes: SummaryChange[];
  note?: React.ReactNode;
  primary?: SummaryAction;
  secondary?: SummaryAction;
  onCancel: () => void;
  busy?: boolean;
  busyLabel?: string;
}) {
  return (
    <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Changes
          {changes.length > 0 && (
            <span className="ml-2 inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 text-xs font-semibold tabular-nums">
              {changes.length}
            </span>
          )}
        </h2>
        {meta}
      </div>
      {changes.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">No changes yet. Changed fields are listed here.</p>
      ) : (
        <ul className="flex flex-col gap-3 list-none p-0 m-0 max-h-[40vh] overflow-y-auto">
          {changes.map((c) => (
            <li key={c.label} className="text-sm min-w-0">
              <p className="font-semibold text-slate-900 dark:text-white">{c.label}</p>
              {c.from && <p className="font-mono text-xs text-slate-500 dark:text-slate-400 line-through break-all">{c.from}</p>}
              {c.to && <p className="font-mono text-xs text-amber-700 dark:text-amber-400 break-all">{c.to}</p>}
            </li>
          ))}
        </ul>
      )}
      {note && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {note}
        </div>
      )}
      {primary && (
        <button
          type="button"
          onClick={primary.onClick}
          disabled={primary.disabled || busy}
          className="h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-sm transition-colors disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        >
          {busy ? busyLabel : primary.label}
        </button>
      )}
      {secondary && (
        <button
          type="button"
          onClick={secondary.onClick}
          disabled={secondary.disabled || busy}
          className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {secondary.label}
        </button>
      )}
      <button
        type="button"
        onClick={onCancel}
        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        Cancel
      </button>
    </section>
  );
}
