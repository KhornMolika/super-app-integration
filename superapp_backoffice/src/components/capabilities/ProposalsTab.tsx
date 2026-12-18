'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams, usePathname } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/inputs';
import { ExternalLink, User, Smartphone, Globe, FileCode, ListChecks, Info, PlusCircle, ClipboardCheck } from 'lucide-react';
import { PermissionProposal } from '@/api/permissions.api';
import { Pagination } from '@/components/ui/Pagination';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { getCapabilityVisual } from '@/lib/capability-visuals';
import type { CapabilityAudience } from '@/components/capabilities/capability-view';

interface ProposalsTabProps {
  proposals: PermissionProposal[];
  proposalSubFilter: 'PENDING' | 'ALL';
  setProposalSubFilter: (filter: 'PENDING' | 'ALL') => void;
  pendingCount: number;
  canReview: boolean;
  onSelectProposal: (proposal: PermissionProposal) => void;
  /** Opens the read-only progress view (for people who cannot review) */
  onViewProgress?: (proposal: PermissionProposal) => void;
  /** Signed-in user, for the "Mine" filter */
  currentUserId?: string;
  /** Who is looking: changes the tiles, wording and links (default: decider) */
  audience?: CapabilityAudience;
  /** Opens the request form (shown in the empty state for requesters) */
  onRequest?: () => void;
}

/** True when the user made the request or added their mini app to it. */
export function isMine(p: PermissionProposal, userId?: string): boolean {
  if (!userId) return false;
  if (p.requestedBy?.id === userId) return true;
  return (p.metadata?.supporters || []).some((s) => s?.userId === userId);
}

/** Where a proposal is in its life, from the reviewer's point of view. */
type ProposalState =
  | 'pending'
  | 'code_ready'
  | 'needs_work'
  | 'code_failed'
  | 'approved'
  | 'in_development'
  | 'rejected';
type FilterKey = 'ALL' | 'pending' | 'accepted' | 'code_ready' | 'needs_work' | 'code_failed' | 'rejected';

/** Every state after an approval, shown as one group outside the decider view. */
const ACCEPTED_STATES: ProposalState[] = ['code_ready', 'needs_work', 'code_failed', 'approved', 'in_development'];

function matchesFilter(p: PermissionProposal, key: FilterKey): boolean {
  if (key === 'ALL') return true;
  const state = proposalState(p);
  return key === 'accepted' ? ACCEPTED_STATES.includes(state) : state === key;
}

/** Plain wording for the developer who asked; no internal steps. */
export function requesterChip(p: PermissionProposal): { label: string; className: string; dot: string } {
  const state = proposalState(p);
  if (state === 'pending' || state === 'rejected') return STATE_CHIP[state];
  const version = p.implementedInSuperAppVersion || p.targetSuperAppVersion;
  return {
    label: p.implementedInSuperAppVersion
      ? `Available from v${p.implementedInSuperAppVersion}`
      : version && (state === 'code_ready' || state === 'approved')
        ? `Approved, ships in v${version}`
        : 'Approved, being added to the Super App',
    className: STATE_CHIP.approved.className,
    dot: STATE_CHIP.approved.dot,
  };
}

export function proposalState(p: PermissionProposal): ProposalState {
  if (p.status === 'PENDING_REVIEW') return 'pending';
  if (p.status === 'REJECTED') return 'rejected';
  if (p.status === 'IN_DEVELOPMENT') return 'in_development';
  const cc = p.metadata?.codeChange;
  if (cc?.status === 'failed') return 'code_failed';
  if (cc?.status === 'needs_work') return 'needs_work';
  if (cc?.status === 'created' || (!cc && p.metadata?.mrUrl)) return 'code_ready';
  return 'approved';
}

