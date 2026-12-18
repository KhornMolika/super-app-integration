import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  Notification,
  NotificationAudience,
  NotificationEntityType,
} from './entities/notification.entity';
import {
  AnnouncementTargetType,
  CreateAnnouncementDto,
} from './dto/create-announcement.dto';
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

export interface NotificationContext {
  organizationId?: string | null;
  entityType?: NotificationEntityType;
  entityId?: string;
}

export interface AdminNotificationOptions {
  roles?: string[];
  /** Explicit organization scope for org admins (falls back to MiniApp org). */
  organizationId?: string | null;
  /** Override the derived audience when a caller has a specific bucket. */
  audience?: NotificationAudience;
  /** In-app only: Telegram was already sent for this event. */
  skipTelegram?: boolean;
  /** Users already told about this event (e.g. the owner). */
  excludeUserIds?: Array<string | null | undefined>;
  entityType?: NotificationEntityType;
  entityId?: string;
}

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

  /**
   * Creates one in-app notification for [userId] and, unless skipped, sends the
   * Telegram card to that user's personal chat only. Team/group chats are
   * opt-in via `metadata.teamTelegramChatId`; direct user alerts never fan out
   * to admins or app groups on their own.
   */
  async createNotification(
    userId: string,
    title: string,
    message: string,
    type: string,
    miniAppId?: string,
    metadata?: any,
    skipTelegram = false,
    audience: NotificationAudience = 'USER',
    context?: NotificationContext,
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
        audience,
        entityType:
          context?.entityType ?? (miniAppId ? 'MINI_APP' : null),
        entityId: context?.entityId ?? miniAppId ?? null,
        organizationId: context?.organizationId ?? null,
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

    // 2. Telegram mirrors the in-app audience: the target user (plus any
    // explicitly requested team chat in metadata).
    if (!skipTelegram) {
      try {
        const targetChatIds: string[] = [];
        if (userId) {
          const user = await this.userRepository.findOne({
            where: { id: userId },
          });
          if (user?.telegramChatId) targetChatIds.push(user.telegramChatId);
        }
        targetChatIds.push(...this.splitChatIds(metadata?.teamTelegramChatId));

        const appEntity = await this.resolveMiniAppEntity(miniAppId);
        await this.dispatchTelegramAlert(
          title,
          message,
          type,
          miniAppId,
          metadata,
          targetChatIds,
          appEntity,
        );
      } catch (err: any) {
        this.logger.warn(`Failed to deliver Telegram alert: ${err.message}`);
      }
    }

    return saved;
  }

  /**
   * Broadcasts an administrative alert to the selected admin roles.
   * In-app rows and Telegram both go only to those admin recipients:
   * - platform-only role lists get `PLATFORM_ADMINS` visibility
   * - default / mixed role lists get `APP_ADMINS` visibility (org-scoped)
   * There is no fallback recipient when no admin matches.
   */
  async notifyAdmins(
    title: string,
    message: string,
    type: string,
    miniAppId?: string,
    metadata?: any,
    options?: AdminNotificationOptions,
  ) {
    try {
      const roleNames = (
        options?.roles ?? ['SUPER_ADMIN', 'ORG_ADMIN']
      )
        .map((role) => String(role || '').toUpperCase())
        .filter(Boolean);
      const excluded = new Set(
        (options?.excludeUserIds || []).filter(Boolean) as string[],
      );
      const allUsers = await this.userRepository.find({
        relations: { staffProfile: { role: true } },
      });
      const appEntity = await this.resolveMiniAppEntity(miniAppId);
      // Organization admins hear only about their own organization's entities
      const organizationId =
        options?.organizationId !== undefined
          ? options.organizationId
          : appEntity?.organizationId ?? null;
      const admins = allUsers.filter(
        (u) =>
          !excluded.has(u.id) && adminReaches(u, roleNames, organizationId),
      );
      const audience: NotificationAudience =
        options?.audience ??
        (isPlatformOnlyRoleList(roleNames)
          ? 'PLATFORM_ADMINS'
          : miniAppId
            ? 'APP_ADMINS'
            : 'ORG_ADMINS');
      const context: NotificationContext = {
        organizationId: organizationId ?? null,
        entityType:
          options?.entityType ?? (miniAppId ? 'MINI_APP' : undefined),
        entityId: options?.entityId ?? miniAppId,
      };

      for (const admin of admins) {
        await this.createNotification(
          admin.id,
          title,
          message,
          type,
          miniAppId,
          metadata,
          true,
          audience,
          context,
        );
      }

      if (!options?.skipTelegram && admins.length > 0) {
        const targetChatIds = admins
          .map((admin) => admin.telegramChatId)
          .filter((chat): chat is string => Boolean(chat));
        await this.dispatchTelegramAlert(
          title,
          message,
          type,
          miniAppId,
          metadata,
          targetChatIds,
          appEntity,
        );
      }
    } catch (err: any) {
      this.logger.error(
        `Failed to dispatch admin notification: ${err.message}`,
      );
    }
  }

  /**
   * Publishes one platform announcement to the selected audience. Each target
   * gets a per-user row (so read/unread state is personal) with entity
   * PLATFORM_NEWS and an audience bucket matching the target type.
   */
  async publishAnnouncement(dto: CreateAnnouncementDto, actor?: any) {
    const title = String(dto.title || '').trim();
    const message = String(dto.message || '').trim();
    if (!title || !message) {
      throw new BadRequestException('Title and message are required.');
    }

    const targetType = dto.targetType || AnnouncementTargetType.ALL_STAFF;
    const roleNames = (dto.roles || [])
      .map((role) => String(role || '').trim().toUpperCase())
      .filter(Boolean);

    if (
      targetType === AnnouncementTargetType.ROLE &&
      roleNames.length === 0
    ) {
      throw new BadRequestException(
        'At least one role is required when targeting a role.',
      );
    }

    let organizationId: string | null = null;
    if (targetType === AnnouncementTargetType.ORGANIZATION) {
      organizationId = dto.organizationId?.trim() || null;
      if (!organizationId) {
        throw new BadRequestException(
          'organizationId is required when targeting an organization.',
        );
      }
    }

    const users = await this.userRepository.find({
      relations: { staffProfile: { role: true } },
    });
    const targets = users.filter((user: any) => {
      if (String(user?.status || '').toUpperCase() !== 'ACTIVE') return false;
      const staffProfile = user.staffProfile;
      if (!staffProfile) return false;
      const roleName = String(staffProfile.role?.name || '').toUpperCase();
      if (targetType === AnnouncementTargetType.ALL_STAFF) return true;
      if (targetType === AnnouncementTargetType.ROLE) {
        return roleNames.includes(roleName);
      }
      return Boolean(
        organizationId && staffProfile.organizationId === organizationId,
      );
    });

    const announcementId = randomUUID();
    const publishedAt = new Date().toISOString();
    const link = dto.link?.trim();
    const metadata = {
      announcementId,
      targetType,
      ...(roleNames.length ? { roles: roleNames } : {}),
      ...(organizationId ? { organizationId } : {}),
      ...(link ? { link, url: link } : {}),
      publishedBy: actor?.name || actor?.email || 'Platform Admin',
      publishedAt,
    };
    const audience: NotificationAudience =
      targetType === AnnouncementTargetType.ALL_STAFF
        ? 'ALL_STAFF'
        : targetType === AnnouncementTargetType.ROLE
          ? 'ROLE'
          : 'ORGANIZATION';

    for (const target of targets) {
      await this.createNotification(
        target.id,
        title,
        message,
        'PLATFORM_ANNOUNCEMENT',
        undefined,
        metadata,
        true,
        audience,
        {
          entityType: 'PLATFORM_NEWS',
          entityId: announcementId,
          organizationId,
        },
      );
    }

    return {
      success: true,
      id: announcementId,
      recipients: targets.length,
      targetType,
    };
  }

  private async resolveMiniAppEntity(
    miniAppId?: string,
  ): Promise<MiniApp | null> {
    if (!miniAppId) return null;
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        miniAppId,
      );
    return isUuid
      ? await this.miniAppRepository.findOne({
          where: { id: miniAppId },
          relations: { owner: true },
        })
      : await this.miniAppRepository.findOne({
          where: { appId: miniAppId },
          relations: { owner: true },
        });
  }

  private splitChatIds(value: unknown): string[] {
    if (!value) return [];
    return String(value)
      .split(',')
      .map((chatId) => chatId.trim())
      .filter(Boolean);
  }

  private async dispatchTelegramAlert(
    title: string,
    message: string,
    type: string,
    miniAppId: string | undefined,
    metadata: any,
    targetChatIds: string[],
    appEntity: MiniApp | null,
  ) {
    const chatIds = [
      ...new Set(
        targetChatIds.map((chatId) => String(chatId).trim()).filter(Boolean),
      ),
    ];
    if (chatIds.length === 0) return;

    const mergedMeta = {
      miniAppId,
      miniAppName: appEntity?.name,
      appId: appEntity?.appId,
      ...(metadata || {}),
    };

    await this.telegramService.notifyNotificationCreated(
      title,
      message,
      type,
      appEntity?.name,
      chatIds,
      mergedMeta,
    );
  }

  private async isPlatformAdminUser(userId: string): Promise<boolean> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      relations: { staffProfile: { role: true } },
    });
    if (!user) return false;
    return adminReaches(user, PLATFORM_ADMIN_ROLES, undefined);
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
        : rows.filter((r) => r.audience !== 'PLATFORM_ADMINS');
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
      qb.andWhere('notification.audience <> :platformAudience', {
        platformAudience: 'PLATFORM_ADMINS',
      });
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
    const notification = await this.notificationRepository.findOne({
      where: userId ? { id, userId } : { id },
      relations: { miniApp: true },
    });
    if (
      notification?.audience === 'PLATFORM_ADMINS' &&
      userId &&
      !(await this.isPlatformAdminUser(userId))
    ) {
      return null;
    }
    return notification;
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

  async findAnnouncements(userId?: string): Promise<Notification[]> {
    if (userId) {
      return this.notificationRepository.find({
        where: [
          { userId, type: 'ANNOUNCEMENT' },
          { userId, type: 'PLATFORM_ANNOUNCEMENT' },
          { userId, type: 'SYSTEM_UPDATE' },
        ],
        order: { createdAt: 'DESC' },
        take: 50,
      });
    }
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
        { type: 'SYSTEM_UPDATE', isRead: false, userId },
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

function isPlatformOnlyRoleList(roleNames: string[]): boolean {
  return (
    roleNames.length > 0 &&
    roleNames.every((role) =>
      PLATFORM_ADMIN_ROLES.includes(String(role || '').toUpperCase()),
    )
  );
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
