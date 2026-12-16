'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Calendar,
  Check,
  Edit3,
  Eye,
  History,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { miniappsApi } from '@/api';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import { Pagination } from '@/components/ui/Pagination';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { Button } from '@/components/ui/inputs';
import InviteDownloadModal from '@/components/ui/InviteDownloadModal';
import ReasonPromptModal from '@/components/ui/ReasonPromptModal';
import { toast } from '@/components/ui/Toast';
import { forMiniApp, useLiveRefresh } from '@/lib/realtime';
import {
  DetailChip,
  DetailSection,
  formatDateTime,
  type DetailTone,
} from './MiniAppDetailFields';

export interface VersionRecord {
  id?: string;
  version: string;
  gitRef?: string;
  packageName?: string;
  sourceType?: string | null;
  type: 'PRODUCTION' | 'TEST' | 'DRAFT';
  status:
    | 'ACTIVE'
    | 'PREVIOUS'
    | 'DEPRECATED'
    | 'SUPERSEDED'
    | 'ARCHIVED'
    | 'DRAFT'
    | 'PENDING_REVIEW'
    | 'CHANGES_REQUESTED'
    | 'TESTING'
    | 'READY_TO_PUBLISH';
  changelog?: string;
  checksum?: string;
  releasedAt: string | null;
  reviewStatus?: string | null;
  submittedAt?: string | null;
  createdAt?: string | null;
  releasedBy?: string;
  buildNumber?: number;
  endpointUrl?: string | null;
  urlScheme?: string | null;
  integrationConfig?: any;
}

export interface VersionHistoryData {
  miniAppId: string;
  appName: string;
  appId: string;
  status: string;
  packageName?: string;
  gitRef?: string;
  sourceType?: string;
  currentReleaseVersion: string;
  activeTestVersion: string | null;
  draftVersion: string | null;
  pendingRevision?: any;
  versions: VersionRecord[];
}

export interface VersionHistoryTabProps {
  miniAppId: string;
  miniAppName: string;
  appId?: string;
  currentStatus?: string;
  teamTelegramChatId?: string;
  pendingRevision?: any;
  ownerName?: string;
  ownerEmail?: string;
  teamName?: string;
  canStartNewVersion?: boolean;
  onStartNewVersion?: () => void;
  integrationMethod?: string;
  integrationConfig?: any;
  /** Re-fetch the parent app after a draft version is deleted. */
  onChanged?: () => Promise<void> | void;
}

const STATUS_INFO: Record<string, { label: string; tone: DetailTone }> = {
  ACTIVE: { label: 'Active', tone: 'success' },
  PREVIOUS: { label: 'Previous', tone: 'neutral' },
  DEPRECATED: { label: 'Deprecated', tone: 'muted' },
  SUPERSEDED: { label: 'Superseded', tone: 'muted' },
  ARCHIVED: { label: 'Archived', tone: 'muted' },
  DRAFT: { label: 'Draft', tone: 'neutral' },
  PENDING_REVIEW: { label: 'Pending review', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'danger' },
  TESTING: { label: 'Testing', tone: 'info' },
  READY_TO_PUBLISH: { label: 'Ready to publish', tone: 'success' },
};

const up = (value: unknown) => (typeof value === 'string' ? value.trim().toUpperCase() : '');

