'use client';

import React from 'react';
import MiniAppBasicDetails from './MiniAppBasicDetails';
import MiniAppIntegrationDetails from './MiniAppIntegrationDetails';
import MiniAppCapabilitiesDetails from './MiniAppCapabilitiesDetails';
import MiniAppSecurityDetails from './MiniAppSecurityDetails';
import MiniAppTermsDetails from './MiniAppTermsDetails';
import VersionHistoryTab from './VersionHistoryTab';
import { PackagePublishPanel } from './PackagePublishPanel';
import type { MiniAppTabType } from '@/lib/miniapp-detail-tabs';
import type { MiniAppDetailFormData } from './types';

interface MiniAppSectionContentProps {
  activeTab: MiniAppTabType;
  id: string;
  formData: MiniAppDetailFormData;
  canPublish?: boolean;
  canEdit?: boolean;
  onStartNewVersion?: () => void;
  canStartNewVersion?: boolean;
  onRefreshApp?: () => Promise<void> | void;
}

export function MiniAppSectionContent({
  activeTab,
  id,
  formData,
  canPublish = false,
  canEdit = false,
  onRefreshApp,
}: MiniAppSectionContentProps) {
  if (activeTab === 'basic') {
    return (
      <MiniAppBasicDetails
        id={id}
        formData={formData}
        canEdit={canEdit}
        onRefreshApp={onRefreshApp}
      />
    );
  }

  if (activeTab === 'integration') {
    return <MiniAppIntegrationDetails formData={formData} />;
  }

  if (activeTab === 'capabilities') {
    return <MiniAppCapabilitiesDetails formData={formData} id={id} />;
  }

  if (activeTab === 'security') {
    return <MiniAppSecurityDetails id={id} formData={formData} />;
  }

  if (activeTab === 'terms') {
    return <MiniAppTermsDetails formData={formData} />;
  }

  if (activeTab === 'versions') {
    return (
      <div className="space-y-6">
        <PackagePublishPanel
          miniAppId={id}
          formData={formData}
          canPublish={canPublish}
          onRefresh={() => {
            void onRefreshApp?.();
          }}
        />
        <VersionHistoryTab
          miniAppId={id}
          miniAppName={formData.name || ''}
          appId={formData.appId}
          currentStatus={formData.status}
          teamTelegramChatId={formData.teamTelegramChatId}
          pendingRevision={formData.pendingRevision}
          ownerName={formData.ownerName}
          ownerEmail={formData.ownerEmail}
          teamName={formData.teamName}
          integrationMethod={formData.integrationMethod}
          integrationConfig={formData.integrationConfig}
          onChanged={onRefreshApp}
        />
      </div>
    );
  }

  return null;
}

export default MiniAppSectionContent;
