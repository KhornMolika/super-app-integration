import { NotificationGateway } from '../notifications/notification.gateway';
import { AudienceLookup, routeChange } from './change-router';
import { ChangeFeedService } from './change-feed.service';
import { readCookie, roomsFor, socketRefusal } from './realtime-rooms';

const ORG = '11111111-1111-1111-1111-111111111111';
const OTHER_ORG = '22222222-2222-2222-2222-222222222222';
const APP = '33333333-3333-3333-3333-333333333333';
const OWNER = '44444444-4444-4444-4444-444444444444';
const DEV = '55555555-5555-5555-5555-555555555555';

const lookup = (over: Partial<AudienceLookup> = {}): AudienceLookup => ({
  app: async () => ({
    organizationId: ORG,
    ownerId: OWNER,
    collaboratorIds: [DEV],
  }),
  userOrgs: async () => [ORG],
  ...over,
});

describe('realtime rooms', () => {
  it('puts each role in the rooms the access policy allows', () => {
    expect(
      roomsFor({ sub: 'sa', roles: ['SUPER_ADMIN'], organizationId: 'ftc' }),
    ).toEqual(['staff', 'user:sa', 'platform', 'org:ftc']);
    expect(
      roomsFor({ sub: 'moly', roles: ['ORG_ADMIN'], organizationId: ORG }),
    ).toEqual(['staff', 'user:moly', `org:${ORG}`, `org:${ORG}:admin`]);
    expect(
      roomsFor({ sub: 'dev', roles: ['DEVELOPER'], organizationId: ORG }),
    ).toEqual(['staff', 'user:dev', `org:${ORG}`]);
  });

  it('refuses mobile tokens, non Back Office roles and pending password changes', () => {
    expect(
      socketRefusal({ sub: 'u', roles: ['END_USER'], typ: 'end_user' }),
    ).toBeTruthy();
    expect(socketRefusal({ sub: 'u', roles: ['STAFF'] })).toBeTruthy();
    expect(
      socketRefusal({ sub: 'u', roles: ['ORG_ADMIN'], pwc: true }),
    ).toBeTruthy();
    expect(socketRefusal({ roles: ['ORG_ADMIN'] })).toBeTruthy();
    expect(socketRefusal({ sub: 'u', roles: ['ORG_ADMIN'] })).toBeNull();
  });

  it('reads the auth cookie from the handshake header', () => {
    expect(readCookie('a=1; auth_token=abc.def; b=2', 'auth_token')).toBe(
      'abc.def',
    );
    expect(readCookie('a=1', 'auth_token')).toBeUndefined();
    expect(readCookie(undefined, 'auth_token')).toBeUndefined();
  });
});

describe('routeChange', () => {
  it('sends app changes to platform, the org admins, the owner and the team only', async () => {
    const routed = await routeChange(
      { t: 'mini_app_builds', op: 'update', id: 'b1', miniAppId: APP },
      lookup(),
    );
    expect(routed?.event).toEqual({
      topic: 'build',
      op: 'update',
      id: 'b1',
      miniAppId: APP,
    });
    expect(routed?.rooms.sort()).toEqual(
      ['platform', `org:${ORG}:admin`, `user:${OWNER}`, `user:${DEV}`].sort(),
    );
    expect(routed?.rooms).not.toContain(`org:${ORG}`);
    expect(routed?.rooms).not.toContain('staff');
  });

  it('routes a deleted app from the row itself', async () => {
    const routed = await routeChange(
      {
        t: 'mini_apps',
        op: 'delete',
        id: APP,
        organizationId: OTHER_ORG,
        ownerId: OWNER,
      },
      lookup({ app: async () => null }),
    );
    expect(routed?.event.miniAppId).toBe(APP);
    expect(routed?.rooms).toEqual(
      expect.arrayContaining([
        'platform',
        `org:${OTHER_ORG}:admin`,
        `user:${OWNER}`,
      ]),
    );
  });

  it('tells a removed collaborator too', async () => {
    const routed = await routeChange(
      {
        t: 'mini_app_collaborators',
        op: 'delete',
        miniAppId: APP,
        identityId: 'gone',
      },
      lookup({
        app: async () => ({
          organizationId: ORG,
          ownerId: OWNER,
          collaboratorIds: [],
        }),
      }),
    );
    expect(routed?.rooms).toContain('user:gone');
  });

  it('keeps notifications and tokens to their owner', async () => {
    const n = await routeChange(
      { t: 'notifications', op: 'insert', id: 'n1', identityId: OWNER },
      lookup(),
    );
    expect(n?.rooms).toEqual([`user:${OWNER}`]);
    const t = await routeChange(
      { t: 'developer_tokens', op: 'insert', id: 't1', identityId: OWNER },
      lookup(),
    );
    expect(t?.rooms).toEqual([`user:${OWNER}`, 'platform']);
  });

  it('sends user changes to the user and their org admins, not to other orgs', async () => {
    const routed = await routeChange(
      {
        t: 'staff_profiles',
        op: 'update',
        id: 's1',
        identityId: DEV,
        organizationId: ORG,
      },
      lookup(),
    );
    expect(routed?.event.topic).toBe('user');
    expect(routed?.rooms.sort()).toEqual(
      ['platform', `user:${DEV}`, `org:${ORG}:admin`].sort(),
    );
  });

  it('sends platform-wide catalog changes to all staff', async () => {
    const routed = await routeChange(
      { t: 'superapp_capabilities', op: 'update', id: 'v' },
      lookup(),
    );
    expect(routed).toEqual({
      event: { topic: 'release', op: 'update', id: 'v' },
      rooms: ['staff'],
    });
  });

  it('ignores tables that are not shown live', async () => {
    expect(
      await routeChange(
        { t: 'refresh_tokens', op: 'insert', id: 'r' },
        lookup(),
      ),
    ).toBeNull();
  });
});

