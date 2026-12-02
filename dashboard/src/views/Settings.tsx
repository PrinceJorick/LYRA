import type { Session } from '@supabase/supabase-js';
import { ChevronRight, LogOut } from 'lucide-react';
import { useState } from 'react';
import { Badge, ErrorNote, Kv, Section, Segmented, TopBar, useToast } from '../components/ui';
import { api } from '../lib/api';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { useTheme, type ThemeMode } from '../theme';

const ROLE = { patient: 'Patient', caregiver: 'Caregiver', clinician: 'Clinician', admin: 'Administrator' } as const;

export function Settings({ profile, session, onProfile }: { profile: Profile | null; session: Session; onProfile: () => void }) {
  const { mode, setMode } = useTheme();
  const toast = useToast();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [notif, setNotif] = useState(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const saveName = async () => {
    try {
      await api.updateName(session.user.id, name);
      onProfile();
      toast('Name saved');
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const deleteAccount = async () => {
    setBusy(true);
    try {
      await api.deleteMyAccount();
      await supabase!.auth.signOut({ scope: 'local' });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <TopBar title="Settings" />
      <Section title="Appearance">
        <div className="card">
          <Segmented<ThemeMode> label="Theme" value={mode} onChange={(m) => setMode(m)} options={[
            { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
          ]} />
          <p className="t-caption muted">System follows this device’s light or dark setting.</p>
        </div>
      </Section>

      <Section title="Account" i={1}>
        <div className="card">
          <label className="field">Display name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" /></label>
          <div><button className="btn small secondary" disabled={!name.trim() || name === profile?.display_name} onClick={() => void saveName()}>Save name</button></div>
          <hr className="divider" />
          <Kv k="Email" v={session.user.email} />
          <Kv k="Role" v={profile ? <Badge>{ROLE[profile.role]}</Badge> : '…'} />
          {profile?.requested_role === 'clinician' && profile.role !== 'clinician' ? <p className="t-caption muted">Clinician verification is pending with a LYRA administrator.</p> : null}
        </div>
      </Section>

      <Section title="Notifications" i={2}>
        <div className="card">
          <Kv k="Browser notifications" v={{ granted: 'On', denied: 'Blocked in browser settings', default: 'Off', unsupported: 'Not supported here' }[notif]} />
          <p className="t-caption muted">Shown for new possible events while LYRA is open in a background tab. A closed tab gets nothing; events wait in the timeline.</p>
          {notif === 'default' ? <div><button className="btn small secondary" onClick={() => void Notification.requestPermission().then(setNotif)}>Turn on</button></div> : null}
        </div>
      </Section>

      <Section title="Privacy and data" i={3}>
        <div className="card">
          <p className="t-small">You see only the people who invited you, and only while they allow it. What their phone uploads: possible events, observations, daily check-ins, pod status, offline-alert history. Raw sensor signals and their contacts never upload. Every change is recorded in an audit log the patient can read.</p>
        </div>
      </Section>

      <Section title="About" i={4}>
        <div className="card flush">
          <a className="list-item" href="#/safety"><span className="grow"><strong className="t-small">Safety, first aid and wording</strong></span><ChevronRight size={18} className="muted" /></a>
          {profile?.role === 'admin' ? <a className="list-item" href="#/admin"><span className="grow"><strong className="t-small">Administration</strong></span><ChevronRight size={18} className="muted" /></a> : null}
          <div className="list-item" style={{ cursor: 'default' }}><span className="grow"><span className="t-small">LYRA Care Dashboard 0.3.0</span><span className="t-caption muted">Experimental research prototype. Not a medical device.</span></span></div>
        </div>
      </Section>

      <button className="btn secondary enter" onClick={() => void supabase!.auth.signOut()}><LogOut size={18} />Sign out</button>

      <Section title="Delete account" i={5}>
        <div className="card">
          <p className="t-small">
            Permanently deletes your LYRA account.{profile?.role === 'patient' ? ' Your patient record and everything uploaded to it are deleted too.' : ' Your access to every patient ends; your acknowledgments and notes stay in their records without your name.'} This cannot be undone.
          </p>
          <label className="field">Type DELETE to confirm<input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></label>
          <ErrorNote error={error} />
          <div><button className="btn danger" disabled={confirm !== 'DELETE' || busy} onClick={() => void deleteAccount()}>{busy ? 'Deleting…' : 'Delete my account'}</button></div>
        </div>
      </Section>
    </div>
  );
}
