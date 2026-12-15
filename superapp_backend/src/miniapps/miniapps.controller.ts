import {
  Controller,
  HttpException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  ParseUUIDPipe,
  UseGuards,
  Req,
  Res,
  UseInterceptors,
  UploadedFile,
  Optional,
} from '@nestjs/common';
import { MiniAppRunsService } from './miniapp-runs.service';
import { MiniAppVersionsService } from './versions/miniapp-versions.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { MiniappsService } from './miniapps.service';
import { CreateMiniAppDto } from './dto/create-miniapp.dto';
import { UpdateMiniAppDto } from './dto/update-miniapp.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RbacGuard } from '../access-control/guards/rbac.guard';
import { stripNativeSdkServerKeys } from './helpers/native-sdk-config.helper';
import { UrlProbeHelper } from './helpers/url-probe.helper';
import {
  maskMiniAppCredentials,
  secureFlutterIntegrationConfig,
} from './helpers/flutter-credential.helper';

import { RequirePermissions } from '../access-control/decorators/require-permissions.decorator';
import { RetirementActor } from './helpers/miniapp-retirement.helper';

import {
  VerifyDomainStandaloneDto,
  DetectPermissionsDto,
  RescanDto,
  AddCollaboratorDto,
  TransferOwnershipDto,
  StructuredReviewDecisionDto,
  SubmitReviewDto,
  ReasonDto,
} from './dto/miniapp-actions.dto';
import { CollaboratorRole } from './entities/miniapp-collaborator.entity';
import { MiniAppAccessService } from './access/miniapp-access.service';
import {
  MiniAppAccess,
  capabilityTypes,
  isSuperAdmin,
  subjectId,
} from './access/miniapp-access.policy';
import { CapabilityGateService } from '../capabilities/capability-gate.service';
import { QueryMiniAppsDto } from './dto/query-miniapps.dto';
import { QueryIssuesDto } from './dto/query-issues.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { AppStatus, appVersionStage, revisionRowOf } from './status/app-status';
import { computeAllowedActions } from './status/allowed-actions';
import { effectivePermissions } from '../access-control/guards/rbac.guard';

function retirementActor(req: any): RetirementActor {
  const user = req?.user ?? {};
  return {
    id: user.sub || user.id,
    name: user.name || user.email,
    roles: Array.isArray(user.roles) ? user.roles : [],
  };
}

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller(['mini-apps', 'miniapps', 'api/mini-apps', 'api/miniapps'])
export class MiniappsController {
  constructor(
    private readonly miniappService: MiniappsService,
    private readonly urlProbeHelper: UrlProbeHelper,
    private readonly access: MiniAppAccessService,
    @Optional() private readonly capabilityGate?: CapabilityGateService,
    @Optional() private readonly runs?: MiniAppRunsService,
    @Optional() private readonly versionRows?: MiniAppVersionsService,
  ) {}

  /** Loads the app and throws 404/403 unless the caller holds `level` on it. */
  private require(id: string, req: any, level: MiniAppAccess) {
    return this.access.assert(id, req?.user, level);
  }

  /** True when the caller holds VIEW; false lets an invite token decide. */
  private async canView(id: string, req: any): Promise<boolean> {
    try {
      await this.require(id, req, MiniAppAccess.VIEW);
      return true;
    } catch (err) {
      if (
        err instanceof NotFoundException ||
        err instanceof ForbiddenException
      ) {
        return false;
      }
      throw err;
    }
  }

  @Get('issues/all')
  @RequirePermissions('miniapp:read')
  getAllIssues(@Query() query: QueryIssuesDto, @Req() req: any) {
    return this.miniappService.findAllIssues(query, req?.user);
  }

  /**
   * Status fields a client must never set: only the lifecycle actions
   * (submit, approve, activate, suspend...) change them. The draft body is not
   * DTO-validated, so they are removed here for every create and update.
   */
  private static readonly CLIENT_STATUS_FIELDS = [
    'lifecycleStatus',
    'availabilityStatus',
    'status',
    'appStatus',
    'versionStage',
    'suspension',
    'archiveRequest',
    'currentReleaseVersion',
    'activeTestVersion',
  ];

  private withoutStatusFields(body: any): any {
    if (!body || typeof body !== 'object') return body;
    const copy = { ...body };
    for (const k of MiniappsController.CLIENT_STATUS_FIELDS) delete copy[k];
    return copy;
  }

