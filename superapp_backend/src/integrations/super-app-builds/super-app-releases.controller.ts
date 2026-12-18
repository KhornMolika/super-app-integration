import {
  BadGatewayException,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RbacGuard } from '../../access-control/guards/rbac.guard';
import { RequirePermissions } from '../../access-control/decorators/require-permissions.decorator';
import { SuperAppService } from '../../super-app/super-app.service';
import { NexusIntegrationService } from '../nexus/nexus-integration.service';
import { AuditService } from '../../audit/audit.service';

/**
 * Super App release/build management:
 *   DELETE /api/super-app/releases/:version
 *     Deletes a test build or an unused archived official release: removes its
 *     Nexus artifacts and version registry row. Live official releases,
 *     store-submitted releases and MiniApp-referenced versions are blocked.
 */
@Controller(['super-app/releases', 'api/super-app/releases'])
@UseGuards(JwtAuthGuard, RbacGuard)
export class SuperAppReleasesController {
  private readonly logger = new Logger(SuperAppReleasesController.name);

  constructor(
    private readonly superApp: SuperAppService,
    private readonly nexus: NexusIntegrationService,
    private readonly audit: AuditService,
  ) {}

  @Delete(':version')
  @RequirePermissions('super_app:manage')
  @HttpCode(HttpStatus.OK)
  async deleteBuild(@Param('version') version: string, @Req() req: any) {
    const target = await this.superApp.getBuildDeletionTarget(version);
    const artifactResult = await this.nexus.deleteSuperAppBuildArtifacts(
      target.repoName,
      target.version,
    );
    if (artifactResult.failed.length > 0) {
      throw new BadGatewayException(
        `Could not delete all Nexus artifacts for ${target.version}: ${artifactResult.failed.join('; ')}`,
      );
    }
    await this.superApp.deleteBuildVersionRecord(target.version);
    await this.audit
      .log({
        actorId: req.user?.sub,
        action: 'SUPER_APP_BUILD_DELETED',
        resourceType: 'SuperApp',
        resourceId: target.version,
        newValue: {
          version: target.version,
          isOfficial: target.isOfficial,
          repoName: target.repoName,
          removedArtifacts: artifactResult.removedCount,
        },
      })
      .catch((e) =>
        this.logger.warn(`Audit log failed: ${e?.message || e}`),
      );
    const artifactWord =
      artifactResult.removedCount === 1 ? 'artifact' : 'artifacts';
    return {
      success: true,
      version: target.version,
      repoName: target.repoName,
      removedArtifacts: artifactResult.removedCount,
      message: `Deleted ${target.version} (${artifactResult.removedCount} ${artifactWord} removed).`,
    };
  }
}
