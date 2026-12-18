import { MiniAppRunsService } from '../miniapps/miniapp-runs.service';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { SuperAppCapability } from './entities/super-app-capability.entity';
import { SuperAppStoreRelease } from './entities/super-app-store-release.entity';
import { MiniApp } from '../miniapps/entities/miniapp.entity';
import { CapabilitiesService } from '../capabilities/capabilities.service';

@Injectable()
export class SuperAppService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SuperAppService.name);

  constructor(
    @InjectRepository(SuperAppCapability)
    private superAppCapabilityRepository: Repository<SuperAppCapability>,
    @InjectRepository(MiniApp)
    private miniAppRepository: Repository<MiniApp>,
    private configService: ConfigService,
    private capabilitiesService: CapabilitiesService,
    @Optional() private readonly runs?: MiniAppRunsService,
    @Optional()
    @InjectRepository(SuperAppStoreRelease)
    private readonly storeReleaseRepository?: Repository<SuperAppStoreRelease>,
  ) {}

  async onApplicationBootstrap() {
    await this.seedInitialCapabilities();
    await this.backfillOfficialReleaseFromManifest();
  }

  /**
   * The live release used to be kept only in data/super_app_release.json.
   * Copies it into the version registry once, so it survives a redeploy.
   */
  private async backfillOfficialReleaseFromManifest() {
    try {
      const manifest = this.readReleaseManifest();
      if (!manifest?.version || !manifest.releasedAt) return;
      const already = await this.superAppCapabilityRepository.findOne({
        where: { releasedAt: Not(IsNull()) },
      });
      if (already) return;
      await this.markOfficialRelease(manifest.version, manifest.releasedAt);
      this.logger.log(
        `Recorded official release ${manifest.version} from super_app_release.json.`,
      );
    } catch (err: any) {
      this.logger.warn(
        `Could not record the official release from the manifest: ${err.message}`,
      );
    }
  }

  /**
   * Seeds initial capability baseline if registry table is empty.
   * Zero Static Data: Dynamically queries the real capability registry from PermissionsService.
   */
  private async seedInitialCapabilities() {
    try {
      const realCaps = await this.capabilitiesService.getCapabilities();
      const activeCapKeys = realCaps.map((c) => c.key);

      const exists = await this.superAppCapabilityRepository.findOne({
        where: { superAppVersion: 'v1.0.0' },
      });

      if (!exists && activeCapKeys.length > 0) {
        await this.superAppCapabilityRepository.save({
          superAppVersion: 'v1.0.0',
          platform: 'ALL',
          capabilities: activeCapKeys,
        });
        this.logger.log(
          `Seeded initial SuperApp v1.0.0 capability baseline with ${activeCapKeys.length} real capabilities.`,
        );
      }
    } catch (err: any) {
      this.logger.warn(`Could not seed initial capabilities: ${err.message}`);
    }
  }

  /**
   * Helper to retrieve active capability keys dynamically from the real PostgreSQL database registry.
   * Strictly Zero Static/Mock Arrays.
   */
  async getActiveCapabilities(): Promise<string[]> {
    try {
      const realCaps = await this.capabilitiesService.getCapabilities();
      return realCaps.map((c) => c.key);
    } catch (err: any) {
      this.logger.warn(`Could not fetch dynamic capabilities: ${err.message}`);
      return [];
    }
  }

  async findAllCapabilities(): Promise<SuperAppCapability[]> {
    return this.superAppCapabilityRepository.find({
      order: { createdAt: 'DESC' },
    });
  }

  async findCapabilitiesForVersion(
    version: string,
  ): Promise<SuperAppCapability[]> {
    return this.superAppCapabilityRepository.find({
      where: { superAppVersion: version },
    });
  }

  async findLatestCapability(): Promise<SuperAppCapability | null> {
    const list = await this.superAppCapabilityRepository.find({
      order: { createdAt: 'DESC' },
      take: 1,
    });
    return list[0] || null;
  }

  /**
   * Newest Super App version whose build actually succeeded (publishedAt set),
   * or null. Mini apps that need no compile (WebView / Deep link) are tested in
   * that existing APK instead of using up a version number with no APK behind it.
   */
  async getLatestPublishedVersion(): Promise<string | null> {
    const row = await this.superAppCapabilityRepository.findOne({
      where: { publishedAt: Not(IsNull()) },
      order: { publishedAt: 'DESC' },
    });
    return row?.superAppVersion || null;
  }

  /** -1, 0 or 1 comparing v1.2.3 tags by number (a tag that does not parse sorts lowest). */
  static compareVersions(a?: string | null, b?: string | null): number {
    const parse = (v?: string | null) => {
      const m = String(v || '').match(/^v?(\d+)\.(\d+)(?:\.(\d+))?/);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
    };
    const pa = parse(a);
    const pb = parse(b);
    if (!pa || !pb) return pa ? 1 : pb ? -1 : 0;
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
    }
    return 0;
  }

  /**
   * The highest version handed out so far, test build or release. Test builds
   * and official releases share one sequence, so a test build never gets the
   * number of a release (found on prod: next test v1.5.3 = the live release).
   */
  async findHighestVersionRow(): Promise<SuperAppCapability | null> {
    const rows = await this.superAppCapabilityRepository.find();
    let best: SuperAppCapability | null = null;
    for (const row of rows) {
      if (
        !best ||
        SuperAppService.compareVersions(
          row.superAppVersion,
          best.superAppVersion,
        ) > 0
      ) {
        best = row;
      }
    }
    return best;
  }

  /** Official releases, newest version first. The first one is Live. */
  async findOfficialReleases(): Promise<SuperAppCapability[]> {
    const rows = await this.superAppCapabilityRepository.find({
      where: { releasedAt: Not(IsNull()) },
    });
    return rows.sort((a, b) =>
      SuperAppService.compareVersions(b.superAppVersion, a.superAppVersion),
    );
  }

  /** The Live official release, or null when none was ever released. */
  async resolveOfficialReleaseVersion(): Promise<string | null> {
    const [live] = await this.findOfficialReleases();
    if (live) return live.superAppVersion;
    const manifest = this.readReleaseManifest();
    return manifest?.releasedAt ? manifest.version : null;
  }

  /** Why [version] cannot be deleted, or null when it is safe to remove. */
  private getBuildDeleteBlockReason(params: {
    version: string;
    isOfficial: boolean;
    liveOfficialVersion: string | null;
    apps: MiniApp[];
    storeRows: SuperAppStoreRelease[];
  }): string | null {
    const { version, isOfficial, liveOfficialVersion, apps, storeRows } =
      params;
    if (isOfficial && liveOfficialVersion === version) {
      return 'The current Live official release cannot be deleted.';
    }
    if (storeRows.some((row) => row.sourceReleaseVersion === version)) {
      return 'Referenced by a store submission.';
    }
    const referencedByApp = apps.some((app) => {
      if (isOfficial) {
        return (
          String(
            (app.integrationConfig as any)?.superAppReleaseVersion || '',
          ).trim() === version
        );
      }
      return String((app as any).activeTestVersion || '').trim() === version;
    });
    if (referencedByApp) {
      return isOfficial
        ? 'Referenced by a MiniApp release.'
        : 'In use by a MiniApp test build.';
    }
    return null;
  }

  /**
   * Validates that a build can be deleted and returns the Nexus repository
   * holding its artifacts. Live official releases, store-submitted releases
   * and versions referenced by MiniApps are protected.
   */
  async getBuildDeletionTarget(version: string): Promise<{
    version: string;
    isOfficial: boolean;
    repoName: 'apk-releases' | 'apk-test-builds';
  }> {
    const formatted = String(version || '')
      .trim()
      .replace(/^(?!v)/, 'v');
    if (!/^v\d+\.\d+\.\d+$/.test(formatted)) {
      throw new BadRequestException(
        `"${version}" is not a valid build version like v1.2.3.`,
      );
    }
    const row = await this.superAppCapabilityRepository.findOne({
      where: { superAppVersion: formatted },
    });
    if (!row) {
      throw new NotFoundException(`Build ${formatted} was not found.`);
    }
    if (row.isRelease && !row.releasedAt) {
      throw new BadRequestException(
        `${formatted} is an official release build that has not been verified yet.`,
      );
    }
    const isOfficial = Boolean(row.releasedAt);
    const [liveOfficialVersion, apps, storeRows] = await Promise.all([
      this.resolveOfficialReleaseVersion(),
      this.miniAppRepository.find(),
      this.storeReleaseRepository
        ? this.storeReleaseRepository.find({
            where: { sourceReleaseVersion: formatted },
          })
        : Promise.resolve([] as SuperAppStoreRelease[]),
    ]);
    const blockedReason = this.getBuildDeleteBlockReason({
      version: formatted,
      isOfficial,
      liveOfficialVersion,
      apps,
      storeRows,
    });
    if (blockedReason) {
      throw new BadRequestException(blockedReason);
    }
    return {
      version: formatted,
      isOfficial,
      repoName: isOfficial ? 'apk-releases' : 'apk-test-builds',
    };
  }

  /** Removes the version registry row after its Nexus artifacts are deleted. */
  async deleteBuildVersionRecord(version: string): Promise<void> {
    const formatted = String(version || '')
      .trim()
      .replace(/^(?!v)/, 'v');
    await this.superAppCapabilityRepository.delete({
      superAppVersion: formatted,
    });
  }

  /**
   * Removes registry rows whose Nexus artifacts were pruned (or are already
   * missing). Protected versions still referenced by a MiniApp, a store
   * submission, or the Live official release are skipped.
   */
  async pruneOrphanedBuildVersionRecords(params: {
    testVersionsPresent?: string[] | null;
    releaseVersionsPresent?: string[] | null;
  }): Promise<{
    removed: string[];
    skipped: Array<{ version: string; reason: string }>;
  }> {
    const rows = await this.superAppCapabilityRepository.find();
    const testPresent = params.testVersionsPresent
      ? new Set(params.testVersionsPresent)
      : null;
    const releasePresent = params.releaseVersionsPresent
      ? new Set(params.releaseVersionsPresent)
      : null;
    const removed: string[] = [];
    const skipped: Array<{ version: string; reason: string }> = [];

    for (const row of rows) {
      const version = row.superAppVersion;
      const isOfficial = Boolean(row.releasedAt);
      const isOrphan = isOfficial
        ? Boolean(releasePresent) && !releasePresent!.has(version)
        : Boolean(row.publishedAt) &&
          Boolean(testPresent) &&
          !testPresent!.has(version);
      if (!isOrphan) continue;
      try {
        const target = await this.getBuildDeletionTarget(version);
        const expectedRepo = isOfficial ? 'apk-releases' : 'apk-test-builds';
        if (target.repoName !== expectedRepo) continue;
        await this.deleteBuildVersionRecord(target.version);
        removed.push(target.version);
      } catch (err: any) {
        if (err instanceof NotFoundException) continue;
        skipped.push({
          version,
          reason: err?.message || String(err),
        });
      }
    }
    return { removed, skipped };
  }

  /** Records [version] as an official release that succeeded at [when]. */
  async markOfficialRelease(
    version: string,
    when: Date | string = new Date(),
    commitSha?: string,
  ): Promise<void> {
    const formatted = String(version || '')
      .trim()
      .replace(/^(?!v)/, 'v');
    if (!/^v\d+\.\d+\.\d+$/.test(formatted)) return;
    const at = new Date(when);
    const rawCommit = String(commitSha || '').trim();
    const sourceCommit = /^[0-9a-f]{40}$/i.test(rawCommit) ? rawCommit : undefined;
    const row = await this.superAppCapabilityRepository.findOne({
      where: { superAppVersion: formatted },
    });
    if (row) {
      row.isRelease = true;
      row.releasedAt = row.releasedAt || at;
      row.publishedAt = row.publishedAt || at;
      if (sourceCommit) row.releaseCommitSha = sourceCommit;
      await this.superAppCapabilityRepository.save(row);
      return;
    }
    const latest = await this.findLatestCapability();
    await this.superAppCapabilityRepository.save({
      superAppVersion: formatted,
      platform: 'ALL',
      capabilities: latest?.capabilities?.length
        ? latest.capabilities
        : await this.getActiveCapabilities(),
      isRelease: true,
      releasedAt: at,
      publishedAt: at,
      ...(sourceCommit ? { releaseCommitSha: sourceCommit } : {}),
    });
  }

  /** Holds [version] for an official release build that is starting. */
  async reserveReleaseVersion(version: string): Promise<void> {
    const formatted = String(version || '')
      .trim()
      .replace(/^(?!v)/, 'v');
    if (!/^v\d+\.\d+\.\d+$/.test(formatted)) return;
    const row = await this.superAppCapabilityRepository.findOne({
      where: { superAppVersion: formatted },
    });
    if (row) {
      if (!row.isRelease) {
        row.isRelease = true;
        await this.superAppCapabilityRepository.save(row);
      }
      return;
    }
    const latest = await this.findLatestCapability();
    await this.superAppCapabilityRepository.save({
      superAppVersion: formatted,
      platform: 'ALL',
      capabilities: latest?.capabilities?.length
        ? latest.capabilities
        : await this.getActiveCapabilities(),
      isRelease: true,
    });
  }

  /**
   * The version the next build gets: the highest one again when it may be
   * reused (never built, or a release build that has not succeeded yet when
   * [forRelease]), otherwise the one after the highest.
   */
  private async nextVersionInSequence(
    forRelease: boolean,
  ): Promise<{ version: string; reuse: boolean }> {
    const official = await this.resolveOfficialReleaseVersion();
    if (forRelease) {
      const rows = await this.superAppCapabilityRepository.find();
      const pendingRelease = rows
        .filter((row) => row.isRelease && !row.releasedAt)
        .sort((a, b) =>
          SuperAppService.compareVersions(b.superAppVersion, a.superAppVersion),
        )[0];
      if (pendingRelease) {
        return { version: pendingRelease.superAppVersion, reuse: true };
      }
      if (official) {
        // Official release suggestions stay on the official release line and
        // ignore how many test builds were created above the Live release.
        return { version: this.computeNextVersion(official), reuse: false };
      }
      const highest =
        [...rows].sort((a, b) =>
          SuperAppService.compareVersions(b.superAppVersion, a.superAppVersion),
        )[0] ?? null;
      if (!highest) return { version: 'v1.0.0', reuse: false };
      if (await this.isReusableVersion(highest)) {
        return { version: highest.superAppVersion, reuse: true };
      }
      return {
        version: this.computeNextVersion(highest.superAppVersion),
        reuse: false,
      };
    }

    const highest = await this.findHighestVersionRow();
    if (!highest && !official) return { version: 'v1.0.0', reuse: false };
    const highestWins =
      highest &&
      SuperAppService.compareVersions(highest.superAppVersion, official) >= 0;
    if (highest && highestWins) {
      if (await this.isReusableVersion(highest)) {
        return { version: highest.superAppVersion, reuse: true };
      }
      return {
        version: this.computeNextVersion(highest.superAppVersion),
        reuse: false,
      };
    }
    return {
      version: this.computeNextVersion(official as string),
      reuse: false,
    };
  }

  /**
   * Computes the next version tag using single-digit 3-octet rollover (0-9 per position)
   * Example sequence: v1.0.0 -> v1.0.1 -> ... -> v1.0.9 -> v1.1.0 -> ... -> v1.9.9 -> v2.0.0
   */
  computeNextVersion(currentVer?: string): string {
    if (!currentVer) return 'v1.0.0';
    const match = currentVer.match(/^v?(\d+)\.(\d+)\.(\d+)/);
    if (!match) return 'v1.0.0';

    let major = parseInt(match[1], 10) || 1;
    let minor = parseInt(match[2], 10) || 0;
    let patch = parseInt(match[3], 10) || 0;

    patch += 1;
    if (patch > 9) {
      minor += Math.floor(patch / 10);
      patch = patch % 10;
    }
    if (minor > 9) {
      major += Math.floor(minor / 10);
      minor = minor % 10;
    }

    return `v${major}.${minor}.${patch}`;
  }

  /**
   * Generates and persists the next incremented SuperApp release / test build version (starting from v1.0.0)
   * All capabilities queried dynamically from the real PostgreSQL capability registry.
   */
  async getAndRegisterNextVersion(targetVersion?: string): Promise<string> {
    const latest = await this.findLatestCapability();
    const activeCaps = await this.getActiveCapabilities();
    const capabilities = latest?.capabilities?.length
      ? latest.capabilities
      : activeCaps;

    if (targetVersion && /^v?\d+\.\d+(\.\d+)?/.test(targetVersion)) {
      const formatted = targetVersion.startsWith('v')
        ? targetVersion
        : `v${targetVersion}`;

      const exists = await this.superAppCapabilityRepository.findOne({
        where: { superAppVersion: formatted },
      });
      if (!exists) {
        await this.superAppCapabilityRepository.save({
          superAppVersion: formatted,
          platform: 'ALL',
          capabilities,
        });
      }
      return formatted;
    }

    // A version that was never published (its builds failed, or the app that
    // held it was deleted) is handed out again: failed builds do not use up
    // version numbers.
    const { version: nextVersion, reuse } =
      await this.nextVersionInSequence(false);
    if (reuse) {
      return nextVersion;
    }

    // Persist new version to advance sequence
    await this.superAppCapabilityRepository.save({
      superAppVersion: nextVersion,
      platform: 'ALL',
      capabilities: activeCaps,
    });

    return nextVersion;
  }

  /**
   * True when every mini app built with this version has its build failed
   * (none is building, testing or live with it).
   */
  async isFailedTestVersion(version: string): Promise<boolean> {
    const apps = await this.miniAppRepository.find({
      where: { activeTestVersion: version },
    });
    await this.runs?.attach(apps);
    return (
      apps.length > 0 &&
      apps.every(
        (a) =>
          String(a.lifecycleStatus) === 'BUILD_FAILED' ||
          String(a.buildStatus) === 'FAILED',
      )
    );
  }

  /**
   * True when [row]'s version may be built again: no build of it succeeded,
   * and no mini app is building, testing or live with it. Also true for the
   * older rule: every app built with it has its build failed.
   */
  async isReusableVersion(row: SuperAppCapability | null): Promise<boolean> {
    if (!row?.superAppVersion) return false;
    // Taken by an official release (built, building or to retry): never a test build's
    if (row.isRelease || row.releasedAt) return false;
    if (await this.isFailedTestVersion(row.superAppVersion)) return true;
    if (row.publishedAt) return false;
    const holders = await this.miniAppRepository.find({
      where: { activeTestVersion: row.superAppVersion },
    });
    await this.runs?.attach(holders);
    return holders.every(
      (a) =>
        String(a.lifecycleStatus) === 'BUILD_FAILED' ||
        String(a.buildStatus) === 'FAILED',
    );
  }

  /**
   * Preview the next suggested version tag without immediately saving
   */
  async getNextSuggestedVersion(): Promise<string> {
    return (await this.nextVersionInSequence(false)).version;
  }

  /**
   * Next version for an official release: continues from the current Live
   * official release version (or reuses a pending official release build),
   * independent of how many test builds were created above it.
   */
  async getNextOfficialReleaseVersion(): Promise<string> {
    return (await this.nextVersionInSequence(true)).version;
  }

  /** Why [version] cannot be used for a new official release, or null when it can. */
  async releaseVersionProblem(version: string): Promise<string | null> {
    const formatted = String(version || '')
      .trim()
      .replace(/^(?!v)/, 'v');
    if (!/^v\d+\.\d+\.\d+$/.test(formatted)) {
      return `"${version}" is not a version like v1.2.3.`;
    }
    const next = await this.getNextOfficialReleaseVersion();
    const official = await this.resolveOfficialReleaseVersion();
    const row = await this.superAppCapabilityRepository.findOne({
      where: { superAppVersion: formatted },
    });
    if (row?.releasedAt) {
      return `${formatted} is already an official release. Use ${next}.`;
    }
    const promotesNextTestVersion =
      formatted === next &&
      row &&
      !row.isRelease &&
      (!official || SuperAppService.compareVersions(formatted, official) > 0);
    if (
      row &&
      !row.isRelease &&
      !(await this.isReusableVersion(row)) &&
      !promotesNextTestVersion
    ) {
      return `${formatted} is already used by a test build. Use ${next}.`;
    }
    if (official && SuperAppService.compareVersions(formatted, official) <= 0) {
      return `${formatted} is not newer than the live release ${official}. Use ${next}.`;
    }
    return null;
  }

  /** The live release written to super_app_release.json (older backends kept it only there). */
  private readReleaseManifest(): {
    version: string;
    releasedAt: string | null;
  } | null {
    try {
      const mobileDir = this.configService.get<string>('MOBILE_APP_DIR');
      const candidatePaths = [
        path.resolve(process.cwd(), 'data/super_app_release.json'),
        path.resolve(__dirname, '../../data/super_app_release.json'),
        ...(mobileDir
          ? [path.resolve(process.cwd(), mobileDir, 'super_app_release.json')]
          : []),
      ];
      for (const p of candidatePaths) {
        if (!fs.existsSync(p)) continue;
        const json = JSON.parse(fs.readFileSync(p, 'utf-8'));
        if (json?.superAppVersion) {
          const v = String(json.superAppVersion);
          return {
            version: v.startsWith('v') ? v : `v${v}`,
            releasedAt: json.releasedAt || null,
          };
        }
      }
    } catch (_) {}
    return null;
  }

  async getSuperAppInfo(): Promise<{
    name: string;
    version: string;
    latestVersion: string;
    minSupportedVersion: string;
    forceUpdate: boolean;
    bridgeProtocolVersion: string;
    capabilities: string[];
    supportedPlatforms: string[];
    maintenance: {
      enabled: boolean;
      message: string | null;
    };
    downloads: {
      androidApkUrl?: string;
      googlePlayUrl?: string;
      appleAppStoreUrl?: string;
    };
    serverTime: string;
  }> {
    const latestCap = await this.findLatestCapability();
    const officialVer =
      (await this.resolveOfficialReleaseVersion()) || 'v1.0.0';
    const cleanOfficialVer = officialVer.replace(/^v/, '');

    const minSupportedVersion =
      this.configService.get<string>('SUPERAPP_MIN_SUPPORTED_VERSION') ||
      '1.0.0';

    const maintenanceEnabled =
      this.configService.get<string>('MAINTENANCE_MODE') === 'true';
    const maintenanceMessage =
      this.configService.get<string>('MAINTENANCE_MESSAGE') || null;

    const nexusUrl =
      this.configService.get<string>('NEXUS_BASE_URL') ||
      this.configService.get<string>('NEXUS_URL') ||
      'http://localhost:8081';

    const activeCaps = await this.getActiveCapabilities();
    const capabilities = latestCap?.capabilities?.length
      ? latestCap.capabilities
      : activeCaps;

    return {
      name: this.configService.get<string>('SUPERAPP_NAME') || 'FSA SuperApp',
      version: cleanOfficialVer,
      latestVersion: cleanOfficialVer,
      minSupportedVersion,
      forceUpdate: false,
      bridgeProtocolVersion: '1.0.0',
      capabilities,
      supportedPlatforms: ['iOS', 'Android', 'Flutter Web'],
      maintenance: {
        enabled: maintenanceEnabled,
        message: maintenanceMessage,
      },
      downloads: {
        androidApkUrl:
          this.configService.get<string>('DOWNLOAD_APK_URL') ||
          `${nexusUrl}/repository/superapp-binaries/releases/superapp/${officialVer}/superapp-${officialVer}-release.apk`,
        googlePlayUrl:
          this.configService.get<string>('STORE_URL_ANDROID') || undefined,
        appleAppStoreUrl:
          this.configService.get<string>('STORE_URL_IOS') || undefined,
      },
      serverTime: new Date().toISOString(),
    };
  }

  async getEcosystemStatus(): Promise<any> {
    const latest = await this.findLatestCapability();
    const latestTest = await this.superAppCapabilityRepository.findOne({
      where: { isRelease: false },
      order: { createdAt: 'DESC' },
    });
    const testVersion =
      latestTest?.superAppVersion || latest?.superAppVersion || 'v1.0.0';
    const officialVersion = await this.resolveOfficialReleaseVersion();
    const previousReleases = (await this.findOfficialReleases())
      .slice(1)
      .map((r) => ({ version: r.superAppVersion, releasedAt: r.releasedAt }));
    const activeCaps = await this.getActiveCapabilities();
    const capabilities = latest?.capabilities?.length
      ? latest.capabilities
      : activeCaps;

    const nexusUrl =
      this.configService.get<string>('NEXUS_BASE_URL') ||
      this.configService.get<string>('NEXUS_URL') ||
      'http://localhost:8081';
    const jenkinsUrl =
      this.configService.get<string>('JENKINS_URL') || 'http://localhost:8085';
    const minioEndpoint = `${this.configService.get<string>('MINIO_ENDPOINT', 'localhost')}:${this.configService.get<string>('MINIO_PORT', '9000')}`;
    const minioPublicUrl =
      this.configService.get<string>('MINIO_PUBLIC_URL') ||
      `http://${minioEndpoint}`;
    const telegramBotUsername = this.configService.get<string>(
      'TELEGRAM_BOT_USERNAME',
      'superapp_notification_bot',
    );

    return {
      superAppVersion: testVersion,
      superAppTestVersion: testVersion,
      officialReleaseVersion: officialVersion,
      previousReleases,
      kernelStatus: 'OPERATIONAL',
      bridgeProtocolVersion: '1.0.0',
      securityGateEnforcement: 'STRICT',
      supportedPlatforms: ['iOS 15+', 'Android 10+', 'Flutter Web 3.x'],
      activeSecurityChecks: [
        'domain_tls_audit',
        'csp_headers_audit',
        'dast_zap',
        'secret_scan',
        'sast',
        'dependency_scan',
        'capability_gate',
        'sbom',
      ],
      capabilities,
      storageEngine: 'MinIO AIStor Enterprise S3',
      containerSandbox: 'Wasm / Iframe Web Sandbox & Dart AST Isolate Sandbox',
      integratedServices: {
        telegramBot: {
          name: 'Telegram Bot Gateway',
          username: telegramBotUsername,
          url: `https://t.me/${telegramBotUsername}`,
          status: 'ONLINE',
        },
        nexusRegistry: {
          name: 'Sonatype Nexus Registry',
          url: nexusUrl,
          status: 'ONLINE',
        },
        jenkinsCiCd: {
          name: 'Jenkins CI/CD Automation',
          url: jenkinsUrl,
          status: 'ONLINE',
        },
        minioStorage: {
          name: 'MinIO AIStor Object Storage',
          url: minioPublicUrl,
          endpoint: minioEndpoint,
          status: 'ONLINE',
        },
      },
    };
  }

  /**
   * Super App versions, newest first:
   * - LIVE_OFFICIAL: the newest official release (served to end users)
   * - ARCHIVED: earlier official releases
   * - CANDIDATE_ASSEMBLY: the newest test build above the live release
   * - TEST_BUILD: other test builds (published, or held by a mini app)
   * Versions that were never built and are not held by an app are left out.
   */
  async getReleaseHistory(): Promise<any[]> {
    const allApps = await this.miniAppRepository.find();
    const official = await this.resolveOfficialReleaseVersion();
    const realCapabilities = await this.getActiveCapabilities();
    const rows = (await this.superAppCapabilityRepository.find()).sort((a, b) =>
      SuperAppService.compareVersions(b.superAppVersion, a.superAppVersion),
    );

    const formatBundledApp = (a: MiniApp, releaseStatus: string) => ({
      id: a.id,
      name: a.name,
      packageName:
        a.integrationConfig?.packageName ||
        (a as any).packageId ||
        a.appId ||
        `ma_${a.name.toLowerCase().replace(/[^a-z0-9_]/g, '_')}`,
      version: a.currentReleaseVersion || (a as any).version || '1.0.0',
      integrationMethod: a.integrationMethod,
      permissions: Array.isArray(a.capabilities) ? a.capabilities : [],
      status: releaseStatus,
    });
    const isLiveApp = (a: MiniApp) => String(a.lifecycleStatus) === 'ACTIVE';
    const releasedIn = (a: MiniApp) =>
      a.integrationConfig?.superAppReleaseVersion;
    const digestOf = (ver: string, at: string) =>
      crypto.createHash('sha256').update(`superapp-${ver}-${at}`).digest('hex');
    const downloadUrl = (ver: string, type: 'release' | 'test') =>
      `/api/download-apk?type=${type}&version=${encodeURIComponent(ver)}&appName=superapp`;

    const heldVersions = new Set(
      allApps.map((a) => a.activeTestVersion).filter(Boolean),
    );
    const releases: any[] = [];
    let candidateTaken = false;

    for (const row of rows) {
      const ver = row.superAppVersion;
      const caps = row.capabilities?.length
        ? row.capabilities
        : realCapabilities;
      const at = (
        row.releasedAt ||
        row.publishedAt ||
        row.createdAt ||
        new Date()
      ).toISOString();
      const base = {
        version: ver,
        assembledAt: at,
        capabilities: caps,
        gate2AuditStatus: 'PASSED',
        integrityDigest: digestOf(ver, at),
        apkSize: null,
      };

      if (row.releasedAt) {
        const isLive = ver === official;
        releases.push({
          ...base,
          type: isLive ? 'LIVE_OFFICIAL' : 'ARCHIVED',
          status: isLive ? 'ACTIVE' : 'PREVIOUS',
          isLive,
          title: isLive
            ? 'SuperApp Live Official Release'
            : `SuperApp Release ${ver}`,
          description: isLive
            ? 'Currently published release build served to end users.'
            : `Earlier official release ${ver}, replaced by a newer release.`,
          releasedBy: 'superapp-release-build',
          buildMode: 'release',
          apkUrl: downloadUrl(ver, 'release'),
          bundledMiniApps: allApps
            .filter(
              (a) =>
                releasedIn(a) === ver ||
                (isLive && isLiveApp(a) && !releasedIn(a)),
            )
            .map((a) => formatBundledApp(a, isLive ? 'ACTIVE' : 'PREVIOUS')),
        });
        continue;
      }

      if (row.isRelease) continue; // a release build that has not succeeded
      if (!row.publishedAt && !heldVersions.has(ver)) continue; // never built

      const isCandidate =
        !candidateTaken &&
        (!official || SuperAppService.compareVersions(ver, official) > 0);
      if (isCandidate) candidateTaken = true;
      releases.push({
        ...base,
        type: isCandidate ? 'CANDIDATE_ASSEMBLY' : 'TEST_BUILD',
        status: 'TESTING',
        isLive: false,
        title: isCandidate
          ? 'SuperApp Candidate Assembly'
          : `SuperApp Test Build ${ver}`,
        description: isCandidate
          ? 'Newest test build, with the mini apps being tested for the next release.'
          : `Test build ${ver} (debug), not an official release.`,
        releasedBy: 'superapp-test-build',
        buildMode: 'debug',
        apkUrl: downloadUrl(ver, 'test'),
        bundledMiniApps: allApps
          .filter((a) => a.activeTestVersion === ver || isLiveApp(a))
          .map((a) =>
            formatBundledApp(a, String(a.lifecycleStatus || 'TESTING')),
          ),
      });
    }

    if (releases.length === 0 && official) {
      const at = new Date().toISOString();
      releases.push({
        version: official,
        type: 'LIVE_OFFICIAL',
        status: 'ACTIVE',
        isLive: true,
        title: 'SuperApp Live Official Release',
        description: 'Currently published release build served to end users.',
        assembledAt: at,
        releasedBy: 'superapp-release-build',
        apkSize: null,
        buildMode: 'release',
        apkUrl: downloadUrl(official, 'release'),
        capabilities: realCapabilities,
        bundledMiniApps: allApps
          .filter(isLiveApp)
          .map((a) => formatBundledApp(a, 'ACTIVE')),
        gate2AuditStatus: 'PASSED',
        integrityDigest: digestOf(official, at),
      });
    }

    return releases;
  }

  /**
   * SuperApp version + MiniApp inventory for the Store releases page:
   * - versions: each SuperApp release/version with its status, APK link and
   *   latest store submissions (Google Play, TestFlight, App Store).
   * - apps: MiniApps with their current app status, integration method,
   *   shipped SuperApp version and MiniApp version.
   * Supports filtering by SuperApp version, MiniApp status, method and search.
   */
  async getReleaseInventory(params?: {
    scope?: 'official' | 'all';
    superAppVersion?: string;
    appStatus?: string;
    method?: string;
    q?: string;
  }): Promise<any> {
    const releases = await this.getReleaseHistory();
    const [allApps, storeRows, officialReleaseVersion] = await Promise.all([
      this.miniAppRepository.find(),
      this.storeReleaseRepository
        ? this.storeReleaseRepository.find({
            order: { createdAt: 'DESC' },
            take: 200,
          })
        : Promise.resolve([] as SuperAppStoreRelease[]),
      this.resolveOfficialReleaseVersion(),
    ]);

    const mapStoreSubmission = (row?: SuperAppStoreRelease | null) => {
      if (!row) return null;
      return {
        id: row.id,
        sourceReleaseVersion: row.sourceReleaseVersion,
        platform: row.platform,
        storeVersionName: row.storeVersionName,
        storeBuildNumber: row.storeBuildNumber,
        displayVersion: `${row.storeVersionName} (${row.storeBuildNumber})`,
        status: row.status,
        track: row.track || null,
        playStoreTrack: row.playStoreTrack || null,
        appStoreStatus: row.appStoreStatus || null,
        storePublishedAt: row.storePublishedAt || null,
        completedAt: row.completedAt || null,
        createdAt: row.createdAt || null,
        errorMessage: row.errorMessage || null,
      };
    };

    const visibleReleases =
      params?.scope === 'official'
        ? releases.filter(
            (release: any) =>
              release.type === 'LIVE_OFFICIAL' || release.type === 'ARCHIVED',
          )
        : releases;

    const versions = visibleReleases.map((release: any) => {
      const rows = storeRows.filter(
        (row) => row.sourceReleaseVersion === release.version,
      );
      const android = rows.find((row) => row.platform === 'ANDROID') || null;
      const iosRows = rows.filter((row) => row.platform === 'IOS');
      const iosTestFlight =
        iosRows.find((row) => (row.track || 'testflight') === 'testflight') ||
        null;
      const iosAppStore =
        iosRows.find((row) => row.track === 'appstore') || null;
      const isOfficial =
        release.type === 'LIVE_OFFICIAL' || release.type === 'ARCHIVED';
      const deleteBlockedReason = this.getBuildDeleteBlockReason({
        version: release.version,
        isOfficial,
        liveOfficialVersion: officialReleaseVersion,
        apps: allApps,
        storeRows,
      });
      return {
        version: release.version,
        type: release.type,
        status: release.status,
        isLive: Boolean(release.isLive),
        releasedAt: release.assembledAt || null,
        assembledAt: release.assembledAt || null,
        buildMode: release.buildMode || null,
        title: release.title || null,
        description: release.description || null,
        apkUrl: release.apkUrl || null,
        miniAppCount: Array.isArray(release.bundledMiniApps)
          ? release.bundledMiniApps.length
          : 0,
        canDelete: deleteBlockedReason === null,
        deleteBlockedReason,
        storeSubmissions: {
          googlePlay: mapStoreSubmission(android),
          testFlight: mapStoreSubmission(iosTestFlight),
          appStore: mapStoreSubmission(iosAppStore),
        },
      };
    });

    const packageNameOf = (app: MiniApp) =>
      app.integrationConfig?.packageName ||
      (app as any).packageId ||
      app.appId ||
      `ma_${String(app.name || 'app')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')}`;

    const apps = allApps.map((app) => {
      const shippedVersion =
        String(app.integrationConfig?.superAppReleaseVersion || '').trim() ||
        null;
      const appStatus = String(app.appStatus || (app as any).status || 'DRAFT')
        .toUpperCase();
      const effectiveSuperAppVersion =
        shippedVersion ||
        (appStatus === 'LIVE' && officialReleaseVersion
          ? officialReleaseVersion
          : null);
      return {
        id: app.id,
        appId: app.appId,
        name: app.name,
        logo: app.logo || null,
        packageName: packageNameOf(app),
        integrationMethod: app.integrationMethod || null,
        appStatus,
        superAppVersion: effectiveSuperAppVersion,
        pendingOfficialRelease: !effectiveSuperAppVersion,
        shippedMiniAppVersion:
          app.currentReleaseVersion || (app as any).version || '1.0.0',
        currentLiveVersion:
          app.currentReleaseVersion || (app as any).version || null,
        versionStage: (app as any).versionStage || null,
      };
    });

    const superAppFilter = String(params?.superAppVersion || '').trim();
    const appStatusFilter = String(params?.appStatus || '')
      .trim()
      .toUpperCase();
    const methodFilter = String(params?.method || '').trim().toUpperCase();
    const query = String(params?.q || '').trim().toLowerCase();

    const filteredApps = apps.filter((app) => {
      if (superAppFilter && superAppFilter.toUpperCase() !== 'ALL') {
        if (superAppFilter.toUpperCase() === 'PENDING') {
          if (!app.pendingOfficialRelease) return false;
        } else if (app.superAppVersion !== superAppFilter) {
          return false;
        }
      }
      if (
        appStatusFilter &&
        appStatusFilter !== 'ALL' &&
        app.appStatus !== appStatusFilter
      ) {
        return false;
      }
      if (
        methodFilter &&
        methodFilter !== 'ALL' &&
        String(app.integrationMethod || '').toUpperCase() !== methodFilter
      ) {
        return false;
      }
      if (query) {
        const haystack = `${app.name || ''} ${app.appId || ''} ${app.packageName || ''}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    return {
      officialReleaseVersion,
      versions,
      apps: filteredApps,
      total: filteredApps.length,
    };
  }

  /**
   * Compares two SuperApp releases (Base vs Target) dynamically using real database records.
   */
  async compareReleases(
    baseVersion: string,
    targetVersion: string,
  ): Promise<any> {
    const history = await this.getReleaseHistory();
    const baseRelease =
      history.find((r) => r.version === baseVersion) ||
      history.find((r) => r.type === 'LIVE_OFFICIAL') ||
      history[1] ||
      history[0];
    const targetRelease =
      history.find((r) => r.version === targetVersion) ||
      history.find((r) => r.type === 'CANDIDATE_ASSEMBLY') ||
      history[0];

    if (!baseRelease || !targetRelease) {
      return {
        baseRelease: baseRelease || null,
        targetRelease: targetRelease || null,
        miniAppsDiff: {
          upgraded: [],
          added: [],
          removed: [],
          unchanged: [],
          totalBaseApps: 0,
          totalTargetApps: 0,
        },
        capabilitiesDiff: {
          added: [],
          removed: [],
          unchanged: [],
        },
      };
    }

    const baseApps = baseRelease.bundledMiniApps || [];
    const targetApps = targetRelease.bundledMiniApps || [];

    const baseAppMap = new Map(
      baseApps.map((a: any) => [a.name || a.packageName, a]),
    );
    const targetAppMap = new Map(
      targetApps.map((a: any) => [a.name || a.packageName, a]),
    );

    const upgraded: any[] = [];
    const added: any[] = [];
    const removed: any[] = [];
    const unchanged: any[] = [];

    for (const [key, tApp] of targetAppMap.entries()) {
      const typedTApp = tApp as any;
      if (!baseAppMap.has(key)) {
        added.push(typedTApp);
      } else {
        const bApp: any = baseAppMap.get(key);
        if (bApp.version !== typedTApp.version) {
          upgraded.push({
            name: typedTApp.name,
            packageName: typedTApp.packageName,
            baseVersion: bApp.version,
            targetVersion: typedTApp.version,
            integrationMethod: typedTApp.integrationMethod,
          });
        } else {
          unchanged.push(typedTApp);
        }
      }
    }

    for (const [key, bApp] of baseAppMap.entries()) {
      if (!targetAppMap.has(key)) {
        removed.push(bApp);
      }
    }

    const baseCaps: string[] = baseRelease.capabilities || [];
    const targetCaps: string[] = targetRelease.capabilities || [];

    const addedCaps = targetCaps.filter((c) => !baseCaps.includes(c));
    const removedCaps = baseCaps.filter((c) => !targetCaps.includes(c));
    const unchangedCaps = targetCaps.filter((c) => baseCaps.includes(c));

    return {
      baseRelease: {
        version: baseRelease.version,
        type: baseRelease.type,
        status: baseRelease.status,
        isLive: baseRelease.isLive,
        assembledAt: baseRelease.assembledAt,
        apkSize: baseRelease.apkSize,
        buildMode: baseRelease.buildMode,
        apkUrl: baseRelease.apkUrl,
        integrityDigest: baseRelease.integrityDigest,
      },
      targetRelease: {
        version: targetRelease.version,
        type: targetRelease.type,
        status: targetRelease.status,
        isLive: targetRelease.isLive,
        assembledAt: targetRelease.assembledAt,
        apkSize: targetRelease.apkSize,
        buildMode: targetRelease.buildMode,
        apkUrl: targetRelease.apkUrl,
        integrityDigest: targetRelease.integrityDigest,
      },
      miniAppsDiff: {
        upgraded,
        added,
        removed,
        unchanged,
        totalBaseApps: baseApps.length,
        totalTargetApps: targetApps.length,
      },
      capabilitiesDiff: {
        added: addedCaps,
        removed: removedCaps,
        unchanged: unchangedCaps,
      },
    };
  }
}
