import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EVENT_LABEL, outcomeLabel, patternLabel } from '../../../src/services/events';
import { formatDuration, observationRows, reporterLabel } from '../../../src/services/observation';
import type { Observation } from '../../../src/types';
import {
  Badge, Empty, ErrorNote, fmtAgo, fmtDate, fmtDateTime, fmtTime, initials, Kv, LinkBadge, Notice, Section, Segmented, Skeleton,
  StatusBadge, TopBar, useToast,
} from '../components/ui';
import { api } from '../lib/api';
import { deviceText, newestDevice } from '../lib/device';
import { usePatientChannels } from '../lib/realtime';
import { simulatedSummary } from '../lib/summary';
import type { ActivityRow, CareRow, CheckInRow, DeviceRow, EventRow, NoteRow, ObservationRow, Patient, SummaryRow } from '../lib/types';

interface Data {
  patient: Patient;
  events: EventRow[];
  observations: ObservationRow[];
  notes: NoteRow[];
  activity: ActivityRow[];
  devices: DeviceRow[];
  checkIns: CheckInRow[];
  team: CareRow[];
  summaries: SummaryRow[];
  names: Map<string, string>;
}

type Tab = 'overview' | 'timeline' | 'calendar' | 'checkins' | 'observations' | 'trends' | 'notes' | 'device' | 'history' | 'summary' | 'access';
const TABS: { value: Tab; label: string }[] = [
  { value: 'overview', label: 'Overview' }, { value: 'timeline', label: 'Timeline' }, { value: 'calendar', label: 'Calendar' },
  { value: 'checkins', label: 'Check-ins' }, { value: 'observations', label: 'Observations' }, { value: 'trends', label: 'Trends' },
  { value: 'notes', label: 'Notes' }, { value: 'device', label: 'Pod' }, { value: 'history', label: 'Alert history' },
  { value: 'summary', label: 'Summary' }, { value: 'access', label: 'Care team' },
];

const ACTIVITY_TEXT: Record<string, string> = {
  acknowledged: 'Acknowledged',
  resolved: 'Resolved',
  sim_sms_sent: 'Offline SMS sent from the wearer’s phone',
  sim_sms_delivered: 'Offline SMS delivered (carrier report)',
  sim_sms_failed: 'Offline SMS failed',
  sms_composer_opened: 'Wearer opened the SMS app to text a contact',
  local_notification_shown: 'Phone showed “caregivers not notified”',
};
const SLEEP = { lt5: 'Under 5 h', '5to7': '5–7 h', gt7: 'Over 7 h' } as Record<string, string>;
const MEDS = { taken: 'Taken', delayed: 'Delayed', missed: 'Missed' } as Record<string, string>;
const STRESS = { low: 'Low', moderate: 'Moderate', high: 'High' } as Record<string, string>;
const NR = <span className="muted">Not recorded</span>;
const isDemo = (e: EventRow) => e.origin === 'simulated_alert';

