import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { reopenForReview } from '../versions/miniapp-versions.service';
import { MiniAppVersionsService } from '../versions/miniapp-versions.service';
import { MiniAppRunsService } from '../miniapp-runs.service';
import { Repository } from 'typeorm';
import {
  AppStatus,
  MiniApp,
  MiniAppLifecycleStatus,
} from '../entities/miniapp.entity';
import { NotificationsService } from '../../notifications';
import {
  MiniAppStatusEvent,
  MiniAppStatusEventType,
} from '../entities/miniapp-status-event.entity';

/** Who is acting, taken from the signed-in user's token. */
export interface RetirementActor {
  id: string;
  name?: string;
  roles: string[];
}

export type LogActivityFn = (
  miniAppId: string,
  actorId: string,
  actionType: string,
  title: string,
  description: string,
  auditAction: string,
  oldVal?: any,
  newVal?: any,
) => Promise<void>;

/** Never built or turned down: delete these instead of archiving. */
const DELETE_INSTEAD = ['DRAFT'];
const COMPILED_METHODS = new Set(['FLUTTER_PACKAGE', 'NATIVE_SDK']);

function requireReason(reason: unknown, action: string): string {
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (text.length < 5) {
    throw new BadRequestException(
      `Please give a reason (at least 5 characters) to ${action} this mini app.`,
    );
  }
  return text.slice(0, 1000);
}

/**
 * Suspend, resume, archive and restore.
 *
 * - Suspend (ADMIN or SUPER_ADMIN): takes the app off phones at once and can be
 *   undone with Resume. An ADMIN can also ask a SUPER_ADMIN to archive it.
 * - Archive (SUPER_ADMIN only): ends the app for good. The row and its App ID
 *   stay, as a record. Restore brings it back as a DRAFT.
 */
@Injectable()
export class MiniappRetirementHelper {
  private readonly logger = new Logger(MiniappRetirementHelper.name);

  constructor(
    @InjectRepository(MiniApp)
    private readonly miniappRepository: Repository<MiniApp>,
    private readonly notificationsService: NotificationsService,
    @Optional()
    private readonly versions?: MiniAppVersionsService,
    @Optional()
    private readonly runs?: MiniAppRunsService,
  ) {}

  private static isSuperAdmin(actor: RetirementActor) {
    return actor.roles.includes('SUPER_ADMIN');
  }

  private static isPlatformAdmin(actor: RetirementActor) {
    const roles = (actor.roles || []).map((role) => String(role).toUpperCase());
    return roles.includes('SUPER_ADMIN') || roles.includes('PLATFORM_ADMIN');
  }

  private static requireSuperAdmin(actor: RetirementActor, action: string) {
    if (!MiniappRetirementHelper.isSuperAdmin(actor)) {
      throw new ForbiddenException(`Only a Super Admin can ${action} a mini app.`);
    }
  }

  private static requirePlatformAdmin(actor: RetirementActor, action: string) {
    if (!MiniappRetirementHelper.isPlatformAdmin(actor)) {
      throw new ForbiddenException(
        `Only a Platform Admin or Super Admin can ${action} a mini app.`,
      );
    }
  }

  private static label(app: MiniApp) {
    return app.name || app.appId || 'MiniApp';
  }

  /**
   * The history row of a change (mini_app_status_events): the app's
   * suspension and archiveRequest are read back from these rows. A stand-in
   * repository without a manager (unit tests) records nothing.
   */
  private async record(
    app: MiniApp,
    type: MiniAppStatusEventType,
    actor: RetirementActor,
    extra: {
      reason?: string | null;
      previousAvailability?: string | null;
      targetVersionId?: string | null;
    } = {},
  ): Promise<void> {
    const repo = (this.miniappRepository as any)?.manager?.getRepository?.(MiniAppStatusEvent);
    if (!repo) return;
    await repo.save(
      repo.create({
        miniAppId: app.id,
        type,
        reason: extra.reason ?? null,
        actorId: actor.id ? String(actor.id).slice(0, 64) : null,
        actorName: actor.name ?? null,
        previousAvailability: extra.previousAvailability ?? null,
        targetVersionId: extra.targetVersionId ?? null,
      }),
    );
  }

