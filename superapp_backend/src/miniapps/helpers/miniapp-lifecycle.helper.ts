import { MiniAppRunsService } from '../miniapp-runs.service';
import { MiniAppVersionsService, applyLifecycle, persistAppVersions } from '../versions/miniapp-versions.service';
import { revisionVersionOf } from '../versions/version-capabilities';
import { appVersionStage, isPendingReviewVersion } from '../status/app-status';
import {
  MiniAppStatusEvent,
  MiniAppStatusEventType,
} from '../entities/miniapp-status-event.entity';
import { scanConfigOf, scanScopeOf } from '../../integrations/validation/scan-source-ticket';
import { gitRefOf, gitSourceUrlOf, isGitSource, scanSourceOf } from '../../integrations/flutter/git-source.util';
import { testApkBuildMode } from '../../common/utils/build-mode.util';
import {
  Injectable,
  Logger,
  BadRequestException,
  BadGatewayException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import {
  AppStatus,
  MiniApp,
  MiniAppLifecycleStatus,
  MiniAppAvailabilityStatus,
} from '../entities/miniapp.entity';
import { MiniAppLegal } from '../entities/miniapp-legal.entity';
import { MiniAppIssue } from '../entities/miniapp-issue.entity';
import {
  buildFailureDiagnosis,
  failureNotificationMetadata,
  formatFailureMessage,
} from '../../notifications/helpers/failure-diagnosis.helper';
import {
  OPERATIONAL_ISSUE_TYPES,
  upsertOperationalIssue,
} from './operational-issue.helper';
import { NotificationsService, MailService } from '../../notifications';
import { PipelinePacerService } from '../../notifications/pipeline-pacer.service';
import { JenkinsService } from '../../integrations/jenkins/jenkins.service';
import { extractJenkinsFailureReason } from '../../integrations/jenkins/jenkins-failure.util';
import { SuperAppService } from '../../super-app/super-app.service';
import { GitIntegrationService } from '../../integrations/git/git-integration.service';
import { PubspecInjectorService } from '../../integrations/flutter/pubspec-injector.service';
import {
  LocalSecurityScannerService,
  buildDynamicValidationStages,
  getDefaultChecksForMethod,
} from '../../integrations/validation/local-security-scanner.service';
import { StorageService } from '../../storage/storage.service';
import { NexusIntegrationService } from '../../integrations/nexus/nexus-integration.service';
import { ApkBuildManagerService } from '../../integrations/flutter/apk-build-manager.service';
import { resolveBackofficeBaseUrl } from '../../common/utils/network.utils';
import {
  extractDecryptedDeployKey,
  extractDecryptedGitToken,
} from './flutter-credential.helper';
import { keepLifecycleConfigKeys } from './lifecycle-config-keys';
import { HomeWidget, sameHomeWidget } from '../home-widget';
import { dartFilesFromZip, hasWidgetClass } from './widget-class-check';
import { gitDartFiles, withVerification } from './home-widget-verifier';

/**
 * The revision's homeWidget is already normalised (no client verifiedClass).
 * Unchanged widget: keep the live one so its backend-set verifiedClass
 * survives. Changed: take the revision's value; verification re-runs.
 */
function nextHomeWidget(
  revWidget: HomeWidget | null,
  live: HomeWidget | null | undefined,
): HomeWidget | null {
  if (sameHomeWidget(revWidget, live)) return live ?? null;
  if (!revWidget) return null;
  const { verifiedClass: _dropped, ...publicFields } = revWidget;
  return publicFields;
}

function sameVerified(a: HomeWidget, b: HomeWidget | null | undefined): boolean {
  return (a.verifiedClass ?? null) === (b?.verifiedClass ?? null);
}

/** integrationConfig keys that decide which package source a Flutter app builds from. */
const PACKAGE_SOURCE_KEYS = [
  'sourceType',
  'gitUrl',
  'repoUrl',
  'repoOwner',
  'repoName',
  'gitBranch',
  'gitTag',
  'commitSha',
  'branch',
  'ref',
  'gitRef',
  'gitPath',
  'packagePath',
  'packageName',
  'packageStoragePath',
  'versionConstraint',
  'packageVersion',
];

/** True when the package source differs, so a stored verifiedClass may be stale. */
function packageSourceChanged(
  before: Record<string, any> | null | undefined,
  after: Record<string, any> | null | undefined,
): boolean {
  return PACKAGE_SOURCE_KEYS.some(
    (k) => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null),
  );
}

/** Why a declared Home widget class could not be confirmed. */
type WidgetProblem = 'missing' | 'unreadable';

import { CapabilitiesService } from '../../capabilities/capabilities.service';
import {
  PackagePublishError,
  ScannedArtifactPublisherService,
  isFlutterArtifactConfig,
  readArchivePubspec,
} from '../../integrations/validation/scanned-artifact-publisher.service';

/**
 * Approving (or publishing a revision) after a failed security scan is refused:
 * the Backoffice hides the review buttons then, and a direct API call must not
 * get around that. A revision is judged by its own scan.
 */
/**
 * A new version of a live app goes to the phones only after its own security
 * scan passed (editing a live app starts that scan).
 */
export function assertRevisionScanPassed(app: { pendingRevision?: any }): void {
  const rev = app.pendingRevision;
  if (!rev || typeof rev !== 'object') return;
  const status = String(rev.validationStatus || '').toUpperCase();
  if (status === 'PASSED' || status === 'FAILED') return; // FAILED: assertSecurityScanNotFailed explains
  throw new BadRequestException(
    status === 'RUNNING' || status === 'QUEUED'
      ? 'The security scan of this version is still running. It can be published once the scan has passed.'
      : 'This version has not passed a security scan yet. Run the scan, then publish it.',
  );
}

/** A test build that has not reported back in this time may be started again. */
const TEST_BUILD_RETRY_AFTER_MS = 2 * 60 * 60 * 1000;

export function assertSecurityScanNotFailed(app: { validationStatus?: string | null; pendingRevision?: any }): void {
  const status = String(
    (app.pendingRevision ? app.pendingRevision.validationStatus : app.validationStatus) || '',
  ).toUpperCase();
  if (status === 'FAILED') {
    throw new BadRequestException(
      'The security scan failed. The developer must resolve the findings and submit again before it can be approved.',
    );
  }
}

@Injectable()
export class MiniappLifecycleHelper {
  private readonly logger = new Logger(MiniappLifecycleHelper.name);
  private get backofficeBaseUrl(): string {
    return resolveBackofficeBaseUrl();
  }

  constructor(
    @InjectRepository(MiniApp)
    private miniappRepository: Repository<MiniApp>,

    private notificationsService: NotificationsService,
    private mailService: MailService,
    private jenkinsService: JenkinsService,
    private superAppService: SuperAppService,
    private localSecurityScannerService: LocalSecurityScannerService,
    private pipelinePacerService: PipelinePacerService,
    private gitService: GitIntegrationService,
    private pubspecService: PubspecInjectorService,
    @Optional()
    private storageService?: StorageService,
    @Optional()
    private nexusService?: NexusIntegrationService,
    @Optional()
    private apkBuildManager?: ApkBuildManagerService,
    @Optional()
    private capabilitiesService?: CapabilitiesService,
    @Optional()
    private artifactPublisher?: ScannedArtifactPublisherService,
    @Optional()
    private runs?: MiniAppRunsService,
    @Optional()
    private versions?: MiniAppVersionsService,
    @Optional()
    @InjectRepository(MiniAppIssue)
    private issueRepository?: Repository<MiniAppIssue>,
  ) {}

  /**
   * Approval (of an app or a new version) needs the scanned package archive in
   * MinIO: stored, readable, and naming the registered package. Nexus is checked
   * only when a build needs it (see assertPackageInNexus). Returns the archive it
   * read (null when there is no uploaded package to check), so the caller can reuse it.
   */
  private async assertPackageInMinio(app: MiniApp, action: string, useRevision: boolean): Promise<Buffer | null> {
    const rev = useRevision ? app.pendingRevision : null;
    const inRevision = Boolean(rev?.integrationConfig);
    const method = String((inRevision && rev?.integrationMethod) || app.integrationMethod || '').toUpperCase();
    if (method !== 'FLUTTER_PACKAGE') return null;
    const config: Record<string, any> = (inRevision ? rev!.integrationConfig : app.integrationConfig) || {};
    if (!isFlutterArtifactConfig(config)) return null; // Git source: built from Git

    const storagePath: string | undefined = config.packageStoragePath || config.minioKey || undefined;
    const fail = (why: string) =>
      new BadRequestException(`Cannot ${action}: ${why} Request changes so the developer attaches the archive again.`);
    if (!storagePath) throw fail('no package archive is stored in MinIO for this mini app.');
    if (!this.storageService) throw fail('MinIO storage is not configured on the backend.');
    let archive: Buffer | null = null;
    try {
      archive = await this.storageService.getObjectBuffer(this.storageService.packageSubmissionsBucket, storagePath);
    } catch (err: any) {
      throw fail(`the package archive could not be read from MinIO (${storagePath}): ${err?.message || err}.`);
    }
    if (!archive || archive.length === 0) throw fail(`the package archive is missing or empty in MinIO (${storagePath}).`);

    const pubspec = readArchivePubspec(archive);
    const norm = (n: string) => n.trim().replace(/-/g, '_').toLowerCase();
    const declared = String(config.packageName || '').trim();
    if (pubspec?.name && declared && norm(pubspec.name) !== norm(declared)) {
      throw new BadRequestException(
        `Cannot ${action}: the archive's pubspec.yaml names the package "${pubspec.name}", but the mini app is ` +
          `registered as "${declared}". The Super App build looks it up by the registered name: request changes.`,
      );
    }
    return archive;
  }

  /**
   * Stops a build (test build, production release) when a Flutter package cannot
   * be confirmed in Nexus pub-hosted: publishes it from MinIO first when it is not
   * there yet. Without this the build failed minutes later with "could not find
   * package".
   */
  private async assertPackageInNexus(app: MiniApp, action: string, useRevision: boolean): Promise<void> {
    if (!this.artifactPublisher) return;
    const rev = useRevision ? app.pendingRevision : null;
    const inRevision = Boolean(rev?.integrationConfig);
    const method = String((inRevision && rev?.integrationMethod) || app.integrationMethod || '').toUpperCase();
    if (method !== 'FLUTTER_PACKAGE') return;
    const config: Record<string, any> = inRevision ? rev!.integrationConfig : (app.integrationConfig ||= {});
    try {
      const res = await this.artifactPublisher.ensureFlutterPackagePublished(app, { config, inRevision });
      if (res) {
        this.logger.log(
          `${res.packageName} ${res.version} is in Nexus pub-hosted (${res.publishedNow ? 'published now' : 'already there'}) before ${action} of ${app.appId}`,
        );
      }
    } catch (err: any) {
      if (err instanceof PackagePublishError) {
        throw new BadRequestException(`Cannot ${action}: the package is not in Nexus. ${err.message}`);
      }
      throw err;
    }
  }

  /** Staged package archive from MinIO, or null when absent/unreadable. */
  private async readStagedArchive(storagePath?: string | null): Promise<Buffer | null> {
    if (!storagePath || !this.storageService) return null;
    try {
      const buf = await this.storageService.getObjectBuffer(
        this.storageService.packageSubmissionsBucket,
        storagePath,
      );
      return buf && buf.length > 0 ? buf : null;
    } catch {
      return null;
    }
  }

  /**
   * Confirms a FLUTTER_PACKAGE app's declared Home widget class is really
   * exported by the package (archive when given, else its Git source) and
   * records the result in `homeWidget.verifiedClass`. Never throws: a failed
   * check or fetch leaves the widget unverified, logs a warning and tells the
   * app owner. `force` re-checks even when `verifiedClass` already matches
   * (the package source may have changed since).
   */
  private async verifyHomeWidgetClass(
    app: MiniApp,
    archiveBuf?: Buffer | null,
    opts: { force?: boolean } = {},
  ): Promise<void> {
    const widget = app.homeWidget;
    const widgetClass = widget?.widgetClass;
    if ((app.integrationMethod || '').toUpperCase() !== 'FLUTTER_PACKAGE') return;
    if (!widgetClass) return;
    if (!opts.force && widget?.verifiedClass === widgetClass) return;

    let packageName = '';
    let problem: WidgetProblem | null = null;
    try {
      packageName = this.pubspecService.inferCanonicalPackageName(app);
      let files: Record<string, string> | null = null;

      const cfg = app.integrationConfig || {};
      // A Git source is checked in Git, even when an old upload left an archive path
      if (archiveBuf && archiveBuf.length > 0 && !isGitSource(cfg)) {
        files = dartFilesFromZip(archiveBuf);
      } else {
        const repoUrl = gitSourceUrlOf(cfg);
        if (repoUrl && isGitSource(cfg)) {
          // The commit the build uses (miniAppDependencyOf)
          const gitRef = gitRefOf(cfg);
          const token = extractDecryptedGitToken(cfg) || undefined;
          files = await gitDartFiles(
            (path) => this.gitService.getFileContent(repoUrl, path, gitRef, token),
            packageName,
            cfg.gitPath || cfg.packagePath || undefined,
          );
        }
      }

      if (!files || Object.keys(files).length === 0) {
        problem = 'unreadable';
      } else if (!hasWidgetClass(files, packageName, widgetClass)) {
        problem = 'missing';
      }

      const next = withVerification(widget, problem === null);
      if (next && !sameVerified(next, widget)) {
        app.homeWidget = next;
        await this.miniappRepository.save(app);
        await persistAppVersions(this.miniappRepository, app);
      }
    } catch (err: any) {
      this.logger.warn(
        `Could not verify Home widget class "${widgetClass}" of ${app.name}: ${err?.message}`,
      );
      problem = 'unreadable';
    }

    if (problem) await this.reportUnverifiedWidget(app, widgetClass, packageName, problem);
  }

