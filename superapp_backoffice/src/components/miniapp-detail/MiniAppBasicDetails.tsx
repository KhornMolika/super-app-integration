'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Info, Users } from 'lucide-react';
import { miniappsApi, getOrganizationCode } from '@/api';
import { forMiniApp, useLiveRefresh } from '@/lib/realtime';
import { collaboratorRoleLabel } from '@/lib/miniappAccess';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import {
  CopyableValue,
  DetailChip,
  DetailField,
  DetailGrid,
  DetailSection,
  DetailText,
  LinkValue,
} from './MiniAppDetailFields';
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

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'U').slice(0, 2).toUpperCase();
}

export function MiniAppBasicDetails({
  id,
  formData,
}: {
  id: string;
  formData: MiniAppDetailFormData;
}) {
  const data = formData as any;
  const [collaborators, setCollaborators] = useState<any[]>([]);
  const [loadingCollaborators, setLoadingCollaborators] = useState(true);

  const loadCollaborators = useCallback(
    async (quiet = false) => {
      if (!id) return;
      if (!quiet) setLoadingCollaborators(true);
      try {
        const rows = await miniappsApi.getCollaborators(id);
        setCollaborators(Array.isArray(rows) ? rows : []);
      } catch {
        setCollaborators([]);
      } finally {
        setLoadingCollaborators(false);
      }
    },
    [id],
  );

  useEffect(() => {
    loadCollaborators();
  }, [loadCollaborators]);

  useLiveRefresh(forMiniApp([id], ['collaborator', 'miniapp']), () => loadCollaborators(true));

  const tagline = pick(data.tagline, data.shortDescription);
  const description = pick(data.description, data.fullDescription);

  const orgRaw = data.organization;
  const orgName =
    typeof orgRaw === 'string' ? orgRaw.trim() : pick(orgRaw?.name, data.organizationCode);
  const orgCode =
    typeof orgRaw === 'object' && orgRaw?.code
      ? String(orgRaw.code)
      : orgName
        ? getOrganizationCode(orgName)
        : pick(data.organizationCode);
  const organizationLabel =
    orgName && orgCode && orgCode !== orgName
      ? `${orgCode} · ${orgName}`
      : orgName || orgCode;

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
        title="App identity"
        icon={<Info className="h-4 w-4" />}
      >
        <div className="flex flex-col gap-5 border-b border-slate-200/70 pb-5 dark:border-slate-800 sm:flex-row sm:items-start">
          <div className="shrink-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Icon</p>
            <AppLogoAvatar
              logo={data.logo}
              name={data.name}
              size="xl"
              className="mt-1.5"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Name</p>
            <p className="mt-1 break-words text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {pick(data.name) || '—'}
            </p>
            <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">Tagline</p>
            <p className="mt-1 break-words text-sm text-slate-700 dark:text-slate-300">
              {tagline || '—'}
            </p>
          </div>
        </div>

        <DetailGrid className="pt-5">
          <DetailField label="App ID">
            {data.appId ? <CopyableValue value={data.appId} /> : undefined}
          </DetailField>
          <DetailField label="Slug" value={pick(data.slug)} mono />
          <DetailField label="Organization" value={organizationLabel} />
          <DetailField label="Target audience" value={audience} />
          <DetailField label="Description" fullWidth>
            {description ? <DetailText value={description} /> : undefined}
          </DetailField>
        </DetailGrid>
      </DetailSection>

      <DetailSection title="Contact & team" icon={<Users className="h-4 w-4" />}>
        <DetailGrid>
          <DetailField label="Owner" value={ownerName} />
          <DetailField label="Owner email">
            {ownerEmail ? <LinkValue href={`mailto:${ownerEmail}`} label={ownerEmail} /> : undefined}
          </DetailField>
          <DetailField label="Team name" value={pick(data.teamName, orgName)} />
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

        <div className="mt-6 border-t border-slate-200/70 pt-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">Collaborators</h4>
            {!loadingCollaborators && collaborators.length > 0 ? (
              <span className="text-xs tabular-nums text-slate-400 dark:text-slate-500">
                {collaborators.length}
              </span>
            ) : null}
          </div>

          {loadingCollaborators ? (
            <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">
              Loading collaborators…
            </p>
          ) : collaborators.length === 0 ? (
            <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">—</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-200/70 dark:divide-slate-800">
              {collaborators.map((collab, index) => {
                const user = collab?.user || {};
                const collapseId = collab?.id || collab?.userId || user?.id || index;
                const name = pick(user.name, user.fullName, user.email, collab?.name, 'Collaborator');
                const email = pick(user.email, collab?.email);

                return (
                  <li
                    key={collapseId}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {initialsOf(name)}
                      </span>
                      <div className="min-w-0">
                        <p
                          className="truncate text-sm font-medium text-slate-900 dark:text-slate-100"
                          title={name}
                        >
                          {name}
                        </p>
                        {email ? (
                          <p
                            className="truncate text-xs text-slate-500 dark:text-slate-400"
                            title={email}
                          >
                            {email}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <DetailChip tone="neutral">{collaboratorRoleLabel(collab?.role)}</DetailChip>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DetailSection>
    </div>
  );
}

export default MiniAppBasicDetails;
