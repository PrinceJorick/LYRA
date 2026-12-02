import { router } from 'expo-router';
import { Bluetooth, Bot, Cloud, Info, ShieldCheck } from 'lucide-react-native';
import React, { useState } from 'react';
import { InfoButton, Sheet } from '../components/common/Sheet';
import { Segmented } from '../components/common/Segmented';
import { useThemeTransition } from '../components/common/ThemeTransition';
import { Button, Card, Divider, KeyValue, NavRow, Screen, Section, Txt } from '../components/ui';
import { cloud } from '../services/cloud';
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
  const { themeMode, resetDemo } = useApp();
  const [resetting, setResetting] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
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
          <KeyValue label="Version" value="0.4.2" />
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

      <Section title="Demo">
        <Card>
          <Txt v="small" muted>Sample history: Nov 26 – Dec 3, 2026.</Txt>
          <Button kind="secondary" label="Reset demo data" onPress={() => setResetting(true)} />
          {resetMsg ? <Txt v="caption" muted accessibilityLiveRegion="polite">{resetMsg}</Txt> : null}
        </Card>
      </Section>
      <Sheet
        visible={resetting}
        onClose={() => setResetting(false)}
        title="Reset demo data?"
        footer={
          <>
            <Button label="Reset" onPress={async () => {
              setResetting(false);
              resetDemo();
              const err = await cloud.resetDemo();
              setResetMsg(err ? `On this phone: reset. LYRA Cloud: ${err}` : cloud.isDemo() ? 'Reset on this phone and in LYRA Cloud.' : 'Reset on this phone.');
            }} />
            <Button kind="secondary" label="Cancel" onPress={() => setResetting(false)} />
          </>
        }
      >
        <Txt v="small">History, check-ins and the action plan go back to the fixed sample data (Nov 26 – Dec 3, 2026). Alerts you made while testing are removed from this phone.</Txt>
        <Txt v="small">Contacts and settings are kept. Signed in with a demo account, the demo record in LYRA Cloud is reset too. For demonstrations only.</Txt>
      </Sheet>

      <Txt v="caption" muted>{SAFETY_LONG}</Txt>
    </Screen>
  );
}
