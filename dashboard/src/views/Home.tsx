import { AlertTriangle, Bell, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Empty, ErrorNote, fmtAgo, fmtDateTime, greeting, initials, LinkBadge, Logo, Notice, Section, Skeleton, TopBar } from '../components/ui';
import { api } from '../lib/api';
import { deviceText, newestDevice } from '../lib/device';
import { usePatientChannels, type ChangeMessage } from '../lib/realtime';
import type { DeviceRow, EventRow, Patient, Profile } from '../lib/types';

type Open = Pick<EventRow, 'id' | 'patient_id' | 'occurred_at' | 'status' | 'origin' | 'outcome' | 'synced_at' | 'recorded_at'>;

/** Home: who needs attention now, then every patient this account may see. Updates live while open. */
export function Home({ profile }: { profile: Profile | null }) {
  const [patients, setPatients] = useState<Patient[] | null>(null);
  const [open, setOpen] = useState<Open[]>([]);
  const [devices, setDevices] = useState<(DeviceRow & { patient_id: string })[]>([]);
  const [last, setLast] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notifyAsk, setNotifyAsk] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'default');

  const load = useCallback(async () => {
    try {
      const [p, o, d, l] = await Promise.all([api.patients(), api.openEvents(), api.devices(), api.lastEvents()]);
      setPatients(p);
      setOpen(o.filter((e) => e.outcome !== 'cancelled'));
      setDevices(d);
      setLast(l);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const name = (pid: string) => patients?.find((p) => p.id === pid)?.display_name ?? 'Patient';
  const onChange = useCallback((pid: string, m: ChangeMessage) => {
    if (m.table === 'events' && m.op === 'insert') notifyBrowser(name(pid));
    if (['events', 'devices', 'care_team'].includes(m.table)) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patients, load]);
  const link = usePatientChannels((patients ?? []).map((p) => p.id), onChange, load);
  const first = (profile?.display_name || '').replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '').split(' ')[0];

  return (
    <div className="page">
      <TopBar leading={<span className="phone-only"><Logo height={34} /></span>}>
        {patients?.length ? <span className="wide-only" style={{ alignItems: 'center', marginRight: 8 }}><LinkBadge status={link} /></span> : null}
      </TopBar>
      <div className="stack-sm enter">
        <h1 className="t-hero">{greeting()}{first ? `, ${first}` : ''}!</h1>
        <p className="muted">
          {patients === null ? 'Loading your patients…'
            : `${patients.length} ${patients.length === 1 ? 'person' : 'people'} · ${open.length ? `${open.length} alert${open.length === 1 ? '' : 's'} need${open.length === 1 ? 's' : ''} attention` : 'no open alerts'}`}
        </p>
        {patients?.length ? <span className="phone-only" style={{ marginTop: 6 }}><LinkBadge status={link} /></span> : null}
      </div>
      <ErrorNote error={error} />

      {notifyAsk ? (
        <div className="card enter row" style={{ ['--i' as string]: 1, flexDirection: 'row', alignItems: 'center' }}>
          <Bell size={20} style={{ color: 'var(--c-primary)' }} />
          <span className="t-small" style={{ flex: 1, minWidth: 180 }}>Get a browser notification for new possible events while LYRA is open in another tab.</span>
          <button className="btn small secondary" onClick={() => void Notification.requestPermission().then(() => setNotifyAsk(false))}>Allow</button>
        </div>
      ) : null}

      {open.length ? (
        <Section title="Needs attention" i={1}>
          {open.map((e) => (
            <a key={e.id} href={`#/p/${e.patient_id}?e=${e.id}`} className="alert-card" style={{ color: 'inherit' }}>
              <div className="head">
                <AlertTriangle size={22} aria-hidden />
                <div className="stack-sm" style={{ flex: 1 }}>
                  <strong>{e.origin === 'simulated_alert' ? 'Demo alert' : 'Possible event'} · {name(e.patient_id)}</strong>
                  <span className="t-small">{fmtDateTime(e.occurred_at)} · {fmtAgo(e.occurred_at)} · not acknowledged</span>
                  {Date.parse(e.synced_at) - Date.parse(e.recorded_at) > 120_000 ? <span className="t-caption muted">Recorded offline; reached LYRA Cloud {fmtAgo(e.synced_at)}.</span> : null}
                </div>
                <ChevronRight size={20} className="muted" />
              </div>
            </a>
          ))}
        </Section>
      ) : null}

      <Section title="People you support" i={2}>
        {patients === null ? <Skeleton h={120} n={2} /> : patients.length === 0 ? (
          <Empty>No one yet. When a LYRA wearer invites your email, the invitation appears in Invites.</Empty>
        ) : (
          <div className="grid">
            {patients.map((p, i) => {
              const d = newestDevice(devices.filter((x) => x.patient_id === p.id));
              const n = open.filter((e) => e.patient_id === p.id).length;
              return (
                <a key={p.id} href={`#/p/${p.id}`} className="card enter" style={{ ['--i' as string]: i + 2 }}>
                  <div className="row" style={{ flexWrap: 'nowrap', gap: 12 }}>
                    <span className="avatar">{initials(p.display_name)}</span>
                    <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
                      <h3 className="t-h3" style={{ overflowWrap: 'anywhere' }}>{p.display_name}</h3>
                      {n ? <Badge tone="warning">{n} open alert{n === 1 ? '' : 's'}</Badge> : <Badge tone="success">No open alerts</Badge>}
                    </div>
                    <ChevronRight size={20} className="muted" />
                  </div>
                  <hr className="divider" />
                  <div className="kv"><span>Pod</span><span>{d ? deviceText(d) : 'None reported'}</span></div>
                  <div className="kv"><span>Last event</span><span>{last[p.id] ? fmtAgo(last[p.id]) : 'None'}</span></div>
                </a>
              );
            })}
          </div>
        )}
      </Section>

      <Notice>LYRA is an experimental monitoring aid. A possible event is not a confirmed seizure. In an emergency, call your local emergency number.</Notice>
    </div>
  );
}

function notifyBrowser(patient: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return;
  new Notification('LYRA: possible event', { body: `${patient}: open LYRA to review and acknowledge.`, tag: 'lyra-event', icon: '/lyra-mark.png' });
}
