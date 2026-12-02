import { Lock, Mail, User } from 'lucide-react-native';
import { NetworkStateType, useNetworkState } from 'expo-network';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AuthField } from '../components/common/AuthField';
import { LyraLogo } from '../components/graphics';
import { InfoButton, Sheet } from '../components/common/Sheet';
import { Toggle } from '../components/common/Toggle';
import { Badge, Button, Card, Chip, Divider, EmptyCard, Field, KeyValue, Notice, Screen, Section, Stack, Txt } from '../components/ui';
import { cloud, CLOUD_STATE_LABEL, useCloud, type CareMember } from '../services/cloud';
import { radius, space } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import { formatRelative } from '../utils/format';

const CHANNEL_LABEL = { off: 'Not connected', connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting' } as const;

/** LYRA Cloud: patient sign-in, sync status, and who can see this patient's records (care team). */
export default function CloudScreen() {
  const s = useCloud();
  const signedIn = !!s.email;
  return (
    <Screen back title={signedIn ? 'LYRA Cloud' : undefined} keyboard>
      {!cloud.configured ? (
        <Notice tone="warning">This build has no LYRA Cloud address. Everything stays on this phone.</Notice>
      ) : signedIn ? <Account /> : <SignIn />}
      <InfoButton title="How LYRA Cloud works" label="How it works">
        <Txt v="small">Records are saved on this phone first. When you are signed in and online, alert events, observations, check-ins and pod status upload to LYRA Cloud, where only the people you invite can see them.</Txt>
        <Txt v="small">Without a connection they wait here and upload later; nothing is lost if an upload fails.</Txt>
        <Txt v="small">A live alert reaches your care team’s dashboard only once it is uploaded. Uploaded is not the same as seen: the event shows Acknowledged when someone confirms it.</Txt>
      </InfoButton>
    </Screen>
  );
}

/** Sign in / create account, after the reference designs: icon tile, one centred card, icon fields, eye toggle. */
function SignIn() {
  const c = useTheme();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setMsg('Enter your email address.');
    if (mode !== 'reset' && password.length < 8) return setMsg('The password needs at least 8 characters.');
    setBusy(true);
    setMsg(mode === 'in' ? await cloud.signIn(email, password)
      : mode === 'up' ? await cloud.signUp(email, password, `${first} ${last}`.trim() || email.split('@')[0])
        : (await cloud.resetPassword(email)) ?? 'If that email has an account, a reset link is on its way.');
    setBusy(false);
  };
  const title = { in: 'Sign in to LYRA Cloud', up: 'Create your account', reset: 'Reset your password' }[mode];
  const sub = {
    in: 'Share alerts and records with the people you choose.',
    up: 'For the person who wears the LYRA pod.',
    reset: 'We will email you a link to set a new password.',
  }[mode];
  return (
    <View style={styles.auth}>
      <View style={[styles.tile, { backgroundColor: c.surface, borderColor: c.divider }]}>
        <LyraLogo size={40} wordmark={false} />
      </View>
      <View style={styles.titles}>
        <Txt v="title" style={styles.center} accessibilityRole="header">{title}</Txt>
        <Txt muted style={styles.center}>{sub}</Txt>
      </View>
      <View style={styles.form}>
        {mode === 'up' ? (
          <View style={styles.pair}>
            <View style={{ flex: 1 }}><AuthField icon={<User size={18} color={c.textMuted} />} label="First name" value={first} onChangeText={setFirst} autoCapitalize="words" textContentType="givenName" /></View>
            <View style={{ flex: 1 }}><AuthField icon={<User size={18} color={c.textMuted} />} label="Last name" value={last} onChangeText={setLast} autoCapitalize="words" textContentType="familyName" /></View>
          </View>
        ) : null}
        <AuthField icon={<Mail size={18} color={c.textMuted} />} label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
        {mode !== 'reset' ? (
          <AuthField icon={<Lock size={18} color={c.textMuted} />} label="Password" secure value={password} onChangeText={setPassword}
            textContentType={mode === 'in' ? 'password' : 'newPassword'} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
        ) : null}
        {mode === 'in' ? (
          <Pressable accessibilityRole="button" onPress={() => { setMode('reset'); setMsg(null); }} style={styles.forgot} hitSlop={6}>
            <Txt v="small" color={c.primary} style={{ fontWeight: '600' }}>Forgot password?</Txt>
          </Pressable>
        ) : null}
        {msg ? <Txt v="small" muted accessibilityLiveRegion="polite" style={styles.center}>{msg}</Txt> : null}
        <Button label={busy ? 'Please wait…' : { in: 'Sign in', up: 'Create account', reset: 'Send reset link' }[mode]} disabled={busy} onPress={() => void submit()} />
      </View>
      <View style={styles.switch}>
        <Txt v="small" muted>{mode === 'in' ? 'New to LYRA?' : 'Already have an account?'}</Txt>
        <Pressable accessibilityRole="button" hitSlop={6} onPress={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null); }}>
          <Txt v="small" color={c.primary} style={{ fontWeight: '700' }}>{mode === 'in' ? 'Create an account' : 'Sign in'}</Txt>
        </Pressable>
      </View>
      {mode === 'up' ? <Txt v="caption" muted style={styles.center}>Caregivers and clinicians sign up on the LYRA Care Dashboard.</Txt> : null}
    </View>
  );
}

