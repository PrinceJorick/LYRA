import { router } from 'expo-router';
import { Bell, ChevronRight, ClipboardList } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { EventCard } from '../../components/EventCard';
import { Battery, LyraLogo, PodGraphic } from '../../components/graphics';
import { ConnectionLink } from '../../components/motion/ConnectionLink';
import { Enter } from '../../components/motion/Enter';
import { PressScale } from '../../components/motion/PressScale';
import { SignalPanel } from '../../components/signal/SignalPanel';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Button, Card, DemoBadge, SafetyNotice, Screen, Section, Txt } from '../../components/ui';
import { sortNewestFirst } from '../../services/events';
import { podLink } from '../../services/pod';
import { useApp } from '../../state/AppState';
import { space } from '../../theme/colors';
import { GROUP_GAP } from '../../theme/metrics';
import { useTheme } from '../../theme/useTheme';
import { formatRelative, greeting } from '../../utils/format';

export default function Home() {
  const c = useTheme();
  const { device, events, contextLogs, prefs } = useApp();
  const connected = device.connection === 'connected';
  const recent = useMemo(() => sortNewestFirst(events).slice(0, 2), [events]);
  const lastLog = contextLogs[0];

  return (
    <Screen top leading={<LyraLogo size={30} />} actions={<ThemeToggle />}>
      <Enter index={0} style={styles.greeting}>
        <Txt v="title">{greeting()}!</Txt>
        <Txt muted>{connected ? 'Your LYRA Pod is connected.' : 'Your LYRA Pod is not connected.'}</Txt>
      </Enter>

      <Enter index={1}>
        <Card style={styles.pod}>
          <View style={styles.podRow}>
            <View style={styles.podText}>
              {device.origin !== 'hardware' ? <DemoBadge label="Demo" /> : null}
              <Txt v="h2">LYRA Pod</Txt>
              <View style={styles.status}>
                <ConnectionLink color={connected ? c.success : c.textMuted} connected={connected} />
                <Txt v="small" color={connected ? c.successText : c.textMuted} style={{ fontWeight: '600' }}>
                  {connected ? (device.origin === 'hardware' ? 'Connected' : 'Connected (Demo)') : 'Not connected'}
                </Txt>
              </View>
              {connected ? (
                <>
                  <Battery percent={device.batteryPercent} />
                  <Txt v="caption" muted>Last sync: {formatRelative(device.lastSyncAt)}</Txt>
                </>
              ) : (
                <Txt v="caption" muted>Pair the pod to see its status.</Txt>
              )}
            </View>
            <PodGraphic size={104} connected={connected} />
          </View>
          {connected ? (
            <Button kind="secondary" label="Pod details" onPress={() => router.push('/device')} style={styles.fullWidth} />
          ) : (
            <Button label="Find pod" onPress={() => router.push('/device')} style={styles.fullWidth} />
          )}
        </Card>
      </Enter>

      <Enter index={2}>
        <Section title="Live preview">
          <SignalPanel />
        </Section>
      </Enter>

      <Enter index={3}>
        <Section title="Today's notes">
          <PressScale accessibilityRole="button" accessibilityLabel="Open today's notes" onPress={() => router.push('/context-log')}>
            <Card style={styles.row}>
              <ClipboardList size={22} color={c.primary} />
              <View style={styles.flex}>
                <Txt v="h3">{lastLog ? 'Add or review notes' : 'Log triggers and observations'}</Txt>
                <Txt v="caption" muted>{lastLog ? `Last entry ${formatRelative(lastLog.at)}` : 'Nothing logged yet'}</Txt>
              </View>
              <ChevronRight size={18} color={c.textMuted} />
            </Card>
          </PressScale>
        </Section>
      </Enter>

      <Enter index={4}>
        <Section title="Alert demo">
          <Card>
            <Txt v="small" muted>{prefs.countdownSeconds}-second countdown. Simulated; nothing is sent.</Txt>
            <Button label="Simulate alert" icon={<Bell size={18} color={c.onPrimary} />} onPress={() => podLink.simulatePossibleEvent()} />
          </Card>
        </Section>
      </Enter>

      <Enter index={5}>
        <Section title="Recent events" action={{ label: 'All', onPress: () => router.push('/history') }}>
          {recent.map((e) => <EventCard key={e.id} event={e} />)}
        </Section>
      </Enter>

      <SafetyNotice />
    </Screen>
  );
}

const styles = StyleSheet.create({
  greeting: { gap: 4 },
  pod: { gap: GROUP_GAP },
  podRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  podText: { flex: 1, gap: 6, minWidth: 0 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: GROUP_GAP },
  flex: { flex: 1, gap: 2 },
  fullWidth: { alignSelf: 'stretch' },
});
