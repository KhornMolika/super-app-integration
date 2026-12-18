import { InjectRepository } from '@nestjs/typeorm';
import { Injectable, Optional } from '@nestjs/common';
import { In, Repository } from 'typeorm';
import { MiniAppVersion } from '../entities/miniapp-version.entity';
import { MiniAppStatusEvent } from '../entities/miniapp-status-event.entity';
import { MiniAppAccessService } from '../access/miniapp-access.service';
import {
  MiniAppAccess,
  isPlatformAdmin,
  isSuperAdmin,
  subjectId,
} from '../access/miniapp-access.policy';
import { effectivePermissions } from '../../access-control/guards/rbac.guard';
import { MiniAppRunsService } from '../miniapp-runs.service';
import { AppStatus, revisionRowOf } from './app-status';
import {
  AllowedActionsResult,
  RollbackTarget,
  computeAllowedActions,
} from './allowed-actions';
import { retirementStateOf } from './status-events';

type AppState = {
  suspension?: { suspendedAt?: string | Date } | null;
  archiveRequest?: unknown;
  rollbackRequest?: unknown;
};

const up = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toUpperCase() : '';

/**
 * Builds the server-owned allowedActions payload for one app or a list page.
 * Both screens read exactly this result, so list rows and the detail page
 * cannot drift apart on status or caller access.
 */
@Injectable()
export class MiniAppAllowedActionsService {
  constructor(
    private readonly access: MiniAppAccessService,
    @Optional() private readonly runs?: MiniAppRunsService,
    @Optional()
    @InjectRepository(MiniAppVersion)
    private readonly versionRepository?: Repository<MiniAppVersion>,
    @Optional()
    @InjectRepository(MiniAppStatusEvent)
    private readonly statusEventRepository?: Repository<MiniAppStatusEvent>,
  ) {}

  /** allowedActions for an app that already carries its version rows. */
  async forApp(
    app: any,
    user: any,
    level?: MiniAppAccess,
  ): Promise<AllowedActionsResult> {
    const resolvedLevel = level ?? (await this.access.levelFor(user, app));
    const versions = Array.isArray(app?.versions) ? app.versions : [];
    const state: AppState = {
      suspension: app?.suspension,
      archiveRequest: app?.archiveRequest,
      rollbackRequest: app?.rollbackRequest,
    };
    const scans = await this.scanTimes(versions);
    return this.compute(app, versions, resolvedLevel, user, state, scans);
  }

  /** Adds allowedActions to each row of a list response in a few batch reads. */
  async attachToList<T extends Record<string, any>>(
    apps: T[],
    user: any,
  ): Promise<Array<T & { allowedActions: AllowedActionsResult }>> {
    if (!apps.length) return [];

    const ids = apps.map((app) => String(app.id)).filter(Boolean);
    const [levels, versionsByApp, statesByApp] = await Promise.all([
      this.access.levelsFor(user, apps as any),
      this.loadVersions(ids),
      this.loadStates(ids),
    ]);

    const allVersions = [...versionsByApp.values()].flat();
    const scans = await this.scanTimes(allVersions);

    return apps.map((app) => {
      const versions = versionsByApp.get(app.id) ?? [];
      const loadedState = statesByApp.get(app.id) ?? {};
      const state: AppState = {
        suspension:
          app.suspension !== undefined ? app.suspension : loadedState.suspension,
        archiveRequest:
          app.archiveRequest !== undefined
            ? app.archiveRequest
            : loadedState.archiveRequest,
        rollbackRequest:
          app.rollbackRequest !== undefined
            ? app.rollbackRequest
            : loadedState.rollbackRequest,
      };
      const level = levels.get(app.id) ?? MiniAppAccess.NONE;
      return {
        ...app,
        allowedActions: this.compute(app, versions, level, user, state, scans),
      };
    });
  }

  private async scanTimes(versions: any[]): Promise<Map<string, Date>> {
    if (!this.runs) return new Map();
    return this.runs.passedScanAtByVersion(
      versions.map((version) => version?.id),
    );
  }

