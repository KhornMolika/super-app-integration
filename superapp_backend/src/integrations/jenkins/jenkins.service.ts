import { ScanScope, signScanTicket } from '../validation/scan-source-ticket';
import { isProductionRuntime } from '../../common/utils/environment.util';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  queuedMiniAppId,
  type JenkinsQueueView,
} from '../../miniapps/helpers/scan-wait';

@Injectable()
export class JenkinsService {
  private readonly logger = new Logger(JenkinsService.name);
  private readonly jenkinsUrl: string;
  private readonly jenkinsUser: string;
  private readonly jenkinsApiToken: string;
  private readonly callbackBaseUrl: string;
  private readonly superAppRepoUrl: string;
  private readonly superAppBranch: string;
  private readonly sandboxBaseHref: string;
  private readonly sandboxBuildMode: string;
  private readonly jenkinsNexusUrl: string;

  /** Public API URL baked into the mobile app build (Flutter --dart-define=API_BASE_URL). */
  private readonly mobileApiBaseUrl: string;
  /**
   * Local-development opt-in: official internal release builds normally require
   * an https API URL, but a local LAN backend behind an HTTP private address
   * can be used when this flag is explicitly enabled.
   */
  private readonly allowInsecureReleaseApiBaseUrl: boolean;

  constructor(private readonly configService: ConfigService) {
    this.mobileApiBaseUrl = (
      this.configService.get<string>('MOBILE_API_BASE_URL') || ''
    ).trim();
    this.allowInsecureReleaseApiBaseUrl =
      String(
        this.configService.get<string>(
          'ALLOW_INSECURE_RELEASE_API_BASE_URL',
        ) || '',
      )
        .trim()
        .toLowerCase() === 'true';
    this.jenkinsUrl = this.configService
      .get<string>('JENKINS_URL', 'http://localhost:8085')
      .replace(/\/$/, '');
    this.jenkinsUser = this.configService.get<string>('JENKINS_USER') || '';
    this.jenkinsApiToken =
      this.configService.get<string>('JENKINS_API_TOKEN') ||
      this.configService.get<string>('JENKINS_PASSWORD') ||
      '';
    this.callbackBaseUrl = this.configService
      .get<string>('CALLBACK_BASE_URL', 'http://host.docker.internal:3000')
      .replace(/\/$/, '');

    this.superAppRepoUrl =
      this.configService.get<string>('MOBILE_GIT_REPO_URL') ||
      'https://git.fintechcenterfsa.com/frontend/super-app.git';
    this.superAppBranch =
      this.configService.get<string>('MOBILE_GIT_BRANCH') || 'main';
    const configuredBaseHref = this.configService.get<string>(
      'SUPERAPP_SANDBOX_BASE_HREF',
    );
    const configuredSandboxUrl = this.configService.get<string>(
      'SUPERAPP_SANDBOX_URL',
    );
    this.sandboxBaseHref =
      configuredBaseHref ||
      (configuredSandboxUrl
        ? configuredSandboxUrl.replace(/index\.html$/, '').replace(/\/?$/, '/')
        : '/superapp-sandbox/');
    this.sandboxBuildMode = this.configService.get<string>(
      'SUPERAPP_SANDBOX_BUILD_MODE',
      'release',
    );
    this.jenkinsNexusUrl = this.configService.get<string>(
      'JENKINS_NEXUS_URL',
      'http://host.docker.internal:8081',
    );
  }

  /**
   * Constructs a sanitized callback URL ensuring no duplicate /api/api/ prefix,
   * working seamlessly across local (http://host.docker.internal:3000) and
   * production (https://app.fintechcenterfsa.com/api or https://app.fintechcenterfsa.com).
   */
  private getCallbackUrl(endpointPath: string): string {
    const rawBase = this.callbackBaseUrl || 'http://host.docker.internal:3000';
    const base = rawBase.replace(/\/api\/?$/, '').replace(/\/+$/, '');
    const cleanEndpoint = endpointPath.replace(/^\/?(api\/)?/, '');
    return `${base}/api/${cleanEndpoint}`;
  }

  /**
   * The shared secret Jenkins sends back as x-callback-token. Read like
   * CallbackTokenGuard reads it, so both always agree.
   */
  private callbackToken(): string {
    const token = (this.configService.get<string>('RELEASE_CALLBACK_TOKEN') || '').trim();
    if (!token) {
      this.logger.warn(
        'RELEASE_CALLBACK_TOKEN is not set: Jenkins results will be refused in production (the scan or build stays RUNNING).',
      );
    }
    return token;
  }

  private getAuthHeader(): string | null {
    const user =
      this.configService.get<string>('JENKINS_USER') ||
      process.env.JENKINS_USER ||
      this.jenkinsUser;
    const token =
      this.configService.get<string>('JENKINS_API_TOKEN') ||
      this.configService.get<string>('JENKINS_PASSWORD') ||
      process.env.JENKINS_API_TOKEN ||
      this.jenkinsApiToken;
    if (user && token) {
      const credentials = Buffer.from(`${user}:${token}`).toString('base64');
      return `Basic ${credentials}`;
    }
    return null;
  }

