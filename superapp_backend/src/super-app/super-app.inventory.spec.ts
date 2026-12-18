import { SuperAppService } from './super-app.service';

function build() {
  const apps = [
    {
      id: 'app-1',
      appId: 'ma_wallet',
      name: 'Wallet',
      integrationMethod: 'FLUTTER_PACKAGE',
      appStatus: 'LIVE',
      currentReleaseVersion: '1.2.0',
      integrationConfig: {
        packageName: 'ma_wallet',
        superAppReleaseVersion: 'v2.0.0',
      },
    },
    {
      id: 'app-2',
      appId: 'ma_loans',
      name: 'Loans',
      integrationMethod: 'WEBVIEW',
      appStatus: 'SUSPENDED',
      currentReleaseVersion: '2.0.0',
      integrationConfig: { superAppReleaseVersion: 'v1.5.0' },
    },
    {
      id: 'app-3',
      appId: 'ma_new',
      name: 'New MiniApp',
      integrationMethod: 'NATIVE_SDK',
      appStatus: 'DRAFT',
      version: '0.1.0',
      integrationConfig: {},
    },
  ];
  const storeRows = [
    {
      id: 's-ios-2',
      sourceReleaseVersion: 'v2.0.0',
      platform: 'IOS',
      storeVersionName: '1.0.0',
      storeBuildNumber: 2,
      status: 'BUILDING',
      track: 'testflight',
      createdAt: new Date('2026-02-02T00:00:00Z'),
    },
    {
      id: 's-ios-1',
      sourceReleaseVersion: 'v2.0.0',
      platform: 'IOS',
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      status: 'COMPLETED',
      track: 'testflight',
      storePublishedAt: new Date('2026-02-01T00:00:00Z'),
      createdAt: new Date('2026-02-01T00:00:00Z'),
    },
    {
      id: 's-and-1',
      sourceReleaseVersion: 'v2.0.0',
      platform: 'ANDROID',
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      status: 'COMPLETED',
      track: 'internal',
      createdAt: new Date('2026-01-31T00:00:00Z'),
    },
  ];
  const capRepo = { find: jest.fn(async () => []), findOne: jest.fn() };
  const appRepo = { find: jest.fn(async () => apps) };
  const config = { get: (_k: string, d?: any) => d };
  const caps = { getCapabilities: jest.fn(async () => []) };
  const storeRepo = { find: jest.fn(async () => storeRows) };
  const svc = new SuperAppService(
    capRepo as any,
    appRepo as any,
    config as any,
    caps as any,
    undefined,
    storeRepo as any,
  );
  jest.spyOn(svc, 'resolveOfficialReleaseVersion').mockResolvedValue('v2.0.0');
  jest.spyOn(svc, 'getReleaseHistory').mockResolvedValue([
    {
      version: 'v2.0.0',
      type: 'LIVE_OFFICIAL',
      status: 'ACTIVE',
      isLive: true,
      assembledAt: '2026-02-01T00:00:00.000Z',
      buildMode: 'release',
      apkUrl: '/api/download-apk?type=release&version=v2.0.0&appName=superapp',
      bundledMiniApps: [{ id: 'app-1' }],
    },
    {
      version: 'v1.5.0',
      type: 'ARCHIVED',
      status: 'PREVIOUS',
      isLive: false,
      assembledAt: '2026-01-01T00:00:00.000Z',
      buildMode: 'release',
      apkUrl: '/api/download-apk?type=release&version=v1.5.0&appName=superapp',
      bundledMiniApps: [{ id: 'app-2' }],
    },
    {
      version: 'v2.1.0',
      type: 'CANDIDATE_ASSEMBLY',
      status: 'TESTING',
      isLive: false,
      assembledAt: '2026-02-02T00:00:00.000Z',
      buildMode: 'debug',
      apkUrl: '/api/download-apk?type=test&version=v2.1.0&appName=superapp',
      bundledMiniApps: [{ id: 'app-1' }, { id: 'app-2' }],
    },
  ]);
  return { svc };
}

describe('SuperAppService getReleaseInventory', () => {
  it('maps SuperApp versions with store lane summaries and MiniApp inventory rows', async () => {
    const { svc } = build();
    const result = await svc.getReleaseInventory();

    expect(result.officialReleaseVersion).toBe('v2.0.0');
    expect(result.versions).toHaveLength(3);
    expect(result.versions[0]).toMatchObject({
      version: 'v2.0.0',
      type: 'LIVE_OFFICIAL',
      isLive: true,
      miniAppCount: 1,
      canDelete: false,
      deleteBlockedReason: expect.stringContaining('Live official'),
      storeSubmissions: {
        googlePlay: {
          id: 's-and-1',
          displayVersion: '1.0.0 (1)',
          track: 'internal',
          status: 'COMPLETED',
        },
        testFlight: {
          id: 's-ios-2',
          displayVersion: '1.0.0 (2)',
          track: 'testflight',
          status: 'BUILDING',
        },
        appStore: null,
      },
    });
    expect(result.versions[1]).toMatchObject({
      version: 'v1.5.0',
      type: 'ARCHIVED',
      storeSubmissions: {
        googlePlay: null,
        testFlight: null,
        appStore: null,
      },
      canDelete: false,
      deleteBlockedReason: expect.stringContaining('MiniApp release'),
    });
    expect(result.versions[2]).toMatchObject({
      version: 'v2.1.0',
      type: 'CANDIDATE_ASSEMBLY',
      canDelete: true,
      deleteBlockedReason: null,
    });
    expect(result.apps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'app-1',
          appStatus: 'LIVE',
          integrationMethod: 'FLUTTER_PACKAGE',
          superAppVersion: 'v2.0.0',
          shippedMiniAppVersion: '1.2.0',
        }),
        expect.objectContaining({
          id: 'app-2',
          appStatus: 'SUSPENDED',
          superAppVersion: 'v1.5.0',
        }),
        expect.objectContaining({
          id: 'app-3',
          appStatus: 'DRAFT',
          superAppVersion: null,
          pendingOfficialRelease: true,
        }),
      ]),
    );
    expect(result.total).toBe(3);
  });

  it('can return only official SuperApp releases for the Store releases page', async () => {
    const { svc } = build();
    const result = await svc.getReleaseInventory({ scope: 'official' });
    expect(result.versions.map((v: any) => v.version)).toEqual([
      'v2.0.0',
      'v1.5.0',
    ]);
    expect(result.versions.every((v: any) => v.type !== 'TEST_BUILD' && v.type !== 'CANDIDATE_ASSEMBLY')).toBe(true);
  });

  it('filters by SuperApp version, MiniApp status, method, search and pending state', async () => {
    const { svc } = build();

    const byVersion = await svc.getReleaseInventory({
      superAppVersion: 'v2.0.0',
    });
    expect(byVersion.apps.map((a: any) => a.id)).toEqual(['app-1']);

    const pending = await svc.getReleaseInventory({
      superAppVersion: 'PENDING',
    });
    expect(pending.apps.map((a: any) => a.id)).toEqual(['app-3']);

    const suspended = await svc.getReleaseInventory({
      appStatus: 'suspended',
    });
    expect(suspended.apps.map((a: any) => a.id)).toEqual(['app-2']);

    const native = await svc.getReleaseInventory({ method: 'native_sdk' });
    expect(native.apps.map((a: any) => a.id)).toEqual(['app-3']);

    const search = await svc.getReleaseInventory({ q: 'WALLET' });
    expect(search.apps.map((a: any) => a.id)).toEqual(['app-1']);
  });
});
