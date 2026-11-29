import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Inject, Logger, Optional, forwardRef } from '@nestjs/common';
import { AuthService, BACK_OFFICE_TYP } from '../auth/auth.service';
import {
  ROOM_PLATFORM,
  ROOM_STAFF,
  readCookie,
  roomsFor,
  seesAllApps,
  socketRefusal,
  userRoom,
  type SocketClaims,
} from '../realtime/realtime-rooms';

/** Rooms for one app's detailed events (scan stages, build stages). */
export type AppRoomResolver = (miniAppRef: string) => Promise<string[]>;

/** Health snapshots go only to the screens that asked for them. */
export const ROOM_HEALTH = 'health';

/**
 * Socket.IO gateway for the Back Office. A connection must carry a valid Back
 * Office token (the httpOnly `auth_token` cookie the browser sends with the
 * handshake, or `auth.token`), and is closed when that token expires so the
 * client reconnects with the refreshed cookie. Events go to rooms (see
 * realtime-rooms.ts), never to every connection.
 */
@WebSocketGateway({
  cors: {
    // Reflects the caller's origin so the cookie can be sent; the token check
    // below is what admits a connection
    origin: true,
    credentials: true,
  },
})
export class NotificationGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(NotificationGateway.name);
  private appRooms: AppRoomResolver | null = null;
  private readonly expiryTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    @Optional()
    @Inject(forwardRef(() => AuthService))
    private readonly authService?: AuthService,
  ) {}

  /** Set by the change feed, which knows how to look up who may see an app. */
  setAppRoomResolver(resolver: AppRoomResolver) {
    this.appRooms = resolver;
  }

  handleConnection(client: Socket) {
    const claims = this.authenticate(client);
    if (!claims) {
      client.emit('live.unauthorized');
      client.disconnect(true);
      return;
    }
    client.data.claims = claims;
    void client.join(roomsFor(claims));

    // Close at token expiry; the client reconnects with the refreshed cookie
    if (typeof claims.exp === 'number') {
      const ms = claims.exp * 1000 - Date.now();
      const timer = setTimeout(
        () => client.disconnect(true),
        Math.max(ms, 1000),
      );
      timer.unref?.();
      this.expiryTimers.set(client.id, timer);
    }
  }

  handleDisconnect(client: Socket) {
    const timer = this.expiryTimers.get(client.id);
    if (timer) clearTimeout(timer);
    this.expiryTimers.delete(client.id);
  }

  /** Optional channels a screen opts into while it is open. */
  @SubscribeMessage('live.subscribe')
  handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { channel?: string },
  ) {
    const claims = client.data?.claims as SocketClaims | undefined;
    if (!claims) return { ok: false };
    if (payload?.channel === ROOM_HEALTH && seesAllApps(claims)) {
      void client.join(ROOM_HEALTH);
      return { ok: true };
    }
    return { ok: false };
  }

  @SubscribeMessage('live.unsubscribe')
  handleUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { channel?: string },
  ) {
    if (payload?.channel === ROOM_HEALTH) void client.leave(ROOM_HEALTH);
    return { ok: true };
  }

  private authenticate(client: Socket): SocketClaims | null {
    if (!this.authService) return null;
    const handshake = client.handshake;
    const fromAuth =
      typeof handshake?.auth?.token === 'string' ? handshake.auth.token : '';
    const token =
      fromAuth || readCookie(handshake?.headers?.cookie, 'auth_token');
    if (!token) return null;
    try {
      const claims = this.authService.verifyToken(token, {
        typ: BACK_OFFICE_TYP,
      }) as SocketClaims;
      const refusal = socketRefusal(claims);
      if (refusal) {
        this.logger.warn(
          `Refused live connection for user ${claims?.sub}: ${refusal}`,
        );
        return null;
      }
      return claims;
    } catch {
      return null;
    }
  }

  /** Emits to rooms; nothing when the server is not up (unit tests, boot). */
  emitTo(rooms: string[], event: string, data: unknown) {
    if (!this.server || rooms.length === 0) return;
    this.server.to(rooms).emit(event, data);
  }

  hasMembers(room: string): boolean {
    const size = this.server?.sockets?.adapter?.rooms?.get(room)?.size ?? 0;
    return size > 0;
  }

  emitNotification(notification: any) {
    const targetUserId = notification?.data?.userId || notification?.userId;
    if (targetUserId) {
      this.emitTo(
        [userRoom(targetUserId)],
        'notification.created',
        notification,
      );
    }
  }

  /** Detailed per-app events go only to whoever may see that app. */
  private emitForApp(event: string, data: any) {
    if (!this.server) return;
    const ref = data?.miniAppId || data?.appId || data?.id;
    if (!ref || !this.appRooms) {
      this.emitTo([ROOM_PLATFORM], event, data);
      return;
    }
    this.appRooms(String(ref))
      .then((rooms) => this.emitTo(rooms, event, data))
      .catch((err) => {
        this.logger.warn(
          `Could not resolve rooms for ${event}: ${err?.message}`,
        );
        this.emitTo([ROOM_PLATFORM], event, data);
      });
  }

  emitStageUpdate(data: any) {
    this.emitForApp('miniapp.stage_updated', data);
  }

  emitBuildStageUpdate(data: any) {
    this.emitForApp('miniapp.build_stage_updated', data);
  }

  emitBuildCompleted(data: any) {
    this.emitForApp('miniapp.build_completed', data);
  }

  emitSandboxBuildUpdated(data: any) {
    this.emitTo([ROOM_STAFF], 'superapp.sandbox_build_updated', data);
  }

  emitSuperAppWebUpdated(data: any) {
    this.emitTo([ROOM_STAFF], 'superapp.web_updated', data);
  }
}
