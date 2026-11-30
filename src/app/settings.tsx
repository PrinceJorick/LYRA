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

      <Section title="About">
        <Card>
          <KeyValue label="App" value="LYRA Companion" />
          <Divider />
          <KeyValue label="Version" value="0.1.0 (Demo)" />
          <Divider />
          <KeyValue label="Mode" value="Demo" />
        </Card>
        <Card>
          <NavRow title="Research scope and safety" onPress={() => router.push('/about')} />
        </Card>
      </Section>

      <Section title="Privacy">
        <Card>
          <Txt v="small">Demo records and preferences stay on this phone. Nothing is uploaded. Caregiver messages are simulated.</Txt>
        </Card>
      </Section>

      <SafetyNotice long />
    </Screen>
  );
}
