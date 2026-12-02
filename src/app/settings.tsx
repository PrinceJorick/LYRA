import { router } from 'expo-router';
import { Bluetooth, Bot, Cloud, Info, ShieldCheck } from 'lucide-react-native';
import React from 'react';
import { InfoButton } from '../components/common/Sheet';
import { Segmented } from '../components/common/Segmented';
import { useThemeTransition } from '../components/common/ThemeTransition';
import { Card, Divider, KeyValue, NavRow, Screen, Section, Txt } from '../components/ui';
import { SAFETY_LONG } from '../services/safety';
import { useApp } from '../state/AppState';
import { useTheme } from '../theme/useTheme';
import type { ThemeMode } from '../types';

const MODES = [
  { value: 'system' as ThemeMode, label: 'System' },
  { value: 'light' as ThemeMode, label: 'Light' },
  { value: 'dark' as ThemeMode, label: 'Dark' },
];

export default function Settings() {
  const c = useTheme();
  const { themeMode } = useApp();
  const { switchTheme } = useThemeTransition();
  const icon = (I: typeof Cloud) => <I size={20} color={c.primary} />;
  return (
    <Screen back title="Settings">
      <Section title="Appearance">
        <Card>
          {/* No origin: Settings cross-fades; the circle reveal belongs to the sun/moon button. */}
          <Segmented options={MODES} value={themeMode} onChange={(m) => switchTheme(m)} accessibilityLabel="Theme" />
          <Txt v="caption" muted>System follows your phone.</Txt>
        </Card>
      </Section>

      <Section title="Connection">
        <Card>
          <NavRow left={icon(Cloud)} title="LYRA Cloud" subtitle="Account, sync, care team" onPress={() => router.push('/cloud')} />
          <Divider />
          <NavRow left={icon(Bluetooth)} title="Connection & background" subtitle="Keep the pod connected" onPress={() => router.push('/background')} />
          <Divider />
          <NavRow left={icon(Bot)} title="On-device AI" subtitle="Gemma 4 for the assistant" onPress={() => router.push('/ai')} />
        </Card>
      </Section>

      <Section title="About">
        <Card>
          <KeyValue label="Version" value="0.4.1" />
          <Divider />
          <NavRow left={icon(ShieldCheck)} title="Scope and safety" onPress={() => router.push('/about')} />
          <Divider />
          <NavRow left={icon(Info)} title="Show setup again" subtitle="Bluetooth, battery, notifications" onPress={() => router.push('/onboarding')} />
        </Card>
        <InfoButton title="Privacy" label="Privacy">
          <Txt v="small">Records, contacts and preferences are stored on this phone.</Txt>
          <Txt v="small">If you sign in to LYRA Cloud, alert events, observations, check-ins and pod status upload and are visible only to you and the people you invite. Raw sensor signals and your contacts never upload.</Txt>
          <Txt v="small">Offline SMS goes from your own SIM straight to your contacts. The on-device AI runs on this phone; nothing you ask it leaves the phone.</Txt>
        </InfoButton>
      </Section>

      <Txt v="caption" muted>{SAFETY_LONG}</Txt>
    </Screen>
  );
}
