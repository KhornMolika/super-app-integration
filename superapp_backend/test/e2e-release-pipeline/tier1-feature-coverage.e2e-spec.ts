import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { AppStatus } from '../../src/miniapps/entities/miniapp.entity';
import { encryptCredential } from '../../src/common/utils/credential-cipher.util';
import {
  ADMIN_JWT,
  binaryParser,
  createE2EHarness,
  DEVELOPER_JWT,
  E2EHarness,
  TEST_CALLBACK_TOKEN,
} from './helpers/e2e-harness';
import { startFakeNexusServer, FakeNexusServer } from './helpers/fake-nexus-server';
import {
  copyMinimalSuperAppToTemp,
  createTempDir,
  readJenkinsfile,
  removeDirSafe,
  REPO_ROOT,
  runDartSyncMiniapps,
  TRUST_REGULATOR_ROOT,
} from './helpers/temp-workspace';

const SAMPLE_SSH_KEY =
  '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmU=\n-----END OPENSSH PRIVATE KEY-----';

describe('Tier 1 — Core Feature Coverage (E1–E5)', () => {
  let harness: E2EHarness;
  let fakeNexus: FakeNexusServer;
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(async () => {
    savedEnv.NEXUS_INTERNAL_URL = process.env.NEXUS_INTERNAL_URL;
    savedEnv.NEXUS_BASE_URL = process.env.NEXUS_BASE_URL;
    savedEnv.NEXUS_ADMIN_USER = process.env.NEXUS_ADMIN_USER;
    savedEnv.NEXUS_ADMIN_PASSWORD = process.env.NEXUS_ADMIN_PASSWORD;

    fakeNexus = await startFakeNexusServer();
    process.env.NEXUS_INTERNAL_URL = fakeNexus.baseUrl;
    process.env.NEXUS_BASE_URL = fakeNexus.baseUrl;
    process.env.NEXUS_ADMIN_USER = 'admin';
    process.env.NEXUS_ADMIN_PASSWORD = 'nexus-test-password';

    harness = await createE2EHarness({
      NEXUS_INTERNAL_URL: fakeNexus.baseUrl,
      NEXUS_BASE_URL: fakeNexus.baseUrl,
    });
  });

  afterEach(async () => {
    await harness?.close();
    await fakeNexus?.close();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  // =========================================================================
  // E1: Lifecycle & Activation Inclusion (6 tests)
  // =========================================================================
  describe('E1: Lifecycle & Activation Inclusion', () => {
    it('T1-E1-01: MiniappLifecycleHelper.activate() sets compiled FLUTTER_PACKAGE to appStatus=DRAFT, versionStage=ACTIVE, lifecycleStatus=ACTIVE', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.DRAFT,
        versionStage: 'TEST_PASSED',
        currentReleaseVersion: '1.0.0',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedPackage: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
        validationStatus: 'PASSED',
      });

      const activated = await harness.lifecycleHelper.activate(
        app,
        'admin-user-1',
        async () => undefined,
      );

      expect(activated.appStatus).toBe(AppStatus.DRAFT);
      expect(activated.versionStage).toBe('ACTIVE');
      expect(activated.lifecycleStatus).toBe('ACTIVE');

      const reloaded = await harness.miniappRepo.findOne({ where: { id: app.id } });
      expect(reloaded?.appStatus).toBe(AppStatus.DRAFT);
      expect(reloaded?.versionStage).toBe('ACTIVE');
      expect(reloaded?.lifecycleStatus).toBe('ACTIVE');
    });

    it('T1-E1-02: Activated DRAFT+ACTIVE ma_flutter_trust_regulator is included in GET /api/release-assembly/build-miniapps?buildType=release', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.DRAFT,
        versionStage: 'TEST_PASSED',
        currentReleaseVersion: '1.0.0',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedPackage: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
        validationStatus: 'PASSED',
      });
      await harness.lifecycleHelper.activate(app, 'admin-user-1', async () => undefined);

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.skipped).toEqual([]);
      expect(res.body.packages).toHaveLength(1);
      expect(res.body.packages[0]).toMatchObject({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        status: 'ACTIVE',
        packageName: 'ma_flutter_trust_regulator',
        dependency: {
          hosted: {
            name: 'ma_flutter_trust_regulator',
            url: 'https://app.fintechcenterfsa.com/pub',
          },
          version: '1.0.0',
        },
      });
    });

    it('T1-E1-03: Activated DRAFT+ACTIVE FLUTTER_PACKAGE is also included in GET /api/release-assembly/build-miniapps?buildType=debug', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.DRAFT,
        versionStage: 'TEST_PASSED',
        currentReleaseVersion: '1.0.0',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedPackage: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
      });
      await harness.lifecycleHelper.activate(app, 'admin-user-1', async () => undefined);

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.packages.map((p: any) => p.packageName)).toContain(
        'ma_flutter_trust_regulator',
      );
    });

    it('T1-E1-04: LIVE v1.0.0 ma_flutter_trust_regulator is included in both release and debug plans with TrustRegulatorAppEntry in registryDart', async () => {
      await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedPackage: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
      });

      for (const buildType of ['release', 'debug']) {
        const res = await request(harness.httpServer)
          .get(`/api/release-assembly/build-miniapps?buildType=${buildType}`)
          .set('x-callback-token', TEST_CALLBACK_TOKEN)
          .expect(200);

        expect(res.body.packages).toHaveLength(1);
        expect(res.body.packages[0].packageName).toBe('ma_flutter_trust_regulator');
        expect(res.body.registryDart).toContain(
          "import 'package:ma_flutter_trust_regulator/ma_flutter_trust_regulator.dart' as ma_flutter_trust_regulator;",
        );
        expect(res.body.registryDart).toContain('ma_flutter_trust_regulator.TrustRegulatorAppEntry(');
      }
    });

    it('T1-E1-05: Activated DRAFT+ACTIVE and LIVE NATIVE_SDK apps appear in GET /api/release-assembly/native-sdk-manifest for release and debug', async () => {
      const draftSdk = await harness.seedMiniApp({
        appId: 'sdk_identity',
        name: 'Identity Native SDK',
        appStatus: AppStatus.DRAFT,
        versionStage: 'TEST_PASSED',
        integrationMethod: 'NATIVE_SDK',
        integrationConfig: {
          androidPackageName: 'com.fsa.identity',
          androidObjectName: 'IdentitySdk',
          androidMavenGroupId: 'com.fsa.sdk',
          androidMavenArtifactId: 'identity-android',
          androidMavenVersion: '2.1.0',
          androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/identity-android/2.1.0/identity-android-2.1.0.aar`,
          iosModuleName: 'IdentitySDK',
          iosTypeName: 'IdentityPlugin',
          iosVersion: '2.1.0',
          iosNexusZipUrl: `${fakeNexus.baseUrl}/repository/raw-sdk-artifacts/IdentitySDK/2.1.0/IdentitySDK.xcframework.zip`,
        },
      });
      await harness.lifecycleHelper.activate(draftSdk, 'admin-user-1', async () => undefined);

      await harness.seedMiniApp({
        appId: 'sdk_biometric',
        name: 'Biometric Native SDK',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'NATIVE_SDK',
        integrationConfig: {
          androidPackageName: 'com.fsa.biometric',
          androidObjectName: 'BiometricSdk',
          androidMavenGroupId: 'com.fsa.sdk',
          androidMavenArtifactId: 'biometric-android',
          androidMavenVersion: '1.4.0',
          androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/biometric-android/1.4.0/biometric-android-1.4.0.aar`,
        },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/native-sdk-manifest?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.skipped).toEqual([]);
      expect(res.body.dependencies).toEqual(
        expect.arrayContaining([
          'com.fsa.sdk:identity-android:2.1.0',
          'com.fsa.sdk:biometric-android:1.4.0',
        ]),
      );
      expect(res.body.iosPods).toEqual([
        {
          name: 'IdentitySDK',
          podspecUrl: `${fakeNexus.baseUrl}/repository/cocoapods-specs/Specs/IdentitySDK/2.1.0/IdentitySDK.podspec`,
        },
      ]);
    });

    it('T1-E1-06: Private Git FLUTTER_PACKAGE in ACTIVE stage returns decrypted SSH credential in build-git-credentials?buildType=release', async () => {
      await harness.seedMiniApp({
        appId: 'app_private_git',
        name: 'Private Git App',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'GIT',
          gitUrl: 'https://github.com/acme/private_wallet.git',
          gitTag: 'v1.0.0',
          isPrivateRepo: true,
          deployKey: encryptCredential(SAMPLE_SSH_KEY),
        },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-git-credentials?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.skipped).toEqual([]);
      expect(res.body.credentials).toHaveLength(1);
      expect(res.body.credentials[0]).toMatchObject({
        appId: 'app_private_git',
        repoUrl: 'https://github.com/acme/private_wallet.git',
        host: 'ssh.github.com\n  Port 443',
        path: 'acme/private_wallet.git',
        type: 'ssh',
      });
      expect(res.body.credentials[0].privateKey).toContain('BEGIN OPENSSH PRIVATE KEY');
    });
  });

  // =========================================================================
  // E2: Release Verification & Callbacks (5 tests)
  // =========================================================================
  describe('E2: Release Verification & Callbacks', () => {
    it('T1-E2-01: POST /api/release-assembly/verify happy path passes, writes isolated super_app_release.json, and triggers Jenkins release build', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        ownerEmail: 'regulator@example.com',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedPackage: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
      });

      harness.nexusPackages.set('ma_flutter_trust_regulator', {
        exists: true,
        versions: [
          {
            version: '1.0.0',
            pubspec: {
              name: 'ma_flutter_trust_regulator',
              version: '1.0.0',
              dependencies: { nfc_manager: '^3.3.0' },
            },
          },
        ],
      });

      const res = await request(harness.httpServer)
        .post('/api/release-assembly/verify')
        .set('Authorization', `Bearer ${ADMIN_JWT}`)
        .send({
          releaseVersion: 'v1.0.0',
          miniApps: [
            {
              id: app.id,
              name: 'Flutter Artifact',
              packageName: 'ma_flutter_trust_regulator',
              version: '1.0.0',
              declaredPermissions: [{ type: 'NFC' }],
            },
          ],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.passed).toBe(true);
      expect(res.body.data.status).toBe('PASSED');
      expect(res.body.data.buildTriggered).toBe(true);
      expect(res.body.data.apkUrl).toContain('/api/download-apk?type=release&version=v1.0.0');
      expect(harness.jenkinsState.triggeredBuilds).toHaveLength(1);
      expect(harness.jenkinsState.triggeredBuilds[0]).toMatchObject({
        appName: 'superapp',
        releaseVersion: 'v1.0.0',
        buildType: 'release',
        miniAppSet: 'release',
      });

      const manifest = harness.readReleaseManifest();
      expect(manifest).not.toBeNull();
      expect(manifest.superAppVersion).toBe('v1.0.0');
      expect(manifest.bundledMiniApps.map((m: any) => m.packageName)).toContain(
        'ma_flutter_trust_regulator',
      );
    });

    it('T1-E2-02: POST /api/release-assembly/build-callback (release COMPLETED) promotes DRAFT+ACTIVE to LIVE and marks buildingApps COMPLETED', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.DRAFT,
        versionStage: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        buildStatus: 'BUILDING',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedPackage: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
      });

      const res = await request(harness.httpServer)
        .post('/api/release-assembly/build-callback')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .send({
          appName: 'superapp',
          releaseVersion: 'v1.0.0',
          status: 'COMPLETED',
          buildType: 'release',
          miniAppSet: 'release',
          repoName: 'apk-releases',
          filename: 'superapp-release-v1.0.0.apk',
        })
        .expect(200);

      expect(res.body.data.success).toBe(true);

      const updated = await harness.miniappRepo.findOne({ where: { id: app.id } });
      await harness.runsService.attach(updated);
      expect(updated?.appStatus).toBe(AppStatus.LIVE);
      expect(updated?.availabilityStatus).toBe('PRODUCTION');
      expect(updated?.versionStage).toBe('ACTIVE');
      expect(updated?.lifecycleStatus).toBe('ACTIVE');
      expect(updated?.buildStatus).toBe('COMPLETED');
    });

    it('T1-E2-03: POST /api/release-assembly/build-callback (release COMPLETED) preserves LIVE/ACTIVE, emits status=ACTIVE, and does not send TEST_BUILD_READY', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        buildStatus: 'BUILDING',
        ownerEmail: 'owner@example.com',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
        },
      });

      await request(harness.httpServer)
        .post('/api/release-assembly/build-callback')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .send({
          appName: 'superapp',
          releaseVersion: 'v1.0.0',
          status: 'COMPLETED',
          buildType: 'release',
          miniAppSet: 'release',
          repoName: 'apk-releases',
        })
        .expect(200);

      const updated = await harness.miniappRepo.findOne({ where: { id: app.id } });
      expect(updated?.lifecycleStatus).toBe('ACTIVE');
      expect(harness.notificationsState.emittedBuildCompleted).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            miniAppId: app.id,
            buildType: 'release',
            status: 'COMPLETED',
          }),
        ]),
      );
      expect(
        harness.notificationsState.emittedBuildCompleted.some((e) => e.status === 'TESTING'),
      ).toBe(false);
      expect(harness.mailMock.sendTestBuildReadyEmail).not.toHaveBeenCalled();
      expect(harness.notificationsState.createdNotifications).toHaveLength(0);
    });

    it('T1-E2-04: POST /api/release-assembly/build-callback (debug COMPLETED) transitions APPROVED+BUILDING app to TESTING and emits TEST_BUILD_READY', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_candidate',
        name: 'Candidate App',
        appStatus: AppStatus.DRAFT,
        versionStage: 'APPROVED',
        currentReleaseVersion: '1.0.0',
        buildStatus: 'BUILDING',
        activeTestVersion: 'v0.2.0',
        ownerEmail: 'dev@example.com',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'candidate_app' },
      });

      await request(harness.httpServer)
        .post('/api/release-assembly/build-callback')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .send({
          appName: 'superapp',
          releaseVersion: 'v0.2.0',
          status: 'COMPLETED',
          buildType: 'debug',
          miniAppSet: 'test',
          repoName: 'apk-test-builds',
        })
        .expect(200);

      const updated = await harness.miniappRepo.findOne({ where: { id: app.id } });
      await harness.runsService.attach(updated);
      expect(updated?.versionStage).toBe('TESTING');
      expect(updated?.buildStatus).toBe('COMPLETED');
      expect(harness.notificationsState.emittedBuildCompleted).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ miniAppId: app.id, status: 'TESTING' }),
        ]),
      );
      expect(harness.mailMock.sendTestBuildReadyEmail).toHaveBeenCalledTimes(1);
    });

    it('T1-E2-05: POST /api/release-assembly/build-stage-update updates in-progress buildStages and emits websocket stage update', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        buildStatus: 'BUILDING',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'ma_flutter_trust_regulator' },
      });

      const res = await request(harness.httpServer)
        .post('/api/release-assembly/build-stage-update')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .send({
          appName: 'superapp',
          releaseVersion: 'v1.0.0',
          stageId: 'compile',
          stageName: '2. Compile APK',
          status: 'RUNNING',
          details: 'Building arm64 release APK',
        })
        .expect(200);

      expect(res.body.data).toEqual({ ok: true, updated: 1 });
      expect(harness.notificationsState.emittedBuildStageUpdate).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            miniAppId: app.id,
            stage: expect.objectContaining({ id: 'compile', status: 'RUNNING' }),
          }),
        ]),
      );
    });
  });

  // =========================================================================
  // E3: Dependency, Name & Entrypoint Resolution (5 tests)
  // =========================================================================
  describe('E3: Dependency, Name & Entrypoint Resolution', () => {
    it('T1-E3-01: Version normalization strips leading v without emitting ^v in build-miniapps', async () => {
      await harness.seedMiniApp({
        appId: 'app_form_ver',
        name: 'Form Version App',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'form_version_app',
          versionConstraint: 'v1.0.0',
        },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.packages).toHaveLength(1);
      expect(res.body.packages[0].dependency.version).toBe('^1.0.0');
      expect(res.body.packages[0].dependency.version).not.toContain('^v');
    });

    it('T1-E3-02: canonicalPackageNameOf prioritizes nexusPublishedPackage/packageName/appId over display name', async () => {
      await harness.seedMiniApp({
        appId: 'ma_flutter_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          nexusPublishedPackage: 'ma-flutter-trust-regulator',
          nexusPublishedVersion: '1.0.0',
        },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.packages[0].packageName).toBe('ma_flutter_trust_regulator');
    });

    it('T1-E3-03: registryDart renders AUTO-GENERATED header, TrustRegulatorAppEntry, and all 6 alias candidates', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      const dart = res.body.registryDart as string;
      expect(dart.startsWith('// AUTO-GENERATED')).toBe(true);
      expect(dart).toContain('ma_flutter_trust_regulator.TrustRegulatorAppEntry(');
      expect(dart).toContain("'ma_flutter_trust_regulator'");
      expect(dart).toContain("'app_trust_regulator'");
      expect(dart).toContain("'flutter_artifact'");
      expect(dart).toContain("'Flutter Artifact'");
      expect(dart).toContain(`'miniapp_flutter_artifact_${app.id.substring(0, 6)}'`);
      expect(dart).toContain(`'${app.id}'`);
    });

    it('T1-E3-04: Custom entryPoint renders buildPackageWidget(<prefix>.<EntryPoint>.new, ...) for non-fixed Flutter packages', async () => {
      await harness.seedMiniApp({
        appId: 'corp_wallet',
        name: 'Corporate Wallet',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'corp_wallet',
          nexusPublishedVersion: '1.2.0',
          entryPoint: 'WalletRootEntry',
        },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.registryDart).toContain(
        'buildPackageWidget(corp_wallet.WalletRootEntry.new',
      );
    });

    it('T1-E3-05: pendingRevision in TESTING stage overrides config in debug builds across build-miniapps, git-credentials, and native-sdk-manifest while leaving release untouched', async () => {
      await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
        pendingRevision: {
          revisionStatus: 'TESTING',
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: {
            sourceType: 'GIT',
            gitUrl: 'https://gitlab.com/acme/trust_regulator_next.git',
            gitBranch: 'feat/v1.1.0',
            packageName: 'ma_flutter_trust_regulator',
            isPrivateRepo: true,
            gitAccessToken: encryptCredential('glpat-rev-secret-123'),
          },
        },
        revisionStage: 'TESTING',
        revisionVersion: '1.1.0',
      });

      await harness.seedMiniApp({
        appId: 'sdk_payments',
        name: 'Payments SDK',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        integrationMethod: 'NATIVE_SDK',
        integrationConfig: {
          androidPackageName: 'com.fsa.pay',
          androidObjectName: 'PaySdk',
          androidMavenGroupId: 'com.fsa.sdk',
          androidMavenArtifactId: 'pay-android',
          androidMavenVersion: '1.0.0',
          androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/pay-android/1.0.0/pay-android-1.0.0.aar`,
        },
        pendingRevision: {
          revisionStatus: 'TESTING',
          integrationMethod: 'NATIVE_SDK',
          integrationConfig: {
            androidPackageName: 'com.fsa.pay',
            androidObjectName: 'PaySdk',
            androidMavenGroupId: 'com.fsa.sdk',
            androidMavenArtifactId: 'pay-android',
            androidMavenVersion: '1.1.0',
            androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/pay-android/1.1.0/pay-android-1.1.0.aar`,
          },
        },
        revisionStage: 'TESTING',
        revisionVersion: '1.1.0',
      });

      const relApps = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);
      expect(relApps.body.packages[0].dependency.version).toBe('1.0.0');

      const dbgApps = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);
      expect(dbgApps.body.packages[0].dependency).toEqual({
        git: {
          url: 'https://gitlab.com/acme/trust_regulator_next.git',
          ref: 'feat/v1.1.0',
        },
      });

      const relCreds = await request(harness.httpServer)
        .get('/api/release-assembly/build-git-credentials?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);
      expect(relCreds.body.credentials).toHaveLength(0);

      const dbgCreds = await request(harness.httpServer)
        .get('/api/release-assembly/build-git-credentials?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);
      expect(dbgCreds.body.credentials).toHaveLength(1);
      expect(dbgCreds.body.credentials[0].token).toBe('glpat-rev-secret-123');

      const relSdk = await request(harness.httpServer)
        .get('/api/release-assembly/native-sdk-manifest?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);
      expect(relSdk.body.dependencies).toEqual(['com.fsa.sdk:pay-android:1.0.0']);

      const dbgSdk = await request(harness.httpServer)
        .get('/api/release-assembly/native-sdk-manifest?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);
      expect(dbgSdk.body.dependencies).toEqual(['com.fsa.sdk:pay-android:1.1.0']);
    });
  });

  // =========================================================================
  // E4: APK Serving, Pub Proxy & Jenkins Contracts (5 tests)
  // =========================================================================
  describe('E4: APK Serving, Pub Proxy & Jenkins Contracts', () => {
    it('T1-E4-01: GET /api/download-apk?type=release&version=v1.0.0 streams APK from apk-releases with attachment headers', async () => {
      const apkBytes = Buffer.from('PK-RELEASE-APK-BINARY-V1');
      fakeNexus.setRoutes((reqUrl) => {
        if (reqUrl === '/repository/apk-releases/superapp/v1.0.0/superapp-release-v1.0.0.apk') {
          return {
            status: 200,
            headers: {
              'Content-Type': 'application/vnd.android.package-archive',
              'Content-Length': String(apkBytes.length),
            },
            body: apkBytes,
          };
        }
        return { status: 404, body: 'Not Found' };
      });

      const res = await request(harness.httpServer)
        .get('/api/download-apk?type=release&version=v1.0.0&appName=superapp')
        .buffer(true)
        .parse(binaryParser)
        .expect(200);

      expect(res.headers['content-type']).toContain('application/vnd.android.package-archive');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="superapp-release-v1.0.0.apk"',
      );
      expect(Buffer.from(res.body).equals(apkBytes)).toBe(true);
    });

    it('T1-E4-02: GET /api/download-apk?type=test&version=v1.0.0 streams APK from apk-test-builds with standardized test filename', async () => {
      const apkBytes = Buffer.from('PK-TEST-APK-BINARY-V1');
      fakeNexus.setRoutes((reqUrl) => {
        if (
          reqUrl ===
          '/repository/apk-test-builds/superapp/v1.0.0/superapp-test-v1.0.0-arm64-v8a.apk'
        ) {
          return {
            status: 200,
            headers: { 'Content-Type': 'application/vnd.android.package-archive' },
            body: apkBytes,
          };
        }
        return { status: 404, body: 'Not Found' };
      });

      const res = await request(harness.httpServer)
        .get('/api/download-apk?type=test&version=v1.0.0')
        .buffer(true)
        .parse(binaryParser)
        .expect(200);

      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="superapp-test-v1.0.0-arm64-v8a.apk"',
      );
      expect(Buffer.from(res.body).equals(apkBytes)).toBe(true);
    });

    it('T1-E4-03: PubRegistryProxyController grants all-package access to build/admin tokens and restricts developer token to SDK only', async () => {
      fakeNexus.setRoutes((reqUrl) => {
        if (reqUrl === '/repository/pub-hosted/api/packages/ma_flutter_trust_regulator') {
          return {
            status: 200,
            headers: { 'Content-Type': 'application/vnd.pub.v2+json' },
            body: JSON.stringify({
              name: 'ma_flutter_trust_regulator',
              latest: {
                version: '1.0.0',
                archive_url:
                  'http://nexus.local/repository/pub-hosted/ma_flutter_trust_regulator/1.0.0/ma_flutter_trust_regulator-1.0.0.tar.gz',
              },
              versions: [
                {
                  version: '1.0.0',
                  archive_url:
                    'http://nexus.local/repository/pub-hosted/ma_flutter_trust_regulator/1.0.0/ma_flutter_trust_regulator-1.0.0.tar.gz',
                },
              ],
            }),
          };
        }
        if (
          reqUrl ===
          '/repository/pub-hosted/ma_flutter_trust_regulator/1.0.0/ma_flutter_trust_regulator-1.0.0.tar.gz'
        ) {
          return { status: 200, body: Buffer.from('FAKE-TARBALL') };
        }
        return { status: 404, body: 'Not Found' };
      });

      // Developer token -> 403 for miniapp, 200 for SDK
      await request(harness.httpServer)
        .get('/pub/api/packages/ma_flutter_trust_regulator')
        .set('Authorization', `Bearer ${DEVELOPER_JWT}`)
        .expect(403);

      await request(harness.httpServer)
        .get('/pub/api/packages/fsa_superapp_flutter_sdk')
        .set('Authorization', `Bearer ${DEVELOPER_JWT}`)
        .expect(200);

      // Build token -> 200 with rewritten /pub archive_url
      const metaRes = await request(harness.httpServer)
        .get('/pub/api/packages/ma_flutter_trust_regulator')
        .set('Authorization', `Bearer ${TEST_CALLBACK_TOKEN}`)
        .expect(200);
      expect(metaRes.body.latest.archive_url).toBe(
        'https://app.fintechcenterfsa.com/pub/packages/ma_flutter_trust_regulator/versions/ma_flutter_trust_regulator-1.0.0.tar.gz',
      );

      // Admin JWT -> 200 for tarball download
      const tarRes = await request(harness.httpServer)
        .get(
          '/pub/packages/ma_flutter_trust_regulator/versions/ma_flutter_trust_regulator-1.0.0.tar.gz',
        )
        .set('Authorization', `Bearer ${ADMIN_JWT}`)
        .buffer(true)
        .parse(binaryParser)
        .expect(200);
      expect(Buffer.from(tarRes.body).toString()).toBe('FAKE-TARBALL');
    });

    it('T1-E4-04: Jenkinsfile.superapp-release-build enforces withBuildType on build-miniapps, --strict sync, archives build-miniapps.json, and uploads both release APKs', () => {
      const jf = readJenkinsfile('Jenkinsfile.superapp-release-build');
      expect(jf).toContain("def withBuildType(String url)");
      expect(jf).toContain("buildType=release");
      expect(jf).toContain('MINIAPPS_LIST_URL=${withBuildType(url)}');
      expect(jf).toContain('STRICT_FLAG="--strict"');
      expect(jf).toContain('sync_miniapps.dart" $STRICT_FLAG');
      expect(jf).toContain("archiveArtifacts artifacts: 'build-miniapps.json'");
      expect(jf).toContain('upload "$APK" "$APK_URL"');
      expect(jf).toContain('upload "$APK" "${APK_URL%/*}/app-release.apk"');
    });

    it('T1-E4-05: Jenkinsfile.superapp-test-build enforces withBuildType, --strict sync, archives manifests, and uploads standardized test APK', () => {
      const jf = readJenkinsfile('Jenkinsfile.superapp-test-build');
      expect(jf).toContain('MINIAPPS_LIST_URL=${withBuildType(url)}');
      expect(jf).toContain('GIT_CREDS_URL=${withBuildType(credsUrl)}');
      expect(jf).toContain('STRICT_FLAG="--strict"');
      expect(jf).toContain('sync_miniapps.dart" $STRICT_FLAG');
      expect(jf).toContain("archiveArtifacts artifacts: 'build-miniapps.json'");
      expect(jf).toContain('archiveArtifacts artifacts: "${env.MOBILE_DIR}/native_sdks.json"');
      expect(jf).toContain('superapp-test-${params.RELEASE_VERSION}-arm64-v8a.apk');
    });
  });

  // =========================================================================
  // E5: Flutter sync_miniapps.dart & Host Contract (5 tests)
  // =========================================================================
  describe('E5: Flutter sync_miniapps.dart & Host Contract', () => {
    let tempMobileDir: string;

    beforeEach(() => {
      tempMobileDir = createTempDir('superapp-mobile-');
      copyMinimalSuperAppToTemp(tempMobileDir);
    });

    afterEach(() => {
      removeDirSafe(tempMobileDir);
    });

    it('T1-E5-01: Real dart tool/sync_miniapps.dart --strict updates pubspec.yaml and mini_app_registry.generated.dart from build-miniapps HTTP plan', async () => {
      await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        currentReleaseVersion: '1.0.0',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedPackage: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
      });

      const planRes = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      const syncRes = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: planRes.body,
        args: ['--strict', '--require-apps', 'ma_flutter_trust_regulator'],
      });

      expect(syncRes.status).toBe(0);
      expect(syncRes.stderr).toBe('');
      expect(syncRes.pubspecText).toContain('  ma_flutter_trust_regulator:');
      expect(syncRes.pubspecText).toContain('      url: https://app.fintechcenterfsa.com/pub');
      expect(syncRes.pubspecText).toContain('    version: 1.0.0');
      expect(syncRes.pubspecText).not.toContain('sc_public_miniapp:');
      expect(syncRes.registryDartText).toContain('TrustRegulatorAppEntry(');
      expect(syncRes.registryDartText).toContain(
        "import 'package:ma_flutter_trust_regulator/ma_flutter_trust_regulator.dart'",
      );
    });

    it('T1-E5-02: sync_miniapps.dart preserves SDK, path (fsa_superapp_miniapp_flutter_sdk), and pub.dev dependencies while replacing miniapp blocks', async () => {
      await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.0.0',
        },
      });

      const planRes = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      const syncRes = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: planRes.body,
        args: ['--strict'],
      });

      expect(syncRes.status).toBe(0);
      expect(syncRes.pubspecText).toContain('fsa_superapp_miniapp_flutter_sdk:');
      expect(syncRes.pubspecText).toContain('path: packages/fsa-superapp-miniapp-flutter-sdk');
      expect(syncRes.pubspecText).toContain('go_router:');
    });

    it('T1-E5-03: sync_miniapps.dart writes Git dependency with ref and subpath into pubspec.yaml', async () => {
      await harness.seedMiniApp({
        appId: 'corp_wallet',
        name: 'Corp Wallet',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'GIT',
          gitUrl: 'https://github.com/acme/mono_miniapps.git',
          gitBranch: 'release/v2.0.0',
          gitPath: 'packages/corp_wallet',
          packageName: 'corp_wallet',
        },
      });

      const planRes = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      const syncRes = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: planRes.body,
        args: ['--strict'],
      });

      expect(syncRes.status).toBe(0);
      expect(syncRes.pubspecText).toContain('  corp_wallet:');
      expect(syncRes.pubspecText).toContain('      url: https://github.com/acme/mono_miniapps.git');
      expect(syncRes.pubspecText).toContain('      ref: release/v2.0.0');
      expect(syncRes.pubspecText).toContain('      path: packages/corp_wallet');
    });

    it('T1-E5-04: ma_flutter_trust_regulator package exports TrustRegulatorAppEntry and MiniAppEntry typedef matching v1.0.0 pubspec', () => {
      const pkgPubspec = fs.readFileSync(
        path.join(TRUST_REGULATOR_ROOT, 'pubspec.yaml'),
        'utf8',
      );
      const pkgLib = fs.readFileSync(
        path.join(TRUST_REGULATOR_ROOT, 'lib/ma_flutter_trust_regulator.dart'),
        'utf8',
      );

      expect(pkgPubspec).toContain('name: ma_flutter_trust_regulator');
      expect(pkgPubspec).toContain('version: 1.0.0');
      expect(pkgLib).toContain('class TrustRegulatorAppEntry extends StatefulWidget');
      expect(pkgLib).toContain('typedef MiniAppEntry = TrustRegulatorAppEntry;');
    });

    it('T1-E5-05: MiniAppRegistry and MiniAppHostScreen normalize hyphenated/spaced keys and show _NotInThisBuildNotice diagnostics when missing', () => {
      const registryDart = fs.readFileSync(
        path.join(REPO_ROOT, 'super-app/lib/core/miniapp/mini_app_registry.dart'),
        'utf8',
      );
      const hostDart = fs.readFileSync(
        path.join(REPO_ROOT, 'super-app/lib/core/miniapp/mini_app_host_screen.dart'),
        'utf8',
      );

      expect(registryDart).toContain("key.trim().toLowerCase().replaceAll('-', '_')");
      expect(registryDart).toContain("normalized.replaceAll(RegExp(r'\\s+'), '_')");
      expect(hostDart).toContain('_NotInThisBuildNotice(');
      expect(hostDart).toContain('Tried keys:');
      expect(hostDart).toContain('Registered in build:');
    });
  });
});
