import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { AllExceptionsFilter } from '../../../src/common/filters/all-exceptions.filter';
import { TransformInterceptor } from '../../../src/common/interceptors/transform.interceptor';
import { LocalBuildsGuard } from '../../../src/common/guards/local-builds.guard';

import { AuthService, BACK_OFFICE_TYP } from '../../../src/auth/auth.service';
import { JwtAuthGuard } from '../../../src/auth/guards/jwt-auth.guard';
import { RbacGuard } from '../../../src/access-control/guards/rbac.guard';

import { NativeSdkManifestController } from '../../../src/native-sdk-codegen/native-sdk-manifest.controller';
import { BuildMiniAppsService } from '../../../src/native-sdk-codegen/build-miniapps.service';
import { BuildGitCredentialsService } from '../../../src/native-sdk-codegen/build-git-credentials.service';
import { NativeSdkCodegenService } from '../../../src/native-sdk-codegen/native-sdk-codegen.service';
import { GitlabMrService } from '../../../src/native-sdk-codegen/gitlab-mr.service';
import { GitLabProvider } from '../../../src/integrations/git/providers/gitlab.provider';

import { ReleaseAssemblyVerificationController } from '../../../src/integrations/release-assembly/release-assembly-verification.controller';
import { ReleaseAssemblyVerificationService } from '../../../src/integrations/release-assembly/release-assembly-verification.service';
import { CallbackTokenGuard } from '../../../src/integrations/release-assembly/callback-token.guard';
import { NexusIntegrationService } from '../../../src/integrations/nexus/nexus-integration.service';
import { JenkinsService } from '../../../src/integrations/jenkins/jenkins.service';
import { NotificationsService, MailService } from '../../../src/notifications';
import { PubspecInjectorService } from '../../../src/integrations/flutter/pubspec-injector.service';
import { ApkBuildManagerService } from '../../../src/integrations/flutter/apk-build-manager.service';
import { SuperAppWebService } from '../../../src/superapp-web/superapp-web.service';

import { ApkDownloadController } from '../../../src/miniapps/apk-download.controller';
import { PubRegistryProxyController } from '../../../src/sdk-artifacts/pub-registry-proxy.controller';

import { MiniApp, AppStatus } from '../../../src/miniapps/entities/miniapp.entity';
import { MiniAppVersion } from '../../../src/miniapps/entities/miniapp-version.entity';
import { MiniAppVersionCapability } from '../../../src/miniapps/entities/miniapp-version-capability.entity';
import { MiniAppBuild } from '../../../src/miniapps/entities/miniapp-build.entity';
import { MiniAppScan } from '../../../src/miniapps/entities/miniapp-scan.entity';
import { Identity } from '../../../src/identities/entities/identity.entity';
import { SuperAppCapability } from '../../../src/super-app/entities/super-app-capability.entity';

import { MiniAppRunsService } from '../../../src/miniapps/miniapp-runs.service';
import { MiniAppVersionsService } from '../../../src/miniapps/versions/miniapp-versions.service';
import { MiniappLifecycleHelper } from '../../../src/miniapps/helpers/miniapp-lifecycle.helper';
import { SuperAppService } from '../../../src/super-app/super-app.service';
import { LocalSecurityScannerService } from '../../../src/integrations/validation/local-security-scanner.service';
import { PipelinePacerService } from '../../../src/notifications/pipeline-pacer.service';
import { GitIntegrationService } from '../../../src/integrations/git/git-integration.service';
import { ScannedArtifactPublisherService } from '../../../src/integrations/validation/scanned-artifact-publisher.service';

import {
  InMemoryMiniAppBuildRepository,
  InMemoryMiniAppRepository,
  InMemoryRepository,
} from './in-memory-repos';
import { createTempDir, removeDirSafe } from './temp-workspace';

export const TEST_CALLBACK_TOKEN = 'e2e-real-callback-token-2026-xyz';
export const ADMIN_JWT = 'e2e-admin-jwt-token';
export const DEVELOPER_JWT = 'e2e-developer-jwt-token';