  private extractIntegrationConfig(dto: any): any {
    const dataToSave: any = { ...dto };
    if (dto.integrationMethod === 'WEBVIEW') {
      dataToSave.integrationConfig = dto.integrationConfigWebView;
      if (dto.isDomainVerified !== undefined) {
        dataToSave.isDomainVerified = dto.isDomainVerified;
      } else if (dto.integrationConfigWebView?.isDomainVerified !== undefined) {
        dataToSave.isDomainVerified =
          dto.integrationConfigWebView.isDomainVerified;
      }
      if (dto.domainVerifiedAt !== undefined) {
        dataToSave.domainVerifiedAt = dto.domainVerifiedAt;
      } else if (dto.integrationConfigWebView?.domainVerifiedAt !== undefined) {
        dataToSave.domainVerifiedAt =
          dto.integrationConfigWebView.domainVerifiedAt;
      }
      const token =
        dto.verificationToken ||
        dto.integrationConfigWebView?.verificationToken;
      if (token) {
        dataToSave.verificationToken = token;
        if (dataToSave.integrationConfig) {
          dataToSave.integrationConfig.verificationToken = token;
        }
      }
    } else if (dto.integrationMethod === 'FLUTTER_PACKAGE') {
      dataToSave.integrationConfig = secureFlutterIntegrationConfig(
        dto.integrationConfigFlutter,
      );
    } else if (dto.integrationMethod === 'DEEP_LINK') {
      dataToSave.integrationConfig = dto.integrationConfigDeepLink;
    } else if (dto.integrationMethod === 'NATIVE_SDK') {
      dataToSave.integrationConfig = stripNativeSdkServerKeys(
        dto.integrationConfigNativeSdk,
      );
    }

    // Clean up DTO specific fields
    delete dataToSave.integrationConfigWebView;
    delete dataToSave.integrationConfigFlutter;
    delete dataToSave.integrationConfigDeepLink;
    delete dataToSave.integrationConfigNativeSdk;

    return dataToSave;
  }

  /**
   * Register / Save draft with an App ID that already exists. Re-saving your own
   * unfinished app is allowed (the wizard retries this way); anyone else gets a
   * 409 instead of silently overwriting and taking over their app.
   */
  private async updateExistingByAppId(
    existing: any,
    dataToSave: any,
    req: any,
  ) {
    const userId = req.user?.sub || req.user?.id;
    const editable =
      String(existing.appStatus || '').toUpperCase() === AppStatus.DRAFT &&
      appVersionStage(existing) === 'DRAFT';
    if (!editable || existing.ownerId !== userId) {
      throw new ConflictException('An app with this App ID already exists.');
    }
    await this.require(existing.id, req, MiniAppAccess.EDIT);
    return this.miniappService.update(existing.id, dataToSave, userId, {
      lockOwnership: !isSuperAdmin(req.user),
    });
  }

  @Post('draft')
  @RequirePermissions('miniapp:create')
  async createDraft(@Body() createData: any, @Req() req: any) {
    // The draft body is intentionally not DTO-validated (partial forms are allowed),
    // but appId and name are NOT NULL columns: reject early with a 400, not a DB 500.
    const missing = ['appId', 'name'].filter(
      (k) => typeof createData?.[k] !== 'string' || !createData[k].trim(),
    );
    if (missing.length) {
      throw new BadRequestException(
        `${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} required to save a draft.`,
      );
    }
    const dataToSave = this.extractIntegrationConfig(
      this.withoutStatusFields(createData),
    );
    dataToSave.lifecycleStatus = 'DRAFT';
    dataToSave.ownerId = req.user.sub || req.user.id;
    dataToSave.ownerEmail = dataToSave.ownerEmail || req.user.email;
    dataToSave.ownerName = dataToSave.ownerName || req.user.name;

    // Automatic Agency Inheritance
    const userOrgId = req.user?.organizationId;
    const isDeveloper = req.user?.roles?.includes('MA_DEVELOPER');
    const userIsSuper = isSuperAdmin(req.user);

    if (userIsSuper) {
      // Super admins can register for any organization.
      // If organizationId or organization name is not provided, fall back to user's org.
      if (!dataToSave.organizationId && !dataToSave.organization && userOrgId) {
        dataToSave.organizationId = userOrgId;
        if (req.user?.organization)
          dataToSave.organization = req.user.organization;
        if (req.user?.organizationCode)
          dataToSave.organizationCode = req.user.organizationCode;
      }
    } else if (userOrgId) {
      if (
        isDeveloper &&
        dataToSave.organizationId &&
        dataToSave.organizationId !== userOrgId
      ) {
        throw new ForbiddenException(
          'Access Denied: You cannot create a MiniApp under another organization',
        );
      }
      dataToSave.organizationId = userOrgId;
      if (req.user?.organization)
        dataToSave.organization = req.user.organization;
      if (req.user?.organizationCode)
        dataToSave.organizationCode = req.user.organizationCode;
    }

    const existing = await this.miniappService.findByAppId(dataToSave.appId);
    if (existing) {
      const updated = await this.updateExistingByAppId(
        existing,
        dataToSave,
        req,
      );
      return maskMiniAppCredentials(updated);
    }

    const created = await this.miniappService.create(dataToSave, req.user.sub);
    return maskMiniAppCredentials(created);
  }

