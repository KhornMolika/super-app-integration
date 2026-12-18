'use client';

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/lib/auth';
import { toast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/ConfirmationProvider';
import {
  TelegramPersonalCard,
  TelegramTeamCard,
  TelegramGroupItem,
  SettingsPageHeader,
  SettingsSectionNav,
} from '@/components/settings';
import { telegramApi } from '@/api';
import { copyText } from '@/lib/clipboard';

export default function TelegramSettingsPage() {
  const { role } = useAuth();
  const confirm = useConfirm();
  const searchParams = useSearchParams();

  // Telegram States
  const [telegramStatus, setTelegramStatus] = useState<any>(null);
  const [fetchingTelegram, setFetchingTelegram] = useState(true);
  const [checkingSync, setCheckingSync] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [sendingTeamTest, setSendingTeamTest] = useState(false);
  const [savingTeamChat, setSavingTeamChat] = useState(false);
  const [disconnectingTeamChat, setDisconnectingTeamChat] = useState(false);
  const [connectingTelegram, setConnectingTelegram] = useState(false);
  const [addingBotToGroup, setAddingBotToGroup] = useState(false);
  const [disconnectingTelegram, setDisconnectingTelegram] = useState(false);
  const [updatingConnection, setUpdatingConnection] = useState(false);
  const [editingConnection, setEditingConnection] = useState(false);
  const [editChatId, setEditChatId] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [detectingGroups, setDetectingGroups] = useState(false);
  const [detectedGroups, setDetectedGroups] = useState<TelegramGroupItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showManualTelegram, setShowManualTelegram] = useState(false);
  const [manualChatId, setManualChatId] = useState('');
  const [manualUsername, setManualUsername] = useState('');
  const [teamChatIdInput, setTeamChatIdInput] = useState('');
  const [copiedChatId, setCopiedChatId] = useState(false);
  const [copiedTeamChatId, setCopiedTeamChatId] = useState(false);
  const [activeChannelTab, setActiveChannelTab] = useState<'personal' | 'team'>(() =>
    searchParams?.get('tab') === 'team' ? 'team' : 'personal',
  );

  // Fetch Telegram status & associated groups
  const fetchTelegramStatus = async () => {
    try {
      setFetchingTelegram(true);
      const [statusData, groupsData] = await Promise.all([
        telegramApi.getStatus().catch(() => null),
        telegramApi.getUserGroups().catch(() => null),
      ]);

      if (statusData) {
        setTelegramStatus(statusData as any);
        // Keep the field in sync with the server. In particular, clear a stale
        // channel ID after it was unlinked or disconnected.
        setTeamChatIdInput(statusData.user?.teamTelegramChatId || '');
      }

      if (groupsData && Array.isArray(groupsData.groups)) {
        setDetectedGroups(groupsData.groups as any);
      }
      return statusData as any;
    } catch (err) {
      console.error('Failed to load telegram status or groups:', err);
      return null;
    } finally {
      setFetchingTelegram(false);
    }
  };

  useEffect(() => {
    fetchTelegramStatus();
  }, []);

  const handleOneClickConnect = async () => {
    if (connectingTelegram) return;
    setConnectingTelegram(true);
    // Open the tab synchronously inside the click so popup blockers allow it.
    // Navigating it after the API call avoids losing the user gesture on await.
    const popup = window.open('about:blank', '_blank');
    try {
      const data = await telegramApi.getConnectUrl();
      if (!data?.url) {
        popup?.close();
        toast.error(
          'Telegram could not be opened because no connect link was returned. Try again, or use the manual chat ID option below.',
          'Telegram Not Available',
        );
        return;
      }
      if (popup) {
        popup.opener = null;
        popup.location.href = data.url;
      } else {
        window.location.href = data.url;
      }
      toast.info(
        'Telegram opened. Press Start in the chat, then select Check connection.',
        'Telegram Connect',
      );
    } catch (err: any) {
      popup?.close();
      toast.error(
        err.message ||
          'Telegram could not be opened. Try again, or use the manual chat ID option below.',
        'Telegram Not Available',
      );
    } finally {
      setConnectingTelegram(false);
    }
  };

  const handleAddBotToGroup = async () => {
    if (addingBotToGroup) return;
    setAddingBotToGroup(true);
    const popup = window.open('about:blank', '_blank');
    try {
      const data = await telegramApi.getAddGroupUrl();
      if (!data?.url) {
        popup?.close();
        toast.error(
          'Could not open Telegram to add the bot. Check that the Telegram bot is configured.',
          'Bot Unavailable',
        );
        return;
      }
      if (popup) {
        popup.opener = null;
        popup.location.href = data.url;
      } else {
        window.location.href = data.url;
      }
      toast.info(
        'Choose a group for the bot. Then send /start in that group and select Auto-detect.',
        'Add bot to group',
      );
    } catch (err: any) {
      popup?.close();
      toast.error(
        err.message || 'Could not open Telegram to add the bot.',
        'Bot Unavailable',
      );
    } finally {
      setAddingBotToGroup(false);
    }
  };

  const handleCheckSync = async () => {
    setCheckingSync(true);
    try {
      const data = await telegramApi.checkSync();
      if (data?.linked) {
        await fetchTelegramStatus();
        toast.success('Telegram connected. You can send a test message below.', 'Telegram Connected');
      } else {
        toast.warning(data?.message || 'No /start command detected yet. Please tap START in the Telegram bot chat first.', 'Sync Pending');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to sync with Telegram.', 'Sync Failed');
    } finally {
      setCheckingSync(false);
    }
  };

  const handleManualConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const chatId = manualChatId.trim();
    if (!chatId) return;
    if (!/^\d+$/.test(chatId)) {
      toast.warning('Personal Chat ID must be a positive numeric user ID, not a group ID.', 'Invalid Chat ID');
      return;
    }

    setLoading(true);
    try {
      const data = await telegramApi.manualConnect({ chatId, username: manualUsername.trim() });
      if (data?.success) {
        await fetchTelegramStatus();
        setShowManualTelegram(false);
        setManualChatId('');
        setManualUsername('');
        toast.success('Private Telegram alerts connected.', 'Telegram Connected');
      } else {
        toast.error(data?.message || 'Failed to link Chat ID.', 'Connection Failed');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to link Chat ID.', 'Connection Error');
    } finally {
      setLoading(false);
    }
  };

  const handleStartEditConnection = () => {
    setEditChatId(String(telegramStatus?.user?.telegramChatId || ''));
    setEditUsername(String(telegramStatus?.user?.telegramUsername || ''));
    setEditingConnection(true);
  };

  const handleCancelEditConnection = () => {
    setEditingConnection(false);
    setEditChatId('');
    setEditUsername('');
  };

  const handleUpdateConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    const chatId = editChatId.trim();
    if (!chatId) return;
    if (!/^\d+$/.test(chatId)) {
      toast.warning('Personal Chat ID must be a positive numeric user ID, not a group ID.', 'Invalid Chat ID');
      return;
    }

    setUpdatingConnection(true);
    try {
      const data = await telegramApi.updateConnection({ chatId, username: editUsername.trim() });
      if (data?.success) {
        const refreshed = await fetchTelegramStatus();
        if (refreshed?.user?.isConnected) {
          handleCancelEditConnection();
          toast.success('Private alert connection updated.', 'Connection Updated');
        } else {
          toast.error('Connection updated but status could not be confirmed. Please refresh.', 'Update Unconfirmed');
        }
      } else {
        toast.error(data?.message || 'Failed to update connection.', 'Update Failed');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to update connection.', 'Update Error');
    } finally {
      setUpdatingConnection(false);
    }
  };

  const handleSaveTeamChat = async (e: React.FormEvent): Promise<boolean> => {
    e.preventDefault();
    const trimmed = teamChatIdInput.trim();
    if (!trimmed) {
      toast.warning('Enter a team channel ID to connect.', 'Team Channel Required');
      return false;
    }
    if (/^\d+$/.test(trimmed)) {
      toast.warning(
        'This is a private chat ID. Team channel IDs start with "-" and look like -100....',
        'Invalid Team Channel ID',
      );
      return false;
    }
    setSavingTeamChat(true);
    try {
      const data = await telegramApi.saveTeamChat({ teamTelegramChatId: trimmed });
      if (data?.success) {
        await fetchTelegramStatus();
        toast.success('Team channel saved.', 'Team Channel Saved');
        return true;
      }
      toast.error(data?.message || 'Failed to save team channel.', 'Save Failed');
      return false;
    } catch (err: any) {
      toast.error(err.message || 'Failed to save team channel.', 'Save Error');
      return false;
    } finally {
      setSavingTeamChat(false);
    }
  };

  const handleDisconnectTeamChannel = async () => {
    const isConfirmed = await confirm({
      title: 'Disconnect team channel',
      message:
        'Stop team alerts from this group? Your MiniApps assigned to it will be unlinked. The bot leaves the Telegram group only when no other MiniApps or team channels still use it. Private alerts are not affected.',
      confirmText: 'Disconnect',
      confirmVariant: 'danger',
    });
    if (!isConfirmed) return;
    setDisconnectingTeamChat(true);
    try {
      const data = await telegramApi.disconnectTeamChannel();
      if (!data?.success) {
        toast.error(data?.message || 'Failed to disconnect team channel.', 'Disconnect Failed');
        return;
      }
      await fetchTelegramStatus();
      setTeamChatIdInput('');
      if (data.botLeft) {
        toast.info(
          'Team channel disconnected, your MiniApps were unlinked, and the bot left the group. Private alerts are unchanged.',
          'Team Channel Disconnected',
        );
      } else if ((data.remainingReferences || 0) > 0) {
        toast.info(
          `Team channel disconnected and your MiniApps were unlinked. The bot stayed because ${data.remainingReferences} other MiniApp or team channel reference${data.remainingReferences === 1 ? '' : 's'} still use this group.`,
          'Team Channel Disconnected',
        );
      } else {
        toast.warning(
          'Team channel disconnected, but the bot could not leave the Telegram group.',
          'Bot Not Removed',
        );
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to disconnect team channel.', 'Disconnect Failed');
    } finally {
      setDisconnectingTeamChat(false);
    }
  };

  const handleDetectGroups = async () => {
    setDetectingGroups(true);
    try {
      const data = await telegramApi.getRecentGroups();
      if (Array.isArray(data?.groups) && data.groups.length > 0) {
        setDetectedGroups(data.groups as any);
        toast.success(`Found ${data.groups.length} active Telegram group${data.groups.length === 1 ? '' : 's'}.`, 'Groups Found');
      } else {
        setDetectedGroups([]);
        toast.warning('No matching groups found. Make sure you and the bot are in the same group, connect My alerts first so we can verify you are a member, or enter the channel ID manually.', 'No Groups Found');
      }
    } catch (err: any) {
      toast.error('Failed to scan for recent Telegram groups.', 'Scan Failed');
    } finally {
      setDetectingGroups(false);
    }
  };

  const handleSendTestMessage = async () => {
    setSendingTest(true);
    try {
      const data = await telegramApi.testUserAlert();
      if (data?.success) {
        toast.success('Test message sent. Check your private chat with the bot.', 'Test Sent');
      } else {
        toast.error(data?.message || 'Failed to send test message. Verify your Chat ID.', 'Delivery Failed');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to send test message.', 'Delivery Error');
    } finally {
      setSendingTest(false);
    }
  };

  const handleSendTeamTestMessage = async (customChatId?: string, appLabel?: string) => {
    const targetChat =
      customChatId ||
      telegramStatus?.user?.teamTelegramChatId ||
      teamChatIdInput.trim();
    if (!targetChat) {
      toast.warning('Save a team channel ID first, or select a connected group below.', 'No Team Channel');
      return;
    }
    setSendingTeamTest(true);
    try {
      const data = await telegramApi.testTeamAlert(
        targetChat,
        appLabel || 'SuperApp Ecosystem',
        'Verification alert: Bot connectivity check passed.'
      );
      if (data?.success) {
        toast.success('Test message sent to the team channel.', 'Test Sent');
      } else {
        toast.error(data?.message || 'Failed to send test message.', 'Test Failed');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to send test message.', 'Test Error');
    } finally {
      setSendingTeamTest(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    const isConfirmed = await confirm({
      title: 'Disconnect Telegram',
      message: 'Are you sure you want to disconnect personal Telegram notifications from this account?',
      confirmText: 'Disconnect',
      confirmVariant: 'danger',
    });
    if (!isConfirmed) return;
    setDisconnectingTelegram(true);
    try {
      const data = await telegramApi.disconnect();
      const refreshed = await fetchTelegramStatus();
      if (!data?.success) {
        toast.error(data?.message || 'Failed to disconnect Telegram.', 'Disconnect Failed');
        return;
      }
      if (!refreshed) {
        toast.error('Disconnect request was sent, but the connection status could not be refreshed. Please refresh the page.', 'Status Unconfirmed');
        return;
      }
      if (refreshed.user?.isConnected) {
        toast.error('Private alerts are still connected on the server. Please refresh and try again.', 'Disconnect Failed');
        return;
      }
      setEditingConnection(false);
      setEditChatId('');
      setEditUsername('');
      toast.info('Private alerts disconnected. Your team channel is unchanged.', 'Private Alerts Disconnected');
    } catch (err: any) {
      toast.error(err.message || 'Failed to disconnect Telegram.', 'Disconnect Failed');
    } finally {
      setDisconnectingTelegram(false);
    }
  };

  const handleReassignGroup = async (oldChatId: string, newChatId: string | null) => {
    try {
      const data = await telegramApi.reassignGroup({ oldChatId, newChatId });
      if (data?.success) {
        if (newChatId === null) {
          if (data.botLeft) {
            toast.success(
              'MiniApps unlinked and the bot left the Telegram group.',
              'Group Removed',
            );
          } else if ((data.remainingReferences || 0) > 0) {
            toast.info(
              `MiniApps unlinked. The bot stayed in Telegram because ${data.remainingReferences} other MiniApp or team channel reference${data.remainingReferences === 1 ? '' : 's'} still use this group.`,
              'Group Unlinked',
            );
          } else {
            toast.success(data.message || 'MiniApps unlinked.', 'Group Unlinked');
          }
        } else {
          toast.success(data.message || 'Telegram group reassigned.', 'Group Reassigned');
        }
        await fetchTelegramStatus();
      } else {
        toast.error(data?.message || 'Failed to reassign Telegram group.', 'Reassign Failed');
      }
    } catch (err: any) {
      toast.error(err.message || 'Network error reassigning group.', 'Network Error');
    }
  };

  const handleAssignAppGroup = async (miniAppId: string, newChatId: string | null) => {
    try {
      const data = await telegramApi.assignAppGroup({ miniAppId, newChatId });
      if (data?.success) {
        toast.success(data.message || 'MiniApp Telegram group updated.', 'Group Assigned');
        await fetchTelegramStatus();
      } else {
        toast.error(data?.message || 'Failed to update MiniApp Telegram group.', 'Assignment Failed');
      }
    } catch (err: any) {
      toast.error(err.message || 'Network error updating MiniApp group.', 'Network Error');
    }
  };

  const handleCleanupInactive = async () => {
    try {
      const data = await telegramApi.cleanupInactive();
      if (data?.success) {
        toast.success(data.message || 'Inactive groups cleaned up.', 'Cleanup Complete');
        await fetchTelegramStatus();
      } else {
        toast.error(data?.message || 'Failed to cleanup inactive groups.', 'Cleanup Failed');
      }
    } catch (err: any) {
      toast.error(err.message || 'Network error during inactive group cleanup.', 'Network Error');
    }
  };

  const copyToClipboard = (text: string, isTeam = false) => {
    copyText(text);
    if (isTeam) {
      setCopiedTeamChatId(true);
      setTimeout(() => setCopiedTeamChatId(false), 2000);
    } else {
      setCopiedChatId(true);
      setTimeout(() => setCopiedChatId(false), 2000);
    }
    toast.info(
      isTeam ? 'Team channel ID copied to clipboard.' : 'Private chat ID copied to clipboard.',
      'Copied',
    );
  };

  const isTelegramConnected = Boolean(telegramStatus?.user?.isConnected);
  const liveGroupsCount = detectedGroups.filter((g) => g.isLive).length;
  const inactiveGroupsCount = detectedGroups.filter((g) => !g.isLive).length;
  const hasTeamChat = Boolean(telegramStatus?.user?.teamTelegramChatId);

  return (
    <ProtectedRoute>
      <div className="w-full min-w-0 space-y-6 pb-12 animate-in fade-in slide-in-from-bottom-3 duration-500 ease-out">
        <SettingsPageHeader
          section="Notifications"
          title="Telegram & Alerts"
          description="Choose where SuperApp sends your alerts. Connect a private chat for your own notifications or a team channel for shared updates."
        />
        <SettingsSectionNav />

        {/* Secondary section tabs */}
        <div
          role="tablist"
          aria-label="Telegram alert destinations"
          className="flex items-center gap-6 border-b border-slate-200 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeChannelTab === 'personal'}
            onClick={() => setActiveChannelTab('personal')}
            className={`inline-flex items-center gap-2 pb-2.5 -mb-px border-b-2 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeChannelTab === 'personal'
                ? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isTelegramConnected ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span>My alerts</span>
            {isTelegramConnected && telegramStatus?.user?.telegramUsername && (
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 font-normal">
                @{telegramStatus.user.telegramUsername}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeChannelTab === 'team'}
            onClick={() => setActiveChannelTab('team')}
            className={`inline-flex items-center gap-2 pb-2.5 -mb-px border-b-2 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeChannelTab === 'team'
                ? 'border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <span>Team channel</span>
            {(() => {
              const count = liveGroupsCount || (hasTeamChat ? 1 : 0);
              return (
                <span className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-slate-200/70 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200">
                  {count} {count === 1 ? 'channel' : 'channels'}
                </span>
              );
            })()}
            {inactiveGroupsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                {inactiveGroupsCount} inactive
              </span>
            )}
          </button>
        </div>

        {/* Active Channel View */}
        {activeChannelTab === 'personal' ? (
          <TelegramPersonalCard
            telegramStatus={telegramStatus}
            fetchingTelegram={fetchingTelegram}
            connectingTelegram={connectingTelegram}
            checkingSync={checkingSync}
            sendingTest={sendingTest}
            loading={loading}
            disconnectingTelegram={disconnectingTelegram}
            updatingConnection={updatingConnection}
            editingConnection={editingConnection}
            editChatId={editChatId}
            editUsername={editUsername}
            showManualTelegram={showManualTelegram}
            manualChatId={manualChatId}
            manualUsername={manualUsername}
            copiedChatId={copiedChatId}
            onRefreshStatus={fetchTelegramStatus}
            onOneClickConnect={handleOneClickConnect}
            onCheckSync={handleCheckSync}
            onManualConnect={handleManualConnect}
            onStartEditConnection={handleStartEditConnection}
            onCancelEditConnection={handleCancelEditConnection}
            onUpdateConnection={handleUpdateConnection}
            onSendTestMessage={handleSendTestMessage}
            onDisconnectTelegram={handleDisconnectTelegram}
            setEditingConnection={setEditingConnection}
            setEditChatId={setEditChatId}
            setEditUsername={setEditUsername}
            setShowManualTelegram={setShowManualTelegram}
            setManualChatId={setManualChatId}
            setManualUsername={setManualUsername}
            onCopyChatId={(id) => copyToClipboard(id, false)}
          />
        ) : (
          <TelegramTeamCard
            role={role}
            telegramStatus={telegramStatus}
            fetchingTelegram={fetchingTelegram}
            teamChatIdInput={teamChatIdInput}
            detectingGroups={detectingGroups}
            detectedGroups={detectedGroups}
            savingTeamChat={savingTeamChat}
            disconnectingTeamChat={disconnectingTeamChat}
            addingBotToGroup={addingBotToGroup}
            sendingTeamTest={sendingTeamTest}
            copiedTeamChatId={copiedTeamChatId}
            setTeamChatIdInput={setTeamChatIdInput}
            onSaveTeamChat={handleSaveTeamChat}
            onDisconnectTeamChannel={handleDisconnectTeamChannel}
            onAddBotToGroup={handleAddBotToGroup}
            onDetectGroups={handleDetectGroups}
            onSendTeamTestMessage={handleSendTeamTestMessage}
            onCopyTeamChatId={(id) => copyToClipboard(id, true)}
            onReassignGroup={handleReassignGroup}
            onAssignAppGroup={handleAssignAppGroup}
            onCleanupInactive={handleCleanupInactive}
          />
        )}
      </div>
    </ProtectedRoute>
  );
}
