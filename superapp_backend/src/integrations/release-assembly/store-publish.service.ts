import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { SuperAppStoreRelease } from '../../super-app/entities/super-app-store-release.entity';
import { SuperAppCapability } from '../../super-app/entities/super-app-capability.entity';
import { Identity } from '../../identities/entities/identity.entity';
import { SuperAppService } from '../../super-app/super-app.service';
import { NotificationsService, MailService } from '../../notifications';
import { resolveBackofficeBaseUrl } from '../../common/utils/network.utils';
import { JenkinsService } from '../jenkins/jenkins.service';
import {
  ANDROID_STORE_TRACKS,
  IOS_STORE_TRACKS,
  StorePublishCallbackDto,
  TriggerStorePublishDto,
  type StorePublishPlatformDto,
} from './dto/store-publish.dto';

const DEFAULT_STORE_VERSION = '1.0.0';
const DEFAULT_ANDROID_TRACK = 'internal';
const DEFAULT_IOS_TRACK = 'testflight';

const initialStages = (platform: StorePublishPlatformDto) => ({
  preflight: {
    id: 'preflight',
    name: '1. Pre-Flight & Source Checkout',
    status: 'PENDING',
    details: 'Fetching verified official release source and MiniApp plan.',
  },
  compile: {
    id: 'compile',
    name:
      platform === 'ANDROID'
        ? '2. Compile Store AAB'
        : '2. Compile Store IPA',
    status: 'PENDING',
    details: 'Compiling release binary with store build name and build number.',
  },
  upload: {
    id: 'upload',
    name:
      platform === 'ANDROID'
        ? '3. Upload to Google Play'
        : '3. Upload to App Store Connect',
    status: 'PENDING',
    details: 'Uploading store binary to the selected track.',
  },
});

@Injectable()
export class StorePublishService {
  private readonly logger = new Logger(StorePublishService.name);

