import { router } from 'expo-router';
import { BatteryCharging, Bell, Bluetooth, Check } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { LyraNative } from '../../modules/lyra-native';
import { InfoButton } from '../components/common/Sheet';
import { LyraLogo } from '../components/graphics';
import { Button, Screen, Txt } from '../components/ui';
import { notificationService } from '../services/notifications';
import { livePod } from '../services/pod';
import { backgroundLink } from '../services/pod/background';
import { KEYS, saveJson } from '../services/storage';
import { radius, space } from '../theme/colors';
import { useTheme } from '../theme/useTheme';

type Step = 'welcome' | 'bluetooth' | 'battery' | 'notifications' | 'done';
// Battery optimisation exists on Android only.
const STEPS: Step[] = Platform.OS === 'android'
  ? ['welcome', 'bluetooth', 'battery', 'notifications', 'done']
  : ['welcome', 'bluetooth', 'notifications', 'done'];

const MAKER_TIP: Record<string, string> = {
  xiaomi: 'Xiaomi / HyperOS also: Settings → Apps → LYRA Companion → Battery saver → No restrictions, and turn on Autostart.',
  samsung: 'Samsung also: Settings → Battery → Background usage limits → Never sleeping apps → add LYRA Companion.',
};

/** First-run setup: keep the pod connected over Bluetooth, let it run in the background, allow notifications. */
export default function Onboarding() {
  const c = useTheme();
  const [i, setI] = useState(0);
  const [done, setDone] = useState<Partial<Record<Step, boolean>>>({});
  const step = STEPS[i];
  const next = () => (i < STEPS.length - 1 ? setI(i + 1) : finish());
  const finish = () => {
    void saveJson(KEYS.onboarding, true);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // Coming back from the system battery screen: re-check.
  const batteryOk = () => (Platform.OS === 'android' ? LyraNative?.batteryStatus().ignoringOptimizations ?? false : true);
  const [battery, setBattery] = useState(batteryOk);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setBattery(batteryOk()));
    return () => sub.remove();
  }, []);

  const allowBluetooth = async () => {
    const ok = await livePod.requestPermissions();
    if (ok) backgroundLink.setEnabled(true);
    setDone((d) => ({ ...d, bluetooth: ok }));
    if (ok) next();
  };
  const allowNotifications = async () => {
    const ok = await notificationService.requestLocalPermission();
    setDone((d) => ({ ...d, notifications: ok }));
    if (ok) next();
  };
  const maker = Platform.OS === 'android' ? LyraNative?.batteryStatus().manufacturer.toLowerCase() ?? '' : '';

  const page = {
    welcome: {
      icon: <LyraLogo size={44} />,
      title: 'Welcome to LYRA',
      body: 'Three quick steps so your pod stays connected and alerts reach you, even with the screen off.',
      action: <Button label="Start" onPress={next} />,
      info: null,
    },
    bluetooth: {
      icon: <Circle><Bluetooth size={28} color={c.primary} /></Circle>,
      title: 'Keep your pod connected',
      body: 'Allow Bluetooth so LYRA can stay linked to your pod in the background and reconnect on its own.',
      action: <Button label={done.bluetooth ? 'Allowed' : 'Allow Bluetooth'} onPress={() => void allowBluetooth()} />,
      info: (
        <InfoButton title="Background connection">
          <Txt v="small">{Platform.OS === 'android' ? 'While the pod is connected, LYRA shows a small “LYRA pod link active” notification. Android keeps apps with that notification running.' : 'iOS keeps the Bluetooth link and wakes LYRA for pod messages in the background.'}</Txt>
          <Txt v="small">No phone can promise an unbroken link: distance, a flat battery or turning Bluetooth off end it. LYRA shows when the link is down and reconnects when it can. You can change this in Settings → Connection & background.</Txt>
        </InfoButton>
      ),
    },
    battery: {
      icon: <Circle><BatteryCharging size={28} color={c.primary} /></Circle>,
      title: 'Let LYRA run unrestricted',
      body: battery ? 'Done: battery optimisation is off for LYRA.' : 'Battery optimisation can pause LYRA when the screen is off. Choose Allow on the next screen.',
      action: battery ? <Button label="Continue" onPress={next} /> : (
        <Button label="Turn off battery optimisation" onPress={() => { if (!LyraNative?.requestIgnoreBatteryOptimizations?.()) LyraNative?.openBatterySettings(); }} />
      ),
      info: MAKER_TIP[maker] ? <InfoButton title="One more step on this phone"><Txt v="small">{MAKER_TIP[maker]}</Txt></InfoButton> : null,
    },
    notifications: {
      icon: <Circle><Bell size={28} color={c.primary} /></Circle>,
      title: 'Allow notifications',
      body: 'So you can cancel a possible-event alert, and see the pod link, when LYRA is in the background.',
      action: <Button label={done.notifications ? 'Allowed' : 'Allow notifications'} onPress={() => void allowNotifications()} />,
      info: null,
    },
    done: {
      icon: <Circle><Check size={28} color={c.successText} /></Circle>,
      title: 'You’re set',
      body: 'Connect your pod from Home → Pod details when it is nearby.',
      action: <Button label="Finish" onPress={finish} />,
      info: null,
    },
  }[step];

  return (
    <Screen scroll={false} contentStyle={styles.fill} footer={
      step !== 'welcome' && step !== 'done' ? <Button kind="secondary" label="Skip for now" onPress={next} /> : undefined
    }>
      <View style={styles.dots} accessibilityLabel={`Step ${i + 1} of ${STEPS.length}`}>
        {STEPS.map((s, k) => <View key={s} style={[styles.dot, { backgroundColor: k <= i ? c.primaryFill : c.inset, width: k === i ? 24 : 8 }]} />)}
      </View>
      <Animated.View key={step} entering={FadeInRight.duration(260)} exiting={FadeOutLeft.duration(160)} style={styles.page}>
        {page.icon}
        <Txt v="title" style={styles.center} accessibilityRole="header">{page.title}</Txt>
        <Txt muted style={styles.center}>{page.body}</Txt>
        <View style={styles.action}>{page.action}</View>
        {page.info}
      </Animated.View>
    </Screen>
  );
}

function Circle({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  return <View style={[styles.circle, { backgroundColor: c.tint }]}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, alignSelf: 'center', marginBottom: space.xxxl },
  dot: { height: 8, borderRadius: 4 },
  page: { alignItems: 'center', gap: space.lg, width: '100%', maxWidth: 420, alignSelf: 'center' },
  center: { textAlign: 'center' },
  action: { alignSelf: 'stretch', marginTop: space.sm },
  circle: { width: 72, height: 72, borderRadius: radius.lg + 16, alignItems: 'center', justifyContent: 'center' },
});
