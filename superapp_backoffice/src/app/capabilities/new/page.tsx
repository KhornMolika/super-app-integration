'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { permissionsApi } from '@/api/permissions.api';
import { toast } from '@/components/ui/Toast';
import { ArrowLeft, ChevronDown } from 'lucide-react';

export default function NewCapabilityPage() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [form, setForm] = useState({
    key: '',
    name: '',
    description: '',
    defaultPurpose: '',
    minSuperAppVersion: '1.0.0',
    category: 'PLATFORM',
    isActive: true,
    isAllowed: true,
    aliasesText: '',
    pubspecText: '',
    jsKeywordsText: '',
    androidPermsText: '',
    iosPlistText: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.key.trim() || !form.name.trim()) {
      toast.error('Capability Key and Display Name are required.');
      return;
    }

    const splitCsv = (v: string) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    const androidPermissions = splitCsv(form.androidPermsText);
    const iosPlistKeys = splitCsv(form.iosPlistText);
    const purpose = form.defaultPurpose.trim() || undefined;

    try {
      setCreating(true);
      await permissionsApi.create({
        key: form.key.trim(),
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        category: form.category.trim() || 'PLATFORM',
        minSuperAppVersion: form.minSuperAppVersion.trim() || '1.0.0',
        isActive: form.isActive,
        isAllowed: form.isAllowed,
        aliases: splitCsv(form.aliasesText),
        detectionRules: {
          pubspecPackages: splitCsv(form.pubspecText),
          androidPermissions,
          iosPlistKeys,
          jsBridgeKeywords: splitCsv(form.jsKeywordsText),
          defaultPurpose: purpose,
        },
        storeMapping: {
          iosKey: iosPlistKeys[0] || undefined,
          androidPermission: androidPermissions[0] || undefined,
          defaultAction: purpose,
        },
      });
      toast.success(`Capability "${form.name.trim()}" created.`);
      router.push('/capabilities');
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
                <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Capability Key *
                </label>
                <input
                  required
                  value={form.key}
                  onChange={(e) => setForm({ ...form, key: e.target.value })}
                  placeholder="e.g. nfc_reader"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Display Name *
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. NFC Smart Card Reader"
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Short description of what this capability enables"
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  Default Purpose
                </label>
                <input
                  value={form.defaultPurpose}
                  onChange={(e) => setForm({ ...form, defaultPurpose: e.target.value })}
                  placeholder="e.g. scan contactless NFC tags and identity cards"
                  className={inputClass}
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
                    <span className="block font-semibold text-slate-800 dark:text-slate-100">Active in Host Shell</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">Available in the capability catalog</span>
                  </div>
                </label>
                <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 hover:border-brand-500/40 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={form.isAllowed}
                    onChange={(e) => setForm({ ...form, isAllowed: e.target.checked })}
                    className="w-4 h-4 accent-brand-600 rounded"
                  />
                  <div>
                    <span className="block font-semibold text-slate-800 dark:text-slate-100">Allowed by Host Policy</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">Permitted for MiniApp requests</span>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Section 2: Progressive Disclosure for Detection & Platform Mapping */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="w-full flex items-center justify-between text-left py-1 text-xs font-bold uppercase tracking-wider text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
            >
              <span>Detection &amp; Platform Mapping (Optional)</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
              />
            </button>

            {showAdvanced && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    Min SuperApp Version
                  </label>
                  <input
                    value={form.minSuperAppVersion}
                    onChange={(e) => setForm({ ...form, minSuperAppVersion: e.target.value })}
                    placeholder="1.0.0"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    Internal Category
                  </label>
                  <input
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="e.g. HARDWARE"
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    Aliases (comma-separated)
                  </label>
                  <input
                    value={form.aliasesText}
                    onChange={(e) => setForm({ ...form, aliasesText: e.target.value })}
                    placeholder="e.g. nfc, contactless, smart_card"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    Pubspec Packages
                  </label>
                  <input
                    value={form.pubspecText}
                    onChange={(e) => setForm({ ...form, pubspecText: e.target.value })}
                    placeholder="e.g. nfc_manager"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    JS Bridge Keywords
                  </label>
                  <input
                    value={form.jsKeywordsText}
                    onChange={(e) => setForm({ ...form, jsKeywordsText: e.target.value })}
                    placeholder="e.g. nfcScan, readNfc"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    Android Permissions
                  </label>
                  <input
                    value={form.androidPermsText}
                    onChange={(e) => setForm({ ...form, androidPermsText: e.target.value })}
                    placeholder="e.g. android.permission.NFC"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                    iOS Info.plist Keys
                  </label>
                  <input
                    value={form.iosPlistText}
                    onChange={(e) => setForm({ ...form, iosPlistText: e.target.value })}
                    placeholder="e.g. NFCReaderUsageDescription"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
            )}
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
