import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { AppStatus } from '../../src/miniapps/entities/miniapp.entity';
import {
  canonicalPackageNameOf,
  miniAppDependencyOf,
  normalizeVersionConstraint,
} from '../../src/integrations/flutter/miniapp-dependency.util';
import { renderMiniAppRegistry } from '../../src/integrations/flutter/miniapp-registry.render';
import { encryptCredential } from '../../src/common/utils/credential-cipher.util';
import {
  ADMIN_JWT,
  createE2EHarness,
  DEVELOPER_JWT,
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

describe('Tier 2 — Boundary & Corner Cases (E1–E5)', () => {
  let harness: E2EHarness;
  let fakeNexus: FakeNexusServer;
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(async () => {
    savedEnv.NEXUS_INTERNAL_URL = process.env.NEXUS_INTERNAL_URL;
    savedEnv.NEXUS_BASE_URL = process.env.NEXUS_BASE_URL;
    savedEnv.NODE_ENV = process.env.NODE_ENV;

    fakeNexus = await startFakeNexusServer();
    process.env.NEXUS_INTERNAL_URL = fakeNexus.baseUrl;
    process.env.NEXUS_BASE_URL = fakeNexus.baseUrl;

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
  // E1: Lifecycle & Inclusion Boundaries (5 tests)
  // =========================================================================
  describe('E1: Lifecycle & Inclusion Boundaries', () => {
    it('T2-E1-01: DRAFT apps in DRAFT/SUBMITTED/IN_REVIEW/REJECTED stages are excluded from release and debug plans', async () => {
      for (const stage of ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'REJECTED']) {
        await harness.seedMiniApp({
          appId: `app_${stage.toLowerCase()}`,
          name: `App ${stage}`,
          appStatus: AppStatus.DRAFT,
          versionStage: stage,
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: {
            sourceType: 'ARTIFACT',
            packageName: `pkg_${stage.toLowerCase()}`,
          },
        });
      }

      for (const buildType of ['release', 'debug']) {
        const res = await request(harness.httpServer)
          .get(`/api/release-assembly/build-miniapps?buildType=${buildType}`)
          .set('x-callback-token', TEST_CALLBACK_TOKEN)
          .expect(200);
        expect(res.body.packages).toHaveLength(0);
      }
    });

    it('T2-E1-02: ARCHIVED apps are excluded from all builds while SUSPENDED+ACTIVE apps stay included for instant resume', async () => {
      await harness.seedMiniApp({
        appId: 'app_archived',
        name: 'Archived App',
        appStatus: AppStatus.ARCHIVED,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_archived' },
      });

      await harness.seedMiniApp({
        appId: 'app_suspended',
        name: 'Suspended App',
        appStatus: AppStatus.SUSPENDED,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_suspended' },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.packages.map((p: any) => p.packageName)).toEqual(['pkg_suspended']);
    });

    it('T2-E1-03: APPROVED app with FAILED or IDLE buildStatus is excluded from debug plan with explicit skipped reason', async () => {
      await harness.seedMiniApp({
        appId: 'app_approved_idle',
        name: 'Approved Idle',
        appStatus: AppStatus.DRAFT,
        versionStage: 'APPROVED',
        buildStatus: 'IDLE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_approved_idle' },
      });
      await harness.seedMiniApp({
        appId: 'app_approved_failed',
        name: 'Approved Failed',
        appStatus: AppStatus.DRAFT,
        versionStage: 'APPROVED',
        buildStatus: 'FAILED',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_approved_failed' },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.packages).toHaveLength(0);
      expect(res.body.skipped).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            appId: 'app_approved_idle',
            reason: expect.stringContaining('not been started'),
          }),
        ]),
      );
      // app_approved_failed has lifecycleStatus='BUILD_FAILED' (not in TEST_BUILD_STAGES), so it is excluded from packages
      expect(res.body.packages.map((p: any) => p.appId)).not.toContain('app_approved_failed');
    });

    it('T2-E1-04: MiniappLifecycleHelper.activate() rejects TESTING and DRAFT apps with BadRequestException', async () => {
      const testingApp = await harness.seedMiniApp({
        appId: 'app_testing_only',
        name: 'Testing Only',
        appStatus: AppStatus.DRAFT,
        versionStage: 'TESTING',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_testing_only' },
      });

      await expect(
        harness.lifecycleHelper.activate(testingApp, 'admin-user-1', async () => undefined),
      ).rejects.toThrow(/Pass Testing|passed testing/i);
    });

    it('T2-E1-05: Security scan FAILED excludes TESTING app from debug, but NEVER silently drops an ACTIVE/LIVE app', async () => {
      await harness.seedMiniApp({
        appId: 'app_testing_scan_fail',
        name: 'Testing Scan Fail',
        appStatus: AppStatus.DRAFT,
        versionStage: 'TESTING',
        validationStatus: 'FAILED',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_testing_fail' },
      });
      await harness.seedMiniApp({
        appId: 'app_live_rescan_fail',
        name: 'Live Rescan Fail',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        validationStatus: 'FAILED',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_live_fail_ok' },
      });

      const dbg = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(dbg.body.packages.map((p: any) => p.packageName)).toEqual(['pkg_live_fail_ok']);
      expect(dbg.body.skipped).toEqual([
        { appId: 'app_testing_scan_fail', reason: 'security scan failed' },
      ]);
    });
  });

  // =========================================================================
  // E2: Release Verification & Failure Boundaries (6 tests)
  // =========================================================================
  describe('E2: Release Verification & Failure Boundaries', () => {
    it('T2-E2-01: verifyAndAssembleRelease fails when FLUTTER_PACKAGE is missing in Nexus', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
        },
      });
      harness.nexusPackages.set('ma_flutter_trust_regulator', { exists: false, versions: [] });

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
            },
          ],
        })
        .expect(200);

      expect(res.body.data.passed).toBe(false);
      expect(res.body.data.status).toBe('FAILED');
      expect(res.body.data.conflicts[0]).toContain('not found on Nexus');
      expect(harness.jenkinsState.triggeredBuilds).toHaveLength(0);
    });

    it('T2-E2-02: verifyAndAssembleRelease fails fast when an ACTIVE/LIVE app in release plan is omitted from dto.miniApps (Contract #4)', async () => {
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
      harness.nexusPackages.set('ma_flutter_trust_regulator', {
        exists: true,
        versions: [{ version: '1.0.0', pubspec: { name: 'ma_flutter_trust_regulator', version: '1.0.0' } }],
      });

      const res = await request(harness.httpServer)
        .post('/api/release-assembly/verify')
        .set('Authorization', `Bearer ${ADMIN_JWT}`)
        .send({
          releaseVersion: 'v1.0.0',
          miniApps: [],
        })
        .expect(200);

      // PROJECT.md Contract #4: verifyAndAssembleRelease MUST fail if an ACTIVE/LIVE app is omitted
      expect(res.body.data.passed).toBe(false);
      expect(res.body.data.status).toBe('FAILED');
      expect(harness.jenkinsState.triggeredBuilds).toHaveLength(0);
    });

    it('T2-E2-03: verifyAndAssembleRelease fails when requested app version does not exist in Nexus even if another version is published (Contract #4)', async () => {
      const app = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        currentReleaseVersion: '9.9.9',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'ma_flutter_trust_regulator',
        },
      });
      harness.nexusPackages.set('ma_flutter_trust_regulator', {
        exists: true,
        versions: [
          { version: '1.0.0', pubspec: { name: 'ma_flutter_trust_regulator', version: '1.0.0' } },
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
              version: '9.9.9',
            },
          ],
        })
        .expect(200);

      expect(res.body.data.passed).toBe(false);
      expect(res.body.data.status).toBe('FAILED');
    });

    it('T2-E2-04: verifyAndAssembleRelease detects approvedChecksum mismatch and transitive dependency version collision', async () => {
      const appA = await harness.seedMiniApp({
        appId: 'app_a',
        name: 'App A',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_a' },
      });
      const appB = await harness.seedMiniApp({
        appId: 'app_b',
        name: 'App B',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'pkg_b' },
      });

      harness.nexusPackages.set('pkg_a', {
        exists: true,
        versions: [
          {
            version: '1.0.0',
            pubspec: { name: 'pkg_a', version: '1.0.0', dependencies: { http: '^0.13.0' } },
          },
        ],
      });
      harness.nexusPackages.set('pkg_b', {
        exists: true,
        versions: [
          {
            version: '1.0.0',
            pubspec: { name: 'pkg_b', version: '1.0.0', dependencies: { http: '^1.2.0' } },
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
              id: appA.id,
              name: 'App A',
              packageName: 'pkg_a',
              version: '1.0.0',
              approvedChecksum: 'deadbeefdeadbeefdeadbeefdeadbeef',
            },
            {
              id: appB.id,
              name: 'App B',
              packageName: 'pkg_b',
              version: '1.0.0',
            },
          ],
        })
        .expect(200);

      expect(res.body.data.passed).toBe(false);
      expect(res.body.data.conflicts).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Checksum Mismatch for 'pkg_a'"),
          expect.stringContaining("Dependency Version Collision on 'http'"),
        ]),
      );
    });

    it('T2-E2-05: Release build failure (build-callback FAILED and build-stage-update FAILED) NEVER downgrades LIVE or versionStage=ACTIVE apps', async () => {
      const liveApp = await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        buildStatus: 'BUILDING',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'ma_flutter_trust_regulator' },
      });
      const draftActiveApp = await harness.seedMiniApp({
        appId: 'app_draft_active',
        name: 'Draft Active App',
        appStatus: AppStatus.DRAFT,
        versionStage: 'ACTIVE',
        buildStatus: 'BUILDING',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'draft_active_app' },
      });

      await request(harness.httpServer)
        .post('/api/release-assembly/build-stage-update')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .send({
          appName: 'superapp',
          releaseVersion: 'v1.0.0',
          stageId: 'compile',
          stageName: '2. Compile',
          status: 'FAILED',
          details: 'Gradle failed',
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
          errorMessage: 'Release compile error',
        })
        .expect(200);

      const reloadedLive = await harness.miniappRepo.findOne({ where: { id: liveApp.id } });
      await harness.runsService.attach(reloadedLive);
      expect(reloadedLive?.appStatus).toBe(AppStatus.LIVE);
      expect(reloadedLive?.versionStage).toBe('ACTIVE');
      expect(reloadedLive?.lifecycleStatus).toBe('ACTIVE');

      const reloadedDraftActive = await harness.miniappRepo.findOne({
        where: { id: draftActiveApp.id },
      });
      await harness.runsService.attach(reloadedDraftActive);
      expect(reloadedDraftActive?.versionStage).toBe('ACTIVE');
      expect(reloadedDraftActive?.lifecycleStatus).toBe('ACTIVE');

      const plan = await harness.buildMiniAppsService.plan('release');
      expect(plan.packages.map((p) => p.packageName)).toEqual(
        expect.arrayContaining(['ma_flutter_trust_regulator', 'draft_active_app']),
      );
    });

    it('T2-E2-06: handleBuildCallback(COMPLETED, buildType=release) with empty buildingApps NEVER emits TESTING or TEST_BUILD_READY', async () => {
      await harness.seedMiniApp({
        appId: 'app_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'ma_flutter_trust_regulator' },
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

      expect(
        harness.notificationsState.emittedBuildCompleted.some((e) => e.status === 'TESTING'),
      ).toBe(false);
      expect(
        harness.notificationsState.adminNotifications.some((n) =>
          String(n.title || '').includes('Test Build Ready'),
        ),
      ).toBe(false);
    });
  });

  // =========================================================================
  // E3: Dependency, Name, Entrypoint & Validation Boundaries (6 tests)
  // =========================================================================
  describe('E3: Dependency, Name, Entrypoint & Validation Boundaries', () => {
    it('T2-E3-01: normalizeVersionConstraint & miniAppDependencyOf handle v1.0.0, 1.0.0, ^1.0.0, ^v1.0.0, >=v1.2.3, any, empty, and invalid semver', () => {
      expect(normalizeVersionConstraint('v1.0.0')).toBe('^1.0.0');
      expect(normalizeVersionConstraint('1.0.0')).toBe('^1.0.0');
      expect(normalizeVersionConstraint('^1.0.0')).toBe('^1.0.0');
      expect(normalizeVersionConstraint('^v1.0.0')).toBe('^1.0.0');
      expect(normalizeVersionConstraint('>=v1.2.3')).toBe('>=1.2.3');
      expect(normalizeVersionConstraint('any')).toBe('any');
      expect(normalizeVersionConstraint('')).toBe('^1.0.0');

      const invalid = miniAppDependencyOf(
        {
          appId: 'app_bad_ver',
          integrationConfig: {
            sourceType: 'ARTIFACT',
            packageName: 'app_bad_ver',
            versionConstraint: 'not-a-semver',
          },
        },
        'https://app.fintechcenterfsa.com/pub',
      );
      expect('skip' in invalid).toBe(true);
      if ('skip' in invalid) {
        expect(invalid.skip).toContain('not a valid constraint');
      }
    });

    it('T2-E3-02: canonicalPackageNameOf precedence nexusPublishedPackage > packageName > git slug > appId > name', () => {
      expect(
        canonicalPackageNameOf({
          appId: 'app_x',
          name: 'Flutter Artifact',
          integrationConfig: {
            nexusPublishedPackage: 'ma-flutter-trust-regulator',
            packageName: 'other_pkg',
            gitUrl: 'https://github.com/org/git_slug.git',
          },
        }),
      ).toBe('ma_flutter_trust_regulator');

      expect(
        canonicalPackageNameOf({
          appId: 'app_x',
          name: 'Flutter Artifact',
          integrationConfig: {
            packageName: 'pkg-from-cfg',
            gitUrl: 'https://github.com/org/git_slug.git',
          },
        }),
      ).toBe('pkg_from_cfg');

      expect(
        canonicalPackageNameOf({
          appId: 'app_x',
          name: 'Flutter Artifact',
          integrationConfig: { gitUrl: 'https://github.com/org/git-slug.git' },
        }),
      ).toBe('git_slug');

      expect(
        canonicalPackageNameOf({
          appId: 'ma_flutter_trust_regulator',
          name: 'Flutter Artifact',
          integrationConfig: {},
        }),
      ).toBe('ma_flutter_trust_regulator');

      expect(
        canonicalPackageNameOf({
          name: 'Flutter Artifact',
          integrationConfig: {},
        }),
      ).toBe('flutter_artifact');
    });

    it('T2-E3-03: LOCAL source, localhost URL rewrite, reserved package names, and duplicate packageName are handled safely', async () => {
      await harness.seedMiniApp({
        appId: 'local_app',
        name: 'Local App',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'LOCAL', path: '../local_pkg', packageName: 'local_pkg' },
      });
      await harness.seedMiniApp({
        appId: 'reserved_app',
        name: 'Reserved App',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'flutter' },
      });
      await harness.seedMiniApp({
        appId: 'app_1_dup',
        name: 'Dup One',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'shared_pkg',
          hostedUrl: 'http://localhost:8081/repository/pub-hosted',
        },
      });
      await harness.seedMiniApp({
        appId: 'app_2_dup',
        name: 'Dup Two',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'shared_pkg' },
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.packages).toHaveLength(1);
      expect(res.body.packages[0].dependency.hosted.url).toBe('https://app.fintechcenterfsa.com/pub');
      expect(res.body.skipped).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ appId: 'local_app', reason: expect.stringContaining('local path') }),
          expect.objectContaining({ appId: 'reserved_app', reason: expect.stringContaining('not a usable Dart package name') }),
          expect.objectContaining({ appId: 'app_2_dup', reason: expect.stringContaining('already in the build') }),
        ]),
      );
    });

    it('T2-E3-04: renderMiniAppRegistry falls back to MiniAppEntry on invalid Dart entryPoint and escapes special characters in dartString', () => {
      const dart = renderMiniAppRegistry([
        {
          packageName: 'custom_app',
          app: {
            id: '12345678-0000-0000-0000-000000000000',
            appId: 'custom_app',
            name: "O'Reilly $App\nLine2",
            integrationConfig: { entryPoint: '123-Bad;Inject()' },
          },
        },
      ]);

      expect(dart).toContain('buildPackageWidget(custom_app.MiniAppEntry.new');
      expect(dart).not.toContain('123-Bad;Inject()');
      expect(dart).toContain("'O\\'Reilly \\$App\\nLine2'");
    });

    it('T2-E3-05: BuildMiniAppsService.plan(debug) skips app when pendingRevision changes integrationMethod away from FLUTTER_PACKAGE and ignores FAILED revision scan', async () => {
      await harness.seedMiniApp({
        appId: 'app_switched_method',
        name: 'Switched To Webview',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'switched_pkg' },
        pendingRevision: {
          revisionStatus: 'TESTING',
          integrationMethod: 'WEBVIEW',
          integrationConfig: { webUrl: 'https://example.com' },
        },
        revisionStage: 'TESTING',
      });

      await harness.seedMiniApp({
        appId: 'app_failed_rev_scan',
        name: 'Failed Rev Scan',
        appStatus: AppStatus.LIVE,
        versionStage: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          packageName: 'stable_live_pkg',
          nexusPublishedVersion: '1.0.0',
        },
        pendingRevision: {
          revisionStatus: 'TESTING',
          validationStatus: 'FAILED',
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: {
            sourceType: 'ARTIFACT',
            packageName: 'stable_live_pkg',
            nexusPublishedVersion: '2.0.0',
          },
        },
        revisionStage: 'TESTING',
        revisionValidationStatus: 'FAILED',
      });

      const res = await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=debug')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .expect(200);

      expect(res.body.skipped).toEqual(
        expect.arrayContaining([
          { appId: 'app_switched_method', reason: 'integrationMethod changed to WEBVIEW' },
        ]),
      );
      expect(res.body.packages.map((p: any) => `${p.packageName}@${p.dependency.version}`)).toEqual([
        'stable_live_pkg@1.0.0',
      ]);
    });

    it('T2-E3-06: ValidationPipe({ whitelist: true }) preserves BuildCallbackDto fields, strips unknown fields, and rejects invalid status enum', async () => {
      const badStatus = await request(harness.httpServer)
        .post('/api/release-assembly/build-callback')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .send({ releaseVersion: 'v1.0.0', status: 'BOGUS_STATUS' })
        .expect(400);
      expect(badStatus.body.success).toBe(false);

      const spy = jest.spyOn(harness.releaseService, 'handleBuildCallback');
      await request(harness.httpServer)
        .post('/api/release-assembly/build-callback')
        .set('x-callback-token', TEST_CALLBACK_TOKEN)
        .send({
          appName: 'superapp-sandbox',
          releaseVersion: 'v1.0.0',
          status: 'COMPLETED',
          buildType: 'release',
          miniAppSet: 'release',
          repoName: 'apk-releases',
          targetPlatform: 'web',
          details: 'ok',
          unknownRogueField: 'should-be-stripped',
        })
        .expect(200);

      expect(spy).toHaveBeenCalledTimes(1);
      const passedDto = spy.mock.calls[0][0];
      expect(passedDto.buildType).toBe('release');
      expect(passedDto.miniAppSet).toBe('release');
      expect(passedDto.repoName).toBe('apk-releases');
      expect((passedDto as any).unknownRogueField).toBeUndefined();
      spy.mockRestore();
    });
  });

  // =========================================================================
  // E4: APK Fallback Guards, Auth Guards & Jenkins Script Boundaries (5 tests)
  // =========================================================================
  describe('E4: APK Fallback Guards, Auth Guards & Jenkins Script Boundaries', () => {
    it('T2-E4-01: GET /api/download-apk?type=release returns 404 when missing and NEVER falls back to superapp-test.apk, app-debug.apk, or /latest/', async () => {
      // Seed a local superapp-test.apk inside tempWorkDir/../superapp_backoffice/public/superapp-test.apk
      const fakePublicDir = path.resolve(harness.tempWorkDir, '../superapp_backoffice/public');
      fs.mkdirSync(fakePublicDir, { recursive: true });
      const fakeTestApk = path.join(fakePublicDir, 'superapp-test.apk');
      fs.writeFileSync(fakeTestApk, Buffer.from('LOCAL-TEST-APK-DO-NOT-SERVE'));

      try {
        fakeNexus.setRoutes((reqUrl) => {
          // Even if Nexus had app-debug.apk or /latest/ inside apk-releases, release must not probe them
          if (reqUrl.includes('app-debug.apk') || reqUrl.includes('/latest/')) {
            return { status: 200, body: Buffer.from('WRONG-FALLBACK-APK') };
          }
          return { status: 404, body: 'Not Found' };
        });

        const res = await request(harness.httpServer)
          .get('/api/download-apk?type=release&version=v1.0.0')
          .expect(404);

        expect(res.body.statusCode).toBe(404);
        expect(res.body.message).toContain('superapp-release-v1.0.0.apk');
        expect(
          fakeNexus.requests.some(
            (r) => r.url.includes('app-debug.apk') || r.url.includes('/latest/'),
          ),
        ).toBe(false);
      } finally {
        removeDirSafe(path.resolve(harness.tempWorkDir, '../superapp_backoffice'));
      }
    });

    it('T2-E4-02: GET /api/download-apk/:filename routes release vs test filenames and returns 502 on Nexus 500 error', async () => {
      fakeNexus.setRoutes(() => ({ status: 503, body: 'Nexus down' }));

      const res = await request(harness.httpServer)
        .get('/api/download-apk/superapp-release-v1.0.0.apk')
        .expect(502);

      expect(res.body.statusCode).toBe(502);
      expect(res.body.message).toContain('superapp-release-v1.0.0.apk');
      expect(fakeNexus.requests[0].url).toContain('/repository/apk-releases/');
    });

    it('T2-E4-03: CallbackTokenGuard and RbacGuard reject missing/invalid tokens and non-admin JWTs', async () => {
      await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .expect(401);

      await request(harness.httpServer)
        .get('/api/release-assembly/build-miniapps?buildType=release')
        .set('x-callback-token', 'wrong-token')
        .expect(401);

      await request(harness.httpServer)
        .post('/api/release-assembly/verify')
        .set('Authorization', `Bearer ${DEVELOPER_JWT}`)
        .send({ releaseVersion: 'v1.0.0', miniApps: [] })
        .expect(403);
    });

    it('T2-E4-04: Live Node execution of Jenkinsfile.superapp-release-build write-git-config.js in os.tmpdir() handles repoUrl/repositoryUrl, token, and ssh Port 443 and fails fast on missing privateKey', () => {
      const result = runJenkinsGitConfigScriptInTemp('Jenkinsfile.superapp-release-build', {
        credentials: [
          {
            appId: 'ssh_app',
            repoUrl: 'https://github.com/acme/ssh_app.git',
            host: 'ssh.github.com\n  Port 443',
            path: 'acme/ssh_app.git',
            type: 'ssh',
            privateKey: SAMPLE_SSH_KEY,
          },
          {
            appId: 'tok_app',
            repositoryUrl: 'https://gitlab.com/acme/tok_app.git',
            host: 'gitlab.com',
            path: 'acme/tok_app.git',
            type: 'token',
            token: 'glpat-a/b+c',
          },
        ],
      });

      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.sshConfig).toContain('Host app-dep-0');
      expect(result.sshConfig).toContain('HostName ssh.github.com');
      expect(result.gitConfig).toContain('insteadOf = https://github.com/acme/ssh_app.git');
      expect(result.gitConfig).toContain(
        `https://oauth2:${encodeURIComponent('glpat-a/b+c')}@gitlab.com/acme/tok_app.git`,
      );
      expect(result.gitConfig).toContain('insteadOf = https://gitlab.com/acme/tok_app.git');
      expect(result.files).toContain('app_key_0');

      const invalid = runJenkinsGitConfigScriptInTemp('Jenkinsfile.superapp-release-build', {
        credentials: [
          {
            appId: 'broken_missing_key',
            repoUrl: 'https://github.com/acme/broken.git',
            type: 'ssh',
          },
        ],
      });
      expect(invalid.status).toBe(1);
      expect(invalid.stderr).toContain('missing privateKey');
    });

    it('T2-E4-05: Jenkinsfile.superapp-release-build passes withBuildType to gitCredentialsUrl and fails fast if MINIAPPS_URL or native-sdk-manifest is missing (Contract #2/#3)', () => {
      const jf = readJenkinsfile('Jenkinsfile.superapp-release-build');
      // withPrivateGitDeps MUST pass withBuildType(credsUrl) so backend uses release mode, not default debug
      expect(jf).toContain('GIT_CREDS_URL=${withBuildType(credsUrl)}');
      // syncMiniApps MUST NOT silently return 0 when miniAppsUrl() is empty
      const syncBlock = jf.slice(jf.indexOf('def syncMiniApps()'), jf.indexOf('def nativeSdkManifestUrl()'));
      expect(syncBlock).not.toContain('WARNING: no backend URL');
      expect(syncBlock).toMatch(/error\(/);
    });
  });

  // =========================================================================
  // E5: sync_miniapps.dart & MiniAppRegistry Adversarial Boundaries (5 tests)
  // =========================================================================
  describe('E5: sync_miniapps.dart & MiniAppRegistry Adversarial Boundaries', () => {
    let tempMobileDir: string;

    beforeEach(() => {
      tempMobileDir = createTempDir('superapp-mobile-bva-');
      copyMinimalSuperAppToTemp(tempMobileDir);
    });

    afterEach(() => {
      removeDirSafe(tempMobileDir);
    });

    it('T2-E5-01: sync_miniapps.dart exits 1 on empty packages with --strict or --require-non-empty and when skipped is non-empty with --strict', () => {
      const emptyPlan = {
        packages: [],
        skipped: [],
        registryDart: '// AUTO-GENERATED\nvoid registerDynamicGeneratedMiniApps() {}\n',
      };

      const r1 = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: emptyPlan,
        args: ['--strict'],
      });
      expect(r1.status).toBe(1);
      expect(r1.stderr).toContain('--strict: build list has no mini app packages');

      const r2 = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: emptyPlan,
        args: ['--require-non-empty'],
      });
      expect(r2.status).toBe(1);
      expect(r2.stderr).toContain('--require-non-empty');

      const skippedPlan = {
        packages: [
          {
            appId: 'ok_app',
            packageName: 'ok_app',
            dependency: {
              hosted: { name: 'ok_app', url: 'https://app.fintechcenterfsa.com/pub' },
              version: '1.0.0',
            },
          },
        ],
        skipped: [{ appId: 'app_trust_regulator', reason: 'version invalid' }],
        registryDart:
          "// AUTO-GENERATED\nimport 'package:ok_app/ok_app.dart';\nvoid registerDynamicGeneratedMiniApps() {\n  MiniAppRegistry.registerAliases(['ok_app'], (_, __) => Container());\n}\n",
      };
      const r3 = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: skippedPlan,
        args: ['--strict'],
      });
      expect(r3.status).toBe(1);
      expect(r3.stderr).toContain('--strict: 1 mini app(s) were skipped');
    });

    it('T2-E5-02: sync_miniapps.dart --require-apps exits 1 when ma_flutter_trust_regulator is skipped or missing', () => {
      const plan = {
        packages: [
          {
            appId: 'other_app',
            packageName: 'other_app',
            dependency: {
              hosted: { name: 'other_app', url: 'https://app.fintechcenterfsa.com/pub' },
              version: '1.0.0',
            },
          },
        ],
        skipped: [{ appId: 'ma_flutter_trust_regulator', reason: 'missing config' }],
        registryDart:
          "// AUTO-GENERATED\nimport 'package:other_app/other_app.dart';\nvoid registerDynamicGeneratedMiniApps() {\n  MiniAppRegistry.registerAliases(['other_app'], (_, __) => Container());\n}\n",
      };

      const res = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan,
        args: ['--require-apps', 'ma_flutter_trust_regulator'],
      });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain('required mini app "ma_flutter_trust_regulator" was skipped');

      const missingRes = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: { ...plan, skipped: [] },
        args: ['--require-apps=ma_flutter_trust_regulator'],
      });
      expect(missingRes.status).toBe(1);
      expect(missingRes.stderr).toContain('missing from packages');
    });

    it('T2-E5-03: sync_miniapps.dart rejects path traversal (..), reserved packages, invalid semver, non-HTTPS hosted URL, and missing AUTO-GENERATED header', () => {
      const validRegistry =
        "// AUTO-GENERATED\nimport 'package:good_pkg/good_pkg.dart';\nvoid registerDynamicGeneratedMiniApps() {}\n";

      const badPayloads = [
        {
          label: 'dot-dot git ref',
          plan: {
            packages: [
              {
                appId: 'a',
                packageName: 'good_pkg',
                dependency: { git: { url: 'https://github.com/acme/repo.git', ref: '../etc/passwd' } },
              },
            ],
            skipped: [],
            registryDart: validRegistry,
          },
        },
        {
          label: 'dot-dot git subpath',
          plan: {
            packages: [
              {
                appId: 'a',
                packageName: 'good_pkg',
                dependency: {
                  git: { url: 'https://github.com/acme/repo.git', ref: 'main', path: 'packages/../secret' },
                },
              },
            ],
            skipped: [],
            registryDart: validRegistry,
          },
        },
        {
          label: 'reserved package',
          plan: {
            packages: [
              {
                appId: 'a',
                packageName: 'mobile_super_app',
                dependency: {
                  hosted: { name: 'mobile_super_app', url: 'https://app.fintechcenterfsa.com/pub' },
                  version: '1.0.0',
                },
              },
            ],
            skipped: [],
            registryDart: validRegistry,
          },
        },
        {
          label: 'invalid version constraint',
          plan: {
            packages: [
              {
                appId: 'a',
                packageName: 'good_pkg',
                dependency: {
                  hosted: { name: 'good_pkg', url: 'https://app.fintechcenterfsa.com/pub' },
                  version: 'not-a-semver',
                },
              },
            ],
            skipped: [],
            registryDart: validRegistry,
          },
        },
        {
          label: 'http hosted url',
          plan: {
            packages: [
              {
                appId: 'a',
                packageName: 'good_pkg',
                dependency: {
                  hosted: { name: 'good_pkg', url: 'http://insecure.local/pub' },
                  version: '1.0.0',
                },
              },
            ],
            skipped: [],
            registryDart: validRegistry,
          },
        },
        {
          label: 'missing AUTO-GENERATED',
          plan: {
            packages: [],
            skipped: [],
            registryDart: 'void registerDynamicGeneratedMiniApps() {}',
          },
        },
      ];

      for (const item of badPayloads) {
        const res = runDartSyncMiniapps({ mobileDir: tempMobileDir, plan: item.plan });
        expect(res.status).toBe(1);
        expect(res.stderr).toContain('sync_miniapps:');
      }
    });

    it('T2-E5-04: sync_miniapps.dart exits 1 on pubspec start marker without end marker or missing import in registryDart', () => {
      const validPlan = {
        packages: [
          {
            appId: 'app_trust_regulator',
            packageName: 'ma_flutter_trust_regulator',
            dependency: {
              hosted: {
                name: 'ma_flutter_trust_regulator',
                url: 'https://app.fintechcenterfsa.com/pub',
              },
              version: '1.0.0',
            },
          },
        ],
        skipped: [],
        registryDart: '// AUTO-GENERATED\nvoid registerDynamicGeneratedMiniApps() {}\n',
      };

      // Missing import in registryDart fails post-sync verification
      const missingImportRes = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: validPlan,
      });
      expect(missingImportRes.status).toBe(1);
      expect(missingImportRes.stderr).toContain('import missing');

      // Corrupt pubspec.yaml by removing end marker
      const pubspecPath = path.join(tempMobileDir, 'pubspec.yaml');
      const brokenPubspec = fs
        .readFileSync(pubspecPath, 'utf8')
        .replace('  # === SUPER APP MINI-APP PACKAGES END ===', '');
      fs.writeFileSync(pubspecPath, brokenPubspec, 'utf8');

      const brokenMarkerRes = runDartSyncMiniapps({
        mobileDir: tempMobileDir,
        plan: {
          ...validPlan,
          registryDart:
            "// AUTO-GENERATED\nimport 'package:ma_flutter_trust_regulator/ma_flutter_trust_regulator.dart';\nvoid registerDynamicGeneratedMiniApps() {}\n",
        },
      });
      expect(brokenMarkerRes.status).toBe(1);
      expect(brokenMarkerRes.stderr).toContain('start marker without matching end marker');
    });

    it('T2-E5-05: MiniAppRegistry.findMatchingKey rejects blank keys and has zero substring/family fallback for artifact or kyc', () => {
      const registryDart = fs.readFileSync(
        path.join(REPO_ROOT, 'super-app/lib/core/miniapp/mini_app_registry.dart'),
        'utf8',
      );
      const findFn = registryDart.slice(
        registryDart.indexOf('static String? findMatchingKey'),
        registryDart.indexOf('/// Registers a widget builder'),
      );

      expect(findFn).toContain('if (key.trim().isEmpty) return null;');
      expect(findFn).not.toContain('contains(');
      expect(findFn).not.toContain("'artifact'");
      expect(findFn).not.toContain("'kyc'");
    });
  });
});
