import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Battery, PodGraphic } from '../components/graphics';
import { ConnectionLink } from '../components/motion/ConnectionLink';
import { Badge, Button, Card, DemoBadge, Divider, KeyValue, Notice, Screen, Section, Txt } from '../components/ui';
import { deviceService, type DiscoveredPod } from '../services/device';
import { isLiveConnected, livePod, POD_HOST, useLivePod, wifiOnly, type LinkState, type LiveSnapshot } from '../services/pod';
import { useApp } from '../state/AppState';
import { space } from '../theme/colors';
import { GROUP_GAP } from '../theme/metrics';
import { useTheme } from '../theme/useTheme';
import { formatRelative } from '../utils/format';
import { usePhoneDetector } from '../services/detector';

/** Demo pod flow (no Bluetooth): Disconnected → Scanning → Pairing → Connected. The live pod uses services/pod/blePodLink. */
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

const LIVE_LABEL: Record<LinkState, string> = {
  idle: 'Not connected', unsupported: 'Bluetooth unavailable', bluetooth_off: 'Bluetooth off',
  permission_required: 'Permission required', scanning: 'Scanning…', found: 'Pod found', connecting: 'Connecting…',
  discovering: 'Discovering services…', connected: 'Connected', streaming: 'Streaming', reconnecting: 'Reconnecting…', error: 'Connection problem',
};

export default function Device() {
  const c = useTheme();
  const { device, setDevice } = useApp();
  const live = useLivePod();
  const liveOn = isLiveConnected(live);
  const demoConnected = device.connection === 'connected';
  const connected = liveOn || demoConnected;
  const [flow, setFlow] = useState<Flow>('disconnected');
  const [pod, setPod] = useState<DiscoveredPod | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
  }, []);

  const find = async () => {
    setFlow('scanning');
    try {
      const found = await deviceService.scan();
      if (!alive.current) return;
      setPod(found[0] ?? null);
      setFlow(found[0] ? 'found' : 'error');
    } catch {
      if (alive.current) setFlow('error');
    }
  };

  const pair = async () => {
    if (!pod) return;
    setFlow('pairing');
    setProgress(0);
    try {
      const reading = await deviceService.pair(pod.id, (p) => alive.current && setProgress(p));
      if (!alive.current) return;
      setDevice({ ...device, connection: 'connected', deviceId: pod.id, name: pod.name, batteryPercent: reading.batteryPercent, lastSyncAt: reading.syncedAt });
      setFlow('disconnected');
    } catch {
      if (alive.current) setFlow('error');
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
    const r = await deviceService.read(device.deviceId);
    if (alive.current) {
      setDevice({ ...device, batteryPercent: r.batteryPercent, lastSyncAt: r.syncedAt });
      setBusy(false);
    }
  };

  const stateLabel = liveOn
    ? `${LIVE_LABEL[live.state]} (Live)`
    : demoConnected
      ? 'Connected (Demo)'
      : { disconnected: 'Disconnected', scanning: 'Scanning…', found: 'Pod found', pairing: `Pairing… ${progress}%`, error: 'No pod found' }[flow];

  return (
    <Screen back title="Pod details">
      <View style={styles.hero}>
        <View style={styles.centred}>
          {liveOn ? <Badge label="LIVE DEVICE" tone="success" /> : <DemoBadge label="DEMO MODE" />}
        </View>
        <PodGraphic size={140} connected={connected} />
        <View style={styles.status}>
          <ConnectionLink color={connected ? c.success : c.textMuted} connected={connected} />
          <Text style={[styles.statusText, { color: connected ? c.successText : c.textMuted }]} accessibilityLiveRegion="polite">
            {stateLabel}
          </Text>
        </View>
      </View>

      <LivePodSection live={live} />

      <Section title="Demo pod">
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
            <Txt muted>No demo pod connected.</Txt>
          )}
        </Card>

        {demoConnected ? (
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
        <Notice>The demo pod is simulated (no Bluetooth). The live pod section shows only what the real pod sends over Bluetooth.</Notice>
      </Section>
    </Screen>
  );
}

const QUALITY_TEXT: Record<string, string> = {
  VALID: 'OK', DEGRADED: 'Degraded', INVALID: 'Read errors', MISSING: 'Not available', UNSYNCHRONIZED: 'Clock mismatch',
};

const fix = (v: number, d = 2) => (v >= 0 ? ' ' : '') + v.toFixed(d);

