import { router } from 'expo-router';
import { Minus, Phone, Plus, UserPlus } from 'lucide-react-native';
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Toggle } from '../../components/common/Toggle';
import { RollingNumber } from '../../components/common/RollingNumber';
import { Button, Card, Divider, EmptyCard, Notice, Screen, Section, Txt } from '../../components/ui';
import { sortNewestFirst } from '../../services/events';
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
                <Txt v="small" muted>{cg.relationship || 'Contact'} · {cg.phone}</Txt>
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
        <Button kind="secondary" label="Add contact" icon={<UserPlus size={18} color={c.accentInk} />} onPress={() => router.push('/caregiver')} />
      </Section>

      <Section title="Simulated message">
        <Card>
          <Txt v="caption" muted>Simulated. Not sent.</Txt>
          {last?.notification ? (
            <>
              <Txt v="caption" muted>{formatDateTime(last.notification.at, true)} · {last.id}</Txt>
              <View style={[styles.bubble, { backgroundColor: c.inset }]}>
                <Txt v="small">LYRA (demo): possible event detected. Please check on the wearer. Not a diagnosis.</Txt>
              </View>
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

      <Section title="Alert settings">
        <Card>
          <View style={styles.setting}>
            <View style={styles.settingText}>
              <Txt v="h3">Caregiver message</Txt>
              <Txt v="caption" muted>Simulated, sent if the alert is not cancelled</Txt>
            </View>
            <Toggle
              label="Simulate a caregiver message when the countdown ends"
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
              icon={<Minus size={18} color={c.primary} />}
            />
            <RollingNumber value={prefs.countdownSeconds} size={22} width={52} suffix="s" />
            <Stepper
              label="Longer"
              disabled={prefs.countdownSeconds >= 10}
              onPress={() => setPrefs({ countdownSeconds: prefs.countdownSeconds + 1 })}
              icon={<Plus size={18} color={c.primary} />}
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
      style={[styles.stepper, { backgroundColor: c.tint, opacity: disabled ? 0.4 : 1 }]}
    >
      {icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  contact: { gap: 2 },
  pair: { flexDirection: 'row', gap: space.sm },
  half: { flex: 1 },
  bubble: { borderRadius: 16, padding: space.md },
  plan: {
    minHeight: 140, fontSize: 16, lineHeight: 22, textAlignVertical: 'top',
    borderWidth: 1, borderRadius: radius.md, padding: space.md,
  },
  setting: { flexDirection: 'row', alignItems: 'center', gap: GROUP_GAP, minHeight: 48 },
  settingText: { flex: 1, gap: 2 },
  stepper: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
});
