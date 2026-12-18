'use client';

import React from 'react';
import { Card } from '@/components/ui/card';
import { ShieldCheckIcon, PackageIcon, ClipboardCheckIcon } from '@/components/ui/Icons';

const EVENTS = [
  {
    title: 'Security checks',
    description:
      'The result when a security scan passes or fails, including the issue and what to fix.',
    icon: <ShieldCheckIcon className="w-4 h-4" />,
    tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50',
  },
  {
    title: 'Test builds',
    description:
      'When a test build is ready, with a download link and a link to open the sandbox.',
    icon: <PackageIcon className="w-4 h-4" />,
    tone: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50',
  },
  {
    title: 'Review decisions',
    description:
      'When a reviewer approves a MiniApp or asks for changes.',
    icon: <ClipboardCheckIcon className="w-4 h-4" />,
    tone: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50',
  },
];

export function NotificationEventsCard() {
  return (
    <Card className="p-6 sm:p-7 rounded-2xl">
      <div className="pb-5 border-b border-slate-100 dark:border-slate-800">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          What you will be notified about
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          SuperApp sends these alerts to your connected Telegram chats.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
        {EVENTS.map((event) => (
          <div
            key={event.title}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40"
          >
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${event.tone}`}>
              {event.icon}
            </div>
            <h4 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {event.title}
            </h4>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {event.description}
            </p>
          </div>
        ))}
      </div>
    </Card>
  );
}