  constructor(
    @InjectRepository(SuperAppStoreRelease)
    private readonly storeReleaseRepository: Repository<SuperAppStoreRelease>,
    @InjectRepository(SuperAppCapability)
    private readonly versionRepository: Repository<SuperAppCapability>,
    @InjectRepository(Identity)
    private readonly userRepository: Repository<Identity>,
    private readonly superAppService: SuperAppService,
    private readonly jenkinsService: JenkinsService,
    private readonly notificationsService: NotificationsService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  private normalizeReleaseVersion(version: string): string {
    const v = String(version || '').trim();
    return v.startsWith('v') ? v : `v${v}`;
  }

  private present(row: SuperAppStoreRelease) {
    return {
      ...row,
      displayVersion: `${row.storeVersionName} (${row.storeBuildNumber})`,
    };
  }

  private defaultTrack(platform: StorePublishPlatformDto): string {
    return platform === 'ANDROID'
      ? DEFAULT_ANDROID_TRACK
      : DEFAULT_IOS_TRACK;
  }

  private validateTrack(
    platform: StorePublishPlatformDto,
    track?: string,
  ): string {
    const allowed: readonly string[] =
      platform === 'ANDROID' ? ANDROID_STORE_TRACKS : IOS_STORE_TRACKS;
    const chosen = (track || this.defaultTrack(platform)).trim().toLowerCase();
    if (!allowed.includes(chosen)) {
      throw new BadRequestException(
        `Track "${track}" is not valid for ${platform}. Use one of: ${allowed.join(', ')}.`,
      );
    }
    return chosen;
  }

  private async latestForPlatform(
    platform: StorePublishPlatformDto,
  ): Promise<SuperAppStoreRelease | null> {
    return this.storeReleaseRepository.findOne({
      where: { platform },
      order: { storeBuildNumber: 'DESC' },
    });
  }

  async getOverview() {
    const [releases, officialReleaseVersion] = await Promise.all([
      this.storeReleaseRepository.find({
        order: { createdAt: 'DESC' },
        take: 50,
      }),
      this.superAppService.resolveOfficialReleaseVersion(),
    ]);

    const defaults: Record<
      StorePublishPlatformDto,
      {
        storeVersionName: string;
        nextBuildNumber: number;
        track: string;
      }
    > = {
      ANDROID: await this.platformDefaults('ANDROID'),
      IOS: await this.platformDefaults('IOS'),
    };

    return {
      officialReleaseVersion,
      defaults,
      releases: releases.map((row) => this.present(row)),
    };
  }

  private async platformDefaults(platform: StorePublishPlatformDto) {
    const latest = await this.latestForPlatform(platform);
    return {
      storeVersionName: latest?.storeVersionName || DEFAULT_STORE_VERSION,
      nextBuildNumber: (latest?.storeBuildNumber || 0) + 1,
      track: latest?.track || this.defaultTrack(platform),
    };
  }

  private async assertOfficialRelease(
    sourceReleaseVersion: string,
  ): Promise<SuperAppCapability> {
    const official = await this.superAppService.resolveOfficialReleaseVersion();
    if (!official) {
      throw new BadRequestException(
        'No official Super App release exists yet. Build and verify an official release first.',
      );
    }
    if (sourceReleaseVersion !== official) {
      throw new BadRequestException(
        `Only the current Live official release (${official}) can be published to stores.`,
      );
    }
    const row = await this.versionRepository.findOne({
      where: { superAppVersion: sourceReleaseVersion, releasedAt: Not(IsNull()) },
    });
    if (!row) {
      throw new BadRequestException(
        `${sourceReleaseVersion} is not a verified official release. Build and verify the official release first.`,
      );
    }
    const sourceCommit = String(row.releaseCommitSha || '').trim();
    if (!/^[0-9a-f]{40}$/i.test(sourceCommit)) {
      throw new BadRequestException(
        `${sourceReleaseVersion} has no recorded source commit. Build and verify a new official release with the updated pipeline before publishing to stores.`,
      );
    }
    return row;
  }

  private isUniqueViolation(err: any): boolean {
    return err?.code === '23505' || err?.driverError?.code === '23505';
  }

  private async allocateRelease(
    sourceReleaseVersion: string,
    platform: StorePublishPlatformDto,
    storeVersionName: string,
    track: string,
    actor?: string,
  ): Promise<SuperAppStoreRelease> {
    let lastError: any;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await this.dataSource.transaction(async (manager) => {
          const repo = manager.getRepository(SuperAppStoreRelease);
          const latest = await repo.findOne({
            where: { platform },
            order: { storeBuildNumber: 'DESC' },
          });
          const nextBuildNumber = (latest?.storeBuildNumber || 0) + 1;
          const entity = repo.create({
            sourceReleaseVersion,
            platform,
            storeVersionName,
            storeBuildNumber: nextBuildNumber,
            status: 'PENDING',
            track,
            playStoreTrack: platform === 'ANDROID' ? track : null,
            appStoreStatus: platform === 'IOS' ? 'NONE' : null,
            triggeredBy: actor || null,
            stages: initialStages(platform),
          });
          return repo.save(entity);
        });
      } catch (err: any) {
        lastError = err;
        if (!this.isUniqueViolation(err)) throw err;
      }
    }
    throw lastError;
  }

  /**
   * Promote the current Live official release to a store submission.
   * Store version name defaults to the platform's previous store version
   * (1.0.0 for the first publication); the store build number is allocated
   * monotonically per platform by the backend and never reused.
   */
  async triggerStorePublish(
    dto: TriggerStorePublishDto,
    actor?: string,
  ): Promise<any> {
    const platform = dto.platform;
    const latest = await this.latestForPlatform(platform);
    const track = this.validateTrack(platform, dto.track || latest?.track || undefined);
    const official = await this.superAppService.resolveOfficialReleaseVersion();
    const sourceReleaseVersion = this.normalizeReleaseVersion(
      dto.sourceReleaseVersion || official || '',
    );
    if (!dto.sourceReleaseVersion && !official) {
      throw new BadRequestException(
        'No official Super App release exists yet. Build and verify an official release first.',
      );
    }
    const sourceRow = await this.assertOfficialRelease(sourceReleaseVersion);

    const storeVersionName = (
      dto.storeVersionName ||
      latest?.storeVersionName ||
      DEFAULT_STORE_VERSION
    ).trim();
    if (!/^\d+\.\d+\.\d+$/.test(storeVersionName)) {
      throw new BadRequestException(
        'Store version must be x.y.z without a leading v (e.g. 1.0.0).',
      );
    }

    const inProgress = await this.storeReleaseRepository.findOne({
      where: {
        sourceReleaseVersion,
        platform,
        storeVersionName,
        status: In(['PENDING', 'BUILDING']),
      },
    });
    if (inProgress) {
      throw new ConflictException(
        `A store publish for ${sourceReleaseVersion} as ${platform} ${storeVersionName} is already in progress (build ${inProgress.storeBuildNumber}).`,
      );
    }

    const release = await this.allocateRelease(
      sourceReleaseVersion,
      platform,
      storeVersionName,
      track,
      actor,
    );

    const jenkins = await this.jenkinsService.triggerStorePublish({
      appName: 'superapp',
      sourceReleaseVersion,
      sourceReleaseRef: String(sourceRow.releaseCommitSha || '').trim(),
      storeVersionName,
      storeBuildNumber: release.storeBuildNumber,
      platform,
      track,
    });
    if (!jenkins.success) {
      release.status = 'FAILED';
      release.errorMessage = `Failed to trigger Jenkins store publish pipeline: ${jenkins.message}`;
      release.completedAt = new Date();
      await this.storeReleaseRepository.save(release);
      throw new BadGatewayException(release.errorMessage);
    }

    release.status = 'BUILDING';
    release.jenkinsQueueId = jenkins.queueId ?? null;
    release.startedAt = new Date();
    const saved = await this.storeReleaseRepository.save(release);

    try {
      await this.notificationsService.notifyAdmins(
        'SuperApp Store Publish Started',
        `Store publish started: ${platform} ${storeVersionName} (build ${saved.storeBuildNumber}) from Live official release ${sourceReleaseVersion} on ${track}.`,
        'STORE_PUBLISH_STARTED',
        undefined,
        {
          releaseVersion: sourceReleaseVersion,
          version: sourceReleaseVersion,
          storeVersionName,
          storeBuildNumber: saved.storeBuildNumber,
          platform,
          track,
          miniAppSet: 'release',
        },
        { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
      );
    } catch (err: any) {
      this.logger.warn(`Store publish start notification failed: ${err?.message}`);
    }

    return this.present(saved);
  }

  async handleStorePublishCallback(dto: StorePublishCallbackDto): Promise<any> {
    const sourceReleaseVersion = this.normalizeReleaseVersion(
      dto.sourceReleaseVersion,
    );
    const release = await this.storeReleaseRepository.findOne({
      where: {
        sourceReleaseVersion,
        platform: dto.platform,
        storeVersionName: dto.storeVersionName,
        storeBuildNumber: dto.storeBuildNumber,
      },
    });
    if (!release) {
      throw new NotFoundException(
        `Store publish submission not found for ${dto.platform} ${dto.storeVersionName} (${dto.storeBuildNumber}).`,
      );
    }

    const isSuccess = ['COMPLETED', 'SUCCESS'].includes(
      String(dto.status || '').toUpperCase(),
    );
    const now = new Date();
    const errorMessage = isSuccess
      ? null
      : dto.errorMessage ||
        dto.message ||
        'Store publish pipeline failed. Check the Jenkins build log.';

    release.status = isSuccess ? 'COMPLETED' : 'FAILED';
    release.completedAt = now;
    release.errorMessage = errorMessage;
    if (dto.artifactUrl) release.artifactUrl = dto.artifactUrl;
    if (dto.track) {
      const normalizedTrack = dto.track.trim().toLowerCase();
      const allowed: readonly string[] =
        release.platform === 'ANDROID' ? ANDROID_STORE_TRACKS : IOS_STORE_TRACKS;
      if (allowed.includes(normalizedTrack)) {
        release.track = normalizedTrack;
        if (release.platform === 'ANDROID') release.playStoreTrack = normalizedTrack;
      }
    }
    const stages = { ...(release.stages || {}) };
    for (const key of Object.keys(stages)) {
      stages[key] = {
        ...stages[key],
        status: isSuccess ? 'COMPLETED' : 'FAILED',
        details: isSuccess
          ? 'Store publish finished.'
          : errorMessage,
        updatedAt: now.toISOString(),
      };
    }
    release.stages = stages;

    if (isSuccess) {
      release.storePublishedAt = now;
      if (release.platform === 'IOS') {
        release.appStoreStatus =
          release.track === 'appstore' ? 'IN_REVIEW' : 'TESTFLIGHT';
      }
    } else {
      release.storePublishedAt = null;
      if (release.platform === 'IOS') release.appStoreStatus = 'NONE';
    }

    const saved = await this.storeReleaseRepository.save(release);
    const versionDisplay = `${saved.storeVersionName} (${saved.storeBuildNumber})`;

    try {
      await this.notificationsService.notifyAdmins(
        isSuccess
          ? 'SuperApp Store Publish Succeeded'
          : 'SuperApp Store Publish Failed',
        isSuccess
          ? `${saved.platform} store version ${versionDisplay} was submitted on ${saved.track || 'store'} from internal release ${sourceReleaseVersion}.`
          : `${saved.platform} store version ${versionDisplay} failed: ${errorMessage}`,
        isSuccess ? 'STORE_PUBLISH_SUCCEEDED' : 'STORE_PUBLISH_FAILED',
        undefined,
        {
          releaseVersion: sourceReleaseVersion,
          version: sourceReleaseVersion,
          storeVersionName: saved.storeVersionName,
          storeBuildNumber: saved.storeBuildNumber,
          platform: saved.platform,
          track: saved.track,
          miniAppSet: 'release',
        },
        { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
      );
    } catch (err: any) {
      this.logger.warn(`Store publish result notification failed: ${err?.message}`);
    }

    await this.emailPlatformAdmins(saved, isSuccess, errorMessage || undefined);

    return { success: true, release: this.present(saved) };
  }

  private async emailPlatformAdmins(
    release: SuperAppStoreRelease,
    success: boolean,
    errorMessage?: string,
  ): Promise<void> {
    if (!this.mailService?.sendStorePublishEmail || !this.userRepository?.find) {
      return;
    }
    let users: Identity[] = [];
    try {
      users = await this.userRepository.find({
        relations: { staffProfile: { role: true } },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to load platform users for store email: ${err?.message}`);
      return;
    }
    const emails = new Set<string>();
    for (const user of users) {
      const roleName = String(user?.staffProfile?.role?.name || '')
        .trim()
        .toUpperCase();
      const email = String(user?.email || '').trim().toLowerCase();
      if (email && (roleName === 'SUPER_ADMIN' || roleName === 'PLATFORM_ADMIN')) {
        emails.add(email);
      }
    }
    const backofficeBase = resolveBackofficeBaseUrl(
      this.configService.get<string>('BACKOFFICE_BASE_URL') ||
        this.configService.get<string>('WEBAPP_URL'),
    );
    for (const email of emails) {
      try {
        await this.mailService.sendStorePublishEmail(email, {
          sourceReleaseVersion: release.sourceReleaseVersion,
          storeVersionName: release.storeVersionName,
          storeBuildNumber: release.storeBuildNumber,
          platform: release.platform,
          track: release.track || '',
          status: success ? 'COMPLETED' : 'FAILED',
          errorMessage,
          consoleUrl: `${backofficeBase}/releases`,
        });
      } catch (err: any) {
        this.logger.warn(
          `Failed to send store publish email to ${email}: ${err?.message}`,
        );
      }
    }
  }
}
