import { SuperAppService } from './super-app.service';

/**
 * Official releases and test builds share one version sequence, and the
 * release history is built from the registry. Data shaped like prod on
 * 2026-11-29: test builds up to v1.5.2, official release v1.5.3 (which was
 * kept only in a file), next test build suggested as v1.5.3 (a clash), and
 * "SA Old Build(s)" hardcoded to v0.0.1.
 */
type Row = {
  superAppVersion: string;
  capabilities: string[];
  publishedAt?: Date | null;
  isRelease?: boolean;
  releasedAt?: Date | null;
  createdAt: Date;
};

const at = (d: string) => new Date(`2026-11-${d}Z`);

function build(rows: Row[], apps: any[] = []) {
  const store = rows.map((r) => ({
    isRelease: false,
    releasedAt: null,
    publishedAt: null,
    ...r,
  }));
  const capRepo = {
    find: jest.fn(async (opts?: any) =>
      opts?.where && 'releasedAt' in opts.where
        ? store.filter((r) => r.releasedAt)
        : [...store],
    ),
    findOne: jest.fn(async ({ where, order }: any) => {
      let list = [...store];
      if (where?.superAppVersion)
        list = list.filter((r) => r.superAppVersion === where.superAppVersion);
      if (where && 'releasedAt' in where)
        list = list.filter((r) => r.releasedAt);
      if (where?.isRelease === false) list = list.filter((r) => !r.isRelease);
      if (order?.createdAt === 'DESC')
        list.sort((a, b) => +b.createdAt - +a.createdAt);
      return list[0] ?? null;
    }),
    save: jest.fn(async (x: any) => {
      const i = store.findIndex((r) => r.superAppVersion === x.superAppVersion);
      if (i >= 0) Object.assign(store[i], x);
      else
        store.push({
          isRelease: false,
          releasedAt: null,
          publishedAt: null,
          createdAt: new Date(),
          ...x,
        });
      return x;
    }),
    update: jest.fn(),
  };
  const appRepo = {
    find: jest.fn(async (opts?: any) =>
      opts?.where?.activeTestVersion
        ? apps.filter(
            (a) => a.activeTestVersion === opts.where.activeTestVersion,
          )
        : apps,
    ),
  };
  const config = { get: (_k: string, d?: any) => d };
  const caps = { getCapabilities: jest.fn(async () => [{ key: 'x' }]) };
  const svc = new SuperAppService(
    capRepo as any,
    appRepo as any,
    config as any,
    caps as any,
  );
  // Never read the real data/super_app_release.json in a test
  const manifest = jest
    .spyOn(svc as any, 'readReleaseManifest')
    .mockReturnValue(null);
  return { svc, store, manifest };
}

const PROD_ROWS: Row[] = [
  {
    superAppVersion: 'v1.4.9',
    capabilities: ['x'],
    publishedAt: at('27T08:09:41'),
    createdAt: at('27T08:05:00'),
  },
  {
    superAppVersion: 'v1.5.0',
    capabilities: ['x'],
    publishedAt: at('29T07:06:22'),
    createdAt: at('29T07:01:33'),
  },
  {
    superAppVersion: 'v1.5.1',
    capabilities: ['x'],
    createdAt: at('29T07:04:04'),
  },
  {
    superAppVersion: 'v1.5.2',
    capabilities: ['x'],
    createdAt: at('29T07:09:29'),
  },
  {
    superAppVersion: 'v1.5.3',
    capabilities: ['x'],
    isRelease: true,
    publishedAt: at('29T07:40:00'),
    releasedAt: at('29T07:40:00'),
    createdAt: at('29T07:40:00'),
  },
];
const PROD_APPS = [
  {
    id: 'nova',
    name: 'Nova Insurance FSA',
    lifecycleStatus: 'ACTIVE',
    buildStatus: 'COMPLETED',
    activeTestVersion: 'v1.5.2',
  },
  {
    id: 'git',
    name: 'Public Repo Mini App',
    lifecycleStatus: 'ACTIVE',
    buildStatus: 'COMPLETED',
    activeTestVersion: 'v1.5.0',
    integrationConfig: { superAppReleaseVersion: 'v1.5.3' },
  },
];

