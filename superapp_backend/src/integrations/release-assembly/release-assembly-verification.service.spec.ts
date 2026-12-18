import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ValidationPipe } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ReleaseAssemblyVerificationService } from './release-assembly-verification.service';
import { BuildCallbackDto, BuildStageUpdateDto } from './dto/release-assembly-verification.dto';
import { NexusIntegrationService } from '../nexus/nexus-integration.service';
import { JenkinsService } from '../jenkins/jenkins.service';
import { NotificationsService, MailService } from '../../notifications';
import { ConfigService } from '@nestjs/config';
import { AppStatus, MiniApp, MiniAppAvailabilityStatus } from '../../miniapps/entities/miniapp.entity';
import { Identity } from '../../identities/entities/identity.entity';
import { PubspecInjectorService } from '../flutter/pubspec-injector.service';
import { MiniAppRunsService } from '../../miniapps/miniapp-runs.service';
import { BuildMiniAppsService } from '../../native-sdk-codegen/build-miniapps.service';
import { NativeSdkCodegenService } from '../../native-sdk-codegen/native-sdk-codegen.service';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { IntegrationsModule } from '../integrations.module';
import { NativeSdkCodegenModule } from '../../native-sdk-codegen/native-sdk-codegen.module';

describe('ReleaseAssemblyVerificationService', () => {
  let service: ReleaseAssemblyVerificationService;
  let nexusService: jest.Mocked<Partial<NexusIntegrationService>>;
  let jenkinsService: jest.Mocked<Partial<JenkinsService>>;
  let notificationsService: jest.Mocked<Partial<NotificationsService>>;
  let mailService: jest.Mocked<Partial<MailService>>;
  let configService: jest.Mocked<Partial<ConfigService>>;
  let mockMiniappRepo: any;
  let mockRuns: any;
  let mockUserRepo: any;
  let tempDir: string;
  let tempManifestPath: string;

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-assembly-spec-'));
    tempManifestPath = path.join(tempDir, 'super_app_release.json');
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    configService = {
      get: jest.fn().mockImplementation((key: string, def?: any) => {
        if (key === 'SUPER_APP_RELEASE_MANIFEST_PATH') return tempManifestPath;
        return def || '';
      }),
    };

    nexusService = {
      getPackageInfo: jest.fn().mockResolvedValue({
        exists: true,
        latest: {
          version: '1.0.0',
          pubspec: {
            name: 'ma_flutter_banking',
            version: '1.0.0',
            dependencies: { flutter: 'sdk' },
          },
        },
      }),
    };

    jenkinsService = {
      triggerSuperAppBuild: jest
        .fn()
        .mockResolvedValue({ success: true, queueId: 101, buildNumber: 42 }),
      triggerSuperAppSandboxBuild: jest
        .fn()
        .mockResolvedValue({ success: true, queueId: 102, buildNumber: 43 }),
      trackTestBuild: jest.fn().mockReturnValue({
        poll: jest.fn().mockResolvedValue({ available: false, state: 'pending' }),
      }),
      getJobBuildStatus: jest.fn().mockResolvedValue({ available: false }),
    };

    notificationsService = {
      createNotification: jest.fn().mockResolvedValue({ id: 'notif-1' }),
      emitBuildStageUpdate: jest.fn(),
      emitBuildCompleted: jest.fn(),
      notifyAdmins: jest.fn().mockResolvedValue([]),
    };

    mailService = {
      sendTestBuildReadyEmail: jest.fn().mockResolvedValue(true),
      sendTestBuildFailedEmail: jest.fn().mockResolvedValue(true),
      sendFailureDiagnosisEmail: jest.fn().mockResolvedValue(true),
      sendReleaseReadyEmail: jest.fn().mockResolvedValue(true),
    } as any;

    mockMiniappRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'app-1',
        name: 'Banking MiniApp',
        appId: 'miniapp_banking',
      }),
      save: jest.fn().mockImplementation((app) => Promise.resolve(app)),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
      createQueryBuilder: jest.fn(),
    };

    mockRuns = {
      recordBuild: jest.fn().mockResolvedValue(null),
      syncBuildFromApp: jest.fn().mockResolvedValue(null),
      appIdsWithBuildInProgress: jest.fn().mockResolvedValue([]),
      hasBuildInProgressForVersion: jest.fn().mockResolvedValue(false),
      setStageOnBuildsInProgress: jest.fn().mockResolvedValue([]),
      attach: jest.fn(async (x: any) => x),
    };

    mockUserRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'user-1', email: 'owner@example.com' }),
      find: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReleaseAssemblyVerificationService,
        { provide: NexusIntegrationService, useValue: nexusService },
        { provide: JenkinsService, useValue: jenkinsService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: MailService, useValue: mailService },
        { provide: ConfigService, useValue: configService },
        {
          provide: PubspecInjectorService,
          useValue: {
            syncAllApprovedMiniApps: jest
              .fn()
              .mockResolvedValue({ success: true }),
            validateDependencies: jest
              .fn()
              .mockResolvedValue({ success: true }),
          },
        },
        { provide: getRepositoryToken(MiniApp), useValue: mockMiniappRepo },
        { provide: MiniAppRunsService, useValue: mockRuns },
        { provide: getRepositoryToken(Identity), useValue: mockUserRepo },
      ],
    }).compile();

    service = module.get<ReleaseAssemblyVerificationService>(
      ReleaseAssemblyVerificationService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should verify release and produce integrity digest', async () => {
    const result = await service.verifyAndAssembleRelease({
      releaseVersion: '1.0.0',
      miniApps: [
        {
          id: 'app-1',
          name: 'Banking MiniApp',
          packageName: 'ma_flutter_banking',
          version: '1.0.0',
        },
      ],
    });

    expect(result.status).toBe('PASSED');
    expect(result.passed).toBe(true);
    expect(result.manifest.integrityDigest).toBeDefined();
    expect(result.verifiedApps).toHaveLength(1);
  });

  it('resets buildStages when transitioning apps to BUILDING', async () => {
    mockMiniappRepo.update = jest.fn().mockResolvedValue({});
    await service.verifyAndAssembleRelease({
      releaseVersion: '1.0.0',
      miniApps: [
        {
          id: 'app-1',
          name: 'Banking MiniApp',
          packageName: 'ma_flutter_banking',
          version: '1.0.0',
        },
      ],
    });
    // The stage goes to the version row (applyLifecycle); mini_apps.status is not touched
    expect(mockMiniappRepo.update).not.toHaveBeenCalledWith('app-1', expect.objectContaining({ appStatus: expect.anything() }));
    // A new build run with fresh stages (mini_app_builds)
    expect(mockRuns.recordBuild).toHaveBeenCalledWith(
      'app-1',
      expect.objectContaining({
        status: 'BUILDING',
        error: null,
        version: '1.0.0',
        stages: expect.objectContaining({
          preflight: expect.objectContaining({ id: 'preflight', status: 'RUNNING' }),
          compile: expect.objectContaining({ id: 'compile', status: 'PENDING' }),
          publish: expect.objectContaining({ id: 'publish', status: 'PENDING' }),
        }),
      }),
    );
  });

  it('rejects a second official release build while the same version is already building', async () => {
    mockRuns.hasBuildInProgressForVersion.mockResolvedValue(true);
    await expect(
      service.verifyAndAssembleRelease({
        releaseVersion: 'v1.0.1',
        miniApps: [
          {
            id: 'app-1',
            name: 'Banking MiniApp',
            packageName: 'ma_flutter_banking',
            version: '1.0.0',
          },
        ],
      }),
    ).rejects.toThrow('Official release build v1.0.1 is already in progress.');
    expect(mockRuns.hasBuildInProgressForVersion).toHaveBeenCalledWith(
      'v1.0.1',
      'release',
    );
    expect(jenkinsService.triggerSuperAppBuild).not.toHaveBeenCalled();
    expect(mockRuns.recordBuild).not.toHaveBeenCalled();
  });

  describe('codegen MR iid passed to Jenkins', () => {
    const release = (id: string) => ({
      releaseVersion: '1.0.0',
      miniApps: [{ id, name: 'X', packageName: 'p', version: '1.0.0' }],
    });

    it('passes the newest codegen MR iid found in the release apps', async () => {
      mockMiniappRepo.update = jest.fn().mockResolvedValue({});
      mockMiniappRepo.findOne.mockResolvedValue({
        id: 'app-1',
        integrationConfig: {
          codegenPrUrl: 'https://gitlab.com/g/p/-/merge_requests/57',
        },
      });
      await service.verifyAndAssembleRelease(release('app-1'));
      expect(jenkinsService.triggerSuperAppBuild).toHaveBeenCalledWith(
        expect.objectContaining({ codegenMrIid: '57' }),
      );
    });

    it('passes undefined when no app has a codegen MR', async () => {
      mockMiniappRepo.update = jest.fn().mockResolvedValue({});
      await service.verifyAndAssembleRelease(release('app-1'));
      expect(jenkinsService.triggerSuperAppBuild).toHaveBeenCalledWith(
        expect.objectContaining({ codegenMrIid: undefined }),
      );
    });
  });

  describe('handleBuildStageUpdate', () => {
    const dto = {
      appName: 'superapp',
      releaseVersion: 'v1.0.0',
      stageId: 'compile',
      stageName: 'Compile',
      status: 'RUNNING' as const,
      details: 'gradle assembleDebug',
    };
    const setup = (rows: any[]) => {
      mockRuns.setStageOnBuildsInProgress = jest.fn().mockResolvedValue(rows);
    };

    it('sets the stage on every build in progress (one atomic update per build) and emits per app', async () => {
      const stages = { compile: { id: 'compile', status: 'RUNNING' } };
      setup([{ miniAppId: 'app-1', buildStages: stages }]);

      const res = await service.handleBuildStageUpdate(dto);

      const [stageId, stage, failure] =
        mockRuns.setStageOnBuildsInProgress.mock.calls[0];
      expect(stageId).toBe('compile');
      expect(stage).toMatchObject({
        id: 'compile',
        name: 'Compile',
        status: 'RUNNING',
        details: 'gradle assembleDebug',
      });
      expect(stage.updatedAt).toBeDefined();
      expect(failure).toBeNull();
      expect(mockMiniappRepo.save).not.toHaveBeenCalled();
      expect(notificationsService.emitBuildStageUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          miniAppId: 'app-1',
          releaseVersion: 'v1.0.0',
          stages,
        }),
      );
      expect(res).toEqual({ ok: true, updated: 1 });
    });

    it('is graceful when no BUILDING apps exist', async () => {
      setup([]);
      const res = await service.handleBuildStageUpdate(dto);
      expect(res).toEqual({ ok: false, updated: 0 });
      expect(notificationsService.emitBuildStageUpdate).not.toHaveBeenCalled();
    });
  });

  describe('handleBuildCallback', () => {
    let execute: jest.Mock;
    beforeEach(() => {
      execute = jest.fn().mockResolvedValue({});
      const qb: any = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        execute,
      };
      mockMiniappRepo.createQueryBuilder = jest.fn().mockReturnValue(qb);
      mockMiniappRepo.find = jest.fn().mockResolvedValue([
        {
          id: 'app-1',
          name: 'Banking',
          ownerId: 'u1',
          ownerEmail: 'o@x.com',
        },
      ]);
    });

    it('moves the apps of the build to TESTING, notifies platform admins and emits build_completed', async () => {
      const res = await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.0.0',
        status: 'SUCCESS',
        buildType: 'debug',
        apkUrl: 'http://nexus/app-debug.apk',
      });

      // Every app of the build is now under test: the stage goes to its version
      // row (applyLifecycle); the app status is not touched
      expect(mockMiniappRepo.update).not.toHaveBeenCalledWith('app-1', expect.objectContaining({ appStatus: expect.anything() }));
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(notificationsService.notifyAdmins).toHaveBeenCalledWith(
        '🚀 SuperApp Test Build Ready (v1.0.0)',
        expect.any(String),
        'TEST_BUILD_READY',
        undefined,
        expect.objectContaining({ releaseVersion: 'v1.0.0', miniAppSet: 'test' }),
        { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
      );
      expect(notificationsService.emitBuildCompleted).toHaveBeenCalledWith(
        expect.objectContaining({
          miniAppId: 'app-1',
          releaseVersion: 'v1.0.0',
        }),
      );
      expect(res).toEqual({ success: true });
    });

    it('moves a live app revision from PENDING_REVIEW to TESTING only on build success callback', async () => {
      const candidate: any = {
        id: 'app-live-rev',
        name: 'Live Revision App',
        appStatus: AppStatus.LIVE,
        availabilityStatus: MiniAppAvailabilityStatus.PRODUCTION,
        lifecycleStatus: 'ACTIVE',
        versionStage: 'PENDING_REVIEW',
        integrationMethod: 'FLUTTER_PACKAGE',
        versions: [
          { id: 'v-live', status: 'ACTIVE' },
          { id: 'v-rev', status: 'PENDING_REVIEW' },
        ],
        pendingRevision: {
          revisionStatus: 'PENDING_REVIEW',
          validationStatus: 'PASSED',
          integrationMethod: 'FLUTTER_PACKAGE',
        },
        ownerId: 'u1',
        ownerEmail: 'o@x.com',
      };
      mockMiniappRepo.find.mockResolvedValue([candidate]);
      mockRuns.appIdsWithBuildInProgress.mockResolvedValue(['app-live-rev']);

      await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.6.0',
        status: 'SUCCESS',
        buildType: 'debug',
        miniAppSet: 'test',
        repoName: 'apk-test-builds',
        apkUrl: 'http://nexus/apk-test-builds/superapp/v1.6.0/app-debug.apk',
      });

      expect(candidate.pendingRevision.revisionStatus).toBe('TESTING');
    });

    it('leaves a PENDING_REVIEW version unchanged when a test build fails', async () => {
      const candidate: any = {
        id: 'app-pending-fail',
        name: 'Pending Build App',
        appStatus: AppStatus.DRAFT,
        versionStage: 'PENDING_REVIEW',
        lifecycleStatus: 'PENDING_REVIEW',
        integrationMethod: 'NATIVE_SDK',
        versions: [{ id: 'v-pending', status: 'PENDING_REVIEW' }],
        ownerId: 'u1',
        ownerEmail: 'o@x.com',
      };
      mockMiniappRepo.find.mockResolvedValue([candidate]);
      mockRuns.appIdsWithBuildInProgress.mockResolvedValue(['app-pending-fail']);

      await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.6.1',
        status: 'FAILED',
        buildType: 'debug',
        miniAppSet: 'test',
        repoName: 'apk-test-builds',
        errorMessage: 'Gradle failed',
      });

      expect(candidate.versionStage).toBe('PENDING_REVIEW');
      expect(candidate.lifecycleStatus).toBe('PENDING_REVIEW');
      expect(mockRuns.recordBuild).toHaveBeenCalledWith(
        'app-pending-fail',
        expect.objectContaining({ status: 'FAILED', error: 'Gradle failed' }),
      );
    });

    it('keeps ACTIVE apps as ACTIVE (never downgrades to TESTING) on release build callback', async () => {
      const candidate: any = {
        id: 'app-trust',
        appId: 'ma_flutter_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.DRAFT,
        availabilityStatus: MiniAppAvailabilityStatus.TESTING,
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { packageName: 'ma_flutter_trust_regulator' },
        versions: [{ id: 'v1', status: 'ACTIVE' }],
      };
      mockMiniappRepo.find
        .mockResolvedValueOnce([candidate])
        .mockResolvedValueOnce([
          {
            id: 'app-trust',
            name: 'Flutter Artifact',
            appStatus: AppStatus.LIVE,
            liveVersionId: 'v1',
            ownerId: 'u1',
            ownerEmail: 'o@x.com',
          },
        ]);
      mockRuns.appIdsWithBuildInProgress.mockResolvedValue(['app-trust']);
      mockUserRepo.find.mockResolvedValue([
        { id: 'u-super', email: 'admin@platform.com', staffProfile: { role: { name: 'SUPER_ADMIN' } } },
        { id: 'u-plat', email: 'ops@platform.com', staffProfile: { role: { name: 'PLATFORM_ADMIN' } } },
        { id: 'u-org', email: 'org@x.com', staffProfile: { role: { name: 'ORG_ADMIN' }, organizationId: 'org-1' } },
      ]);

      const res = await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.0.0',
        status: 'COMPLETED',
        buildType: 'release',
        miniAppSet: 'release',
        repoName: 'apk-releases',
        apkUrl: 'http://nexus/app-release.apk',
      });

      expect(candidate.appStatus).toBe(AppStatus.LIVE);
      expect(candidate.availabilityStatus).toBe(MiniAppAvailabilityStatus.PRODUCTION);
      expect(candidate.integrationConfig.superAppReleaseVersion).toBe('v1.0.0');
      expect(mockRuns.recordBuild).toHaveBeenCalledWith(
        'app-trust',
        expect.objectContaining({ status: 'COMPLETED', buildType: 'release' }),
      );
      expect(notificationsService.emitBuildCompleted).toHaveBeenCalledWith(
        expect.objectContaining({
          miniAppId: 'app-trust',
          buildType: 'release',
          status: 'COMPLETED',
        }),
      );
      expect(notificationsService.emitBuildCompleted).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: 'TESTING' }),
      );
      expect(notificationsService.notifyAdmins).toHaveBeenCalledWith(
        expect.stringContaining('Release Ready'),
        expect.any(String),
        'TEST_BUILD_READY',
        undefined,
        expect.objectContaining({ miniAppSet: 'release', buildType: 'release' }),
        { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
      );
      expect(mailService.sendTestBuildReadyEmail).not.toHaveBeenCalled();
      // Release builds email platform-level roles only (SUPER_ADMIN / PLATFORM_ADMIN), not app owners or org admins.
      expect((mailService as any).sendReleaseReadyEmail).toHaveBeenCalledWith(
        'admin@platform.com',
        'v1.0.0',
        expect.stringContaining('type=release&version=v1.0.0'),
        expect.arrayContaining(['Flutter Artifact']),
        expect.stringContaining('/releases/internal-builds'),
      );
      expect((mailService as any).sendReleaseReadyEmail).toHaveBeenCalledWith(
        'ops@platform.com',
        'v1.0.0',
        expect.stringContaining('type=release&version=v1.0.0'),
        expect.arrayContaining(['Flutter Artifact']),
        expect.stringContaining('/releases/internal-builds'),
      );
      expect((mailService as any).sendReleaseReadyEmail).not.toHaveBeenCalledWith(
        'o@x.com',
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
      expect((mailService as any).sendReleaseReadyEmail).not.toHaveBeenCalledWith(
        'org@x.com',
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
      expect(
        ((mailService as any).sendReleaseReadyEmail as jest.Mock).mock.calls,
      ).toHaveLength(2);
      expect(fs.existsSync(tempManifestPath)).toBe(true);
      expect(res).toEqual({ success: true });
    });

    it('treats buildType=release with miniAppSet=test and repoName=apk-test-builds as a test build, not a release build', async () => {
      if (fs.existsSync(tempManifestPath)) fs.unlinkSync(tempManifestPath);
      const candidate: any = {
        id: 'app-test-rel-mode',
        appId: 'ma_test_rel_mode',
        name: 'Test App In Release Mode',
        appStatus: AppStatus.BUILDING,
        availabilityStatus: MiniAppAvailabilityStatus.REVIEW,
        versionStage: 'BUILDING',
        lifecycleStatus: 'BUILDING',
        ownerId: 'u1',
        ownerEmail: 'o@x.com',
        integrationConfig: {},
      };
      mockMiniappRepo.find.mockResolvedValue([candidate]);
      mockMiniappRepo.findOne.mockResolvedValue(candidate);
      mockRuns.appIdsWithBuildInProgress.mockResolvedValue(['app-test-rel-mode']);

      const res = await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.5.0',
        status: 'COMPLETED',
        buildType: 'release',
        miniAppSet: 'test',
        repoName: 'apk-test-builds',
        apkUrl: 'http://nexus/apk-test-builds/superapp/v1.5.0/app-release.apk',
      });

      expect(candidate.appStatus).not.toBe(AppStatus.LIVE);
      expect(mockRuns.recordBuild).toHaveBeenCalledWith(
        'app-test-rel-mode',
        expect.objectContaining({ status: 'COMPLETED', buildType: 'debug' }),
      );
      expect(notificationsService.notifyAdmins).toHaveBeenCalledWith(
        expect.stringContaining('Test Build Ready'),
        expect.any(String),
        'TEST_BUILD_READY',
        undefined,
        expect.objectContaining({
          miniAppSet: 'test',
          buildType: 'release',
          apkUrl: expect.stringContaining('type=test'),
        }),
        { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
      );
      expect(fs.existsSync(tempManifestPath)).toBe(false);
      expect(res).toEqual({ success: true });
    });

    it('emails app owner and related org/platform roles (deduplicated) on test build success', async () => {
      const candidate: any = {
        id: 'app-test-roles',
        appId: 'ma_test_roles',
        name: 'Roles Test App',
        organizationId: 'org-1',
        appStatus: AppStatus.DRAFT,
        availabilityStatus: MiniAppAvailabilityStatus.TESTING,
        versionStage: 'BUILDING',
        lifecycleStatus: 'BUILDING',
        ownerId: 'u1',
        ownerEmail: 'o@x.com',
        collaborators: [
          { id: 'c1', userId: 'u-c1', user: { id: 'u-c1', email: 'collab@x.com' } },
          { id: 'c2', userId: 'u1', user: { id: 'u1', email: 'o@x.com' } },
        ],
        integrationConfig: {},
      };
      mockMiniappRepo.find.mockResolvedValueOnce([candidate]);
      mockRuns.appIdsWithBuildInProgress.mockResolvedValue(['app-test-roles']);
      mockUserRepo.find.mockResolvedValue([
        { id: 'u-owner-dup', email: 'o@x.com', staffProfile: { role: { name: 'ORG_ADMIN' }, organizationId: 'org-1' } },
        { id: 'u-org1', email: 'org1-admin@x.com', staffProfile: { role: { name: 'ORG_ADMIN' }, organizationId: 'org-1' } },
        { id: 'u-org2', email: 'org2-admin@x.com', staffProfile: { role: { name: 'ORG_ADMIN' }, organizationId: 'org-2' } },
        { id: 'u-super', email: 'super@platform.com', staffProfile: { role: { name: 'SUPER_ADMIN' } } },
      ]);

      await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.5.9',
        status: 'COMPLETED',
        buildType: 'release',
        miniAppSet: 'test',
        repoName: 'apk-test-builds',
        apkUrl: 'http://nexus/superapp-test-v1.5.9-arm64-v8a.apk',
      });

      const emailedTo = (mailService.sendTestBuildReadyEmail as jest.Mock).mock.calls.map((c: any[]) => c[0]);
      expect(emailedTo).toEqual(['o@x.com', 'collab@x.com', 'org1-admin@x.com', 'super@platform.com']);
    });

    it('transitions BUILDING apps to BUILD_FAILED on a failed build with diagnostics', async () => {
      const res = await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.0.0',
        status: 'FAILED',
        errorMessage: 'APK build error',
      });
      expect(mockMiniappRepo.update).not.toHaveBeenCalledWith('app-1', expect.objectContaining({ appStatus: expect.anything() }));
      expect(mockRuns.recordBuild).toHaveBeenCalledWith(
        'app-1',
        expect.objectContaining({ status: 'FAILED', error: 'APK build error' }),
      );
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(notificationsService.notifyAdmins).toHaveBeenCalledWith(
        expect.stringContaining('SuperApp Build Failed'),
        expect.any(String),
        'BUILD_FAILED',
        undefined,
        expect.objectContaining({
          releaseVersion: 'v1.0.0',
          error: 'APK build error',
        }),
        { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
      );
      expect(notificationsService.emitBuildCompleted).toHaveBeenCalledWith(
        expect.objectContaining({
          miniAppId: 'app-1',
          status: 'FAILED',
          error: 'APK build error',
        }),
      );
      expect(res).toEqual({ success: true });
    });

    it('emails the app support contact and notifies platform admins on build failure', async () => {
      const contactApp = {
        id: 'app-contact',
        name: 'Contact App',
        appId: 'contact_app',
        ownerId: 'u-owner',
        supportEmail: 'support@contact.test',
        alertTelegramChatId: 'team-chat-1, team-chat-2',
        owner: {
          id: 'u-owner',
          email: 'owner@contact.test',
          telegramChatId: 'owner-chat',
        },
        integrationConfig: {},
      };
      mockRuns.appIdsWithBuildInProgress.mockResolvedValue(['app-contact']);
      mockMiniappRepo.find.mockResolvedValueOnce([contactApp]);

      await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.0.0',
        status: 'FAILED',
        buildType: 'debug',
        errorMessage: 'Compile APK failed: main.dart syntax error',
      });

      expect(mailService.sendFailureDiagnosisEmail).toHaveBeenCalledWith(
        'support@contact.test',
        'Contact App',
        'v1.0.0',
        expect.objectContaining({
          stage: 'BUILD',
          title: 'Test build failed',
          technicalDetails: 'Compile APK failed: main.dart syntax error',
        }),
        expect.stringContaining('/miniapps/app-contact'),
      );
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(notificationsService.notifyAdmins).toHaveBeenCalledWith(
        expect.stringContaining('SuperApp Build Failed'),
        expect.any(String),
        'BUILD_FAILED',
        undefined,
        expect.objectContaining({
          failureDiagnosis: expect.objectContaining({
            title: 'Test build failed',
          }),
        }),
        { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
      );
    });

    it('replaces a generic Jenkins failure with the concrete reason from the console log', async () => {
    (jenkinsService.getJobBuildStatus as jest.Mock).mockResolvedValue({
      available: true,
      result: 'FAILURE',
      consoleText:
        '[Pipeline] sh\n+ set -e +x\nERROR: debug build skipped mini app for unexpected reason: {"appId":"ma_flutter_trust_regulator","reason":"package registry URL is not valid"}\nERROR: script returned exit code 1\nFinished: FAILURE',
    });
    await service.handleBuildCallback({
      appName: 'superapp',
      releaseVersion: 'v1.0.0',
      status: 'FAILED',
      buildType: 'debug',
      miniAppSet: 'test',
      repoName: 'apk-test-builds',
      errorMessage: '1. Pre-Flight & Source Checkout: script returned exit code 1',
    });
    expect(mockRuns.recordBuild).toHaveBeenCalledWith(
      'app-1',
      expect.objectContaining({
        status: 'FAILED',
        error: expect.stringContaining('package registry URL is not valid'),
      }),
    );
    expect(mockRuns.recordBuild).toHaveBeenCalledWith(
      'app-1',
      expect.objectContaining({
        error: expect.stringContaining('ma_flutter_trust_regulator'),
      }),
    );
    const recordedError = mockRuns.recordBuild.mock.calls.at(-1)[1].error as string;
    expect(recordedError).not.toContain('script returned exit code');
  });

  it('never downgrades LIVE or ACTIVE apps on release failure callback, stage update failure, or watchdog failure', async () => {
      const liveApp = {
        id: 'app-live',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        liveVersionId: 'ver-1',
        versionStage: 'ACTIVE',
        lifecycleStatus: 'ACTIVE',
        ownerId: 'u1',
        versions: [{ id: 'ver-1', status: 'ACTIVE' }],
      };
      mockMiniappRepo.find.mockResolvedValue([liveApp]);
      mockMiniappRepo.findOne.mockResolvedValue(liveApp);
      mockRuns.setStageOnBuildsInProgress.mockResolvedValue([
        { miniAppId: 'app-live', buildStages: { compile: { status: 'FAILED' } } },
      ]);

      await service.handleBuildCallback({
        appName: 'superapp',
        releaseVersion: 'v1.0.0',
        status: 'FAILED',
        buildType: 'release',
        miniAppSet: 'release',
        errorMessage: 'Gradle failure',
      });
      expect(mailService.sendTestBuildFailedEmail).not.toHaveBeenCalled();
      expect(mockRuns.recordBuild).toHaveBeenCalledWith(
        'app-live',
        expect.objectContaining({ status: 'FAILED', buildType: 'release' }),
      );
      expect(mockMiniappRepo.update).not.toHaveBeenCalled();

      await service.handleBuildStageUpdate({
        appName: 'superapp',
        releaseVersion: 'v1.0.0',
        stageId: 'compile',
        stageName: 'Compile',
        status: 'FAILED',
        buildType: 'release',
        miniAppSet: 'release',
        details: 'Compile failed',
      });
      expect(mockMiniappRepo.update).not.toHaveBeenCalled();

      await (service as any).markReleaseBuildFailed(['app-live'], 'v1.0.0', 'Watchdog timeout');
      expect(mockMiniappRepo.save).not.toHaveBeenCalled();
      expect(mockRuns.recordBuild).toHaveBeenCalledWith(
        'app-live',
        expect.objectContaining({
          status: 'FAILED',
          error: 'Watchdog timeout',
          buildType: 'release',
        }),
      );
    });
  });

  describe('F2 DTO whitelist & Jenkins release job', () => {
    it('preserves miniAppSet, repoName, targetPlatform, miniAppId, details on BuildCallbackDto and buildType/miniAppSet on BuildStageUpdateDto', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      });

      const callback = await pipe.transform(
        {
          appName: 'superapp',
          releaseVersion: 'v1.0.0',
          status: 'COMPLETED',
          buildType: 'release',
          miniAppSet: 'test',
          repoName: 'apk-test-builds',
          targetPlatform: 'android',
          miniAppId: 'ma_flutter_trust_regulator',
          commitSha: 'e'.repeat(40),
          details: 'ok',
        },
        { type: 'body', metatype: BuildCallbackDto },
      );
      expect(callback).toMatchObject({
        buildType: 'release',
        miniAppSet: 'test',
        repoName: 'apk-test-builds',
        targetPlatform: 'android',
        miniAppId: 'ma_flutter_trust_regulator',
        commitSha: 'e'.repeat(40),
        details: 'ok',
      });

      const stage = await pipe.transform(
        {
          appName: 'superapp',
          releaseVersion: 'v1.0.0',
          stageId: 'compile',
          stageName: 'Compile',
          status: 'RUNNING',
          buildType: 'release',
          miniAppSet: 'release',
        },
        { type: 'body', metatype: BuildStageUpdateDto },
      );
      expect(stage).toMatchObject({
        buildType: 'release',
        miniAppSet: 'release',
      });
    });

    it('passes JENKINS_RELEASE_BUILD_JOB (default superapp-release-build) to trackTestBuild in monitorJenkinsReleaseBuild', () => {
      (service as any).monitorJenkinsReleaseBuild(['app-1'], 'v1.0.0', 99);
      expect(jenkinsService.trackTestBuild).toHaveBeenCalledWith(
        expect.objectContaining({
          queueId: 99,
          releaseVersion: 'v1.0.0',
          jobName: 'superapp-release-build',
        }),
      );
    });
  });

  describe('F3 Authoritative Release Verification & Module DI', () => {
    function createAuthoritativeService(opts: {
      dbApps?: any[];
      releasePlan?: { packages: any[]; skipped: any[]; registryDart: string };
      nativeManifest?: { repositories: string[]; dependencies: string[]; iosPods: any[]; skipped: any[] };
      nexusImpl?: jest.Mock;
    }) {
      const repo = {
        find: jest.fn().mockResolvedValue(opts.dbApps ?? []),
        findOne: jest.fn().mockImplementation(async ({ where }: any) =>
          (opts.dbApps ?? []).find((a) => a.id === where?.id) ?? null,
        ),
      };
      const buildMiniApps = {
        plan: jest.fn().mockResolvedValue(
          opts.releasePlan ?? { packages: [], skipped: [], registryDart: '' },
        ),
      } as unknown as BuildMiniAppsService;
      const nativeSdkCodegen = {
        buildManifest: jest.fn().mockResolvedValue(
          opts.nativeManifest ?? { repositories: [], dependencies: [], iosPods: [], skipped: [] },
        ),
      } as unknown as NativeSdkCodegenService;
      const nexus = {
        getPackageInfo:
          opts.nexusImpl ??
          jest.fn().mockResolvedValue({
            exists: true,
            latest: {
              version: '1.0.0',
              pubspec: { name: 'ma_flutter_trust_regulator', version: '1.0.0', dependencies: { flutter: 'sdk' } },
              archive_sha256: 'sha-tr',
            },
            versionDetails: [
              {
                version: '1.0.0',
                pubspec: { name: 'ma_flutter_trust_regulator', version: '1.0.0', dependencies: { flutter: 'sdk' } },
                archive_sha256: 'sha-tr',
              },
            ],
          }),
      };
      const svc = new ReleaseAssemblyVerificationService(
        nexus as any,
        jenkinsService as any,
        notificationsService as any,
        mailService as any,
        configService as any,
        { syncAllApprovedMiniApps: jest.fn().mockResolvedValue({ success: true }) } as any,
        repo as any,
        mockUserRepo as any,
        undefined,
        mockRuns,
        undefined,
        buildMiniApps,
        nativeSdkCodegen,
      );
      return { svc, nexus, buildMiniApps, nativeSdkCodegen };
    }

    it('fails fast when active ma_flutter_trust_regulator is omitted from dto.miniApps or skipped by planner', async () => {
      const trustApp = {
        id: 'app-tr',
        appId: 'ma_flutter_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        liveVersionId: 'v-tr',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'ma_flutter_trust_regulator' },
        versions: [{ id: 'v-tr', status: 'ACTIVE' }],
      };
      const { svc: omittedSvc } = createAuthoritativeService({
        dbApps: [trustApp],
        releasePlan: {
          packages: [
            {
              appId: 'ma_flutter_trust_regulator',
              name: 'Flutter Artifact',
              status: 'ACTIVE',
              packageName: 'ma_flutter_trust_regulator',
              dependency: { hosted: { name: 'ma_flutter_trust_regulator', url: 'https://pub' }, version: '1.0.0' },
            },
          ],
          skipped: [],
          registryDart: '',
        },
      });

      const omittedRes = await omittedSvc.verifyAndAssembleRelease({
        releaseVersion: '1.0.0',
        miniApps: [],
      });
      expect(omittedRes.passed).toBe(false);
      expect(omittedRes.conflicts.some((c) => c.includes('ma_flutter_trust_regulator'))).toBe(true);

      const { svc: skippedSvc } = createAuthoritativeService({
        dbApps: [trustApp],
        releasePlan: {
          packages: [],
          skipped: [{ appId: 'ma_flutter_trust_regulator', reason: 'version invalid' }],
          registryDart: '',
        },
      });
      const skippedRes = await skippedSvc.verifyAndAssembleRelease({
        releaseVersion: '1.0.0',
        miniApps: [{ id: 'app-tr', name: 'Flutter Artifact', packageName: 'ma_flutter_trust_regulator', version: '1.0.0' }],
      });
      expect(skippedRes.passed).toBe(false);
      expect(skippedRes.conflicts.some((c) => c.includes('skipped Flutter miniapp'))).toBe(true);
    });

    it('does not treat a DRAFT app with a stale liveVersionId pointing to a PREVIOUS row as active', async () => {
      const staleApp = {
        id: 'app-hr',
        appId: 'fsa_hr_miniapp',
        name: 'Flutter Artifact',
        appStatus: AppStatus.DRAFT,
        liveVersionId: 'v-previous',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'fsa_hr_miniapp' },
        versions: [
          { id: 'v-working', status: 'READY_TO_PUBLISH' },
          { id: 'v-previous', status: 'PREVIOUS' },
        ],
      };
      const { svc } = createAuthoritativeService({
        dbApps: [staleApp],
        releasePlan: { packages: [], skipped: [], registryDart: '' },
      });

      const res = await svc.verifyAndAssembleRelease({
        releaseVersion: '1.0.0',
        miniApps: [],
      });
      expect(res.passed).toBe(true);
      expect(res.conflicts).toEqual([]);
    });

    it('fails when ARTIFACT version is missing in Nexus (e.g. stale 0.0.2) or Nexus throws, and never queries Nexus for GIT or NATIVE_SDK', async () => {
      const trApp = {
        id: 'app-tr',
        appId: 'ma_flutter_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        liveVersionId: 'v-tr',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'ma_flutter_trust_regulator' },
        versions: [{ id: 'v-tr', status: 'ACTIVE' }],
      };
      const gitApp = {
        id: 'app-git',
        appId: 'sc_public_miniapp',
        name: 'Public Git',
        appStatus: AppStatus.LIVE,
        liveVersionId: 'v-git',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'GIT', repoUrl: 'https://github.com/P/sc-public-miniapp.git', gitTag: 'v1.0.0' },
        versions: [{ id: 'v-git', status: 'ACTIVE' }],
      };
      const nativeApp = {
        id: 'app-native',
        appId: 'ma_spa',
        name: 'Spa SDK',
        appStatus: AppStatus.LIVE,
        liveVersionId: 'v-nat',
        integrationMethod: 'NATIVE_SDK',
        integrationConfig: {
          androidMavenGroupId: 'com.fintech.vendor',
          androidMavenArtifactId: 'spa-booking-sdk',
          androidMavenVersion: '1.0.0',
        },
        versions: [{ id: 'v-nat', status: 'ACTIVE' }],
      };

      const releasePlan = {
        packages: [
          {
            appId: 'ma_flutter_trust_regulator',
            name: 'Flutter Artifact',
            status: 'ACTIVE',
            packageName: 'ma_flutter_trust_regulator',
            dependency: { hosted: { name: 'ma_flutter_trust_regulator', url: 'https://pub' }, version: '1.0.0' },
          },
          {
            appId: 'sc_public_miniapp',
            name: 'Public Git',
            status: 'ACTIVE',
            packageName: 'sc_public_miniapp',
            dependency: { git: { url: 'https://github.com/P/sc-public-miniapp.git', ref: 'v1.0.0' } },
          },
        ],
        skipped: [],
        registryDart: '',
      };
      const nativeManifest = {
        repositories: ['https://nexus/maven-sdk-hosted/'],
        dependencies: ['com.fintech.vendor:spa-booking-sdk:1.0.0'],
        iosPods: [],
        skipped: [],
      };

      const { svc: okSvc, nexus } = createAuthoritativeService({
        dbApps: [trApp, gitApp, nativeApp],
        releasePlan,
        nativeManifest,
      });

      const okRes = await okSvc.verifyAndAssembleRelease({
        releaseVersion: '1.0.0',
        miniApps: [
          { id: 'app-tr', name: 'Flutter Artifact', packageName: 'ma_flutter_trust_regulator', version: 'v1.0.0' },
          { id: 'app-git', name: 'Public Git', packageName: 'sc_public_miniapp', version: 'v1.0.0' },
          { id: 'app-native', name: 'Spa SDK', packageName: 'ma_spa', version: '1.0.0' },
        ],
      });
      expect(okRes.passed).toBe(true);
      expect(nexus.getPackageInfo).toHaveBeenCalledTimes(1);
      expect(nexus.getPackageInfo).toHaveBeenCalledWith('ma_flutter_trust_regulator');

      const staleRes = await okSvc.verifyAndAssembleRelease({
        releaseVersion: '1.0.0',
        miniApps: [
          { id: 'app-tr', name: 'Flutter Artifact', packageName: 'ma_flutter_trust_regulator', version: '0.0.2' },
          { id: 'app-git', name: 'Public Git', packageName: 'sc_public_miniapp', version: 'v1.0.0' },
          { id: 'app-native', name: 'Spa SDK', packageName: 'ma_spa', version: '1.0.0' },
        ],
      });
      expect(staleRes.passed).toBe(false);
      expect(staleRes.conflicts.some((c) => c.includes("Version '0.0.2'"))).toBe(true);

      const { svc: downSvc } = createAuthoritativeService({
        dbApps: [trApp],
        releasePlan: { packages: [releasePlan.packages[0]], skipped: [], registryDart: '' },
        nexusImpl: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      });
      const downRes = await downSvc.verifyAndAssembleRelease({
        releaseVersion: '1.0.0',
        miniApps: [{ id: 'app-tr', name: 'Flutter Artifact', packageName: 'ma_flutter_trust_regulator', version: '1.0.0' }],
      });
      expect(downRes.passed).toBe(false);
      expect(downRes.conflicts.some((c) => c.includes('ECONNREFUSED'))).toBe(true);
    });

    it('wires forwardRef between IntegrationsModule and NativeSdkCodegenModule and exports BuildMiniAppsService', () => {
      const nativeExports: any[] = Reflect.getMetadata(MODULE_METADATA.EXPORTS, NativeSdkCodegenModule) || [];
      const nativeImports: any[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, NativeSdkCodegenModule) || [];
      const intImports: any[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, IntegrationsModule) || [];

      expect(nativeExports).toContain(BuildMiniAppsService);
      expect(nativeImports.some((m) => m?.forwardRef?.() === IntegrationsModule)).toBe(true);
      expect(intImports.some((m) => m?.forwardRef?.() === NativeSdkCodegenModule)).toBe(true);
    });
  });
  describe('official release versions (SuperAppService)', () => {
    const app = { id: 'app-1', name: 'Banking MiniApp', packageName: 'ma_flutter_banking', version: '1.0.0' };
    let superApp: any;
    beforeEach(() => {
      superApp = {
        releaseVersionProblem: jest.fn().mockResolvedValue(null),
        reserveReleaseVersion: jest.fn().mockResolvedValue(undefined),
        markOfficialRelease: jest.fn().mockResolvedValue(undefined),
      };
      (service as any).superAppService = superApp;
    });

    it('refuses a version that is already released or used, before any build', async () => {
      superApp.releaseVersionProblem.mockResolvedValue('v1.5.3 is already an official release. Use v1.5.4.');
      await expect(
        service.verifyAndAssembleRelease({ releaseVersion: 'v1.5.3', miniApps: [app] }),
      ).rejects.toThrow(/already an official release/);
      expect(jenkinsService.triggerSuperAppBuild).not.toHaveBeenCalled();
      expect(superApp.reserveReleaseVersion).not.toHaveBeenCalled();
    });

    it('holds the version before Jenkins starts the release build', async () => {
      await service.verifyAndAssembleRelease({ releaseVersion: '1.0.0', miniApps: [app] });
      expect(superApp.reserveReleaseVersion).toHaveBeenCalledWith('1.0.0');
      expect(superApp.reserveReleaseVersion.mock.invocationCallOrder[0]).toBeLessThan(
        (jenkinsService.triggerSuperAppBuild as jest.Mock).mock.invocationCallOrder[0],
      );
    });

    it('records the release when the release build succeeds, not for a test build', async () => {
      await service.handleBuildCallback({
        appName: 'superapp', releaseVersion: 'v1.5.4', status: 'COMPLETED',
        buildType: 'release', miniAppSet: 'release', repoName: 'apk-releases',
        commitSha: 'c'.repeat(40),
      } as any);
      expect(superApp.markOfficialRelease).toHaveBeenCalledWith(
        'v1.5.4',
        expect.any(Date),
        'c'.repeat(40),
      );

      superApp.markOfficialRelease.mockClear();
      await service.handleBuildCallback({
        appName: 'superapp', releaseVersion: 'v1.5.5', status: 'COMPLETED',
        buildType: 'debug', miniAppSet: 'test', repoName: 'apk-test-builds',
      } as any);
      expect(superApp.markOfficialRelease).not.toHaveBeenCalled();

      await service.handleBuildCallback({
        appName: 'superapp', releaseVersion: 'v1.5.6', status: 'FAILED',
        buildType: 'release', miniAppSet: 'release', repoName: 'apk-releases',
      } as any);
      expect(superApp.markOfficialRelease).not.toHaveBeenCalled();
    });
  });
});
