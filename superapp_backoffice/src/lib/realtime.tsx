'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@/lib/auth';
import {
  LIVE_EVENT,
  matchesChange,
  resolveSocketOrigin,
  type LiveChange,
  type LiveMatch,
} from './realtime-match';

export * from './realtime-match';

/**
 * Live updates. One Socket.IO connection per tab, opened once signed in. The
 * backend admits it with the httpOnly `auth_token` cookie and only sends what
 * the signed-in user may see. Screens react in two ways:
 *
 * - `useLiveRefresh(topics, refetch)`: refetch when a matching `live.changed`
 *   arrives (and after a reconnect, to catch up on anything missed). This is
 *   what replaces polling.
 * - `useLiveEvent(name, handler)`: detailed pushes such as scan or build stage
 *   updates, applied directly.
 */

interface RealtimeState {
  socket: Socket | null;
  connected: boolean;
  /** Goes up on every reconnect after the first connect: time to catch up. */
  resyncs: number;
}

const RealtimeContext = createContext<RealtimeState>({
  socket: null,
  connected: false,
  resyncs: 0,
});

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const userId = isAuthenticated ? (user?.id ?? null) : null;
  const [state, setState] = useState<RealtimeState>({
    socket: null,
    connected: false,
    resyncs: 0,
  });

  useEffect(() => {
    if (!userId) return;
    const origin = resolveSocketOrigin(
      process.env.NEXT_PUBLIC_SOCKET_URL || process.env.NEXT_PUBLIC_API_URL,
      typeof window !== 'undefined' ? window.location : undefined,
    );
    const socket = io(origin, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15000,
    });
    let connectedOnce = false;
    let refused = false;
    let retry: ReturnType<typeof setTimeout> | null = null;

    // Sent just before the server closes a connection without a valid session
    socket.on('live.unauthorized', () => {
      refused = true;
    });
    socket.on('connect', () => {
      refused = false;
      setState((s) => ({
        socket,
        connected: true,
        resyncs: connectedOnce ? s.resyncs + 1 : s.resyncs,
      }));
      connectedOnce = true;
    });
    socket.on('disconnect', (reason) => {
      setState((s) => ({ ...s, connected: false }));
      // The server closes the connection when the token expires; come back
      // with the refreshed cookie (later when it refused the session)
      if (reason === 'io server disconnect') {
        retry = setTimeout(() => socket.connect(), refused ? 30000 : 1500);
      }
    });
    setState({ socket, connected: false, resyncs: 0 });

    return () => {
      if (retry) clearTimeout(retry);
      socket.removeAllListeners();
      socket.disconnect();
      setState({ socket: null, connected: false, resyncs: 0 });
    };
  }, [userId]);

  return (
    <RealtimeContext.Provider value={state}>{children}</RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeState {
  return useContext(RealtimeContext);
}

/** Calls `handler` for every socket event `name` while mounted. */
export function useLiveEvent<T = any>(
  name: string,
  handler: (data: T) => void,
  enabled = true,
) {
  const { socket } = useRealtime();
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!socket || !enabled) return;
    const listener = (data: T) => handlerRef.current(data);
    socket.on(name, listener);
    return () => {
      socket.off(name, listener);
    };
  }, [socket, name, enabled]);
}

/**
 * Refetches when matching data changes, and after a reconnect. Bursts are
 * gathered (`debounceMs`) so one save that touches several rows is one
 * refetch. `refetch` should refresh quietly, without a loading screen.
 */
export function useLiveRefresh(
  match: LiveMatch,
  refetch: () => unknown,
  options: { debounceMs?: number; enabled?: boolean } = {},
) {
  const { debounceMs = 400, enabled = true } = options;
  const { socket, resyncs } = useRealtime();
  const refetchRef = useRef(refetch);
  const matchRef = useRef(match);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    refetchRef.current = refetch;
    matchRef.current = match;
  }, [refetch, match]);

  useEffect(() => {
    if (!socket || !enabled) return;
    const listener = (change: LiveChange) => {
      if (!matchesChange(matchRef.current, change)) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void refetchRef.current();
      }, debounceMs);
    };
    socket.on(LIVE_EVENT, listener);
    return () => {
      socket.off(LIVE_EVENT, listener);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [socket, enabled, debounceMs]);

  // Catch up on whatever happened while disconnected
  useEffect(() => {
    if (resyncs > 0 && enabled) void refetchRef.current();
  }, [resyncs, enabled]);
}

/** Joins an opt-in server channel (such as `health`) while mounted. */
export function useLiveChannel(channel: string, enabled = true) {
  const { socket, connected } = useRealtime();
  useEffect(() => {
    if (!socket || !connected || !enabled) return;
    socket.emit('live.subscribe', { channel });
    return () => {
      socket.emit('live.unsubscribe', { channel });
    };
  }, [socket, connected, channel, enabled]);
}
