import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MiniappsService } from './miniapps.service';
import { MiniappsController } from './miniapps.controller';
import { ApkDownloadController } from './apk-download.controller';
import { MiniApp } from './entities/miniapp.entity';
import { MiniAppIssue } from './entities/miniapp-issue.entity';
import { MiniAppCollaborator } from './entities/miniapp-collaborator.entity';
import { MiniAppVersion } from './entities/miniapp-version.entity';
import { MiniAppScan } from './entities/miniapp-scan.entity';
import { MiniAppStatusEvent } from './entities/miniapp-status-event.entity';
import { MiniAppAllowedActionsService } from './status/allowed-actions.service';
import { MiniAppRunsModule } from './miniapp-runs.module';
import { MiniAppVersionsModule } from './versions/miniapp-versions.module';
import { MiniAppBuild } from './entities/miniapp-build.entity';
import { MiniAppLegal } from './entities/miniapp-legal.entity';

import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CapabilitiesModule } from '../capabilities/capabilities.module';
import { CapabilityProposalsModule } from '../capability-proposals/capability-proposals.module';
import { SuperAppModule } from '../super-app/super-app.module';
import { AuditModule } from '../audit/audit.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { StorageModule } from '../storage/storage.module';
import { NativeSdkCodegenModule } from '../native-sdk-codegen/native-sdk-codegen.module';
import { SdkArtifactsModule } from '../sdk-artifacts/sdk-artifacts.module';
import { OrganizationsModule } from '../organizations/organizations.module';

import { CapabilityDetectorHelper } from './helpers/capability-detector.helper';
import { MiniappValidationHelper } from './helpers/miniapp-validation.helper';
import { MiniappLifecycleHelper } from './helpers/miniapp-lifecycle.helper';
import { MiniappRetirementHelper } from './helpers/miniapp-retirement.helper';
import { ArtifactDistributionHelper } from './helpers/artifact-distribution.helper';
import { DomainAssociationHelper } from './helpers/domain-association.helper';
import { MiniappMutationHelper } from './helpers/miniapp-mutation.helper';
import { UrlProbeHelper } from './helpers/url-probe.helper';
import { MiniAppIdentifierPipe } from './helpers/miniapp-identifier.pipe';
import { MiniAppAccessModule } from './access/miniapp-access.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MiniApp,
      MiniAppIssue,
      MiniAppCollaborator,
      MiniAppVersion,
      MiniAppBuild,
      MiniAppScan,
      MiniAppStatusEvent,
      MiniAppLegal,
    ]),
    MiniAppRunsModule,
    MiniAppVersionsModule,
    AuthModule,
    NotificationsModule,
    CapabilitiesModule,
    CapabilityProposalsModule,
    SuperAppModule,
    forwardRef(() => AuditModule),
    IntegrationsModule,
    forwardRef(() => StorageModule),
    NativeSdkCodegenModule,
    SdkArtifactsModule,
    OrganizationsModule,
    MiniAppAccessModule,
  ],
  controllers: [MiniappsController, ApkDownloadController],
  providers: [
    MiniappsService,
    CapabilityDetectorHelper,
    MiniappValidationHelper,
    MiniappLifecycleHelper,
    MiniappRetirementHelper,
    ArtifactDistributionHelper,
    DomainAssociationHelper,
    MiniappMutationHelper,
    UrlProbeHelper,
    MiniAppIdentifierPipe,
    MiniAppAllowedActionsService,
  ],
  exports: [
    MiniappsService,
    CapabilityDetectorHelper,
    MiniappValidationHelper,
    MiniappLifecycleHelper,
    ArtifactDistributionHelper,
    DomainAssociationHelper,
    MiniappMutationHelper,
    UrlProbeHelper,
  ],
})
export class MiniappsModule {}
