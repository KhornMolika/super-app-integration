import { OrganizationsModule } from './organizations/organizations.module';
import { AuditModule } from './audit/audit.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from './auth/auth.module';
import { MiniappsModule } from './miniapps/miniapps.module';
import { AccessControlModule } from './access-control/access-control.module';
import { NotificationsModule } from './notifications/notifications.module';
import { CapabilitiesModule } from './capabilities/capabilities.module';
import { CapabilityProposalsModule } from './capability-proposals/capability-proposals.module';
import { SuperAppModule } from './super-app/super-app.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { StorageModule } from './storage/storage.module';
import { SettingsModule } from './settings/settings.module';
import { MobileModule } from './mobile/mobile.module';
import { SdkArtifactsModule } from './sdk-artifacts/sdk-artifacts.module';
import { SuperAppWebModule } from './superapp-web/superapp-web.module';
import { NativeSdkCodegenModule } from './native-sdk-codegen/native-sdk-codegen.module';
import { HealthModule } from './health/health.module';
import { BannersModule } from './banners/banners.module';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { RealtimeModule } from './realtime/realtime.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [`.env.${process.env.NODE_ENV || 'development'}`, '.env'],
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DB_HOST'),
        port: Number(configService.get<string>('DB_PORT')),
        username: configService.get<string>('DB_USERNAME'),
        password: configService.get<string>('DB_PASSWORD'),
        database: configService.get<string>('DB_DATABASE'),
        autoLoadEntities: true,
        // DB_SYNC=false in every .env template in this repo already assumed this was
        // wired up — it wasn't; this was hardcoded true regardless of environment.
        // Auto-sync on every boot (including production) can silently alter/drop
        // columns based on entity diffs with no review. Real schema changes now go
        // through src/migrations/ (see InitialSchema + the migrate step in start.sh).
        synchronize: configService.get<string>('DB_SYNC') === 'true',
        migrationsRun: true,
        migrations: [__dirname + '/migrations/*{.ts,.js}'],
      }),
    }),

    AuthModule,
    AccessControlModule,
    NotificationsModule,
    RealtimeModule,
    CapabilitiesModule,
    CapabilityProposalsModule,
    SuperAppModule,
    MiniappsModule,
    OrganizationsModule,
    AuditModule,
    IntegrationsModule,
    StorageModule,
    SettingsModule,
    MobileModule,
    SdkArtifactsModule,
    SuperAppWebModule,
    NativeSdkCodegenModule,
    HealthModule,
    BannersModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
