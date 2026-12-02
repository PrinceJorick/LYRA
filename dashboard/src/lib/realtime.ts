import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

export type LinkStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface ChangeMessage {
  table: string;
  op: 'insert' | 'update' | 'delete';
  id: string | null;
  event_id: string | null;
  status: string | null;
}

/**
 * Subscribes to the private Realtime topics of the given patients (`patient:<id>`). Realtime authorization (RLS on
 * realtime.messages) only lets accounts with access join. Messages carry ids, not health data: the caller refetches.
 * On every (re)subscribe `onResync` runs, because messages sent while disconnected are not replayed.
 */
export function usePatientChannels(patientIds: string[], onChange: (patientId: string, m: ChangeMessage) => void, onResync: () => void): LinkStatus {
  const [status, setStatus] = useState<LinkStatus>('connecting');
  const handlers = useRef({ onChange, onResync });
  useEffect(() => {
    handlers.current = { onChange, onResync };
  });
  const key = [...patientIds].sort().join(',');

  useEffect(() => {
    const db = supabase;
    if (!db || !key) return;
    let alive = true;
    const states = new Map<string, string>();
    const update = () => {
      if (!alive) return;
      const v = [...states.values()];
      setStatus(!navigator.onLine ? 'offline' : v.every((s) => s === 'SUBSCRIBED') ? 'live' : v.some((s) => s === 'SUBSCRIBED') || v.every((s) => s === 'connecting') ? 'connecting' : 'reconnecting');
    };
    const channels: ReturnType<typeof db.channel>[] = [];
    // Private channels: the JWT must be set before joining, or Realtime rejects the join.
    void db.realtime.setAuth().then(() => {
      if (!alive) return;
      for (const pid of key.split(',')) {
        states.set(pid, 'connecting');
        channels.push(db.channel(`patient:${pid}`, { config: { private: true } })
          .on('broadcast', { event: '*' }, ({ payload }) => handlers.current.onChange(pid, payload as ChangeMessage))
          .subscribe((s) => {
            const was = states.get(pid);
            states.set(pid, s);
            if (s === 'SUBSCRIBED' && was !== 'SUBSCRIBED') handlers.current.onResync();
            update();
          }));
      }
    });
    const net = () => update();
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    return () => {
      alive = false;
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
      channels.forEach((c) => void db.removeChannel(c));
    };
  }, [key]);
  return status;
}
