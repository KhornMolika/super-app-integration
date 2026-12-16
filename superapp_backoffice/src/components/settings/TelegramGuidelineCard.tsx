'use client';

import React from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';

interface TelegramGuidelineCardProps {
  role: string;
  telegramStatus: any;
  activeGuideTab: 'botfather' | 'group' | 'personal';
  setActiveGuideTab: (tab: 'botfather' | 'group' | 'personal') => void;
}

const TABS: Array<{
  id: 'group' | 'personal' | 'botfather';
  label: string;
  adminOnly?: boolean;
}> = [
  { id: 'personal', label: 'My alerts' },
  { id: 'group', label: 'Team channel' },
  { id: 'botfather', label: 'Bot settings', adminOnly: true },
];

function Step({
  number,
  children,
}: {
  number: number;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
        {number}
      </span>
      <span className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {children}
      </span>
    </li>
  );
}

export function TelegramGuidelineCard({
  role,
  telegramStatus,
  activeGuideTab,
  setActiveGuideTab,
}: TelegramGuidelineCardProps) {
  const isSuperAdminOrAdmin = role === 'SUPER_ADMIN' || role === 'ORG_ADMIN';
  const botUsername =
    telegramStatus?.botUsername || 'superapp_notification_bot';
  const destinationTab = activeGuideTab === 'personal' ? 'personal' : 'team';
  const destinationLabel =
    destinationTab === 'team' ? 'Team channel' : 'My alerts';
  const tabs = TABS.filter(
    (tab) => !tab.adminOnly || isSuperAdminOrAdmin,
  );

  return (
    <Card className="p-6 sm:p-7 rounded-2xl">
      <div className="pb-5 border-b border-slate-100 dark:border-slate-800">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          How to connect Telegram
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Select <strong>Settings</strong> in the main menu, open the{' '}
          <strong>Telegram &amp; Alerts</strong> tab, then follow the steps below.
        </p>
      </div>

      <div className="flex flex-wrap gap-1 p-1 mt-5 rounded-xl bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/80 w-fit max-w-full">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveGuideTab(tab.id)}
            className={`px-3.5 h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeGuideTab === tab.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-5 space-y-5">
        {activeGuideTab === 'group' && (
          <>
            <div>
              <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Connect a team channel
              </h4>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Use a Telegram group or channel for alerts shared with your team.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Automatic detection
                  </h5>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    Recommended
                  </span>
                </div>
                <ol className="mt-4 space-y-3">
                  <Step number={1}>
                    Open <strong>Settings → Telegram &amp; Alerts → Team channel</strong>{' '}
                    and select <strong>Add bot to group</strong> to add{' '}
                    <strong>@{botUsername}</strong>.
                  </Step>
                  <Step number={2}>
                    In the Telegram group, send{' '}
                    <code className="font-mono text-xs">/start</code> or mention
                    the bot.
                  </Step>
                  <Step number={3}>
                    Return to <strong>Team channel</strong> and select{' '}
                    <strong>Auto-detect</strong>.
                  </Step>
                  <Step number={4}>
                    In <strong>Connected groups</strong>, select{' '}
                    <strong>Set as default</strong> on the group, then select{' '}
                    <strong>Save team channel</strong>.
                  </Step>
                </ol>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50">
                <h5 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Find the ID yourself
                </h5>
                <ol className="mt-4 space-y-3">
                  <Step number={1}>
                    Open your group in <strong>web.telegram.org</strong>.
                  </Step>
                  <Step number={2}>
                    Look at the address bar for a number starting with{' '}
                    <code className="font-mono text-xs">-100</code>.
                  </Step>
                  <Step number={3}>
                    Open <strong>Settings → Telegram &amp; Alerts → Team channel</strong>{' '}
                    and paste the ID into <strong>Team channel ID</strong>.
                  </Step>
                  <Step number={4}>
                    Select <strong>Save team channel</strong>.
                  </Step>
                </ol>
              </div>
            </div>
          </>
        )}

        {activeGuideTab === 'personal' && (
          <>
            <div>
              <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Connect private alerts
              </h4>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Use this for messages only you receive.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Connect with Telegram
                  </h5>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    Recommended
                  </span>
                </div>
                <ol className="mt-4 space-y-3">
                  <Step number={1}>
                    Select <strong>Settings</strong> in the main menu, open{' '}
                    <strong>Telegram &amp; Alerts</strong>, and choose{' '}
                    <strong>My alerts</strong>.
                  </Step>
                  <Step number={2}>
                    Select <strong>Connect with Telegram</strong>.
                  </Step>
                  <Step number={3}>
                    Press <strong>Start</strong> in the Telegram chat with the bot.
                  </Step>
                  <Step number={4}>
                    Return here and select <strong>Check connection</strong>.
                  </Step>
                </ol>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50">
                <h5 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Enter your chat ID manually
                </h5>
                <ol className="mt-4 space-y-3">
                  <Step number={1}>
                    Open <strong>@userinfobot</strong> in Telegram and press{' '}
                    <strong>Start</strong>.
                  </Step>
                  <Step number={2}>
                    Copy the numeric ID it replies with.
                  </Step>
                  <Step number={3}>
                    Open <strong>Settings → Telegram &amp; Alerts → My alerts</strong>,
                    select <strong>Use a chat ID instead</strong>, and paste the ID.
                  </Step>
                  <Step number={4}>
                    Select <strong>Save chat ID</strong>.
                  </Step>
                </ol>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Telegram opened but the card still says Not connected? Press Start
              in the bot chat, then select Check connection. If no tab opened,
              allow popups for this site or use Use a chat ID instead.
            </p>
          </>
        )}

        {activeGuideTab === 'botfather' && isSuperAdminOrAdmin && (
          <>
            <div>
              <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Allow the bot in Telegram groups
              </h4>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Only needed if Telegram says the bot cannot be added to groups.
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50">
              <ol className="space-y-3">
                <Step number={1}>
                  Open <strong>@BotFather</strong> in Telegram.
                </Step>
                <Step number={2}>
                  Send <code className="font-mono text-xs">/mybots</code> and choose
                  your notification bot.
                </Step>
                <Step number={3}>
                  Open <strong>Bot Settings</strong> and select{' '}
                  <strong>Allow Groups</strong>.
                </Step>
                <Step number={4}>
                  Select <strong>Turn groups on</strong>.
                </Step>
                <Step number={5}>
                  Optional: open <strong>Group Privacy</strong> and turn it off so
                  the bot can read commands in groups.
                </Step>
              </ol>
            </div>
          </>
        )}

        <div className="pt-1">
          <Link
            href={`/settings/telegram?tab=${destinationTab}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 dark:text-brand-300 hover:underline"
          >
            <span>
              Go to Telegram &amp; Alerts ({destinationLabel})
            </span>
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>
    </Card>
  );
}
