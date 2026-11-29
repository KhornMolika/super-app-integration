import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import * as ts from 'typescript';
import { AppStatus } from '../../src/miniapps/entities/miniapp.entity';
import { encryptCredential } from '../../src/common/utils/credential-cipher.util';
import {
  ADMIN_JWT,
  binaryParser,
  createE2EHarness,
  E2EHarness,
  TEST_CALLBACK_TOKEN,
} from './helpers/e2e-harness';
import { FakeNexusServer, startFakeNexusServer } from './helpers/fake-nexus-server';
import {
  copyMinimalSuperAppToTemp,
  createTempDir,
  readJenkinsfile,
  removeDirSafe,
  REPO_ROOT,
  runDartSyncMiniapps,
  runJenkinsGitConfigScriptInTemp,
} from './helpers/temp-workspace';

const SAMPLE_SSH_KEY =
  '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmU=\n-----END OPENSSH PRIVATE KEY-----';

describe('Tier 3 — Cross-Feature Pairwise Interactions (E1–E5)', () => {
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
    tempMobileDir = createTempDir('superapp-t3-mobile-');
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

  it('T3-01 (E1 x E3 x E5): MiniappLifecycleHelper.activate() -> build-miniapps?buildType=release -> real dart sync_miniapps.dart --strict --require-apps', async () => {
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

    const planRes = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);

    expect(planRes.body.packages).toHaveLength(1);

    const syncRes = runDartSyncMiniapps({
      mobileDir: tempMobileDir,
      plan: planRes.body,
      args: ['--strict', '--require-apps', 'ma_flutter_trust_regulator'],
    });

    expect(syncRes.status).toBe(0);
    expect(syncRes.pubspecText).toContain('  ma_flutter_trust_regulator:');
    expect(syncRes.registryDartText).toContain('TrustRegulatorAppEntry(');
  });

  it('T3-02 (E1 x E2 x E3): activate() -> verifyAndAssembleRelease -> build-callback(release COMPLETED) -> remains LIVE in next release plan', async () => {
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
    expect(verifyRes.body.data.buildTriggered).toBe(true);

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
    expect(promoted?.appStatus).toBe(AppStatus.LIVE);
    expect(promoted?.versionStage).toBe('ACTIVE');

    const nextPlanRes = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);

    expect(nextPlanRes.body.packages.map((p: any) => p.packageName)).toEqual([
      'ma_flutter_trust_regulator',
    ]);
  });

  it('T3-03 (E1 x E3): pendingRevision (TESTING) on LIVE app isolates debug vs release across build-miniapps, build-git-credentials, and native-sdk-manifest', async () => {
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
          gitUrl: 'https://github.com/acme/trust_regulator_beta.git',
          gitBranch: 'beta-1.1.0',
          packageName: 'ma_flutter_trust_regulator',
          isPrivateRepo: true,
          deployKey: encryptCredential(SAMPLE_SSH_KEY),
        },
      },
      revisionStage: 'TESTING',
      revisionVersion: '1.1.0',
    });

    await harness.seedMiniApp({
      appId: 'sdk_auth',
      name: 'Auth SDK',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      currentReleaseVersion: '1.0.0',
      integrationMethod: 'NATIVE_SDK',
      integrationConfig: {
        androidPackageName: 'com.fsa.auth',
        androidObjectName: 'AuthSdk',
        androidMavenGroupId: 'com.fsa.sdk',
        androidMavenArtifactId: 'auth-android',
        androidMavenVersion: '1.0.0',
        androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/auth-android/1.0.0/auth-android-1.0.0.aar`,
      },
      pendingRevision: {
        revisionStatus: 'TESTING',
        integrationMethod: 'NATIVE_SDK',
        integrationConfig: {
          androidPackageName: 'com.fsa.auth',
          androidObjectName: 'AuthSdk',
          androidMavenGroupId: 'com.fsa.sdk',
          androidMavenArtifactId: 'auth-android',
          androidMavenVersion: '1.1.0-rc1',
          androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/auth-android/1.1.0-rc1/auth-android-1.1.0-rc1.aar`,
        },
      },
      revisionStage: 'TESTING',
      revisionVersion: '1.1.0-rc1',
    });

    const releasePlan = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);
    const debugPlan = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=debug')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);

    expect(releasePlan.body.packages[0].dependency.version).toBe('1.0.0');
    expect(debugPlan.body.packages[0].dependency.git.ref).toBe('beta-1.1.0');

    const releaseCreds = await request(harness.httpServer)
      .get('/api/release-assembly/build-git-credentials?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);
    const debugCreds = await request(harness.httpServer)
      .get('/api/release-assembly/build-git-credentials?buildType=debug')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);

    expect(releaseCreds.body.credentials).toHaveLength(0);
    expect(debugCreds.body.credentials).toHaveLength(1);

    const releaseSdk = await request(harness.httpServer)
      .get('/api/release-assembly/native-sdk-manifest?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);
    const debugSdk = await request(harness.httpServer)
      .get('/api/release-assembly/native-sdk-manifest?buildType=debug')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);

    expect(releaseSdk.body.dependencies).toEqual(['com.fsa.sdk:auth-android:1.0.0']);
    expect(debugSdk.body.dependencies).toEqual(['com.fsa.sdk:auth-android:1.1.0-rc1']);
  });

  it('T3-04 (E2 x E4): Backoffice releases/page.tsx + release-assembly.helper.ts payload contract -> verify -> build-callback -> ApkDownloadController(type=release)', async () => {
    const backofficeReleases = fs.readFileSync(
      path.join(REPO_ROOT, 'superapp_backoffice/src/app/releases/page.tsx'),
      'utf8',
    );
    expect(backofficeReleases).toMatch(
      /import\s*\{[\s\S]*\bresolveMiniAppPackageName\b[\s\S]*\bresolveMiniAppReleaseVersion\b[\s\S]*\}\s*from\s*['"]@\/lib\/release-assembly\.helper['"]/,
    );
    const gate2Start = backofficeReleases.indexOf('const handleRunGate2');
    const gate2End = backofficeReleases.indexOf('if (isLoading)', gate2Start);
    expect(gate2Start).toBeGreaterThan(-1);
    expect(gate2End).toBeGreaterThan(gate2Start);
    const gate2Fn = backofficeReleases.slice(gate2Start, gate2End);
    expect(gate2Fn).toMatch(/packageName:\s*resolveMiniAppPackageName\(a\)/);
    expect(gate2Fn).toMatch(/version:\s*resolveMiniAppReleaseVersion\(a\)/);
    expect(gate2Fn).not.toContain("|| '0.0.2'");
    expect(backofficeReleases).not.toContain('0.0.2');

    const helperSource = fs.readFileSync(
      path.join(REPO_ROOT, 'superapp_backoffice/src/lib/release-assembly.helper.ts'),
      'utf8',
    );
    expect(helperSource).not.toContain('0.0.2');

    const transpiled = ts.transpileModule(helperSource, {
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
      },
    });
    expect(transpiled.diagnostics ?? []).toHaveLength(0);

    const helperModule: { exports: Record<string, any> } = { exports: {} };
    const evaluateHelper = new Function('exports', 'module', transpiled.outputText);
    evaluateHelper(helperModule.exports, helperModule);
    const {
      resolveMiniAppReleaseVersion,
      resolveMiniAppPackageName,
      isReleaseQueueEligible,
    } = helperModule.exports;

    expect(typeof resolveMiniAppReleaseVersion).toBe('function');
    expect(typeof resolveMiniAppPackageName).toBe('function');
    expect(typeof isReleaseQueueEligible).toBe('function');

    // Verify helper resolution precedence & absence of '0.0.2' fallback on representative inputs
    expect(
      resolveMiniAppReleaseVersion({
        currentReleaseVersion: '1.0.0',
        integrationConfig: { nexusPublishedVersion: '0.9.0' },
        version: '0.8.0',
      }),
    ).toBe('1.0.0');
    expect(
      resolveMiniAppReleaseVersion({
        integrationConfig: { nexusPublishedVersion: '1.2.3' },
        version: '0.8.0',
      }),
    ).toBe('1.2.3');
    expect(
      resolveMiniAppReleaseVersion({
        nexusPublishedVersion: '1.4.0',
        version: '0.8.0',
      }),
    ).toBe('1.4.0');
    expect(
      resolveMiniAppReleaseVersion({
        integrationConfig: { versionConstraint: '^2.0.1' },
      }),
    ).toBe('2.0.1');
    expect(resolveMiniAppReleaseVersion({ version: '3.0.0' })).toBe('3.0.0');
    expect(resolveMiniAppReleaseVersion({ id: 'no-ver', name: 'NoVer' })).toBe('');
    expect(
      resolveMiniAppPackageName({
        appId: 'app_trust_regulator',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          nexusPublishedPackage: 'ma_flutter_trust_regulator',
          packageName: 'fallback_pkg',
        },
      }),
    ).toBe('ma_flutter_trust_regulator');

    const app = await harness.seedMiniApp({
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
      capabilities: [{ type: 'NFC' }],
    });

    expect(isReleaseQueueEligible(app)).toBe(true);
    const resolvedMiniAppPayload = {
      id: app.id,
      name: app.name || 'MiniApp',
      packageName: resolveMiniAppPackageName(app),
      version: resolveMiniAppReleaseVersion(app),
      declaredPermissions: app.capabilities || [],
    };
    expect(resolvedMiniAppPayload.packageName).toBe('ma_flutter_trust_regulator');
    expect(resolvedMiniAppPayload.version).toBe('1.0.0');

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
        miniApps: [resolvedMiniAppPayload],
      })
      .expect(200);

    expect(verifyRes.body.data.passed).toBe(true);
    expect(verifyRes.body.data.verifiedApps[0]).toMatchObject({
      packageName: 'ma_flutter_trust_regulator',
      version: '1.0.0',
    });

    const apkBytes = Buffer.from('OFFICIAL-RELEASE-APK-V1');
    fakeNexus.setRoutes((reqUrl) => {
      if (reqUrl === '/repository/apk-releases/superapp/v1.0.0/superapp-release-v1.0.0.apk') {
        return {
          status: 200,
          headers: { 'Content-Type': 'application/vnd.android.package-archive' },
          body: apkBytes,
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
      })
      .expect(200);

    const dlRes = await request(harness.httpServer)
      .get('/api/download-apk?type=release&version=v1.0.0&appName=superapp')
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    expect(Buffer.from(dlRes.body).equals(apkBytes)).toBe(true);
  });

  it('T3-05 (E1 x E3 x E4): Mixed portfolio across release & debug plans + live write-git-config.js + sync_miniapps.dart', async () => {
    await harness.seedMiniApp({
      appId: 'app_trust_regulator',
      name: 'Flutter Artifact',
      appStatus: AppStatus.DRAFT,
      versionStage: 'ACTIVE',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'ARTIFACT',
        packageName: 'ma_flutter_trust_regulator',
        nexusPublishedVersion: '1.0.0',
      },
    });
    await harness.seedMiniApp({
      appId: 'corp_git_app',
      name: 'Corp Git App',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'GIT',
        gitUrl: 'https://github.com/acme/corp_git_app.git',
        gitTag: 'v1.0.0',
        isPrivateRepo: true,
        deployKey: encryptCredential(SAMPLE_SSH_KEY),
      },
    });
    await harness.seedMiniApp({
      appId: 'sdk_bio',
      name: 'Bio SDK',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      integrationMethod: 'NATIVE_SDK',
      integrationConfig: {
        androidPackageName: 'com.fsa.bio',
        androidObjectName: 'BioSdk',
        androidMavenGroupId: 'com.fsa.sdk',
        androidMavenArtifactId: 'bio-android',
        androidMavenVersion: '1.0.0',
        androidNexusMavenUrl: `${fakeNexus.baseUrl}/repository/maven-sdk-hosted/com/fsa/sdk/bio-android/1.0.0/bio-android-1.0.0.aar`,
      },
    });
    await harness.seedMiniApp({
      appId: 'web_portal',
      name: 'Web Portal',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      integrationMethod: 'WEBVIEW',
      integrationConfig: { webUrl: 'https://portal.example.com' },
    });
    await harness.seedMiniApp({
      appId: 'old_archived',
      name: 'Archived App',
      appStatus: AppStatus.ARCHIVED,
      versionStage: 'ACTIVE',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: { sourceType: 'ARTIFACT', packageName: 'old_archived' },
    });
    await harness.seedMiniApp({
      appId: 'failed_scan_test',
      name: 'Failed Scan Test',
      appStatus: AppStatus.DRAFT,
      versionStage: 'TESTING',
      validationStatus: 'FAILED',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: { sourceType: 'ARTIFACT', packageName: 'failed_scan_test' },
    });

    const relPlan = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);
    expect(relPlan.body.packages.map((p: any) => p.packageName)).toEqual([
      'ma_flutter_trust_regulator',
      'corp_git_app',
    ]);

    const dbgPlan = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=debug')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);
    expect(dbgPlan.body.packages.map((p: any) => p.packageName)).toEqual([
      'ma_flutter_trust_regulator',
      'corp_git_app',
    ]);
    expect(dbgPlan.body.skipped).toEqual([
      { appId: 'failed_scan_test', reason: 'security scan failed' },
    ]);

    const credsRes = await request(harness.httpServer)
      .get('/api/release-assembly/build-git-credentials?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);
    const gitExec = runJenkinsGitConfigScriptInTemp(
      'Jenkinsfile.superapp-release-build',
      credsRes.body,
    );
    expect(gitExec.status).toBe(0);
    expect(gitExec.sshConfig).toContain('Port 443');
    expect(gitExec.gitConfig).toContain('insteadOf = https://github.com/acme/corp_git_app.git');

    const syncRes = runDartSyncMiniapps({
      mobileDir: tempMobileDir,
      plan: relPlan.body,
      args: ['--strict', '--require-apps', 'ma_flutter_trust_regulator,corp_git_app'],
    });
    expect(syncRes.status).toBe(0);
  });

  it('T3-06 (E2 x E4 x E5): Jenkins buildType contract + sync_miniapps.dart --strict + PubRegistryProxyController token sharing', async () => {
    const jfRelease = readJenkinsfile('Jenkinsfile.superapp-release-build');
    expect(jfRelease).toContain('MINIAPPS_LIST_URL=${withBuildType(url)}');
    expect(jfRelease).toContain('export FSA_PUB_TOKEN="${CALLBACK_TOKEN:-}"');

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

    // The same CALLBACK_TOKEN authenticates PubRegistryProxyController for the hosted dependency
    const pubRes = await request(harness.httpServer)
      .get('/pub/api/packages/ma_flutter_trust_regulator')
      .set('Authorization', `Bearer ${TEST_CALLBACK_TOKEN}`)
      .expect(200);
    expect(pubRes.body.name).toBe('ma_flutter_trust_regulator');
  });

  it('T3-07 (E2 x E1): Failed release build after verifyAndAssembleRelease keeps LIVE and DRAFT+ACTIVE apps in subsequent release plans', async () => {
    const liveApp = await harness.seedMiniApp({
      appId: 'app_trust_regulator',
      name: 'Flutter Artifact',
      appStatus: AppStatus.LIVE,
      versionStage: 'ACTIVE',
      currentReleaseVersion: '1.0.0',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'ARTIFACT',
        packageName: 'ma_flutter_trust_regulator',
      },
    });
    const activeDraft = await harness.seedMiniApp({
      appId: 'app_newly_active',
      name: 'Newly Active',
      appStatus: AppStatus.DRAFT,
      versionStage: 'ACTIVE',
      currentReleaseVersion: '1.0.0',
      integrationMethod: 'FLUTTER_PACKAGE',
      integrationConfig: {
        sourceType: 'ARTIFACT',
        packageName: 'newly_active_pkg',
      },
    });

    harness.nexusPackages.set('ma_flutter_trust_regulator', {
      exists: true,
      versions: [{ version: '1.0.0', pubspec: { name: 'ma_flutter_trust_regulator', version: '1.0.0' } }],
    });
    harness.nexusPackages.set('newly_active_pkg', {
      exists: true,
      versions: [{ version: '1.0.0', pubspec: { name: 'newly_active_pkg', version: '1.0.0' } }],
    });

    await request(harness.httpServer)
      .post('/api/release-assembly/verify')
      .set('Authorization', `Bearer ${ADMIN_JWT}`)
      .send({
        releaseVersion: 'v1.0.0',
        miniApps: [
          {
            id: liveApp.id,
            name: liveApp.name,
            packageName: 'ma_flutter_trust_regulator',
            version: '1.0.0',
          },
          {
            id: activeDraft.id,
            name: activeDraft.name,
            packageName: 'newly_active_pkg',
            version: '1.0.0',
          },
        ],
      })
      .expect(200);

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
        errorMessage: 'Gradle OOM',
      })
      .expect(200);

    const planAfterFailure = await request(harness.httpServer)
      .get('/api/release-assembly/build-miniapps?buildType=release')
      .set('x-callback-token', TEST_CALLBACK_TOKEN)
      .expect(200);

    expect(planAfterFailure.body.packages.map((p: any) => p.packageName)).toEqual(
      expect.arrayContaining(['ma_flutter_trust_regulator', 'newly_active_pkg']),
    );
  });

  it('T3-08 (E3 x E5): registryDart verified homeWidget + 6 aliases syncs cleanly and covers MiniAppHostScreen candidateKeys', async () => {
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
      homeWidget: {
        widgetClass: 'TrustRegulatorHomeWidget',
        verifiedClass: 'TrustRegulatorHomeWidget',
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
    expect(syncRes.registryDartText).toContain('TrustRegulatorHomeWidget.new');
    expect(syncRes.registryDartText).toContain('MiniAppRegistry.registerWidgetAliases(');
    expect(syncRes.registryDartText).toContain(`'${app.appId}'`);
    expect(syncRes.registryDartText).toContain(`'${app.name}'`);
    expect(syncRes.registryDartText).toContain("'ma_flutter_trust_regulator'");
    expect(syncRes.registryDartText).toContain(`'${app.id}'`);
  });
});
