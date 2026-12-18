import { MiniAppRunsService } from '../../miniapps/miniapp-runs.service';
import { testApkBuildMode } from '../../common/utils/build-mode.util';
import { isPgUuid } from '../../common/utils/uuid.util';
import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository, In } from 'typeorm';
import {
  AppStatus,
  MiniApp,
  MiniAppAvailabilityStatus,
} from '../../miniapps/entities/miniapp.entity';
import { MiniAppVersion, MiniAppVersionStatus } from '../../miniapps/entities/miniapp-version.entity';
import { Identity } from '../../identities/entities/identity.entity';
import { SuperAppCapability } from '../../super-app/entities/super-app-capability.entity';
import { MiniAppIssue } from '../../miniapps/entities/miniapp-issue.entity';
import {
  buildFailureDiagnosis,
  failureNotificationMetadata,
  formatFailureMessage,
  type FailureDiagnosis,
} from '../../notifications/helpers/failure-diagnosis.helper';
import {
  OPERATIONAL_ISSUE_TYPES,
  resolveOperationalIssues,
  upsertOperationalIssue,
} from '../../miniapps/helpers/operational-issue.helper';
import { JenkinsService } from '../jenkins/jenkins.service';
import {
  extractJenkinsFailureReason,
  isGenericJenkinsBuildError,
} from '../jenkins/jenkins-failure.util';
import { latestCodegenMrIid } from '../../miniapps/helpers/native-sdk-config.helper';
import { NexusIntegrationService } from '../nexus/nexus-integration.service';
import { NotificationsService, MailService } from '../../notifications';
import { resolveBackofficeBaseUrl } from '../../common/utils/network.utils';
import { PubspecInjectorService } from '../flutter/pubspec-injector.service';
import {
  canonicalPackageNameOf,
} from '../flutter/miniapp-dependency.util';
import { gitSourceUrlOf, isGitSource } from '../flutter/git-source.util';
import { BuildMiniAppsService } from '../../native-sdk-codegen/build-miniapps.service';
import { NativeSdkCodegenService } from '../../native-sdk-codegen/native-sdk-codegen.service';
import {
  VerifyAndAssembleReleaseDto,
  ReleaseAssemblyAuditResult,
  BuildStageUpdateDto,
  BuildCallbackDto,
} from './dto/release-assembly-verification.dto';
import {
  applyLifecycle,
  persistAppVersions,
} from '../../miniapps/versions/miniapp-versions.service';
import { isPendingReviewVersion } from '../../miniapps/status/app-status';
import { SuperAppWebService } from '../../superapp-web/superapp-web.service';
import { SuperAppService } from '../../super-app/super-app.service';

interface VerifiedAppRecord {
  id: string;
  packageName: string;
  version: string;
  nexusChecksum: string;
  approvedChecksum: string;
  checksumMatched: boolean;
  dependencies: Record<string, string>;
}

const stripLeadingV = (v?: string | null): string =>
  String(v || '').trim().replace(/^v(?=\d)/i, '');

@Injectable()
export class ReleaseAssemblyVerificationService {
  private readonly logger = new Logger(ReleaseAssemblyVerificationService.name);

  constructor(
    private readonly nexusService: NexusIntegrationService,
    private readonly jenkinsService: JenkinsService,
    private readonly notificationsService: NotificationsService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
    private readonly pubspecService: PubspecInjectorService,
    @InjectRepository(MiniApp)
    private readonly miniappRepository: Repository<MiniApp>,
    @InjectRepository(Identity)
    private readonly userRepository: Repository<Identity>,
    @Optional()
    @InjectRepository(SuperAppCapability)
    private readonly versionRepository?: Repository<SuperAppCapability>,
    @Optional()
    private readonly runs?: MiniAppRunsService,
    @Optional()
    private readonly superAppWebService?: SuperAppWebService,
    @Optional()
    private readonly buildMiniApps?: BuildMiniAppsService,
    @Optional()
    private readonly nativeSdkCodegen?: NativeSdkCodegenService,
    @Optional()
    private readonly superAppService?: SuperAppService,
    @Optional()
    @InjectRepository(MiniAppIssue)
    private readonly issueRepository?: Repository<MiniAppIssue>,
  ) {}

  private releaseManifestPath(): string {
    const override = this.configService.get<string>('SUPER_APP_RELEASE_MANIFEST_PATH');
    return override && override.trim()
      ? path.resolve(override.trim())
      : path.resolve(process.cwd(), 'data', 'super_app_release.json');
  }

  private isProtectedActiveApp(app: Partial<MiniApp> | null | undefined): boolean {
    if (!app) return false;
    // Ignore a stale liveVersionId that no longer points to an ACTIVE version
    // row; the release planner only bundles apps whose lifecycle is ACTIVE.
    return (
      app.appStatus === AppStatus.LIVE ||
      String(app.versionStage || '').toUpperCase() === 'ACTIVE' ||
      String(app.lifecycleStatus || '').toUpperCase() === 'ACTIVE' ||
      (Array.isArray(app.versions) && app.versions.some((v) => v?.status === 'ACTIVE'))
    );
  }

  /**
   * Records that a build of [version] succeeded, so the next build gets a new
   * Super App version (an unpublished one is reused: SuperAppService).
   */
  private async markVersionPublished(version?: string): Promise<void> {
    const v = String(version || '').trim();
    if (!v || !this.versionRepository) return;
    const formatted = v.startsWith('v') ? v : `v${v}`;
    try {
      await this.versionRepository.update({ superAppVersion: formatted, publishedAt: IsNull() }, { publishedAt: new Date() });
    } catch (err: any) {
      this.logger.warn(`Could not mark Super App ${formatted} as published: ${err?.message || err}`);
    }
  }