  private async notifyOwner(app: MiniApp, title: string, message: string, type: string) {
    if (!app.ownerId) return;
    try {
      await this.notificationsService.createNotification(app.ownerId, title, message, type, app.id);
    } catch (err) {
      this.logger.warn(`Could not notify owner of ${app.id}: ${(err as Error).message}`);
    }
  }

  /**
   * Admins by role level: every Super Admin, and the org admins of the app's
   * organization, get the event in-app (who did it, and why). Found on prod:
   * only the owner was told, so admins saw nothing in the Back Office. The
   * owner's notification already sent the one Telegram fan-out to these same
   * admins, so this adds no second Telegram message.
   */
  private async tellAdmins(
    app: MiniApp,
    actor: RetirementActor,
    title: string,
    message: string,
    type: string,
  ) {
    try {
      await this.notificationsService.notifyAdmins(
        title,
        `${message} (by ${actor.name || 'an admin'})`,
        type,
        app.id,
        undefined,
        {
          roles: ['SUPER_ADMIN', 'ORG_ADMIN'],
          skipTelegram: Boolean(app.ownerId),
          excludeUserIds: [app.ownerId],
        },
      );
    } catch (err) {
      this.logger.warn(`Could not notify admins of ${app.id}: ${(err as Error).message}`);
    }
  }

  private async askSuperAdmins(app: MiniApp, actor: RetirementActor, reason: string) {
    app.archiveRequest = {
      reason,
      requestedById: actor.id,
      requestedByName: actor.name,
      requestedAt: new Date().toISOString(),
    };
    try {
      await this.notificationsService.notifyAdmins(
        'Archive requested',
        `${actor.name || 'An admin'} asks to archive "${MiniappRetirementHelper.label(app)}": ${reason}`,
        'MINIAPP_ARCHIVE_REQUESTED',
        app.id,
        { reason, requestedById: actor.id },
        { roles: ['SUPER_ADMIN'] },
      );
    } catch (err) {
      this.logger.warn(`Could not notify Super Admins: ${(err as Error).message}`);
    }
  }

