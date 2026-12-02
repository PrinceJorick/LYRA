import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { LyraNative } from '../../modules/lyra-native';
import { InfoButton } from '../components/common/Sheet';
import { Toggle } from '../components/common/Toggle';
import { Badge, Button, Card, Divider, Screen, Section, Txt } from '../components/ui';
import { notificationService } from '../services/notifications';
import { backgroundLink, useBackgroundLink } from '../services/pod/background';
import { space } from '../theme/colors';

// Extra steps some Android makers need on top of the standard battery setting (dontkillmyapp.com lists more).
const MAKER_TIPS: Record<string, string> = {
  xiaomi: 'Xiaomi / HyperOS: Settings → Apps → LYRA Companion → Battery saver → No restrictions, and turn on Autostart. In Recents, long-press LYRA and lock it.',
  samsung: 'Samsung: Settings → Battery → Background usage limits → Never sleeping apps → add LYRA Companion.',
  huawei: 'Huawei: Settings → Battery → App launch → LYRA Companion → Manage manually, all three on.',
  oneplus: 'OnePlus: Settings → Battery → Battery optimisation → LYRA Companion → Don\'t optimise.',
  oppo: 'OPPO / realme: Settings → Battery → LYRA Companion → Allow background activity.',
  vivo: 'vivo: Settings → Battery → Background power consumption → LYRA Companion → Allow.',
};

/** Settings → Connection & background: keep the pod link when LYRA is not on screen, and what the phone allows. */
export default function BackgroundScreen() {
  const enabled = useBackgroundLink();
  const [battery, setBattery] = useState(() => (Platform.OS === 'android' ? LyraNative?.batteryStatus() ?? null : null));
  const [notifyMsg, setNotifyMsg] = useState<string | null>(null);
  // Coming back from system settings: show the new state.
  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'android') setBattery(LyraNative?.batteryStatus() ?? null);
  }, []));
  const tip = battery ? MAKER_TIPS[battery.manufacturer.toLowerCase()] : undefined;

  const toggle = async (v: boolean) => {
    if (v) {
      const ok = await notificationService.requestLocalPermission();
      setNotifyMsg(ok ? null : 'Notifications are off: Android hides the connection notice and possible-event alerts while LYRA is in the background.');
    }
    backgroundLink.setEnabled(v);
  };

  return (
    <Screen back title="Connection & background">
      <InfoButton title="What can still end the link" label="Limits">
        <Txt v="small">No phone can promise an uninterrupted Bluetooth link. Distance, a flat pod or phone battery, Bluetooth turned off, a force-stop, a phone restart and some battery savers end it. LYRA shows when the link is down.</Txt>
        <Txt v="small">• Screen off or app in the background: the link stays{Platform.OS === 'android' ? ' (with the notification)' : ''}.</Txt>
        <Txt v="small">• Pod out of range or off: LYRA keeps trying to reconnect{enabled ? ', without a limit' : ' 5 times'}.</Txt>
        <Txt v="small">• Bluetooth off and on again: LYRA reconnects.</Txt>
        <Txt v="small">• App swiped away{Platform.OS === 'android' ? ' or force-stopped' : ''}, or phone restarted: the link ends until you open LYRA.</Txt>
      </InfoButton>

      <Section title="Pod link">
        <Card>
          <View style={styles.setting}>
            <View style={styles.text}>
              <Txt v="h3">Keep connected in the background</Txt>
              <Txt v="caption" muted>Reconnects on its own{Platform.OS === 'android' ? '; shows a small notification while linked' : ''}.</Txt>
            </View>
            <Toggle label="Keep the pod connected in the background" value={enabled} onValueChange={(v) => void toggle(v)} />
          </View>
          {notifyMsg ? <Txt v="caption" muted accessibilityLiveRegion="polite">{notifyMsg}</Txt> : null}
          {Platform.OS === 'android' && !LyraNative ? <Txt v="caption" muted>This build has no background service (needs the LYRA APK, not Expo Go).</Txt> : null}
        </Card>
      </Section>

      {Platform.OS === 'android' && battery ? (
        <Section title="Android settings">
          <Card>
            <View style={styles.setting}>
              <View style={styles.text}>
                <Txt v="h3">Battery optimisation</Txt>
                <Txt v="caption" muted>Set LYRA to Unrestricted.</Txt>
              </View>
              <Badge label={battery.ignoringOptimizations ? 'Unrestricted' : 'Optimised'} tone={battery.ignoringOptimizations ? 'success' : 'warning'} />
            </View>
            {!battery.ignoringOptimizations ? (
              <Button label="Turn off battery optimisation" onPress={() => { if (!LyraNative?.requestIgnoreBatteryOptimizations?.()) LyraNative?.openBatterySettings(); }} />
            ) : null}
            <Divider />
            <Txt v="h3">Notifications</Txt>
            <Txt v="caption" muted>For alerts while LYRA is in the background.</Txt>
            <Button kind="secondary" label="Open LYRA app settings" onPress={() => LyraNative?.openAppSettings()} />
            {tip ? <InfoButton title={`${battery.manufacturer} phones`} label={`${battery.manufacturer} steps`}><Txt v="small">{tip}</Txt></InfoButton> : null}
          </Card>
        </Section>
      ) : null}

    </Screen>
  );
}

const styles = StyleSheet.create({
  setting: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  text: { flex: 1, gap: 2 },
});
