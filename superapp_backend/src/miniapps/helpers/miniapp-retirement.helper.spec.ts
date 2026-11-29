import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MiniappRetirementHelper, RetirementActor } from './miniapp-retirement.helper';

const superAdmin: RetirementActor = { id: 'sa-1', name: 'Super', roles: ['SUPER_ADMIN'] };
const admin: RetirementActor = { id: 'ad-1', name: 'Regulator', roles: ['ORG_ADMIN'] };

function setup() {
  const repo = { save: jest.fn(async (a) => a) };
  const notifications = {
    createNotification: jest.fn(async () => ({})),
    notifyAdmins: jest.fn(async () => ({})),
  };
  const log = jest.fn(async () => undefined);
  const helper = new MiniappRetirementHelper(repo as any, notifications as any);
  return { helper, repo, notifications, log };
}

const app = (over: Record<string, any> = {}): any => ({
  id: 'app-1',
  appId: 'ma_test',
  name: 'Test',
  ownerId: 'dev-1',
  lifecycleStatus: 'TESTING',
  availabilityStatus: 'TESTING',
  ...over,
});

describe('MiniappRetirementHelper', () => {
  describe('suspend', () => {
    it('needs a reason', async () => {
      const { helper, log } = setup();
      await expect(helper.suspend(app(), admin, { reason: ' ' }, log)).rejects.toThrow(BadRequestException);
    });

    it('hides the app and remembers where it was', async () => {
      const { helper, log, notifications } = setup();
      const res = await helper.suspend(app({ availabilityStatus: 'PRODUCTION', lifecycleStatus: 'ACTIVE' }), admin, { reason: 'Fraud reports' }, log);
      expect(res.availabilityStatus).toBe('SUSPENDED');
      expect(res.suspension).toMatchObject({ reason: 'Fraud reports', suspendedById: 'ad-1', previousAvailability: 'PRODUCTION' });
      expect(res.archiveRequest).toBeUndefined();
      // No archive request goes to the Super Admins for a plain suspend...
      expect(notifications.notifyAdmins).not.toHaveBeenCalledWith(
        'Archive requested', expect.anything(), expect.anything(), expect.anything(), expect.anything(), expect.anything(),
      );
    });

    it('tells the owner (with Telegram) and the admins by role (in-app, no second Telegram)', async () => {
      const { helper, log, notifications } = setup();
      await helper.suspend(app({ availabilityStatus: 'PRODUCTION', lifecycleStatus: 'ACTIVE' }), superAdmin, { reason: 'Fraud reports' }, log);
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
      await helper.suspend(app({ ownerId: undefined, availabilityStatus: 'PRODUCTION', lifecycleStatus: 'ACTIVE' }), superAdmin, { reason: 'Fraud reports' }, log);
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

    it('refuses drafts and apps already suspended', async () => {
      const { helper, log } = setup();
      await expect(helper.suspend(app({ lifecycleStatus: 'DRAFT' }), admin, { reason: 'Some reason' }, log)).rejects.toThrow(BadRequestException);
      await expect(helper.suspend(app({ availabilityStatus: 'SUSPENDED' }), admin, { reason: 'Some reason' }, log)).rejects.toThrow(BadRequestException);
    });
  });

  describe('resume', () => {
    it('puts availability back and clears the suspension and any request', async () => {
      const { helper, log } = setup();
      const res = await helper.resume(
        app({ availabilityStatus: 'SUSPENDED', suspension: { reason: 'x', suspendedAt: 'now', previousAvailability: 'PRODUCTION' }, archiveRequest: { reason: 'x', requestedAt: 'now' } }),
        admin,
        log,
      );
      expect(res.availabilityStatus).toBe('PRODUCTION');
      expect(res.suspension).toBeNull();
      expect(res.archiveRequest).toBeNull();
    });

    it('does not resume an archived app', async () => {
      const { helper, log } = setup();
      await expect(helper.resume(app({ lifecycleStatus: 'ARCHIVED', availabilityStatus: 'SUSPENDED' }), superAdmin, log)).rejects.toThrow(BadRequestException);
    });
  });

  describe('archive', () => {
    it('is for Super Admins only', async () => {
      const { helper, log } = setup();
      await expect(helper.archive(app(), admin, 'Retired by agency', log)).rejects.toThrow(ForbiddenException);
    });

    it('archives, keeps the App ID, and tells the requester', async () => {
      const { helper, log, notifications } = setup();
      const res = await helper.archive(
        app({ availabilityStatus: 'SUSPENDED', archiveRequest: { reason: 'Data leak found', requestedById: 'ad-1', requestedAt: 'now' } }),
        superAdmin,
        undefined,
        log,
      );
      expect(res.lifecycleStatus).toBe('ARCHIVED');
      expect(res.availabilityStatus).toBe('SUSPENDED');
      expect(res.appId).toBe('ma_test');
      expect(res.archiveRequest).toBeNull();
      expect(res.suspension).toMatchObject({ reason: 'Data leak found', archivedAt: expect.any(String) });
      expect(notifications.createNotification).toHaveBeenCalledWith('ad-1', 'Archive approved', expect.any(String), 'MINIAPP_ARCHIVED', 'app-1');
    });

    it('tells you to delete drafts and rejected apps instead', async () => {
      const { helper, log } = setup();
      await expect(helper.archive(app({ lifecycleStatus: 'DRAFT' }), superAdmin, 'No longer needed', log)).rejects.toThrow(/delete it instead/);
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
      const res = await helper.restore(app({ lifecycleStatus: 'ARCHIVED', availabilityStatus: 'SUSPENDED', suspension: { reason: 'x', suspendedAt: 'now' } }), superAdmin, log);
      expect(res.lifecycleStatus).toBe('DRAFT');
      expect(res.availabilityStatus).toBe('TESTING');
      expect(res.suspension).toBeNull();
    });

    it('only works on archived apps, for Super Admins', async () => {
      const { helper, log } = setup();
      await expect(helper.restore(app(), superAdmin, log)).rejects.toThrow(BadRequestException);
      await expect(helper.restore(app({ lifecycleStatus: 'ARCHIVED' }), admin, log)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('status history (mini_app_status_events)', () => {
    const withEvents = () => {
      const events: any[] = [];
      const eventRepo = { create: (x: any) => x, save: jest.fn(async (x: any) => (events.push(x), x)) };
      const repo = { save: jest.fn(async (a: any) => a), manager: { getRepository: () => eventRepo } };
      const notifications = { createNotification: jest.fn(async () => ({})), notifyAdmins: jest.fn(async () => ({})) };
      const helper = new MiniappRetirementHelper(repo as any, notifications as any);
      return { helper, events, log: jest.fn(async () => undefined) };
    };

    it('records each change with who did it and why', async () => {
      const { helper, events, log } = withEvents();
      const a = app({ availabilityStatus: 'PRODUCTION', lifecycleStatus: 'ACTIVE' });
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
      expect(events[0]).toMatchObject({ miniAppId: 'app-1', reason: 'Fraud reports', actorId: 'ad-1', actorName: 'Regulator', previousAvailability: 'PRODUCTION' });
      expect(events[2]).toMatchObject({ reason: 'Keep it', actorId: 'sa-1' });
      expect(events[4]).toMatchObject({ reason: 'End of service', previousAvailability: 'PRODUCTION' });
    });
  });
});
