import { isPgUuid } from '../../../common/utils/uuid.util';
import { Repository } from 'typeorm';
import { Identity } from '../../../identities/entities/identity.entity';
import { MiniApp } from '../../../miniapps/entities/miniapp.entity';
import { SettingsService } from '../../../settings/settings.service';
import { TelegramApiHelper } from './telegram-api.helper';
import {
  TelegramGroupAssociation,
  TelegramGroupItem,
  TelegramRecentChat,
  TelegramReassignResult,
  TelegramAssignAppResult,
  TelegramCleanupResult,
  TelegramDiscoveredGroup,
  TelegramLogger,
} from './telegram.types';
import { persistAppVersions } from '../../../miniapps/versions/miniapp-versions.service';

export class TelegramGroupHelper {
  /**
   * Aggregates and live-validates all Telegram groups associated with the user, mini-apps, and bot activity
   */
  static async getUserTelegramGroups(
    userId?: string,
    userRepository?: Repository<Identity>,
    miniAppRepository?: Repository<MiniApp>,
    settingsService?: SettingsService,
    botToken?: string,
    botId?: number | null,
    defaultChatId?: string,
    logger?: TelegramLogger,
    includeDiscovered = false,
  ): Promise<TelegramGroupItem[]> {
    const groupsMap = new Map<string, TelegramGroupItem>();

    let dbUser: Identity | null = null;
    if (userId && userRepository) {
      dbUser = await userRepository.findOne({
        where: { id: userId },
        relations: { staffProfile: { role: true } },
      });
    }

    // 1. User's saved profile team chat ID (only if it is a group/channel ID, not a personal DM)
    const profileTeamChatId = dbUser?.teamTelegramChatId?.trim() || undefined;
    if (profileTeamChatId) {
      groupsMap.set(profileTeamChatId, {
        id: profileTeamChatId,
        title: 'User Default Team Channel',
        type: 'group',
        isLive: true,
        isDefaultProfileChat: true,
        associatedWith: [
          {
            type: 'PROFILE',
            name: `${dbUser?.name || 'Account'} Team Channel`,
            label: 'Default Account Channel',
          },
        ],
      });
    }

    // 2. Scan only the MiniApps owned by this user. Telegram settings are
    // personal: never expose groups that belong to another user's apps.
    let miniApps: MiniApp[] = [];
    if (miniAppRepository) {
      const where = ownedAppScope(userId);
      miniApps = where === null ? [] : await miniAppRepository.find({ where });
    }

    for (const app of miniApps) {
      const targetTeamChat =
        app.alertTelegramChatId || (app as any).teamTelegramChatId;
      if (targetTeamChat && targetTeamChat.trim()) {
        const rawIds = targetTeamChat
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        for (const chatId of rawIds) {
          const appAssoc: TelegramGroupAssociation = {
            type: 'MINIAPP',
            id: app.id,
            name: app.name,
            appId: app.appId,
            status: (app as { status?: string }).status || app.lifecycleStatus,
            category: app.tagline || (app as any).category,
            logo: app.logo,
            label: `MiniApp: ${app.name}`,
          };

          const existing = groupsMap.get(chatId);
          if (existing) {
            if (!existing.associatedWith.some((a) => a.id === app.id)) {
              existing.associatedWith.push(appAssoc);
            }
          } else {
            groupsMap.set(chatId, {
              id: chatId,
              title: `${app.name} Channel`,
              type: 'group',
              isLive: true,
              associatedWith: [appAssoc],
            });
          }
        }
      }
    }

    // 3. Enrich only groups already linked to this user from the cache.
    // The cache is shared across the platform, so it must never add another
    // user's group to this user's list.
    if (settingsService) {
      try {
        const cached = await settingsService.getSetting<
          TelegramDiscoveredGroup[]
        >('TELEGRAM_DISCOVERED_GROUPS', []);
        if (Array.isArray(cached)) {
          for (const g of cached) {
            if (!g?.id) continue;
            const existing = groupsMap.get(g.id);
            if (!existing) continue;
            if (g.title) existing.title = g.title;
            if (g.type) existing.type = g.type;
          }
        }
      } catch (cErr: unknown) {
        const msg = cErr instanceof Error ? cErr.message : String(cErr);
        logger?.warn?.(`Failed to load cached Telegram groups: ${msg}`);
      }
    }

    // 4. Scan recent updates from Telegram bot (with explicit allowed_updates)
    if (botToken) {
      try {
        const updates = await TelegramApiHelper.fetchUpdates(botToken);
        let newlyFound = false;
        for (const update of updates) {
          const myChatMember = update.my_chat_member;
          const chat =
            update.message?.chat ||
            myChatMember?.chat ||
            update.channel_post?.chat;
          if (
            chat &&
            (chat.type === 'group' ||
              chat.type === 'supergroup' ||
              chat.type === 'channel')
          ) {
            const chatId = chat.id.toString();
            const memberStatus = myChatMember?.new_chat_member?.status;
            if (memberStatus === 'left' || memberStatus === 'kicked') {
              continue;
            }
            const existing = groupsMap.get(chatId);
            if (existing) {
              if (chat.title) existing.title = chat.title;
              if (chat.type) existing.type = chat.type;
            } else {
              // Bot updates are global. Add a newly discovered chat only when
              // this user's connected Telegram account is a member of it.
              const userTelegramId = dbUser?.telegramChatId?.trim();
              if (!userTelegramId || !/^\d+$/.test(userTelegramId)) {
                continue;
              }
              const userIsMember = await TelegramApiHelper.isUserInChat(
                botToken,
                chatId,
                userTelegramId,
              );
              if (!userIsMember) continue;

              newlyFound = true;
              groupsMap.set(chatId, {
                id: chatId,
                title: chat.title || 'Discovered Telegram Group',
                type: chat.type,
                isLive: true,
                associatedWith: [
                  {
                    type: 'BOT_SCAN',
                    label: 'Discovered from Bot Activity',
                  },
                ],
              });
            }
          }
        }

        if (newlyFound && settingsService) {
          const allCached = Array.from(groupsMap.values()).map((g) => ({
            id: g.id,
            title: g.title,
            type: g.type,
            associatedWith: g.associatedWith,
            lastDiscoveredAt: new Date().toISOString(),
          }));
          settingsService
            .setSetting(
              'TELEGRAM_DISCOVERED_GROUPS',
              allCached,
              'Persistently discovered Telegram groups and channels',
            )
            .catch(() => {
              /* ignore */
            });
        }
      } catch (err) {
        logger?.warn?.('Failed to query Telegram getUpdates for groups:', err);
      }
    }

    // 5. Default platform operations channel (if set in env): platform admin only
    if (defaultChatId && dbUser?.staffProfile?.role?.name === 'SUPER_ADMIN') {
      const defaultId = defaultChatId.trim();
      const existing = groupsMap.get(defaultId);
      if (existing) {
        if (!existing.associatedWith.some((a) => a.type === 'SUPER_APP')) {
          existing.associatedWith.push({
            type: 'SUPER_APP',
            label: 'Platform Operations Channel (Default)',
          });
        }
      } else {
        groupsMap.set(defaultId, {
          id: defaultId,
          title: 'Platform Operations Channel',
          type: 'group',
          isLive: true,
          associatedWith: [
            {
              type: 'SUPER_APP',
              label: 'Platform Operations Channel (Default)',
            },
          ],
        });
      }
    }

    // 6. Live-validate all candidate groups in parallel via Telegram getChat API
    if (!botToken) {
      return Array.from(groupsMap.values());
    }

    const entries = Array.from(groupsMap.entries());
    const validationResults = await Promise.allSettled(
      entries.map(async ([chatId, group]) => {
        const check = await TelegramApiHelper.validateChat(
          botToken,
          botId ?? null,
          chatId,
          logger,
        );
        return { chatId, group, check };
      }),
    );

    const resultList: TelegramGroupItem[] = [];
    const invalidOrPrivateChatIds = new Set<string>();
    for (const val of validationResults) {
      if (val.status === 'fulfilled') {
        const { chatId, group, check } = val.value;
        const isLinkedToMiniApp = group.associatedWith.some(
          (a) => a.type === 'MINIAPP',
        );
        if (check.isValid) {
          // Exclude 1-on-1 personal DM chats from Team Channels unless explicitly linked to a MiniApp
          if (check.type === 'private' && !isLinkedToMiniApp) {
            invalidOrPrivateChatIds.add(chatId);
            continue;
          }
          const belongsToUser =
            group.isDefaultProfileChat ||
            isLinkedToMiniApp ||
            includeDiscovered;
          if (!belongsToUser) {
            continue;
          }
          resultList.push({
            ...group,
            id: chatId,
            title: check.title || group.title,
            type: check.type || group.type,
            isLive: true,
          });
        } else {
          invalidOrPrivateChatIds.add(chatId);
          // Keep an inaccessible/deleted group when it is the user's saved
          // team channel or when MiniApps still point to it, so the UI can
          // explain the problem and let the user replace or unlink it.
          if (isLinkedToMiniApp || group.isDefaultProfileChat) {
            resultList.push({
              ...group,
              id: chatId,
              isLive: false,
              error:
                check.error ||
                'Group chat is inaccessible or was deleted on Telegram',
            });
          } else {
            logger?.debug?.(
              `Excluding non-existent Telegram group ${chatId} (${group.title}): ${check.error}`,
            );
          }
        }
      }
    }

    // Prune deleted/inaccessible or private chats from TELEGRAM_DISCOVERED_GROUPS cache
    if (settingsService && invalidOrPrivateChatIds.size > 0) {
      try {
        const cached = await settingsService.getSetting<
          TelegramDiscoveredGroup[]
        >('TELEGRAM_DISCOVERED_GROUPS', []);
        if (Array.isArray(cached)) {
          const pruned = cached.filter(
            (g) => g?.id && !invalidOrPrivateChatIds.has(g.id),
          );
          if (pruned.length !== cached.length) {
            await settingsService.setSetting(
              'TELEGRAM_DISCOVERED_GROUPS',
              pruned,
              'Persistently discovered Telegram groups and channels',
            );
          }
        }
      } catch {
        // Ignore cache prune error
      }
    }

    return resultList;
  }