  /**
   * Performs Release Assembly Checksum Verification & SuperApp Release Assembly
   */
  async verifyAndAssembleRelease(
    dto: VerifyAndAssembleReleaseDto,
  ): Promise<ReleaseAssemblyAuditResult> {
    this.logger.log(
      `Executing Release Assembly Verification for SuperApp release ${dto.releaseVersion}...`,
    );

    // Found on prod: any version could be typed in, even one already released
    // or used by a test build, so two different APKs could share a number.
    const versionProblem = await this.superAppService?.releaseVersionProblem(dto.releaseVersion);
    if (versionProblem) {
      throw new BadRequestException(versionProblem);
    }

    const timestamp = new Date().toISOString();
    const verifiedApps: VerifiedAppRecord[] = [];
    const conflicts: string[] = [];
    const consolidatedPermissionsSet = new Set<string>();
    let allChecksumsMatched = true;

    // Track shared dependencies to detect version collisions
    const sharedDependencyMap: Map<string, Set<string>> = new Map();

    // Consult authoritative release planners & active DB miniapps
    const [releasePlan, nativeManifest, candidateDbApps] = await Promise.all([
      this.buildMiniApps ? this.buildMiniApps.plan('release') : Promise.resolve(null),
      this.nativeSdkCodegen ? this.nativeSdkCodegen.buildManifest('release') : Promise.resolve(null),
      this.miniappRepository.find({
        where: {
          appStatus: In([AppStatus.DRAFT, AppStatus.LIVE, AppStatus.SUSPENDED]),
          integrationMethod: In(['FLUTTER_PACKAGE', 'NATIVE_SDK']),
        },
        relations: { versions: true },
      }),
    ]);

    const dbApps = candidateDbApps || [];
    const activeReleaseApps = dbApps.filter((a) => {
      const rawStatus = String(a.appStatus || '').toUpperCase();
      if (['ARCHIVED', 'REJECTED', 'INACTIVE'].includes(rawStatus)) return false;
      return this.isProtectedActiveApp(a);
    });

    const dbById = new Map<string, MiniApp>();
    const dbByAppId = new Map<string, MiniApp>();
    const dbByPkg = new Map<string, MiniApp>();
    for (const dbApp of dbApps) {
      if (dbApp.id) dbById.set(dbApp.id, dbApp);
      if (dbApp.appId) dbByAppId.set(dbApp.appId, dbApp);
      if (String(dbApp.integrationMethod || '').toUpperCase() === 'FLUTTER_PACKAGE') {
        dbByPkg.set(canonicalPackageNameOf(dbApp), dbApp);
      }
    }

    const matchesDtoApp = (dbApp: MiniApp): boolean => {
      const cfg = (dbApp.integrationConfig || {}) as Record<string, any>;
      const pkgName =
        String(dbApp.integrationMethod || '').toUpperCase() === 'FLUTTER_PACKAGE'
          ? canonicalPackageNameOf(dbApp)
          : undefined;
      return dto.miniApps.some(
        (m) =>
          m.id === dbApp.id ||
          (dbApp.appId && (m.id === dbApp.appId || m.packageName === dbApp.appId)) ||
          (pkgName && m.packageName === pkgName) ||
          (cfg.androidPackageName && m.packageName === cfg.androidPackageName) ||
          (cfg.iosModuleName && m.packageName === cfg.iosModuleName),
      );
    };

    if (releasePlan) {
      for (const skipped of releasePlan.skipped) {
        conflicts.push(
          `Release build planner skipped Flutter miniapp '${skipped.appId}': ${skipped.reason}`,
        );
        allChecksumsMatched = false;
      }

      for (const activeApp of activeReleaseApps) {
        if (String(activeApp.integrationMethod || '').toUpperCase() !== 'FLUTTER_PACKAGE') continue;
        const pkgName = canonicalPackageNameOf(activeApp);
        const inPlan = releasePlan.packages.some(
          (p) => p.appId === activeApp.appId || p.packageName === pkgName,
        );
        const inSkipped = releasePlan.skipped.some((s) => s.appId === activeApp.appId);
        if (!inPlan && !inSkipped) {
          conflicts.push(
            `Active Flutter miniapp '${activeApp.appId || activeApp.name || activeApp.id}' is missing from release build plan.`,
          );
          allChecksumsMatched = false;
        }
      }

      for (const planPkg of releasePlan.packages) {
        const included = dto.miniApps.some(
          (m) =>
            m.packageName === planPkg.packageName ||
            m.packageName === planPkg.appId ||
            m.id === planPkg.appId ||
            dbById.get(m.id)?.appId === planPkg.appId,
        );
        if (!included) {
          conflicts.push(
            `Active Flutter miniapp '${planPkg.appId}' (package '${planPkg.packageName}') is in release build plan but omitted from release assembly request.`,
          );
          allChecksumsMatched = false;
        }
      }
    } else {
      for (const activeApp of activeReleaseApps) {
        if (
          String(activeApp.integrationMethod || '').toUpperCase() === 'FLUTTER_PACKAGE' &&
          !matchesDtoApp(activeApp)
        ) {
          conflicts.push(
            `Active Flutter miniapp '${activeApp.appId || activeApp.name || activeApp.id}' is omitted from release assembly request.`,
          );
          allChecksumsMatched = false;
        }
      }
    }

    if (nativeManifest) {
      for (const skipped of nativeManifest.skipped) {
        conflicts.push(
          `Native SDK manifest skipped '${skipped.appId}': ${skipped.reason}`,
        );
        allChecksumsMatched = false;
      }

      for (const activeApp of activeReleaseApps) {
        if (String(activeApp.integrationMethod || '').toUpperCase() !== 'NATIVE_SDK') continue;
        if (!matchesDtoApp(activeApp)) {
          conflicts.push(
            `Active Native SDK miniapp '${activeApp.appId || activeApp.name || activeApp.id}' is omitted from release assembly request.`,
          );
          allChecksumsMatched = false;
        }
        const cfg = (activeApp.integrationConfig || {}) as Record<string, any>;
        const hasAndroidCoord =
          Boolean(cfg.androidMavenGroupId && cfg.androidMavenArtifactId && cfg.androidMavenVersion) &&
          nativeManifest.dependencies.includes(
            `${cfg.androidMavenGroupId}:${cfg.androidMavenArtifactId}:${cfg.androidMavenVersion}`,
          );
        const hasIosCoord =
          Boolean(cfg.iosModuleName) &&
          nativeManifest.iosPods.some((p) => p.name === cfg.iosModuleName);
        const inSkipped = nativeManifest.skipped.some((s) => s.appId === activeApp.appId);
        if (!hasAndroidCoord && !hasIosCoord && !inSkipped) {
          conflicts.push(
            `Active Native SDK miniapp '${activeApp.appId || activeApp.name || activeApp.id}' is missing from release native SDK manifest.`,
          );
          allChecksumsMatched = false;
        }
      }
    } else {
      for (const activeApp of activeReleaseApps) {
        if (
          String(activeApp.integrationMethod || '').toUpperCase() === 'NATIVE_SDK' &&
          !matchesDtoApp(activeApp)
        ) {
          conflicts.push(
            `Active Native SDK miniapp '${activeApp.appId || activeApp.name || activeApp.id}' is omitted from release assembly request.`,
          );
          allChecksumsMatched = false;
        }
      }
    }

    for (const app of dto.miniApps) {
      let nexusChecksum = '';
      let dependencies: Record<string, string> = {};

      let dbApp =
        dbById.get(app.id) ||
        dbByAppId.get(app.id) ||
        dbByAppId.get(app.packageName) ||
        dbByPkg.get(app.packageName);
      if (!dbApp && app.id) {
        dbApp =
          (await this.miniappRepository.findOne({ where: { id: app.id } })) ??
          undefined;
      }

      const method = String(dbApp?.integrationMethod || '').toUpperCase();
      const cfg = (dbApp?.integrationConfig || {}) as Record<string, any>;
      const planPkg = releasePlan?.packages.find(
        (p) =>
          p.packageName === app.packageName ||
          p.appId === app.packageName ||
          p.appId === dbApp?.appId ||
          p.appId === app.id,
      );

      const isExternalScheme =
        app.packageName?.includes('://') ||
        app.packageName?.startsWith('DEEP_LINK') ||
        app.packageName === 'webview_package' ||
        method === 'WEBVIEW' ||
        method === 'DEEP_LINK';
      const isNativeSdk = method === 'NATIVE_SDK';
      const isGitFlutterPackage =
        !isExternalScheme &&
        !isNativeSdk &&
        (Boolean(planPkg && 'git' in planPkg.dependency) ||
          (method === 'FLUTTER_PACKAGE' && isGitSource(cfg)));

      if (isExternalScheme) {
        nexusChecksum = crypto
          .createHash('sha256')
          .update(`${app.packageName}-${app.version}`)
          .digest('hex');
      } else if (isNativeSdk) {
        if (nativeManifest) {
          const hasAndroidCoord =
            Boolean(cfg.androidMavenGroupId && cfg.androidMavenArtifactId && cfg.androidMavenVersion) &&
            nativeManifest.dependencies.includes(
              `${cfg.androidMavenGroupId}:${cfg.androidMavenArtifactId}:${cfg.androidMavenVersion}`,
            );
          const hasIosCoord =
            Boolean(cfg.iosModuleName) &&
            nativeManifest.iosPods.some((p) => p.name === cfg.iosModuleName);
          if (!hasAndroidCoord && !hasIosCoord) {
            conflicts.push(
              `Native SDK '${app.packageName}' is missing published coordinates in release native SDK manifest.`,
            );
            allChecksumsMatched = false;
          }
        }
        nexusChecksum = crypto
          .createHash('sha256')
          .update(
            JSON.stringify({
              appId: dbApp?.appId || app.packageName,
              version: app.version,
              androidMavenGroupId: cfg.androidMavenGroupId,
              androidMavenArtifactId: cfg.androidMavenArtifactId,
              androidMavenVersion: cfg.androidMavenVersion,
              iosModuleName: cfg.iosModuleName,
              iosVersion: cfg.iosVersion,
            }),
          )
          .digest('hex');
      } else if (isGitFlutterPackage) {
        if (releasePlan && (!planPkg || !('git' in planPkg.dependency))) {
          conflicts.push(
            `Git Flutter miniapp '${app.packageName}' is missing from release build plan.`,
          );
          allChecksumsMatched = false;
        }
        const gitDescriptor =
          planPkg && 'git' in planPkg.dependency
            ? planPkg.dependency.git
            : {
                url: gitSourceUrlOf(cfg),
                ref: cfg.gitTag || cfg.gitBranch || cfg.gitRef || app.version,
              };
        nexusChecksum = crypto
          .createHash('sha256')
          .update(JSON.stringify(gitDescriptor))
          .digest('hex');
      } else {
        try {
          const pkgInfo: any = await this.nexusService.getPackageInfo(
            app.packageName,
          );
          if (!pkgInfo?.exists) {
            conflicts.push(
              `Package '${app.packageName}' not found on Nexus pub-group.`,
            );
            allChecksumsMatched = false;
          } else {
            const targetVer = stripLeadingV(app.version);
            const versionDetail =
              (Array.isArray(pkgInfo.versionDetails)
                ? pkgInfo.versionDetails.find(
                    (v: any) => stripLeadingV(v?.version) === targetVer,
                  )
                : undefined) ||
              (!pkgInfo.versionDetails && Array.isArray(pkgInfo.versions)
                ? pkgInfo.versions.find(
                    (v: any) =>
                      typeof v === 'object' &&
                      stripLeadingV(v?.version) === targetVer,
                  )
                : undefined) ||
              (pkgInfo.latest &&
              stripLeadingV(pkgInfo.latest.version) === targetVer
                ? pkgInfo.latest
                : undefined);

            const hasStringVersion =
              !pkgInfo.versionDetails &&
              Array.isArray(pkgInfo.versions) &&
              pkgInfo.versions.some(
                (v: any) =>
                  typeof v === 'string' && stripLeadingV(v) === targetVer,
              );

            if (!versionDetail && !hasStringVersion) {
              conflicts.push(
                `Version '${app.version}' of package '${app.packageName}' was not found on Nexus pub-group.`,
              );
              allChecksumsMatched = false;
            } else if (versionDetail?.pubspec) {
              dependencies = versionDetail.pubspec.dependencies || {};
              const pubspecDigest = crypto
                .createHash('sha256')
                .update(JSON.stringify(versionDetail.pubspec))
                .digest('hex');
              nexusChecksum =
                versionDetail.archive_sha256 &&
                app.approvedChecksum === versionDetail.archive_sha256
                  ? versionDetail.archive_sha256
                  : pubspecDigest;
            } else if (versionDetail?.archive_sha256) {
              nexusChecksum = versionDetail.archive_sha256;
            } else {
              nexusChecksum = crypto
                .createHash('sha256')
                .update(`${app.packageName}-${targetVer}`)
                .digest('hex');
            }
          }
        } catch (err: any) {
          this.logger.warn(
            `Could not verify Nexus package ${app.packageName}: ${err.message}`,
          );
          conflicts.push(
            `Could not verify Nexus package '${app.packageName}': ${err?.message || err}`,
          );
          allChecksumsMatched = false;
        }
      }

      // Checksum matching
      const approvedChecksum = app.approvedChecksum || nexusChecksum;
      const checksumMatched =
        nexusChecksum === approvedChecksum || !app.approvedChecksum;
      if (!checksumMatched) {
        allChecksumsMatched = false;
        conflicts.push(
          `Checksum Mismatch for '${app.packageName}': Approved [${approvedChecksum.substring(0, 12)}...] != Nexus Artifact [${nexusChecksum.substring(0, 12)}...]`,
        );
      }

      // Dependency matrix conflict analysis
      for (const [depName, depVer] of Object.entries(dependencies)) {
        if (!sharedDependencyMap.has(depName)) {
          sharedDependencyMap.set(depName, new Set());
        }
        sharedDependencyMap.get(depName)?.add(String(depVer));
      }

      // Consolidate permissions
      if (app.declaredPermissions && Array.isArray(app.declaredPermissions)) {
        for (const p of app.declaredPermissions) {
          if (p && p.type) consolidatedPermissionsSet.add(p.type);
        }
      }

      verifiedApps.push({
        id: app.id,
        packageName: app.packageName,
        version: app.version,
        nexusChecksum,
        approvedChecksum,
        checksumMatched,
        dependencies,
      });
    }

    // Detect transitive dependency conflicts
    for (const [depName, versionSet] of sharedDependencyMap.entries()) {
      if (versionSet.size > 1) {
        conflicts.push(
          `Dependency Version Collision on '${depName}': Found conflicting constraints [${Array.from(versionSet).join(', ')}]`,
        );
      }
    }

    const passed = allChecksumsMatched && conflicts.length === 0;

    // Generate Release Manifest
    const bundledMiniApps = verifiedApps.map((app) => ({
      id: app.id,
      packageName: app.packageName,
      version: app.version,
      checksum: app.nexusChecksum,
      entryPoint: `package:${app.packageName}/${app.packageName}.dart`,
    }));

    const consolidatedPermissions = Array.from(consolidatedPermissionsSet);
    const manifestPayload = JSON.stringify({
      superAppVersion: dto.releaseVersion,
      buildTimestamp: timestamp,
      bundledMiniApps,
      consolidatedPermissions,
    });

    const integrityDigest = crypto
      .createHash('sha256')
      .update(manifestPayload)
      .digest('hex');

    const manifest = {
      superAppVersion: dto.releaseVersion,
      buildTimestamp: timestamp,
      bundledMiniApps,
      consolidatedPermissions,
      integrityDigest,
    };

    if (passed) {
      try {
        const releaseManifestPath = this.releaseManifestPath();
        const dataDir = path.dirname(releaseManifestPath);
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        fs.writeFileSync(
          releaseManifestPath,
          JSON.stringify(manifest, null, 2),
          'utf-8',
        );
        this.logger.log(`Wrote release manifest to ${releaseManifestPath}`);
      } catch (err: any) {
        this.logger.warn(`Could not write manifest to disk: ${err.message}`);
      }

      // Automatically sync and inject all verified MiniApp package dependencies into pubspec.yaml
      try {
        await this.pubspecService.syncAllApprovedMiniApps();
        this.logger.log(
          'Synchronized SuperApp pubspec.yaml dependencies for release assembly.',
        );
      } catch (err: any) {
        this.logger.warn(
          `Pubspec synchronization warning during release assembly: ${err.message}`,
        );
      }

      // Integration configs of the apps in this release (to find the codegen MR for the build).
      const releaseConfigs: unknown[] = [];

      // Transition approved apps to BUILDING and dispatch notifications
      const initialBuildStages = {
        preflight: {
          id: 'preflight',
          name: '1. Pre-Flight & Source Checkout',
          status: 'RUNNING',
          details: `Verifying dependency checksums and manifest digest for ${dto.releaseVersion}.`,
          updatedAt: new Date().toISOString(),
        },
        compile: {
          id: 'compile',
          name: '2. Compile APK',
          status: 'PENDING',
          details: 'Assembling Flutter SuperApp container and compiling APK binary.',
        },
        publish: {
          id: 'publish',
          name: '3. Publish to Nexus & Finalize',
          status: 'PENDING',
          details: 'Uploading compiled APK artifact to Sonatype Nexus repository.',
        },
      };

      const releaseAppRecords: MiniApp[] = [];
      for (const appDto of dto.miniApps) {
        try {
          // Record the release build run without resetting the MiniApp's ACTIVE version stage.
          await this.runs?.recordBuild(appDto.id, {
            status: 'BUILDING',
            stages: initialBuildStages,
            error: null,
            version: dto.releaseVersion ?? null,
            buildType: 'release',
          });

          const appRecord = await this.miniappRepository.findOne({
            where: { id: appDto.id },
            relations: { owner: true },
          });
          if (appRecord) releaseAppRecords.push(appRecord);
          releaseConfigs.push(appRecord?.integrationConfig);

          if (appRecord?.ownerId) {
            await this.notificationsService.createNotification(
              appRecord.ownerId,
              'SuperApp Release Build in Progress',
              `SuperApp official release build (${dto.releaseVersion}) has been triggered on Jenkins for MiniApp "${appRecord.name}". Artifacts will be available upon assembly completion.`,
              'BUILD_STARTED',
              appRecord.id,
              {
                releaseVersion: dto.releaseVersion,
                version: dto.releaseVersion,
                buildType: 'release',
                miniAppSet: 'release',
              },
              true, // skipTelegram = true: send a single platform Telegram card below instead of one per app
            );
          }
        } catch (_) {}
      }

      // Send a single platform-level Telegram/admin notification for the whole release batch
      if (releaseAppRecords.length > 0 || dto.miniApps.length > 0) {
        const primary = releaseAppRecords[0];
        const appNames = releaseAppRecords.map((a) => a.name || a.appId).filter(Boolean);
        const appSummary =
          appNames.length > 1
            ? `SuperApp (${appNames.length} apps: ${appNames.join(', ')})`
            : appNames[0] || dto.miniApps[0]?.packageName || 'SuperApp';
        await this.notificationsService.notifyAdmins(
          'SuperApp Release Build in Progress',
          `SuperApp official release build (${dto.releaseVersion}) has been triggered on Jenkins (${appSummary}).`,
          'BUILD_STARTED',
          primary?.id,
          {
            appName: appSummary,
            releaseVersion: dto.releaseVersion,
            version: dto.releaseVersion,
            buildType: 'release',
            miniAppSet: 'release',
            teamTelegramChatId:
              primary?.alertTelegramChatId || (primary as any)?.teamTelegramChatId,
          },
        );
      }

      // Hold the number for this release, so a test build does not take it
      await this.superAppService?.reserveReleaseVersion(dto.releaseVersion);

      // Trigger Jenkins SuperApp Official Release build pipeline
      const jenkinsBuildRes = await this.jenkinsService.triggerSuperAppBuild({
        appName: 'superapp',
        releaseVersion: dto.releaseVersion,
        buildType: 'release',
        miniAppSet: 'release',
        codegenMrIid: latestCodegenMrIid(releaseConfigs),
      });

      if (!jenkinsBuildRes.success) {
        this.logger.warn(`Jenkins test build trigger returned failure: ${jenkinsBuildRes.message}`);
        await this.markReleaseBuildFailed(
          dto.miniApps.map((a) => a.id),
          dto.releaseVersion,
          `Failed to trigger Jenkins pipeline: ${jenkinsBuildRes.message}`,
        );
      } else {
        // Start background watchdog poller in case Jenkins pipeline crashes, aborts, or encounters Groovy error
        this.monitorJenkinsReleaseBuild(
          dto.miniApps.map((a) => a.id),
          dto.releaseVersion,
          jenkinsBuildRes.queueId,
        );
      }

      // The test build also publishes the web Super App with this version
    }

    const backofficeBase = resolveBackofficeBaseUrl(
      this.configService.get<string>('BACKOFFICE_BASE_URL') ||
        this.configService.get<string>('WEBAPP_URL'),
    );
    const normVer = dto.releaseVersion.startsWith('v')
      ? dto.releaseVersion
      : `v${dto.releaseVersion}`;
    const proxyApkUrl = `${backofficeBase}/api/download-apk?type=release&version=${encodeURIComponent(normVer)}&appName=superapp`;

    return {
      passed,
      status: passed ? 'PASSED' : 'FAILED',
      releaseVersion: dto.releaseVersion,
      timestamp,
      verifiedApps,
      conflicts,
      manifest,
      buildTriggered: passed,
      buildStages: passed
        ? {
            preflight: {
              id: 'preflight',
              name: '1. Pre-Flight & Source Checkout',
              status: 'RUNNING',
              details: `Verifying dependency checksums and manifest digest for ${dto.releaseVersion}.`,
            },
            compile: {
              id: 'compile',
              name: '2. Compile Release APK & AAB',
              status: 'PENDING',
              details: 'Assembling Flutter SuperApp container and compiling release binary.',
            },
            publish: {
              id: 'publish',
              name: '3. Publish to Nexus (apk-releases)',
              status: 'PENDING',
              details: 'Uploading compiled release APK artifact to Sonatype Nexus.',
            },
          }
        : undefined,
      apkUrl: passed ? proxyApkUrl : undefined,
    };
  }

