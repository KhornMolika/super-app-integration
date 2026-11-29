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
import { FakeNexusServer, startFakeNexusServer } from './helpers/fake-nexus-server';
import {
  copyMinimalSuperAppToTemp,
  createTempDir,
  removeDirSafe,
  runDartSyncMiniapps,
  runJenkinsGitConfigScriptInTemp,
  TRUST_REGULATOR_ROOT,
} from './helpers/temp-workspace';

const SAMPLE_SSH_KEY =
  '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmU=\n-----END OPENSSH PRIVATE KEY-----';

describe('Tier 4 — Real-World End-to-End Pipeline Scenarios', () => {
  let harness: E2EHarness;
  let fakeNexus: FakeNexusServer;
  let tempMobileDir: string;
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(async () => {
    savedEnv.NEXUS_INTERNAL_URL = process.env.NEXUS_INTERNAL_URL;
    savedEnv.NEXUS_BASE_URL = process.env.NEXUS_BASE_URL;

    fakeNexus = await startFakeNexusServer();
    process.env.NEXUS_INTERNAL_URL = fakeNexus.baseUrl;
    process.env.NEXUS_BASE_URL = fakeNexus.baseUrl;

    harness = await createE2EHarness({
      NEXUS_INTERNAL_URL: fakeNexus.baseUrl,
      NEXUS_BASE_URL: fakeNexus.baseUrl,
    });
    tempMobileDir = createTempDir('superapp-t4-mobile-');
    copyMinimalSuperAppToTemp(tempMobileDir);
  });

  afterEach(async () => {
    await harness?.close();
    await fakeNexus?.close();
    removeDirSafe(tempMobileDir);
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('Scenario 1: ma_flutter_trust_regulator (Flutter Artifact, v1.0.0 Live) full official Release Flow -> sync_miniapps.dart -> callback -> release APK download', async () => {
    // Ground truth check against real package on disk
    const pkgPubspec = fs.readFileSync(path.join(TRUST_REGULATOR_ROOT, 'pubspec.yaml'), 'utf8');
    expect(pkgPubspec).toContain('name: ma_flutter_trust_regulator');
    expect(pkgPubspec).toContain('version: 1.0.0');

    const app = await harness.seedMiniApp({
      appId: 'app_trust_regulator',
      name: 'Flutter Artifact',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      currentReleaseVersion: '1.0.0',
      ownerEmail: 'regulator-team@fsa.local',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'ARTIFACT',
        packageName: 'ma_flutter_trust_regulator',
        nexusPublishedPackage: 'ma_flutter_trust_regulator',
        nexusPublishedVersion: '1.0.0',
      },
      capabilities: [{ type: 'NFC' }, { type: 'BLUETOOTH' }, { type: 'CONTACTS' }],
    });

    harness.nexusPackages.set('ma_flutter_trust_regulator', {
      exists: true,
      versions: [
        {
          version: '1.0.0',
          pubspec: {
            name: 'ma_flutter_trust_regulator',
            version: '1.0.0',
            dependencies: {
              nfc_manager: '^3.3.0',
              flutter_blue_plus: '^1.35.4',
              flutter_contacts: '^1.1.9',
            },
          },
        },
      ],
    });

    // Step 1: Backoffice triggers Release Assembly Verification
    const verifyRes = await request(harness.httpServer)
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
            declaredPermissions: [{ type: 'NFC' }, { type: 'BLUETOOTH' }],
          },
        ],
      })
      .expect(200);

    expect(verifyRes.body.data.passed).toBe(true);
    expect(verifyRes.body.data.buildTriggered).toBe(true);
    expect(harness.jenkinsState.triggeredBuilds[0]).toMatchObject({
      buildType: 'release',
      miniAppSet: 'release',
      releaseVersion: 'v1.0.0',
    });

    // Step 2: Jenkins fetches build-miniapps?buildType=release
    const planRes = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);

    expect(planRes.body.skipped).toEqual([]);
    expect(planRes.body.packages).toHaveLength(1);
    expect(planRes.body.packages[0].packageName).toBe('ma_flutter_trust_regulator');

    // Step 3: Jenkins runs dart tool/sync_miniapps.dart --strict --require-apps ma_flutter_trust_regulator
    const syncRes = runDartSyncMiniapps({
      mobileDir: tempMobileDir,
      plan: planRes.body,
      args: ['--strict', '--require-apps', 'ma_flutter_trust_regulator'],
    });
    expect(syncRes.status).toBe(0);
    expect(syncRes.pubspecText).toContain('  ma_flutter_trust_regulator:');
    expect(syncRes.pubspecText).toContain('    version: 1.0.0');
    expect(syncRes.registryDartText).toContain(
      "import 'package:ma_flutter_trust_regulator/ma_flutter_trust_regulator.dart' as ma_flutter_trust_regulator;",
    );
    expect(syncRes.registryDartText).toContain('ma_flutter_trust_regulator.TrustRegulatorAppEntry(');

    // Step 4: Jenkins publishes release APK to Nexus and posts build-callback(release COMPLETED)
    const releaseApkBytes = Buffer.from('REAL-WORLD-RELEASE-APK-V1.0.0');
    fakeNexus.setRoutes((reqUrl) => {
      if (reqUrl === '/repository/apk-releases/superapp/v1.0.0/superapp-release-v1.0.0.apk') {
        return {
          status: 200,
          headers: { 'Content-Type': 'application/vnd.android.package-archive' },
          body: releaseApkBytes,
        };
      }
      return { status: 404, body: 'Not Found' };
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
        filename: 'superapp-release-v1.0.0.apk',
      })
      .expect(200);

    const manifestAfter = harness.readReleaseManifest();
    expect(manifestAfter.superAppVersion).toBe('1.0.0');
    expect(manifestAfter.releasedAt).toBeDefined();

    // Step 5: User downloads official release APK
    const dlRes = await request(harness.httpServer)
      .get('/api/download-apk?type=release&version=v1.0.0&appName=superapp')
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    expect(dlRes.headers['content-disposition']).toBe(
      'attachment; filename="superapp-release-v1.0.0.apk"',
    );
    expect(Buffer.from(dlRes.body).equals(releaseApkBytes)).toBe(true);
  });

  it('Scenario 2: ma_flutter_trust_regulator Test Build (debug) Flow with pendingRevision -> sync_miniapps.dart -> callback -> test APK download', async () => {
    const regulator = await harness.seedMiniApp({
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
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
          nexusPublishedVersion: '1.1.0',
        },
      },
      revisionStage: 'TESTING',
      revisionVersion: '1.1.0',
    });

    const newCandidate = await harness.seedMiniApp({
      appId: 'app_new_candidate',
      name: 'New Candidate',
      appStatus: AppStatus.DRAFT,
      versionStage: 'APPROVED',
      buildStatus: 'BUILDING',
      activeTestVersion: 'v1.1.0-test',
      ownerEmail: 'candidate@fsa.local',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'GIT',
        gitUrl: 'https://gitlab.com/acme/new_candidate.git',
        gitBranch: 'main',
        isPrivateRepo: true,
        gitAccessToken: encryptCredential('glpat-cand-token'),
      },
    });

    await harness.seedMiniApp({
      appId: 'sdk_verify',
      name: 'Verify Native SDK',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      integrationMethod: 'NATIVE_SDK',
      integrationConfig: {
        androidPackageName: 'com.fsa.verify',
        androidObjectName: 'VerifySdk',
        androidMavenGroupId: 'com.fsa.sdk',
        androidMavenArtifactId: 'verify-android',
        androidMavenVersion: '1.0.0',
        androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/verify-android/1.0.0/verify-android-1.0.0.aar`,
      },
    });

    const [planRes, credsRes, sdkRes] = await Promise.all([
      request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200),
      request(harness.httpServer)
        .get('/api/release-assembly/build-git-credentials?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200),
      request(harness.httpServer)
        .get('/api/release-assembly/native-sdk-manifest?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200),
    ]);

    expect(planRes.body.packages).toHaveLength(2);
    const trustPkg = planRes.body.packages.find(
      (p: any) => p.packageName === 'ma_flutter_trust_regulator',
    );
    expect(trustPkg.dependency.version).toBe('1.1.0');
    expect(credsRes.body.credentials).toHaveLength(1);
    expect(sdkRes.body.dependencies).toEqual(['com.fsa.sdk:verify-android:1.0.0']);

    const syncRes = runDartSyncMiniapps({
      mobileDir: tempMobileDir,
      plan: planRes.body,
      args: ['--strict', '--require-apps', 'ma_flutter_trust_regulator,app_new_candidate'],
    });
    expect(syncRes.status).toBe(0);
    expect(syncRes.pubspecText).toContain('    version: 1.1.0');
    expect(syncRes.registryDartText).toContain('TrustRegulatorAppEntry(');

    const testApkBytes = Buffer.from('TEST-BUILD-APK-V1.1.0');
    fakeNexus.setRoutes((reqUrl) => {
      if (
        reqUrl ===
        '/repository/apk-test-builds/superapp/v1.1.0-test/superapp-test-v1.1.0-test-arm64-v8a.apk'
      ) {
        return {
          status: 200,
          headers: { 'Content-Type': 'application/vnd.android.package-archive' },
          body: testApkBytes,
        };
      }
      return { status: 404, body: 'Not Found' };
    });

    await request(harness.httpServer)
      .post('/api/release-assembly/build-stage-update')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .send({
        appName: 'superapp',
        releaseVersion: 'v1.1.0-test',
        stageId: 'compile',
        stageName: '2. Compile APK',
        status: 'COMPLETED',
        details: 'Compiled test APK',
      })
      .expect(200);

    await request(harness.httpServer)
      .post('/api/release-assembly/build-callback')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .send({
        appName: 'superapp',
        releaseVersion: 'v1.1.0-test',
        status: 'COMPLETED',
        buildType: 'debug',
        miniAppSet: 'test',
        repoName: 'apk-test-builds',
      })
      .expect(200);

    const updatedCandidate = await harness.miniappRepo.findOne({
      where: { id: newCandidate.id },
    });
    expect(updatedCandidate?.versionStage).toBe('TESTING');

    const liveRegulator = await harness.miniappRepo.findOne({ where: { id: regulator.id } });
    expect(liveRegulator?.appStatus).toBe(AppStatus.LIVE);

    const dlRes = await request(harness.httpServer)
      .get('/api/download-apk?type=test&version=v1.1.0-test')
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    expect(Buffer.from(dlRes.body).equals(testApkBytes)).toBe(true);
  });

  it('Scenario 3: Freshly Activated (DRAFT+ACTIVE, v1.0.0) ma_flutter_trust_regulator first official release promotion -> LIVE without TESTING corruption', async () => {
    const app = await harness.seedMiniApp({
      appId: 'app_trust_regulator',
      name: 'Flutter Artifact',
      appStatus: AppStatus.DRAFT,
      versionStage: 'TEST_PASSED',
      currentReleaseVersion: '1.0.0',
      ownerEmail: 'regulator@fsa.local',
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

    // Must already be in release plan BEFORE first release build
    const prePlan = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);
    expect(prePlan.body.packages.map((p: any) => p.packageName)).toEqual([
      'ma_flutter_trust_regulator',
    ]);

    harness.nexusPackages.set('ma_flutter_trust_regulator', {
      exists: true,
      versions: [
        { version: '1.0.0', pubspec: { name: 'ma_flutter_trust_regulator', version: '1.0.0' } },
      ],
    });

    const verifyRes = await request(harness.httpServer)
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
          },
        ],
      })
      .expect(200);
    expect(verifyRes.body.data.passed).toBe(true);

    const syncRes = runDartSyncMiniapps({
      mobileDir: tempMobileDir,
      plan: prePlan.body,
      args: ['--strict', '--require-apps', 'ma_flutter_trust_regulator'],
    });
    expect(syncRes.status).toBe(0);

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

    const promoted = await harness.miniappRepo.findOne({ where: { id: app.id } });
    await harness.runsService.attach(promoted);
    expect(promoted?.appStatus).toBe(AppStatus.LIVE);
    expect(promoted?.versionStage).toBe('ACTIVE');
    expect(promoted?.lifecycleStatus).toBe('ACTIVE');
    expect(harness.mailMock.sendTestBuildReadyEmail).not.toHaveBeenCalled();

    const postPlan = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);
    expect(postPlan.body.packages.map((p: any) => p.packageName)).toEqual([
      'ma_flutter_trust_regulator',
    ]);
  });

  it('Scenario 4: Multi-app enterprise portfolio (Artifact + private Git SSH/Token + NATIVE_SDK + WEBVIEW) end-to-end release & Pub proxy', async () => {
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
    await harness.seedMiniApp({
      appId: 'corp_wallet',
      name: 'Corporate Wallet',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'GIT',
        gitUrl: 'https://github.com/acme/corp_wallet.git',
        gitTag: 'v2.1.0',
        packageName: 'corp_wallet',
        isPrivateRepo: true,
        deployKey: encryptCredential(SAMPLE_SSH_KEY),
      },
    });
    await harness.seedMiniApp({
      appId: 'corp_analytics',
      name: 'Corporate Analytics',
      appStatus: AppStatus.DRAFT,
      versionStage: 'ACTIVE',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'GIT',
        gitUrl: 'https://gitlab.com/acme/corp_analytics.git',
        gitTag: 'v1.0.2',
        packageName: 'corp_analytics',
        isPrivateRepo: true,
        gitAccessToken: encryptCredential('glpat-analytics-999'),
      },
    });
    await harness.seedMiniApp({
      appId: 'biometric_sdk',
      name: 'Biometric SDK',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      integrationMethod: 'NATIVE_SDK',
      integrationConfig: {
        androidPackageName: 'com.fsa.bio',
        androidObjectName: 'BioSdk',
        androidMavenGroupId: 'com.fsa.sdk',
        androidMavenArtifactId: 'bio-android',
        androidMavenVersion: '3.0.0',
        androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/bio-android/3.0.0/bio-android-3.0.0.aar`,
        iosModuleName: 'BioSDK',
        iosTypeName: 'BioPlugin',
        iosVersion: '3.0.0',
        iosNexusZipUrl: `${fakeNexus.baseUrl}/repository/raw-sdk-artifacts/BioSDK/3.0.0/BioSDK.xcframework.zip`,
      },
    });
    await harness.seedMiniApp({
      appId: 'help_center',
      name: 'Help Center',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      integrationMethod: 'WEBVIEW',
      integrationConfig: { webUrl: 'https://help.fintechcenterfsa.com' },
    });

    const [planRes, credsRes, sdkRes] = await Promise.all([
      request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200),
      request(harness.httpServer)
        .get('/api/release-assembly/build-git-credentials?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200),
      request(harness.httpServer)
        .get('/api/release-assembly/native-sdk-manifest?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200),
    ]);

    expect(planRes.body.packages.map((p: any) => p.packageName).sort()).toEqual([
      'corp_analytics',
      'corp_wallet',
      'ma_flutter_trust_regulator',
    ]);
    expect(sdkRes.body.dependencies).toEqual(['com.fsa.sdk:bio-android:3.0.0']);
    expect(sdkRes.body.iosPods).toHaveLength(1);

    // Execute Jenkins write-git-config.js in isolated temp dir
    const gitRes = runJenkinsGitConfigScriptInTemp(
      'Jenkinsfile.superapp-release-build',
      credsRes.body,
    );
    expect(gitRes.status).toBe(0);
    expect(gitRes.sshConfig).toContain('HostName ssh.github.com');
    expect(gitRes.gitConfig).toContain('oauth2:glpat-analytics-999@gitlab.com/acme/corp_analytics.git');
    expect(gitRes.gitConfig).toContain('insteadOf = https://github.com/acme/corp_wallet.git');

    // Execute dart sync_miniapps.dart --strict --require-apps
    const syncRes = runDartSyncMiniapps({
      mobileDir: tempMobileDir,
      plan: planRes.body,
      args: [
        '--strict',
        '--require-apps',
        'ma_flutter_trust_regulator,corp_wallet,corp_analytics',
      ],
    });
    expect(syncRes.status).toBe(0);
    expect(syncRes.pubspecText).toContain('  ma_flutter_trust_regulator:');
    expect(syncRes.pubspecText).toContain('  corp_wallet:');
    expect(syncRes.pubspecText).toContain('  corp_analytics:');

    // Pub registry proxy serves ma_flutter_trust_regulator only to build/admin tokens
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
                'http://nexus/repository/pub-hosted/ma_flutter_trust_regulator/1.0.0/ma_flutter_trust_regulator-1.0.0.tar.gz',
            },
            versions: [],
          }),
        };
      }
      return { status: 404, body: 'Not Found' };
    });

    await request(harness.httpServer)
      .get('/pub/api/packages/ma_flutter_trust_regulator')
      .set('Authorization', `Bearer ${DEVELOPER_JWT}`)
      .expect(403);
    await request(harness.httpServer)
      .get('/pub/api/packages/ma_flutter_trust_regulator')
      .set('Authorization', `Bearer ${TEST_CALLBACK_TOKEN}`)
      .expect(200);
  });

  it('Scenario 5: Fail-fast regression guard blocks omitted active app, bad Nexus version, and --strict sync while keeping LIVE intact & refusing test APK fallback', async () => {
    const liveApp = await harness.seedMiniApp({
      appId: 'app_trust_regulator',
      name: 'Flutter Artifact',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      currentReleaseVersion: '1.0.0',
      buildStatus: 'BUILDING',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'ARTIFACT',
        packageName: 'ma_flutter_trust_regulator',
        nexusPublishedVersion: '1.0.0',
      },
    });
    harness.nexusPackages.set('ma_flutter_trust_regulator', {
      exists: true,
      versions: [
        { version: '1.0.0', pubspec: { name: 'ma_flutter_trust_regulator', version: '1.0.0' } },
      ],
    });

    // Guard 1: Omitting active app from verify payload must fail fast
    const verifyOmitted = await request(harness.httpServer)
      .post('/api/release-assembly/verify')
      .set('Authorization', `Bearer ${ADMIN_JWT}`)
      .send({ releaseVersion: 'v1.0.0', miniApps: [] })
      .expect(200);
    expect(verifyOmitted.body.data.passed).toBe(false);

    // Guard 2: Missing Nexus version must fail fast
    const verifyBadVer = await request(harness.httpServer)
      .post('/api/release-assembly/verify')
      .set('Authorization', `Bearer ${ADMIN_JWT}`)
      .send({
        releaseVersion: 'v1.0.0',
        miniApps: [
          {
            id: liveApp.id,
            name: 'Flutter Artifact',
            packageName: 'ma_flutter_trust_regulator',
            version: '9.9.9',
          },
        ],
      })
      .expect(200);
    expect(verifyBadVer.body.data.passed).toBe(false);

    // Guard 3: Empty/skipped plan fails dart sync_miniapps.dart --strict --require-apps without touching pubspec.yaml
    const beforePubspec = fs.readFileSync(path.join(tempMobileDir, 'pubspec.yaml'), 'utf8');
    const badSync = runDartSyncMiniapps({
      mobileDir: tempMobileDir,
      plan: {
        packages: [],
        skipped: [{ appId: 'app_trust_regulator', reason: 'simulated drop' }],
        registryDart: '// AUTO-GENERATED\nvoid registerDynamicGeneratedMiniApps() {}\n',
      },
      args: ['--strict', '--require-apps', 'ma_flutter_trust_regulator'],
    });
    expect(badSync.status).toBe(1);
    expect(badSync.pubspecText).toBe(beforePubspec);

    // Guard 4: Failed release build keeps LIVE app intact and missing release APK returns 404 (never test fallback)
    await request(harness.httpServer)
      .post('/api/release-assembly/build-callback')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .send({
        appName: 'superapp',
        releaseVersion: 'v1.0.0',
        status: 'FAILED',
        buildType: 'release',
        miniAppSet: 'release',
        repoName: 'apk-releases',
      })
      .expect(200);

    const afterFail = await harness.miniappRepo.findOne({ where: { id: liveApp.id } });
    expect(afterFail?.appStatus).toBe(AppStatus.LIVE);
    expect(afterFail?.lifecycleStatus).toBe('ACTIVE');

    fakeNexus.setRoutes(() => ({ status: 404, body: 'Not Found' }));
    await request(harness.httpServer)
      .get('/api/download-apk?type=release&version=v1.0.0')
      .expect(404);
  });
});