  /**
   * Retrieves recent direct contacts and groups who interacted with the bot for Auto-Detection
   */
  static async getRecentBotChats(
    userRepository?: Repository<Identity>,
    settingsService?: SettingsService,
    botToken?: string,
    logger?: TelegramLogger,
    defaultChatId?: string,
  ): Promise<TelegramRecentChat[]> {
    const contactsMap = new Map<string, TelegramRecentChat>();

    if (settingsService) {
      try {
        const cached = await settingsService.getSetting<
          TelegramDiscoveredGroup[]
        >('TELEGRAM_DISCOVERED_GROUPS', []);
        if (Array.isArray(cached)) {
          for (const g of cached) {
            if (g?.id && !contactsMap.has(g.id)) {
              contactsMap.set(g.id, {
                chatId: g.id,
                type: (g.type as TelegramRecentChat['type']) || 'group',
                name: g.title || 'Saved Telegram Group',
                lastActive:
                  g.lastDiscoveredAt || g.savedAt || new Date().toISOString(),
                isDirectUser: g.type === 'private',
              });
            }
          }
        }
      } catch {
        // Ignore setting lookup failure
      }
    }

    if (botToken) {
      try {
        const updates = await TelegramApiHelper.fetchUpdates(botToken);
        for (const update of [...updates].reverse()) {
          const msg =
            update.message || update.channel_post || update.my_chat_member;
          const chat = msg?.chat;
          const from =
            msg && 'from' in msg
              ? (msg as { from?: { username?: string } }).from
              : update.message?.from;
          if (chat && chat.id) {
            const chatId = chat.id.toString();
            if (!contactsMap.has(chatId)) {
              const isPrivate = chat.type === 'private';
              const displayName = isPrivate
                ? [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
                  chat.username ||
                  'Telegram User'
                : chat.title || 'Telegram Group';

              contactsMap.set(chatId, {
                chatId,
                type: chat.type,
                name: displayName,
                username: chat.username || from?.username || undefined,
                lastActive:
                  msg && 'date' in msg && typeof msg.date === 'number'
                    ? new Date(msg.date * 1000).toISOString()
                    : new Date().toISOString(),
                isDirectUser: isPrivate,
              });
            }
          }
        }
      } catch (err) {
        logger?.warn?.(
          'Failed to query getUpdates for getRecentBotChats:',
          err,
        );
      }
    }

    // Include platform default operations channel if configured
    if (
      defaultChatId &&
      defaultChatId.trim() &&
      !contactsMap.has(defaultChatId.trim())
    ) {
      contactsMap.set(defaultChatId.trim(), {
        chatId: defaultChatId.trim(),
        type: 'group',
        name: 'Platform Operations Channel (Default)',
        lastActive: new Date().toISOString(),
        isDirectUser: false,
      });
    }

    // Also include existing users with saved Telegram credentials
    if (userRepository) {
      try {
        const existingUsers = await userRepository.find({ where: {} });
        for (const u of existingUsers) {
          if (u.telegramChatId && !contactsMap.has(u.telegramChatId)) {
            contactsMap.set(u.telegramChatId, {
              chatId: u.telegramChatId,
              type: 'private',
              name: u.name || 'Registered Operator',
              username: u.telegramUsername || undefined,
              lastActive: u.updatedAt ? u.updatedAt.toISOString() : undefined,
              isDirectUser: true,
            });
          }
        }
      } catch {
        // Ignore user lookup failure
      }
    }

    return Array.from(contactsMap.values());
  }

  /**
   * Persistently records a discovered or verified Telegram group into SettingsService
   */
  static async persistDiscoveredGroup(
    settingsService: SettingsService | undefined,
    chatId: string,
    title?: string,
    type: string = 'group',
    logger?: TelegramLogger,
  ): Promise<void> {
    if (!settingsService || !chatId) return;
    try {
      const existing = await settingsService.getSetting<
        TelegramDiscoveredGroup[]
      >('TELEGRAM_DISCOVERED_GROUPS', []);
      const list = Array.isArray(existing) ? [...existing] : [];
      const idx = list.findIndex((g) => g.id === chatId);
      if (idx >= 0) {
        if (title) list[idx].title = title;
        if (type) list[idx].type = type;
        list[idx].lastVerifiedAt = new Date().toISOString();
      } else {
        list.push({
          id: chatId,
          title: title || 'Verified Telegram Channel',
          type,
          associatedWith: [
            { type: 'BOT_SCAN', label: 'Verified Telegram Channel' },
          ],
          savedAt: new Date().toISOString(),
          lastVerifiedAt: new Date().toISOString(),
        });
      }
      await settingsService.setSetting(
        'TELEGRAM_DISCOVERED_GROUPS',
        list,
        'Persistently discovered Telegram groups and channels',
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger?.warn?.(`Failed to persist Telegram group ${chatId}: ${msg}`);
    }
  }

  /**
   * Reassigns all MiniApps (and optionally user profile) from an old group ID to a new group ID
   */
  static async reassignTelegramGroup(
    oldChatId: string,
    newChatId: string | null,
    userId: string | undefined,
    userRepository: Repository<Identity>,
    miniAppRepository: Repository<MiniApp>,
  ): Promise<TelegramReassignResult> {
    if (!oldChatId) {
      return {
        success: false,
        updatedCount: 0,
        message: 'Old Chat ID is required.',
      };
    }

    const trimmedOld = oldChatId.trim();
    const trimmedNew = newChatId?.trim() || null;

    let updatedCount = 0;

    let userApps: MiniApp[] = [];
    if (userId) {
      const user = await userRepository.findOne({
        where: { id: userId },
        relations: { staffProfile: { role: true } },
      });
      const where = ownedAppScope(userId);
      userApps = where === null ? [] : await miniAppRepository.find({ where });

      // Update the user's default team channel if matching
      if (user && user.teamTelegramChatId?.trim() === trimmedOld) {
        user.teamTelegramChatId = trimmedNew || null;
        await userRepository.save(user);
      }
    } else {
      userApps = await miniAppRepository.find();
    }

    for (const app of userApps) {
      const pendingRev = app.pendingRevision as
        | { teamTelegramChatId?: string | null; [key: string]: unknown }
        | null
        | undefined;
      const currentChatId =
        app.alertTelegramChatId ||
        (app as any).teamTelegramChatId ||
        pendingRev?.teamTelegramChatId;
      if (!currentChatId) continue;
      const ids: string[] = currentChatId
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (ids.includes(trimmedOld)) {
        if (trimmedNew) {
          const updatedIds = Array.from(
            new Set(ids.map((id) => (id === trimmedOld ? trimmedNew : id))),
          );
          app.alertTelegramChatId = updatedIds.join(',');
          (app as any).teamTelegramChatId = updatedIds.join(',');
          if (pendingRev) {
            pendingRev.teamTelegramChatId = updatedIds.join(',');
            app.pendingRevision = pendingRev;
          }
        } else {
          const remainingIds = ids.filter((id) => id !== trimmedOld);
          const finalVal =
            remainingIds.length > 0 ? remainingIds.join(',') : null;
          // Use null, not undefined: TypeORM skips undefined on save() and
          // would leave the old chat ID in the database.
          app.alertTelegramChatId = finalVal;
          (app as any).teamTelegramChatId = finalVal;
          if (pendingRev) {
            pendingRev.teamTelegramChatId = finalVal;
            app.pendingRevision = pendingRev;
          }
        }
        await miniAppRepository.save(app);
        await persistAppVersions(miniAppRepository, app);
        updatedCount++;
      }
    }

    const actionText = trimmedNew
      ? `reassigned to "${trimmedNew}"`
      : 'unlinked';
    return {
      success: true,
      updatedCount,
      message: `Successfully ${actionText} for ${updatedCount} MiniApp(s).`,
    };
  }

  /**
   * Assigns or moves a specific MiniApp to a new Telegram group ID (or clear if null)
   */
  static async assignMiniAppToGroup(
    miniAppId: string,
    newChatId: string | null,
    userId: string | undefined,
    userRepository: Repository<Identity>,
    miniAppRepository: Repository<MiniApp>,
  ): Promise<TelegramAssignAppResult> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        miniAppId,
      );
    const app = isUuid
      ? await miniAppRepository.findOne({ where: { id: miniAppId } })
      : await miniAppRepository.findOne({
          where: [
            ...(isPgUuid(miniAppId) ? [{ id: miniAppId }] : []),
            { appId: miniAppId },
          ],
        });

    if (!app) {
      return { success: false, message: `MiniApp "${miniAppId}" not found.` };
    }

    if (userId) {
      const user = await userRepository.findOne({
        where: { id: userId },
        relations: { staffProfile: { role: true } },
      });
      const role = user?.staffProfile?.role?.name;
      const mayModify =
        role === 'SUPER_ADMIN' ||
        (role === 'ORG_ADMIN' &&
          Boolean(user?.staffProfile?.organizationId) &&
          user?.staffProfile?.organizationId === app.organizationId) ||
        app.ownerId === userId;
      if (!mayModify) {
        return {
          success: false,
          message: 'You do not have permission to modify this MiniApp.',
        };
      }
    }

    const trimmedNew = newChatId?.trim() || null;
    app.alertTelegramChatId = trimmedNew;
    (app as any).teamTelegramChatId = trimmedNew;
    const pendingRev = app.pendingRevision as
      | { teamTelegramChatId?: string | null; [key: string]: unknown }
      | null
      | undefined;
    if (pendingRev) {
      pendingRev.teamTelegramChatId = trimmedNew || undefined;
      app.pendingRevision = pendingRev;
    }
    await miniAppRepository.save(app);
    await persistAppVersions(miniAppRepository, app);

    return {
      success: true,
      miniApp: app,
      message: trimmedNew
        ? `MiniApp "${app.name}" assigned to group ${trimmedNew} successfully!`
        : `Telegram group unlinked from MiniApp "${app.name}".`,
    };
  }