  /**
   * Fetches a CSRF Crumb from Jenkins if required
   */
  private async getCrumb(): Promise<{
    headerName: string;
    crumb: string;
    cookie?: string;
  } | null> {
    try {
      const headers: Record<string, string> = {};
      const authHeader = this.getAuthHeader();
      if (authHeader) headers['Authorization'] = authHeader;

      const res = await fetch(`${this.jenkinsUrl}/crumbIssuer/api/json`, {
        headers,
      });
      if (!res.ok) {
        return null;
      }
      const data = await res.json();
      const cookie = res.headers.get('set-cookie')?.split(';')[0];
      return {
        headerName: data.crumbRequestField || 'Jenkins-Crumb',
        crumb: data.crumb,
        cookie,
      };
    } catch (e: any) {
      this.logger.debug(
        `Crumb issuer check skipped or unavailable: ${e.message}`,
      );
      return null;
    }
  }

  /**
   * Universal parameterized pipeline trigger for all MiniApp integration methods
   * (WEBVIEW, FLUTTER_PACKAGE, NATIVE_SDK, DEEP_LINK)
   */
  async triggerMiniAppValidation(options: {
    miniAppId: string;
    integrationMethod:
      'WEBVIEW' | 'FLUTTER_PACKAGE' | 'NATIVE_SDK' | 'DEEP_LINK';
    checks?: string[];
    targetUrl?: string;
    urlScheme?: string;
    appStoreUrl?: string;
    playStoreUrl?: string;
    allowedDomains?: string[];
    packageName?: string;
    version?: string;
    integrationType?: 'ARTIFACT' | 'SOURCE_CODE';
    sourceStoragePath?: string;
    repoUrl?: string;
    commitSha?: string;
    gitProvider?: string;
    allowedCapabilities?: string[];
    requiredCapabilities?: string[];
    allowLocal?: boolean;
    isPrivateRepo?: boolean;
    gitAuthMethod?: string;
    gitAccessToken?: string;
    deployKey?: string;
    jobName?: string;
    /** Which config is scanned: the live one or the new version under review. */
    scanScope?: ScanScope;
  }): Promise<{ success: boolean; message: string }> {
    const callbackUrl = this.getCallbackUrl(
      '/integrations/validation/callback',
    );
    const allowedDomainsStr = (options.allowedDomains || []).join(',');
    const allowedCapsStr = (options.allowedCapabilities || []).join(',');
    const requiredCapsStr = (options.requiredCapabilities || []).join(',');
    const checksStr = (options.checks || []).join(',');
    const allowLocalStr = options.allowLocal ? 'true' : 'false';
    const isProd = isProductionRuntime(
      process.env,
      this.configService.get<string>('ENVIRONMENT'),
    );

    const params = new URLSearchParams({
      MINIAPP_ID: options.miniAppId,
      INTEGRATION_METHOD: options.integrationMethod,
      CHECKS: checksStr,
      TARGET_URL: options.targetUrl || '',
      URL_SCHEME: options.urlScheme || '',
      APP_STORE_URL: options.appStoreUrl || '',
      PLAY_STORE_URL: options.playStoreUrl || '',
      ALLOWED_DOMAINS: allowedDomainsStr,
      PACKAGE_NAME: options.packageName || '',
      VERSION: options.version || '1.0.0',
      INTEGRATION_TYPE: options.integrationType || 'ARTIFACT',
      SOURCE_STORAGE_PATH: options.sourceStoragePath || '',
      REPO_URL: options.repoUrl || '',
      COMMIT_SHA: options.commitSha || 'main',
      GIT_PROVIDER: options.gitProvider || 'GITHUB',
      ALLOWED_CAPABILITIES: allowedCapsStr,
      REQUIRED_CAPABILITIES: requiredCapsStr,
      IS_PRIVATE_REPO: options.isPrivateRepo ? 'true' : 'false',
      GIT_AUTH_METHOD:
        options.gitAuthMethod ||
        (options.isPrivateRepo ? 'deploy_key' : 'none'),
      // Never as parameters: Jenkins shows them on every build page. The pipeline
      // fetches the Git access from SCAN_SOURCE_URL with the ticket below.
      GIT_ACCESS_TOKEN: '',
      GIT_DEPLOY_KEY: '',
      // The archive (MinIO) or Git access of this mini app, through the backend:
      // Jenkins needs no MinIO address or credentials
      SCAN_SOURCE_URL: this.getCallbackUrl(`/integrations/validation/scan-source/${options.miniAppId}`),
      SCAN_TICKET: signScanTicket(options.miniAppId, options.scanScope || 'live'),
      CALLBACK_URL: callbackUrl,
      // Validation results are trusted to mark a scan PASSED: authenticate them
      CALLBACK_TOKEN: this.callbackToken(),
      ALLOW_LOCAL: allowLocalStr,
    });

    // The scan pipeline runs `dart pub token add "$PUB_GATEWAY_URL"` and
    // resolves published mini-app packages from the environment-specific pub
    // gateway. Pass it explicitly so dev/LAN scans do not fall back to the
    // production gateway or a stale previous build parameter.
    const pubGatewayUrl = (
      this.configService.get<string>('SUPER_APP_PUB_URL') || ''
    )
      .trim()
      .replace(/\/+$/, '');
    const validPubGateway =
      /^https?:\/\/[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._~%/-]*)?$/.test(
        pubGatewayUrl,
      ) && (!isProd || pubGatewayUrl.startsWith('https://'));
    if (validPubGateway) params.set('PUB_GATEWAY_URL', pubGatewayUrl);