function Account() {
  const s = useCloud();
  const [team, setTeam] = useState<CareMember[] | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CareMember['role']>('caregiver');
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);
  const load = useCallback(() => cloud.careTeam().then(setTeam), []);
  const net = useNetworkState();
  const netLabel = net.isInternetReachable === false || net.type === NetworkStateType.NONE ? 'Offline'
    : net.type === NetworkStateType.WIFI ? 'Wi-Fi' : net.type === NetworkStateType.CELLULAR ? 'Mobile data' : net.type === NetworkStateType.UNKNOWN ? 'Unknown' : 'Connected';
  useEffect(() => {
    let alive = true;
    if (s.patientId) void cloud.careTeam().then((t) => alive && setTeam(t));
    return () => {
      alive = false;
    };
  }, [s.patientId]);

  const invite = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setMsg('Enter a valid email address.');
    const err = await cloud.invite(email, role);
    setMsg(err ?? `Invited ${email.trim()}. They get access after they sign in to the LYRA dashboard and accept.`);
    if (!err) setEmail('');
    void load();
  };

  return (
    <>
      <Section title="Account">
        <Card>
          <KeyValue label="Signed in as" value={s.email ?? ''} />
          <Divider />
          <KeyValue label="Sync" value={CLOUD_STATE_LABEL[s.state]} />
          <Divider />
          <KeyValue label="Live updates" value={CHANNEL_LABEL[s.channel]} />
          <Divider />
          <KeyValue label="Connection" value={netLabel} />
          <Divider />
          <KeyValue label="Waiting to upload" value={String(s.pending)} />
          <Divider />
          <KeyValue label="Last sync" value={formatRelative(s.lastSyncAt)} />
          {s.error ? <Txt v="caption" muted accessibilityLiveRegion="polite">{s.error}</Txt> : null}
          {s.rejected ? <Button kind="secondary" label={`Retry ${s.rejected} refused record${s.rejected === 1 ? '' : 's'}`} onPress={cloud.retryRejected} /> : null}
          <Button kind="secondary" label="Sync now" onPress={() => void cloud.syncNow()} />
        </Card>
      </Section>

      {s.state !== 'not_patient' ? (
        <Section title="Care team">
          {team === null ? <EmptyCard>Loading…</EmptyCard> : team.length === 0 ? (
            <EmptyCard>Nobody can see your records yet.</EmptyCard>
          ) : team.map((m) => (
            <Card key={m.id}>
              <Txt v="h3">{m.invited_email}</Txt>
              <View style={styles.row}>
                <Badge label={m.role === 'clinician' ? 'Clinician' : 'Caregiver'} />
                <Badge label={m.status === 'active' ? 'Has access' : m.status === 'pending' ? 'Invitation sent' : 'Access removed'}
                  tone={m.status === 'active' ? 'success' : 'neutral'} />
              </View>
              {m.status !== 'revoked' ? (
                <Button kind="danger" label="Remove access" onPress={async () => {
                  setMsg(await cloud.revoke(m.id));
                  void load();
                }} />
              ) : null}
            </Card>
          ))}
          <Card>
            <Stack gap={space.md}>
              <Field label="Invite by email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
              <View style={styles.row}>
                <Chip label="Caregiver" selected={role === 'caregiver'} role="radio" onPress={() => setRole('caregiver')} />
                <Chip label="Clinician" selected={role === 'clinician'} role="radio" onPress={() => setRole('clinician')} />
              </View>
              <Txt v="caption" muted>
                Caregivers see your events and observations and can acknowledge alerts. Clinicians see your records and can
                add notes; their account must be verified by a LYRA administrator.
              </Txt>
              <Button label="Send invitation" onPress={() => void invite()} />
              {msg ? <Txt v="small" muted accessibilityLiveRegion="polite">{msg}</Txt> : null}
            </Stack>
          </Card>
        </Section>
      ) : null}

      <Section title="Testing">
        <Card>
          <View style={styles.setting}>
            <View style={styles.text}>
              <Txt v="h3">Upload demo alerts</Txt>
              <Txt v="caption" muted>Simulated pod alerts appear on the dashboard marked Demo. For testing only.</Txt>
            </View>
            <Toggle label="Upload demo alerts, marked as demo" value={s.syncDemoEvents} onValueChange={cloud.setSyncDemoEvents} />
          </View>
        </Card>
      </Section>

      <Button
        kind="secondary"
        label={confirmOut ? (s.pending ? `Sign out (${s.pending} records stay queued on this phone)` : 'Tap again to sign out') : 'Sign out'}
        onPress={() => (confirmOut ? void cloud.signOut() : setConfirmOut(true))}
      />
      <Button kind="danger" label="Delete account" onPress={() => setDeleting(true)} />
      <Sheet
        visible={deleting}
        onClose={() => { setDeleting(false); setTyped(''); }}
        title="Delete your account?"
        footer={
          <>
            <Button kind="danger" label={busy ? 'Deleting…' : 'Delete permanently'} disabled={typed !== 'DELETE' || busy}
              onPress={async () => {
                setBusy(true);
                const err = await cloud.deleteAccount();
                setBusy(false);
                if (err) setDeleteMsg(err);
                else setDeleting(false);
              }} />
            <Button kind="secondary" label="Cancel" onPress={() => { setDeleting(false); setTyped(''); }} />
          </>
        }
      >
        <Txt v="small">This permanently deletes your LYRA Cloud account{s.state === 'not_patient' ? '' : ', your patient record and everything uploaded to it'}. Your care team loses access at once. Records on this phone are kept.</Txt>
        <Txt v="small" style={{ fontWeight: '600' }}>This cannot be undone.</Txt>
        <Field label="Type DELETE to confirm" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
        {deleteMsg ? <Txt v="caption" muted accessibilityLiveRegion="polite">{deleteMsg}</Txt> : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  auth: { alignItems: 'center', gap: space.xl, width: '100%', maxWidth: 440, alignSelf: 'center', paddingTop: space.lg },
  tile: { width: 72, height: 72, borderRadius: radius.lg + 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 8px 24px rgba(16,16,20,0.10)' },
  titles: { gap: space.xs, alignItems: 'center' },
  center: { textAlign: 'center' },
  form: { gap: space.md, alignSelf: 'stretch' },
  pair: { flexDirection: 'row', gap: space.sm },
  forgot: { alignSelf: 'flex-end', paddingVertical: 2 },
  switch: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  setting: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  text: { flex: 1, gap: 2 },
});
