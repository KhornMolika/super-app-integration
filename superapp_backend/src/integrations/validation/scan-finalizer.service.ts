import { MiniAppRunsService } from '../../miniapps/miniapp-runs.service';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { StorageService } from '../../storage/storage.service';
import {
  detectMalwareFindings,
  executeMalwarePurge,
} from './helpers/malware-purge.helper';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MiniApp } from '../../miniapps/entities/miniapp.entity';
import { AppStatus } from '../../miniapps/entities/miniapp.entity';
import { MiniAppVersion } from '../../miniapps/entities/miniapp-version.entity';
import {
  MiniAppStatusEvent,
  MiniAppStatusEventType,
} from '../../miniapps/entities/miniapp-status-event.entity';
import { rollbackResumePending } from '../../miniapps/status/status-events';
import { MiniAppIssue } from '../../miniapps/entities/miniapp-issue.entity';
import {
  OPERATIONAL_ISSUE_TYPES,
  resolveOperationalIssues,
} from '../../miniapps/helpers/operational-issue.helper';
import {
  buildIssueNotificationModel,
  formatIssueNotificationMessage,
  issueNotificationMetadata,
} from '../../notifications/helpers/issue-notification.helper';
import {
  NotificationsService,
  MailService,
  PipelinePacerService,
} from '../../notifications';
import { AuditService } from '../../audit/audit.service';
import { ValidationFindingDto } from './validation-callback.controller';
import { resolveBackofficeBaseUrl } from '../../common/utils/network.utils';
import { getDefaultChecksForMethod } from './validation-stage.catalog';
import { ScannedArtifactPublisherService } from './scanned-artifact-publisher.service';
import { PubspecInjectorService } from '../flutter/pubspec-injector.service';
import { persistAppVersions } from '../../miniapps/versions/miniapp-versions.service';
import {
  normalizeStoredScanStages,
  normalizeStoredValidationReport,
} from './helpers/scan-report-display.helper';

@Injectable()
export class ScanFinalizerService {
  private readonly logger = new Logger(ScanFinalizerService.name);

  private get backofficeBaseUrl(): string {
    return resolveBackofficeBaseUrl();
  }

  constructor(
    @InjectRepository(MiniApp)
    private readonly miniappRepository: Repository<MiniApp>,

    @InjectRepository(MiniAppIssue)
    private readonly issueRepository: Repository<MiniAppIssue>,

    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly mailService: MailService,
    private readonly pipelinePacerService: PipelinePacerService,
    @Optional()
    private readonly storageService?: StorageService,
    @Optional()
    private readonly scannedArtifactPublisher?: ScannedArtifactPublisherService,
    @Optional()
    private readonly runs?: MiniAppRunsService,
    @Optional()
    private readonly pubspecService?: PubspecInjectorService,
  ) {}

