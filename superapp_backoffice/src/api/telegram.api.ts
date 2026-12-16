import { apiClient, RequestOptions } from './client';

export interface TelegramStatus {
  isConnected?: boolean;
  enabled?: boolean;
  botUsername?: string;
  user?: {
    name?: string;
    email?: string;
    telegramChatId?: string;
    teamTelegramChatId?: string;
    telegramUsername?: string;
    [key: string]: any;
  };
  [key: string]: any;
}

export interface TelegramGroup {
  id: string;
  title: string;
  type: string;
  isLive?: boolean;
  [key: string]: any;
}

export interface TelegramBotChat {
  chatId: string;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  name: string;
  username?: string;
  lastActive?: string;
  isDirectUser?: boolean;
}

/**
 * Backend responses are wrapped as { success, statusCode, data }.
 * Return the payload consistently so callers can read fields directly.
 */
function unwrapTelegramPayload<T>(res: any): T {
  if (
    res &&
    typeof res === 'object' &&
    Object.prototype.hasOwnProperty.call(res, 'data')
  ) {
    return res.data as T;
  }
  return res as T;
}

function telegramRequest<T>(
  endpoint: string,
  options?: RequestOptions,
): Promise<T> {
  return apiClient<any>(endpoint, options).then((res) =>
    unwrapTelegramPayload<T>(res),
  );
}

export const telegramApi = {
  getStatus: () => telegramRequest<any>('/api/telegram/status'),

  getRecentChats: () => telegramRequest<any>('/api/telegram/recent-chats'),

  getUserGroups: () => telegramRequest<any>('/api/telegram/user-groups'),

  getRecentGroups: () => telegramRequest<any>('/api/telegram/recent-groups'),

  validateChat: (chatId: string) =>
    telegramRequest<{ valid: boolean; title?: string }>(
      '/api/telegram/validate-chat',
      { params: { chatId } },
    ),

  testTeamAlert: (chatId: string, miniAppName: string, message?: string) =>
    telegramRequest<{ success: boolean; message?: string }>(
      '/api/telegram/test-team',
      {
        method: 'POST',
        body: { chatId, miniAppName, message },
      },
    ),

  testUserAlert: () =>
    telegramRequest<{ success: boolean; message?: string }>(
      '/api/telegram/test-user',
      { method: 'POST' },
    ),

  testEmail: (email: string) =>
    telegramRequest<{ success: boolean; message?: string; error?: string }>(
      '/api/mail/test',
      {
        method: 'POST',
        body: { email },
      },
    ),

  getConnectUrl: () =>
    telegramRequest<{ url: string }>('/api/telegram/connect-url'),

  getAddGroupUrl: () =>
    telegramRequest<{ url: string }>('/api/telegram/add-group-url'),

  checkSync: () =>
    telegramRequest<{ linked: boolean; message?: string }>(
      '/api/telegram/check-sync',
      { method: 'POST' },
    ),

  manualConnect: (data: { chatId: string; username?: string }) =>
    telegramRequest<{ success: boolean; message?: string }>(
      '/api/telegram/manual-connect',
      {
        method: 'POST',
        body: data,
      },
    ),

  updateConnection: (data: { chatId: string; username?: string }) =>
    telegramRequest<{ success: boolean; message?: string }>(
      '/api/telegram/update-connection',
      {
        method: 'POST',
        body: data,
      },
    ),

  saveTeamChat: (data: { teamTelegramChatId: string }) =>
    telegramRequest<{ success: boolean; message?: string }>(
      '/api/telegram/save-team-chat',
      {
        method: 'POST',
        body: data,
      },
    ),

  disconnect: () =>
    telegramRequest<{ success: boolean; message?: string }>(
      '/api/telegram/disconnect',
      { method: 'POST' },
    ),

  reassignGroup: (data: { oldChatId: string; newChatId: string | null }) =>
    telegramRequest<{
      success: boolean;
      message?: string;
      updatedCount?: number;
      botLeft?: boolean;
      remainingReferences?: number;
    }>('/api/telegram/reassign-group', {
      method: 'POST',
      body: data,
    }),

  disconnectTeamChannel: () =>
    telegramRequest<{
      success: boolean;
      message?: string;
      updatedCount?: number;
      botLeft?: boolean;
      remainingReferences?: number;
    }>('/api/telegram/disconnect-team-channel', {
      method: 'POST',
    }),

  assignAppGroup: (data: { miniAppId: string; newChatId: string | null }) =>
    telegramRequest<{ success: boolean; message?: string }>(
      '/api/telegram/assign-app-group',
      {
        method: 'POST',
        body: data,
      },
    ),

  cleanupInactive: () =>
    telegramRequest<{ success: boolean; message?: string }>(
      '/api/telegram/cleanup-inactive',
      { method: 'POST' },
    ),
};
