'use client';

import React, { useCallback, useEffect, useRef, useState, useMemo, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { Card } from '@/components/ui/card';
import { useCapabilityView } from '@/components/capabilities/capability-view';
import { toast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { Button, Input, Label, Textarea } from '@/components/ui/inputs';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import {
  permissionsApi,
  Permission,
  unwrapItem,
} from '@/api';
import { getCapabilityVisual } from '@/lib/capability-visuals';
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
import {
  ArrowLeft,
  Archive,
  RotateCcw,
  Power,
  Shield,
  AlertCircle,
  Loader2,
  ChevronDown,
} from 'lucide-react';

export default function CapabilityGovernancePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const router = useRouter();
  const view = useCapabilityView();
  const canManage = view.canEditCatalog;
  const confirm = useConfirm();

  const [capability, setCapability] = useState<Permission | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState<Partial<Permission>>({});
  const [metadataText, setMetadataText] = useState('{}');
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [showAdvancedEdit, setShowAdvancedEdit] = useState(false);
  const [versionError, setVersionError] = useState<string | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState<string | null>(null);

  const applyLifecycleUpdate = (updated: Permission, fallback: Partial<Permission>) => {
    const next = { ...(capability || ({} as Permission)), ...fallback, ...(updated || {}) } as Permission;
    setCapability(next);
    setEditForm((prev) => ({ ...prev, ...fallback }));
  };

  const handleSetActive = async (next: boolean) => {
    if (!capability) return;
    const label = capability.name || capability.key || 'this capability';
    const ok = await confirm({
      title: next ? `Enable ${label}?` : `Disable ${label}?`,
      message: next
        ? 'MiniApps can discover and use this capability in the Super App host shell again.'
        : 'MiniApps will no longer be able to use this capability until it is enabled again.',
      confirmText: next ? 'Enable capability' : 'Disable capability',
      confirmVariant: next ? 'primary' : 'danger',
      cancelText: 'Cancel',
    });
    if (!ok) return;
    setLifecycleBusy('active');
    try {
      const res = await permissionsApi.update(capability.id, {
        isActive: next,
        isAllowed: true,
      });
      const updated = unwrapItem<Permission>(res) || (res as any);
      applyLifecycleUpdate(updated, { isActive: next, isAllowed: true });
      toast.success(next ? 'Capability enabled.' : 'Capability disabled.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update capability status.');
    } finally {
      setLifecycleBusy(null);
    }
  };

  const handleArchive = async () => {
    if (!capability) return;
    const label = capability.name || capability.key || 'this capability';
    const ok = await confirm({
      title: `Archive ${label}?`,
      message:
        'This hides the capability from the active catalog and blocks MiniApps from using it. Requests, associations, and history are preserved and it can be restored later.',
      confirmText: 'Archive capability',
      confirmVariant: 'danger',
      cancelText: 'Cancel',
    });
    if (!ok) return;
    setLifecycleBusy('archive');
    try {
      await permissionsApi.archiveCapability(capability.id);
      toast.success('Capability archived.');
      router.push('/capabilities');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to archive capability.');
    } finally {
      setLifecycleBusy(null);
    }
  };

  const handleRestore = async () => {
    if (!capability) return;
    const label = capability.name || capability.key || 'this capability';
    const ok = await confirm({
      title: `Restore ${label}?`,
      message: 'The capability will become active and available to MiniApps again.',
      confirmText: 'Restore capability',
      confirmVariant: 'primary',
      cancelText: 'Cancel',
    });
    if (!ok) return;
    setLifecycleBusy('restore');
    try {
      const res = await permissionsApi.restoreCapability(capability.id);
      const updated = unwrapItem<Permission>(res) || (res as any);
      const next = {
        ...capability,
        ...(updated || {}),
        isActive: true,
        isAllowed: true,
        isDeprecated: false,
        isArchived: false,
      } as Permission;
      setCapability(next);
      setEditForm(next);
      setMetadataText(JSON.stringify(next.metadata || {}, null, 2));
      toast.success('Capability restored.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to restore capability.');
    } finally {
      setLifecycleBusy(null);
    }
  };

  const resetForm = () => {
    if (capability) {
      setEditForm(capability);
      setMetadataText(JSON.stringify(capability.metadata || {}, null, 2));
      setMetadataError(null);
      setVersionError(null);
    }
  };

  const loadData = useCallback(
    async (quiet?: boolean) => {
      try {
        if (quiet !== true) setLoading(true);
        const capRes = await permissionsApi.getById(id);
        const capData = unwrapItem<Permission>(capRes) || (capRes as any);
        setCapability(capData);
        setLoadError(null);
        if (quiet !== true) {
          setEditForm(capData);
          setMetadataText(JSON.stringify(capData.metadata || {}, null, 2));
          setMetadataError(null);
          setVersionError(null);
        }
      } catch (err: any) {
        setLoadError(err?.message || 'Could not load capability details.');
      } finally {
        setLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);
  useLiveRefresh(['capability'], () => loadData(true));

  const editPubspecValidation = useMemo(
    () => validatePubspecPackages(editForm.detectionRules?.pubspecPackages || []),
    [editForm.detectionRules?.pubspecPackages],
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !capability) return;

    const nextVersionError = validateVersionRange(
      editForm.minSuperAppVersion,
      editForm.maxSuperAppVersion,
    );
    setVersionError(nextVersionError);
    if (nextVersionError) {
      setShowAdvancedEdit(true);
      toast.error('Fix the SuperApp version range before saving.');
      return;
    }

    if (editPubspecValidation.errors.length > 0) {
      toast.error('Fix the invalid Pubspec package names before saving.');
      return;
    }

    let parsedMetadata = null;
    if (metadataText.trim()) {
      try {
        parsedMetadata = JSON.parse(metadataText);
        setMetadataError(null);
      } catch {
        setMetadataError('Invalid JSON structure. Fix the metadata syntax before saving.');
        toast.error('Invalid JSON structure in metadata field.');
        return;
      }
    } else {
      setMetadataError(null);
    }

    try {
      setSaving(true);
      const trimmedMaxVersion = editForm.maxSuperAppVersion?.trim();
      const updated = await permissionsApi.update(capability.id, {
        name: editForm.name,
        description: editForm.description,
        category: editForm.category?.trim() || undefined,
        isActive: editForm.isActive,
        isAllowed: true,
        isDeprecated: editForm.isDeprecated,
        deprecatedInVersion: editForm.isDeprecated
          ? editForm.deprecatedInVersion?.trim() || undefined
          : '',
        minSuperAppVersion: editForm.minSuperAppVersion?.trim() || undefined,
        ...(trimmedMaxVersion ? { maxSuperAppVersion: trimmedMaxVersion } : {}),
        aliases: editForm.aliases || [],
        detectionRules: buildDetectionRulesPayload(editForm.detectionRules),
        storeMapping: editForm.storeMapping || {},
        metadata: parsedMetadata,
      });
      const unwrapped = unwrapItem<Permission>(updated) || (updated as any);
      setCapability(unwrapped);
      setEditForm(unwrapped);
      setMetadataText(JSON.stringify(unwrapped.metadata || {}, null, 2));
      setVersionError(null);
      toast.success('Capability configuration updated successfully!');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update capability configuration.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <ProtectedRoute permission="permission:manage">
        <div className="w-full space-y-6 pb-14 animate-pulse" aria-label="Loading capability governance">
          <div className="h-4 w-56 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-24 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-96 rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      </ProtectedRoute>
    );
  }

  if (loadError && !capability) {
    return (
      <ProtectedRoute permission="permission:manage">
        <div className="max-w-md mx-auto py-16 text-center space-y-4">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Couldn&apos;t load capability
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{loadError}</p>
          <div className="flex items-center justify-center gap-2">
            <Button onClick={() => void loadData()} className="text-xs font-semibold">Retry</Button>
            <Button variant="outline" onClick={() => router.push('/capabilities')} className="text-xs font-semibold">
              Back to Capabilities
            </Button>
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  if (!capability) {
    return (
      <ProtectedRoute permission="permission:manage">
        <div className="max-w-md mx-auto py-16 text-center space-y-3">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Capability Not Found</h2>
          <Button onClick={() => router.push('/capabilities')} className="text-xs font-semibold">
            Back to Capabilities
          </Button>
        </div>
      </ProtectedRoute>
    );
  }

  const capabilityArchived = Boolean(
    capability.isArchived || (capability.metadata as any)?.archivedAt,
  );
  const visual = getCapabilityVisual(capability.key || id, capability.name, capability.description);
  const Icon = visual.Icon;
  const statusLabel = capabilityArchived
    ? 'Archived'
    : capability.isActive === false
      ? 'Disabled'
      : capability.isDeprecated
        ? 'Deprecated'
        : 'Active';
  const statusClass =
    statusLabel === 'Active'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
      : statusLabel === 'Deprecated'
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
        : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

  return (
    <ProtectedRoute permission="permission:manage">
      <div className="w-full pb-14 space-y-6 animate-in fade-in duration-300">
        <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <Link href="/capabilities" className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors">Capabilities</Link>
            <span>/</span>
            <Link href={`/capabilities/${id}`} className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors truncate max-w-[12rem]">
              {capability.name}
            </Link>
            <span>/</span>
            <span className="text-slate-700 dark:text-slate-200 font-semibold">Governance &amp; Edit</span>
          </nav>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href={`/capabilities/${id}`}
                aria-label="Back to capability"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div className={`w-10 h-10 rounded-xl ${visual.bgColor} ${visual.borderColor} border flex items-center justify-center shrink-0`}>
                <Icon className={`w-5 h-5 ${visual.iconColor}`} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                    {capability.name}
                  </h1>
                  <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    #{capability.key}
                  </span>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusClass}`}>
                    {statusLabel}
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {formatCapabilityCategory(capability.category)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Manage lifecycle status, detection rules, and store mapping.
                </p>
              </div>
            </div>
          </div>
        </div>

        {!canManage && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            You do not have permission to manage capabilities. Contact a platform admin.
          </div>
        )}

          <Card className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
            {!capabilityArchived && (
              <div className="mb-6 flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Lifecycle actions
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-400 dark:text-slate-500">
                    Changes here apply immediately. Save edits below when ready.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={lifecycleBusy !== null}
                    onClick={() => handleSetActive(capability.isActive === false)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>
                      {lifecycleBusy === 'active'
                        ? 'Saving...'
                        : capability.isActive === false
                          ? 'Enable capability'
                          : 'Disable capability'}
                    </span>
                  </Button>
                </div>
              </div>
            )}
            <form onSubmit={handleSave} className="space-y-6">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Capability Configuration
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Update metadata, category rules, and deprecation settings in the registry.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      editForm.isActive
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {editForm.isActive !== false ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
              </div>

              <div className="min-w-0 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <Label>Capability Unique Key</Label>
                  <Input value={capability.key || ''} disabled className="bg-slate-50 dark:bg-slate-800/50 font-mono text-xs" />
                  <p className="text-xs text-slate-400 mt-1">Unique platform bridge identifier (immutable).</p>
                </div>

                <div>
                  <Label>Display Name</Label>
                  <Input
                    value={editForm.name || ''}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="text-xs"
                    required
                  />
                </div>

                <div className="md:col-span-2">
                  <Label>Human-Readable Description</Label>
                  <Textarea
                    value={editForm.description || ''}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                    rows={2}
                    className="text-xs"
                  />
                </div>

                <div>
                  <Label htmlFor="edit-capability-category">Category</Label>
                  <CleanDropdown
                    id="edit-capability-category"
                    ariaLabel="Category"
                    label="Category"
                    value={normalizeCapabilityCategory(editForm.category) || 'PLATFORM'}
                    options={getCapabilityCategoryOptions(editForm.category).map((option) => ({
                      value: option.value,
                      label: option.label,
                    }))}
                    onChange={(value) => setEditForm({ ...editForm, category: value })}
                    menuTitle="Select category"
                    matchTriggerWidth
                    highlightActive={false}
                    className="w-full"
                    buttonClassName="w-full"
                  />
                </div>

                <div>
                  <Label>Available from SuperApp version</Label>
                  <Input
                    value={editForm.minSuperAppVersion || ''}
                    onChange={(e) => {
                      setEditForm({ ...editForm, minSuperAppVersion: e.target.value });
                      setVersionError(null);
                    }}
                    className="text-xs font-mono"
                    placeholder="1.0.0"
                  />
                </div>

                <div className="flex items-center gap-6 md:col-span-2 pt-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.isActive !== false}
                      onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 w-4 h-4 cursor-pointer"
                    />
                    <span>Enabled in SuperApp Host Shell</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editForm.isDeprecated)}
                      onChange={(e) => setEditForm({ ...editForm, isDeprecated: e.target.checked })}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 w-4 h-4 cursor-pointer"
                    />
                    <span>Mark as Deprecated</span>
                  </label>
                </div>

                {editForm.isDeprecated && (
                  <div className="md:col-span-2">
                    <Label>Deprecated In Version</Label>
                    <Input
                      value={editForm.deprecatedInVersion || ''}
                      onChange={(e) =>
                        setEditForm({ ...editForm, deprecatedInVersion: e.target.value })
                      }
                      className="text-xs font-mono"
                      placeholder="e.g. 2.0.0"
                    />
                    <p className="mt-1 text-xs text-slate-400">
                      Host version where this capability was deprecated.
                    </p>
                  </div>
                )}

                {/* Dynamic Rule Configuration */}
                <div className="md:col-span-2 space-y-5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  {/* All methods */}
                  <div className="space-y-3">
                    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
                      All methods
                    </span>
                    <div>
                      <Label>Aliases (comma-separated)</Label>
                      <Input
                        value={(editForm.aliases || []).join(', ')}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            aliases: parseCsvList(e.target.value),
                          })
                        }
                        className="text-xs font-mono"
                        placeholder="e.g. camera, photo, camera_access"
                      />
                    </div>
                    <div>
                      <Label>Default Purpose Template</Label>
                      <Input
                        value={editForm.detectionRules?.defaultPurpose || ''}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            detectionRules: {
                              ...(editForm.detectionRules || {}),
                              defaultPurpose: e.target.value,
                            },
                          })
                        }
                        className="text-xs"
                        placeholder="e.g. capture verification photos and upload documents"
                      />
                    </div>
                  </div>

                  {/* WebView */}
                  <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div>
                      <span className="inline-flex items-center rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
                        WebView (JS SDK)
                      </span>
                      <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                        Matched against remote HTML/JS served at the MiniApp URL. Not used to scan Flutter or Native SDK source.
                      </p>
                    </div>
                    <div>
                      <Label>WebView JS Bridge Keywords (comma-separated)</Label>
                      <Input
                        value={(editForm.detectionRules?.jsBridgeKeywords || []).join(', ')}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            detectionRules: {
                              ...(editForm.detectionRules || {}),
                              jsBridgeKeywords: parseCsvList(e.target.value),
                            },
                          })
                        }
                        className="text-xs font-mono"
                        placeholder="e.g. FSASuperApp.takePhoto, takePhoto"
                      />
                    </div>
                  </div>

                  {/* Flutter Package */}
                  <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div>
                      <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
                        Flutter Package (Dart)
                      </span>
                      <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                        Matched against dependencies in the MiniApp&apos;s pubspec.yaml.
                      </p>
                    </div>
                    <div>
                      <Label>Pubspec Package Names (comma-separated)</Label>
                      <Input
                        value={(editForm.detectionRules?.pubspecPackages || []).join(', ')}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            detectionRules: {
                              ...(editForm.detectionRules || {}),
                              pubspecPackages: parseCsvList(e.target.value),
                            },
                          })
                        }
                        className={`text-xs font-mono ${editPubspecValidation.errors.length > 0 ? 'border-rose-500' : ''}`}
                        placeholder="e.g. mobile_scanner, geolocator"
                      />
                      <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                        Exact dependency names from pub.dev, e.g. mobile_scanner, geolocator. No versions or package: URIs.
                      </p>
                      {editPubspecValidation.errors.map((message) => (
                        <p key={message} role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          {message}
                        </p>
                      ))}
                      {editPubspecValidation.warnings.map((message) => (
                        <p key={message} className="mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          {message}
                        </p>
                      ))}
                    </div>
                  </div>

                  {/* Native SDK */}
                  <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div>
                      <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                        Native SDK (iOS / Android)
                      </span>
                      <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                        Matched against uploaded AndroidManifest.xml permissions and Info.plist keys.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Label>Android Manifest Permissions (comma-separated)</Label>
                        <Input
                          value={(editForm.detectionRules?.androidPermissions || []).join(', ')}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              detectionRules: {
                                ...(editForm.detectionRules || {}),
                                androidPermissions: parseCsvList(e.target.value),
                              },
                            })
                          }
                          className="text-xs font-mono"
                          placeholder="e.g. android.permission.CAMERA"
                        />
                      </div>
                      <div>
                        <Label>iOS Info.plist Keys (comma-separated)</Label>
                        <Input
                          value={(editForm.detectionRules?.iosPlistKeys || []).join(', ')}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              detectionRules: {
                                ...(editForm.detectionRules || {}),
                                iosPlistKeys: parseCsvList(e.target.value),
                              },
                            })
                          }
                          className="text-xs font-mono"
                          placeholder="e.g. NSCameraUsageDescription"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Advanced: Store Mapping & Raw Metadata */}
                <div className="md:col-span-2 rounded-xl border border-slate-200/80 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/30">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedEdit((v) => !v)}
                    aria-expanded={showAdvancedEdit}
                    className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left cursor-pointer"
                  >
                    <span>
                      <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Advanced: Version Availability, Store Mapping &amp; Raw Metadata
                      </span>
                      <span className="mt-0.5 block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        Set an optional end version, override store/privacy mapping, or edit raw metadata JSON.
                      </span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                        showAdvancedEdit ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showAdvancedEdit && (
                    <div className="grid grid-cols-1 gap-4 border-t border-slate-200/80 p-4 dark:border-slate-800 md:grid-cols-2">
                      <div className="md:col-span-2">
                        <Label>Available until SuperApp version (Optional)</Label>
                        <Input
                          value={editForm.maxSuperAppVersion || ''}
                          onChange={(e) => {
                            setEditForm({ ...editForm, maxSuperAppVersion: e.target.value });
                            setVersionError(null);
                          }}
                          className={`text-xs font-mono ${versionError ? 'border-rose-500' : ''}`}
                          placeholder="e.g. 2.0.0 (leave blank for no upper bound)"
                        />
                        {versionError ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
                            {versionError}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Capability is unavailable on host versions newer than this. Leave blank for no end version.
                          </p>
                        )}
                      </div>

                      <div>
                        <Label>Store Mapping: iOS Key</Label>
                        <Input
                          value={editForm.storeMapping?.iosKey || ''}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              storeMapping: {
                                ...(editForm.storeMapping || {}),
                                iosKey: e.target.value,
                              },
                            })
                          }
                          className="text-xs font-mono"
                          placeholder="NSCameraUsageDescription"
                        />
                      </div>

                      <div>
                        <Label>Store Mapping: Android Permission</Label>
                        <Input
                          value={editForm.storeMapping?.androidPermission || ''}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              storeMapping: {
                                ...(editForm.storeMapping || {}),
                                androidPermission: e.target.value,
                              },
                            })
                          }
                          className="text-xs font-mono"
                          placeholder="android.permission.CAMERA"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <Label>Store Mapping: Default Action</Label>
                        <Input
                          value={editForm.storeMapping?.defaultAction || ''}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              storeMapping: {
                                ...(editForm.storeMapping || {}),
                                defaultAction: e.target.value,
                              },
                            })
                          }
                          className="text-xs"
                          placeholder="e.g. photograph evidence and upload documents"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <Label>Technical Metadata (JSON Payload)</Label>
                        <Textarea
                          value={metadataText}
                          onChange={(e) => {
                            setMetadataText(e.target.value);
                            setMetadataError(null);
                          }}
                          rows={8}
                          className="font-mono text-xs leading-relaxed"
                        />
                        {metadataError ? (
                          <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1" role="alert">
                            {metadataError}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400 mt-1">
                            Advanced configuration including Flutter plugin, iOS usage strings, and Android permissions.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={resetForm}
                  className="text-xs"
                >
                  Reset Form
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white"
                >
                  {saving ? 'Saving Changes...' : 'Save Changes'}
                </Button>
              </div>
            </form>

            {/* Danger Zone: Archive / Restore */}
            <div className="mt-8 space-y-3 rounded-xl border border-rose-200/70 bg-rose-50/40 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                  Danger Zone
                </h4>
                <p className="mt-1 text-[11px] leading-relaxed text-rose-700/90 dark:text-rose-300/90">
                  {capabilityArchived
                    ? 'Restore this archived capability to make it active and available to MiniApps again.'
                    : 'Archiving hides this capability from the active catalog and blocks MiniApps from using it. Requests, associations, and history are preserved and it can be restored later.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={capabilityArchived ? 'primary' : 'danger'}
                disabled={lifecycleBusy !== null}
                onClick={capabilityArchived ? handleRestore : handleArchive}
                className="inline-flex items-center gap-1.5 text-xs font-semibold"
              >
                {capabilityArchived ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                <span>
                  {lifecycleBusy === 'restore'
                    ? 'Restoring...'
                    : lifecycleBusy === 'archive'
                      ? 'Archiving...'
                      : capabilityArchived
                        ? 'Restore capability'
                        : 'Archive capability'}
                </span>
              </Button>
            </div>
          </Card>

        {saving && (
          <div className="sr-only" role="status"><Loader2 className="w-4 h-4 animate-spin" /> Saving changes...</div>
        )}
      </div>
    </ProtectedRoute>
  );
}
