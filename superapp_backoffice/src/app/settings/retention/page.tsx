'use client';

import React from 'react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { ArtifactRetentionCard, SettingsPageHeader, SettingsSectionNav } from '@/components/settings';

export default function StorageRetentionPage() {
  return (
    <ProtectedRoute requiredRole="SUPER_ADMIN">
      <div className="w-full min-w-0 space-y-6 pb-12 animate-in fade-in slide-in-from-bottom-3 duration-500 ease-out">
        <SettingsPageHeader
          section="Storage"
          title="Storage Retention"
          description="Decide how long build artifacts are kept and clean up old files when storage is full."
          badge={{ label: 'Super Admin only', tone: 'slate' }}
        />
        <SettingsSectionNav />

        {/* Main Content */}
        <ArtifactRetentionCard />
      </div>
    </ProtectedRoute>
  );
}

