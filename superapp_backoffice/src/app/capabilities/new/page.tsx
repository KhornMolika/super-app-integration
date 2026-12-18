'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { permissionsApi } from '@/api/permissions.api';
import { unwrapData } from '@/api';
import { toast } from '@/components/ui/Toast';
import { ArrowLeft } from 'lucide-react';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import {
  buildDetectionRulesPayload,
  getCapabilityCategoryOptions,
  inferCapabilityCategory,
  parseCsvList,
  resolveStoreMapping,
  validatePubspecPackages,
} from '@/lib/capability-form.util';

function NewCapabilityContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestId = searchParams?.get('requestId') || '';
  const [linkedRequest, setLinkedRequest] = useState<{
    id: string;
    key: string;
    name: string;
    targetVersion?: string;
  } | null>(null);
  const [creating, setCreating] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ key?: string; name?: string }>({});
  const [form, setForm] = useState({
    key: '',
    name: '',
    description: '',
    defaultPurpose: '',
    minSuperAppVersion: '1.0.0',
    category: 'PLATFORM',
    isActive: true,
    aliasesText: '',
    pubspecText: '',
    jsKeywordsText: '',
    androidPermsText: '',
    iosPlistText: '',
  });
  const [storeIosKey, setStoreIosKey] = useState('');
  const [storeAndroidPermission, setStoreAndroidPermission] = useState('');
  const [storeDefaultAction, setStoreDefaultAction] = useState('');
  const [storeTouched, setStoreTouched] = useState({
    iosKey: false,
    androidPermission: false,
    defaultAction: false,
  });

  const androidPermissions = parseCsvList(form.androidPermsText);
  const iosPlistKeys = parseCsvList(form.iosPlistText);
  const pubspecValidation = validatePubspecPackages(form.pubspecText);

  // Prefill from a pending capability request when opened from request detail.
  useEffect(() => {
    if (!requestId) return;
    let cancelled = false;
    permissionsApi
      .getProposals()
      .then((raw) => {
        if (cancelled) return;
        const proposals = unwrapData<any>(raw);
        const proposal = proposals.find((p: any) => p.id === requestId);
        if (!proposal) return;
        const key = proposal.permissionKey || proposal.capabilityKey || '';
        const name = proposal.permissionName || proposal.capabilityName || '';
        const description = proposal.description || '';
        const metaCategory = proposal.metadata?.category;
        const category =
          typeof metaCategory === 'string' && metaCategory.trim()
            ? metaCategory
            : inferCapabilityCategory(key, name, description);
        setLinkedRequest({
          id: requestId,
          key,
          name,
          targetVersion: proposal.targetSuperAppVersion || undefined,
        });
        setForm((prev) => ({
          ...prev,
          key: key || prev.key,
          name: name || prev.name,
          description: description || prev.description,
          defaultPurpose: proposal.metadata?.defaultPurpose || description || prev.defaultPurpose,
          category: category || prev.category,
          minSuperAppVersion: proposal.targetSuperAppVersion || prev.minSuperAppVersion,
        }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  // Keep store/privacy mapping prefilled from the first platform permission
  // and default purpose until the admin explicitly overrides a field.
  useEffect(() => {
    if (!storeTouched.iosKey) setStoreIosKey(iosPlistKeys[0] || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.iosPlistText, storeTouched.iosKey]);
  useEffect(() => {
    if (!storeTouched.androidPermission) {
      setStoreAndroidPermission(androidPermissions[0] || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.androidPermsText, storeTouched.androidPermission]);
  useEffect(() => {
    if (!storeTouched.defaultAction) {
      setStoreDefaultAction(form.defaultPurpose.trim());
    }
  }, [form.defaultPurpose, storeTouched.defaultAction]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { key?: string; name?: string } = {};
    if (!form.key.trim()) nextErrors.key = 'Capability Key is required.';
    if (!form.name.trim()) nextErrors.name = 'Display Name is required.';
    setFieldErrors(nextErrors);
    if (nextErrors.key || nextErrors.name) {
      toast.error('Capability Key and Display Name are required.');
      return;
    }
    if (pubspecValidation.errors.length > 0) {
      toast.error('Fix the invalid Pubspec package names before creating.');
      return;
    }

    const purpose = form.defaultPurpose.trim() || undefined;
    const storeMapping = resolveStoreMapping({
      iosKey: storeIosKey,
      androidPermission: storeAndroidPermission,
      defaultAction: storeDefaultAction,
      iosPlistKeys,
      androidPermissions,
      defaultPurpose: purpose,
    });

    try {
      setCreating(true);
      await permissionsApi.create({
        key: form.key.trim(),
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        category: form.category.trim() || 'PLATFORM',
        minSuperAppVersion: form.minSuperAppVersion.trim() || '1.0.0',
        isActive: form.isActive,
        aliases: parseCsvList(form.aliasesText),
        detectionRules: buildDetectionRulesPayload({
          pubspecPackages: parseCsvList(form.pubspecText),
          androidPermissions,
          iosPlistKeys,
          jsBridgeKeywords: parseCsvList(form.jsKeywordsText),
          defaultPurpose: purpose,
        }),
        storeMapping,
        metadata: requestId
          ? { source: 'proposal', sourceProposalId: requestId }
          : { source: 'manual' },
      });
      toast.success(`Capability "${form.name.trim()}" created.`);
      router.push(requestId ? `/capabilities/requests/${requestId}` : '/capabilities');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create capability.');
    } finally {
      setCreating(false);
    }
  };

  const inputClass =
    'w-full h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50/70 dark:bg-slate-800/90 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-2xs hover:border-slate-400 dark:hover:border-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500 transition-all';

  return (
    <ProtectedRoute permission="permission:manage">
      <div className="w-full pb-14 space-y-6 animate-in fade-in duration-300">
        <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
            <Link href="/capabilities" className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors">
              Capabilities
            </Link>
            <span>/</span>
            <span className="text-slate-600 dark:text-slate-300 font-medium">New Capability</span>
          </nav>
          <div className="flex items-start gap-3">
            <Link
              href="/capabilities"
              aria-label="Back to Capabilities"
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Add Capability
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Register a host device capability in the catalog for detection, alias resolution, and policy gates.
              </p>
            </div>
          </div>
        </div>

        {linkedRequest && (
          <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 px-4 py-3 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
            Creating catalog capability from request{' '}
            <Link
              href={`/capabilities/requests/${linkedRequest.id}`}
              className="font-mono font-semibold underline underline-offset-2 hover:text-sky-700 dark:hover:text-sky-100"
            >
              #{linkedRequest.key}
            </Link>
            {linkedRequest.targetVersion ? ` · target v${linkedRequest.targetVersion}` : ''}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-6 text-xs"
        >
          {/* Section 1: Core Info & Policy */}
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Core Details &amp; Policy
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="capability-key" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Capability Key *
                </label>
                <input
                  id="capability-key"
                  required
                  value={form.key}
                  aria-invalid={Boolean(fieldErrors.key)}
                  aria-describedby={fieldErrors.key ? 'capability-key-error' : undefined}
                  onChange={(e) => {
                    setForm({ ...form, key: e.target.value });
                    if (fieldErrors.key) setFieldErrors({ ...fieldErrors, key: undefined });
                  }}
                  placeholder="e.g. nfc_reader"
                  className={`${inputClass} font-mono ${fieldErrors.key ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20' : ''}`}
                />
                {fieldErrors.key && (
                  <p id="capability-key-error" role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.key}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="capability-name" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Display Name *
                </label>
                <input
                  id="capability-name"
                  required
                  value={form.name}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'capability-name-error' : undefined}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    if (fieldErrors.name) setFieldErrors({ ...fieldErrors, name: undefined });
                  }}
                  placeholder="e.g. NFC Smart Card Reader"
                  className={`${inputClass} ${fieldErrors.name ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20' : ''}`}
                />
                {fieldErrors.name && (
                  <p id="capability-name-error" role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.name}
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="capability-description" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  id="capability-description"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Short description of what this capability enables"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="capability-category" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <CleanDropdown
                  id="capability-category"
                  ariaLabel="Category"
                  label="Category"
                  value={form.category}
                  options={getCapabilityCategoryOptions(form.category).map((option) => ({
                    value: option.value,
                    label: option.label,
                  }))}
                  onChange={(value) => setForm({ ...form, category: value })}
                  menuTitle="Select category"
                  matchTriggerWidth
                  highlightActive={false}
                  className="w-full"
                  buttonClassName="w-full"
                />
              </div>
              <div>
                <label htmlFor="capability-min-version" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Available from SuperApp version
                </label>
                <input
                  id="capability-min-version"
                  value={form.minSuperAppVersion}
                  onChange={(e) => setForm({ ...form, minSuperAppVersion: e.target.value })}
                  placeholder="1.0.0"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 hover:border-brand-500/40 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                  <div>
                    <span className="block font-semibold text-slate-800 dark:text-slate-100">Enabled in Host Shell</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">Available in the capability catalog</span>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Section 2: Detection & Matching */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-5 space-y-5">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Detection &amp; Matching
              </h2>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Used to match MiniApp manifests, source scans, and bridge calls to this capability.
              </p>
            </div>

            {/* All methods */}
            <div className="space-y-3">
              <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
                All methods
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="capability-aliases" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    Aliases (comma-separated)
                  </label>
                  <input
                    id="capability-aliases"
                    value={form.aliasesText}
                    onChange={(e) => setForm({ ...form, aliasesText: e.target.value })}
                    placeholder="e.g. nfc, contactless, smart_card"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="capability-default-purpose" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    Default Purpose Template
                  </label>
                  <input
                    id="capability-default-purpose"
                    value={form.defaultPurpose}
                    onChange={(e) => setForm({ ...form, defaultPurpose: e.target.value })}
                    placeholder="e.g. scan contactless NFC tags and identity cards"
                    className={inputClass}
                  />
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    Human-readable purpose shown to users when a MiniApp requests this capability.
                  </p>
                </div>
              </div>
            </div>

            {/* WebView */}
            <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div>
                <span className="inline-flex items-center rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
                  WebView (JS SDK)
                </span>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Matched against remote HTML/JS served at the MiniApp URL. Not used to scan Flutter or Native SDK source.
                </p>
              </div>
              <div>
                <label htmlFor="capability-js-keywords" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  WebView JS Bridge Keywords (comma-separated)
                </label>
                <input
                  id="capability-js-keywords"
                  value={form.jsKeywordsText}
                  onChange={(e) => setForm({ ...form, jsKeywordsText: e.target.value })}
                  placeholder="e.g. FSASuperApp.readNfc, nfcScan"
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            {/* Flutter Package */}
            <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div>
                <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
                  Flutter Package (Dart)
                </span>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Matched against dependencies in the MiniApp&apos;s pubspec.yaml.
                </p>
              </div>
              <div>
                <label htmlFor="capability-pubspec" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Pubspec Package Names (comma-separated)
                </label>
                <input
                  id="capability-pubspec"
                  value={form.pubspecText}
                  aria-invalid={pubspecValidation.errors.length > 0}
                  aria-describedby="capability-pubspec-help"
                  onChange={(e) => setForm({ ...form, pubspecText: e.target.value })}
                  placeholder="e.g. mobile_scanner, geolocator"
                  className={`${inputClass} font-mono ${pubspecValidation.errors.length > 0 ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20' : ''}`}
                />
                <p id="capability-pubspec-help" className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                  Exact dependency names from pub.dev, e.g. mobile_scanner, geolocator. No versions or package: URIs.
                </p>
                {pubspecValidation.errors.map((message) => (
                  <p key={message} role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {message}
                  </p>
                ))}
                {pubspecValidation.warnings.map((message) => (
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
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Matched against uploaded AndroidManifest.xml permissions and Info.plist keys.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="capability-android-perms" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    Android Manifest Permissions (comma-separated)
                  </label>
                  <input
                    id="capability-android-perms"
                    value={form.androidPermsText}
                    onChange={(e) => setForm({ ...form, androidPermsText: e.target.value })}
                    placeholder="e.g. android.permission.NFC"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="capability-ios-plist" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    iOS Info.plist Keys (comma-separated)
                  </label>
                  <input
                    id="capability-ios-plist"
                    value={form.iosPlistText}
                    onChange={(e) => setForm({ ...form, iosPlistText: e.target.value })}
                    placeholder="e.g. NFCReaderUsageDescription"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: Store Mapping & Consent */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-5 space-y-4">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Store Mapping &amp; Consent
              </h2>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Auto-filled from the first permission and default purpose above. Edit any field to override the default.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="capability-store-ios" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Store Mapping: iOS Key
                </label>
                <input
                  id="capability-store-ios"
                  value={storeIosKey}
                  onChange={(e) => {
                    setStoreIosKey(e.target.value);
                    setStoreTouched((prev) => ({ ...prev, iosKey: true }));
                  }}
                  placeholder={iosPlistKeys[0] || 'Defaults to first iOS Info.plist key'}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="capability-store-android" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Store Mapping: Android Permission
                </label>
                <input
                  id="capability-store-android"
                  value={storeAndroidPermission}
                  onChange={(e) => {
                    setStoreAndroidPermission(e.target.value);
                    setStoreTouched((prev) => ({ ...prev, androidPermission: true }));
                  }}
                  placeholder={androidPermissions[0] || 'Defaults to first Android permission'}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="capability-store-action" className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Store Mapping: Default Action
                </label>
                <input
                  id="capability-store-action"
                  value={storeDefaultAction}
                  onChange={(e) => {
                    setStoreDefaultAction(e.target.value);
                    setStoreTouched((prev) => ({ ...prev, defaultAction: true }));
                  }}
                  placeholder={form.defaultPurpose.trim() || 'Defaults to the default purpose template'}
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <Link
              href="/capabilities"
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold disabled:opacity-50 transition-colors cursor-pointer"
            >
              {creating ? 'Creating...' : 'Create Capability'}
            </button>
          </div>
        </form>
      </div>
    </ProtectedRoute>
  );
}

export default function NewCapabilityPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-400">Loading capability form...</div>
      }
    >
      <NewCapabilityContent />
    </Suspense>
  );
}
