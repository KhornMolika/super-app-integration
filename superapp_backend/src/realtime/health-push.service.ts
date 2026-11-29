import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { HealthService } from '../health/health.service';
import {
  NotificationGateway,
  ROOM_HEALTH,
} from '../notifications/notification.gateway';

export const HEALTH_EVENT = 'system.health';

/**
 * Pushes the health report to the admins who have the health panel open
 * (room `health`), instead of each browser asking every few seconds. Checks
 * run only while someone is watching.
 */
@Injectable()
export class HealthPushService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(HealthPushService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  readonly everyMs = 10000;

  constructor(
    private readonly health: HealthService,
    private readonly gateway: NotificationGateway,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), this.everyMs);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One round. Public for tests. */
  async tick() {
    if (this.running || !this.gateway.hasMembers(ROOM_HEALTH)) return;
    this.running = true;
    try {
      const report = await this.health.check();
      this.gateway.emitTo([ROOM_HEALTH], HEALTH_EVENT, report);
    } catch (err: any) {
      this.logger.warn(`Health push failed: ${err?.message}`);
    } finally {
      this.running = false;
    }
  }
}
