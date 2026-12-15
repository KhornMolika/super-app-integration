import { MiniAppAccess } from '../access/miniapp-access.policy';
import { MiniAppAllowedActionsService } from './allowed-actions.service';

const orgAdmin = {
  sub: 'user-1',
  roles: ['ORG_ADMIN'],
  organizationId: 'org-1',
};

const platformAdmin = {
  sub: 'user-2',
  roles: ['PLATFORM_ADMIN'],
  organizationId: 'platform',
};

const superAdmin = {
  sub: 'user-3',
  roles: ['SUPER_ADMIN'],
  organizationId: 'platform',
};

function serviceWith(options: {
  level?: MiniAppAccess;
  levels?: Map<string, MiniAppAccess>;
  scans?: Map<string, Date>;
  versions?: any[];
  events?: any[];
}) {
  const access = {
    levelFor: jest.fn(async () => options.level ?? MiniAppAccess.ADMIN),
    levelsFor: jest.fn(async () => options.levels ?? new Map()),
  };
  const runs = {
    passedScanAtByVersion: jest.fn(async () => options.scans ?? new Map()),
  };
  const versionRepository = {
    find: jest.fn(async () => options.versions ?? []),
  };
  const statusEventRepository = {
    find: jest.fn(async () => options.events ?? []),
  };
  const service = new MiniAppAllowedActionsService(
    access as any,
    runs as any,
    versionRepository as any,
    statusEventRepository as any,
  );
  return { service, access, runs, versionRepository, statusEventRepository };
}