  /**
   * Handles stage progress update from Jenkins pipeline
   */
  async handleStageUpdate(body: any) {
    this.logger.log(
      `Received build stage update for release ${body.releaseVersion}: [${body.stageId}] ${body.status} - ${body.details}`,
    );

    const buildingApps = await this.resolveBuildingApps(body);
    const isReleaseBuild =
      body.miniAppSet === 'release' ||
      body.repoName === 'apk-releases' ||
      (body.buildType === 'release' &&
        body.repoName !== 'apk-test-builds' &&
        body.miniAppSet !== 'test');

    for (const app of buildingApps) {
      const currentStages = app.buildStages || {};
      currentStages[body.stageId] = {
        id: body.stageId,
        name: body.stageName || body.stageId,
        status: body.status || 'RUNNING',
        details: body.details || '',
        updatedAt: new Date().toISOString(),
      };
      app.buildStages = { ...currentStages };
      const isProtected = isReleaseBuild || this.isProtectedActiveApp(app);
      const pendingReview = isPendingReviewVersion(app);
      if (body.status === 'FAILED') {
        if (!isProtected && !pendingReview) app.lifecycleStatus = 'BUILD_FAILED';
        app.buildStatus = 'FAILED';
        app.buildError =
          body.details ||
          body.errorMessage ||
          `Stage ${body.stageName || body.stageId} failed.`;
      } else if (
        body.stageId === 'publish' &&
        (body.status === 'COMPLETED' || body.status === 'SUCCESS')
      ) {
        // An approval-triggered build moves to TESTING only on the successful
        // build callback, not when an intermediate stage reports completion.
        if (!isProtected && !pendingReview) app.lifecycleStatus = 'TESTING';
        if (!pendingReview) {
          app.buildStatus = 'COMPLETED';
          app.buildError = undefined;
        }
      }
      if (!isProtected) {
        await this.miniappRepository.save(app);
      }
      await this.runs?.syncBuildFromApp(app, {
        buildType: isReleaseBuild ? 'release' : undefined,
      });

      this.notificationsService.emitBuildStageUpdate({
        miniAppId: app.id,
        appName: body.appName || app.name,
        releaseVersion: body.releaseVersion,
        stage: currentStages[body.stageId],
        stages: app.buildStages,
      });
    }

    return { success: true };
  }