export function PatientView({ patientId, me }: { patientId: string; me: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const initialEvent = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('e');
  const [tab, setTab] = useState<Tab>(initialEvent ? 'timeline' : 'overview');
  const [selected, setSelected] = useState<string | null>(initialEvent);

  const load = useCallback(async () => {
    try {
      const patient = (await api.patients()).find((p) => p.id === patientId);
      if (!patient) throw new Error('You do not have access to this person, or the access was removed.');
      const [events, observations, notes, activity, devices, checkIns, team, summaries] = await Promise.all([
        api.events(patientId), api.observations(patientId), api.notes(patientId), api.activity(patientId),
        api.devices(patientId), api.checkIns(patientId), api.careTeam(patientId), api.summaries(patientId),
      ]);
      const ids = new Set<string>([patient.owner_id]);
      events.forEach((e) => [e.acknowledged_by, e.resolved_by].forEach((x) => x && ids.add(x)));
      notes.forEach((n) => n.author_id && ids.add(n.author_id));
      activity.forEach((a) => a.actor_id && ids.add(a.actor_id));
      observations.forEach((o) => o.author_id && ids.add(o.author_id));
      summaries.forEach((s) => s.created_by && ids.add(s.created_by));
      const people = await api.profiles([...ids]);
      setD({ patient, events, observations, notes, activity, devices, checkIns, team, summaries, names: new Map(people.map((p) => [p.id, p.display_name || p.email])) });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [patientId]);
  useEffect(() => {
    void load();
  }, [load]);
  // Each change message only says what changed; the data is refetched through RLS.
  const link = usePatientChannels([patientId], () => void load(), () => void load());

  if (!d)
    return (
      <div className="page">
        <TopBar back="#/" title="Loading…" />
        {error ? <><ErrorNote error={error} /><a href="#/">Back to Home</a></> : <Skeleton h={110} n={3} />}
      </div>
    );

  const owner = d.patient.owner_id === me;
  const mine = d.team.find((r) => r.grantee_id === me && r.status === 'active');
  const canAck = owner || mine?.role === 'caregiver';
  const canNote = owner || !!mine?.can_add_notes;
  const open = d.events.filter((e) => e.status === 'recorded' && e.outcome !== 'cancelled');
  const device = newestDevice(d.devices);
  const who = (id: string | null) => (id ? d.names.get(id) ?? 'Care team member' : 'Deleted account');
  const ctx = { d, canAck, canNote, me, owner, mine, who, reload: load };

  return (
    <div className="page">
      <TopBar back="#/" title={d.patient.display_name} sub={<LinkBadge status={link} />} />
      <div className="row enter" style={{ gap: 12, flexWrap: 'nowrap', marginTop: -8, justifyContent: 'center' }}>
        <span className="avatar">{initials(d.patient.display_name)}</span>
        <div className="row">
          <Badge tone={device?.connection === 'connected' ? 'success' : 'neutral'}>Pod: {device ? deviceText(device) : 'none reported'}</Badge>
          {open.length ? <Badge tone="warning">{open.length} open</Badge> : <Badge tone="success">No open alerts</Badge>}
        </div>
      </div>
      <ErrorNote error={error} />

      {open.map((e) => <OpenAlert key={e.id} e={e} canAck={canAck} onDone={load} onOpen={() => { setTab('timeline'); setSelected(e.id); }} />)}

      <Segmented label="Patient record" value={tab} onChange={setTab} options={TABS.filter((t) => t.value !== 'access' || owner || mine)} />

      <div key={tab} className="enter">
        {tab === 'overview' ? <Overview {...ctx} go={(t, id) => { setTab(t); if (id) setSelected(id); }} /> : null}
        {tab === 'timeline' ? <Timeline {...ctx} selected={selected} setSelected={setSelected} /> : null}
        {tab === 'calendar' ? <Calendar d={d} /> : null}
        {tab === 'checkins' ? <CheckIns d={d} /> : null}
        {tab === 'observations' ? <Observations {...ctx} /> : null}
        {tab === 'trends' ? <Trends d={d} /> : null}
        {tab === 'notes' ? <Notes {...ctx} /> : null}
        {tab === 'device' ? <Device d={d} /> : null}
        {tab === 'history' ? <History {...ctx} /> : null}
        {tab === 'summary' ? <Summary {...ctx} /> : null}
        {tab === 'access' ? <Access {...ctx} /> : null}
      </div>
    </div>
  );
}

type Ctx = {
  d: Data; canAck: boolean; canNote: boolean; me: string; owner: boolean; mine?: CareRow;
  who: (id: string | null) => string; reload: () => void;
};

function OpenAlert({ e, canAck, onDone, onOpen }: { e: EventRow; canAck: boolean; onDone: () => void; onOpen: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const late = Date.parse(e.synced_at) - Date.parse(e.recorded_at) > 120_000;
  const ack = async () => {
    setBusy(true);
    try {
      await api.setStatus(e.id, 'acknowledged', note);
      toast('Acknowledged');
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <div className="alert-card" role="alert">
      <div className="head">
        <AlertTriangle size={24} aria-hidden />
        <div className="stack-sm" style={{ flex: 1 }}>
          <strong>{isDemo(e) ? 'Demo alert (sample data, not a real event)' : `${EVENT_LABEL} recorded by the pod`}</strong>
          <span className="t-small">{fmtDateTime(e.occurred_at)} ({fmtAgo(e.occurred_at)}). The wearer did not cancel it.</span>
          {late ? <span className="t-small">Recorded while the phone was offline; reached LYRA Cloud {fmtAgo(e.synced_at)}.</span> : null}
          <span className="t-caption muted">Check on the person when it is safe to do so. In an emergency, call your local emergency number.</span>
        </div>
      </div>
      {canAck ? (
        <label className="field">Note (optional)
          <input value={note} onChange={(x) => setNote(x.target.value)} placeholder="e.g. Called, they are resting" maxLength={500} />
        </label>
      ) : null}
      <ErrorNote error={error} />
      <div className="row">
        {canAck ? <button className="btn small" disabled={busy} onClick={() => void ack()}>{busy ? 'Saving…' : 'Acknowledge'}</button> : null}
        <button className="btn small secondary" onClick={onOpen}>Details</button>
      </div>
    </div>
  );
}

function Overview({ d, who, go }: Ctx & { go: (t: Tab, id?: string) => void }) {
  const now = Date.now();
  const since = now - 30 * 86_400_000;
  const kept = d.events.filter((e) => e.outcome !== 'cancelled');
  const recent = kept.filter((e) => Date.parse(e.occurred_at) >= since);
  const acked = kept.filter((e) => e.acknowledged_at).length;
  const recentCheck = d.checkIns.filter((c) => Date.parse(c.day) >= since);
  const missed = recentCheck.filter((c) => c.data.medication === 'missed').length;
  const last = d.events[0];
  const lastNote = d.notes[0];
  const device = newestDevice(d.devices);
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="stats">
        <Stat label="Events, 30 days" value={recent.length} />
        <Stat label="Acknowledged" value={kept.length ? `${acked}/${kept.length}` : '—'} />
        <Stat label="Observations" value={d.observations.length} />
        <Stat label="Check-ins, 30 days" value={recentCheck.length} />
        <Stat label="Missed medication" value={recentCheck.length ? `${missed} day${missed === 1 ? '' : 's'}` : '—'} />
      </div>
      <div className="split">
        <div className="card">
          <div className="section-head"><h3 className="t-h3">Latest event</h3>{last ? <StatusBadge e={last} /> : null}</div>
          {last ? (
            <>
              <Kv k="When" v={fmtDateTime(last.occurred_at)} />
              <Kv k="Sensor pattern" v={last.pattern ? patternLabel[last.pattern] : NR} />
              <Kv k="Outcome" v={outcomeLabel[last.outcome]} />
              <div><button className="btn small secondary" onClick={() => go('timeline', last.id)}>Open in timeline</button></div>
            </>
          ) : <p className="t-small muted">No events uploaded yet.</p>}
        </div>
        <div className="stack">
          <div className="card">
            <h3 className="t-h3">Pod</h3>
            {device ? <><Kv k="Status" v={deviceText(device)} /><Kv k="Battery" v={device.battery_percent != null ? `${device.battery_percent}%` : 'No gauge reading'} /><Kv k="Last phone sync" v={fmtAgo(device.phone_last_sync_at)} /></> : <p className="t-small muted">No pod reported by the phone.</p>}
          </div>
          <div className="card">
            <h3 className="t-h3">Latest note</h3>
            {lastNote ? <NoteItem n={lastNote} who={who(lastNote.author_id)} /> : <p className="t-small muted">No notes yet.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="card stat"><b>{value}</b><span className="t-caption muted">{label}</span></div>;
}

function Timeline({ d, selected, setSelected, ...ctx }: Ctx & { selected: string | null; setSelected: (id: string) => void }) {
  const e = d.events.find((x) => x.id === selected) ?? d.events[0];
  if (!d.events.length) return <Empty>No events uploaded yet. They appear here when the wearer’s phone syncs.</Empty>;
  return (
    <div className="split">
      <div className="card flush" role="list" aria-label="Events, newest first">
        {d.events.map((x) => (
          <button key={x.id} role="listitem" className="list-item ev-item" aria-current={x.id === e.id} onClick={() => setSelected(x.id)}>
            <span className="when"><b>{fmtDate(x.occurred_at)}</b>{fmtTime(x.occurred_at)}</span>
            <span className="grow">
              <strong className="t-small">{isDemo(x) ? 'Demo alert' : EVENT_LABEL}{x.pattern ? ` · ${patternLabel[x.pattern]}` : ''}</strong>
              <span className="t-caption muted">{outcomeLabel[x.outcome]} · {x.local_ref}</span>
            </span>
            <span className="lb"><StatusBadge e={x} /></span>
          </button>
        ))}
      </div>
      <EventDetail key={e.id} e={e} d={d} {...ctx} />
    </div>
  );
}

function EventDetail({ e, d, canAck, canNote, me, who, reload }: Ctx & { e: EventRow }) {
  const obs = d.observations.filter((o) => o.event_id === e.id);
  const notes = d.notes.filter((n) => n.event_id === e.id);
  const acts = d.activity.filter((a) => a.event_id === e.id);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const set = async (next: 'acknowledged' | 'resolved') => {
    try {
      await api.setStatus(e.id, next);
      toast(next === 'resolved' ? 'Marked resolved' : 'Acknowledged');
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const summary = Object.entries(e.sensor_summary ?? {});
  return (
    <div className="stack">
      <div className="card">
        <div className="section-head"><h2 className="t-h2">{isDemo(e) ? 'Demo alert' : EVENT_LABEL}</h2><StatusBadge e={e} /></div>
        {isDemo(e) ? <Notice>Sample or simulated-pod record for demonstration. Not a real event.</Notice> : null}
        <Kv k="Occurred" v={fmtDateTime(e.occurred_at)} />
        <Kv k="Recorded on the phone" v={fmtDateTime(e.recorded_at)} />
        <Kv k="Reached LYRA Cloud" v={fmtDateTime(e.synced_at)} />
        <Kv k="Outcome" v={outcomeLabel[e.outcome]} />
        <Kv k="Sensor pattern" v={e.pattern ? patternLabel[e.pattern] : NR} />
        <Kv k="Sensor-estimated duration" v={e.duration_sec != null ? formatDuration(e.duration_sec) : NR} />
        {summary.map(([k, v]) => <Kv key={k} k={k === 'note' ? 'Sensor note' : k} v={String(v)} />)}
        <Kv k="Wearer’s review" v={e.review === 'reviewed' ? 'Reviewed' : 'Needs review'} />
        <Kv k="Event id" v={<span className="mono t-small">{e.local_ref}</span>} />
        {e.acknowledged_at ? <Kv k="Acknowledged" v={`${who(e.acknowledged_by)}, ${fmtDateTime(e.acknowledged_at)}`} /> : null}
        {e.resolved_at ? <Kv k="Resolved" v={`${who(e.resolved_by)}, ${fmtDateTime(e.resolved_at)}`} /> : null}
        <p className="t-caption muted">Sensor patterns are automated estimates from an experimental detector, not a diagnosis or a seizure classification.</p>
        {canAck && e.outcome !== 'cancelled' && e.status !== 'resolved' ? (
          <div className="row">
            {e.status === 'recorded' ? <button className="btn small" onClick={() => void set('acknowledged')}>Acknowledge</button> : null}
            <button className="btn small secondary" onClick={() => void set('resolved')}>Mark resolved</button>
          </div>
        ) : null}
        <ErrorNote error={error} />
      </div>
      <div className="card">
        <h3 className="t-h3">Observations</h3>
        {obs.length === 0 ? <p className="t-small muted">No observation recorded for this event.</p> : obs.map((o) => <ObservationCard key={o.id} o={o} author={who(o.author_id)} />)}
      </div>
      <div className="card">
        <h3 className="t-h3">Notes</h3>
        {notes.length === 0 ? <p className="t-small muted">No notes on this event.</p> : notes.map((n) => <NoteItem key={n.id} n={n} who={who(n.author_id)} />)}
        {canNote ? <NoteForm pid={e.patient_id} me={me} eventId={e.id} onSaved={reload} /> : null}
      </div>
      <div className="card">
        <h3 className="t-h3">Alert history</h3>
        <ActivityList acts={acts} e={e} who={who} />
      </div>
    </div>
  );
}

function ObservationCard({ o, author }: { o: ObservationRow; author: string }) {
  const rows = observationRows({ ...(o.data as unknown as Observation), reporter: o.reporter, complete: o.complete });
  const answered = rows.filter((r) => r.answered);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row"><Badge>{reporterLabel[o.reporter]}</Badge>{o.complete ? null : <Badge tone="warning">Draft</Badge>}<span className="t-caption muted">{author} · {fmtDateTime(o.updated_at)}</span></div>
      {answered.length ? answered.map((r) => <Kv key={r.label} k={r.label} v={r.value} />) : <p className="t-small muted">No answers yet.</p>}
      <p className="t-caption muted">What was seen, in the reporter’s words. Not a diagnosis. Unanswered questions are left out, never read as “no”.</p>
    </div>
  );
}

function NoteItem({ n, who }: { n: NoteRow; who: string }) {
  const role = { owner: 'Wearer', caregiver: 'Caregiver', clinician: 'Clinician' }[n.author_role] ?? n.author_role;
  return (
    <div className="stack-sm">
      <span className="t-caption muted">{who} · {role} · {fmtDateTime(n.created_at)}</span>
      <p className="t-small" style={{ whiteSpace: 'pre-wrap' }}>{n.body}</p>
    </div>
  );
}

function NoteForm({ pid, me, eventId, onSaved }: { pid: string; me: string; eventId?: string; onSaved: () => void }) {
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!body.trim()) return;
    try {
      await api.addNote(pid, me, body, eventId);
      setBody('');
      toast('Note saved');
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <form className="stack" onSubmit={save}>
      <label className="field">Add a note<textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} /></label>
      <ErrorNote error={error} />
      <div><button className="btn small" disabled={!body.trim()}>Save note</button></div>
      <p className="t-caption muted">Notes cannot be edited or deleted; add a new note to correct one.</p>
    </form>
  );
}

function ActivityList({ acts, e, who }: { acts: ActivityRow[]; e?: EventRow; who: (id: string | null) => string }) {
  const items = [
    ...(e ? [{ at: e.recorded_at, text: 'Recorded on the wearer’s phone' }, { at: e.synced_at, text: 'Reached LYRA Cloud (visible on dashboards from here)' }] : []),
    ...acts.map((a) => ({ at: a.at, text: `${ACTIVITY_TEXT[a.kind] ?? a.kind}${a.kind === 'acknowledged' || a.kind === 'resolved' ? ` by ${who(a.actor_id)}` : ''}${typeof a.detail.contact === 'string' ? ` (${a.detail.contact})` : ''}` })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (!items.length) return <p className="t-small muted">Nothing recorded.</p>;
  return (
    <ol className="stack" style={{ gap: 8, margin: 0, paddingLeft: 18 }}>
      {items.map((i, k) => <li key={k} className="t-small"><span className="mono muted">{fmtDateTime(i.at)}</span> · {i.text}</li>)}
    </ol>
  );
}

function History({ d, who }: Ctx) {
  return (
    <div className="stack">
      <Notice>Acknowledgments and the wearer’s offline fallbacks (SIM SMS, SMS app, local notification). Who opened the dashboard is not recorded: an event without an acknowledgment may not have been seen.</Notice>
      <div className="card"><ActivityList acts={d.activity} who={who} /></div>
    </div>
  );
}

function Notes({ d, canNote, me, who, reload }: Ctx) {
  return (
    <div className="split">
      <div className="card">
        {d.notes.length === 0 ? <p className="empty">No notes yet.</p> : d.notes.map((n, i) => (
          <div key={n.id} className="stack">{i ? <hr className="divider" /> : null}<NoteItem n={n} who={who(n.author_id)} /></div>
        ))}
      </div>
      {canNote ? <div className="card"><NoteForm pid={d.patient.id} me={me} onSaved={reload} /></div> : <Notice>Your access does not include writing notes.</Notice>}
    </div>
  );
}

function Observations({ d, who }: Ctx) {
  if (!d.observations.length) return <Empty>No observations recorded yet.</Empty>;
  const byEvent = [...d.observations].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return (
    <div className="stack">
      {byEvent.map((o) => {
        const e = d.events.find((x) => x.id === o.event_id);
        return (
          <div key={o.id} className="card">
            <div className="section-head"><h3 className="t-h3">{e ? `${fmtDateTime(e.occurred_at)} · ${e.local_ref}` : 'Event'}</h3>{e ? <StatusBadge e={e} /> : null}</div>
            <ObservationCard o={o} author={who(o.author_id)} />
          </div>
        );
      })}
    </div>
  );
}

function CheckIns({ d }: { d: Data }) {
  if (!d.checkIns.length) return <Empty>No daily check-ins uploaded.</Empty>;
  const rows = [...d.checkIns].sort((a, b) => b.day.localeCompare(a.day));
  return (
    <div className="stack">
      <div className="card flush table-wrap">
        <table className="data">
          <thead><tr><th>Day</th><th>Sleep</th><th>Medication</th><th>Stress</th><th>Illness</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.day}>
                <td className="mono">{new Date(`${c.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                <td>{c.data.sleepHours != null ? `${c.data.sleepHours} h` : c.data.sleep ? SLEEP[c.data.sleep] : NR}</td>
                <td>{c.data.medication ? <Badge tone={c.data.medication === 'missed' ? 'warning' : c.data.medication === 'taken' ? 'success' : 'neutral'}>{MEDS[c.data.medication]}</Badge> : NR}</td>
                <td>{c.data.stress ? STRESS[c.data.stress] : NR}</td>
                <td>{c.data.illness === true ? 'Yes' : c.data.illness === false ? 'No' : NR}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="t-caption muted center">Self-reported by the wearer. A missing value means not recorded, not “fine”. Days without a row had no check-in.</p>
    </div>
  );
}

function Device({ d }: { d: Data }) {
  if (!d.devices.length) return <Empty>The wearer’s phone has not reported a pod yet.</Empty>;
  return (
    <div className="grid">
      {d.devices.map((x) => (
        <div key={x.id} className="card">
          <div className="section-head"><h3 className="t-h3">{x.name}</h3><Badge tone={x.connection === 'connected' ? 'success' : 'neutral'}>{deviceText(x)}</Badge></div>
          <Kv k="Device id" v={<span className="mono">{x.hardware_id}</span>} />
          <Kv k="Firmware" v={x.firmware ?? NR} />
          <Kv k="Battery" v={x.battery_percent != null ? `${x.battery_percent}%` : 'No gauge reading'} />
          <Kv k="Last seen" v={fmtDateTime(x.last_seen_at)} />
          <Kv k="Last phone sync" v={fmtDateTime(x.phone_last_sync_at)} />
        </div>
      ))}
    </div>
  );
}

function Calendar({ d }: { d: Data }) {
  const [month, setMonth] = useState(() => {
    const t = d.events[0] ? new Date(d.events[0].occurred_at) : new Date();
    return new Date(t.getFullYear(), t.getMonth(), 1);
  });
  const days = useMemo(() => {
    const start = new Date(month.getFullYear(), month.getMonth(), 1 - ((month.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [month]);
  const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const counts = new Map<string, number>();
  for (const e of d.events) if (e.outcome !== 'cancelled') counts.set(key(new Date(e.occurred_at)), (counts.get(key(new Date(e.occurred_at))) ?? 0) + 1);
  const checks = new Map(d.checkIns.map((c) => [c.day, c.data]));
  return (
    <div className="card">
      <div className="section-head">
        <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={18} /></button>
        {/* Jump straight to any month and year (native month picker), instead of stepping with the arrows. */}
        <label className="month-pick">
          <span className="t-h2">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
          <input type="month" aria-label="Go to month" onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* older browsers: the field itself is editable */ } }} value={`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`}
            onChange={(e) => { const [y, m] = e.target.value.split('-').map(Number); if (y && m) setMonth(new Date(y, m - 1, 1)); }} />
        </label>
        <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={18} /></button>
      </div>
      <div className="cal" role="grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <div key={w} className="dow" role="columnheader">{w}</div>)}
        {days.map((x) => {
          const n = counts.get(key(x)) ?? 0;
          const c = checks.get(key(x));
          return (
            <div key={key(x)} role="gridcell" aria-label={`${x.toDateString()}: ${n} event${n === 1 ? '' : 's'}${c ? `, check-in${c.medication === 'missed' ? ', medication missed' : ''}` : ''}`}
              className={`day ${x.getMonth() !== month.getMonth() ? 'out' : ''} ${n ? 'has' : ''}`}>
              <span>{x.getDate()}</span>
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                {c ? <span className={`mark ${c.medication === 'missed' ? 'missed' : ''}`} title="Daily check-in" /> : <span />}
                {n ? <span className="n">{n}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
      <p className="t-caption muted">Number: events not cancelled. Dot: daily check-in (red: medication recorded as missed). Self-reported, not verified.</p>
    </div>
  );
}

function Trends({ d }: { d: Data }) {
  const ev = d.events.filter((e) => e.outcome !== 'cancelled');
  const newest = ev[0] ? new Date(ev[0].occurred_at) : new Date();
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const end = new Date(newest.getFullYear(), newest.getMonth(), newest.getDate() + 1 - 7 * (11 - i));
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 7);
    return { start, n: ev.filter((e) => Date.parse(e.occurred_at) >= +start && Date.parse(e.occurred_at) < +end).length };
  });
  const max = Math.max(1, ...weeks.map((w) => w.n));
  const bands = [['Night', 0, 6], ['Morning', 6, 12], ['Afternoon', 12, 18], ['Evening', 18, 24]] as const;
  const tod = bands.map(([l, a, b]) => ({ l, n: ev.filter((e) => { const h = new Date(e.occurred_at).getHours(); return h >= a && h < b; }).length }));
  const acked = d.events.filter((e) => e.acknowledged_at);
  const lat = acked.map((e) => (Date.parse(e.acknowledged_at!) - Date.parse(e.occurred_at)) / 60_000).sort((a, b) => a - b);
  const median = lat.length ? lat[Math.floor(lat.length / 2)] : null;
  return (
    <div className="stack">
      <Notice>Counts of recorded possible events (cancelled alerts left out). They describe the past only; they do not predict future events or estimate risk.</Notice>
      <div className="split">
        <div className="card">
          <h3 className="t-h3">Events per week</h3>
          <svg viewBox="0 0 360 140" style={{ width: '100%', height: 'auto' }} role="img" aria-label={`Weekly counts, oldest first: ${weeks.map((w) => w.n).join(', ')}`}>
            {weeks.map((w, i) => {
              const h = (w.n / max) * 100;
              return (
                <g key={i}>
                  <rect x={i * 30 + 4} y={110 - h} width={22} height={Math.max(h, 2)} rx={6} fill="var(--c-primary-fill)" opacity={w.n ? 1 : 0.2}>
                    <animate attributeName="height" from="0" to={Math.max(h, 2)} dur="0.5s" fill="freeze" />
                    <animate attributeName="y" from="110" to={110 - h} dur="0.5s" fill="freeze" />
                  </rect>
                  {w.n ? <text x={i * 30 + 15} y={104 - h} fontSize={10} textAnchor="middle" fill="var(--c-text)">{w.n}</text> : null}
                  {i % 3 === 0 ? <text x={i * 30 + 15} y={128} fontSize={9} textAnchor="middle" fill="var(--c-text-muted)">{w.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text> : null}
                </g>
              );
            })}
          </svg>
        </div>
        <div className="card">
          <h3 className="t-h3">Time of day</h3>
          {tod.map((t) => <Kv key={t.l} k={t.l} v={`${t.n} event${t.n === 1 ? '' : 's'}`} />)}
          <hr className="divider" />
          <h3 className="t-h3">Acknowledgment</h3>
          <Kv k="Acknowledged" v={`${acked.length} of ${ev.length}`} />
          <Kv k="Median time to acknowledge" v={median === null ? '—' : median < 60 ? `${Math.round(median)} min` : `${(median / 60).toFixed(1)} h`} />
        </div>
      </div>
    </div>
  );
}

function Summary({ d, me, who, reload }: Ctx) {
  const draft = useMemo(() => simulatedSummary(d.patient.display_name, d.events, d.observations, d.checkIns, Date.now()), [d]);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const save = async () => {
    try {
      await api.saveSummary(d.patient.id, me, draft.body, draft.from, draft.to);
      toast('Summary saved');
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="split">
      <div className="card">
        <div className="section-head"><h2 className="t-h2">Last 30 days</h2><Badge tone="neutral">Simulated summary</Badge></div>
        <Notice>Written by fixed rules from the records, not by an AI model. Counts and recorded observations only: no diagnosis, no prediction, no medication advice.</Notice>
        <p className="t-small" style={{ whiteSpace: 'pre-wrap' }}>{draft.body}</p>
        <ErrorNote error={error} />
        <div><button className="btn small secondary" onClick={() => void save()}>Save to the record</button></div>
      </div>
      <div className="card">
        <h3 className="t-h3">Saved summaries</h3>
        {d.summaries.length === 0 ? <p className="t-small muted">None saved.</p> : d.summaries.map((s) => (
          <div key={s.id} className="stack-sm">
            <span className="t-caption muted">{s.source === 'simulated' ? 'Simulated (rule-based)' : `On-device model${s.model ? ` (${s.model})` : ''}`} · {fmtDateTime(s.created_at)} · {who(s.created_by)}</span>
            <p className="t-small" style={{ whiteSpace: 'pre-wrap' }}>{s.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Access({ d, me, owner, mine, reload }: Ctx) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CareRow['role']>('caregiver');
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  if (!owner)
    return (
      <div className="card">
        <h3 className="t-h3">Your access</h3>
        <Kv k="Role" v={mine?.role === 'clinician' ? 'Clinician' : 'Caregiver'} />
        <Kv k="Since" v={fmtDateTime(mine?.accepted_at)} />
        <Kv k="Can add notes" v={mine?.can_add_notes ? 'Yes' : 'No'} />
        <p className="t-caption muted">{d.patient.display_name} manages who can see these records and can remove access at any time.</p>
      </div>
    );
  const invite = async (ev: React.FormEvent) => {
    ev.preventDefault();
    try {
      await api.invite(d.patient.id, me, email, role);
      setEmail('');
      toast('Invitation sent');
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="split">
      <div className="card flush">
        {d.team.length === 0 ? <p className="empty">Nobody else can see these records.</p> : d.team.map((r) => (
          <div key={r.id} className="list-item" style={{ cursor: 'default' }}>
            <span className="grow"><strong className="t-small">{r.invited_email}</strong>
              <span className="t-caption muted">{r.role === 'clinician' ? 'Clinician' : 'Caregiver'} · {r.status === 'active' ? `access since ${fmtDateTime(r.accepted_at)}` : r.status === 'pending' ? 'invitation not accepted yet' : 'access removed'}</span></span>
            {r.status !== 'revoked' ? <button className="btn danger small" onClick={() => void api.revoke(r.id).then(() => { toast('Access removed'); reload(); }, (e: Error) => setError(e.message))}>Remove</button> : null}
          </div>
        ))}
      </div>
      <form className="card" onSubmit={invite}>
        <h3 className="t-h3">Invite someone</h3>
        <label className="field">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="field">Access
          <select value={role} onChange={(e) => setRole(e.target.value as CareRow['role'])}>
            <option value="caregiver">Caregiver: sees records, acknowledges alerts, adds notes</option>
            <option value="clinician">Clinician: sees records, adds professional notes</option>
          </select>
        </label>
        <ErrorNote error={error} />
        <div><button className="btn">Send invitation</button></div>
        <p className="t-caption muted">Access starts only after they sign in with this email and accept. You can remove it at any time.</p>
      </form>
    </div>
  );
}