  private async loadVersions(ids: string[]): Promise<Map<string, MiniAppVersion[]>> {
    const grouped = new Map<string, MiniAppVersion[]>();
    if (!this.versionRepository || ids.length === 0) return grouped;
    const rows = await this.versionRepository.find({
      where: { miniAppId: In(ids) },
      order: { createdAt: 'DESC' },
    });
    for (const row of rows) {
      const list = grouped.get(row.miniAppId) ?? [];
      list.push(row);
      grouped.set(row.miniAppId, list);
    }
    return grouped;
  }

  private async loadStates(ids: string[]): Promise<Map<string, AppState>> {
    const grouped = new Map<string, AppState>();
    if (!this.statusEventRepository || ids.length === 0) return grouped;
    const events = await this.statusEventRepository.find({
      where: { miniAppId: In(ids) },
      order: { createdAt: 'ASC' },
    });
    const byApp = new Map<string, MiniAppStatusEvent[]>();
    for (const event of events) {
      const list = byApp.get(event.miniAppId) ?? [];
      list.push(event);
      byApp.set(event.miniAppId, list);
    }
    for (const [appId, rows] of byApp) {
      grouped.set(appId, retirementStateOf(rows as any));
    }
    return grouped;
  }

  private compute(
    app: any,
    versions: any[],
    level: MiniAppAccess,
    user: any,
    state: AppState,
    scans: Map<string, Date>,
  ): AllowedActionsResult {
    const working = revisionRowOf(versions);
    const active = versions.find((v) => v?.status === 'ACTIVE') ?? null;
    const appStatus = app?.appStatus ?? AppStatus.DRAFT;
    const stage =
      working?.status ??
      app?.versionStage ??
      (appStatus === AppStatus.DRAFT ? 'DRAFT' : null);

    const pending = working?.revision ?? app?.pendingRevision;
    const scanPassed =
      this.runs && working?.id
        ? scans.has(working.id)
        : pending && typeof pending === 'object'
          ? pending.validationStatus === 'PASSED'
          : app?.validationStatus === 'PASSED';

    const everLive =
      Boolean(app?.liveVersionId) || versions.some((v) => v?.status === 'ACTIVE');

    let scanPassedAfterSuspension = false;
    const suspendedAt = state.suspension?.suspendedAt;
    if (
      appStatus === AppStatus.SUSPENDED &&
      active?.id &&
      suspendedAt &&
      this.runs
    ) {
      const passedAt = scans.get(active.id);
      scanPassedAfterSuspension = Boolean(
        passedAt &&
          new Date(passedAt).getTime() > new Date(suspendedAt).getTime(),
      );
    }

    const rollbackTargets: RollbackTarget[] = [];
    if (this.runs) {
      for (const version of versions) {
        if (up(version?.status) !== 'PREVIOUS' || !version?.id) continue;
        const passedAt = scans.get(version.id);
        if (passedAt) {
          rollbackTargets.push({
            versionId: version.id,
            version: version.version,
            passedAt: passedAt.toISOString(),
          });
        }
      }
    }

    const hasRunningJob =
      ['QUEUED', 'RUNNING'].includes(up(app?.validationStatus)) ||
      ['QUEUED', 'BUILDING', 'RUNNING'].includes(up(app?.buildStatus));

    const rollbackRequest = state.rollbackRequest as
      | { requestedById?: string }
      | null
      | undefined;
    const rollbackRequested = Boolean(rollbackRequest);
    const rollbackRequestedByMe =
      rollbackRequested &&
      (!rollbackRequest?.requestedById ||
        rollbackRequest.requestedById === subjectId(user));

    return computeAllowedActions({
      appStatus,
      stage,
      integrationMethod: app?.integrationMethod,
      everLive,
      hasActiveVersion: Boolean(active),
      hasWorkingRow: Boolean(working),
      hasVersionPastDraft: versions.some((v) => up(v?.status) !== 'DRAFT'),
      archiveRequested: Boolean(state.archiveRequest),
      rollbackRequested,
      rollbackRequestedByMe,
      scanPassed,
      scanPassedAfterSuspension,
      shippedReleaseVersion: active?.shippedReleaseVersion ?? null,
      buildStatus: app?.buildStatus,
      assemblyInFlight: false,
      hasRunningJob,
      rollbackTargets,
      accessLevel: level,
      permissions: effectivePermissions(user),
      isSuperAdmin: isSuperAdmin(user),
      isPlatformReviewer: isPlatformAdmin(user),
    });
  }
}