  @Post()
  @RequirePermissions('miniapp:create')
  async create(@Body() createData: CreateMiniAppDto, @Req() req: any) {
    const dataToSave = this.extractIntegrationConfig(
      this.withoutStatusFields(createData),
    );
    // Registered and submitted at once: the security scan starts now and
    // a passed scan moves it to IN_REVIEW (as the submit button does)
    dataToSave.lifecycleStatus = 'SUBMITTED';
    dataToSave.ownerId = req.user.sub || req.user.id;
    dataToSave.ownerEmail = dataToSave.ownerEmail || req.user.email;
    dataToSave.ownerName = dataToSave.ownerName || req.user.name;

    // Automatic Agency Inheritance
    const userOrgId = req.user?.organizationId;
    const isDeveloper = req.user?.roles?.includes('MA_DEVELOPER');
    const userIsSuper = isSuperAdmin(req.user);

    if (userIsSuper) {
      // Super admins can register for any organization.
      // If organizationId or organization name is not provided, fall back to user's org.
      if (!dataToSave.organizationId && !dataToSave.organization && userOrgId) {
        dataToSave.organizationId = userOrgId;
        if (req.user?.organization)
          dataToSave.organization = req.user.organization;
        if (req.user?.organizationCode)
          dataToSave.organizationCode = req.user.organizationCode;
      }
    } else if (userOrgId) {
      if (
        isDeveloper &&
        dataToSave.organizationId &&
        dataToSave.organizationId !== userOrgId
      ) {
        throw new ForbiddenException(
          'Access Denied: You cannot create a MiniApp under another organization',
        );
      }
      dataToSave.organizationId = userOrgId;
      if (req.user?.organization)
        dataToSave.organization = req.user.organization;
      if (req.user?.organizationCode)
        dataToSave.organizationCode = req.user.organizationCode;
    }

    const existing = await this.miniappService.findByAppId(dataToSave.appId);
    if (existing) {
      const updated = await this.updateExistingByAppId(
        existing,
        dataToSave,
        req,
      );
      return maskMiniAppCredentials(updated);
    }

    const created = await this.miniappService.create(dataToSave, req.user.sub);
    return maskMiniAppCredentials(created);
  }

  @Get()
  @RequirePermissions('miniapp:read')
  async findAll(@Query() query: QueryMiniAppsDto, @Req() req?: any) {
    const user = req?.user;
    const roles = user?.roles || [];
    try {
      return await this.miniappService.findAll(query, roles, user);
    } catch (error: any) {
      console.error('FIND ALL ERROR:', error);
      throw new HttpException(
        { message: error?.message || 'Error', stack: error?.stack },
        500,
      );
    }
  }

  @Get('check-url')
  @RequirePermissions('miniapp:read')
  async checkUrl(@Query('url') url: string) {
    return this.urlProbeHelper.checkUrl(url);
  }

  @Get('check-exists')
  @RequirePermissions('miniapp:read')
  checkExists(
    @Query('appId') appId?: string,
    @Query('name') name?: string,
    @Query('excludeId') excludeId?: string,
    @Query('slug') slug?: string,
  ) {
    return this.miniappService.checkExists(appId, name, excludeId, slug);
  }

  @Get('generate-token')
  @RequirePermissions('miniapp:create')
  generateToken(
    @Query('appId') appId?: string,
    @Query('domain') domain?: string,
    @Req() req?: any,
  ) {
    const orgOrUserId =
      req?.user?.organizationId || req?.user?.id || undefined;
    return {
      token: this.miniappService.generateVerificationToken({
        orgOrUserId,
        appId,
        domain,
      }),
    };
  }

