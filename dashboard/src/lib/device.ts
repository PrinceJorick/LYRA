import { fmtAgo } from '../components/ui';
import type { DeviceRow } from './types';

/** Pod connection as reported by the patient's phone. A "connected" report older than 10 min is not shown as live. */
export function deviceText(d: DeviceRow) {
  const stale = !d.last_seen_at || Date.now() - Date.parse(d.last_seen_at) > 10 * 60_000;
  if (stale && d.connection === 'connected') return `Last reported connected ${fmtAgo(d.last_seen_at)}`;
  return { connected: 'Connected', disconnected: 'Disconnected', reconnecting: 'Reconnecting', unknown: 'Unknown' }[d.connection];
}

export const newestDevice = <T extends DeviceRow>(ds: T[]) =>
  [...ds].sort((a, b) => (b.last_seen_at ?? '').localeCompare(a.last_seen_at ?? ''))[0] as T | undefined;