export function binaryParser(
  res: NodeJS.ReadableStream,
  callback: (err: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
  res.on('error', (err) => callback(err, Buffer.alloc(0)));
}

export interface NexusMockPackageEntry {
  exists: boolean;
  versions: Array<{ version: string; pubspec?: Record<string, any> }>;
}

export interface E2EHarness {
  app: INestApplication;
  httpServer: any;
  tempWorkDir: string;
  configMap: Record<string, string | undefined>;
  miniappRepo: InMemoryMiniAppRepository;
  versionRepo: InMemoryRepository<MiniAppVersion>;
  capRepo: InMemoryRepository<MiniAppVersionCapability>;
  buildRepo: InMemoryMiniAppBuildRepository;
  scanRepo: InMemoryRepository<MiniAppScan>;
  identityRepo: InMemoryRepository<Identity>;
  superAppCapRepo: InMemoryRepository<SuperAppCapability>;
  runsService: MiniAppRunsService;
  versionsService: MiniAppVersionsService;
  lifecycleHelper: MiniappLifecycleHelper;
  buildMiniAppsService: BuildMiniAppsService;
  buildGitCredentialsService: BuildGitCredentialsService;
  nativeSdkCodegenService: NativeSdkCodegenService;
  releaseService: ReleaseAssemblyVerificationService;
  nexusPackages: Map<string, NexusMockPackageEntry>;
  nexusMock: {
    getPackageInfo: jest.Mock;
    hasPackageVersion: jest.Mock;
  };
  jenkinsState: {
    nextTriggerSuccess: boolean;
    nextTriggerMessage: string;
    triggeredBuilds: any[];
    trackedCalls: any[];
  };
  notificationsState: {
    emittedBuildCompleted: any[];
    emittedBuildStageUpdate: any[];
    createdNotifications: any[];
    adminNotifications: any[];
  };
  mailMock: {
    sendTestBuildReadyEmail: jest.Mock;
    sendTestBuildFailedEmail: jest.Mock;
    sendMiniAppActivatedEmail: jest.Mock;
  };
  artifactPublisherMock: {
    ensureFlutterPackagePublished: jest.Mock;
  };
  pubspecMock: {
    syncAllApprovedMiniApps: jest.Mock;
  };
  seedMiniApp: (opts: SeedMiniAppOptions) => Promise<MiniApp>;
  readReleaseManifest: () => any;
  close: () => Promise<void>;
}

export interface SeedMiniAppOptions {
  id?: string;
  appId: string;
  name: string;
  appStatus?: string;
  versionStage?: string | null;
  currentReleaseVersion?: string;
  integrationMethod?: 'FLUTTER_PACKAGE' | 'NATIVE_SDK' | 'WEBVIEW' | 'DEEP_LINK';
  integrationConfig?: Record<string, any>;
  homeWidget?: { widgetClass?: string; verifiedClass?: string } | null;
  capabilities?: any[];
  validationStatus?: string;
  buildStatus?: string;
  activeTestVersion?: string;
  ownerId?: string;
  ownerEmail?: string;
  pendingRevision?: Record<string, any> | null;
  revisionStage?: string;
  revisionVersion?: string;
  revisionValidationStatus?: string;
}

export async function createE2EHarness(
  configOverrides: Record<string, string | undefined> = {},
): Promise<E2EHarness> {
  const tempWorkDir = createTempDir('superapp-cwd-');
  const cwdSpy = jest.spyOn(process, 'cwd').mockReturnValue(tempWorkDir);

  // Track any setInterval created by ReleaseAssemblyVerificationService.monitorJenkinsReleaseBuild
  const originalSetInterval = global.setInterval;
  const activeIntervals = new Set<ReturnType<typeof setInterval>>();
  const intervalSpy = jest
    .spyOn(global, 'setInterval')
    .mockImplementation(((fn: any, ms?: number, ...args: any[]) => {
      const handle = originalSetInterval(fn, ms, ...args);
      activeIntervals.add(handle);
      if (typeof (handle as any)?.unref === 'function') {
        (handle as any).unref();
      }
      return handle;
    }) as any);

  const configMap: Record<string, string | undefined> = {
    RELEASE_CALLBACK_TOKEN: TEST_CALLBACK_TOKEN,
    SUPER_APP_PUB_URL: 'https://app.fintechcenterfsa.com/pub',
    NEXUS_BASE_URL: 'http://nexus.local:8081',
    NEXUS_INTERNAL_URL: 'http://nexus.local:8081',
    NEXUS_ADMIN_USER: 'admin',
    NEXUS_ADMIN_PASSWORD: 'nexus-test-password',
    BACKOFFICE_BASE_URL: 'https://app.fintechcenterfsa.com',
    ...configOverrides,
  };

  const configServiceMock = {
    get: jest.fn((key: string, defaultValue?: any) => {
      const val = configMap[key];
      return val !== undefined ? val : defaultValue;
    }),
  };

  const versionRepo = new InMemoryRepository<MiniAppVersion>();
  const capRepo = new InMemoryRepository<MiniAppVersionCapability>();
  const buildRepo = new InMemoryMiniAppBuildRepository();
  const scanRepo = new InMemoryRepository<MiniAppScan>();
  const identityRepo = new InMemoryRepository<Identity>(['email']);
  const superAppCapRepo = new InMemoryRepository<SuperAppCapability>();
  const miniappRepo = new InMemoryMiniAppRepository(versionRepo, capRepo, identityRepo);

  const nexusPackages = new Map<string, NexusMockPackageEntry>();
  const nexusMock = {
    getPackageInfo: jest.fn(async (packageName: string) => {
      const trimmed = String(packageName || '').trim();
      const entry = nexusPackages.get(trimmed);
      if (!entry || !entry.exists) {
        return {
          isValid: true,
          packageName: trimmed,
          exists: false,
          error: `Package '${trimmed}' was not found in Nexus pub-group.`,
        };
      }
      const versionStrings = entry.versions.map((v) => v.version);
      const versionDetails = [...entry.versions].reverse().map((v) => ({
        version: v.version,
        ...(v.pubspec ? { pubspec: v.pubspec } : {}),
      }));
      return {
        isValid: true,
        packageName: trimmed,
        exists: true,
        latestVersion: versionStrings[versionStrings.length - 1] || '1.0.0',
        versions: versionStrings,
        latest: versionDetails[0],
        versionDetails,
        description: `Mock Nexus package ${trimmed}`,
      };
    }),
    hasPackageVersion: jest.fn(async (packageName: string, version: string) => {
      const trimmed = String(packageName || '').trim();
      const entry = nexusPackages.get(trimmed);
      if (!entry || !entry.exists) {
        return { found: false, reachable: true, versions: [] };
      }
      const versions = entry.versions.map((v) => v.version);
      return {
        found: versions.includes(String(version || '').trim()),
        reachable: true,
        versions,
      };
    }),
  };

  const jenkinsState = {
    nextTriggerSuccess: true,
    nextTriggerMessage: 'Queued',
    triggeredBuilds: [] as any[],
    trackedCalls: [] as any[],
  };

  const jenkinsMock = {
    triggerSuperAppBuild: jest.fn(async (opts: any) => {
      jenkinsState.triggeredBuilds.push(opts);
      return {
        success: jenkinsState.nextTriggerSuccess,
        message: jenkinsState.nextTriggerMessage,
        queueId: jenkinsState.triggeredBuilds.length,
      };
    }),
    trackTestBuild: jest.fn((opts: any) => {
      jenkinsState.trackedCalls.push(opts);
      return {
        poll: jest.fn(async () => ({ available: false })),
      };
    }),
    getJobBuildStatus: jest.fn(async () => ({ available: false })),
    triggerMiniAppValidation: jest.fn(async () => ({ success: false, message: 'mocked' })),
  };

  const notificationsState = {
    emittedBuildCompleted: [] as any[],
    emittedBuildStageUpdate: [] as any[],
    createdNotifications: [] as any[],
    adminNotifications: [] as any[],
  };

  const notificationsMock = {
    emitBuildCompleted: jest.fn((payload: any) => {
      notificationsState.emittedBuildCompleted.push(payload);
    }),
    emitBuildStageUpdate: jest.fn((payload: any) => {
      notificationsState.emittedBuildStageUpdate.push(payload);
    }),
    createNotification: jest.fn(
      async (
        userId: string,
        title: string,
        message: string,
        type: string,
        miniAppId?: string,
        metadata?: any,
        skipTelegram?: boolean,
      ) => {
        notificationsState.createdNotifications.push({
          userId,
          title,
          message,
          type,
          miniAppId,
          metadata,
          skipTelegram,
        });
      },
    ),
    notifyAdmins: jest.fn(
      async (
        title: string,
        message: string,
        type: string,
        miniAppId?: string,
        metadata?: any,
      ) => {
        notificationsState.adminNotifications.push({
          title,
          message,
          type,
          miniAppId,
          metadata,
        });
      },
    ),
  };

  const mailMock = {
    sendTestBuildReadyEmail: jest.fn(async () => undefined),
    sendTestBuildFailedEmail: jest.fn(async () => undefined),
    sendMiniAppActivatedEmail: jest.fn(async () => undefined),
  };

  const pubspecMock = {
    syncAllApprovedMiniApps: jest.fn(async () => ({ success: true })),
    inferCanonicalPackageName: jest.fn((app: any) =>
      String(app.integrationConfig?.packageName || app.appId || 'miniapp'),
    ),
  };

  const artifactPublisherMock = {
    ensureFlutterPackagePublished: jest.fn(async (app: any, ctx?: any) => {
      const cfg = ctx?.config || app.integrationConfig || {};
      return {
        packageName: cfg.nexusPublishedPackage || cfg.packageName || app.appId,
        version: cfg.nexusPublishedVersion || app.currentReleaseVersion || '1.0.0',
        publishedNow: false,
      };
    }),
  };

  const authServiceMock = {
    verifyToken: jest.fn((token: string) => {
      if (token === ADMIN_JWT) {
        return {
          sub: 'admin-user-1',
          typ: BACK_OFFICE_TYP,
          roles: ['SUPER_ADMIN'],
          organizationCode: 'FTC',
          permissions: ['super_app:manage', 'super_app:read', 'miniapp:approve'],
        };
      }
      if (token === DEVELOPER_JWT) {
        return {
          sub: 'dev-user-1',
          typ: BACK_OFFICE_TYP,
          roles: ['MA_DEVELOPER'],
          organizationCode: 'TENANT',
          permissions: ['miniapp:read'],
        };
      }
      throw new Error('Invalid token');
    }),
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [
      NativeSdkManifestController,
      ReleaseAssemblyVerificationController,
      ApkDownloadController,
      PubRegistryProxyController,
    ],
    providers: [
      BuildMiniAppsService,
      BuildGitCredentialsService,
      NativeSdkCodegenService,
      ReleaseAssemblyVerificationService,
      MiniAppRunsService,
      MiniAppVersionsService,
      MiniappLifecycleHelper,
      CallbackTokenGuard,
      JwtAuthGuard,
      RbacGuard,
      { provide: ConfigService, useValue: configServiceMock },
      { provide: getRepositoryToken(MiniApp), useValue: miniappRepo },
      { provide: getRepositoryToken(MiniAppVersion), useValue: versionRepo },
      { provide: getRepositoryToken(MiniAppVersionCapability), useValue: capRepo },
      { provide: getRepositoryToken(MiniAppBuild), useValue: buildRepo },
      { provide: getRepositoryToken(MiniAppScan), useValue: scanRepo },
      { provide: getRepositoryToken(Identity), useValue: identityRepo },
      { provide: getRepositoryToken(SuperAppCapability), useValue: superAppCapRepo },
      { provide: NexusIntegrationService, useValue: nexusMock },
      { provide: JenkinsService, useValue: jenkinsMock },
      { provide: NotificationsService, useValue: notificationsMock },
      { provide: MailService, useValue: mailMock },
      { provide: PubspecInjectorService, useValue: pubspecMock },
      {
        provide: ApkBuildManagerService,
        useValue: {
          triggerBuild: jest.fn(async () => ({ started: true })),
          getStatus: jest.fn(() => ({ status: 'IDLE' })),
        },
      },
      { provide: AuthService, useValue: authServiceMock },
      { provide: GitLabProvider, useValue: {} },
      { provide: GitlabMrService, useValue: {} },
      { provide: SuperAppService, useValue: { findLatestCapability: jest.fn(async () => null) } },
      { provide: LocalSecurityScannerService, useValue: { scanMiniApp: jest.fn() } },
      { provide: PipelinePacerService, useValue: {} },
      { provide: GitIntegrationService, useValue: { getDeployPrivateKey: () => '' } },
      { provide: ScannedArtifactPublisherService, useValue: artifactPublisherMock },
      { provide: SuperAppWebService, useValue: { refreshNow: jest.fn(async () => undefined) } },
    ],
  })
    .overrideGuard(LocalBuildsGuard)
    .useValue({ canActivate: () => true })
    .compile();

  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new TransformInterceptor(app.get(Reflector)));
  await app.init();

  const runsService = moduleRef.get(MiniAppRunsService);
  const versionsService = moduleRef.get(MiniAppVersionsService);
  const lifecycleHelper = moduleRef.get(MiniappLifecycleHelper);
  const buildMiniAppsService = moduleRef.get(BuildMiniAppsService);
  const buildGitCredentialsService = moduleRef.get(BuildGitCredentialsService);
  const nativeSdkCodegenService = moduleRef.get(NativeSdkCodegenService);
  const releaseService = moduleRef.get(ReleaseAssemblyVerificationService);

  const seedMiniApp = async (opts: SeedMiniAppOptions): Promise<MiniApp> => {
    const id = opts.id ?? crypto.randomUUID();
    const ownerId = opts.ownerId ?? crypto.randomUUID();
    if (opts.ownerEmail) {
      await identityRepo.save(
        identityRepo.create({
          id: ownerId,
          email: opts.ownerEmail,
          name: `${opts.name} Owner`,
        } as any),
      );
    }

    const appStatus = opts.appStatus ?? AppStatus.DRAFT;
    const versionStage =
      opts.versionStage !== undefined
        ? opts.versionStage
        : appStatus === AppStatus.LIVE
          ? 'ACTIVE'
          : 'DRAFT';
    const currentReleaseVersion = opts.currentReleaseVersion ?? '1.0.0';
    const integrationMethod = opts.integrationMethod ?? 'FLUTTER_PACKAGE';
    const integrationConfig = opts.integrationConfig ?? {};

    const savedApp = await miniappRepo.save({
      id,
      appId: opts.appId,
      name: opts.name,
      organizationId: crypto.randomUUID(),
      ownerId,
      supportEmail: opts.ownerEmail ?? `${opts.appId}@example.com`,
      appStatus,
      integrationMethod,
      activeTestVersion: opts.activeTestVersion,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any);

    let liveVersionId: string | null = null;
    if (versionStage) {
      const mainVersion = await versionRepo.save(
        versionRepo.create({
          id: crypto.randomUUID(),
          miniAppId: id,
          version: currentReleaseVersion,
          status: versionStage,
          integrationMethod,
          integrationConfig,
          homeWidget: opts.homeWidget ?? null,
          createdAt: new Date(),
        }),
      );
      if (versionStage === 'ACTIVE') {
        liveVersionId = mainVersion.id;
        await miniappRepo.update(id, { liveVersionId });
      }
      if (Array.isArray(opts.capabilities)) {
        await versionsService.setCapabilities(id, mainVersion.id, opts.capabilities);
      }
    }

    if (opts.pendingRevision) {
      await versionRepo.save(
        versionRepo.create({
          id: crypto.randomUUID(),
          miniAppId: id,
          version: opts.revisionVersion ?? '1.1.0',
          status: opts.revisionStage ?? 'TESTING',
          integrationMethod: opts.pendingRevision.integrationMethod ?? integrationMethod,
          integrationConfig: opts.pendingRevision.integrationConfig ?? integrationConfig,
          homeWidget:
            opts.pendingRevision.homeWidget !== undefined
              ? opts.pendingRevision.homeWidget
              : (opts.homeWidget ?? null),
          revision: opts.pendingRevision,
          createdAt: new Date(Date.now() + 100),
        }),
      );
    }

    if (opts.validationStatus) {
      await runsService.recordScan(id, 'APP', {
        status: opts.validationStatus,
        version: currentReleaseVersion,
      });
    }
    if (opts.revisionValidationStatus) {
      await runsService.recordScan(id, 'REVISION', {
        status: opts.revisionValidationStatus,
        version: opts.revisionVersion ?? '1.1.0',
      });
    }
    if (opts.buildStatus && opts.buildStatus !== 'IDLE') {
      await runsService.recordBuild(id, {
        status: opts.buildStatus,
        version: opts.activeTestVersion ?? currentReleaseVersion,
      });
    }

    const loaded = await miniappRepo.findOne({ where: { id } });
    await runsService.attach(loaded);
    return loaded!;
  };

  const readReleaseManifest = () => {
    const p = path.join(tempWorkDir, 'data', 'super_app_release.json');
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  };

  const close = async () => {
    for (const h of activeIntervals) {
      clearInterval(h);
    }
    activeIntervals.clear();
    intervalSpy.mockRestore();
    cwdSpy.mockRestore();
    await app.close();
    removeDirSafe(tempWorkDir);
  };

  return {
    app,
    httpServer: app.getHttpServer(),
    tempWorkDir,
    configMap,
    miniappRepo,
    versionRepo,
    capRepo,
    buildRepo,
    scanRepo,
    identityRepo,
    superAppCapRepo,
    runsService,
    versionsService,
    lifecycleHelper,
    buildMiniAppsService,
    buildGitCredentialsService,
    nativeSdkCodegenService,
    releaseService,
    nexusPackages,
    nexusMock,
    jenkinsState,
    notificationsState,
    mailMock,
    artifactPublisherMock,
    pubspecMock,
    seedMiniApp,
    readReleaseManifest,
    close,
  };
}
