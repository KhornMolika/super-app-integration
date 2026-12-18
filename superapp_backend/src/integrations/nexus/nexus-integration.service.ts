import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { nexusApiBaseUrl } from './nexus-url';

export interface NexusPackageVersionDetail {
  version: string;
  pubspec?: Record<string, any>;
  archive_url?: string;
  archive_sha256?: string;
}

export interface NexusPackageValidation {
  isValid: boolean;
  packageName: string;
  exists: boolean;
  latestVersion?: string;
  versions?: string[];
  latest?: NexusPackageVersionDetail;
  versionDetails?: NexusPackageVersionDetail[];
  description?: string;
  error?: string;
}

/** An error body for a log or message: tags stripped, at most 300 characters. */
function shortBody(text: string): string {
  const plain = String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.length > 300 ? `${plain.slice(0, 300)}...` : plain;
}

@Injectable()
export class NexusIntegrationService {
  private readonly logger = new Logger(NexusIntegrationService.name);
  private workingBaseUrl: string | null = null;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    this.bootstrapRepositories().catch((err) => {
      this.logger.warn(
        `Nexus repository bootstrap check warning: ${err.message}`,
      );
    });
  }

  private getCandidateBaseUrls(): string[] {
    const configured = this.configService.get<string>('NEXUS_BASE_URL');
    const list = [
      this.configService.get<string>('NEXUS_INTERNAL_URL'),
      configured,
      // The Kubernetes Service is super-app-nexus-svc (there is no "nexus" Service)
      'http://super-app-nexus-svc.super-app.svc.cluster.local:8081/nexus',
      'http://super-app-nexus-svc.super-app.svc.cluster.local:8081',
      'http://nexus:8081',
      'http://10.200.8.6:8081',
      'http://localhost:8081',
    ].filter(Boolean) as string[];
    return Array.from(new Set(list.map((u) => u.replace(/\/+$/, ''))));
  }

  private async getWorkingBaseUrl(): Promise<string> {
    if (this.workingBaseUrl) return this.workingBaseUrl;
    const candidates = this.getCandidateBaseUrls();
    const authHeader = this.getAuthHeader();

    for (const url of candidates) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(`${url}/service/rest/v1/status`, {
          headers: authHeader,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok || res.status === 200 || res.status === 401) {
          this.workingBaseUrl = url;
          this.logger.log(`Nexus connected via endpoint: ${url}`);
          return url;
        }
      } catch (_) {}
    }

    const fallback = candidates[0] || 'http://localhost:8081';
    this.workingBaseUrl = fallback;
    return fallback;
  }

  private getPublicBaseUrl(): string {
    return (
      this.configService.get<string>('NEXUS_BASE_URL') ||
      'https://app.fintechcenterfsa.com/nexus'
    ).replace(/\/+$/, '');
  }

  private async bootstrapRepositories(): Promise<void> {
    const baseUrl = await this.getWorkingBaseUrl();
    const authHeader = this.getAuthHeader();

    try {
      const res = await fetch(`${baseUrl}/service/rest/v1/repositories`, {
        headers: { ...authHeader, Accept: 'application/json' },
      });
      if (!res.ok) return;

      const repos = (await res.json()) as Array<{
        name: string;
        format: string;
        type: string;
      }>;
      const existingNames = new Set(repos.map((r) => r.name));

      const rawRepo =
        this.configService.get<string>('NEXUS_RAW_SDK_REPO') ||
        'raw-sdk-artifacts';
      const specsRepo =
        this.configService.get<string>('NEXUS_COCOAPODS_SPECS_REPO') ||
        'cocoapods-specs';
      const requiredHostedRaw = [
        rawRepo,
        specsRepo,
        'apk-releases',
        'apk-test-builds',
        'superapp-artifacts',
      ];
      for (const repoName of requiredHostedRaw) {
        if (!existingNames.has(repoName)) {
          await this.createHostedRawRepository(baseUrl, repoName, authHeader);
        }
      }

      const mavenRepo =
        this.configService.get<string>('NEXUS_MAVEN_SDK_REPO') ||
        'maven-sdk-hosted';
      if (!existingNames.has(mavenRepo)) {
        await this.createHostedMavenRepository(baseUrl, mavenRepo, authHeader);
      }

      const npmRepo =
        this.configService.get<string>('NEXUS_NPM_SDK_REPO') || 'npm-hosted';
      if (!existingNames.has(npmRepo)) {
        await this.createHostedNpmRepository(baseUrl, npmRepo, authHeader);
      }
    } catch (_) {}
  }

  private async createHostedNpmRepository(
    baseUrl: string,
    name: string,
    headers: Record<string, string>,
  ): Promise<void> {
    try {
      await fetch(`${baseUrl}/service/rest/v1/repositories/npm/hosted`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          online: true,
          storage: {
            blobStoreName: 'default',
            strictContentTypeValidation: false,
            writePolicy: 'ALLOW',
          },
        }),
      });
      this.logger.log(`Created Nexus repository "${name}" (npm/hosted).`);
    } catch (_) {}
  }

  private async createHostedRawRepository(
    baseUrl: string,
    name: string,
    headers: Record<string, string>,
  ): Promise<void> {
    try {
      await fetch(`${baseUrl}/service/rest/v1/repositories/raw/hosted`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          online: true,
          storage: {
            blobStoreName: 'default',
            strictContentTypeValidation: false,
            writePolicy: 'ALLOW',
          },
        }),
      });
      this.logger.log(`Created Nexus repository "${name}" (raw/hosted).`);
    } catch (_) {}
  }

  private async createHostedMavenRepository(
    baseUrl: string,
    name: string,
    headers: Record<string, string>,
  ): Promise<void> {
    try {
      await fetch(`${baseUrl}/service/rest/v1/repositories/maven/hosted`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          online: true,
          storage: {
            blobStoreName: 'default',
            strictContentTypeValidation: false,
            writePolicy: 'ALLOW',
          },
          maven: { versionPolicy: 'MIXED', layoutPolicy: 'PERMISSIVE' },
        }),
      });
      this.logger.log(`Created Nexus repository "${name}" (maven2/hosted).`);
    } catch (_) {}
  }

  /** Where the backend calls Nexus (NEXUS_INTERNAL_URL in the cluster): see nexus-url.ts. */
  private getBaseUrl(): string {
    return nexusApiBaseUrl((k) => this.configService.get<string>(k));
  }

  private getAuthHeader(): Record<string, string> {
    const user = this.configService.get<string>('NEXUS_ADMIN_USER', 'admin');
    const pass = this.configService.get<string>('NEXUS_ADMIN_PASSWORD');
    if (!pass) {
      throw new ServiceUnavailableException(
        'NEXUS_ADMIN_PASSWORD is not configured; cannot upload to Nexus.',
      );
    }
    const b64 = Buffer.from(`${user}:${pass}`).toString('base64');
    return { Authorization: `Basic ${b64}` };
  }

  /**
   * Uploads a single file to a Nexus raw (or other path-addressed) hosted
   * repository via HTTP PUT and returns its download URL.
   */
  async putRawAsset(
    repo: string,
    path: string,
    buffer: Buffer,
    contentType = 'application/octet-stream',
  ): Promise<string> {
    const cleanPath = path.replace(/^\/+/, '');
    const authHeader = this.getAuthHeader();
    const candidates = [
      await this.getWorkingBaseUrl(),
      ...this.getCandidateBaseUrls(),
    ];
    const uniqueCandidates = Array.from(new Set(candidates));

    let lastError: Error | null = null;
    let uploadSucceeded = false;

    for (const baseUrl of uniqueCandidates) {
      const uploadUrl = `${baseUrl}/repository/${repo}/${cleanPath}`;
      try {
        const res = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { ...authHeader, 'Content-Type': contentType },
          body: new Uint8Array(buffer),
        });

        if (
          res.ok ||
          res.status === 200 ||
          res.status === 201 ||
          res.status === 204
        ) {
          this.workingBaseUrl = baseUrl;
          uploadSucceeded = true;
          break;
        } else {
          lastError = new Error(
            `Nexus PUT to ${uploadUrl} failed with HTTP ${res.status}: ${res.statusText}`,
          );
        }
      } catch (err: any) {
        lastError = new Error(
          `Could not reach Nexus at ${uploadUrl}: ${err.message}`,
        );
      }
    }

    if (!uploadSucceeded) {
      throw (
        lastError ||
        new Error(`Failed to upload raw asset to ${repo}/${cleanPath}`)
      );
    }

    return `${this.getPublicBaseUrl()}/repository/${repo}/${cleanPath}`;
  }

  /**
   * Uploads an .aar to a Nexus Maven hosted repository through the
   * components API and returns the resulting Maven URL.
   */
  async uploadMavenAar(options: {
    repo: string;
    groupId: string;
    artifactId: string;
    version: string;
    buffer: Buffer;
    filename: string;
  }): Promise<string> {
    const { repo, groupId, artifactId, version, buffer, filename } = options;
    const form = new FormData();
    form.append('maven2.groupId', groupId);
    form.append('maven2.artifactId', artifactId);
    form.append('maven2.version', version);
    form.append('maven2.asset1', new Blob([new Uint8Array(buffer)]), filename);
    form.append('maven2.asset1.extension', 'aar');
    // Let Nexus generate the POM and mark the packaging so Gradle resolves the .aar.
    form.append('maven2.generate-pom', 'true');
    form.append('maven2.packaging', 'aar');

    const endpoint = `${this.getBaseUrl()}/service/rest/v1/components?repository=${encodeURIComponent(repo)}`;
    const authHeader = this.getAuthHeader();
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: authHeader,
        body: form,
      });
    } catch (err: any) {
      throw new Error(`Could not reach Nexus at ${endpoint}: ${err.message}`);
    }
    if (!res.ok) {
      throw new Error(
        `Nexus Maven upload to ${repo} failed with HTTP ${res.status}: ${res.statusText}`,
      );
    }
    // Stored on the app and handed to builds: the public address, not the in-cluster one
    return `${this.getPublicBaseUrl()}/repository/${repo}/${groupId.replace(/\./g, '/')}/${artifactId}/${version}/${artifactId}-${version}.aar`;
  }

  private getPubGroupUrl(): string {
    // NEXUS_INTERNAL_URL wins: NEXUS_PUB_GROUP_URL is often the public address,
    // which sends the backend's own calls out through the ingress
    const configured = this.configService.get<string>('NEXUS_PUB_GROUP_URL');
    if (configured && !this.configService.get<string>('NEXUS_INTERNAL_URL')) return configured.replace(/\/+$/, '');
    return `${this.getBaseUrl()}/repository/pub-group`;
  }

  private getPubHostedUrl(): string {
    // NEXUS_INTERNAL_URL wins over NEXUS_PUB_HOSTED_URL (see getPubGroupUrl)
    const configured = this.configService.get<string>('NEXUS_PUB_HOSTED_URL');
    if (configured && !this.configService.get<string>('NEXUS_INTERNAL_URL')) return configured.replace(/\/+$/, '');
    return `${this.getBaseUrl()}/repository/pub-hosted`;
  }

  async getPackageInfo(packageName: string): Promise<NexusPackageValidation> {
    const trimmed = packageName.trim();
    if (!trimmed) {
      return {
        isValid: false,
        packageName: '',
        exists: false,
        error: 'Package name cannot be empty.',
      };
    }

    const groupUrl = `${this.getPubGroupUrl()}/api/packages/${encodeURIComponent(trimmed)}`;

    try {
      // Nexus refuses anonymous reads (401): without credentials every lookup failed
      const headers = { Accept: 'application/vnd.pub.v2+json, application/json', ...this.getAuthHeader() };
      let res = await fetch(groupUrl, { headers });

      if (!res.ok && res.status === 404) {
        // Fallback to pub-hosted directly
        const hostedUrl = `${this.getPubHostedUrl()}/api/packages/${encodeURIComponent(trimmed)}`;
        res = await fetch(hostedUrl, { headers });
      }

      if (!res.ok) {
        if (res.status === 404) {
          return {
            isValid: true,
            packageName: trimmed,
            exists: false,
            error: `Package '${trimmed}' was not found in Nexus pub-group.`,
          };
        }
        return {
          isValid: false,
          packageName: trimmed,
          exists: false,
          error: `Nexus registry returned HTTP ${res.status}: ${res.statusText}`,
        };
      }

      const data = await res.json();
      const rawVersions = Array.isArray(data.versions) ? data.versions : [];
      const versionDetails: NexusPackageVersionDetail[] = rawVersions
        .map((v: any): NexusPackageVersionDetail =>
          typeof v === 'string'
            ? { version: v }
            : {
                version: String(v?.version || ''),
                ...(v?.pubspec ? { pubspec: v.pubspec } : {}),
                ...(v?.archive_url ? { archive_url: v.archive_url } : {}),
                ...(v?.archive_sha256 ? { archive_sha256: v.archive_sha256 } : {}),
              },
        )
        .filter((v: NexusPackageVersionDetail) => Boolean(v.version))
        .reverse();
      const versions = versionDetails.map((v) => v.version);
      const latestDetail: NexusPackageVersionDetail | undefined =
        data.latest && typeof data.latest === 'object'
          ? {
              version: String(data.latest.version || versions[0] || '1.0.0'),
              ...(data.latest.pubspec ? { pubspec: data.latest.pubspec } : {}),
              ...(data.latest.archive_url ? { archive_url: data.latest.archive_url } : {}),
              ...(data.latest.archive_sha256 ? { archive_sha256: data.latest.archive_sha256 } : {}),
            }
          : versionDetails[0];

      return {
        isValid: true,
        packageName: data.name || trimmed,
        exists: true,
        latestVersion:
          data.latest?.version || (versions.length > 0 ? versions[0] : '1.0.0'),
        versions,
        latest: latestDetail,
        versionDetails,
        description: data.latest?.pubspec?.description,
      };
    } catch (err: any) {
      return {
        isValid: false,
        packageName: trimmed,
        exists: false,
        error: `Could not reach Nexus registry at ${this.getPubGroupUrl()}: ${err.message}`,
      };
    }
  }

  /**
   * Whether pub-hosted lists this exact version. `reachable: false` means Nexus
   * could not be asked (network, credentials), which is not the same as "absent".
   */
  async hasPackageVersion(
    packageName: string,
    version: string,
  ): Promise<{ found: boolean; reachable: boolean; versions: string[]; error?: string }> {
    const url = `${this.getPubHostedUrl()}/api/packages/${encodeURIComponent(packageName.trim())}`;
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/vnd.pub.v2+json, application/json', ...this.getAuthHeader() },
      });
      if (res.status === 404) return { found: false, reachable: true, versions: [] };
      if (!res.ok) {
        return { found: false, reachable: false, versions: [], error: `Nexus returned HTTP ${res.status} for ${url}` };
      }
      const data: any = await res.json();
      const versions: string[] = Array.isArray(data?.versions)
        ? data.versions.map((v: any) => String(typeof v === 'string' ? v : v?.version || '')).filter(Boolean)
        : [];
      const stripV = (s: string) => s.trim().replace(/^v(?=\d)/i, '');
      const target = stripV(version);
      return {
        found: versions.some((v) => stripV(v) === target),
        reachable: true,
        versions,
      };
    } catch (err: any) {
      return { found: false, reachable: false, versions: [], error: `Could not reach Nexus at ${url}: ${err?.message || err}` };
    }
  }

  /**
   * [link] from Nexus (absolute, maybe on another host, or relative) moved onto
   * [hostedUrl]: its /api/packages/... path and query on our pub-hosted address.
   */
  private onOurPubHost(link: string | undefined, hostedUrl: string, fallbackPath: string): string {
    const marker = '/api/packages/';
    try {
      const parsed = new URL(link || '', `${hostedUrl}/`);
      const at = parsed.pathname.indexOf(marker);
      if (at >= 0) return `${hostedUrl}${parsed.pathname.slice(at)}${parsed.search}`;
    } catch {
      // not a URL: use the standard path
    }
    return `${hostedUrl}${fallbackPath}`;
  }

  /**
   * Packages a Flutter mini app (.zip / directory buffer) into a standard .tar.gz archive
   * and publishes it to the Nexus pub-hosted registry via the Pub API.
   */
  async publishPubArchive(
    archiveBuffer: Buffer,
    packageName: string,
    version = '1.0.0',
  ): Promise<{
    success: boolean;
    packageName: string;
    version: string;
    message: string;
  }> {
    const AdmZip = require('adm-zip');
    const zlib = require('zlib');

    const cleanPkg = packageName.trim().replace(/-/g, '_').toLowerCase();
    const cleanVer = version.trim().replace(/^[\^~>=<]+/, '') || '1.0.0';

    // Extract zip entries in memory
    const zip = new AdmZip(archiveBuffer);
    const zipEntries = zip.getEntries();

    let pubspecContent = '';
    let hasReadme = false;
    const filesToPack: { name: string; data: Buffer }[] = [];

    for (const entry of zipEntries) {
      if (entry.isDirectory) continue;
      const entryName = entry.entryName.replace(/\\/g, '/');
      const lower = entryName.toLowerCase();

      // Skip build caches, ide files, example apps, and binaries
      if (
        lower.startsWith('build/') ||
        lower.startsWith('.dart_tool/') ||
        lower.startsWith('.git/') ||
        lower.startsWith('.gradle/') ||
        lower.startsWith('.idea/') ||
        lower.startsWith('.vscode/') ||
        lower.startsWith('example/') ||
        lower.startsWith('examples/') ||
        lower.includes('/.gradle/') ||
        lower.includes('/.dart_tool/') ||
        lower.includes('/build/') ||
        lower.includes('/example/') ||
        lower.includes('/examples/') ||
        lower.endsWith('.apk') ||
        lower.endsWith('.aar') ||
        lower.endsWith('.ipa') ||
        lower.endsWith('.tmp')
      ) {
        continue;
      }

      let data = entry.getData();
      if (lower === 'pubspec.yaml' || lower.endsWith('/pubspec.yaml')) {
        let pubText = data.toString('utf8');
        pubText = pubText.replace(/publish_to:\s*["']?none["']?/g, '');
        data = Buffer.from(pubText, 'utf8');
        pubspecContent = pubText;
      }
      if (lower === 'readme.md' || lower.endsWith('/readme.md')) {
        hasReadme = true;
      }

      // If zipped inside a wrapper subfolder, strip root wrapper
      let relativeName = entryName;
      const slashIdx = entryName.indexOf('/');
      if (
        slashIdx > 0 &&
        !entryName.startsWith('lib/') &&
        !entryName.startsWith('assets/')
      ) {
        const topFolder = entryName.substring(0, slashIdx);
        if (
          zipEntries.some(
            (e) =>
              e.entryName.includes('pubspec.yaml') &&
              e.entryName.startsWith(topFolder),
          )
        ) {
          relativeName = entryName.substring(slashIdx + 1);
        }
      }

      filesToPack.push({ name: relativeName, data });
    }

    if (!hasReadme) {
      filesToPack.push({
        name: 'README.md',
        data: Buffer.from(
          `# ${cleanPkg}\n\nAutomated package distribution for SuperApp.\n`,
          'utf8',
        ),
      });
    }

    // Build standard POSIX UStar .tar archive in memory
    const tarChunks: Buffer[] = [];
    for (const file of filesToPack) {
      const header = Buffer.alloc(512);
      const nameBuf = Buffer.from(file.name, 'utf8');
      nameBuf.copy(header, 0, 0, Math.min(nameBuf.length, 100));

      header.write('0000644\0', 100, 8, 'ascii'); // mode
      header.write('0000000\0', 108, 8, 'ascii'); // uid
      header.write('0000000\0', 116, 8, 'ascii'); // gid
      const sizeOctal = file.data.length.toString(8).padStart(11, '0') + ' ';
      header.write(sizeOctal, 124, 12, 'ascii'); // size
      const mtimeOctal =
        Math.floor(Date.now() / 1000)
          .toString(8)
          .padStart(11, '0') + ' ';
      header.write(mtimeOctal, 136, 12, 'ascii'); // mtime
      header.write('0', 156, 1, 'ascii'); // typeflag regular file
      header.write('ustar\0', 257, 6, 'ascii'); // magic
      header.write('00', 263, 2, 'ascii'); // version

      header.fill(32, 148, 156);
      let chksum = 0;
      for (let i = 0; i < 512; i++) {
        chksum += header[i];
      }
      const chksumOctal = chksum.toString(8).padStart(6, '0') + '\0 ';
      header.write(chksumOctal, 148, 8, 'ascii');

      tarChunks.push(header);
      tarChunks.push(file.data);

      const remainder = file.data.length % 512;
      if (remainder !== 0) {
        tarChunks.push(Buffer.alloc(512 - remainder));
      }
    }

    tarChunks.push(Buffer.alloc(1024));
    const tarBuffer = Buffer.concat(tarChunks);
    const tarGzBuffer = zlib.gzipSync(tarBuffer);

    const hostedUrl = this.getPubHostedUrl();
    const authHeader = this.getAuthHeader();

    const initRes = await fetch(`${hostedUrl}/api/packages/versions/new`, {
      headers: {
        Accept: 'application/vnd.pub.v2+json',
        ...authHeader,
      },
    });

    if (!initRes.ok) {
      throw new Error(
        `Failed to initiate Nexus Pub upload: HTTP ${initRes.status} ${initRes.statusText}`,
      );
    }

    const initData = await initRes.json();
    // Nexus builds the next links from its configured Base URL (here the public
    // http://app.fintechcenterfsa.com/nexus). From inside the cluster that goes out
    // through the ingress, where the POST is redirected to https and turns into a
    // GET: Nexus then answers 404. Keep the path; send it to the address we use.
    const uploadUrl = this.onOurPubHost(initData.url, hostedUrl, '/api/packages/versions/newUpload');

    const formData = new FormData();
    const blob = new Blob([tarGzBuffer], { type: 'application/gzip' });
    formData.append('file', blob, `${cleanPkg}-${cleanVer}.tar.gz`);

    if (initData.fields) {
      for (const [k, v] of Object.entries(initData.fields)) {
        formData.append(k, v as string);
      }
    }

    const uploadRes = await fetch(uploadUrl, {
      method: 'POST',
      body: formData,
      headers: authHeader,
      redirect: 'manual', // the "finish" link below gets the same host rewrite
    });

    if (uploadRes.status >= 400) {
      throw new Error(
        `Nexus Pub package upload to ${uploadUrl} failed with HTTP ${uploadRes.status}: ${shortBody(await uploadRes.text())}`,
      );
    }

    // Pub protocol: the upload answers with a redirect to a "finish" URL, and the
    // version is published when the client GETs it.
    const finishLocation = uploadRes.headers.get('location');
    if (finishLocation) {
      const finishUrl = this.onOurPubHost(finishLocation, hostedUrl, '/api/packages/versions/newUploadFinish');
      const finishRes = await fetch(finishUrl, {
        headers: { Accept: 'application/vnd.pub.v2+json', ...authHeader },
      });
      if (!finishRes.ok) {
        throw new Error(
          `Nexus Pub upload finish at ${finishUrl} failed with HTTP ${finishRes.status}: ${shortBody(await finishRes.text())}`,
        );
      }
    }

    this.logger.log(
      `Successfully published "${cleanPkg}" (${cleanVer}) to Nexus pub-hosted repository.`,
    );
    return {
      success: true,
      packageName: cleanPkg,
      version: cleanVer,
      message: `Package "${cleanPkg}" successfully published to Nexus pub-hosted registry.`,
    };
  }

  generateSnippet(options: {
    packageName: string;
    versionConstraint?: string;
  }): string {
    const pkg = options.packageName.trim() || 'package_name';
    const ver = options.versionConstraint?.trim() || '^1.0.0';
    // Shown to developers: the public address
    const groupUrl =
      this.configService.get<string>('NEXUS_PUB_GROUP_URL')?.replace(/\/+$/, '') ||
      `${this.getPublicBaseUrl()}/repository/pub-group`;

    return `dependencies:\n  ${pkg}: ${ver}\n\n# Hosted on Sonatype Nexus Private Registry\n# Resolves via environment: PUB_HOSTED_URL=${groupUrl}`;
  }

  /**
   * Lists components in a specified Nexus repository.
   */
  async listComponents(repo: string): Promise<any[]> {
    const url = `${this.getBaseUrl()}/service/rest/v1/components?repository=${encodeURIComponent(repo)}`;
    const authHeader = this.getAuthHeader();
    const res = await fetch(url, {
      headers: { ...authHeader, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(
        `Failed to list components in repo "${repo}": HTTP ${res.status}`,
      );
    }
    const data = await res.json();
    return data.items || [];
  }

  /**
   * Deletes a component from Nexus by its component ID.
   */
  async deleteComponent(
    componentId: string,
  ): Promise<{ success: boolean; message: string }> {
    const url = `${this.getBaseUrl()}/service/rest/v1/components/${encodeURIComponent(componentId)}`;
    const authHeader = this.getAuthHeader();
    const res = await fetch(url, { method: 'DELETE', headers: authHeader });
    if (!res.ok && res.status !== 204) {
      throw new Error(
        `Failed to delete Nexus component ${componentId}: HTTP ${res.status}`,
      );
    }
    this.logger.log(`Deleted Nexus component: ${componentId}`);
    return {
      success: true,
      message: `Component ${componentId} deleted successfully.`,
    };
  }

  /**
   * Deletes an asset from Nexus by its asset ID.
   */
  async deleteAsset(
    assetId: string,
  ): Promise<{ success: boolean; message: string }> {
    const url = `${this.getBaseUrl()}/service/rest/v1/assets/${encodeURIComponent(assetId)}`;
    const authHeader = this.getAuthHeader();
    const res = await fetch(url, { method: 'DELETE', headers: authHeader });
    if (!res.ok && res.status !== 204) {
      throw new Error(
        `Failed to delete Nexus asset ${assetId}: HTTP ${res.status}`,
      );
    }
    this.logger.log(`Deleted Nexus asset: ${assetId}`);
    return { success: true, message: `Asset ${assetId} deleted successfully.` };
  }

  /**
   * Deletes every Super App APK asset stored under superapp/<version>/ in one
   * of the shared APK repositories (used for explicit build deletion).
   */
  async deleteSuperAppBuildArtifacts(
    repository: 'apk-test-builds' | 'apk-releases',
    version: string,
  ): Promise<{ removedCount: number; failed: string[] }> {
    const normalized = String(version || '').trim();
    const prefix = `superapp/${normalized}/`;
    const assets = await this.search('assets', { repository });
    const matching = assets.filter((asset) => {
      const assetPath = String(asset.path || '').replace(/^\/+/, '');
      return assetPath.startsWith(prefix);
    });
    let removedCount = 0;
    const failed: string[] = [];
    for (const asset of matching) {
      try {
        await this.deleteAsset(asset.id);
        removedCount++;
      } catch (err: any) {
        failed.push(
          `${asset.path || asset.id}: ${err?.message || String(err)}`,
        );
      }
    }
    return { removedCount, failed };
  }

  /**
   * Nexus search (components or assets), following continuation tokens.
   * `query` is passed as-is (repository, group, name, ...).
   */
  async search(
    kind: 'components' | 'assets',
    query: Record<string, string>,
  ): Promise<any[]> {
    const authHeader = this.getAuthHeader();
    const base = `${this.getBaseUrl()}/service/rest/v1/search${kind === 'assets' ? '/assets' : ''}`;
    const items: any[] = [];
    let token: string | undefined;
    for (let page = 0; page < 50; page++) {
      const params = new URLSearchParams(query);
      if (token) params.set('continuationToken', token);
      const res = await fetch(`${base}?${params.toString()}`, {
        headers: { ...authHeader, Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error(`Nexus search failed (HTTP ${res.status})`);
      }
      const data: any = await res.json();
      items.push(...(data.items || []));
      token = data.continuationToken || undefined;
      if (!token) break;
    }
    return items;
  }

  /**
   * Removes what one mini app published to Nexus: its Flutter package, its
   * Android SDK (Maven) and its iOS SDK (zip + podspec). Best effort: each
   * target is tried on its own and reported. Super App APK repositories are
   * shared by every mini app and are never touched.
   */
  async deleteMiniAppArtifacts(targets: {
    pubPackage?: string;
    maven?: { groupId: string; artifactId: string };
    ios?: { module: string; version: string };
  }): Promise<{ removed: string[]; failed: string[] }> {
    const removed: string[] = [];
    const failed: string[] = [];
    const repo = (key: string, fallback: string) =>
      this.configService.get<string>(key) || fallback;

    const removeComponents = async (label: string, query: Record<string, string>) => {
      try {
        const found = await this.search('components', query);
        for (const c of found) {
          try {
            await this.deleteComponent(c.id);
            removed.push(`${label}${c.version ? `@${c.version}` : ''}`);
          } catch (err) {
            failed.push(`${label}${c.version ? `@${c.version}` : ''}: ${(err as Error).message}`);
          }
        }
      } catch (err) {
        failed.push(`${label}: ${(err as Error).message}`);
      }
    };

    const removeAsset = async (label: string, repository: string, name: string) => {
      try {
        const found = await this.search('assets', { repository, name });
        for (const a of found) {
          try {
            await this.deleteAsset(a.id);
            removed.push(label);
          } catch (err) {
            failed.push(`${label}: ${(err as Error).message}`);
          }
        }
      } catch (err) {
        failed.push(`${label}: ${(err as Error).message}`);
      }
    };

    if (targets.pubPackage) {
      const name = targets.pubPackage.trim().replace(/-/g, '_').toLowerCase();
      await removeComponents(`pub-hosted/${name}`, { repository: 'pub-hosted', name });
    }
    if (targets.maven) {
      const repository = repo('NEXUS_MAVEN_SDK_REPO', 'maven-sdk-hosted');
      const { groupId, artifactId } = targets.maven;
      await removeComponents(`${repository}/${groupId}:${artifactId}`, {
        repository,
        group: groupId,
        name: artifactId,
      });
    }
    if (targets.ios) {
      const { module, version } = targets.ios;
      const rawRepo = repo('NEXUS_RAW_SDK_REPO', 'raw-sdk-artifacts');
      const specsRepo = repo('NEXUS_COCOAPODS_SPECS_REPO', 'cocoapods-specs');
      const zip = `${module}/${version}/${module}.xcframework.zip`;
      const spec = `Specs/${module}/${version}/${module}.podspec`;
      await removeAsset(`${rawRepo}/${zip}`, rawRepo, zip);
      await removeAsset(`${specsRepo}/${spec}`, specsRepo, spec);
    }
    return { removed, failed };
  }

  /**
   * Deletes a published Flutter package and all its versions from the pub-hosted repository.
   */
  async deletePubPackage(
    packageName: string,
  ): Promise<{ success: boolean; deletedCount: number }> {
    const cleanPkg = packageName.trim().replace(/-/g, '_').toLowerCase();
    const components = await this.listComponents('pub-hosted');
    const matched = components.filter(
      (c: any) => (c.name || '').toLowerCase() === cleanPkg,
    );
    let deletedCount = 0;
    for (const comp of matched) {
      try {
        await this.deleteComponent(comp.id);
        deletedCount++;
      } catch (err: any) {
        this.logger.warn(
          `Could not delete component ${comp.id} for package ${cleanPkg}: ${err.message}`,
        );
      }
    }
    this.logger.log(
      `Deleted ${deletedCount} versions/components for package "${cleanPkg}" from Nexus pub-hosted.`,
    );
    return { success: true, deletedCount };
  }
}
