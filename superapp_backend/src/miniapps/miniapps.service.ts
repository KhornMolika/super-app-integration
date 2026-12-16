import { StructuredReviewDecisionDto } from './dto/miniapp-actions.dto';
import {
  Injectable,
  Logger,
  BadRequestException,
  BadGatewayException,
  ConflictException,
  NotFoundException,
  OnApplicationBootstrap,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { MiniApp } from './entities/miniapp.entity';
import { MiniAppIssue } from './entities/miniapp-issue.entity';
import {
  CollaboratorRole,
  MiniAppCollaborator,
} from './entities/miniapp-collaborator.entity';
import { MiniAppVersion } from './entities/miniapp-version.entity';
import { MiniAppBuild } from './entities/miniapp-build.entity';
import { MiniAppLegal } from './entities/miniapp-legal.entity';
import { Identity } from '../identities/entities/identity.entity';
import { AuditService } from '../audit/audit.service';
import { CapabilityDetectorHelper } from './helpers/capability-detector.helper';
import { MiniappValidationHelper } from './helpers/miniapp-validation.helper';
import { computeRegistrationState } from './helpers/registration-progress.helper';
import { nativeEntryClassProblems } from './helpers/native-sdk-config.helper';
import { MiniappLifecycleHelper } from './helpers/miniapp-lifecycle.helper';
import { MiniAppRunsService } from './miniapp-runs.service';
import {
  MiniappRetirementHelper,
  RetirementActor,
} from './helpers/miniapp-retirement.helper';
import { VersionDiffHelper } from './helpers/version-diff.helper';
import { ArtifactDistributionHelper } from './helpers/artifact-distribution.helper';
import { DomainAssociationHelper } from './helpers/domain-association.helper';
import { MiniappMutationHelper } from './helpers/miniapp-mutation.helper';
import { NativeSdkCodegenService } from '../native-sdk-codegen/native-sdk-codegen.service';
import { SdkArtifactUploadService } from '../sdk-artifacts/sdk-artifact-upload.service';
import { CapabilitiesService } from '../capabilities/capabilities.service';
import { resolveOrganizationDetails } from '../organizations/helpers/organization-resolver.helper';
import { OrganizationsService } from '../organizations/organizations.service';
import { QueryMiniAppsDto } from './dto/query-miniapps.dto';
import { QueryIssuesDto } from './dto/query-issues.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import {
  createPaginatedResponse,
  buildPaginationMeta,
} from '../common/utils/pagination.util';
import { escapeLikeString } from '../common/utils/sql.util';
import {
  SortOrder,
  PaginationQueryDto,
} from '../common/dto/pagination-query.dto';
import {
  maskMiniAppCredentials,
  sanitizeConfigDictionary,
} from './helpers/flutter-credential.helper';
import { versionRowType } from './status/version-row-type';
import {
  AccessSubject,
  isSuperAdmin,
  scopeMiniAppQuery,
  subjectId,
} from './access/miniapp-access.policy';
import { StaffProfile } from '../staff/entities/staff-profile.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthService } from '../auth/auth.service';
import * as crypto from 'crypto';
import {
  PackagePublishError,
  ScannedArtifactPublisherService,
} from '../integrations/validation/scanned-artifact-publisher.service';
import { versionsServiceFor, persistAppVersions } from './versions/miniapp-versions.service';
import { stageOfLifecycle } from './status/app-status';
import {
  normalizeStoredScanStages,
  normalizeStoredValidationReport,
} from '../integrations/validation/helpers/scan-report-display.helper';

