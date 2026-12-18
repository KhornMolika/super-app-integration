import { NotificationsService, PLATFORM_ADMIN_ROLES } from './notifications.service';

/**
 * Who hears about an app event, by role level. Found on prod: organization
 * admins have the role ORG_ADMIN, which was not recognised, so they got no
 * admin alerts at all (in-app or Telegram). ORG_ADMIN is the only org admin role.
 */
const ORG_A = 'org-a';
const ORG_B = 'org-b';
const user = (id: string, role: string, org: string | null, chat: string) => ({
  id,
  name: id,
  email: `${id}@example.test`,
  status: 'ACTIVE',
  telegramChatId: chat,
  staffProfile: { organizationId: org, role: { name: role } },
});
const USERS = [
  user('sa', 'SUPER_ADMIN', ORG_B, 'chat-sa'),
  user('pa', 'PLATFORM_ADMIN', null, 'chat-pa'),
  user('oa-a', 'ORG_ADMIN', ORG_A, 'chat-oa-a'),
  user('legacy-a', 'ADMIN', ORG_A, 'chat-legacy-a'),
  user('oa-b', 'ORG_ADMIN', ORG_B, 'chat-oa-b'),
  user('dev-a', 'MA_DEVELOPER', ORG_A, 'chat-dev-a'),
];

function build() {
  const notificationRepository = {
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => ({ id: 'n', ...x })),
    find: jest.fn(async (): Promise<any[]> => []),
    findOne: jest.fn(async (): Promise<any> => null),
  };
  const userRepository = {
    find: jest.fn(async () => USERS),
    findOne: jest.fn(
      async ({ where }: any) => USERS.find((u) => u.id === where.id) ?? null,
    ),
  };
  const miniAppRepository = {
    findOne: jest.fn(async () => ({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'App',
      organizationId: ORG_A,
    })),
  };
  const telegram = {
    notifyNotificationCreated: jest.fn(async () => undefined),
  };
  const service = new NotificationsService(
    notificationRepository as any,
    userRepository as any,
    miniAppRepository as any,
    { emitNotification: jest.fn() } as any,
    telegram as any,
    {} as any,
  );
  return { service, notificationRepository, telegram };
}

const APP = '11111111-1111-4111-8111-111111111111';
const inAppUsers = (repo: any) =>
  repo.save.mock.calls.map((c: any[]) => c[0].userId).sort();
const inAppAudiences = (repo: any) =>
  [...new Set(repo.save.mock.calls.map((c: any[]) => c[0].audience))];

