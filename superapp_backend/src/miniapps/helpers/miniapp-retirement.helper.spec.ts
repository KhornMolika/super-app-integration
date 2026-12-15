import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MiniappRetirementHelper, RetirementActor } from './miniapp-retirement.helper';

const superAdmin: RetirementActor = { id: 'sa-1', name: 'Super', roles: ['SUPER_ADMIN'] };
const platformAdmin: RetirementActor = { id: 'pa-1', name: 'Platform', roles: ['PLATFORM_ADMIN'] };
const admin: RetirementActor = { id: 'ad-1', name: 'Regulator', roles: ['ORG_ADMIN'] };

const activeRow = (over: Record<string, any> = {}) => ({
  id: 'ver-1',
  version: '1.0.0',
  status: 'ACTIVE',
  shippedReleaseVersion: null,
  ...over,
});

function setup(opts: { active?: any; passedAt?: Date | null } = {}) {
  const repo = { save: jest.fn(async (a) => a) };
  const notifications = {
    createNotification: jest.fn(async () => ({})),
    notifyAdmins: jest.fn(async () => ({})),
  };
  const versions = {
    activeReleaseRow: jest.fn(async () =>
      opts.active === undefined ? activeRow() : opts.active,
    ),
    findRollbackTarget: jest.fn(async (_id: string, target: string) =>
      target === '1.0.0'
        ? { row: { id: 'ver-prev', version: '1.0.0' }, capabilities: [] }
        : null,
    ),
  };
  const runs = {
    passedScanAtForVersion: jest.fn(async () =>
      opts.passedAt === undefined ? new Date('2026-02-01T00:00:00.000Z') : opts.passedAt,
    ),
  };
  const log = jest.fn(async () => undefined);
  const helper = new MiniappRetirementHelper(
    repo as any,
    notifications as any,
    versions as any,
    runs as any,
  );
  return { helper, repo, notifications, versions, runs, log };
}

const app = (over: Record<string, any> = {}): any => ({
  id: 'app-1',
  appId: 'ma_test',
  name: 'Test',
  ownerId: 'dev-1',
  appStatus: 'LIVE',
  versionStage: 'ACTIVE',
  ...over,
});