describe('SuperAppService official releases', () => {
  it('a test build never gets the number of the live release (one sequence)', async () => {
    const { svc } = build(PROD_ROWS, PROD_APPS);
    expect(await svc.resolveOfficialReleaseVersion()).toBe('v1.5.3');
    expect(await svc.getNextSuggestedVersion()).toBe('v1.5.4');
    expect(await svc.getNextOfficialReleaseVersion()).toBe('v1.5.4');
  });

  it('history lists real releases as LIVE / ARCHIVED and test builds as test builds', async () => {
    const rows = PROD_ROWS.map((r) =>
      r.superAppVersion === 'v1.4.9'
        ? { ...r, isRelease: true, releasedAt: at('27T08:09:41') }
        : r,
    );
    const { svc } = build(rows, PROD_APPS);
    const history = await svc.getReleaseHistory();
    expect(history.map((r) => [r.version, r.type])).toEqual([
      ['v1.5.3', 'LIVE_OFFICIAL'],
      ['v1.5.2', 'TEST_BUILD'], // held by Nova, below the live release
      ['v1.5.0', 'TEST_BUILD'],
      ['v1.4.9', 'ARCHIVED'], // the release before v1.5.3
    ]); // v1.5.1 was never built and nobody holds it
    const live = history[0];
    expect(live.apkSize).toBeNull();
    expect(live.apkUrl).toContain('type=release&version=v1.5.3');
    expect(live.bundledMiniApps.map((a: any) => a.name)).toContain(
      'Public Repo Mini App',
    );

    const eco = await svc.getEcosystemStatus();
    expect(eco.officialReleaseVersion).toBe('v1.5.3');
    expect(eco.previousReleases.map((r: any) => r.version)).toEqual(['v1.4.9']);
    expect(eco.superAppVersion).toBe('v1.5.2');
  });

  it('a test build above the live release is the candidate', async () => {
    const rows: Row[] = [
      ...PROD_ROWS,
      {
        superAppVersion: 'v1.5.4',
        capabilities: ['x'],
        publishedAt: at('29T09:00:00'),
        createdAt: at('29T08:55:00'),
      },
    ];
    const { svc } = build(rows, PROD_APPS);
    const history = await svc.getReleaseHistory();
    expect(history[0]).toMatchObject({
      version: 'v1.5.4',
      type: 'CANDIDATE_ASSEMBLY',
    });
    expect(history[1]).toMatchObject({
      version: 'v1.5.3',
      type: 'LIVE_OFFICIAL',
    });
    // Official target continues from Live v1.5.3, not from test build v1.5.4.
    expect(await svc.getNextOfficialReleaseVersion()).toBe('v1.5.4');
    expect(await svc.releaseVersionProblem('v1.5.4')).toBeNull();
  });

  it('official target ignores test builds above the Live release and reuses the next official line', async () => {
    const rows: Row[] = [
      ...PROD_ROWS,
      {
        superAppVersion: 'v1.5.4',
        capabilities: ['x'],
        publishedAt: at('29T09:00:00'),
        createdAt: at('29T08:55:00'),
      },
      {
        superAppVersion: 'v1.5.5',
        capabilities: ['x'],
        publishedAt: at('29T09:10:00'),
        createdAt: at('29T09:05:00'),
      },
    ];
    const { svc, store } = build(rows, PROD_APPS);
    expect(await svc.getNextOfficialReleaseVersion()).toBe('v1.5.4');

    await svc.reserveReleaseVersion('v1.5.4');
    expect(await svc.getNextOfficialReleaseVersion()).toBe('v1.5.4');
    expect(
      (store.find((r) => r.superAppVersion === 'v1.5.4') as any)?.isRelease,
    ).toBe(true);
    expect(await svc.getAndRegisterNextVersion()).toBe('v1.5.6');
  });

  it('allows an internal official release to reuse any existing test build version above the Live release', async () => {
    const rows: Row[] = [
      ...PROD_ROWS,
      {
        superAppVersion: 'v1.5.5',
        capabilities: ['x'],
        publishedAt: at('29T09:10:00'),
        createdAt: at('29T09:05:00'),
      },
    ];
    const { svc, store } = build(rows, PROD_APPS);
    expect(await svc.releaseVersionProblem('v1.5.5')).toBeNull();
    await svc.reserveReleaseVersion('v1.5.5');
    expect(
      (store.find((r) => r.superAppVersion === 'v1.5.5') as any)?.isRelease,
    ).toBe(true);
  });

  it('with no release yet there is no live version and no old build', async () => {
    const { svc } = build(
      PROD_ROWS.filter((r) => r.superAppVersion !== 'v1.5.3'),
      PROD_APPS,
    );
    expect(await svc.resolveOfficialReleaseVersion()).toBeNull();
    const eco = await svc.getEcosystemStatus();
    expect(eco.officialReleaseVersion).toBeNull();
    expect(eco.previousReleases).toEqual([]);
    expect(
      (await svc.getReleaseHistory()).some((r) => r.type === 'ARCHIVED'),
    ).toBe(false);
  });

  it('refuses a release version that is taken, too old or malformed', async () => {
    const { svc } = build(PROD_ROWS, PROD_APPS);
    expect(await svc.releaseVersionProblem('v1.5.3')).toMatch(
      /already an official release\. Use v1\.5\.4/,
    );
    expect(await svc.releaseVersionProblem('v1.5.0')).toMatch(
      /not newer than the live release/,
    );
    expect(await svc.releaseVersionProblem('v1.4.1')).toMatch(
      /not newer than the live release v1\.5\.3/,
    );
    expect(await svc.releaseVersionProblem('1.5')).toMatch(
      /not a version like/,
    );
    expect(await svc.releaseVersionProblem('v1.5.4')).toBeNull();
    expect(await svc.releaseVersionProblem('1.5.4')).toBeNull();
  });

  it('a release that is building holds its number: test builds skip it, a retry keeps it', async () => {
    const { svc } = build(PROD_ROWS, PROD_APPS);
    await svc.reserveReleaseVersion('v1.5.4');
    expect(await svc.getNextOfficialReleaseVersion()).toBe('v1.5.4');
    expect(await svc.releaseVersionProblem('v1.5.4')).toBeNull();
    expect(await svc.getAndRegisterNextVersion()).toBe('v1.5.5');
  });

  it('a successful release becomes Live and the previous one an old build', async () => {
    const { svc, store } = build(PROD_ROWS, PROD_APPS);
    await svc.reserveReleaseVersion('v1.5.4');
    await svc.markOfficialRelease('v1.5.4', at('29T10:00:00'), 'd'.repeat(40));
    expect(await svc.resolveOfficialReleaseVersion()).toBe('v1.5.4');
    expect(
      (store.find((r) => r.superAppVersion === 'v1.5.4') as any)
        ?.releaseCommitSha,
    ).toBe('d'.repeat(40));
    const eco = await svc.getEcosystemStatus();
    expect(eco.previousReleases.map((r: any) => r.version)).toEqual(['v1.5.3']);
    expect(await svc.getNextOfficialReleaseVersion()).toBe('v1.5.5');
    const types = Object.fromEntries(
      (await svc.getReleaseHistory()).map((r) => [r.version, r.type]),
    );
    expect(types).toMatchObject({
      'v1.5.4': 'LIVE_OFFICIAL',
      'v1.5.3': 'ARCHIVED',
    });
  });

  it('copies the release kept in super_app_release.json into the registry once', async () => {
    const { svc, store, manifest } = build(
      PROD_ROWS.filter((r) => r.superAppVersion !== 'v1.5.3'),
      PROD_APPS,
    );
    manifest.mockReturnValue({
      version: 'v1.5.3',
      releasedAt: '2026-11-29T07:40:00.000Z',
    });
    await svc.onApplicationBootstrap();
    const row = store.find((r) => r.superAppVersion === 'v1.5.3');
    expect(row).toMatchObject({
      isRelease: true,
      releasedAt: new Date('2026-11-29T07:40:00.000Z'),
    });
    expect(await svc.getNextSuggestedVersion()).toBe('v1.5.4');
  });

  it('a manifest written at verify time (no releasedAt) is not a release', async () => {
    const { svc, manifest } = build(
      PROD_ROWS.filter((r) => r.superAppVersion !== 'v1.5.3'),
      PROD_APPS,
    );
    manifest.mockReturnValue({ version: 'v1.9.9', releasedAt: null });
    expect(await svc.resolveOfficialReleaseVersion()).toBeNull();
  });
});