  /**
   * Counts this user's MiniApps and default team channel that still point at
   * the group. Telegram connections are personal: other users' references do
   * not keep the bot in a group for this user.
   */
  static async countChatReferences(
    chatId: string,
    userRepository: Repository<Identity>,
    miniAppRepository: Repository<MiniApp>,
    ownerUserId?: string,
  ): Promise<number> {
    const target = chatId.trim();
    if (!target) return 0;

    const users = await userRepository.find({
      where: ownerUserId
        ? { id: ownerUserId, teamTelegramChatId: target }
        : { teamTelegramChatId: target },
    });

    const apps = await miniAppRepository.find({
      where: ownerUserId ? { ownerId: ownerUserId } : {},
      select: { id: true, alertTelegramChatId: true },
    });
    const appReferences = apps.filter((app) =>
      String(app.alertTelegramChatId || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
        .includes(target),
    ).length;

    return users.length + appReferences;
  }

  /**
   * Removes a disconnected group from the shared discovered-groups cache.
   */
  static async removeDiscoveredGroup(
    settingsService: SettingsService | undefined,
    chatId: string,
  ): Promise<void> {
    if (!settingsService || !chatId) return;
    try {
      const cached = await settingsService.getSetting<
        TelegramDiscoveredGroup[]
      >('TELEGRAM_DISCOVERED_GROUPS', []);
      if (!Array.isArray(cached) || cached.length === 0) return;
      const pruned = cached.filter((g) => g?.id !== chatId);
      if (pruned.length !== cached.length) {
        await settingsService.setSetting(
          'TELEGRAM_DISCOVERED_GROUPS',
          pruned,
          'Persistently discovered Telegram groups and channels',
        );
      }
    } catch {
      // Cache cleanup is best-effort
    }
  }

  /**
   * Batch cleans up inactive / deleted groups across user's MiniApps
   */
  static async cleanupInactiveGroups(
    userGroups: TelegramGroupItem[],
    reassignFn: (
      oldChatId: string,
      newChatId: string | null,
      userId?: string,
    ) => Promise<TelegramReassignResult>,
    userId?: string,
    defaultChatId?: string,
  ): Promise<TelegramCleanupResult> {
    const deadGroups = userGroups.filter((g) => g.isLive === false);

    if (deadGroups.length === 0) {
      return {
        success: true,
        cleanedCount: 0,
        message: 'No inactive groups detected.',
      };
    }

    let fallbackChatId: string | null = null;
    const liveDefault = userGroups.find(
      (g) => g.isLive && (g.isDefaultProfileChat || g.id === defaultChatId),
    );
    if (liveDefault) {
      fallbackChatId = liveDefault.id;
    }

    let totalCleaned = 0;
    for (const dead of deadGroups) {
      const res = await reassignFn(dead.id, fallbackChatId, userId);
      totalCleaned += res.updatedCount;
    }

    return {
      success: true,
      cleanedCount: totalCleaned,
      message: fallbackChatId
        ? `Cleaned up ${deadGroups.length} inactive group(s). Migrated ${totalCleaned} MiniApp(s) to "${liveDefault?.title || fallbackChatId}".`
        : `Cleaned up ${deadGroups.length} inactive group(s) across ${totalCleaned} MiniApp(s).`,
    };
  }
}

/**
 * Telegram settings are personal. Only MiniApps owned by the current user
 * contribute groups to that user's list, regardless of role.
 */
function ownedAppScope(
  userId: string | undefined,
): Record<string, string> | null {
  return userId ? { ownerId: userId } : null;
}