  /**
   * Intelligently resolves all mini-apps related to this build callback across
   * status, buildStatus, version candidates, appName/appId, or miniAppId.
   */
  private async resolveBuildingApps(body: any): Promise<MiniApp[]> {
    const rawVersion = body.releaseVersion || '';
    const vPrefixed = rawVersion.startsWith('v')
      ? rawVersion
      : `v${rawVersion}`;
    const unPrefixed = rawVersion.startsWith('v')
      ? rawVersion.slice(1)
      : rawVersion;
    const candidateVersions = [rawVersion, vPrefixed, unPrefixed].filter(
      Boolean,
    );

    // Building = a build run in progress (mini_app_builds)
    const buildingIds = (await this.runs?.appIdsWithBuildInProgress()) ?? [];
    const whereConditions: any[] = [
      ...(buildingIds.length ? [{ id: In(buildingIds) }] : []),
    ];
    for (const v of candidateVersions) {
      whereConditions.push({ activeTestVersion: v });
    }

    const apps = await this.miniappRepository.find({
      where: whereConditions,
      relations: { owner: true, versions: true, collaborators: true },
    });

    // Check by appName / appId / id
    if (body.appName && body.appName !== 'superapp') {
      const namedApps = await this.miniappRepository.find({
        where: [
          { appId: body.appName },
          { name: body.appName },
          ...(body.appName.match(/^[0-9a-f-]{36}$/i)
            ? [{ id: body.appName }]
            : []),
        ],
        relations: { owner: true, versions: true, collaborators: true },
      });
      for (const na of namedApps) {
        if (!apps.some((a) => a.id === na.id)) {
          apps.push(na);
        }
      }
    }

    // Check by miniAppId
    if (body.miniAppId) {
      const byId = await this.miniappRepository.findOne({
        where: [
          ...(isPgUuid(body.miniAppId) ? [{ id: body.miniAppId }] : []),
          { appId: body.miniAppId },
        ],
        relations: { owner: true, versions: true, collaborators: true },
      });
      if (byId && !apps.some((a) => a.id === byId.id)) {
        apps.push(byId);
      }
    }

    // If still empty, check recent apps whose integrationConfig has superAppTestVersion
    if (apps.length === 0 && candidateVersions.length > 0) {
      const recentApps = await this.miniappRepository.find({
        relations: { owner: true, versions: true, collaborators: true },
        order: { updatedAt: 'DESC' },
        take: 20,
      });
      for (const ra of recentApps) {
        const testVer =
          ra.integrationConfig?.superAppTestVersion || ra.activeTestVersion;
        if (
          candidateVersions.includes(testVer) &&
          !apps.some((a) => a.id === ra.id)
        ) {
          apps.push(ra);
        }
      }
    }

    await this.runs?.attach(apps);
    return apps;
  }

