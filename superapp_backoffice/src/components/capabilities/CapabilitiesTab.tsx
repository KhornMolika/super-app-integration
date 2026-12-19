'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams, usePathname, useRouter } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { CapabilityItem, permissionsApi } from '@/api/permissions.api';
import { toast } from '@/components/ui/Toast';
import { useCapabilityView } from '@/components/capabilities/capability-view';
import {
  Copy,
  Check,
  Package,
  Smartphone,
  ArrowRight,
  Search,
  X,
  Plus,
  Table as TableIcon,
  LayoutGrid,
  Shield,
  RotateCcw,
  Power,
  Pencil,
} from 'lucide-react';
import { Pagination } from '@/components/ui/Pagination';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { getCapabilityVisual } from '@/lib/capability-visuals';
import {
  CAPABILITY_CATEGORY_OPTIONS,
  formatCapabilityCategory,
  getCapabilityCategoryKey,
} from '@/lib/capability-form.util';
import { CleanDropdownOption } from '@/components/ui/CleanDropdown';
import { IntegrationMethodOption, getCapabilityMethodSyntax } from '@/lib/capability-methods';
import { copyText } from '@/lib/clipboard';

const CAPABILITY_METHOD_FILTERS = ['WEBVIEW', 'FLUTTER_PACKAGE', 'NATIVE_SDK'] as const;

function parseMethodFilter(value: string | null | undefined): IntegrationMethodOption {
  const normalized = String(value || '').toUpperCase();
  return (CAPABILITY_METHOD_FILTERS as readonly string[]).includes(normalized)
    ? (normalized as IntegrationMethodOption)
    : 'ALL';
}

interface CapabilitiesTabProps {
  capabilities: CapabilityItem[];
  archivedCapabilities?: CapabilityItem[];
  loading?: boolean;
  onSyncGitLab?: () => void;
  onReload?: () => void | Promise<void>;
  isSyncingGitLab?: boolean;
  getPermissionIcon?: (key?: string) => React.ReactNode;
}