describe('MiniappRetirementHelper', () => {
  describe('suspend', () => {
    it('needs a reason', async () => {
      const { helper, log } = setup();
      await expect(helper.suspend(app(), admin, { reason: ' ' }, log)).rejects.toThrow(BadRequestException);
    });

    it('hides a live app and remembers who suspended it and why', async () => {
      const { helper, log, notifications } = setup();
      const res = await helper.suspend(app(), admin, { reason: 'Fraud reports' }, log);
      expect(res.appStatus).toBe('SUSPENDED');
      expect(res.suspension).toMatchObject({
        reason: 'Fraud reports',
        suspendedById: 'ad-1',
        suspendedByName: 'Regulator',
      });
      expect(res.suspension.previousAvailability).toBeUndefined();
      expect(res.archiveRequest).toBeUndefined();
      // No archive request goes to the Super Admins for a plain suspend...
      expect(notifications.notifyAdmins).not.toHaveBeenCalledWith(
        'Archive requested', expect.anything(), expect.anything(), expect.anything(), expect.anything(), expect.anything(),
      );
    });

    it('tells the owner (with Telegram) and the admins by role (in-app, no second Telegram)', async () => {
      const { helper, log, notifications } = setup();
      await helper.suspend(app(), superAdmin, { reason: 'Fraud reports' }, log);
      expect(notifications.createNotification).toHaveBeenCalledWith(
        'dev-1', 'MiniApp suspended', expect.stringContaining('Fraud reports'), 'MINIAPP_SUSPENDED', 'app-1',
      );
      // Found on prod: Super Admins and org admins were not told in the Back Office
      expect(notifications.notifyAdmins).toHaveBeenCalledWith(
        'MiniApp suspended',
        expect.stringContaining('(by Super)'),
        'MINIAPP_SUSPENDED',
        'app-1',
        undefined,
        { roles: ['SUPER_ADMIN', 'ORG_ADMIN'], skipTelegram: true, excludeUserIds: ['dev-1'] },
      );
    });

    it('sends the Telegram through the admin broadcast when the app has no owner', async () => {
      const { helper, log, notifications } = setup();
      await helper.suspend(app({ ownerId: undefined }), superAdmin, { reason: 'Fraud reports' }, log);
      expect(notifications.createNotification).not.toHaveBeenCalled();
      expect(notifications.notifyAdmins).toHaveBeenCalledWith(
        'MiniApp suspended', expect.any(String), 'MINIAPP_SUSPENDED', 'app-1', undefined,
        expect.objectContaining({ skipTelegram: false }),
      );
    });

    it('an ORG_ADMIN can ask a Super Admin to archive in the same step', async () => {
      const { helper, log, notifications } = setup();
      const res = await helper.suspend(app(), admin, { reason: 'Data leak found', requestArchive: true }, log);
      expect(res.archiveRequest).toMatchObject({ reason: 'Data leak found', requestedById: 'ad-1' });
      expect(notifications.notifyAdmins).toHaveBeenCalledWith(
        'Archive requested', expect.any(String), 'MINIAPP_ARCHIVE_REQUESTED', 'app-1', expect.anything(), { roles: ['SUPER_ADMIN'] },
      );
    });

    it('refuses drafts, unreleased apps in testing and apps already suspended', async () => {
      const { helper, log } = setup();
      await expect(helper.suspend(app({ appStatus: 'DRAFT' }), admin, { reason: 'Some reason' }, log)).rejects.toThrow(BadRequestException);
      await expect(helper.suspend(app({ appStatus: 'DRAFT', versionStage: 'TESTING' }), admin, { reason: 'Some reason' }, log)).rejects.toThrow(BadRequestException);
      await expect(helper.suspend(app({ appStatus: 'SUSPENDED' }), admin, { reason: 'Some reason' }, log)).rejects.toThrow(BadRequestException);
    });
  });

  describe('resume', () => {
    const suspended = (over: Record<string, any> = {}) =>
      app({
        appStatus: 'SUSPENDED',
        suspension: { reason: 'x', suspendedAt: '2026-01-01T00:00:00.000Z' },
        archiveRequest: { reason: 'x', requestedAt: '2026-01-02T00:00:00.000Z' },
        liveVersionId: 'ver-1',
        ...over,
      });

    it('resumes to LIVE, serves the same ACTIVE version, and clears the suspension and any request', async () => {
      const { helper, versions, runs, log } = setup();
      const res = await helper.resume(suspended(), admin, log);
      expect(res.appStatus).toBe('LIVE');
      expect(res.suspension).toBeNull();
      expect(res.archiveRequest).toBeNull();
      expect(res.liveVersionId).toBe('ver-1');
      expect(versions.activeReleaseRow).toHaveBeenCalledWith('app-1');
      expect(runs.passedScanAtForVersion).toHaveBeenCalledWith('app-1', 'ver-1');
    });

    it('is blocked when the serving version has no scan that passed after the suspension', async () => {
      // passedAt equal to or before suspendedAt, or missing scan (null)
      for (const passedAt of [null, new Date('2026-01-01T00:00:00.000Z'), new Date('2025-12-01T00:00:00.000Z')]) {
        const { helper, repo, log } = setup({ passedAt });
        await expect(helper.resume(suspended(), admin, log)).rejects.toMatchObject({
          response: expect.objectContaining({ error: 'RESUME_BLOCKED_SCAN_STALE' }),
        });
        expect(repo.save).not.toHaveBeenCalled();
      }
    });

    it('is blocked when the app has no ACTIVE version row', async () => {
      const { helper, repo, log } = setup({ active: null });
      await expect(helper.resume(suspended(), admin, log)).rejects.toMatchObject({
        response: expect.objectContaining({ error: 'RESUME_BLOCKED_SCAN_STALE' }),
      });
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('compiled apps also need the ACTIVE version in a shipped Super App release', async () => {
      for (const integrationMethod of ['FLUTTER_PACKAGE', 'NATIVE_SDK']) {
        const blocked = setup({ active: activeRow({ shippedReleaseVersion: null }) });
        await expect(
          blocked.helper.resume(suspended({ integrationMethod }), admin, blocked.log),
        ).rejects.toMatchObject({
          response: expect.objectContaining({ error: 'RESUME_BLOCKED_NOT_SHIPPED' }),
        });
        expect(blocked.repo.save).not.toHaveBeenCalled();

        const shipped = setup({ active: activeRow({ shippedReleaseVersion: 'v0.2.1' }) });
        const res = await shipped.helper.resume(suspended({ integrationMethod }), admin, shipped.log);
        expect(res.appStatus).toBe('LIVE');
      }
      // WEBVIEW / DEEP_LINK need no rebuild
      const web = setup({ active: activeRow({ shippedReleaseVersion: null }) });
      const res = await web.helper.resume(
        suspended({ integrationMethod: 'WEBVIEW' }),
        admin,
        web.log,
      );
      expect(res.appStatus).toBe('LIVE');
    });

    it('does not resume an archived app or one that is not suspended', async () => {
      const { helper, log } = setup();
      await expect(helper.resume(app({ appStatus: 'ARCHIVED' }), superAdmin, log)).rejects.toThrow(BadRequestException);
      await expect(helper.resume(app({ appStatus: 'LIVE' }), superAdmin, log)).rejects.toThrow(BadRequestException);
    });
  });

  describe('archive', () => {
    it('is for Platform Admins and Super Admins, not organization admins', async () => {
      const { helper, log } = setup();
      await expect(helper.archive(app(), admin, 'Retired by agency', log)).rejects.toThrow(ForbiddenException);
      const byPlatform = await helper.archive(app(), platformAdmin, 'Retired by agency', log);
      expect(byPlatform.appStatus).toBe('ARCHIVED');
    });

    it('archives, keeps the App ID, and tells the requester', async () => {
      const { helper, log, notifications } = setup();
      const res = await helper.archive(
        app({
          appStatus: 'SUSPENDED',
          archiveRequest: { reason: 'Data leak found', requestedById: 'ad-1', requestedAt: 'now' },
        }),
        superAdmin,
        undefined,
        log,
      );
      expect(res.appStatus).toBe('ARCHIVED');
      expect(res.appId).toBe('ma_test');
      expect(res.archiveRequest).toBeNull();
      expect(res.suspension).toMatchObject({ reason: 'Data leak found', archivedAt: expect.any(String) });
      expect(notifications.createNotification).toHaveBeenCalledWith('ad-1', 'Archive approved', expect.any(String), 'MINIAPP_ARCHIVED', 'app-1');
    });

    it('tells you to delete draft apps instead', async () => {
      const { helper, log } = setup();
      await expect(helper.archive(app({ appStatus: 'DRAFT' }), superAdmin, 'No longer needed', log)).rejects.toThrow(/delete it instead/);
    });
  });

  it('decline clears the request and tells the requester', async () => {
    const { helper, log, notifications } = setup();
    const res = await helper.declineArchive(
      app({ archiveRequest: { reason: 'x', requestedById: 'ad-1', requestedAt: 'now' } }),
      superAdmin,
      'Fixed by the partner',
      log,
    );
    expect(res.archiveRequest).toBeNull();
    expect(notifications.createNotification).toHaveBeenCalledWith('ad-1', 'Archive declined', expect.stringContaining('Fixed by the partner'), 'MINIAPP_ARCHIVE_DECLINED', 'app-1');
  });

  describe('restore', () => {
    it('brings an archived app back as a draft', async () => {
      const { helper, log } = setup();
      const res = await helper.restore(
        app({ appStatus: 'ARCHIVED', suspension: { reason: 'x', suspendedAt: 'now' } }),
        superAdmin,
        log,
      );
      expect(res.appStatus).toBe('DRAFT');
      expect(res.suspension).toBeNull();
    });

    it('only works on archived apps, for Super Admins', async () => {
      const { helper, log } = setup();
      await expect(helper.restore(app(), superAdmin, log)).rejects.toThrow(BadRequestException);
      await expect(helper.restore(app({ appStatus: 'ARCHIVED' }), admin, log)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('rollback requests', () => {
    const openRequest = (over: Record<string, any> = {}) => ({
      reason: '1.2 broke checkout',
      targetVersionId: 'ver-prev',
      requestedById: 'ad-1',
      requestedByName: 'Regulator',
      requestedAt: '2026-01-01T00:00:00.000Z',
      ...over,
    });

    it('requestRollback needs a reason, a PREVIOUS target with a PASSED scan and no open request', async () => {
      const { helper, versions, log, repo } = setup();
      await expect(
        helper.requestRollback(app(), admin, { targetVersionId: 'ver-prev', reason: ' ' }, log),
      ).rejects.toThrow(BadRequestException);
      await expect(
        helper.requestRollback(app(), admin, { targetVersionId: 'nope', reason: 'Bug in release' }, log),
      ).rejects.toThrow(/PREVIOUS/);
      await expect(
        helper.requestRollback(app({ rollbackRequest: openRequest() }), admin, { targetVersionId: 'ver-prev', reason: 'Bug in release' }, log),
      ).rejects.toThrow(/already open/);
      const res = await helper.requestRollback(app(), admin, { targetVersionId: '1.0.0', reason: 'Bug in release' }, log);
      expect(res.rollbackRequest).toMatchObject({
        reason: 'Bug in release',
        targetVersionId: 'ver-prev',
        requestedById: 'ad-1',
      });
      expect(versions.findRollbackTarget).toHaveBeenCalledWith('app-1', '1.0.0');
      expect(repo.save).not.toHaveBeenCalled(); // event-sourced, no column
      expect(log).toHaveBeenCalledWith(
        'app-1', 'ad-1', 'STATUS_CHANGE', 'Rollback Requested', expect.stringContaining('1.0.0'),
        'REQUEST_ROLLBACK_MINI_APP', null, expect.anything(),
      );
    });

    it('only the requester (or a Super Admin) can cancel an open rollback request', async () => {
      const { helper, log, repo } = setup();
      await expect(helper.cancelRollbackRequest(app(), admin, 'n', log)).rejects.toThrow(/no open rollback request/);
      await expect(
        helper.cancelRollbackRequest(app({ rollbackRequest: openRequest({ requestedById: 'someone-else' }) }), admin, 'n', log),
      ).rejects.toThrow(ForbiddenException);
      const res = await helper.cancelRollbackRequest(app({ rollbackRequest: openRequest() }), admin, 'Fixed by partner', log);
      expect(res.rollbackRequest).toBeNull();
      expect(log).toHaveBeenCalledWith(
        'app-1', 'ad-1', 'STATUS_CHANGE', 'Rollback Request Cancelled', expect.stringContaining('Fixed by partner'),
        'CANCEL_ROLLBACK_REQUEST', expect.anything(), null,
      );
    });

    it('a Super Admin declines a rollback request and the requester is told', async () => {
      const { helper, log, notifications } = setup();
      await expect(
        helper.declineRollback(app({ rollbackRequest: openRequest() }), admin, undefined, log),
      ).rejects.toThrow(ForbiddenException);
      await expect(helper.declineRollback(app(), superAdmin, undefined, log)).rejects.toThrow(/no open rollback request/);
      const res = await helper.declineRollback(app({ rollbackRequest: openRequest() }), superAdmin, 'Keep 1.2', log);
      expect(res.rollbackRequest).toBeNull();
      expect(notifications.createNotification).toHaveBeenCalledWith(
        'ad-1', 'Rollback declined', expect.stringContaining('Keep 1.2'), 'MINIAPP_ROLLBACK_DECLINED', 'app-1',
      );
    });
  });

  describe('status history (mini_app_status_events)', () => {
    const withEvents = () => {
      const events: any[] = [];
      const eventRepo = { create: (x: any) => x, save: jest.fn(async (x: any) => (events.push(x), x)) };
      const repo = { save: jest.fn(async (a: any) => a), manager: { getRepository: () => eventRepo } };
      const notifications = { createNotification: jest.fn(async () => ({})), notifyAdmins: jest.fn(async () => ({})) };
      const versions = { activeReleaseRow: jest.fn(async () => activeRow()) };
      const runs = {
        passedScanAtForVersion: jest.fn(async () => new Date(Date.now() + 60_000)),
      };
      const helper = new MiniappRetirementHelper(
        repo as any,
        notifications as any,
        versions as any,
        runs as any,
      );
      return { helper, events, log: jest.fn(async () => undefined) };
    };

    it('records each change with who did it and why', async () => {
      const { helper, events, log } = withEvents();
      const a = app();
      await helper.suspend(a, admin, { reason: 'Fraud reports', requestArchive: true }, log);
      await helper.declineArchive(a, superAdmin, 'Keep it', log);
      await helper.resume(a, superAdmin, log);
      await helper.archive(a, superAdmin, 'End of service', log);
      await helper.restore(a, superAdmin, log);
      expect(events.map((e) => e.type)).toEqual([
        'SUSPENDED',
        'ARCHIVE_REQUESTED',
        'ARCHIVE_DECLINED',
        'RESUMED',
        'ARCHIVED',
        'RESTORED',
      ]);
      expect(events[0]).toMatchObject({ miniAppId: 'app-1', reason: 'Fraud reports', actorId: 'ad-1', actorName: 'Regulator' });
      expect(events[0].previousAvailability).toBeNull();
      expect(events[2]).toMatchObject({ reason: 'Keep it', actorId: 'sa-1' });
      expect(events[4]).toMatchObject({ reason: 'End of service' });
    });
  });
});
