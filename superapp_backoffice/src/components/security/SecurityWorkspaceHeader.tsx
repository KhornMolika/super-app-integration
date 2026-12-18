'use client';

import React from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  PlayCircle,
  ShieldCheck,
} from 'lucide-react';
import { AppLogoAvatar } from '@/components/ui/AppLogoAvatar';
import { BackButton } from '@/components/ui/BackButton';

export type SecurityViewTab = 'engines' | 'findings' | 'sbom' | 'runs';

export default function SecurityWorkspaceHeader({
  miniApp,
  backHref,
  activeTab,
  onTabChange,
  checkCount,
  findingCount,
  sbomCount,
  actions,
  versionLabel,
}: {
  miniApp: any;
  backHref: string;
  activeTab: SecurityViewTab;
  onTabChange: (tab: SecurityViewTab) => void;
  checkCount: number;
  findingCount: number;
  sbomCount: number;
  actions: React.ReactNode;
  versionLabel?: string;
}) {
  const tabs: Array<{
    id: SecurityViewTab;
    label: string;
    count?: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'engines',
      label: 'Checks',
      count: checkCount,
      icon: <ShieldCheck className="h-3.5 w-3.5" />,
    },
    {
      id: 'findings',
      label: 'Findings',
      count: findingCount,
      icon: <AlertTriangle className="h-3.5 w-3.5" />,
    },
    ...(sbomCount > 0
      ? [
          {
            id: 'sbom' as const,
            label: 'SBOM',
            count: sbomCount,
            icon: <ClipboardCheck className="h-3.5 w-3.5" />,
          },
        ]
      : []),
    {
      id: 'runs',
      label: 'Scan history',
      icon: <PlayCircle className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <BackButton
            href={backHref}
            ariaLabel="Back to MiniApp"
            className="mt-0.5"
          />
          <AppLogoAvatar
            logo={miniApp?.logo || miniApp?.iconUrl}
            name={miniApp?.name || miniApp?.appId}
            size="md"
            className="shrink-0"
          />
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
              {miniApp?.name || miniApp?.appId || 'MiniApp'}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {miniApp?.appId && <span className="font-mono">{miniApp.appId}</span>}
              {(versionLabel || miniApp?.currentReleaseVersion) && (
                <span className="font-mono">
                  v{String(versionLabel || miniApp.currentReleaseVersion).replace(/^v/, '')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">{actions}</div>
      </div>

      <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
        <div className="flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none" role="tablist" aria-label="Security sections">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      tab.id === 'findings' && tab.count > 0
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : active
                          ? 'bg-white text-brand-700 dark:bg-slate-900 dark:text-brand-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
