'use client';

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { Megaphone } from 'lucide-react';
import { NotificationItem } from '@/api';
import { useAuth } from '@/lib/auth';
import { useNotifications } from '@/context/NotificationContext';
import { toast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { Pagination } from '@/components/ui/Pagination';
import PlatformAnnouncementModal from '@/components/notifications/PlatformAnnouncementModal';
import {
  getNotificationTarget,
  getNotificationTypeStyle,
  formatNotificationRelativeTime,
} from '@/lib/notification-target.helper';
import {
  NotificationFilterModal,
} from '@/components/notifications/NotificationFilterModal';
import {
  NotificationCategory,
  NotificationFiltersState,
  NotificationReadStatus,
  NotificationSeverity,
  NotificationTimeframe,
  DEFAULT_FILTERS,
  matchNotification,
  getNotificationCategory,
  countActiveFilters,
} from '@/components/notifications/notification-filter.types';

function readNotificationState(params: URLSearchParams): {
  searchQuery: string;
  filters: NotificationFiltersState;
  page: number;
  pageSize: number;
} {
  const q = params.get('q') || '';
  const statusParam = (params.get('status') || 'ALL').toUpperCase();
  const readStatus = (['ALL', 'UNREAD', 'READ'].includes(statusParam) ? statusParam : 'ALL') as NotificationReadStatus;

  const rawCats = params.get('categories') || '';
  const categories = rawCats
    ? (rawCats.split(',').filter((c) => ['SECURITY', 'TESTING', 'REVIEW', 'SYSTEM'].includes(c)) as NotificationCategory[])
    : [];

  const rawSeverity = (params.get('severity') || 'ALL').toUpperCase();
  const severity = (['ALL', 'ALERT', 'SUCCESS', 'INFO'].includes(rawSeverity) ? rawSeverity : 'ALL') as NotificationSeverity;

  const rawTime = (params.get('timeframe') || 'ALL').toUpperCase();
  const timeframe = (['ALL', 'TODAY', 'WEEK', 'MONTH'].includes(rawTime) ? rawTime : 'ALL') as NotificationTimeframe;

  const page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
  const pageSize = Math.max(5, parseInt(params.get('limit') || '10', 10) || 10);

  return {
    searchQuery: q,
    filters: {
      readStatus,
      categories,
      severity,
      timeframe,
      searchQuery: q,
    },
    page,
    pageSize,
  };
}

function writeNotificationState(
  q: string,
  filters: NotificationFiltersState,
  page: number,
  limit: number
): string {
  const p = new URLSearchParams();
  if (q.trim()) p.set('q', q.trim());
  if (filters.readStatus !== 'ALL') p.set('status', filters.readStatus);
  if (filters.categories && filters.categories.length > 0) {
    p.set('categories', filters.categories.join(','));
  }
  if (filters.severity !== 'ALL') p.set('severity', filters.severity);
  if (filters.timeframe !== 'ALL') p.set('timeframe', filters.timeframe);
  if (page > 1) p.set('page', String(page));
  if (limit !== 10) p.set('limit', String(limit));
  return p.toString();
}

function NotificationsPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const confirm = useConfirm();
  const { can } = useAuth();
  const canPublishAnnouncements = can('settings:manage');

  const {
    notifications,
    unreadCount,
    readCount,
    isLoading,
    markAsRead,
    markAllAsRead,
    markBulkAsRead,
    deleteNotification,
    deleteBulk,
    refreshNotifications,
  } = useNotifications();

  // Initialize from URL search parameters
  const initialState = useMemo(() => readNotificationState(searchParams), []); // eslint-disable-line react-hooks/exhaustive-deps

  const [searchInput, setSearchInput] = useState(initialState.searchQuery);
  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialState.searchQuery);
  const [filters, setFilters] = useState<NotificationFiltersState>(initialState.filters);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectCountInput, setSelectCountInput] = useState('10');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Pagination states
  const [currentPage, setCurrentPage] = useState(initialState.page);
  const [pageSize, setPageSize] = useState(initialState.pageSize);

  // 300ms Debounced search input -> searchQuery state
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== searchQuery) {
        setSearchQuery(searchInput);
        setCurrentPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, searchQuery]);

  // Synchronize state changes to URL search params (replaceState prevents cluttered history entries)
  useEffect(() => {
    const qs = writeNotificationState(searchQuery, filters, currentPage, pageSize);
    const target = qs ? `${pathname}?${qs}` : pathname;
    if (typeof window !== 'undefined' && window.location.pathname + window.location.search !== target) {
      window.history.replaceState(null, '', target);
    }
  }, [searchQuery, filters, currentPage, pageSize, pathname]);

  // Listen to browser Back / Forward (popstate)
  useEffect(() => {
    const onPop = () => {
      const next = readNotificationState(new URLSearchParams(window.location.search));
      setSearchInput(next.searchQuery);
      setSearchQuery(next.searchQuery);
      setFilters(next.filters);
      setCurrentPage(next.page);
      setPageSize(next.pageSize);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleMarkAsRead = async (id: string) => {
    if (!id || id === 'undefined' || id === 'null') return;
    try {
      await markAsRead(id);
    } catch (err) {
      console.error('Failed to mark notification read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      await markAllAsRead();
      toast.success('All notifications marked as read.', 'Notifications');
    } catch (err) {
      console.error('Failed to mark all read:', err);
      toast.error('Failed to mark all notifications as read.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!id || id === 'undefined' || id === 'null') return;
    try {
      await deleteNotification(id);
      toast.info('Notification dismissed.', 'Removed');
    } catch (err) {
      console.error('Failed to delete notification:', err);
      toast.error('Failed to delete notification.');
    }
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshNotifications();
      toast.success('Notifications are up to date.', 'Refreshed');
    } catch {
      toast.error('Failed to refresh notifications.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSelectByCount = () => {
    const parsed = parseInt(selectCountInput, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast.error('Enter a number greater than 0.');
      return;
    }
    const count = Math.min(parsed, filteredNotifications.length);
    const ids = filteredNotifications
      .slice(0, count)
      .map((n) => n.id)
      .filter((id): id is string => Boolean(id && id !== 'undefined'));
    setSelectedIds(new Set(ids));
  };

  const handleCardClick = (e: React.MouseEvent, item: NotificationItem) => {
    if ((e.target as HTMLElement).closest('button, a, input, label')) {
      return;
    }
    if (!item?.id || item.id === 'undefined') return;
    if (isSelectionMode) {
      toggleSelect(item.id);
      return;
    }
    if (!item.isRead) {
      handleMarkAsRead(item.id);
    }

    const target = getNotificationTarget(item);
    if (target.isFallback) {
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) next.delete(item.id);
        else next.add(item.id);
        return next;
      });
      return;
    }

    if (target.isExternal) {
      window.open(target.href, '_blank', 'noopener,noreferrer');
    } else {
      router.push(target.href);
    }
  };

  // Live filter evaluation
  const filteredNotifications = useMemo(() => {
    const activeFiltersWithSearch: NotificationFiltersState = {
      ...filters,
      searchQuery,
    };
    return notifications.filter((n) => matchNotification(n, activeFiltersWithSearch));
  }, [notifications, filters, searchQuery]);

  // Paginated notifications slice
  const totalItems = filteredNotifications.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const paginatedNotifications = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredNotifications.slice(start, start + pageSize);
  }, [filteredNotifications, currentPage, pageSize]);

  // Active filters count for deep filter button badge
  const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);

  // Handlers for Quick Status Tabs
  const handleSetReadStatus = (status: NotificationReadStatus) => {
    setFilters((prev) => ({ ...prev, readStatus: status }));
    setCurrentPage(1);
  };

  // Remove a specific category from active filters
  const handleRemoveCategory = (cat: NotificationCategory) => {
    setFilters((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c !== cat),
    }));
    setCurrentPage(1);
  };

  const handleClearAllFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSearchInput('');
    setSearchQuery('');
    setCurrentPage(1);
  };

  const hasAnyActiveFilters =
    filters.readStatus !== 'ALL' ||
    filters.categories.length > 0 ||
    filters.severity !== 'ALL' ||
    filters.timeframe !== 'ALL' ||
    searchQuery.trim().length > 0;

  const selectablePageIds = useMemo(
    () =>
      paginatedNotifications
        .map((n) => n.id)
        .filter((id): id is string => Boolean(id && id !== 'undefined' && id !== 'null')),
    [paginatedNotifications],
  );

  const allPageSelected =
    selectablePageIds.length > 0 &&
    selectablePageIds.every((id) => selectedIds.has(id));
  const selectedCount = selectedIds.size;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        selectablePageIds.forEach((id) => next.delete(id));
      } else {
        selectablePageIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const exitSelectionMode = () => {
    setIsSelectionMode(false);
    setSelectedIds(new Set());
  };

  const handleBulkMarkAsRead = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setIsProcessing(true);
    try {
      await markBulkAsRead(ids);
      exitSelectionMode();
      toast.success(`${ids.length} notification${ids.length === 1 ? '' : 's'} marked as read.`);
    } catch (err) {
      console.error('Failed to bulk mark as read:', err);
      toast.error('Failed to mark selected notifications as read.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    const ok = await confirm({
      title: `Delete ${ids.length} notification${ids.length === 1 ? '' : 's'}?`,
      message: 'Selected notifications will be permanently removed and cannot be undone.',
      confirmText: `Delete (${ids.length})`,
      confirmVariant: 'danger',
      cancelText: 'Cancel',
    });
    if (!ok) return;

    setIsProcessing(true);
    try {
      await deleteBulk(ids);
      exitSelectionMode();
      toast.info(`${ids.length} notification${ids.length === 1 ? '' : 's'} deleted.`, 'Removed');
    } catch (err) {
      console.error('Failed to bulk delete notifications:', err);
      toast.error('Failed to delete selected notifications.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out">
      {/* Top Header Section matching other pages */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              Notifications
            </h1>
            {unreadCount > 0 && (
              <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                {unreadCount} unread
              </span>
            )}
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">
            Real-time platform alerts, security validation audits, and automated test build milestones.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {paginatedNotifications.length > 0 && (
            <button
              type="button"
              onClick={() => (isSelectionMode ? exitSelectionMode() : setIsSelectionMode(true))}
              disabled={isProcessing}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                isSelectionMode
                  ? 'bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-300'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>{isSelectionMode ? 'Done' : 'Select'}</span>
            </button>
          )}
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllAsRead}
              disabled={isProcessing}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <svg className="w-4 h-4 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
              </svg>
              <span>Mark all as read</span>
            </button>
          )}
          {canPublishAnnouncements && (
            <button
              type="button"
              onClick={() => setIsAnnouncementModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700 cursor-pointer"
            >
              <Megaphone className="h-4 w-4" aria-hidden="true" />
              <span>New announcement</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-600 dark:text-slate-300 transition-all shadow-xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            title="Refresh notifications"
            aria-label="Refresh notifications"
          >
            <svg className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-brand-600 dark:text-brand-400' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>
      </div>

      {canPublishAnnouncements && (
        <PlatformAnnouncementModal
          isOpen={isAnnouncementModalOpen}
          onClose={() => setIsAnnouncementModalOpen(false)}
          onPublished={async () => {
            await refreshNotifications();
          }}
        />
      )}

      {/* Filter Toolbar & Search Bar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Status Segment Control: All / Unread / Read */}
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
            {[
              { id: 'ALL' as NotificationReadStatus, label: 'All', count: notifications.length },
              { id: 'UNREAD' as NotificationReadStatus, label: 'Unread', count: unreadCount },
              { id: 'READ' as NotificationReadStatus, label: 'Read', count: readCount },
            ].map((tab) => {
              const isActive = filters.readStatus === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleSetReadStatus(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                    isActive
                      ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className={`text-xs px-1.5 py-0.2 rounded-full font-bold ${
                        isActive
                          ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400'
                          : 'bg-slate-300/60 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Deep Filter Trigger & Search Bar */}
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            {/* Deep Filter Modal Button */}
            <button
              onClick={() => setIsFilterModalOpen(true)}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl border transition-all flex items-center gap-2 cursor-pointer shadow-xs whitespace-nowrap ${
                activeFilterCount > 0
                  ? 'bg-brand-50 dark:bg-brand-950/50 border-brand-500 text-brand-600 dark:text-brand-400 ring-2 ring-brand-500/20'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60'
              }`}
            >
              <svg className="w-4 h-4 text-brand-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
              </svg>
              <span>Deep Filter</span>
              {activeFilterCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-brand-600 text-white text-xs flex items-center justify-center font-bold">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {/* Real-time Search */}
            <div className="relative flex-1 lg:w-72">
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search title, mini app, message..."
                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 pl-9 pr-8 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 shadow-xs"
              />
              <svg className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearchQuery('');
                  }}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Active Filter Chips / Indicators Row */}
        {hasAnyActiveFilters && (
          <div className="flex items-center gap-2 flex-wrap pt-1 text-xs">
            <span className="text-slate-400 dark:text-slate-500 text-xs font-semibold uppercase tracking-wider">
              Active:
            </span>

            {/* Read Status Chip */}
            {filters.readStatus !== 'ALL' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/60">
                <span>Status: {filters.readStatus === 'UNREAD' ? 'Unread' : 'Read'}</span>
                <button
                  onClick={() => handleSetReadStatus('ALL')}
                  className="hover:text-rose-500 cursor-pointer ml-0.5"
                >
                  ✕
                </button>
              </span>
            )}

            {/* Categories Chips */}
            {filters.categories.map((cat) => (
              <span
                key={cat}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60"
              >
                <span>Category: {cat}</span>
                <button
                  onClick={() => handleRemoveCategory(cat)}
                  className="hover:text-rose-500 cursor-pointer ml-0.5"
                >
                  ✕
                </button>
              </span>
            ))}

            {/* Severity Chip */}
            {filters.severity !== 'ALL' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                <span>Severity: {filters.severity}</span>
                <button
                  onClick={() => setFilters((prev) => ({ ...prev, severity: 'ALL' }))}
                  className="hover:text-rose-500 cursor-pointer ml-0.5"
                >
                  ✕
                </button>
              </span>
            )}

            {/* Timeframe Chip */}
            {filters.timeframe !== 'ALL' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                <span>Time: {filters.timeframe}</span>
                <button
                  onClick={() => setFilters((prev) => ({ ...prev, timeframe: 'ALL' }))}
                  className="hover:text-rose-500 cursor-pointer ml-0.5"
                >
                  ✕
                </button>
              </span>
            )}

            {/* Search query chip */}
            {searchQuery.trim() && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                <span>Query: &quot;{searchQuery}&quot;</span>
                <button
                  onClick={() => setSearchQuery('')}
                  className="hover:text-rose-500 cursor-pointer ml-0.5"
                >
                  ✕
                </button>
              </span>
            )}

            {/* Clear All Button */}
            <button
              onClick={handleClearAllFilters}
              className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer ml-1 inline-flex items-center gap-1"
            >
              <span>Reset all</span>
            </button>
          </div>
        )}
      </div>

      {/* Deep Filter Modal Dialog */}
      <NotificationFilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        filters={filters}
        onApply={(newFilters) => setFilters(newFilters)}
        notifications={notifications}
      />

      {/* Notifications Feed */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700/60 shadow-xs">
          <svg className="animate-spin h-8 w-8 text-brand-600 dark:text-brand-400" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          <span className="text-xs text-slate-500 dark:text-slate-400 mt-3 font-medium">Loading notifications...</span>
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="bg-white dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/60 p-12 text-center shadow-xs">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 mb-3 border border-slate-200 dark:border-slate-700">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
            </svg>
          </div>
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
            {hasAnyActiveFilters ? 'No matching notifications found' : 'No notifications'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            {hasAnyActiveFilters
              ? 'No notifications match the active filter criteria. Try resetting your filters or search query.'
              : "You're all caught up! New platform alerts and pipeline events will appear here in real time."}
          </p>
          {hasAnyActiveFilters && (
            <button
              onClick={handleClearAllFilters}
              className="mt-4 px-4 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <span>Reset all filters</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-800/50 rounded-2xl shadow-xs border border-slate-200 dark:border-slate-700/50 overflow-hidden divide-y divide-slate-100 dark:divide-slate-700/40">
          {/* Bulk Selection Toolbar (shown only when selection mode is active) */}
          {isSelectionMode && (
            <div className="px-4 py-2.5 sm:px-5 bg-slate-50/70 dark:bg-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllOnPage}
                    aria-label="Select all notifications on this page"
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 accent-brand-600 dark:accent-brand-500 text-brand-600 dark:text-brand-500 focus:ring-brand-500 cursor-pointer"
                  />
                  <span>
                    {selectedCount > 0 ? `${selectedCount} selected` : 'Select all on page'}
                  </span>
                </label>

                <div className="inline-flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 pl-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Select first</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, filteredNotifications.length)}
                    value={selectCountInput}
                    onChange={(e) => setSelectCountInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSelectByCount();
                      }
                    }}
                    aria-label="Number of notifications to select"
                    className="w-16 h-7 px-2 text-xs font-mono tabular-nums text-center rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-brand-500"
                  />
                  <button
                    type="button"
                    onClick={handleSelectByCount}
                    disabled={isProcessing || filteredNotifications.length === 0}
                    className="h-7 px-2.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Select
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedCount > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleBulkMarkAsRead}
                      disabled={isProcessing}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Mark as read ({selectedCount})
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkDelete}
                      disabled={isProcessing}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/60 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-700 dark:text-red-300 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Delete ({selectedCount})
                    </button>
                    <button
                      type="button"
                      onClick={clearSelection}
                      disabled={isProcessing}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {paginatedNotifications.map((item, idx) => {
            const style = getNotificationTypeStyle(item.type, item.title);
            const target = getNotificationTarget(item);
            const itemKey = item.id || `notif-page-${idx}-${item.createdAt || ''}`;
            const isSelected = isSelectionMode && Boolean(item.id && selectedIds.has(item.id));
            const isExpanded = Boolean(item.id && expandedIds.has(item.id));

            return (
              <div
                key={itemKey}
                onClick={(e) => handleCardClick(e, item)}
                className={`group relative px-4 py-3 sm:px-5 sm:py-3.5 transition-colors duration-150 flex items-start justify-between gap-3 cursor-pointer ${
                  isSelected
                    ? 'bg-brand-50/50 hover:bg-brand-50/80 dark:bg-brand-900/20 dark:hover:bg-brand-900/30'
                    : !item.isRead
                      ? 'bg-brand-50/25 dark:bg-slate-800/80 hover:bg-brand-50/45 dark:hover:bg-slate-800'
                      : 'bg-white dark:bg-slate-800/40 hover:bg-slate-50/80 dark:hover:bg-slate-800/70'
                }`}
              >
                {/* Left: Checkbox (when selecting), Category Avatar & Content */}
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {isSelectionMode && (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => item.id && toggleSelect(item.id)}
                      aria-label={`Select notification ${item.title}`}
                      className="mt-2 w-4 h-4 rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 accent-brand-600 dark:accent-brand-500 text-brand-600 dark:text-brand-500 focus:ring-brand-500 cursor-pointer flex-shrink-0"
                    />
                  )}
                  <div
                    className={`mt-0.5 w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 border ${style.bg} [&_svg]:w-4 [&_svg]:h-4`}
                  >
                    {style.icon}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {!item.isRead && (
                        <span className="w-2 h-2 rounded-full bg-brand-600 dark:bg-brand-400 flex-shrink-0" aria-label="Unread" />
                      )}
                      <h4
                        className={`text-xs sm:text-sm truncate group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors ${
                          !item.isRead
                            ? 'text-slate-900 dark:text-white font-semibold'
                            : 'text-slate-700 dark:text-slate-200 font-medium'
                        }`}
                      >
                        {item.title}
                      </h4>
                    </div>

                    <p
                      className={`text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed ${
                        isExpanded ? 'whitespace-pre-wrap' : 'line-clamp-2'
                      }`}
                    >
                      {item.message}
                    </p>

                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                      <span className="tabular-nums shrink-0">
                        {formatNotificationRelativeTime(item.createdAt)}
                      </span>
                      {!target.isFallback && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate font-medium text-slate-500 dark:text-slate-400 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">
                            {target.label} {target.isExternal ? '↗' : '→'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Quiet Row Actions */}
                <div className="flex items-center gap-1 flex-shrink-0 pt-0.5" onClick={(e) => e.stopPropagation()}>
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => handleMarkAsRead(item.id)}
                      className="px-2 py-1 text-xs font-medium rounded-lg text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                      title="Mark as read"
                    >
                      Mark read
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="p-1.5 rounded-lg text-slate-400 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all cursor-pointer"
                    title="Delete notification"
                    aria-label="Delete notification"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pagination Bar */}
        {totalItems >= 5 && (
          <div className="bg-white dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/50 px-4 py-3 shadow-xs">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalItems}
              pageSize={pageSize}
              pageSizeOptions={[5, 10, 20, 50]}
              showPageSizeSelector
              showTotal
              onPageChange={(page) => setCurrentPage(page)}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setCurrentPage(1);
              }}
            />
          </div>
        )}
      </div>
    )}
  </div>
);
}

export default function NotificationsPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full h-64 flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
        </div>
      }
    >
      <NotificationsPageContent />
    </Suspense>
  );
}
