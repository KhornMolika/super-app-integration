import { isPgUuid } from '../common/utils/uuid.util';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { Identity } from '../identities/entities/identity.entity';
import { MiniApp } from '../miniapps/entities/miniapp.entity';
import { NotificationGateway } from './notification.gateway';
import { TelegramService } from './channels/telegram.service';
import { MailService } from './channels/mail.service';
import { QueryNotificationsDto } from './dto/query-notifications.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { createPaginatedResponse } from '../common/utils/pagination.util';
import { escapeLikeString } from '../common/utils/sql.util';
import { SortOrder } from '../common/dto/pagination-query.dto';

export const PLATFORM_ADMIN_ROLES = ['SUPER_ADMIN', 'PLATFORM_ADMIN'];

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private notificationRepository: Repository<Notification>,
    @InjectRepository(Identity)
    private userRepository: Repository<Identity>,
    @InjectRepository(MiniApp)
    private miniAppRepository: Repository<MiniApp>,
    private notificationGateway: NotificationGateway,
    private telegramService: TelegramService,
    private mailService: MailService,
  ) {}

  async createNotification(
    userId: string,
    title: string,
    message: string,
    type: string,
    miniAppId?: string,
    metadata?: any,
    skipTelegram = false,
    /** Which admin levels also get this on Telegram (Super Admins and the app's org admins by default). */
    telegramAdminRoles: string[] = ['SUPER_ADMIN', 'ORG_ADMIN'],
  ) {
    let saved: Notification | null = null;
    try {
      const notification = this.notificationRepository.create({
        userId,
        title,
        message,
        type,
        miniAppId,
        metadata,
      });
      saved = await this.notificationRepository.save(notification);

      // 1. Emit live WebSocket event to Backoffice UI
      this.notificationGateway.emitNotification({
        type: 'notification.created',
        data: saved,
      });
    } catch (dbErr: any) {
      this.logger.warn(
        `Could not persist notification record in DB: ${dbErr.message}`,
      );
    }

    // 2. Dispatch Telegram rich cards to MA Manager, MiniApp Team Group & SA Admins
    if (!skipTelegram) {
      try {
        const targetChatIds: string[] = [];

        // Check target user's personal Telegram & team chat
        if (userId) {
          const user = await this.userRepository.findOne({
            where: { id: userId },
            relations: { staffProfile: { role: true } },
          });
          if (
            user?.telegramChatId &&
            !targetChatIds.includes(user.telegramChatId)
          ) {
            targetChatIds.push(user.telegramChatId);
          }
          if (
            user?.teamTelegramChatId &&
            !targetChatIds.includes(user.teamTelegramChatId)
          ) {
            targetChatIds.push(user.teamTelegramChatId);
          }
        }

        // Check MiniApp team Telegram group & owner's Telegram
        let miniAppName: string | undefined;
        let appEntity: MiniApp | null = null;
        if (miniAppId) {
          const isUuid =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              miniAppId,
            );
          appEntity = isUuid
            ? await this.miniAppRepository.findOne({
                where: { id: miniAppId },
                relations: { owner: true },
              })
            : await this.miniAppRepository.findOne({
                where: [
                  ...(isPgUuid(miniAppId) ? [{ id: miniAppId }] : []),
                  { appId: miniAppId },
                ],
                relations: { owner: true },
              });

          if (appEntity) {
            miniAppName = appEntity.name;
            const groupChatId =
              appEntity.alertTelegramChatId ||
              (appEntity as any).teamTelegramChatId ||
              appEntity.pendingRevision?.teamTelegramChatId;
            if (groupChatId) {
              const splitIds = groupChatId
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              for (const cId of splitIds) {
                if (!targetChatIds.includes(cId)) {
                  targetChatIds.push(cId);
                }
              }
            }
            if (
              appEntity.owner?.telegramChatId &&
              !targetChatIds.includes(appEntity.owner.telegramChatId)
            ) {
              targetChatIds.push(appEntity.owner.telegramChatId);
            }
          }
        }

        // Check explicit metadata team chat ID
        if (metadata?.teamTelegramChatId) {
          const splitMetaIds = String(metadata.teamTelegramChatId)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          for (const mId of splitMetaIds) {
            if (!targetChatIds.includes(mId)) {
              targetChatIds.push(mId);
            }
          }
        }

        // Check Super Admins & Platform Admins personal Telegram and Ops Group
        const allUsers = await this.userRepository.find({
          relations: { staffProfile: { role: true } },
        });
        // Super Admins always; organization admins only for their own org's apps
        const adminUsers = allUsers.filter((u) =>
          adminReaches(u, telegramAdminRoles, appEntity?.organizationId),
        );

        for (const admin of adminUsers) {
          if (
            admin.telegramChatId &&
            !targetChatIds.includes(admin.telegramChatId)
          ) {
            targetChatIds.push(admin.telegramChatId);
          }
        }

        const mergedMeta = {
          miniAppId,
          miniAppName,
          appId: appEntity?.appId,
          ...(metadata || {}),
        };

        await this.telegramService.notifyNotificationCreated(
          title,
          message,
          type,
          miniAppName,
          targetChatIds,
          mergedMeta,
        );
      } catch (err: any) {
        this.logger.warn(`Failed to deliver Telegram alert: ${err.message}`);
      }
    }

    return saved;
  }

  /**
   * Broadcasts an administrative alert to all Super Admins & Admins
   * (In-App DB, Live WebSockets, and Telegram Channels)
   */
  async notifyAdmins(
    title: string,
    message: string,
    type: string,
    miniAppId?: string,
    metadata?: any,
    options?: {
      roles?: string[];
      /** In-app only: Telegram was already sent for this event (e.g. via the owner's notification). */
      skipTelegram?: boolean;
      /** Users already told about this event (e.g. the owner). */
      excludeUserIds?: Array<string | null | undefined>;
    },
  ) {
    try {
      const roleNames = options?.roles ?? ['SUPER_ADMIN', 'ORG_ADMIN'];
      const excluded = new Set((options?.excludeUserIds || []).filter(Boolean) as string[]);
      const allUsers = await this.userRepository.find({
        relations: { staffProfile: { role: true } },
      });
      // Organization admins hear only about their own organization's apps
      const appOrgId = miniAppId
        ? (
            await this.miniAppRepository.findOne({
              where: isPgUuid(miniAppId) ? { id: miniAppId } : { appId: miniAppId },
            })
          )?.organizationId
        : undefined;
      const admins = allUsers.filter(
        (u) => !excluded.has(u.id) && adminReaches(u, roleNames, appOrgId),
      );

      // An explicit role filter reaches only those roles; nobody else is
      // told instead.
      const targets =
        admins.length > 0 || options?.roles
          ? admins
          : allUsers.length > 0
            ? [allUsers[0]]
            : [];

      for (let i = 0; i < targets.length; i++) {
        await this.createNotification(
          targets[i].id,
          title,
          message,
          type,
          miniAppId,
          metadata,
          // One Telegram fan-out for the whole broadcast, limited to these roles
          Boolean(options?.skipTelegram) || i > 0,
          roleNames,
        );
      }
    } catch (err: any) {
      this.logger.error(
        `Failed to dispatch admin notification: ${err.message}`,
      );
    }
  }

  private async isPlatformAdminUser(userId: string): Promise<boolean> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: { staffProfile: { role: true } },
    });
    if (!user) return false;
    return adminReaches(user, PLATFORM_ADMIN_ROLES, undefined);
  }

  private static isPlatformOnlyNotification(n: Pick<Notification, 'type' | 'title'>): boolean {
    const type = (n.type || '').toUpperCase();
    if (
      type === 'TEST_BUILD_READY' ||
      type.startsWith('STORE_PUBLISH_') ||
      type === 'MINIAPP_ARCHIVE_REQUESTED' ||
      type === 'MINIAPP_ROLLBACK_REQUESTED'
    ) {
      return true;
    }
    const title = n.title || '';
    return (
      title.startsWith('SuperApp ') ||
      title.startsWith('🚀 SuperApp ') ||
      title.startsWith('🚨 SuperApp ') ||
      title.includes('Test Build') ||
      title.includes('Release Build') ||
      title.includes('Store Publish')
    );
  }

  async findByUserId(
    userId: string,
    query?: QueryNotificationsDto,
  ): Promise<PaginatedResult<Notification> | Notification[]> {
    if (!userId) {
      return query
        ? createPaginatedResponse([], 0, query.page ?? 1, query.limit ?? 20)
        : [];
    }

    const canSeePlatformAlerts = await this.isPlatformAdminUser(userId);

    if (!query) {
      const rows = await this.notificationRepository.find({
        where: { userId },
        relations: { miniApp: true },
        order: { createdAt: 'DESC' },
        take: 100,
      });
      return canSeePlatformAlerts
        ? rows
        : rows.filter((r) => !NotificationsService.isPlatformOnlyNotification(r));
    }

    const {
      page = 1,
      limit = 20,
      search,
      isRead,
      type,
      sortBy = 'createdAt',
      sortOrder = SortOrder.DESC,
    } = query;

    const qb = this.notificationRepository
      .createQueryBuilder('notification')
      .leftJoinAndSelect('notification.miniApp', 'miniApp')
      .where('notification.userId = :userId', { userId });

    if (!canSeePlatformAlerts) {
      qb.andWhere(
        `UPPER(notification.type) NOT IN ('TEST_BUILD_READY', 'STORE_PUBLISH_STARTED', 'STORE_PUBLISH_SUCCEEDED', 'STORE_PUBLISH_FAILED', 'MINIAPP_ARCHIVE_REQUESTED', 'MINIAPP_ROLLBACK_REQUESTED')`,
      );
      qb.andWhere(
        `notification.title NOT LIKE 'SuperApp %' AND notification.title NOT LIKE '🚀 SuperApp %' AND notification.title NOT LIKE '🚨 SuperApp %' AND notification.title NOT LIKE '%Test Build%' AND notification.title NOT LIKE '%Release Build%' AND notification.title NOT LIKE '%Store Publish%'`,
      );
    }

    if (isRead !== undefined) {
      qb.andWhere('notification.isRead = :isRead', { isRead });
    }

    if (type && type !== 'all' && type !== 'ALL') {
      qb.andWhere('LOWER(notification.type) = LOWER(:type)', { type });
    }

    if (search?.trim()) {
      const sanitized = escapeLikeString(search.trim());
      qb.andWhere(
        '(notification.title ILIKE :search OR notification.message ILIKE :search OR miniApp.name ILIKE :search)',
        { search: `%${sanitized}%` },
      );
    }

    const sortColumns: Record<string, string> = {
      createdAt: 'notification.createdAt',
      type: 'notification.type',
    };
    const orderColumn = sortColumns[sortBy] || 'notification.createdAt';
    const direction = sortOrder === SortOrder.ASC ? 'ASC' : 'DESC';

    qb.orderBy(orderColumn, direction).addOrderBy('notification.id', 'ASC');
    qb.skip((page - 1) * limit).take(limit);

    const [items, totalItems] = await qb.getManyAndCount();
    return createPaginatedResponse(items, totalItems, page, limit);
  }

  async findById(id: string, userId?: string): Promise<Notification | null> {
    return this.notificationRepository.findOne({
      where: userId ? { id, userId } : { id },
      relations: { miniApp: true },
    });
  }

  async markAsRead(id: string, userId?: string): Promise<{ success: boolean }> {
    await this.notificationRepository.update(
      userId ? { id, userId } : { id },
      { isRead: true },
    );
    return { success: true };
  }

  async markAllAsRead(userId?: string): Promise<{ success: boolean }> {
    if (!userId) {
      return { success: true };
    }
    await this.notificationRepository.update(
      { userId, isRead: false },
      { isRead: true },
    );
    return { success: true };
  }

  async delete(id: string, userId?: string): Promise<{ success: boolean }> {
    await this.notificationRepository.delete(userId ? { id, userId } : { id });
    return { success: true };
  }

  async markBulkAsRead(
    ids: string[],
    userId?: string,
  ): Promise<{ success: boolean; updatedCount: number }> {
    if (!ids || ids.length === 0) {
      return { success: true, updatedCount: 0 };
    }
    const result = await this.notificationRepository.update(
      userId ? { id: In(ids), userId } : { id: In(ids) },
      { isRead: true },
    );
    return { success: true, updatedCount: result.affected || 0 };
  }

  async deleteBulk(
    ids: string[],
    userId?: string,
  ): Promise<{ success: boolean; deletedCount: number }> {
    if (!ids || ids.length === 0) {
      return { success: true, deletedCount: 0 };
    }
    const result = await this.notificationRepository.delete(
      userId ? { id: In(ids), userId } : { id: In(ids) },
    );
    return { success: true, deletedCount: result.affected || 0 };
  }

  async findAnnouncements(): Promise<Notification[]> {
    return this.notificationRepository.find({
      where: [
        { type: 'ANNOUNCEMENT' },
        { type: 'PLATFORM_ANNOUNCEMENT' },
        { type: 'SYSTEM_UPDATE' },
      ],
      order: { createdAt: 'DESC' },
      take: 20,
    });
  }

  async findUnreadAnnouncements(
    userId: string,
  ): Promise<{ count: number; items: Notification[] }> {
    if (!userId) {
      return { count: 0, items: [] };
    }
    const items = await this.notificationRepository.find({
      where: [
        { type: 'ANNOUNCEMENT', isRead: false, userId },
        { type: 'PLATFORM_ANNOUNCEMENT', isRead: false, userId },
      ],
      order: { createdAt: 'DESC' },
      take: 10,
    });
    return { count: items.length, items };
  }

  emitStageUpdate(data: any) {
    this.notificationGateway.emitStageUpdate(data);
  }

  emitBuildStageUpdate(data: any) {
    this.notificationGateway.emitBuildStageUpdate(data);
  }

  emitBuildCompleted(data: any) {
    this.notificationGateway.emitBuildCompleted(data);
  }

  emitSandboxBuildUpdated(data: any) {
    this.notificationGateway.emitSandboxBuildUpdated(data);
  }

  emitSuperAppWebUpdated(data: any) {
    this.notificationGateway.emitSuperAppWebUpdated(data);
  }
}

