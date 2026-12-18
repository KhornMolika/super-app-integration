'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { RegisterMiniAppButton } from '@/components/ui/RegisterMiniAppButton';
import { ArrowRightIcon } from '@/components/ui/Icons';
import PreviewModal from '@/components/ui/PreviewModal';
import ReasonPromptModal, { ARCHIVE_QUICK_REASONS } from '@/components/ui/ReasonPromptModal';
import StructuredReviewDecisionModal, {
  type StructuredReviewDecisionPayload,
} from '@/components/ui/StructuredReviewDecisionModal';
import SubmissionModal, { type SubmissionModalState } from '@/components/ui/SubmissionModal';
import { useConfirm } from '@/components/ui/ConfirmationProvider';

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
import { getMiniAppPhase } from '@/components/miniapp-detail/miniappActions';
import {
  EXTRA_NAV_ICONS,
  MINIAPP_ACTION_META,
  hasAllowedActionsPayload,
  listedActionEntries,
} from '@/components/miniapp-actions/miniAppActionCatalog';
import {
  AppStatusBadge,
  RunActivityBadge,
  VersionStageBadge,
} from '@/components/miniapp-detail/MiniAppStatusBadges';
import { miniAppVersionLines } from '@/lib/miniapp-version-display';
import { useAuth } from '@/lib/auth';
import { toast } from '@/components/ui/Toast';
import ActionMenu, { type ActionMenuItem } from '@/components/ui/ActionMenu';
import { PaginationProps } from '@/components/ui/Pagination';
import { DataTable, DataTableColumn, SortDirection } from '@/components/ui/DataTable';
import { MINIAPP_TOPICS, forMiniApp, useLiveRefresh } from '@/lib/realtime';
import { miniAppPath } from '@/lib/miniapp-routes';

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

const METHOD_BADGE: Record<string, { badge: string; dot: string }> = {
  WEBVIEW: {
    badge: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-400 border-sky-200 dark:border-sky-500/30',
    dot: 'bg-sky-500',
  },
  FLUTTER_PACKAGE: {
    badge: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30',
    dot: 'bg-indigo-500',
  },
  NATIVE_SDK: {
    badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30',
    dot: 'bg-emerald-500',
  },
  DEEP_LINK: {
    badge: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
    dot: 'bg-amber-500',
  },
};

const DEFAULT_METHOD_BADGE = {
  badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/80',
  dot: 'bg-slate-400',
};