    const methodJobMap: Record<string, string> = {
      WEBVIEW: 'miniapp-validation-webview',
      FLUTTER_PACKAGE: 'miniapp-validation-flutter-package',
      NATIVE_SDK: 'miniapp-validation-native-sdk',
      DEEP_LINK: 'miniapp-validation-deep-link',
    };

    const targetJob =
      options.jobName ||
      methodJobMap[options.integrationMethod] ||
      'miniapp-validation';

    const executeTrigger = async (
      job: string,
    ): Promise<{ success: boolean; message: string; notFound?: boolean }> => {
      const triggerUrl = `${this.jenkinsUrl}/job/${job}/buildWithParameters`;
      this.logger.log(
        `Triggering Jenkins job "${job}" (${options.integrationMethod}): ${triggerUrl}`,
      );

      const headers: Record<string, string> = {
        'Content-Type': 'application/x-www-form-urlencoded',
      };

      const authHeader = this.getAuthHeader();
      if (authHeader) {
        headers['Authorization'] = authHeader;
      }

      const crumbData = await this.getCrumb();
      if (crumbData) {
        headers[crumbData.headerName] = crumbData.crumb;
        if (crumbData.cookie) {
          headers['Cookie'] = crumbData.cookie;
        }
      }

      const response = await fetch(triggerUrl, {
        method: 'POST',
        headers,
        body: params.toString(),
      });

      if (response.status === 201 || response.status === 200) {
        this.logger.log(
          `Jenkins job "${job}" triggered successfully for ${options.integrationMethod} MiniApp ${options.miniAppId}`,
        );
        return {
          success: true,
          message: `Jenkins ${job} pipeline triggered successfully`,
        };
      }

      if (response.status === 404) {
        return {
          success: false,
          notFound: true,
          message: `Jenkins job "${job}" not found (HTTP 404)`,
        };
      }

      const responseBody = await response.text();
      this.logger.warn(
        `Jenkins trigger for "${job}" returned HTTP ${response.status}: ${responseBody.substring(0, 300)}`,
      );
      return {
        success: false,
        message: `Jenkins returned HTTP ${response.status}: ${responseBody.substring(0, 150)}`,
      };
    };

