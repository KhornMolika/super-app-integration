'use client';

import React from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import {
  DetailField,
  DetailGrid,
  DetailSection,
  LinkValue,
} from './MiniAppDetailFields';
import type { MiniAppDetailFormData } from './types';

function pick(...values: unknown[]): string {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

function PolicySection({
  title,
  url,
  text,
  icon,
}: {
  title: string;
  url: string;
  text: string;
  icon: React.ReactNode;
}) {
  return (
    <DetailSection title={title} icon={icon}>
      <DetailGrid>
        <DetailField label="Link" fullWidth>
          {url ? <LinkValue href={url} /> : undefined}
        </DetailField>
        <DetailField label="Document" fullWidth>
          {text ? (
            <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-200/70 bg-slate-50/60 p-4 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-300">
              <MarkdownRenderer content={text} />
            </div>
          ) : undefined}
        </DetailField>
      </DetailGrid>
    </DetailSection>
  );
}

export function MiniAppTermsDetails({ formData }: { formData: MiniAppDetailFormData }) {
  const data = formData as any;
  const legal = data.legal || {};
  const termsUrl = pick(data.termsUrl, legal.termsUrl);
  const termsText = pick(data.termsDescription, legal.termsDescription);
  const privacyUrl = pick(data.privacyPolicyUrl, legal.privacyPolicyUrl);
  const privacyText = pick(data.privacyPolicyDescription, legal.privacyPolicyDescription);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <PolicySection
        title="Terms of Service"
        url={termsUrl}
        text={termsText}
        icon={<FileText className="h-4 w-4" />}
      />
      <PolicySection
        title="Privacy Policy"
        url={privacyUrl}
        text={privacyText}
        icon={<ShieldCheck className="h-4 w-4" />}
      />
    </div>
  );
}

export default MiniAppTermsDetails;
