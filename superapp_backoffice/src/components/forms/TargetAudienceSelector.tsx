'use client';

import React from 'react';
import { Label, Select } from '@/components/ui/inputs';

export type TargetAudienceType = 'PUBLIC' | 'ALL_FSA_STAFF' | 'ORGANIZATION_ONLY';

export interface TargetAudienceSelectorProps {
  value?: string | null;
  onChange: (value: TargetAudienceType) => void;
  disabled?: boolean;
  error?: string;
  className?: string;
}

interface AudienceOption {
  id: TargetAudienceType;
  title: string;
  badge: string;
  badgeColor: string;
  description: string;
}

const AUDIENCE_OPTIONS: AudienceOption[] = [
  {
    id: 'PUBLIC',
    title: 'Public',
    badge: 'Citizens & Consumers',
    badgeColor:
      'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-800/60',
    description: 'Available to all citizens and consumers on the SuperApp store.',
  },
  {
    id: 'ALL_FSA_STAFF',
    title: 'All FSA Staff',
    badge: 'Regulators & Staff',
    badgeColor:
      'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-400 border-indigo-200/80 dark:border-indigo-800/60',
    description: 'Restricted to verified regulatory staff across all FSA authorities.',
  },
  {
    id: 'ORGANIZATION_ONLY',
    title: 'Organization Only',
    badge: 'Private Authority',
    badgeColor:
      'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200/80 dark:border-amber-800/60',
    description: 'Strictly confined to authenticated employees in your organization.',
  },
];

export function TargetAudienceSelector({
  value,
  onChange,
  disabled = false,
  error,
  className = '',
}: TargetAudienceSelectorProps) {
  const selectedAudience: TargetAudienceType =
    (value as TargetAudienceType) || 'PUBLIC';
  const activeOption =
    AUDIENCE_OPTIONS.find((o) => o.id === selectedAudience) || AUDIENCE_OPTIONS[0];

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="target-audience-select">
          Target Audience &amp; Visibility {!disabled && <span className="text-rose-500">*</span>}
        </Label>
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border shrink-0 ${activeOption.badgeColor}`}
        >
          {activeOption.badge}
        </span>
      </div>

      <Select
        id="target-audience-select"
        name="targetAudience"
        value={selectedAudience}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as TargetAudienceType)}
      >
        {AUDIENCE_OPTIONS.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.title} — {opt.badge}
          </option>
        ))}
      </Select>

      {error ? (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {activeOption.description}
        </p>
      )}
    </div>
  );
}

export default TargetAudienceSelector;
