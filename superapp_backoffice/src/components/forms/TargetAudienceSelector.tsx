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
  description: string;
}

const AUDIENCE_OPTIONS: AudienceOption[] = [
  {
    id: 'PUBLIC',
    title: 'Public',
    badge: 'Citizens & Consumers',
    description: 'Available to all citizens and consumers on the SuperApp store.',
  },
  {
    id: 'ALL_FSA_STAFF',
    title: 'All FSA Staff',
    badge: 'Regulators & Staff',
    description: 'Restricted to verified regulatory staff across all FSA authorities.',
  },
  {
    id: 'ORGANIZATION_ONLY',
    title: 'Organization Only',
    badge: 'Private Authority',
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
      <Label htmlFor="target-audience-select">
        Target Audience &amp; Visibility {!disabled && <span className="text-rose-500">*</span>}
      </Label>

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
