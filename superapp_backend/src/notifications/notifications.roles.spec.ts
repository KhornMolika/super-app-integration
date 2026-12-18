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
    find: jest.fn(async () => []),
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

  it('a Super-Admin-only alert (archive request) is not sent to org admins, in-app or on Telegram', async () => {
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
    const chats = (
      telegram.notifyNotificationCreated.mock.calls[0] as any[]
    )[4] as string[];
    expect(chats.sort()).toEqual(['chat-pa', 'chat-sa']);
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

  it("the owner's notification fans out on Telegram to the app's org admins too (ORG_ADMIN included)", async () => {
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
    expect(chats).toEqual(
      expect.arrayContaining([
        'chat-dev-a',
        'chat-sa',
        'chat-pa',
        'chat-oa-a',
      ]),
    );
    expect(chats).not.toContain('chat-oa-b');
  });

  it('platform-wide SuperApp build alerts reach only SUPER_ADMIN and PLATFORM_ADMIN', async () => {
    const { service, notificationRepository, telegram } = build();
    await service.notifyAdmins(
      'SuperApp Release Build in Progress',
      'SuperApp official release build (v1.0.0) has been triggered on Jenkins.',
      'BUILD_STARTED',
      undefined,
      { releaseVersion: 'v1.0.0' },
      { roles: PLATFORM_ADMIN_ROLES },
    );

    expect(inAppUsers(notificationRepository)).toEqual(['pa', 'sa']);
    const chats = (
      telegram.notifyNotificationCreated.mock.calls[0] as any[]
    )[4] as string[];
    expect(chats.sort()).toEqual(['chat-pa', 'chat-sa']);
    expect(chats).not.toContain('chat-oa-a');
    expect(chats).not.toContain('chat-oa-b');
    expect(chats).not.toContain('chat-dev-a');
  });

  it('hides historical platform-only notifications when queried by non-platform admins', async () => {
    const { service, notificationRepository } = build();
    const rows = [
      { id: '1', type: 'BUILD_STARTED', title: 'SuperApp Release Build in Progress' },
      { id: '2', type: 'TEST_BUILD_READY', title: '🚀 SuperApp Test Build Ready (v1.0.0)' },
      { id: '3', type: 'BUILD_STARTED', title: 'Staged Revision Test Build Started' },
      { id: '4', type: 'VALIDATION_SUCCESS', title: 'Automated Validation Passed' },
    ];
    notificationRepository.find.mockResolvedValue(rows);

    const devVisible = (await service.findByUserId('dev-a')) as any[];
    expect(devVisible.map((r) => r.id)).toEqual(['4']);

    const orgVisible = (await service.findByUserId('oa-a')) as any[];
    expect(orgVisible.map((r) => r.id)).toEqual(['4']);

    const platformVisible = (await service.findByUserId('pa')) as any[];
    expect(platformVisible.map((r) => r.id)).toEqual(['1', '2', '3', '4']);
  });
});
