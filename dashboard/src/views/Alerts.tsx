import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { patternLabel } from '../../../src/services/events';
import { Empty, ErrorNote, fmtDate, fmtTime, LinkBadge, Segmented, Skeleton, StatusBadge, TopBar } from '../components/ui';
import { api } from '../lib/api';
import { usePatientChannels } from '../lib/realtime';
import type { EventRow, Patient } from '../lib/types';

type Filter = 'open' | 'acknowledged' | 'resolved' | 'all';

/** Every possible event across the people this account supports, newest first. */
export function Alerts() {
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [filter, setFilter] = useState<Filter>('open');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([api.allEvents(), api.patients()]);
      setEvents(e);
      setPatients(p);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const link = usePatientChannels(patients.map((p) => p.id), () => void load(), () => void load());
  const shown = (events ?? []).filter((e) =>
    filter === 'all' ? true : filter === 'open' ? e.status === 'recorded' && e.outcome !== 'cancelled' : e.status === filter);
  const name = (pid: string) => patients.find((p) => p.id === pid)?.display_name ?? 'Patient';

  return (
    <div className="page">
      <TopBar title="Alerts">{patients.length ? <LinkBadge status={link} /> : null}</TopBar>
      <Segmented label="Filter alerts" value={filter} onChange={setFilter} options={[
        { value: 'open', label: 'Open' }, { value: 'acknowledged', label: 'Acknowledged' }, { value: 'resolved', label: 'Resolved' }, { value: 'all', label: 'All' },
      ]} />
      <ErrorNote error={error} />
      {events === null ? <Skeleton h={64} n={4} /> : shown.length === 0 ? (
        <Empty>{filter === 'open' ? 'Nothing needs attention right now.' : 'No alerts here.'}</Empty>
      ) : (
        <div className="card flush enter" role="list">
          {shown.map((e) => (
            <a key={e.id} role="listitem" className="list-item ev-item" href={`#/p/${e.patient_id}?e=${e.id}`}>
              <span className="when"><b>{fmtDate(e.occurred_at)}</b>{fmtTime(e.occurred_at)}</span>
              <span className="grow">
                <strong className="t-small">{name(e.patient_id)}</strong>
                <span className="t-caption muted">{e.origin === 'simulated_alert' ? 'Demo alert' : 'Possible event'}{e.pattern ? ` · ${patternLabel[e.pattern]}` : ''} · {e.local_ref}</span>
              </span>
              <span className="lb"><StatusBadge e={e} /></span>
              <ChevronRight size={18} className="muted" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