function pick(...values: unknown[]): string {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

function versionLabel(version?: string | null): string {
  const text = pick(version);
  if (!text) return '';
  return /^v/i.test(text) ? text : `v${text}`;
}

function statusOf(record: VersionRecord): { label: string; tone: DetailTone } {
  let key = up(record.status);
  if (key === 'DRAFT' && record.reviewStatus) key = up(record.reviewStatus);
  const known = STATUS_INFO[key];
  if (known) return known;
  return {
    label: key ? key.charAt(0) + key.slice(1).toLowerCase().replace(/_/g, ' ') : 'Unknown',
    tone: 'neutral',
  };
}

function typeLabel(record: VersionRecord): string {
  if (record.type === 'PRODUCTION') return 'Release';
  if (record.type === 'TEST') return 'Staging';
  return 'Draft';
}

function sourceMeta(record: VersionRecord, method?: string): string {
  const source = up(record.sourceType || method);
  if (source === 'WEBVIEW') {
    return pick(
      record.endpointUrl,
      record.integrationConfig?.productionUrl,
      record.integrationConfig?.stagingUrl,
    );
  }
  if (source === 'DEEP_LINK') {
    return pick(record.urlScheme, record.integrationConfig?.urlScheme);
  }
  const version = up(record.version).replace(/^V/, '');
  const gitRef = pick(record.gitRef);
  const packageName = pick(record.packageName);
  // Avoid repeating the version number as source metadata.
  if (gitRef && up(gitRef).replace(/^V/, '') !== version) return gitRef;
  return packageName;
}

export default function VersionHistoryTab({
  miniAppId,
  miniAppName,
  appId,
  teamTelegramChatId,
  ownerName,
  ownerEmail,
  integrationMethod,
  onChanged,
}: VersionHistoryTabProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const [data, setData] = useState<VersionHistoryData | null>(null);
  const [meta, setMeta] = useState<any>(null);
  const [allowed, setAllowed] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isRollingBack, setIsRollingBack] = useState(false);
  const [isDeletingDraft, setIsDeletingDraft] = useState(false);
  const [rollbackModal, setRollbackModal] = useState<{
    target: { versionId: string; version: string };
    mode: 'rollback' | 'request';
  } | null>(null);
  const [inviteState, setInviteState] = useState<{
    isOpen: boolean;
    version: string;
    buildType: 'test' | 'release';
  }>({ isOpen: false, version: '1.0.0', buildType: 'test' });

  const fetchVersions = useCallback(
    async (quiet = false) => {
      if (!miniAppId) return;
      if (!quiet) setLoading(true);
      try {
        const result = await miniappsApi.getVersions(miniAppId, {
          page,
          limit: pageSize,
          ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
          ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
        });
        setData(result as unknown as VersionHistoryData);
        setMeta((result as any)?.meta || null);
        setLoadFailed(false);
      } catch {
        if (!quiet) setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    },
    [miniAppId, page, pageSize, searchQuery, statusFilter],
  );

  const fetchAllowed = useCallback(async () => {
    if (!miniAppId) return;
    try {
      setAllowed(await miniappsApi.getAllowedActions(miniAppId));
    } catch {
      setAllowed(null);
    }
  }, [miniAppId]);

  useEffect(() => {
    fetchAllowed();
  }, [fetchAllowed]);

  useEffect(() => {
    fetchVersions();
  }, [fetchVersions]);

  useLiveRefresh(forMiniApp([miniAppId], ['version', 'miniapp']), () => {
    fetchVersions(true);
    fetchAllowed();
  });

  const versions = data?.versions || [];
  const totalItems = Number(meta?.totalItems ?? versions.length);
  const totalPages = Math.max(
    1,
    Number(meta?.totalPages ?? Math.ceil(totalItems / pageSize)),
  );
  const rollbackTargets: Array<{ versionId: string; version: string; passedAt: string }> =
    allowed?.targets?.rollback || [];
  const canRollback = Boolean(allowed?.actions?.rollback);
  const canRequestRollback = Boolean(allowed?.actions?.requestRollback);
  const canCancelRollbackRequest = Boolean(allowed?.actions?.cancelRollbackRequest);
  const canDecideRollback = Boolean(allowed?.actions?.decideRollback);
  const canEditDraft = Boolean(allowed?.actions?.edit);
  const canDeleteDraftApp = Boolean(allowed?.actions?.deleteApp);
  const canDeleteDraftRevision = Boolean(allowed?.actions?.deleteRevision);
  const canDeleteDraft = canDeleteDraftApp || canDeleteDraftRevision;

  const releaseVersion =
    pick(
      data?.currentReleaseVersion,
      versions.find(
        (record) => up(record.type) === 'PRODUCTION' && up(record.status) === 'ACTIVE',
      )?.version,
    ) || '';
  const revisionRecord = versions.find(
    (record) =>
      record.type === 'DRAFT' ||
      ['DRAFT', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'TESTING', 'READY_TO_PUBLISH'].includes(
        up(record.status),
      ),
  );

  const runRollback = async (reason: string) => {
    if (!rollbackModal) return;
    const { target, mode } = rollbackModal;
    const targetKey = target.versionId || target.version;
    setIsRollingBack(true);
    try {
      if (mode === 'request') {
        await miniappsApi.requestRollback(miniAppId, targetKey, reason);
        toast.success(
          `Rollback to ${versionLabel(target.version)} requested for Super Admin review.`,
          'Rollback requested',
        );
      } else {
        const res: any = await miniappsApi.rollback(miniAppId, targetKey, reason);
        toast.success(
          res?.rescanStarted
            ? `Rolled back to ${versionLabel(target.version)}. Rescan started; the app resumes on pass.`
            : `Rolled back ${miniAppName} to ${versionLabel(target.version)}.`,
          'Rollback completed',
        );
      }
      setRollbackModal(null);
      await Promise.all([fetchVersions(true), fetchAllowed()]);
    } catch (err: any) {
      toast.error(err?.message || 'The rollback action failed.', 'Action failed');
    } finally {
      setIsRollingBack(false);
    }
  };

  const cancelRollbackRequest = async () => {
    try {
      await miniappsApi.cancelRollbackRequest(miniAppId);
      toast.success('Rollback request cancelled.', 'Rollback request');
      await Promise.all([fetchVersions(true), fetchAllowed()]);
    } catch (err: any) {
      toast.error(err?.message || 'Could not cancel the rollback request.', 'Action failed');
    }
  };

  const deleteDraftVersion = async (record: VersionRecord) => {
    const deletingApp = canDeleteDraftApp;
    const label = versionLabel(record.version) || 'DRAFT';
    const confirmed = await confirm({
      title: deletingApp ? 'Delete app' : 'Delete revision',
      message: deletingApp
        ? `Delete "${miniAppName}" and its draft version ${label}? This action cannot be undone.`
        : `Delete the pending DRAFT revision ${label} of "${miniAppName}"? Its changes are removed; the live version stays active.`,
      confirmText: deletingApp ? 'Delete app' : 'Delete revision',
      cancelText: 'Cancel',
      confirmVariant: 'danger',
    });
    if (!confirmed) return;

    setIsDeletingDraft(true);
    try {
      if (deletingApp) {
        await miniappsApi.delete(miniAppId);
        toast.success(`MiniApp "${miniAppName}" deleted.`, 'Deleted');
        router.push('/miniapps');
        return;
      }
      await miniappsApi.triggerAction(miniAppId, 'delete-revision');
      toast.success(`Pending DRAFT revision ${label} deleted.`, 'Deleted');
      await Promise.all([fetchVersions(true), fetchAllowed(), Promise.resolve(onChanged?.())]);
    } catch (err: any) {
      toast.error(err?.message || 'Could not delete the draft version.', 'Delete failed');
    } finally {
      setIsDeletingDraft(false);
    }
  };

  const decideRollback = async (decision: 'approve' | 'decline') => {
    try {
      await miniappsApi.decideRollback(miniAppId, decision);
      toast.success(
        decision === 'approve' ? 'Rollback request approved.' : 'Rollback request declined.',
        'Rollback request',
      );
      await Promise.all([fetchVersions(true), fetchAllowed()]);
    } catch (err: any) {
      toast.error(err?.message || 'Could not update the rollback request.', 'Action failed');
    }
  };

  if (loading) {
    return (
      <DetailSection title="Version history" icon={<History className="h-4 w-4" />}>
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading version history…</p>
      </DetailSection>
    );
  }

  if (loadFailed) {
    return (
      <DetailSection title="Version history" icon={<History className="h-4 w-4" />}>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Version history could not be loaded.
        </p>
      </DetailSection>
    );
  }

  const iconButtonClass =
    'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100';
  const rollbackButtonClass =
    'inline-flex h-8 w-8 items-center justify-center rounded-lg text-amber-700 transition-colors hover:bg-amber-50 focus-visible:ring-2 focus-visible:ring-amber-500/40 dark:text-amber-300 dark:hover:bg-amber-950/40';

  return (
    <div className="space-y-6">
      {(canCancelRollbackRequest || canDecideRollback) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <span className="flex items-center gap-2 font-medium">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            A rollback request is open
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {canCancelRollbackRequest && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={cancelRollbackRequest}
                className="gap-1.5"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Cancel request
              </Button>
            )}
            {canDecideRollback && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => decideRollback('decline')}
                  className="gap-1.5"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Decline
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => decideRollback('approve')}
                  className="gap-1.5"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Approve rollback
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      <DetailSection
        title="Version history"
        icon={<History className="h-4 w-4" />}
      >
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search version, changelog, package or git ref..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <CleanDropdown
            label="Status"
            value={statusFilter}
            onChange={(value) => {
              setStatusFilter(value);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'All statuses' },
              { value: 'ACTIVE', label: 'Active' },
              { value: 'PREVIOUS', label: 'Previous' },
              { value: 'DEPRECATED', label: 'Deprecated' },
              { value: 'PENDING_REVIEW', label: 'Pending review' },
              { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
              { value: 'TESTING', label: 'Testing' },
              { value: 'READY_TO_PUBLISH', label: 'Ready to publish' },
              { value: 'DRAFT', label: 'Draft' },
            ]}
            buttonClassName="h-10"
            dropdownWidth="w-56"
            align="right"
          />
        </div>
        {versions.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
              <History className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {searchQuery.trim() || statusFilter !== 'ALL'
                ? 'No versions match the current filters'
                : 'No version records found'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {versions.map((record, index) => {
              const status = statusOf(record);
              const meta = sourceMeta(record, integrationMethod);
              const dateValue = pick(record.releasedAt, record.submittedAt, record.createdAt);
              const datePrefix = record.releasedAt
                ? 'Released'
                : record.submittedAt
                  ? 'Submitted'
                  : 'Created';
              const author = pick(
                record.releasedBy,
                ownerName,
                ownerEmail ? ownerEmail.split('@')[0] : '',
              );
              const target = rollbackTargets.find((item) => item.version === record.version);
              const rowKey = `${record.version}-${record.id || index}`;
              const isDraftRow =
                up(record.status) === 'DRAFT' &&
                (!revisionRecord || !revisionRecord.id || revisionRecord.id === record.id);
              const showDraftActions = isDraftRow && (canEditDraft || canDeleteDraft);

              return (
                <li key={rowKey} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {versionLabel(record.version)}
                        </span>
                        <DetailChip tone={status.tone}>{status.label}</DetailChip>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {typeLabel(record)}
                        </span>
                        {record.buildNumber ? (
                          <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                            #{record.buildNumber}
                          </span>
                        ) : null}
                      </div>

                      <p
                        className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600 line-clamp-2 dark:text-slate-300"
                        title={record.changelog || undefined}
                      >
                        {pick(record.changelog) || '—'}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {dateValue ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                            {datePrefix} {formatDateTime(dateValue)}
                          </span>
                        ) : null}
                        {author ? (
                          <span className="inline-flex items-center gap-1.5">
                            <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                            {author}
                          </span>
                        ) : null}
                        {meta ? (
                          <span
                            className="max-w-xs truncate font-mono text-xs"
                            title={meta}
                          >
                            {meta}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      {showDraftActions ? (
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {canEditDraft ? (
                            <Button
                              as={Link}
                              href={`/miniapps/register?draftId=${encodeURIComponent(miniAppId)}`}
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1.5 px-2.5 py-1.5 text-xs"
                              title={`Edit draft version ${versionLabel(record.version)}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                          ) : null}
                          {canDeleteDraft ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void deleteDraftVersion(record)}
                              disabled={isDeletingDraft}
                              className="h-8 gap-1.5 border-rose-200 px-2.5 py-1.5 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-300 dark:hover:bg-rose-950/40"
                              title={
                                canDeleteDraftApp
                                  ? `Delete ${miniAppName}`
                                  : `Delete draft revision ${versionLabel(record.version)}`
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {isDeletingDraft
                                ? 'Deleting…'
                                : canDeleteDraftApp
                                  ? 'Delete app'
                                  : 'Delete'}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                      <Button
                        as={Link}
                        href={`/miniapps/${miniAppId}/versions/${encodeURIComponent(record.version)}`}
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1.5 px-2.5 py-1.5 text-xs"
                        title={`View details for ${versionLabel(record.version)}`}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Details
                      </Button>
                      <Link
                        href={`/miniapps/${miniAppId}/security?version=${encodeURIComponent(record.version)}`}
                        title={`Security report for ${versionLabel(record.version)}`}
                        aria-label={`Security report for ${versionLabel(record.version)}`}
                        className={iconButtonClass}
                      >
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setInviteState({
                            isOpen: true,
                            version: record.version,
                            buildType: record.type === 'PRODUCTION' ? 'release' : 'test',
                          })
                        }
                        title={`Invite testers for ${versionLabel(record.version)}`}
                        aria-label={`Invite testers for ${versionLabel(record.version)}`}
                        className={iconButtonClass}
                      >
                        <QrCode className="h-4 w-4" aria-hidden="true" />
                      </button>
                      {canRollback && target ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRollbackModal({
                              target: { versionId: target.versionId || record.id || '', version: record.version },
                              mode: 'rollback',
                            })
                          }
                          title={`Rollback to ${versionLabel(record.version)}`}
                          aria-label={`Rollback to ${versionLabel(record.version)}`}
                          className={rollbackButtonClass}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                      {!canRollback && canRequestRollback && target ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRollbackModal({
                              target: { versionId: target.versionId || record.id || '', version: record.version },
                              mode: 'request',
                            })
                          }
                          title={`Request rollback to ${versionLabel(record.version)}`}
                          aria-label={`Request rollback to ${versionLabel(record.version)}`}
                          className={rollbackButtonClass}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
          showPageSizeSelector
          showTotal
          disabled={loading}
          className="border-t border-slate-200/70 pt-3 dark:border-slate-800"
        />
      </DetailSection>

      <ReasonPromptModal
        isOpen={Boolean(rollbackModal)}
        title={
          rollbackModal?.mode === 'request'
            ? `Request rollback to ${versionLabel(rollbackModal?.target.version)}`
            : `Rollback to ${versionLabel(rollbackModal?.target.version)}`
        }
        description={
          rollbackModal?.mode === 'request'
            ? `Ask a Super Admin to serve ${versionLabel(rollbackModal?.target.version)} again instead of ${versionLabel(releaseVersion) || 'the current release'}.`
            : `Serve ${versionLabel(rollbackModal?.target.version)} again instead of ${versionLabel(releaseVersion) || 'the current release'}.`
        }
        placeholder="Explain why this version should be served again"
        confirmText={rollbackModal?.mode === 'request' ? 'Send request' : 'Rollback'}
        confirmVariant={rollbackModal?.mode === 'request' ? 'warning' : 'danger'}
        required
        audienceNote="Kept in the audit log"
        onConfirm={(reason) => {
          void runRollback(reason);
        }}
        onClose={() => setRollbackModal(null)}
        isLoading={isRollingBack}
      />

      <InviteDownloadModal
        isOpen={inviteState.isOpen}
        onClose={() => setInviteState((prev) => ({ ...prev, isOpen: false }))}
        miniAppId={miniAppId}
        miniAppName={miniAppName}
        appId={appId}
        version={inviteState.version}
        buildType={inviteState.buildType}
        teamTelegramChatId={teamTelegramChatId}
      />
    </div>
  );
}

export { VersionHistoryTab };
