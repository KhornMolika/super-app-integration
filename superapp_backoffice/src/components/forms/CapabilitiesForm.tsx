"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Input, Label, Button, RequiredOptionalToggle } from '@/components/ui/inputs';
import { miniappsApi } from '@/api';
import {
  permissionsApi,
  Permission,
  CapabilityItem,
  CapabilityStoreMapping,
} from '@/api/permissions.api';
import {
  CheckIcon,
  XIcon,
} from '@/components/ui/Icons';
import { PlusCircle } from 'lucide-react';
import { getCapabilityVisual } from '@/lib/capability-visuals';

export function normalizeCapabilityKey(
  raw: string,
  aliasLookup?: Record<string, string>,
): string {
  const lower = (raw || '').toLowerCase().trim();
  if (!lower) return '';
  if (aliasLookup && aliasLookup[lower]) {
    return aliasLookup[lower];
  }
  return lower;
}

/**
 * Plain-language name of a capability for the user-facing consent sentence.
 * Found on prod: users were shown internal ids ("access to your scan_qr_code").
 */
const CAPABILITY_NOUNS: Record<string, string> = {
  camera: 'camera',
  scan_qr_code: 'camera',
  take_photo: 'camera',
  open_camera: 'camera',
  location: 'location',
  get_location: 'location',
  biometric_auth: 'biometrics',
  biometrics: 'biometrics',
  nfc: 'NFC reader',
  microphone: 'microphone',
  contacts: 'contacts',
  bluetooth: 'Bluetooth',
  secure_storage: 'secure storage',
  storage: 'storage',
  get_device_info: 'device information',
  webview_runtime: 'web content runtime',
};

export function capabilityNoun(canonKey: string): string {
  const key = (canonKey || '').toLowerCase();
  return CAPABILITY_NOUNS[key] || key.replace(/^(get|open|request)_/, '').replace(/_/g, ' ');
}

const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function formatCompliantPurpose(
  type: string,
  rawPurpose: string,
  appName?: string,
  storeMetaMap?: Record<string, CapabilityStoreMapping>,
  aliasLookup?: Record<string, string>,
): string {
  const appLabel = appName?.trim() || '$(PRODUCT_NAME)';
  const trimmed = (rawPurpose || '').trim();
  const canonKey = normalizeCapabilityKey(type, aliasLookup);
  const noun = capabilityNoun(canonKey);
  const meta = storeMetaMap?.[canonKey] || storeMetaMap?.[type.toLowerCase()];
  const fallbackAction = meta?.defaultAction || `use ${noun} features`;

  if (!trimmed) {
    return `${appLabel} requires access to your ${noun} to ${fallbackAction}.`;
  }

  // Already properly formatted for this app & capability: don't re-wrap it
  const expectedPrefix = `${appLabel} requires access to your ${noun} to `.toLowerCase();
  if (trimmed.toLowerCase().startsWith(expectedPrefix)) {
    return trimmed.endsWith('.') ? trimmed : `${trimmed}.`;
  }

  // Extract the underlying action/reason from any existing "requires" sentence
  let reason = trimmed;

  // Strip a "requires access to your <id or name> to" prefix; older purposes
  // were saved with the internal id, newer ones with the plain name.
  const names = [canonKey, type, noun].filter(Boolean).map(escapeRegex).join('|');
  const prefixRegex = new RegExp(
    `^(?:.*requires\\s+)?(?:access\\s+(?:to|for)\\s+)?(?:your\\s+)?(?:${names}|device|features)?\\s*(?:to|for)\\s+`,
    'i'
  );
  if (prefixRegex.test(reason)) {
    reason = reason.replace(prefixRegex, '').trim();
  } else if (/requires/i.test(reason)) {
    reason = reason.replace(/^.*?requires\s+/i, '').trim();
  }

  // Also clean if reason still starts with "your <id or name> to"
  const redundantKeyRegex = new RegExp(`^(?:your\\s+)?(?:${names})\\s+(?:to|for)\\s+`, 'i');
  reason = reason.replace(redundantKeyRegex, '').trim();

  // Strip any nested "access to your <noun> to " prefix from already-formatted purposes
  reason = reason.replace(/^access\s+to\s+your\s+[^.]*?\s+to\s+/i, '').trim();

  // Clean leading "to " or "for "
  reason = reason.replace(/^(to|for)\s+/i, '').trim();

  // Clean trailing punctuation
  reason = reason.replace(/\.+$/, '').trim();

  if (!reason) {
    reason = fallbackAction;
  }

  // Lowercase the first letter of the reason
  reason = reason.charAt(0).toLowerCase() + reason.slice(1);

  return `${appLabel} requires access to your ${noun} to ${reason}.`;
}

