'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { RegisterMiniAppButton } from '@/components/ui/RegisterMiniAppButton';
import { ArrowRightIcon, DevicePhoneIcon } from '@/components/ui/Icons';
import DownloadApkModal from '@/components/ui/DownloadApkModal';
import PreviewModal from '@/components/ui/PreviewModal';
import ReasonPromptModal, { ARCHIVE_QUICK_REASONS } from '@/components/ui/ReasonPromptModal';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import {
  Eye,
  Smartphone,
  Pencil,
  Trash2,
  PauseCircle,
  PlayCircle,
  Archive,
  RotateCcw,
} from 'lucide-react';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import {
  miniappsApi,
  organizationsApi,
  MiniApp,
  getOrganizationCode,
  getOrganizationFullName,
  unwrapData,
  unwrapMeta,
  PaginationMeta,
} from '@/api';
import { canPreviewSandbox, getMiniAppPhase } from '@/components/miniapp-detail/miniappActions';
import { AppStatusBadge, VersionStageBadge } from '@/components/miniapp-detail/MiniAppStatusBadges';
import { useAuth } from '@/lib/auth';
import { toast } from '@/components/ui/Toast';
import ActionMenu from '@/components/ui/ActionMenu';
import { PaginationProps } from '@/components/ui/Pagination';
import { DataTable, DataTableColumn, SortDirection } from '@/components/ui/DataTable';
import { getAvatarColor } from '@/components/forms/team/team.utils';
import { MINIAPP_TOPICS, useLiveRefresh } from '@/lib/realtime';

/**
 * MiniApp catalog. Search, filters, sorting and paging all run on the API and
 * live in the URL, so a filtered view can be shared and survives Back.
 */

const METHOD_LABEL: Record<string, string> = {
  WEBVIEW: 'WebView',
  FLUTTER_PACKAGE: 'Flutter',
  NATIVE_SDK: 'Native SDK',
  DEEP_LINK: 'Deep link',
};