/**
 * Whether an admin notification for an app of `appOrgId` reaches user `u`:
 * platform admins (SUPER_ADMIN, PLATFORM_ADMIN) always; ORG_ADMIN only when the app belongs to
 * their organization, never for alerts without an app.
 */
function adminReaches(
  u: Identity,
  roleNames: string[],
  appOrgId: string | null | undefined,
): boolean {
  const rList: any[] =
    (u as any).roles || (u.staffProfile?.role ? [u.staffProfile.role] : []);
  const names = rList
    .map((r: any) => (typeof r === 'string' ? r : r?.name))
    .filter(Boolean)
    .map((n: string) => n.toUpperCase());
  // Role levels. Organization admins are ORG_ADMIN only.
  const PLATFORM = ['SUPER_ADMIN', 'PLATFORM_ADMIN'];
  const ORG = ['ORG_ADMIN'];
  const wantsPlatform = roleNames.some((r) => PLATFORM.includes(r));
  const wantsOrg = roleNames.some((r) => ORG.includes(r));
  if (wantsPlatform && names.some((n) => PLATFORM.includes(n))) {
    return true;
  }
  if (wantsOrg && names.some((n) => ORG.includes(n))) {
    return Boolean(appOrgId && u.staffProfile?.organizationId === appOrgId);
  }
  return names.some(
    (n) => !ORG.includes(n) && !PLATFORM.includes(n) && roleNames.includes(n),
  );
}
