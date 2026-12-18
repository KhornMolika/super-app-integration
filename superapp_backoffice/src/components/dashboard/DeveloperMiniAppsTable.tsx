"use client";

import React from 'react';
import Link from 'next/link';
import { DeveloperMiniAppsTableProps } from './types';
import {
  AppStatusBadge,
  RunActivityBadge,
  VersionStageBadge,
  releaseVersionOf,
  versionStageOf,
} from '@/components/miniapp-detail/MiniAppStatusBadges';
import { miniAppPath } from '@/lib/miniapp-routes';
import { useAuth } from '@/lib/auth';

export default function DeveloperMiniAppsTable({ miniAppsList }: DeveloperMiniAppsTableProps) {
  const { hasRole } = useAuth();
  const isPlatformAdmin = hasRole('SUPER_ADMIN') || hasRole('PLATFORM_ADMIN');
  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-700/60">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            My MiniApps Lifecycle
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Status of your submitted packages, automated security scans, and build revisions.
          </p>
        </div>
        <Link
          href="/miniapps"
          className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 inline-flex items-center gap-1.5"
        >
          <span>View All MiniApps</span>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>

      {miniAppsList.length === 0 ? (
        <div className="text-center py-12">
          <div className="w-16 h-16 rounded-2xl bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400 flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
          </div>
          <h4 className="text-base font-bold text-slate-800 dark:text-slate-200">No MiniApps Registered Yet</h4>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Get started by registering your Flutter or Web MiniApp into the SuperApp ecosystem.
          </p>
          <Link
            href="/miniapps/register"
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold rounded-xl shadow-sm"
          >
            Register MiniApp
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 uppercase font-semibold text-xs tracking-wider">
                <th className="py-3 px-4">MiniApp</th>
                <th className="py-3 px-4">App ID</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Version</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {miniAppsList.slice(0, 5).map((app) => (
                <tr key={app.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/30">
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-slate-800 dark:text-slate-200 text-sm">
                      {app.name}
                    </div>
                    <div className="text-xs text-slate-400 line-clamp-1">{app.description || 'No description'}</div>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                    {app.appId || app.id}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {(app.integrationMethod || app.type || 'FLUTTER_PACKAGE').replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {releaseVersionOf(app) || app.version || '-'}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <AppStatusBadge app={app} />
                      {versionStageOf(app) && versionStageOf(app) !== 'DRAFT' && (
                        <VersionStageBadge app={app} />
                      )}
                      <RunActivityBadge app={app} includeBuild={isPlatformAdmin} />
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <Link
                      href={miniAppPath(app)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors inline-block"
                    >
                      Manage
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
