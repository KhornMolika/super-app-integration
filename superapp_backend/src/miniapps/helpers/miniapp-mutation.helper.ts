import {
  Injectable,
  Logger,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import {
  MiniApp,
  MiniAppLifecycleStatus,
  MiniAppAvailabilityStatus,
  isMiniAppLive,
} from '../entities/miniapp.entity';
import { appVersionStage } from '../status/app-status';
import { MiniAppLegal } from '../entities/miniapp-legal.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { StaffProfile } from '../../staff/entities/staff-profile.entity';
import { StorageService } from '../../storage/storage.service';
import { DomainAssociationHelper } from './domain-association.helper';
import { NotificationsService, MailService } from '../../notifications';
import { MiniappValidationHelper } from './miniapp-validation.helper';
import { CapabilityDetectorHelper } from './capability-detector.helper';
import { VersionDiffHelper } from './version-diff.helper';
import { inferPackageNameFromGitUrl } from '../../integrations/git/git-integration.service';
import { resolveOrganizationDetails } from '../../organizations/helpers/organization-resolver.helper';
import { OrganizationsService } from '../../organizations/organizations.service';
import { NexusIntegrationService } from '../../integrations/nexus/nexus-integration.service';
import {
  DEFAULT_IOS_VERSION,
  DEFAULT_MAVEN_GROUP_ID,
} from '../../sdk-artifacts/sdk-artifact-upload.service';
import { PubspecPrecheckService } from '../../integrations/flutter/pubspec-precheck.service';
import { MiniAppRunsService } from '../miniapp-runs.service';
import {
  buildFlutterCompatibilityChecks,
  checkMiniAppDependenciesAgainstHost,
} from '../../integrations/flutter/pub-version-compatibility.util';

/** Where one mini app's published files live in Nexus. */
export function nexusTargetsFor(app: MiniApp): {
  pubPackage?: string;
  maven?: { groupId: string; artifactId: string };
  ios?: { module: string; version: string };
} {
  const cfg = app.integrationConfig || {};
  const method = String(app.integrationMethod || '').toUpperCase();
  if (method === 'FLUTTER_PACKAGE') {
    // Only uploaded archives are published to pub-hosted; Git sources are not
    const source = String(cfg.sourceType || 'ARTIFACT').toUpperCase();
    const fromGit = source.includes('GIT') || source.includes('SOURCE') || Boolean(cfg.repoUrl || cfg.gitUrl);
    // nexusPublishedPackage: the name Nexus filed it under (from the archive's pubspec.yaml)
    const name = cfg.nexusPublishedPackage || cfg.packageName;
    return !fromGit && name ? { pubPackage: String(name) } : {};
  }
  if (method === 'NATIVE_SDK') {
    return {
      maven: {
        groupId: cfg.androidMavenGroupId || DEFAULT_MAVEN_GROUP_ID,
        artifactId: cfg.androidMavenArtifactId || app.appId,
      },
      ios: {
        module: cfg.iosModuleName || app.appId,
        version: cfg.iosVersion || DEFAULT_IOS_VERSION,
      },
    };
  }
  return {};
}
import { secureFlutterIntegrationConfig } from './flutter-credential.helper';
import {
  HOME_WIDGET_FIELD,
  normalizeHomeWidget,
  sameHomeWidget,
} from '../home-widget';
import { persistAppVersions } from '../versions/miniapp-versions.service';
import { nonInfoKeys } from '../miniapp-field-registry';

/**
 * Fields that are not mini_apps columns (they live on the version rows, or
 * are worked out from the app status): create() and merge() leave them out.
 * The lifecycle comes before availability: both set the app status.
 */
const VERSION_FIELDS = [
  'integrationConfig',
  'homeWidget',
  'verificationToken',
  'isDomainVerified',
  'domainVerifiedAt',
  'currentReleaseVersion',
  'lifecycleStatus',
  'availabilityStatus',
] as const;
function copyVersionFields(target: any, data: any): void {
  for (const k of VERSION_FIELDS) if (data?.[k] !== undefined) target[k] = data[k];
}

/** Live, or live and suspended: changes go through a new version. */
function isLiveOrSuspended(app: MiniApp): boolean {
  const status = String(app.appStatus || '').toUpperCase();
  if (status) return status === 'LIVE' || status === 'SUSPENDED';
  return (
    isMiniAppLive(app) ||
    (app as any).status === 'ACTIVE' ||
    app.availabilityStatus === MiniAppAvailabilityStatus.SUSPENDED
  );
}

/** A test or release build is running right now for this app. */
function buildIsRunning(app: MiniApp): boolean {
  const build = String((app as any).buildStatus || '').toUpperCase();
  return (
    String(app.lifecycleStatus) === 'BUILDING' ||
    ['BUILDING', 'QUEUED', 'RUNNING'].includes(build)
  );
}

/** Listing fields as [stored key, request aliases]; legal ones live on app.legal. */
const LISTING_FIELDS: Array<[string, string[]]> = [
  ['name', ['name']],
  ['tagline', ['tagline', 'shortDescription']],
  ['description', ['description', 'fullDescription']],
  ['logo', ['logo', 'iconUrl']],
  ['supportEmail', ['supportEmail']],
  ['termsUrl', ['termsUrl']],
  ['termsDescription', ['termsDescription']],
  ['privacyPolicyUrl', ['privacyPolicyUrl']],
  ['privacyPolicyDescription', ['privacyPolicyDescription']],
];

/**
 * True when the request changes a listing field users see, compared with the
 * version in review (if any) or the live app. The alerts chat is not one.
 */
export function listingInfoChanged(app: MiniApp, data: any): boolean {
  const rev = app.pendingRevision || {};
  const legal: any = (app as any).legal || {};
  const norm = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());
  return LISTING_FIELDS.some(([key, aliases]) => {
    const incoming = aliases.map((a) => data?.[a]).find((v) => v !== undefined);
    if (incoming === undefined) return false;
    const current =
      rev[key] ??
      (key === 'tagline' ? rev.shortDescription : undefined) ??
      (key === 'description' ? rev.fullDescription : undefined) ??
      (app as any)[key] ??
      legal[key];
    return norm(incoming) !== norm(current);
  });
}

/** 1.4.2 -> 1.4.3 (no version yet: 1.0.1). */
export function nextPatchVersion(current?: string | null): string {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(current || '').trim());
  if (!m) return '1.0.1';
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

@Injectable()
export class MiniappMutationHelper {
  private readonly logger = new Logger(MiniappMutationHelper.name);

  constructor(
    @InjectRepository(MiniApp)
    private miniappRepository: Repository<MiniApp>,
    private storageService: StorageService,
    private domainAssociationHelper: DomainAssociationHelper,
    private mailService: MailService,
    private notificationsService: NotificationsService,
    private validationHelper: MiniappValidationHelper,
    private permissionDetectorHelper: CapabilityDetectorHelper,
    @Optional()
    @InjectRepository(Organization)
    private organizationRepository?: Repository<Organization> | any,
    @Optional()
    private organizationsService?: OrganizationsService,
    @Optional()
    private nexusService?: NexusIntegrationService,
    @Optional()
    private pubspecPrecheckService?: PubspecPrecheckService,
    @Optional()
    private runs?: MiniAppRunsService,
  ) {}

