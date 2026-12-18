'use client';

import React, { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { copyText } from '@/lib/clipboard';

export type DetailTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'muted';

const CHIP_TONES: Record<DetailTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  warning: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  danger: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  info: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  muted: 'bg-slate-100 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400',
};

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function DetailChip({
  tone = 'neutral',
  children,
}: {
  tone?: DetailTone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${CHIP_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function DetailSection({
  title,
  icon,
  action,
  children,
  className = '',
}: {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 px-5 py-4 dark:border-slate-800">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {icon ? (
            <span aria-hidden="true" className="inline-flex text-slate-400 dark:text-slate-500">
              {icon}
            </span>
          ) : null}
          {title}
        </h3>
        {action}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function DetailGrid({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <dl className={`grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 ${className}`}>
      {children}
    </dl>
  );
}

export function DetailField({
  label,
  value,
  children,
  fullWidth = false,
  mono = false,
}: {
  label: string;
  value?: React.ReactNode;
  children?: React.ReactNode;
  fullWidth?: boolean;
  mono?: boolean;
}) {
  const hasChildren = children !== undefined && children !== null;
  const empty =
    !hasChildren &&
    (value === undefined ||
      value === null ||
      (typeof value === 'string' && value.trim() === ''));

  return (
    <div className={fullWidth ? 'min-w-0 sm:col-span-2' : 'min-w-0'}>
      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
      <dd
        className={`mt-1 break-words text-sm leading-relaxed ${
          empty
            ? 'text-slate-400 dark:text-slate-500'
            : 'text-slate-900 dark:text-slate-100'
        } ${mono && !empty && !hasChildren ? 'font-mono text-xs' : ''}`}
      >
        {hasChildren ? children : empty ? '—' : value}
      </dd>
    </div>
  );
}

export function DetailText({ value }: { value?: string | null }) {
  const text = String(value ?? '').trim();
  if (!text) return <span className="text-slate-400 dark:text-slate-500">—</span>;
  return (
    <p className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {text}
    </p>
  );
}

function safeHref(value?: string | null): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  return /^(https?:\/\/|mailto:)/i.test(text) ? text : '';
}

export function LinkValue({
  href,
  label,
}: {
  href?: string | null;
  label?: string;
}) {
  const text = String(href ?? '').trim();
  if (!text) return <span className="text-slate-400 dark:text-slate-500">—</span>;

  const safe = safeHref(text);
  if (!safe) {
    return <span className="break-all text-sm text-slate-700 dark:text-slate-300">{text}</span>;
  }

  const isMail = safe.toLowerCase().startsWith('mailto:');
  return (
    <a
      href={safe}
      target={isMail ? undefined : '_blank'}
      rel={isMail ? undefined : 'noopener noreferrer'}
      title={safe}
      className="inline-flex max-w-full items-center gap-1.5 text-sm text-brand-700 hover:underline focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-brand-300"
    >
      <span className="break-all">{label || text}</span>
      {!isMail ? <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
    </a>
  );
}

export function CopyableValue({
  value,
  mono = true,
}: {
  value?: string | number | null;
  mono?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const text = String(value ?? '').trim();
  if (!text) return <span className="text-slate-400 dark:text-slate-500">—</span>;

  const copy = () => {
    copyText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <span className={`break-all ${mono ? 'font-mono text-xs' : 'text-sm'}`}>{text}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? 'Copied' : 'Copy value'}
        title={copied ? 'Copied' : 'Copy'}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>
    </span>
  );
}

export function MaskedValue({ value }: { value?: string | null }) {
  const text = String(value ?? '').trim();
  if (!text) return <span className="text-slate-400 dark:text-slate-500">—</span>;
  const masked =
    text.length <= 10 ? '••••••••' : `${text.slice(0, 6)}••••••••${text.slice(-4)}`;
  return (
    <span
      className="font-mono text-xs text-slate-700 dark:text-slate-300"
      title="Hidden for security"
    >
      {masked}
    </span>
  );
}
