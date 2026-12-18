import {
  ROOM_PLATFORM,
  ROOM_STAFF,
  orgAdminRoom,
  orgRoom,
  userRoom,
} from './realtime-rooms';

/** One row change as sent by the fsa_notify_change() trigger. */
export interface RowChange {
  t: string;
  op: 'insert' | 'update' | 'delete';
  id?: string;
  miniAppId?: string;
  organizationId?: string;
  ownerId?: string;
  identityId?: string;
  actorId?: string;
  requestedById?: string;
  roleId?: string;
}

/** What the Back Office receives: which kind of data changed, never its contents. */
export interface LiveChange {
  topic: LiveTopic;
  op: RowChange['op'];
  id?: string;
  miniAppId?: string;
}

export type LiveTopic =
  | 'miniapp'
  | 'build'
  | 'issue'
  | 'legal'
  | 'scan'
  | 'activity'
  | 'version'
  | 'collaborator'
  | 'proposal'
  | 'capability'
  | 'notification'
  | 'organization'
  | 'user'
  | 'role'
  | 'token'
  | 'audit'
  | 'release'
  | 'banner'
  | 'setting'
  | 'consumer';

/** Who may see one app: what the access policy reads. */
export interface AppAudience {
  organizationId?: string | null;
  ownerId?: string | null;
  collaboratorIds: string[];
}

export interface AudienceLookup {
  app(miniAppId: string): Promise<AppAudience | null>;
  /** Organizations the user is staff in. */
  userOrgs(identityId: string): Promise<string[]>;
}

type Scope = 'app' | 'user' | 'org' | 'staff' | 'platform' | 'owner';

const TABLES: Record<string, { topic: LiveTopic; scope: Scope }> = {
  mini_apps: { topic: 'miniapp', scope: 'app' },
  mini_app_builds: { topic: 'build', scope: 'app' },
  mini_app_issues: { topic: 'issue', scope: 'app' },
  mini_app_legal: { topic: 'legal', scope: 'app' },
  mini_app_scans: { topic: 'scan', scope: 'app' },
  mini_app_status_events: { topic: 'activity', scope: 'app' },
  mini_app_versions: { topic: 'version', scope: 'app' },
  mini_app_version_capabilities: { topic: 'version', scope: 'app' },
  mini_app_collaborators: { topic: 'collaborator', scope: 'app' },
  capability_proposals: { topic: 'proposal', scope: 'app' },
  capability_definitions: { topic: 'capability', scope: 'staff' },
  notifications: { topic: 'notification', scope: 'owner' },
  organizations: { topic: 'organization', scope: 'org' },
  identities: { topic: 'user', scope: 'user' },
  staff_profiles: { topic: 'user', scope: 'user' },
  roles: { topic: 'role', scope: 'staff' },
  permissions: { topic: 'role', scope: 'staff' },
  role_permissions: { topic: 'role', scope: 'staff' },
  developer_tokens: { topic: 'token', scope: 'owner' },
  audit_logs: { topic: 'audit', scope: 'user' },
  superapp_capabilities: { topic: 'release', scope: 'staff' },
  superapp_store_releases: { topic: 'release', scope: 'staff' },
  superapp_banners: { topic: 'banner', scope: 'staff' },
  system_settings: { topic: 'setting', scope: 'staff' },
  consumer_profiles: { topic: 'consumer', scope: 'platform' },
};

export function topicFor(table: string): LiveTopic | null {
  return TABLES[table]?.topic ?? null;
}

/** Rooms allowed to see one app's changes, following the mini app access policy. */
export function appRooms(audience: AppAudience | null): string[] {
  const rooms = [ROOM_PLATFORM];
  if (!audience) return rooms;
  if (audience.organizationId)
    rooms.push(orgAdminRoom(audience.organizationId));
  if (audience.ownerId) rooms.push(userRoom(audience.ownerId));
  for (const id of audience.collaboratorIds) rooms.push(userRoom(id));
  return rooms;
}

/**
 * The event and the rooms for one row change, or null for tables that are not
 * shown live. A deleted mini_apps row is gone, so its org and owner come from
 * the change itself.
 */
export async function routeChange(
  change: RowChange,
  lookup: AudienceLookup,
): Promise<{ event: LiveChange; rooms: string[] } | null> {
  const entry = TABLES[change.t];
  if (!entry) return null;

  const miniAppId =
    change.t === 'mini_apps' ? change.id : change.miniAppId || undefined;
  const event: LiveChange = {
    topic: entry.topic,
    op: change.op,
    ...(change.id ? { id: change.id } : {}),
    ...(miniAppId ? { miniAppId } : {}),
  };

  let rooms: string[];
  switch (entry.scope) {
    case 'app': {
      if (!miniAppId) {
        // A proposal not tied to an app
        rooms = [ROOM_PLATFORM];
        if (change.requestedById) rooms.push(userRoom(change.requestedById));
        break;
      }
      let audience = await lookup.app(miniAppId);
      if (!audience && change.t === 'mini_apps') {
        audience = {
          organizationId: change.organizationId,
          ownerId: change.ownerId,
          collaboratorIds: [],
        };
      }
      rooms = appRooms(audience);
      // Someone just added to or removed from the team
      if (change.t === 'mini_app_collaborators' && change.identityId) {
        rooms.push(userRoom(change.identityId));
      }
      if (change.t === 'capability_proposals' && change.requestedById) {
        rooms.push(userRoom(change.requestedById));
      }
      break;
    }
    case 'org': {
      rooms = [ROOM_PLATFORM];
      if (change.id) rooms.push(orgRoom(change.id));
      break;
    }
    case 'user': {
      const who =
        change.t === 'audit_logs'
          ? change.actorId
          : change.identityId ||
            (change.t === 'identities' ? change.id : undefined);
      rooms = [ROOM_PLATFORM];
      if (change.t !== 'audit_logs' && who) rooms.push(userRoom(who));
      const orgs = new Set<string>();
      if (change.organizationId) orgs.add(change.organizationId);
      if (who) for (const o of await lookup.userOrgs(who)) orgs.add(o);
      for (const o of orgs) rooms.push(orgAdminRoom(o));
      break;
    }
    case 'owner': {
      if (change.identityId) {
        rooms = [userRoom(change.identityId)];
        if (change.t === 'developer_tokens') rooms.push(ROOM_PLATFORM);
      } else {
        // Notifications without a recipient are announcements to all staff
        rooms = change.t === 'notifications' ? [ROOM_STAFF] : [ROOM_PLATFORM];
      }
      break;
    }
    case 'staff':
      rooms = [ROOM_STAFF];
      break;
    default:
      rooms = [ROOM_PLATFORM];
  }
  return { event, rooms: [...new Set(rooms)] };
}

/** Same change twice in one flush only needs one event. */
export function changeKey(change: RowChange): string {
  return `${change.t}|${change.id ?? ''}|${change.miniAppId ?? ''}|${change.op}`;
}
