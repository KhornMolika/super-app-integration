import {
  includesSuperAdmin,
  isPlatformOwnerOrg,
} from '../access-control/helpers/platform-admin.helper';
import {
  END_USER_AUDIENCE,
  END_USER_TYP,
  hasBackofficeAccess,
  platformRoles,
} from '../auth/auth.service';
import {
  isOrgAdmin,
  roleNames,
} from '../miniapps/access/miniapp-access.policy';

/**
 * Socket rooms. Every live event goes to rooms, never to everyone, so a
 * Back Office user only hears about what the REST API would show them.
 *
 * - `user:<id>`        the signed-in user (from the verified token, never the client)
 * - `platform`         SUPER_ADMIN, PLATFORM_ADMIN, APP_REVIEWER: every app
 * - `org:<id>:admin`   ORG_ADMIN of that organization: every app in it
 * - `org:<id>`         every member of that organization
 * - `staff`            every signed-in Back Office user (platform-wide data:
 *                      releases, capabilities, banners, settings)
 */
export const ROOM_PLATFORM = 'platform';
export const ROOM_STAFF = 'staff';
export const userRoom = (id: string) => `user:${id}`;
export const orgRoom = (id: string) => `org:${id}`;
export const orgAdminRoom = (id: string) => `org:${id}:admin`;

export interface SocketClaims {
  sub?: string;
  roles?: unknown;
  organizationId?: string | null;
  organizationCode?: string | null;
  typ?: string;
  aud?: unknown;
  pwc?: boolean;
  exp?: number;
}

/**
 * Why a verified token may not open a live connection, or null when it may.
 * The same rules as JwtAuthGuard: Back Office tokens only, Back Office roles,
 * SUPER_ADMIN only inside the platform owner organization, and not while the
 * user still has to replace a password someone else chose.
 */
export function socketRefusal(
  claims: SocketClaims | null | undefined,
): string | null {
  if (!claims?.sub) return 'no subject';
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.typ === END_USER_TYP || aud.includes(END_USER_AUDIENCE)) {
    return 'mobile user token';
  }
  if (!hasBackofficeAccess(platformRoles({ roles: claims.roles }))) {
    return 'no Back Office role';
  }
  if (
    includesSuperAdmin(claims.roles) &&
    !isPlatformOwnerOrg(claims.organizationCode)
  ) {
    return 'SUPER_ADMIN outside the platform owner organization';
  }
  if (claims.pwc) return 'password change required';
  return null;
}

/** True for roles that see every app (the same set scopeMiniAppQuery lets through). */
export function seesAllApps(claims: SocketClaims): boolean {
  const names = roleNames(claims);
  return (
    names.includes('SUPER_ADMIN') ||
    names.includes('PLATFORM_ADMIN') ||
    names.includes('APP_REVIEWER') ||
    names.includes('REVIEWER')
  );
}

/** The rooms a connection with these (already checked) claims joins. */
export function roomsFor(claims: SocketClaims): string[] {
  const rooms = [ROOM_STAFF];
  if (claims.sub) rooms.push(userRoom(claims.sub));
  if (seesAllApps(claims)) rooms.push(ROOM_PLATFORM);
  const org = claims.organizationId || null;
  if (org) {
    rooms.push(orgRoom(org));
    if (isOrgAdmin(claims)) rooms.push(orgAdminRoom(org));
  }
  return rooms;
}

/** Reads one cookie from a raw Cookie header. */
export function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      const value = part.slice(i + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return undefined;
}
