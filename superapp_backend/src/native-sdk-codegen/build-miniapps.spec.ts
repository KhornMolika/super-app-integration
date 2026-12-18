import { BUILD_CANDIDATE_STATUSES } from './build-inclusion';
import { BuildMiniAppsService } from './build-miniapps.service';
import {
  canonicalPackageNameOf,
  miniAppDependencyOf,
  normalizeVersionConstraint,
  pubspecHostedUrlFor,
} from '../integrations/flutter/miniapp-dependency.util';
import { dartString, renderMiniAppRegistry } from '../integrations/flutter/miniapp-registry.render';

const GW = 'https://app.fintechcenterfsa.com/pub';
const app = (appId: string, cfg: Record<string, any>, extra: Record<string, any> = {}) => ({
  id: `${appId}-uuid`,
  appId,
  name: appId,
  lifecycleStatus: 'ACTIVE',
  integrationMethod: 'FLUTTER_PACKAGE',
  integrationConfig: cfg,
  ...extra,
});

describe('miniAppDependencyOf', () => {
  it('uses the Git source with its ref and sub path', () => {
    expect(
      miniAppDependencyOf(app('a', { repoUrl: 'https://github.com/P/sc-public-miniapp.git', gitTag: 'v1.0.0', gitPath: 'pkg/' }), GW),
    ).toEqual({
      packageName: 'sc_public_miniapp',
      dependency: { git: { url: 'https://github.com/P/sc-public-miniapp.git', ref: 'v1.0.0', path: 'pkg' } },
    });
  });

  it('reads published packages through the /pub gateway, never a PC or cluster Nexus', () => {
    const r = miniAppDependencyOf(
      app('k', { sourceType: 'ARTIFACT', packageName: 'ma_flutter_kyc', packageVersion: '1.2.0', nexusUrl: 'http://localhost:8081/repository/pub-hosted/' }),
      GW,
    );
    expect(r).toEqual({ packageName: 'ma_flutter_kyc', dependency: { hosted: { name: 'ma_flutter_kyc', url: GW }, version: '^1.2.0' } });
    expect(pubspecHostedUrlFor(undefined, 'http://nexus.super-app.svc.cluster.local:8081/repository/pub-hosted')).toBe(GW);
  });

  it('pins the version published to Nexus over the form constraint', () => {
    const r = miniAppDependencyOf(
      app('hr', { sourceType: 'ARTIFACT', packageName: 'fsa_hr_miniapp', versionConstraint: '^1.0.0', nexusPublishedVersion: '2.1.0' }),
      GW,
    );
    expect((r as any).dependency.version).toBe('2.1.0');

    const notYet = miniAppDependencyOf(app('hr', { sourceType: 'ARTIFACT', packageName: 'fsa_hr_miniapp', versionConstraint: '^1.0.0' }), GW);
    expect((notYet as any).dependency.version).toBe('^1.0.0');
  });

  it('skips what a build server cannot use', () => {
    const skip = (cfg: Record<string, any>) => (miniAppDependencyOf(app('x', cfg), GW) as any).skip;
    expect(skip({ sourceType: 'LOCAL', packageName: 'p', path: '../p' })).toMatch(/developer PC/);
    expect(skip({ repoUrl: 'https://user:tok@github.com/P/r.git' })).toMatch(/not a supported Git URL/);
    expect(skip({ repoUrl: 'https://github.com/P/r.git', gitBranch: 'main; rm -rf /' })).toMatch(/unsupported characters/);
    expect(skip({ repoUrl: 'https://github.com/P/r.git', gitPath: '../../etc' })).toMatch(/not valid/);
    expect(skip({ sourceType: 'ARTIFACT', packageName: 'flutter' })).toMatch(/not a usable Dart package name/);
    expect(skip({ sourceType: 'ARTIFACT', packageName: 'Bad-Name!' })).toMatch(/not a usable Dart package name/);
    expect(skip({ sourceType: 'ARTIFACT', packageName: 'p', versionConstraint: '1.0.0\nflutter: x' })).toMatch(/not a valid constraint/);
  });
});

describe('renderMiniAppRegistry', () => {
  it('escapes partner-entered text and ignores class names that are not Dart identifiers', () => {
    const dart = renderMiniAppRegistry([
      {
        packageName: 'evil_pkg',
        app: {
          id: 'e1',
          appId: 'evil',
          name: "Bob's $app\n}",
          integrationConfig: { entryPoint: 'X(); exit(1); //' },
          homeWidget: { widgetClass: 'W()', verifiedClass: 'W()' },
        },
      },
    ]);
    expect(dart).toContain(dartString("Bob's $app\n}"));
    expect(dart).toContain("'Bob\\'s \\$app\\n}'");
    expect(dart).toContain('evil_pkg.MiniAppEntry.new');
    expect(dart).not.toContain('exit(1)');
    expect(dart).not.toContain('registerWidgetAliases');
  });
});