/** Stage of an unreleased app's version (the `status` query); Released = has a live version. */
const LIFECYCLE_OPTIONS = [
  { value: 'ALL', label: 'Any stage' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'IN_REVIEW', label: 'In review' },
  { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'TESTING', label: 'Testing' },
  { value: 'TEST_PASSED', label: 'Test passed' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ACTIVE', label: 'Released' },
];

/** mini_apps.status (the `availability` query). */
const AVAILABILITY_OPTIONS = [
  { value: 'ALL', label: 'Any status' },
  { value: 'NOT_LIVE', label: 'Draft' },
  { value: 'LIVE', label: 'Live' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'ARCHIVED', label: 'Archived' },
];

const METHOD_OPTIONS = [
  { value: 'ALL', label: 'All integrations' },
  { value: 'WEBVIEW', label: 'WebView' },
  { value: 'FLUTTER_PACKAGE', label: 'Flutter package' },
  { value: 'NATIVE_SDK', label: 'Native SDK' },
  { value: 'DEEP_LINK', label: 'Deep link' },
];

/** Columns the API can sort by (sortBy keys of GET /mini-apps). */
const SORTABLE = ['name', 'organization', 'availability', 'updatedAt'] as const;
const DEFAULT_SORT = { key: 'updatedAt', dir: 'desc' as SortDirection };
const DEFAULT_LIMIT = 5;

type Scope = 'all' | 'mine';

interface ListState {
  page: number;
  limit: number;
  search: string;
  stage: string;
  availability: string;
  method: string;
  org: string;
  sort: string;
  dir: SortDirection;
  /** null: the role's default (all for admins). Not fixed at first render, when the role may still be loading. */
  scope: Scope | null;
}

function readState(params: URLSearchParams, defaultScope: Scope): ListState {
  const sort = params.get('sort') || DEFAULT_SORT.key;
  const dir = params.get('dir');
  return {
    page: Math.max(1, parseInt(params.get('page') || '1', 10) || 1),
    limit: Math.max(1, parseInt(params.get('limit') || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT),
    search: params.get('q') || '',
    stage: params.get('stage') || 'ALL',
    availability: params.get('availability') || 'ALL',
    method: params.get('method') || 'ALL',
    org: params.get('org') || 'ALL',
    sort: (SORTABLE as readonly string[]).includes(sort) ? sort : DEFAULT_SORT.key,
    dir: dir === 'asc' || dir === 'desc' ? dir : DEFAULT_SORT.dir,
    scope: params.get('scope') === 'mine' || params.get('scope') === 'all' ? (params.get('scope') as Scope) : null,
  };
}

function writeState(s: ListState, defaultScope: Scope): string {
  const p = new URLSearchParams();
  if (s.page > 1) p.set('page', String(s.page));
  if (s.limit !== DEFAULT_LIMIT) p.set('limit', String(s.limit));
  if (s.search.trim()) p.set('q', s.search.trim());
  if (s.stage !== 'ALL') p.set('stage', s.stage);
  if (s.availability !== 'ALL') p.set('availability', s.availability);
  if (s.method !== 'ALL') p.set('method', s.method);
  if (s.org !== 'ALL') p.set('org', s.org);
  if (s.sort !== DEFAULT_SORT.key || s.dir !== DEFAULT_SORT.dir) {
    p.set('sort', s.sort);
    p.set('dir', s.dir);
  }
  if (s.scope && s.scope !== defaultScope) p.set('scope', s.scope);
  return p.toString();
}

/** "3h ago", "2d ago", then a date. The full timestamp is in the title. */
function relativeTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

type Dot = 'ok' | 'bad' | 'busy' | 'none';
const DOT_CLASS: Record<Dot, string> = {
  ok: 'bg-brand-500',
  bad: 'bg-rose-500',
  busy: 'bg-sky-500 animate-pulse',
  none: 'bg-slate-300 dark:bg-slate-600',
};

function scanState(app: MiniApp): { dot: Dot; label: string } {
  const v = String((app as any).validationStatus || '').toUpperCase();
  if (v === 'PASSED') return { dot: 'ok', label: 'Scan passed' };
  if (v === 'FAILED') return { dot: 'bad', label: 'Scan failed' };
  if (v === 'RUNNING' || v === 'PENDING' || v === 'QUEUED') return { dot: 'busy', label: 'Scanning' };
  return { dot: 'none', label: 'Not scanned' };
}

function buildState(app: MiniApp): { dot: Dot; label: string } {
  const b = String((app as any).buildStatus || '').toUpperCase();
  if (b === 'FAILED') return { dot: 'bad', label: 'Build failed' };
  if (b === 'BUILDING' || b === 'RUNNING' || b === 'QUEUED') return { dot: 'busy', label: 'Building' };
  if (b === 'COMPLETED' || b === 'SUCCESS' || b === 'PASSED') return { dot: 'ok', label: 'Build ok' };
  return { dot: 'none', label: 'No build' };
}

function openIssues(app: MiniApp): { count: number; severe: boolean } {
  const open = ((app as any).issues || []).filter(
    (i: any) => !['RESOLVED', 'CLOSED', 'DISMISSED'].includes(String(i?.status || '').toUpperCase()),
  );
  return {
    count: open.length,
    severe: open.some((i: any) => ['CRITICAL', 'HIGH'].includes(String(i?.severity || '').toUpperCase())),
  };
}

function AppOwnerCell({ name, email }: { name: string; email: string }) {
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  if (!name && !email) {
    return <span className="text-xs text-slate-400 dark:text-slate-500">-</span>;
  }

  const displayName = name || email;
  const initials = displayName
    .split(' ')
    .map((n: string) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleMouseEnter = () => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setTooltipPos({
      x: rect.left,
      y: rect.top,
    });
  };

  const handleMouseLeave = () => {
    setTooltipPos(null);
  };

  return (
    <div
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="flex items-center gap-2 min-w-0 max-w-full cursor-default py-0.5 group"
    >
      <div
        aria-hidden="true"
        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 shadow-2xs ${getAvatarColor(
          displayName,
        )}`}
      >
        {initials}
      </div>
      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate min-w-0">
        {displayName}
      </span>

      {tooltipPos && typeof document !== 'undefined' && createPortal(
        <div
          style={{
            position: 'fixed',
            left: `${tooltipPos.x}px`,
            top: `${tooltipPos.y - 8}px`,
            transform: 'translateY(-100%)',
          }}
          className="z-[9999] pointer-events-none px-3 py-2 rounded-xl bg-slate-900/95 dark:bg-slate-800/95 text-white shadow-xl backdrop-blur-md border border-slate-700/60 dark:border-slate-600/60 text-xs animate-in fade-in zoom-in-95 duration-150 min-w-[150px] max-w-[260px]"
        >
          <div className="flex items-center gap-2 mb-1 pb-1 border-b border-slate-700/60 dark:border-slate-700/80">
            <div
              className={`w-4 h-4 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${getAvatarColor(
                displayName,
              )}`}
            >
              {initials}
            </div>
            <span className="font-semibold text-white truncate text-xs">
              {name || 'Owner'}
            </span>
          </div>
          {email && (
            <span className="block text-xs text-slate-300 dark:text-slate-300 font-mono truncate select-all">
              {email}
            </span>
          )}
          <div className="absolute top-full left-4 -mt-px w-0 h-0 border-x-4 border-x-transparent border-t-4 border-t-slate-900/95 dark:border-t-slate-800/95" />
        </div>,
        document.body,
      )}
    </div>
  );
}

function StateLine({ dot, label }: { dot: Dot; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 min-w-0" title={label}>
      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT_CLASS[dot]}`} />
      <span className="truncate">{label}</span>
    </span>
  );
}

function MiniAppsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { role, hasRole, can } = useAuth();
  const confirm = useConfirm();

  // Admins choose between every app in their reach and their own; everyone
  // else always sees the apps they own or collaborate on.
  const isPlatformAdmin = hasRole('SUPER_ADMIN');
  const isAdmin = isPlatformAdmin || hasRole('ORG_ADMIN');
  const defaultScope: Scope = isAdmin ? 'all' : 'mine';

  const [state, setState] = useState<ListState>(() => readState(searchParams, defaultScope));
  // Only admins choose; everyone else always sees their own and shared apps
  const scope: Scope = isAdmin ? (state.scope ?? 'all') : 'mine';
  const [searchInput, setSearchInput] = useState(state.search);
  const [apps, setApps] = useState<MiniApp[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [orgOptions, setOrgOptions] = useState<{ value: string; label: string }[]>([]);
  const [apkVersion, setApkVersion] = useState<string | null>(null);
  const [previewApp, setPreviewApp] = useState<MiniApp | null>(null);
  const [reasonModal, setReasonModal] = useState<{
    app: MiniApp;
    action: 'suspend' | 'archive' | 'request-archive' | 'delete-permanently';
  } | null>(null);
  const [isActionSubmitting, setIsActionSubmitting] = useState(false);

  // Any change other than paging returns to page 1
  const update = useCallback((patch: Partial<ListState>) => {
    setState((prev) => ({ ...prev, page: 1, ...patch }));
  }, []);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== state.search) update({ search: searchInput });
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, state.search, update]);

  // State -> URL (replace: filter changes are not history entries)
  useEffect(() => {
    const qs = writeState(state, defaultScope);
    const target = qs ? `${pathname}?${qs}` : pathname;
    if (window.location.pathname + window.location.search !== target) {
      window.history.replaceState(null, '', target);
    }
  }, [state, defaultScope, pathname]);

  // URL -> state on Back / Forward
  useEffect(() => {
    const onPop = () => {
      const next = readState(new URLSearchParams(window.location.search), defaultScope);
      setState(next);
      setSearchInput(next.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [defaultScope]);

  // Organization filter: platform admin only (everyone else sees one organization)
  useEffect(() => {
    if (!isPlatformAdmin) return;
    organizationsApi
      .getAll({ limit: 100 })
      .then((res) => {
        const orgs = unwrapData<any>(res);
        setOrgOptions([
          { value: 'ALL', label: 'All organizations' },
          ...orgs.map((o: any) => ({ value: o.id, label: o.code || o.name })),
        ]);
      })
      .catch(() => setOrgOptions([]));
  }, [isPlatformAdmin]);

  const fetchApps = useCallback(async (quiet?: boolean) => {
    if (quiet !== true) setIsLoading(true);
    setFetchError(null);
    try {
      const params: Record<string, any> = {
        page: state.page,
        limit: state.limit,
        mine: scope === 'mine',
        sortBy: state.sort,
        sortOrder: state.dir === 'asc' ? 'ASC' : 'DESC',
      };
      if (state.search.trim()) params.search = state.search.trim();
      if (state.stage !== 'ALL') params.status = state.stage;
      if (state.availability !== 'ALL') {
        params.availability = state.availability;
      } else {
        params.includeArchived = true;
      }
      if (state.method !== 'ALL') params.integrationMethod = state.method;
      if (state.org !== 'ALL') params.organizationId = state.org;

      const res = await miniappsApi.getAll(params);
      setApps(unwrapData<MiniApp>(res));
      setMeta(unwrapMeta(res) ?? null);
    } catch (error: any) {
      const msg = error?.message || 'Could not load MiniApps';
      setFetchError(msg);
      toast.error(msg, 'Load failed');
    } finally {
      setIsLoading(false);
    }
  }, [state, scope]);
  useLiveRefresh([...MINIAPP_TOPICS, 'organization'], () => fetchApps(true));

  useEffect(() => {
    fetchApps();
  }, [fetchApps, role]);

  const handleDeleteMiniApp = useCallback(
    async (app: MiniApp) => {
      if (getMiniAppPhase(app as any) === 'archived') {
        setReasonModal({ app, action: 'delete-permanently' });
        return;
      }

      const confirmed = await confirm({
        title: 'Delete MiniApp',
        message: `Are you sure you want to permanently delete "${app.name}"? This action cannot be undone.`,
        confirmText: 'Delete MiniApp',
        cancelText: 'Cancel',
        confirmVariant: 'danger',
      });
      if (!confirmed) return;

      try {
        await miniappsApi.delete(app.id);
        toast.success(`MiniApp "${app.name}" deleted successfully`, 'Deleted');
        fetchApps();
      } catch (err: any) {
        toast.error(err?.message || 'Failed to delete MiniApp', 'Delete Failed');
      }
    },
    [confirm, fetchApps],
  );

  const handleConfirmLifecycle = useCallback(
    async (app: MiniApp, action: 'resume' | 'restore') => {
      const isResume = action === 'resume';
      const confirmed = await confirm({
        title: isResume ? 'Resume MiniApp' : 'Restore MiniApp',
        message: isResume
          ? `Resume "${app.name}"? It will become available in the SuperApp again.`
          : `Restore "${app.name}" from Archive back to Draft?`,
        confirmText: isResume ? 'Resume' : 'Restore to Draft',
        cancelText: 'Cancel',
        confirmVariant: 'primary',
      });
      if (!confirmed) return;

      try {
        await miniappsApi.triggerAction(app.id, action);
        toast.success(
          isResume
            ? `MiniApp "${app.name}" resumed`
            : `MiniApp "${app.name}" restored to Draft`,
          'Updated',
        );
        fetchApps();
      } catch (err: any) {
        toast.error(err?.message || `Failed to ${action} MiniApp`, 'Action Failed');
      }
    },
    [confirm, fetchApps],
  );

  const handleReasonLifecycleSubmit = useCallback(
    async (reason: string, checked: boolean) => {
      if (!reasonModal) return;
      const { app, action } = reasonModal;
      if (action === 'delete-permanently') {
        const expected = (app.appId || '').trim();
        if (!expected || reason.trim() !== expected) {
          toast.error(`Type the App ID (${expected || app.id}) to confirm permanent delete.`, 'App ID Mismatch');
          return;
        }
        setIsActionSubmitting(true);
        try {
          await miniappsApi.delete(app.id, reason.trim());
          toast.success(`MiniApp "${app.name}" permanently deleted`, 'Deleted');
          setReasonModal(null);
          fetchApps();
        } catch (err: any) {
          toast.error(err?.message || 'Failed to delete MiniApp', 'Delete Failed');
        } finally {
          setIsActionSubmitting(false);
        }
        return;
      }

      setIsActionSubmitting(true);
      try {
        await miniappsApi.triggerAction(
          app.id,
          action,
          reason,
          action === 'suspend' && checked ? { requestArchive: true } : undefined,
        );
        const label =
          action === 'suspend'
            ? 'suspended'
            : action === 'archive'
              ? 'archived'
              : 'archive requested';
        toast.success(`MiniApp "${app.name}" ${label}`, 'Updated');
        setReasonModal(null);
        fetchApps();
      } catch (err: any) {
        toast.error(err?.message || `Failed to ${action} MiniApp`, 'Action Failed');
      } finally {
        setIsActionSubmitting(false);
      }
    },
    [reasonModal, fetchApps],
  );

  const getActionItems = useCallback(
    (app: MiniApp) => {
      const phase = getMiniAppPhase(app as any);
      const status = (app.status || '').toUpperCase();
      const availability = (app.availabilityStatus || '').toUpperCase();
      const canUpdate = can('miniapp:update') && status !== 'ARCHIVED';
      const canSuspend = can('miniapp:suspend');
      const canSuspendApp =
        canSuspend &&
        (phase === 'live' ||
          phase === 'testing' ||
          phase === 'test-passed' ||
          (phase === 'approved' && status === 'APPROVED') ||
          (phase === 'review' && availability === 'PRODUCTION'));
      const canResumeApp = canSuspend && phase === 'suspended';
      const canArchiveApp =
        isPlatformAdmin && phase !== 'archived' && !['DRAFT', 'REJECTED'].includes(status);
      const canRequestArchive =
        !isPlatformAdmin && canSuspend && phase === 'suspended' && !(app as any).archiveRequest;
      const canRestoreApp = isPlatformAdmin && phase === 'archived';
      const isDeletable =
        can('miniapp:delete') &&
        (['DRAFT', 'REJECTED'].includes(status) || (phase === 'archived' && isPlatformAdmin));

      return [
        {
          label: 'View',
          href: `/miniapps/${app.id}`,
          icon: <Eye className="w-4 h-4 text-slate-400" />,
        },
        {
          label: 'Sandbox Preview',
          hidden: !canPreviewSandbox(app as any, phase),
          icon: <Smartphone className="w-4 h-4 text-slate-400" />,
          onClick: () => setPreviewApp(app),
        },
        {
          label: 'Download test build',
          hidden: !['testing', 'test-passed', 'live'].includes(phase),
          icon: <DevicePhoneIcon className="w-4 h-4 text-slate-400" />,
          onClick: () =>
            setApkVersion(
              (app as any).activeTestVersion ||
                app.integrationConfig?.superAppTestVersion ||
                'v0.2.0',
            ),
        },
        {
          label: 'Edit info',
          href: `/miniapps/${app.id}/edit`,
          icon: <Pencil className="w-4 h-4 text-slate-400" />,
          divider: true,
          hidden: !canUpdate,
        },
        {
          label:
            phase === 'live'
              ? (app as any).pendingRevision
                ? 'Edit pending version'
                : 'Update environment'
              : 'Edit configuration',
          href: `/miniapps/${app.id}/environment`,
          icon: <Pencil className="w-4 h-4 text-slate-400" />,
          hidden: !canUpdate,
        },
        {
          label: 'Suspend MiniApp',
          variant: 'warning' as const,
          icon: <PauseCircle className="w-4 h-4 text-amber-500" />,
          divider: !canUpdate,
          hidden: !canSuspendApp,
          onClick: () => setReasonModal({ app, action: 'suspend' }),
        },
        {
          label: 'Resume MiniApp',
          variant: 'primary' as const,
          icon: <PlayCircle className="w-4 h-4 text-brand-500" />,
          divider: !canUpdate,
          hidden: !canResumeApp,
          onClick: () => handleConfirmLifecycle(app, 'resume'),
        },
        {
          label: 'Ask Super Admin to Archive',
          variant: 'warning' as const,
          icon: <Archive className="w-4 h-4 text-amber-500" />,
          hidden: !canRequestArchive,
          onClick: () => setReasonModal({ app, action: 'request-archive' }),
        },
        {
          label: 'Archive MiniApp',
          variant: 'danger' as const,
          icon: <Archive className="w-4 h-4 text-rose-500" />,
          divider: !canUpdate && !canSuspendApp && !canResumeApp,
          hidden: !canArchiveApp,
          onClick: () => setReasonModal({ app, action: 'archive' }),
        },
        {
          label: 'Restore to Draft',
          variant: 'primary' as const,
          icon: <RotateCcw className="w-4 h-4 text-brand-500" />,
          divider: true,
          hidden: !canRestoreApp,
          onClick: () => handleConfirmLifecycle(app, 'restore'),
        },
        {
          label: 'Delete MiniApp',
          variant: 'danger' as const,
          icon: <Trash2 className="w-4 h-4 text-rose-500" />,
          hidden: !isDeletable,
          onClick: () => handleDeleteMiniApp(app),
        },
      ];
    },
    [can, isPlatformAdmin, handleDeleteMiniApp, handleConfirmLifecycle],
  );

  const columns: DataTableColumn<MiniApp>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'App',
        width: 'w-[24%]',
        sortable: true,
        cell: (app) => {
          const methodLabel = METHOD_LABEL[app.integrationMethod || ''] || app.integrationMethod;
          return (
            <div className="flex items-center gap-3 min-w-0">
              <AppLogoAvatar logo={app.logo} name={app.name} size="md" />
              <div className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {app.name || '-'}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {app.appId}
                  </span>
                  {methodLabel && (
                    <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80">
                      {methodLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        key: 'organization',
        header: 'Org',
        width: 'w-[6%]',
        headerClassName: 'hidden md:table-cell',
        className: 'hidden md:table-cell whitespace-nowrap',
        sortable: true,
        cell: (app) => (
          <span
            title={getOrganizationFullName(app.organization)}
            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            {app.organizationCode || getOrganizationCode(app.organization)}
          </span>
        ),
      },
      {
        key: 'owner',
        header: 'App Owner',
        width: 'w-[13%]',
        headerClassName: 'hidden sm:table-cell',
        className: 'hidden sm:table-cell',
        sortable: true,
        cell: (app) => {
          const ownerObj = app.owner;
          const name = ownerObj?.name || app.ownerName || '';
          const email = ownerObj?.email || app.ownerEmail || '';
          return <AppOwnerCell name={name} email={email} />;
        },
      },
      {
        key: 'availability',
        header: 'Status',
        width: 'w-[9%]',
        className: 'whitespace-nowrap',
        sortable: true,
        cell: (app) => <AppStatusBadge app={app} />,
      },
      {
        key: 'stage',
        header: 'Stage',
        width: 'w-[13%]',
        className: 'whitespace-nowrap',
        sortable: false,
        cell: (app) => (
          <VersionStageBadge
            app={app}
            empty={<span className="text-xs text-slate-400">-</span>}
          />
        ),
      },
      {
        key: 'checks',
        header: 'Checks',
        width: 'w-[12%]',
        headerClassName: 'hidden lg:table-cell',
        className: 'hidden lg:table-cell',
        sortable: false,
        cell: (app) => (
          <div className="space-y-1 min-w-0">
            <StateLine {...scanState(app)} />
            <StateLine {...buildState(app)} />
          </div>
        ),
      },
      {
        key: 'issues',
        header: 'Issues',
        width: 'w-[7%]',
        headerClassName: 'hidden lg:table-cell',
        className: 'hidden lg:table-cell whitespace-nowrap',
        sortable: false,
        cell: (app) => {
          const { count, severe } = openIssues(app);
          if (count === 0) return <span className="text-xs text-slate-400">None</span>;
          return (
            <Link
              href={`/issues?appId=${app.id}`}
              onClick={(e) => e.stopPropagation()}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors hover:opacity-85 ${
                severe
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
              }`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${severe ? 'bg-rose-500' : 'bg-amber-500'}`} />
              {count} open
            </Link>
          );
        },
      },
      {
        key: 'version',
        header: 'Version',
        width: 'w-[8%]',
        headerClassName: 'hidden xl:table-cell',
        className: 'hidden xl:table-cell',
        sortable: false,
        cell: (app) => {
          const live = app.currentReleaseVersion;
          const test = (app as any).activeTestVersion;
          if (!live && !test) return <span className="text-xs text-slate-400">-</span>;
          return (
            <div className="text-xs font-mono text-slate-600 dark:text-slate-300 space-y-0.5">
              {live && <div title="Live version">{live}</div>}
              {test && test !== live && (
                <div className="text-slate-400" title="Version under test">
                  test {test}
                </div>
              )}
            </div>
          );
        },
      },
      {
        key: 'updatedAt',
        header: 'Updated',
        width: 'w-[6%]',
        headerClassName: 'hidden md:table-cell',
        className: 'hidden md:table-cell',
        sortable: true,
        cell: (app) => {
          const iso = app.updatedAt || app.createdAt;
          return (
            <span
              className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap"
              title={iso ? new Date(iso).toLocaleString() : undefined}
            >
              {relativeTime(iso)}
            </span>
          );
        },
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        width: 'w-12',
        className: 'text-right',
        sortable: false,
        cell: (app) => (
          <div onClick={(e) => e.stopPropagation()} className="flex justify-end">
            <ActionMenu
              ariaLabel={`Actions for ${app.name || 'MiniApp'}`}
              items={getActionItems(app)}
            />
          </div>
        ),
      },
    ],
    [getActionItems],
  );

  const filters = [
    {
      id: 'stage',
      label: 'Version stage',
      value: state.stage,
      options: LIFECYCLE_OPTIONS,
      onChange: (v: string) => update({ stage: v }),
      dropdownWidth: 'w-52',
    },
    {
      id: 'availability',
      label: 'Status',
      value: state.availability,
      options: AVAILABILITY_OPTIONS,
      onChange: (v: string) => update({ availability: v }),
      dropdownWidth: 'w-48',
    },
    {
      id: 'method',
      label: 'Integration',
      value: state.method,
      options: METHOD_OPTIONS,
      onChange: (v: string) => update({ method: v }),
      dropdownWidth: 'w-48',
    },
    ...(isPlatformAdmin && orgOptions.length > 1
      ? [
          {
            id: 'org',
            label: 'Organization',
            value: state.org,
            options: orgOptions,
            onChange: (v: string) => update({ org: v }),
            dropdownWidth: 'w-56',
          },
        ]
      : []),
  ];

  const isFiltered =
    state.search.trim() !== '' ||
    state.stage !== 'ALL' ||
    state.availability !== 'ALL' ||
    state.method !== 'ALL' ||
    state.org !== 'ALL';

  const pagination: PaginationProps = {
    currentPage: meta?.page || state.page,
    totalPages: meta?.totalPages || 1,
    totalItems: meta?.totalItems ?? apps.length,
    pageSize: meta?.limit || state.limit,
    onPageChange: (page: number) => setState((prev) => ({ ...prev, page })),
    onPageSizeChange: (limit: number) => update({ limit }),
    showPageSizeSelector: true,
    showTotal: true,
  };

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            MiniApps
          </h2>
          {isAdmin && (
            <div
              role="tablist"
              aria-label="Which MiniApps"
              className="mt-3 inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 text-xs"
            >
              {(['all', 'mine'] as Scope[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={scope === s}
                  onClick={() => update({ scope: s })}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    scope === s
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {s === 'mine' ? 'Mine' : isPlatformAdmin ? 'All' : 'Organization'}
                </button>
              ))}
            </div>
          )}
        </div>
        <RegisterMiniAppButton />
      </div>

      {fetchError ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Could not load MiniApps</p>
          <p className="text-xs text-slate-500 mt-1">{fetchError}</p>
          <button
            type="button"
            onClick={() => fetchApps()}
            className="mt-4 h-9 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <DataTable<MiniApp>
          fit
          data={apps}
          columns={columns}
          keyExtractor={(app) => app.id}
          loading={isLoading}
          loadingMessage="Loading..."
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Search name, App ID, organization or owner"
          filters={filters}
          isFiltered={isFiltered}
          onResetFilters={() => {
            setSearchInput('');
            update({ search: '', stage: 'ALL', availability: 'ALL', method: 'ALL', org: 'ALL' });
          }}
          totalItemsCount={meta?.totalItems ?? apps.length}
          manualSorting
          allowSortReset={false}
          sortBy={state.sort}
          sortDirection={state.dir}
          onSortChange={(key, dir) => update({ sort: key, dir })}
          emptyMessage={isFiltered ? 'No MiniApps match these filters' : 'No MiniApps yet'}
          emptySubMessage={isFiltered ? 'Change or reset the filters.' : 'Register a MiniApp to get started.'}
          paginationProps={pagination}
          onRowClick={(app) => router.push(`/miniapps/${app.id}`)}
          rowClassName="group cursor-pointer"
          renderMobileCard={(app) => {
            const phase = getMiniAppPhase(app as any);
            const iso = app.updatedAt || app.createdAt;
            return (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AppLogoAvatar logo={app.logo} name={app.name} size="md" />
                    <div className="min-w-0">
                      <span className="block font-bold text-slate-900 dark:text-slate-100 truncate text-sm">
                        {app.name || '-'}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                        <span className="font-mono">{app.appId}</span>
                        <span aria-hidden="true"> · </span>
                        {METHOD_LABEL[app.integrationMethod || ''] || app.integrationMethod}
                      </span>
                    </div>
                  </div>

                  <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                    <ActionMenu
                      ariaLabel={`Actions for ${app.name || 'MiniApp'}`}
                      items={getActionItems(app)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <AppStatusBadge app={app} showPrefix={true} />
                  <VersionStageBadge
                    app={app}
                    showPrefix={true}
                    empty={
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        -
                      </span>
                    }
                  />
                  {app.organization && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {app.organizationCode || getOrganizationCode(app.organization)}
                    </span>
                  )}
                  <span className="text-xs text-slate-400 dark:text-slate-500 ml-auto">
                    {relativeTime(iso)}
                  </span>
                </div>
              </div>
            );
          }}
        />
      )}

      <DownloadApkModal
        isOpen={apkVersion !== null}
        onClose={() => setApkVersion(null)}
        defaultVersion={apkVersion || 'v0.2.0'}
      />

      {reasonModal && (
        <ReasonPromptModal
          isOpen={true}
          title={
            reasonModal.action === 'suspend'
              ? 'Suspend MiniApp'
              : reasonModal.action === 'archive'
                ? 'Archive MiniApp'
                : reasonModal.action === 'delete-permanently'
                  ? 'Delete Permanently'
                  : 'Ask to Archive'
          }
          description={
            reasonModal.action === 'suspend'
              ? `"${reasonModal.app.name}" will be hidden from users at once and can no longer be opened. You can resume it later.`
              : reasonModal.action === 'archive'
                ? `"${reasonModal.app.name}" stops for good and is hidden from users. It stays on record with its App ID, and can be restored as a draft later.`
                : reasonModal.action === 'delete-permanently'
                  ? `Permanently delete "${reasonModal.app.name || reasonModal.app.appId}". This cannot be undone.`
                  : `A Super Admin will be asked to archive "${reasonModal.app.name}". It stays suspended until they decide.`
          }
          confirmText={
            reasonModal.action === 'suspend'
              ? 'Suspend Now'
              : reasonModal.action === 'archive'
                ? 'Archive'
                : reasonModal.action === 'delete-permanently'
                  ? 'Delete Permanently'
                  : 'Send Request'
          }
          confirmVariant={
            reasonModal.action === 'archive' || reasonModal.action === 'delete-permanently'
              ? 'danger'
              : 'warning'
          }
          placeholder={
            reasonModal.action === 'suspend'
              ? 'Why must this mini app be stopped now?'
              : reasonModal.action === 'delete-permanently'
                ? reasonModal.app.appId
                : 'Why should this mini app be archived?'
          }
          quickSuggestions={
            reasonModal.action === 'suspend'
              ? [
                  'Security issue reported; stopped while it is investigated',
                  'Partner breached the terms of service',
                  'Mini app is broken for users',
                  'Requested by the partner',
                ]
              : reasonModal.action === 'delete-permanently'
                ? []
                : ARCHIVE_QUICK_REASONS
          }
          checkboxLabel={
            reasonModal.action === 'suspend' && !isPlatformAdmin
              ? 'Also ask a Super Admin to archive it'
              : undefined
          }
          checkboxHint="A Super Admin decides. Archived mini apps stop for good but stay on record."
          audienceNote={
            reasonModal.action === 'delete-permanently'
              ? undefined
              : 'The reason is shown to the developer and in the activity log'
          }
          matchValue={reasonModal.action === 'delete-permanently' ? reasonModal.app.appId : undefined}
          inputLabel={reasonModal.action === 'delete-permanently' ? 'Type App ID to confirm' : undefined}
          isLoading={isActionSubmitting}
          onClose={() => setReasonModal(null)}
          onConfirm={handleReasonLifecycleSubmit}
        />
      )}

      {previewApp && (
        <PreviewModal
          isOpen={!!previewApp}
          onClose={() => setPreviewApp(null)}
          url={
            previewApp.integrationMethod === 'WEBVIEW'
              ? (previewApp as any).integrationConfigWebView?.productionUrl ||
                (previewApp as any).entryUrl ||
                ''
              : previewApp.integrationMethod === 'DEEP_LINK'
              ? (previewApp as any).integrationConfigDeepLink?.urlScheme ||
                (previewApp as any).integrationConfig?.urlScheme ||
                'app://open'
              : (previewApp as any).integrationConfigFlutter?.sourceType === 'GIT'
              ? (previewApp as any).integrationConfigFlutter?.gitUrl || ''
              : `${(process.env.NEXT_PUBLIC_NEXUS_URL || 'http://localhost:8081').replace(/\/+$/, '')}/repository/pub-group/api/packages/${(previewApp as any).integrationConfigFlutter?.packageName || previewApp.name}`
          }
          title={previewApp.name}
          version={
            (previewApp as any).activeTestVersion ||
            previewApp.integrationConfig?.superAppTestVersion ||
            (previewApp as any).integrationConfigFlutter?.packageVersion ||
            (previewApp as any).integrationConfigFlutter?.versionConstraint ||
            (previewApp as any).version ||
            'v1.0.0'
          }
          apkUrl={`/api/download-apk?type=test&version=${encodeURIComponent((previewApp as any).activeTestVersion || previewApp.integrationConfig?.superAppTestVersion || 'v0.0.1')}`}
          appId={previewApp.appId || previewApp.id}
          status={previewApp.status}
          buildCompletedAt={
            (previewApp as any).validationReport?.completedAt ||
            (previewApp as any).validationStages?.RELEASE_ASSEMBLY?.completedAt ||
            (previewApp as any).validationStages?.BUILD?.completedAt ||
            (previewApp as any).updatedAt
          }
          isFlutter={previewApp.integrationMethod === 'FLUTTER_PACKAGE'}
          packageName={
            (previewApp as any).integrationConfigFlutter?.packageName ||
            (previewApp as any).integrationConfig?.packageName ||
            previewApp.name
          }
          integrationMethod={previewApp.integrationMethod}
        />
      )}
    </div>
  );
}

export default function MiniAppsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading...</div>}>
      <MiniAppsContent />
    </Suspense>
  );
}
