/**
 * Pure parts of the live updates (lib/realtime.tsx): event shapes, topic
 * matching and where the socket server is. Kept free of React so they can be
 * unit tested.
 */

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

export interface LiveChange {
  topic: LiveTopic;
  op: 'insert' | 'update' | 'delete';
  id?: string;
  miniAppId?: string;
}

export const LIVE_EVENT = 'live.changed';

/** Topics that belong to one mini app. */
export const MINIAPP_TOPICS: LiveTopic[] = [
  'miniapp',
  'build',
  'issue',
  'legal',
  'scan',
  'activity',
  'version',
  'collaborator',
  'proposal',
];

/**
 * Where the socket server is. NEXT_PUBLIC_SOCKET_URL may carry a path such as
 * `/api` (it doubles as the API base on prod); Socket.IO would read that path
 * as a namespace, so only the origin is used and the server stays on the
 * default `/socket.io` path.
 */
export function resolveSocketOrigin(
  configured: string | undefined,
  location?: { protocol: string; hostname: string },
): string {
  let origin = 'http://localhost:3000';
  if (configured) {
    try {
      origin = new URL(configured).origin;
    } catch {
      // Keep the default
    }
  }
  if (location) {
    const { hostname, protocol } = location;
    const isProduction =
      hostname.includes('fintechcenterfsa.com') ||
      process.env.NEXT_PUBLIC_ENVIRONMENT === 'PROD';
    // Back Office opened on a LAN address in development: backend on :3000 there
    if (!isProduction && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      origin = `${protocol}//${hostname}:3000`;
    }
  }
  return origin;
}

export type LiveMatch = LiveTopic[] | ((change: LiveChange) => boolean);

export function matchesChange(match: LiveMatch, change: LiveChange): boolean {
  if (!change || typeof change !== 'object' || !change.topic) return false;
  return Array.isArray(match) ? match.includes(change.topic) : match(change);
}

/** Matches changes to one mini app (by row id or its public appId). */
export function forMiniApp(
  ids: Array<string | null | undefined>,
  topics: LiveTopic[] = MINIAPP_TOPICS,
): (change: LiveChange) => boolean {
  const wanted = ids.filter((v): v is string => Boolean(v));
  return (change) =>
    topics.includes(change.topic) &&
    Boolean(change.miniAppId) &&
    wanted.includes(change.miniAppId as string);
}
