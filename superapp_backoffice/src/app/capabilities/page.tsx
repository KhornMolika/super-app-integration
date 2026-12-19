"use client";

import React, { useCallback, useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth';
import { toast } from '@/components/ui/Toast';
import {
  permissionsApi,
  PermissionProposal,
  CapabilityItem,
} from '@/api/permissions.api';
import { unwrapData } from '@/api';
import { CapabilitiesTab } from '@/components/capabilities/CapabilitiesTab';
import { ProposalsTab } from '@/components/capabilities/ProposalsTab';
import { useCapabilityView } from '@/components/capabilities/capability-view';
import { CreateProposalModal } from '@/components/capabilities/CreateProposalModal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/inputs';
import {
  Zap,
  GitPullRequest,
  PlusCircle,
  RefreshCw,
  Eye,
  ShieldCheck,
} from 'lucide-react';
import { renderCapabilityIcon } from '@/lib/capability-visuals';
import { useLiveRefresh } from '@/lib/realtime';

function CapabilitiesContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const parseTab = (t: string | null | undefined): 'CAPABILITIES' | 'PROPOSALS' =>
    t === 'proposals' ? 'PROPOSALS' : 'CAPABILITIES';
  const parseFilter = (f: string | null | undefined): 'PENDING' | 'ALL' =>
    String(f || '').toLowerCase() === 'pending' ? 'PENDING' : 'ALL';

  const { user } = useAuth();
  // What this person may do here, and the words used for them
  const view = useCapabilityView();
  // Local state enables instant 0ms tab transitions
  const [activeTab, setActiveTab] = useState<'CAPABILITIES' | 'PROPOSALS'>(() =>
    parseTab(searchParams?.get('tab'))
  );
  const [proposalSubFilter, setProposalSubFilter] = useState<'PENDING' | 'ALL'>(() =>
    parseFilter(searchParams?.get('filter'))
  );
  const [loading, setLoading] = useState(true);
  const [capabilities, setCapabilities] = useState<CapabilityItem[]>([]);
  const [archivedCapabilities, setArchivedCapabilities] = useState<CapabilityItem[]>([]);
  const [proposals, setProposals] = useState<PermissionProposal[]>([]);

  // Sync state if URL changes externally (e.g. back/forward button)
  useEffect(() => {
    const tabFromUrl = parseTab(searchParams?.get('tab'));
    const filterFromUrl = parseFilter(searchParams?.get('filter'));

    setActiveTab((prev) => (prev !== tabFromUrl ? tabFromUrl : prev));
    setProposalSubFilter((prev) => (prev !== filterFromUrl ? filterFromUrl : prev));
  }, [searchParams]);

  useEffect(() => {
    const handlePopState = () => {
      const urlParams = new URLSearchParams(window.location.search);
      setActiveTab(parseTab(urlParams.get('tab')));
      setProposalSubFilter(parseFilter(urlParams.get('filter')));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleTabChange = (newTab: 'CAPABILITIES' | 'PROPOSALS') => {
    if (newTab === activeTab) return;
    setActiveTab(newTab);

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.delete('page');
      params.delete('q');
      if (newTab === 'PROPOSALS') {
        params.set('tab', 'proposals');
        params.delete('category');
        params.delete('method');
        params.delete('allowlist');
        params.delete('view');
        if (proposalSubFilter === 'PENDING') {
          params.set('filter', 'pending');
        } else {
          params.delete('filter');
        }
      } else {
        params.delete('tab');
        params.delete('filter');
        params.delete('mine');
      }
      const q = params.toString();
      const newUrl = q ? `${pathname}?${q}` : pathname;
      window.history.replaceState(null, '', newUrl);
    }
  };

  const handleProposalFilterChange = (filter: 'PENDING' | 'ALL') => {
    setProposalSubFilter(filter);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (filter === 'PENDING') {
        params.set('filter', 'pending');
      } else {
        params.delete('filter');
      }
      const q = params.toString();
      const newUrl = q ? `${pathname}?${q}` : pathname;
      window.history.replaceState(null, '', newUrl);
    }
  };

  const [isSyncingGitLab, setIsSyncingGitLab] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  useEffect(() => {
    if (searchParams?.get('request') === '1' && view.canRequest) {
      setShowCreateModal(true);
    }
  }, [searchParams, view.canRequest]);

  const closeCreateModal = useCallback(() => {
    setShowCreateModal(false);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.has('request')) {
        params.delete('request');
        const q = params.toString();
        window.history.replaceState(null, '', `${pathname}${q ? `?${q}` : ''}`);
      }
    }
  }, [pathname]);

  const loadData = useCallback(async (quiet?: boolean) => {
    try {
      if (quiet !== true) setLoading(true);
      const [capData, propData, archivedData] = await Promise.all([
        (view.canEditCatalog
          ? permissionsApi.getManagedCapabilities()
          : permissionsApi.getCapabilities()
        ).catch(() => []),
        view.canSeeRequests ? permissionsApi.getProposals().catch(() => []) : Promise.resolve([]),
        view.canEditCatalog
          ? permissionsApi.getArchivedCapabilities().catch(() => [])
          : Promise.resolve([]),
      ]);
      setCapabilities(unwrapData(capData));
      setProposals(unwrapData(propData));
      setArchivedCapabilities(unwrapData(archivedData));
    } catch (err: any) {
      console.error('Failed to load capabilities data:', err);
    } finally {
      setLoading(false);
    }
  }, [view.canSeeRequests, view.canEditCatalog]);
  useLiveRefresh(['capability', 'proposal', 'miniapp'], () => loadData(true));

  const handleSyncGitLab = async () => {
    try {
      setIsSyncingGitLab(true);
      toast.info('Fetching SuperApp capabilities strictly from GitLab (branch: main)...');
      const res: any = await permissionsApi.syncGitLab();
      const count =
        res?.syncedCount ??
        res?.data?.syncedCount ??
        (Array.isArray(res?.capabilities) ? res.capabilities.length : 0);
      toast.success(
        `Synced ${count} capabilities from GitLab main directly into database registry!`,
      );
      await loadData();
    } catch (err: any) {
      toast.error(`GitLab sync failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSyncingGitLab(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pendingProposalsCount = proposals.filter((p) => p.status === 'PENDING_REVIEW').length;

  const getPermissionIcon = (key?: string) => renderCapabilityIcon(key);

  return (
    <ProtectedRoute permission="permission:read">
      <div className="w-full min-w-0 space-y-6 animate-in fade-in duration-500 pb-12">
        {/* Sleek Header */}
        <PageHeader
          title="Capabilities"
          description={view.text.subtitle}
          badge={
            view.audience === 'overseer' ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                <Eye className="w-3 h-3" />
                View only
              </span>
            ) : undefined
          }
          actions={
            <>
              {view.canSync && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSyncGitLab}
                  disabled={isSyncingGitLab || loading}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold h-8 px-3"
                  title="Synchronize SuperApp capabilities strictly from GitLab main into Database Registry"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGitLab ? 'animate-spin' : ''}`} />
                  <span>{isSyncingGitLab ? 'Syncing...' : 'Sync from GitLab'}</span>
                </Button>
              )}

              {view.canEditCatalog && activeTab === 'CAPABILITIES' && (
                <Link
                  href="/capabilities/new"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold h-8 px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white shadow-xs transition-colors"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Add Capability</span>
                </Link>
              )}

              {!view.canEditCatalog && view.canRequest && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold h-8 px-3"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>{view.text.requestButton}</span>
                </Button>
              )}
            </>
          }
        />

        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <p>
            <strong>Authentication &amp; Authorization:</strong> the SuperApp host handles login, sessions, and token handoff, while capabilities are authorized host device APIs for WebView, Flutter Package, and Native SDK MiniApps. Deep Link apps use OS permissions and their own authentication.{' '}
            <Link
              href="/guidelines#authentication-authorization"
              className="font-semibold underline underline-offset-2 hover:text-sky-700 dark:hover:text-sky-100"
            >
              Read the guidelines
            </Link>
          </p>
        </div>

        {/* Streamlined 2-Tab Navigation */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 space-x-6 text-xs sm:text-sm">
          <button
            type="button"
            onClick={() => handleTabChange('CAPABILITIES')}
            className={`pb-3 font-semibold flex items-center gap-2 border-b-2 transition-all duration-200 ease-out active:scale-[0.98] cursor-pointer ${
              activeTab === 'CAPABILITIES' || !view.canSeeRequests
                ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Zap className="w-4 h-4" />
            Capabilities
            <span className="ml-1 px-1.5 py-0.5 rounded-md text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
              {Array.isArray(capabilities) ? capabilities.length : 0}
            </span>
          </button>

          {view.canSeeRequests && (
          <button
            type="button"
            onClick={() => handleTabChange('PROPOSALS')}
            className={`pb-3 font-semibold flex items-center gap-2 border-b-2 transition-all duration-200 ease-out active:scale-[0.98] cursor-pointer ${
              activeTab === 'PROPOSALS'
                ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <GitPullRequest className="w-4 h-4" />
            {view.text.requestsTab}
            <span className="ml-1 px-1.5 py-0.5 rounded-md text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
              {proposals.length}
            </span>
          </button>
          )}
        </div>

        {/* Tab Panels with Smooth Enter Animation */}
        <div key={activeTab} className="tab-panel-enter">
          {(activeTab === 'CAPABILITIES' || !view.canSeeRequests) && (
            <CapabilitiesTab
              capabilities={capabilities}
              archivedCapabilities={archivedCapabilities}
              loading={loading}
              onSyncGitLab={view.canSync ? handleSyncGitLab : undefined}
              onReload={() => loadData(true)}
              isSyncingGitLab={isSyncingGitLab}
              getPermissionIcon={getPermissionIcon}
            />
          )}

          {activeTab === 'PROPOSALS' && view.canSeeRequests && (
            <ProposalsTab
              audience={view.audience}
              onRequest={view.canRequest ? () => setShowCreateModal(true) : undefined}
              proposals={proposals}
              proposalSubFilter={proposalSubFilter}
              setProposalSubFilter={handleProposalFilterChange}
              pendingCount={pendingProposalsCount}
              canReview={view.canReview}
              onSelectProposal={(prop) => router.push(`/capabilities/requests/${prop.id}`)}
              onViewProgress={(prop) => router.push(`/capabilities/requests/${prop.id}`)}
              currentUserId={user?.id}
            />
          )}
        </div>

        {/* Create Proposal Modal */}
        <CreateProposalModal
          isOpen={showCreateModal}
          onClose={closeCreateModal}
          onCreated={async () => {
            await loadData();
            handleTabChange('PROPOSALS');
          }}
        />
      </div>
    </ProtectedRoute>
  );
}

export default function CapabilitiesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading Capabilities...</div>}>
      <CapabilitiesContent />
    </Suspense>
  );
}