describe('MiniAppAllowedActionsService', () => {
  it('offers DRAFT requester actions only from the shared contract', async () => {
    const { service } = serviceWith({ level: MiniAppAccess.OWN });
    const app = {
      id: 'app-1',
      appStatus: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      ownerId: 'user-1',
      versions: [
        { id: 'v1', status: 'DRAFT', version: '1.0.0', createdAt: new Date() },
      ],
    };

    const result = await service.forApp(app, orgAdmin);

    expect(result.phase).toBe('draft');
    expect(result.actions.view).toBe(true);
    expect(result.actions.edit).toBe(true);
    expect(result.actions.submit).toBe(true);
    expect(result.actions.deleteApp).toBe(true);
    expect(result.actions.approve).toBe(false);
    expect(result.actions.publishRevision).toBe(false);
  });

  it('lets an organization admin edit and delete a draft app or draft revision', async () => {
    const draftApp = {
      id: 'app-1',
      appStatus: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      ownerId: 'someone-else',
      versions: [
        { id: 'v1', status: 'DRAFT', version: '1.0.0', createdAt: new Date() },
      ],
    };
    const liveWithDraftRevision = {
      id: 'app-2',
      appStatus: 'LIVE',
      integrationMethod: 'WEBVIEW',
      ownerId: 'someone-else',
      versions: [
        { id: 'v2', status: 'DRAFT', version: '2.0.0', createdAt: new Date() },
        { id: 'v1', status: 'ACTIVE', version: '1.0.0', createdAt: new Date(0) },
      ],
    };

    const { service } = serviceWith({ level: MiniAppAccess.ADMIN });
    const draft = await service.forApp(draftApp, orgAdmin);
    expect(draft.actions.view).toBe(true);
    expect(draft.actions.edit).toBe(true);
    expect(draft.actions.deleteApp).toBe(true);

    const revision = await service.forApp(liveWithDraftRevision, orgAdmin);
    expect(revision.actions.view).toBe(true);
    expect(revision.actions.edit).toBe(true);
    expect(revision.actions.deleteRevision).toBe(true);
  });

  it('gives platform admin review actions without edit or publish', async () => {
    const { service } = serviceWith({
      level: MiniAppAccess.ADMIN,
      scans: new Map([['v1', new Date('2026-01-01T00:00:00Z')]]),
    });
    const app = {
      id: 'app-1',
      appStatus: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      versions: [
        {
          id: 'v1',
          status: 'PENDING_REVIEW',
          version: '1.0.0',
          createdAt: new Date(),
        },
      ],
    };

    const result = await service.forApp(app, platformAdmin);

    expect(result.phase).toBe('review');
    expect(result.actions.approve).toBe(true);
    expect(result.actions.requestChanges).toBe(true);
    expect(result.actions.edit).toBe(false);
    expect(result.actions.submit).toBe(false);
    expect(result.actions.publishRevision).toBe(false);
    expect(result.actions.revertToDraft).toBe(false);
  });

  it('shows Super Admin only Approve and Request changes on a pending review', async () => {
    const { service } = serviceWith({
      level: MiniAppAccess.ADMIN,
      scans: new Map([['v1', new Date('2026-01-01T00:00:00Z')]]),
    });
    const app = {
      id: 'app-1',
      appStatus: 'DRAFT',
      integrationMethod: 'WEBVIEW',
      versions: [
        {
          id: 'v1',
          status: 'PENDING_REVIEW',
          version: '1.0.0',
          createdAt: new Date(),
        },
      ],
    };

    const result = await service.forApp(app, superAdmin);

    expect(result.actions.approve).toBe(true);
    expect(result.actions.requestChanges).toBe(true);
    expect(result.actions.revertToDraft).toBe(false);
    expect(result.actions.submit).toBe(false);
  });

  it('puts the post-suspension scan gate into resume', async () => {
    const app = {
      id: 'app-1',
      appStatus: 'SUSPENDED',
      integrationMethod: 'WEBVIEW',
      suspension: { suspendedAt: '2026-01-02T00:00:00Z' },
      versions: [
        { id: 'active-1', status: 'ACTIVE', version: '1.0.0', createdAt: new Date() },
      ],
    };

    const stale = serviceWith({
      level: MiniAppAccess.ADMIN,
      scans: new Map([['active-1', new Date('2026-01-01T00:00:00Z')]]),
    });
    expect((await stale.service.forApp(app, platformAdmin)).actions.resume).toBe(false);

    const fresh = serviceWith({
      level: MiniAppAccess.ADMIN,
      scans: new Map([['active-1', new Date('2026-01-03T00:00:00Z')]]),
    });
    expect((await fresh.service.forApp(app, platformAdmin)).actions.resume).toBe(true);
  });

  it('attaches the same payload to list rows in one batch', async () => {
    const versions = [
      { id: 'v1', miniAppId: 'app-1', status: 'DRAFT', version: '1.0.0', createdAt: new Date() },
      { id: 'v2', miniAppId: 'app-2', status: 'PENDING_REVIEW', version: '2.0.0', createdAt: new Date() },
    ];
    const { service, runs, versionRepository } = serviceWith({
      levels: new Map([
        ['app-1', MiniAppAccess.OWN],
        ['app-2', MiniAppAccess.ADMIN],
      ]),
      versions,
      scans: new Map([['v2', new Date('2026-01-01T00:00:00Z')]]),
    });

    const rows = [
      { id: 'app-1', appStatus: 'DRAFT', integrationMethod: 'WEBVIEW', versions: [] },
      { id: 'app-2', appStatus: 'DRAFT', integrationMethod: 'WEBVIEW', versions: [] },
    ];
    const result = await service.attachToList(rows, {
      ...orgAdmin,
      permissions: ['miniapp:approve'],
    });

    expect(versionRepository.find).toHaveBeenCalledTimes(1);
    expect(runs.passedScanAtByVersion).toHaveBeenCalledTimes(1);
    expect(result[0].allowedActions.actions.submit).toBe(true);
    expect(result[0].allowedActions.actions.approve).toBe(false);
    expect(result[0].allowedActions.actions.deleteApp).toBe(true);
    expect(result[1].allowedActions.actions.approve).toBe(true);
    expect(result[1].allowedActions.actions.edit).toBe(false);
  });
});
