import { JenkinsService } from './jenkins.service';

describe('JenkinsService.triggerSuperAppBuild CODEGEN_MR_IID', () => {
  const make = () =>
    new JenkinsService({
      get: (k: string, d?: string) =>
        ({ JENKINS_URL: 'http://jenkins.test' })[k] ?? d,
    } as any);

  let fetchSpy: jest.SpyInstance;
  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch' as any).mockResolvedValue({
      status: 201,
      ok: true,
      text: async () => '',
    } as any);
    const svc: any = make();
    jest.spyOn(svc, 'getCrumb').mockResolvedValue(null);
  });
  afterEach(() => jest.restoreAllMocks());

  const triggerUrl = async (codegenMrIid?: string) => {
    const svc = make();
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    await svc.triggerSuperAppBuild({ releaseVersion: 'v1', codegenMrIid });
    const call = fetchSpy.mock.calls.find((c) =>
      String(c[0]).includes('buildWithParameters'),
    );
    // Parameters travel in the POST body
    return new URL(`${call![0]}?${call![1]?.body ?? ""}`);
  };

  it('sends CODEGEN_MR_IID when it is digits', async () => {
    expect((await triggerUrl('57')).searchParams.get('CODEGEN_MR_IID')).toBe(
      '57',
    );
  });

  it('omits it when undefined', async () => {
    expect((await triggerUrl()).searchParams.has('CODEGEN_MR_IID')).toBe(false);
  });

  it.each(['abc', '5 7', '1;rm', '', '12345678901'])(
    'omits a non-numeric or oversized value (%p)',
    async (v) => {
      expect((await triggerUrl(v)).searchParams.has('CODEGEN_MR_IID')).toBe(
        false,
      );
    },
  );

  describe('API_BASE_URL', () => {
    const makeWith = (env: Record<string, string>) => {
      const svc = new JenkinsService({
        get: (k: string, d?: string) =>
          ({ JENKINS_URL: 'http://jenkins.test', ...env })[k] ?? d,
      } as any);
      jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
      return svc;
    };
    const url = async (
      svc: JenkinsService,
      buildType?: string,
      apiBaseUrl?: string,
      miniAppSet?: 'test' | 'release',
    ) => {
      await svc.triggerSuperAppBuild({
        releaseVersion: 'v1',
        buildType,
        apiBaseUrl,
        miniAppSet,
      });
      const call = [...fetchSpy.mock.calls]
        .reverse()
        .find((c) => String(c[0]).includes('buildWithParameters'));
      // Parameters travel in the POST body
      return new URL(`${call![0]}?${call![1]?.body ?? ""}`);
    };

    it('sends MOBILE_API_BASE_URL (trailing slash trimmed)', async () => {
      const u = await url(
        makeWith({ MOBILE_API_BASE_URL: 'https://api.example.com/' }),
        'release',
        undefined,
        'release',
      );
      expect(u.searchParams.get('API_BASE_URL')).toBe(
        'https://api.example.com',
      );
    });

    it('allows an http backend for test builds even when compiled in Flutter release mode', async () => {
      const svc = makeWith({
        MOBILE_API_BASE_URL: 'http://192.168.10.28:3000',
      });
      const u = await url(svc, 'release', undefined, 'test');
      expect(u.searchParams.get('API_BASE_URL')).toBe(
        'http://192.168.10.28:3000',
      );
      expect(u.searchParams.has('API_BASE_URL')).toBe(true);
    });

    it('still allows http for debug test builds', async () => {
      const svc = makeWith({ MOBILE_API_BASE_URL: 'http://10.0.2.2:3000' });
      expect(
        (await url(svc, 'debug', undefined, 'test')).searchParams.get(
          'API_BASE_URL',
        ),
      ).toBe('http://10.0.2.2:3000');
    });

    it('requires https for an official release build', async () => {
      const svc = makeWith({
        MOBILE_API_BASE_URL: 'http://192.168.10.28:3000',
      });
      expect(
        (await url(svc, 'release', undefined, 'release')).searchParams.has(
          'API_BASE_URL',
        ),
      ).toBe(false);
    });

    it('allows an explicitly opted-in LAN HTTP backend for an official internal release build', async () => {
      const svc = makeWith({
        MOBILE_API_BASE_URL: 'http://192.168.10.28:3000',
        ALLOW_INSECURE_RELEASE_API_BASE_URL: 'true',
      });
      expect(
        (await url(svc, 'release', undefined, 'release')).searchParams.get(
          'API_BASE_URL',
        ),
      ).toBe('http://192.168.10.28:3000');
    });

    it('still rejects a public HTTP backend for an official release build even when opted in', async () => {
      const svc = makeWith({
        MOBILE_API_BASE_URL: 'http://api.example.com',
        ALLOW_INSECURE_RELEASE_API_BASE_URL: 'true',
      });
      expect(
        (await url(svc, 'release', undefined, 'release')).searchParams.has(
          'API_BASE_URL',
        ),
      ).toBe(false);
    });

    it('omits it when unset or malformed', async () => {
      expect(
        (await url(makeWith({}), 'debug')).searchParams.has('API_BASE_URL'),
      ).toBe(false);
      for (const bad of [
        'javascript:alert(1)',
        'https://a b',
        'https://x";rm',
        'ftp://x',
      ]) {
        expect(
          (await url(makeWith({}), 'debug', bad)).searchParams.has(
            'API_BASE_URL',
          ),
        ).toBe(false);
      }
    });
  });
});