describe('ChangeFeedService', () => {
  it('gathers a burst of trigger payloads into one event per row', async () => {
    const emitTo = jest.fn();
    const gateway = { emitTo, setAppRoomResolver: jest.fn() } as any;
    const dataSource = {
      query: jest.fn(async (sql: string) =>
        sql.includes('FROM mini_apps')
          ? [{ id: APP, organizationId: ORG, ownerId: OWNER }]
          : [],
      ),
    } as any;
    const feed = new ChangeFeedService(
      { get: () => undefined } as any,
      dataSource,
      gateway,
    );
    const payload = JSON.stringify({ t: 'mini_apps', op: 'update', id: APP });
    feed.accept(payload);
    feed.accept(payload);
    feed.accept('not json');
    await feed.flush();
    expect(emitTo).toHaveBeenCalledTimes(1);
    expect(emitTo).toHaveBeenCalledWith(
      expect.arrayContaining(['platform', `org:${ORG}:admin`, `user:${OWNER}`]),
      'live.changed',
      { topic: 'miniapp', op: 'update', id: APP, miniAppId: APP },
    );
    await feed.onModuleDestroy();
  });
});

describe('NotificationGateway', () => {
  const socket = (cookie?: string) => {
    const s: any = {
      id: 's1',
      data: {},
      handshake: { headers: cookie ? { cookie } : {}, auth: {} },
      emit: jest.fn(),
      join: jest.fn(),
      disconnect: jest.fn(),
    };
    return s;
  };

  it('closes connections without a valid Back Office token', () => {
    const auth = {
      verifyToken: jest.fn(() => {
        throw new Error('bad');
      }),
    } as any;
    const gw = new NotificationGateway(auth);
    const anon = socket();
    gw.handleConnection(anon);
    expect(anon.disconnect).toHaveBeenCalled();
    const bad = socket('auth_token=x');
    gw.handleConnection(bad);
    expect(bad.disconnect).toHaveBeenCalled();
    expect(bad.join).not.toHaveBeenCalled();
  });

  it('joins rooms from the verified token, never from the client', () => {
    const auth = {
      verifyToken: jest.fn(() => ({
        sub: 'moly',
        roles: ['ORG_ADMIN'],
        organizationId: ORG,
        exp: Math.floor(Date.now() / 1000) + 60,
      })),
    } as any;
    const gw = new NotificationGateway(auth);
    const s = socket('auth_token=good');
    s.handshake.auth = { userId: 'someone-else' };
    gw.handleConnection(s);
    expect(s.disconnect).not.toHaveBeenCalled();
    expect(s.join).toHaveBeenCalledWith([
      'staff',
      'user:moly',
      `org:${ORG}`,
      `org:${ORG}:admin`,
    ]);
    gw.handleDisconnect(s);
  });

  it('only lets platform admins watch health', () => {
    const gw = new NotificationGateway({} as any);
    const s = socket();
    s.data.claims = { sub: 'moly', roles: ['ORG_ADMIN'], organizationId: ORG };
    expect(gw.handleSubscribe(s, { channel: 'health' })).toEqual({ ok: false });
    s.data.claims = { sub: 'sa', roles: ['SUPER_ADMIN'] };
    expect(gw.handleSubscribe(s, { channel: 'health' })).toEqual({ ok: true });
  });

  it("sends detailed app events only to that app's rooms", async () => {
    const gw = new NotificationGateway({} as any);
    const to = jest.fn(() => ({ emit: jest.fn() }));
    gw.server = { to } as any;
    gw.setAppRoomResolver(async () => ['platform', `user:${OWNER}`]);
    gw.emitStageUpdate({ miniAppId: APP, stage: 'scan' });
    await new Promise((r) => setImmediate(r));
    expect(to).toHaveBeenCalledWith(['platform', `user:${OWNER}`]);
  });
});
