import { useLiveEvent, useRealtime } from '@/lib/realtime';

/**
 * Calls `onNotification` for each `notification.created` the server sends
 * this user. Uses the shared live connection (see lib/realtime.tsx); the
 * server decides whose notifications reach the tab, so `userId` is only kept
 * for callers that still pass it.
 */
export function useNotificationSocket(
  onNotification: (notification: any) => void,
  _userId?: string | null,
) {
  const { connected } = useRealtime();
  useLiveEvent('notification.created', onNotification);
  return { isConnected: connected };
}
