const mockExistsSync = jest.fn();
const mockStatSync = jest.fn();
const mockReadFileSync = jest.fn();

jest.mock('fs', () => {
  const actual = jest.requireActual('fs');
  return {
    ...actual,
    existsSync: (...args: any[]) => mockExistsSync(...args),
    statSync: (...args: any[]) => mockStatSync(...args),
    readFileSync: (...args: any[]) => mockReadFileSync(...args),
  };
});

import { ApkDownloadController } from './apk-download.controller';
import { ArtifactDistributionHelper } from './helpers/artifact-distribution.helper';

describe('ApkDownloadController & ArtifactDistributionHelper (release safety)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockExistsSync.mockReset();
    mockStatSync.mockReset();
    mockReadFileSync.mockReset();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function mockRes() {
    const res: any = {
      statusCode: 200,
      headers: {} as Record<string, any>,
      body: undefined as any,
      setHeader: jest.fn((k: string, v: any) => {
        res.headers[k] = v;
      }),
      status: jest.fn((code: number) => {
        res.statusCode = code;
        return res;
      }),
      json: jest.fn((payload: any) => {
        res.body = payload;
        return res;
      }),
      send: jest.fn((payload: any) => {
        res.body = payload;
        return res;
      }),
    };
    return res;
  }

  it('ApkDownloadController type=release only probes apk-releases paths, never app-debug.apk, /latest/, or superapp-test.apk', async () => {
    const fetchedUrls: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      fetchedUrls.push(String(url));
      return { ok: false, status: 404 } as any;
    }) as any;

    mockExistsSync.mockReturnValue(true);
    const controller = new ApkDownloadController();
    const res = mockRes();

    await controller.downloadApkByQuery('release', '1.0.0', 'superapp', res);

    expect(fetchedUrls.length).toBeGreaterThan(0);
    expect(fetchedUrls.every((u) => u.includes('/apk-releases/'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('app-debug.apk') || u.includes('/latest/'))).toBe(false);
    expect(fetchedUrls.some((u) => u.includes('/v1.0.0/superapp-release-v1.0.0.apk'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('/1.0.0/app-release.apk'))).toBe(true);
    expect(mockExistsSync).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(404);
    expect(res.body.message).toContain('Release APK binary');
  });

  it('ApkDownloadController returns 502 when Nexus returns 5xx or throws on release download', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 503 })) as any;

    const controller = new ApkDownloadController();
    const res = mockRes();

    await controller.downloadApkByQuery('release', 'v1.0.0', 'superapp', res);

    expect(res.statusCode).toBe(502);
    expect(res.body.error).toBe('Bad Gateway');
  });

  it('ArtifactDistributionHelper.streamArtifact probes v-prefixed and unprefixed versions and never serves app-debug.apk for release', async () => {
    const fetchedUrls: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      fetchedUrls.push(String(url));
      return { ok: false, status: 404 } as any;
    }) as any;

    const checkedLocalPaths: string[] = [];
    mockExistsSync.mockImplementation((p: any) => {
      checkedLocalPaths.push(String(p));
      return false;
    });

    const helper = new ArtifactDistributionHelper();
    const res = mockRes();

    await helper.streamArtifact(
      { id: 'app-1', currentReleaseVersion: '1.0.0' } as any,
      'release',
      undefined,
      true,
      undefined,
      res,
    );

    expect(fetchedUrls.every((u) => u.includes('/apk-releases/'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('/v1.0.0/'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('/1.0.0/'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('app-debug.apk'))).toBe(false);
    expect(checkedLocalPaths.some((p) => p.includes('app-debug.apk'))).toBe(false);
    expect(res.statusCode).toBe(404);
  });
});