  /**
   * Removes the app's MinIO objects: the exact keys saved on the app or its pending
   * revision, and everything in its folders (by App ID and by UUID).
   */
  private async cleanUpMinio(app: MiniApp): Promise<{ removed: string[]; failed: string[] }> {
    const removed: string[] = [];
    const failed: string[] = [];
    const s = this.storageService;
    if (!s) return { removed, failed };

    const configs = [app.integrationConfig, (app.pendingRevision as any)?.integrationConfig].filter(Boolean) as any[];
    const exact: Array<[string, string]> = [];
    for (const cfg of configs) {
      if (cfg.packageStoragePath) exact.push([s.packageSubmissionsBucket, cfg.packageStoragePath]);
      if (cfg.minioKey && cfg.minioKey !== cfg.packageStoragePath) exact.push([s.packageSubmissionsBucket, cfg.minioKey]);
      if (cfg.iosMinioKey) exact.push([s.sdkSubmissionsBucket, cfg.iosMinioKey]);
      if (cfg.androidMinioKey) exact.push([s.sdkSubmissionsBucket, cfg.androidMinioKey]);
    }
    for (const [bucket, key] of exact) {
      await s.deleteObject(bucket, key); // logs, never throws; a missing key is fine
    }

    // Folder ids must be a plain path segment: never let a bad value widen the prefix.
    // Dots are allowed (App IDs are usually com.fsa.x, and their logo folder is
    // miniapps/com.fsa.x/), but not "..", a leading dot, or a slash.
    const SEGMENT = /^(?!.*\.\.)[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
    const ids = [...new Set([app.appId, app.id].filter((v) => typeof v === 'string' && SEGMENT.test(v)))];
    const folders: Array<[string, string]> = [];
    for (const id of ids) {
      folders.push(
        [s.packageSubmissionsBucket, `quarantine/packages/${id}/`],
        [s.packageSubmissionsBucket, `pending/${id}/`],
        [s.sdkSubmissionsBucket, `quarantine/sdks/${id}/`],
        [s.sdkSubmissionsBucket, `pending/${id}/`],
        [s.assetsBucket, `miniapps/${id}/`],
        [s.packageSubmissionsBucket, `reports/security/${id}/`],
      );
    }
    const seen = new Set<string>();
    for (const [bucket, prefix] of folders) {
      const k = `${bucket}/${prefix}`;
      if (seen.has(k)) continue; // the buckets are often the same one
      seen.add(k);
      try {
        const res = await s.deleteByPrefix(bucket, prefix);
        removed.push(...res.removed.map((key) => `${bucket}/${key}`));
        failed.push(...res.failed.map((f) => `${bucket}/${f}`));
      } catch (err: any) {
        failed.push(`${bucket}/${prefix}: ${err?.message || err}`);
      }
    }

    // A logo stored elsewhere (older uploads, another folder layout)
    if (app.logo) {
      try {
        await s.deleteLogo(app.logo);
      } catch (err: any) {
        failed.push(`logo: ${err?.message || err}`);
      }
    }
    return { removed, failed };
  }

  /**
   * Removes this app's files from Nexus (also those of a pending revision), keeping
   * any package or SDK coordinate that another mini app still uses.
   */
  private async cleanUpNexus(app: MiniApp) {
    const result = { removed: [] as string[], failed: [] as string[], kept: [] as string[] };
    const targets = nexusTargetsFor(app);
    const rev: any = app.pendingRevision;
    if (rev?.integrationConfig) {
      const revTargets = nexusTargetsFor({
        ...app,
        integrationMethod: rev.integrationMethod ?? app.integrationMethod,
        integrationConfig: rev.integrationConfig,
      } as MiniApp);
      targets.pubPackage ??= revTargets.pubPackage;
      targets.maven ??= revTargets.maven;
      targets.ios ??= revTargets.ios;
    }
    if (!this.nexusService || (!targets.pubPackage && !targets.maven && !targets.ios)) {
      return result;
    }

    const others = (await this.miniappRepository.find()).filter((o) => o.id !== app.id);
    const usedBy = (pick: (t: ReturnType<typeof nexusTargetsFor>) => string | undefined, value?: string) =>
      value ? others.find((o) => pick(nexusTargetsFor(o)) === value)?.appId : undefined;

    const pubKey = targets.pubPackage?.trim().replace(/-/g, '_').toLowerCase();
    const mavenKey = targets.maven ? `${targets.maven.groupId}:${targets.maven.artifactId}` : undefined;
    const iosKey = targets.ios ? `${targets.ios.module}@${targets.ios.version}` : undefined;

    const pubOwner = usedBy((t) => t.pubPackage?.trim().replace(/-/g, '_').toLowerCase(), pubKey);
    const mavenOwner = usedBy((t) => (t.maven ? `${t.maven.groupId}:${t.maven.artifactId}` : undefined), mavenKey);
    const iosOwner = usedBy((t) => (t.ios ? `${t.ios.module}@${t.ios.version}` : undefined), iosKey);
    if (pubOwner) { result.kept.push(`${pubKey}: still used by ${pubOwner}`); delete targets.pubPackage; }
    if (mavenOwner) { result.kept.push(`${mavenKey}: still used by ${mavenOwner}`); delete targets.maven; }
    if (iosOwner) { result.kept.push(`${iosKey}: still used by ${iosOwner}`); delete targets.ios; }

    try {
      const res = await this.nexusService.deleteMiniAppArtifacts(targets);
      result.removed.push(...res.removed);
      result.failed.push(...res.failed);
    } catch (err) {
      result.failed.push(`Nexus: ${(err as Error).message}`);
    }
    return result;
  }

  private async resolveOrganization(input?: string): Promise<{ name: string; code: string; id?: string }> {
    const clean = input?.trim();
    if (clean && this.organizationRepository?.findOne) {
      const org = await this.organizationRepository.findOne({
        where: [{ name: clean }, { code: clean }, { id: clean }],
      });
      if (org?.code) return { name: org.name, code: org.code, id: org.id };
    }
    if (this.organizationsService?.resolveOrganization) {
      const resolved = await this.organizationsService.resolveOrganization(input);
      if (resolved && resolved.code) {
        return resolved;
      }
    }
    return resolveOrganizationDetails(input, this.organizationRepository);
  }

  private assertWidgetSurvivesMethodSwitch(
    existing: MiniApp,
    data: Partial<MiniApp>,
  ): void {
    const newMethod = data.integrationMethod;
    const previousMethod =
      existing.pendingRevision?.integrationMethod ?? existing.integrationMethod;
    if (
      !newMethod ||
      newMethod === previousMethod ||
      data.homeWidget !== undefined ||
      !Object.hasOwn(HOME_WIDGET_FIELD, newMethod)
    ) {
      return;
    }
    const previousWidget =
      existing.pendingRevision?.homeWidget !== undefined
        ? existing.pendingRevision.homeWidget
        : existing.homeWidget;
    if (!previousWidget) return;
    const field = HOME_WIDGET_FIELD[newMethod as keyof typeof HOME_WIDGET_FIELD];
    if (!previousWidget[field]) {
      throw new BadRequestException(
        `Home widget: re-enter the widget field for ${newMethod}.`,
      );
    }
  }

  async create(
    data: any,
    actorId?: string,
    logActivityFn?: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ): Promise<MiniApp> {
    const homeWidget = normalizeHomeWidget(
      data.homeWidget,
      data.integrationMethod,
      data.integrationConfig,
    );
    if (homeWidget !== undefined) data.homeWidget = homeWidget;

    delete data.status;
    delete data.category;
    data.lifecycleStatus = data.lifecycleStatus || MiniAppLifecycleStatus.DRAFT;
    data.currentReleaseVersion = undefined;
    data.pendingRevision = null;

    if (data.shortDescription !== undefined && !data.tagline) {
      data.tagline = data.shortDescription;
    }
    if (data.fullDescription !== undefined && !data.description) {
      data.description = data.fullDescription;
    }
    if (!data.alertTelegramChatId && data.teamTelegramChatId) {
      data.alertTelegramChatId = data.teamTelegramChatId;
    }
    if (!data.logo && data.iconUrl) {
      data.logo = data.iconUrl;
    }
    if (
      !data.legal &&
      (data.termsUrl ||
        data.termsDescription ||
        data.privacyPolicyUrl ||
        data.privacyPolicyDescription)
    ) {
      data.legal = {
        termsUrl: data.termsUrl,
        termsDescription: data.termsDescription,
        privacyPolicyUrl: data.privacyPolicyUrl,
        privacyPolicyDescription: data.privacyPolicyDescription,
      };
    }

    // Resolve & normalize organization name and short code (e.g. FTC, IRC, etc.)
    let orgInfo = await this.resolveOrganization(data.organization);
    if ((!orgInfo.id || !orgInfo.name) && data.organizationId && this.organizationRepository?.findOne) {
      const orgById = await this.organizationRepository.findOne({
        where: [{ id: data.organizationId }, { code: data.organizationId }, { name: data.organizationId }],
      });
      if (orgById) {
        orgInfo = { name: orgById.name, code: orgById.code, id: orgById.id };
      }
    }
    if (orgInfo.name) data.organization = orgInfo.name;
    if (orgInfo.code) data.organizationCode = orgInfo.code;
    if (orgInfo.id) {
      data.organizationId = orgInfo.id;
    }
    // mini_apps.organizationId is NOT NULL: fall back to the creator's agency
    if (!data.organizationId && actorId && this.organizationRepository?.manager) {
      const profile = await this.organizationRepository.manager.findOne(StaffProfile, {
        where: { identityId: actorId },
      });
      if (profile?.organizationId) data.organizationId = profile.organizationId;
    }
    if (!data.organizationId) {
      throw new BadRequestException(
        'An owning organization is required. Select the regulatory authority that publishes this Mini App.',
      );
    }

    // Ensure slug is populated
    if (!data.slug && data.name) {
      data.slug = data.name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    }


    // Automatically upload base64 image data to MinIO object storage on submission
    const isBase64Logo =
      data.logo &&
      (data.logo.startsWith('data:') ||
        (data.logo.length > 500 && !data.logo.startsWith('http')));
    if (isBase64Logo) {
      try {
        const rawTargetId = String(data.appId || `miniapp_${Date.now()}`);
        const targetId = rawTargetId.replace(/:\/\/.*/, '').replace(/[^a-zA-Z0-9_.-]/g, '_');
        data.logo = await this.storageService.uploadBase64(
          data.logo,
          `miniapps/${targetId}/logos/logo.png`,
        );
      } catch (err: any) {
        this.logger.error(`Failed to store logo in MinIO: ${err.message}`);
      }
    }

    if (!data.capabilities) {
      data.capabilities = data.permissions || [];
    }

    if (data.integrationMethod === 'WEBVIEW') {
      if (!data.verificationToken) {
        data.verificationToken =
          data.integrationConfig?.verificationToken ||
          this.domainAssociationHelper.generateVerificationToken();
      }
      if (data.integrationConfig) {
        data.integrationConfig.verificationToken = data.verificationToken;
      }
    } else if (data.integrationMethod === 'FLUTTER_PACKAGE') {
      if (data.integrationConfig) {
        data.integrationConfig = secureFlutterIntegrationConfig(
          data.integrationConfig,
        );
        if (
          !data.integrationConfig.packageName &&
          data.integrationConfig.gitUrl
        ) {
          data.integrationConfig.packageName = inferPackageNameFromGitUrl(
            data.integrationConfig.gitUrl,
            data.integrationConfig.gitPath || data.integrationConfig.path,
          );
        }
      }
    }

    const packageVer =
      data.integrationConfig?.gitTag ||
      data.integrationConfig?.ref ||
      data.integrationConfig?.versionConstraint?.replace(/^[\^~>=<]+/, '') ||
      data.version ||
      '1.0.0';
    data.version = packageVer;
    data.currentReleaseVersion = packageVer;

    if (!data.versionHistory || data.versionHistory.length === 0) {
      data.versionHistory = [
        {
          version: packageVer,
          gitRef:
            data.integrationConfig?.gitTag ||
            data.integrationConfig?.ref ||
            data.integrationConfig?.gitBranch ||
            packageVer,
          packageName:
            data.integrationConfig?.packageName || data.appId || data.name,
          type: 'PRODUCTION',
          status: 'PENDING_REVIEW',
          changelog:
            data.changelog || `Initial submission of version ${packageVer}`,
          releasedAt: new Date().toISOString(),
          releasedBy: actorId || data.ownerName || 'MiniApp Developer',
          checksum:
            data.integrationConfig?.archiveChecksum ||
            'sha256:' +
              crypto
                .createHash('sha256')
                .update((data.appId || 'miniapp') + packageVer)
                .digest('hex')
                .substring(0, 16),
        },
      ];
    }

    const app = this.miniappRepository.create(data as Partial<MiniApp>);
    // Not columns (they live on the version rows): create() leaves them out
    copyVersionFields(app, data);
    app.capabilities = data.capabilities;
    app.pendingRevision = null;
    let savedApp: MiniApp;
    try {
      savedApp = await this.miniappRepository.save(app);
      await persistAppVersions(this.miniappRepository, app);
    } catch (error: any) {
      if (error.code === '23505') {
        throw new BadRequestException(
          'An app with this App ID already exists.',
        );
      }
      throw error;
    }

    // 1. Dispatch Notification (WebSocket + Telegram to MA Manager, MA Team Group, & SA Admins)
    const isDraft =
      savedApp.lifecycleStatus === 'DRAFT' ||
      savedApp.lifecycleStatus === MiniAppLifecycleStatus.DRAFT ||
      (savedApp as any).status === 'DRAFT';

    const targetUserId = savedApp.ownerId || actorId || '';
    if (targetUserId) {
      const orgName =
        savedApp.organizationRelation?.name ||
        (savedApp as any).organization ||
        'Independent Authority';
      const registrantName =
        savedApp.owner?.name ||
        (savedApp as any).ownerName ||
        'Platform Operator';

      if (isDraft) {
        await this.notificationsService.createNotification(
          targetUserId,
          'MiniApp Saved as Draft',
          `MiniApp "${savedApp.name || savedApp.appId}" has been saved as a draft by ${registrantName}.`,
          'MINIAPP_DRAFT_SAVED',
          savedApp.id,
          {
            integrationMethod: savedApp.integrationMethod,
            organization: orgName,
            registrantName,
            teamName: registrantName,
            teamTelegramChatId:
              savedApp.alertTelegramChatId ||
              (savedApp as any).teamTelegramChatId,
          },
        );
      } else {
        await this.notificationsService.createNotification(
          targetUserId,
          'MiniApp Registered',
          `MiniApp "${savedApp.name || savedApp.appId}" has been registered successfully by ${registrantName} and queued for security validation.`,
          'MINIAPP_REGISTERED',
          savedApp.id,
          {
            integrationMethod: savedApp.integrationMethod,
            organization: orgName,
            registrantName,
            teamName: registrantName,
            teamTelegramChatId:
              savedApp.alertTelegramChatId ||
              (savedApp as any).teamTelegramChatId,
          },
        );
      }
    }

    // Kick off async validation only when NOT in draft mode
    if (!isDraft) {
      this.validationHelper
        .validateMiniAppAsync(savedApp, logActivityFn)
        .catch((err) => {
          this.logger.error(
            `Error in async validation for app ${savedApp.id}:`,
            err,
          );
        });

      const ownerEmail =
        savedApp.supportEmail ||
        savedApp.owner?.email ||
        (savedApp as any).ownerEmail;
      if (ownerEmail) {
        await this.mailService.sendRegistrationSuccessEmail(
          ownerEmail,
          savedApp.name || savedApp.appId,
        );
      }
    }

    if (logActivityFn) {
      await logActivityFn(
        savedApp.id,
        actorId || 'system',
        'CREATE',
        `App ${savedApp.name} Created`,
        isDraft ? 'Initial draft saved' : 'Initial draft creation',
        'CREATE_MINI_APP',
        null,
        savedApp,
      );
    }

    return savedApp;
  }

  /**
   * Applies listing info (miniapp-field-registry INFO_FIELDS) to the app
   * directly: no new version, no scan, no review. Used by PATCH /:id/info and
   * by the fast-track of PATCH /:id when nothing else changed.
   */
  private async applyInfoFields(
    existing: MiniApp,
    d: any,
    actorId?: string,
    logActivityFn?: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ): Promise<MiniApp> {
    if (d.name !== undefined) existing.name = d.name;
    if (d.tagline !== undefined || d.shortDescription !== undefined) {
      existing.tagline = d.tagline ?? d.shortDescription;
    }
    if (d.description !== undefined || d.fullDescription !== undefined) {
      existing.description = d.description ?? d.fullDescription;
    }
    if (d.logo !== undefined) existing.logo = d.logo;
    if (
      d.alertTelegramChatId !== undefined ||
      d.teamTelegramChatId !== undefined
    ) {
      existing.alertTelegramChatId =
        d.alertTelegramChatId ?? d.teamTelegramChatId;
    }
    if (d.supportEmail !== undefined) existing.supportEmail = d.supportEmail;
    if (d.homeWidget !== undefined) {
      existing.homeWidget = d.homeWidget;
    }

    if (
      d.termsUrl !== undefined ||
      d.termsDescription !== undefined ||
      d.privacyPolicyUrl !== undefined ||
      d.privacyPolicyDescription !== undefined
    ) {
      const legalRepo =
        this.miniappRepository.manager.getRepository(MiniAppLegal);
      let legal =
        existing.legal ||
        (await legalRepo.findOne({ where: { miniAppId: existing.id } }));
      if (!legal) {
        legal = legalRepo.create({ miniAppId: existing.id });
      }
      if (d.termsUrl !== undefined) legal.termsUrl = d.termsUrl;
      if (d.termsDescription !== undefined)
        legal.termsDescription = d.termsDescription;
      if (d.privacyPolicyUrl !== undefined)
        legal.privacyPolicyUrl = d.privacyPolicyUrl;
      if (d.privacyPolicyDescription !== undefined)
        legal.privacyPolicyDescription = d.privacyPolicyDescription;
      existing.legal = await legalRepo.save(legal);
    }

    // Keep pendingRevision branding in sync if one already exists
    if (existing.pendingRevision) {
      existing.pendingRevision = {
        ...existing.pendingRevision,
        name: existing.name,
        tagline: existing.tagline,
        shortDescription: existing.tagline,
        description: existing.description,
        fullDescription: existing.description,
        logo: existing.logo,
        termsUrl: existing.legal?.termsUrl || d.termsUrl,
        termsDescription:
          existing.legal?.termsDescription || d.termsDescription,
        privacyPolicyUrl:
          existing.legal?.privacyPolicyUrl || d.privacyPolicyUrl,
        privacyPolicyDescription:
          existing.legal?.privacyPolicyDescription ||
          d.privacyPolicyDescription,
        supportEmail: existing.supportEmail,
        alertTelegramChatId: existing.alertTelegramChatId,
        teamTelegramChatId: existing.alertTelegramChatId,
        ...(d.homeWidget !== undefined ? { homeWidget: d.homeWidget } : {}),
      };
    }

    await this.miniappRepository.save(existing);
    await persistAppVersions(this.miniappRepository, existing);
    const updated = await this.miniappRepository.findOne({
      where: { id: existing.id },
      relations: { issues: true, collaborators: true, legal: true },
    });
    if (logActivityFn) {
      await logActivityFn(
        existing.id,
        actorId || 'system',
        'UPDATE',
        `General Information Updated for ${existing.name}`,
        'Metadata updated directly (fast-tracked without SA review or security scan)',
        'UPDATE_MINI_APP_METADATA',
        existing,
        updated,
      );
    }
    const result: any = updated || existing;
    // The Back Office shows "updated live" for this (it never got the flag)
    result.isFastTrack = true;
    return result;
  }

  /**
   * PATCH /:id/info: listing info only. Any other key is refused, so a change
   * that needs review can never go live through here.
   */
  /**
   * Editing (and submit) happen only on a DRAFT version. A live or suspended
   * app with nothing in progress may edit: the change becomes a new DRAFT
   * revision. Anything else (in review, changes requested, testing, ready to
   * publish) is 409: revert it to draft first.
   */
  private assertVersionEditable(existing: MiniApp): void {
    const status = String(existing.appStatus || '').toUpperCase();
    if (status === 'ARCHIVED' || existing.lifecycleStatus === 'ARCHIVED') {
      throw new BadRequestException(
        'This mini app is archived. A Super Admin must restore it before it can be edited.',
      );
    }
    const stage = appVersionStage(existing);
    if (stage === 'DRAFT') return;
    if (
      (status === 'LIVE' || status === 'SUSPENDED') &&
      !existing.pendingRevision
    ) {
      return; // nothing in progress: the edit stages a new DRAFT revision
    }
    throw new ConflictException({
      statusCode: 409,
      error: 'MINIAPP_VERSION_NOT_EDITABLE',
      message:
        stage === 'CHANGES_REQUESTED'
          ? 'This version has changes requested. Revert it to draft before editing.'
          : `Only a DRAFT version can be edited (current stage: ${stage || 'unknown'}).`,
    });
  }

  async updateInfo(
    existing: MiniApp,
    body: Record<string, any>,
    actorId?: string,
    logActivityFn?: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ): Promise<MiniApp> {
    const extra = nonInfoKeys(body);
    if (extra.length) {
      throw new BadRequestException(
        `These fields can't be changed here: ${extra.join(', ')}. Use Update environment, which starts a new version.`,
      );
    }
    this.assertVersionEditable(existing);
    const d: any = { ...body };
    if (d.shortDescription !== undefined && d.tagline === undefined)
      d.tagline = d.shortDescription;
    if (d.fullDescription !== undefined && d.description === undefined)
      d.description = d.fullDescription;
    if (d.iconUrl !== undefined && d.logo === undefined) d.logo = d.iconUrl;
    if (typeof d.name === 'string') {
      d.name = d.name.trim();
      if (!d.name) throw new BadRequestException("The name can't be empty.");
    }
    await this.storeInlineLogo(existing, d);
    // Live or suspended: what users see changes only with a reviewed version
    if (isLiveOrSuspended(existing)) {
      return this.stageRevision(existing, d, { infoOnly: true }, actorId, logActivityFn);
    }
    return this.applyInfoFields(existing, d, actorId, logActivityFn);
  }

  /**
   * Live or suspended app: the change becomes a new version (pendingRevision)
   * that a Super Admin publishes. With `infoOnly` (listing info: name, logo,
   * contacts, legal) there is no security scan or test build; any change to
   * what runs on phones is scanned again. A version already in review is
   * updated, not replaced.
   */
  private async stageRevision(
    existing: MiniApp,
    data: any,
    { infoOnly }: { infoOnly: boolean },
    actorId?: string,
    logActivityFn?: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
  ): Promise<MiniApp> {
    const d = data;
    if (
      infoOnly &&
      !existing.pendingRevision &&
      !listingInfoChanged(existing, data)
    ) {
      // Nothing users see changed: no new version. The alerts chat is
      // internal routing, so a new chat id applies straight away.
      const chat = d.alertTelegramChatId ?? d.teamTelegramChatId;
      if (chat !== undefined && chat !== existing.alertTelegramChatId) {
        existing.alertTelegramChatId = chat;
        await this.miniappRepository.save(existing);
      }
      const current = await this.miniappRepository.findOne({
        where: { id: existing.id },
        relations: { issues: true, collaborators: true, legal: true },
      });
      return current || existing;
    }
    if (
      d.alertTelegramChatId !== undefined ||
      d.teamTelegramChatId !== undefined
    ) {
      existing.alertTelegramChatId =
        d.alertTelegramChatId ?? d.teamTelegramChatId;
    }
    const existingRev = existing.pendingRevision || {};
    // A version already in review keeps its scan unless the setup changes now
    const revInfoOnly =
      infoOnly && (!existing.pendingRevision || existingRev.infoOnly === true);
    const resolvedRevConfig =
      data.integrationMethod === 'FLUTTER_PACKAGE' ||
      existing.integrationMethod === 'FLUTTER_PACKAGE'
        ? secureFlutterIntegrationConfig(
            data.integrationConfig,
            existingRev.integrationConfig ?? existing.integrationConfig,
          )
        : (data.integrationConfig ??
          existingRev.integrationConfig ??
          existing.integrationConfig);
    // A listing-only version keeps the live package; its number is the next patch
    const resolvedRevVersion = infoOnly
      ? existingRev.version || nextPatchVersion(existing.currentReleaseVersion)
      : (data as any).version ||
      resolvedRevConfig?.packageVersion ||
      (typeof resolvedRevConfig?.versionConstraint === 'string'
        ? resolvedRevConfig.versionConstraint.replace(/^[\^~>=<]+/, '').trim()
        : undefined) ||
      existingRev.version ||
      existingRev.packageVersion ||
      undefined;
    const revisionData = {
      ...existingRev,
      ...(resolvedRevVersion ? { version: resolvedRevVersion } : {}),
      name: d.name ?? existingRev.name ?? existing.name,
      tagline:
        d.tagline ??
        d.shortDescription ??
        existingRev.tagline ??
        existingRev.shortDescription ??
        existing.tagline,
      shortDescription:
        d.shortDescription ??
        d.tagline ??
        existingRev.shortDescription ??
        existingRev.tagline ??
        existing.tagline,
      description:
        d.description ??
        d.fullDescription ??
        existingRev.description ??
        existingRev.fullDescription ??
        existing.description,
      fullDescription:
        d.fullDescription ??
        d.description ??
        existingRev.fullDescription ??
        existingRev.description ??
        existing.description,
      logo: d.logo ?? existingRev.logo ?? existing.logo,
      targetAudience:
        d.targetAudience ??
        existingRev.targetAudience ??
        existing.targetAudience,
      termsUrl:
        d.termsUrl ?? existingRev.termsUrl ?? existing.legal?.termsUrl,
      termsDescription:
        d.termsDescription ??
        existingRev.termsDescription ??
        existing.legal?.termsDescription,
      privacyPolicyUrl:
        d.privacyPolicyUrl ??
        existingRev.privacyPolicyUrl ??
        existing.legal?.privacyPolicyUrl,
      privacyPolicyDescription:
        d.privacyPolicyDescription ??
        existingRev.privacyPolicyDescription ??
        existing.legal?.privacyPolicyDescription,
      ownerName:
        data.ownerName ??
        existingRev.ownerName ??
        (existing as any).ownerName,
      ownerEmail:
        data.ownerEmail ??
        existingRev.ownerEmail ??
        (existing as any).ownerEmail,
      supportEmail:
        data.supportEmail ??
        existingRev.supportEmail ??
        existing.supportEmail,
      teamName:
        data.teamName ?? existingRev.teamName ?? (existing as any).teamName,
      teamTelegramChatId:
        data.teamTelegramChatId ??
        data.alertTelegramChatId ??
        existingRev.teamTelegramChatId ??
        existing.alertTelegramChatId,
      alertTelegramChatId:
        data.alertTelegramChatId ??
        data.teamTelegramChatId ??
        existingRev.alertTelegramChatId ??
        existing.alertTelegramChatId,
      integrationMethod:
        data.integrationMethod ??
        existingRev.integrationMethod ??
        existing.integrationMethod,
      integrationConfig: resolvedRevConfig,
      permissions:
        data.permissions ??
        data.capabilities ??
        existingRev.permissions ??
        (existing as any).permissions,
      capabilities:
        data.capabilities ??
        data.permissions ??
        existingRev.capabilities ??
        existing.capabilities,
      securityChecks:
        data.securityChecks ??
        existingRev.securityChecks ??
        existing.securityChecks,
      isDomainVerified:
        data.isDomainVerified ??
        existingRev.isDomainVerified ??
        existing.isDomainVerified,
      domainVerifiedAt:
        data.domainVerifiedAt ??
        existingRev.domainVerifiedAt ??
        existing.domainVerifiedAt,
      verificationToken:
        data.verificationToken ??
        existingRev.verificationToken ??
        existing.verificationToken,
      homeWidget:
        data.homeWidget !== undefined
          ? data.homeWidget
          : existingRev.homeWidget !== undefined
            ? existingRev.homeWidget
            : (existing.homeWidget ?? null),
      changelog:
        data.changelog ||
        existingRev.changelog ||
        'Feature updates and improvements',
      justification:
        data.justification ||
        existingRev.justification ||
        'Platform capability request',
      // infoOnly: nothing that runs on phones changed, so no scan or test
      // build; a Super Admin still reviews it before it is published
      infoOnly: revInfoOnly,
      // Editing never submits: the revision stays a draft until Submit.
      revisionStatus: 'DRAFT',
      validationStatus: revInfoOnly
        ? existingRev.validationStatus || 'PASSED'
        : null,
      submittedAt: null,
      updatedAt: new Date().toISOString(),
    };

    existing.pendingRevision = revisionData;
    await this.miniappRepository.save(existing);
    await persistAppVersions(this.miniappRepository, existing);

    const updated = await this.miniappRepository.findOne({
      where: { id: existing.id },
      relations: { issues: true, collaborators: true },
    });

    if (logActivityFn) {
      await logActivityFn(
        existing.id,
        actorId || 'system',
        'UPDATE_REVISION',
        `Revision Saved for ${existing.name}`,
        revInfoOnly
          ? `Listing changes saved as draft version ${revisionData.version ?? ''} (no security scan)`
          : 'Draft revision updated with security/build changes; submit it for review',
        'UPDATE_MINI_APP_REVISION',
        existing,
        updated,
      );
    }

    await this.notificationsService.createNotification(
      existing.ownerId || '',
      'Revision Saved as Draft',
      revInfoOnly
        ? `Listing changes for "${existing.name}" were saved as a draft version. Submit it for Super Admin review.`
        : `The draft revision for "${existing.name}" was updated. Submit it for security scanning and Super Admin approval.`,
      'REVISION_SAVED',
      existing.id,
      {
        id: existing.id,
        name: existing.name,
        appId: existing.appId,
        changelog: revisionData.changelog,
        justification: revisionData.justification,
      },
    );

    return updated || existing;
  }

  /** A logo sent as image data is stored in MinIO; the app keeps its URL. */
  private async storeInlineLogo(existing: MiniApp, data: any): Promise<void> {
    const isBase64Logo =
      data.logo &&
      (data.logo.startsWith('data:') ||
        (data.logo.length > 500 && !data.logo.startsWith('http')));
    if (!isBase64Logo) return;
    try {
      const rawTargetId = String(data.appId || existing.appId || existing.id);
      const targetId = rawTargetId
        .replace(/:\/\/.*/, '')
        .replace(/[^a-zA-Z0-9_.-]/g, '_');
      data.logo = await this.storageService.uploadBase64(
        data.logo,
        `miniapps/${targetId}/logos/logo.png`,
      );
    } catch (err: any) {
      this.logger.error(`Failed to store logo in MinIO: ${err.message}`);
    }
  }

  /**
   * App ID and slug are generated from the name at registration, then fixed:
   * phones, stored builds and links point to them. Renaming the app keeps
   * them. A draft that was never released may still adjust them.
   */
  private assertIdentityUnchanged(existing: MiniApp, data: any): void {
    const unreleasedDraft =
      String(existing.lifecycleStatus) === 'DRAFT' &&
      !isMiniAppLive(existing) &&
      !(existing as any).liveVersionId;
    for (const [key, label] of [
      ['appId', 'App ID'],
      ['slug', 'URL slug'],
    ] as const) {
      const raw = data[key];
      const next = typeof raw === 'string' ? raw.trim() : raw;
      if (next === undefined || next === null || next === '') {
        delete data[key];
        continue;
      }
      const current = (existing as any)[key];
      if (!current || next === current) continue;
      if (unreleasedDraft) continue;
      throw new BadRequestException(
        `The ${label} can't be changed after registration (it stays ${current}). Renaming the app keeps it.`,
      );
    }
  }

  async update(
    existing: MiniApp,
    data: any,
    actorId?: string,
    logActivityFn?: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
    options: { lockOwnership?: boolean } = {},
  ): Promise<MiniApp> {
    // lockOwnership: the caller may not move the app to another organization or
    // owner (everyone but SUPER_ADMIN). The organization is otherwise resolved
    // from organization below.
    if (options.lockOwnership) {
      for (const key of [
        'organizationId',
        'organization',
        'organizationCode',
        'ownerId',
      ]) {
        delete data[key];
      }
    }
    this.assertIdentityUnchanged(existing, data);
    // Every save edits a DRAFT; the scan starts on the explicit submit.
    delete data.saveAsDraft;
    const effectiveMethod = data.integrationMethod ?? existing.integrationMethod;
    const effectiveConfig =
      data.integrationConfig ??
      existing.pendingRevision?.integrationConfig ??
      existing.integrationConfig;
    const homeWidget = normalizeHomeWidget(
      data.homeWidget,
      effectiveMethod,
      effectiveConfig,
    );
    if (homeWidget !== undefined) data.homeWidget = homeWidget;
    this.assertWidgetSurvivesMethodSwitch(existing, data);

    delete data.status;
    const orgInput = options.lockOwnership
      ? undefined
      : data.organization || data.organizationId || undefined;
    delete data.category;

    if (data.shortDescription !== undefined) {
      data.tagline = data.shortDescription;
      existing.tagline = data.shortDescription;
    }
    if (data.fullDescription !== undefined) {
      data.description = data.fullDescription;
      existing.description = data.fullDescription;
    }
    if (
      data.teamTelegramChatId !== undefined &&
      data.alertTelegramChatId === undefined
    ) {
      data.alertTelegramChatId = data.teamTelegramChatId;
      existing.alertTelegramChatId = data.teamTelegramChatId;
    }
    if (data.iconUrl !== undefined && data.logo === undefined) {
      data.logo = data.iconUrl;
      existing.logo = data.iconUrl;
    }
    // Audience decides who can open the app: on a live app it changes with
    // the next version (staged in pendingRevision below), not on save.
    const liveForAudience =
      isMiniAppLive(existing) ||
      (existing as any).status === 'ACTIVE' ||
      existing.availabilityStatus === MiniAppAvailabilityStatus.SUSPENDED;
    if (data.targetAudience !== undefined && !liveForAudience) {
      existing.targetAudience = data.targetAudience;
    }
    if (
      data.termsUrl !== undefined ||
      data.termsDescription !== undefined ||
      data.privacyPolicyUrl !== undefined ||
      data.privacyPolicyDescription !== undefined
    ) {
      if (!existing.legal) {
        existing.legal = new MiniAppLegal();
        existing.legal.miniApp = existing;
        existing.legal.miniAppId = existing.id;
      }
      if (data.termsUrl !== undefined) existing.legal.termsUrl = data.termsUrl;
      if (data.termsDescription !== undefined)
        existing.legal.termsDescription = data.termsDescription;
      if (data.privacyPolicyUrl !== undefined)
        existing.legal.privacyPolicyUrl = data.privacyPolicyUrl;
      if (data.privacyPolicyDescription !== undefined)
        existing.legal.privacyPolicyDescription = data.privacyPolicyDescription;
    }

    if (data.permissions && Array.isArray(data.permissions)) {
      // Deduplicate permissions array by type
      data.permissions = Array.from(
        new Map(data.permissions.map((p: any) => [p.type, p])).values(),
      );
    }

    this.assertVersionEditable(existing);

    // A running test build would come back for a setup that no longer
    // exists: configuration waits for it (listing info does not).
    if (
      buildIsRunning(existing) &&
      VersionDiffHelper.hasSecurityChanges(existing, data)
    ) {
      throw new ConflictException(
        'A test build is running for this mini app. Change the configuration when it finishes; Edit info works now.',
      );
    }

    // Live or suspended (only live apps can be suspended): edits become a new
    // version. Unreleased apps go back to the scan (a draft only when submitted).
    const isLive = isLiveOrSuspended(existing);

    // Unchanged input keeps its backend-set verification: the client never
    // sends `verifiedClass`, so the stored row (or open revision) wins.
    if (data.homeWidget) {
      const stored = [
        isLive ? existing.pendingRevision?.homeWidget : undefined,
        existing.homeWidget,
      ].find((w) => w && sameHomeWidget(data.homeWidget, w));
      if (stored) data.homeWidget = stored;
    }

    // Automatically upload base64 image data to MinIO object storage on submission
    await this.storeInlineLogo(existing, data);

    if (isLive) {
      const infoOnly = !VersionDiffHelper.hasSecurityChanges(existing, data);
      return this.stageRevision(existing, data, { infoOnly }, actorId, logActivityFn);
    }

    // A draft edit stays a draft: submitting for review is its own action.
    data.pendingRevision = null;

    const merged = this.miniappRepository.merge(existing, data);
    // merge() copies columns only; the integration lives on the version rows
    copyVersionFields(merged, data);
    if (data.capabilities || data.permissions) {
      merged.capabilities = data.capabilities || data.permissions;
    }
    if (
      data.alertTelegramChatId !== undefined ||
      data.teamTelegramChatId !== undefined
    ) {
      merged.alertTelegramChatId =
        data.alertTelegramChatId || data.teamTelegramChatId;
    }
    if (orgInput) {
      let orgInfo = await this.resolveOrganization(orgInput);
      if ((!orgInfo.id || !orgInfo.name) && data.organizationId && this.organizationRepository?.findOne) {
        const orgById = await this.organizationRepository.findOne({
          where: [{ id: data.organizationId }, { code: data.organizationId }, { name: data.organizationId }],
        });
        if (orgById) {
          orgInfo = { name: orgById.name, code: orgById.code, id: orgById.id };
        }
      }
      if (orgInfo.name) (merged as any).organization = orgInfo.name;
      if (orgInfo.code) (merged as any).organizationCode = orgInfo.code;
      if (orgInfo.id) merged.organizationId = orgInfo.id;
    }

    // Reset domain verification status if productionUrl changes
    const oldProdUrl = existing.integrationConfig?.productionUrl;
    const newProdUrl = data.integrationConfig?.productionUrl;
    if (newProdUrl && oldProdUrl && newProdUrl.trim() !== oldProdUrl.trim()) {
      merged.isDomainVerified = false;
      merged.domainVerifiedAt = null as any;
    }

    if (
      merged.integrationMethod === 'FLUTTER_PACKAGE' &&
      merged.integrationConfig
    ) {
      const cfg = secureFlutterIntegrationConfig(
        merged.integrationConfig,
        existing.integrationConfig,
      ) as Record<string, any> | null | undefined;
      if (cfg && !cfg.packageName && cfg.gitUrl) {
        cfg.packageName = inferPackageNameFromGitUrl(cfg.gitUrl, cfg.gitPath || cfg.path);
      }
      merged.integrationConfig = cfg ?? null;
    }

    const effectiveVer =
      data.integrationConfig?.gitTag ||
      data.integrationConfig?.ref ||
      data.integrationConfig?.versionConstraint?.replace(/^[\^~>=<]+/, '') ||
      data.version ||
      data.currentReleaseVersion;
    if (effectiveVer) {
      merged.currentReleaseVersion = effectiveVer;
    }

    const currentHistory = Array.isArray((merged as any).versionHistory)
      ? [...(merged as any).versionHistory]
      : [];
    const verToAdd = effectiveVer || merged.currentReleaseVersion || '1.0.0';
    const existingVerIdx = currentHistory.findIndex(
      (h: any) => h.version === verToAdd,
    );
    const newRecord = {
      version: verToAdd,
      gitRef:
        merged.integrationConfig?.gitTag ||
        merged.integrationConfig?.ref ||
        merged.integrationConfig?.gitBranch ||
        verToAdd,
      packageName:
        merged.integrationConfig?.packageName || merged.appId || merged.name,
      type: (merged.lifecycleStatus === 'ACTIVE' ? 'PRODUCTION' : 'TEST') as
        'PRODUCTION' | 'TEST' | 'DRAFT',
      status: (merged.lifecycleStatus === 'ACTIVE'
        ? 'ACTIVE'
        : 'PENDING_REVIEW') as any,
      changelog: data.changelog || `Version update to ${verToAdd}`,
      releasedAt: new Date().toISOString(),
      releasedBy:
        actorId ||
        merged.owner?.name ||
        (merged as any).ownerName ||
        'MiniApp Developer',
      checksum:
        merged.integrationConfig?.archiveChecksum ||
        'sha256:' +
          crypto
            .createHash('sha256')
            .update(merged.id + verToAdd + Date.now())
            .digest('hex')
            .substring(0, 16),
    };

    if (existingVerIdx >= 0) {
      currentHistory[existingVerIdx] = {
        ...currentHistory[existingVerIdx],
        ...newRecord,
      };
    } else {
      currentHistory.unshift(newRecord);
    }
    (merged as any).versionHistory = currentHistory;

    await this.miniappRepository.save(merged);
    await persistAppVersions(this.miniappRepository, merged);

    const updated = await this.miniappRepository.findOne({
      where: { id: existing.id },
      relations: { issues: true, collaborators: true },
    });

    if (logActivityFn) {
      await logActivityFn(
        existing.id,
        actorId || 'system',
        'UPDATE',
        `App updated`,
        'Draft changes saved',
        'UPDATE_MINI_APP',
        existing,
        updated,
      );
    }

    return updated || merged;
  }

  private checkDartSdkCompatibility(sdkConstraint?: string): {
    compatible: boolean;
    hostDartSdk: string;
    message?: string;
  } {
    const hostDartSdk = (process.env.SUPERAPP_DART_SDK_VERSION || '3.12.0').trim();
    if (!sdkConstraint || typeof sdkConstraint !== 'string') {
      return { compatible: true, hostDartSdk };
    }
    const hostMatch = hostDartSdk.match(/^(\d+)\.(\d+)\.(\d+)/);
    if (!hostMatch) {
      return { compatible: true, hostDartSdk };
    }
    const host = [Number(hostMatch[1]), Number(hostMatch[2]), Number(hostMatch[3])];
    const cmpVer = (a: number[], b: number[]) =>
      a[0] !== b[0] ? a[0] - b[0] : a[1] !== b[1] ? a[1] - b[1] : a[2] - b[2];
    const trimmed = sdkConstraint.trim();
    const recommendedRange = `">=${host[0]}.0.0 <${host[0] + 1}.0.0" (or "^${hostDartSdk}")`;

    const caretMatch = trimmed.match(/^\^\s*(\d+)\.(\d+)\.(\d+)/);
    if (caretMatch) {
      const minV = [Number(caretMatch[1]), Number(caretMatch[2]), Number(caretMatch[3])];
      const maxV = [minV[0] === 0 ? 0 : minV[0] + 1, minV[0] === 0 ? minV[1] + 1 : 0, 0];
      if (cmpVer(host, minV) < 0 || cmpVer(host, maxV) >= 0) {
        return {
          compatible: false,
          hostDartSdk,
          message: `Incompatible Dart SDK constraint "${sdkConstraint}" in pubspec.yaml: SuperApp host runs Dart ${hostDartSdk}. Please update environment.sdk to ${recommendedRange}.`,
        };
      }
      return { compatible: true, hostDartSdk };
    }

    const minMatch = trimmed.match(/(?:>=|>)\s*(\d+)\.(\d+)\.(\d+)|^(\d+)\.(\d+)\.(\d+)$/);
    if (minMatch) {
      const minV = minMatch[1]
        ? [Number(minMatch[1]), Number(minMatch[2]), Number(minMatch[3])]
        : [Number(minMatch[4]), Number(minMatch[5]), Number(minMatch[6])];
      const isStrictGt = trimmed.startsWith('>') && !trimmed.startsWith('>=');
      const cmp = cmpVer(host, minV);
      if (cmp < 0 || (cmp === 0 && isStrictGt)) {
        return {
          compatible: false,
          hostDartSdk,
          message: `Incompatible Dart SDK constraint "${sdkConstraint}" in pubspec.yaml: SuperApp host runs Dart ${hostDartSdk}. Please update environment.sdk to ${recommendedRange}.`,
        };
      }
    }

    const maxMatch = trimmed.match(/(<=|<)\s*(\d+)\.(\d+)\.(\d+)/);
    if (maxMatch) {
      const maxV = [Number(maxMatch[2]), Number(maxMatch[3]), Number(maxMatch[4])];
      const cmp = cmpVer(host, maxV);
      if (maxMatch[1] === '<' ? cmp >= 0 : cmp > 0) {
        return {
          compatible: false,
          hostDartSdk,
          message: `Incompatible Dart SDK constraint "${sdkConstraint}" in pubspec.yaml: SuperApp host runs Dart ${hostDartSdk}. Please update environment.sdk to ${recommendedRange}.`,
        };
      }
    }
    return { compatible: true, hostDartSdk };
  }

  private checkHostPackageCompatibility(pubspec?: Record<string, any>) {
    const hostConstraints =
      this.pubspecPrecheckService?.getPackageConstraints() || {};
    return checkMiniAppDependenciesAgainstHost(
      pubspec?.dependencies || {},
      hostConstraints,
      pubspec?.name,
    );
  }

  async inspectPackageArtifact(file: Express.Multer.File) {
    const res = this.storageService.inspectPackageArchive(file);
    const sdkCheck = this.checkDartSdkCompatibility(res.pubspec?.environment?.sdk);
    const depCheck = this.checkHostPackageCompatibility(res.pubspec);
    const preflight = buildFlutterCompatibilityChecks({
      packageName: res.pubspec?.name,
      sdkCheck,
      depCheck,
      entryCandidates: (res as any).entryCandidates,
      hasMainLibrary: (res as any).hasMainLibrary,
    });
    if (!depCheck.compatible) {
      throw new BadRequestException({
        statusCode: 400,
        message: depCheck.message,
        compatible: false,
        checks: preflight.checks,
        conflicts: depCheck.conflicts,
      });
    }

    const hostDryRun =
      file?.buffer && this.pubspecPrecheckService?.runHostDryRunForArchive
        ? await this.pubspecPrecheckService.runHostDryRunForArchive(
            file.buffer,
            res.pubspec?.name,
          )
        : undefined;

    if (hostDryRun?.executed) {
      preflight.checks.push({
        code: 'HOST_DRY_RUN',
        passed: hostDryRun.compatible,
        title: 'SuperApp Host Dry-Run (pub get + analyze)',
        message: hostDryRun.message,
        ...(hostDryRun.compatible
          ? {}
          : {
              suggestion:
                'Fix the reported dependency or Dart compile error against the SuperApp host dependencies and re-upload your package.',
            }),
      });
      if (!hostDryRun.compatible) {
        throw new BadRequestException({
          statusCode: 400,
          message: hostDryRun.message,
          compatible: false,
          checks: preflight.checks,
          hostDryRun,
        });
      }
    }

    const detected =
      await this.permissionDetectorHelper.detectFromPubspecDependencies(
        res.pubspec?.dependencies || {},
        res.pubspec?.name,
      );
    return {
      ...res,
      compatible: preflight.compatible,
      checks: preflight.checks,
      sdkCompatible: sdkCheck.compatible,
      ...(sdkCheck.message ? { sdkCompatibilityError: sdkCheck.message } : {}),
      dependencyCompatible: depCheck.compatible,
      conflicts: depCheck.conflicts,
      ...(hostDryRun ? { hostDryRun } : {}),
      detectedPermissions: detected,
    };
  }

  async uploadPackageArtifact(
    file: Express.Multer.File,
    miniAppId?: string,
    version?: string,
  ) {
    let storageId = miniAppId;
    if (miniAppId && miniAppId !== 'draft') {
      try {
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            miniAppId,
          );
        const app = await this.miniappRepository.findOne(
          isUuid
            ? { where: { id: miniAppId } }
            : { where: { appId: miniAppId } },
        );
        if (app?.appId) {
          storageId = app.appId;
        }
        if (app?.integrationConfig?.packageStoragePath) {
          const oldPath = app.integrationConfig.packageStoragePath;
          const cleanOrigName = (file.originalname || 'package.zip').replace(
            /[^a-zA-Z0-9.-]/g,
            '_',
          );
          const expectedNewKey = `pending/${storageId}/${version || '1.0.0'}/${cleanOrigName}`;
          if (oldPath !== expectedNewKey) {
            await this.storageService.deleteObject(
              this.storageService.packageSubmissionsBucket,
              oldPath,
            );
          }
        }
      } catch (e: any) {
        this.logger.warn(
          `Could not check/clean prior package artifact: ${e.message}`,
        );
      }
    }

    // Logged both ways: a submit that later reports "not found in Nexus" can then be
    // told apart from "no archive was ever sent" in the backend log
    const label = `${file?.originalname || 'archive'} (${file?.size ?? '?'} bytes) for ${storageId || 'draft'} ${version || ''}`.trim();
    const res = await (async () => {
      try {
        return await this.storageService.uploadPackageArchive(
          file,
          storageId,
          version,
        );
      } catch (err: any) {
        this.logger.warn(`Package archive upload to MinIO failed: ${label}: ${err?.message || err}`);
        throw err;
      }
    })();
    const sdkCheck = this.checkDartSdkCompatibility(res.pubspec?.environment?.sdk);
    if (!sdkCheck.compatible) {
      throw new BadRequestException(sdkCheck.message);
    }
    const depCheck = this.checkHostPackageCompatibility(res.pubspec);
    if (!depCheck.compatible) {
      throw new BadRequestException(depCheck.message);
    }
    this.logger.log(`Package archive uploaded to MinIO: ${label} -> ${res?.packageStoragePath || res?.minioKey || '?'}`);
    const detected =
      await this.permissionDetectorHelper.detectFromPubspecDependencies(
        res.pubspec?.dependencies || {},
        res.pubspec?.name,
      );
    return {
      ...res,
      detectedPermissions: detected,
    };
  }