/** The real pod over Bluetooth (Wi-Fi in Expo Go and web): state, what it reports, and the controls for each state. */
function LivePodSection({ live }: { live: LiveSnapshot }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (live.state !== 'streaming' && live.state !== 'connected') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live.state]);
  const run = (f: () => Promise<unknown>) => () => void f().catch((e: unknown) => console.warn('Live pod:', e));
  const age = live.lastSampleAt ? (now - live.lastSampleAt) / 1000 : null;
  const stalled = live.state === 'streaming' && age !== null && age > 2;
  const battery = live.info?.fuelGaugePresent && live.status && live.status.batteryMv > 0 ? live.status : null;
  const s = live.lastSample;
  const busy = ['scanning', 'connecting', 'discovering', 'reconnecting'].includes(live.state);

  return (
    <Section title={wifiOnly ? 'Live pod (Wi-Fi)' : 'Live pod (Bluetooth)'}>
      <Card>
        <KeyValue label="State" value={stalled ? `No data for ${Math.round(age!)} s` : LIVE_LABEL[live.state]} />
        {live.error ? <Txt v="caption" muted accessibilityLiveRegion="polite">{live.error}</Txt> : null}
        {live.info ? (
          <>
            <Divider />
            <KeyValue label="Name" value={live.name ?? 'LYRA Pod'} />
            <Divider />
            <KeyValue label="Device ID" value={`LYRA-${live.info.deviceId.toString(16).toUpperCase().padStart(8, '0')}`} />
            <Divider />
            <KeyValue label="Firmware" value={`${live.info.firmware} (hw rev ${live.info.hardwareRev})`} />
            <Divider />
            <KeyValue label="BMI270" value={live.info.imuPresent ? QUALITY_TEXT[live.status?.imuQuality ?? 'MISSING'] : 'Not detected at boot'} />
            <Divider />
            {battery ? (
              <View style={styles.battery}>
                <Txt v="small" muted>Battery ({(battery.batteryMv / 1000).toFixed(2)} V)</Txt>
                <Battery percent={battery.batteryPercent} />
              </View>
            ) : (
              <KeyValue label="Battery" value="No fuel gauge reading" />
            )}
            <Divider />
            <KeyValue label="Streaming" value={live.state === 'streaming' ? `${live.samplesReceived} samples · ${live.samplesLost} lost` : 'Off'} />
            {s && live.state === 'streaming' && !stalled ? (
              <>
                <Divider />
                <Txt v="caption" muted>Last measurement ({age !== null ? `${age.toFixed(1)} s ago` : ''})</Txt>
                <Txt v="small" style={styles.mono}>acc g   {fix(s.ax)} {fix(s.ay)} {fix(s.az)}</Txt>
                <Txt v="small" style={styles.mono}>gyr °/s {fix(s.gx, 1)} {fix(s.gy, 1)} {fix(s.gz, 1)}</Txt>
              </>
            ) : null}
          </>
        ) : null}
        {live.state === 'found' || (live.state === 'error' && live.found.length > 0 && !live.peripheralId)
          ? live.found.map((f) => (
            <View key={f.id} style={styles.found}>
              <View style={{ flex: 1 }}>
                <Txt v="h3">{f.name}</Txt>
                <Txt v="caption" muted>{wifiOnly ? `Wi-Fi · ${POD_HOST}` : `Signal ${f.rssi} dBm`}</Txt>
              </View>
              <Button label="Connect" onPress={run(() => livePod.connect(f))} />
            </View>
          ))
          : null}
      </Card>

      {live.state === 'streaming' ? (
        <Button kind="secondary" label="Stop streaming" onPress={run(livePod.stopStreaming)} />
      ) : live.state === 'connected' ? (
        <Button label="Start streaming" onPress={run(livePod.startStreaming)} />
      ) : null}
      {isLiveConnected(live) || live.state === 'reconnecting' ? (
        <Button kind="danger" label="Disconnect" onPress={run(livePod.disconnect)} />
      ) : live.state === 'error' && live.peripheralId ? (
        <Button label="Retry connection" onPress={run(livePod.retry)} />
      ) : live.state === 'bluetooth_off' ? (
        <Button label="Turn on Bluetooth" onPress={run(async () => { await livePod.enableBluetooth(); await livePod.scan(); })} />
      ) : live.state !== 'found' ? (
        <Button label={live.state === 'scanning' ? 'Scanning…' : 'Scan for LYRA Pod'} disabled={busy} onPress={run(livePod.scan)} />
      ) : null}
      <Txt v="caption" muted>
        {wifiOnly
          ? `Live values come only from the pod, over Wi-Fi at ${POD_HOST}: the phone and the pod must be on the same network. The LYRA app build uses Bluetooth instead.`
          : 'Live values come only from the pod over Bluetooth (BMI270: ±8 g, ±1000 °/s, 25 Hz). Needs the LYRA app build, not Expo Go.'}
      </Txt>
      <DetectorCard />
    </Section>
  );
}

const DETECTOR_TEXT = {
  idle: 'Starts when the pod streams.',
  waiting_env: 'Waiting for muscle (ENV) data. Pod firmware 0.2 streams motion only, so no alert can come from the detector yet.',
  running: 'Scoring every 2 s.',
} as const;

/** The possible-event detector runs on this phone (services/detector). */
function DetectorCard() {
  const d = usePhoneDetector();
  return (
    <Card>
      <Txt v="h3">Detector (on this phone)</Txt>
      <KeyValue label="Model" value={d.modelId} />
      <KeyValue label="Status" value={d.state === 'idle' ? 'Idle' : d.state === 'waiting_env' ? 'Waiting for ENV' : 'Running'} />
      {d.state !== 'idle' ? <KeyValue label="Windows scored / held" value={`${d.windows} / ${d.invalid}`} /> : null}
      <Txt v="caption" muted>{DETECTOR_TEXT[d.state]} Experimental; an alert is a possible event, not a diagnosis.</Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  mono: { fontVariant: ['tabular-nums'], fontFamily: 'monospace' },
  found: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  hero: { alignItems: 'center', gap: GROUP_GAP },
  centred: { alignSelf: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  statusText: { fontSize: 15, fontWeight: '700' },
  battery: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.sm },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8 },
});
