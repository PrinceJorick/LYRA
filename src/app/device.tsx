import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Battery, PodGraphic } from '../components/graphics';
import { ConnectionLink } from '../components/motion/ConnectionLink';
import { Button, Card, DemoBadge, Divider, KeyValue, Notice, Screen, Section, Txt } from '../components/ui';
import { deviceService, type DiscoveredPod } from '../services/device';
import { bleAvailable } from '../services/pod';
import { useApp } from '../state/AppState';
import { space } from '../theme/colors';
import { GROUP_GAP } from '../theme/metrics';
import { useTheme } from '../theme/useTheme';
import { formatRelative } from '../utils/format';

/** Connection flow: Disconnected → Scanning → Pairing → Connected. Real BLE in native builds; simulated in Expo Go and web. */
type Flow = 'disconnected' | 'scanning' | 'found' | 'pairing' | 'error';

const SPECS: { label: string; value: string }[] = [
  { label: 'Microcontroller', value: 'ESP32-S3-DevKitC-1-N8R8' },
  { label: 'sEMG sensor', value: 'MyoWare 2.0' },
  { label: 'IMU', value: 'Bosch BMI270' },
  { label: 'Battery', value: '3.7 V, 500 mAh LiPo' },
  { label: 'Charger', value: 'BQ24074' },
  { label: 'Regulator', value: 'TPS63031, 3.3 V' },
  { label: 'Fuel gauge', value: 'MAX17048' },
];

export default function Device() {
  const c = useTheme();
  const { device, setDevice } = useApp();
  const connected = device.connection === 'connected';
  const [flow, setFlow] = useState<Flow>('disconnected');
  const [pod, setPod] = useState<DiscoveredPod | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const demo = device.origin !== 'hardware';
  const fail = (e: unknown) => {
    if (!alive.current) return;
    setError(e instanceof Error ? e.message : '');
    setFlow('error');
  };
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
  }, []);

  const find = async () => {
    setError('');
    setFlow('scanning');
    try {
      const found = await deviceService.scan();
      if (!alive.current) return;
      setPod(found[0] ?? null);
      setFlow(found[0] ? 'found' : 'error');
    } catch (e) {
      fail(e);
    }
  };

  const pair = async () => {
    if (!pod) return;
    setFlow('pairing');
    setProgress(0);
    try {
      const reading = await deviceService.pair(pod.id, (p) => alive.current && setProgress(p));
      if (!alive.current) return;
      setDevice({ ...device, connection: 'connected', deviceId: pod.id, name: pod.name, batteryPercent: reading.batteryPercent, origin: reading.origin, lastSyncAt: reading.syncedAt });
      setFlow('disconnected');
    } catch (e) {
      fail(e);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    await deviceService.disconnect(device.deviceId);
    if (alive.current) {
      setDevice({ ...device, connection: 'disconnected' });
      setBusy(false);
    }
  };

  const sync = async () => {
    setBusy(true);
    try {
      const r = await deviceService.read(device.deviceId);
      if (alive.current) setDevice({ ...device, batteryPercent: r.batteryPercent, origin: r.origin, lastSyncAt: r.syncedAt });
    } catch (e) {
      console.warn('Pod sync failed:', e);
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const stateLabel = connected
    ? demo ? 'Connected (Demo)' : 'Connected'
    : { disconnected: 'Disconnected', scanning: 'Scanning…', found: 'Pod found', pairing: `Pairing… ${progress}%`, error: 'No pod found' }[flow];

  return (
    <Screen back title="Pod details">
      <View style={styles.hero}>
        {demo ? (
          <View style={styles.centred}>
            <DemoBadge label="Demo" />
          </View>
        ) : null}
        <PodGraphic size={140} connected={connected} />
        <View style={styles.status}>
          <ConnectionLink color={connected ? c.success : c.textMuted} connected={connected} />
          <Text style={[styles.statusText, { color: connected ? c.successText : c.textMuted }]} accessibilityLiveRegion="polite">
            {stateLabel}
          </Text>
        </View>
      </View>

      <Section title="Connection">
        <Card>
          {connected ? (
            <>
              <KeyValue label="Name" value={device.name} />
              <Divider />
              <KeyValue label="Device ID" value={device.deviceId} />
              <Divider />
              <View style={styles.battery}>
                <Txt v="small" muted>Battery</Txt>
                <Battery percent={device.batteryPercent} />
              </View>
              <Divider />
              <KeyValue label="Last sync" value={formatRelative(device.lastSyncAt)} />
            </>
          ) : flow === 'found' && pod ? (
            <>
              <Txt v="h3">{pod.name}</Txt>
              <Txt v="small" muted>{pod.id}</Txt>
            </>
          ) : flow === 'pairing' ? (
            <>
              <View style={[styles.track, { backgroundColor: c.inset }]}>
                <View style={[styles.fill, { width: `${progress}%`, backgroundColor: c.primaryFill }]} />
              </View>
              <Txt v="caption" muted>Pairing… {progress}%</Txt>
            </>
          ) : (
            <Txt muted>{flow === 'error' && error ? error : 'No pod connected.'}</Txt>
          )}
        </Card>

        {connected ? (
          <>
            <Button kind="secondary" label="Sync now" disabled={busy} onPress={sync} />
            <Button kind="danger" label="Disconnect" disabled={busy} onPress={disconnect} />
          </>
        ) : flow === 'found' ? (
          <Button label="Pair" onPress={pair} />
        ) : flow === 'error' ? (
          <Button label="Try again" onPress={find} />
        ) : (
          <Button label="Find pod" disabled={flow === 'scanning' || flow === 'pairing'} onPress={find} />
        )}
      </Section>

      <Section title="Hardware">
        <Card>
          {SPECS.map((s, i) => (
            <View key={s.label}>
              {i > 0 ? <Divider /> : null}
              <KeyValue label={s.label} value={s.value} />
            </View>
          ))}
        </Card>
        <Notice>
          {!bleAvailable
            ? 'Connection and battery are simulated. No Bluetooth is used.'
            : connected && demo
              ? 'Connected over Bluetooth. This pod sends simulated battery and event values (bench firmware, no sensors).'
              : 'Connects over Bluetooth to a nearby LYRA Pod.'}
        </Notice>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: GROUP_GAP },
  centred: { alignSelf: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  statusText: { fontSize: 15, fontWeight: '700' },
  battery: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.sm },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8 },
});
