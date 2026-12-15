'use client';

import React from 'react';
import { Code2, History, Info, KeyRound, Scale, ShieldCheck } from 'lucide-react';
import type { MiniAppTabType } from '@/lib/miniapp-detail-tabs';
import { MINIAPP_TAB_LABELS } from '@/lib/miniapp-detail-tabs';

export type { MiniAppTabType } from '@/lib/miniapp-detail-tabs';

export interface MiniAppDetailTabsProps {
  activeTab: MiniAppTabType;
  onSelectTab: (tab: MiniAppTabType) => void;
  showVersions?: boolean;
}

const TAB_ICONS: Record<MiniAppTabType, React.ComponentType<{ className?: string }>> = {
  basic: Info,
  integration: Code2,
  capabilities: KeyRound,
  security: ShieldCheck,
  terms: Scale,
  versions: History,
};

const TAB_ORDER: MiniAppTabType[] = [
  'basic',
  'integration',
  'capabilities',
  'security',
  'terms',
  'versions',
];

export default function MiniAppDetailTabs({
  activeTab,
  onSelectTab,
  showVersions = false,
}: MiniAppDetailTabsProps) {
  const tabs = TAB_ORDER.filter((tab) => tab !== 'versions' || showVersions);

  return (
    <nav aria-label="MiniApp sections" className="-mb-px mb-6 overflow-x-auto border-b border-slate-200/80 dark:border-slate-800">
      <div
        role="tablist"
        aria-label="MiniApp sections"
        className={`flex min-w-max items-center gap-1 xl:grid xl:w-full xl:min-w-0 xl:gap-2 ${
          showVersions ? 'xl:grid-cols-6' : 'xl:grid-cols-5'
        }`}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab;
          const Icon = TAB_ICONS[tab];

          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(tab)}
              className={`inline-flex shrink-0 items-center justify-center gap-2 border-b-2 px-3.5 py-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-500/40 xl:shrink 2xl:text-sm ${
                isActive
                  ? 'border-brand-500 font-semibold text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-100'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive
                    ? 'text-brand-600 dark:text-brand-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>{MINIAPP_TAB_LABELS[tab]}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