describe('NotificationsService role levels', () => {
  it('an app event reaches every platform admin and the org admins of the app organization only', async () => {
    const { service, notificationRepository, telegram } = build();
    await service.notifyAdmins(
      'MiniApp suspended',
      'm',
      'MINIAPP_SUSPENDED',
      APP,
    );

    expect(inAppUsers(notificationRepository)).toEqual(['oa-a', 'pa', 'sa']);
    expect(inAppAudiences(notificationRepository)).toEqual(['APP_ADMINS']);
    // One Telegram fan-out, to the same people
    expect(telegram.notifyNotificationCreated).toHaveBeenCalledTimes(1);
    const chats = (
      telegram.notifyNotificationCreated.mock.calls[0] as any[]
    )[4] as string[];
    expect(chats.sort()).toEqual(['chat-oa-a', 'chat-pa', 'chat-sa']);
    expect(chats).not.toContain('chat-oa-b');
    expect(chats).not.toContain('chat-legacy-a');
    expect(chats).not.toContain('chat-dev-a');
  });

  it('an archive request reaches platform admins only, in-app and on Telegram', async () => {
    const { service, notificationRepository, telegram } = build();
    await service.notifyAdmins(
      'Archive requested',
      'm',
      'MINIAPP_ARCHIVE_REQUESTED',
      APP,
      {},
      { roles: ['SUPER_ADMIN'] },
    );

    expect(inAppUsers(notificationRepository)).toEqual(['pa', 'sa']);
    expect(inAppAudiences(notificationRepository)).toEqual(['PLATFORM_ADMINS']);
    const chats = (
      telegram.notifyNotificationCreated.mock.calls[0] as any[]
    )[4] as string[];
    expect(chats.sort()).toEqual(['chat-pa', 'chat-sa']);
  });

  it('does not fall back to an arbitrary user when no admin matches the role filter', async () => {
    const { notificationRepository, telegram } = build();
    const userRepository = {
      find: jest.fn(async () => [USERS[5]]),
      findOne: jest.fn(async () => null),
    };
    const isolated = new NotificationsService(
      notificationRepository as any,
      userRepository as any,
      { findOne: jest.fn() } as any,
      { emitNotification: jest.fn() } as any,
      telegram as any,
      {} as any,
    );

    await isolated.notifyAdmins('Admin only', 'm', 'ADMIN_ONLY', undefined, undefined, {
      roles: ['SUPER_ADMIN'],
    });

    expect(notificationRepository.save).not.toHaveBeenCalled();
    expect(telegram.notifyNotificationCreated).not.toHaveBeenCalled();
  });

  it('can stay in-app only and skip people already told', async () => {
    const { service, notificationRepository, telegram } = build();
    await service.notifyAdmins(
      'MiniApp archived',
      'm',
      'MINIAPP_ARCHIVED',
      APP,
      undefined,
      {
        roles: ['SUPER_ADMIN', 'ORG_ADMIN'],
        skipTelegram: true,
        excludeUserIds: ['oa-a'],
      },
    );

    expect(inAppUsers(notificationRepository)).toEqual(['pa', 'sa']);
    expect(telegram.notifyNotificationCreated).not.toHaveBeenCalled();
  });

  it("the owner's notification goes only to the owner on Telegram, not admins or team groups", async () => {
    const { service, telegram } = build();
    await service.createNotification(
      'dev-a',
      'MiniApp suspended',
      'm',
      'MINIAPP_SUSPENDED',
      APP,
    );

    const chats = (
      telegram.notifyNotificationCreated.mock.calls[0] as any[]
    )[4] as string[];
    expect(chats).toEqual(['chat-dev-a']);
    expect(chats).not.toContain('chat-sa');
    expect(chats).not.toContain('chat-pa');
    expect(chats).not.toContain('chat-oa-a');
    expect(chats).not.toContain('chat-oa-b');
  });

  it('platform-wide SuperApp build alerts reach only SUPER_ADMIN and PLATFORM_ADMIN', async () => {
    const { service, notificationRepository, telegram } = build();
    await service.notifyAdmins(
      'SuperApp Release Build in Progress',
      'SuperApp official release build (v1.0.0) has been triggered on Jenkins.',
      'BUILD_STARTED',
      undefined,
      { releaseVersion: 'v1.0.0', teamTelegramChatId: 'team-chat, chat-dev-a' },
      { roles: PLATFORM_ADMIN_ROLES },
    );

    expect(inAppUsers(notificationRepository)).toEqual(['pa', 'sa']);
    expect(inAppAudiences(notificationRepository)).toEqual(['PLATFORM_ADMINS']);
    const chats = (
      telegram.notifyNotificationCreated.mock.calls[0] as any[]
    )[4] as string[];
    expect(chats.sort()).toEqual(['chat-pa', 'chat-sa']);
    expect(chats).not.toContain('chat-oa-a');
    expect(chats).not.toContain('chat-oa-b');
    expect(chats).not.toContain('chat-dev-a');
    expect(chats).not.toContain('team-chat');
  });

  it('hides historical platform-only notifications when queried by non-platform admins', async () => {
    const { service, notificationRepository } = build();
    const rows = [
      { id: '1', type: 'BUILD_STARTED', title: 'SuperApp Release Build in Progress', audience: 'PLATFORM_ADMINS' },
      { id: '2', type: 'TEST_BUILD_READY', title: '🚀 SuperApp Test Build Ready (v1.0.0)', audience: 'PLATFORM_ADMINS' },
      { id: '3', type: 'BUILD_STARTED', title: 'Staged Revision Test Build Started', audience: 'PLATFORM_ADMINS' },
      { id: '4', type: 'VALIDATION_SUCCESS', title: 'Automated Validation Passed', audience: 'USER' },
      { id: '5', type: 'MINIAPP_SUSPENDED', title: 'MiniApp suspended', audience: 'APP_ADMINS' },
    ];
    notificationRepository.find.mockResolvedValue(rows);

    const devVisible = (await service.findByUserId('dev-a')) as any[];
    expect(devVisible.map((r) => r.id)).toEqual(['4', '5']);

    const orgVisible = (await service.findByUserId('oa-a')) as any[];
    expect(orgVisible.map((r) => r.id)).toEqual(['4', '5']);

    const platformVisible = (await service.findByUserId('pa')) as any[];
    expect(platformVisible.map((r) => r.id)).toEqual(['1', '2', '3', '4', '5']);
  });

  it('hides a platform-only notification by id from non-platform users', async () => {
    const { service, notificationRepository } = build();
    notificationRepository.findOne.mockResolvedValue({
      id: 'platform-1',
      type: 'BUILD_STARTED',
      title: 'SuperApp Release Build in Progress',
      audience: 'PLATFORM_ADMINS',
    });

    expect(await service.findById('platform-1', 'dev-a')).toBeNull();
    expect(await service.findById('platform-1', 'pa')).not.toBeNull();
  });

  it('scopes non-MiniApp admin alerts with an explicit organizationId', async () => {
    const { service, notificationRepository, telegram } = build();
    await service.notifyAdmins(
      'User account updated',
      'A user in Organization A changed role.',
      'USER_UPDATED',
      undefined,
      undefined,
      {
        roles: ['SUPER_ADMIN', 'ORG_ADMIN'],
        organizationId: ORG_A,
        entityType: 'USER',
        entityId: 'u-a',
      },
    );

    expect(inAppUsers(notificationRepository)).toEqual(['oa-a', 'pa', 'sa']);
    expect(inAppAudiences(notificationRepository)).toEqual(['ORG_ADMINS']);
    const saved = notificationRepository.save.mock.calls[0][0];
    expect(saved).toMatchObject({
      audience: 'ORG_ADMINS',
      organizationId: ORG_A,
      entityType: 'USER',
      entityId: 'u-a',
    });
    const chats = (
      telegram.notifyNotificationCreated.mock.calls[0] as any[]
    )[4] as string[];
    expect(chats.sort()).toEqual(['chat-oa-a', 'chat-pa', 'chat-sa']);
  });

  it('publishes announcements to all active staff, selected roles, or one organization', async () => {
    const { service, notificationRepository } = build();

    const all = await service.publishAnnouncement({
      title: 'Platform maintenance',
      message: 'The platform will restart at 22:00.',
      targetType: 'ALL_STAFF' as any,
    });
    expect(all.recipients).toBe(USERS.length);
    expect(inAppAudiences(notificationRepository)).toEqual(['ALL_STAFF']);

    notificationRepository.save.mockClear();
    const byRole = await service.publishAnnouncement({
      title: 'Org admin notice',
      message: 'Please review pending users.',
      targetType: 'ROLE' as any,
      roles: ['org_admin'],
    });
    expect(byRole.recipients).toBe(2);
    expect(inAppUsers(notificationRepository)).toEqual(['oa-a', 'oa-b']);
    expect(inAppAudiences(notificationRepository)).toEqual(['ROLE']);

    notificationRepository.save.mockClear();
    const byOrg = await service.publishAnnouncement({
      title: 'Organization A notice',
      message: 'Org A news.',
      targetType: 'ORGANIZATION' as any,
      organizationId: ORG_A,
    });
    expect(byOrg.recipients).toBe(3);
    expect(inAppUsers(notificationRepository)).toEqual([
      'dev-a',
      'legacy-a',
      'oa-a',
    ]);
    expect(inAppAudiences(notificationRepository)).toEqual(['ORGANIZATION']);
    const saved = notificationRepository.save.mock.calls[0][0];
    expect(saved).toMatchObject({
      entityType: 'PLATFORM_NEWS',
      organizationId: ORG_A,
      audience: 'ORGANIZATION',
    });

    await expect(
      service.publishAnnouncement({
        title: 'Bad role notice',
        message: 'Missing roles.',
        targetType: 'ROLE' as any,
      }),
    ).rejects.toThrow('At least one role is required');
  });
});
