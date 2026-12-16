'use client';

import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import {
  AccessTokensCard,
  DomainTokenGeneratorCard,
  SettingsPageHeader,
  SettingsSectionNav,
} from '@/components/settings';

export default function AccessTokensPage() {
  const [activeTab, setActiveTab] = useState<'tokens' | 'domain'>('tokens');

  return (
    <ProtectedRoute>
      <div className="w-full min-w-0 space-y-6 pb-12 animate-in fade-in slide-in-from-bottom-3 duration-500 ease-out">
        <SettingsPageHeader
          section="Developer access"
          title="Developer Tokens"
          description="Create personal access tokens for the CLI and SDKs, and pre-verify domains for WebView MiniApps."
        />
        <SettingsSectionNav />

        {/* Secondary section tabs */}
        <div
          role="tablist"
          aria-label="Developer access sections"
          className="flex items-center gap-6 border-b border-slate-200 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tokens'}
            onClick={() => setActiveTab('tokens')}
            className={`inline-flex items-center gap-2 pb-2.5 -mb-px border-b-2 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'tokens'
                ? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Personal Access Tokens
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'domain'}
            onClick={() => setActiveTab('domain')}
            className={`inline-flex items-center gap-2 pb-2.5 -mb-px border-b-2 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'domain'
                ? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Domain Verification
          </button>
        </div>

        {/* Tabbed Content View */}
        {activeTab === 'tokens' ? (
          <AccessTokensCard />
        ) : (
          <DomainTokenGeneratorCard />
        )}
      </div>
    </ProtectedRoute>
  );
}