  /** Warns in the log and tells the app owner that their Home widget will not be shown. */
  private async reportUnverifiedWidget(
    app: MiniApp,
    widgetClass: string,
    packageName: string,
    problem: WidgetProblem,
  ): Promise<void> {
    const pkg = packageName || 'the package';
    let message: string;
    if (problem === 'missing') {
      this.logger.warn(
        `Home widget class "${widgetClass}" of ${app.name} is not exported by package "${pkg}"; leaving it unverified.`,
      );
      message = `Home widget ${widgetClass} was not found in package ${pkg}; the widget won't be shown. Upload a package that exports it.`;
    } else {
      this.logger.warn(
        `Home widget class "${widgetClass}" of ${app.name} left unverified: could not read package sources of "${pkg}".`,
      );
      message = `Home widget ${widgetClass} could not be checked because the sources of package ${pkg} could not be read; the widget won't be shown. Upload a new package version to check it again.`;
    }
    if (!app.ownerId) return;
    try {
      await this.notificationsService.createNotification(
        app.ownerId,
        'Home widget not shown',
        message,
        'HOME_WIDGET_UNVERIFIED',
        app.id,
      );
    } catch (err: any) {
      this.logger.warn(`Could not notify the owner about the Home widget: ${err?.message}`);
    }
  }

  async submitForReview(
    app: MiniApp,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
    resolutionData?: { checklistResolutions?: Array<{ id: string; resolved: boolean; resolutionNote?: string }> },
  ) {
    const appStatus = String(app.appStatus || '').toUpperCase();
    if (appStatus === 'ARCHIVED') {
      throw new BadRequestException(
        'This mini app is archived. A Super Admin must restore it before it can be submitted.',
      );
    }
    // DRAFT -> PENDING_REVIEW is the only transition into review. A version in
    // CHANGES_REQUESTED is view-only: it must be reverted to DRAFT first.
    if (appVersionStage(app) !== 'DRAFT') {
      throw new ConflictException({
        statusCode: 409,
        error: 'MINIAPP_VERSION_NOT_EDITABLE',
        message:
          'Only a DRAFT version can be submitted for review. Revert the version to draft first.',
      });
    }

    const id = app.id;
    const method = (app.integrationMethod || 'WEBVIEW') as
      'WEBVIEW' | 'FLUTTER_PACKAGE' | 'NATIVE_SDK' | 'DEEP_LINK';
    const initialStages = buildDynamicValidationStages(
      method,
      app.securityChecks,
    );
    // Merge developer resolution notes into structured feedback checklist if provided
    if (resolutionData?.checklistResolutions && app.structuredFeedback?.checklist) {
      const resMap = new Map(resolutionData.checklistResolutions.map((r: any) => [r.id, r]));
      app.structuredFeedback.checklist = app.structuredFeedback.checklist.map((item: any) => {
        const res = resMap.get(item.id);
        if (res) {
          return {
            ...item,
            resolved: Boolean(res.resolved),
            resolutionNote: res.resolutionNote || item.resolutionNote || '',
          };
        }
        return item;
      });
      if (app.pendingRevision?.structuredFeedback?.checklist) {
        app.pendingRevision.structuredFeedback.checklist = app.structuredFeedback.checklist;
      }
    }

    const submittedAt = new Date().toISOString();
    app.validationStages = initialStages;
    if (app.pendingRevision && typeof app.pendingRevision === 'object') {
      // A live or suspended app's revision moves on its own row; the app keeps
      // serving the ACTIVE version. The revision stays DRAFT while the scan
      // runs and only enters review when that scan passes.
      app.pendingRevision = {
        ...app.pendingRevision,
        revisionStatus: 'DRAFT',
        validationStatus: 'RUNNING',
        validationStages: initialStages,
        validationErrors: null,
        validationReport: null,
        submittedAt,
      };
    }
    // Unreleased app: also stay DRAFT until the scan passes. The scan itself
    // starts below and its result moves the version to PENDING_REVIEW.
    app.validationStatus = 'RUNNING';
    app.validationErrors = null;
    app.validationReport = null;
    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    await this.runs?.syncScan(app, actorId);

    // The new version's own package or repository when one is under review
    const scanScope = scanScopeOf(app);
    const cfg = scanConfigOf(app, scanScope);
    const envVal = (process.env.ENVIRONMENT || '').toUpperCase();
    const allowLocal = envVal === 'DEV';

    const declaredPerms = Array.isArray(
      (app as any).capabilities || (app as any).permissions,
    )
      ? ((app as any).capabilities || (app as any).permissions)
          .map((p: any) =>
            typeof p === 'string' ? p : p.name || p.id || p.type,
          )
          .filter(Boolean)
      : [];
    const requiredPerms = declaredPerms;

    // SuperApp Host Supported Capabilities (Dynamically query Super Admin allowed whitelist)
    let allowedCaps: string[] = [];
    if (this.capabilitiesService) {
      try {
        allowedCaps = await this.capabilitiesService.getAllowedCapabilityKeys();
      } catch (err: any) {
        this.logger.warn(
          `Could not fetch dynamic capabilities for lifecycle: ${err.message}`,
        );
      }
    }
    if (allowedCaps.length === 0) {
      const latestCap = await this.superAppService.findLatestCapability();
      allowedCaps = latestCap?.capabilities
        ? Array.isArray(latestCap.capabilities)
          ? latestCap.capabilities.map((c: string) => c.trim().toLowerCase())
          : String(latestCap.capabilities)
              .split(',')
              .map((c) => c.trim().toLowerCase())
        : [];
    }
    const requiredCaps = requiredPerms;

    const allowedDomains = Array.isArray(cfg.allowedDomains)
      ? cfg.allowedDomains
      : typeof cfg.allowedDomains === 'string'
        ? cfg.allowedDomains.split(',')
        : [];

    // Archive in MinIO or Git repository at the locked commit (same as the build)
    const { integrationType, sourceStoragePath, repoUrl, commitSha, gitProvider } =
      scanSourceOf(cfg);
    const packageName = cfg.packageName || cfg.name || app.name;
    const packageVersion = cfg.packageVersion || cfg.version || '1.0.0';

    const useLocalScanner =
      process.env.USE_LOCAL_SECURITY_SCANNER === 'true' ||
      process.env.LOCAL_SECURITY_SCANNER === 'true';

    if (useLocalScanner) {
      this.logger.log(
        `Local Security Engine active (USE_LOCAL_SECURITY_SCANNER=true). Executing in-process scan for ${method} MiniApp ${id}...`,
      );
      this.localSecurityScannerService.scanMiniApp(id, method, {
        fallbackReason: 'Local Security Engine',
        securityChecks: app.securityChecks,
      });

      await logActivityFn(
        id,
        actorId,
        'STATUS_CHANGE',
        'Submitted for Review',
        'App submitted for review',
        'SUBMIT_MINI_APP',
        null,
        app,
      );
      return app;
    }

    this.logger.log(
      `Triggering universal Jenkins validation pipeline for ${method} MiniApp ${id}...`,
    );

    const methodJobMap: Record<string, string> = {
      WEBVIEW: 'miniapp-validation-webview',
      FLUTTER_PACKAGE: 'miniapp-validation-flutter-package',
      NATIVE_SDK: 'miniapp-validation-native-sdk',
      DEEP_LINK: 'miniapp-validation-deep-link',
    };
    const targetJob = methodJobMap[method] || 'miniapp-validation';
    const prevBuild = await this.jenkinsService
      .getJobBuildStatus?.(targetJob)
      .catch(() => null);
    const previousBuildNumber = prevBuild?.available
      ? prevBuild.buildNumber
      : undefined;

    this.jenkinsService
      .triggerMiniAppValidation({
        miniAppId: id,
        integrationMethod: method,
        targetUrl: cfg.productionUrl || cfg.url,
        urlScheme: cfg.urlScheme,
        appStoreUrl: cfg.appStoreUrl,
        playStoreUrl: cfg.playStoreUrl,
        allowedDomains,
        allowLocal,
        packageName,
        version: packageVersion,
        integrationType,
        sourceStoragePath,
        repoUrl,
        commitSha,
        gitProvider,
        allowedCapabilities: allowedCaps,
        requiredCapabilities: requiredCaps,
        checks: app.securityChecks || getDefaultChecksForMethod(method),
        scanScope,
        isPrivateRepo: cfg.isPrivateRepo === true,
        gitAuthMethod:
          cfg.authMethod || (cfg.isPrivateRepo ? 'deploy_key' : 'none'),
        gitAccessToken: extractDecryptedGitToken(cfg),
        deployKey:
          extractDecryptedDeployKey(cfg) ||
          (cfg.authMethod === 'deploy_key' ||
          (cfg.isPrivateRepo && !cfg.gitAccessToken)
            ? this.gitService.getDeployPrivateKey()
            : ''),
      })
      .then(async (res) => {
        if (!res?.success) {
          const reason =
            res?.message || 'Jenkins returned an unsuccessful status';
          this.logger.warn(
            `Jenkins unavailable (${reason}). Falling back to local security scanner for ${method}.`,
          );
          await this.localSecurityScannerService.scanMiniApp(id, method, {
            fallbackReason: reason,
            securityChecks: app.securityChecks,
          });
        } else {
          this.monitorJenkinsValidation(id, method, previousBuildNumber);
        }
      })
      .catch(async (err) => {
        const reason = `Jenkins connection failed: ${err.message}`;
        this.logger.error(
          `Jenkins trigger error: ${err.message}. Falling back to local security scanner for ${method}.`,
        );
        await this.localSecurityScannerService.scanMiniApp(id, method, {
          fallbackReason: reason,
          securityChecks: app.securityChecks,
        });
      });

    await logActivityFn(
      id,
      actorId,
      'STATUS_CHANGE',
      'Submitted for Review',
      'App submitted for review',
      'SUBMIT_MINI_APP',
      null,
      app,
    );
    return app;
  }

