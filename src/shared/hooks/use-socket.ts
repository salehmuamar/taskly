'use client';

import { useEffect, useCallback, useRef, useState } from 'react';
import { getSocket } from '@/shared/lib/socket';
import { useSession } from 'next-auth/react';
import { invalidateCache } from '@/shared/lib/api-client';

type Handler = (data: unknown) => void;

interface UseSocketOptions {
  projectId?: string;
  projectIds?: string[];
  onAnyEvent?: () => void;
  onTaskCreated?: Handler;
  onTaskUpdated?: Handler;
  onTaskDeleted?: Handler;
  onTaskReordered?: Handler;
  onCommentAdded?: Handler;
  onMemberChanged?: Handler;
  onAttachmentCreated?: Handler;
  onNotification?: Handler;
  /** Refresh the UI when a live event arrives (default: true). */
  refreshOnEvent?: boolean;
}

const EVENT_KEYS: Record<string, keyof UseSocketOptions> = {
  'task:created': 'onTaskCreated',
  'task:updated': 'onTaskUpdated',
  'task:deleted': 'onTaskDeleted',
  'task:reordered': 'onTaskReordered',
  'comment:added': 'onCommentAdded',
  'member:changed': 'onMemberChanged',
  'attachment:created': 'onAttachmentCreated',
  notification: 'onNotification',
};

export const LIVE_REFRESH_EVENT = 'taskly:live-refresh';

function notifyRefresh() {
  invalidateCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIVE_REFRESH_EVENT));
  }
}

export function useSocket(options: UseSocketOptions = {}) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const projectId = options.projectId;
  const projectIds = options.projectIds;
  const rooms = projectIds?.length ? projectIds : projectId ? [projectId] : [];
  const roomKey = rooms.join(',');
  const refreshOnEvent = options.refreshOnEvent !== false;
  const [isConnected, setIsConnected] = useState(false);
  const optionsRef = useRef(options);
  useEffect(() => { optionsRef.current = options; });

  useEffect(() => {
    if (!userId) return;
    const s = getSocket(userId);

    const onConnect = () => setIsConnected(true);
    const onDisconnect = () => setIsConnected(false);
    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);

    const handlers: Record<string, (...args: unknown[]) => void> = {};
    for (const [event, key] of Object.entries(EVENT_KEYS)) {
      const cb = optionsRef.current[key];
      if (typeof cb !== 'function') continue;
      const handler = (...args: unknown[]) => {
        (cb as Handler)(args[0]);
        optionsRef.current.onAnyEvent?.();
        if (refreshOnEvent) notifyRefresh();
      };
      handlers[event] = handler;
      s.on(event, handler);
    }

    rooms.forEach((room) => s.emit('join:project', room, () => {}));
    if (!s.connected) s.connect();

    return () => {
      rooms.forEach((room) => s.emit('leave:project', room));
      for (const [event, handler] of Object.entries(handlers)) s.off(event, handler);
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
      setIsConnected(false);
      // Never call disconnectSocket() here: other components share the singleton.
    };
  }, [userId, roomKey, refreshOnEvent]);

  const emit = useCallback((event: string, data?: unknown) => {
    const s = getSocket(userId);
    if (s.connected) s.emit(event, data);
  }, [userId]);

  return { isConnected, emit };
}

/** Re-run a client-side fetch whenever another client changes data. */
export function useLiveRefresh(refetch: () => void, enabled = true) {
  const refRef = useRef(refetch);
  useEffect(() => { refRef.current = refetch; });
  useEffect(() => {
    if (!enabled) return;
    const run = () => refRef.current();
    window.addEventListener(LIVE_REFRESH_EVENT, run);
    return () => window.removeEventListener(LIVE_REFRESH_EVENT, run);
  }, [enabled]);
}
