import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { StorePublishService } from './store-publish.service';

function build(options: {
  rows?: any[];
  live?: string | null;
  commitSha?: string | null;
  jenkinsResult?: { success: boolean; message: string; queueId?: number };
  users?: any[];
} = {}) {
  const releaseCommitSha =
    options.commitSha === undefined ? 'a'.repeat(40) : options.commitSha;
  const store = options.rows ? options.rows.map((r) => ({ ...r })) : [];
  const released = new Set(options.live ? [options.live] : []);
  let idCounter = store.length;
  const storeRepo = {
    find: jest.fn(async (opts?: any) => {
      let list = [...store];
      if (!opts?.take) return list;
      return list.slice(0, opts.take);
    }),
    findOne: jest.fn(async ({ where, order }: any) => {
      let list = [...store];
      if (where?.platform) list = list.filter((r) => r.platform === where.platform);
      if (where?.status) {
        const values = Array.isArray(where.status?._value)
          ? where.status._value
          : where.status?._value !== undefined
            ? [where.status._value]
            : [where.status];
        list = list.filter((r) => values.includes(r.status));
      }
      if (where?.sourceReleaseVersion)
        list = list.filter((r) => r.sourceReleaseVersion === where.sourceReleaseVersion);
      if (where?.storeVersionName)
        list = list.filter((r) => r.storeVersionName === where.storeVersionName);
      if (where?.storeBuildNumber)
        list = list.filter((r) => r.storeBuildNumber === where.storeBuildNumber);
      if (order?.storeBuildNumber === 'DESC') {
        list.sort((a, b) => b.storeBuildNumber - a.storeBuildNumber);
      }
      return list[0] ?? null;
    }),
    create: jest.fn((x: any) => x),
    save: jest.fn(async (x: any) => {
      if (!x.id) x.id = `row-${++idCounter}`;
      const i = store.findIndex((r) => r.id === x.id);
      if (i >= 0) store[i] = x;
      else store.push(x);
      return x;
    }),
  };
  const versionRepo = {
    findOne: jest.fn(async ({ where }: any) =>
      released.has(where.superAppVersion)
        ? {
            superAppVersion: where.superAppVersion,
            releasedAt: new Date(),
            releaseCommitSha,
          }
        : null,
    ),
  };
  const userRepo = {
    find: jest.fn(async () => options.users || []),
  };
  const superAppService = {
    resolveOfficialReleaseVersion: jest.fn(async () => options.live ?? null),
  };
  const jenkinsService = {
    triggerStorePublish: jest.fn(
      async () =>
        options.jenkinsResult || {
          success: true,
          message: 'triggered',
          queueId: 42,
        },
    ),
  };
  const notificationsService = { notifyAdmins: jest.fn(async () => undefined) };
  const mailService = { sendStorePublishEmail: jest.fn(async () => undefined) };
  const configService = { get: (_k: string, d?: any) => d };
  const dataSource = {
    transaction: jest.fn(async (cb: any) =>
      cb({ getRepository: () => storeRepo }),
    ),
  };
  const svc = new StorePublishService(
    storeRepo as any,
    versionRepo as any,
    userRepo as any,
    superAppService as any,
    jenkinsService as any,
    notificationsService as any,
    mailService as any,
    configService as any,
    dataSource as any,
  );
  return {
    svc,
    store,
    storeRepo,
    versionRepo,
    superAppService,
    jenkinsService,
    notificationsService,
    mailService,
  };
}