  async rescan(
    app: MiniApp,
    actorId = 'system',
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
    customChecks?: string[],
    failedOnly?: boolean,
  ) {
    const id = app.id;
    const method = (app.integrationMethod || 'WEBVIEW') as
      'WEBVIEW' | 'FLUTTER_PACKAGE' | 'NATIVE_SDK' | 'DEEP_LINK';

    let activeChecks: string[];
    let initialStages: any;

    if (failedOnly && customChecks && customChecks.length > 0) {
      // Re-scan failed checks only: preserve existing configured profile checks
      activeChecks = customChecks;

      const existingStages = (app.validationStages as any) || {};
      for (const check of customChecks) {
        if (existingStages[check]) {
          existingStages[check].status = 'RUNNING';
          existingStages[check].details = 'Awaiting re-scan execution...';
          existingStages[check].updatedAt = new Date().toISOString();
        }
      }
      initialStages = existingStages;
      app.validationStages = existingStages;
    } else {
      if (customChecks && customChecks.length > 0) {
        app.securityChecks = customChecks;
        await this.miniappRepository.save(app);
        await persistAppVersions(this.miniappRepository, app);
      }

      activeChecks =
        app.securityChecks && app.securityChecks.length > 0
          ? app.securityChecks
          : getDefaultChecksForMethod(method);

      initialStages = buildDynamicValidationStages(method, activeChecks);
      app.validationStages = initialStages;
    }

    app.validationStatus = 'RUNNING';
    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    await this.runs?.syncScan(app, actorId);

    // The new version's own package or repository when one is under review
    const scanScope = scanScopeOf(app);
    const cfg = scanConfigOf(app, scanScope);
    const envVal = (process.env.ENVIRONMENT || '').toUpperCase();
    const allowLocal = envVal === 'DEV';

    const declaredPerms = Array.isArray(
      (app as any).capabilities || (app as any).permissions,
    )
      ? ((app as any).capabilities || (app as any).permissions)
          .map((p: any) =>
            typeof p === 'string' ? p : p.name || p.id || p.type,
          )
          .filter(Boolean)
      : [];
    const requiredPerms = declaredPerms;

    // SuperApp Host Supported Capabilities whitelist (dynamically retrieved from Super Admin allowlist policy)
    let allowedCaps: string[] = [];
    if (this.capabilitiesService) {
      try {
        allowedCaps = await this.capabilitiesService.getAllowedCapabilityKeys();
      } catch (err: any) {
        this.logger.warn(`Could not fetch allowed capabilities: ${err.message}`);
      }
    }
    if (allowedCaps.length === 0) {
      allowedCaps = [
        'camera',
        'geolocator',
        'location',
        'local_auth',
        'biometrics',
      ];
    }
    const requiredCaps = requiredPerms;

    const allowedDomains = Array.isArray(cfg.allowedDomains)
      ? cfg.allowedDomains
      : typeof cfg.allowedDomains === 'string'
        ? cfg.allowedDomains.split(',')
        : [];

    // Archive in MinIO or Git repository at the locked commit (same as the build)
    const { integrationType, sourceStoragePath, repoUrl, commitSha, gitProvider } =
      scanSourceOf(cfg);
    const packageName = cfg.packageName || cfg.name || app.name;
    const packageVersion = cfg.packageVersion || cfg.version || '1.0.0';

    const useLocalScanner =
      process.env.USE_LOCAL_SECURITY_SCANNER === 'true' ||
      process.env.LOCAL_SECURITY_SCANNER === 'true';

    if (useLocalScanner) {
      this.logger.log(
        `Local Security Engine active (USE_LOCAL_SECURITY_SCANNER=true). Executing in-process scan for ${method} MiniApp ${id}...`,
      );
      this.localSecurityScannerService.scanMiniApp(id, method, {
        fallbackReason: 'Local Security Engine',
        securityChecks: activeChecks,
      });

      await this.notificationsService.createNotification(
        app.ownerId || '',
        'Local Security Scan Running',
        `Automated security audit running via Local Security Engine.`,
        'SCAN_STARTED',
        app.id,
      );

      await logActivityFn(
        id,
        actorId,
        'VALIDATION',
        'Local Security Engine',
        `Automated security scan initiated using Local Security Engine.`,
        'RESCAN_MINI_APP',
        null,
        app,
      );

      return {
        success: true,
        engine: 'LOCAL',
        message: `Automated scan is running via Local Security Engine.`,
        validationStatus: 'RUNNING',
        validationStages: initialStages,
      };
    }

    this.logger.log(
      `Re-triggering universal Jenkins validation pipeline for ${method} MiniApp ${id}...`,
    );

    const methodJobMap: Record<string, string> = {
      WEBVIEW: 'miniapp-validation-webview',
      FLUTTER_PACKAGE: 'miniapp-validation-flutter-package',
      NATIVE_SDK: 'miniapp-validation-native-sdk',
      DEEP_LINK: 'miniapp-validation-deep-link',
    };
    const targetJob = methodJobMap[method] || 'miniapp-validation';
    const prevBuild = await this.jenkinsService
      .getJobBuildStatus?.(targetJob)
      .catch(() => null);
    const previousBuildNumber = prevBuild?.available
      ? prevBuild.buildNumber
      : undefined;

    const jenkinsRes = await this.jenkinsService
      .triggerMiniAppValidation({
        miniAppId: id,
        integrationMethod: method,
        targetUrl: cfg.productionUrl || cfg.url,
        urlScheme: cfg.urlScheme,
        appStoreUrl: cfg.appStoreUrl,
        playStoreUrl: cfg.playStoreUrl,
        allowedDomains,
        allowLocal,
        packageName,
        version: packageVersion,
        integrationType,
        sourceStoragePath,
        repoUrl,
        commitSha,
        gitProvider,
        allowedCapabilities: allowedCaps,
        requiredCapabilities: requiredCaps,
        checks: activeChecks,
        scanScope,
        isPrivateRepo: cfg.isPrivateRepo === true,
        gitAuthMethod:
          cfg.authMethod || (cfg.isPrivateRepo ? 'deploy_key' : 'none'),
        gitAccessToken: extractDecryptedGitToken(cfg),
        deployKey:
          extractDecryptedDeployKey(cfg) ||
          (cfg.authMethod === 'deploy_key' ||
          (cfg.isPrivateRepo && !cfg.gitAccessToken)
            ? this.gitService.getDeployPrivateKey()
            : ''),
      })
      .catch(
        (err): {
          success: boolean;
          message: string;
          previousBuildNumber?: number;
        } => ({
          success: false,
          message: `Could not connect to Jenkins: ${err.message}`,
        }),
      );

    if (!jenkinsRes.success) {
      const failureReason =
        jenkinsRes.message || 'Connection refused at Jenkins CI';
      this.logger.warn(
        `Jenkins rescan unavailable (${failureReason}). Falling back to local scanner for ${method}.`,
      );

      this.localSecurityScannerService.scanMiniApp(id, method, {
        fallbackReason: failureReason,
        securityChecks: activeChecks,
      });

      await this.notificationsService.createNotification(
        app.ownerId || '',
        'Local Security Scan Running',
        `Jenkins CI is unavailable (${failureReason}). Automated security audit running via Local Security Engine.`,
        'SCAN_STARTED',
        app.id,
      );

      await logActivityFn(
        id,
        actorId,
        'VALIDATION',
        'Jenkins Offline - Local Fallback',
        `Jenkins CI is unavailable (${failureReason}). Automated security scan initiated using Local Security Engine.`,
        'RESCAN_MINI_APP',
        null,
        app,
      );

      return {
        success: true,
        engine: 'LOCAL',
        message: `Jenkins CI is offline (${failureReason}). Automated scan is running via Local Security Engine.`,
        validationStatus: 'RUNNING',
        validationStages: initialStages,
      };
    }

    await this.notificationsService.createNotification(
      app.ownerId || '',
      'Scan Re-run',
      `Automated security scan re-initiated for "${app.name || 'MiniApp'}" on Jenkins (${method}).`,
      'SCAN_STARTED',
      app.id,
    );

    await logActivityFn(
      id,
      actorId,
      'VALIDATION',
      'Scan Re-run',
      `Automated ${method} security scan re-triggered on Jenkins`,
      'RESCAN_MINI_APP',
      null,
      app,
    );

    // Watchdog poller for Jenkins validation pipeline
    this.monitorJenkinsValidation(id, method, previousBuildNumber);

    return {
      success: true,
      engine: 'JENKINS',
      message: `Universal security validation triggered successfully on Jenkins (${method}).`,
      validationStatus: 'RUNNING',
      validationStages: initialStages,
    };
  }

  /**
   * Watchdog poller for Jenkins validation pipelines (WebView, Flutter Package, Native SDK, Deep Link).
   * Detects early Jenkins crashes, updates live stages, and finalizes on pipeline completion.
   */
  private monitorJenkinsValidation(
    miniAppId: string,
    integrationMethod: string,
    previousBuildNumber?: number,
  ) {
    const methodJobMap: Record<string, string> = {
      WEBVIEW: 'miniapp-validation-webview',
      FLUTTER_PACKAGE: 'miniapp-validation-flutter-package',
      NATIVE_SDK: 'miniapp-validation-native-sdk',
      DEEP_LINK: 'miniapp-validation-deep-link',
    };
    const targetJob = methodJobMap[integrationMethod] || 'miniapp-validation';

    let polls = 0;
    const maxPolls = 300; // 300 * 2.5s = ~12.5 minutes

    const interval = setInterval(async () => {
      polls++;
      try {
        if (!this.miniappRepository?.findOne) {
          clearInterval(interval);
          return;
        }
        const app = await this.miniappRepository.findOne({ where: { id: miniAppId } });
        if (app) await this.runs?.loadScanInProgress(app);
        if (!app || app.validationStatus !== 'RUNNING' || polls >= maxPolls) {
          clearInterval(interval);
          if (app && app.validationStatus === 'RUNNING' && polls >= maxPolls) {
            await this.markValidationFailed(
              miniAppId,
              'Validation pipeline timed out waiting for Jenkins CI.',
            );
          }
          return;
        }

        const jStatus = await this.jenkinsService.getJobBuildStatus(targetJob);
        if (!jStatus.available) return;

        // Ignore the stale previous build while the newly triggered build is still in the Jenkins queue
        if (
          previousBuildNumber !== undefined &&
          jStatus.buildNumber !== undefined &&
          jStatus.buildNumber <= previousBuildNumber
        ) {
          return;
        }

        // If the build belongs to another miniApp, ignore until our build is active
        if (jStatus.miniAppId && jStatus.miniAppId !== miniAppId) return;

        // Advance live stages from Jenkins console log markers
        if (jStatus.consoleText && app.validationStages) {
          const consoleText = jStatus.consoleText;
          const stages: Record<string, any> = { ...app.validationStages };
          let changed = false;

          const stageKeys = Object.keys(stages);
          for (let i = 0; i < stageKeys.length; i++) {
            const k = stageKeys[i];
            const stageNum = i + 1;
            const stageMarker = `[STAGE ${stageNum}]`;
            const nextMarker = `[STAGE ${stageNum + 1}]`;

            const hasStarted = consoleText.includes(stageMarker);
            const hasNext = consoleText.includes(nextMarker) || consoleText.includes('Finished:');

            if (hasNext && stages[k].status !== 'COMPLETED') {
              stages[k] = {
                ...stages[k],
                status: 'COMPLETED',
                details: `${stages[k].name || 'Security check'} passed and cleared on Jenkins CI.`,
                updatedAt: new Date().toISOString(),
              };
              changed = true;
            } else if (hasStarted && !hasNext && stages[k].status !== 'RUNNING') {
              stages[k] = {
                ...stages[k],
                status: 'RUNNING',
                details: `Executing security verification on Jenkins runner...`,
                updatedAt: new Date().toISOString(),
              };
              changed = true;
            }
          }

          if (changed) {
            app.validationStages = stages;
            await this.miniappRepository.save(app);
            await persistAppVersions(this.miniappRepository, app);
            await this.runs?.syncScan(app);
            this.notificationsService?.emitStageUpdate?.({
              miniAppId: app.id,
              stages: app.validationStages,
              validationStatus: 'RUNNING',
            });
          }
        }

        // When Jenkins completes
        if (!jStatus.building && jStatus.result !== null) {
          clearInterval(interval);
          if (jStatus.result === 'SUCCESS') {
            this.logger.log(
              `Jenkins validation for ${integrationMethod} app ${miniAppId} completed with SUCCESS (Build #${jStatus.buildNumber || 'latest'}). Finalizing pass.`,
            );
            await this.markValidationPassed(miniAppId, integrationMethod, {
              ...jStatus,
              jobName: targetJob,
            });
          } else {
            const errorLine =
              jStatus.consoleText
                ?.split('\n')
                .map((l) => l.trim())
                .filter(
                  (l) =>
                    l.includes('FAILURE') ||
                    l.includes('ERROR') ||
                    l.includes('Exception') ||
                    l.includes('failed') ||
                    l.includes('unexpected char'),
                )
                .slice(-3)
                .join(' | ') ||
              `Jenkins validation pipeline finished with ${jStatus.result || 'FAILURE'}.`;

            this.logger.warn(
              `Jenkins validation failure for ${integrationMethod} app ${miniAppId}: ${errorLine}`,
            );
            await this.markValidationFailed(miniAppId, errorLine);
          }
        }
      } catch (err: any) {
        this.logger.debug(`Jenkins validation watchdog poll error: ${err.message}`);
      }
    }, 2500);
  }

