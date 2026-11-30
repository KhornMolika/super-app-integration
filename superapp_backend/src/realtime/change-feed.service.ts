import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Client } from 'pg';
import { NotificationGateway } from '../notifications/notification.gateway';
import {
  AppAudience,
  AudienceLookup,
  RowChange,
  appRooms,
  changeKey,
  routeChange,
} from './change-router';

export const CHANGE_CHANNEL = 'fsa_change';
export const LIVE_EVENT = 'live.changed';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Listens to the `fsa_change` notifications the database triggers send
 * (migration 1796800000000) and pushes `live.changed` to the rooms allowed to
 * see each row. Changes are gathered for a short moment and de-duplicated, so
 * one save that touches several rows, or a burst of build stage writes, is
 * one refresh on screen.
 */
@Injectable()
export class ChangeFeedService
  implements OnApplicationBootstrap, OnModuleDestroy, AudienceLookup
{
  private readonly logger = new Logger(ChangeFeedService.name);
  private client: Client | null = null;
  private stopped = false;
  private retryMs = 1000;
  private pending = new Map<string, RowChange>();
  private flushTimer: NodeJS.Timeout | null = null;
  private readonly flushMs = 250;

  constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly gateway: NotificationGateway,
  ) {}

  onApplicationBootstrap() {
    this.gateway.setAppRoomResolver((ref) => this.roomsForApp(ref));
    if (
      process.env.NODE_ENV === 'test' ||
      this.config.get<string>('REALTIME_FEED') === 'off'
    ) {
      return;
    }
    void this.connect();
  }

  async onModuleDestroy() {
    this.stopped = true;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    await this.client?.end().catch(() => undefined);
    this.client = null;
  }

  private async connect() {
    if (this.stopped) return;
    const client = new Client({
      host: this.config.get<string>('DB_HOST'),
      port: Number(this.config.get<string>('DB_PORT') || 5432),
      user: this.config.get<string>('DB_USERNAME'),
      password: this.config.get<string>('DB_PASSWORD'),
      database: this.config.get<string>('DB_DATABASE'),
      keepAlive: true,
    });
    client.on('notification', (msg) => {
      if (msg.channel === CHANGE_CHANNEL && msg.payload) {
        this.accept(msg.payload);
      }
    });
    client.on('error', (err) => {
      this.logger.warn(`Change feed connection error: ${err.message}`);
      this.reconnect(client);
    });
    client.on('end', () => this.reconnect(client));
    try {
      await client.connect();
      await client.query(`LISTEN ${CHANGE_CHANNEL}`);
      this.client = client;
      this.retryMs = 1000;
      this.logger.log('Live change feed listening');
    } catch (err: any) {
      this.logger.warn(`Change feed could not connect: ${err?.message}`);
      this.reconnect(client);
    }
  }

  private reconnect(client: Client) {
    if (this.client && this.client !== client) return;
    this.client = null;
    client.removeAllListeners();
    void client.end().catch(() => undefined);
    if (this.stopped) return;
    const wait = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, 30000);
    setTimeout(() => void this.connect(), wait).unref?.();
  }

  /** One trigger payload. Public for tests. */
  accept(payload: string) {
    let change: RowChange;
    try {
      change = JSON.parse(payload);
    } catch {
      return;
    }
    if (!change?.t || !change?.op) return;
    this.pending.set(changeKey(change), change);
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => void this.flush(), this.flushMs);
      this.flushTimer.unref?.();
    }
  }

  /** Sends what has gathered. Public for tests. */
  async flush() {
    this.flushTimer = null;
    const changes = [...this.pending.values()];
    this.pending.clear();
    const apps = new Map<string, Promise<AppAudience | null>>();
    const lookup: AudienceLookup = {
      app: (id) => {
        if (!apps.has(id)) apps.set(id, this.app(id));
        return apps.get(id)!;
      },
      userOrgs: (id) => this.userOrgs(id),
    };
    for (const change of changes) {
      try {
        const routed = await routeChange(change, lookup);
        if (routed) this.gateway.emitTo(routed.rooms, LIVE_EVENT, routed.event);
      } catch (err: any) {
        this.logger.warn(`Could not route ${change.t} change: ${err?.message}`);
      }
    }
  }

  async app(miniAppId: string): Promise<AppAudience | null> {
    const byId = UUID.test(miniAppId);
    const rows = await this.dataSource.query(
      `SELECT id, "organizationId", "ownerId" FROM mini_apps WHERE ${
        byId ? 'id' : '"appId"'
      } = $1 LIMIT 1`,
      [miniAppId],
    );
    const app = rows?.[0];
    if (!app) return null;
    const team = await this.dataSource.query(
      `SELECT "identityId" FROM mini_app_collaborators WHERE "miniAppId" = $1`,
      [app.id],
    );
    return {
      organizationId: app.organizationId,
      ownerId: app.ownerId,
      collaboratorIds: (team || [])
        .map((r: any) => r.identityId)
        .filter(Boolean),
    };
  }

  async userOrgs(identityId: string): Promise<string[]> {
    if (!UUID.test(identityId)) return [];
    const rows = await this.dataSource.query(
      `SELECT DISTINCT "organizationId" FROM staff_profiles WHERE "identityId" = $1`,
      [identityId],
    );
    return (rows || []).map((r: any) => r.organizationId).filter(Boolean);
  }

  async roomsForApp(ref: string): Promise<string[]> {
    return appRooms(await this.app(ref));
  }
}
