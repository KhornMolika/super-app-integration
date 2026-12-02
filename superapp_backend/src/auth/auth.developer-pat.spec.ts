import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService, DEVELOPER_PAT_TYP, MAX_PAT_EXPIRATION_DAYS } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

describe('Developer PAT security hardening', () => {
  it('signs PATs with typ=developer_pat, omits roles, and caps TTL at 90 days', async () => {
    const jwt = new JwtService({});
    const sign = jest.spyOn(jwt, 'sign').mockReturnValue('pat-jwt-token');
    const savedTokens: any[] = [];
    const mockRepo = {
      create: jest.fn((dto) => dto),
      save: jest.fn(async (e) => {
        savedTokens.push(e);
        return { ...e, id: 'tok-1', createdAt: new Date() };
      }),
    };
    const mockAcl = {
      findUserById: jest.fn().mockResolvedValue({
        id: 'u1',
        email: 'dev@fsa.gov.kh',
        name: 'Dev User',
        roles: [{ name: 'DEVELOPER' }],
        organizationId: 'org-1',
        organization: { id: 'org-1', code: 'DEV' },
      }),
    };

    const svc = new AuthService(jwt, mockAcl as any, mockRepo as any);
    await svc.createAccessToken('u1', 'CI Token', 365, ['sdk:read']);

    const payload = sign.mock.calls[0][0] as Record<string, any>;
    const signOpts = sign.mock.calls[0][1] as Record<string, any>;
    expect(payload.typ).toBe(DEVELOPER_PAT_TYP);
    expect(payload.roles).toBeUndefined();
    expect(signOpts.expiresIn).toBe(MAX_PAT_EXPIRATION_DAYS * 24 * 60 * 60);
    expect(savedTokens[0].isActive).toBe(true);
  });

  it('JwtAuthGuard rejects developer_pat tokens on Backoffice routes', () => {
    const authService = {
      verifyToken: jest.fn((_t: string, opts?: { typ?: string }) => {
        if (opts?.typ === 'back_office') {
          throw new UnauthorizedException();
        }
        return { sub: 'u1', typ: DEVELOPER_PAT_TYP };
      }),
    };
    const guard = new JwtAuthGuard(authService as any);
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          path: '/api/miniapps',
          headers: { authorization: 'Bearer pat-jwt' },
        }),
      }),
    } as any;

    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rotateAccessToken revokes old token and issues a new active token', async () => {
    const jwt = new JwtService({});
    jest.spyOn(jwt, 'sign').mockReturnValue('new-pat-jwt');
    const oldRow = {
      id: 'tok-old',
      userId: 'u1',
      name: 'My CLI',
      scopes: ['sdk:read', 'packages:read'],
      expiresAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      isActive: true,
    };
    const mockRepo = {
      findOne: jest.fn().mockResolvedValue(oldRow),
      create: jest.fn((dto) => dto),
      save: jest.fn(async (e) => ({ ...e, id: e.id || 'tok-new', createdAt: new Date() })),
    };
    const mockAcl = {
      findUserById: jest.fn().mockResolvedValue({
        id: 'u1',
        email: 'dev@fsa.gov.kh',
        name: 'Dev User',
        roles: [{ name: 'DEVELOPER' }],
        organizationId: 'org-1',
        organization: { id: 'org-1', code: 'DEV' },
      }),
    };

    const svc = new AuthService(jwt, mockAcl as any, mockRepo as any);
    const res = await svc.rotateAccessToken('u1', 'tok-old');

    expect(oldRow.isActive).toBe(false);
    expect(res.success).toBe(true);
    expect(res.token).toBe('new-pat-jwt');
  });

  it('verifyDeveloperPatActive rejects revoked or expired tokens and updates lastUsedAt for active ones', async () => {
    const mockRepo = {
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    };
    const svc = new AuthService(new JwtService({}), {} as any, mockRepo as any);

    mockRepo.findOne.mockResolvedValueOnce(null);
    expect(await svc.verifyDeveloperPatActive('revoked-tok')).toBe(false);

    mockRepo.findOne.mockResolvedValueOnce({
      id: 'tok-exp',
      isActive: true,
      expiresAt: new Date(Date.now() - 1000),
    });
    expect(await svc.verifyDeveloperPatActive('expired-tok')).toBe(false);

    mockRepo.findOne.mockResolvedValueOnce({
      id: 'tok-ok',
      isActive: true,
      expiresAt: new Date(Date.now() + 60_000),
    });
    expect(await svc.verifyDeveloperPatActive('active-tok')).toBe(true);
    expect(mockRepo.update).toHaveBeenCalledWith(
      { id: 'tok-ok' },
      expect.objectContaining({ lastUsedAt: expect.any(Date) }),
    );
  });
});