export function isStoreCompliant(purpose: string, appName?: string): boolean {
  const trimmed = (purpose || '').trim();
  const appLabel = appName?.trim() || '';
  if (!trimmed || trimmed.length < 15) return false;

  // Corrupted strings with multiple "requires" are NOT compliant
  const requiresCount = (trimmed.match(/\brequires\b/gi) || []).length;
  if (requiresCount !== 1) return false;

  const hasRequires =
    trimmed.toLowerCase().includes('requires access to') || trimmed.toLowerCase().includes('requires');
  const hasSubject =
    trimmed.startsWith('$(') ||
    (appLabel && trimmed.toLowerCase().startsWith(appLabel.toLowerCase())) ||
    trimmed.toLowerCase().startsWith('this mini app');
  return hasRequires && hasSubject && trimmed.endsWith('.');
}

export function getPermissionVisual(type: string) {
  const vis = getCapabilityVisual(type);
  const Icon = vis.Icon;
  return {
    icon: <Icon className={`w-5 h-5 ${vis.iconColor}`} />,
    bg: `${vis.bgColor} ${vis.borderColor}`,
    title: vis.category || type,
  };
}

export interface CapabilitiesFormProps {
  formData: any;
  setFormData: React.Dispatch<React.SetStateAction<any>>;
  handleChange?: (e: any) => void;
  allErrors?: Record<string, string>;
  togglePermission: (type: string) => void;
  handlePermissionFieldChange: (type: string, field: string, value: any) => void;
  customPermission?: string;
  setCustomPermission?: (val: string) => void;
  isEditable?: boolean;
}

export type PermissionsFormProps = CapabilitiesFormProps;

