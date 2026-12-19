'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, Check, ChevronDown, Copy } from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { auditLogsApi, AuditLog, unwrapItem } from '@/api';
import { BackButton } from '@/components/ui/BackButton';
import { toast } from '@/components/ui/Toast';
import { copyText } from '@/lib/clipboard';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getResourceHref(resourceType?: string, resourceId?: string): string | null {
  if (!resourceType || !resourceId) return null;
  const type = resourceType.toLowerCase();
  if (type === 'miniapp' && UUID_RE.test(resourceId)) return `/miniapps/${resourceId}`;
  if (type === 'user' || type === 'identity') return UUID_RE.test(resourceId) ? `/users/${resourceId}` : null;
  if (type === 'organization') return UUID_RE.test(resourceId) ? `/organizations/${resourceId}` : null;
  if (type === 'capability') return `/capabilities/${resourceId}`;
  if (type === 'capabilityproposal' || type === 'proposal') return `/capabilities/requests/${resourceId}`;
  if (type === 'superapprelease' || type === 'superapp') return '/releases';
  return null;
}

function getRoleBadgeClass(role?: string): string {
  const r = (role || '').toUpperCase();
  if (r === 'SUPER_ADMIN') {
    return 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60';
  }
  if (r === 'PLATFORM_ADMIN') {
    return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60';
  }
  if (r === 'ORG_ADMIN') {
    return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
}

function getActionBadgeClass(action?: string): string {
  const a = (action || '').toUpperCase();
  if (a.includes('DELETE') || a.includes('REJECT') || a.includes('FAIL') || a.includes('SUSPEND')) {
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60';
  }
  if (a.includes('APPROVE') || a.includes('PASS') || a.includes('CREATE') || a.includes('ACTIVATE')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60';
  }
  return 'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-950/40 dark:text-brand-300 dark:border-brand-800/60';
}

function formatValue(val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  return JSON.stringify(val);
}

interface ChangeRow {
  field: string;
  before: string;
  after: string;
}

function buildChangeRows(oldValue: any, newValue: any): ChangeRow[] {
  const oldObj = oldValue && typeof oldValue === 'object' && !Array.isArray(oldValue) ? oldValue : null;
  const newObj = newValue && typeof newValue === 'object' && !Array.isArray(newValue) ? newValue : null;

  if (!oldObj && !newObj) return [];

  const keys = Array.from(
    new Set([...Object.keys(oldObj || {}), ...Object.keys(newObj || {})]),
  );

  const rows: ChangeRow[] = [];
  for (const key of keys) {
    const b = formatValue(oldObj?.[key]);
    const a = formatValue(newObj?.[key]);
    if (oldObj && newObj && b === a) continue;
    rows.push({ field: key, before: b, after: a });
  }
  return rows;
}

export default function AuditLogDetailPage() {
  const params = useParams();
  const rawId =
    (typeof params?.id === 'string'
      ? params.id
      : Array.isArray(params?.id)
        ? params.id[0]
        : '') || '';

  const [log, setLog] = useState<AuditLog | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copiedField, setCopiedField] = useState<'id' | 'resource' | 'json' | null>(null);

  const fetchLog = useCallback(async () => {
    if (!rawId) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const res = await auditLogsApi.getById(rawId);
      setLog(unwrapItem<AuditLog>(res));
    } catch (err: any) {
      setError(err?.message || 'Audit event not found or inaccessible.');
      setLog(null);
    } finally {
      setIsLoading(false);
    }
  }, [rawId]);

  useEffect(() => {
    void fetchLog();
  }, [fetchLog]);

  const handleCopy = (text: string, key: 'id' | 'resource' | 'json') => {
    copyText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1800);
    toast.info('Copied to clipboard.', 'Copied');
  };

  const changeRows = useMemo(
    () => (log ? buildChangeRows(log.oldValue, log.newValue) : []),
    [log],
  );

  const rawPayload = useMemo(() => {
    if (!log) return null;
    const payload: Record<string, unknown> = {};
    if (log.oldValue !== undefined && log.oldValue !== null) payload.oldValue = log.oldValue;
    if (log.newValue !== undefined && log.newValue !== null) payload.newValue = log.newValue;
    if (log.metadata !== undefined && log.metadata !== null) payload.metadata = log.metadata;
    return Object.keys(payload).length > 0 ? JSON.stringify(payload, null, 2) : null;
  }, [log]);

  const actorName =
    log?.actorName ||
    log?.newValue?.owner?.name ||
    (log?.actorId === 'admin'
      ? 'System Administrator'
      : log?.actorId === 'system'
        ? 'System Engine'
        : 'Operator');

  const actorHref = log?.actorId && UUID_RE.test(log.actorId) ? `/users/${log.actorId}` : null;
  const resourceHref = getResourceHref(log?.resourceType, log?.resourceId);

  const formattedTime = log?.createdAt
    ? new Date(log.createdAt).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'medium',
      })
    : '—';

  return (
    <ProtectedRoute requiredPermission="audit_log:read">
      <div className="w-full min-w-0 space-y-5">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <BackButton href="/audit-logs" />
          <Link
            href="/audit-logs"
            className="hover:text-brand-600 dark:hover:text-brand-400 font-medium transition-colors"
          >
            Audit Logs
          </Link>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
          <span className="text-slate-700 dark:text-slate-300 font-semibold truncate">
            {log?.action || 'Event Inspector'}
          </span>
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white/60 dark:border-slate-800 dark:bg-slate-900/40" />
            <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white/60 dark:border-slate-800 dark:bg-slate-900/40" />
          </div>
        ) : !log ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Audit event not found
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {error || 'This audit record does not exist or you do not have permission to view it.'}
            </p>
            <Link
              href="/audit-logs"
              className="mt-4 inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Back to Audit Logs
            </Link>
          </div>
        ) : (
          <>
            {/* Summary Header Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${getActionBadgeClass(
                      log.action,
                    )}`}
                  >
                    {log.action}
                  </span>
                  <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                    {formattedTime}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopy(log.id, 'id')}
                  className="inline-flex items-center gap-1.5 self-start sm:self-auto text-xs font-mono tabular-nums text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  title="Copy Event ID"
                >
                  <span>ID: {log.id}</span>
                  {copiedField === 'id' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </button>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
                <div className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 block">Actor</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {actorHref ? (
                      <Link
                        href={actorHref}
                        className="font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
                      >
                        <span>{actorName}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-900 dark:text-white">{actorName}</span>
                    )}
                    {log.actorRole && (
                      <span
                        className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide border ${getRoleBadgeClass(
                          log.actorRole,
                        )}`}
                      >
                        {log.actorRole}
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-slate-500 dark:text-slate-400 break-all">
                    {log.actorEmail || log.actorId || '—'}
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 block">Resource</span>
                  <div className="flex items-center gap-1.5">
                    {resourceHref ? (
                      <Link
                        href={resourceHref}
                        className="font-semibold text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"
                      >
                        <span>{log.resourceType}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {log.resourceType || '—'}
                      </span>
                    )}
                  </div>
                  {log.resourceId ? (
                    <button
                      type="button"
                      onClick={() => handleCopy(log.resourceId!, 'resource')}
                      className="inline-flex items-center gap-1.5 font-mono text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer text-left break-all"
                      title="Copy Resource ID"
                    >
                      <span>{log.resourceId}</span>
                      {copiedField === 'resource' ? (
                        <Check className="h-3 w-3 shrink-0 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3 shrink-0 text-slate-400" />
                      )}
                    </button>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">—</span>
                  )}
                </div>

                <div className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 block">IP address</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 block">
                    {log.ipAddress || '—'}
                  </span>
                </div>

                <div className="space-y-1">
                  <span className="text-slate-500 dark:text-slate-400 block">User agent</span>
                  <span className="text-slate-700 dark:text-slate-300 block break-words leading-snug">
                    {log.userAgent || '—'}
                  </span>
                </div>
              </div>
            </section>

            {/* Changes / Diff Table */}
            {changeRows.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {log.oldValue ? 'Changes' : 'Recorded Values'}
                  </h2>
                  <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                    {changeRows.length} {changeRows.length === 1 ? 'field' : 'fields'}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-2.5 w-1/4">Field</th>
                        {log.oldValue && <th className="px-4 py-2.5 w-3/8">Before</th>}
                        <th className="px-5 py-2.5">{log.oldValue ? 'After' : 'Value'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {changeRows.map((row) => (
                        <tr key={row.field} className="align-top">
                          <td className="px-5 py-3 font-mono font-medium text-slate-700 dark:text-slate-300">
                            {row.field}
                          </td>
                          {log.oldValue && (
                            <td className="px-4 py-3 font-mono text-rose-600 dark:text-rose-400 break-words">
                              {row.before}
                            </td>
                          )}
                          <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100 break-words">
                            {row.after}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Collapsible Raw Payload */}
            {rawPayload && (
              <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setShowRawJson((prev) => !prev)}
                    aria-expanded={showRawJson}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-brand-600 dark:hover:text-brand-400 transition-colors cursor-pointer"
                  >
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${showRawJson ? 'rotate-180' : ''}`}
                    />
                    <span>Raw payload (JSON)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopy(rawPayload, 'json')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    {copiedField === 'json' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-slate-400" />
                        <span>Copy JSON</span>
                      </>
                    )}
                  </button>
                </div>

                {showRawJson && (
                  <div className="border-t border-slate-100 dark:border-slate-800 p-4">
                    <pre className="p-4 rounded-xl bg-slate-50 text-slate-800 border border-slate-200 dark:bg-slate-950/70 dark:text-slate-100 dark:border-slate-800 text-xs font-mono overflow-x-auto leading-relaxed">
                      {rawPayload}
                    </pre>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </ProtectedRoute>
  );
}