/** Stage of an unreleased app's version (the `status` query); Released = has a live version. */
const LIFECYCLE_OPTIONS = [
  { value: 'ALL', label: 'Any stage' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_REVIEW', label: 'Pending review' },
  { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
  { value: 'TESTING', label: 'Testing' },
  { value: 'READY_TO_PUBLISH', label: 'Ready to publish' },
  { value: 'ACTIVE', label: 'Active' },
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
const DEFAULT_LIMIT = 10;

type ConfirmedActionKey =
  | 'submit'
  | 'approve'
  | 'revertToDraft'
  | 'passTesting'
  | 'failTesting'
  | 'rebuildTestBuild'
  | 'publishRevision'
  | 'activate'
  | 'resume'
  | 'restore';

const CONFIRMED_ACTIONS: Record<
  ConfirmedActionKey,
  {
    route: string;
    title: string;
    message: string;
    confirmText: string;
    success: string;
    variant?: 'primary' | 'danger' | 'warning';
  }
> = {
  submit: {
    route: 'submit',
    title: 'Submit for Review',
    message: 'Submit this draft version for review? It will be locked for editing until review finishes.',
    confirmText: 'Submit for Review',
    success: 'submitted for review',
  },
  approve: {
    route: 'approve',
    title: 'Approve MiniApp',
    message: 'Approve the pending version? Approval finishes review and moves it to testing or ready to publish.',
    confirmText: 'Approve',
    success: 'approved',
  },
  revertToDraft: {
    route: 'revert-to-draft',
    title: 'Revert to Draft',
    message: 'Revert this version to DRAFT? Its content and review feedback are kept.',
    confirmText: 'Revert to Draft',
    success: 'reverted to draft',
  },
  passTesting: {
    route: 'pass-testing',
    title: 'Pass Testing',
    message: 'Confirm the test build works? The MiniApp can then be prepared for release.',
    confirmText: 'Pass Testing',
    success: 'marked testing as passed',
  },
  failTesting: {
    route: 'fail-testing',
    title: 'Fail Testing',
    message: 'Mark testing as failed and return this version to DRAFT so you can fix it and submit again?',
    confirmText: 'Fail Testing',
    success: 'marked testing as failed and returned to draft',
    variant: 'warning',
  },
  rebuildTestBuild: {
    route: 'start-testing',
    title: 'Rebuild Test Build',
    message: 'Trigger a new SuperApp test build for this MiniApp?',
    confirmText: 'Rebuild Test Build',
    success: 'test build triggered',
  },
  publishRevision: {
    route: 'publish-revision',
    title: 'Publish Revision',
    message: 'Publish the staged revision to production? The live MiniApp updates immediately.',
    confirmText: 'Publish Revision',
    success: 'revision published',
  },
  activate: {
    route: 'activate',
    title: 'Activate MiniApp',
    message: 'Activate this MiniApp? This makes the approved version available to users.',
    confirmText: 'Activate',
    success: 'activated',
  },
  resume: {
    route: 'resume',
    title: 'Resume MiniApp',
    message: 'Resume this MiniApp and make it available to users again?',
    confirmText: 'Resume',
    success: 'resumed',
  },
  restore: {
    route: 'restore',
    title: 'Restore MiniApp',
    message: 'Restore this MiniApp as a draft? It must be submitted for review again.',
    confirmText: 'Restore',
    success: 'restored as a draft',
  },
};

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

/** "5mn ago", "3h ago", "2d ago", then a date. The full timestamp is in the title. */
function relativeTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}mn ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function MiniAppsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { role, hasRole } = useAuth();
  const confirm = useConfirm();

  // Admins choose between every app in their reach and their own; everyone
  // else always sees the apps they own or collaborate on.
  const isPlatformAdmin = hasRole('SUPER_ADMIN') || hasRole('PLATFORM_ADMIN');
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
  const [previewApp, setPreviewApp] = useState<MiniApp | null>(null);
  const [reasonModal, setReasonModal] = useState<{
    app: MiniApp;
    action: 'suspend' | 'archive' | 'request-archive' | 'delete-permanently';
  } | null>(null);
  const [reviewDecisionModal, setReviewDecisionModal] = useState<{
    app: MiniApp;
    mode: 'request-changes' | 'reject' | 'fail-testing';
  } | null>(null);
  const [isActionSubmitting, setIsActionSubmitting] = useState(false);
  const [scanModal, setScanModal] = useState<SubmissionModalState>({
    isOpen: false,
    status: 'loading',
  });
  const [watchingScanId, setWatchingScanId] = useState<string | null>(null);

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

  // Submit for review starts a security scan: keep the progress modal open
  // until the scan settles, then show its result.
  const checkScanProgress = useCallback(async () => {
    if (!watchingScanId) return;
    try {
      const appData = await miniappsApi.getById(watchingScanId);
      if (!appData) return;
      setScanModal((prev) => ({
        ...prev,
        stages: appData.validationStages ?? prev.stages,
        securityChecks: appData.securityChecks ?? prev.securityChecks,
        integrationMethod: appData.integrationMethod ?? prev.integrationMethod,
      }));

      const statusUpper = String(appData.status || '').toUpperCase();
      const valStatusUpper = String(appData.validationStatus || '').toUpperCase();
      if (
        statusUpper === 'PROCESSING' ||
        ['RUNNING', 'QUEUED', 'PENDING'].includes(valStatusUpper)
      ) {
        return;
      }

      const hasValidationErrors =
        valStatusUpper === 'FAILED' ||
        (appData.validationErrors && Object.keys(appData.validationErrors).length > 0) ||
        (Array.isArray(appData.issues) && appData.issues.length > 0);

      setWatchingScanId(null);
      setScanModal((prev) => ({
        ...prev,
        isOpen: true,
        status: valStatusUpper === 'FAILED' || hasValidationErrors ? 'error' : 'success',
        message:
          valStatusUpper === 'FAILED' || hasValidationErrors
            ? 'Security audit identified blocking issues. Please review and resolve the flagged violations.'
            : undefined,
        errors: appData.validationErrors,
        stages: appData.validationStages ?? prev.stages,
        securityChecks: appData.securityChecks ?? prev.securityChecks,
      }));
      fetchApps(true);
    } catch {
      // Keep waiting; the next live event or timeout tries again.
    }
  }, [watchingScanId, fetchApps]);

  useLiveRefresh(forMiniApp([watchingScanId], ['miniapp', 'scan', 'issue']), checkScanProgress, {
    enabled: Boolean(watchingScanId),
    debounceMs: 250,
  });

  useEffect(() => {
    if (!watchingScanId) return;
    void checkScanProgress();
    const limit = setTimeout(() => {
      setWatchingScanId(null);
      setScanModal((prev) => ({
        ...prev,
        isOpen: true,
        status: 'error',
        message: 'Validation timed out.',
      }));
    }, 300000);
    return () => clearTimeout(limit);
  }, [watchingScanId, checkScanProgress]);

  const handleDeleteMiniApp = useCallback(
    async (app: MiniApp) => {
      const confirmed = await confirm({
        title: 'Delete MiniApp',
        message: `Are you sure you want to delete "${app.name}"? This action cannot be undone.`,
        confirmText: 'Delete App',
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

  const handleDeleteRevision = useCallback(
    async (app: MiniApp) => {
      const confirmed = await confirm({
        title: 'Delete revision',
        message: `Delete the pending DRAFT revision of "${app.name}"? Its changes are removed; the live version stays active.`,
        confirmText: 'Delete revision',
        cancelText: 'Cancel',
        confirmVariant: 'danger',
      });
      if (!confirmed) return;

      setIsActionSubmitting(true);
      try {
        await miniappsApi.triggerAction(app.id, 'delete-revision');
        toast.success(`Pending revision of "${app.name}" deleted.`, 'Deleted');
        fetchApps();
      } catch (err: any) {
        toast.error(err?.message || 'Failed to delete revision', 'Delete failed');
      } finally {
        setIsActionSubmitting(false);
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

  const handleStructuredReviewSubmit = useCallback(
    async (payload: StructuredReviewDecisionPayload) => {
      if (!reviewDecisionModal) return;
      const { app, mode } = reviewDecisionModal;
      setIsActionSubmitting(true);
      try {
        const res = await miniappsApi.triggerAction(
          app.id,
          mode,
          payload as unknown as Record<string, unknown>,
        );
        toast.success(
          res?.message ||
            (mode === 'reject'
              ? `MiniApp "${app.name}" rejected.`
              : mode === 'fail-testing'
                ? `Testing marked as failed for MiniApp "${app.name}".`
                : `Changes requested for MiniApp "${app.name}".`),
          'Review Updated',
        );
        setReviewDecisionModal(null);
        fetchApps();
      } catch (err: any) {
        toast.error(err?.message || 'Failed to submit review decision.', 'Action Failed');
      } finally {
        setIsActionSubmitting(false);
      }
    },
    [reviewDecisionModal, fetchApps],
  );

  const runConfirmedAction = useCallback(
    async (app: MiniApp, key: ConfirmedActionKey) => {
      const config = CONFIRMED_ACTIONS[key];
      const confirmed = await confirm({
        title: config.title,
        message: config.message,
        confirmText: config.confirmText,
        cancelText: 'Cancel',
        confirmVariant: config.variant || 'primary',
      });
      if (!confirmed) return;
      setIsActionSubmitting(true);
      try {
        await miniappsApi.triggerAction(app.id, config.route);
        if (key === 'submit') {
          setScanModal({
            isOpen: true,
            status: 'loading',
            createdId: app.id,
            integrationMethod: app.integrationMethod,
            securityChecks: app.securityChecks,
            stages: app.validationStages,
          });
          setWatchingScanId(app.id);
        } else {
          toast.success(`MiniApp "${app.name}" ${config.success}.`, 'Updated');
        }
        fetchApps();
      } catch (err: any) {
        toast.error(err?.message || `Failed to ${config.confirmText.toLowerCase()} MiniApp`, 'Action Failed');
      } finally {
        setIsActionSubmitting(false);
      }
    },
    [confirm, fetchApps],
  );

  /**
   * Row actions come from the server payload only. This function decides
   * labels, ordering and which handler opens, never whether an action exists.
   */
  const getActionItems = useCallback(
    (app: MiniApp): ActionMenuItem[] => {
      const path = miniAppPath(app);
      if (!hasAllowedActionsPayload(app)) {
        const ViewIcon = MINIAPP_ACTION_META.view.icon;
        return [{ label: 'View', href: path, icon: <ViewIcon className="h-4 w-4" /> }];
      }

      const items: ActionMenuItem[] = [];
      let previousGroup = '';
      let extrasAdded = false;
      const addContextItems = () => {
        if (extrasAdded) return;
        extrasAdded = true;
        const phase = String(app.allowedActions?.phase || '').toUpperCase();
        if (phase === 'CHANGES-REQUESTED') {
          const Icon = EXTRA_NAV_ICONS.feedback;
          items.push({
            label: 'View feedback',
            href: miniAppPath(app, '/remediation'),
            icon: <Icon className="h-4 w-4" />,
            variant: 'warning',
          });
        }
      };
      for (const { key, enabled, reason } of listedActionEntries(app)) {
        const meta = MINIAPP_ACTION_META[key];
        const Icon = meta.icon;
        const divider =
          Boolean(previousGroup) &&
          previousGroup !== meta.group &&
          (meta.group === 'manage' || meta.group === 'danger');
        previousGroup = meta.group;
        const item: ActionMenuItem = {
          label: meta.label,
          icon: <Icon className="h-4 w-4" />,
          title: reason,
          variant: meta.tone,
          divider,
          disabled: !enabled,
        };

        if (enabled) {
          if (key === 'view') {
            item.href = path;
          } else if (key === 'edit') {
            const requestNewVersion = app.allowedActions?.edit?.config === 'new-version';
            if (requestNewVersion) {
              item.label = 'Request new version';
            }
            item.href = `/miniapps/register?draftId=${encodeURIComponent(app.id)}`;
          } else if (key === 'sandbox' || key === 'downloadTestApk') {
            item.onClick = () => setPreviewApp(app);
          } else if (key === 'deleteRevision') {
            item.onClick = () => handleDeleteRevision(app);
          } else if (key === 'requestChanges') {
            item.onClick = () =>
              setReviewDecisionModal({ app, mode: 'request-changes' });
          } else if (key === 'failTesting') {
            item.onClick = isPlatformAdmin
              ? () => setReviewDecisionModal({ app, mode: 'fail-testing' })
              : () => runConfirmedAction(app, 'failTesting');
          } else if (key === 'decideArchive') {
            item.href = path;
          } else if (
            key === 'requestRollback' ||
            key === 'cancelRollbackRequest' ||
            key === 'decideRollback' ||
            key === 'rollback'
          ) {
            item.href = miniAppPath(app, '?tab=versions');
          } else if (key === 'suspend') {
            item.onClick = () => setReasonModal({ app, action: 'suspend' });
          } else if (key === 'requestArchive') {
            item.onClick = () => setReasonModal({ app, action: 'request-archive' });
          } else if (key === 'archive') {
            item.onClick = () => setReasonModal({ app, action: 'archive' });
          } else if (key === 'purge') {
            item.onClick = () => setReasonModal({ app, action: 'delete-permanently' });
          } else if (key === 'deleteApp') {
            item.onClick = () => handleDeleteMiniApp(app);
          } else if (key in CONFIRMED_ACTIONS) {
            item.onClick = () => runConfirmedAction(app, key as ConfirmedActionKey);
          } else {
            item.href = path;
          }
        }

        items.push(item);
        if (key === 'view') addContextItems();
      }
      addContextItems();

      return items;
    },
    [handleDeleteMiniApp, handleDeleteRevision, isPlatformAdmin, runConfirmedAction],
  );

  const columns: DataTableColumn<MiniApp>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'MiniApp Name',
        width: isPlatformAdmin ? 'w-[22%]' : 'w-[28%]',
        cell: (app) => (
          <div className="flex items-center gap-3 min-w-0">
            <AppLogoAvatar logo={app.logo} name={app.name} size="md" />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {app.name || '-'}
              </div>
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate" title={app.appId}>
                {app.appId || '-'}
              </div>
            </div>
          </div>
        ),
      },
      {
        key: 'integrationMethod',
        header: 'Integration Type',
        width: 'w-[12%]',
        headerClassName: 'hidden sm:table-cell',
        className: 'hidden sm:table-cell whitespace-nowrap',
        cell: (app) => {
          const methodKey = (app.integrationMethod || '').toUpperCase();
          const methodLabel = METHOD_LABEL[methodKey] || app.integrationMethod;
          if (!methodLabel) return <span className="text-xs text-slate-400">-</span>;
          const theme = METHOD_BADGE[methodKey] || DEFAULT_METHOD_BADGE;
          return (
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border ${theme.badge}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${theme.dot}`} />
              <span>{methodLabel}</span>
            </span>
          );
        },
      },
      ...(isPlatformAdmin
        ? [
            {
              key: 'organization',
              header: 'Organization',
              width: 'w-[18%]',
              headerClassName: 'hidden md:table-cell',
              className: 'hidden md:table-cell',
              cell: (app: MiniApp) => {
                const fullName = getOrganizationFullName(app.organization);
                return (
                  <span
                    title={fullName}
                    className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate block max-w-[210px]"
                  >
                    {fullName || '-'}
                  </span>
                );
              },
            } as DataTableColumn<MiniApp>,
          ]
        : []),
      {
        key: 'availability',
        header: 'Status',
        width: 'w-[10%]',
        className: 'whitespace-nowrap',
        cell: (app) => <AppStatusBadge app={app} />,
      },
      {
        key: 'stage',
        header: 'Stage',
        width: 'w-[15%]',
        className: 'whitespace-nowrap',
        cell: (app) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <VersionStageBadge
              app={app}
              empty={<span className="text-xs text-slate-400">-</span>}
            />
            <RunActivityBadge app={app} includeBuild={isPlatformAdmin} />
          </div>
        ),
      },
      {
        key: 'version',
        header: 'Version',
        width: 'w-[9%]',
        headerClassName: 'hidden xl:table-cell',
        className: 'hidden xl:table-cell',
        cell: (app) => {
          const lines = miniAppVersionLines(app);
          if (lines.length === 0) {
            return <span className="text-xs text-slate-400">-</span>;
          }
          return (
            <div className="space-y-1">
              {lines.map((line) => (
                <div
                  key={`${line.role}-${line.version}`}
                  className="flex items-center gap-1.5 text-xs whitespace-nowrap"
                  title={
                    line.role === 'live'
                      ? 'Version currently released to users'
                      : line.role === 'next'
                        ? 'Next or working version'
                        : 'Working version'
                  }
                >
                  <span
                    className={`text-[10px] font-medium uppercase tracking-wide ${
                      line.role === 'live'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {line.label}
                  </span>
                  <span
                    className={`font-mono ${
                      line.role === 'live'
                        ? 'font-semibold text-slate-700 dark:text-slate-200'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {line.version}
                  </span>
                </div>
              ))}
            </div>
          );
        },
      },
      {
        key: 'updatedAt',
        header: 'Last Updated',
        width: 'w-[11%]',
        headerClassName: 'hidden lg:table-cell',
        className: 'hidden lg:table-cell whitespace-nowrap text-xs text-slate-500 dark:text-slate-400',
        cell: (app) => {
          const iso = app.updatedAt || app.createdAt;
          return <span title={iso ? new Date(iso).toLocaleString() : undefined}>{relativeTime(iso)}</span>;
        },
      },
      {
        key: 'actions',
        header: 'Actions',
        width: 'w-[7%]',
        headerClassName: 'text-right',
        className: 'text-right',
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
    [getActionItems, isPlatformAdmin],
  );

  const filters = [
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
    {
      id: 'availability',
      label: 'Status',
      value: state.availability,
      options: AVAILABILITY_OPTIONS,
      onChange: (v: string) => update({ availability: v }),
      dropdownWidth: 'w-48',
    },
    {
      id: 'stage',
      label: 'Version stage',
      value: state.stage,
      options: LIFECYCLE_OPTIONS,
      onChange: (v: string) => update({ stage: v }),
      dropdownWidth: 'w-52',
    },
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
          onRowClick={(app) => {
            router.push(miniAppPath(app));
          }}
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
                  <RunActivityBadge app={app} includeBuild={isPlatformAdmin} />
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

      {reviewDecisionModal && (
        <StructuredReviewDecisionModal
          isOpen={true}
          mode={reviewDecisionModal.mode}
          appName={
            reviewDecisionModal.app.name ||
            reviewDecisionModal.app.appId ||
            'MiniApp'
          }
          appId={reviewDecisionModal.app.appId || reviewDecisionModal.app.id}
          isLoading={isActionSubmitting}
          onClose={() => setReviewDecisionModal(null)}
          onSubmit={handleStructuredReviewSubmit}
        />
      )}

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

      <SubmissionModal
        state={scanModal}
        mode="manage"
        securityChecks={scanModal.securityChecks}
        integrationMethod={scanModal.integrationMethod}
        onClose={() => {
          const targetId = scanModal.createdId;
          setScanModal((prev) => ({ ...prev, isOpen: false }));
          if (targetId) router.push(`/miniapps/${encodeURIComponent(targetId)}`);
        }}
        onRunInBackground={() => {
          const targetId = scanModal.createdId;
          setScanModal((prev) => ({ ...prev, isOpen: false }));
          if (targetId) router.push(`/miniapps/${encodeURIComponent(targetId)}`);
        }}
        onSuccessContinue={() => {
          const targetId = scanModal.createdId;
          setScanModal((prev) => ({ ...prev, isOpen: false }));
          if (targetId) router.push(`/miniapps/${encodeURIComponent(targetId)}`);
          else fetchApps();
        }}
      />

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
          integrationMethod={previewApp.integrationMethod}
          canDownloadApk={Boolean(previewApp.allowedActions?.actions?.downloadTestApk)}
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
