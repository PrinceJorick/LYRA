import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Toggle } from '../components/common/Toggle';
import { Badge, Button, Card, Chip, Divider, EmptyCard, Field, KeyValue, Notice, Screen, Section, Stack, Txt } from '../components/ui';
import { cloud, CLOUD_STATE_LABEL, useCloud, type CareMember } from '../services/cloud';
import { space } from '../theme/colors';
import { formatRelative } from '../utils/format';

const CHANNEL_LABEL = { off: 'Not connected', connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting' } as const;

/** LYRA Cloud: patient sign-in, sync status, and who can see this patient's records (care team). */
export default function CloudScreen() {
  const s = useCloud();
  const signedIn = !!s.email;
  return (
    <Screen back title="LYRA Cloud" keyboard>
      {!cloud.configured ? (
        <Notice tone="warning">
          This build has no LYRA Cloud address (EXPO_PUBLIC_SUPABASE_URL). Everything stays on this phone and live alerts
          use the offline fallback only.
        </Notice>
      ) : signedIn ? <Account /> : <SignIn />}
      <Section title="How it works">
        <Card>
          <Txt v="small">
            Records are saved on this phone first. When you are signed in and online, alert events, observations, check-ins
            and pod status upload to LYRA Cloud, where only the people you invite can see them. Without a connection they
            wait here and upload later; nothing is lost if an upload fails.
          </Txt>
          <Txt v="small">
            A live alert reaches your care team’s dashboard only once it is uploaded. Uploaded is not the same as seen: the
            event shows Acknowledged when someone confirms it.
          </Txt>
        </Card>
      </Section>
    </Screen>
  );
}

function SignIn() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async () => {
    if (!email.trim() || password.length < 8) return setMsg('Enter your email and a password of at least 8 characters.');
    setBusy(true);
    setMsg(mode === 'in' ? await cloud.signIn(email, password) : await cloud.signUp(email, password, name || email.split('@')[0]));
    setBusy(false);
  };
  return (
    <Section title={mode === 'in' ? 'Sign in' : 'Create patient account'}>
      <Card>
        <Stack gap={space.md}>
          <View style={styles.row}>
            <Chip label="Sign in" selected={mode === 'in'} role="radio" onPress={() => setMode('in')} />
            <Chip label="New account" selected={mode === 'up'} role="radio" onPress={() => setMode('up')} />
          </View>
          {mode === 'up' ? <Field label="Your name" value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" /> : null}
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType={mode === 'in' ? 'password' : 'newPassword'} />
          {msg ? <Txt v="small" muted accessibilityLiveRegion="polite">{msg}</Txt> : null}
          <Button label={busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'} disabled={busy} onPress={() => void submit()} />
          {mode === 'up' ? (
            <Txt v="caption" muted>
              The phone app is for the person wearing the pod. Caregivers and clinicians create their accounts on the LYRA
              dashboard (web), then accept your invitation there.
            </Txt>
          ) : null}
        </Stack>
      </Card>
    </Section>
  );
}

function Account() {
  const s = useCloud();
  const [team, setTeam] = useState<CareMember[] | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CareMember['role']>('caregiver');
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);
  const load = useCallback(() => cloud.careTeam().then(setTeam), []);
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

      <Section title="Delete account">
        <Card>
          <Txt v="small">
            Permanently deletes your LYRA Cloud account{s.state === 'not_patient' ? '' : ', your patient record and everything uploaded to it'}.
            Your care team loses access at once. Records on this phone are kept. This cannot be undone.
          </Txt>
          <Button
            kind="danger"
            label={confirmDelete ? 'Tap again to delete permanently' : 'Delete account'}
            onPress={async () => {
              if (!confirmDelete) return setConfirmDelete(true);
              setDeleteMsg(await cloud.deleteAccount());
            }}
          />
          {deleteMsg ? <Txt v="caption" muted accessibilityLiveRegion="polite">{deleteMsg}</Txt> : null}
        </Card>
      </Section>

      <Button
        kind="secondary"
        label={confirmOut ? (s.pending ? `Sign out (${s.pending} records stay queued on this phone)` : 'Tap again to sign out') : 'Sign out'}
        onPress={() => (confirmOut ? void cloud.signOut() : setConfirmOut(true))}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  setting: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  text: { flex: 1, gap: 2 },
});
