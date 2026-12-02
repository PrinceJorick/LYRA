import type { Session } from '@supabase/supabase-js';
import { ChevronRight, LogOut, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, ErrorNote, InfoButton, Kv, Modal, Section, Segmented, TopBar, useToast } from '../components/ui';
import { api } from '../lib/api';
import { notifyBlocked, notifyEnabled, notifySupported, setNotify } from '../lib/notify';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { useTheme, type ThemeMode } from '../theme';

const ROLE = { patient: 'Patient', caregiver: 'Caregiver', clinician: 'Clinician', admin: 'Administrator' } as const;

export function Settings({ profile, session, onProfile }: { profile: Profile | null; session: Session; onProfile: () => void }) {
  const { mode, setMode } = useTheme();
  const toast = useToast();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [notif, setNotif] = useState(notifyEnabled);
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const isDemo = /^demo\.(patient|caregiver|clinician)@example\.com$/i.test(session.user.email ?? '');
  const resetDemo = async () => {
    setResetting(false);
    try {
      await api.resetDemo();
      toast('Demo data reset');
    } catch (e) {
      setError((e as Error).message);
    }
  };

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
  const closeDelete = () => {
    setDeleting(false);
    setConfirm('');
  };

  return (
    <div className="page">
      <TopBar title="Settings" />
      <Section title="Appearance">
        <div className="card">
          {/* Picking here switches without the circle wipe; the wipe belongs to the sun/moon button. */}
          <Segmented<ThemeMode> label="Theme" value={mode} onChange={(m) => setMode(m)} options={[
            { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
          ]} />
          <p className="t-caption muted">System follows this device.</p>
        </div>
      </Section>

      <Section title="Account" i={1}>
        <div className="card">
          <label className="field">Display name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" /></label>
          <div><button className="btn small secondary" disabled={!name.trim() || name === profile?.display_name} onClick={() => void saveName()}>Save name</button></div>
          <hr className="divider" />
          <Kv k="Email" v={session.user.email} />
          <Kv k="Role" v={profile ? <Badge>{ROLE[profile.role]}</Badge> : '…'} />
          {profile?.requested_role === 'clinician' && profile.role !== 'clinician' ? <p className="t-caption muted">Clinician verification pending.</p> : null}
        </div>
      </Section>

      <Section title="Notifications" i={2}>
        <div className="card">
          <label className="switch-row">
            <span className="stack-sm">
              <strong className="t-small">Browser notifications</strong>
              {notifyBlocked() ? <span className="t-caption muted">Blocked in this browser’s site settings</span> : !notifySupported() ? <span className="t-caption muted">Not supported here</span> : null}
            </span>
            <input type="checkbox" role="switch" className="switch" checked={notif} disabled={!notifySupported() || notifyBlocked()}
              onChange={(e) => void setNotify(e.target.checked).then(setNotif)} />
          </label>
        </div>
      </Section>

      <Section title="About" i={3}>
        <div className="card flush">
          <a className="list-item" href="#/safety"><span className="grow"><strong className="t-small">Safety and first aid</strong></span><ChevronRight size={18} className="muted" /></a>
          {profile?.role === 'admin' ? <a className="list-item" href="#/admin"><span className="grow"><strong className="t-small">Administration</strong></span><ChevronRight size={18} className="muted" /></a> : null}
          <div className="list-item" style={{ cursor: 'default' }}><span className="grow"><span className="t-small">LYRA Care Dashboard 0.4.0</span><span className="t-caption muted">Experimental. Not a medical device.</span></span></div>
        </div>
        <InfoButton title="Privacy and data" label="Privacy">
          <p className="t-small">You see only the people who invited you, and only while they allow it.</p>
          <p className="t-small">Their phone uploads possible events, observations, daily check-ins, pod status and offline-alert history. Raw sensor signals and their contacts never upload.</p>
          <p className="t-small">Every change is recorded in an audit log the patient can read.</p>
        </InfoButton>
      </Section>

      {isDemo ? (
        <Section title="Demo" i={4}>
          <div className="card">
            <p className="t-small muted">Sample history: Nov 26 – Dec 3, 2026.</p>
            <div><button className="btn small secondary" onClick={() => setResetting(true)}>Reset demo data</button></div>
          </div>
        </Section>
      ) : null}
      <Modal open={resetting} onClose={() => setResetting(false)} title="Reset demo data?" footer={
        <>
          <button className="btn block" onClick={() => void resetDemo()}>Reset</button>
          <button className="btn secondary block" onClick={() => setResetting(false)}>Cancel</button>
        </>
      }>
        <p className="t-small">The demo patient’s record goes back to the fixed sample history: 5 events, 3 observations, 5 check-ins and the sample notes. Everything added while testing is removed.</p>
        <p className="t-small muted">Demo accounts only. Other accounts never see this.</p>
      </Modal>

      <div className="stack enter" style={{ ['--i' as string]: 5 }}>
        <button className="btn secondary" onClick={() => void supabase!.auth.signOut()}><LogOut size={18} />Sign out</button>
        <button className="btn danger" onClick={() => setDeleting(true)}><Trash2 size={18} />Delete account</button>
      </div>

      <Modal
        open={deleting}
        onClose={closeDelete}
        title="Delete your account?"
        footer={
          <>
            <button className="btn danger block" disabled={confirm !== 'DELETE' || busy} onClick={() => void deleteAccount()}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
            <button className="btn secondary block" onClick={closeDelete}>Cancel</button>
          </>
        }
      >
        <p className="t-small">
          This permanently deletes your LYRA account.{profile?.role === 'patient'
            ? ' Your patient record and everything uploaded to it are deleted too.'
            : ' Your access to every patient ends; your acknowledgments and notes stay in their records without your name.'}
        </p>
        <p className="t-small"><strong>This cannot be undone.</strong></p>
        <label className="field">Type DELETE to confirm<input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoFocus /></label>
        <ErrorNote error={error} />
      </Modal>
    </div>
  );
}
