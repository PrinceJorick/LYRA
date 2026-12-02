import { router } from 'expo-router';
import { ChevronRight, Minus, Phone, Plus, UserPlus } from 'lucide-react-native';
import React, { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Toggle } from '../../components/common/Toggle';
import { RollingNumber } from '../../components/common/RollingNumber';
import { NotificationStatus } from '../../components/NotificationStatus';
import { Badge, Button, Card, Chip, Divider, EmptyCard, Notice, Screen, Section, Txt } from '../../components/ui';
import { sortNewestFirst } from '../../services/events';
import { FIRST_AID, FIRST_AID_SOURCE } from '../../services/safety';
import { CLOUD_STATE_LABEL, useCloud } from '../../services/cloud';
import { formatPhone, simSms } from '../../services/notifications';
import { useApp } from '../../state/AppState';
import { radius, space, TOUCH } from '../../theme/colors';
import { GROUP_GAP } from '../../theme/metrics';
import { useTheme } from '../../theme/useTheme';
import { formatDateTime } from '../../utils/format';

export default function Care() {
  const c = useTheme();
  const { caregivers, prefs, setPrefs, events, actionPlan, setActionPlan } = useApp();
  const last = sortNewestFirst(events).find((e) => e.notification);
  const [plan, setPlan] = useState(actionPlan);
  const [dial, setDial] = useState<string | null>(null);
  const [consenting, setConsenting] = useState(false);
  const [smsNote, setSmsNote] = useState<string | null>(null);
  const cloudSnap = useCloud();
  const sims = simSms.status()?.subscriptions ?? [];
  const turnOnSms = async () => {
    setConsenting(false);
    if (!(await simSms.requestPermissions())) return setSmsNote('SMS permission was not given, so offline SMS stays off.');
    setSmsNote(simSms.blocker());
    setPrefs({ simSmsEnabled: true, simSmsConsentAt: Date.now() });
  };
  const recipients = caregivers.filter((cg) => cg.notify && !cg.sample);

  const call = (phone: string) => {
    const tel = `tel:${phone.replace(/[^\d+]/g, '')}`;
    Linking.openURL(tel).catch(() => setDial('Calling is not available on this device.'));
  };

  return (
    <Screen top title="Care">
      <Notice tone="warning">LYRA does not contact emergency services. In an emergency, call your local number.</Notice>

      <Section title="Emergency contacts">
        {caregivers.length === 0 ? (
          <EmptyCard>No contacts yet.</EmptyCard>
        ) : (
          caregivers.map((cg) => (
            <Card key={cg.id}>
              <View style={styles.contact}>
                <Txt v="h3">{cg.name}</Txt>
                <Txt v="small" muted>{cg.relationship || 'Contact'} · {formatPhone(cg.phone)}</Txt>
                <View style={styles.badges}>
                  {cg.primary ? <Badge label="Primary" /> : null}
                  {cg.sample ? <Badge label="Sample: never messaged" tone="warning" /> : (
                    <Badge label={cg.notify ? 'Alert SMS on' : 'Alert SMS off'} tone={cg.notify ? 'success' : 'neutral'} />
                  )}
                </View>
              </View>
              <View style={styles.pair}>
                <View style={styles.half}>
                  <Button label="Call" icon={<Phone size={16} color={c.onPrimary} />} onPress={() => call(cg.phone)} />
                </View>
                <View style={styles.half}>
                  <Button kind="secondary" label="Edit" onPress={() => router.push({ pathname: '/caregiver', params: { id: cg.id } })} />
                </View>
              </View>
            </Card>
          ))
        )}
        {dial ? <Txt v="caption" muted accessibilityLiveRegion="polite">{dial}</Txt> : null}
        <Button kind="secondary" label="Add contact" icon={<UserPlus size={18} color={c.text} />} onPress={() => router.push('/caregiver')} />
      </Section>

      <Section title="Caregiver messages">
        <Card>
          {last?.notification ? (
            <>
              <Txt v="caption" muted>
                {last.notification.mode === 'demo' ? 'Demo pod · simulated, not sent' : 'Live pod'} · {formatDateTime(last.notification.at, true)} · {last.id}
              </Txt>
              {last.notification.mode === 'demo' ? (
                <View style={[styles.bubble, { backgroundColor: c.inset }]}>
                  <Txt v="small">LYRA (demo): possible event detected. Please check on the wearer. Not a diagnosis.</Txt>
                </View>
              ) : (
                <NotificationStatus result={last.notification} />
              )}
            </>
          ) : (
            <Txt muted>None yet. Use Simulate alert on Home and let the countdown finish.</Txt>
          )}
        </Card>
      </Section>

      <Section title="Action plan">
        <Card>
          <TextInput
            value={plan}
            onChangeText={setPlan}
            onBlur={() => setActionPlan(plan)}
            multiline
            placeholder="Steps for the person caring for the wearer"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Action plan"
            style={[styles.plan, { color: c.text, borderColor: c.divider, backgroundColor: c.surface }]}
          />
          <Txt v="caption" muted>Saved on this phone when you leave the field.</Txt>
        </Card>
      </Section>

      <Section title="Seizure first aid">
        <Card>
          {FIRST_AID.map((line) => <Txt key={line} v="small">• {line}</Txt>)}
          <Txt v="caption" muted>{FIRST_AID_SOURCE}</Txt>
        </Card>
      </Section>

      <Section title="Alert settings">
        <Card>
          <Pressable accessibilityRole="button" accessibilityLabel="LYRA Cloud settings" onPress={() => router.push('/cloud')} style={styles.setting}>
            <View style={styles.settingText}>
              <Txt v="h3">LYRA Cloud</Txt>
              <Txt v="caption" muted>
                {cloudSnap.patientId && cloudSnap.state !== 'signed_out'
                  ? `${CLOUD_STATE_LABEL[cloudSnap.state]}. Live alerts go to your care team's dashboard; no SMS.`
                  : `${CLOUD_STATE_LABEL[cloudSnap.state]}. Sign in so your care team sees live alerts.`}
              </Txt>
            </View>
            <ChevronRight size={18} color={c.textMuted} />
          </Pressable>
          <Divider />
          {Platform.OS === 'android' ? (
            <>
              <View style={styles.setting}>
                <View style={styles.settingText}>
                  <Txt v="h3">Offline SMS fallback</Txt>
                  <Txt v="caption" muted>
                    {!simSms.supported ? 'Needs the LYRA app build (not Expo Go)'
                      : prefs.simSmsEnabled ? `SMS from this phone's SIM to ${recipients.length} contact${recipients.length === 1 ? '' : 's'}, only when a live alert cannot reach LYRA Cloud`
                        : 'Off. When on, live alerts that cannot reach LYRA Cloud are texted from this phone'}
                  </Txt>
                </View>
                <Toggle
                  label="Send SMS from this phone's SIM when a live alert cannot reach LYRA Cloud"
                  value={prefs.simSmsEnabled}
                  onValueChange={(v) => (!v ? setPrefs({ simSmsEnabled: false, simSmsConsentAt: null })
                    : simSms.supported ? setConsenting(true) : setSmsNote('This build cannot send SMS. Install the LYRA APK.'))}
                />
              </View>
              {consenting && !prefs.simSmsEnabled ? (
                <View style={styles.consent}>
                  <Txt v="small">
                    When a live pod alert is not cancelled and this phone cannot reach LYRA Cloud within 20 seconds, LYRA sends
                    an SMS from this phone’s SIM to every contact with Alert SMS on. Your carrier’s SMS charges and plan limits
                    apply. It needs mobile signal; it can fail or arrive late, and the detector can raise false alarms. LYRA
                    never contacts emergency services. Android will ask to allow SMS and phone status.
                  </Txt>
                  <Txt v="caption" muted>Tell your contacts before you turn this on.</Txt>
                  <View style={styles.pair}>
                    <View style={styles.half}>
                      <Button label="I agree, turn on" onPress={() => void turnOnSms()} />
                    </View>
                    <View style={styles.half}>
                      <Button kind="secondary" label="Not now" onPress={() => setConsenting(false)} />
                    </View>
                  </View>
                </View>
              ) : null}
              {smsNote ? <Txt v="caption" muted accessibilityLiveRegion="polite">{smsNote}</Txt> : null}
              {prefs.simSmsEnabled && sims.length > 1 ? (
                <View style={styles.sims}>
                  <Txt v="caption" muted>Send from</Txt>
                  <View style={styles.badges}>
                    {[{ id: null as number | null, label: 'Default SMS SIM' }, ...sims.map((x) => ({ id: x.id as number | null, label: `SIM ${x.slot + 1}${x.carrier ? ` · ${x.carrier}` : ''}` }))].map((o) => (
                      <Chip key={String(o.id)} label={o.label} selected={prefs.simSubscriptionId === o.id} role="radio" onPress={() => setPrefs({ simSubscriptionId: o.id })} />
                    ))}
                  </View>
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.settingText}>
              <Txt v="h3">When there is no connection</Txt>
              <Txt v="caption" muted>
                iOS does not let apps send SMS on their own. If a live alert cannot reach LYRA Cloud, you get a notification and
                a button that opens Messages with the alert filled in; you press send.
              </Txt>
            </View>
          )}
          <Divider />
          <View style={styles.setting}>
            <View style={styles.settingText}>
              <Txt v="h3">Vibrate during alerts</Txt>
              <Txt v="caption" muted>Strong pulses, then a tap each second</Txt>
            </View>
            <Toggle label="Vibrate during possible-event alerts" value={prefs.vibrateOnAlert} onValueChange={(v) => setPrefs({ vibrateOnAlert: v })} />
          </View>
          <Divider />
          <View style={styles.setting}>
            <View style={styles.settingText}>
              <Txt v="h3">Demo caregiver message</Txt>
              <Txt v="caption" muted>Simulated preview for demo alerts; never sent</Txt>
            </View>
            <Toggle
              label="Simulate a caregiver message when a demo countdown ends"
              value={prefs.notifyOnTimeout}
              onValueChange={(v) => setPrefs({ notifyOnTimeout: v })}
            />
          </View>
          <Divider />
          <View style={styles.setting}>
            <View style={styles.settingText}>
              <Txt v="h3">Countdown</Txt>
              <Txt v="caption" muted>7 to 10 seconds</Txt>
            </View>
            <Stepper
              label="Shorter"
              disabled={prefs.countdownSeconds <= 7}
              onPress={() => setPrefs({ countdownSeconds: prefs.countdownSeconds - 1 })}
              icon={<Minus size={18} color={c.text} />}
            />
            <RollingNumber value={prefs.countdownSeconds} size={22} width={52} suffix="s" />
            <Stepper
              label="Longer"
              disabled={prefs.countdownSeconds >= 10}
              onPress={() => setPrefs({ countdownSeconds: prefs.countdownSeconds + 1 })}
              icon={<Plus size={18} color={c.text} />}
            />
          </View>
        </Card>
      </Section>
    </Screen>
  );
}

function Stepper({ label, onPress, disabled, icon }: { label: string; onPress: () => void; disabled: boolean; icon: React.ReactNode }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={[styles.stepper, { backgroundColor: c.inset, opacity: disabled ? 0.4 : 1 }]}
    >
      {icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  contact: { gap: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  consent: { gap: space.sm, paddingVertical: space.sm },
  pair: { flexDirection: 'row', gap: space.sm },
  half: { flex: 1 },
  bubble: { borderRadius: 16, padding: space.md },
  plan: {
    minHeight: 140, fontSize: 16, lineHeight: 22, textAlignVertical: 'top',
    borderWidth: 1, borderRadius: radius.md, padding: space.md,
  },
  setting: { flexDirection: 'row', alignItems: 'center', gap: GROUP_GAP, minHeight: 48 },
  sims: { gap: space.xs },
  settingText: { flex: 1, gap: 2 },
  stepper: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
});
