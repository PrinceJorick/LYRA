import { useState } from 'react';
import { ErrorNote, Logo, Segmented, ThemeButton } from '../components/ui';
import { supabase } from '../lib/supabase';

/** Sign in, or create a caregiver account / request clinician verification. Patients sign up in the phone app. */
export function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'caregiver' | 'clinician'>('caregiver');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    setBusy(true);
    const db = supabase!;
    if (mode === 'in') {
      const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
      if (error) setError(error.message === 'Invalid login credentials' ? 'Email or password is not right.' : error.message);
    } else {
      const { data, error } = await db.auth.signUp({
        email: email.trim(), password, options: { data: { role, display_name: name.trim() }, emailRedirectTo: window.location.origin },
      });
      if (error) setError(error.message);
      else if (!data.session) setMsg('Check your email to confirm the account, then sign in.');
    }
    setBusy(false);
  };

  return (
    <div className="main" style={{ maxWidth: 460, minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingBottom: 40 }}>
      <div style={{ position: 'fixed', top: 16, right: 16 }}><ThemeButton /></div>
      <div className="stack enter" style={{ alignItems: 'center', gap: 10, marginBottom: 28 }}>
        <Logo height={56} />
        <p className="muted center">Care Dashboard for the people a LYRA wearer has invited.</p>
      </div>
      <form className="card enter" style={{ ['--i' as string]: 1, gap: 16 }} onSubmit={submit} aria-label={mode === 'in' ? 'Sign in' : 'Create account'}>
        <Segmented label="Account" value={mode} onChange={setMode} options={[{ value: 'in', label: 'Sign in' }, { value: 'up', label: 'Create account' }]} />
        {mode === 'up' ? (
          <>
            <label className="field">Your name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></label>
            <label className="field">I am
              <select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
                <option value="caregiver">A caregiver (family, friend, support worker)</option>
                <option value="clinician">A healthcare professional (needs verification)</option>
              </select>
            </label>
          </>
        ) : null}
        <label className="field">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label className="field">Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required /></label>
        <ErrorNote error={error} />
        {msg ? <p role="status" className="t-small">{msg}</p> : null}
        <button className="btn block" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
      </form>
      <p className="t-caption muted center enter" style={{ ['--i' as string]: 2, marginTop: 16 }}>
        You only see people who invited you. Clinician accounts are verified by a LYRA administrator. The person who wears
        LYRA signs up in the phone app. LYRA is an experimental aid, not a diagnostic device.
      </p>
    </div>
  );
}
