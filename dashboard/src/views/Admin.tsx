import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Profile } from '../lib/types';
import { Badge, Empty, ErrorNote, fmtDateTime, Notice, Section, TopBar } from '../components/ui';

/**
 * Administrators verify clinicians and manage roles and organisations. Being an administrator gives no access to any
 * patient's records (RLS); every role change is written to the audit log.
 */
export function Admin() {
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [orgs, setOrgs] = useState<{ id: string; name: string; kind: string }[]>([]);
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [p, o] = await Promise.all([api.allProfiles(), api.organizations()]);
      setPeople(p);
      setOrgs(o);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const setRole = async (id: string, role: Profile['role']) => {
    try {
      await api.setRole(id, role);
      void load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const pending = (people ?? []).filter((p) => p.requested_role === 'clinician' && p.role !== 'clinician');
  return (
      <div className="page">
      <TopBar title="Administration" />
      <ErrorNote error={error} />
      <Notice>Administrators manage accounts only. They cannot see patient records unless a patient invites them like anyone else. Role changes are audited.</Notice>
      <Section title="Clinician verification">
        {pending.length === 0 ? <Empty>No pending requests.</Empty> : pending.map((p) => (
          <div key={p.id} className="card">
            <div className="stack-sm"><strong>{p.display_name || p.email}</strong><span className="t-caption muted">{p.email} · requested {fmtDateTime(p.created_at)}</span></div>
            <div><button className="btn small" onClick={() => void setRole(p.id, 'clinician')}>Verify as clinician</button></div>
          </div>
        ))}
      </Section>
      <Section title="Accounts" i={1}>
        <div className="card flush">
          {people === null ? <p className="empty">Loading…</p> : people.map((p) => (
            <div key={p.id} className="list-item" style={{ cursor: 'default', flexWrap: 'wrap' }}>
              <span className="grow"><strong className="t-small">{p.display_name || p.email}</strong><span className="t-caption muted">{p.email}</span></span>
              <Badge tone={p.role === 'admin' ? undefined : 'neutral'}>{p.role}</Badge>
              <select style={{ width: 'auto' }} aria-label={`Role for ${p.email}`} value={p.role} onChange={(e) => void setRole(p.id, e.target.value as Profile['role'])}>
                {['patient', 'caregiver', 'clinician', 'admin'].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Organisations" i={2}>
        <div className="card">
          {orgs.length === 0 ? <p className="t-small muted">None yet.</p> : orgs.map((o) => <div key={o.id} className="kv"><span>{o.name}</span><span>{o.kind}</span></div>)}
          <form className="row" onSubmit={(e) => { e.preventDefault(); void api.addOrganization(orgName.trim(), 'hospital').then(() => { setOrgName(''); void load(); }, (x: Error) => setError(x.message)); }}>
            <input style={{ flex: 1, minWidth: 200 }} aria-label="Organisation name" placeholder="Hospital or clinic name" value={orgName} onChange={(e) => setOrgName(e.target.value)} required />
            <button className="btn secondary">Add</button>
          </form>
        </div>
      </Section>
      </div>
  );
}