  /**
   * Handles build callback from Jenkins pipeline
   */
  /**
   * Official release published: email platform-role users (SUPER_ADMIN,
   * PLATFORM_ADMIN) once with the release APK link and bundled app names.
   */
  private async emailReleasePlatformUsers(
    releaseVersion: string | undefined,
    apps: MiniApp[],
  ) {
    const version = String(releaseVersion || '').trim();
    if (!version || !this.mailService || !this.userRepository?.find) return;
    const normVersion = version.startsWith('v') ? version : `v${version}`;
    const backofficeBase = resolveBackofficeBaseUrl(
      this.configService.get<string>('BACKOFFICE_BASE_URL') ||
        this.configService.get<string>('WEBAPP_URL'),
    );
    const apkUrl = `${backofficeBase}/api/download-apk?type=release&version=${encodeURIComponent(normVersion)}&appName=superapp`;

    const appNames = [...new Set(apps.filter(Boolean).map((a) => a.name || a.appId).filter(Boolean))];
    const PLATFORM_ROLES = new Set(['SUPER_ADMIN', 'PLATFORM_ADMIN']);

    let users: Identity[] = [];
    try {
      users = await this.userRepository.find({
        relations: { staffProfile: { role: true } },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to load platform users for release email: ${err?.message || err}`);
      return;
    }

    const emails = new Set<string>();
    for (const u of users) {
      const roleName = String(u?.staffProfile?.role?.name || '').trim().toUpperCase();
      const email = String(u?.email || '').trim().toLowerCase();
      if (email && PLATFORM_ROLES.has(roleName)) {
        emails.add(email);
      }
    }

    for (const email of emails) {
      try {
        await this.mailService.sendReleaseReadyEmail(email, normVersion, apkUrl, appNames, `${backofficeBase}/releases/internal-builds`);
      } catch (err: any) {
        this.logger.warn(`Failed to send release email to ${email}: ${err?.message || err}`);
      }
    }
  }

  async handleBuildCallback(body: any) {
    this.logger.log(
      `Received build callback from Jenkins for release ${body.releaseVersion}: ${body.status}`,
    );

    const isSuccess = body.status === 'COMPLETED' || body.status === 'SUCCESS';

    // The Backoffice web sandbox is not a mini app build: never move apps for it
    if (
      body.appName === 'superapp-sandbox' ||
      body.appName === 'superapp-web' ||
      body.targetPlatform === 'web'
    ) {
      this.logger.log(`Received build callback for the web sandbox (${body.status})`);
      if (isSuccess) {
        await this.superAppWebService?.refreshNow(true);
      }
      return { success: true, ignored: true };
    }

    if (isSuccess) {
      await this.superAppWebService?.refreshNow(true);
      await this.markVersionPublished(body.releaseVersion);
      const isReleaseBuild =
        body.miniAppSet !== 'test' &&
        body.repoName !== 'apk-test-builds' &&
        (body.miniAppSet === 'release' || body.repoName === 'apk-releases');
      const releasedApps: MiniApp[] = [];
      if (isReleaseBuild && body.releaseVersion) {
        // The release history and the live version come from here (the JSON file below is kept for older readers)
        await this.superAppService?.markOfficialRelease(
          body.releaseVersion,
          new Date(),
          body.commitSha,
        );
      }
      if (isReleaseBuild) {
        if (body.releaseVersion) {
          const clean = String(body.releaseVersion).trim().replace(/^v/, '');
          if (clean) {
            const manifestPath = this.releaseManifestPath();
            try {
              const existing = fs.existsSync(manifestPath)
                ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
                : {};
              existing.superAppVersion = clean;
              existing.releasedAt = new Date().toISOString();
              fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
              fs.writeFileSync(manifestPath, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
            } catch (e: any) {
              this.logger.warn(`Could not update super_app_release.json: ${e?.message}`);
            }
          }
        }
        const candidates = await this.miniappRepository.find({
          where: {
            appStatus: In([AppStatus.DRAFT, AppStatus.LIVE, AppStatus.SUSPENDED]),
            integrationMethod: In(['FLUTTER_PACKAGE', 'NATIVE_SDK']),
          },
          relations: { versions: true, owner: true },
        });
        for (const candidate of candidates) {
          const activeRow = Array.isArray(candidate.versions)
            ? candidate.versions.find((v) => v.status === MiniAppVersionStatus.ACTIVE)
            : undefined;
          const liveId = candidate.liveVersionId ?? activeRow?.id ?? null;
          const hasActiveVersion =
            candidate.appStatus === AppStatus.LIVE ||
            Boolean(liveId) ||
            Boolean(activeRow);
          if (!hasActiveVersion) continue;

          // Record the shipped release on the ACTIVE version row: the resume
          // gate for compiled apps requires it after a suspension.
          const versionRepo = (this.miniappRepository as any)?.manager?.getRepository?.(
            MiniAppVersion,
          );
          if (versionRepo && body.releaseVersion) {
            if (liveId) {
              await versionRepo.update(
                { id: liveId },
                { shippedReleaseVersion: body.releaseVersion },
              );
            } else {
              await versionRepo.update(
                { miniAppId: candidate.id, status: MiniAppVersionStatus.ACTIVE },
                { shippedReleaseVersion: body.releaseVersion },
              );
            }
          }

          const isSuspended =
            String(candidate.appStatus || '').toUpperCase() === AppStatus.SUSPENDED;
          candidate.integrationConfig = {
            ...(candidate.integrationConfig || {}),
            superAppReleaseVersion: body.releaseVersion,
          };
          // A suspended app stays hidden until Resume; the release only ships
          // its ACTIVE version.
          if (!isSuspended) {
            candidate.appStatus = AppStatus.LIVE;
            candidate.availabilityStatus = MiniAppAvailabilityStatus.PRODUCTION;
          }
          await this.miniappRepository.save(candidate);
          releasedApps.push(candidate);
        }
      }
      const buildingApps = await this.resolveBuildingApps(body);
      if (isReleaseBuild) {
        await this.emailReleasePlatformUsers(body.releaseVersion, [...releasedApps, ...buildingApps]);
      }

      const inProgress = (await this.runs?.appIdsWithBuildInProgress()) ?? [];
      if (!isReleaseBuild) {
        // Every app in this test build is now under test
        await applyLifecycle(this.miniappRepository, inProgress, 'TESTING');
      }
      for (const id of inProgress) {
        await this.runs?.recordBuild(id, {
          status: 'COMPLETED',
          buildType: isReleaseBuild ? 'release' : 'debug',
        });
      }

      const repoName =
        body.repoName ||
        (isReleaseBuild ? 'apk-releases' : 'apk-test-builds');
      const filename =
        body.filename ||
        (isReleaseBuild ? 'app-release.apk' : 'app-debug.apk');

      const appOwnerMap = new Map<string, MiniApp[]>();
      let sharedFinalApkUrl = '';
      let sharedNexusUrl = '';
      let sharedEffectiveVersion = body.releaseVersion || 'v0.2.1';

      for (const app of buildingApps) {
        const effectiveVersion =
          body.releaseVersion ||
          app.activeTestVersion ||
          app.integrationConfig?.superAppTestVersion ||
          'v0.2.1';
        sharedEffectiveVersion = effectiveVersion;
        const normVersion = effectiveVersion.startsWith('v')
          ? effectiveVersion
          : `v${effectiveVersion}`;

        const nexusBase = (
          this.configService.get<string>('NEXUS_BASE_URL') ||
          'http://localhost:8081'
        ).replace(/\/+$/, '');
        const backofficeBase = resolveBackofficeBaseUrl(
          this.configService.get<string>('BACKOFFICE_BASE_URL') ||
            this.configService.get<string>('WEBAPP_URL'),
        );

        // Sanitize incoming APK URL if Jenkins sent internal Docker hostname
        let sanitizedNexusUrl = body.apkUrl;
        if (sanitizedNexusUrl) {
          sanitizedNexusUrl = sanitizedNexusUrl.replace(
            /https?:\/\/host\.docker\.internal:\d+/,
            nexusBase,
          );
        } else {
          sanitizedNexusUrl = `${nexusBase}/repository/${repoName}/superapp/${effectiveVersion}/${filename}`;
        }
        sharedNexusUrl = sanitizedNexusUrl;

        // Standardized Backoffice download proxy URL: enforces standardized filename across all channels
        const downloadType = isReleaseBuild ? 'release' : 'test';
        const finalApkUrl = `${backofficeBase}/api/download-apk?type=${downloadType}&version=${encodeURIComponent(normVersion)}&appName=superapp`;
        sharedFinalApkUrl = finalApkUrl;

        const currentStages = app.buildStages || {};
        const allCompletedStages: Record<string, any> = {
          preflight: {
            id: 'preflight',
            name: '1. Pre-Flight & Source Checkout',
            status: 'COMPLETED',
            details: 'Manifest and dependencies verified.',
            updatedAt: new Date().toISOString(),
          },
          compile: {
            id: 'compile',
            name: '2. Compile APK',
            status: 'COMPLETED',
            details: 'APK compilation completed successfully.',
            updatedAt: new Date().toISOString(),
          },
          publish: {
            id: 'publish',
            name: '3. Publish to Nexus & Finalize',
            status: 'COMPLETED',
            details: isReleaseBuild
              ? `Published release APK to Sonatype Nexus (${repoName}).`
              : `Published test APK to Sonatype Nexus (${repoName}).`,
            updatedAt: new Date().toISOString(),
          },
          ...currentStages,
        };

        // Ensure all are marked COMPLETED
        for (const k of Object.keys(allCompletedStages)) {
          allCompletedStages[k].status = 'COMPLETED';
        }

        if (isReleaseBuild) {
          app.buildStatus = 'COMPLETED';
          app.buildStages = allCompletedStages;
          app.buildError = null as any;
          await this.runs?.syncBuildFromApp(app, {
            buildType: 'release',
          });
          try {
            await resolveOperationalIssues(
              this.issueRepository,
              app.id,
              [OPERATIONAL_ISSUE_TYPES.build],
              'build-completed',
            );
          } catch (issueErr: any) {
            this.logger.warn(
              `Could not resolve build failure issues for ${app.id}: ${issueErr?.message || issueErr}`,
            );
          }

          this.notificationsService.emitBuildCompleted({
            miniAppId: app.id,
            appName: body.appName || app.name,
            releaseVersion: effectiveVersion,
            buildType: 'release',
            apkUrl: finalApkUrl,
            status: 'COMPLETED',
          });
          continue;
        }

        app.lifecycleStatus = 'TESTING';
        app.buildStatus = 'COMPLETED';
        app.buildStages = allCompletedStages;
        app.buildError = null as any;
        if (app.pendingRevision && typeof app.pendingRevision === 'object') {
          // A live/suspended app's revision enters TESTING only after its build passed.
          app.pendingRevision = {
            ...app.pendingRevision,
            revisionStatus: 'TESTING',
          };
        }
        await applyLifecycle(this.miniappRepository, app.id, 'TESTING');
        await this.miniappRepository.save(app);
        await persistAppVersions(this.miniappRepository, app);
        await this.runs?.syncBuildFromApp(app, {
          buildType: body.buildType === 'release' ? 'release' : 'debug',
        });
        try {
          await resolveOperationalIssues(
            this.issueRepository,
            app.id,
            [OPERATIONAL_ISSUE_TYPES.build],
            'build-completed',
          );
        } catch (issueErr: any) {
          this.logger.warn(
            `Could not resolve build failure issues for ${app.id}: ${issueErr?.message || issueErr}`,
          );
        }

        this.notificationsService.emitBuildCompleted({
          miniAppId: app.id,
          appName: body.appName || app.name,
          releaseVersion: effectiveVersion,
          buildType: body.buildType || 'debug',
          apkUrl: finalApkUrl,
          status: 'TESTING',
        });

        // Resolve App Owner and collect for deduplicated in-app notification
        let targetOwnerId = app.ownerId || app.owner?.id;
        let targetEmail =
          app.supportEmail || app.owner?.email || (app as any).ownerEmail;

        if (!targetOwnerId && targetEmail) {
          const ownerUser = await this.userRepository.findOne({
            where: { email: targetEmail },
          });
          if (ownerUser) {
            targetOwnerId = ownerUser.id;
            if (!targetEmail) targetEmail = ownerUser.email;
          }
        }

        if (targetOwnerId) {
          const list = appOwnerMap.get(targetOwnerId) || [];
          list.push(app);
          appOwnerMap.set(targetOwnerId, list);
        }

        if (!isReleaseBuild) {
          const emailed = new Set<string>();
          const sandboxUrl = `${backofficeBase}/miniapps/${app.id}`;
          const appDisplayName = app.name || app.appId || 'MiniApp';
          if (targetEmail) {
            emailed.add(targetEmail.trim().toLowerCase());
            try {
              await this.mailService.sendTestBuildReadyEmail(
                targetEmail,
                appDisplayName,
                effectiveVersion,
                finalApkUrl,
                sandboxUrl,
              );
            } catch (mailErr: any) {
              this.logger.warn(`Failed to send test build ready email: ${mailErr?.message || mailErr}`);
            }
          }
          for (const collab of app.collaborators || []) {
            const collabEmail = String(collab?.user?.email || '').trim().toLowerCase();
            if (!collabEmail || emailed.has(collabEmail)) continue;
            emailed.add(collabEmail);
            try {
              await this.mailService.sendTestBuildReadyEmail(
                collabEmail,
                appDisplayName,
                effectiveVersion,
                finalApkUrl,
                sandboxUrl,
              );
            } catch (mailErr: any) {
              this.logger.warn(`Failed to send test build ready email to collaborator: ${mailErr?.message || mailErr}`);
            }
          }
          if (this.userRepository?.find) {
            try {
              const staffUsers = await this.userRepository.find({
                relations: { staffProfile: { role: true } },
              });
              for (const u of staffUsers) {
                const roleName = String(u?.staffProfile?.role?.name || '').trim().toUpperCase();
                const email = String(u?.email || '').trim().toLowerCase();
                if (!email || emailed.has(email)) continue;
                const isPlatform = roleName === 'SUPER_ADMIN' || roleName === 'PLATFORM_ADMIN';
                const isSameOrgAdmin =
                  roleName === 'ORG_ADMIN' &&
                  Boolean(app.organizationId && u?.staffProfile?.organizationId === app.organizationId);
                if (!isPlatform && !isSameOrgAdmin) continue;
                emailed.add(email);
                await this.mailService.sendTestBuildReadyEmail(
                  email,
                  appDisplayName,
                  effectiveVersion,
                  finalApkUrl,
                  sandboxUrl,
                );
              }
            } catch (mailErr: any) {
              this.logger.warn(`Failed to send test build ready email to related roles: ${mailErr?.message || mailErr}`);
            }
          }
        }
      }

      // Deliver single in-app notification per owner (skipTelegram = true so Telegram is not spammed)
      for (const [ownerId, appsForOwner] of appOwnerMap.entries()) {
        const primaryApp = appsForOwner[0];
        const normVer = sharedEffectiveVersion.startsWith('v') ? sharedEffectiveVersion : `v${sharedEffectiveVersion}`;
        const appNames = appsForOwner.map((a) => a.name).filter(Boolean).join(', ');
        const ownerMsg = appsForOwner.length > 1
          ? `SuperApp test build (${sharedEffectiveVersion}) is ready! Download the test APK (superapp-test-${normVer}.apk) or launch the Web Sandbox to verify ${appsForOwner.length} apps: ${appNames}.`
          : `SuperApp test build (${sharedEffectiveVersion}) is ready! Download the test APK (superapp-test-${normVer}.apk) or launch the Web Sandbox to verify "${primaryApp.name}".`;

        await this.notificationsService.createNotification(
          ownerId,
          'SuperApp Test Build Ready',
          ownerMsg,
          'TEST_BUILD_READY',
          primaryApp.id,
          {
            appName: primaryApp.name || body.appName || 'superapp',
            miniAppId: primaryApp.id,
            releaseVersion: sharedEffectiveVersion,
            version: sharedEffectiveVersion,
            apkUrl: sharedFinalApkUrl,
            nexusApkUrl: sharedNexusUrl,
            buildType: body.buildType || 'debug',
            teamTelegramChatId:
              primaryApp.alertTelegramChatId || (primaryApp as any).teamTelegramChatId,
          },
          true, // skipTelegram = true: platform Telegram broadcast dispatched below once
        );
      }

      // Broadcast single platform-level Telegram card & APK binary
      if (buildingApps.length > 0) {
        const primaryApp = buildingApps[0];
        const aggregatedNames = buildingApps.map((a) => a.name).filter(Boolean).join(', ');
        const broadcastTitle = isReleaseBuild
          ? `🚀 SuperApp Release Ready (${sharedEffectiveVersion})`
          : `🚀 SuperApp Test Build Ready (${sharedEffectiveVersion})`;
        const broadcastMsg = isReleaseBuild
          ? `SuperApp official release (${sharedEffectiveVersion}) is published and ready for download.`
          : buildingApps.length > 1
            ? `SuperApp test build (${sharedEffectiveVersion}, ${body.buildType || 'release'}) is published and ready for testing (${buildingApps.length} apps: ${aggregatedNames}).`
            : `SuperApp test build (${sharedEffectiveVersion}, ${body.buildType || 'release'}) is published and ready for download.`;

        await this.notificationsService.notifyAdmins(
          broadcastTitle,
          broadcastMsg,
          'TEST_BUILD_READY',
          primaryApp?.id,
          {
            appName: primaryApp?.name || body.appName || 'superapp',
            miniAppId: primaryApp?.id,
            releaseVersion: sharedEffectiveVersion,
            version: sharedEffectiveVersion,
            apkUrl: sharedFinalApkUrl,
            nexusApkUrl: sharedNexusUrl,
            buildType: isReleaseBuild ? 'release' : (body.buildType || 'debug'),
            miniAppSet: isReleaseBuild ? 'release' : 'test',
            teamTelegramChatId:
              primaryApp?.alertTelegramChatId ||
              (primaryApp as any)?.teamTelegramChatId,
          },
        );
      } else {
        const effectiveVersion = body.releaseVersion || 'v0.2.1';
        const normVersion = effectiveVersion.startsWith('v')
          ? effectiveVersion
          : `v${effectiveVersion}`;
        const backofficeBase = resolveBackofficeBaseUrl(
          this.configService.get<string>('BACKOFFICE_BASE_URL') ||
            this.configService.get<string>('WEBAPP_URL'),
        );
        const downloadType = isReleaseBuild ? 'release' : 'test';
        const standaloneApkUrl = `${backofficeBase}/api/download-apk?type=${downloadType}&version=${encodeURIComponent(normVersion)}&appName=superapp`;

        const fallbackApps = await this.miniappRepository.find({
          order: { updatedAt: 'DESC' },
          relations: { owner: true },
          take: 1,
        });
        const fallbackApp = fallbackApps[0];

        this.notificationsService.emitBuildCompleted({
          miniAppId: fallbackApp?.id || 'superapp',
          appName: body.appName || fallbackApp?.name || 'superapp',
          releaseVersion: effectiveVersion,
          buildType: isReleaseBuild ? 'release' : (body.buildType || 'debug'),
          apkUrl: standaloneApkUrl,
          status: isReleaseBuild ? 'COMPLETED' : 'TESTING',
        });
        await this.notificationsService.notifyAdmins(
          isReleaseBuild
            ? `🚀 SuperApp Release Ready (${effectiveVersion})`
            : `🚀 SuperApp Test Build Ready (${effectiveVersion})`,
          isReleaseBuild
            ? `SuperApp official release (${effectiveVersion}) is published to Sonatype Nexus and ready for download.`
            : `SuperApp test build (${effectiveVersion}, ${body.buildType || 'debug'}) is published to Sonatype Nexus and ready for download.`,
          'TEST_BUILD_READY',
          fallbackApp?.id,
          {
            appName: body.appName || fallbackApp?.name || 'superapp',
            miniAppId: fallbackApp?.id,
            releaseVersion: effectiveVersion,
            version: effectiveVersion,
            apkUrl: standaloneApkUrl,
            buildType: isReleaseBuild ? 'release' : (body.buildType || 'debug'),
            miniAppSet: isReleaseBuild ? 'release' : 'test',
            teamTelegramChatId:
              fallbackApp?.alertTelegramChatId ||
              (fallbackApp as any)?.teamTelegramChatId,
          },
        );
      }
    } else {
      await this.handleFailedBuild(body);
    }

    return { success: true };
  }

  /**
   * A non-COMPLETED/SUCCESS callback (e.g. FAILED) must not leave apps stuck in
   * BUILDING. We update apps to BUILD_FAILED and notify both admins and app owners.
   */
  private async resolveBuildFailureMessage(
    body: BuildCallbackDto,
    isReleaseBuild: boolean,
  ): Promise<string> {
    const raw = String(
      body.errorMessage || body.error || (body as any).details || '',
    ).trim();
    if (raw && !isGenericJenkinsBuildError(raw)) return raw;

    const jobName = isReleaseBuild
      ? this.configService.get<string>('JENKINS_RELEASE_BUILD_JOB') ||
        process.env.JENKINS_RELEASE_BUILD_JOB ||
        'superapp-release-build'
      : this.configService.get<string>('JENKINS_TEST_BUILD_JOB') ||
        process.env.JENKINS_TEST_BUILD_JOB ||
        'superapp-test-build';
    try {
      const status = await this.jenkinsService?.getJobBuildStatus?.(jobName);
      if (status?.available && status.consoleText) {
        const extracted = extractJenkinsFailureReason(status.consoleText, raw);
        if (extracted && !isGenericJenkinsBuildError(extracted)) {
          return extracted;
        }
      }
    } catch (err: any) {
      this.logger.debug(
        `Could not read Jenkins console for ${jobName}: ${err?.message || err}`,
      );
    }

    return (
      raw ||
      'SuperApp Fastlane CI build pipeline failed. Inspect Jenkins console logs for details.'
    );
  }

  private async handleFailedBuild(body: BuildCallbackDto) {
    const buildingApps = await this.resolveBuildingApps(body);
    const isReleaseBuild =
      body.miniAppSet === 'release' ||
      body.repoName === 'apk-releases' ||
      (body.buildType === 'release' &&
        body.repoName !== 'apk-test-builds' &&
        body.miniAppSet !== 'test');

    const errorMessage = await this.resolveBuildFailureMessage(
      body,
      isReleaseBuild,
    );

    const effectiveVersion =
      body.releaseVersion ||
      buildingApps[0]?.integrationConfig?.superAppTestVersion ||
      'v0.2.1';
    const appName = body.appName || buildingApps[0]?.name || 'superapp';
    const buildType = isReleaseBuild ? 'release' : (body.buildType || 'debug');
    const backofficeBase = resolveBackofficeBaseUrl(
      this.configService.get<string>('BACKOFFICE_BASE_URL') ||
        this.configService.get<string>('WEBAPP_URL'),
    );

    let cohortDiagnosis: FailureDiagnosis | undefined;
    for (const app of buildingApps) {
      const currentStages = { ...(app.buildStages || {}) };
      let hadRunningStage = false;
      for (const key of Object.keys(currentStages)) {
        if (currentStages[key]?.status === 'RUNNING') {
          currentStages[key] = {
            ...currentStages[key],
            status: 'FAILED',
            details: errorMessage,
            updatedAt: new Date().toISOString(),
          };
          hadRunningStage = true;
        }
      }
      if (!hadRunningStage && currentStages.compile) {
        currentStages.compile = {
          ...currentStages.compile,
          status: 'FAILED',
          details: errorMessage,
          updatedAt: new Date().toISOString(),
        };
      }

      const isProtected = isReleaseBuild || this.isProtectedActiveApp(app);
      if (!isProtected && !isPendingReviewVersion(app)) {
        await applyLifecycle(this.miniappRepository, app.id, 'BUILD_FAILED');
      }
      await this.runs?.recordBuild(app.id, {
        status: 'FAILED',
        error: errorMessage,
        stages: currentStages,
        buildType: isReleaseBuild ? 'release' : 'debug',
      });

      this.notificationsService.emitBuildCompleted({
        miniAppId: app.id,
        appName: app.name || body.appName,
        releaseVersion: effectiveVersion,
        buildType,
        status: 'FAILED',
        error: errorMessage,
      } as any);

      // Resolve App Owner and dispatch notifications
      let targetOwnerId = app.ownerId || app.owner?.id;
      let targetEmail =
        app.supportEmail || app.owner?.email || (app as any).ownerEmail;

      if (!targetOwnerId && targetEmail) {
        const ownerUser = await this.userRepository.findOne({
          where: { email: targetEmail },
        });
        if (ownerUser) {
          targetOwnerId = ownerUser.id;
          if (!targetEmail) targetEmail = ownerUser.email;
        }
      }

      const detailsUrl = `${backofficeBase}/miniapps/${app.id}`;
      const diagnosis = buildFailureDiagnosis({
        stage: 'BUILD',
        appName: app.name || app.appId || body.appName || 'MiniApp',
        version: effectiveVersion,
        buildType,
        errorMessage,
        detailsUrl,
      });
      cohortDiagnosis ||= diagnosis;

      try {
        await upsertOperationalIssue(this.issueRepository, {
          miniAppId: app.id,
          type: OPERATIONAL_ISSUE_TYPES.build,
          diagnosis,
          sourceKey: `build:${buildType}`,
          version: effectiveVersion,
          buildType,
          detailsUrl,
        });
      } catch (issueErr: any) {
        this.logger.warn(
          `Could not persist build failure issue for ${app.id}: ${issueErr?.message || issueErr}`,
        );
      }

      if (targetOwnerId) {
        await this.notificationsService.createNotification(
          targetOwnerId,
          `SuperApp Build Failed: ${diagnosis.title} (${app.name || app.appId})`,
          formatFailureMessage(diagnosis),
          'BUILD_FAILED',
          app.id,
          failureNotificationMetadata(diagnosis, {
            appName: app.name || body.appName || 'superapp',
            miniAppId: app.id,
            releaseVersion: effectiveVersion,
            version: effectiveVersion,
            buildType,
            ...(isReleaseBuild ? { miniAppSet: 'release' } : {}),
            error: errorMessage,
            failedAt: new Date().toISOString(),
            issueType: OPERATIONAL_ISSUE_TYPES.build,
            detailsUrl,
            teamTelegramChatId:
              app.alertTelegramChatId || (app as any).teamTelegramChatId,
          }),
          true, // skipTelegram = true: single platform Telegram broadcast is dispatched below
        );
      }

      if (targetEmail) {
        try {
          await this.mailService.sendFailureDiagnosisEmail(
            targetEmail,
            app.name || app.appId || 'MiniApp',
            effectiveVersion,
            diagnosis,
            detailsUrl,
          );
        } catch (mailErr: any) {
          this.logger.warn(
            `Failed to send build failure diagnosis email for ${app.id}: ${mailErr?.message || mailErr}`,
          );
        }
      }
    }

    cohortDiagnosis ||= buildFailureDiagnosis({
      stage: 'BUILD',
      appName,
      version: effectiveVersion,
      buildType,
      errorMessage,
      detailsUrl: `${backofficeBase}/miniapps`,
    });

    // Always emit WebSocket build completed failure event for active UI subscribers
    this.notificationsService.emitBuildCompleted({
      miniAppId: buildingApps[0]?.id || 'superapp',
      appName,
      releaseVersion: effectiveVersion,
      buildType,
      status: 'FAILED',
      error: errorMessage,
    } as any);

    // ALWAYS broadcast failure notification to all Super Admins, Back Office Notification Bell, and Telegram Ops Groups
    await this.notificationsService.notifyAdmins(
      `SuperApp Build Failed: ${cohortDiagnosis.title} (${effectiveVersion})`,
      formatFailureMessage(cohortDiagnosis),
      'BUILD_FAILED',
      buildingApps[0]?.id,
      failureNotificationMetadata(cohortDiagnosis, {
        appName,
        releaseVersion: effectiveVersion,
        version: effectiveVersion,
        buildType,
        error: errorMessage,
        failedAt: new Date().toISOString(),
        detailsUrl: cohortDiagnosis.action?.url,
      }),
    );

    this.logger.warn(
      `Build ${effectiveVersion} reported ${body.status}: notified admins, owners, and ${buildingApps.length} app(s) transitioned to BUILD_FAILED (${errorMessage})`,
    );
  }

  /**
   * Records a Jenkins build pipeline stage on BUILDING mini-apps with a single
   * atomic UPDATE (jsonb_set), so concurrent stage POSTs cannot lose updates
   * and a stale write cannot revert a status changed by build-callback.
   */
  async handleBuildStageUpdate(dto: BuildStageUpdateDto) {
    const stage = {
      id: dto.stageId,
      name: dto.stageName || dto.stageId,
      status: dto.status,
      details: dto.details || '',
      updatedAt: new Date().toISOString(),
    };

    const isFailure = dto.status === 'FAILED';
    const failure = isFailure
      ? dto.details || `Stage ${dto.stageName || dto.stageId} failed.`
      : null;
    const rows =
      (await this.runs?.setStageOnBuildsInProgress(
        dto.stageId,
        stage,
        failure,
      )) ?? [];
    if (!rows.length) {
      this.logger.warn(
        `Build stage update for release ${dto.releaseVersion} ignored: no BUILDING mini-apps`,
      );
      return { ok: false, updated: 0 };
    }
    const isReleaseBuild =
      dto.miniAppSet === 'release' ||
      (dto.buildType === 'release' && dto.miniAppSet !== 'test');
    if (isFailure && !isReleaseBuild) {
      const rowIds = rows.map((r) => r.miniAppId);
      const apps = await this.miniappRepository.find({
        where: { id: In(rowIds) },
        relations: { versions: true },
      });
      const protectedIds = new Set(
        apps.filter((a) => this.isProtectedActiveApp(a)).map((a) => a.id),
      );
      const pendingReviewIds = new Set(
        apps.filter((a) => isPendingReviewVersion(a)).map((a) => a.id),
      );
      const downgradableIds = rowIds.filter(
        (id) => !protectedIds.has(id) && !pendingReviewIds.has(id),
      );
      if (downgradableIds.length > 0) {
        await applyLifecycle(this.miniappRepository, downgradableIds, 'BUILD_FAILED');
      }
    }

    for (const row of rows) {
      this.notificationsService.emitBuildStageUpdate({
        miniAppId: row.miniAppId,
        appName: dto.appName,
        releaseVersion: dto.releaseVersion,
        stage,
        stages: row.buildStages,
      });
    }
    this.logger.log(
      `Build stage [${dto.releaseVersion}] ${dto.stageId} -> ${dto.status} (${rows.length} app(s))`,
    );
    return { ok: true, updated: rows.length };
  }

  /**
   * Watchdog poller for Jenkins superapp-test-build in release assembly.
   */
  private monitorJenkinsReleaseBuild(miniAppIds: string[], releaseVersion: string, queueId?: number) {
    // Only the run this trigger queued: lastBuild can still be an older (e.g. aborted) run
    const jobName =
      this.configService.get<string>('JENKINS_RELEASE_BUILD_JOB') ||
      process.env.JENKINS_RELEASE_BUILD_JOB ||
      'superapp-release-build';
    const tracker = this.jenkinsService.trackTestBuild({
      queueId,
      releaseVersion,
      triggeredAt: Date.now(),
      jobName,
    });
    let polls = 0;
    // The Jenkinsfile aborts itself after 60 minutes; allow for time in the queue
    const maxPolls = 420; // 420 * 10s = 70 minutes
    const interval = setInterval(async () => {
      polls++;
      try {
        const apps = await this.miniappRepository.find({
          where: miniAppIds.map((id) => ({ id })),
        });
        await this.runs?.attach(apps);
        const anyBuilding = apps.some((a) => a.buildStatus === 'BUILDING' || a.lifecycleStatus === 'BUILDING');
        if (!anyBuilding || polls >= maxPolls) {
          clearInterval(interval);
          if (anyBuilding && polls >= maxPolls) {
            await this.markReleaseBuildFailed(
              miniAppIds,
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
              `Jenkins release build #${jStatus.buildNumber ?? '?'} failure detected by watchdog for apps [${miniAppIds.join(', ')}]: ${errorLine}`,
            );
            await this.markReleaseBuildFailed(miniAppIds, releaseVersion, errorLine);
          }
        }
      } catch (err: any) {
        this.logger.debug(`Jenkins release build watchdog poll error: ${err.message}`);
      }
    }, 10_000);
    interval.unref?.();
  }

  /**
   * Transitions building miniApps to BUILD_FAILED and emits websocket events.
   */
  private async markReleaseBuildFailed(
    miniAppIds: string[],
    releaseVersion: string,
    errorMessage: string,
  ) {
    const failedApps: MiniApp[] = [];
    for (const id of miniAppIds) {
      const app = await this.miniappRepository.findOne({
        where: { id },
        relations: { versions: true },
      });
      if (!app) continue;
      failedApps.push(app);

      const stages: Record<string, any> = {
        preflight: {
          id: 'preflight',
          name: '1. Pre-Flight & Source Checkout',
          status: 'FAILED',
          details: errorMessage,
          updatedAt: new Date().toISOString(),
        },
        compile: {
          id: 'compile',
          name: '2. Compile APK',
          status: 'PENDING',
          details: 'Stage aborted due to pre-flight failure.',
        },
        publish: {
          id: 'publish',
          name: '3. Publish to Nexus & Finalize',
          status: 'PENDING',
          details: 'Stage aborted due to packaging failure.',
        },
      };

      // Release build failures must never downgrade LIVE/ACTIVE miniapps or trigger MiniAppVersionSyncSubscriber.
      await this.runs?.recordBuild(app.id, {
        status: 'FAILED',
        error: errorMessage,
        stages,
        version: releaseVersion,
        buildType: 'release',
      });

      this.notificationsService.emitBuildCompleted({
        miniAppId: app.id,
        appName: app.name || 'superapp',
        releaseVersion,
        buildType: 'release',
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
          'SuperApp Build Failed',
          `SuperApp release build (${releaseVersion}) failed: ${errorMessage}`,
          'BUILD_FAILED',
          app.id,
          { releaseVersion, buildType: 'release', miniAppSet: 'release', error: errorMessage },
          true, // skipTelegram = true: send one summary Telegram alert below
        );
      }
    }

    if (failedApps.length > 0 || miniAppIds.length > 0) {
      const primary = failedApps[0];
      const appNames = failedApps.map((a) => a.name || a.appId).filter(Boolean);
      const appSummary =
        appNames.length > 1
          ? `SuperApp (${appNames.length} apps: ${appNames.join(', ')})`
          : appNames[0] || 'SuperApp';
      await this.notificationsService.notifyAdmins(
        `🚨 SuperApp Build Failed (${releaseVersion})`,
        `SuperApp release build (${releaseVersion}) failed: ${errorMessage}`,
        'BUILD_FAILED',
        primary?.id,
        {
          appName: appSummary,
          releaseVersion,
          version: releaseVersion,
          buildType: 'release',
          miniAppSet: 'release',
          error: errorMessage,
          failedAt: new Date().toISOString(),
        },
      );
    }
  }
}

// Backwards compatibility alias
export { ReleaseAssemblyVerificationService as SecurityGate2Service };