export function CapabilitiesTab({
  capabilities = [],
  archivedCapabilities = [],
  loading = false,
  onSyncGitLab,
  onReload,
  isSyncingGitLab = false,
}: CapabilitiesTabProps) {
  const view = useCapabilityView();
  const canManageAllowlist = view.canEditCatalog;
  const confirm = useConfirm();

  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const initialSearch = searchParams?.get('q') || '';
  const initialCategory = searchParams?.get('category') || 'ALL';
  const initialMethod = parseMethodFilter(searchParams?.get('method'));
  const initialPage = Math.max(1, parseInt(searchParams?.get('page') || '1', 10));
  const initialLimit = Math.max(5, parseInt(searchParams?.get('limit') || '10', 10));
  const initialView = searchParams?.get('view') === 'grid' ? 'grid' : 'table';

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [selectedIntegrationMethod, setSelectedIntegrationMethod] =
    useState<IntegrationMethodOption>(initialMethod);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(initialLimit);
  const [viewMode, setViewMode] = useState<'table' | 'grid'>(initialView);
  const [recordScope, setRecordScope] = useState<'active' | 'archived'>('active');
  const [isActionBusy, setIsActionBusy] = useState<string | null>(null);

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

  // Synchronize state with browser URL search params
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);

    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    else params.delete('q');

    if (selectedCategory !== 'ALL') params.set('category', selectedCategory);
    else params.delete('category');

    if (selectedIntegrationMethod !== 'ALL') params.set('method', selectedIntegrationMethod);
    else params.delete('method');

    if (currentPage > 1) params.set('page', String(currentPage));
    else params.delete('page');

    if (pageSize !== 10) params.set('limit', String(pageSize));
    else params.delete('limit');

    if (viewMode !== 'table') params.set('view', viewMode);
    else params.delete('view');

    const qs = params.toString();
    const target = qs ? `${pathname}?${qs}` : pathname;
    if (window.location.pathname + window.location.search !== target && window.history?.replaceState) {
      window.history.replaceState(null, '', target);
    }
  }, [searchQuery, selectedCategory, selectedIntegrationMethod, currentPage, pageSize, viewMode, pathname]);

  // Handle popstate on browser Back/Forward
  useEffect(() => {
    const onPop = () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q') || '';
      setSearchInput(q);
      setSearchQuery(q);
      setSelectedCategory(params.get('category') || 'ALL');
      setSelectedIntegrationMethod(parseMethodFilter(params.get('method')));
      setCurrentPage(Math.max(1, parseInt(params.get('page') || '1', 10)));
      setPageSize(Math.max(5, parseInt(params.get('limit') || '10', 10)));
      setViewMode(params.get('view') === 'grid' ? 'grid' : 'table');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const [localCaps, setLocalCaps] = useState<CapabilityItem[]>(capabilities);
  useEffect(() => {
    setLocalCaps(capabilities);
  }, [capabilities]);

  const safeCapabilities = useMemo(
    () => (Array.isArray(localCaps) ? localCaps : []),
    [localCaps],
  );

  const handleToggleActive = async (cap: CapabilityItem, next: boolean) => {
    const ok = await confirm({
      title: next ? `Enable ${cap.name}?` : `Disable ${cap.name}?`,
      message: next
        ? 'MiniApps can use this capability in the Super App host shell again.'
        : 'MiniApps will no longer be able to use this capability until it is enabled again.',
      confirmText: next ? 'Enable capability' : 'Disable capability',
      confirmVariant: next ? 'primary' : 'danger',
      cancelText: 'Cancel',
    });
    if (!ok) return;
    setIsActionBusy(`active-${cap.id}`);
    try {
      await permissionsApi.update(cap.id, { isActive: next });
      setLocalCaps((prev) =>
        prev.map((c) => (c.id === cap.id ? { ...c, isActive: next, isAllowed: true, status: next ? 'Active' : 'Disabled' } : c)),
      );
      toast.success(next ? 'Capability enabled.' : 'Capability disabled.');
      await onReload?.();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update capability status.');
    } finally {
      setIsActionBusy(null);
    }
  };

  const handleRestoreCapability = async (cap: CapabilityItem) => {
    const ok = await confirm({
      title: `Restore ${cap.name}?`,
      message: 'The capability will become active and available to MiniApps again.',
      confirmText: 'Restore capability',
      confirmVariant: 'primary',
      cancelText: 'Cancel',
    });
    if (!ok) return;
    setIsActionBusy(`restore-${cap.id}`);
    try {
      await permissionsApi.restoreCapability(cap.id);
      toast.success('Capability restored.');
      await onReload?.();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to restore capability.');
    } finally {
      setIsActionBusy(null);
    }
  };

  const safeArchived = useMemo(
    () => (Array.isArray(archivedCapabilities) ? archivedCapabilities : []),
    [archivedCapabilities],
  );
  const sourceCapabilities = useMemo(
    () => (recordScope === 'archived' ? safeArchived : safeCapabilities),
    [recordScope, safeArchived, safeCapabilities],
  );

  // Always show the canonical category list so every role sees the same filter
  // options, even when some categories only contain disabled or archived rows.
  const categoryOptions: CleanDropdownOption[] = useMemo(
    () => [
      { value: 'ALL', label: 'All Categories' },
      ...CAPABILITY_CATEGORY_OPTIONS.slice()
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((option) => ({ value: option.value, label: option.label })),
    ],
    [],
  );

  const integrationMethodOptions: CleanDropdownOption[] = [
    { value: 'ALL', label: 'All Methods' },
    { value: 'WEBVIEW', label: 'WebView (JS SDK)' },
    { value: 'FLUTTER_PACKAGE', label: 'Flutter Package (Dart)' },
    { value: 'NATIVE_SDK', label: 'Native SDK (iOS/Android)' },
  ];

  // Filter capabilities by search and category
  const filteredCapabilities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceCapabilities.filter((cap) => {
      const categoryKey = getCapabilityCategoryKey(cap.category);

      if (selectedCategory !== 'ALL' && categoryKey !== selectedCategory) {
        return false;
      }

      const methodSyntax = getCapabilityMethodSyntax(
        cap.key,
        selectedIntegrationMethod,
        cap.jsBridgeMethod,
        (cap as any).metadata,
        cap.category
      );

      if (q) {
        const matchesName = cap.name?.toLowerCase().includes(q);
        const matchesKey = cap.key?.toLowerCase().includes(q);
        const matchesDesc = cap.description?.toLowerCase().includes(q);
        const matchesMethod = cap.jsBridgeMethod?.toLowerCase().includes(q);
        const matchesPkg = cap.providerPackage?.toLowerCase().includes(q);
        const matchesConcise = methodSyntax.concise.toLowerCase().includes(q);
        const matchesFull = methodSyntax.full.toLowerCase().includes(q);
        return (
          matchesName ||
          matchesKey ||
          matchesDesc ||
          matchesMethod ||
          matchesPkg ||
          matchesConcise ||
          matchesFull
        );
      }

      return true;
    });
  }, [sourceCapabilities, searchQuery, selectedCategory, selectedIntegrationMethod]);

  // Pagination calculation
  const totalItems = filteredCapabilities.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredCapabilities.slice(start, start + pageSize);
  }, [filteredCapabilities, safePage, pageSize]);

  const handleCopy = (e: React.MouseEvent, text: string, id: string) => {
    e.stopPropagation();
    e.preventDefault();
    copyText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setSearchQuery('');
    setSelectedCategory('ALL');
    setSelectedIntegrationMethod('ALL');
    setRecordScope('active');
    setCurrentPage(1);
  };

  const selectedMethodShortLabel =
    selectedIntegrationMethod === 'WEBVIEW'
      ? 'WebView'
      : selectedIntegrationMethod === 'FLUTTER_PACKAGE'
        ? 'Flutter'
        : selectedIntegrationMethod === 'NATIVE_SDK'
          ? 'Native SDK'
          : null;
  const methodQuery =
    selectedIntegrationMethod === 'ALL'
      ? ''
      : `?method=${encodeURIComponent(selectedIntegrationMethod)}`;

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Card
            key={i}
            className="p-5 flex flex-col justify-between space-y-4 bg-white dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 animate-pulse"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="space-y-1.5 flex-1">
                <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-2/3" />
                <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-1/3" />
              </div>
            </div>
            <div className="h-10 bg-slate-100 dark:bg-slate-800/60 rounded" />
            <div className="h-8 bg-slate-100 dark:bg-slate-800/60 rounded" />
          </Card>
        ))}
      </div>
    );
  }

  if (safeCapabilities.length === 0 && safeArchived.length === 0) {
    return (
      <Card className="p-12 text-center text-slate-400 dark:text-slate-500 space-y-3 bg-white dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl">
        <Smartphone className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
        <div>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            No active capabilities found in registry
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Synchronize host shell capabilities directly from GitLab repository to populate the directory.
          </p>
        </div>
        {onSyncGitLab && (
          <button
            type="button"
            onClick={onSyncGitLab}
            disabled={isSyncingGitLab}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 border border-brand-200 dark:border-brand-800 hover:bg-brand-100 transition-colors cursor-pointer"
          >
            {isSyncingGitLab ? 'Syncing...' : 'Sync from GitLab'}
          </button>
        )}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search, Filter & View Toggle Toolbar */}
      <SearchFilterBar
        searchValue={searchInput}
        onSearchChange={(val) => setSearchInput(val)}
        searchPlaceholder="Search by name, key, or method (e.g. .postMessage, .takePhoto)..."
        filters={[
          ...(canManageAllowlist
            ? [
                {
                  id: 'scope',
                  label: 'Catalog',
                  value: recordScope,
                  onChange: (val: string) => {
                    setRecordScope(val === 'archived' ? 'archived' : 'active');
                    setSelectedCategory('ALL');
                    setCurrentPage(1);
                  },
                  options: [
                    { value: 'active', label: `Catalog (${safeCapabilities.length})` },
                    { value: 'archived', label: `Archived (${safeArchived.length})` },
                  ],
                  dropdownWidth: 'w-48',
                },
              ]
            : []),
          {
            id: 'category',
            label: 'Category',
            value: selectedCategory,
            onChange: (val: string) => {
              setSelectedCategory(val);
              setCurrentPage(1);
            },
            options: categoryOptions,
            dropdownWidth: 'w-52',
          },
          {
            id: 'method',
            label: 'Method',
            value: selectedIntegrationMethod,
            onChange: (val) => {
              setSelectedIntegrationMethod(parseMethodFilter(String(val)));
              setCurrentPage(1);
            },
            options: integrationMethodOptions,
            dropdownWidth: 'w-56',
          },
        ]}
        isFiltered={
          searchInput.trim() !== '' ||
          selectedCategory !== 'ALL' ||
          selectedIntegrationMethod !== 'ALL' ||
          recordScope !== 'active'
        }
        onResetFilters={handleResetFilters}
        rightSlot={
          <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 shrink-0">
            <button
              type="button"
              onClick={() => {
                setViewMode('table');
                setPageSize(10);
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
              title="Table View"
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Table</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('grid');
                setPageSize(6);
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
              title="Grid View"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Grid</span>
            </button>
          </div>
        }
      />

      {/* Capabilities Content */}
      {paginatedItems.length === 0 ? (
        <Card className="p-12 text-center text-slate-400 dark:text-slate-500 space-y-3 bg-white dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {searchQuery.trim()
              ? `No capabilities match "${searchQuery.trim()}".`
              : 'No capabilities match the selected filters.'}
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline cursor-pointer"
          >
            Clear Filters
          </button>
        </Card>
      ) : viewMode === 'table' ? (
        /* Clean Enterprise Table View */
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Capability</th>
                  <th className="py-3 px-3">
                    <span className="inline-flex items-center gap-1.5">
                      Method Call
                      {selectedMethodShortLabel && (
                        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-slate-600 dark:bg-slate-700/70 dark:text-slate-300">
                          {selectedMethodShortLabel}
                        </span>
                      )}
                    </span>
                  </th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paginatedItems.map((cap) => {
                  const visual = getCapabilityVisual(cap.key, cap.name, cap.description);
                  const Icon = visual.Icon;
                  const detailHref = `/capabilities/${cap.id || cap.key}${methodQuery}`;
                  const methodSyntax = getCapabilityMethodSyntax(
                    cap.key,
                    selectedIntegrationMethod,
                    cap.jsBridgeMethod,
                    (cap as any).metadata,
                    cap.category
                  );
                  const isArchived =
                    recordScope === 'archived' ||
                    Boolean(cap.isArchived || cap.status === 'Archived');
                  const isDisabled =
                    !isArchived &&
                    (cap.isActive === false ||
                      (cap as any).isActive === false ||
                      cap.status === 'Disabled');
                  const isDeprecated =
                    !isArchived &&
                    !isDisabled &&
                    Boolean((cap as any).isDeprecated || cap.status === 'Deprecated');
                  const statusLabel = isArchived
                    ? 'Archived'
                    : isDisabled
                      ? 'Disabled'
                      : isDeprecated
                        ? 'Deprecated'
                        : 'Active';

                  return (
                    <tr
                      key={cap.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors group"
                    >
                      {/* Capability Name & Key (no description underneath) */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl ${visual.bgColor} ${visual.borderColor} border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105`}
                          >
                            <Icon className={`w-4 h-4 ${visual.iconColor}`} />
                          </div>
                          <div className="flex items-center gap-2 min-w-0">
                            <Link
                              href={detailHref}
                              className="font-bold text-slate-900 dark:text-slate-100 text-sm hover:text-brand-600 dark:hover:text-brand-400 transition-colors truncate"
                            >
                              {cap.name}
                            </Link>
                            <button
                              type="button"
                              onClick={(e) => handleCopy(e, cap.key || '', `key-${cap.id}`)}
                              className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                              title="Click to copy key"
                            >
                              <span>#{cap.key}</span>
                              {copiedKey === `key-${cap.id}` ? (
                                <Check className="w-2.5 h-2.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-2.5 h-2.5 opacity-60" />
                              )}
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Method Call */}
                      <td className="py-3.5 px-3">
                        <div className="inline-flex max-w-full items-center gap-2 p-1.5 pr-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 hover:border-brand-500/40 transition-colors">
                          <code
                            className="font-mono text-xs font-bold text-accent-600 dark:text-accent-400 truncate max-w-[280px]"
                            title={methodSyntax.full}
                          >
                            {methodSyntax.full}
                          </code>
                          <button
                            type="button"
                            onClick={(e) => handleCopy(e, methodSyntax.full, `method-${cap.id}`)}
                            className="p-1 text-slate-400 hover:text-accent-600 dark:hover:text-accent-400 shrink-0 transition-colors cursor-pointer"
                            title={`Copy invocation (${methodSyntax.full})`}
                          >
                            {copiedKey === `method-${cap.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Catalog Status */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border ${
                            isArchived
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              : isDisabled
                                ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                : isDeprecated
                                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isArchived || isDeprecated
                                ? 'bg-amber-500'
                                : isDisabled
                                  ? 'bg-slate-400'
                                  : 'bg-emerald-500'
                            }`}
                          />
                          <span>{statusLabel}</span>
                        </span>
                      </td>

                      {/* Action */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {canManageAllowlist ? (
                          <ActionMenu
                            ariaLabel={`Actions for ${cap.name}`}
                            align="right"
                            items={[
                              {
                                label: 'View details',
                                icon: <ArrowRight className="h-3.5 w-3.5" />,
                                onClick: () => router.push(detailHref),
                              },
                              ...(isArchived
                                ? [
                                    {
                                      label: isActionBusy === `restore-${cap.id}` ? 'Restoring...' : 'Restore capability',
                                      icon: <RotateCcw className="h-3.5 w-3.5" />,
                                      variant: 'primary' as const,
                                      disabled: isActionBusy !== null,
                                      onClick: () => handleRestoreCapability(cap),
                                    },
                                  ]
                                : [
                                    {
                                      label: 'Manage & Edit',
                                      icon: <Pencil className="h-3.5 w-3.5" />,
                                      onClick: () => router.push(`/capabilities/${cap.id || cap.key}/governance`),
                                    },
                                    {
                                      label:
                                        isActionBusy === `active-${cap.id}`
                                          ? 'Saving...'
                                          : cap.isActive === false
                                            ? 'Enable capability'
                                            : 'Disable capability',
                                      icon: <Power className="h-3.5 w-3.5" />,
                                      disabled: isActionBusy !== null,
                                      onClick: () => handleToggleActive(cap, cap.isActive === false),
                                    },                                  ]),
                            ]}
                          />
                        ) : (
                          <Link
                            href={detailHref}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-brand-600 dark:hover:text-brand-400 transition-colors group-hover:border-brand-500/30"
                          >
                            <span>View</span>
                            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Alternative Card Grid View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginatedItems.map((cap) => {
            const visual = getCapabilityVisual(cap.key, cap.name, cap.description);
            const Icon = visual.Icon;
            const detailHref = `/capabilities/${cap.id || cap.key}${methodQuery}`;
            const methodSyntax = getCapabilityMethodSyntax(
              cap.key,
              selectedIntegrationMethod,
              cap.jsBridgeMethod,
              (cap as any).metadata,
              cap.category
            );
            const isArchived =
              recordScope === 'archived' ||
              Boolean(cap.isArchived || cap.status === 'Archived');
            const isDisabled =
              !isArchived &&
              (cap.isActive === false || (cap as any).isActive === false || cap.status === 'Disabled');
            const isDeprecated =
              !isArchived &&
              !isDisabled &&
              Boolean((cap as any).isDeprecated || cap.status === 'Deprecated');
            const statusLabel = isArchived
              ? 'Archived'
              : isDisabled
                ? 'Disabled'
                : isDeprecated
                  ? 'Deprecated'
                  : 'Active';

            return (
              <Card
                key={cap.id}
                className="p-5 flex flex-col justify-between hover:border-brand-500/40 dark:hover:border-brand-500/40 hover:shadow-md transition-all group bg-white dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl"
              >
                <div className="space-y-3">
                  {/* Header: Icon, Name, Category, Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`p-2 rounded-xl ${visual.bgColor} ${visual.borderColor} border shrink-0 transition-transform group-hover:scale-105`}
                      >
                        <Icon className={`w-4 h-4 ${visual.iconColor}`} />
                      </div>
                      <div className="min-w-0">
                        <Link
                          href={detailHref}
                          className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate block hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                        >
                          {cap.name}
                        </Link>
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="text-xs font-mono text-slate-400 dark:text-slate-500">
                            {cap.key}
                          </span>
                          <span className="text-xs text-slate-400">•</span>
                          <span className={`text-xs font-semibold ${visual.badgeTextColor}`}>
                            {formatCapabilityCategory(cap.category)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 border ${statusLabel === 'Active'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60'
                        : statusLabel === 'Archived' || statusLabel === 'Deprecated'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200/80 dark:border-slate-700'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>

                  {/* Description */}
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {cap.description}
                  </p>

                  {/* Technical Code Snippet Box */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                    <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 hover:border-brand-500/30 transition-colors">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <code
                          className="font-mono text-xs font-bold text-accent-600 dark:text-accent-400 truncate"
                          title={methodSyntax.full}
                        >
                          {methodSyntax.full}
                        </code>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => handleCopy(e, methodSyntax.full, `method-${cap.id}`)}
                        className="p-1 text-slate-400 hover:text-accent-600 dark:hover:text-accent-400 shrink-0 transition-colors cursor-pointer"
                        title={`Copy invocation (${methodSyntax.full})`}
                      >
                        {copiedKey === `method-${cap.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {/* Badges Row: Provider Package & Permissions */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {cap.providerPackage && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-xs">
                          <Package className="w-3 h-3 text-slate-400" />
                          {cap.providerPackage}
                        </span>
                      )}

                      {cap.requiredPermissions?.map((perm) => (
                        <span
                          key={perm}
                          className="font-mono text-xs px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200/60 dark:border-blue-900/40"
                        >
                          {perm}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Footer with View Details & Actions */}
                <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-end text-xs">
                  <div className="flex items-center gap-2">
                    <Link
                      href={detailHref}
                      className="inline-flex items-center gap-1 font-semibold text-xs text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 group-hover:translate-x-0.5 transition-transform"
                    >
                      <span>View</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    {canManageAllowlist && (
                      <ActionMenu
                        ariaLabel={`Actions for ${cap.name}`}
                        align="right"
                        items={
                          isArchived
                            ? [
                                {
                                  label: isActionBusy === `restore-${cap.id}` ? 'Restoring...' : 'Restore capability',
                                  icon: <RotateCcw className="h-3.5 w-3.5" />,
                                  variant: 'primary',
                                  disabled: isActionBusy !== null,
                                  onClick: () => handleRestoreCapability(cap),
                                },
                              ]
                            : [
                                {
                                  label: 'Manage & Edit',
                                  icon: <Pencil className="h-3.5 w-3.5" />,
                                  onClick: () => router.push(`/capabilities/${cap.id || cap.key}/governance`),
                                },
                                {
                                  label: cap.isActive === false ? 'Enable capability' : 'Disable capability',
                                  icon: <Power className="h-3.5 w-3.5" />,
                                  disabled: isActionBusy !== null,
                                  onClick: () => handleToggleActive(cap, cap.isActive === false),
                                },                              ]
                        }
                      />
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {totalItems > 0 && (
        <div className="pt-4 border-t border-slate-200/60 dark:border-slate-800/80">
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
            pageSizeOptions={viewMode === 'table' ? [5, 10, 20, 50] : [3, 6, 9, 12]}
            showTotal={true}
          />
        </div>
      )}
    </div>
  );
}
