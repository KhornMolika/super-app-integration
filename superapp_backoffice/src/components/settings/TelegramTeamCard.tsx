'use client';

import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button, Input, Label } from '@/components/ui/inputs';
import { toast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import { AssignMiniAppModal } from './AssignMiniAppModal';
import { StarIcon } from '@/components/ui/Icons';

export interface TelegramGroupAssociation {
  type: 'PROFILE' | 'MINIAPP' | 'SUPER_APP' | 'BOT_SCAN';
  id?: string;
  name?: string;
  appId?: string;
  status?: string;
  category?: string;
  logo?: string;
  label?: string;
}

export interface TelegramGroupItem {
  id: string;
  title: string;
  type: string;
  isLive: boolean;
  error?: string;
  associatedWith: TelegramGroupAssociation[];
  isDefaultProfileChat?: boolean;
}

interface TelegramTeamCardProps {
  role: string;
  telegramStatus: any;
  fetchingTelegram: boolean;
  teamChatIdInput: string;
  detectingGroups: boolean;
  detectedGroups: TelegramGroupItem[];
  savingTeamChat: boolean;
  disconnectingTeamChat: boolean;
  addingBotToGroup: boolean;
  sendingTeamTest: boolean;
  copiedTeamChatId: boolean;
  setTeamChatIdInput: (val: string) => void;
  onSaveTeamChat: (e: React.FormEvent) => Promise<boolean>;
  onDisconnectTeamChannel: () => Promise<void>;
  onAddBotToGroup: () => Promise<void>;
  onDetectGroups: () => Promise<void>;
  onSendTeamTestMessage: (customChatId?: string, appLabel?: string) => Promise<void>;
  onCopyTeamChatId: (text: string) => void;
  onReassignGroup?: (oldChatId: string, newChatId: string | null) => Promise<void>;
  onAssignAppGroup?: (miniAppId: string, newChatId: string | null) => Promise<void>;
  onCleanupInactive?: () => Promise<void>;
}

export function TelegramTeamCard({
  role,
  telegramStatus,
  fetchingTelegram,
  teamChatIdInput,
  detectingGroups,
  detectedGroups,
  savingTeamChat,
  disconnectingTeamChat,
  addingBotToGroup,
  sendingTeamTest,
  copiedTeamChatId,
  setTeamChatIdInput,
  onSaveTeamChat,
  onDisconnectTeamChannel,
  onAddBotToGroup,
  onDetectGroups,
  onSendTeamTestMessage,
  onCopyTeamChatId,
  onReassignGroup,
  onAssignAppGroup,
  onCleanupInactive,
}: TelegramTeamCardProps) {
  const savedTeamChatId = String(
    telegramStatus?.user?.teamTelegramChatId || '',
  ).trim();
  const hasTeamChat = Boolean(savedTeamChatId);
  const defaultGroup = detectedGroups.find(
    (g) => g.id === savedTeamChatId || g.isDefaultProfileChat,
  );
  const isCheckingInitialStatus = fetchingTelegram && !telegramStatus;
  const defaultUnavailable = Boolean(
    hasTeamChat && defaultGroup && !defaultGroup.isLive,
  );
  const isTeamConnected = hasTeamChat && !defaultUnavailable;
  const [revealTeamChatId, setRevealTeamChatId] = useState(false);
  const [editingChannel, setEditingChannel] = useState(false);
  const [testingGroupId, setTestingGroupId] = useState<string | null>(null);
  const [cleaningUp, setCleaningUp] = useState(false);
  const [migratingGroupId, setMigratingGroupId] = useState<string | null>(null);
  const [selectedMiniAppForModal, setSelectedMiniAppForModal] = useState<{
    id: string;
    name?: string;
    appId?: string;
    currentChatId?: string;
  } | null>(null);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [groupQueries, setGroupQueries] = useState<Record<string, string>>({});

  const toggleExpandGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleTestSpecificGroup = async (groupId: string, label: string) => {
    setTestingGroupId(groupId);
    try {
      await onSendTeamTestMessage(groupId, label);
    } finally {
      setTestingGroupId(null);
    }
  };

  const confirm = useConfirm();

  const handleBatchCleanup = async () => {
    if (!onCleanupInactive) return;
    const isConfirmed = await confirm({
      title: 'Clean up unavailable groups',
      message:
        'MiniApps linked to unavailable groups will move to your active default team channel when possible. Otherwise they will be unlinked. Continue?',
      confirmText: 'Clean up',
      confirmVariant: 'danger',
    });
    if (!isConfirmed) return;
    setCleaningUp(true);
    try {
      await onCleanupInactive();
    } finally {
      setCleaningUp(false);
    }
  };

  const handleMigrateGroupToDefault = async (oldChatId: string) => {
    if (!onReassignGroup) return;
    const defaultChat = telegramStatus?.user?.teamTelegramChatId || detectedGroups.find((g) => g.isLive && g.isDefaultProfileChat)?.id;
    if (!defaultChat) {
      toast.warning('No active team channel found. Select an active group or enter a new team channel ID.', 'No Active Channel');
      return;
    }
    setMigratingGroupId(oldChatId);
    try {
      await onReassignGroup(oldChatId, defaultChat);
    } finally {
      setMigratingGroupId(null);
    }
  };

  const handleUnlinkAllFromGroup = async (oldChatId: string) => {
    if (!onReassignGroup) return;
    const isConfirmed = await confirm({
      title: 'Unlink MiniApps',
      message: `Unlink all MiniApps from group "${oldChatId}"? The bot will leave the Telegram group when no other MiniApps or team channel still use it.`,
      confirmText: 'Unlink',
      confirmVariant: 'danger',
    });
    if (!isConfirmed) return;
    setMigratingGroupId(oldChatId);
    try {
      await onReassignGroup(oldChatId, null);
    } finally {
      setMigratingGroupId(null);
    }
  };

  const handleAssignMiniApp = async (miniAppId: string, newChatId: string | null) => {
    if (onAssignAppGroup) {
      await onAssignAppGroup(miniAppId, newChatId);
    }
  };

  const inactiveGroups = detectedGroups.filter((g) => !g.isLive);
  const inactiveWithApps = inactiveGroups.filter((g) =>
    g.associatedWith?.some((a) => a.type === 'MINIAPP'),
  );
  const liveDefaultGroup = detectedGroups.find(
    (g) => g.isLive && (g.isDefaultProfileChat || g.id === telegramStatus?.user?.teamTelegramChatId),
  );
  const showChannelForm =
    editingChannel || (!isTeamConnected && !defaultUnavailable);

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await onSaveTeamChat(e);
    if (saved) setEditingChannel(false);
  };

  return (
    <Card className="p-6 sm:p-7 space-y-7 rounded-2xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-sky-500/10 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center border border-sky-500/20 shrink-0">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
              />
            </svg>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Team channel alerts
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  isCheckingInitialStatus
                    ? 'bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    : defaultUnavailable
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border-rose-200/80 dark:border-rose-900'
                      : isTeamConnected
                        ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border-sky-200/80 dark:border-sky-800'
                        : 'bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isCheckingInitialStatus
                      ? 'bg-slate-400 animate-pulse'
                      : defaultUnavailable
                        ? 'bg-rose-500'
                        : isTeamConnected
                          ? 'bg-sky-500'
                          : 'bg-slate-400'
                  }`}
                />
                <span>
                  {isCheckingInitialStatus
                    ? 'Checking...'
                    : defaultUnavailable
                      ? 'Channel unavailable'
                      : isTeamConnected
                        ? 'Connected'
                        : 'Not connected'}
                </span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Send shared alerts to a Telegram group or channel for your
              MiniApps. Only groups from your account and your MiniApps are
              shown. Private alerts are separate.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={onDetectGroups}
          disabled={detectingGroups}
          className="text-xs font-semibold h-9 px-3.5 shrink-0 flex items-center gap-2 rounded-xl border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <svg
            className={`w-3.5 h-3.5 text-sky-600 ${detectingGroups ? 'animate-spin' : ''}`}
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
          <span>{detectingGroups ? 'Searching...' : 'Auto-detect'}</span>
        </Button>
      </div>

      {isCheckingInitialStatus ? (
        <div
          className="p-8 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700/80 flex flex-col items-center justify-center text-center gap-2"
          role="status"
          aria-live="polite"
        >
          <div className="w-5 h-5 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
          <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Checking your team channel...
          </div>
        </div>
      ) : defaultUnavailable ? (
        <div className="p-4 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-rose-900 dark:text-rose-200">
              Saved team channel is unavailable
            </div>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-1 leading-relaxed">
              It was deleted on Telegram or the bot was removed. Choose another
              channel or disconnect it. Private alerts are not affected.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingChannel(true)}
              className="text-xs h-9 px-3 rounded-lg bg-white dark:bg-slate-900"
            >
              Choose another channel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onDisconnectTeamChannel}
              disabled={disconnectingTeamChat}
              className="text-xs h-9 px-3 rounded-lg text-rose-600 border-rose-200 dark:border-rose-900"
            >
              {disconnectingTeamChat ? 'Disconnecting...' : 'Disconnect'}
            </Button>
          </div>
        </div>
      ) : isTeamConnected ? (
        <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Connected to {defaultGroup?.title || savedTeamChatId}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Shared alerts for your MiniApps are sent to this team channel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              onClick={() => onSendTeamTestMessage()}
              disabled={sendingTeamTest}
              className="text-xs h-9 px-3 rounded-lg"
            >
              {sendingTeamTest ? 'Sending...' : 'Send test alert'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setTeamChatIdInput(savedTeamChatId);
                setEditingChannel(true);
              }}
              className="text-xs h-9 px-3 rounded-lg"
            >
              Change channel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onDisconnectTeamChannel}
              disabled={disconnectingTeamChat}
              className="text-xs h-9 px-3 rounded-lg text-rose-600 border-rose-200 dark:border-rose-900"
            >
              {disconnectingTeamChat ? 'Disconnecting...' : 'Disconnect'}
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Connect a team channel
          </h4>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Select <strong>Add bot to group</strong>, send a message in that
            group, then select <strong>Auto-detect</strong>. Or enter the team
            channel ID directly below.
          </p>
        </div>
      )}

      {inactiveWithApps.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              {inactiveWithApps.length} unavailable group
              {inactiveWithApps.length === 1 ? '' : 's'} still linked to MiniApps
            </div>
            <p className="text-xs text-amber-800/80 dark:text-amber-300/80 mt-0.5">
              Move or unlink the MiniApps below, or clean them up automatically.
            </p>
          </div>
          {onCleanupInactive && (
            <Button
              type="button"
              variant="outline"
              onClick={handleBatchCleanup}
              disabled={cleaningUp}
              className="text-xs h-9 px-3 rounded-lg bg-white dark:bg-slate-900 shrink-0"
            >
              {cleaningUp ? 'Cleaning up...' : 'Clean up'}
            </Button>
          )}
        </div>
      )}

      {showChannelForm && !isCheckingInitialStatus && (
        <form
          onSubmit={handleSaveChannel}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-900/40 space-y-3"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
                <StarIcon className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>Team channel ID</span>
              </Label>
              <button
                type="button"
                onClick={onAddBotToGroup}
                disabled={addingBotToGroup}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 dark:text-brand-300 hover:underline disabled:opacity-50 cursor-pointer"
              >
                <span>{addingBotToGroup ? 'Opening Telegram...' : 'Add bot to group'}</span>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 mt-2">
              <div className="relative flex-1">
                <Input
                  type={revealTeamChatId ? 'text' : 'password'}
                  value={teamChatIdInput}
                  onChange={(e) => setTeamChatIdInput(e.target.value)}
                  placeholder="e.g. -1002345678901"
                  className="font-mono text-xs sm:text-sm w-full pr-14 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setRevealTeamChatId((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {revealTeamChatId ? 'Hide' : 'Show'}
                </button>
              </div>
              <Button
                type="submit"
                disabled={savingTeamChat || disconnectingTeamChat}
                className="text-xs font-semibold h-9 px-4 rounded-lg shrink-0"
              >
                {savingTeamChat ? 'Saving...' : 'Save team channel'}
              </Button>
              {editingChannel && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingChannel(false);
                    setTeamChatIdInput(savedTeamChatId);
                  }}
                  disabled={savingTeamChat}
                  className="text-xs h-9 px-3 rounded-lg shrink-0"
                >
                  Cancel
                </Button>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Use the ID of a Telegram group or channel. It starts with{' '}
              <code className="font-mono">-100...</code>. Private chat IDs belong
              in My alerts.
            </p>
            {/^\d+$/.test(teamChatIdInput.trim()) && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-1.5">
                This is a private chat ID. Team channel IDs start with{' '}
                <code className="font-mono">-100...</code>.
              </p>
            )}
          </div>
        </form>
      )}

      {/* Groups linked to this user */}
      <div className="space-y-3 pt-1">
        <div>
          <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span>Your Telegram groups</span>
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {detectedGroups.length}
            </span>
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Only groups linked to your saved team channel or your own MiniApps.
          </p>
        </div>

        {detectedGroups.length > 0 ? (
          <div className="grid grid-cols-1 gap-3">
            {detectedGroups.map((group) => {
              const isDefault =
                group.isDefaultProfileChat ||
                teamChatIdInput === group.id ||
                telegramStatus?.user?.teamTelegramChatId === group.id;
              const isTestingThis = testingGroupId === group.id;
              const isMigratingThis = migratingGroupId === group.id;
              const miniAppAssocs = group.associatedWith?.filter((a) => a.type === 'MINIAPP') || [];
              const profileAssoc = group.associatedWith?.find((a) => a.type === 'PROFILE');
              const superAppAssoc = group.associatedWith?.find((a) => a.type === 'SUPER_APP');
              const isExpanded = expandedGroups[group.id] || false;
              const query = (groupQueries[group.id] || '').trim().toLowerCase();
              const filteredMiniApps = query
                ? miniAppAssocs.filter(
                    (a) =>
                      (a.name || '').toLowerCase().includes(query) ||
                      (a.appId || '').toLowerCase().includes(query) ||
                      (a.status || '').toLowerCase().includes(query),
                  )
                : miniAppAssocs;
              const defaultLimit = 6;
              const displayedMiniApps =
                isExpanded || query ? filteredMiniApps : filteredMiniApps.slice(0, defaultLimit);
              const hiddenCount = filteredMiniApps.length - defaultLimit;

              return (
                <div
                  key={group.id}
                  className={`p-4 rounded-xl border transition-colors ${
                    !group.isLive
                      ? 'bg-rose-50/40 dark:bg-rose-950/15 border-rose-200 dark:border-rose-900/60'
                      : isDefault
                        ? 'bg-white dark:bg-slate-900/50 border-sky-300 dark:border-sky-800'
                        : 'bg-slate-50/60 dark:bg-slate-950/50 border-slate-200 dark:border-slate-700/80'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {group.isLive && (
                          <span
                            className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                            title="Verified Active"
                          />
                        )}
                        <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                          {group.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => onCopyTeamChatId(group.id)}
                          title="Copy team channel ID"
                          className="inline-flex items-center gap-1.5 font-mono text-xs px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                        >
                          <span>{group.id}</span>
                          <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2" />
                          </svg>
                        </button>
                        {!group.isLive && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200 border border-rose-300 dark:border-rose-800">
                            <svg className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                            <span>Unavailable</span>
                          </span>
                        )}
                        {isDefault && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300">
                            <StarIcon className="w-3 h-3 text-amber-500 fill-amber-500" />
                            <span>Default</span>
                          </span>
                        )}
                        {superAppAssoc && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-accent-50 text-accent-800 dark:bg-accent-950/50 dark:text-accent-300 border border-accent-200 dark:border-accent-800">
                            Operations
                          </span>
                        )}
                      </div>

                      {!group.isLive && (
                        <p className="text-xs text-rose-700 dark:text-rose-300">
                          Deleted on Telegram or the bot was removed. Move or
                          unlink the linked MiniApps below.
                        </p>
                      )}
                    </div>

                    {/* Action Buttons for this Group */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {group.isLive ? (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleTestSpecificGroup(group.id, group.title)}
                            disabled={isTestingThis}
                            className="text-xs h-8 px-3 rounded-xl flex items-center gap-1.5"
                          >
                            <svg
                              className={`w-3.5 h-3.5 text-accent-500 ${isTestingThis ? 'animate-spin' : ''}`}
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                              />
                            </svg>
                            <span>{isTestingThis ? 'Sending...' : 'Send test alert'}</span>
                          </Button>

                          {!isDefault && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setTeamChatIdInput(group.id);
                                setEditingChannel(true);
                                toast.info(
                                  `Selected "${group.title}". Select "Save team channel" to confirm.`,
                                  'Selected',
                                );
                              }}
                              className="text-xs h-8 px-3 rounded-xl flex items-center gap-1.5"
                            >
                              <svg className="w-3.5 h-3.5 text-amber-500" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
                              </svg>
                              <span>Set as default</span>
                            </Button>
                          )}

                          {miniAppAssocs.length > 0 && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => handleUnlinkAllFromGroup(group.id)}
                              disabled={isMigratingThis}
                              className="text-xs h-8 px-3 rounded-lg text-rose-600 border-rose-200 dark:border-rose-900 flex items-center gap-1.5"
                            >
                              <span>{isMigratingThis ? 'Unlinking...' : 'Unlink MiniApps'}</span>
                            </Button>
                          )}
                        </>
                      ) : (
                        /* INACTIVE / DELETED GROUP ACTIONS */
                        <div className="flex flex-wrap items-center gap-2">
                          {liveDefaultGroup && miniAppAssocs.length > 0 && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => handleMigrateGroupToDefault(group.id)}
                              disabled={isMigratingThis}
                              className="text-xs h-8 px-3 rounded-lg flex items-center gap-1.5"
                            >
                              <svg className={`w-3.5 h-3.5 ${isMigratingThis ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                              </svg>
                              <span>Move to default ({liveDefaultGroup.title})</span>
                            </Button>
                          )}

                          {miniAppAssocs.length > 0 && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                const firstApp = miniAppAssocs[0];
                                setSelectedMiniAppForModal({
                                  id: firstApp.id || '',
                                  name: firstApp.name,
                                  appId: firstApp.appId,
                                  currentChatId: group.id,
                                });
                              }}
                              className="text-xs h-8 px-3 rounded-xl flex items-center gap-1.5"
                            >
                              <svg className="w-3.5 h-3.5 text-sky-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                              </svg>
                              <span>Move MiniApps</span>
                            </Button>
                          )}

                          {miniAppAssocs.length > 0 && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => handleUnlinkAllFromGroup(group.id)}
                              disabled={isMigratingThis}
                              className="text-xs h-8 px-3 rounded-xl border-rose-200 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950 flex items-center gap-1.5"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                              <span>Unlink MiniApps</span>
                            </Button>
                          )}
                        </div>
                      )}

                    </div>
                  </div>

                  {/* Associated MiniApps Section */}
                  {miniAppAssocs.length > 0 ? (
                    <div className="mt-3.5 pt-3.5 border-t border-slate-200/70 dark:border-slate-800/80 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                          <span>Connected MiniApps</span>
                          <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300">
                            {miniAppAssocs.length}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {miniAppAssocs.length > defaultLimit && (
                            <input
                              type="text"
                              value={groupQueries[group.id] || ''}
                              onChange={(e) =>
                                setGroupQueries((prev) => ({ ...prev, [group.id]: e.target.value }))
                              }
                              placeholder="Filter MiniApps..."
                              className="h-7 w-44 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                            />
                          )}
                          {!query && miniAppAssocs.length > defaultLimit && (
                            <button
                              type="button"
                              onClick={() => toggleExpandGroup(group.id)}
                              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer px-1.5 py-0.5"
                            >
                              {isExpanded ? 'Show less' : `Show all (${miniAppAssocs.length})`}
                            </button>
                          )}
                        </div>
                      </div>

                      {displayedMiniApps.length > 0 ? (
                        <div
                          className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 ${
                            isExpanded || query ? 'max-h-72 overflow-y-auto pr-0.5' : ''
                          }`}
                        >
                          {displayedMiniApps.map((assoc, idx) => {
                            const s = assoc.status?.toUpperCase();
                            const statusBg =
                              s === 'READY_TO_PUBLISH' || s === 'APPROVED' || s === 'LIVE' || s === 'ACTIVE'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : s === 'PENDING_REVIEW' || s === 'TESTING' || s === 'DRAFT' || s === 'REVIEW'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                : s === 'CHANGES_REQUESTED' || s === 'SUSPENDED'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';

                            return (
                              <div
                                key={assoc.id || idx}
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 hover:border-sky-300 dark:hover:border-sky-700 transition-colors min-w-0"
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                                  <span
                                    className="font-semibold text-slate-800 dark:text-slate-100 truncate"
                                    title={assoc.name || assoc.appId}
                                  >
                                    {assoc.name || assoc.appId}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {assoc.status && (
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider border ${statusBg}`}>
                                      {assoc.status}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedMiniAppForModal({
                                        id: assoc.id || '',
                                        name: assoc.name,
                                        appId: assoc.appId,
                                        currentChatId: group.id,
                                      })
                                    }
                                    className="p-1 rounded-md text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                    title="Move / Reassign MiniApp to Another Group"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                                    </svg>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 dark:text-slate-500">
                          No matching MiniApps for &ldquo;{groupQueries[group.id]}&rdquo;.
                        </p>
                      )}

                      {!query && !isExpanded && hiddenCount > 0 && (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          Showing {defaultLimit} of {miniAppAssocs.length} MiniApps.
                        </p>
                      )}
                    </div>
                  ) : !profileAssoc && !isDefault && !superAppAssoc ? (
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
                      No MiniApps assigned to this group yet.
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/80 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
            </div>
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 text-base">
                No Telegram groups yet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                Add <strong>@{telegramStatus?.botUsername || 'superapp_notification_bot'}</strong> to your Telegram group, send a message there, then select <strong>Auto-detect</strong> above. You can also enter the team channel ID manually.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Assign MiniApp to Group Modal */}
      <AssignMiniAppModal
        isOpen={Boolean(selectedMiniAppForModal)}
        onClose={() => setSelectedMiniAppForModal(null)}
        miniApp={selectedMiniAppForModal}
        liveGroups={detectedGroups}
        onAssign={handleAssignMiniApp}
      />
    </Card>
  );
}
