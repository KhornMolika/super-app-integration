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
    <nav
      aria-label="MiniApp sections"
      className="mb-6 w-full max-w-full overflow-x-auto scrollbar-none"
    >
      <div
        role="tablist"
        aria-label="MiniApp sections"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        className="grid w-full min-w-[640px] items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/70 p-1 sm:min-w-0 dark:border-slate-800 dark:bg-slate-900/60"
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
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${
                isActive
                  ? 'bg-white font-semibold text-slate-900 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-white dark:ring-slate-700'
                  : 'text-slate-500 hover:bg-white/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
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
