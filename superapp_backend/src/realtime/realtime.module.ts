import { Module } from '@nestjs/common';
import { HealthModule } from '../health/health.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ChangeFeedService } from './change-feed.service';
import { HealthPushService } from './health-push.service';

/** Live updates for the Back Office: database change feed and health push. */
@Module({
  imports: [NotificationsModule, HealthModule],
  providers: [ChangeFeedService, HealthPushService],
})
export class RealtimeModule {}
