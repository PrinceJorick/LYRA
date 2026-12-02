import { Eye, EyeOff, KeyRound, Lock, LogIn, Mail, User, UserPlus } from 'lucide-react';
import { useMemo, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { seizeitPulse } from '../../../src/services/signal/pulse';
import { ErrorNote, Logo, ThemeButton } from '../components/ui';
import { supabase } from '../lib/supabase';

type Mode = 'in' | 'up' | 'reset' | 'recovery';

/** Field with a leading icon in a filled well; password fields get an eye button. */
function AuthField({ icon, label, secure, ...input }: InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode; label: string; secure?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <label className="auth-field">
      <span className="sr">{label}</span>
      {icon}
      <input {...input} placeholder={label} type={secure ? (shown ? 'text' : 'password') : input.type} />
      {secure ? (
        <button type="button" className="eye" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      ) : null}
    </label>
  );
}

/**
 * Sign in / create account / reset password, after the reference designs: on wide screens a split card with the
 * LYRA panel on the left; on phones one centred card with an icon tile. `recovery` = opened from a reset email.
 */
export function Login({ recovery = false, onRecovered }: { recovery?: boolean; onRecovered?: () => void }) {
  const [mode, setMode] = useState<Mode>(recovery ? 'recovery' : 'in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [role, setRole] = useState<'caregiver' | 'clinician'>('caregiver');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pulse = useMemo(() => {
    const v = seizeitPulse(0.37, 72);
    return v.map((y, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * 320).toFixed(1)} ${(30 + (0.5 - y) * 44).toFixed(1)}`).join(' ');
  }, []);
  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setMsg(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    setBusy(true);
    const db = supabase!;
    if (mode === 'in') {
      const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
      if (error) setError(error.message === 'Invalid login credentials' ? 'Email or password is not right.' : error.message);
    } else if (mode === 'up') {
      const { data, error } = await db.auth.signUp({
        email: email.trim(), password,
        options: { data: { role, display_name: `${first} ${last}`.trim() }, emailRedirectTo: window.location.origin },
      });
      if (error) setError(error.message);
      else if (!data.session) setMsg('Check your email to confirm the account, then sign in.');
    } else if (mode === 'reset') {
      const { error } = await db.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
      if (error) setError(error.message);
      else setMsg('If that email has an account, a reset link is on its way.');
    } else {
      const { error } = await db.auth.updateUser({ password });
      if (error) setError(error.message);
      else onRecovered?.();
    }
    setBusy(false);
  };

  const head = {
    in: { icon: <LogIn size={26} />, title: 'Sign in', sub: 'Welcome back to the LYRA Care Dashboard.' },
    up: { icon: <UserPlus size={26} />, title: 'Create an account', sub: 'For caregivers and healthcare professionals.' },
    reset: { icon: <KeyRound size={26} />, title: 'Reset your password', sub: 'We will email you a link to set a new one.' },
    recovery: { icon: <KeyRound size={26} />, title: 'Set a new password', sub: 'Choose a password with at least 8 characters.' },
  }[mode];

  return (
    <div className="auth-page">
      <div className="auth-theme"><ThemeButton /></div>
      <div className="auth-shell enter">
        <aside className="auth-art" aria-hidden>
          <Logo height={34} />
          <div className="auth-art-body">
            <img className="auth-mark" src="/lyra-mark.png" alt="" />
            <svg viewBox="0 0 320 60" className="auth-pulse"><path d={pulse} /></svg>
            <p className="auth-tagline">Possible events, seen by the people who care.</p>
          </div>
        </aside>
        <form className="auth-form" onSubmit={submit} aria-label={head.title}>
          <span className="auth-tile" aria-hidden>{head.icon}</span>
          <div className="stack-sm auth-titles">
            <h1 className="t-title">{head.title}</h1>
            <p className="muted">{head.sub}</p>
            {mode === 'in' || mode === 'up' ? (
              <p className="t-small muted">
                {mode === 'in' ? 'New to LYRA? ' : 'Already have an account? '}
                <button type="button" className="link" onClick={() => go(mode === 'in' ? 'up' : 'in')}>{mode === 'in' ? 'Create an account' : 'Sign in'}</button>
              </p>
            ) : null}
          </div>
          {mode === 'up' ? (
            <>
              <div className="auth-pair">
                <AuthField icon={<User size={18} />} label="First name" value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" required />
                <AuthField icon={<User size={18} />} label="Last name" value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" />
              </div>
              <select aria-label="I am" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
                <option value="caregiver">I am a caregiver</option>
                <option value="clinician">I am a healthcare professional (verified by LYRA)</option>
              </select>
            </>
          ) : null}
          {mode !== 'recovery' ? (
            <AuthField icon={<Mail size={18} />} label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          ) : null}
          {mode !== 'reset' ? (
            <AuthField icon={<Lock size={18} />} label={mode === 'recovery' ? 'New password' : 'Password'} secure value={password}
              onChange={(e) => setPassword(e.target.value)} minLength={8} required
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
          ) : null}
          {mode === 'in' ? <button type="button" className="link forgot" onClick={() => go('reset')}>Forgot password?</button> : null}
          <ErrorNote error={error} />
          {msg ? <p role="status" className="t-small center">{msg}</p> : null}
          <button className="btn block" disabled={busy}>
            {busy ? 'Please wait…' : { in: 'Sign in', up: 'Create account', reset: 'Send reset link', recovery: 'Save new password' }[mode]}
          </button>
          {mode === 'reset' ? <button type="button" className="link center" onClick={() => go('in')}>Back to sign in</button> : null}
          <p className="t-caption muted center">You only see people who invited you. LYRA is an experimental aid, not a diagnostic device.</p>
        </form>
      </div>
    </div>
  );
}
