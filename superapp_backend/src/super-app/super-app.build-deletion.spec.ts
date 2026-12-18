import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SuperAppService } from './super-app.service';

function build(opts: {
  rows: any[];
  apps?: any[];
  storeRows?: any[];
  official?: string | null;
}) {
  const rows = opts.rows.map((r) => ({
    isRelease: false,
    releasedAt: null,
    publishedAt: null,
    ...r,
  }));
  const capRepo = {
    find: jest.fn(async () => [...rows]),
    findOne: jest.fn(
      async ({ where }: any) =>
        rows.find((r) => r.superAppVersion === where?.superAppVersion) ?? null,
    ),
    delete: jest.fn(async ({ superAppVersion }: any) => {
      const i = rows.findIndex((r) => r.superAppVersion === superAppVersion);
      if (i >= 0) rows.splice(i, 1);
      return { affected: i >= 0 ? 1 : 0 };
    }),
    save: jest.fn(),
    update: jest.fn(),
  };
  const appRepo = { find: jest.fn(async () => opts.apps ?? []) };
  const storeRepo = { find: jest.fn(async () => opts.storeRows ?? []) };
  const config = { get: (_k: string, d?: any) => d };
  const caps = { getCapabilities: jest.fn(async () => []) };
  const svc = new SuperAppService(
    capRepo as any,
    appRepo as any,
    config as any,
    caps as any,
    undefined,
    storeRepo as any,
  );
  jest
    .spyOn(svc, 'readReleaseManifest')
    .mockReturnValue(null);
  jest
    .spyOn(svc, 'resolveOfficialReleaseVersion')
    .mockResolvedValue(opts.official === undefined ? 'v2.0.0' : opts.official);
  return { svc, capRepo, storeRepo };
}

const OFFICIAL_ROWS = [
  {
    superAppVersion: 'v2.0.0',
    capabilities: ['x'],
    isRelease: true,
    releasedAt: new Date('2026-02-01T00:00:00Z'),
    publishedAt: new Date('2026-02-01T00:00:00Z'),
  },
  {
    superAppVersion: 'v1.5.0',
    capabilities: ['x'],
    isRelease: true,
    releasedAt: new Date('2026-01-01T00:00:00Z'),
    publishedAt: new Date('2026-01-01T00:00:00Z'),
  },
  {
    superAppVersion: 'v2.1.0',
    capabilities: ['x'],
    publishedAt: new Date('2026-02-02T00:00:00Z'),
  },
];

describe('SuperAppService build deletion', () => {
  it('allows deleting an unused test build from apk-test-builds', async () => {
    const { svc, capRepo } = build({ rows: OFFICIAL_ROWS });
    await expect(svc.getBuildDeletionTarget('2.1.0')).resolves.toEqual({
      version: 'v2.1.0',
      isOfficial: false,
      repoName: 'apk-test-builds',
    });
    await svc.deleteBuildVersionRecord('v2.1.0');
    expect(capRepo.delete).toHaveBeenCalledWith({
      superAppVersion: 'v2.1.0',
    });
  });

  it('allows deleting an unused archived official release from apk-releases', async () => {
    const { svc } = build({ rows: OFFICIAL_ROWS });
    await expect(svc.getBuildDeletionTarget('v1.5.0')).resolves.toEqual({
      version: 'v1.5.0',
      isOfficial: true,
      repoName: 'apk-releases',
    });
  });

  it('blocks deleting the current Live official release', async () => {
    const { svc } = build({ rows: OFFICIAL_ROWS });
    await expect(svc.getBuildDeletionTarget('v2.0.0')).rejects.toThrow(
      BadRequestException,
    );
    await expect(svc.getBuildDeletionTarget('v2.0.0')).rejects.toThrow(
      /current Live official release/i,
    );
  });

  it('blocks deleting an archived official release referenced by a store submission', async () => {
    const { svc } = build({
      rows: OFFICIAL_ROWS,
      storeRows: [{ sourceReleaseVersion: 'v1.5.0' }],
    });
    await expect(svc.getBuildDeletionTarget('v1.5.0')).rejects.toThrow(
      /store submission/i,
    );
  });

  it('blocks deleting an archived official release referenced by a MiniApp', async () => {
    const { svc } = build({
      rows: OFFICIAL_ROWS,
      apps: [{ integrationConfig: { superAppReleaseVersion: 'v1.5.0' } }],
    });
    await expect(svc.getBuildDeletionTarget('v1.5.0')).rejects.toThrow(
      /MiniApp release/i,
    );
  });

  it('blocks deleting a test build held by a MiniApp', async () => {
    const { svc } = build({
      rows: OFFICIAL_ROWS,
      apps: [{ activeTestVersion: 'v2.1.0' }],
    });
    await expect(svc.getBuildDeletionTarget('v2.1.0')).rejects.toThrow(
      /MiniApp test build/i,
    );
  });

  it('blocks deleting an unverified official release build', async () => {
    const { svc } = build({
      rows: [
        ...OFFICIAL_ROWS,
        { superAppVersion: 'v2.2.0', capabilities: ['x'], isRelease: true },
      ],
    });
    await expect(svc.getBuildDeletionTarget('v2.2.0')).rejects.toThrow(
      /not been verified/i,
    );
  });

  it('rejects invalid and missing versions', async () => {
    const { svc } = build({ rows: OFFICIAL_ROWS });
    await expect(svc.getBuildDeletionTarget('bad')).rejects.toThrow(
      BadRequestException,
    );
    await expect(svc.getBuildDeletionTarget('v9.9.9')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('removes only orphaned, unprotected version records after pruning', async () => {
    const { svc } = build({
      rows: [
        ...OFFICIAL_ROWS,
        {
          superAppVersion: 'v1.4.0',
          capabilities: ['x'],
          isRelease: true,
          releasedAt: new Date('2025-12-01T00:00:00Z'),
          publishedAt: new Date('2025-12-01T00:00:00Z'),
        },
        {
          superAppVersion: 'v2.2.0',
          capabilities: ['x'],
          publishedAt: new Date('2026-02-03T00:00:00Z'),
        },
        {
          superAppVersion: 'v2.3.0',
          capabilities: ['x'],
          publishedAt: new Date('2026-02-04T00:00:00Z'),
        },
        { superAppVersion: 'v2.4.0', capabilities: ['x'] },
      ],
      apps: [
        { activeTestVersion: 'v2.3.0' },
        { integrationConfig: { superAppReleaseVersion: 'v1.4.0' } },
      ],
      storeRows: [{ sourceReleaseVersion: 'v1.4.0' }],
    });

    const res = await svc.pruneOrphanedBuildVersionRecords({
      testVersionsPresent: ['v2.2.0'],
      releaseVersionsPresent: ['v2.0.0'],
    });

    expect(res.removed.sort()).toEqual(['v1.5.0', 'v2.1.0']);
    expect(res.skipped.map((s) => s.version).sort()).toEqual([
      'v1.4.0',
      'v2.3.0',
    ]);
  });
});