  private async markValidationPassed(
    miniAppId: string,
    integrationMethod: string,
    jStatus?: any,
  ) {
    const app = await this.miniappRepository.findOne({ where: { id: miniAppId } });
    if (app) await this.runs?.loadScanInProgress(app);
    if (!app || app.validationStatus !== 'RUNNING') return;

    const stages: Record<string, any> = { ...(app.validationStages || {}) };
    for (const k of Object.keys(stages)) {
      stages[k] = {
        ...stages[k],
        status: 'COMPLETED',
        details: `${stages[k].name || 'Security check'} verified and cleared on Jenkins CI.`,
        updatedAt: new Date().toISOString(),
      };
    }

    app.validationStatus = 'PASSED';
    if (
      !app.pendingRevision &&
      ['DRAFT', 'SUBMITTED', 'PENDING_REVIEW'].includes(
        (app.lifecycleStatus || '').toUpperCase(),
      )
    ) {
      app.lifecycleStatus = 'PENDING_REVIEW';
    } else if (app.pendingRevision) {
      app.pendingRevision = {
        ...app.pendingRevision,
        validationStatus: 'PASSED',
        revisionStatus: 'PENDING_REVIEW',
      };
    }
    app.validationStages = stages;
    app.validationReport = {
      score: 100,
      status: 'PASSED',
      method: integrationMethod,
      buildNumber: jStatus?.buildNumber,
      buildUrl: jStatus?.buildUrl,
      jobName: jStatus?.jobName,
      completedAt: new Date().toISOString(),
      findings: [],
      checks: Object.fromEntries(
        Object.keys(stages).map((k) => [
          k,
          { passed: true, details: stages[k].details },
        ]),
      ),
    };

    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    await this.runs?.syncScan(app);

    this.notificationsService?.emitStageUpdate?.({
      miniAppId: app.id,
      stages: app.validationStages,
      validationStatus: 'PASSED',
    });

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'Security Validation Passed',
        `Automated security scan for "${app.name || 'MiniApp'}" passed all security engines on Jenkins CI.`,
        'SCAN_COMPLETED',
        app.id,
      );
    }
  }

  private async markValidationFailed(miniAppId: string, errorMessage: string) {
    const app = await this.miniappRepository.findOne({ where: { id: miniAppId } });
    if (app) await this.runs?.loadScanInProgress(app);
    if (!app || app.validationStatus !== 'RUNNING') return;

    const backofficeBase = resolveBackofficeBaseUrl(
      process.env.BACKOFFICE_BASE_URL || process.env.WEBAPP_URL,
    );
    const detailsUrl = `${backofficeBase}/miniapps/${app.id}`;
    const diagnosis = buildFailureDiagnosis({
      stage: 'SCAN',
      appName: app.name || app.appId || 'MiniApp',
      version:
        (app.pendingRevision as any)?.version ||
        app.integrationConfig?.superAppTestVersion ||
        undefined,
      errorMessage,
      detailsUrl,
    });
    const friendlyDetails = `${diagnosis.title}: ${diagnosis.summary}`;

    const stages: Record<string, any> = { ...(app.validationStages || {}) };
    let hadRunning = false;
    for (const k of Object.keys(stages)) {
      if (stages[k]?.status === 'RUNNING') {
        stages[k] = {
          ...stages[k],
          status: 'FAILED',
          details: friendlyDetails,
          diagnosisCode: diagnosis.code,
          updatedAt: new Date().toISOString(),
        };
        hadRunning = true;
      }
    }
    if (!hadRunning && Object.keys(stages).length > 0) {
      const firstKey = Object.keys(stages)[0];
      stages[firstKey] = {
        ...stages[firstKey],
        status: 'FAILED',
        details: friendlyDetails,
        diagnosisCode: diagnosis.code,
        updatedAt: new Date().toISOString(),
      };
    }

    app.validationStatus = 'FAILED';
    app.validationStages = stages;
    app.validationReport = {
      score: 45,
      status: 'FAILED',
      failureType: 'PIPELINE_ERROR',
      completedAt: new Date().toISOString(),
      findings: [
        {
          id: 'JENKINS_PIPELINE_FAILURE',
          title: diagnosis.title,
          description: diagnosis.summary,
          recommendation: diagnosis.fixes.map((fix) => fix.text).join(' '),
          technicalDetails: diagnosis.technicalDetails,
          diagnosisCode: diagnosis.code,
        },
      ],
    };

    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    await this.runs?.syncScan(app);

    try {
      await upsertOperationalIssue(this.issueRepository, {
        miniAppId: app.id,
        type: OPERATIONAL_ISSUE_TYPES.scan,
        diagnosis,
        sourceKey: 'scan',
        version:
          (app.pendingRevision as any)?.version ||
          app.integrationConfig?.superAppTestVersion ||
          undefined,
        detailsUrl,
      });
    } catch (issueErr: any) {
      this.logger.warn(
        `Could not persist scan failure issue for ${app.id}: ${issueErr?.message || issueErr}`,
      );
    }

    this.notificationsService?.emitStageUpdate?.({
      miniAppId: app.id,
      stages: app.validationStages,
      validationStatus: 'FAILED',
    });

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        diagnosis.title,
        formatFailureMessage(diagnosis),
        'SCAN_FAILED',
        app.id,
        failureNotificationMetadata(diagnosis, {
          appName: app.name || app.appId,
          score: 0,
          issueType: OPERATIONAL_ISSUE_TYPES.scan,
          detailsUrl,
        }),
      );
    }

    const targetEmail =
      app.supportEmail || app.owner?.email || (app as any).ownerEmail;
    if (targetEmail) {
      try {
        await this.mailService.sendFailureDiagnosisEmail(
          targetEmail,
          app.name || app.appId || 'MiniApp',
          (app.pendingRevision as any)?.version ||
            app.integrationConfig?.superAppTestVersion ||
            '',
          diagnosis,
          detailsUrl,
        );
      } catch (mailErr: any) {
        this.logger.warn(
          `Could not send scan failure email for ${app.id}: ${mailErr?.message || mailErr}`,
        );
      }
    }
  }

  async cancelValidation(
    app: MiniApp,
    actorId = 'system',
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const id = app.id;
    // Continue the scan that is running (the pending revision's, if any)
    await this.runs?.loadScanInProgress(app);
    app.validationStatus = 'FAILED';
    if (
      app.lifecycleStatus === 'SUBMITTED' ||
      (app as any).status === 'SUBMITTED'
    ) {
      app.lifecycleStatus = MiniAppLifecycleStatus.DRAFT;
    }

    const stages = app.validationStages || {};
    Object.keys(stages).forEach((key) => {
      if (stages[key].status === 'RUNNING') {
        stages[key].status = 'FAILED';
        stages[key].details = 'Scan cancelled by user.';
      }
    });
    app.validationStages = stages;

    app.validationReport = {
      score: 0,
      status: 'FAILED',
      method: app.integrationMethod || 'WEBVIEW',
      completedAt: new Date().toISOString(),
      findings: [
        {
          id: 'SCAN_CANCELLED',
          severity: 'HIGH',
          title: 'Security Scan Cancelled',
          description:
            'The automated security scan was manually cancelled or reset.',
          recommendation: 'Re-run the automated security scan when ready.',
        },
      ],
    };

    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    await this.runs?.syncScan(app, actorId);

    this.notificationsService?.emitStageUpdate?.({
      miniAppId: id,
      stages: app.validationStages,
      validationStatus: 'FAILED',
    });

    await logActivityFn(
      id,
      actorId,
      'STATUS_CHANGE',
      'Validation Reset',
      'Security validation was reset',
      'CANCEL_VALIDATION',
      null,
      app,
    );
    return app;
  }

  async approve(
    app: MiniApp,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const stage = appVersionStage(app);
    if (stage !== 'PENDING_REVIEW') {
      throw new BadRequestException(
        stage === 'DRAFT'
          ? 'This version has not been submitted for review. Submit it first.'
          : `Only a version in review can be approved (current stage: ${stage || 'unknown'}).`,
      );
    }
    assertSecurityScanNotFailed(app);

    const rev =
      app.pendingRevision && typeof app.pendingRevision === 'object'
        ? app.pendingRevision
        : null;
    const scanStatus = String(
      rev?.validationStatus ?? app.validationStatus ?? '',
    ).toUpperCase();
    if (scanStatus !== 'PASSED') {
      throw new BadRequestException(
        scanStatus === 'RUNNING' || scanStatus === 'QUEUED'
          ? 'The security scan is still running. It can be approved once the scan has passed.'
          : 'This version has not passed a security scan. Run the scan before approving it.',
      );
    }

    const appStatus = String((app as any).appStatus || '').toUpperCase();
    // A revision of a live or suspended app moves on its own row; the app keeps
    // serving the ACTIVE version until a Super Admin publishes the revision.
    const isRevision =
      Boolean(rev) && (appStatus === 'LIVE' || appStatus === 'SUSPENDED');

    // WebView and Deep Link enter TESTING right away (sandbox QA only).
    // Compiled apps start a test build and stay PENDING_REVIEW until that
    // build succeeds, then the build callback moves them to TESTING.
    const effectiveMethod = String(
      rev?.integrationMethod ?? app.integrationMethod ?? '',
    ).toUpperCase();
    const isCompiled =
      effectiveMethod === 'FLUTTER_PACKAGE' || effectiveMethod === 'NATIVE_SDK';
    const nextApprovedStatus = isCompiled ? 'PENDING_REVIEW' : 'TESTING';

    if (isCompiled) {
      const since = await this.runs?.buildInProgressSince(app.id);
      if (since && Date.now() - since.getTime() < TEST_BUILD_RETRY_AFTER_MS) {
        throw new ConflictException(
          'A test build is already running for this app. Wait for it to finish, or retry after two hours if it seems stuck.',
        );
      }
    }

    let sourceChanged = false;
    let approvedArchive: any = null;

    if (isRevision) {
      app.pendingRevision = { ...rev, revisionStatus: nextApprovedStatus };
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
    } else {
      if (rev) {
        const liveConfig = app.integrationConfig;
        app.name = rev.name ?? app.name;
        app.tagline = rev.tagline ?? rev.shortDescription ?? app.tagline;
        app.description =
          rev.description ?? rev.fullDescription ?? app.description;
        app.logo = rev.logo ?? app.logo;
        if (
          rev.termsUrl ||
          rev.termsDescription ||
          rev.privacyPolicyUrl ||
          rev.privacyPolicyDescription
        ) {
          if (!app.legal) {
            app.legal = new MiniAppLegal();
            app.legal.miniApp = app;
            app.legal.miniAppId = app.id;
          }
          if (rev.termsUrl !== undefined) app.legal.termsUrl = rev.termsUrl;
          if (rev.termsDescription !== undefined)
            app.legal.termsDescription = rev.termsDescription;
          if (rev.privacyPolicyUrl !== undefined)
            app.legal.privacyPolicyUrl = rev.privacyPolicyUrl;
          if (rev.privacyPolicyDescription !== undefined)
            app.legal.privacyPolicyDescription = rev.privacyPolicyDescription;
        }
        app.supportEmail = rev.supportEmail ?? app.supportEmail;
        // Audience changes with the version (miniapp-field-registry)
        if (rev.targetAudience !== undefined)
          app.targetAudience = rev.targetAudience;
        if (
          rev.alertTelegramChatId !== undefined ||
          rev.teamTelegramChatId !== undefined
        ) {
          app.alertTelegramChatId =
            rev.alertTelegramChatId ??
            rev.teamTelegramChatId ??
            app.alertTelegramChatId;
        }
        app.integrationMethod = rev.integrationMethod ?? app.integrationMethod;
        app.integrationConfig = keepLifecycleConfigKeys(
          rev.integrationConfig ?? app.integrationConfig,
          app.integrationConfig,
        );
        if (rev.capabilities || rev.permissions) {
          app.capabilities =
            rev.capabilities ?? rev.permissions ?? app.capabilities;
        }
        if (rev.homeWidget !== undefined) {
          app.homeWidget = nextHomeWidget(rev.homeWidget, app.homeWidget);
        }
        sourceChanged = packageSourceChanged(liveConfig, app.integrationConfig);
        if (sourceChanged && app.homeWidget) {
          app.homeWidget = withVerification(app.homeWidget, false) ?? null;
        }
        app.pendingRevision = null;
      }

      // Before saving APPROVED: the scanned archive must be in MinIO. Nexus is
      // checked when a build needs the package (test build, production release).
      approvedArchive = await this.assertPackageInMinio(
        app,
        'approve',
        false,
      );

      app.lifecycleStatus = nextApprovedStatus;
      (app as any).status = nextApprovedStatus;
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
      await this.versions?.approveWorking(app, actorId);
    }

    // Auto-inject Flutter package dependency into SuperApp pubspec.yaml if applicable
    if ((app.integrationMethod || '').toUpperCase() === 'FLUTTER_PACKAGE') {
      try {
        // The archive was confirmed in MinIO above (assertPackageInMinio).
        // Verify the Home widget class from the archive kept in MinIO: it is what was
        // scanned and approved, and a re-scan reads it from there.
        // (already read by the MinIO check; Git source reads nothing here)
        const archiveBuf = approvedArchive ?? (await this.readStagedArchive(app.integrationConfig?.packageStoragePath));
        await this.verifyHomeWidgetClass(app, archiveBuf, { force: sourceChanged });

        await this.pubspecService.injectMiniApp(app);
        await this.pubspecService.regenerateRegistry();
        await this.pubspecService.validateDependencies({ dryRun: true });
        this.pubspecService
          .triggerSandboxRebuild(`Approval of ${app.name}`)
          .catch(() => {});
        this.logger.log(
          `Auto-injected and validated Flutter package ${app.name} into SuperApp pubspec.yaml`,
        );
      } catch (err: any) {
        this.logger.warn(
          `Pubspec auto-injection warning on approve for ${app.name}: ${err.message}`,
        );
      }
    }

    // Compiled apps build a test APK after approval. Their version stays in
    // review until the build succeeds (build callback moves it to TESTING).
    if (isCompiled) {
      await this.startTesting(app, actorId, logActivityFn);
    }

    // 1. Dispatch Notification (WebSocket + Telegram to MA Manager, MA Team Group, & SA Admins)
    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'MiniApp Approved',
        `MiniApp "${app.name}" has been approved by the SuperApp Administrator and is ready for test build verification.`,
        'MINIAPP_APPROVED',
        app.id,
      );
    }

    // 2. Dispatch Email to MiniApp Owner
    const targetEmail =
      (app as any).ownerEmail || app.supportEmail || app.owner?.email;
    if (targetEmail) {
      await this.mailService.sendMiniAppApprovedEmail(
        targetEmail,
        app.name || app.appId,
        `${this.backofficeBaseUrl}/miniapps/${app.id}`,
      );
    }

    await logActivityFn(
      app.id,
      actorId,
      'STATUS_CHANGE',
      'MiniApp Approved',
      'App approved by SA Admin',
      'APPROVE_MINI_APP',
      null,
      // Four-eyes is removed: the approval is audited as a self-approval when
      // the approver is the owner/submitter, and publishing stays SUPER_ADMIN.
      { ...app, selfApproved: true },
    );
    return app;
  }


  async requestChanges(
    app: MiniApp,
    decision: any,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
    options?: { kind?: 'request-changes' | 'fail-testing' },
  ) {
    const isFailTesting = options?.kind === 'fail-testing';
    const defaultReason = isFailTesting
      ? 'Testing failed; please fix the reported issues and resubmit.'
      : 'Please update the configuration and resubmit.';
    const reason = typeof decision === 'string' ? decision : (decision?.reason || decision?.notes || defaultReason);
    const category = typeof decision === 'object' ? (decision?.category || 'GENERAL') : 'GENERAL';
    const checklist = typeof decision === 'object' && Array.isArray(decision?.checklist) ? decision.checklist : [];
    const targetFiles = typeof decision === 'object' && Array.isArray(decision?.targetFiles) ? decision.targetFiles : [];

    const structuredFeedback = {
      category,
      checklist: checklist.map((c: any) => ({
        id: c.id || String(Date.now() + Math.random()),
        description: c.description || '',
        resolved: false,
        resolutionNote: '',
      })),
      notes: reason,
      reviewerId: actorId,
      createdAt: new Date().toISOString(),
      targetFiles,
    };
    app.structuredFeedback = structuredFeedback;

    const currentStatus = (
      app.lifecycleStatus ||
      (app as any).status ||
      ''
    ).toUpperCase();
    if (
      (currentStatus === 'ACTIVE' ||
        app.availabilityStatus === MiniAppAvailabilityStatus.PRODUCTION) &&
      app.pendingRevision
    ) {
      if (!app.lifecycleStatus) {
        app.lifecycleStatus = (app as any).status || 'ACTIVE';
      }
      // The revision stays as it is; only the review verdict moves. Editing is
      // unlocked by reverting it to DRAFT (revertToDraft), not by this action.
      app.pendingRevision = {
        ...app.pendingRevision,
        revisionStatus: 'CHANGES_REQUESTED',
        changesRequestedReason: reason || defaultReason,
        changesRequestedAt: new Date().toISOString(),
        structuredFeedback,
      };
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);

      if (app.ownerId) {
        await this.notificationsService.createNotification(
          app.ownerId,
          isFailTesting
            ? 'Testing Failed on Staged Revision'
            : 'Changes Requested on Staged Revision',
          isFailTesting
            ? `SuperApp Administrator marked testing as failed for staged revision of "${app.name}". Reason: ${reason || defaultReason} (Live version remains active in SuperApp)`
            : `SuperApp Administrator requested changes for staged revision of "${app.name}". Reason: ${reason || defaultReason} (Live version remains active in SuperApp)`,
          'CHANGES_REQUESTED',
          app.id,
        );
      }

      const targetEmail = app.owner?.email || (app as any).ownerEmail;
      if (targetEmail) {
        await this.mailService.sendChangesRequestedEmail(
          targetEmail,
          app.name || app.appId,
          reason || defaultReason,
          `${this.backofficeBaseUrl}/miniapps/${app.id}`,
        );
      }

      await logActivityFn(
        app.id,
        actorId,
        'STATUS_CHANGE',
        isFailTesting ? 'Testing Failed on Revision' : 'Changes Requested on Revision',
        reason ||
          (isFailTesting
            ? 'SA Admin marked staged revision testing as failed; live app remains active'
            : 'SA Admin sent staged revision back to Draft for remediation; live app remains active'),
        isFailTesting ? 'FAIL_TESTING' : 'REQUEST_CHANGES',
        null,
        app,
      );
      return app;
    }

    app.lifecycleStatus = MiniAppLifecycleStatus.CHANGES_REQUESTED;
    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);

    // 1. Dispatch Notification (WebSocket + Telegram to MA Manager, MA Team Group, & SA Admins)
    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        isFailTesting ? 'Testing Failed' : 'Changes Requested',
        isFailTesting
          ? `SuperApp Administrator marked testing as failed for "${app.name}". Reason: ${reason || defaultReason}`
          : `SuperApp Administrator requested changes for "${app.name}". Reason: ${reason || defaultReason}`,
        'CHANGES_REQUESTED',
        app.id,
      );
    }

    // 2. Dispatch Email to MiniApp Owner
    const targetEmail =
      (app as any).ownerEmail || app.supportEmail || app.owner?.email;
    if (targetEmail) {
      await this.mailService.sendChangesRequestedEmail(
        targetEmail,
        app.name || app.appId,
        reason || defaultReason,
        `${this.backofficeBaseUrl}/miniapps/${app.id}`,
      );
    }

    await logActivityFn(
      app.id,
      actorId,
      'STATUS_CHANGE',
      isFailTesting ? 'Testing Failed' : 'Changes Requested',
      reason ||
        (isFailTesting
          ? 'SA Admin marked testing as failed'
          : 'SA Admin sent app back to Draft for remediation'),
      isFailTesting ? 'FAIL_TESTING' : 'REQUEST_CHANGES',
      null,
      app,
    );
    return app;
  }

  /**
   * Sends the version being worked on back to DRAFT without losing its content.
   * It is the only move out of CHANGES_REQUESTED, and the way back from review
   * or testing. The review feedback stays on the app; the scan of that version
   * is cancelled, so a fresh one runs after the next submit.
   */
  async revertToDraft(
    app: MiniApp,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const stage = appVersionStage(app);
    const revertible = ['PENDING_REVIEW', 'CHANGES_REQUESTED', 'TESTING'];
    if (stage === 'DRAFT') {
      throw new BadRequestException('This version is already a draft.');
    }
    if (!revertible.includes(stage)) {
      throw new BadRequestException(
        `Only a version in review, with changes requested, or in testing can be reverted to draft (current stage: ${stage || 'unknown'}).`,
      );
    }

    const oldVal = { stage, revision: app.pendingRevision ?? null };
    const liveRevision =
      Boolean(app.pendingRevision) &&
      typeof app.pendingRevision === 'object';
    if (liveRevision) {
      // The live/suspended app's revision keeps its content on its own row.
      app.pendingRevision = {
        ...app.pendingRevision,
        revisionStatus: 'DRAFT',
        validationStatus: null,
        submittedAt: null,
        updatedAt: new Date().toISOString(),
      };
    } else {
      app.lifecycleStatus = 'DRAFT';
      app.validationStatus = undefined;
    }
    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    if (!liveRevision) {
      // Make the working version row DRAFT explicitly: reverting must keep
      // every field already saved there and let the registration form resume.
      await applyLifecycle(this.miniappRepository, app.id, 'DRAFT');
    }
    // Cancel a running scan: the version must be scanned again after submit.
    await this.runs?.syncScan(app, actorId);

    await logActivityFn(
      app.id,
      actorId,
      'STATUS_CHANGE',
      `Reverted to Draft for ${app.name}`,
      'Version returned to DRAFT; content kept and a new scan starts on submit.',
      'REVERTED_TO_DRAFT',
      oldVal,
      app,
    );

    return app;
  }

  /**
   * Super App test version for a mini app entering testing. WebView / Deep
   * link apps are not compiled in, so they use the newest version that was
   * actually built; registering a new one would leave a test-APK link with no
   * APK behind it (found on prod: v1.5.1 / v1.5.2 had no build).
   */
  private async testVersionFor(isDynamic: boolean): Promise<string> {
    if (isDynamic) {
      const built = await this.superAppService
        .getLatestPublishedVersion?.()
        .catch(() => null);
      if (built) return built;
    }
    return this.superAppService.getAndRegisterNextVersion();
  }

  async startTesting(
    app: MiniApp,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const id = app.id;
    // Set when Jenkins does not take the build: the admin gets an error, not "Success"
    let triggerFailure: string | null = null;
    const currentStatus = (
      app.lifecycleStatus ||
      (app as any).status ||
      ''
    ).toUpperCase();
    const validStatuses = [
      'APPROVED',
      'BUILDING',
      'IN_REVIEW',
      'PENDING_REVIEW',
      'TESTING',
      'ACTIVE',
      'BUILD_FAILED',
      'TEST_PASSED',
      'READY_TO_PUBLISH',
    ];
    if (
      !validStatuses.includes(currentStatus) &&
      app.availabilityStatus !== MiniAppAvailabilityStatus.TESTING
    ) {
      throw new BadRequestException(
        `App must be in APPROVED, BUILDING, IN_REVIEW, TESTING, TEST_PASSED, ACTIVE, or BUILD_FAILED status before moving to TESTING (current: ${app.lifecycleStatus || currentStatus})`,
      );
    }
    // A released app is tested through a new version only. Without one this
    // would write APPROVED/TESTING over the live app and take it off the phones.
    const appStatus = String((app as any).appStatus || '').toUpperCase();
    const released =
      currentStatus === 'ACTIVE' ||
      appStatus === 'LIVE' ||
      appStatus === 'SUSPENDED' ||
      app.availabilityStatus === MiniAppAvailabilityStatus.PRODUCTION;
    if (released && !app.pendingRevision) {
      throw new BadRequestException(
        'Nothing new to test: this app is live. Edit it to start a new version, then test that version.',
      );
    }
    const method = String(
      (app.pendingRevision?.integrationConfig && app.pendingRevision?.integrationMethod) ||
      app.integrationMethod ||
      ''
    ).toUpperCase();
    const isDynamic = method === 'WEBVIEW' || method === 'DEEP_LINK';
    if (isDynamic) {
      throw new BadRequestException(
        'Test builds are only available for compiled MiniApps (Flutter Package or Native SDK). WebView and Deep Link apps are verified in sandbox preview.',
      );
    }

    // One test build at a time; a build silent for over two hours may be retried
    const since = await this.runs?.buildInProgressSince(id);
    if (since && Date.now() - since.getTime() < TEST_BUILD_RETRY_AFTER_MS) {
      throw new ConflictException(
        'A test build is already running for this app. Wait for it to finish, or retry after two hours if it seems stuck.',
      );
    }
    // "Approve for Test Build" is an approval too: not after a failed scan
    assertSecurityScanNotFailed(app);
    // The scanned archive must still be in MinIO; the build itself reads the
    // package from Nexus, so it is published from that archive when missing.
    await this.assertPackageInMinio(app, 'start the test build', true);
    await this.assertPackageInNexus(app, 'start the test build', true);

    if (
      (currentStatus === 'ACTIVE' ||
        app.availabilityStatus === MiniAppAvailabilityStatus.PRODUCTION) &&
      app.pendingRevision
    ) {
      const deferRevisionTesting =
        String(app.pendingRevision?.revisionStatus || '').toUpperCase() ===
        'PENDING_REVIEW';
      const releaseVersion = await this.testVersionFor(isDynamic);
      app.activeTestVersion = releaseVersion;
      app.pendingRevision = {
        ...app.pendingRevision,
        revisionStatus: deferRevisionTesting ? 'PENDING_REVIEW' : 'TESTING',
        testVersion: releaseVersion,
      };
      app.buildStatus = 'BUILDING';
      app.buildError = null as any;
      app.buildStages = {
        preflight: {
          id: 'preflight',
          name: '1. Pre-Flight & Source Checkout',
          status: 'RUNNING',
          details:
            'Verifying package checksums, dependencies, and manifest integrity...',
          updatedAt: new Date().toISOString(),
        },
        compile: {
          id: 'compile',
          name: '2. Compile APK',
          status: 'PENDING',
          details: 'Awaiting container assembly and APK compilation...',
          updatedAt: new Date().toISOString(),
        },
        publish: {
          id: 'publish',
          name: '3. Publish to Nexus & Finalize',
          status: 'PENDING',
          details: 'Awaiting artifact upload to Sonatype Nexus...',
          updatedAt: new Date().toISOString(),
        },
      };
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
      await this.runs?.syncBuildFromApp(app, { buildType: 'debug' }, actorId);

      if (isDynamic) {
        if (app.ownerId) {
          await this.notificationsService.createNotification(
            app.ownerId,
            'Staged Revision Ready for Testing',
            `Staged revision of dynamic MiniApp "${app.name}" is now ready for testing (${releaseVersion}). Native compilation bypassed.`,
            'BUILD_PASSED',
            app.id,
            { releaseVersion, version: releaseVersion },
          );
        }

        await logActivityFn(
          id,
          actorId,
          'STATUS_CHANGE',
          'Staged Revision Ready for Testing (Dynamic Bypass)',
          `Dynamic integration (${method}) bypassed Jenkins compilation. Staged revision is available for testing immediately.`,
          'START_TESTING',
          null,
          app,
        );

        return app;
      }

      const testBuildType =
        testApkBuildMode();

      if (app.ownerId) {
        await this.notificationsService.createNotification(
          app.ownerId,
          'Staged Revision Test Build Started',
          `Test build compilation (${releaseVersion}) initiated for staged revision of "${app.name}". Live version remains active.`,
          'BUILD_STARTED',
          app.id,
          { releaseVersion, version: releaseVersion, buildType: testBuildType, miniAppSet: 'test' },
        );
      }

      try {
        const jenkinsResult = await this.jenkinsService.triggerSuperAppBuild({
          releaseVersion,
          appName: 'superapp',
          buildType: testBuildType,
          miniAppSet: 'test',
        });
        if (!jenkinsResult.success) {
          this.logger.warn(
            `Jenkins test build trigger returned: ${jenkinsResult.message}`,
          );
          triggerFailure = `Failed to trigger Jenkins pipeline: ${jenkinsResult.message}`;
        await this.markBuildFailed(app.id, releaseVersion, triggerFailure);
        } else {
          this.monitorJenkinsTestBuild(app.id, releaseVersion, jenkinsResult.queueId);
        }

        if (this.apkBuildManager) {
          this.apkBuildManager
            .triggerBuild({
              releaseVersion,
              appName: 'superapp',
              buildType: testBuildType,
            })
            .catch(() => {});
        }
        // The test build also publishes the web Super App (same source and version)
      } catch (err: any) {
        this.logger.error(
          `Error triggering Jenkins test build for revision: ${err.message}`,
        );
        triggerFailure = `Error triggering Jenkins test build: ${err.message}`;
        await this.markBuildFailed(app.id, releaseVersion, triggerFailure);
      }

      await logActivityFn(
        id,
        actorId,
        'STATUS_CHANGE',
        'Staged Revision Test Build Triggered',
        `Triggered Jenkins compilation of SuperApp test build (${releaseVersion}, debug) for staged revision. Live app remains active.`,
        'TRIGGER_TEST_BUILD',
        null,
        app,
      );

      if (triggerFailure) {
      throw new BadGatewayException(
        `Jenkins did not accept the test build (${triggerFailure}). The app is marked Build failed: start testing again once Jenkins is reachable.`,
      );
    }
    return app;
    }

    if (isDynamic) {
      app.lifecycleStatus = MiniAppLifecycleStatus.TESTING;
      (app as any).status = MiniAppLifecycleStatus.TESTING;
      app.availabilityStatus = MiniAppAvailabilityStatus.TESTING;
      app.buildStatus = 'COMPLETED';
      app.buildError = null as any;
      app.buildStages = {
        preflight: {
          id: 'preflight',
          name: '1. Pre-Flight Check',
          status: 'SUCCESS',
          details: 'Dynamic integration: manifest and container verified.',
          updatedAt: new Date().toISOString(),
        },
        compile: {
          id: 'compile',
          name: '2. Native Compilation',
          status: 'SUCCESS',
          details: 'Native compilation bypassed for dynamic MiniApp (WebView / Deep Link).',
          updatedAt: new Date().toISOString(),
        },
        publish: {
          id: 'publish',
          name: '3. Test Verification',
          status: 'SUCCESS',
          details: 'Dynamic MiniApp ready for instant testing on sandbox and mobile QA devices.',
          updatedAt: new Date().toISOString(),
        },
      };

      const releaseVersion = await this.testVersionFor(true);
      app.activeTestVersion = releaseVersion;
      app.integrationConfig = {
        ...(app.integrationConfig || {}),
        superAppTestVersion: releaseVersion,
      };

      await applyLifecycle(this.miniappRepository, app.id, 'TESTING', MiniAppAvailabilityStatus.TESTING);
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
      await this.runs?.syncBuildFromApp(app, { buildType: 'debug' }, actorId);

      if (app.ownerId) {
        await this.notificationsService.createNotification(
          app.ownerId,
          'MiniApp Ready for Testing',
          `MiniApp "${app.name}" is ready for testing (${releaseVersion}). Native compilation bypassed for dynamic integration.`,
          'BUILD_PASSED',
          app.id,
          {
            releaseVersion,
            version: releaseVersion,
          },
        );
      }

      await logActivityFn(
        id,
        actorId,
        'STATUS_CHANGE',
        'MiniApp Ready for Testing (Dynamic Bypass)',
        `Dynamic integration (${method}) bypassed Jenkins compilation. MiniApp transitioned directly to TESTING for instant QA.`,
        'START_TESTING',
        null,
        app,
      );

      return app;
    }

    // Approval-triggered builds stay in PENDING_REVIEW until the build passes;
    // rebuilds of a version already in TESTING stay TESTING while they run.
    const deferTestingUntilBuild =
      currentStatus === 'PENDING_REVIEW' || isPendingReviewVersion(app);
    const postBuildStage = deferTestingUntilBuild ? 'PENDING_REVIEW' : 'TESTING';
    app.lifecycleStatus = postBuildStage;
    (app as any).status = postBuildStage;
    app.availabilityStatus = MiniAppAvailabilityStatus.TESTING;
    app.buildStatus = 'BUILDING';
    app.buildError = null as any;
    await applyLifecycle(
      this.miniappRepository,
      app.id,
      postBuildStage,
      MiniAppAvailabilityStatus.TESTING,
    );
    app.buildStages = {
      preflight: {
        id: 'preflight',
        name: '1. Pre-Flight & Source Checkout',
        status: 'RUNNING',
        details:
          'Verifying package checksums, dependencies, and manifest integrity...',
        updatedAt: new Date().toISOString(),
      },
      compile: {
        id: 'compile',
        name: '2. Compile APK',
        status: 'PENDING',
        details: 'Awaiting container assembly and APK compilation...',
        updatedAt: new Date().toISOString(),
      },
      publish: {
        id: 'publish',
        name: '3. Publish to Nexus & Finalize',
        status: 'PENDING',
        details: 'Awaiting artifact upload to Sonatype Nexus...',
        updatedAt: new Date().toISOString(),
      },
    };

    // Auto-increment dynamic SuperApp test version (e.g. v1.1.1, v1.1.2, etc.)
    const releaseVersion =
      await this.superAppService.getAndRegisterNextVersion();
    app.activeTestVersion = releaseVersion;
    app.integrationConfig = {
      ...(app.integrationConfig || {}),
      superAppTestVersion: releaseVersion,
    };

    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    await this.runs?.syncBuildFromApp(app, { buildType: 'debug' }, actorId);

    // Dispatch explicit BUILDING status notification
    const testBuildType = testApkBuildMode();
    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'SuperApp Test Build Started',
        `SuperApp test build (${releaseVersion}) compilation initiated on Jenkins for MiniApp "${app.name}". Artifacts will be published to Nexus upon completion.`,
        'BUILD_STARTED',
        app.id,
        {
          releaseVersion,
          version: releaseVersion,
          buildType: testBuildType,
          miniAppSet: 'test',
        },
      );
    }

    try {
      await this.pipelinePacerService.paceBuildTrigger(app.name || app.appId);
      this.logger.log(
        `Triggering Jenkins SuperApp test build for MiniApp ${app.name} (${app.id}) with dynamic version ${releaseVersion}...`,
      );
      const jenkinsResult = await this.jenkinsService.triggerSuperAppBuild({
        releaseVersion,
        appName: 'superapp',
        buildType: testBuildType,
        miniAppSet: 'test',
      });
      if (!jenkinsResult.success) {
        this.logger.warn(
          `Jenkins test build trigger returned: ${jenkinsResult.message}`,
        );
        triggerFailure = `Failed to trigger Jenkins pipeline: ${jenkinsResult.message}`;
        await this.markBuildFailed(app.id, releaseVersion, triggerFailure);
      } else {
        // Start background watchdog poller in case Jenkins pipeline crashes, aborts, or encounters syntax error
        this.monitorJenkinsTestBuild(app.id, releaseVersion, jenkinsResult.queueId);
      }

      // Also trigger host APK compilation manager
      if (this.apkBuildManager) {
        this.apkBuildManager
          .triggerBuild({
            releaseVersion,
            appName: 'superapp',
            buildType: testBuildType,
          })
          .catch((e: any) => {
            this.logger.warn(`Failed to trigger local APK build: ${e.message}`);
          });
      }

      // The test build also builds and publishes the web Super App (same source
      // and version), so the previews match the APK: no separate sandbox build
    } catch (err: any) {
      this.logger.error(`Error triggering Jenkins test build: ${err.message}`);
      triggerFailure = `Error triggering Jenkins test build: ${err.message}`;
        await this.markBuildFailed(app.id, releaseVersion, triggerFailure);
    }

    await logActivityFn(
      id,
      actorId,
      'STATUS_CHANGE',
      'SuperApp Test Build Triggered',
      `Triggered Jenkins compilation of SuperApp test build (${releaseVersion}, debug). Artifact will be stored in Nexus for testing.`,
      'TRIGGER_TEST_BUILD',
      null,
      app,
    );

    if (triggerFailure) {
      throw new BadGatewayException(
        `Jenkins did not accept the test build (${triggerFailure}). The app is marked Build failed: start testing again once Jenkins is reachable.`,
      );
    }
    return app;
  }

  /**
   * TESTING -> TEST_PASSED: a reviewer confirms the test build works. The app
   * stays available to testers (availabilityStatus is unchanged) and can now be
   * activated, which starts the production release build.
   */
  async passTesting(
    app: MiniApp,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const stage = appVersionStage(app);
    if (stage !== 'TESTING') {
      throw new BadRequestException(
        `Only a version in TESTING can pass testing (current stage: ${stage || 'unknown'})`,
      );
    }
    if (String((app as any).buildStatus || '').toUpperCase() === 'FAILED') {
      throw new BadRequestException('The test build failed: run it again before marking testing as passed.');
    }
    const oldStatus = stage;
    let saved: MiniApp;
    if (app.pendingRevision && typeof app.pendingRevision === 'object') {
      // A live/suspended app's revision moves on its own row.
      app.pendingRevision = { ...app.pendingRevision, revisionStatus: 'READY_TO_PUBLISH' };
      await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
      saved = app;
    } else {
      app.lifecycleStatus = 'READY_TO_PUBLISH';
      (app as any).status = 'READY_TO_PUBLISH';
      saved = await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
    }

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'MiniApp Ready to Publish',
        `MiniApp "${app.name}" passed testing and is ready for production activation.`,
        'MINIAPP_READY_TO_PUBLISH',
        app.id,
      );
    }
    await logActivityFn(
      app.id,
      actorId,
      'READY_TO_PUBLISH',
      'Testing Passed',
      `Test build verified; ready to publish.`,
      'PASS_TESTING',
      { status: oldStatus },
      { status: 'READY_TO_PUBLISH' },
    );
    return saved;
  }

  /**
   * TESTING failed. A platform reviewer sends the version back with structured
   * feedback (CHANGES_REQUESTED) so the developer can revert/edit/resubmit;
   * a requester self-failing returns it directly to DRAFT with content kept.
   */
  async failTesting(
    app: MiniApp,
    decision: any,
    actorId: string,
    isPlatformReviewer: boolean,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const stage = appVersionStage(app);
    if (stage !== 'TESTING') {
      throw new BadRequestException(
        `Only a version in TESTING can fail testing (current stage: ${stage || 'unknown'})`,
      );
    }
    const reason =
      typeof decision === 'string'
        ? decision.trim()
        : String(decision?.reason || decision?.notes || '').trim();

    if (isPlatformReviewer) {
      if (!reason) {
        throw new BadRequestException('A reason is required to fail testing.');
      }
      return this.requestChanges(app, decision, actorId, logActivityFn, {
        kind: 'fail-testing',
      });
    }

    // Requester self-fail: preserve all content and return to DRAFT.
    const oldVal = { stage, revision: app.pendingRevision ?? null };
    const liveRevision =
      Boolean(app.pendingRevision) &&
      typeof app.pendingRevision === 'object';
    if (liveRevision) {
      app.pendingRevision = {
        ...app.pendingRevision,
        revisionStatus: 'DRAFT',
        validationStatus: null,
        submittedAt: null,
        updatedAt: new Date().toISOString(),
      };
    } else {
      app.lifecycleStatus = 'DRAFT';
      app.validationStatus = undefined;
    }
    // Keep the in-memory response consistent with the version row that is
    // persisted below. For a live app's revision, persistRevision changes the
    // working row to DRAFT, but app.versionStage otherwise still holds the old
    // stage until the entity is reloaded.
    app.versionStage = 'DRAFT';
    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);
    if (!liveRevision) {
      await applyLifecycle(this.miniappRepository, app.id, 'DRAFT');
    }
    await this.runs?.syncScan(app, actorId);

    await logActivityFn(
      app.id,
      actorId,
      'STATUS_CHANGE',
      `Testing Failed for ${app.name}`,
      reason ||
        'Testing marked as failed; version returned to DRAFT for changes.',
      'FAIL_TESTING',
      oldVal,
      app,
    );
    return app;
  }

  async activate(
    app: MiniApp,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const id = app.id;
    const currentStatus = (
      app.lifecycleStatus ||
      (app as any).status ||
      ''
    ).toUpperCase();
    // Only after a reviewer marked the test build as passed. (availabilityStatus is
    // not a signal: it is TESTING on every new app.)
    if (currentStatus !== 'READY_TO_PUBLISH' && currentStatus !== MiniAppLifecycleStatus.TEST_PASSED) {
      throw new BadRequestException(
        currentStatus === 'TESTING'
          ? 'Mark the test build as passed (Pass Testing) before activating the mini app.'
          : `App must have passed testing to activate (current status: ${app.lifecycleStatus || currentStatus})`,
      );
    }
    // Activating marks the app/version ACTIVE so it is ready for the Official SuperApp Release.
    await this.assertPackageInNexus(app, 'activate', false);

    const method = String(app.integrationMethod || '').toUpperCase();
    const isCompiled = method === 'FLUTTER_PACKAGE' || method === 'NATIVE_SDK';
    app.lifecycleStatus = MiniAppLifecycleStatus.ACTIVE;
    if (isCompiled) {
      // Compiled packages keep appStatus=DRAFT while versionStage=ACTIVE until
      // an Official SuperApp Release build bundles them and marks the app LIVE.
      app.appStatus = AppStatus.DRAFT;
      app.versionStage = 'ACTIVE';
    } else {
      app.appStatus = AppStatus.LIVE;
      app.availabilityStatus = MiniAppAvailabilityStatus.PRODUCTION;
    }
    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);

    const activeVersion =
      app.currentReleaseVersion ||
      (app.integrationConfig as any)?.version ||
      '1.0.0';

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'MiniApp Live & Activated',
        `MiniApp "${app.name}" has been granted final approval and is now ACTIVE in the SuperApp catalog.`,
        'MINIAPP_ACTIVATED',
        app.id,
      );
    }

    const targetLiveEmail =
      (app as any).ownerEmail || app.supportEmail || app.owner?.email;
    if (targetLiveEmail) {
      await this.mailService.sendMiniAppActivatedEmail(
        targetLiveEmail,
        app.name || app.appId,
        activeVersion,
        `${this.backofficeBaseUrl}/miniapps/${app.id}`,
      );
    }

    await logActivityFn(
      id,
      actorId,
      'STATUS_CHANGE',
      'MiniApp Activated',
      `Final approval granted. Version ${activeVersion} is now ACTIVE in the SuperApp catalog.`,
      'ACTIVATE_MINI_APP',
      null,
      app,
    );

    return app;
  }

  async publishRevision(
    app: MiniApp,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ) {
    const stage = appVersionStage(app);
    if (stage !== 'READY_TO_PUBLISH') {
      throw new BadRequestException(
        `Only a READY_TO_PUBLISH version can be published (current stage: ${stage || 'unknown'}).`,
      );
    }
    if (!app.pendingRevision) {
      throw new BadRequestException('No pending revision found to publish');
    }
    assertRevisionScanPassed(app);
    assertSecurityScanNotFailed(app);
    await this.assertPackageInMinio(app, 'publish this version', true);

    const rev = app.pendingRevision;
    const oldVal = { ...app };
    const liveConfig = app.integrationConfig;

    app.name = rev.name ?? app.name;
    app.tagline = rev.tagline ?? rev.shortDescription ?? app.tagline;
    app.description = rev.description ?? rev.fullDescription ?? app.description;
    app.logo = rev.logo ?? app.logo;
    if (
      rev.termsUrl ||
      rev.termsDescription ||
      rev.privacyPolicyUrl ||
      rev.privacyPolicyDescription
    ) {
      if (!app.legal) {
        app.legal = new MiniAppLegal();
        app.legal.miniApp = app;
        app.legal.miniAppId = app.id;
      }
      if (rev.termsUrl !== undefined) app.legal.termsUrl = rev.termsUrl;
      if (rev.termsDescription !== undefined)
        app.legal.termsDescription = rev.termsDescription;
      if (rev.privacyPolicyUrl !== undefined)
        app.legal.privacyPolicyUrl = rev.privacyPolicyUrl;
      if (rev.privacyPolicyDescription !== undefined)
        app.legal.privacyPolicyDescription = rev.privacyPolicyDescription;
    }
    app.supportEmail = rev.supportEmail ?? app.supportEmail;
    // Audience changes with the version (miniapp-field-registry)
    if (rev.targetAudience !== undefined)
      app.targetAudience = rev.targetAudience;
    if (
      rev.alertTelegramChatId !== undefined ||
      rev.teamTelegramChatId !== undefined
    ) {
      app.alertTelegramChatId =
        rev.alertTelegramChatId ??
        rev.teamTelegramChatId ??
        app.alertTelegramChatId;
    }
    app.integrationMethod = rev.integrationMethod ?? app.integrationMethod;
    app.integrationConfig = keepLifecycleConfigKeys(
      rev.integrationConfig ?? app.integrationConfig,
      app.integrationConfig,
    );
    if (rev.capabilities || rev.permissions) {
      app.capabilities =
        rev.capabilities ?? rev.permissions ?? app.capabilities;
    }
    if (rev.homeWidget !== undefined) {
      app.homeWidget = nextHomeWidget(rev.homeWidget, app.homeWidget);
    }
    // A different package source makes the stored verifiedClass stale: drop it
    // now (saved below) and re-check it against the new source.
    const sourceChanged = packageSourceChanged(liveConfig, app.integrationConfig);
    if (sourceChanged && app.homeWidget) {
      app.homeWidget = withVerification(app.homeWidget, false) ?? null;
    }
    if (rev.isDomainVerified !== undefined)
      app.isDomainVerified = rev.isDomainVerified;
    if (rev.domainVerifiedAt !== undefined)
      app.domainVerifiedAt = rev.domainVerifiedAt;
    if (rev.verificationToken !== undefined)
      app.verificationToken = rev.verificationToken;
    // The revision's scan becomes the app's own scan (in mini_app_scans below)
    if (rev.validationStages) app.validationStages = rev.validationStages;
    if (rev.validationReport) app.validationReport = rev.validationReport;
    if (rev.validationStatus) app.validationStatus = rev.validationStatus;
    if (rev.validationErrors !== undefined)
      app.validationErrors = rev.validationErrors;
    await this.runs?.promoteRevisionScan(app.id);

    const nextVersion = revisionVersionOf(app);
    // The revision's DRAFT version row goes live (its capabilities approved by
    // this reviewer); the live row becomes PREVIOUS. Needs pendingRevision set.
    await this.versions?.publishDraft(app, nextVersion, actorId, rev.changelog);
    app.currentReleaseVersion = nextVersion;

    const history = Array.isArray((app as any).versionHistory)
      ? [...(app as any).versionHistory]
      : [];
    history.forEach((h: any) => {
      if (h.type === 'PRODUCTION' && h.status === 'ACTIVE') {
        h.status = 'PREVIOUS';
      }
    });
    history.unshift({
      version: nextVersion,
      saVersion: app.integrationConfig?.superAppReleaseVersion || 'v1.0.0',
      type: 'PRODUCTION',
      status: 'ACTIVE',
      changelog:
        rev.changelog ||
        `Release ${nextVersion} published live to SuperApp catalog`,
      apkSize: '52.4 MB',
      checksum:
        'sha256:' +
        crypto
          .createHash('sha256')
          .update(app.id + nextVersion + Date.now())
          .digest('hex')
          .substring(0, 16),
      releasedAt: new Date().toISOString(),
      releasedBy:
        actorId ||
        app.owner?.name ||
        (app as any).ownerName ||
        'MiniApp Manager',
    });
    (app as any).versionHistory = history;

    app.pendingRevision = null;
    // Publishing makes an unreleased app live. A live or suspended app keeps
    // its app status: a suspended app stays hidden until Resume.
    if (String((app as any).appStatus || '').toUpperCase() === AppStatus.DRAFT) {
      app.appStatus = AppStatus.LIVE;
    }

    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);

    // Auto-update Flutter package dependency in SuperApp pubspec.yaml if applicable
    if ((app.integrationMethod || '').toUpperCase() === 'FLUTTER_PACKAGE') {
      if (app.homeWidget?.widgetClass && (sourceChanged || app.homeWidget.verifiedClass !== app.homeWidget.widgetClass)) {
        // The staged archive is not deleted on this path; fall back to Git
        const archive = await this.readStagedArchive(
          app.integrationConfig?.packageStoragePath,
        );
        await this.verifyHomeWidgetClass(app, archive, { force: sourceChanged });
      }
      try {
        await this.pubspecService.injectMiniApp(app);
        await this.pubspecService.regenerateRegistry();
        await this.pubspecService.validateDependencies({ dryRun: true });
        this.pubspecService
          .triggerSandboxRebuild(
            `Publish revision ${nextVersion} for ${app.name}`,
          )
          .catch(() => {});
        this.logger.log(
          `Auto-updated and validated Flutter package ${app.name} (${nextVersion}) in SuperApp pubspec.yaml`,
        );
      } catch (err: any) {
        this.logger.warn(
          `Pubspec auto-update warning on revision publish for ${app.name}: ${err.message}`,
        );
      }
    }

    await this.notificationsService.createNotification(
      app.ownerId || '',
      'Revision Published',
      `Revision for MiniApp "${app.name}" (${nextVersion}) has been published live to the SuperApp catalog.`,
      'REVISION_PUBLISHED',
      app.id,
    );

    await logActivityFn(
      app.id,
      actorId || 'system',
      'STATUS_CHANGE',
      `Revision Published for ${app.name}`,
      'Staged revision merged into live active MiniApp configuration',
      'PUBLISH_REVISION',
      oldVal,
      app,
    );

    return app;
  }

  /**
   * Deletes the pending revision of a live or suspended app. It is a delete,
   * not a review verdict: the revision row must be DRAFT and no build can be
   * running. The row, its capabilities, scans and builds go in one
   * transaction (MiniAppVersionsService.deleteRevisionRow); the live version
   * and the app itself are untouched.
   */
  async deleteRevision(
    app: MiniApp,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
    reason?: string,
  ) {
    const appStatus = String((app as any).appStatus || '').toUpperCase();
    if (appStatus !== 'LIVE' && appStatus !== 'SUSPENDED') {
      throw new BadRequestException(
        'Only the pending revision of a live or suspended mini app can be deleted. Delete a draft app instead.',
      );
    }
    if (!app.pendingRevision || typeof app.pendingRevision !== 'object') {
      throw new BadRequestException('No pending revision found to delete.');
    }
    const stage = appVersionStage(app);
    if (stage !== 'DRAFT') {
      throw new BadRequestException(
        `Only a revision in DRAFT can be deleted (current stage: ${stage || 'unknown'}).`,
      );
    }

    // Re-checked inside the delete transaction: a release can start between
    // the guard below and the delete.
    const assertNoBuildInFlight = async () => {
      const since = await this.runs?.buildInProgressSince(app.id);
      if (since) {
        throw new ConflictException({
          statusCode: 409,
          error: 'DELETE_REVISION_BLOCKED_RELEASE_IN_FLIGHT',
          message:
            'A release build is in progress for this mini app. Wait for it to finish before deleting the revision.',
        });
      }
    };
    await assertNoBuildInFlight();

    const oldRev = { ...app.pendingRevision };
    await this.versions?.deleteRevisionRow(app, assertNoBuildInFlight);
    app.pendingRevision = null;
    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'Revision Deleted',
        `The pending revision for MiniApp "${app.name}" was deleted. The live version remains active.${
          reason ? ` Reason: ${reason}` : ''
        }`,
        'REVISION_DELETED',
        app.id,
      );
    }

    await logActivityFn(
      app.id,
      actorId || 'system',
      'STATUS_CHANGE',
      `Revision Deleted for ${app.name}`,
      reason ||
        'Pending draft revision was deleted; the live version is unaffected.',
      'DELETE_REVISION',
      oldRev,
      null,
    );

    return app;
  }

  private async recordStatusEvent(
    app: MiniApp,
    type: MiniAppStatusEventType,
    actorId?: string,
    extra: {
      reason?: string | null;
      targetVersionId?: string | null;
    } = {},
  ): Promise<void> {
    const repo = (this.miniappRepository as any)?.manager?.getRepository?.(
      MiniAppStatusEvent,
    );
    if (!repo) return;
    await repo.save(
      repo.create({
        miniAppId: app.id,
        type,
        reason: extra.reason ?? null,
        actorId: actorId ? String(actorId).slice(0, 64) : null,
        targetVersionId: extra.targetVersionId ?? null,
      }),
    );
  }

  /** Whether the rolled-back version's source can be scanned again. */
  private async rollbackTargetScannable(row: any): Promise<boolean> {
    const method = String(row?.integrationMethod || '').toUpperCase();
    const cfg: any = row?.integrationConfig || {};
    if (method === 'FLUTTER_PACKAGE') {
      const fromGit =
        String(cfg.sourceType || '').toUpperCase().includes('GIT') ||
        Boolean(cfg.gitUrl || cfg.repoUrl);
      if (fromGit) return true;
      if (!this.storageService) return true;
      const archive = await this.readStagedArchive(cfg.packageStoragePath);
      return Boolean(archive);
    }
    if (method === 'NATIVE_SDK') {
      const hasIos = Boolean(cfg.iosNexusZipUrl || cfg.iosMinioKey);
      const hasAndroid = Boolean(cfg.androidNexusMavenUrl || cfg.androidMinioKey);
      return hasIos || hasAndroid;
    }
    // WEBVIEW / DEEP_LINK scan configuration, no stored artifact needed
    return true;
  }

  /**
   * Rollback switches the served version to a PREVIOUS release with a PASSED
   * scan. It never touches appStatus: a live app stays LIVE, a suspended app
   * stays SUSPENDED (hidden). The displaced ACTIVE row becomes DEPRECATED.
   *
   * While suspended it is rollback-and-resume: a fresh scan of the target
   * resumes the app, immediately when the target already passed after the
   * suspension, otherwise after its rescan passes (response carries
   * `{ rollbackApplied, rescanStarted, resumePending }`). `rollbackOnly`
   * skips the resume workflow and keeps the app suspended.
   */
  async rollbackToVersion(
    app: MiniApp,
    targetVersion: string,
    actorId: string,
    logActivityFn: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
    reason?: string,
    options: { rollbackOnly?: boolean } = {},
  ) {
    if (!targetVersion) {
      throw new BadRequestException('Target version is required for rollback');
    }
    const appStatus = String((app as any).appStatus || '').toUpperCase();
    if (appStatus === 'ARCHIVED') {
      throw new BadRequestException(
        'This mini app is archived. A Super Admin must restore it first.',
      );
    }
    if (appStatus !== 'LIVE' && appStatus !== 'SUSPENDED') {
      throw new BadRequestException(
        'Only a live or suspended mini app can be rolled back to an earlier release.',
      );
    }

    // Only a PREVIOUS row is a rollback target, and only with a PASSED scan.
    const target = await this.versions?.findRollbackTarget(app.id, targetVersion);
    if (!target) {
      throw new BadRequestException(
        `Version "${targetVersion}" is not a PREVIOUS release and cannot be rolled back to.`,
      );
    }
    const targetPassedAt = await this.runs?.passedScanAtForVersion(
      app.id,
      target.row.id,
    );
    if (!targetPassedAt) {
      throw new BadRequestException(
        `Version "${targetVersion}" has no passed security scan and cannot be rolled back to.`,
      );
    }

    const isSuspended = appStatus === 'SUSPENDED';
    const suspendedAt = app.suspension?.suspendedAt;
    const passedAfterSuspension = Boolean(
      suspendedAt &&
        targetPassedAt.getTime() > new Date(suspendedAt).getTime(),
    );
    const shouldRescan =
      isSuspended && !options.rollbackOnly && !passedAfterSuspension;
    if (shouldRescan && !(await this.rollbackTargetScannable(target.row))) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'ROLLBACK_TARGET_UNSCANNABLE',
        message:
          'The target version artifact is not available to scan, so the app cannot be resumed automatically. Roll back only to keep the app suspended.',
      });
    }

    const capabilities = target.capabilities;
    const history = Array.isArray((app as any).versionHistory)
      ? [...(app as any).versionHistory]
      : [];

    const oldVal = { ...app };
    const prevVersion = app.currentReleaseVersion || (app as any).version;
    const targetVersionLabel = target.row.version;

    app.currentReleaseVersion = targetVersionLabel;
    if (target.row.integrationConfig) {
      app.integrationConfig = {
        ...app.integrationConfig,
        ...target.row.integrationConfig,
      };
    }
    if (capabilities) {
      app.capabilities = capabilities as any;
    }
    if (target.row.integrationMethod) {
      app.integrationMethod = target.row.integrationMethod;
    }
    if (target.row.homeWidget !== undefined) {
      app.homeWidget = nextHomeWidget(target.row.homeWidget as any, app.homeWidget);
    }
    const targetHistory = history.find(
      (h: any) => h.version === targetVersionLabel,
    );
    if (targetHistory?.gitRef && app.integrationConfig) {
      app.integrationConfig.gitRef = targetHistory.gitRef;
      app.integrationConfig.gitBranch = targetHistory.gitRef;
    }

    history.forEach((h: any) => {
      if (h.version === targetVersionLabel) {
        h.status = 'ACTIVE';
        h.type = 'PRODUCTION';
      } else if (h.status === 'ACTIVE') {
        h.status = 'DEPRECATED';
      }
    });
    (app as any).versionHistory = history;

    const isFlutterPackage =
      (app.integrationMethod || '').toUpperCase() === 'FLUTTER_PACKAGE';
    // The rolled-back package may not export the Home widget class any more:
    // drop the verification before saving so the registry never emits a stale one.
    if (isFlutterPackage && app.homeWidget) {
      app.homeWidget = withVerification(app.homeWidget, false) ?? null;
    }

    await this.versions?.rollbackTo(app.id, target.row.id);
    app.liveVersionId = target.row.id;
    (app as any).rollbackRequest = null;
    await this.miniappRepository.save(app);
    await persistAppVersions(this.miniappRepository, app);

    if (isFlutterPackage) {
      if (app.homeWidget?.widgetClass) {
        // Archive if it still exists in MinIO, else the Git source at the rolled-back ref
        const archive = await this.readStagedArchive(
          app.integrationConfig?.packageStoragePath,
        );
        await this.verifyHomeWidgetClass(app, archive, { force: true });
      }
      try {
        await this.pubspecService.injectMiniApp(app);
        await this.pubspecService.regenerateRegistry();
        await this.pubspecService.validateDependencies({ dryRun: true });
        this.pubspecService
          .triggerSandboxRebuild(`Rollback to ${targetVersionLabel} for ${app.name}`)
          .catch(() => {});
        this.logger.log(
          `Rolled back Flutter package ${app.name} to ${targetVersionLabel} in pubspec.yaml`,
        );
      } catch (err: any) {
        this.logger.warn(
          `Pubspec auto-update warning on rollback for ${app.name}: ${err.message}`,
        );
      }
    }

    await this.recordStatusEvent(
      app,
      MiniAppStatusEventType.ROLLBACK_APPLIED,
      actorId,
      { reason: reason ?? null, targetVersionId: target.row.id },
    );

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'MiniApp Rolled Back',
        `MiniApp "${app.name}" was rolled back from ${prevVersion} to ${targetVersionLabel}.${
          reason ? ` Reason: ${reason}` : ''
        }`,
        'MINIAPP_ROLLED_BACK',
        app.id,
      );
    }

    await logActivityFn(
      app.id,
      actorId || 'system',
      'STATUS_CHANGE',
      `Rolled back ${app.name} to ${targetVersionLabel}`,
      reason ||
        `Production release rolled back from ${prevVersion} to ${targetVersionLabel}`,
      'ROLLBACK_VERSION',
      oldVal,
      app,
    );

    let rescanStarted = false;
    let resumePending = false;

    if (isSuspended && !options.rollbackOnly) {
      const compiled =
        String(app.integrationMethod || '').toUpperCase() === 'FLUTTER_PACKAGE' ||
        String(app.integrationMethod || '').toUpperCase() === 'NATIVE_SDK';
      const canResumeNow =
        passedAfterSuspension && (!compiled || Boolean(target.row.shippedReleaseVersion));
      if (canResumeNow) {
        app.appStatus = AppStatus.LIVE;
        app.suspension = null;
        app.archiveRequest = null;
        await this.miniappRepository.save(app);
        await this.recordStatusEvent(
          app,
          MiniAppStatusEventType.RESUMED,
          actorId,
        );
        await logActivityFn(
          app.id,
          actorId || 'system',
          'STATUS_CHANGE',
          `Resumed ${app.name}`,
          `Rollback to ${targetVersionLabel} resumed the app on its current ACTIVE version.`,
          'RESUME_MINI_APP',
          { appStatus: AppStatus.SUSPENDED },
          { appStatus: app.appStatus, liveVersionId: target.row.id },
        );
      } else if (shouldRescan) {
        // The target scan predates the suspension: rescan it and resume on PASS.
        await this.recordStatusEvent(
          app,
          MiniAppStatusEventType.ROLLBACK_RESUME_PENDING,
          actorId,
          { reason: reason ?? null, targetVersionId: target.row.id },
        );
        await this.rescan(app, actorId, logActivityFn);
        rescanStarted = true;
        resumePending = true;
      } else {
        // passedAfterSuspension but compiled app is not shipped yet: stays suspended
        resumePending = false;
      }
    }

    return Object.assign(app, {
      rollbackApplied: true,
      rescanStarted,
      resumePending,
    });
  }

  /**
   * Watchdog poller for Jenkins superapp-test-build.
   * If Jenkins crashes, fails during Groovy compilation, or is aborted,
   * this poller detects it and immediately transitions the app to BUILD_FAILED.
   */
  private monitorJenkinsTestBuild(miniAppId: string, releaseVersion: string, queueId?: number) {
    // Only the run this trigger queued: lastBuild can still be an older (e.g. aborted) run
    const tracker = this.jenkinsService.trackTestBuild({ queueId, releaseVersion, triggeredAt: Date.now() });
    let polls = 0;
    // The Jenkinsfile aborts itself after 60 minutes; allow for time in the queue
    const maxPolls = 420; // 420 * 10s = 70 minutes
    const interval = setInterval(async () => {
      polls++;
      try {
        const app = await this.miniappRepository.findOne({
          where: { id: miniAppId },
        });
        await this.runs?.attach(app);
        if (!app || app.buildStatus !== 'BUILDING' || polls >= maxPolls) {
          clearInterval(interval);
          if (app && app.buildStatus === 'BUILDING' && polls >= maxPolls) {
            await this.markBuildFailed(
              miniAppId,
              releaseVersion,
              'SuperApp build pipeline timed out after 70 minutes.',
            );
          }
          return;
        }

        const jStatus = await tracker.poll();
        if (jStatus.available && jStatus.state === 'finished') {
          clearInterval(interval);
          if (jStatus.result === 'FAILURE' || jStatus.result === 'ABORTED') {
            const errorLine = extractJenkinsFailureReason(
              jStatus.consoleText,
              `Jenkins pipeline build ended with ${jStatus.result || 'FAILURE'}.`,
            );

            this.logger.warn(
              `Jenkins test build #${jStatus.buildNumber ?? '?'} failure detected by watchdog for app ${miniAppId}: ${errorLine}`,
            );
            await this.markBuildFailed(miniAppId, releaseVersion, errorLine);
          }
        }
      } catch (err: any) {
        this.logger.debug(`Jenkins watchdog poll error: ${err.message}`);
      }
    }, 10_000);
  }

  /**
   * Transitions a building miniApp to BUILD_FAILED, updates buildStages, and emits build completed socket event.
   */
  private async markBuildFailed(
    miniAppId: string,
    releaseVersion: string,
    errorMessage: string,
  ) {
    const app = await this.miniappRepository.findOne({
      where: { id: miniAppId },
    });
    await this.runs?.attach(app);
    if (!app || app.buildStatus !== 'BUILDING') return;

    const stages: Record<string, any> = { ...(app.buildStages || {}) };
    let hadRunning = false;
    for (const k of Object.keys(stages)) {
      if (stages[k]?.status === 'RUNNING') {
        stages[k] = {
          ...stages[k],
          status: 'FAILED',
          details: errorMessage,
          updatedAt: new Date().toISOString(),
        };
        hadRunning = true;
      }
    }
    if (!hadRunning) {
      stages.preflight = {
        id: 'preflight',
        name: '1. Pre-Flight & Source Checkout',
        status: 'FAILED',
        details: errorMessage,
        updatedAt: new Date().toISOString(),
      };
      if (!stages.compile) {
        stages.compile = {
          id: 'compile',
          name: '2. Compile APK',
          status: 'PENDING',
          details: 'Stage aborted due to pre-flight failure.',
        };
      }
      if (!stages.publish) {
        stages.publish = {
          id: 'publish',
          name: '3. Publish to Nexus & Finalize',
          status: 'PENDING',
          details: 'Stage aborted due to packaging failure.',
        };
      }
    }

    const pendingReview = isPendingReviewVersion(app);
    if (!pendingReview) {
      app.lifecycleStatus = MiniAppLifecycleStatus.APPROVED as any;
    }
    app.buildStatus = 'FAILED';
    app.buildError = errorMessage;
    app.buildStages = stages;
    await this.miniappRepository.save(app);
    if (!pendingReview) {
      await persistAppVersions(this.miniappRepository, app);
    }
    await this.runs?.syncBuildFromApp(app);

    this.notificationsService.emitBuildCompleted({
      miniAppId: app.id,
      appName: app.name || 'superapp',
      releaseVersion,
      status: 'FAILED',
      error: errorMessage,
    } as any);

    this.notificationsService.emitBuildStageUpdate({
      miniAppId: app.id,
      appName: app.name || 'superapp',
      releaseVersion,
      stage: stages.preflight,
      stages,
    });

    if (app.ownerId) {
      await this.notificationsService.createNotification(
        app.ownerId,
        'SuperApp Test Build Failed',
        `Test build compilation (${releaseVersion}) for "${app.name}" failed: ${errorMessage}`,
        'BUILD_FAILED',
        app.id,
        { releaseVersion, error: errorMessage },
      );
    }
  }
}