    try {
      const result = await executeTrigger(targetJob);
      if (result.success) {
        return result;
      }

      // If dedicated job was not found on Jenkins (404), fall back to the monolithic orchestrator pipeline
      if (result.notFound && targetJob !== 'miniapp-validation') {
        this.logger.warn(
          `Dedicated Jenkins job "${targetJob}" not found (HTTP 404). Falling back to master "miniapp-validation" pipeline.`,
        );
        const fallbackResult = await executeTrigger('miniapp-validation');
        return fallbackResult;
      }

      return result;
    } catch (err: any) {
      this.logger.error(
        `Failed to trigger Jenkins pipeline (${targetJob}): ${err.message}`,
      );
      return {
        success: false,
        message: `Could not connect to Jenkins: ${err.message}`,
      };
    }
  }

  /**
   * Triggers the miniapp-validation parameterized pipeline in Jenkins for WebViews
   */
  async triggerWebViewValidation(options: {
    miniAppId: string;
    targetUrl: string;
    allowedDomains?: string[];
    allowLocal?: boolean;
    checks?: string[];
  }): Promise<{ success: boolean; message: string }> {
    return this.triggerMiniAppValidation({
      miniAppId: options.miniAppId,
      integrationMethod: 'WEBVIEW',
      targetUrl: options.targetUrl,
      allowedDomains: options.allowedDomains,
      allowLocal: options.allowLocal,
      checks: options.checks,
    });
  }

  /**
   * Triggers the miniapp-validation parameterized pipeline in Jenkins for Flutter Packages
   */
  async triggerPackageValidation(options: {
    miniAppId: string;
    packageName?: string;
    version?: string;
    integrationType?: 'ARTIFACT' | 'SOURCE_CODE';
    sourceStoragePath?: string;
    repoUrl?: string;
    commitSha?: string;
    gitProvider?: string;
    allowedCapabilities?: string[];
    requiredCapabilities?: string[];
    checks?: string[];
    isPrivateRepo?: boolean;
    gitAuthMethod?: string;
    gitAccessToken?: string;
    deployKey?: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.triggerMiniAppValidation({
      miniAppId: options.miniAppId,
      integrationMethod: 'FLUTTER_PACKAGE',
      packageName: options.packageName,
      version: options.version,
      integrationType: options.integrationType,
      sourceStoragePath: options.sourceStoragePath,
      repoUrl: options.repoUrl,
      commitSha: options.commitSha,
      gitProvider: options.gitProvider,
      allowedCapabilities: options.allowedCapabilities,
      requiredCapabilities: options.requiredCapabilities,
      checks: options.checks,
      isPrivateRepo: options.isPrivateRepo,
      gitAuthMethod: options.gitAuthMethod,
      gitAccessToken: options.gitAccessToken,
      deployKey: options.deployKey,
    });
  }

  /**
   * Triggers the miniapp-validation parameterized pipeline in Jenkins for Native SDKs
   */
  async triggerNativeSdkValidation(options: {
    miniAppId: string;
    packageName?: string;
    version?: string;
    integrationType?: 'ARTIFACT' | 'SOURCE_CODE';
    sourceStoragePath?: string;
    repoUrl?: string;
    commitSha?: string;
    allowedCapabilities?: string[];
    requiredCapabilities?: string[];
    checks?: string[];
  }): Promise<{ success: boolean; message: string }> {
    return this.triggerMiniAppValidation({
      miniAppId: options.miniAppId,
      integrationMethod: 'NATIVE_SDK',
      packageName: options.packageName,
      version: options.version,
      integrationType: options.integrationType,
      sourceStoragePath: options.sourceStoragePath,
      repoUrl: options.repoUrl,
      commitSha: options.commitSha,
      allowedCapabilities: options.allowedCapabilities,
      requiredCapabilities: options.requiredCapabilities,
      checks: options.checks,
    });
  }

  /**
   * Triggers the miniapp-validation parameterized pipeline in Jenkins for Deep Links
   */
  async triggerDeepLinkValidation(options: {
    miniAppId: string;
    urlScheme: string;
    appStoreUrl?: string;
    playStoreUrl?: string;
    targetUrl?: string;
    allowedDomains?: string[];
    allowedCapabilities?: string[];
    requiredCapabilities?: string[];
    checks?: string[];
  }): Promise<{ success: boolean; message: string }> {
    return this.triggerMiniAppValidation({
      miniAppId: options.miniAppId,
      integrationMethod: 'DEEP_LINK',
      urlScheme: options.urlScheme,
      appStoreUrl: options.appStoreUrl,
      targetUrl: options.targetUrl,
      allowedDomains: options.allowedDomains,
      allowedCapabilities: options.allowedCapabilities,
      requiredCapabilities: options.requiredCapabilities,
      checks: options.checks,
      ...({ playStoreUrl: options.playStoreUrl } as any),
    });
  }

  /** Loopback/LAN hosts that are never a production endpoint. */
  private isPrivateOrLocalHost(url: string): boolean {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host === '10.0.2.2' ||
        host === 'host.docker.internal' ||
        host.endsWith('.local') ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
      );
    } catch {
      return false;
    }
  }

  /**
   * Triggers the superapp-test-build parameterized pipeline in Jenkins
   */
  async triggerSuperAppBuild(options: {
    appName?: string;
    releaseVersion: string;
    buildType?: string;
    nexusUrl?: string;
    /** GitLab merge request number of the native-SDK codegen MR (digits only), for release notes. */
    codegenMrIid?: string;
    /** Overrides MOBILE_API_BASE_URL: backend URL the built app talks to. */
    apiBaseUrl?: string;
    /**
     * Which mini apps the build bundles (build-inclusion.ts), separate from the
     * Flutter build mode: test = live, under test and building; release = live only.
     */
    miniAppSet?: 'test' | 'release';
  }): Promise<{ success: boolean; message: string; queueId?: number }> {
    const isRelease = options.miniAppSet === 'release';
    const jobName = isRelease
      ? (this.configService.get<string>('JENKINS_RELEASE_BUILD_JOB') ||
         process.env.JENKINS_RELEASE_BUILD_JOB ||
         'superapp-release-build')
      : (this.configService.get<string>('JENKINS_TEST_BUILD_JOB') ||
         process.env.JENKINS_TEST_BUILD_JOB ||
         'superapp-test-build');
    const callbackUrl = this.getCallbackUrl('/release-assembly/build-callback');
    const buildType = options.buildType || 'release';
    const appName = options.appName || 'superapp';
    const nexusUrl = options.nexusUrl || this.jenkinsNexusUrl;

    const callbackToken = this.callbackToken();
    const nexusUser = process.env.NEXUS_ADMIN_USER || 'admin';
    const nexusPassword =
      this.configService.get<string>('NEXUS_ADMIN_PASSWORD') ||
      process.env.NEXUS_ADMIN_PASSWORD ||
      process.env.NEXUS_PASSWORD ||
      '';

    const params = new URLSearchParams({
      APP_NAME: appName,
      RELEASE_VERSION: options.releaseVersion,
      BUILD_TYPE: buildType,
      CALLBACK_URL: callbackUrl,
      NEXUS_URL: nexusUrl,
      CALLBACK_TOKEN: callbackToken,
      NEXUS_USER: nexusUser,
      NEXUS_PASSWORD: nexusPassword,
      MINIAPP_SET: options.miniAppSet === 'release' ? 'release' : 'test',
    });
    // Backend URL baked into the app. Test builds may be compiled in Flutter
    // release mode but are still non-production: allow an HTTP LAN/local
    // backend (Jenkins adds ALLOW_CLEARTEXT=true). An official release build
    // requires HTTPS, except for an explicitly opted-in local/private-network
    // HTTP backend (ALLOW_INSECURE_RELEASE_API_BASE_URL=true) used for internal
    // release testing; production never sets that flag.
    const apiBaseUrl = (options.apiBaseUrl ?? this.mobileApiBaseUrl).trim();
    if (apiBaseUrl) {
      const httpsOk = apiBaseUrl.startsWith('https://');
      const optedInLocalHttp =
        this.allowInsecureReleaseApiBaseUrl &&
        apiBaseUrl.startsWith('http://') &&
        this.isPrivateOrLocalHost(apiBaseUrl);
      const ok =
        /^https?:\/\/[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._~%/-]*)?$/.test(
          apiBaseUrl,
        ) &&
        (!isRelease || httpsOk || optedInLocalHttp);
      if (ok) params.set('API_BASE_URL', apiBaseUrl.replace(/\/+$/, ''));
      else {
        this.logger.warn(
          `Ignoring invalid MOBILE_API_BASE_URL for a ${isRelease ? 'production release' : 'test'} build (must be http(s) URL; https is required for production releases, or private-network http with ALLOW_INSECURE_RELEASE_API_BASE_URL=true)`,
        );
      }
    } else if (buildType === 'release') {
      this.logger.warn(
        'MOBILE_API_BASE_URL is not set: the release-mode app build will default to its built-in backend URL',
      );
    }
    // Only sent when known; the Jenkinsfile defaults it to '' and accepts digits only.
    if (options.codegenMrIid && /^\d{1,9}$/.test(options.codegenMrIid)) {
      params.set('CODEGEN_MR_IID', options.codegenMrIid);
    }

    const triggerUrl = `${this.jenkinsUrl}/job/${jobName}/buildWithParameters`;
    this.logger.log(
      `Triggering Jenkins SuperApp build pipeline: ${triggerUrl}`,
    );

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/x-www-form-urlencoded',
      };

      const authHeader = this.getAuthHeader();
      if (authHeader) {
        headers['Authorization'] = authHeader;
      }

      const crumbData = await this.getCrumb();
      if (crumbData) {
        headers[crumbData.headerName] = crumbData.crumb;
        if (crumbData.cookie) {
          headers['Cookie'] = crumbData.cookie;
        }
      }

      const response = await fetch(triggerUrl, {
        method: 'POST',
        headers,
        body: params.toString(),
      });

      if (response.status === 201 || response.status === 200) {
        // Jenkins answers with the queue item of exactly this build (Location: .../queue/item/<id>/)
        const queueMatch = /\/queue\/item\/(\d+)\/?$/.exec(response.headers?.get?.('location') || '');
        const queueId = queueMatch ? Number(queueMatch[1]) : undefined;
        this.logger.log(
          `Jenkins job "${jobName}" triggered successfully for release ${options.releaseVersion}` +
            (queueId ? ` (queue item ${queueId})` : ''),
        );
        return {
          success: true,
          message: 'SuperApp build pipeline triggered successfully',
          queueId,
        };
      }

      const responseBody = await response.text();
      this.logger.warn(
        `Jenkins trigger returned HTTP ${response.status}: ${responseBody.substring(0, 300)}`,
      );
      return {
        success: false,
        message: `Jenkins returned HTTP ${response.status}: ${responseBody.substring(0, 150)}`,
      };
    } catch (err: any) {
      this.logger.error(`Failed to trigger Jenkins build: ${err.message}`);
      return {
        success: false,
        message: `Could not connect to Jenkins: ${err.message}`,
      };
    }
  }

  /**
   * Triggers the superapp-store-publish pipeline for a verified official
   * release. The store marketing version and store build number are passed
   * separately from the internal release tag so `--build-name` and
   * `--build-number` can be set on the Flutter build.
   */
  async triggerStorePublish(options: {
    appName?: string;
    sourceReleaseVersion: string;
    sourceReleaseRef: string;
    storeVersionName: string;
    storeBuildNumber: number;
    platform: 'ANDROID' | 'IOS';
    track: string;
  }): Promise<{ success: boolean; message: string; queueId?: number }> {
    const jobName =
      this.configService.get<string>('JENKINS_STORE_PUBLISH_JOB') ||
      process.env.JENKINS_STORE_PUBLISH_JOB ||
      'superapp-store-publish';
    const callbackUrl = this.getCallbackUrl(
      '/release-assembly/store-publish-callback',
    );
    const apiBaseUrl = this.mobileApiBaseUrl.trim().replace(/\/+$/, '');
    if (
      !/^https:\/\/[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._~%/-]*)?$/.test(
        apiBaseUrl,
      )
    ) {
      return {
        success: false,
        message:
          'MOBILE_API_BASE_URL must be an https:// URL for store publishing builds.',
      };
    }
    const sourceReleaseRef = String(options.sourceReleaseRef || '').trim();
    if (!/^[0-9a-f]{40}$/i.test(sourceReleaseRef)) {
      return {
        success: false,
        message:
          'A 40-character source release commit SHA is required for store publishing builds.',
      };
    }

    const params = new URLSearchParams({
      APP_NAME: options.appName || 'superapp',
      SOURCE_RELEASE_VERSION: options.sourceReleaseVersion,
      SOURCE_RELEASE_REF: sourceReleaseRef,
      STORE_VERSION_NAME: options.storeVersionName,
      STORE_BUILD_NUMBER: String(options.storeBuildNumber),
      PLATFORM: options.platform,
      TRACK: options.track,
      CALLBACK_URL: callbackUrl,
      CALLBACK_TOKEN: this.callbackToken(),
      NEXUS_URL: this.jenkinsNexusUrl,
      NEXUS_USER: process.env.NEXUS_ADMIN_USER || 'admin',
      NEXUS_PASSWORD:
        this.configService.get<string>('NEXUS_ADMIN_PASSWORD') ||
        process.env.NEXUS_ADMIN_PASSWORD ||
        process.env.NEXUS_PASSWORD ||
        '',
      API_BASE_URL: apiBaseUrl,
    });
    const pubGatewayUrl = (
      this.configService.get<string>('SUPER_APP_PUB_URL') || ''
    )
      .trim()
      .replace(/\/+$/, '');
    if (
      /^https?:\/\/[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._~%/-]*)?$/.test(
        pubGatewayUrl,
      )
    ) {
      params.set('PUB_GATEWAY_URL', pubGatewayUrl);
    }

    const triggerUrl = `${this.jenkinsUrl}/job/${jobName}/buildWithParameters`;
    this.logger.log(
      `Triggering Jenkins SuperApp store publish pipeline: ${triggerUrl}`,
    );

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/x-www-form-urlencoded',
      };
      const authHeader = this.getAuthHeader();
      if (authHeader) headers['Authorization'] = authHeader;
      const crumbData = await this.getCrumb();
      if (crumbData) {
        headers[crumbData.headerName] = crumbData.crumb;
        if (crumbData.cookie) headers['Cookie'] = crumbData.cookie;
      }

      const response = await fetch(triggerUrl, {
        method: 'POST',
        headers,
        body: params.toString(),
      });
      if (response.status === 201 || response.status === 200) {
        const queueMatch = /\/queue\/item\/(\d+)\/?$/.exec(
          response.headers?.get?.('location') || '',
        );
        const queueId = queueMatch ? Number(queueMatch[1]) : undefined;
        this.logger.log(
          `Jenkins job "${jobName}" triggered successfully for store ${options.storeVersionName} (${options.storeBuildNumber}) on ${options.platform}` +
            (queueId ? ` (queue item ${queueId})` : ''),
        );
        return {
          success: true,
          message: 'SuperApp store publish pipeline triggered successfully',
          queueId,
        };
      }
      const responseBody = await response.text();
      this.logger.warn(
        `Jenkins store publish trigger returned HTTP ${response.status}: ${responseBody.substring(0, 300)}`,
      );
      return {
        success: false,
        message: `Jenkins returned HTTP ${response.status}: ${responseBody.substring(15)}`,
      };
    } catch (err: any) {
      this.logger.error(
        `Failed to trigger Jenkins store publish build: ${err.message}`,
      );
      return {
        success: false,
        message: `Could not connect to Jenkins: ${err.message}`,
      };
    }
  }

  /**
   * Triggers the superapp-sandbox-build parameterized pipeline in Jenkins
   */
  async triggerSuperAppSandboxBuild(options?: {
    branch?: string;
    baseHref?: string;
    buildMode?: string;
    publishToNexus?: boolean;
    repoUrl?: string;
    nexusUrl?: string;
    apiBaseUrl?: string;
    pubGatewayUrl?: string;
  }): Promise<{ success: boolean; message: string }> {
    const jobName = 'superapp-sandbox-build';
    const isProd = isProductionRuntime(
      process.env,
      this.configService.get<string>('ENVIRONMENT'),
    );
    const callbackUrl = this.getCallbackUrl('/release-assembly/build-callback');
    const branch = options?.branch || this.superAppBranch;
    const baseHref = options?.baseHref || this.sandboxBaseHref;
    const buildMode = options?.buildMode || this.sandboxBuildMode;
    // Published by default: the Backoffice preview and /preview/ serve the newest build from Nexus
    const publishToNexus = options?.publishToNexus === false ? 'false' : 'true';
    const repoUrl = options?.repoUrl || this.superAppRepoUrl;
    const nexusUrl = options?.nexusUrl || this.jenkinsNexusUrl;
    const callbackToken = this.callbackToken();
    if (!callbackToken) {
      return {
        success: false,
        message:
          'RELEASE_CALLBACK_TOKEN is not configured: Jenkins cannot read build-miniapps for the sandbox build.',
      };
    }

    const params = new URLSearchParams({
      REPO_URL: repoUrl,
      BRANCH: branch,
      BASE_HREF: baseHref,
      BUILD_MODE: buildMode,
      CALLBACK_URL: callbackUrl,
      NEXUS_URL: nexusUrl,
      PUBLISH_TO_NEXUS: publishToNexus,
      CALLBACK_TOKEN: callbackToken,
      NEXUS_USER: process.env.NEXUS_ADMIN_USER || 'admin',
      NEXUS_PASSWORD:
        this.configService.get<string>('NEXUS_ADMIN_PASSWORD') ||
        process.env.NEXUS_ADMIN_PASSWORD ||
        process.env.NEXUS_PASSWORD ||
        '',
    });

    // Backend URL the web Super App talks to. Production stays HTTPS-only;
    // local/dev may point at a LAN/localhost HTTP backend.
    const rawApiBase = (options?.apiBaseUrl || this.mobileApiBaseUrl || '')
      .trim()
      .replace(/\/+$/, '');
    const validApiBase =
      /^https?:\/\/[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._~%/-]*)?$/.test(rawApiBase) &&
      (!isProd || rawApiBase.startsWith('https://'));
    if (validApiBase) {
      params.set('API_BASE_URL', rawApiBase);
    } else if (rawApiBase) {
      this.logger.warn(
        `Ignoring invalid MOBILE_API_BASE_URL for the ${isProd ? 'production' : 'local'} sandbox build (production requires HTTPS): ${rawApiBase}`,
      );
    }

    // Pub gateway is environment-specific: local HTTPS Nexus proxy in dev,
    // public gateway in production.
    const pubGatewayUrl = (
      options?.pubGatewayUrl ||
      this.configService.get<string>('SUPER_APP_PUB_URL') ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');
    const validPubGateway =
      /^https?:\/\/[A-Za-z0-9._:-]+(?:\/[A-Za-z0-9._~%/-]*)?$/.test(pubGatewayUrl) &&
      (!isProd || pubGatewayUrl.startsWith('https://'));
    // Only the production public /pub gateway is token-authenticated in CI.
    // Local/LAN Nexus gateways serve the synced package URLs anonymously; adding
    // a local token there would make pub send an invalid Authorization header.
    if (validPubGateway && isProd) params.set('PUB_GATEWAY_URL', pubGatewayUrl);

    const triggerUrl = `${this.jenkinsUrl}/job/${jobName}/buildWithParameters`;
    this.logger.log(
      `Triggering Jenkins SuperApp Web Sandbox pipeline: ${triggerUrl}`,
    );

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/x-www-form-urlencoded',
      };

      const authHeader = this.getAuthHeader();
      if (authHeader) {
        headers['Authorization'] = authHeader;
      }

      const crumbData = await this.getCrumb();
      if (crumbData) {
        headers[crumbData.headerName] = crumbData.crumb;
        if (crumbData.cookie) {
          headers['Cookie'] = crumbData.cookie;
        }
      }

      const response = await fetch(triggerUrl, {
        method: 'POST',
        headers,
        body: params.toString(),
      });

      if (response.status === 201 || response.status === 200) {
        this.logger.log(
          `Jenkins job "${jobName}" triggered successfully for branch ${branch}`,
        );
        return {
          success: true,
          message: 'SuperApp Web Sandbox pipeline triggered successfully',
        };
      }

      const responseBody = await response.text();
      this.logger.warn(
        `Jenkins sandbox trigger returned HTTP ${response.status}: ${responseBody.substring(0, 300)}`,
      );
      return {
        success: false,
        message: `Jenkins returned HTTP ${response.status}: ${responseBody.substring(0, 150)}`,
      };
    } catch (err: any) {
      this.logger.error(
        `Failed to trigger Jenkins sandbox build: ${err.message}`,
      );
      return {
        success: false,
        message: `Could not connect to Jenkins: ${err.message}`,
      };
    }
  }

  /**
   * Fetches latest build status and console log snippet from Jenkins for superapp-sandbox-build
   */
  async getSandboxBuildStatusFromJenkins(): Promise<{
    available: boolean;
    building?: boolean;
    result?: string | null;
    duration?: number;
    consoleText?: string;
  }> {
    const jobName = 'superapp-sandbox-build';
    const statusUrl = `${this.jenkinsUrl}/job/${jobName}/lastBuild/api/json`;
    const consoleUrl = `${this.jenkinsUrl}/job/${jobName}/lastBuild/consoleText`;

    try {
      const headers: Record<string, string> = {};
      const authHeader = this.getAuthHeader();
      if (authHeader) headers['Authorization'] = authHeader;

      const res = await fetch(statusUrl, { headers });
      if (!res.ok) {
        return { available: false };
      }
      const data = await res.json();

      let consoleText = '';
      try {
        const cRes = await fetch(consoleUrl, { headers });
        if (cRes.ok) {
          consoleText = await cRes.text();
        }
      } catch (_) {}

      return {
        available: true,
        building: data.building ?? false,
        result: data.result ?? null,
        duration: data.duration ?? 0,
        consoleText,
      };
    } catch (_) {
      return { available: false };
    }
  }

  /**
   * Fetches latest build status and console log snippet from Jenkins for any job
   */
  async getJobBuildStatus(jobName: string): Promise<{
    available: boolean;
    building?: boolean;
    result?: string | null;
    duration?: number;
    consoleText?: string;
    /** Which mini app this build scanned (its MINIAPP_ID parameter), when it has one. */
    miniAppId?: string;
    buildNumber?: number;
    buildUrl?: string;
  }> {
    const statusUrl = `${this.jenkinsUrl}/job/${encodeURIComponent(jobName)}/lastBuild/api/json`;
    const consoleUrl = `${this.jenkinsUrl}/job/${encodeURIComponent(jobName)}/lastBuild/consoleText`;

    try {
      const headers: Record<string, string> = {};
      const authHeader = this.getAuthHeader();
      if (authHeader) headers['Authorization'] = authHeader;

      const res = await fetch(statusUrl, { headers });
      if (!res.ok) {
        return { available: false };
      }
      const data = await res.json();

      let consoleText = '';
      try {
        const cRes = await fetch(consoleUrl, { headers });
        if (cRes.ok) {
          consoleText = await cRes.text();
        }
      } catch (_) {}

      return {
        available: true,
        building: data.building ?? false,
        result: data.result ?? null,
        duration: data.duration ?? 0,
        consoleText,
        buildNumber: data.number,
        buildUrl: data.url,
        // Only MINIAPP_ID is read: the other parameters include secrets
        miniAppId: (data.actions || [])
          .flatMap((a: any) => (Array.isArray(a?.parameters) ? a.parameters : []))
          .find((p: any) => p?.name === 'MINIAPP_ID')?.value,
      };
    } catch (_) {
      return { available: false };
    }
  }

  /**
   * Whether Jenkins is starting builds (not in "Prepare for shutdown") and
   * whether this app's scan is still waiting in the queue. Reads only the
   * MINIAPP_ID of queued items; their other parameters include secrets.
   */
  async getQueueState(
    jobName: string,
    miniAppId: string,
  ): Promise<JenkinsQueueView> {
    const unreachable = {
      reachable: false,
      quietingDown: false,
      queued: false,
    };
    try {
      const headers: Record<string, string> = {};
      const authHeader = this.getAuthHeader();
      if (authHeader) headers['Authorization'] = authHeader;
      const [rootRes, queueRes] = await Promise.all([
        fetch(`${this.jenkinsUrl}/api/json?tree=quietingDown`, { headers }),
        fetch(
          `${this.jenkinsUrl}/queue/api/json?tree=items[why,params,task[name]]`,
          { headers },
        ),
      ]);
      if (!rootRes.ok || !queueRes.ok) return unreachable;
      const root = await rootRes.json();
      const queue = await queueRes.json();
      const ours = (Array.isArray(queue?.items) ? queue.items : []).find(
        (item: any) =>
          item?.task?.name === jobName &&
          queuedMiniAppId(item?.params) === miniAppId,
      );
      return {
        reachable: true,
        quietingDown: Boolean(root?.quietingDown),
        queued: Boolean(ours),
        ...(ours?.why ? { why: String(ours.why) } : {}),
      };
    } catch {
      return unreachable;
    }
  }

  /**
   * Fetches latest build status and console log snippet from Jenkins for superapp-test-build
   */
  async getTestBuildStatusFromJenkins(): Promise<{
    available: boolean;
    building?: boolean;
    result?: string | null;
    duration?: number;
    consoleText?: string;
  }> {
    return this.getJobBuildStatus('superapp-test-build');
  }

  /**
   * Follows exactly one superapp-test-build run: the one a trigger queued (queueId), or else
   * the newest run with this RELEASE_VERSION that started after the trigger. Never judges
   * another run, e.g. an older aborted one that is still lastBuild while ours is queued.
   *
   * poll() answers pending (still queued / not found yet), building, or finished with the
   * result; the console log is read only once the run has finished.
   */
  trackTestBuild(options: { queueId?: number; releaseVersion: string; triggeredAt?: number; jobName?: string }): {
    poll: () => Promise<TrackedBuildStatus>;
  } {
    const job = options.jobName || 'superapp-test-build';
    const since = (options.triggeredAt ?? Date.now()) - 2 * 60_000; // allows for clock skew with Jenkins
    let buildNumber: number | undefined;
    let queueGone = !options.queueId;

    const getJson = async (path: string): Promise<{ status: number; data?: any }> => {
      const headers: Record<string, string> = {};
      const authHeader = this.getAuthHeader();
      if (authHeader) headers['Authorization'] = authHeader;
      const res = await fetch(`${this.jenkinsUrl}${path}`, { headers, signal: AbortSignal.timeout(20_000) });
      return res.ok ? { status: res.status, data: await res.json() } : { status: res.status };
    };

    const findBuildNumber = async (): Promise<TrackedBuildStatus | undefined> => {
      if (!queueGone) {
        const q = await getJson(`/queue/item/${options.queueId}/api/json`);
        if (q.status === 404) {
          queueGone = true; // Jenkins forgets queue items a few minutes after they start
        } else if (!q.data) {
          return { available: false, state: 'pending' };
        } else if (q.data.cancelled) {
          return { available: true, state: 'finished', result: 'ABORTED', consoleText: 'Jenkins build was cancelled while queued.' };
        } else if (typeof q.data.executable?.number === 'number') {
          buildNumber = q.data.executable.number;
          return undefined;
        } else {
          return { available: true, state: 'pending' };
        }
      }
      // Fallback: the newest run of this version that started after the trigger. Reads only
      // RELEASE_VERSION from the parameters; the others include secrets.
      const list = await getJson(
        `/job/${job}/api/json?tree=builds[number,timestamp,actions[parameters[name,value]]]{0,10}`,
      );
      if (!list.data) return { available: false, state: 'pending' };
      const match = (list.data.builds || []).find(
        (b: any) =>
          (b.timestamp ?? 0) >= since &&
          (b.actions || [])
            .flatMap((a: any) => (Array.isArray(a?.parameters) ? a.parameters : []))
            .some((p: any) => p?.name === 'RELEASE_VERSION' && p?.value === options.releaseVersion),
      );
      if (!match) return { available: true, state: 'pending' };
      buildNumber = match.number;
      return undefined;
    };

    const poll = async (): Promise<TrackedBuildStatus> => {
      try {
        if (buildNumber === undefined) {
          const early = await findBuildNumber();
          if (early) return early;
        }
        const b = await getJson(`/job/${job}/${buildNumber}/api/json?tree=building,result`);
        if (!b.data) return { available: false, state: 'building', buildNumber };
        if (b.data.building || !b.data.result) return { available: true, state: 'building', buildNumber };
        let consoleText = '';
        if (b.data.result !== 'SUCCESS') {
          const headers: Record<string, string> = {};
          const authHeader = this.getAuthHeader();
          if (authHeader) headers['Authorization'] = authHeader;
          const c = await fetch(`${this.jenkinsUrl}/job/${job}/${buildNumber}/consoleText`, {
            headers,
            signal: AbortSignal.timeout(20_000),
          }).catch(() => undefined);
          if (c?.ok) consoleText = await c.text();
        }
        return { available: true, state: 'finished', result: b.data.result, consoleText, buildNumber };
      } catch (_) {
        return { available: false, state: buildNumber === undefined ? 'pending' : 'building', buildNumber };
      }
    };
    return { poll };
  }
}

export interface TrackedBuildStatus {
  /** false: Jenkins could not be read this time (keep polling). */
  available: boolean;
  /** pending: queued or not started yet; building: running; finished: result is set. */
  state: 'pending' | 'building' | 'finished';
  result?: string | null;
  consoleText?: string;
  buildNumber?: number;
}
