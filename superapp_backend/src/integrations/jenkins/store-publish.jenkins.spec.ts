import { JenkinsService } from './jenkins.service';

describe('JenkinsService.triggerStorePublish', () => {
  let fetchSpy: jest.SpyInstance;
  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch' as any).mockResolvedValue({
      status: 201,
      ok: true,
      headers: { get: () => '/job/superapp-store-publish/12/' },
      text: async () => '',
    } as any);
  });
  afterEach(() => jest.restoreAllMocks());

  const make = (env: Record<string, string> = {}) => {
    const svc = new JenkinsService({
      get: (k: string, d?: string) =>
        ({
          JENKINS_URL: 'http://jenkins.test',
          CALLBACK_BASE_URL: 'https://app.fintechcenterfsa.com/api',
          RELEASE_CALLBACK_TOKEN: 'cb-token',
          MOBILE_API_BASE_URL: 'https://app.fintechcenterfsa.com/api',
          SUPER_APP_PUB_URL: 'https://app.fintechcenterfsa.com/pub',
          ...env,
        })[k] ?? d,
    } as any);
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    return svc;
  };

  it('passes internal release source and separate store version/build to the store job', async () => {
    const svc = make();
    const result = await svc.triggerStorePublish({
      sourceReleaseVersion: 'v2.0.0',
      sourceReleaseRef: 'b'.repeat(40),
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      platform: 'ANDROID',
      track: 'internal',
    });
    expect(result).toMatchObject({
      success: true,
      message: 'SuperApp store publish pipeline triggered successfully',
    });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe(
      'http://jenkins.test/job/superapp-store-publish/buildWithParameters',
    );
    const body = new URLSearchParams(String(init.body));
    expect(body.get('SOURCE_RELEASE_VERSION')).toBe('v2.0.0');
    expect(body.get('SOURCE_RELEASE_REF')).toBe('b'.repeat(40));
    expect(body.get('STORE_VERSION_NAME')).toBe('1.0.0');
    expect(body.get('STORE_BUILD_NUMBER')).toBe('1');
    expect(body.get('PLATFORM')).toBe('ANDROID');
    expect(body.get('TRACK')).toBe('internal');
    expect(body.get('CALLBACK_URL')).toBe(
      'https://app.fintechcenterfsa.com/api/release-assembly/store-publish-callback',
    );
    expect(body.get('API_BASE_URL')).toBe('https://app.fintechcenterfsa.com/api');
    expect(body.get('PUB_GATEWAY_URL')).toBe('https://app.fintechcenterfsa.com/pub');
  });

  it('refuses non-HTTPS API base URLs for store publishing builds', async () => {
    const svc = make({ MOBILE_API_BASE_URL: 'http://192.168.1.12:3000' });
    const result = await svc.triggerStorePublish({
      sourceReleaseVersion: 'v2.0.0',
      sourceReleaseRef: 'b'.repeat(40),
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      platform: 'ANDROID',
      track: 'internal',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('https://');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses a missing or malformed source release commit SHA', async () => {
    const svc = make();
    const result = await svc.triggerStorePublish({
      sourceReleaseVersion: 'v2.0.0',
      sourceReleaseRef: 'development',
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      platform: 'ANDROID',
      track: 'internal',
    });
    expect(result.success).toBe(false);
    expect(result.message).toContain('40-character');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
