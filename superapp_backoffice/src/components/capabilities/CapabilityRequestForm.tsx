'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Lightbulb } from 'lucide-react';
import { CleanDropdown } from '@/components/ui/CleanDropdown';
import { permissionsApi, KeySuggestion } from '@/api/permissions.api';
import { getCapabilityVisual } from '@/lib/capability-visuals';
import {
  deriveCapabilityKey,
  formatCapabilityCategory,
  getCapabilityCategoryOptions,
  inferCapabilityCategory,
} from '@/lib/capability-form.util';

export interface CapabilityRequestValue {
  key: string;
  name: string;
  description: string;
  category: string;
}

export const EMPTY_CAPABILITY_REQUEST: CapabilityRequestValue = {
  key: '',
  name: '',
  description: '',
  category: 'PLATFORM',
};

export function deriveDisplayName(key: string): string {
  if (!key.trim()) return '';
  return key
    .split(/[_\-\s]+/)
    .map((word) => {
      const lower = word.toLowerCase();
      if (lower === 'nfc') return 'NFC';
      if (lower === 'gps') return 'GPS';
      if (lower === 'qr') return 'QR';
      if (lower === 'ble') return 'BLE';
      if (lower === 'sdk') return 'SDK';
      if (lower === 'api') return 'API';
      if (lower === 'sms') return 'SMS';
      if (lower === 'id') return 'ID';
      if (lower === 'otp') return 'OTP';
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

interface CapabilityRequestFormProps {
  value: CapabilityRequestValue;
  onChange: (next: CapabilityRequestValue) => void;
  idPrefix?: string;
  disabled?: boolean;
  descriptionMinLength?: number;
  onExistingChange?: (existing: KeySuggestion | null) => void;
  /** Hide secondary helper copy and render a compact preview for modal usage. */
  compact?: boolean;
}

/**
 * Shared "request a host capability" fields used by the Propose Host Capability
 * modal and the MiniApp registration wizard step 3.
 */
export function CapabilityRequestForm({
  value,
  onChange,
  idPrefix = 'capability-request',
  disabled = false,
  descriptionMinLength = 10,
  onExistingChange,
  compact = false,
}: CapabilityRequestFormProps) {
  const [suggestions, setSuggestions] = useState<KeySuggestion[]>([]);
  const [existingMatch, setExistingMatch] = useState<KeySuggestion | null>(null);
  const [categoryTouched, setCategoryTouched] = useState(false);

  useEffect(() => {
    if (disabled) return;
    const key = value.key.trim();
    if (key.length < 2) {
      setSuggestions([]);
      setExistingMatch(null);
      onExistingChange?.(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      permissionsApi
        .suggestKey(key)
        .then((list) => {
          if (cancelled) return;
          const match = list.find((sg) => sg.key === key && sg.reason === 'exists') || null;
          setExistingMatch(match);
          onExistingChange?.(match);
          setSuggestions(list.filter((sg) => sg.key !== key).slice(0, 3));
        })
        .catch(() => {
          if (cancelled) return;
          setSuggestions([]);
          setExistingMatch(null);
          onExistingChange?.(null);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value.key, disabled, onExistingChange]);

  const autoName = deriveDisplayName(value.key);
  const finalName = value.name.trim() || autoName || value.key.trim();
  const matchedVisual = getCapabilityVisual(value.key, finalName, value.description);
  const descriptionLength = value.description.trim().length;
  const descriptionTooShort = descriptionLength > 0 && descriptionLength < descriptionMinLength;
  const displayCategory = value.category || inferCapabilityCategory(value.key, value.name, value.description);

  const updateWithInferredCategory = (patch: Partial<CapabilityRequestValue>) => {
    const next: CapabilityRequestValue = { ...value, ...patch };
    if (typeof patch.name === 'string') {
      next.key = deriveCapabilityKey(patch.name);
    }
    if (!categoryTouched) {
      next.category = inferCapabilityCategory(next.key, next.name, next.description);
    }
    onChange(next);
  };

  const targetId = `${idPrefix}-description`;
  const categoryOptions = getCapabilityCategoryOptions(displayCategory).map((option) => ({
    value: option.value,
    label: option.label,
  }));

  return (
    <div className="space-y-4">
      {/* Capability Name */}
      <div className="space-y-1">
        <label
          htmlFor={`${idPrefix}-name`}
          className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between"
        >
          <span>Capability name</span>
          <span className="text-rose-500 font-bold">*</span>
        </label>
        <input
          id={`${idPrefix}-name`}
          type="text"
          required
          disabled={disabled}
          value={value.name}
          onChange={(e) => updateWithInferredCategory({ name: e.target.value })}
          placeholder="e.g. Smart Card Reader"
          className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all placeholder:text-slate-400 disabled:opacity-60 disabled:cursor-not-allowed"
        />
      </div>

      {/* Canonical category */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
          Category
        </label>
        <CleanDropdown
          id={`${idPrefix}-category`}
          ariaLabel="Category"
          label="Category"
          value={displayCategory}
          options={categoryOptions}
          onChange={(category) => {
            setCategoryTouched(true);
            onChange({ ...value, category });
          }}
          disabled={disabled}
          menuTitle="Select category"
          matchTriggerWidth
          highlightActive={false}
          className="w-full"
          buttonClassName="w-full"
        />
        {!compact && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Detected automatically from the key and description; change it if needed.
          </p>
        )}
      </div>

      {/* Already exists / did you mean */}
      {existingMatch ? (
        <div
          className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5"
          role="status"
        >
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <span>
            <strong>{existingMatch.name}</strong> (<span className="font-mono">{existingMatch.key}</span>)
            already exists in the Super App — no need to request it again.
          </span>
        </div>
      ) : (
        suggestions.length > 0 && (
          <div
            className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 text-xs text-sky-800 dark:text-sky-300 space-y-2"
            role="status"
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <Lightbulb className="w-3.5 h-3.5 text-sky-500" />
              Did you mean one of these?
            </span>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((sg) => (
                <button
                  key={sg.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    const next: CapabilityRequestValue = {
                      ...value,
                      key: sg.key,
                      name: sg.name,
                    };
                    if (!categoryTouched) {
                      next.category = inferCapabilityCategory(
                        sg.key,
                        sg.name,
                        value.description,
                      );
                    }
                    onChange(next);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-sky-300/60 dark:border-sky-800 hover:border-sky-500 text-slate-800 dark:text-slate-100 cursor-pointer transition-colors disabled:opacity-60"
                >
                  <span className="font-semibold">{sg.name}</span>
                  <span className="font-mono text-xs text-slate-500">{sg.key}</span>
                  {sg.reason === 'exists' && (
                    <span className="text-xs font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                      exists
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )
      )}

      {/* Purpose & Technical Justification */}
      <div className="space-y-1">
        <label
          htmlFor={targetId}
          className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between"
        >
          <span>Why is it needed?</span>
          <span className="text-rose-500 font-bold">*</span>
        </label>
        <textarea
          id={targetId}
          required
          disabled={disabled}
          rows={3}
          value={value.description}
          onChange={(e) => updateWithInferredCategory({ description: e.target.value })}
          placeholder="e.g. Scan contactless smart cards and national identity e-chips for biometric authentication."
          className={`w-full text-xs p-3 rounded-xl border bg-slate-50/80 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200 outline-none focus:ring-2 resize-none transition-all placeholder:text-slate-400 leading-relaxed disabled:opacity-60 disabled:cursor-not-allowed ${
            descriptionTooShort
              ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
              : 'border-slate-200 dark:border-slate-700 focus:ring-brand-500/20 focus:border-brand-500'
          }`}
        />
        {(descriptionTooShort || !compact) && (
          <p
            className={`text-xs ${
              descriptionTooShort
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {descriptionTooShort
              ? `${descriptionLength}/${descriptionMinLength} characters minimum`
              : `Explain the user-facing need (at least ${descriptionMinLength} characters).`}
          </p>
        )}
      </div>

      {/* Compact Visual Preview */}
      <div
        className={
          compact
            ? 'flex items-center gap-2.5 px-1'
            : 'p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 flex items-center gap-3'
        }
      >
        <div
          className={`${compact ? 'w-7 h-7 rounded-lg' : 'w-10 h-10 rounded-xl'} ${matchedVisual.bgColor} ${matchedVisual.borderColor} border flex items-center justify-center shrink-0`}
        >
          <matchedVisual.Icon className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} ${matchedVisual.iconColor}`} />
        </div>
        <div className="min-w-0 flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
            {finalName || 'Platform Feature'}
          </span>
          <span
            className={`text-xs font-bold px-2 py-0.5 rounded-full ${matchedVisual.pillBgColor} ${matchedVisual.badgeTextColor}`}
          >
            {formatCapabilityCategory(displayCategory)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default CapabilityRequestForm;