  @Post('verify-domain')
  @RequirePermissions('miniapp:create')
  verifyDomainStandalone(
    @Body()
    body: VerifyDomainStandaloneDto,
  ) {
    return this.miniappService.verifyDomainStandalone(
      body.productionUrl,
      body.appId,
      body.verificationToken,
    );
  }

  @Post('inspect-artifact')
  @RequirePermissions('miniapp:create')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 500 * 1024 * 1024 },
    }),
  )
  async inspectArtifact(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException(
        'Package archive file (.zip / .tar.gz) is required.',
      );
    }
    return this.miniappService.inspectPackageArtifact(file);
  }

  @Post('upload-artifact')
  @RequirePermissions('miniapp:create')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 500 * 1024 * 1024 },
    }),
  )
  async uploadArtifact(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
    @Body('miniAppId') miniAppId?: string,
    @Body('version') version?: string,
    @Body('isRegistration') isRegistration?: string,
  ) {
    // An upload for an existing app needs EDIT on it. Registration uploads the
    // archive before the app exists: if an app with that appId already exists,
    // fail clearly with 409 Conflict instead of falling through to 404 Not Found.
    if (
      miniAppId &&
      miniAppId !== 'draft' &&
      (await this.access.exists(miniAppId))
    ) {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          miniAppId,
        );
      if (isRegistration === 'true' || !isUuid) {
        throw new ConflictException(
          `A MiniApp with App ID "${miniAppId}" already exists. Please choose a different App ID.`,
        );
      }
      await this.require(miniAppId, req, MiniAppAccess.EDIT);
    }
    if (!file) {
      throw new BadRequestException(
        'Package archive file (.zip / .tar.gz) is required.',
      );
    }
    return this.miniappService.uploadPackageArtifact(file, miniAppId, version);
  }

  @Post('detect-permissions')
  @RequirePermissions('miniapp:create')
  detectPermissions(
    @Body()
    body: DetectPermissionsDto,
  ) {
    return this.miniappService.detectPermissions(body);
  }

  @Post(':id/verify-domain')
  @RequirePermissions('miniapp:update')
  async verifyDomain(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Body()
    body?: {
      productionUrl?: string;
      clientVerified?: boolean;
      allowedDomains?: string[];
      permissions?: any[];
    },
  ) {
    await this.require(id, req, MiniAppAccess.EDIT);
    return this.miniappService.verifyDomain(
      id,
      body?.productionUrl,
      body?.clientVerified,
      body?.allowedDomains,
      body?.permissions,
    );
  }

  @Get(':id/registration')
  @RequirePermissions('miniapp:read')
  async getRegistrationState(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req?: any,
  ) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.miniappService.getRegistrationState(id);
  }

  @Post(':id/validate')
  @RequirePermissions('miniapp:update')
  async validateRegistration(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req?: any,
  ) {
    await this.require(id, req, MiniAppAccess.MAINTAIN);
    return this.miniappService.validateRegistration(id);
  }

  @Post(':id/submit')
  @RequirePermissions('miniapp:update')
  async submitForReview(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Body() body?: SubmitReviewDto | any,
  ) {
    const actualReq = req?.user ? req : ((body as any)?.user ? body : req);
    const actualBody: SubmitReviewDto | undefined = req?.user
      ? body
      : ((body as any)?.user ? req : body);
    // Owner, EDITOR collaborator, organization admin or Super Admin; DRAFT only
    await this.require(id, actualReq, MiniAppAccess.EDIT);
    return this.miniappService.submitForReview(id, actualReq?.user?.sub, actualBody);
  }

  @Post(':id/rescan')
  @RequirePermissions('miniapp:update')
  async rescan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RescanDto,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.EDIT);
    return this.miniappService.rescan(
      id,
      req.user?.sub,
      body?.securityChecks,
      body?.failedOnly,
    );
  }

  /** Publishes (or confirms) the scanned Flutter package in Nexus pub-hosted. */
  @Post(':id/publish-package')
  @RequirePermissions('miniapp:approve')
  async publishPackage(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.publishPackageToNexus(id);
  }

  @Post(':id/cancel-validation')
  @RequirePermissions('miniapp:update')
  async cancelValidation(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.EDIT);
    return this.miniappService.cancelValidation(id, req.user?.sub);
  }

  @Post(':id/approve')
  @RequirePermissions('miniapp:approve')
  async approve(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.approve(id, req.user.sub);
  }

  @Post(':id/codegen')
  @RequirePermissions('miniapp:approve')
  async rerunCodegen(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.rerunNativeSdkCodegen(id, req.user.sub);
  }

  @Post(':id/request-changes')
  @RequirePermissions('miniapp:approve')
  async requestChanges(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StructuredReviewDecisionDto | ReasonDto | any,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    const payload = body?.notes || body?.reason || body?.category ? body : (body?.reason || body || '');
    return this.miniappService.requestChanges(id, payload, req.user.sub);
  }

  @Post(':id/start-testing')
  @RequirePermissions('miniapp:approve')
  async startTesting(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.startTesting(id, req.user.sub);
  }

  /** TESTING -> READY_TO_PUBLISH: the test build works; the app can then be activated/published. */
  @Post(':id/pass-testing')
  @RequirePermissions('miniapp:update')
  async passTesting(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.EDIT);
    return this.miniappService.passTesting(id, req.user.sub);
  }

  /** Takes a version back to DRAFT (from review, changes requested, testing or ready to publish). */
  @Post(':id/revert-to-draft')
  @RequirePermissions('miniapp:update')
  async revertToDraft(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.EDIT);
    return this.miniappService.revertToDraft(id, req.user?.sub);
  }

  // Production switch: SUPER_ADMIN only (miniapp:publish / miniapp:rollback).
  @Post(':id/activate')
  @RequirePermissions('miniapp:publish')
  async activate(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.activate(id, req.user.sub);
  }

  @Post(':id/publish-revision')
  @RequirePermissions('miniapp:publish')
  async publishRevision(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.publishRevision(id, req.user.sub);
  }

  /** Deletes the pending revision (DRAFT only). */
  @Post(':id/revision/delete')
  @RequirePermissions('miniapp:update')
  async deleteRevision(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.MAINTAIN);
    return this.miniappService.deleteRevision(id, req.user.sub, reason);
  }

  /** Legacy name for POST :id/revision/delete; remove once the Backoffice moves. */
  @Post(':id/discard-revision')
  @RequirePermissions('miniapp:update')
  async discardRevision(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.MAINTAIN);
    return this.miniappService.deleteRevision(id, req.user.sub, reason);
  }

  // Suspend / resume: ADMIN and SUPER_ADMIN (miniapp:suspend). Archive, decline
  // and restore: SUPER_ADMIN only (checked in MiniappRetirementHelper).
  @Post(':id/suspend')
  @RequirePermissions('miniapp:suspend')
  async suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason?: string; requestArchive?: boolean },
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.suspend(id, retirementActor(req), body ?? {});
  }

  @Post(':id/resume')
  @RequirePermissions('miniapp:suspend')
  async resume(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.resume(id, retirementActor(req));
  }

  @Post(':id/request-archive')
  @RequirePermissions('miniapp:suspend')
  async requestArchive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.requestArchive(id, retirementActor(req), reason);
  }

  @Post(':id/archive')
  @RequirePermissions('miniapp:suspend')
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.archive(id, retirementActor(req), reason);
  }

  @Post(':id/decline-archive')
  @RequirePermissions('miniapp:suspend')
  async declineArchive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.declineArchive(id, retirementActor(req), reason);
  }

  @Post(':id/restore')
  @RequirePermissions('miniapp:suspend')
  async restore(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.restore(id, retirementActor(req));
  }

  @Get(':id/activities')
  @RequirePermissions('miniapp:read')
  async getActivities(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.miniappService.getActivities(id);
  }

  /**
   * The only source of what the UI may show for this app. Gates read
   * `appStatus` and the version stage, never the legacy status shims.
   *
   * Accepts the row UUID or the public appId.
   */
  @Get(':id/allowed-actions')
  @RequirePermissions('miniapp:read')
  async getAllowedActions(@Param('id') id: string, @Req() req: any) {
    const { app, level } = await this.require(id, req, MiniAppAccess.VIEW);
    const loaded = (await this.miniappService.findOne(app.id)) ?? app;
    return this.allowedActionsFor(loaded, level, req.user);
  }

  private async allowedActionsFor(
    app: any,
    level: MiniAppAccess,
    user: any,
  ) {
    const versions: any[] = Array.isArray(app?.versions) ? app.versions : [];
    const working = revisionRowOf(versions);
    const active = versions.find((v) => v?.status === 'ACTIVE') ?? null;
    const appStatus = app?.appStatus ?? AppStatus.DRAFT;
    const stage =
      working?.status ??
      app?.versionStage ??
      (appStatus === AppStatus.DRAFT ? 'DRAFT' : null);

    // The version being worked on (a live app's revision, or an unreleased
    // app's working row) is judged by its own scan. Fail closed when it is
    // not PASSED or the scan carries no passedAt.
    const pending = app?.pendingRevision;
    const scanPassed = Boolean(
      this.runs && working?.id
        ? await this.runs.passedScanAtForVersion(app.id, working.id)
        : pending && typeof pending === 'object'
          ? pending.validationStatus === 'PASSED'
          : app?.validationStatus === 'PASSED',
    );

    const everLive =
      Boolean(app?.liveVersionId) ||
      versions.some((v) => v?.status === 'ACTIVE');

    // Resume needs a scan of the ACTIVE version that passed *after* the
    // suspension (suspendedAt is the SUSPENDED event's timestamp).
    let scanPassedAfterSuspension = false;
    const suspendedAt = app?.suspension?.suspendedAt;
    if (appStatus === AppStatus.SUSPENDED && active?.id && suspendedAt && this.runs) {
      const passedAt = await this.runs.passedScanAtForVersion(app.id, active.id);
      scanPassedAfterSuspension = Boolean(
        passedAt &&
          new Date(passedAt).getTime() > new Date(suspendedAt).getTime(),
      );
    }

    // PREVIOUS + PASSED scan, filtered server-side. The client never re-filters.
    const rollbackTargets: Array<{
      versionId: string;
      version: string;
      passedAt: string;
    }> = [];
    if (this.runs) {
      for (const v of versions) {
        if (String(v?.status || '').toUpperCase() !== 'PREVIOUS' || !v?.id) continue;
        const passedAt = await this.runs.passedScanAtForVersion(app.id, v.id);
        if (passedAt) {
          rollbackTargets.push({
            versionId: v.id,
            version: v.version,
            passedAt: passedAt.toISOString(),
          });
        }
      }
    }

    const hasRunningJob =
      ['QUEUED', 'RUNNING'].includes(
        String(app?.validationStatus ?? '').toUpperCase(),
      ) ||
      ['QUEUED', 'BUILDING', 'RUNNING'].includes(
        String(app?.buildStatus ?? '').toUpperCase(),
      );

    return computeAllowedActions({
      appStatus,
      stage,
      integrationMethod: app?.integrationMethod,
      everLive,
      hasActiveVersion: Boolean(active),
      hasWorkingRow: Boolean(working),
      hasVersionPastDraft: versions.some((v) => v?.status !== 'DRAFT'),
      archiveRequested: Boolean(app?.archiveRequest),
      rollbackRequested: Boolean(app?.rollbackRequest),
      scanPassed,
      scanPassedAfterSuspension,
      shippedReleaseVersion: active?.shippedReleaseVersion ?? null,
      buildStatus: app?.buildStatus,
      assemblyInFlight: false,
      hasRunningJob,
      rollbackTargets,
      accessLevel: level,
      permissions: effectivePermissions(user),
      isSuperAdmin: isSuperAdmin(user),
    });
  }

  @Get(':id/collaborators')
  @RequirePermissions('miniapp:read')
  async getCollaborators(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.miniappService.getCollaborators(id);
  }

  @Post(':id/collaborators')
  @RequirePermissions('miniapp:update')
  async addCollaborator(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AddCollaboratorDto,
    @Req() req: any,
  ) {
    // The same-organization rule and the owner check live in the service
    await this.require(id, req, MiniAppAccess.MAINTAIN);
    return this.miniappService.addCollaborator(
      id,
      body.userId,
      body.role || CollaboratorRole.DEVELOPER,
    );
  }

  @Delete(':id/collaborators/:userId')
  @RequirePermissions('miniapp:update')
  async removeCollaborator(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: any,
  ) {
    // Anyone may leave an app they collaborate on; removing others needs MAINTAIN
    const leaving = userId === subjectId(req?.user);
    await this.require(
      id,
      req,
      leaving ? MiniAppAccess.VIEW : MiniAppAccess.MAINTAIN,
    );
    await this.miniappService.removeCollaborator(id, userId);
    return { success: true };
  }

  /**
   * Hands the app to another active developer or admin of its organization.
   * Owner, organization admin or Super Admin (OWN access). The organization
   * never changes here.
   */
  @Post(':id/transfer-ownership')
  @RequirePermissions('miniapp:update')
  async transferOwnership(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TransferOwnershipDto,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.OWN);
    const updated = await this.miniappService.transferOwnership(
      id,
      body.newOwnerId,
      {
        id: subjectId(req?.user) || undefined,
        name: req?.user?.name || req?.user?.email,
      },
      body.keepPreviousOwner !== false,
    );
    return maskMiniAppCredentials(updated);
  }

  @Post(':id/preview-token')
  @RequirePermissions('miniapp:read')
  async getPreviewTokenPost(@Param('id') id: string, @Req() req: any) {
    try {
      await this.require(id, req, MiniAppAccess.VIEW);
    } catch {
      // In preview mode for draft or unregistered apps, allow authenticated users with miniapp:read
    }
    return this.miniappService.generatePreviewToken(id, req?.user);
  }

  @Get(':id/preview-token')
  @RequirePermissions('miniapp:read')
  async getPreviewTokenGet(@Param('id') id: string, @Req() req: any) {
    try {
      await this.require(id, req, MiniAppAccess.VIEW);
    } catch {
      // In preview mode for draft or unregistered apps, allow authenticated users with miniapp:read
    }
    return this.miniappService.generatePreviewToken(id, req?.user);
  }

  @Get(':id')
  @RequirePermissions('miniapp:read')
  async findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req?: any) {
    const { level } = await this.require(id, req, MiniAppAccess.VIEW);
    const app = await this.miniappService.findOne(id);
    if (!app) throw new NotFoundException('MiniApp not found');

    // myAccess lets the Backoffice hide actions the caller cannot take
    const masked = {
      ...maskMiniAppCredentials(app),
      myAccess: MiniAppAccess[level],
    };
    // ADR-004 Section 5: which capabilities are disabled and whether it can launch
    return this.capabilityGate
      ? {
          ...masked,
          capabilityAvailability: await this.capabilityGate.evaluate(
            app.capabilities,
          ),
        }
      : masked;
  }

  // Listing info only (Edit info page): applied directly, no new version.
  // Anything else is refused, see miniapp-field-registry.
  @Patch(':id/info')
  @RequirePermissions('miniapp:update')
  async updateInfo(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Record<string, any>,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.EDIT);
    const updated = await this.miniappService.updateInfo(
      id,
      body || {},
      req.user?.sub || req.user?.id,
    );
    return maskMiniAppCredentials(updated);
  }

  @Patch(':id')
  @RequirePermissions('miniapp:update')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateData: UpdateMiniAppDto,
    @Req() req: any,
  ) {
    const user = req?.user;
    const { app, level } = await this.require(id, req, MiniAppAccess.EDIT);

    // Changing the requested permissions needs MAINTAIN. DEVELOPER collaborators
    // may re-send the current list, as the edit form does on every save.
    const requested = updateData.permissions ?? updateData.capabilities;
    if (requested !== undefined) {
      const next = capabilityTypes(requested).join(',');
      const revision = (app as any).pendingRevision;
      const unchanged = [
        app.capabilities,
        revision?.capabilities,
        revision?.permissions,
      ].some(
        (list) =>
          list !== undefined && capabilityTypes(list).join(',') === next,
      );
      if (!unchanged) this.access.check(level, MiniAppAccess.MAINTAIN);
    }

    const dataToSave = this.extractIntegrationConfig(
      this.withoutStatusFields(updateData),
    );
    const updated = await this.miniappService.update(
      id,
      dataToSave,
      user?.sub || user?.id,
      // Only a Super Admin may move an app to another organization or owner
      { lockOwnership: !isSuperAdmin(user) },
    );
    return maskMiniAppCredentials(updated);
  }

  // Owners may delete their own DRAFT/REJECTED apps; the helper checks owner or admin.
  @Delete(':id')
  @RequirePermissions('miniapp:update')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('confirm') confirm: string | undefined,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.OWN);
    return this.miniappService.remove(id, req.user?.sub, req.user, confirm);
  }

  @Get(':id/versions')
  @RequirePermissions('miniapp:read')
  async getVersions(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Query() query: PaginationQueryDto,
  ) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.miniappService.getVersionHistory(id, req.user, query);
  }

  /** Each version (newest first) with the capabilities it asks for and their review. */
  @Get(':id/version-capabilities')
  @RequirePermissions('miniapp:read')
  async getVersionCapabilities(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.versionRows ? this.versionRows.listWithCapabilities(id) : [];
  }

  /** Security scan history, newest first (one row per scan run). */
  @Get(':id/scans')
  @RequirePermissions('miniapp:read')
  async getScans(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Query() query: PaginationQueryDto & { version?: string; scope?: any },
  ) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.runs!.listScans(id, query);
  }

  /** Test and release build history, newest first (one row per build run). */
  @Get(':id/builds')
  @RequirePermissions('miniapp:read')
  async getBuilds(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Query() query: PaginationQueryDto & { version?: string },
  ) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.runs!.listBuilds(id, query);
  }

  /** Authoritative security report, SBOM, and build status for a specific version. */
  @Get(':id/versions/:version/report')
  @RequirePermissions('miniapp:read')
  async getVersionReport(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version') version: string,
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.miniappService.getVersionReport(id, version);
  }

  @Get(':id/diff')
  @RequirePermissions('miniapp:read')
  async getDiff(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: any,
    @Query('baseVersion') baseVersion?: string,
    @Query('targetVersion') targetVersion?: string,
  ) {
    await this.require(id, req, MiniAppAccess.VIEW);
    return this.miniappService.getDiff(id, baseVersion, targetVersion);
  }

  // Changes the version phones get: Super Admin only (miniapp:rollback)
  @Post(':id/rollback')
  @RequirePermissions('miniapp:rollback')
  async rollback(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: {
      targetVersion?: string;
      targetVersionId?: string;
      reason?: string;
      rollbackOnly?: boolean;
    },
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.rollback(
      id,
      body?.targetVersionId || body?.targetVersion || '',
      req.user?.sub,
      body?.reason,
      { rollbackOnly: body?.rollbackOnly === true },
    );
  }

  /** ORG_ADMIN / maintainer asks for a PREVIOUS version to be served again. */
  @Post(':id/rollback-request')
  @RequirePermissions('miniapp:update')
  async requestRollback(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: { targetVersionId?: string; targetVersion?: string; reason?: string },
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.MAINTAIN);
    return this.miniappService.requestRollback(id, retirementActor(req), body ?? {});
  }

  @Post(':id/rollback-request/cancel')
  @RequirePermissions('miniapp:update')
  async cancelRollbackRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { note?: string; reason?: string },
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.MAINTAIN);
    return this.miniappService.cancelRollbackRequest(
      id,
      retirementActor(req),
      body?.note ?? body?.reason,
    );
  }

  /** Super Admin decides an open rollback request (approve applies rollback-and-resume). */
  @Post(':id/decide-rollback')
  @RequirePermissions('miniapp:rollback')
  async decideRollback(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: { decision?: string; approve?: boolean; note?: string; reason?: string },
    @Req() req: any,
  ) {
    await this.require(id, req, MiniAppAccess.ADMIN);
    return this.miniappService.decideRollback(id, retirementActor(req), body ?? {});
  }

  @Post(':id/notify-developer')
  @RequirePermissions('miniapp:approve')
  async notifyDeveloper(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: {
      subject?: string;
      message: string;
      priority?: 'NORMAL' | 'HIGH' | 'CRITICAL';
    },
    @Req() req: any,
  ) {
    if (!body?.message || body.message.trim().length === 0) {
      throw new BadRequestException('Notification message is required.');
    }
    return this.miniappService.notifyDeveloper(id, body, req.user);
  }

  @Post(':id/invite-token')
  @RequirePermissions('miniapp:read')
  async createInviteToken(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('expiresIn') expiresIn: string,
    @Req() req: any,
  ) {
    // An invite link hands download access to people outside the app's team
    await this.require(id, req, MiniAppAccess.MAINTAIN);
    return this.miniappService.generateInviteToken(
      id,
      req.user,
      expiresIn || '7d',
    );
  }

  @Get(':id/artifacts/test-apk')
  async downloadTestApk(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('version') version: string,
    @Query('token') inviteToken: string,
    @Req() req: any,
    @Res() res: any,
  ) {
    return this.miniappService.streamArtifact(
      id,
      'test',
      version,
      await this.canView(id, req),
      inviteToken,
      res,
    );
  }

  @Get(':id/artifacts/release-apk')
  async downloadReleaseApk(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('version') version: string,
    @Query('token') inviteToken: string,
    @Req() req: any,
    @Res() res: any,
  ) {
    return this.miniappService.streamArtifact(
      id,
      'release',
      version,
      await this.canView(id, req),
      inviteToken,
      res,
    );
  }

  @Get(':id/artifacts/download')
  async downloadArtifact(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('type') type: 'test' | 'release',
    @Query('version') version: string,
    @Query('token') inviteToken: string,
    @Req() req: any,
    @Res() res: any,
  ) {
    return this.miniappService.streamArtifact(
      id,
      type === 'release' ? 'release' : 'test',
      version,
      await this.canView(id, req),
      inviteToken,
      res,
    );
  }
}
