import {
  Injectable,
  Logger,
  Optional,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Identity } from '../../identities/entities/identity.entity';
import { MiniApp } from '../../miniapps/entities/miniapp.entity';
import { SettingsService } from '../../settings/settings.service';
import { resolveBackofficeBaseUrl } from '../../common/utils/network.utils';
import {
  TelegramInlineButton,
  TelegramMessageOptions,
  TelegramGroupAssociation,
  TelegramGroupItem,
  TelegramRecentChat,
  TelegramValidateChatResult,
  TelegramSendResult,
  TelegramBotInfo,
  TelegramReassignResult,
  TelegramAssignAppResult,
  TelegramCleanupResult,
  TelegramSyncUserResult,
  TelegramUpdate,
  TelegramCardMetadata,
} from './helpers/telegram.types';
import { TelegramCardHelper } from './helpers/telegram-card.helper';
import { TelegramApiHelper } from './helpers/telegram-api.helper';
import { TelegramGroupHelper } from './helpers/telegram-group.helper';
import { TelegramUserHelper } from './helpers/telegram-user.helper';

export type {
  TelegramInlineButton,
  TelegramMessageOptions,
  TelegramGroupAssociation,
  TelegramGroupItem,
  TelegramRecentChat,
  TelegramValidateChatResult,
  TelegramSendResult,
  TelegramBotInfo,
  TelegramReassignResult,
  TelegramAssignAppResult,
  TelegramCleanupResult,
  TelegramSyncUserResult,
  TelegramUpdate,
  TelegramCardMetadata,
};

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private readonly botToken = process.env.TELEGRAM_BOT_TOKEN;
  private readonly defaultChatId = process.env.TELEGRAM_CHAT_ID;
  private readonly isEnabled = process.env.TELEGRAM_ENABLED !== 'false';
  private botId: number | null = null;
  private botUsername = 'superapp_notification_bot';
  private lastUpdateOffset = 0;
  private pollingInterval: NodeJS.Timeout | null = null;

  private get backofficeBaseUrl(): string {
    return resolveBackofficeBaseUrl();
  }

  constructor(
    @InjectRepository(Identity)
    private userRepository: Repository<Identity>,
    @InjectRepository(MiniApp)
    private miniAppRepository: Repository<MiniApp>,
    @Optional()
    private readonly settingsService?: SettingsService,
  ) {
    void this.fetchBotProfile();
  }

  // Deduplication caches: prevent duplicate APK uploads and duplicate build cards
  private static readonly dispatchedBuildApkCache = new Map<string, number>();
  private static readonly dispatchedBuildCardCache = new Map<string, number>();

  async onModuleInit() {
    await this.fetchBotProfile();
    this.startBackgroundPoller();
  }

  onModuleDestroy() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  private startBackgroundPoller() {
    if (!this.botToken || !this.isEnabled) return;
    setTimeout(() => {
      void this.pollUpdates().catch(() => {
        /* ignore */
      });
    }, 2000);
    this.pollingInterval = setInterval(() => {
      void this.pollUpdates().catch(() => {
        /* ignore */
      });
    }, 10000);
  }

  private async fetchBotProfile() {
    if (!this.botToken) return;
    const profile = await TelegramApiHelper.fetchBotProfile(this.botToken);
    this.botUsername = profile.botUsername;
    this.botId = profile.botId;
  }

  getBotInfo(): TelegramBotInfo {
    return {
      isEnabled: this.isEnabled && !!this.botToken,
      botUsername: this.botUsername,
      hasDefaultChat: !!this.defaultChatId,
    };
  }

  getAddGroupUrl(param?: string): string {
    const p = param
      ? `?startgroup=${encodeURIComponent(param)}`
      : '?startgroup=true';
    return `https://t.me/${this.botUsername}${p}&admin=post_messages+manage_chat`;
  }

  getDeepLinkUrl(userId: string): string {
    return `https://t.me/${this.botUsername}?start=${userId}`;
  }

  async getUser(userId: string): Promise<Identity | null> {
    return this.userRepository.findOne({ where: { id: userId } });
  }

  async pollUpdates(): Promise<void> {
    if (!this.botToken || !this.isEnabled) return;
    try {
      const updates = await TelegramApiHelper.fetchUpdates(
        this.botToken,
        this.lastUpdateOffset,
      );
      if (!updates || updates.length === 0) return;

      for (const update of updates) {
        if (update.update_id >= this.lastUpdateOffset) {
          this.lastUpdateOffset = update.update_id + 1;
        }
        await this.processIncomingUpdate(update);
      }
    } catch {
      // Ignore polling errors
    }
  }

  async handleWebhookUpdate(update: TelegramUpdate): Promise<{ ok: boolean }> {
    if (!update) return { ok: true };
    try {
      await this.processIncomingUpdate(update);
    } catch {
      // Ignore webhook processing errors
    }
    return { ok: true };
  }

  private async processIncomingUpdate(update: TelegramUpdate): Promise<void> {
    const chat =
      update.message?.chat ||
      update.my_chat_member?.chat ||
      update.channel_post?.chat;

    if (!chat || !chat.id) return;
    const chatId = chat.id.toString();

    if (
      chat.type === 'group' ||
      chat.type === 'supergroup' ||
      chat.type === 'channel'
    ) {
      const title = chat.title || 'Discovered Telegram Group';
      await this.persistDiscoveredGroup(chatId, title, chat.type);
    } else if (chat.type === 'private') {
      const displayName =
        [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
        chat.username ||
        'Telegram Operator';

      await this.persistDiscoveredGroup(chatId, displayName, 'private');

      const text = update.message?.text?.trim() || '';
      if (text.startsWith('/start')) {
        const parts = text.split(' ');
        if (parts.length > 1 && parts[1]) {
          const targetUserId = parts[1].trim();
          await this.linkTelegramAccount(
            targetUserId,
            chatId,
            chat.username,
            displayName,
          );
        } else {
          void this.sendMessage(
            `👋 <b>Hello ${displayName}!</b>\n\nWelcome to <b>FSA SuperApp Notification Bot</b>.\n\nYour personal Telegram Chat ID is: <code>${chatId}</code>\n${chat.username ? `Your handle: <code>@${chat.username}</code>\n` : ''}\nYou can copy this Chat ID into SuperApp BackOffice or use Auto-Detect to configure your delivery channels.`,
            chatId,
            'HTML',
          ).catch(() => {});
        }
      } else if (text === '/myid' || text === '/id') {
        void this.sendMessage(
          `🆔 <b>Telegram Identity</b>\n\nChat ID: <code>${chatId}</code>\n${chat.username ? `Username: <code>@${chat.username}</code>\n` : ''}`,
          chatId,
          'HTML',
        ).catch(() => {});
      }
    }
  }

  async sendMessage(
    text: string,
    chatId?: string,
    parseMode: 'HTML' | 'Markdown' = 'HTML',
    buttons?: TelegramInlineButton[][],
  ): Promise<boolean> {
    const res = await this.sendMessageWithDetails(
      text,
      chatId,
      parseMode,
      buttons,
    );
    return res.success;
  }

  async sendMessageWithDetails(
    text: string,
    chatId?: string,
    parseMode: 'HTML' | 'Markdown' = 'HTML',
    buttons?: TelegramInlineButton[][],
  ): Promise<TelegramSendResult> {
    if (!this.isEnabled || !this.botToken) {
      this.logger.debug(
        `[Telegram Disabled or Missing Token] Message: ${text}`,
      );
      return {
        success: false,
        message: 'Telegram integration is disabled or bot token is missing.',
      };
    }

    const targetChat = chatId || this.defaultChatId;
    if (!targetChat) {
      this.logger.warn('Telegram target chat ID is not configured.');
      return {
        success: false,
        message: 'Telegram target chat ID is not configured.',
      };
    }

    return TelegramApiHelper.sendMessage(
      this.botToken,
      targetChat,
      text,
      parseMode,
      buttons,
      this.botUsername,
      this.logger,
    );
  }

  async validateChat(chatId: string): Promise<TelegramValidateChatResult> {
    if (!this.botToken || !chatId) {
      return {
        isValid: false,
        error: 'Telegram bot token or Chat ID is missing.',
      };
    }

    if (!this.botId) {
      await this.fetchBotProfile();
    }

    const result = await TelegramApiHelper.validateChat(
      this.botToken,
      this.botId,
      chatId,
      this.logger,
    );

    if (
      result.isValid &&
      (result.type === 'group' ||
        result.type === 'supergroup' ||
        result.type === 'channel')
    ) {
      void this.persistDiscoveredGroup(chatId, result.title, result.type).catch(
        () => {
          /* ignore */
        },
      );
    }

    return result;
  }

  async persistDiscoveredGroup(
    chatId: string,
    title?: string,
    type: string = 'group',
  ): Promise<void> {
    return TelegramGroupHelper.persistDiscoveredGroup(
      this.settingsService,
      chatId,
      title,
      type,
      this.logger,
    );
  }

  async reassignTelegramGroup(
    oldChatId: string,
    newChatId: string | null,
    userId?: string,
  ): Promise<TelegramReassignResult> {
    const result = await TelegramGroupHelper.reassignTelegramGroup(
      oldChatId,
      newChatId,
      userId,
      this.userRepository,
      this.miniAppRepository,
    );
    if (result.success && oldChatId.trim() !== (newChatId || '').trim()) {
      const cleanup = await this.removeBotFromGroupIfUnused(oldChatId);
      return {
        ...result,
        botLeft: cleanup.botLeft,
        remainingReferences: cleanup.remainingReferences,
      };
    }
    return result;
  }

  async disconnectTeamChannel(
    userId: string,
  ): Promise<TelegramReassignResult & { botLeft: boolean; remainingReferences: number }> {
    const user = await this.getUser(userId);
    const target = user?.teamTelegramChatId?.trim();
    if (!target) {
      return {
        success: false,
        updatedCount: 0,
        botLeft: false,
        remainingReferences: 0,
        message: 'No saved team channel to disconnect.',
      };
    }

    const result = await TelegramGroupHelper.reassignTelegramGroup(
      target,
      null,
      userId,
      this.userRepository,
      this.miniAppRepository,
    );
    const cleanup = await this.removeBotFromGroupIfUnused(target);
    return {
      ...result,
      botLeft: cleanup.botLeft,
      remainingReferences: cleanup.remainingReferences,
    };
  }

  private async removeBotFromGroupIfUnused(
    chatId?: string | null,
  ): Promise<{ botLeft: boolean; remainingReferences: number }> {
    const target = chatId?.trim();
    if (!target) return { botLeft: false, remainingReferences: 0 };
    try {
      const remainingReferences = await TelegramGroupHelper.countChatReferences(
        target,
        this.userRepository,
        this.miniAppRepository,
      );
      if (remainingReferences > 0 || !this.botToken) {
        return { botLeft: false, remainingReferences };
      }
      const left = await TelegramApiHelper.leaveChat(
        this.botToken,
        target,
        this.logger,
      );
      if (left.success) {
        await TelegramGroupHelper.removeDiscoveredGroup(
          this.settingsService,
          target,
        );
      }
      return { botLeft: left.success, remainingReferences };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Could not clean up disconnected Telegram group ${target}: ${message}`,
      );
      return { botLeft: false, remainingReferences: 0 };
    }
  }

  async assignMiniAppToGroup(
    miniAppId: string,
    newChatId: string | null,
    userId?: string,
  ): Promise<TelegramAssignAppResult> {
    return TelegramGroupHelper.assignMiniAppToGroup(
      miniAppId,
      newChatId,
      userId,
      this.userRepository,
      this.miniAppRepository,
    );
  }

  async cleanupInactiveGroups(userId?: string): Promise<TelegramCleanupResult> {
    const userGroups = await this.getUserTelegramGroups(userId);
    return TelegramGroupHelper.cleanupInactiveGroups(
      userGroups,
      (oldId, newId, uId) => this.reassignTelegramGroup(oldId, newId, uId),
      userId,
      this.defaultChatId,
    );
  }

  async linkTelegramAccount(
    userId: string,
    chatId: string | number,
    username?: string,
    firstName?: string,
  ): Promise<Identity | null> {
    return TelegramUserHelper.linkTelegramAccount(
      userId,
      chatId,
      username,
      firstName,
      this.userRepository,
      (text, cId) => this.sendMessage(text, cId),
      this.logger,
    );
  }

  async updateTelegramConnection(
    userId: string,
    chatId: string | number,
    username?: string,
  ): Promise<Identity | null> {
    return TelegramUserHelper.updateTelegramConnection(
      userId,
      chatId,
      username,
      this.userRepository,
    );
  }

  async checkAndSyncUserUpdates(
    userId: string,
  ): Promise<TelegramSyncUserResult> {
    return TelegramUserHelper.checkAndSyncUserUpdates(
      userId,
      this.botToken,
      this.userRepository,
      (uId, cId, uName, fName) =>
        this.linkTelegramAccount(uId, cId, uName, fName),
    );
  }

  async isUserInChat(chatId: string, telegramUserId: string): Promise<boolean> {
    if (!this.botToken || !chatId || !telegramUserId) return false;
    return TelegramApiHelper.isUserInChat(
      this.botToken,
      chatId,
      telegramUserId,
    );
  }

  async getUserTelegramGroups(
    userId?: string,
    includeDiscovered = false,
  ): Promise<TelegramGroupItem[]> {
    return TelegramGroupHelper.getUserTelegramGroups(
      userId,
      this.userRepository,
      this.miniAppRepository,
      this.settingsService,
      this.botToken,
      this.botId,
      this.defaultChatId,
      this.logger,
      includeDiscovered,
    );
  }

  async getRecentGroups(userId?: string): Promise<
    Array<{
      id: string;
      title: string;
      type: string;
      associatedWith?: TelegramGroupAssociation[];
      isLive?: boolean;
      error?: string;
    }>
  > {
    const userGroups = await this.getUserTelegramGroups(userId, true);
    return userGroups.map((g) => ({
      id: g.id,
      title: g.title,
      type: g.type,
      associatedWith: g.associatedWith,
      isLive: g.isLive,
      error: g.error,
    }));
  }

  async getRecentBotChats(): Promise<TelegramRecentChat[]> {
    return TelegramGroupHelper.getRecentBotChats(
      this.userRepository,
      this.settingsService,
      this.botToken,
      this.logger,
      this.defaultChatId,
    );
  }

  async unlinkTelegramAccount(userId: string): Promise<boolean> {
    return TelegramUserHelper.unlinkTelegramAccount(
      userId,
      this.userRepository,
    );
  }

  async saveUserTeamChatId(
    userId: string,
    teamChatId?: string | null,
  ): Promise<Identity | null> {
    const previous = (await this.getUser(userId))?.teamTelegramChatId?.trim();
    const user = await TelegramUserHelper.saveUserTeamChatId(
      userId,
      teamChatId,
      this.userRepository,
    );
    const next = teamChatId?.trim() || null;
    if (previous && previous !== next) {
      await this.removeBotFromGroupIfUnused(previous);
    }
    return user;
  }

  private static readonly MUTED_PROGRESS_TYPES = new Set([
    'VALIDATION_RUNNING',
    'SCAN_STARTED',
    'SECURITY_SCAN_STARTED',
    'BUILD_STARTED',
    'BUILDING',
  ]);

  async notifyNotificationCreated(
    title: string,
    message: string,
    type: string,
    miniAppName?: string,
    customChatIds: string[] = [],
    metadata?: TelegramCardMetadata,
  ) {
    const normalizedType = String(type || '').trim().toUpperCase();
    if (
      process.env.TELEGRAM_VERBOSE_NOTIFICATIONS !== 'true' &&
      TelegramService.MUTED_PROGRESS_TYPES.has(normalizedType)
    ) {
      this.logger.debug(
        `Skipping noisy Telegram progress alert (${normalizedType}) for ${miniAppName || 'MiniApp'}`,
      );
      return;
    }

    const { text, buttons } = TelegramCardHelper.buildRichCard(
      title,
      message,
      type,
      miniAppName,
      metadata,
      this.backofficeBaseUrl,
    );

    let allowButtons = true;
    if (this.settingsService) {
      try {
        const timing = await this.settingsService.getPipelineTiming();
        if (timing && timing.enableTelegramActionButtons === false) {
          allowButtons = false;
        }
      } catch {
        // Ignore settings lookup failure
      }
    }

    const finalButtons = allowButtons ? buttons : undefined;
    const dispatched = new Set<string>();

    const targetList = [...customChatIds];
    if (this.defaultChatId) {
      targetList.push(this.defaultChatId);
    }

    const dispatchedChats: string[] = [];
    for (const rawChatId of targetList) {
      if (!rawChatId) continue;
      const splitChatIds = String(rawChatId)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const chatId of splitChatIds) {
        if (chatId && !dispatched.has(chatId)) {
          // Debounce duplicate TEST_BUILD_READY cards per chat within 5 minutes
          if (type === 'TEST_BUILD_READY') {
            const rawVer = String(metadata?.version || metadata?.releaseVersion || 'latest');
            const cardKey = `${chatId}:${rawVer}`;
            const lastSent = TelegramService.dispatchedBuildCardCache.get(cardKey);
            if (lastSent && Date.now() - lastSent < 300_000) {
              this.logger.debug(
                `Skipping duplicate TEST_BUILD_READY card to chat ${chatId} for version ${rawVer}`,
              );
              continue;
            }
            TelegramService.dispatchedBuildCardCache.set(cardKey, Date.now());
          }

          dispatched.add(chatId);
          dispatchedChats.push(chatId);
          await this.sendMessage(text, chatId, 'HTML', finalButtons);
        }
      }
    }

    // When a build is ready, deliver the APK binary directly into the Telegram chats.
    // A release card carries the release APK (from apk-releases), never a test APK.
    // Found on prod: release builds sent only the text card, no file.
    const isReleaseCard = metadata?.miniAppSet === 'release';
    if (type === 'TEST_BUILD_READY') {
      const rawVer = String(
        metadata?.version || metadata?.releaseVersion || 'v0.2.4',
      );
      const version = rawVer.startsWith('v') ? rawVer : `v${rawVer}`;
      const backofficeBase = this.backofficeBaseUrl.replace(/\/+$/, '');
      const rawApkUrl =
        String(metadata?.apkUrl || '') ||
        (isReleaseCard
          ? `${backofficeBase}/api/download-apk?type=release&version=${encodeURIComponent(version)}&appName=superapp`
          : `${backofficeBase}/api/download-apk/superapp-test-${version}.apk`);
      const resolvedName = miniAppName || 'SuperApp';
      for (const chatId of dispatchedChats) {
        // Enforce single APK document upload per chat per version (10 minute debounce)
        const apkKey = `${chatId}:${isReleaseCard ? 'release' : 'test'}:${version}`;
        const lastSent = TelegramService.dispatchedBuildApkCache.get(apkKey);
        if (lastSent && Date.now() - lastSent < 600_000) {
          this.logger.log(
            `Skipping duplicate APK delivery to chat ${chatId} for ${version} (already dispatched within 10 min)`,
          );
          continue;
        }
        TelegramService.dispatchedBuildApkCache.set(apkKey, Date.now());

        void this.sendApkDocument(
          chatId,
          rawApkUrl,
          version,
          resolvedName,
          isReleaseCard ? 'release' : 'test',
        )
          .then((sent) => {
            if (!sent) {
              TelegramService.dispatchedBuildApkCache.delete(apkKey);
            }
          })
          .catch((err: unknown) => {
            TelegramService.dispatchedBuildApkCache.delete(apkKey);
            const errMsg = err instanceof Error ? err.message : String(err);
            this.logger.debug(
              `Could not attach APK document to chat ${chatId}: ${errMsg}`,
            );
          });
      }
    }
  }

  async sendApkDocument(
    chatId: string,
    apkUrlOrPath: string,
    version: string,
    appName: string,
    kind: 'test' | 'release' = 'test',
  ): Promise<boolean> {
    if (!this.isEnabled || !this.botToken || !chatId) return false;
    return TelegramApiHelper.sendApkDocument(
      this.botToken,
      chatId,
      apkUrlOrPath,
      version,
      appName,
      this.logger,
      kind,
    );
  }
}