  /**
   * Resumes a suspended app automatically when a rollback-and-resume was
   * armed, the ACTIVE (rolled-back) version's scan passed after the suspension
   * and, for compiled apps, that version is already in a shipped release.
   */
  private async maybeAutoResumeAfterRollback(app: MiniApp): Promise<void> {
    try {
      if (String(app.appStatus || '').toUpperCase() !== AppStatus.SUSPENDED) return;
      if (!rollbackResumePending(app.statusEvents)) return;
      const suspendedAt = app.suspension?.suspendedAt;
      if (!suspendedAt) return;
      const activeId = app.liveVersionId ?? null;
      const passedAt = activeId
        ? await this.runs?.passedScanAtForVersion(app.id, activeId)
        : null;
      if (!passedAt || passedAt.getTime() <= new Date(suspendedAt).getTime()) return;

      const method = String(app.integrationMethod || '').toUpperCase();
      const compiled = method === 'FLUTTER_PACKAGE' || method === 'NATIVE_SDK';
      if (compiled) {
        const manager = (this.miniappRepository as any)?.manager;
        const versionRepo = manager?.getRepository?.(MiniAppVersion);
        const activeRow =
          versionRepo && activeId
            ? await versionRepo.findOne({ where: { id: activeId } })
            : null;
        if (!activeRow?.shippedReleaseVersion) return;
      }

      const before = { appStatus: app.appStatus };
      app.appStatus = AppStatus.LIVE;
      app.suspension = null;
      app.archiveRequest = null;
      await this.miniappRepository.save(app);
      const eventRepo = (this.miniappRepository as any)?.manager?.getRepository?.(
        MiniAppStatusEvent,
      );
      if (eventRepo) {
        await eventRepo.save(
          eventRepo.create({
            miniAppId: app.id,
            type: MiniAppStatusEventType.RESUMED,
            actorId: 'system',
            actorName: 'Rollback auto-resume',
            reason: 'Rollback target passed its security scan',
            targetVersionId: activeId,
          }),
        );
      }
      const resumedTitle = 'MiniApp Resumed';
      const resumedMessage = `"${app.name}" resumed automatically after the rollback target passed its security scan.`;
      await this.notificationsService.createNotification(
        app.ownerId || '',
        resumedTitle,
        resumedMessage,
        'MINIAPP_RESUMED',
        app.id,
      );
      await this.notificationsService.notifyAdmins(
        resumedTitle,
        resumedMessage,
        'MINIAPP_RESUMED',
        app.id,
        undefined,
        { excludeUserIds: [app.ownerId] },
      );
      await this.auditService.log({
        actorId: 'system:rollback-resume',
        action: 'RESUME_MINI_APP',
        resourceType: 'MiniApp',
        resourceId: app.id,
        oldValue: before,
        newValue: { appStatus: app.appStatus, liveVersionId: activeId },
      });
    } catch (err: any) {
      this.logger.warn(
        `Auto-resume after rollback failed for ${app.id}: ${err?.message || err}`,
      );
    }
  }