describe('BuildMiniAppsService.plan', () => {
  function serviceWith(apps: any[], overrides: Record<string, string> = {}) {
    const repo = { find: jest.fn(async () => apps) };
    const config = { get: jest.fn((key: string) => overrides[key] ?? GW) };
    return { svc: new BuildMiniAppsService(repo as any, config as any), repo };
  }

  it('lists the Flutter mini apps in the build with their pubspec entry and registry', async () => {
    const { svc, repo } = serviceWith([
      app('pub_app', { repoUrl: 'https://github.com/P/sc-public-miniapp.git', gitTag: 'v1.0.0' }),
      app('kyc', { sourceType: 'ARTIFACT', packageName: 'ma_flutter_kyc', packageVersion: '1.0.0' }),
      app('dup', { sourceType: 'ARTIFACT', packageName: 'ma_flutter_kyc' }),
      app('local', { sourceType: 'LOCAL', packageName: 'local_pkg', path: '../local_pkg' }),
    ]);
    const r = await svc.plan();
    expect(r.packages.map((p) => [p.appId, p.packageName])).toEqual([
      ['pub_app', 'sc_public_miniapp'],
      ['kyc', 'ma_flutter_kyc'],
    ]);
    expect(r.skipped).toEqual([
      { appId: 'dup', reason: 'package ma_flutter_kyc is already in the build for kyc' },
      { appId: 'local', reason: 'local path packages exist only on a developer PC' },
    ]);
    expect(r.registryDart).toContain("import 'package:sc_public_miniapp/sc_public_miniapp.dart' as sc_public_miniapp;");
    expect(r.registryDart).toContain("import 'package:ma_flutter_kyc/ma_flutter_kyc.dart' as ma_flutter_kyc;");
    expect(r.registryDart).not.toContain('local_pkg');
    const where = (repo.find.mock.calls[0] as any)[0].where;
    expect(where.integrationMethod).toBeUndefined();
    expect(where.appStatus._value).toEqual(BUILD_CANDIDATE_STATUSES);
  });

  it('includes an app approved for testing (PENDING_REVIEW) while its build runs, but not after failure', async () => {
    const cfg = { sourceType: 'ARTIFACT', packageName: 'fsa_hr_miniapp', nexusPublishedVersion: '2.0.0' };
    const { svc } = serviceWith([
      app('building_approval', cfg, { lifecycleStatus: 'PENDING_REVIEW', buildStatus: 'BUILDING', validationStatus: 'PASSED' }),
      app('failed_approval', { ...cfg, packageName: 'failed_pkg' }, { lifecycleStatus: 'PENDING_REVIEW', buildStatus: 'FAILED', validationStatus: 'PASSED' }),
    ]);
    const r = await svc.plan('debug');
    expect(r.packages.map((p) => p.appId)).toEqual(['building_approval']);
    expect(r.skipped).toEqual([]);
  });

  it('includes a live app pending revision in PENDING_REVIEW while its approval build runs', async () => {
    const { svc } = serviceWith([
      app('live_rev', { sourceType: 'ARTIFACT', packageName: 'live_pkg', nexusPublishedVersion: '1.0.0' }, {
        lifecycleStatus: 'ACTIVE',
        appStatus: 'LIVE',
        buildStatus: 'BUILDING',
        pendingRevision: {
          revisionStatus: 'PENDING_REVIEW',
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: { sourceType: 'ARTIFACT', packageName: 'live_pkg', nexusPublishedVersion: '1.1.0' },
          validationStatus: 'PASSED',
        },
      }),
    ]);
    const r = await svc.plan('debug');
    expect(r.packages).toHaveLength(1);
    expect((r.packages[0].dependency as any).version).toBe('1.1.0');
  });

  it('never allows an insecure HTTP pub gateway in production, even if the local flag is set', async () => {
    const url = 'http://192.168.1.6:8443/repository/pub-group';
    const { svc: prodSvc } = serviceWith(
      [app('hr', { sourceType: 'ARTIFACT', packageName: 'fsa_hr_miniapp', versionConstraint: '^2.0.0' })],
      { SUPER_APP_PUB_URL: url, ALLOW_INSECURE_PUB_GATEWAY: 'true', ENVIRONMENT: 'PROD' },
    );
    const prod = await prodSvc.plan('debug');
    expect(prod.packages).toEqual([]);
    expect(prod.skipped[0]?.reason).toContain('package registry URL is not valid');

    const { svc: localSvc } = serviceWith(
      [app('hr', { sourceType: 'ARTIFACT', packageName: 'fsa_hr_miniapp', versionConstraint: '^2.0.0' })],
      { SUPER_APP_PUB_URL: url, ALLOW_INSECURE_PUB_GATEWAY: 'true', ENVIRONMENT: 'DEV' },
    );
    const local = await localSvc.plan('debug');
    expect(local.packages).toHaveLength(1);
    expect(local.skipped).toEqual([]);
  });

  it('allows an explicitly opted-in LAN HTTP gateway for local Jenkins only', () => {
    const cfg = { sourceType: 'ARTIFACT', packageName: 'fsa_hr_miniapp', versionConstraint: '^2.0.0' };
    const strict = miniAppDependencyOf(app('hr', cfg), 'http://192.168.10.28:8081/repository/pub-group');
    expect((strict as any).skip).toContain('package registry URL is not valid');
    const local = miniAppDependencyOf(
      app('hr', cfg),
      'http://192.168.10.28:8081/repository/pub-group',
      { allowInsecureGateway: true },
    );
    expect(local).toEqual({
      packageName: 'fsa_hr_miniapp',
      dependency: {
        hosted: {
          name: 'fsa_hr_miniapp',
          url: 'http://192.168.10.28:8081/repository/pub-group',
        },
        version: '^2.0.0',
      },
    });
  });

  it('filters release DB query to FLUTTER_PACKAGE and resolves cross-method pendingRevision in debug', async () => {
    const { svc: releaseSvc, repo: releaseRepo } = serviceWith([]);
    await releaseSvc.plan('release');
    const releaseWhere = (releaseRepo.find.mock.calls[0] as any)[0].where;
    expect(releaseWhere.integrationMethod).toBe('FLUTTER_PACKAGE');

    const { svc: debugSvc } = serviceWith([
      {
        id: 'uuid-wv',
        appId: 'ma_flutter_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: 'LIVE',
        lifecycleStatus: 'ACTIVE',
        integrationMethod: 'WEBVIEW',
        integrationConfig: { url: 'https://example.com' },
        pendingRevision: {
          revisionStatus: 'TESTING',
          integrationMethod: 'FLUTTER_PACKAGE',
          integrationConfig: {
            sourceType: 'ARTIFACT',
            packageName: 'ma_flutter_trust_regulator',
            versionConstraint: 'v1.0.0',
          },
        },
      },
      {
        id: 'uuid-switched-away',
        appId: 'old_flutter',
        name: 'Old Flutter',
        appStatus: 'LIVE',
        lifecycleStatus: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'old_flutter' },
        pendingRevision: {
          revisionStatus: 'TESTING',
          integrationMethod: 'WEBVIEW',
          integrationConfig: { url: 'https://example.com' },
        },
      },
    ]);
    const r = await debugSvc.plan('debug');
    expect(r.packages.map((p) => p.packageName)).toEqual(['ma_flutter_trust_regulator']);
    expect(r.skipped).toEqual([
      { appId: 'old_flutter', reason: 'integrationMethod changed to WEBVIEW' },
    ]);
  });

  it('normalizes compound and v-prefixed constraints and canonical repoOwner/repoName names', () => {
    expect(normalizeVersionConstraint('v1.0.0')).toBe('^1.0.0');
    expect(normalizeVersionConstraint('^v1.0.0')).toBe('^1.0.0');
    expect(normalizeVersionConstraint('>=v1.0.0')).toBe('>=1.0.0');
    expect(normalizeVersionConstraint('<= V1.2.3')).toBe('<= 1.2.3');
    expect(normalizeVersionConstraint('~v1.0.0')).toBe('~1.0.0');
    expect(normalizeVersionConstraint('>=v1.0.0 <v2.0.0')).toBe('>=1.0.0 <2.0.0');
    expect(normalizeVersionConstraint('v1.0.0 <v2.0.0')).toBe('1.0.0 <2.0.0');

    expect(
      canonicalPackageNameOf({
        appId: 'fallback-id',
        integrationConfig: { repoOwner: 'Org', repoName: 'ma-flutter-trust-regulator' },
      }),
    ).toBe('ma_flutter_trust_regulator');

    const dep = miniAppDependencyOf(
      app('tr', { sourceType: 'ARTIFACT', packageName: 'ma_flutter_trust_regulator', nexusPublishedVersion: 'v1.0.0' }),
      GW,
    );
    expect((dep as any).dependency.version).toBe('1.0.0');
  });

  it('leaves a failed test build out of the next build, saying why (build log)', async () => {
    const pkg = (name: string) => ({ sourceType: 'ARTIFACT', packageName: name, packageVersion: '1.0.0' });
    const { svc } = serviceWith([
      app('live', pkg('live_pkg')),
      app('building', pkg('building_pkg'), { lifecycleStatus: 'BUILDING', buildStatus: 'BUILDING' }),
      app('failed', pkg('failed_pkg'), { lifecycleStatus: 'TESTING', buildStatus: 'FAILED' }),
      app('bad_scan', pkg('bad_scan_pkg'), { lifecycleStatus: 'TESTING', validationStatus: 'FAILED' }),
    ]);
    const r = await svc.plan('debug');
    expect(r.packages.map((p) => p.appId)).toEqual(['live', 'building']);
    expect(r.skipped).toEqual([
      { appId: 'failed', reason: 'its last test build failed (retry the test build for this app)' },
      { appId: 'bad_scan', reason: 'security scan failed' },
    ]);
  });

  it('a release build takes live apps only', async () => {
    const { svc } = serviceWith([
      app('live', { sourceType: 'ARTIFACT', packageName: 'live_pkg' }),
      app('testing', { sourceType: 'ARTIFACT', packageName: 'testing_pkg' }, { lifecycleStatus: 'TESTING' }),
      app('draft', { sourceType: 'ARTIFACT', packageName: 'draft_pkg' }, { lifecycleStatus: 'DRAFT' }),
    ]);
    const r = await svc.plan('release');
    expect(r.packages.map((p) => p.appId)).toEqual(['live']);
    // Not in this build's stages: left out quietly, not listed as skipped
    expect(r.skipped).toEqual([]);
  });

  it('includes a LIVE MiniApp entity with a TESTING pendingRevision (preserves lifecycleStatus getter)', async () => {
    class EntityLike {
      id = 'uuid-trust';
      appId = 'ma_flutter_trust_regulator';
      name = 'Trust Regulator';
      appStatus = 'LIVE';
      versionStage = 'TESTING';
      integrationMethod = 'FLUTTER_PACKAGE';
      integrationConfig = { sourceType: 'ARTIFACT', packageName: 'ma_flutter_trust_regulator', nexusPublishedVersion: '1.1.2' };
      pendingRevision = {
        revisionStatus: 'TESTING',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: { sourceType: 'ARTIFACT', packageName: 'ma_flutter_trust_regulator', nexusPublishedVersion: '1.1.3' },
      };
      get lifecycleStatus() {
        return 'ACTIVE';
      }
    }
    const { svc } = serviceWith([new EntityLike()]);
    const r = await svc.plan('debug');
    expect(r.skipped).toEqual([]);
    expect(r.packages).toHaveLength(1);
    expect(r.packages[0].appId).toBe('ma_flutter_trust_regulator');
    expect((r.packages[0].dependency as any).version).toBe('1.1.3');
  });

  it('normalizes v-prefixed versionConstraint and emits TrustRegulatorAppEntry for ma_flutter_trust_regulator', async () => {
    const { lifecycleOf } = require('../miniapps/status/app-status');
    expect(lifecycleOf({ appStatus: 'DRAFT', stage: 'ACTIVE' })).toBe('ACTIVE');

    const { svc } = serviceWith([
      {
        id: 'uuid-tr',
        appId: 'ma_flutter_trust_regulator',
        name: 'Flutter Artifact',
        appStatus: 'LIVE',
        lifecycleStatus: 'ACTIVE',
        integrationMethod: 'FLUTTER_PACKAGE',
        integrationConfig: {
          sourceType: 'ARTIFACT',
          versionConstraint: 'v1.0.0',
        },
      },
    ]);
    const r = await svc.plan('release');
    expect(r.skipped).toEqual([]);
    expect(r.packages).toHaveLength(1);
    expect(r.packages[0].packageName).toBe('ma_flutter_trust_regulator');
    expect((r.packages[0].dependency as any).version).toBe('^1.0.0');
    expect(r.registryDart).toContain('ma_flutter_trust_regulator.TrustRegulatorAppEntry');
  });

  it('with no mini apps, the registry registers nothing', async () => {
    const { svc } = serviceWith([]);
    const r = await svc.plan();
    expect(r.packages).toEqual([]);
    expect(r.registryDart).toContain('void registerDynamicGeneratedMiniApps() {');
    expect(r.registryDart).not.toContain('registerAliases(');
  });
});

describe('GET /release-assembly/build-miniapps', () => {
  it('is protected by the Jenkins callback token', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { GUARDS_METADATA } = require('@nestjs/common/constants');
    const { NativeSdkManifestController } = require('./native-sdk-manifest.controller');
    const { CallbackTokenGuard } = require('../integrations/release-assembly/callback-token.guard');
    const guards = Reflect.getMetadata(GUARDS_METADATA, NativeSdkManifestController.prototype.buildMiniApps);
    expect(guards).toContain(CallbackTokenGuard);
  });
});