describe('StorePublishService version separation', () => {
  it('publishes internal v2.0.0 as store 1.0.0 build 1 on the first store publish', async () => {
    const { svc, store, jenkinsService } = build({ live: 'v2.0.0' });
    const result = await svc.triggerStorePublish(
      { platform: 'ANDROID', track: 'internal' },
      'superadmin@example.com',
    );

    expect(result).toMatchObject({
      sourceReleaseVersion: 'v2.0.0',
      platform: 'ANDROID',
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      status: 'BUILDING',
      track: 'internal',
      playStoreTrack: 'internal',
      displayVersion: '1.0.0 (1)',
      triggeredBy: 'superadmin@example.com',
      jenkinsQueueId: 42,
    });
    expect(jenkinsService.triggerStorePublish).toHaveBeenCalledWith({
      appName: 'superapp',
      sourceReleaseVersion: 'v2.0.0',
      sourceReleaseRef: 'a'.repeat(40),
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      platform: 'ANDROID',
      track: 'internal',
    });
    expect(store).toHaveLength(1);
  });

  it('allocates store build numbers independently per platform', async () => {
    const { svc } = build({
      live: 'v2.3.0',
      rows: [
        {
          id: 'a1',
          sourceReleaseVersion: 'v2.0.0',
          platform: 'ANDROID',
          storeVersionName: '1.0.0',
          storeBuildNumber: 1,
          status: 'COMPLETED',
          track: 'internal',
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
        {
          id: 'a2',
          sourceReleaseVersion: 'v2.3.0',
          platform: 'ANDROID',
          storeVersionName: '1.0.0',
          storeBuildNumber: 2,
          status: 'COMPLETED',
          track: 'beta',
          createdAt: new Date('2026-02-01T00:00:00Z'),
        },
      ],
    });

    const ios = await svc.triggerStorePublish({ platform: 'IOS' });
    expect(ios).toMatchObject({
      platform: 'IOS',
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      track: 'testflight',
      appStoreStatus: 'NONE',
    });

    const android = await svc.triggerStorePublish({ platform: 'ANDROID' });
    expect(android).toMatchObject({
      storeVersionName: '1.0.0',
      storeBuildNumber: 3,
      track: 'beta',
    });
  });

  it('allows an explicit store marketing version independent of the internal tag', async () => {
    const { svc, jenkinsService } = build({ live: 'v2.0.0' });
    const result = await svc.triggerStorePublish({
      platform: 'ANDROID',
      storeVersionName: '1.0.1',
      track: 'production',
    });
    expect(result.storeVersionName).toBe('1.0.1');
    expect(jenkinsService.triggerStorePublish).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceReleaseVersion: 'v2.0.0',
        storeVersionName: '1.0.1',
        storeBuildNumber: 1,
      }),
    );
  });

  it('refuses a source that is not the current Live official release', async () => {
    const { svc, jenkinsService } = build({ live: 'v2.0.0' });
    await expect(
      svc.triggerStorePublish({
        platform: 'ANDROID',
        sourceReleaseVersion: 'v1.9.0',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      svc.triggerStorePublish({
        platform: 'ANDROID',
        sourceReleaseVersion: 'v2.0.0',
      }),
    ).resolves.toBeDefined();
    expect(jenkinsService.triggerStorePublish).toHaveBeenCalledTimes(1);
  });

  it('blocks store publishing when the Live official release has no recorded source commit', async () => {
    const { svc, jenkinsService, store } = build({
      live: 'v2.0.0',
      commitSha: null,
    });
    await expect(
      svc.triggerStorePublish({ platform: 'ANDROID' }),
    ).rejects.toThrow(/no recorded source commit/i);
    expect(jenkinsService.triggerStorePublish).not.toHaveBeenCalled();
    expect(store).toHaveLength(0);
  });

  it('rejects a store version with a leading v', async () => {
    const { svc } = build({ live: 'v2.0.0' });
    await expect(
      svc.triggerStorePublish({ platform: 'ANDROID', storeVersionName: 'v1.0.0' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an in-progress store publish for the same release/platform/version', async () => {
    const { svc } = build({
      live: 'v2.0.0',
      rows: [
        {
          id: 'active',
          sourceReleaseVersion: 'v2.0.0',
          platform: 'ANDROID',
          storeVersionName: '1.0.0',
          storeBuildNumber: 1,
          status: 'BUILDING',
          createdAt: new Date(),
        },
      ],
    });
    await expect(
      svc.triggerStorePublish({ platform: 'ANDROID' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('marks the submission failed when Jenkins cannot be triggered', async () => {
    const { svc, store } = build({
      live: 'v2.0.0',
      jenkinsResult: { success: false, message: 'Jenkins returned HTTP 500' },
    });
    await expect(
      svc.triggerStorePublish({ platform: 'ANDROID' }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(store[0]).toMatchObject({
      status: 'FAILED',
      errorMessage: expect.stringContaining('Jenkins returned HTTP 500'),
    });
  });
});

describe('StorePublishService overview and callbacks', () => {
  it('returns defaults with first store version 1.0.0 and next build numbers', async () => {
    const { svc } = build({
      live: 'v2.0.0',
      rows: [
        {
          id: 'a1',
          sourceReleaseVersion: 'v2.0.0',
          platform: 'ANDROID',
          storeVersionName: '1.1.0',
          storeBuildNumber: 4,
          status: 'COMPLETED',
          track: 'beta',
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
      ],
    });
    const overview = await svc.getOverview();
    expect(overview.officialReleaseVersion).toBe('v2.0.0');
    expect(overview.defaults.ANDROID).toEqual({
      storeVersionName: '1.1.0',
      nextBuildNumber: 5,
      track: 'beta',
    });
    expect(overview.defaults.IOS).toEqual({
      storeVersionName: '1.0.0',
      nextBuildNumber: 1,
      track: 'testflight',
    });
  });

  it('completes a submission via callback and records iOS App Store status', async () => {
    const { svc, notificationsService, mailService } = build({
      live: 'v2.0.0',
      rows: [
        {
          id: 'ios-1',
          sourceReleaseVersion: 'v2.0.0',
          platform: 'IOS',
          storeVersionName: '1.0.0',
          storeBuildNumber: 1,
          status: 'BUILDING',
          track: 'testflight',
          appStoreStatus: 'NONE',
          stages: { preflight: { status: 'RUNNING' } },
          createdAt: new Date(),
        },
      ],
      users: [
        {
          email: 'sa@example.com',
          staffProfile: { role: { name: 'SUPER_ADMIN' } },
        },
        {
          email: 'dev@example.com',
          staffProfile: { role: { name: 'MA_DEVELOPER' } },
        },
      ],
    });
    const result = await svc.handleStorePublishCallback({
      sourceReleaseVersion: 'v2.0.0',
      platform: 'IOS',
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      status: 'COMPLETED',
      track: 'testflight',
    });
    expect(result.release).toMatchObject({
      status: 'COMPLETED',
      appStoreStatus: 'TESTFLIGHT',
      errorMessage: null,
    });
    expect(result.release.storePublishedAt).toBeInstanceOf(Date);
    expect(result.release.stages.preflight.status).toBe('COMPLETED');
    expect(notificationsService.notifyAdmins).toHaveBeenCalledWith(
      'SuperApp Store Publish Succeeded',
      expect.stringContaining('1.0.0 (1)'),
      'STORE_PUBLISH_SUCCEEDED',
      undefined,
      expect.objectContaining({
        releaseVersion: 'v2.0.0',
        storeVersionName: '1.0.0',
        storeBuildNumber: 1,
        platform: 'IOS',
      }),
      { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
    );
    expect(mailService.sendStorePublishEmail).toHaveBeenCalledTimes(1);
    expect(mailService.sendStorePublishEmail).toHaveBeenCalledWith(
      'sa@example.com',
      expect.objectContaining({ status: 'COMPLETED', platform: 'IOS' }),
    );
  });

  it('records a failed callback with its error message', async () => {
    const { svc, notificationsService } = build({
      live: 'v2.0.0',
      rows: [
        {
          id: 'and-1',
          sourceReleaseVersion: 'v2.0.0',
          platform: 'ANDROID',
          storeVersionName: '1.0.0',
          storeBuildNumber: 1,
          status: 'BUILDING',
          track: 'internal',
          createdAt: new Date(),
        },
      ],
    });
    const result = await svc.handleStorePublishCallback({
      sourceReleaseVersion: 'v2.0.0',
      platform: 'ANDROID',
      storeVersionName: '1.0.0',
      storeBuildNumber: 1,
      status: 'FAILED',
      errorMessage: 'Upload key rejected',
    });
    expect(result.release).toMatchObject({
      status: 'FAILED',
      errorMessage: 'Upload key rejected',
      storePublishedAt: null,
    });
    expect(notificationsService.notifyAdmins).toHaveBeenCalledWith(
      'SuperApp Store Publish Failed',
      expect.stringContaining('Upload key rejected'),
      'STORE_PUBLISH_FAILED',
      undefined,
      expect.any(Object),
      { roles: ['SUPER_ADMIN', 'PLATFORM_ADMIN'] },
    );
  });
});
