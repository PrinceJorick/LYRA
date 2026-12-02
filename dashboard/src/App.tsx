import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { Loading } from './components/Loading';
import { activeHref, navItems, Rail, TabBar } from './components/Nav';
import { Logo, ToastProvider } from './components/ui';
import { api } from './lib/api';
import { supabase } from './lib/supabase';
import type { Profile } from './lib/types';
import { Admin } from './views/Admin';
import { Alerts } from './views/Alerts';
import { Home } from './views/Home';
import { Invitations } from './views/Invitations';
import { Login } from './views/Login';
import { PatientView } from './views/Patient';
import { Safety } from './views/Safety';
import { Settings } from './views/Settings';

// Auth redirects put tokens in the hash (#access_token=…); those are not routes.
const routeOf = () => {
  const h = window.location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h.split('?')[0] : '/';
};

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [route, setRoute] = useState(routeOf);
  const [booting, setBooting] = useState(true);
  const [recovery, setRecovery] = useState(false); // opened from a password-reset email
  const done = useCallback(() => setBooting(false), []);

  useEffect(() => {
    const onHash = () => {
      setRoute(routeOf());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === 'PASSWORD_RECOVERY') setRecovery(true);
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const reloadProfile = useCallback(() => {
    // No profile row = the account was deleted (here or elsewhere): end this browser's session.
    if (session) void api.myProfile(session.user.id).then(setProfile, () => void supabase!.auth.signOut({ scope: 'local' }));
  }, [session]);
  useEffect(reloadProfile, [reloadProfile]);

  const loader = booting ? <Loading ready={session !== undefined} onDone={done} /> : null;
  if (!supabase)
    return (
      <div className="main" style={{ paddingTop: 80 }}>
        <div className="card center"><Logo /><p className="muted">Not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY and rebuild.</p></div>
      </div>
    );
  if (!session) return <>{session === null ? <Login /> : null}{loader}</>;
  if (recovery) return <Login recovery onRecovered={() => setRecovery(false)} />;

  const items = navItems(profile?.role === 'admin');
  const active = activeHref(route);
  const patientId = route.startsWith('/p/') ? route.slice(3) : null;
  const page = patientId ? <PatientView key={patientId} patientId={patientId} me={session.user.id} />
    : route === '/alerts' ? <Alerts />
      : route === '/invites' ? <Invitations />
        : route === '/safety' ? <Safety />
          : route === '/settings' ? <Settings profile={profile} session={session} onProfile={reloadProfile} />
            : route === '/admin' && profile?.role === 'admin' ? <Admin />
              : <Home profile={profile} />;
  return (
    <ToastProvider>
      <div className="shell">
        <Rail items={items} active={active} who={profile?.display_name || session.user.email || ''} />
        <main className="main" id="main" key={route}>{page}</main>
        <TabBar items={items} active={active} />
      </div>
      {loader}
    </ToastProvider>
  );
}
