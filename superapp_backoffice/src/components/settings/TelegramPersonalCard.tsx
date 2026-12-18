'use client';

import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button, Input, Label } from '@/components/ui/inputs';

function maskChatId(id?: string): string {
  if (!id) return '—';
  if (id.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(8, id.length - 4))}${id.slice(-4)}`;
}

interface TelegramPersonalCardProps {
  telegramStatus: any;
  fetchingTelegram: boolean;
  connectingTelegram: boolean;
  checkingSync: boolean;
  sendingTest: boolean;
  loading: boolean;
  disconnectingTelegram: boolean;
  updatingConnection: boolean;
  editingConnection: boolean;
  editChatId: string;
  editUsername: string;
  showManualTelegram: boolean;
  manualChatId: string;
  manualUsername: string;
  copiedChatId: boolean;
  onRefreshStatus: () => Promise<void>;
  onOneClickConnect: () => Promise<void>;
  onCheckSync: () => Promise<void>;
  onManualConnect: (e: React.FormEvent) => Promise<void>;
  onStartEditConnection: () => void;
  onCancelEditConnection: () => void;
  onUpdateConnection: (e: React.FormEvent) => Promise<void>;
  onSendTestMessage: () => Promise<void>;
  onDisconnectTelegram: () => Promise<void>;
  setEditingConnection: (editing: boolean) => void;
  setEditChatId: (id: string) => void;
  setEditUsername: (name: string) => void;
  setShowManualTelegram: (show: boolean) => void;
  setManualChatId: (id: string) => void;
  setManualUsername: (name: string) => void;
  onCopyChatId: (text: string) => void;
}

const CONNECT_STEPS = [
  {
    title: 'Select Connect with Telegram',
    description: 'Telegram opens in a new tab with our notification bot.',
  },
  {
    title: 'Press Start in Telegram',
    description: 'This links your private chat to your account.',
  },
  {
    title: 'Return and select Check connection',
    description: 'Once connected, this page will show Alerts are on.',
  },
];

export function TelegramPersonalCard({
  telegramStatus,
  fetchingTelegram,
  connectingTelegram,
  checkingSync,
  sendingTest,
  loading,
  disconnectingTelegram,
  updatingConnection,
  editingConnection,
  editChatId,
  editUsername,
  showManualTelegram,
  manualChatId,
  manualUsername,
  copiedChatId,
  onRefreshStatus,
  onOneClickConnect,
  onCheckSync,
  onManualConnect,
  onStartEditConnection,
  onCancelEditConnection,
  onUpdateConnection,
  onSendTestMessage,
  onDisconnectTelegram,
  setEditingConnection,
  setEditChatId,
  setEditUsername,
  setShowManualTelegram,
  setManualChatId,
  setManualUsername,
  onCopyChatId,
}: TelegramPersonalCardProps) {
  const [revealChatId, setRevealChatId] = useState(false);
  const isConnected = Boolean(telegramStatus?.user?.isConnected);
  const isCheckingInitialStatus = fetchingTelegram && !telegramStatus;

  return (
    <Card className="p-6 sm:p-7 rounded-2xl">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800/80">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-sky-500/10 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 border border-sky-500/20">
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
            </svg>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Private alerts
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  isCheckingInitialStatus
                    ? 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700'
                    : isConnected
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700'
                }`}
              >
                <span
                  className={`inline-block w-1.5 h-1.5 rounded-full ${
                    isCheckingInitialStatus
                      ? 'bg-slate-400 animate-pulse'
                      : isConnected
                        ? 'bg-emerald-500'
                        : 'bg-slate-400'
                  }`}
                />
                <span>
                  {isCheckingInitialStatus
                    ? 'Checking...'
                    : isConnected
                      ? 'Connected'
                      : 'Not connected'}
                </span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Receive a private Telegram message when your MiniApp has a new
              build, review update, or security result. Only you receive these
              alerts.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={onRefreshStatus}
          disabled={fetchingTelegram}
          className="text-xs h-8 px-3 shrink-0 flex items-center gap-1.5 rounded-lg self-start"
        >
          <svg
            className={`w-3.5 h-3.5 text-slate-500 ${fetchingTelegram ? 'animate-spin' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
          <span>{fetchingTelegram ? 'Refreshing...' : 'Refresh status'}</span>
        </Button>
      </div>

      {isCheckingInitialStatus ? (
        <div
          className="mt-5 p-8 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700/80 flex flex-col items-center justify-center text-center gap-2"
          role="status"
          aria-live="polite"
        >
          <div className="w-5 h-5 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
          <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Checking your Telegram connection...
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            This only takes a moment.
          </p>
        </div>
      ) : isConnected ? (
        <div className="mt-5 space-y-5">
          <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                Alerts are on
              </div>
              <p className="text-xs text-emerald-700 dark:text-emerald-300/80 mt-0.5">
                {telegramStatus?.user?.telegramUsername
                  ? `Messages are sent to @${telegramStatus.user.telegramUsername}.`
                  : 'Messages are sent to your connected private chat.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Connected
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              onClick={onSendTestMessage}
              disabled={sendingTest || disconnectingTelegram}
              className="text-xs bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center gap-2 rounded-lg px-4 h-9"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
              <span>{sendingTest ? 'Sending test...' : 'Send test alert'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={onStartEditConnection}
              disabled={editingConnection || disconnectingTelegram}
              className="text-xs rounded-lg px-3 h-9 flex items-center gap-1.5"
            >
              <span>{editingConnection ? 'Editing...' : 'Edit connection'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={onDisconnectTelegram}
              disabled={disconnectingTelegram}
              className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 border-rose-200 dark:border-rose-900 rounded-lg px-3 h-9"
            >
              {disconnectingTelegram ? 'Disconnecting...' : 'Disconnect'}
            </Button>
          </div>

          {editingConnection && (
            <form
              onSubmit={onUpdateConnection}
              className="p-4 bg-slate-50 dark:bg-slate-950/70 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-4 text-xs"
            >
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
                  Edit private connection
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Use the numeric ID of the private chat where you want to receive alerts.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs font-semibold">Chat ID *</Label>
                  <Input
                    type="text"
                    value={editChatId}
                    onChange={(e) => setEditChatId(e.target.value)}
                    placeholder="e.g. 123456789"
                    className="font-mono text-xs mt-1"
                    required
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold">Username (optional)</Label>
                  <Input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    placeholder="e.g. username"
                    className="text-xs mt-1"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  disabled={updatingConnection || !editChatId.trim()}
                  className="text-xs rounded-lg px-3 h-8"
                >
                  {updatingConnection ? 'Saving...' : 'Save connection'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onCancelEditConnection}
                  disabled={updatingConnection}
                  className="text-xs rounded-lg px-3 h-8"
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          <details className="group rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-900/40">
            <summary className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none flex items-center justify-between">
              <span>Connection details</span>
              <span className="text-slate-400 font-normal group-open:hidden">Show</span>
              <span className="text-slate-400 font-normal hidden group-open:inline">Hide</span>
            </summary>
            <div className="px-4 pb-4 pt-1 border-t border-slate-200/80 dark:border-slate-700/80">
              <div className="text-xs text-slate-500 dark:text-slate-400">Chat ID</div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 text-xs">
                  {revealChatId
                    ? telegramStatus?.user?.telegramChatId
                    : maskChatId(telegramStatus?.user?.telegramChatId)}
                </span>
                {telegramStatus?.user?.telegramChatId && (
                  <>
                    <button
                      type="button"
                      onClick={() => setRevealChatId((prev) => !prev)}
                      className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[11px] font-medium cursor-pointer"
                    >
                      {revealChatId ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onCopyChatId(telegramStatus?.user?.telegramChatId || '')}
                      className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[11px] font-medium cursor-pointer"
                    >
                      {copiedChatId ? 'Copied' : 'Copy'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </details>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Disconnecting private alerts does not remove your team channel.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          <div>
            <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Connect your Telegram account
            </h4>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              You are not receiving private alerts yet. Follow these three steps.
            </p>
          </div>

          <ol className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {CONNECT_STEPS.map((step, index) => (
              <li
                key={step.title}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/80"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-xs font-semibold">
                    {index + 1}
                  </span>
                  <h5 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {step.title}
                  </h5>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                onClick={onOneClickConnect}
                disabled={connectingTelegram}
                className="text-xs bg-[#229ED9] hover:bg-[#1E8BC0] text-white font-semibold rounded-lg px-4 h-9 flex items-center gap-2 disabled:opacity-60"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
                </svg>
                <span>{connectingTelegram ? 'Opening Telegram...' : 'Connect with Telegram'}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={onCheckSync}
                disabled={checkingSync}
                className="text-xs rounded-lg px-3 h-9 flex items-center gap-1.5"
              >
                <svg
                  className={`w-3.5 h-3.5 text-slate-500 ${checkingSync ? 'animate-spin' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                <span>{checkingSync ? 'Checking...' : 'Check connection'}</span>
              </Button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Already pressed Start in Telegram? Select <strong>Check connection</strong>.
            </p>
          </div>

          <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowManualTelegram(!showManualTelegram)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              <span>{showManualTelegram ? 'Hide manual setup' : 'Use a chat ID instead'}</span>
              <svg
                className={`w-3.5 h-3.5 transition-transform ${showManualTelegram ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {showManualTelegram && (
              <form
                onSubmit={onManualConnect}
                className="mt-3 p-4 bg-slate-50 dark:bg-slate-950/70 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-4 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
                    Connect with a chat ID
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    Open <strong>@userinfobot</strong> in Telegram and press Start.
                    It replies with your numeric ID. Enter that number below.
                    Group IDs start with - and belong in Team channel.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs font-semibold">Chat ID *</Label>
                    <Input
                      type="text"
                      value={manualChatId}
                      onChange={(e) => setManualChatId(e.target.value)}
                      placeholder="e.g. 123456789"
                      className="font-mono text-xs mt-1"
                      required
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Username (optional)</Label>
                    <Input
                      type="text"
                      value={manualUsername}
                      onChange={(e) => setManualUsername(e.target.value)}
                      placeholder="e.g. username"
                      className="text-xs mt-1"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    disabled={loading || !manualChatId.trim()}
                    className="text-xs rounded-lg px-3 h-8"
                  >
                    {loading ? 'Saving...' : 'Save chat ID'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditingConnection(false);
                      setShowManualTelegram(false);
                    }}
                    className="text-xs rounded-lg px-3 h-8"
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
