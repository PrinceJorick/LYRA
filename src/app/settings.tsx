import { router } from 'expo-router';
import React from 'react';
import { Segmented } from '../components/common/Segmented';
import { useThemeTransition } from '../components/common/ThemeTransition';
import { Card, Divider, KeyValue, NavRow, SafetyNotice, Screen, Section, Txt } from '../components/ui';
import { useApp } from '../state/AppState';
import type { ThemeMode } from '../types';

const MODES = [
  { value: 'system' as ThemeMode, label: 'System' },
  { value: 'light' as ThemeMode, label: 'Light' },
  { value: 'dark' as ThemeMode, label: 'Dark' },
];

export default function Settings() {
  const { themeMode } = useApp();
  const { switchTheme } = useThemeTransition();
  return (
    <Screen back title="Settings">
      <Section title="Appearance">
        <Card>
          <Segmented options={MODES} value={themeMode} onChange={switchTheme} accessibilityLabel="Theme" />
        </Card>
      </Section>

      <Section title="Connection">
        <Card>
          <NavRow title="LYRA Cloud and care team" onPress={() => router.push('/cloud')} />
          <Divider />
          <NavRow title="Connection & background" onPress={() => router.push('/background')} />
        </Card>
      </Section>

      <Section title="About">
        <Card>
          <KeyValue label="App" value="LYRA Companion" />
          <Divider />
          <KeyValue label="Version" value="0.3.0" />
          <Divider />
          <KeyValue label="Mode" value="Demo data + live pod + LYRA Cloud" />
        </Card>
        <Card>
          <NavRow title="Scope and safety" onPress={() => router.push('/about')} />
        </Card>
      </Section>

      <Section title="Privacy">
        <Card>
          <Txt v="small">Records, contacts and preferences are stored on this phone. If you sign in to LYRA Cloud, alert events, observations, check-ins and pod status are uploaded and visible only to you and the people you invite; raw sensor signals and your contacts never upload. Offline SMS goes from your own SIM straight to your contacts. Demo data never leaves the phone unless you turn on demo uploads for testing.</Txt>
        </Card>
      </Section>

      <SafetyNotice long />
    </Screen>
  );
}
