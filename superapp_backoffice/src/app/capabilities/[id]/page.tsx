'use client';

import React, { useCallback, useEffect, useRef, useState, useMemo, use } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { BackButton } from '@/components/ui/BackButton';
import { Card } from '@/components/ui/card';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth';
import { useCapabilityView } from '@/components/capabilities/capability-view';
import { toast } from '@/components/ui/Toast';
import { Button, Input, Label, Textarea } from '@/components/ui/inputs';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import {
  permissionsApi,
  Permission,
  miniappsApi,
  MiniApp,
  unwrapData,
  unwrapItem,
} from '@/api';
import { getCapabilityVisual } from '@/lib/capability-visuals';
import {
  IntegrationMethodOption,
  INTEGRATION_METHOD_CONFIGS,
  getCapabilityMethodSyntax,
  generateCapabilityCodeSample,
} from '@/lib/capability-methods';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import { miniAppPath } from '@/lib/miniapp-routes';
import {
  Copy,
  Check,
  Package,
  Shield,
  Smartphone,
  Code2,
  Layers,
  ArrowRight,
  ExternalLink,
  Edit3,
  GitPullRequest,
  AlertCircle,
  FileCode,
  Search,
  X,
  ChevronDown,
  Archive,
  RotateCcw,
  Power,
} from 'lucide-react';
import { Pagination } from '@/components/ui/Pagination';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { copyText } from '@/lib/clipboard';
import { useLiveRefresh } from '@/lib/realtime';
import {
  buildDetectionRulesPayload,
  formatCapabilityCategory,
  getCapabilityCategoryOptions,
  normalizeCapabilityCategory,
  parseCsvList,
  validatePubspecPackages,
  validateVersionRange,
} from '@/lib/capability-form.util';

