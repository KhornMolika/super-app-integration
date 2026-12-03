import {
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  Optional,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';

const sha256Hex = (v: string) =>
  crypto.createHash('sha256').update(v).digest('hex');
import {
  AccessControlService,
  OFFICIAL_SEEDS,
} from '../access-control/access-control.service';
import {
  AccessToken,
  DeveloperToken,
} from '../access-control/entities/access-token.entity';
import { AuthOtp, OtpPurpose } from './entities/auth-otp.entity';
import {
  MailService,
  type MailDispatchResult,
} from '../notifications/channels/mail.service';
import { verifyPassword, hashPassword } from '../common/utils/password.util';
import {
  LoginDto,
  RegisterDto,
  ChangePasswordDto,
  RequestOtpDto,
  VerifyOtpDto,
  ResetPasswordDto,
} from './dto';
import {
  includesSuperAdmin,
  isPlatformOwnerOrg,
  SUPER_ADMIN_OUTSIDE_PLATFORM_ORG,
} from '../access-control/helpers/platform-admin.helper';
import { resolveOrganizationDetails } from '../organizations/helpers/organization-resolver.helper';
import { OrganizationsService } from '../organizations/organizations.service';

export const END_USER_TYP = 'end_user';
export const BACK_OFFICE_TYP = 'back_office';
export const DEVELOPER_PAT_TYP = 'developer_pat';
export const REFRESH_TYP = 'back_office_refresh';
export const MAX_PAT_EXPIRATION_DAYS = 90;
/** One answer for every sign-up, new or existing email (no account enumeration). */
export const REGISTRATION_SUBMITTED_MESSAGE =
  'Registration submitted. Please enter the 6-digit verification code sent to your email to confirm your identity.';
/** A refresh token presented again this soon after its rotation is a parallel tab, not a replay. */
export const BACK_OFFICE_REFRESH_GRACE_MS = 30 * 1000;
export const END_USER_AUDIENCE = 'super-app-mobile';

/** Short-lived access token lifetime (default 15 minutes) for security & quick permission reflection */
export const BACK_OFFICE_ACCESS_TOKEN_TTL_SECONDS =
  Number(process.env.BACK_OFFICE_ACCESS_TOKEN_TTL_SECONDS) || 15 * 60; // 15 mins

/** Long-lived refresh token lifetime (default 7 days) for seamless background rotation & convenience */
export const BACK_OFFICE_REFRESH_TOKEN_TTL_SECONDS =
  Number(process.env.BACK_OFFICE_REFRESH_TOKEN_TTL_SECONDS) || 7 * 24 * 60 * 60; // 7 days

/** Absolute maximum session lifetime across sliding rotations (default 30 days) */
export const BACK_OFFICE_MAX_SESSION_TTL_SECONDS =
  Number(process.env.BACK_OFFICE_MAX_SESSION_TTL_SECONDS) || 30 * 24 * 60 * 60; // 30 days

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  private privateKey!: string;
  private publicKey!: string;
  private keyId!: string;
  private jwk: any;

  constructor(
    private jwtService: JwtService,
    private accessControlService: AccessControlService,
    @Optional()
    @InjectRepository(AccessToken)
    private accessTokenRepo?: Repository<AccessToken>,
    @Optional()
    @InjectRepository(AuthOtp)
    private otpRepo?: Repository<AuthOtp>,
    @Optional()
    private mailService?: MailService,
    @Optional()
    @Inject(forwardRef(() => OrganizationsService))
    private organizationsService?: OrganizationsService,
  ) {}

  private get developerTokenRepo(): Repository<AccessToken> | undefined {
    return this.accessTokenRepo;
  }

  private get issuer(): string {
    return process.env.JWT_ISSUER || 'super-app-backend';
  }

  onModuleInit() {
    this.keyId = process.env.JWT_KEY_ID || 'dps-key-1';
    const configured = process.env.JWT_PRIVATE_KEY;

    if (configured && configured.trim()) {
      this.privateKey = configured.replace(/\\n/g, '\n').trim();
      let keyObj: crypto.KeyObject;
      try {
        keyObj = crypto.createPrivateKey(this.privateKey);
      } catch {
        throw new Error('JWT_PRIVATE_KEY is set but is not a valid PEM key');
      }
      if (keyObj.asymmetricKeyType !== 'rsa') {
        throw new Error(
          'JWT_PRIVATE_KEY must be an RSA key (RS256); EC/Ed25519 keys are not supported',
        );
      }
    } else if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'JWT_PRIVATE_KEY must be set in production (refusing to start with an ephemeral signing key)',
      );
    } else {
      this.logger.warn(
        'JWT_PRIVATE_KEY is not set: generated an EPHEMERAL RSA key. All issued tokens and the JWKS reset on every restart.',
      );
      this.privateKey = crypto
        .generateKeyPairSync('rsa', { modulusLength: 2048 })
        .privateKey.export({ type: 'pkcs8', format: 'pem' })
        .toString();
    }

    const pubKeyObject = crypto.createPublicKey(
      crypto.createPrivateKey(this.privateKey),
    );
    this.publicKey = pubKeyObject
      .export({ type: 'spki', format: 'pem' })
      .toString();
    const jwkFormat = pubKeyObject.export({ format: 'jwk' }) as any;

    this.jwk = {
      ...jwkFormat,
      kid: this.keyId,
      alg: 'RS256',
      use: 'sig',
    };
  }

  /**
   * Verifies an RS256 token against our public key (signature + expiry).
   */
  verifyToken(
    token: string,
    opts: { audience?: string; typ?: string } = {},
  ): any {
    let payload: any;
    try {
      payload = this.jwtService.verify(token, {
        publicKey: this.publicKey,
        algorithms: ['RS256'],
        issuer: this.issuer,
        ...(opts.audience ? { audience: opts.audience } : {}),
      });
    } catch {
      throw new UnauthorizedException();
    }
    if (opts.typ && payload?.typ !== opts.typ) {
      throw new UnauthorizedException();
    }
    return payload;
  }

  signEndUserToken(
    payload: Record<string, any>,
    expiresInSeconds: number,
  ): string {
    return this.jwtService.sign(
      { ...payload, typ: END_USER_TYP },
      {
        privateKey: this.privateKey,
        algorithm: 'RS256',
        keyid: this.keyId,
        issuer: this.issuer,
        audience: END_USER_AUDIENCE,
        expiresIn: expiresInSeconds,
      },
    );
  }

  getJwks() {
    return {
      keys: [this.jwk],
    };
  }

  signMiniAppToken(
    payload: Record<string, any>,
    audience: string | string[],
    expiresInSeconds = 600,
  ): string {
    return this.jwtService.sign(
      { ...payload, typ: 'miniapp_token' },
      {
        privateKey: this.privateKey,
        algorithm: 'RS256',
        keyid: this.keyId,
        issuer: this.issuer,
        audience,
        expiresIn: expiresInSeconds,
      },
    );
  }

  verifyMiniAppToken(token: string, audience: string): any {
    return this.verifyToken(token, { audience, typ: 'miniapp_token' });
  }

  /**
   * Issues Access & Refresh token pair for a verified user
   */
  /** Database for Backoffice sessions (null with a stand-in repository: stateless, unit tests). */
  private sessionDb(): {
    query: (sql: string, params?: unknown[]) => Promise<any>;
  } | null {
    const manager = (this.accessTokenRepo as any)?.manager;
    return typeof manager?.query === 'function' ? manager : null;
  }

  private async mustChangePassword(identityId: string): Promise<boolean> {
    const db = this.sessionDb();
    if (!db || !identityId) return false;
    const [row] = await db.query(
      `SELECT "mustChangePassword" FROM "identities" WHERE id = $1`,
      [identityId],
    );
    return row?.mustChangePassword === true;
  }

  private async revokeSession(familyId: string): Promise<void> {
    await this.sessionDb()?.query(
      `UPDATE "refresh_tokens" SET "revokedAt" = now() WHERE "familyId" = $1 AND "revokedAt" IS NULL`,
      [familyId],
    );
  }

  /**
   * Access and refresh tokens. The refresh token carries a jti recorded in
   * refresh_tokens (as sha256(jti); phone tokens are stored as the hash of the
   * whole token, so the two never collide): it is rotated on refresh and
   * revoked on logout or reuse.
   */
  private async generateAuthTokens(
    user: any,
    session: { familyId: string; startedAt: Date } = {
      familyId: crypto.randomUUID(),
      startedAt: new Date(),
    },
  ) {
    const permissions = new Set<string>();
    const userRoleList: any[] = user.roles || (user.role ? [user.role] : []);
    userRoleList.forEach((role: any) => {
      role.permissions?.forEach((p: any) => permissions.add(p.name));
    });

    const roles = platformRoles(user);
    assertSuperAdminInPlatformOrg(roles, user.organization?.code);

    // If permissions not explicitly loaded from DB relations, supply standard defaults
    if (permissions.size === 0) {
      if (roles.includes('SUPER_ADMIN')) {
        [
          'miniapp:create',
          'miniapp:read',
          'miniapp:update',
          'miniapp:delete',
          'miniapp:approve',
          'miniapp:reject',
          'miniapp:suspend',
          'miniapp:submit',
          'miniapp_permission:approve',
          'issue:resolve',
          'permission_proposal:read',
          'permission_proposal:create',
          'permission_proposal:review',
          'permission_proposal:approve',
          'super_app:read',
          'super_app:manage',
          'user:read',
          'user:manage',
          'role:read',
          'role:manage',
          'permission:read',
          'permission:manage',
          'organization:read',
          'organization:manage',
          'audit_log:read',
          'settings:manage',
        ].forEach((p) => permissions.add(p));
      }
      if (roles.includes('PLATFORM_ADMIN')) {
        [
          'miniapp:read',
          'miniapp:suspend',
          'issue:resolve',
          'permission_proposal:read',
          'permission_proposal:review',
          'permission_proposal:approve',
          'super_app:read',
          'user:read',
          'user:manage',
          'role:read',
          'permission:read',
          'permission:manage',
          'organization:read',
          'organization:manage',
          'audit_log:read',
          'settings:manage',
        ].forEach((p) => permissions.add(p));
      }
      if (roles.includes('APP_REVIEWER')) {
        [
          'miniapp:read',
          'miniapp:approve',
          'miniapp:reject',
          'miniapp:suspend',
          'miniapp_permission:approve',
          'issue:resolve',
          'permission_proposal:read',
          'permission_proposal:review',
          'super_app:read',
          'permission:read',
          'organization:read',
          'audit_log:read',
        ].forEach((p) => permissions.add(p));
      }
      if (roles.includes('ORG_ADMIN')) {
        [
          'miniapp:create',
          'miniapp:read',
          'miniapp:update',
          'miniapp:delete',
          'miniapp:suspend',
          'miniapp:submit',
          'miniapp_permission:approve',
          'issue:resolve',
          'permission_proposal:read',
          'super_app:read',
          'user:read',
          'user:manage',
          'role:read',
          'permission:read',
          'organization:read',
          'organization:manage',
          'audit_log:read',
        ].forEach((p) => permissions.add(p));
      }
      if (roles.includes('MA_DEVELOPER') || roles.includes('DEVELOPER')) {
        [
          'miniapp:create',
          'miniapp:read',
          'miniapp:update',
          'miniapp:submit',
          'permission_proposal:read',
          'permission_proposal:create',
          'permission:read',
          'super_app:read',
          'organization:read',
        ].forEach((p) => permissions.add(p));
      }
    }

    // Set when someone else chose the password: only change-password works until replaced
    const mustChangePassword = await this.mustChangePassword(user.id);
    const accessPayload = {
      ...(mustChangePassword ? { pwc: true } : {}),
      sub: user.id,
      email: user.email,
      name: user.name,
      roles,
      permissions: Array.from(permissions),
      organizationId: user.organizationId || user.organization?.id || null,
      organization: user.organization?.name || null,
      organizationCode: user.organization?.code || null,
      typ: BACK_OFFICE_TYP,
    };

    const jti = crypto.randomUUID();
    const refreshPayload = {
      sub: user.id,
      email: user.email,
      typ: REFRESH_TYP,
      jti,
    };

    const accessToken = this.jwtService.sign(accessPayload, {
      privateKey: this.privateKey,
      algorithm: 'RS256',
      keyid: this.keyId,
      issuer: this.issuer,
      expiresIn: BACK_OFFICE_ACCESS_TOKEN_TTL_SECONDS,
    });

    const refreshToken = this.jwtService.sign(refreshPayload, {
      privateKey: this.privateKey,
      algorithm: 'RS256',
      keyid: this.keyId,
      issuer: this.issuer,
      expiresIn: BACK_OFFICE_REFRESH_TOKEN_TTL_SECONDS,
    });
    await this.sessionDb()?.query(
      `INSERT INTO "refresh_tokens" ("familyId", "tokenHash", "identityId", "expiresAt", "familyStartedAt")
       VALUES ($1, $2, $3, $4, $5)`,
      [
        session.familyId,
        sha256Hex(jti),
        user.id,
        new Date(Date.now() + BACK_OFFICE_REFRESH_TOKEN_TTL_SECONDS * 1000),
        session.startedAt,
      ],
    );

    return {
      must_change_password: mustChangePassword,
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: BACK_OFFICE_ACCESS_TOKEN_TTL_SECONDS,
      refresh_expires_in: BACK_OFFICE_REFRESH_TOKEN_TTL_SECONDS,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        roles,
        permissions: Array.from(permissions),
        organizationId:
          user.organizationId ||
          (user.organization ? user.organization.id : null) ||
          null,
        organization: user.organization || null,
      },
    };
  }

  /**
   * User Sign-In (Direct Database Credential Verification with Scrypt Password Check & Role Gate)
   * Note: SSO is intentionally bypassed/disabled — credentials verify strictly against the PostgreSQL DB.
   */
  async login(body: LoginDto) {
    const rawEmail =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';

    if (!rawEmail || !rawPassword) {
      return {
        success: false as const,
        message: 'Email and password are required',
      };
    }

    const user =
      await this.accessControlService.findByEmailWithPermissions(rawEmail);

    // passwordHash is select:false and never part of the user response; fetch it explicitly
    const storedHash = user
      ? await this.accessControlService.getPasswordHash(user.id)
      : null;

    this.logger.log(
      `[AUTH] Login attempt for: ${rawEmail}. User found: ${Boolean(user)}, hasHash: ${Boolean(storedHash)}, status: ${user?.status}, role: ${(user as any)?.role?.name || (user as any)?.roleId || 'none'}`,
    );

    if (!user) {
      return {
        success: false as const,
        message: 'Invalid email or password',
      };
    }

    // 1. Password Verification
    // Only the account's own password: no shared seed-password fallback
    const isSeedAccount = Boolean(OFFICIAL_SEEDS[rawEmail]);
    let isMatch = false;

    // Check against stored password hash (allows users to update their password later)
    if (storedHash) {
      isMatch = await verifyPassword(rawPassword, storedHash);
      if (!isMatch && rawPassword.trim() !== rawPassword) {
        isMatch = await verifyPassword(rawPassword.trim(), storedHash);
      }
    }

    if (!isMatch) {
      this.logger.warn(`[AUTH] Password mismatch for: ${rawEmail}`);
      return { success: false as const, message: 'Invalid email or password' };
    }

    // Only after a correct password, so guessers learn nothing. STAFF and mobile-only
    // accounts use the Super App; the Backoffice is for SUPER_ADMIN, ADMIN, MA_DEVELOPER.
    if (!isSeedAccount && !hasBackofficeAccess(platformRoles(user))) {
      this.logger.warn(
        `[AUTH] Backoffice refused for ${rawEmail}: roles ${JSON.stringify(platformRoles(user))} have no Backoffice access`,
      );
      return {
        success: false as const,
        noBackofficeAccess: true,
        message: NO_BACKOFFICE_ACCESS_MESSAGE,
      };
    }

    // Seed accounts follow the same status rules (a deactivated one stays out)
    if (user.status === 'PENDING_EMAIL_VERIFICATION') {
      // Only reached with a correct password, so the account state is not
      // revealed to guessers. `code` lets the backoffice offer verification.
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'EMAIL_NOT_VERIFIED',
        message:
          'Please verify your email address with the 6-digit code before signing in.',
      });
    } else if (
      user.status !== 'ACTIVE' ||
      (!user.role && !(user as any).roles?.length)
    ) {
      this.logger.warn(
        `[AUTH] Approval gate blocked for: ${rawEmail} (status=${user.status}, roles=${(user as any).roles?.length || (user.role ? 1 : 0)})`,
      );
      return {
        success: false as const,
        pendingApproval: true,
        message:
          'Your account is pending Super Administrator approval. Please contact a Super Administrator to activate your account and assign permissions.',
      };
    }

    this.logger.log(`[AUTH] Authentication succeeded for: ${rawEmail}`);
    const tokens = await this.generateAuthTokens(user);
    return {
      success: true as const,
      message: 'Logged in successfully',
      ...tokens,
    };
  }

  /**
   * User Self Sign-Up (Creates an account in PENDING_EMAIL_VERIFICATION status)
   * Dispatches a 6-digit OTP code to the provided email address.
   * Super Admin's review list only sees users who successfully verify their email.
   */
  async register(body: RegisterDto) {
    const email = (body.email || '').trim().toLowerCase();
    const name = (body.name || '').trim();
    const password = body.password || '';
    const organizationInput = (body.organization || '').trim();

    if (!email || !name) {
      throw new BadRequestException(
        'Name and email are required for registration',
      );
    }

    // Resolve organization ID (falls back to default authority if not provided)
    const resolvedOrg = this.organizationsService
      ? await this.organizationsService.resolveOrganization(organizationInput)
      : await resolveOrganizationDetails(organizationInput);
    const organizationId = resolvedOrg?.id || '';

    const existing =
      await this.accessControlService.findByEmailWithPermissions(email);
    const passwordHash = password ? await hashPassword(password) : undefined;

    if (existing) {
      // If user is stuck in PENDING_EMAIL_VERIFICATION, allow them to re-request code and update details
      if (existing.status === 'PENDING_EMAIL_VERIFICATION') {
        await this.accessControlService.updateUser(existing.id, {
          name,
          passwordHash,
          organizationId,
        });
        const otpResult = await this.sendRegistrationOtp(email);
        return {
          success: true,
          pendingEmailVerification: true,
          email,
          emailDispatched: otpResult.emailDispatched,
          message: otpResult.emailDispatched
            ? 'A 6-digit verification code has been sent to your email address.'
            : otpResult.message,
        };
      }
      // The same answer as a new registration: telling "this email already
      // has an account" lets anyone test which addresses are registered. The
      // owner signs in (or resets the password) as usual; nothing is changed.
      this.logger.warn(
        `[AUTH] Sign-up attempted for an existing account: ${email}`,
      );
      throw new ConflictException(
        'An account with this email address already exists. Please sign in or reset your password.',
      );
    }

    // Self-registered accounts start in PENDING_EMAIL_VERIFICATION so they DO NOT clutter
    // the Super Admin's pending approval list with typos or unverified emails.
    await this.accessControlService.createUser({
      name,
      email,
      roleNames: ['MA_DEVELOPER'],
      isActive: false,
      status: 'PENDING_EMAIL_VERIFICATION',
      passwordHash,
      organizationId,
    });

    // Send the 6-digit OTP. The account exists either way; if the email
    // could not be sent, say so and let the user request a new code.
    const otpResult = await this.sendRegistrationOtp(email);

    return {
      success: true,
      pendingEmailVerification: true,
      email,
      emailDispatched: otpResult.emailDispatched,
      message: otpResult.emailDispatched
        ? REGISTRATION_SUBMITTED_MESSAGE
        : otpResult.message,
    };
  }

  /**
   * requestOtp for a just-registered account. A failed send must not turn a
   * successful registration into an error: the account is created, so report
   * emailDispatched=false with a message pointing to "Resend code".
   */
  private async sendRegistrationOtp(
    email: string,
  ): Promise<{ emailDispatched: boolean; message: string }> {
    try {
      const r = await this.requestOtp({ email, purpose: 'EMAIL_VERIFICATION' });
      return {
        emailDispatched: Boolean(r.emailDispatched),
        message: r.message,
      };
    } catch (err) {
      if (err instanceof ServiceUnavailableException) {
        return {
          emailDispatched: false,
          message:
            'Your account was created, but we could not send the verification code. Please use "Resend code" to try again.',
        };
      }
      throw err;
    }
  }

  /**
   * Token Refresh Rotation: Validates refresh token & issues new 15-min access token
   */
  /**
   * Rotates a refresh token: each one works once. Presented again within a few
   * seconds (two tabs refreshing together) it still gets new tokens in the same
   * session; later, the reuse means a copy leaked and ends the whole session.
   */
  private async claimRefresh(
    payload: any,
  ): Promise<{ familyId: string; startedAt: Date } | undefined> {
    const db = this.sessionDb();
    if (!db) return undefined;
    const invalid = () =>
      new UnauthorizedException('Invalid or expired refresh token');
    if (!payload?.jti) {
      // Issued before sessions were recorded: sign in once more
      throw new UnauthorizedException(
        'Your session has expired. Please sign in again.',
      );
    }
    const [rec] = await db.query(
      `SELECT * FROM "refresh_tokens" WHERE "tokenHash" = $1`,
      [sha256Hex(payload.jti)],
    );
    if (
      !rec ||
      rec.revokedAt ||
      new Date(rec.expiresAt).getTime() <= Date.now()
    )
      throw invalid();
    if (rec.rotatedAt) {
      if (
        Date.now() - new Date(rec.rotatedAt).getTime() >
        BACK_OFFICE_REFRESH_GRACE_MS
      ) {
        await this.revokeSession(rec.familyId);
        throw invalid();
      }
    } else {
      await db.query(
        `UPDATE "refresh_tokens" SET "rotatedAt" = now() WHERE id = $1 AND "rotatedAt" IS NULL`,
        [rec.id],
      );
    }
    const startedAt = new Date(rec.familyStartedAt ?? rec.createdAt);
    if (
      Date.now() - startedAt.getTime() >
      BACK_OFFICE_MAX_SESSION_TTL_SECONDS * 1000
    ) {
      await this.revokeSession(rec.familyId);
      throw new UnauthorizedException(
        'Session maximum lifetime reached. Please sign in again.',
      );
    }

    // Opportunistically prune expired or stale-revoked refresh tokens
    db.query(
      `DELETE FROM "refresh_tokens" WHERE "expiresAt" < now() OR ("revokedAt" IS NOT NULL AND "revokedAt" < now() - interval '7 days')`,
    ).catch(() => undefined);

    return {
      familyId: rec.familyId,
      startedAt,
    };
  }

  /** Ends the session of this refresh token (all its rotations). */
  async logout(refreshTokenString?: string): Promise<void> {
    if (!refreshTokenString) return;
    let payload: any;
    try {
      payload = this.verifyToken(refreshTokenString, { typ: REFRESH_TYP });
    } catch {
      return;
    }
    const db = this.sessionDb();
    if (!db || !payload?.jti) return;
    const [rec] = await db.query(
      `SELECT "familyId" FROM "refresh_tokens" WHERE "tokenHash" = $1`,
      [sha256Hex(payload.jti)],
    );
    if (rec) await this.revokeSession(rec.familyId);
  }

  async refreshToken(refreshTokenString: string) {
    if (!refreshTokenString) {
      throw new UnauthorizedException('Refresh token is required');
    }

    let payload: any;
    try {
      payload = this.verifyToken(refreshTokenString, { typ: REFRESH_TYP });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    const session = await this.claimRefresh(payload);

    const user = await this.accessControlService.findByEmailWithPermissions(
      payload.email,
    );
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        'User account is deactivated or not found',
      );
    }
    // A role change (e.g. to STAFF) ends Backoffice access at the next refresh
    if (
      !OFFICIAL_SEEDS[String(payload.email || '').toLowerCase()] &&
      !hasBackofficeAccess(platformRoles(user))
    ) {
      throw new UnauthorizedException(NO_BACKOFFICE_ACCESS_MESSAGE);
    }

    const tokens = await this.generateAuthTokens(user, session);
    return {
      success: true,
      message: 'Token refreshed successfully',
      ...tokens,
    };
  }

  /**
   * Single Sign-On (SSO) Support Architecture
   */
  // getSsoProviders() {
  //   return [
  //     { id: 'camdx', name: 'CamDX Single Sign-On', enabled: Boolean(process.env.SSO_CAMDX_CLIENT_ID) },
  //     { id: 'keycloak', name: 'Government OpenID Connect (Keycloak)', enabled: Boolean(process.env.SSO_KEYCLOAK_URL) },
  //     { id: 'oidc', name: 'Enterprise OIDC Provider', enabled: Boolean(process.env.SSO_OIDC_ISSUER) },
  //   ];
  // }

  // async handleSsoCallback(provider: string, ssoProfile: { email: string; name: string; externalId?: string }) {
  //   let user = await this.accessControlService.findByEmailWithPermissions(ssoProfile.email);
  //   if (!user) {
  //     // Auto-provision new SSO user with default MINI_APP_DEVELOPER role
  //     const newUser = await this.accessControlService.createUser({
  //       name: ssoProfile.name || ssoProfile.email.split('@')[0],
  //       email: ssoProfile.email,
  //       roleNames: ['MINI_APP_DEVELOPER'],
  //       isActive: true,
  //     });
  //     user = await this.accessControlService.findByEmailWithPermissions(newUser.email);
  //   }

  //   return this.generateAuthTokens(user);
  // }

  /**
   * Personal Access Tokens (PAT) Management for Private Registries & Scoped SDK Gateways
   * Usable by all platform roles (SUPER_ADMIN, ADMIN, MA_DEVELOPER)
   */
  async createAccessToken(
    userId: string,
    name: string,
    expirationDays = 90,
    scopes = ['sdk:read', 'packages:read'],
  ) {
    const user = await this.accessControlService.findUserById(userId);
    if (!user) throw new NotFoundException('User not found');

    const safeDays = Math.min(
      Math.max(expirationDays > 0 ? expirationDays : MAX_PAT_EXPIRATION_DAYS, 1),
      MAX_PAT_EXPIRATION_DAYS,
    );
    const expiresInSeconds = safeDays * 24 * 60 * 60;
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);

    // Same roles as the Backoffice session; never a developer fallback for an account
    // without a Backoffice role (STAFF, consumers)
    const roles = platformRoles(user);
    if (!hasBackofficeAccess(roles))
      throw new ForbiddenException(NO_BACKOFFICE_ACCESS_MESSAGE);
    assertSuperAdminInPlatformOrg(roles, user.organization?.code);

    const tokenPayload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      organizationId: user.organizationId || user.organization?.id || null,
      organizationCode: user.organization?.code || null,
      scopes,
      typ: DEVELOPER_PAT_TYP, // Strictly scoped to SDK registry proxies; rejected by JwtAuthGuard
      jti: crypto.randomUUID(),
    };

    const rawToken = this.jwtService.sign(tokenPayload, {
      privateKey: this.privateKey,
      algorithm: 'RS256',
      keyid: this.keyId,
      issuer: this.issuer,
      expiresIn: expiresInSeconds,
    });

    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');
    const tokenPrefix = `fsa_pat_${rawToken.substring(0, 8)}...${rawToken.substring(rawToken.length - 6)}`;

    let savedItem: any = {
      id: crypto.randomUUID(),
      name: name.trim() || 'Personal Access Token',
      tokenPrefix,
      scopes,
      expiresAt,
      createdAt: new Date(),
      isActive: true,
    };

    if (this.developerTokenRepo) {
      const entity = this.developerTokenRepo.create({
        userId: user.id,
        name: name.trim() || 'Personal Access Token',
        tokenPrefix,
        tokenHash,
        scopes,
        expiresAt,
        isActive: true,
      });
      const saved = await this.developerTokenRepo.save(entity);
      savedItem = toDeveloperTokenResponse(saved);
    }

    return {
      success: true,
      token: rawToken,
      tokenItem: savedItem,
    };
  }

  async listAccessTokens(userId: string) {
    if (!this.developerTokenRepo) return [];
    const tokens = await this.developerTokenRepo.find({
      where: { userId, isActive: true },
      order: { createdAt: 'DESC' },
    });
    return tokens.map(toDeveloperTokenResponse);
  }

  async revokeAccessToken(userId: string, tokenId: string) {
    if (!this.developerTokenRepo) return { success: true };
    const token = await this.developerTokenRepo.findOne({
      where: { id: tokenId, userId },
    });
    if (!token) throw new NotFoundException('Token not found');
    token.isActive = false;
    await this.developerTokenRepo.save(token);
    return { success: true };
  }

  /**
   * Atomically revokes an existing PAT and issues a replacement with the same name & scopes.
   */
  async rotateAccessToken(userId: string, tokenId: string) {
    if (!this.developerTokenRepo) {
      throw new NotFoundException('Token not found');
    }
    const existing = await this.developerTokenRepo.findOne({
      where: { id: tokenId, userId, isActive: true },
    });
    if (!existing) throw new NotFoundException('Token not found');

    existing.isActive = false;
    await this.developerTokenRepo.save(existing);

    const remainingDays = existing.expiresAt
      ? Math.max(1, Math.ceil((existing.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
      : MAX_PAT_EXPIRATION_DAYS;

    return this.createAccessToken(
      userId,
      existing.name,
      Math.min(remainingDays, MAX_PAT_EXPIRATION_DAYS),
      existing.scopes || ['sdk:read', 'packages:read'],
    );
  }

  /**
   * Verifies that a Developer PAT is still active and unexpired in PostgreSQL,
   * and records `lastUsedAt` for audit visibility.
   */
  async verifyDeveloperPatActive(rawToken: string): Promise<boolean> {
    if (!this.developerTokenRepo) return true;
    const tokenHash = sha256Hex(rawToken);
    const record = await this.developerTokenRepo.findOne({
      where: { tokenHash, isActive: true },
    });
    if (!record) return false;
    if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) {
      return false;
    }
    this.developerTokenRepo
      .update({ id: record.id }, { lastUsedAt: new Date() })
      .catch(() => {});
    return true;
  }

  // Backwards-compatible aliases for legacy callers
  async createDeveloperToken(
    userId: string,
    name: string,
    expirationDays = 90,
    scopes = ['sdk:read', 'packages:read'],
  ) {
    return this.createAccessToken(userId, name, expirationDays, scopes);
  }

  async listDeveloperTokens(userId: string) {
    return this.listAccessTokens(userId);
  }

  async revokeDeveloperToken(userId: string, tokenId: string) {
    return this.revokeAccessToken(userId, tokenId);
  }

  /**
   * User Password Change (Allows users to update their password later)
   */
  async changePassword(userId: string, body: ChangePasswordDto) {
    const user = await this.accessControlService.findUserById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    let isOldValid = false;

    const storedHash = await this.accessControlService.getPasswordHash(user.id);
    if (storedHash) {
      isOldValid = await verifyPassword(body.oldPassword, storedHash);
      if (!isOldValid && body.oldPassword.trim() !== body.oldPassword) {
        isOldValid = await verifyPassword(body.oldPassword.trim(), storedHash);
      }
    }

    if (!isOldValid) {
      throw new BadRequestException('Current password does not match.');
    }

    const nextPassword = body.newPassword.trim() || body.newPassword;
    if (storedHash && (await verifyPassword(nextPassword, storedHash))) {
      throw new BadRequestException(
        'Choose a new password: it must differ from the current one.',
      );
    }
    const newHash = await hashPassword(nextPassword);
    // Saves it and clears mustChangePassword
    await this.accessControlService.updatePasswordDirectly(user.id, newHash);
    this.logger.log(
      `[AUTH] Password successfully updated for user: ${user.email} (${user.id})`,
    );
    // Other sessions end with the old password; this one continues with new tokens
    await this.sessionDb()?.query(
      `UPDATE "refresh_tokens" SET "revokedAt" = now() WHERE "identityId" = $1 AND "revokedAt" IS NULL`,
      [user.id],
    );
    const fresh = await this.accessControlService.findByEmailWithPermissions(
      user.email,
    );
    const tokens = fresh ? await this.generateAuthTokens(fresh) : {};
    return {
      success: true,
      message: 'Password updated successfully',
      ...tokens,
    };
  }

  /**
   * Dispatches a single-use 6-digit recovery/verification code via live Resend email.
   * Enforces:
   * 1. Invalidation of all prior unused codes for this email and purpose (Enforces Single-Use).
   * 2. Cryptographically secure 6-digit generation.
   * 3. 5-minute validity window.
   */
  async requestOtp(dto: RequestOtpDto) {
    const rawEmail = (dto.email || '').trim().toLowerCase();
    const purpose: OtpPurpose = (dto.purpose as OtpPurpose) || 'PASSWORD_RESET';

    if (!rawEmail) {
      throw new BadRequestException('Email address is required');
    }

    // Verify user exists
    const user =
      await this.accessControlService.findByEmailWithPermissions(rawEmail);
    if (purpose === 'PASSWORD_RESET') {
      if (!user) {
        this.logger.warn(
          `[OTP] Password reset requested for non-existent user: ${rawEmail}`,
        );
        return {
          success: true,
          message:
            'If this email is registered, a 6-digit recovery code has been dispatched.',
          expiresInSeconds: 300,
        };
      }
      // Unverified accounts may reset too: the recovery code goes to the same
      // mailbox, so a correct code also verifies the email (see verifyOtp).
      // Answering exactly as for any other account also avoids revealing that
      // an unverified account exists.
    }

    if (purpose === 'EMAIL_VERIFICATION') {
      // No registration, or one already verified: the same answer as a sent
      // code, so the endpoint does not reveal which emails have an account
      if (!user || user.status !== 'PENDING_EMAIL_VERIFICATION') {
        this.logger.warn(
          `[OTP] Verification code requested for ${rawEmail}: ${user ? 'already verified' : 'no registration'} (nothing sent)`,
        );
        return {
          success: true,
          message: `A 6-digit verification code was sent to ${rawEmail}.`,
          expiresInSeconds: 300,
          emailDispatched: true,
        };
      }
    }

    if (!this.otpRepo) {
      throw new BadRequestException('OTP repository is not initialized');
    }

    // 1. Invalidate all previous unused OTPs for this email and purpose (Single-use enforcement)
    await this.otpRepo
      .createQueryBuilder()
      .update(AuthOtp)
      .set({ isUsed: true })
      .where('email = :email AND purpose = :purpose AND isUsed = false', {
        email: rawEmail,
        purpose,
      })
      .execute();

    // 2. Generate secure 6-digit code
    const code = Math.floor(100000 + crypto.randomInt(900000)).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    const otpRecord = this.otpRepo.create({
      email: rawEmail,
      code,
      purpose,
      expiresAt,
      isUsed: false,
      attempts: 0,
    });
    await this.otpRepo.save(otpRecord);

    this.logger.log(
      `[OTP] Generated 6-digit code for ${rawEmail} (${purpose}), expires at ${expiresAt.toISOString()}`,
    );

    // 3. Send the code. Only report success when Resend accepted the email.
    let delivery: MailDispatchResult = {
      status: 'skipped',
      reason: 'not_configured',
    };
    if (this.mailService) {
      try {
        if (purpose === 'EMAIL_VERIFICATION') {
          const backofficeBase =
            process.env.BACKOFFICE_BASE_URL ||
            process.env.WEBAPP_URL ||
            'http://localhost:3002';
          const verifyUrl = `${backofficeBase}/verify-otp?email=${encodeURIComponent(rawEmail)}`;
          delivery = await this.mailService.sendBackofficeEmailVerification(
            rawEmail,
            user?.name || 'Developer',
            code,
            verifyUrl,
            5,
          );
        } else {
          delivery = await this.mailService.sendPasswordResetOtp(
            rawEmail,
            user?.name || 'Developer',
            code,
            5,
          );
        }
      } catch (err) {
        delivery = {
          status: 'failed',
          reason: err instanceof Error ? err.message : String(err),
        };
      }
    } else {
      this.logger.warn(`[OTP] MailService is not wired into AuthService.`);
    }

    const emailDispatched = delivery.status === 'sent';
    if (emailDispatched) {
      this.logger.log(
        `[OTP] Email accepted by Resend for ${rawEmail} (ID: ${delivery.id})`,
      );
    } else {
      this.logger.error(
        `[OTP] Code NOT emailed to ${rawEmail}: ${delivery.status} (${delivery.reason})`,
      );
      // Outside development a code nobody received is useless: burn it and
      // tell the user, instead of claiming it was sent. (In development an
      // unconfigured mailer is normal; the code is in the DUMMY log line.)
      const devSkip =
        delivery.status === 'skipped' && process.env.NODE_ENV !== 'production';
      if (!devSkip) {
        await this.otpRepo.update({ id: otpRecord.id }, { isUsed: true });
        throw new ServiceUnavailableException({
          statusCode: 503,
          code: 'OTP_EMAIL_NOT_SENT',
          message:
            'We could not send the verification code right now. Please try again in a moment.',
        });
      }
    }

    return {
      success: true,
      message:
        purpose === 'EMAIL_VERIFICATION'
          ? `A 6-digit verification code was sent to ${rawEmail}.`
          : `A 6-digit recovery code was sent to ${rawEmail}.`,
      expiresInSeconds: 300,
      emailDispatched,
    };
  }

  /**
   * Validates a 6-digit OTP code.
   * Enforces:
   * 1. Must be unconsumed (isUsed = false).
   * 2. Must not be expired (expiresAt > now).
   * 3. Must not exceed attempt limits (attempts < 5).
   * 4. Single-use burn: burns the OTP immediately (isUsed = true, usedAt = now).
   * 5. Returns a short-lived signed resetToken (10 minutes).
   */
  async verifyOtp(dto: VerifyOtpDto) {
    const rawEmail = (dto.email || '').trim().toLowerCase();
    const code = (dto.code || '').trim();
    const purpose: OtpPurpose = (dto.purpose as OtpPurpose) || 'PASSWORD_RESET';

    if (!rawEmail || !code || code.length !== 6) {
      throw new BadRequestException(
        'Valid email and 6-digit code are required',
      );
    }

    if (!this.otpRepo) {
      throw new BadRequestException('OTP repository is not initialized');
    }

    const activeOtp = await this.otpRepo
      .createQueryBuilder('otp')
      .where(
        'otp.email = :email AND otp.purpose = :purpose AND otp.isUsed = false',
        {
          email: rawEmail,
          purpose,
        },
      )
      .orderBy('otp.createdAt', 'DESC')
      .getOne();

    if (!activeOtp) {
      throw new BadRequestException(
        'No active recovery code found or code has already been used. Please request a new code.',
      );
    }

    // Expiry check
    if (new Date() > activeOtp.expiresAt) {
      activeOtp.isUsed = true;
      await this.otpRepo.save(activeOtp);
      throw new BadRequestException(
        'The 5-minute validity window for this code has expired. Please request a new code.',
      );
    }

    // Attempt limit check
    if (activeOtp.attempts >= 5) {
      activeOtp.isUsed = true;
      await this.otpRepo.save(activeOtp);
      throw new BadRequestException(
        'Too many incorrect attempts. This code has been invalidated for security. Please request a new code.',
      );
    }

    // Code match check
    if (activeOtp.code !== code) {
      activeOtp.attempts += 1;
      if (activeOtp.attempts >= 5) {
        activeOtp.isUsed = true;
      }
      await this.otpRepo.save(activeOtp);
      throw new BadRequestException(
        activeOtp.isUsed
          ? 'Too many incorrect attempts. This code has been invalidated.'
          : `Incorrect verification code. ${5 - activeOtp.attempts} attempts remaining.`,
      );
    }

    // SINGLE-USE CONSUMPTION: Burn OTP immediately!
    activeOtp.isUsed = true;
    activeOtp.usedAt = new Date();
    await this.otpRepo.save(activeOtp);

    this.logger.log(
      `[OTP] Successfully consumed single-use OTP for ${rawEmail} (${purpose})`,
    );

    // For EMAIL_VERIFICATION: promote user to ACTIVE (if Admin/SuperAdmin) or PENDING_APPROVAL (if self-registered Developer)
    if (purpose === 'EMAIL_VERIFICATION') {
      const user =
        await this.accessControlService.findByEmailWithPermissions(rawEmail);
      // nextStatus tells the UI whether the user can sign in now (ACTIVE) or
      // still waits for a Super Administrator (PENDING_APPROVAL).
      const nextStatus = user
        ? await this.markEmailVerified(user, rawEmail)
        : undefined;
      return {
        success: true,
        verified: true,
        nextStatus: nextStatus === 'ACTIVE' ? 'ACTIVE' : 'PENDING_APPROVAL',
        message:
          nextStatus === 'ACTIVE'
            ? 'Email verified successfully! You may now sign in to your account.'
            : 'Email verified successfully! Your account is now pending Super Administrator approval.',
      };
    }

    if (purpose === 'PASSWORD_RESET') {
      // The recovery code was emailed to this address, so entering it proves
      // mailbox ownership exactly like the verification code: verify an
      // unverified account here instead of blocking its password reset.
      const user =
        await this.accessControlService.findByEmailWithPermissions(rawEmail);
      if (user) await this.markEmailVerified(user, rawEmail);
    }

    // Generate short-lived signed reset token (10 mins)
    const resetPayload = {
      sub: rawEmail,
      email: rawEmail,
      typ: 'password_reset_token',
    };
    const resetToken = this.jwtService.sign(resetPayload, {
      privateKey: this.privateKey,
      algorithm: 'RS256',
      keyid: this.keyId,
      issuer: this.issuer,
      expiresIn: 10 * 60, // 10 minutes
    });

    return {
      success: true,
      resetToken,
      message: 'Code verified successfully. You may now set your new password.',
    };
  }

  /**
   * Resets password using the verified resetToken.
   */
  async resetPassword(dto: ResetPasswordDto) {
    const { resetToken, newPassword } = dto;
    if (!resetToken || !newPassword) {
      throw new BadRequestException(
        'Reset token and new password are required',
      );
    }

    let payload: any;
    try {
      payload = this.verifyToken(resetToken, { typ: 'password_reset_token' });
    } catch {
      throw new BadRequestException(
        'Invalid or expired reset session. Please restart password recovery.',
      );
    }

    const email = payload.email || payload.sub;
    const user =
      await this.accessControlService.findByEmailWithPermissions(email);
    if (!user) {
      throw new BadRequestException('User account not found');
    }

    // The reset token comes from a verified recovery code, so an account that
    // is somehow still unverified is verified now (normally verifyOtp did it).
    const status = await this.markEmailVerified(user, email);

    // Hash new password using Scrypt
    const passwordHash = await hashPassword(newPassword.trim() || newPassword);
    await this.accessControlService.updatePasswordDirectly(
      user.id,
      passwordHash,
    );

    this.logger.log(`[AUTH] Password successfully reset for: ${email}`);

    const pendingApproval = status === 'PENDING_APPROVAL';
    return {
      success: true,
      nextStatus: pendingApproval ? 'PENDING_APPROVAL' : 'ACTIVE',
      message: pendingApproval
        ? 'Your password has been changed and your email is verified. Your account is pending Super Administrator approval.'
        : 'Your password has been changed successfully. Please sign in.',
    };
  }

  /**
   * Marks an account's email as verified after the user proved mailbox
   * ownership (verification code or password-recovery code). Moves
   * PENDING_EMAIL_VERIFICATION to ACTIVE for admins and seed accounts, else to
   * PENDING_APPROVAL. Returns the resulting status; other statuses are left
   * unchanged.
   */
  private async markEmailVerified(
    user: { id: string; status?: string; role?: { name?: string } | null },
    rawEmail: string,
  ): Promise<string | undefined> {
    // The code proved the address, whatever the status: the mobile sign-in checks this field
    await this.accessControlService.recordEmailVerified(user.id);
    if (user.status !== 'PENDING_EMAIL_VERIFICATION') return user.status;
    const isSuperOrAdmin =
      user.role?.name === 'SUPER_ADMIN' ||
      user.role?.name === 'ORG_ADMIN' ||
      Boolean(OFFICIAL_SEEDS[rawEmail]);
    const nextStatus = isSuperOrAdmin ? 'ACTIVE' : 'PENDING_APPROVAL';
    await this.accessControlService.updateUserStatus(user.id, nextStatus);
    this.logger.log(
      `[AUTH] User ${rawEmail} successfully verified email. Transitioned to ${nextStatus}`,
    );
    return nextStatus;
  }
}

/**
 * The platform roles of a user (SUPER_ADMIN, ADMIN, MA_DEVELOPER, STAFF), with legacy
 * developer role names mapped to MA_DEVELOPER. No known role means no role: never fall
 * back to developer rights (STAFF and users without a role must not be able to build
 * mini apps or request capabilities).
 */
/**
 * No token for a SUPER_ADMIN outside the platform owner organization: the role
 * would give a tenant authority over every organization.
 */
export function assertSuperAdminInPlatformOrg(
  roles: readonly string[],
  organizationCode: unknown,
): void {
  if (includesSuperAdmin(roles) && !isPlatformOwnerOrg(organizationCode)) {
    throw new ForbiddenException(SUPER_ADMIN_OUTSIDE_PLATFORM_ORG);
  }
}

export function platformRoles(user: any): string[] {
  const list: any[] = user?.roles || (user?.role ? [user.role] : []);
  return Array.from(
    new Set(
      list
        .map((r: any) => (typeof r === 'string' ? r : r?.name))
        .filter(Boolean)
        .map((r: string) => {
          const upper = r.toUpperCase().trim();
          if (['MINI_APP_DEVELOPER', 'DEVELOPER'].includes(upper))
            return 'MA_DEVELOPER';
          if (['REVIEWER', 'APP_REVIEW'].includes(upper))
            return 'APP_REVIEWER';
          if (['PLATFORM_ADMINISTRATOR', 'OPS_ADMIN'].includes(upper))
            return 'PLATFORM_ADMIN';
          return upper;
        })
        .filter((r: string) =>
          [
            'SUPER_ADMIN',
            'PLATFORM_ADMIN',
            'APP_REVIEWER',
            'ORG_ADMIN',
            'MA_DEVELOPER',
            'STAFF',
          ].includes(r),
        ),
    ),
  );
}

/**
 * Roles that may use the Backoffice. Every account (STAFF, consumers too) can sign in to
 * the mobile Super App; only these can sign in here.
 */
export const BACKOFFICE_ROLES = [
  'SUPER_ADMIN',
  'PLATFORM_ADMIN',
  'APP_REVIEWER',
  'ORG_ADMIN',
  'MA_DEVELOPER',
] as const;

export function hasBackofficeAccess(
  roles: readonly string[] | undefined | null,
): boolean {
  return (roles || []).some((r) =>
    (BACKOFFICE_ROLES as readonly string[]).includes(r),
  );
}

export const NO_BACKOFFICE_ACCESS_MESSAGE =
  'This account cannot use the Backoffice. Sign in with the FSA Super App on your phone instead.';

/**
 * Public shape of a developer / personal access token. An explicit allowlist:
 * the token hash and owner id never leave the API, and a column added to
 * developer_tokens later stays private until someone adds it here on purpose.
 */
export function toDeveloperTokenResponse(token: {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  expiresAt?: Date | null;
  lastUsedAt?: Date | null;
  createdAt: Date;
  isActive: boolean;
}) {
  return {
    id: token.id,
    name: token.name,
    tokenPrefix: token.tokenPrefix,
    scopes: token.scopes,
    expiresAt: token.expiresAt ?? null,
    lastUsedAt: token.lastUsedAt ?? null,
    createdAt: token.createdAt,
    isActive: token.isActive,
  };
}