const STATE_CHIP: Record<ProposalState, { label: string; className: string; dot: string }> = {
  pending: {
    label: 'Waiting for review',
    className: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    dot: 'bg-amber-500 animate-pulse',
  },
  code_ready: {
    label: 'Code change ready',
    className: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300 border-violet-200 dark:border-violet-800',
    dot: 'bg-violet-500',
  },
  needs_work: {
    label: 'Waiting for the Super App team',
    className: 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300 border-orange-200 dark:border-orange-800',
    dot: 'bg-orange-500',
  },
  code_failed: {
    label: 'Code change failed',
    className: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800',
    dot: 'bg-rose-500',
  },
  approved: {
    label: 'Approved, no code change needed',
    className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    dot: 'bg-emerald-500',
  },
  in_development: {
    label: 'In development',
    className: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 border-sky-200 dark:border-sky-800',
    dot: 'bg-sky-500',
  },
  rejected: {
    label: 'Rejected',
    className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
};

const time = (p: PermissionProposal) => (p.createdAt ? new Date(p.createdAt).getTime() : 0);

export function ProposalsTab({
  proposals = [],
  setProposalSubFilter,
  canReview,
  onSelectProposal,
  onViewProgress,
  currentUserId,
  audience = 'decider',
  onRequest,
}: ProposalsTabProps) {
  const isDecider = audience === 'decider';
  const isRequester = audience === 'requester';

  const searchParams = useSearchParams();
  const pathname = usePathname();

  const validFilters: FilterKey[] = ['ALL', 'pending', 'accepted', 'code_ready', 'needs_work', 'code_failed', 'rejected'];
  const initialSearch = searchParams?.get('q') || '';
  const filterParam = String(searchParams?.get('filter') || '').trim().toLowerCase();
  const initialFilterFromUrl = (filterParam === 'all' ? 'ALL' : filterParam) as FilterKey;
  const resolvedFilter: FilterKey = validFilters.includes(initialFilterFromUrl)
    ? initialFilterFromUrl
    : 'ALL';
  const initialPage = Math.max(1, parseInt(searchParams?.get('page') || '1', 10));
  const initialLimit = Math.max(5, parseInt(searchParams?.get('limit') || '10', 10));

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  // Deciders start on the waiting list; others see all their requests
  const [filter, setFilter] = useState<FilterKey>(resolvedFilter);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(initialLimit);

  // 300ms debounced search input -> searchQuery
  useEffect(() => {
    const handler = setTimeout(() => {
      if (searchInput !== searchQuery) {
        setSearchQuery(searchInput);
        setCurrentPage(1);
      }
    }, 300);
    return () => clearTimeout(handler);
  }, [searchInput, searchQuery]);

  // Synchronize state with browser URL search params when active tab is proposals
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') !== 'proposals') return;

    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    else params.delete('q');

    if (filter !== 'ALL') params.set('filter', filter);
    else params.delete('filter');

    params.delete('mine');

    if (currentPage > 1) params.set('page', String(currentPage));
    else params.delete('page');

    if (pageSize !== 10) params.set('limit', String(pageSize));
    else params.delete('limit');

    const qs = params.toString();
    const target = qs ? `${pathname}?${qs}` : pathname;
    if (window.location.pathname + window.location.search !== target && window.history?.replaceState) {
      window.history.replaceState(null, '', target);
    }
  }, [searchQuery, filter, currentPage, pageSize, pathname]);

  // Handle popstate on browser Back/Forward
  useEffect(() => {
    const onPop = () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') !== 'proposals') return;
      const q = params.get('q') || '';
      setSearchInput(q);
      setSearchQuery(q);
      const rawFilter = String(params.get('filter') || '').trim().toLowerCase();
      const f = (rawFilter === 'all' ? 'ALL' : rawFilter) as FilterKey;
      const allowedFilters: FilterKey[] = ['ALL', 'pending', 'accepted', 'code_ready', 'needs_work', 'code_failed', 'rejected'];
      setFilter(allowedFilters.includes(f) ? f : 'ALL');
      setCurrentPage(Math.max(1, parseInt(params.get('page') || '1', 10)));
      setPageSize(Math.max(5, parseInt(params.get('limit') || '10', 10)));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const safeProposals = useMemo(
    () => (Array.isArray(proposals) ? proposals : []),
    [proposals],
  );

  const counts = useMemo(() => {
    const keys: FilterKey[] = ['ALL', 'pending', 'accepted', 'code_ready', 'needs_work', 'code_failed', 'rejected'];
    return Object.fromEntries(
      keys.map((k) => [k, safeProposals.filter((p) => matchesFilter(p, k)).length]),
    ) as Record<FilterKey, number>;
  }, [safeProposals]);

  const changeFilter = (next: FilterKey) => {
    setFilter(next);
    setCurrentPage(1);
    setProposalSubFilter(next === 'pending' ? 'PENDING' : 'ALL');
  };

  // Filter, then sort: waiting proposals first (oldest first: longest wait on top), then newest first
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeProposals
      .filter((p) => {
        if (!matchesFilter(p, filter)) return false;
        if (!q) return true;
        return [
          p.permissionName,
          p.permissionKey,
          p.description,
          p.requestedBy?.name,
          p.requestedBy?.email,
          p.miniApp?.name,
          (p.metadata as any)?.miniAppName,
        ].some((v) => typeof v === 'string' && v.toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const ap = a.status === 'PENDING_REVIEW' ? 0 : 1;
        const bp = b.status === 'PENDING_REVIEW' ? 0 : 1;
        if (ap !== bp) return ap - bp;
        return ap === 0 ? time(a) - time(b) : time(b) - time(a);
      });
  }, [safeProposals, filter, searchQuery]);

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedItems = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  const tiles: Array<{ key: FilterKey; label: string; dot?: string }> = useMemo(
    () => [
      { key: 'ALL', label: isRequester ? 'All mine' : 'All' },
      { key: 'pending', label: 'Waiting for review', dot: 'bg-amber-500' },
      { key: 'accepted', label: 'Approved', dot: 'bg-emerald-500' },
      { key: 'rejected', label: 'Rejected', dot: 'bg-slate-400' },
    ],
    [isRequester],
  );

  /** Who asked, as this viewer should read it. */
  const requesterLabel = (p: PermissionProposal): string => {
    const others = p.metadata?.supporters?.length ?? 0;
    if (isRequester && isMine(p, currentUserId)) {
      return others > 0 && p.requestedBy?.id === currentUserId
        ? `You and ${others} other${others === 1 ? '' : 's'} asked`
        : 'You asked';
    }
    return p.requestedBy?.name || (isRequester ? 'Another developer' : 'Developer');
  };

  return (
    <div className="space-y-3">
      {audience === 'overseer' && (
        <p className="flex items-start gap-2 px-3 py-2.5 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/30 text-xs text-sky-800 dark:text-sky-200">
          <Info className="w-4 h-4 shrink-0 mt-px" />
          Only Super Admins approve or reject requests. You can follow each one&apos;s progress.
        </p>
      )}

      {/* Unified Search + Status Dropdown Toolbar */}
      <SearchFilterBar
        searchValue={searchInput}
        onSearchChange={(val) => setSearchInput(val)}
        searchPlaceholder={isRequester ? 'Search your requests...' : 'Search by capability, mini app or requester...'}
        filters={[
          {
            id: 'status',
            label: 'Status',
            value: filter,
            onChange: (val) => changeFilter(val as FilterKey),
            options: tiles.map((t) => ({
              value: t.key,
              label: `${t.label} (${counts[t.key]})`,
            })),
            dropdownWidth: 'w-56',
          },
        ]}
        isFiltered={searchInput.trim() !== '' || filter !== 'ALL'}
        onResetFilters={() => {
          setSearchInput('');
          setSearchQuery('');
          changeFilter('ALL');
        }}
      />

      {paginatedItems.length === 0 ? (
        <Card className="p-10 text-center text-slate-400 dark:text-slate-500 space-y-3 bg-white dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto">
            <ClipboardCheck className="w-6 h-6 text-slate-400 dark:text-slate-500" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {searchQuery || filter !== 'ALL'
                ? 'Nothing found'
                : isRequester
                  ? 'You haven\'t requested any capabilities yet'
                  : audience === 'overseer'
                    ? 'No requests yet'
                    : 'No capability requests found'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              {searchQuery || filter !== 'ALL'
                ? 'Nothing matches this search or filter.'
                : isRequester
                  ? 'If your mini app needs a device feature that is not in the catalog, request it here. You can follow it until it ships.'
                  : audience === 'overseer'
                    ? 'Requests for new device features appear here with their progress.'
                    : 'When developers or partners ask for a device feature the Super App does not support yet, the request appears here for review and an automatic Super App update.'}
            </p>
          </div>
          {isRequester && onRequest && !searchQuery && filter === 'ALL' && (
            <button
              type="button"
              onClick={onRequest}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-brand-600 hover:bg-brand-700 text-white cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Request a capability
            </button>
          )}
          {(searchQuery || filter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setSearchQuery('');
                changeFilter('ALL');
              }}
              className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
            >
              Show all requests
            </button>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Request</th>
                    <th className="py-3 px-3">MiniApp &amp; Requester</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {paginatedItems.map((prop) => {
                    const visual = getCapabilityVisual(prop.permissionKey, prop.permissionName, prop.description);
                    const Icon = visual.Icon;
                    const isPlatform = !prop.miniApp?.name && !(prop.metadata as any)?.miniAppName;
                    const miniAppName = prop.miniApp?.name || (prop.metadata as any)?.miniAppName || 'Platform / Core Shell';
                    const state = proposalState(prop);
                    const chip = isRequester ? requesterChip(prop) : STATE_CHIP[state];
                    const codeUrl = prop.metadata?.codeChange?.mrUrl || prop.metadata?.mrUrl;
                    const supporterCount = prop.metadata?.supporters?.length ?? 0;
                    const canOpen = canReview || Boolean(onViewProgress);
                    const handleOpen = () => {
                      if (canReview) onSelectProposal(prop);
                      else if (onViewProgress) onViewProgress(prop);
                    };

                    const displayName = prop.permissionName || prop.permissionKey;
                    const showKeyChip = displayName.trim().toLowerCase() !== prop.permissionKey.trim().toLowerCase();
                    const rawDesc = (prop.description || '').trim();
                    const isBoilerplate = /^Capability proposal for\s+["']/i.test(rawDesc);

                    return (
                      <tr
                        key={prop.id || prop.permissionKey}
                        onClick={canOpen ? handleOpen : undefined}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors group ${
                          canOpen ? 'cursor-pointer' : ''
                        }`}
                      >
                        {/* Request Name & Key */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-9 h-9 rounded-xl ${visual.bgColor} ${visual.borderColor} border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105`}>
                              <Icon className={`w-4 h-4 ${visual.iconColor}`} />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                                  {displayName}
                                </span>
                                {showKeyChip && (
                                  <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                    #{prop.permissionKey}
                                  </span>
                                )}
                              </div>
                              {rawDesc && !isBoilerplate && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5 max-w-md">
                                  {rawDesc}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* MiniApp & Requester */}
                        <td className="py-3.5 px-3">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {isPlatform ? (
                                <Globe className="w-3.5 h-3.5 text-brand-500 shrink-0" />
                              ) : (
                                <Smartphone className="w-3.5 h-3.5 text-brand-500 shrink-0" />
                              )}
                              <span className="truncate">{miniAppName}</span>
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {requesterLabel(prop)}
                              {supporterCount > 0 && !(isRequester && isMine(prop, currentUserId)) && (
                                <span> · +{supporterCount} more</span>
                              )}
                              {prop.targetSuperAppVersion && (
                                <span className="font-mono"> · v{prop.targetSuperAppVersion}</span>
                              )}
                            </div>
                            {state === 'rejected' && prop.adminDecisionReason && (
                              <p className="text-xs text-rose-500 dark:text-rose-400 truncate max-w-xs">
                                Reason: {prop.adminDecisionReason}
                              </p>
                            )}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full border ${chip.className}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${chip.dot}`} />
                            {chip.label}
                          </span>
                        </td>

                        {/* Actions */}
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="py-3.5 px-4 text-right whitespace-nowrap"
                        >
                          <div className="inline-flex items-center justify-end gap-2">
                            {codeUrl && state === 'code_ready' && !isRequester && (
                              <a
                                href={codeUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300 border border-violet-200 dark:border-violet-800 hover:bg-violet-100 dark:hover:bg-violet-900/60 transition-colors"
                                title="View code change"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {!canReview && onViewProgress && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => onViewProgress(prop)}
                                className="text-xs font-semibold px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                              >
                                <ListChecks className="w-3.5 h-3.5" />
                                <span>Progress</span>
                              </Button>
                            )}
                            {canReview && (
                              <Button
                                variant={state === 'pending' || state === 'code_failed' ? 'primary' : 'secondary'}
                                size="sm"
                                onClick={() => onSelectProposal(prop)}
                                className={`text-xs font-semibold px-3.5 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs ${
                                  state === 'pending' ? 'bg-brand-600 hover:bg-brand-700 text-white' : ''
                                }`}
                              >
                                {state === 'pending' ? (
                                  <>
                                    <FileCode className="w-3.5 h-3.5" />
                                    <span>Review</span>
                                  </>
                                ) : state === 'code_failed' ? (
                                  <span>View &amp; retry</span>
                                ) : (
                                  <span>View</span>
                                )}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {totalItems > 0 && (
            <div className="pt-3 border-t border-slate-200/60 dark:border-slate-800/80">
              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                totalItems={totalItems}
                pageSize={pageSize}
                onPageChange={(page) => setCurrentPage(page)}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
                showPageSizeSelector={true}
                pageSizeOptions={[10, 20, 50]}
                showTotal={true}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default ProposalsTab;