export default function CapabilitiesForm({
  formData,
  setFormData,
  allErrors = {},
  togglePermission,
  handlePermissionFieldChange,
  customPermission = '',
  setCustomPermission,
  isEditable = true,
}: CapabilitiesFormProps) {
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectedMeta, setDetectedMeta] = useState<{ count: number; sources: Record<string, string> } | null>(null);
  const [detectionNotice, setDetectionNotice] = useState<string | null>(null);
  const [hasAutoDetected, setHasAutoDetected] = useState(false);
  const [isManuallyModified, setIsManuallyModified] = useState(false);

  const handleToggle = (type: string) => {
    setIsManuallyModified(true);
    togglePermission(type);
  };

  const handleFieldChange = (type: string, field: string, value: any) => {
    setIsManuallyModified(true);
    handlePermissionFieldChange(type, field, value);
  };

  // Live capabilities & permissions fetched directly from SuperApp container & backend
  const [hostCapabilities, setHostCapabilities] = useState<CapabilityItem[]>([]);
  const [hostPermissions, setHostPermissions] = useState<Permission[]>([]);
  const [isLoadingHostCapas, setIsLoadingHostCapas] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const fetchRealSuperAppCapabilities = async () => {
      try {
        setIsLoadingHostCapas(true);
        const [capsRes, permsRes] = await Promise.allSettled([
          permissionsApi.getCapabilities(),
          permissionsApi.getAll(),
        ]);

        if (isMounted) {
          if (capsRes.status === 'fulfilled' && Array.isArray(capsRes.value)) {
            setHostCapabilities(capsRes.value);
          }
          if (permsRes.status === 'fulfilled' && Array.isArray(permsRes.value)) {
            setHostPermissions(permsRes.value);
          }
        }
      } catch (err) {
        console.warn('Failed to fetch real SuperApp capabilities from backend:', err);
      } finally {
        if (isMounted) setIsLoadingHostCapas(false);
      }
    };

    fetchRealSuperAppCapabilities();
    return () => {
      isMounted = false;
    };
  }, []);

  const [showCustomForm, setShowCustomForm] = useState(Boolean(customPermission));
  const [customKey, setCustomKey] = useState(customPermission || '');
  const [customRequired, setCustomRequired] = useState(true);
  const [customPurpose, setCustomPurpose] = useState('');

  // A custom capability is reviewed by a Super Admin, so the reason is required
  // (the field is marked *). Found on prod: an empty reason got a generic filler.
  const customReasonOk = customPurpose.trim().length >= 10;

  const handleAddCustomCapability = () => {
    if (!customKey.trim() || !customReasonOk) return;
    setIsManuallyModified(true);
    const cleanType = customKey.trim();
    const canon = normalizeCapabilityKey(cleanType, aliasLookup);
    const purpose = formatCompliantPurpose(
      cleanType,
      customPurpose.trim(),
      formData.name,
      storeMetaMap,
      aliasLookup,
    );

    const exists = (formData.permissions || []).some(
      (p: any) => normalizeCapabilityKey(p.type, aliasLookup) === canon,
    );

    if (!exists) {
      const newPerm = {
        type: cleanType,
        purpose,
        required: customRequired,
        termsUrl: '',
      };
      setFormData((prev: any) => ({
        ...prev,
        permissions: [...(prev.permissions || []), newPerm],
      }));
    }
    setCustomKey('');
    setCustomPurpose('');
    setCustomRequired(true);
    setCustomPermission?.('');
    setShowCustomForm(false);
  };

  const getPermError = (type: string, field: string) => {
    const canon = normalizeCapabilityKey(type);
    if (allErrors[`permission_${type}_${field}`]) return allErrors[`permission_${type}_${field}`];
    if (allErrors[`permission_${canon}_${field}`]) return allErrors[`permission_${canon}_${field}`];
    if (allErrors[`permissionRequests.${type}.${field}`]) return allErrors[`permissionRequests.${type}.${field}`];
    if (allErrors[`permissionRequests.${canon}.${field}`]) return allErrors[`permissionRequests.${canon}.${field}`];

    const idx = (formData.permissions || []).findIndex(
      (p: any) => normalizeCapabilityKey(p.type) === canon
    );
    if (idx !== -1) {
      if (allErrors[`permissions.${idx}.${field}`]) return allErrors[`permissions.${idx}.${field}`];
      if (allErrors[`permissionRequests.${idx}.${field}`]) return allErrors[`permissionRequests.${idx}.${field}`];
    }
    return undefined;
  };

  const handleAutoDetect = useCallback(async () => {
    setIsDetecting(true);
    setDetectionNotice(null);
    try {
      const prodUrl =
        formData.integrationConfigWebView?.productionUrl ||
        formData.integrationConfig?.productionUrl ||
        '';

      const gitUrl =
        formData.integrationConfigFlutter?.gitUrl ||
        formData.integrationConfigFlutter?.repoUrl ||
        formData.integrationConfig?.gitUrl ||
        formData.integrationConfig?.repoUrl ||
        '';

      const gitBranch =
        formData.integrationConfigFlutter?.gitBranch ||
        formData.integrationConfig?.gitBranch ||
        formData.integrationConfigFlutter?.ref ||
        'main';

      const gitPath =
        formData.integrationConfigFlutter?.gitPath ||
        formData.integrationConfigFlutter?.packagePath ||
        formData.integrationConfig?.gitPath ||
        formData.integrationConfig?.packagePath ||
        '';

      const androidStoragePath =
        formData.integrationConfigNativeSdk?.androidStoragePath ||
        formData.integrationConfig?.androidStoragePath ||
        '';

      const iosStoragePath =
        formData.integrationConfigNativeSdk?.iosStoragePath ||
        formData.integrationConfig?.iosStoragePath ||
        '';

      const data = await miniappsApi.detectPermissions({
        productionUrl: prodUrl,
        gitUrl,
        gitBranch,
        gitPath,
        androidStoragePath,
        iosStoragePath,
        name: formData.name,
        appId: formData.appId,
      });

      let detectedItems: Array<{ type: string; purpose: string; source: string }> =
        data && Array.isArray(data.detected) ? [...data.detected] : [];
      let detectedSourceLabel = gitUrl ? `GitLab (branch: ${gitBranch})` : 'package analysis';

      // Browser fallback: if backend pod couldn't reach the WebView origin, try fetching .well-known directly
      if (detectedItems.length === 0 && prodUrl && prodUrl.trim()) {
        try {
          const parsed = new URL(prodUrl.trim());
          const assocUrl = `${parsed.origin}/.well-known/superapp-miniapp-association.json`;
          const res = await fetch(assocUrl, { cache: 'no-store' });
          if (res.ok) {
            const json = await res.json();
            const rawCaps =
              json?.capabilities ||
              json?.requestedCapabilities ||
              json?.requiredCapabilities ||
              json?.permissions ||
              json?.requestedPermissions ||
              json?.requiredPermissions;
            if (Array.isArray(rawCaps) && rawCaps.length > 0) {
              detectedItems = rawCaps
                .map((c: any) => {
                  const type = typeof c === 'string' ? c : c?.type || c?.key;
                  if (!type) return null;
                  return {
                    type: String(type).trim(),
                    purpose:
                      (typeof c === 'object' && c?.purpose) ||
                      'support features declared in MiniApp association configuration',
                    source: 'Association File (.well-known)',
                  };
                })
                .filter(Boolean) as Array<{ type: string; purpose: string; source: string }>;
              detectedSourceLabel = 'association file (.well-known)';
            }
          }
        } catch {
          // Fall through to backend warnings/notice below
        }
      }

      if (detectedItems.length > 0) {
        const sourcesMap: Record<string, string> = {};
        const currentPermissions = [...(formData.permissions || [])];
        const getCardKey = (raw: string) => {
          const canon = normalizeCapabilityKey(raw, aliasLookup);
          const visualTitle = getPermissionVisual(raw).title;
          return visualTitle && visualTitle !== raw ? visualTitle.toLowerCase() : canon;
        };
        const detectedCardKeys = new Set<string>();

        detectedItems.forEach((item) => {
          const cardKey = getCardKey(item.type);
          detectedCardKeys.add(cardKey);
          sourcesMap[item.type] = item.source;
          const formattedPurpose = formatCompliantPurpose(item.type, item.purpose, formData.name);
          const existingIdx = currentPermissions.findIndex(
            (p) => getCardKey(p.type) === cardKey
          );

          if (existingIdx !== -1) {
            // Keep user's existing purpose if valid; if empty or corrupted with duplicate requires, heal it
            const existingP = currentPermissions[existingIdx].purpose;
            if (!existingP || (existingP.match(/\brequires\b/gi) || []).length > 1) {
              currentPermissions[existingIdx].purpose = formattedPurpose;
            }
          } else {
            const canon = normalizeCapabilityKey(item.type, aliasLookup);
            const isSupported =
              liveWhitelistedSet.size === 0 ||
              liveWhitelistedSet.has(canon) ||
              liveWhitelistedSet.has(item.type.toLowerCase());
            currentPermissions.push({
              type: item.type,
              purpose: formattedPurpose,
              termsUrl: '',
              required: isSupported,
            });
          }
        });

        const uniqueCount = detectedCardKeys.size;

        if (setFormData) {
          setFormData((prev: any) => ({
            ...prev,
            permissions: currentPermissions,
          }));
        }

        setDetectedMeta({
          count: uniqueCount,
          sources: sourcesMap,
        });
        setHasAutoDetected(true);
        setIsManuallyModified(false);
        setDetectionNotice(
          `Auto-detected ${uniqueCount} capability requirement(s) from ${detectedSourceLabel}. Purpose descriptions have been pre-filled from your package and can be customized below.`
        );
      } else if (data?.warnings && data.warnings.length > 0) {
        setHasAutoDetected(false);
        setDetectionNotice(`Couldn't read ${data.warnings[0]}. You can select capabilities manually below.`);
      } else {
        setHasAutoDetected(false);
        setDetectionNotice('Scan complete: No additional native capabilities required.');
      }
    } catch (err) {
      setHasAutoDetected(false);
      setDetectionNotice('Scan complete: You can select capabilities manually below.');
    } finally {
      setIsDetecting(false);
    }
  }, [
    formData.integrationConfigWebView?.productionUrl,
    formData.integrationConfig?.productionUrl,
    formData.integrationConfigFlutter?.gitUrl,
    formData.integrationConfigFlutter?.repoUrl,
    formData.integrationConfigFlutter?.gitBranch,
    formData.integrationConfigFlutter?.ref,
    formData.integrationConfigFlutter?.gitPath,
    formData.integrationConfigFlutter?.packagePath,
    formData.integrationConfig?.gitUrl,
    formData.integrationConfig?.repoUrl,
    formData.integrationConfig?.gitBranch,
    formData.integrationConfig?.gitPath,
    formData.integrationConfig?.packagePath,
    formData.integrationConfigNativeSdk?.androidStoragePath,
    formData.integrationConfigNativeSdk?.iosStoragePath,
    formData.integrationConfig?.androidStoragePath,
    formData.integrationConfig?.iosStoragePath,
    formData.name,
    formData.appId,
    formData.permissions,
    setFormData,
  ]);

  const autoDetectedOnceRef = React.useRef(false);
  // Auto-run once on initial visit if empty
  useEffect(() => {
    if (!autoDetectedOnceRef.current && (!formData.permissions || formData.permissions.length === 0)) {
      autoDetectedOnceRef.current = true;
      handleAutoDetect();
    }
  }, [formData.permissions, handleAutoDetect]);

  // Build dynamic alias lookup and store metadata maps from DB-loaded capabilities
  const { aliasLookup, storeMetaMap } = useMemo(() => {
    const aliases: Record<string, string> = {};
    const storeMap: Record<string, CapabilityStoreMapping & { description?: string }> = {};

    const registerDef = (item: {
      key?: string;
      name?: string;
      description?: string;
      aliases?: string[];
      requiredPermissions?: string[];
      storeMapping?: CapabilityStoreMapping;
      metadata?: any;
    }) => {
      const canonical = (item.key || item.name || '').toLowerCase().trim();
      if (!canonical) return;
      aliases[canonical] = canonical;
      if (item.name) aliases[item.name.toLowerCase().trim()] = canonical;
      if (Array.isArray(item.aliases)) {
        item.aliases.forEach((a) => {
          if (typeof a === 'string' && a.trim()) {
            aliases[a.toLowerCase().trim()] = canonical;
          }
        });
      }
      if (Array.isArray(item.requiredPermissions)) {
        item.requiredPermissions.forEach((rp) => {
          if (typeof rp === 'string' && rp.trim()) {
            aliases[rp.toLowerCase().trim()] = canonical;
          }
        });
      }
      const sm: CapabilityStoreMapping = item.storeMapping || {
        iosKey: item.metadata?.iosPlistKey,
        androidPermission: item.metadata?.androidPermission,
        defaultAction: item.metadata?.defaultAction,
      };
      if (sm.iosKey || sm.androidPermission || sm.defaultAction || item.description) {
        storeMap[canonical] = { ...sm, description: item.description };
      }
    };

    hostCapabilities.forEach((cap) => registerDef(cap));
    hostPermissions.forEach((perm) => registerDef(perm));
    return { aliasLookup: aliases, storeMetaMap: storeMap };
  }, [hostCapabilities, hostPermissions]);

  // Dynamically compute host-supported whitelisted capabilities synced directly with SuperApp container
  const liveWhitelistedSet = useMemo(() => {
    const set = new Set<string>();

    hostCapabilities.forEach((cap) => {
      if (cap.isAllowed === false) return;
      if (cap.status === 'Active' || cap.status === 'Beta') {
        const key = cap.key.toLowerCase().trim();
        set.add(key);
        set.add(normalizeCapabilityKey(key, aliasLookup));
        (cap.requiredPermissions || []).forEach((p) => {
          set.add(p.toLowerCase());
          set.add(normalizeCapabilityKey(p, aliasLookup));
        });
        (cap.aliases || []).forEach((a) => {
          set.add(a.toLowerCase());
          set.add(normalizeCapabilityKey(a, aliasLookup));
        });
      }
    });

    hostPermissions.forEach((perm) => {
      if (perm.isActive !== false && perm.isAllowed !== false) {
        if (perm.key) {
          set.add(perm.key.toLowerCase());
          set.add(normalizeCapabilityKey(perm.key, aliasLookup));
        }
        set.add(perm.name.toLowerCase());
        set.add(normalizeCapabilityKey(perm.name, aliasLookup));
        (perm.aliases || []).forEach((a) => {
          set.add(a.toLowerCase());
          set.add(normalizeCapabilityKey(a, aliasLookup));
        });
      }
    });

    return set;
  }, [hostCapabilities, hostPermissions, aliasLookup]);

  const unsupportedRequired = useMemo(() => {
    if (liveWhitelistedSet.size === 0) return [];
    return (formData.permissions || []).filter((p: any) => {
      if (p.required === false) return false;
      const canon = normalizeCapabilityKey(p.type, aliasLookup);
      return !liveWhitelistedSet.has(canon) && !liveWhitelistedSet.has((p.type || '').toLowerCase());
    });
  }, [formData.permissions, liveWhitelistedSet, aliasLookup]);

  const handleSetUnsupportedOptional = () => {
    if (!setFormData || unsupportedRequired.length === 0) return;
    const unsupportedSet = new Set(
      unsupportedRequired.map((p: any) => normalizeCapabilityKey(p.type, aliasLookup)),
    );
    setFormData((prev: any) => ({
      ...prev,
      permissions: (prev.permissions || []).map((p: any) =>
        unsupportedSet.has(normalizeCapabilityKey(p.type, aliasLookup))
          ? { ...p, required: false }
          : p,
      ),
    }));
  };

  const allAvailableTypes = useMemo(() => {
    const list: string[] = [];
    const seen = new Set<string>();

    const addType = (raw: string) => {
      if (!raw) return;
      const canon = normalizeCapabilityKey(raw, aliasLookup);
      const visualTitle = getPermissionVisual(raw).title;
      const dedupeKey = visualTitle && visualTitle !== raw ? visualTitle.toLowerCase() : canon;
      if (!seen.has(canon) && !seen.has(dedupeKey)) {
        seen.add(canon);
        seen.add(dedupeKey);
        const display = canon.charAt(0).toUpperCase() + canon.slice(1);
        list.push(display);
      }
    };

    hostCapabilities.forEach((c) => {
      if (c.status === 'Active' || c.status === 'Beta') {
        addType(c.key);
      }
    });

    hostPermissions.forEach((p) => {
      if (p.isActive !== false && (p as any).status !== 'Deprecated') {
        addType(p.key || p.name || '');
      }
    });

    (formData.permissions || []).forEach((p: any) => addType(p.type));

    return list;
  }, [hostPermissions, hostCapabilities, formData.permissions, aliasLookup]);

  const activeCount = useMemo(() => {
    return allAvailableTypes.filter((type) => {
      const canon = normalizeCapabilityKey(type, aliasLookup);
      return (formData.permissions || []).some(
        (p: any) => normalizeCapabilityKey(p.type, aliasLookup) === canon,
      );
    }).length;
  }, [allAvailableTypes, formData.permissions, aliasLookup]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-700 dark:text-slate-300">
          {isLoadingHostCapas ? (
            'Loading features...'
          ) : (
            <>
              <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{activeCount}</span> selected
              {hasAutoDetected && !isManuallyModified && activeCount > 0 && (
                <span className="text-slate-500 dark:text-slate-400"> · found in your code</span>
              )}
            </>
          )}
        </p>
        <button
          type="button"
          onClick={handleAutoDetect}
          disabled={isDetecting}
          className="h-8 px-3 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
        >
          {isDetecting ? (
            <>
              <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              Detecting...
            </>
          ) : (
            'Detect from code'
          )}
        </button>
      </div>

      {detectionNotice && (
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <CheckIcon className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
            <span>{detectionNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setDetectionNotice(null)}
            aria-label="Dismiss"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 rounded"
          >
            <XIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {unsupportedRequired.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>Unsupported required capabilities:</strong>{' '}
            {unsupportedRequired.map((p: any) => getPermissionVisual(p.type).title || p.type).join(', ')}{' '}
            — not active in the SuperApp host shell and will block submission unless set to Optional or removed.
          </span>
          {isEditable && (
            <button
              type="button"
              onClick={handleSetUnsupportedOptional}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors shrink-0 cursor-pointer"
            >
              Set to Optional
            </button>
          )}
        </div>
      )}

      {/* Capabilities List */}
      <div className="space-y-2.5">
        {allAvailableTypes.map((type) => {
          const canon = normalizeCapabilityKey(type, aliasLookup);
          const activePerm = formData.permissions?.find(
            (p: any) => normalizeCapabilityKey(p.type, aliasLookup) === canon,
          );
          const isActive = Boolean(activePerm);
          const isWhitelisted = liveWhitelistedSet.has(canon) || liveWhitelistedSet.has(type.toLowerCase());
          const isRequired = activePerm ? activePerm.required !== false : true;
          const purposeError = getPermError(type, 'purpose');
          const visual = getPermissionVisual(type);
          const meta = storeMetaMap[canon] || storeMetaMap[type.toLowerCase()];
          const compliant = activePerm ? isStoreCompliant(activePerm.purpose, formData.name) : false;

          // Resolve dynamic description from real backend definitions
          return (
            <div
              key={type}
              className={`rounded-2xl border transition-all duration-200 overflow-hidden ${isActive
                  ? 'bg-white dark:bg-slate-900 border-brand-500/60'
                  : 'bg-white dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
            >
              {/* Header Row: Icon + Title + Status + Switch */}
              <div
                onClick={() => {
                  if (isEditable) handleToggle(type);
                }}
                className={`p-3.5 flex items-center justify-between gap-3.5 select-none ${isEditable ? 'cursor-pointer' : 'cursor-default'
                  }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {visual.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {visual.title || type}
                      </h4>

                      {!isWhitelisted && (
                        <span
                          className={
                            isActive && isRequired
                              ? 'px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60'
                              : 'text-xs text-slate-500 dark:text-slate-400'
                          }
                        >
                          {isActive && isRequired ? 'Not supported by host shell' : 'Not in the Super App yet'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right controls: Required/Optional segmented pill + Switch */}
                <div className="shrink-0 flex items-center gap-2.5">
                  {isActive && (
                    <RequiredOptionalToggle
                      value={isRequired}
                      onChange={(newRequired) => {
                        handleFieldChange(activePerm?.type || type, 'required', newRequired);
                      }}
                      disabled={!isEditable}
                    />
                  )}

                  <div
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors ease-in-out duration-200 ${isActive ? 'bg-brand-600' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white shadow-sm transform transition-transform duration-200 ${isActive ? 'translate-x-5' : 'translate-x-0'
                        }`}
                    />
                  </div>
                </div>
              </div>

              {/* Active Purpose Drawer */}
              {isActive && (
                <div className="px-3.5 pb-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-800/20 space-y-2">
                  {!isWhitelisted && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Submitting asks a Super Admin to add this feature to the Super App.
                    </p>
                  )}

                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                      <span>Why your app needs it</span>
                      {isEditable && <span className="text-rose-500 font-bold">*</span>}
                    </Label>
                    {compliant ? (
                      <span className="text-xs font-medium text-brand-600 dark:text-brand-400 flex items-center gap-1">
                        <CheckIcon className="w-3 h-3" />
                        <span>Store-ready</span>
                      </span>
                    ) : isEditable && activePerm.purpose ? (
                      <button
                        type="button"
                        title="Auto-format for store compliance"
                        onClick={() => {
                          const formatted = formatCompliantPurpose(type, activePerm.purpose, formData.name);
                          handleFieldChange(type, 'purpose', formatted);
                        }}
                        className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
                      >
                        <span>Tidy wording</span>
                      </button>
                    ) : null}
                  </div>

                  <Input
                    required
                    disabled={!isEditable}
                    value={activePerm.purpose || ''}
                    name={`permission_${type}_purpose`}
                    onChange={(e) => handleFieldChange(type, 'purpose', e.target.value)}
                    onBlur={() => {
                      if (activePerm.purpose && !compliant) {
                        const formatted = formatCompliantPurpose(type, activePerm.purpose, formData.name);
                        handleFieldChange(type, 'purpose', formatted);
                      }
                    }}
                    placeholder={`e.g. ${formData.name || 'This MiniApp'} requires ${type.toLowerCase()} access to ${meta?.defaultAction || 'provide core application features'}.`}
                    className={`h-9 text-sm ${purposeError ? 'border-rose-500 ring-1 ring-rose-500' : 'bg-white dark:bg-slate-900'
                      }`}
                  />
                  {purposeError && (
                    <p className="text-xs text-rose-600 font-medium">{purposeError}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Request Custom Capability Section — only shown when user clicks Add */}
      {isEditable && !showCustomForm && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Need a feature that isn&apos;t listed?
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowCustomForm(true)}
            className="h-8 px-3 text-xs inline-flex items-center gap-1.5"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Add</span>
          </Button>
        </div>
      )}

      {isEditable && showCustomForm && (
        <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Need a feature that isn&apos;t listed?
            </h4>
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Cancel
            </button>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Capability Name <span className="text-rose-500 font-bold">*</span>
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2">
                <Input
                  value={customKey}
                  onChange={(e) => {
                    setCustomKey(e.target.value);
                    setCustomPermission?.(e.target.value);
                  }}
                  placeholder="e.g. NFC, Bluetooth, HealthKit"
                  className="h-8 text-xs bg-white dark:bg-slate-900"
                />
              </div>

              <div className="flex items-center">
                <RequiredOptionalToggle
                  fullWidth
                  value={customRequired}
                  onChange={(newRequired) => setCustomRequired(newRequired)}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Why your app needs it <span className="text-rose-500 font-bold">*</span>
              </Label>
              {customKey && (
                <button
                  type="button"
                  title="Auto-format disclosure"
                  onClick={() => {
                    const formatted = formatCompliantPurpose(customKey, customPurpose, formData.name);
                    setCustomPurpose(formatted);
                  }}
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
                >
                  <span>Tidy wording</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Input
                value={customPurpose}
                onChange={(e) => setCustomPurpose(e.target.value)}
                placeholder="e.g. Tap contactless smart cards to verify identity tokens."
                className="h-9 text-sm bg-white dark:bg-slate-900 flex-1"
              />

              <Button
                type="button"
                disabled={!customKey.trim() || !customReasonOk}
                title={customKey.trim() && !customReasonOk ? 'Say why your app needs it (at least 10 characters)' : undefined}
                onClick={handleAddCustomCapability}
                size="sm"
                className="h-8 px-3 bg-brand-600 hover:bg-brand-700 text-white text-xs shrink-0 inline-flex items-center gap-1 font-semibold cursor-pointer"
              >
                <PlusCircle className="w-3 h-3" />
                <span>Add</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Backwards compatibility alias
export { CapabilitiesForm as PermissionsForm };