  async remove(
    id: string,
    actorId?: string,
    user?: any,
    logActivityFn?: (
      miniAppId: string,
      actorId: string,
      actionType: string,
      title: string,
      description: string,
      auditAction: string,
      oldVal?: any,
      newVal?: any,
    ) => Promise<void>,
    confirm?: string,
  ) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      );
    const existing = await this.miniappRepository.findOne(
      isUuid ? { where: { id } } : { where: { appId: id } },
    );
    if (!existing) {
      return this.miniappRepository.delete(id);
    }

    // 1. Permission check: Only SuperAdmin or the user who registered this specific mini-app can delete it
    if (user || actorId) {
      const roles = Array.isArray(user?.roles)
        ? user.roles
        : (user?.role ? [user.role] : []);
      // ORG_ADMIN here is an organization admin of this app's organization: the
      // controller already required OWN access (MiniAppAccessService)
      const isAdmin = roles.includes('SUPER_ADMIN') || roles.includes('ORG_ADMIN');
      const isOwner =
        (actorId && (existing.ownerId === actorId || (existing.owner as any)?.id === actorId)) ||
        (user?.sub && (existing.ownerId === user.sub || (existing.owner as any)?.id === user.sub));

      if (!isAdmin && !isOwner) {
        throw new ForbiddenException(
          'You do not have permission to delete this MiniApp. Only SuperAdmin or the user who registered this MiniApp can delete it.',
        );
      }
    }

    // 2. Status guard: a DRAFT app that never went past DRAFT may be deleted by
    // its owner or admin. An ARCHIVED app needs a Super Admin typing the App ID
    // (purge). Anything else must be archived first.
    const appStatus = String(
      (existing as any).appStatus || 'DRAFT',
    ).toUpperCase();
    let isPurge = false;
    if (appStatus === MiniAppLifecycleStatus.ARCHIVED) {
      const roles: string[] = Array.isArray(user?.roles) ? user.roles : user?.role ? [user.role] : [];
      if (!roles.includes('SUPER_ADMIN')) {
        throw new ForbiddenException(
          'Only a Super Admin can permanently delete an archived mini app.',
        );
      }
      if (!confirm || confirm.trim() !== existing.appId) {
        throw new BadRequestException(
          `Type the App ID (${existing.appId}) to confirm the permanent delete.`,
        );
      }
      isPurge = true;
    } else if (appStatus !== 'DRAFT') {
      throw new BadRequestException(
        `A mini app in ${appStatus} cannot be deleted. A Super Admin must archive it first, then delete it permanently.`,
      );
    } else {
      const versions: any[] = Array.isArray((existing as any).versions)
        ? (existing as any).versions
        : [];
      const pastDraft =
        Boolean(existing.liveVersionId) ||
        versions.some((v) => String(v?.status || '').toUpperCase() !== 'DRAFT') ||
        (existing.versionStage &&
          String(existing.versionStage).toUpperCase() !== 'DRAFT') ||
        appVersionStage(existing) !== 'DRAFT';
      if (pastDraft) {
        throw new BadRequestException(
          'This mini app has been submitted or released before and can no longer be deleted as a draft. Archive it first to delete it permanently.',
        );
      }
      if (this.runs) {
        const [scanRunning, buildSince] = await Promise.all([
          this.runs.hasScanInProgress(existing.id),
          this.runs.buildInProgressSince(existing.id),
        ]);
        if (scanRunning || buildSince) {
          throw new BadRequestException(
            'A scan or build is running for this mini app. Wait for it to finish before deleting the app.',
          );
        }
      }
    }

    // 3-5. MinIO: the package archive, SDK files and logo, of the live app AND of a
    // pending revision. Deleted by folder too: an app registered before the upload fix
    // never had its archive path saved, every re-upload may leave an older copy, and
    // uploads are filed under the App ID (register page) or the UUID (detail page).
    const minio = await this.cleanUpMinio(existing);

    // 6. Remove what it published to Nexus (never the shared Super App APKs)
    const nexus = await this.cleanUpNexus(existing);

    this.logger.log(
      `Deleted mini app ${existing.appId}: MinIO removed ${minio.removed.length} object(s)` +
        (minio.failed.length ? `, failed ${minio.failed.length}` : '') +
        `; Nexus removed ${nexus.removed.length}, kept ${nexus.kept.length}, failed ${nexus.failed.length}` +
        (nexus.failed.length || minio.failed.length ? ` (${[...minio.failed, ...nexus.failed].join('; ')})` : ''),
    );

    if (logActivityFn) {
      const minioNote = [
        `MinIO removed ${minio.removed.length} object(s)`,
        minio.failed.length ? `MinIO failed: ${minio.failed.join(', ')}` : '',
      ].filter(Boolean).join('. ');
      const nexusNote = [
        nexus.removed.length ? `Nexus removed: ${nexus.removed.join(', ')}` : '',
        nexus.kept.length ? `Nexus kept: ${nexus.kept.join(', ')}` : '',
        nexus.failed.length ? `Nexus failed: ${nexus.failed.join(', ')}` : '',
      ].filter(Boolean).join('. ');
      await logActivityFn(
        existing.id,
        actorId || user?.sub || 'system',
        'DELETE',
        `App ${existing.name || existing.appId} Deleted`,
        `App removed. ${minioNote}${nexusNote ? `. ${nexusNote}` : ''}`,
        isPurge ? 'PURGE_MINI_APP' : 'DELETE_MINI_APP',
        existing,
        null,
      );
    }
    await this.miniappRepository.delete(existing.id);
    return { success: true, appId: existing.appId, minio, nexus };
  }
}