  async suspend(
    app: MiniApp,
    actor: RetirementActor,
    body: { reason?: string; requestArchive?: boolean },
    log: LogActivityFn,
  ) {
    const reason = requireReason(body?.reason, 'suspend');
    const appStatus = String(app.appStatus || '').toUpperCase();
    if (appStatus === AppStatus.SUSPENDED) {
      throw new BadRequestException('This mini app is already suspended.');
    }
    // Only a live app can be suspended: an unreleased one is reverted or deleted.
    if (appStatus !== AppStatus.LIVE) {
      throw new BadRequestException(
        `Only a live mini app can be suspended (this one is ${appStatus || 'DRAFT'}). Revert or delete it instead.`,
      );
    }

    const before = { appStatus };
    app.suspension = {
      reason,
      suspendedById: actor.id,
      suspendedByName: actor.name,
      suspendedAt: new Date().toISOString(),
    };
    app.appStatus = AppStatus.SUSPENDED;
    const asksArchive = Boolean(body?.requestArchive && !MiniappRetirementHelper.isSuperAdmin(actor));
    if (asksArchive) {
      await this.askSuperAdmins(app, actor, reason);
    }
    await this.miniappRepository.save(app);
    await this.record(app, MiniAppStatusEventType.SUSPENDED, actor, { reason });
    if (asksArchive) await this.record(app, MiniAppStatusEventType.ARCHIVE_REQUESTED, actor, { reason });

    const suspendedMsg = `"${MiniappRetirementHelper.label(app)}" was suspended and is hidden from users: ${reason}`;
    await this.notifyOwner(app, 'MiniApp suspended', suspendedMsg, 'MINIAPP_SUSPENDED');
    await this.tellAdmins(app, actor, 'MiniApp suspended', suspendedMsg, 'MINIAPP_SUSPENDED');
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'MiniApp Suspended',
      `Suspended: ${reason}${app.archiveRequest ? ' (archive requested)' : ''}`,
      'SUSPEND_MINI_APP',
      before,
      { appStatus: app.appStatus, suspension: app.suspension },
    );
    return app;
  }

  async resume(app: MiniApp, actor: RetirementActor, log: LogActivityFn) {
    const appStatus = String(app.appStatus || '').toUpperCase();
    if (appStatus === AppStatus.ARCHIVED) {
      throw new BadRequestException('This mini app is archived. A Super Admin must restore it.');
    }
    if (appStatus !== AppStatus.SUSPENDED) {
      throw new BadRequestException('This mini app is not suspended.');
    }

    // Resume always serves the current ACTIVE version, and only once a scan of
    // that version passed *after* the suspension. Missing data fails closed.
    const suspendedAt = app.suspension?.suspendedAt;
    const active = await this.versions?.activeReleaseRow(app.id);
    const passedAt = active
      ? await this.runs?.passedScanAtForVersion(app.id, active.id)
      : null;
    const fresh =
      Boolean(suspendedAt) &&
      Boolean(passedAt) &&
      new Date(passedAt!).getTime() > new Date(suspendedAt!).getTime();
    if (!active || !fresh) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'RESUME_BLOCKED_SCAN_STALE',
        message:
          'Resume needs a security scan of the live version that passed after the suspension. Run a rescan first.',
      });
    }
    const compiled = COMPILED_METHODS.has(
      String(app.integrationMethod || '').toUpperCase(),
    );
    if (compiled && !active.shippedReleaseVersion) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'RESUME_BLOCKED_NOT_SHIPPED',
        message:
          'This compiled mini app is not in a shipped Super App release yet. Ship a release that includes the live version, then resume.',
      });
    }

    const before = { appStatus };
    // Resume target is always LIVE; the version pointer does not move.
    app.appStatus = AppStatus.LIVE;
    app.suspension = null;
    app.archiveRequest = null;
    await this.miniappRepository.save(app);
    await this.record(app, MiniAppStatusEventType.RESUMED, actor);

    const resumedMsg = `"${MiniappRetirementHelper.label(app)}" is available again.`;
    await this.notifyOwner(app, 'MiniApp resumed', resumedMsg, 'MINIAPP_RESUMED');
    await this.tellAdmins(app, actor, 'MiniApp resumed', resumedMsg, 'MINIAPP_RESUMED');
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'MiniApp Resumed',
      `Suspension lifted; app is live again (version ${active.version})`,
      'RESUME_MINI_APP',
      before,
      { appStatus: app.appStatus, liveVersionId: app.liveVersionId ?? active.id },
    );
    return app;
  }

  /** Org admin / maintainer asks for a PREVIOUS version to be served again. */
  async requestRollback(
    app: MiniApp,
    actor: RetirementActor,
    input: { targetVersionId?: string; targetVersion?: string; reason?: string },
    log: LogActivityFn,
  ) {
    const reason = requireReason(input?.reason, 'request a rollback');
    const appStatus = String(app.appStatus || '').toUpperCase();
    if (appStatus !== AppStatus.LIVE && appStatus !== AppStatus.SUSPENDED) {
      throw new BadRequestException(
        'Only a live or suspended mini app can be rolled back to an earlier release.',
      );
    }
    if (app.rollbackRequest) {
      throw new BadRequestException('A rollback request is already open for this mini app.');
    }
    const targetRef = input?.targetVersionId || input?.targetVersion || '';
    if (!targetRef) {
      throw new BadRequestException('Choose a PREVIOUS version to roll back to.');
    }
    const target = await this.versions?.findRollbackTarget(app.id, targetRef);
    if (!target) {
      throw new BadRequestException('Only a PREVIOUS version can be requested for rollback.');
    }
    const passedAt = await this.runs?.passedScanAtForVersion(app.id, target.row.id);
    if (!passedAt) {
      throw new BadRequestException('That version has no passed security scan.');
    }
    app.rollbackRequest = {
      reason,
      targetVersionId: target.row.id,
      requestedById: actor.id,
      requestedByName: actor.name,
      requestedAt: new Date().toISOString(),
    };
    await this.record(app, MiniAppStatusEventType.ROLLBACK_REQUESTED, actor, {
      reason,
      targetVersionId: target.row.id,
    });
    try {
      await this.notificationsService.notifyAdmins(
        'Rollback requested',
        `${actor.name || 'An admin'} asks to roll back "${MiniappRetirementHelper.label(app)}" to ${target.row.version}: ${reason}`,
        'MINIAPP_ROLLBACK_REQUESTED',
        app.id,
        { reason, targetVersionId: target.row.id },
        { roles: ['SUPER_ADMIN'] },
      );
    } catch (err) {
      this.logger.warn(`Could not notify Super Admins: ${(err as Error).message}`);
    }
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'Rollback Requested',
      `Asked a Super Admin to roll back to ${target.row.version}: ${reason}`,
      'REQUEST_ROLLBACK_MINI_APP',
      null,
      { rollbackRequest: app.rollbackRequest },
    );
    return app;
  }

  /** The requester (or a Super Admin) withdraws an open rollback request. */
  async cancelRollbackRequest(
    app: MiniApp,
    actor: RetirementActor,
    note: string | undefined,
    log: LogActivityFn,
  ) {
    const request = app.rollbackRequest;
    if (!request) {
      throw new BadRequestException('There is no open rollback request for this mini app.');
    }
    if (
      request.requestedById &&
      request.requestedById !== actor.id &&
      !MiniappRetirementHelper.isSuperAdmin(actor)
    ) {
      throw new ForbiddenException('Only the requester can cancel this rollback request.');
    }
    app.rollbackRequest = null;
    await this.record(app, MiniAppStatusEventType.ROLLBACK_CANCELLED, actor, {
      reason: note?.trim() || null,
      targetVersionId: request.targetVersionId,
    });
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'Rollback Request Cancelled',
      note ? `Rollback request cancelled: ${note}` : 'Rollback request cancelled',
      'CANCEL_ROLLBACK_REQUEST',
      { rollbackRequest: request },
      null,
    );
    return app;
  }

  /** A Super Admin declines an open rollback request. */
  async declineRollback(
    app: MiniApp,
    actor: RetirementActor,
    note: string | undefined,
    log: LogActivityFn,
  ) {
    MiniappRetirementHelper.requireSuperAdmin(actor, 'decide a rollback request');
    const request = app.rollbackRequest;
    if (!request) {
      throw new BadRequestException('There is no open rollback request for this mini app.');
    }
    app.rollbackRequest = null;
    await this.record(app, MiniAppStatusEventType.ROLLBACK_DECLINED, actor, {
      reason: note?.trim() || null,
      targetVersionId: request.targetVersionId,
    });
    if (request.requestedById) {
      try {
        await this.notificationsService.createNotification(
          request.requestedById,
          'Rollback declined',
          `Rolling back "${MiniappRetirementHelper.label(app)}" was declined${note ? `: ${note}` : '.'}`,
          'MINIAPP_ROLLBACK_DECLINED',
          app.id,
        );
      } catch {
        // decline still stands
      }
    }
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'Rollback Declined',
      note ? `Rollback request declined: ${note}` : 'Rollback request declined',
      'DECLINE_ROLLBACK_REQUEST',
      { rollbackRequest: request },
      null,
    );
    return app;
  }

  async requestArchive(
    app: MiniApp,
    actor: RetirementActor,
    reasonInput: string | undefined,
    log: LogActivityFn,
  ) {
    const reason = requireReason(reasonInput, 'request archiving');
    const appStatus = String(app.appStatus || '').toUpperCase();
    if (appStatus === AppStatus.ARCHIVED || app.lifecycleStatus === MiniAppLifecycleStatus.ARCHIVED) {
      throw new BadRequestException('This mini app is already archived.');
    }
    if (DELETE_INSTEAD.includes(appStatus)) {
      throw new BadRequestException('Draft mini apps can be deleted instead.');
    }
    if (app.archiveRequest) {
      throw new BadRequestException('Archiving was already requested for this mini app.');
    }
    await this.askSuperAdmins(app, actor, reason);
    await this.miniappRepository.save(app);
    await this.record(app, MiniAppStatusEventType.ARCHIVE_REQUESTED, actor, { reason });
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'Archive Requested',
      `Asked a Super Admin to archive: ${reason}`,
      'REQUEST_ARCHIVE_MINI_APP',
      null,
      { archiveRequest: app.archiveRequest },
    );
    return app;
  }

  async archive(
    app: MiniApp,
    actor: RetirementActor,
    reasonInput: string | undefined,
    log: LogActivityFn,
  ) {
    MiniappRetirementHelper.requirePlatformAdmin(actor, 'archive');
    const appStatus = String(app.appStatus || '').toUpperCase();
    if (appStatus === AppStatus.ARCHIVED || app.lifecycleStatus === MiniAppLifecycleStatus.ARCHIVED) {
      throw new BadRequestException('This mini app is already archived.');
    }
    if (DELETE_INSTEAD.includes(appStatus)) {
      throw new BadRequestException(
        'A DRAFT mini app was never released; delete it instead.',
      );
    }
    // No reason given when approving a request: use the requester's reason
    const reason = requireReason(reasonInput?.trim() || app.archiveRequest?.reason, 'archive');
    const request = app.archiveRequest;
    const before = { appStatus };
    const now = new Date().toISOString();

    app.suspension = {
      ...(app.suspension ?? {
        suspendedById: actor.id,
        suspendedByName: actor.name,
        suspendedAt: now,
      }),
      reason,
      archivedAt: now,
    };
    app.appStatus = AppStatus.ARCHIVED;
    app.archiveRequest = null;
    await this.miniappRepository.save(app);
    await this.record(app, MiniAppStatusEventType.ARCHIVED, actor, { reason });

    const label = MiniappRetirementHelper.label(app);
    await this.notifyOwner(app, 'MiniApp archived', `"${label}" was archived: ${reason}`, 'MINIAPP_ARCHIVED');
    await this.tellAdmins(app, actor, 'MiniApp archived', `"${label}" was archived: ${reason}`, 'MINIAPP_ARCHIVED');
    if (request?.requestedById && request.requestedById !== app.ownerId) {
      try {
        await this.notificationsService.createNotification(
          request.requestedById,
          'Archive approved',
          `"${label}" was archived as you requested.`,
          'MINIAPP_ARCHIVED',
          app.id,
        );
      } catch {
        // the archive itself succeeded
      }
    }
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'MiniApp Archived',
      `Archived: ${reason}`,
      'ARCHIVE_MINI_APP',
      before,
      { appStatus: app.appStatus },
    );
    return app;
  }

  async declineArchive(
    app: MiniApp,
    actor: RetirementActor,
    note: string | undefined,
    log: LogActivityFn,
  ) {
    MiniappRetirementHelper.requireSuperAdmin(actor, 'decline archiving');
    const request = app.archiveRequest;
    if (!request) {
      throw new BadRequestException('Nobody asked to archive this mini app.');
    }
    app.archiveRequest = null;
    await this.miniappRepository.save(app);
    await this.record(app, MiniAppStatusEventType.ARCHIVE_DECLINED, actor, { reason: note?.trim() || null });

    if (request.requestedById) {
      try {
        await this.notificationsService.createNotification(
          request.requestedById,
          'Archive declined',
          `Archiving "${MiniappRetirementHelper.label(app)}" was declined${note ? `: ${note}` : '.'}`,
          'MINIAPP_ARCHIVE_DECLINED',
          app.id,
        );
      } catch {
        // decline still stands
      }
    }
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'Archive Declined',
      note ? `Archive request declined: ${note}` : 'Archive request declined',
      'DECLINE_ARCHIVE_MINI_APP',
      { archiveRequest: request },
      null,
    );
    return app;
  }

  async restore(app: MiniApp, actor: RetirementActor, log: LogActivityFn) {
    MiniappRetirementHelper.requireSuperAdmin(actor, 'restore');
    const appStatus = String(app.appStatus || '').toUpperCase();
    if (appStatus !== AppStatus.ARCHIVED && app.lifecycleStatus !== MiniAppLifecycleStatus.ARCHIVED) {
      throw new BadRequestException('Only archived mini apps can be restored.');
    }
    app.appStatus = AppStatus.DRAFT;
    app.suspension = null;
    app.archiveRequest = null;
    await this.miniappRepository.save(app);
    // Reviewed again as a new version (the archived one stays in the history)
    const reopened = await reopenForReview(this.miniappRepository, app.id);
    await this.record(app, MiniAppStatusEventType.RESTORED, actor);

    await this.notifyOwner(
      app,
      'MiniApp restored',
      `"${MiniappRetirementHelper.label(app)}" was restored as a draft${reopened ? ' (a new version)' : ''}. Submit it again for review.`,
      'MINIAPP_RESTORED',
    );
    await this.tellAdmins(
      app,
      actor,
      'MiniApp restored',
      `"${MiniappRetirementHelper.label(app)}" was restored from the archive as a draft.`,
      'MINIAPP_RESTORED',
    );
    await log(
      app.id,
      actor.id,
      'STATUS_CHANGE',
      'MiniApp Restored',
      'Restored from the archive as a DRAFT',
      'RESTORE_MINI_APP',
      { appStatus: AppStatus.ARCHIVED },
      { appStatus: app.appStatus },
    );
    return app;
  }
}
