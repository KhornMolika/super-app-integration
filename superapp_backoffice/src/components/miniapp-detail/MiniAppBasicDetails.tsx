'use client';

import React, { useState } from 'react';
import { Info, Pencil, Users } from 'lucide-react';
import {
  DetailField,
  DetailGrid,
  DetailSection,
  DetailText,
  LinkValue,
} from './MiniAppDetailFields';
import { ContactNotificationsEditModal } from './ContactNotificationsEditModal';
import type { MiniAppDetailFormData } from './types';

const AUDIENCE_LABELS: Record<string, string> = {
  PUBLIC: 'Public',
  ALL_FSA_STAFF: 'All FSA Staff',
  ORGANIZATION_ONLY: 'Organization Only',
};

function pick(...values: unknown[]): string {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

export function MiniAppBasicDetails({
  id,
  formData,
  canEdit = false,
  onRefreshApp,
}: {
  id: string;
  formData: MiniAppDetailFormData;
  canEdit?: boolean;
  onRefreshApp?: () => Promise<void> | void;
}) {
  const data = formData as any;
  const [isEditingContact, setIsEditingContact] = useState(false);
  const description = pick(data.description, data.fullDescription);

  const audience =
    AUDIENCE_LABELS[String(data.targetAudience || 'PUBLIC').toUpperCase()] ||
    pick(data.targetAudience, 'Public');

  const ownerName = pick(data.ownerName, data.owner?.name, data.owner?.fullName);
  const ownerEmail = pick(data.ownerEmail, data.owner?.email);
  const supportEmail = pick(data.supportEmail);
  const teamChatId = pick(data.teamTelegramChatId, data.alertTelegramChatId);
  const alertChatId = pick(data.alertTelegramChatId);

  return (
    <div className="space-y-6">
      <DetailSection
        title="About this app"
        icon={<Info className="h-4 w-4" />}
      >
        <div className="rounded-xl bg-slate-50/70 px-4 py-3.5 dark:bg-slate-950/30">
          {description ? (
            <DetailText value={description} />
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No description has been provided for this MiniApp.
            </p>
          )}
        </div>
        <DetailGrid className="pt-5">
          <DetailField label="Slug" value={pick(data.slug)} mono />
          <DetailField label="Target audience" value={audience} />
        </DetailGrid>
      </DetailSection>

      <DetailSection
        title="Contact & notifications"
        icon={<Users className="h-4 w-4" />}
        action={
          canEdit ? (
            <button
              type="button"
              onClick={() => setIsEditingContact(true)}
              aria-label="Edit contact and notifications"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit
            </button>
          ) : undefined
        }
      >
        <DetailGrid>
          <DetailField label="Owner" value={ownerName} />
          <DetailField label="Owner email">
            {ownerEmail ? <LinkValue href={`mailto:${ownerEmail}`} label={ownerEmail} /> : undefined}
          </DetailField>
          <DetailField label="Support email">
            {supportEmail ? (
              <LinkValue href={`mailto:${supportEmail}`} label={supportEmail} />
            ) : undefined}
          </DetailField>
          <DetailField label="Team Telegram chat ID" value={teamChatId} mono />
          {alertChatId && alertChatId !== teamChatId ? (
            <DetailField label="Alert Telegram chat ID" value={alertChatId} mono />
          ) : null}
        </DetailGrid>
      </DetailSection>

      {canEdit ? (
        <ContactNotificationsEditModal
          open={isEditingContact}
          onClose={() => setIsEditingContact(false)}
          miniAppId={id}
          supportEmail={supportEmail}
          teamTelegramChatId={teamChatId}
          onSaved={async () => {
            await onRefreshApp?.();
          }}
        />
      ) : null}
    </div>
  );
}

export default MiniAppBasicDetails;