describe('JenkinsService.triggerSuperAppSandboxBuild environment parameters', () => {
  let fetchSpy: jest.SpyInstance;
  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch' as any).mockResolvedValue({
      status: 201,
      ok: true,
      text: async () => '',
    } as any);
  });
  afterEach(() => jest.restoreAllMocks());

  const make = (env: Record<string, string>) => {
    const svc = new JenkinsService({
      get: (k: string, d?: string) =>
        ({ JENKINS_URL: 'http://jenkins.test', ...env })[k] ?? d,
    } as any);
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    return svc;
  };

  const bodyOf = async (svc: JenkinsService) => {
    const res = await svc.triggerSuperAppSandboxBuild();
    expect(res.success).toBe(true);
    const call = fetchSpy.mock.calls.find((c) =>
      String(c[0]).includes('/job/superapp-sandbox-build/buildWithParameters'),
    );
    return new URLSearchParams(String(call![1]?.body ?? ''));
  };

  it('passes local callback, token, Nexus, and HTTP API base for dev sandbox builds', async () => {
    const body = await bodyOf(
      make({
        ENVIRONMENT: 'DEV',
        CALLBACK_BASE_URL: 'http://host.docker.internal:3000/api',
        RELEASE_CALLBACK_TOKEN: 'local-token',
        MOBILE_API_BASE_URL: 'http://192.168.1.6:3000/',
        SUPER_APP_PUB_URL: 'https://192.168.1.6:8443/repository/pub-group',
        JENKINS_NEXUS_URL: 'http://host.docker.internal:8081',
      }),
    );
    expect(body.get('CALLBACK_URL')).toBe(
      'http://host.docker.internal:3000/api/release-assembly/build-callback',
    );
    expect(body.get('CALLBACK_TOKEN')).toBe('local-token');
    expect(body.get('API_BASE_URL')).toBe('http://192.168.1.6:3000');
    expect(body.get('NEXUS_URL')).toBe('http://host.docker.internal:8081');
    expect(body.has('PUB_GATEWAY_URL')).toBe(false);
  });

  it('passes production HTTPS API and pub gateway with the callback token', async () => {
    const body = await bodyOf(
      make({
        ENVIRONMENT: 'PROD',
        CALLBACK_BASE_URL: 'https://app.fintechcenterfsa.com/api',
        RELEASE_CALLBACK_TOKEN: 'prod-token',
        MOBILE_API_BASE_URL: 'https://app.fintechcenterfsa.com/api',
        SUPER_APP_PUB_URL: 'https://app.fintechcenterfsa.com/pub',
        JENKINS_NEXUS_URL: 'https://app.fintechcenterfsa.com/nexus',
      }),
    );
    expect(body.get('CALLBACK_URL')).toBe(
      'https://app.fintechcenterfsa.com/api/release-assembly/build-callback',
    );
    expect(body.get('CALLBACK_TOKEN')).toBe('prod-token');
    expect(body.get('API_BASE_URL')).toBe('https://app.fintechcenterfsa.com/api');
    expect(body.get('PUB_GATEWAY_URL')).toBe('https://app.fintechcenterfsa.com/pub');
    expect(body.get('NEXUS_URL')).toBe('https://app.fintechcenterfsa.com/nexus');
  });

  it('refuses to trigger without the callback token instead of causing a Jenkins 401', async () => {
    const svc = make({
      ENVIRONMENT: 'DEV',
      CALLBACK_BASE_URL: 'http://host.docker.internal:3000/api',
    });
    const res = await svc.triggerSuperAppSandboxBuild();
    expect(res.success).toBe(false);
    expect(res.message).toContain('RELEASE_CALLBACK_TOKEN');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('JenkinsService.triggerMiniAppValidation modular pipelines', () => {
  const make = () =>
    new JenkinsService({
      get: (k: string, d?: string) =>
        ({
          JENKINS_URL: 'http://jenkins.test',
          BACKEND_URL: 'http://backend.test',
        })[k] ?? d,
    } as any);

  let fetchSpy: jest.SpyInstance;
  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch' as any).mockResolvedValue({
      status: 201,
      ok: true,
      text: async () => '',
    } as any);
  });
  afterEach(() => jest.restoreAllMocks());

  it('keeps secrets out of the URL and the logs: parameters go in the POST body', async () => {
    const svc = new JenkinsService({
      get: (k: string, d?: string) =>
        ({ JENKINS_URL: 'http://jenkins.test', RELEASE_CALLBACK_TOKEN: 'cb-secret' } as Record<string, string>)[k] ?? d,
    } as any);
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    const log = jest.spyOn((svc as any).logger, 'log').mockImplementation();
    await svc.triggerMiniAppValidation({
      miniAppId: 'app-1',
      integrationMethod: 'FLUTTER_PACKAGE',
      gitAccessToken: 'git-secret',
    });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe('http://jenkins.test/job/miniapp-validation-flutter-package/buildWithParameters');
    const body = new URLSearchParams(String(init.body));
    // The token comes from ConfigService, the same source the callback guard checks
    expect(body.get('CALLBACK_TOKEN')).toBe('cb-secret');
    // Git credentials are never Jenkins parameters (shown on every build page): the
    // pipeline fetches them from SCAN_SOURCE_URL with the short-lived ticket
    expect(body.get('GIT_ACCESS_TOKEN')).toBe('');
    expect(body.get('GIT_DEPLOY_KEY')).toBe('');
    expect(body.get('SCAN_SOURCE_URL')).toMatch(/\/api\/integrations\/validation\/scan-source\/app-1$/);
    expect(body.get('SCAN_TICKET')).toMatch(/^live\.\d+\./);
    expect(String(init.body)).not.toContain('git-secret');
    const logged = log.mock.calls.map((c) => String(c[0])).join(' ');
    expect(logged).not.toContain('cb-secret');
    expect(logged).not.toContain('git-secret');
  });

  it('passes the environment-specific pub gateway to validation jobs for local scans', async () => {
    const svc = new JenkinsService({
      get: (k: string, d?: string) =>
        ({
          JENKINS_URL: 'http://jenkins.test',
          ENVIRONMENT: 'DEV',
          SUPER_APP_PUB_URL: 'https://192.168.10.28:8443/repository/pub-group/',
        } as Record<string, string>)[k] ?? d,
    } as any);
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    const res = await svc.triggerPackageValidation({
      miniAppId: 'app-pkg-1',
      packageName: 'fsa_hr_miniapp',
    });
    expect(res.success).toBe(true);
    const [, init] = fetchSpy.mock.calls[0];
    const body = new URLSearchParams(String(init.body));
    expect(body.get('PUB_GATEWAY_URL')).toBe(
      'https://192.168.10.28:8443/repository/pub-group',
    );
  });

  it('routes WEBVIEW integration method to miniapp-validation-webview job', async () => {
    const svc = make();
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    const res = await svc.triggerWebViewValidation({
      miniAppId: 'app-web-1',
      targetUrl: 'https://example.com',
    });
    expect(res.success).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0];
    const callUrl = `${url}?${init?.body ?? ""}`;
    expect(callUrl).toContain(
      '/job/miniapp-validation-webview/buildWithParameters',
    );
    expect(callUrl).toContain('MINIAPP_ID=app-web-1');
    expect(callUrl).toContain('INTEGRATION_METHOD=WEBVIEW');
  });

  it('routes FLUTTER_PACKAGE integration method to miniapp-validation-flutter-package job', async () => {
    const svc = make();
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    const res = await svc.triggerPackageValidation({
      miniAppId: 'app-pkg-1',
      packageName: 'test_pkg',
    });
    expect(res.success).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0];
    const callUrl = `${url}?${init?.body ?? ""}`;
    expect(callUrl).toContain(
      '/job/miniapp-validation-flutter-package/buildWithParameters',
    );
    expect(callUrl).toContain('PACKAGE_NAME=test_pkg');
  });

  it('routes NATIVE_SDK integration method to miniapp-validation-native-sdk job', async () => {
    const svc = make();
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    const res = await svc.triggerNativeSdkValidation({
      miniAppId: 'app-sdk-1',
      packageName: 'PaymentSdk',
    });
    expect(res.success).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0];
    const callUrl = `${url}?${init?.body ?? ""}`;
    expect(callUrl).toContain(
      '/job/miniapp-validation-native-sdk/buildWithParameters',
    );
    expect(callUrl).toContain('INTEGRATION_METHOD=NATIVE_SDK');
  });

  it('routes DEEP_LINK integration method to miniapp-validation-deep-link job', async () => {
    const svc = make();
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
    const res = await svc.triggerDeepLinkValidation({
      miniAppId: 'app-link-1',
      urlScheme: 'myapp://',
    });
    expect(res.success).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0];
    const callUrl = `${url}?${init?.body ?? ""}`;
    expect(callUrl).toContain(
      '/job/miniapp-validation-deep-link/buildWithParameters',
    );
    expect(callUrl).toContain('URL_SCHEME=myapp%3A%2F%2F');
  });

  it('automatically falls back to master miniapp-validation job when dedicated job returns 404', async () => {
    const svc = make();
    jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);

    // First call returns 404 (job not found), second call returns 201 (master job found)
    fetchSpy
      .mockResolvedValueOnce({
        status: 404,
        ok: false,
        text: async () => 'Job not found',
      } as any)
      .mockResolvedValueOnce({
        status: 201,
        ok: true,
        text: async () => 'Created',
      } as any);

    const res = await svc.triggerMiniAppValidation({
      miniAppId: 'app-fallback-1',
      integrationMethod: 'WEBVIEW',
      targetUrl: 'https://example.com',
    });

    expect(res.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      '/job/miniapp-validation-webview/buildWithParameters',
    );
    expect(String(fetchSpy.mock.calls[1][0])).toContain(
      '/job/miniapp-validation/buildWithParameters',
    );
  });

  describe('triggerSuperAppBuild Job Routing', () => {
    it('routes release build (miniAppSet=release) to superapp-release-build', async () => {
      const svc = make();
      jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
      await svc.triggerSuperAppBuild({
        releaseVersion: 'v1.0.0',
        buildType: 'release',
        miniAppSet: 'release',
      });
      const call = fetchSpy.mock.calls.find((c) =>
        String(c[0]).includes('buildWithParameters'),
      );
      expect(String(call![0])).toContain('/job/superapp-release-build/buildWithParameters');
    });

    it('routes test build (miniAppSet=test) to superapp-test-build', async () => {
      const svc = make();
      jest.spyOn(svc as any, 'getCrumb').mockResolvedValue(null);
      await svc.triggerSuperAppBuild({
        releaseVersion: 'v0.2.1',
        buildType: 'debug',
        miniAppSet: 'test',
      });
      const call = fetchSpy.mock.calls.find((c) =>
        String(c[0]).includes('buildWithParameters'),
      );
      expect(String(call![0])).toContain('/job/superapp-test-build/buildWithParameters');
    });
  });
});