const MINIAPP_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class MiniappsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MiniappsService.name);

  constructor(
    @InjectRepository(MiniApp)
    private miniappRepository: Repository<MiniApp>,

    @InjectRepository(MiniAppCollaborator)
    private collaboratorRepository: Repository<MiniAppCollaborator>,

    @InjectRepository(MiniAppIssue)
    private issueRepository: Repository<MiniAppIssue>,

    private auditService: AuditService,
    private permissionDetectorHelper: CapabilityDetectorHelper,
    private validationHelper: MiniappValidationHelper,
    private lifecycleHelper: MiniappLifecycleHelper,
    private artifactDistributionHelper: ArtifactDistributionHelper,
    private domainAssociationHelper: DomainAssociationHelper,
    private miniappMutationHelper: MiniappMutationHelper,
    private nativeSdkCodegenService: NativeSdkCodegenService,
    private sdkArtifactUploadService: SdkArtifactUploadService,
    private capabilitiesService: CapabilitiesService,

    @Optional()
    @InjectRepository(MiniAppVersion)
    private versionRepository?: Repository<MiniAppVersion>,

    @Optional()
    @InjectRepository(MiniAppBuild)
    private buildRepository?: Repository<MiniAppBuild>,

    @Optional()
    @InjectRepository(MiniAppLegal)
    private legalRepository?: Repository<MiniAppLegal>,

    @Optional()
    private organizationsService?: OrganizationsService,

    @Optional()
    private retirementHelper?: MiniappRetirementHelper,
    @Optional()
    private artifactPublisher?: ScannedArtifactPublisherService,
    @Optional()
    private notificationsService?: NotificationsService,
    @Optional()
    private runs?: MiniAppRunsService,
    @Optional()
    private readonly authService?: AuthService,
  ) {}

  /**
   * Generates a fresh, unique preview token signed with the platform private key.
   * Scoped to the requested mini app with the caller's profile and preview claims.
   * A new unique jti and fresh timestamp are generated on every call.
   */
  /**
   * Resolves a MiniApp row UUID, public slug, or App ID to the row UUID.
   * Returns the input unchanged when it already looks like a UUID.
   */
  async resolveIdentifier(identifier: string): Promise<string | null> {
    const raw = String(identifier ?? '').trim();
    if (!raw) return null;
    if (MINIAPP_UUID_PATTERN.test(raw)) return raw;

    const app = await this.miniappRepository
      .createQueryBuilder('app')
      .select(['app.id'])
      .where('LOWER(app.slug) = LOWER(:slug)', { slug: raw })
      .orWhere('app.appId = :appId', { appId: raw })
      .getOne();
    return app?.id ?? null;
  }

  async generatePreviewToken(idOrAppId: string, currentUser?: any) {
    const resolvedId = await this.resolveIdentifier(idOrAppId);
    const app = resolvedId
      ? await this.miniappRepository
          .findOne({ where: { id: resolvedId } })
          .catch(() => null)
      : null;

    const targetAppId = app?.appId || idOrAppId;
    const audiences = Array.from(
      new Set(
        [targetAppId, 'fsa_hr_miniapp', app?.id, idOrAppId].filter(
          (x): x is string => typeof x === 'string' && x.length > 0,
        ),
      ),
    );

    const userId = currentUser?.sub || currentUser?.id;
    let staffProfile: StaffProfile | null = null;
    if (userId) {
      try {
        staffProfile = await this.miniappRepository.manager.findOne(
          StaffProfile,
          {
            where: { identityId: userId },
            relations: { organization: true, role: true },
          },
        );
      } catch {
        // Fall back gracefully if table or relation is temporarily unavailable
      }
    }

    const jti = crypto.randomUUID();
    const claims: Record<string, any> = {
      sub: userId || 'FSA-UPR-000012345',
      name: currentUser?.name || 'Demo Staff (Preview)',
      email: currentUser?.email || 'preview.staff@fsa.gov.kh',
      staffId: staffProfile?.staffId || 'FSA-DEMO-001',
      position:
        staffProfile?.position ||
        (currentUser?.roles?.includes('SUPER_ADMIN')
          ? 'Super Administrator'
          : 'Technical Specialist'),
      organizationName:
        staffProfile?.organization?.name ||
        currentUser?.organization ||
        'FinTech Center (FSA)',
      organizationCode:
        staffProfile?.organization?.code ||
        currentUser?.organizationCode ||
        'FSA',
      organizationId:
        staffProfile?.organizationId ||
        currentUser?.organizationId ||
        app?.organizationId,
      role:
        staffProfile?.role?.name ||
        (currentUser?.roles && currentUser.roles[0]) ||
        'SUPER_ADMIN',
      scope: 'openid profile miniapp:preview',
      preview: true,
      jti,
    };

    const expiresIn = 3600; // 1 hour preview session
    let token: string;
    if (this.authService) {
      token = this.authService.signMiniAppToken(claims, audiences, expiresIn);
    } else {
      const header = Buffer.from(
        JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'mock' }),
      ).toString('base64url');
      const payload = Buffer.from(
        JSON.stringify({
          ...claims,
          aud: audiences,
          typ: 'miniapp_token',
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + expiresIn,
        }),
      ).toString('base64url');
      token = `${header}.${payload}.preview-signature`;
    }

    return {
      token,
      expires_in: expiresIn,
      app_id: targetAppId,
      jti,
    };
  }

  /**
   * "Publish to Nexus" in the Backoffice: makes sure the Flutter package (of the
   * pending revision when there is one) is in Nexus pub-hosted, publishing it
   * from MinIO when needed. Only after a passed scan: the archive in MinIO is
   * quarantined until then.
   */
  async publishPackageToNexus(id: string) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('Mini app not found');
    const rev: any = app.pendingRevision;
    const inRevision = Boolean(rev?.integrationConfig);
    const method = String((inRevision && rev.integrationMethod) || app.integrationMethod || '').toUpperCase();
    if (method !== 'FLUTTER_PACKAGE') {
      throw new BadRequestException('Only Flutter package mini apps are published to Nexus pub-hosted.');
    }
    const scan = String((inRevision && rev.validationStatus) || app.validationStatus || '').toUpperCase();
    if (scan !== 'PASSED') {
      throw new BadRequestException(
        `The package is published only after its security scan passes (scan: ${scan || 'not run'}).`,
      );
    }
    if (!this.artifactPublisher) throw new BadRequestException('Publishing to Nexus is not available on this server.');
    const config = inRevision ? rev.integrationConfig : app.integrationConfig || {};
    try {
      const res = await this.artifactPublisher.ensureFlutterPackagePublished(app, { config, inRevision });
      if (!res) throw new BadRequestException('This package is built from Git source: nothing to publish to Nexus.');
      return { ...res, nexusPublishedAt: config.nexusPublishedAt, nexusPublishCheckedAt: config.nexusPublishCheckedAt };
    } catch (err: any) {
      if (err instanceof PackagePublishError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  async onApplicationBootstrap() {
    await this.backfillOrganizations();
  }

  private async backfillOrganizations() {
    try {
      const apps = await this.miniappRepository.find();
      for (const app of apps) {
        let changed = false;
        if (!app.organizationId) {
          const rawOrg = (app as any).organization;
          if (rawOrg) {
            const resolved = this.organizationsService
              ? await this.organizationsService.resolveOrganization(rawOrg)
              : await resolveOrganizationDetails(rawOrg);
            if (resolved?.id) {
              app.organizationId = resolved.id;
              changed = true;
            }
          }
        }
        if (!app.logo || app.logo.trim() === '') {
          app.logo = 'https://app.fintechcenterfsa.com/fsa-logo.png';
          changed = true;
        }
        if (changed) {
          await this.miniappRepository.save(app);
          await persistAppVersions(this.miniappRepository, app);
        }
      }
    } catch (err: any) {
      this.logger.warn(
        `Could not backfill mini app organizations: ${err.message}`,
      );
    }
  }

  async logActivity(
    miniAppId: string,
    actorId: string,
    actionType: string,
    title: string,
    description: string,
    auditAction: string,
    oldVal?: any,
    newVal?: any,
  ) {
    try {
      await this.auditService.log({
        actorId,
        action: auditAction || actionType || 'MINIAPP_UPDATE',
        resourceType: 'MiniApp',
        resourceId: miniAppId,
        oldValue: oldVal,
        newValue: newVal,
        metadata: { title, description, actionType },
      });
    } catch (e: any) {
      this.logger.warn(`Failed to log audit activity: ${e.message}`);
    }
  }

  /**
   * Rejects a name, App ID or slug already used by another mini app. The name
   * has no DB constraint (case-insensitive match here); App ID and slug do,
   * but checking first turns a raw unique-violation 500 into a clear 409.
   */
  async assertUnique(
    data: { appId?: string; name?: string; slug?: string },
    excludeId?: string,
  ) {
    const { appIdExists, nameExists } = await this.checkExists(
      data.appId?.trim() || undefined,
      data.name?.trim() || undefined,
      excludeId,
    );
    let slugExists = false;
    if (data.slug?.trim()) {
      const qb = this.miniappRepository
        .createQueryBuilder('app')
        .where('app.slug = :slug', { slug: data.slug.trim() });
      if (excludeId) qb.andWhere('app.id != :excludeId', { excludeId });
      slugExists = (await qb.getCount()) > 0;
    }
    const taken = [
      nameExists && `name "${data.name?.trim()}"`,
      appIdExists && `App ID "${data.appId?.trim()}"`,
      slugExists && `slug "${data.slug?.trim()}"`,
    ].filter(Boolean);
    if (taken.length) {
      throw new ConflictException(
        `A mini app with this ${taken.join(' and ')} already exists.`,
      );
    }
  }

  async create(data: Partial<MiniApp>, actorId?: string) {
    await this.assertUnique(data);
    return this.miniappMutationHelper.create(
      data,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  async update(
    id: string,
    data: Partial<MiniApp>,
    actorId?: string,
    options: { lockOwnership?: boolean } = {},
  ) {
    const existing = await this.findOne(id);
    if (!existing) throw new BadRequestException('App not found');
    const renamed = {
      name:
        data.name &&
        data.name.trim().toLowerCase() !== existing.name?.trim().toLowerCase()
          ? data.name
          : undefined,
      appId:
        data.appId && data.appId !== existing.appId ? data.appId : undefined,
      slug: data.slug && data.slug !== existing.slug ? data.slug : undefined,
    };
    if (renamed.name || renamed.appId || renamed.slug) {
      await this.assertUnique(renamed, id);
    }
    return this.miniappMutationHelper.update(
      existing,
      data,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
      options,
    );
  }

  /**
   * Listing info only (the Edit info page): applied directly, no new version.
   * Any other field is refused (miniapp-field-registry).
   */
  async updateInfo(id: string, data: Record<string, any>, actorId?: string) {
    const existing = await this.findOne(id);
    if (!existing) throw new BadRequestException('App not found');
    if (
      typeof data?.name === 'string' &&
      data.name.trim().toLowerCase() !== existing.name?.trim().toLowerCase()
    ) {
      await this.assertUnique({ name: data.name }, id);
    }
    return this.miniappMutationHelper.updateInfo(
      existing,
      data || {},
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  async validateMiniAppAsync(id: string, initialData?: any) {
    const app = await this.findOne(id);
    if (!app) return;
    return this.validationHelper.validateMiniAppAsync(
      app,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  /**
   * Issues follow their app's visibility. Issues whose app is gone (only
   * metadata left) are shown to SUPER_ADMIN only, hence the inner join for others.
   */
  private issueQuery(user?: AccessSubject) {
    const qb = this.issueRepository.createQueryBuilder('issue');
    return isSuperAdmin(user)
      ? qb.leftJoinAndSelect('issue.miniApp', 'miniApp')
      : qb.innerJoinAndSelect('issue.miniApp', 'miniApp');
  }

  async findAllIssues(
    query?: QueryIssuesDto,
    user?: AccessSubject,
  ): Promise<PaginatedResult<any> | any[]> {
    if (!query) {
      const listQb = this.issueQuery(user).orderBy('issue.createdAt', 'DESC');
      if (!scopeMiniAppQuery(listQb, 'miniApp', user)) return [];
      const issues = await listQb.getMany();

      return issues.map((issue) => {
        let miniAppName = issue.miniApp?.name || 'Unknown MiniApp';
        let miniAppId = issue.miniApp?.appId || issue.miniAppId;

        if (!issue.miniApp) {
          if (issue.metadata?.miniAppName)
            miniAppName = issue.metadata.miniAppName;
          if (issue.metadata?.miniAppId) miniAppId = issue.metadata.miniAppId;
        }

        return {
          ...issue,
          miniAppName,
          miniAppId,
        };
      });
    }

    const {
      page = 1,
      limit = 20,
      search,
      severity,
      status,
      classification,
      sortBy = 'createdAt',
      sortOrder = SortOrder.DESC,
    } = query;

    const qb = this.issueQuery(user);
    if (!scopeMiniAppQuery(qb, 'miniApp', user)) {
      return createPaginatedResponse([], 0, page, limit);
    }

    if (severity && severity !== 'ALL') {
      qb.andWhere('issue.severity = :severity', { severity });
    }

    if (status && status !== 'ALL') {
      qb.andWhere('issue.status = :status', { status });
    }

    if (classification && classification !== 'ALL') {
      qb.andWhere('issue.classification = :classification', { classification });
    }

    if (search?.trim()) {
      const sanitized = escapeLikeString(search.trim());
      qb.andWhere(
        '(issue.description ILIKE :search OR issue.ruleId ILIKE :search OR miniApp.name ILIKE :search)',
        { search: `%${sanitized}%` },
      );
    }

    const sortColumns: Record<string, string> = {
      createdAt: 'issue.createdAt',
      severity: 'issue.severity',
      status: 'issue.status',
    };
    const orderColumn = sortColumns[sortBy] || 'issue.createdAt';
    const direction = sortOrder === SortOrder.ASC ? 'ASC' : 'DESC';

    qb.orderBy(orderColumn, direction).addOrderBy('issue.id', 'ASC');
    qb.skip((page - 1) * limit).take(limit);

    const [issues, totalItems] = await qb.getManyAndCount();
    const formatted = issues.map((issue) => {
      let miniAppName = issue.miniApp?.name || 'Unknown MiniApp';
      let miniAppId = issue.miniApp?.appId || issue.miniAppId;

      if (!issue.miniApp) {
        if (issue.metadata?.miniAppName)
          miniAppName = issue.metadata.miniAppName;
        if (issue.metadata?.miniAppId) miniAppId = issue.metadata.miniAppId;
      }

      return {
        ...issue,
        miniAppName,
        miniAppId,
      };
    });

    return createPaginatedResponse(formatted, totalItems, page, limit);
  }

  async getActivities(id: string) {
    const logs = await this.auditService.findByResource('MiniApp', id);
    return logs.map((l) => ({
      id: l.id,
      miniAppId: l.resourceId,
      actorId: l.actorId,
      actorName: l.actorName,
      type: l.action,
      title: l.metadata?.title || l.action,
      description:
        l.metadata?.description || `${l.action} performed on MiniApp`,
      createdAt: l.createdAt,
    }));
  }

  async getCollaborators(miniAppId: string) {
    return this.collaboratorRepository.find({
      where: { miniAppId },
      relations: { user: true },
    });
  }

  async addCollaborator(miniAppId: string, userId: string, role: any) {
    // Both are FK targets: return 404 rather than a foreign-key violation (500)
    const manager = this.collaboratorRepository.manager;
    const app = await manager.findOne(MiniApp, { where: { id: miniAppId } });
    if (!app) {
      throw new NotFoundException(`MiniApp ${miniAppId} not found`);
    }
    if (!(await manager.exists(Identity, { where: { id: userId } }))) {
      throw new NotFoundException(`User ${userId} not found`);
    }
    if (app.ownerId === userId) {
      throw new BadRequestException(
        'The owner already has full access and cannot be added as a collaborator.',
      );
    }
    // Collaboration stays inside the app's organization
    const profile = await manager.findOne(StaffProfile, {
      where: { identityId: userId },
    });
    if (
      !profile?.organizationId ||
      profile.organizationId !== app.organizationId
    ) {
      throw new BadRequestException(
        "A collaborator must belong to the MiniApp's organization.",
      );
    }
    const existing = await this.collaboratorRepository.findOne({
      where: { miniAppId, userId },
    });
    if (existing) {
      existing.role = role;
      return this.collaboratorRepository.save(existing);
    }
    const collab = this.collaboratorRepository.create({
      miniAppId,
      userId,
      role,
    });
    return this.collaboratorRepository.save(collab);
  }

  async removeCollaborator(miniAppId: string, userId: string) {
    await this.collaboratorRepository.delete({ miniAppId, userId });
  }

  /**
   * Hands an app to another member of its organization. Who may call it (the
   * owner, an admin of the app's organization, a Super Admin) is checked by the
   * controller. The new owner must be an active MA_DEVELOPER or ADMIN of the
   * app's organization; the organization itself never changes here.
   *
   * The previous owner stays on as a MAINTAINER collaborator unless
   * `keepPreviousOwner` is false; a collaborator row the new owner held is
   * dropped (owning covers it).
   */
  async transferOwnership(
    id: string,
    newOwnerId: string,
    actor: { id?: string; name?: string },
    keepPreviousOwner = true,
  ): Promise<MiniApp> {
    const manager = this.collaboratorRepository.manager;
    const app = await manager.findOne(MiniApp, { where: { id } });
    if (!app) throw new NotFoundException('MiniApp not found');
    if (app.ownerId === newOwnerId) {
      throw new BadRequestException('That user already owns this MiniApp.');
    }

    const target = await manager.findOne(Identity, {
      where: { id: newOwnerId },
      relations: { staffProfile: { role: true } },
    });
    const profile = target?.staffProfile;
    if (!target || !profile || profile.organizationId !== app.organizationId) {
      throw new BadRequestException(
        "The new owner must be a member of the MiniApp's organization.",
      );
    }
    const role = profile.role?.name;
    if (role !== 'MA_DEVELOPER' && role !== 'ORG_ADMIN') {
      throw new BadRequestException(
        'The new owner must be a mini app developer or an organization admin.',
      );
    }
    if (target.status !== 'ACTIVE') {
      throw new BadRequestException('The new owner account is not active.');
    }

    const previousOwnerId = app.ownerId || null;
    await manager.transaction(async (tx) => {
      await tx.update(
        MiniApp,
        { id },
        {
          ownerId: newOwnerId,
        },
      );
      await tx.delete(MiniAppCollaborator, {
        miniAppId: id,
        userId: newOwnerId,
      });
      if (keepPreviousOwner && previousOwnerId) {
        // Only while they are still in the app's organization (the policy would
        // ignore the row otherwise)
        const prevProfile = await tx.findOne(StaffProfile, {
          where: { identityId: previousOwnerId },
        });
        if (prevProfile?.organizationId === app.organizationId) {
          const existing = await tx.findOne(MiniAppCollaborator, {
            where: { miniAppId: id, userId: previousOwnerId },
          });
          await tx.save(MiniAppCollaborator, {
            ...(existing ?? {}),
            miniAppId: id,
            userId: previousOwnerId,
            role: CollaboratorRole.MAINTAINER,
          });
        }
      }
    });

    const label = app.name || app.appId;
    await this.logActivity(
      id,
      actor.id || 'system',
      'OWNERSHIP_TRANSFERRED',
      'Ownership transferred',
      `${actor.name || 'An admin'} transferred "${label}" to ${target.name || target.email}`,
      'MINIAPP_OWNERSHIP_TRANSFERRED',
      { ownerId: previousOwnerId },
      { ownerId: newOwnerId, previousOwnerKept: keepPreviousOwner },
    );
    try {
      await this.notificationsService?.createNotification(
        newOwnerId,
        'You now own a MiniApp',
        `"${label}" was transferred to you by ${actor.name || 'an admin'}.`,
        'MINIAPP_OWNERSHIP_TRANSFERRED',
        id,
      );
      if (previousOwnerId && previousOwnerId !== actor.id) {
        await this.notificationsService?.createNotification(
          previousOwnerId,
          'MiniApp ownership transferred',
          `"${label}" now belongs to ${target.name || target.email}` +
            (keepPreviousOwner ? '; you stay on as a maintainer.' : '.'),
          'MINIAPP_OWNERSHIP_TRANSFERRED',
          id,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Ownership transfer notification failed: ${(err as Error).message}`,
      );
    }

    const updated = await this.findOne(id);
    return updated ?? app;
  }

  async checkExists(
    appId?: string,
    name?: string,
    excludeId?: string,
    slug?: string,
  ) {
    let appIdExists = false;
    let nameExists = false;
    let slugExists = false;

    // `excludeId` comes from the Backoffice as a row UUID, slug, or App ID.
    // Resolve it to the UUID before comparing with the uuid `id` column.
    const excludedUuid = excludeId
      ? await this.resolveIdentifier(excludeId)
      : null;

    if (appId) {
      const qb = this.miniappRepository
        .createQueryBuilder('app')
        .where('app.appId = :appId', { appId });
      if (excludedUuid) qb.andWhere('app.id != :excludeId', { excludeId: excludedUuid });
      appIdExists = (await qb.getCount()) > 0;
    }

    if (name) {
      const qb = this.miniappRepository
        .createQueryBuilder('app')
        .where('LOWER(app.name) = LOWER(:name)', { name });
      if (excludedUuid) qb.andWhere('app.id != :excludeId', { excludeId: excludedUuid });
      nameExists = (await qb.getCount()) > 0;
    }

    if (slug) {
      const qb = this.miniappRepository
        .createQueryBuilder('app')
        .where('LOWER(app.slug) = LOWER(:slug)', { slug });
      if (excludedUuid) qb.andWhere('app.id != :excludeId', { excludeId: excludedUuid });
      slugExists = (await qb.getCount()) > 0;
    }

    return { appIdExists, nameExists, slugExists };
  }

  /** The app with its latest scan and build runs (validationStatus, buildStatus, ...). */
  async findOne(id: string) {
    const app = await this.miniappRepository.findOne({
      where: { id },
      relations: {
        issues: true,
        collaborators: true,
        versions: true,
        legal: true,
        owner: true,
      },
    });
    await this.runs?.attach(app);
    return app;
  }

  async findByAppId(appId: string) {
    const app = await this.miniappRepository.findOne({
      where: { appId },
      relations: {
        issues: true,
        collaborators: true,
        versions: true,
        legal: true,
        owner: true,
      },
    });
    if (app) await this.runs?.attach(app);
    return app;
  }

  async findAll(
    queryOrOwnerId?:
      QueryMiniAppsDto | { status?: string; mine?: boolean | string } | string,
    roles?: string[],
    user?: any,
  ): Promise<PaginatedResult<MiniApp> | MiniApp[]> {
    const isMineRequested =
      typeof queryOrOwnerId === 'object' &&
      (queryOrOwnerId?.mine === true || queryOrOwnerId?.mine === 'true');

    // If called with a simple string (ownerId legacy), maintain backward compatibility
    if (typeof queryOrOwnerId === 'string') {
      const apps = await this.miniappRepository.find({
        where: { ownerId: queryOrOwnerId },
        order: { updatedAt: 'DESC' },
        relations: { issues: true },
      });
      await this.runs?.attach(apps);
      return apps.map((a) => maskMiniAppCredentials(a));
    }

    const query: QueryMiniAppsDto = (
      typeof queryOrOwnerId === 'object' ? queryOrOwnerId : {}
    ) as QueryMiniAppsDto;
    const {
      page = 1,
      limit = 20,
      search,
      status,
      availability,
      integrationMethod,
      organizationId,
      includeArchived,
      sortBy = 'createdAt',
      sortOrder = SortOrder.DESC,
    } = query;

    const qb = this.miniappRepository
      .createQueryBuilder('app')
      .leftJoinAndSelect('app.issues', 'issues')
      .leftJoinAndSelect('app.owner', 'owner')
      .leftJoinAndSelect('app.organizationRelation', 'org');

    // Access scoping (miniapps/access/miniapp-access.policy.ts): SUPER_ADMIN all,
    // ADMIN their organization, everyone else owned + collaborated apps.
    if (
      !user ||
      !scopeMiniAppQuery(qb, 'app', { ...user, roles: roles ?? user.roles })
    ) {
      return createPaginatedResponse([], 0, page, limit);
    }

    // "My apps": owned or collaborated, whatever the caller's role
    if (isMineRequested) {
      const me = subjectId(user);
      if (!me) return createPaginatedResponse([], 0, page, limit);
      qb.andWhere(
        '(app.ownerId = :mineUserId OR EXISTS (' +
          'SELECT 1 FROM "mini_app_collaborators" mine_c ' +
          'WHERE mine_c."miniAppId" = app.id AND mine_c."identityId" = :mineUserId))',
        { mineUserId: me },
      );
    }

    // Search: name, App ID, tagline, description, organization code or name, app owner
    if (search?.trim()) {
      const sanitized = escapeLikeString(search.trim());
      qb.andWhere(
        '(app.name ILIKE :search OR app.appId ILIKE :search OR app.tagline ILIKE :search OR app.description ILIKE :search OR org.code ILIKE :search OR org.name ILIKE :search OR owner.name ILIKE :search OR owner.email ILIKE :search)',
        { search: `%${sanitized}%` },
      );
    }

    // Availability: the app status (mini_apps.status)
    if (availability === 'SUSPENDED') {
      qb.andWhere(`app.appStatus = 'SUSPENDED'`);
    } else if (availability === 'LIVE') {
      qb.andWhere(`app.appStatus = 'LIVE'`);
    } else if (availability === 'NOT_LIVE') {
      qb.andWhere(`app.appStatus NOT IN ('LIVE', 'SUSPENDED')`);
    } else if (availability === 'ARCHIVED') {
      qb.andWhere(`app.appStatus = 'ARCHIVED'`);
    }

    // Stage filter, by its old lifecycle name: ACTIVE = released (also while
    // suspended), ARCHIVED and SUSPENDED = the app status, any other value =
    // the stage of an unreleased app's version (BUILDING, BUILD_FAILED: approved)
    if (status && status !== 'ALL') {
      const released =
        `EXISTS (SELECT 1 FROM "mini_app_versions" lv WHERE lv."miniAppId" = app.id AND lv."status" = 'ACTIVE')`;
      const stage = stageOfLifecycle(status);
      if (status === 'ARCHIVED' || status === 'SUSPENDED') {
        qb.andWhere('app.appStatus = :reqStatus', { reqStatus: status });
      } else if (stage === 'ACTIVE') {
        qb.andWhere(`app.appStatus IN ('LIVE', 'SUSPENDED') AND ${released}`);
      } else if (stage) {
        qb.andWhere(
          `app.appStatus IN ('DRAFT', 'SUSPENDED') AND NOT ${released} AND EXISTS (` +
            `SELECT 1 FROM "mini_app_versions" sv WHERE sv."miniAppId" = app.id AND sv."status" = :reqStage)`,
          { reqStage: stage },
        );
      } else {
        qb.andWhere('1 = 0');
      }
    }

    if (!includeArchived && status !== 'ARCHIVED' && availability !== 'ARCHIVED') {
      qb.andWhere(`app.appStatus <> 'ARCHIVED'`);
    }

    // Filter Integration Method
    if (integrationMethod && integrationMethod !== 'ALL') {
      qb.andWhere('app.integrationMethod = :integrationMethod', {
        integrationMethod,
      });
    }

    // Filter Organization
    if (organizationId && organizationId !== 'ALL') {
      qb.andWhere('app.organizationId = :organizationId', { organizationId });
    }

    // Allowlisted Sorting (keys match the Backoffice table columns)
    const sortColumns: Record<string, string> = {
      createdAt: 'app.createdAt',
      updatedAt: 'app.updatedAt',
      name: 'app.name',
      status: 'app.appStatus',
      lifecycle: 'app.appStatus',
      availability: 'app.appStatus',
      organization: 'org.code',
      integrationMethod: 'app.integrationMethod',
      owner: 'COALESCE(owner.name, owner.email)',
    };
    const orderColumn = sortColumns[sortBy] || 'app.createdAt';
    const direction = sortOrder === SortOrder.ASC ? 'ASC' : 'DESC';

    qb.orderBy(orderColumn, direction).addOrderBy('app.id', 'ASC');

    // Pagination via TypeORM .skip() & .take()
    qb.skip((page - 1) * limit).take(limit);

    const [apps, totalItems] = await qb.getManyAndCount();
    // The list query skips the eager versions: add each pending revision
    await versionsServiceFor(this.miniappRepository)?.attachRevisions(apps);
    await this.runs?.attach(apps);
    const masked = apps.map((a) => maskMiniAppCredentials(a));

    return createPaginatedResponse(masked, totalItems, page, limit);
  }

  async cancelValidation(id: string, actorId = 'system') {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.lifecycleHelper.cancelValidation(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  async publishRevision(id: string, actorId: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');

    const isNativeSdk = this.assertNativeSdkReady(app);
    if (isNativeSdk) {
      await this.ensureNativeSdkPublished(app);
    }

    const published = await this.lifecycleHelper.publishRevision(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );

    if (isNativeSdk) {
      this.logger.log(
        `Universal Native Launcher: Native SDK mini app ${published.name} (${published.appId}) revision published.`,
      );
    }

    return published;
  }

  async deleteRevision(id: string, actorId: string, reason?: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.lifecycleHelper.deleteRevision(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
      reason,
    );
  }

  /** Legacy route name (POST :id/discard-revision) until the Backoffice moves. */
  async discardRevision(id: string, actorId: string, reason?: string) {
    return this.deleteRevision(id, actorId, reason);
  }

  async revertToDraft(id: string, actorId: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.lifecycleHelper.revertToDraft(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  async remove(id: string, actorId?: string, user?: any, confirm?: string) {
    return this.miniappMutationHelper.remove(
      id,
      actorId,
      user,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
      confirm,
    );
  }

  async getRegistrationState(id: string) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('MiniApp not found');
    const state = computeRegistrationState(app);
    return {
      ...state,
      miniApp: app,
    };
  }

  async validateRegistration(id: string) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('MiniApp not found');
    const state = computeRegistrationState(app);
    return {
      valid: state.canSubmit,
      ...state,
    };
  }

  async submitForReview(
    id: string,
    actorId: string,
    resolutionData?: { checklistResolutions?: Array<{ id: string; resolved: boolean; resolutionNote?: string }> },
  ) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');

    const rawCaps = (app as any).capabilities || (app as any).permissions;
    if (
      this.capabilitiesService &&
      rawCaps &&
      Array.isArray(rawCaps) &&
      rawCaps.length > 0
    ) {
      const capabilityCheck =
        await this.capabilitiesService.validateMiniAppCapabilities(rawCaps);
      if (!capabilityCheck.isValid) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'GATE_CAPABILITY_UNSUPPORTED',
          message:
            'MiniApp contains required capabilities that are not supported by the SuperApp host shell.',
          unsupportedCapabilities: capabilityCheck.unsupportedCapabilities,
          details: capabilityCheck.errors,
        });
      }
    }

    return this.lifecycleHelper.submitForReview(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
      resolutionData,
    );
  }

  async rescan(
    id: string,
    actorId = 'system',
    customChecks?: string[],
    failedOnly?: boolean,
  ) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.lifecycleHelper.rescan(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
      customChecks,
      failedOnly,
    );
  }

  /**
   * NATIVE_SDK artifact gate shared by approve() and publishRevision(). Gates on
   * exactly what the lifecycle helper will apply: it REPLACES method/config with
   * the pending revision's when present. Returns whether the effective
   * integration method is NATIVE_SDK; throws 400 when artifacts are missing.
   */
  private assertNativeSdkReady(app: any): boolean {
    const rev = app.pendingRevision;
    const effectiveMethod = rev?.integrationMethod ?? app.integrationMethod;
    const effectiveConfig = rev?.integrationConfig ?? app.integrationConfig;
    if (effectiveMethod !== 'NATIVE_SDK') return false;
    const hasIos = Boolean(
      effectiveConfig?.iosNexusZipUrl || effectiveConfig?.iosMinioKey,
    );
    const hasAndroid = Boolean(
      effectiveConfig?.androidNexusMavenUrl || effectiveConfig?.androidMinioKey,
    );
    // An SDK may ship one platform or both; each platform it declares needs its file.
    const declaresIos = Boolean(effectiveConfig?.iosTypeName || effectiveConfig?.iosModuleName);
    const declaresAndroid = Boolean(
      effectiveConfig?.androidPackageName || effectiveConfig?.androidObjectName,
    );
    const missing: string[] = [];
    if (declaresIos && !hasIos) missing.push('iOS (.xcframework.zip)');
    if (declaresAndroid && !hasAndroid) missing.push('Android (.aar)');
    if (!hasIos && !hasAndroid) {
      throw new BadRequestException(
        'Upload the SDK for at least one platform (iOS or Android) before approval.',
      );
    }
    if (missing.length > 0) {
      throw new BadRequestException(
        `The SDK file is missing for: ${missing.join(', ')}. Upload it, or clear that platform's fields.`,
      );
    }
    const entryProblems = nativeEntryClassProblems(effectiveConfig);
    if (entryProblems.length > 0) {
      throw new BadRequestException(entryProblems.join(' '));
    }
    return true;
  }

  private async ensureNativeSdkPublished(app: any): Promise<void> {
    const rev = app.pendingRevision;
    const effectiveConfig = rev?.integrationConfig ?? app.integrationConfig;
    if (
      (effectiveConfig?.androidMinioKey &&
        !effectiveConfig?.androidNexusMavenUrl) ||
      (effectiveConfig?.iosMinioKey && !effectiveConfig?.iosNexusZipUrl)
    ) {
      try {
        const nexusUrls = await this.sdkArtifactUploadService.publishToNexus(
          app.id,
        );
        if (app.integrationConfig && nexusUrls) {
          Object.assign(app.integrationConfig, nexusUrls);
        }
        if (app.pendingRevision?.integrationConfig && nexusUrls) {
          Object.assign(app.pendingRevision.integrationConfig, nexusUrls);
        }
      } catch (nexusErr: any) {
        this.logger.warn(
          `Could not auto-publish SDK to Nexus during approve for ${app.name}: ${nexusErr.message}. Approving anyway for runtime reflection.`,
        );
      }
    }
  }

  /**
   * Checks a Native SDK app is ready for the Super App build: its SDK file is
   * uploaded, its entry class matches the contract, and its Android library is
   * published to Nexus. The build then picks it up from
   * GET /release-assembly/native-sdk-manifest (no merge request needed).
   */
  async rerunNativeSdkCodegen(id: string, actorId: string) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('Mini app not found');
    if (app.integrationMethod !== 'NATIVE_SDK') {
      throw new BadRequestException(
        'Codegen only applies to NATIVE_SDK mini apps.',
      );
    }
    if (
      !['APPROVED', 'TESTING', 'TEST_PASSED', 'ACTIVE'].includes(
        (app.lifecycleStatus || (app as any).status)?.toUpperCase(),
      )
    ) {
      throw new BadRequestException(
        'Approve the mini app before verifying native launcher configuration.',
      );
    }
    this.assertNativeSdkReady(app);
    await this.ensureNativeSdkPublished(app);

    await this.logActivity(
      app.id,
      actorId,
      'UNIVERSAL_LAUNCHER',
      'Native SDK ready for the Super App build',
      'Published to Nexus; the next Super App build includes it and opens it through the universal native launcher.',
      'NATIVE_SDK_LAUNCHER_VERIFIED',
    );

    return {
      prUrl: null,
      changedFiles: 0,
      upToDate: true,
      message:
        'Ready: the next Super App build includes this SDK and opens it by its entry class.',
    };
  }

  async approve(id: string, actorId: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');

    const rawCaps = (app as any).capabilities || (app as any).permissions;
    if (
      this.capabilitiesService &&
      rawCaps &&
      Array.isArray(rawCaps) &&
      rawCaps.length > 0
    ) {
      const capabilityCheck =
        await this.capabilitiesService.validateMiniAppCapabilities(rawCaps);
      if (!capabilityCheck.isValid) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'GATE_CAPABILITY_UNSUPPORTED',
          message:
            'Cannot approve MiniApp with unsupported required capabilities. Please update capability requirements or deploy host shell support.',
          unsupportedCapabilities: capabilityCheck.unsupportedCapabilities,
          details: capabilityCheck.errors,
        });
      }
    }

    const isNativeSdk = this.assertNativeSdkReady(app);
    if (isNativeSdk) {
      await this.ensureNativeSdkPublished(app);
    }

    const approved = await this.lifecycleHelper.approve(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );

    if (isNativeSdk) {
      this.logger.log(
        `Universal Native Launcher: Native SDK mini app ${approved.name} (${approved.appId}) approved and available for runtime reflection.`,
      );
    }

    return approved;
  }

  async requestChanges(id: string, reason: string | StructuredReviewDecisionDto | any, actorId: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.lifecycleHelper.requestChanges(
      app,
      reason,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  async startTesting(id: string, actorId: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.lifecycleHelper.startTesting(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  async passTesting(id: string, actorId: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.lifecycleHelper.passTesting(app, actorId, (mId, aId, aType, t, d, aAction, oVal, nVal) =>
      this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  async failTesting(
    id: string,
    decision: any,
    actorId: string,
    isPlatformReviewer: boolean,
  ) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    await this.lifecycleHelper.failTesting(
      app,
      decision,
      actorId,
      isPlatformReviewer,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
    // Re-read after the write so the response carries the recomputed
    // versionStage, pendingRevision and allowedActions for the caller.
    return (await this.findOne(id)) ?? app;
  }

  async activate(id: string, actorId: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.lifecycleHelper.activate(
      app,
      actorId,
      (mId, aId, aType, t, d, aAction, oVal, nVal) =>
        this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal),
    );
  }

  private retirementLog = (
    mId: string,
    aId: string,
    aType: string,
    t: string,
    d: string,
    aAction: string,
    oVal?: any,
    nVal?: any,
  ) => this.logActivity(mId, aId, aType, t, d, aAction, oVal, nVal);

  private retirement(): MiniappRetirementHelper {
    if (!this.retirementHelper) throw new BadRequestException('Archive actions are not available');
    return this.retirementHelper;
  }

  private async findOrThrow(id: string) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return app;
  }

  async suspend(
    id: string,
    actor: RetirementActor,
    body: { reason?: string; requestArchive?: boolean },
  ) {
    const app = await this.findOrThrow(id);
    return this.retirement().suspend(app, actor, body, this.retirementLog);
  }

  async resume(id: string, actor: RetirementActor) {
    const app = await this.findOrThrow(id);
    return this.retirement().resume(app, actor, this.retirementLog);
  }

  async requestArchive(id: string, actor: RetirementActor, reason?: string) {
    const app = await this.findOrThrow(id);
    return this.retirement().requestArchive(app, actor, reason, this.retirementLog);
  }

  async archive(id: string, actor: RetirementActor, reason?: string) {
    const app = await this.findOrThrow(id);
    return this.retirement().archive(app, actor, reason, this.retirementLog);
  }

  async declineArchive(id: string, actor: RetirementActor, note?: string) {
    const app = await this.findOrThrow(id);
    return this.retirement().declineArchive(app, actor, note, this.retirementLog);
  }

  async restore(id: string, actor: RetirementActor) {
    const app = await this.findOrThrow(id);
    return this.retirement().restore(app, actor, this.retirementLog);
  }

  async verifyDomain(
    id: string,
    overrideUrl?: string,
    clientVerified?: boolean,
    clientAllowedDomains?: string[],
    clientPermissions?: any[],
  ) {
    const app = await this.findOne(id);
    if (!app) throw new BadRequestException('App not found');
    return this.domainAssociationHelper.verifyDomain(
      app,
      overrideUrl,
      clientVerified,
      clientAllowedDomains,
      clientPermissions,
    );
  }

  async verifyDomainStandalone(
    prodUrl: string,
    appId: string,
    verificationToken: string,
  ) {
    return this.domainAssociationHelper.verifyDomainStandalone(
      prodUrl,
      appId,
      verificationToken,
    );
  }

  generateVerificationToken(opts?: {
    orgOrUserId?: string;
    appId?: string;
    domain?: string;
  }): string {
    return this.domainAssociationHelper.generateVerificationToken(opts);
  }

  async detectPermissions(body: {
    productionUrl?: string;
    name?: string;
    appId?: string;
    gitUrl?: string;
    gitBranch?: string;
    gitPath?: string;
    androidStoragePath?: string;
    iosStoragePath?: string;
  }) {
    if (
      !body.gitUrl &&
      !body.androidStoragePath &&
      !body.iosStoragePath &&
      body.appId &&
      body.appId !== 'draft'
    ) {
      try {
        const app = await this.findOne(body.appId);
        if (app?.integrationConfig) {
          const cfg = app.integrationConfig;
          body.gitUrl = cfg.gitUrl || cfg.repoUrl;
          body.gitBranch = cfg.gitBranch || cfg.ref || 'main';
          body.gitPath = cfg.gitPath || cfg.packagePath;
          body.androidStoragePath = cfg.androidStoragePath;
          body.iosStoragePath = cfg.iosStoragePath;
        }
      } catch {
        // App might not exist yet during initial draft creation
      }
    }
    return this.permissionDetectorHelper.detect(body);
  }

  async inspectPackageArtifact(file: Express.Multer.File) {
    return this.miniappMutationHelper.inspectPackageArtifact(file);
  }

  async uploadPackageArtifact(
    file: Express.Multer.File,
    miniAppId?: string,
    version?: string,
  ) {
    return this.miniappMutationHelper.uploadPackageArtifact(
      file,
      miniAppId,
      version,
    );
  }

  /**
   * Versions store who released them as a user id; show that person's name
   * (falls back to the stored value when the id is unknown or not an id).
   */
  private async resolveReleasedByNames(versions: any[]) {
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = [
      ...new Set(
        versions
          .map((v) => v?.releasedBy)
          .filter((v): v is string => typeof v === 'string' && uuid.test(v)),
      ),
    ];
    if (!ids.length) return;
    try {
      const rows: Array<{ id: string; name?: string; email?: string }> =
        await this.miniappRepository.manager.getRepository(Identity).find({
          where: { id: In(ids) },
          select: { id: true, name: true, email: true },
        });
      const names = new Map(
        rows.map((r) => [r.id, r.name || r.email?.split('@')[0] || r.id]),
      );
      for (const v of versions) {
        if (names.has(v?.releasedBy)) v.releasedBy = names.get(v.releasedBy);
      }
    } catch (err) {
      this.logger.warn(
        `Could not resolve version authors: ${(err as Error).message}`,
      );
    }
  }

  async getVersionHistory(
    id: string,
    user?: any,
    query: PaginationQueryDto & { status?: string; type?: string } = new PaginationQueryDto(),
  ) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('MiniApp not found');
    const result = this.artifactDistributionHelper.getVersionHistory(app);

    const allVersions: any[] = result.versions || [];
    await this.resolveReleasedByNames(allVersions);
    const up = (value: unknown) => String(value || '').trim().toUpperCase();
    const statusFilter = up(query.status);
    const typeFilter = up(query.type);
    const search = String(query.search || '').trim().toLowerCase();
    let filteredVersions = allVersions;
    if (statusFilter && statusFilter !== 'ALL') {
      filteredVersions = filteredVersions.filter(
        (v) =>
          up(v.status) === statusFilter ||
          up(v.reviewStatus) === statusFilter ||
          (statusFilter === 'TESTING' && up(v.type) === 'TEST'),
      );
    }
    if (typeFilter && typeFilter !== 'ALL') {
      filteredVersions = filteredVersions.filter(
        (v) => up(v.type) === typeFilter,
      );
    }
    if (search) {
      filteredVersions = filteredVersions.filter((v) =>
        [v.version, v.changelog, v.packageName, v.gitRef, v.endpointUrl, v.urlScheme, v.sourceType]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(search)),
      );
    }
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, query.limit || 20);
    const skip = (page - 1) * limit;

    if (query.sortOrder === 'ASC') {
      filteredVersions = [...filteredVersions].reverse();
    }

    const pagedVersions = filteredVersions.slice(skip, skip + limit);
    const meta = buildPaginationMeta(filteredVersions.length, page, limit);

    return {
      ...result,
      versions: pagedVersions,
      meta,
    };
  }

  /**
   * Read-only detail for one version: version-scoped snapshot fields,
   * integration, capabilities, security report, and build summary.
   */
  async getVersionDetail(id: string, version: string) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('MiniApp not found');
    const normTarget = String(version || '').trim();
    const candidates = [
      normTarget,
      normTarget.startsWith('v') ? normTarget : `v${normTarget}`,
      normTarget.startsWith('v') ? normTarget.slice(1) : normTarget,
    ].filter(Boolean);
    const matchingVersion = (app.versions || []).find(
      (v: any) =>
        candidates.includes(String(v.version || '')) ||
        candidates.includes(String(v.version || '').replace(/^v/i, '')),
    );
    if (!matchingVersion) {
      throw new NotFoundException(`Version ${normTarget} not found`);
    }

    const pending = app.pendingRevision;
    const pendingMatches =
      pending &&
      typeof pending === 'object' &&
      candidates.includes(
        String(
          pending.version ||
            pending.integrationConfig?.packageVersion ||
            '',
        ),
      );
    const revision =
      matchingVersion.revision && typeof matchingVersion.revision === 'object'
        ? matchingVersion.revision
        : pendingMatches
          ? pending
          : null;
    const source: any = revision || {};
    const legal: any = app.legal || {};
    const pick = (...values: any[]) =>
      values.find((value) => value !== undefined && value !== null && String(value).trim() !== '');

    const reportData = await this.getVersionReport(id, normTarget);
    const integrationConfig =
      sanitizeConfigDictionary(
        (matchingVersion.integrationConfig ??
          source.integrationConfig ??
          app.integrationConfig ??
          null) as any,
      ) || null;
    const capabilities =
      matchingVersion.capabilities ||
      matchingVersion.permissions ||
      source.capabilities ||
      source.permissions ||
      app.capabilities ||
      [];
    const capabilityDetails = Array.isArray(
      (matchingVersion as any).capabilityRows,
    )
      ? (matchingVersion as any).capabilityRows
          .slice()
          .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))
          .map((c: any) => ({
            key: c.capabilityKey,
            required: Boolean(c.required),
            purpose: c.purpose ?? null,
            status: c.status,
            approvedAt: c.approvedAt ?? null,
            declaration: c.declaration ?? null,
          }))
      : [];
    const releasedByRaw =
      matchingVersion.releasedBy ||
      source.releasedBy ||
      source.releasedByName ||
      null;
    let releasedBy = releasedByRaw;
    if (releasedByRaw) {
      try {
        const identity = await this.miniappRepository.manager
          .getRepository(Identity)
          .findOne({
            where: { id: releasedByRaw },
            select: { id: true, name: true, email: true },
          });
        if (identity) releasedBy = identity.name || identity.email || releasedByRaw;
      } catch {
        // Keep the stored actor id/name.
      }
    }

    const legalSnapshot = {
      termsUrl: pick(source.termsUrl, legal.termsUrl) || null,
      termsDescription:
        pick(source.termsDescription, legal.termsDescription) || null,
      privacyPolicyUrl:
        pick(source.privacyPolicyUrl, legal.privacyPolicyUrl) || null,
      privacyPolicyDescription:
        pick(source.privacyPolicyDescription, legal.privacyPolicyDescription) ||
        null,
    };
    const appSnapshot = {
      id: app.id,
      appId: app.appId,
      slug: app.slug,
      name: pick(source.name, app.name) || null,
      logo: pick(source.logo, app.logo) || null,
      tagline: pick(source.tagline, source.shortDescription, app.tagline) || null,
      description:
        pick(source.description, source.fullDescription, app.description) ||
        null,
      supportEmail: pick(source.supportEmail, app.supportEmail) || null,
      targetAudience:
        pick(source.targetAudience, app.targetAudience) || null,
      teamName: pick(source.teamName, (app as any).teamName) || null,
      ownerName:
        pick(source.ownerName, (app as any).ownerName, app.owner?.name) || null,
      ownerEmail:
        pick(source.ownerEmail, (app as any).ownerEmail, app.owner?.email) || null,
      legal: legalSnapshot,
    };

    return {
      app: appSnapshot,
      version: {
        id: matchingVersion.id,
        version: matchingVersion.version,
        status: matchingVersion.status,
        type: versionRowType(matchingVersion.status),
        changelog: matchingVersion.changelog || source.changelog || null,
        reviewStatus: matchingVersion.revision?.revisionStatus ?? null,
        submittedAt:
          matchingVersion.submittedAt || source.submittedAt || null,
        releasedAt: matchingVersion.releasedAt || source.releasedAt || null,
        releasedBy: releasedBy || null,
        createdAt: matchingVersion.createdAt || null,
        updatedAt: matchingVersion.updatedAt || null,
        integrationMethod:
          matchingVersion.integrationMethod ||
          source.integrationMethod ||
          app.integrationMethod ||
          null,
        integrationConfig,
        homeWidget: matchingVersion.homeWidget ?? source.homeWidget ?? null,
        capabilities,
        capabilityDetails,
        snapshotSource: revision ? 'revision' : 'current-app',
      },
      security: {
        status: reportData.validationStatus || 'PENDING',
        score: reportData.validationScore ?? null,
        report: reportData.validationReport || null,
        stages: reportData.validationStages || {},
        errors: reportData.validationErrors || null,
        checks: reportData.securityChecks || [],
        scanRunId: reportData.scanRunId || null,
        completedAt: reportData.completedAt || null,
      },
      build: {
        status: reportData.buildStatus || 'IDLE',
        type: reportData.buildType || 'debug',
        error: reportData.buildError || null,
        stages: reportData.buildStages || {},
        apkUrl: reportData.apkUrl || null,
        runId: reportData.buildRunId || null,
      },
    };
  }

  /**
   * Returns authoritative security audit, SBOM, and build status for a specific version.
   */
  async getVersionReport(id: string, version: string) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('MiniApp not found');

    const normTarget = (version || '').trim();
    const vPrefixed = normTarget.startsWith('v') ? normTarget : `v${normTarget}`;
    const unPrefixed = normTarget.startsWith('v') ? normTarget.slice(1) : normTarget;
    const candidates = [normTarget, vPrefixed, unPrefixed].filter(Boolean);

    // 1. Locate matching version entity
    const matchingVersion = (app.versions || []).find((v: any) =>
      candidates.includes(v.version),
    );

    const isLive =
      candidates.includes(app.currentReleaseVersion || '') ||
      matchingVersion?.status === 'ACTIVE';
    const isTesting =
      candidates.includes(app.activeTestVersion || '') ||
      matchingVersion?.status === 'TESTING';
    const isRevision =
      Boolean(app.pendingRevision?.version &&
        candidates.includes(app.pendingRevision.version)) ||
      matchingVersion?.status === 'IN_REVIEW' ||
      matchingVersion?.status === 'SUBMITTED';

    // 2. Fetch specific scan run from mini_app_scans
    const scanScope = isRevision ? 'REVISION' : 'APP';
    let scan = this.runs
      ? await this.runs.scanForVersion(app.id, normTarget, scanScope as any)
      : null;
    if (!scan && this.runs) {
      // Fallback: if scan was recorded without explicit version tag (e.g. initial draft or preflight)
      scan = await this.runs.latestScan(app.id, scanScope as any);
    }

    // 3. Fetch specific build run from mini_app_builds
    const build = this.runs
      ? await this.runs.buildForVersion(app.id, normTarget)
      : null;

    // 4. Resolve integration config & method for this version
    const effectiveMethod =
      matchingVersion?.integrationMethod ||
      (isRevision && app.pendingRevision?.integrationMethod) ||
      app.integrationMethod;
    const effectiveConfig =
      matchingVersion?.integrationConfig ||
      (isRevision && app.pendingRevision?.integrationConfig) ||
      app.integrationConfig ||
      {};

    // 5. Resolve validation report data (prioritize scan run, then revision, then app)
    const rawReport =
      scan?.report ||
      (isRevision ? app.pendingRevision?.validationReport : null) ||
      (isLive || isTesting ? app.validationReport : null) ||
      app.validationReport ||
      null;
    const report = normalizeStoredValidationReport(rawReport);

    const rawStages =
      scan?.stages ||
      (isRevision ? app.pendingRevision?.validationStages : null) ||
      (isLive || isTesting ? app.validationStages : null) ||
      app.validationStages ||
      {};
    const stages = normalizeStoredScanStages(rawStages, report);

    const status =
      scan?.status ||
      (isRevision ? app.pendingRevision?.validationStatus : null) ||
      (isLive || isTesting ? app.validationStatus : null) ||
      app.validationStatus ||
      'PENDING';

    const errors =
      scan?.errors ||
      (isRevision ? app.pendingRevision?.validationErrors : null) ||
      app.validationErrors ||
      null;

    const checks =
      scan?.checks ||
      app.securityChecks ||
      [];

    const buildStatus = build?.buildStatus || app.buildStatus || 'IDLE';
    const buildStages = build?.buildStages || app.buildStages || {};
    const buildError = build?.buildError || app.buildError || null;
    const buildType = build?.buildType || (isLive ? 'release' : 'debug');

    const downloadApkUrl =
      buildStatus === 'COMPLETED'
        ? `/api/download-apk?type=test&version=${encodeURIComponent(normTarget)}&appName=superapp`
        : null;

    return {
      miniAppId: app.id,
      appName: app.name,
      appId: app.appId,
      version: normTarget,
      versionStatus:
        matchingVersion?.status ||
        (isLive ? 'ACTIVE' : isTesting ? 'TESTING' : isRevision ? 'IN_REVIEW' : 'DRAFT'),
      isLive,
      isTesting,
      isRevision,
      integrationMethod: effectiveMethod,
      integrationConfig: effectiveConfig,
      validationStatus: status,
      validationScore:
        report?.score ??
        (status === 'PASSED' ? 100 : status === 'FAILED' ? 45 : null),
      validationReport: report,
      validationStages: stages,
      validationErrors: errors,
      securityChecks: checks,
      buildStatus,
      buildStages,
      buildError,
      buildType,
      apkUrl: downloadApkUrl,
      scanRunId: scan?.id,
      buildRunId: build?.id,
      createdAt: scan?.createdAt || matchingVersion?.createdAt || app.createdAt,
      completedAt: scan?.completedAt || build?.completedAt,
    };
  }

  generateInviteToken(appId: string, user: any, expiresIn: string = '7d') {
    return this.artifactDistributionHelper.generateInviteToken(
      appId,
      user,
      expiresIn,
    );
  }

  verifyInviteToken(miniAppId: string, token: string): boolean {
    return this.artifactDistributionHelper.verifyInviteToken(miniAppId, token);
  }

  async streamArtifact(
    miniAppId: string,
    artifactType: 'test' | 'release',
    versionQuery?: string,
    callerHasAccess?: boolean,
    inviteToken?: string,
    res?: any,
  ) {
    const app = await this.findOne(miniAppId);
    if (!app) throw new NotFoundException('MiniApp not found');
    return this.artifactDistributionHelper.streamArtifact(
      app,
      artifactType,
      versionQuery,
      callerHasAccess,
      inviteToken,
      res,
    );
  }

  async getDiff(id: string, baseVer?: string, targetVer?: string) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('MiniApp not found');

    if (!baseVer && !targetVer) {
      if (app.pendingRevision) {
        return VersionDiffHelper.computeDiff(app, app.pendingRevision);
      }
      return VersionDiffHelper.computeDiff(app, app);
    }

    const history = Array.isArray((app as any).versionHistory)
      ? (app as any).versionHistory
      : app.versions || [];
    const historyBase = history.find((h) => h.version === baseVer);
    // A history record carries no widget. When it describes the live
    // release, take the live row's so a widget-only revision still diffs.
    const baseRecord =
      historyBase && historyBase.version === app.currentReleaseVersion
        ? { ...historyBase, homeWidget: app.homeWidget ?? null }
        : historyBase || app;
    const targetRecord =
      history.find((h) => h.version === targetVer) ||
      (app.pendingRevision
        ? { ...app, ...app.pendingRevision, version: targetVer }
        : app);

    return VersionDiffHelper.computeDiff(baseRecord, targetRecord);
  }

  async rollback(
    id: string,
    targetVersion: string,
    actorId: string,
    reason?: string,
    options: { rollbackOnly?: boolean } = {},
  ) {
    const app = await this.findOne(id);
    if (!app) throw new NotFoundException('MiniApp not found');
    return this.lifecycleHelper.rollbackToVersion(
      app,
      targetVersion,
      actorId,
      (miniAppId, actor, actionType, title, desc, auditAction, oldV, newV) =>
        this.logActivity(
          miniAppId,
          actor,
          actionType,
          title,
          desc,
          auditAction,
          oldV,
          newV,
        ),
      reason,
      options,
    );
  }

  async requestRollback(
    id: string,
    actor: RetirementActor,
    input: { targetVersionId?: string; targetVersion?: string; reason?: string },
  ) {
    const app = await this.findOrThrow(id);
    return this.retirement().requestRollback(app, actor, input, this.retirementLog);
  }

  async cancelRollbackRequest(
    id: string,
    actor: RetirementActor,
    note?: string,
  ) {
    const app = await this.findOrThrow(id);
    return this.retirement().cancelRollbackRequest(app, actor, note, this.retirementLog);
  }

  async decideRollback(
    id: string,
    actor: RetirementActor,
    decision: { decision?: string; approve?: boolean; note?: string; reason?: string },
  ) {
    const app = await this.findOrThrow(id);
    const note = decision?.note ?? decision?.reason;
    const approve =
      decision?.approve === true ||
      String(decision?.decision || '').toLowerCase() === 'approve';
    if (!approve) {
      return this.retirement().declineRollback(app, actor, note, this.retirementLog);
    }
    const request = app.rollbackRequest;
    if (!request) {
      throw new BadRequestException('There is no open rollback request for this mini app.');
    }
    return this.lifecycleHelper.rollbackToVersion(
      app,
      request.targetVersionId,
      actor.id,
      this.retirementLog,
      note || request.reason,
      {},
    );
  }

  async notifyDeveloper(
    id: string,
    body: {
      subject?: string;
      message: string;
      priority?: 'NORMAL' | 'HIGH' | 'CRITICAL';
    },
    actor?: any,
  ) {
    const miniApp = await this.findOne(id);
    if (!miniApp) throw new NotFoundException('MiniApp not found');

    const targetUserId = miniApp.ownerId || '';
    const subject = body.subject || `Admin Notice: ${miniApp.name}`;
    const priority = body.priority || 'NORMAL';

    await this.notificationsService?.createNotification(
      targetUserId,
      subject,
      body.message,
      'DEVELOPER_ALERT',
      miniApp.id,
      {
        priority,
        miniAppName: miniApp.name,
        appId: miniApp.appId,
        sentBy: actor?.name || actor?.email || 'Super Admin',
      },
    );

    return {
      success: true,
      message: `Notification successfully dispatched to developer of "${miniApp.name}".`,
    };
  }
}