  async finalizeScan(
    app: MiniApp,
    method: 'WEBVIEW' | 'FLUTTER_PACKAGE' | 'NATIVE_SDK' | 'DEEP_LINK',
    score: number,
    checks: Record<string, any>,
    findings: ValidationFindingDto[],
    fallbackReason?: string,
    sbom?: Record<string, any>,
  ): Promise<void> {
    await this.issueRepository.delete({
      miniAppId: app.id,
      type: 'SECURITY_CHECK',
    });

    if (checks?.capability_gate?.passed === true) {
      await this.issueRepository
        .createQueryBuilder()
        .delete()
        .from(MiniAppIssue)
        .where('"miniAppId" = :appId', { appId: app.id })
        .andWhere(
          '(LOWER(description) LIKE :capNotRec OR LOWER(description) LIKE :capNotSup)',
          {
            capNotRec: '%capability%not recognized%',
            capNotSup: '%capability%not supported%',
          },
        )
        .execute();

      if (app.validationErrors && typeof app.validationErrors === 'object') {
        const cleanedErrors: Record<string, any> = {};
        for (const [k, v] of Object.entries(app.validationErrors)) {
          if (!k.startsWith('permissions.')) {
            cleanedErrors[k] = v;
          }
        }
        app.validationErrors = cleanedErrors;
      }
    }

    const hasCriticalOrHigh = findings.some(
      (f) => f.severity === 'CRITICAL' || f.severity === 'HIGH',
    );
    const overallStatus: 'PASSED' | 'FAILED' = hasCriticalOrHigh
      ? 'FAILED'
      : 'PASSED';

    app.validationReport = normalizeStoredValidationReport({
      score,
      status: overallStatus,
      method,
      checks,
      findings,
      sbom: sbom || checks?.sbom?.manifest || null,
      activeChecks: app.securityChecks || getDefaultChecksForMethod(method),
      reportPath: `local-scan://${app.id}`,
      completedAt: new Date().toISOString(),
      engine: 'DYNAMIC_LOCAL_SECURITY_ENGINE',
      fallbackFromJenkins: Boolean(fallbackReason),
      fallbackReason: fallbackReason || null,
    });
    app.validationStages = normalizeStoredScanStages(
      app.validationStages,
      app.validationReport,
    );

    const hasPendingRevision = Boolean(app.pendingRevision);

    if (hasPendingRevision) {
      app.pendingRevision = {
        ...app.pendingRevision,
        validationReport: app.validationReport,
        validationStages: app.validationStages,
        validationStatus: overallStatus,
        revisionStatus: overallStatus === 'PASSED' ? 'PENDING_REVIEW' : 'DRAFT',
      };
    }

    if (overallStatus === 'PASSED') {
      await this.pipelinePacerService.paceValidationPass(app.name || app.appId);
      app.validationStatus = 'PASSED';
      // DRAFT while the scan runs; passing the scan moves the version to Pending review.
      const initialStatuses = ['DRAFT', 'SUBMITTED', 'PENDING_REVIEW'];
      if (
        (!hasPendingRevision || app.appStatus !== 'LIVE') &&
        initialStatuses.includes(app.lifecycleStatus)
      ) {
        app.lifecycleStatus = 'PENDING_REVIEW';
      }
      app.validationErrors = null;
      // Scan state first: PENDING_REVIEW must never be visible with a RUNNING scan.
      await this.runs?.syncScan(app);
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
      let resolvedIssueCount = 0;
      try {
        resolvedIssueCount = await resolveOperationalIssues(
          this.issueRepository,
          app.id,
          [OPERATIONAL_ISSUE_TYPES.scan],
          'scan-passed',
        );
      } catch (issueErr: any) {
        this.logger.warn(
          `Could not resolve scan failure issues for ${app.id}: ${issueErr?.message || issueErr}`,
        );
      }

      if (resolvedIssueCount > 0) {
        const resolvedMessage = `${resolvedIssueCount} scan pipeline issue${resolvedIssueCount === 1 ? '' : 's'} for "${app.name || app.appId}" resolved after the scan passed.`;
        await this.notificationsService.createNotification(
          app.ownerId || '',
          'Security scan issues resolved',
          resolvedMessage,
          'ISSUE_RESOLVED',
          app.id,
          { resolvedCount: resolvedIssueCount, resolvedBy: 'scan-passed' },
          false,
          'USER',
          {
            organizationId: app.organizationId ?? null,
            entityType: 'ISSUE',
          },
        );
        await this.notificationsService.notifyAdmins(
          'Security scan issues resolved',
          resolvedMessage,
          'ISSUE_RESOLVED',
          app.id,
          { resolvedCount: resolvedIssueCount, resolvedBy: 'scan-passed' },
          {
            excludeUserIds: [app.ownerId],
            entityType: 'ISSUE',
          },
        );
      }

      // Rollback-and-resume: a suspended app whose rollback target just passed
      // its rescan becomes live again on the ACTIVE (rolled-back) version.
      await this.maybeAutoResumeAfterRollback(app);

      this.notificationsService.emitStageUpdate({
        miniAppId: app.id,
        stages: app.validationStages,
        validationStatus: 'PASSED',
        validationReport: app.validationReport,
      });

      const passedTitle = hasPendingRevision
        ? 'Revision Validation Passed'
        : 'Automated Validation Passed';
      const passedMessage = hasPendingRevision
        ? `All configured ${method} security checks for pending revision passed (${score}/100). Live version remains active.`
        : initialStatuses.includes(app.lifecycleStatus)
          ? `All configured ${method} security checks passed successfully (${score}/100). Ready for review in PENDING_REVIEW.`
          : `All configured ${method} security checks passed (${score}/100). Status remains ${app.lifecycleStatus}.`;

      await this.notificationsService.createNotification(
        app.ownerId || '',
        passedTitle,
        passedMessage,
        'VALIDATION_SUCCESS',
        app.id,
      );

      await this.notificationsService.notifyAdmins(
        passedTitle,
        `${app.name || app.appId}: ${passedMessage}`,
        'VALIDATION_SUCCESS',
        app.id,
        undefined,
        { excludeUserIds: [app.ownerId] },
      );

      const targetPassedEmail =
        app.supportEmail || app.owner?.email || (app as any).ownerEmail;
      if (targetPassedEmail) {
        await this.mailService.sendValidationPassedEmail(
          targetPassedEmail,
          app.name || app.appId,
          score,
          `${this.backofficeBaseUrl}/miniapps/${app.id}`,
        );
      }

      await this.auditService.log({
        actorId: 'system:local-scanner',
        action: 'VALIDATION_PASSED',
        resourceType: 'MiniApp',
        resourceId: app.id,
        newValue: {
          status: app.lifecycleStatus,
          validationStatus: 'PASSED',
          score,
          issuesCount: 0,
        },
      });

      // Scan passed: the uploaded package / SDK goes from MinIO quarantine to Nexus
      // (after the save above, so that save cannot drop what it records)
      void this.scannedArtifactPublisher?.publishAfterPassedScan(app.id).then(async () => {
        // MILESTONE 1: Auto-inject and rebuild Web Sandbox Preview so Admins & Devs can test live in IN_REVIEW
        if ((app.integrationMethod || '').toUpperCase() === 'FLUTTER_PACKAGE' && this.pubspecService) {
          try {
            await this.pubspecService.injectMiniApp(app);
            await this.pubspecService.regenerateRegistry();
            void this.pubspecService.triggerSandboxRebuild(`Automated scan passed for ${app.name}`);
            this.logger.log(`Triggered Web Sandbox Preview auto-build on scan pass for ${app.appId}`);
          } catch (err: any) {
            this.logger.warn(`Sandbox auto-build on scan pass warning for ${app.appId}: ${err?.message || err}`);
          }
        }
      }).catch(() => {});
    } else {
      app.validationStatus = 'FAILED';

      // ZERO-TRUST MALWARE AUTO-PURGE & FORENSIC INCIDENT LOGGING
      const malwareFindings = detectMalwareFindings(findings);
      if (malwareFindings.length > 0) {
        const purgeResult = await executeMalwarePurge(
          app,
          malwareFindings,
          this.storageService,
          this.logger,
        );
        if (purgeResult.report) {
          (app.validationReport ||= {}).malwareIncident = purgeResult.report;

          await this.auditService.log({
            actorId: 'system:local-scanner',
            action: 'MALWARE_DETECTED_AND_PURGED',
            resourceType: 'MiniApp',
            resourceId: app.id,
            newValue: {
              status: app.lifecycleStatus,
              validationStatus: 'FAILED',
              malwareIncident: purgeResult.report,
            },
          });
        }
      }
      const resetToDraftStatuses = ['DRAFT', 'SUBMITTED', 'PENDING_REVIEW'];
      if (
        !hasPendingRevision &&
        resetToDraftStatuses.includes(app.lifecycleStatus)
      ) {
        app.lifecycleStatus = 'DRAFT';
      }

      const issuesToCreate: MiniAppIssue[] = [];
      const actionableFindings = findings.filter(
        (f) =>
          f.severity === 'CRITICAL' ||
          f.severity === 'HIGH' ||
          f.severity === 'MEDIUM',
      );

      for (const finding of actionableFindings) {
        issuesToCreate.push(
          this.issueRepository.create({
            miniAppId: app.id,
            type: 'SECURITY_CHECK',
            severity: finding.severity,
            description: `[${finding.id}] ${finding.title}: ${finding.description}. Remediation: ${finding.recommendation || 'Follow SuperApp security guide.'}`,
            status: 'OPEN',
            metadata: {
              findingId: finding.id,
              category: finding.category,
              engineId: finding.engineId || finding.category,
              filePath: finding.filePath,
              lineNumber: finding.lineNumber,
              cveId: finding.cveId,
              recommendation: finding.recommendation,
            },
          }),
        );
      }

      const savedIssues =
        issuesToCreate.length > 0
          ? await this.issueRepository.save(issuesToCreate)
          : [];
      const primaryIssueId =
        (Array.isArray(savedIssues) ? savedIssues[0] : issuesToCreate[0])?.id;

      await this.runs?.syncScan(app);
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);

      this.notificationsService.emitStageUpdate({
        miniAppId: app.id,
        stages: app.validationStages,
        validationStatus: 'FAILED',
        validationReport: app.validationReport,
      });

      const detailsUrl = `${this.backofficeBaseUrl}/miniapps/${app.id}`;
      const issueModel = buildIssueNotificationModel({
        appName: app.name || app.appId || 'MiniApp',
        findings: findings.filter((f: any) => f.category !== 'REPORT'),
        detailsUrl,
        actionLabel: 'View security findings',
      });
      const totalIssues = issueModel.blocks.reduce(
        (sum, block) => sum + block.issueCount,
        0,
      );
      const firstCheckName = issueModel.blocks[0]?.checkName || 'Security validation';
      const issueTitle = `${firstCheckName} failed — ${totalIssues} issue${totalIssues === 1 ? '' : 's'}`;
      const issueMessage = formatIssueNotificationMessage(issueModel);
      const issueMetadata = issueNotificationMetadata(issueModel, {
        appName: app.name || app.appId,
        score,
        detailsUrl,
      });
      const allPlatformOwned =
        issueModel.blocks.length > 0 &&
        issueModel.blocks.every(
          (block) =>
            block.findings.length > 0 &&
            block.findings.every(
              (finding) => finding.responsibleParty === 'PLATFORM',
            ),
        );

      if (!allPlatformOwned) {
        await this.notificationsService.createNotification(
          app.ownerId || '',
          issueTitle,
          issueMessage,
          'ISSUE_CREATED',
          app.id,
          issueMetadata,
          false,
          'USER',
          {
            organizationId: app.organizationId ?? null,
            entityType: 'ISSUE',
            entityId: primaryIssueId,
          },
        );
      }

      await this.notificationsService.notifyAdmins(
        issueTitle,
        allPlatformOwned ? `${app.name || app.appId}: ${issueMessage}` : issueMessage,
        'ISSUE_CREATED',
        app.id,
        issueMetadata,
        {
          ...(allPlatformOwned
            ? {
                roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'],
                audience: 'PLATFORM_ADMINS' as const,
              }
            : { excludeUserIds: [app.ownerId] }),
          entityType: 'ISSUE',
          entityId: primaryIssueId,
        },
      );

      const targetFailedEmail =
        app.supportEmail || app.owner?.email || (app as any).ownerEmail;
      if (targetFailedEmail) {
        try {
          if (typeof this.mailService.sendIssueNotificationEmail === 'function') {
            await this.mailService.sendIssueNotificationEmail(
              targetFailedEmail,
              app.name || app.appId,
              String((app.pendingRevision as any)?.version || ''),
              issueModel,
              detailsUrl,
            );
          } else {
            await this.mailService.sendValidationFailedEmail(
              targetFailedEmail,
              app.name || app.appId,
              score,
              actionableFindings.map((f) => ({
                severity: f.severity,
                title: f.title,
                description: f.description,
                recommendation: f.recommendation,
              })),
              detailsUrl,
            );
          }
        } catch (mailErr: any) {
          this.logger.warn(
            `Failed to deliver issue notification email for ${app.id}: ${mailErr?.message || mailErr}`,
          );
        }
      }

      await this.auditService.log({
        actorId: 'system:local-scanner',
        action: 'VALIDATION_FAILED',
        resourceType: 'MiniApp',
        resourceId: app.id,
        newValue: {
          status: 'DRAFT',
          validationStatus: 'FAILED',
          issuesCount: actionableFindings.length,
        },
      });
    }
  }
}