function appStatusPill(app: MiniApp): { label: string; className: string } {
  const raw = String(app.appStatus || app.status || app.lifecycleStatus || 'ACTIVE').toUpperCase();
  const label =
    raw === 'LIVE'
      ? 'Live'
      : raw
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase());
  if (raw === 'LIVE' || raw === 'ACTIVE') {
    return {
      label,
      className:
        'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    };
  }
  if (raw.includes('FAIL') || raw === 'SUSPENDED' || raw === 'ARCHIVED') {
    return {
      label,
      className:
        'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300',
    };
  }
  if (raw === 'DRAFT' || raw.includes('PENDING') || raw.includes('REVIEW') || raw.includes('TEST')) {
    return {
      label,
      className:
        'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    };
  }
  return {
    label,
    className:
      'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  };
}

export default function CapabilityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = useCapabilityView();
  const canManage = view.canEditCatalog;

  const [activeTab, setActiveTab] = useState<string>(() => {
    const fromUrl = searchParams.get('tab');
    return fromUrl === 'config' ? 'specs' : fromUrl || 'specs';
  });

  useEffect(() => {
    const fromUrl = searchParams.get('tab');
    if (fromUrl === 'config') {
      router.replace(`/capabilities/${id}/governance`);
      return;
    }
    const next = fromUrl || 'specs';
    setActiveTab((prev) => (prev !== next ? next : prev));
  }, [searchParams, router, id]);

  useEffect(() => {
    const handlePopState = () => {
      const urlParams = new URLSearchParams(window.location.search);
      const tab = urlParams.get('tab');
      setActiveTab(tab === 'config' || !tab ? 'specs' : tab);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const [capability, setCapability] = useState<Permission | null>(null);
  const [associatedApps, setAssociatedApps] = useState<MiniApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedMethod, setSelectedMethod] =
    useState<Exclude<IntegrationMethodOption, 'ALL'>>(() => {
      const fromUrl = String(searchParams.get('method') || '').toUpperCase();
      return fromUrl === 'FLUTTER_PACKAGE' || fromUrl === 'NATIVE_SDK' || fromUrl === 'WEBVIEW'
        ? (fromUrl as Exclude<IntegrationMethodOption, 'ALL'>)
        : 'WEBVIEW';
    });

  // Associated MiniApps Tab State
  const [appsPage, setAppsPage] = useState(1);
  const [appsPageSize, setAppsPageSize] = useState(10);
  const [appsSearchQuery, setAppsSearchQuery] = useState('');

  const handleTabChange = (tab: string) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (tab === 'specs') {
        p.delete('tab');
      } else {
        p.set('tab', tab);
      }
      const q = p.toString();
      window.history.replaceState(null, '', `${pathname}${q ? `?${q}` : ''}`);
    }
  };

  const handleCopy = (text: string, label: string) => {
    copyText(text);
    setCopiedKey(label);
    toast.success(`${label} copied to clipboard!`);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  // Fetch Capability Details & Associated Mini-Apps. Live refreshes are quiet.
  const loadData = useCallback(
    async (quiet?: boolean) => {
      try {
        if (quiet !== true) setLoading(true);
        const [capRes, appsRes] = await Promise.all([
          permissionsApi.getById(id),
          miniappsApi.getAll().catch(() => []),
        ]);

        const capData = unwrapItem<Permission>(capRes) || (capRes as any);
        setCapability(capData);
        setLoadError(null);

        // Find associated mini apps by permission key
        const allApps = unwrapData<MiniApp>(appsRes);
        const capKey = (capData.key || '').toLowerCase();
        const toKey = (item: unknown): string => {
          if (typeof item === 'string') return item.toLowerCase();
          if (item && typeof item === 'object') {
            const obj = item as Record<string, unknown>;
            return String(obj.key ?? obj.type ?? obj.permissionKey ?? obj.name ?? '').toLowerCase();
          }
          return '';
        };
        const matching = allApps.filter((app: any) => {
          const perms = (app.requiredPermissions || []).map(toKey);
          const caps = (app.capabilities || []).map(toKey);
          return perms.includes(capKey) || caps.includes(capKey);
        });
        setAssociatedApps(matching);
      } catch (err: any) {
        console.error('Failed to load capability details:', err);
        setLoadError(err?.message || 'Could not load capability details.');
        toast.error('Failed to load capability details.');
      } finally {
        setLoading(false);
      }
    },
    [id],
  );
  useEffect(() => {
    loadData();
  }, [loadData]);
  useLiveRefresh(['capability', 'proposal', 'miniapp'], () => loadData(true));

  const visual = useMemo(() => {
    if (!capability) return null;
    return getCapabilityVisual(
      capability.key || id,
      capability.name,
      capability.description
    );
  }, [capability, id]);

  const jsBridgeMethod = useMemo(() => {
    if (!capability) return '';
    const meta = capability.metadata as any;
    if (meta?.jsBridgeMethod) return meta.jsBridgeMethod;
    const cleanKey = (capability.key || 'feature')
      .replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    return `FSASuperApp.${cleanKey}()`;
  }, [capability]);

  const activeMethodSyntax = useMemo(() => {
    if (!capability) return null;
    return getCapabilityMethodSyntax(
      capability.key || id,
      selectedMethod,
      jsBridgeMethod,
      capability.metadata,
      capability.category
    );
  }, [capability, id, selectedMethod, jsBridgeMethod]);

  const activeCodeSample = useMemo(() => {
    if (!capability) {
      return {
        filename: 'client-sdk-example.ts',
        code: '',
        lang: 'typescript',
      };
    }
    return generateCapabilityCodeSample(
      capability.key || id,
      capability.name,
      selectedMethod,
      jsBridgeMethod,
      capability.metadata,
      capability.category
    );
  }, [capability, id, selectedMethod, jsBridgeMethod]);

  const filteredAssociatedApps = useMemo(() => {
    const q = appsSearchQuery.trim().toLowerCase();
    if (!q) return associatedApps;
    return associatedApps.filter(
      (app) =>
        app.name?.toLowerCase().includes(q) ||
        app.appId?.toLowerCase().includes(q) ||
        app.tagline?.toLowerCase().includes(q) ||
        app.description?.toLowerCase().includes(q)
    );
  }, [associatedApps, appsSearchQuery]);

  const totalAppsItems = filteredAssociatedApps.length;
  const totalAppsPages = Math.max(1, Math.ceil(totalAppsItems / appsPageSize));
  const safeAppsPage = Math.min(appsPage, totalAppsPages);

  const paginatedAssociatedApps = useMemo(() => {
    const start = (safeAppsPage - 1) * appsPageSize;
    return filteredAssociatedApps.slice(start, start + appsPageSize);
  }, [filteredAssociatedApps, safeAppsPage, appsPageSize]);

  if (loading) {
    return (
      <div className="w-full min-w-0 space-y-6 pb-16 animate-pulse" aria-label="Loading capability details">
        <div className="h-4 w-56 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-28 rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-2">
              <div className="h-5 w-48 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          </div>
        </div>
        <div className="h-72 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="h-64 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-64 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      </div>
    );
  }

  if (loadError && !capability) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center mx-auto">
          <AlertCircle className="w-8 h-8 text-rose-500" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Couldn&apos;t load capability details
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          {loadError}
        </p>
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button onClick={() => void loadData()} className="font-semibold text-xs">
            Retry
          </Button>
          <Button
            variant="outline"
            onClick={() => router.push('/capabilities')}
            className="font-semibold text-xs"
          >
            Back to Capabilities
          </Button>
        </div>
      </div>
    );
  }

  if (!capability || !visual) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mx-auto">
          <AlertCircle className="w-8 h-8 text-rose-500" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Capability Not Found</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          The requested platform capability definition &ldquo;{id}&rdquo; does not exist or has been removed from the registry.
        </p>
        <Button onClick={() => router.push('/capabilities')} className="mt-2 font-semibold text-xs">
          Back to Capabilities Registry
        </Button>
      </div>
    );
  }

  const Icon = visual.Icon;
  const meta = (capability.metadata || {}) as any;
  const providerPackage =
    meta.providerPackage || (capability as any).providerPackage || '—';
  const requiredPermissions: string[] = Array.isArray(meta.requiredPermissions)
    ? meta.requiredPermissions
    : Array.isArray((capability as any).requiredPermissions)
      ? (capability as any).requiredPermissions
      : [];
  const implementationType =
    meta.implementationType || (capability as any).implementationType || '—';
  const capabilityArchived = Boolean(
    capability.isArchived || (capability.metadata as any)?.archivedAt,
  );
  const isActive = capability.isActive !== false;
  const isDeprecated = Boolean(capability.isDeprecated);
  const registryStatus = capabilityArchived
    ? 'Archived'
    : !isActive
      ? 'Disabled'
      : isDeprecated
        ? 'Deprecated'
        : 'Active';
  const statusPillClass =
    registryStatus === 'Active'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
      : registryStatus === 'Deprecated'
        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800'
        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  const statusDotClass =
    registryStatus === 'Active'
      ? 'bg-emerald-500'
      : registryStatus === 'Deprecated'
        ? 'bg-amber-500'
        : 'bg-slate-400';
  const introducedVersion = String(capability.introducedInVersion || '1.0.0').replace(/^v/i, '');
  const deprecatedVersion = capability.deprecatedInVersion
    ? String(capability.deprecatedInVersion).replace(/^v/i, '')
    : null;
  const effectiveTab = activeTab === 'apps' ? 'apps' : 'specs';
  const selectedMethodLabel =
    INTEGRATION_METHOD_CONFIGS[selectedMethod]?.shortLabel || 'SDK';

  return (
    <ProtectedRoute permission="permission:read">
      <div className="w-full min-w-0 space-y-6 pb-16 animate-in fade-in slide-in-from-bottom-4 duration-500">
        {/* Navigation Breadcrumb Line */}
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <BackButton href="/capabilities" />
          <div className="flex items-center gap-1.5 min-w-0">
            <Link
              href="/capabilities"
              className="hover:text-brand-600 dark:hover:text-brand-400 font-medium transition-colors"
            >
              Capabilities
            </Link>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="text-slate-700 dark:text-slate-300 font-semibold truncate max-w-xs">
              {capability.name}
            </span>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="text-brand-600 dark:text-brand-400 font-bold">
              {effectiveTab === 'specs' ? 'Specs & SDK' : view.text.appsUsingIt}
            </span>
          </div>
        </div>

        {/* Clean, De-cluttered Hero Header Card */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5 transition-all">
          {/* Left: Icon, Title & Clean Subtitle */}
          <div className="flex items-start sm:items-center gap-4 sm:gap-5 min-w-0">
            <div
              className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl ${visual.bgColor} ${visual.borderColor} border flex items-center justify-center shrink-0 shadow-sm`}
            >
              <Icon className={`w-7 h-7 sm:w-8 sm:h-8 ${visual.iconColor}`} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {capability.name}
                </h1>

                {/* Key Chip */}
                <button
                  type="button"
                  onClick={() => handleCopy(capability.key || '', 'Capability Key')}
                  title="Click to copy unique key"
                  aria-label={`Copy capability key ${capability.key || ''}`}
                  className="inline-flex min-h-7 items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <span>#{capability.key}</span>
                  {copiedKey === 'Capability Key' ? (
                    <Check className="w-3 h-3 text-emerald-500" />
                  ) : (
                    <Copy className="w-3 h-3 opacity-60" />
                  )}
                </button>

                {/* Status Pill */}
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusPillClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
                  <span>{registryStatus}</span>
                </span>

                {/* Category Pill */}
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold ${visual.pillBgColor} ${visual.badgeTextColor} border ${visual.borderColor}`}
                >
                  <span>{formatCapabilityCategory(capability.category)}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2.5 shrink-0 self-start lg:self-center flex-wrap">
            {canManage ? (
              <Link
                href={`/capabilities/${id}/governance`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700"
              >
                <Edit3 className="w-4 h-4" />
                <span>Manage capability</span>
              </Link>
            ) : view.canRequest ? (
              <Link
                href="/capabilities?tab=proposals&request=1"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700"
              >
                <GitPullRequest className="w-4 h-4" />
                <span>{view.text.requestChangeButton}</span>
              </Link>
            ) : null}

            <ActionMenu
              ariaLabel="Capability actions"
              triggerClassName="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              align="right"
              items={[
                {
                  label: `Copy ${selectedMethodLabel} call`,
                  icon: <Copy className="h-3.5 w-3.5" />,
                  onClick: () =>
                    handleCopy(
                      activeMethodSyntax?.full || jsBridgeMethod,
                      'Capability Method Call',
                    ),
                },
                ...(canManage && view.canRequest
                  ? [
                      {
                        label: view.text.requestChangeButton,
                        href: '/capabilities?tab=proposals&request=1',
                        icon: <GitPullRequest className="h-3.5 w-3.5" />,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>

        {capabilityArchived && (
          <div className="flex flex-col gap-3 rounded-xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
            <span>
              <strong>Archived capability.</strong> It is hidden from the active catalog and blocked for MiniApps. History is preserved.
            </span>
            {canManage && (
              <Link
                href={`/capabilities/${id}/governance`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-50 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950/30"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Manage &amp; restore</span>
              </Link>
            )}
          </div>
        )}

        {/* Inline Capability Tabs */}
        <div className="border-b border-slate-200 dark:border-slate-800">
          <nav className="flex space-x-6 overflow-x-auto no-scrollbar" aria-label="Capability tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'specs'}
              onClick={() => handleTabChange('specs')}
              className={`group inline-flex items-center gap-2 py-3 px-1 border-b-2 font-medium text-xs whitespace-nowrap cursor-pointer transition-all duration-200 ease-out active:scale-[0.98] ${
                effectiveTab === 'specs'
                  ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'
              }`}
            >
              <Code2 className="w-4 h-4" />
              <span>Specs &amp; SDK</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'apps'}
              onClick={() => handleTabChange('apps')}
              className={`group inline-flex items-center gap-2 py-3 px-1 border-b-2 font-medium text-xs whitespace-nowrap cursor-pointer transition-all ${
                effectiveTab === 'apps'
                  ? 'border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400 font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>{view.text.appsUsingIt}</span>
              <span
                className={`ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold ${
                  effectiveTab === 'apps'
                    ? 'bg-brand-50 text-brand-600 dark:bg-brand-500/20 dark:text-brand-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {associatedApps.length}
              </span>
            </button>
          </nav>
        </div>

        {/* Tab Panels with Smooth Enter Animation */}
        <div key={effectiveTab} className="tab-panel-enter">
        {/* Tab 1: Runtime & Bridge Specifications */}
        {effectiveTab === 'specs' && (
          <div className="space-y-6">
            {/* Description & Overview */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <FileCode className="w-4 h-4 text-brand-500" />
                <span>Overview</span>
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {capability.description ||
                  'Enables sandboxed MiniApps to securely access hardware sensors, cryptographic hardware, or host shell services through the native bridge.'}
              </p>
            </div>

            {/* Interactive Bridge Code Sandbox */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
              {/* Method Selector Tabs Header */}
              <div className="p-3 sm:px-6 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Method Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Integration method">
                  {(
                    [
                      'WEBVIEW',
                      'FLUTTER_PACKAGE',
                      'NATIVE_SDK',
                    ] as const
                  ).map((m) => {
                    const cfg = INTEGRATION_METHOD_CONFIGS[m];
                    const isSelected = selectedMethod === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setSelectedMethod(m)}
                        className={`min-h-9 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-200 ease-out active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                          isSelected
                            ? `${cfg.badgeColor.bg} ${cfg.badgeColor.text} ${cfg.badgeColor.border} border shadow-xs`
                            : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        {cfg.label}
                      </button>
                    );
                  })}
                </div>

                {/* Right: Filename & Copy Button */}
                <div className="flex items-center justify-between sm:justify-end gap-2.5">
                  <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-400">
                    {activeCodeSample.filename}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        activeCodeSample.code,
                        `${INTEGRATION_METHOD_CONFIGS[selectedMethod].label} Snippet`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
                  >
                    {copiedKey?.includes('Snippet') ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy Snippet</span>
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-6 bg-slate-950 font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
                <pre>{activeCodeSample.code}</pre>
              </div>
            </div>

            {/* Technical Specifications Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Card 1: Host Requirements */}
              <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Package className="w-4 h-4 text-sky-500" />
                  <span>Host Requirements</span>
                </h3>

                <div className="space-y-3 text-[13px]">
                  <div className="flex justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Provider Package</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 text-right break-all">
                      {providerPackage}
                    </span>
                  </div>

                  <div className="flex justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Implementation Type</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {implementationType}
                    </span>
                  </div>

                  <div className="flex justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Host OS Permissions</span>
                    <div className="flex flex-wrap gap-1 justify-end max-w-xs">
                      {requiredPermissions.length > 0 ? (
                        requiredPermissions.map((perm: string) => (
                          <span
                            key={perm}
                            className="font-mono text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border border-blue-200/60 dark:border-blue-900/40"
                          >
                            {perm}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">None declared</span>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-between gap-3 py-2">
                    <span className="text-slate-500 dark:text-slate-400">Target Shell Platform</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {capability.platform || 'Cross-Platform'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 2: Governance */}
              <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-500" />
                  <span>Governance</span>
                </h3>

                <div className="space-y-3 text-[13px]">
                  <div className="flex justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Registry Status</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold ${
                        registryStatus === 'Active'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : registryStatus === 'Deprecated'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
                      <span>{registryStatus}</span>
                    </span>
                  </div>

                  <div className="flex justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Deprecation Policy</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {capability.isDeprecated
                        ? deprecatedVersion
                          ? `Deprecated in v${deprecatedVersion}`
                          : 'Deprecated'
                        : 'No deprecation scheduled'}
                    </span>
                  </div>

                  <div className="flex justify-between gap-3 py-2">
                    <span className="text-slate-500 dark:text-slate-400">Introduced In</span>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      v{introducedVersion}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Associated MiniApps */}
        {effectiveTab === 'apps' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <span>
                    {view.audience === 'requester' ? 'Your MiniApps using' : 'MiniApps using'} {capability.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400 border border-brand-200 dark:border-brand-500/20 tabular-nums">
                    {associatedApps.length}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  MiniApps that declare or request this capability.
                </p>
              </div>

              {associatedApps.length > 1 && (
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={appsSearchQuery}
                    onChange={(e) => {
                      setAppsSearchQuery(e.target.value);
                      setAppsPage(1);
                    }}
                    placeholder="Filter MiniApps..."
                    className="w-full pl-9 pr-8 py-1.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-slate-800 dark:text-slate-200 transition-all placeholder:text-slate-400"
                  />
                  {appsSearchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setAppsSearchQuery('');
                        setAppsPage(1);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {associatedApps.length === 0 ? (
              <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-2">
                <Smartphone className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  No MiniApps use this capability yet
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  MiniApps that declare #{capability.key} in their configuration will appear here.
                </p>
              </div>
            ) : paginatedAssociatedApps.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No MiniApps match your filter &ldquo;{appsSearchQuery}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAppsSearchQuery('');
                    setAppsPage(1);
                  }}
                  className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline mt-2 cursor-pointer"
                >
                  Clear Search
                </button>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">MiniApp</th>
                        <th className="px-3 py-3">Organization / Category</th>
                        <th className="px-3 py-3">Version</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {paginatedAssociatedApps.map((app) => {
                        const status = appStatusPill(app);
                        const orgName =
                          (app as any).organization ||
                          (app as any).organizationRelation?.name ||
                          (app as any).organizationName ||
                          (app as any).organizationCode ||
                          '—';
                        const category =
                          (app as any).category ||
                          (app.integrationMethod
                            ? String(app.integrationMethod).replace(/_/g, ' ')
                            : '');
                        return (
                          <tr
                            key={app.id}
                            className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-3.5">
                              <div className="flex min-w-0 items-center gap-3">
                                <AppLogoAvatar logo={app.logo} name={app.name} size="md" />
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {app.name}
                                  </div>
                                  <span className="block truncate font-mono text-[11px] text-slate-400">
                                    {app.appId}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3.5">
                              <div className="text-slate-700 dark:text-slate-200">{orgName}</div>
                              {category && (
                                <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                                  {category}
                                </div>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              v{app.version || app.currentReleaseVersion || '1.0.0'}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3.5">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${status.className}`}
                              >
                                <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
                                {status.label}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-right">
                              <Link
                                href={miniAppPath(app)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 transition-colors hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"
                              >
                                <span>View MiniApp</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {totalAppsItems > 0 && (
                  <div className="border-t border-slate-200/80 px-4 py-3 dark:border-slate-800">
                    <Pagination
                      currentPage={safeAppsPage}
                      totalPages={totalAppsPages}
                      totalItems={totalAppsItems}
                      pageSize={appsPageSize}
                      onPageChange={(page) => setAppsPage(page)}
                      onPageSizeChange={(size) => {
                        setAppsPageSize(size);
                        setAppsPage(1);
                      }}
                      showPageSizeSelector={true}
                      pageSizeOptions={[5, 10, 20, 50]}
                      showTotal={true}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}


        </div>

      </div>
    </ProtectedRoute>
  );
}
