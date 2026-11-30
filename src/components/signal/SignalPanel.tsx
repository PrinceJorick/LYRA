import * as Haptics from 'expo-haptics';
import { Pause, Play, RotateCcw } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { podLink } from '../../services/pod';
import { EXCERPT, ONSET_INDEX } from '../../services/signal/excerpt';
import type { ScenarioId } from '../../services/signal/simulation';
import { useSignalSimulation, WINDOW, type RunState } from '../../services/signal/useSignalSimulation';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { Card } from '../ui';
import { SignalLines } from './SignalLines';
import { SignalModeSelector } from './SignalModeSelector';

/**
 * Replays the recorded SeizeIT2 excerpt as two traces. Pick a segment and press Start. The simulated
 * alert fires once when replay reaches the annotated onset.
 */
export function SignalPanel() {
  const c = useTheme();
  const sim = useSignalSimulation(() => podLink.simulatePossibleEvent());
  const { frame, run, scenario } = sim;
  const windowStart = frame.index - (WINDOW - 1);
  const onsetRel = ONSET_INDEX - windowStart;
  const offsetRel = onsetRel + Math.round(EXCERPT.eventSeconds / EXCERPT.stepSeconds);
  const eventInWindow = offsetRel > 0 && onsetRel < WINDOW;
  const sign = frame.tSeconds >= 0 ? '+' : '−';

  return (
    <Card style={styles.card}>
      <View style={styles.meta}>
        <Text style={[styles.time, { color: c.textMuted }]}>{sign}{Math.abs(frame.tSeconds).toFixed(1)} s from onset</Text>
        <RunPill running={run === 'running'} />
      </View>

      <SignalModeSelector value={scenario} onChange={(id: ScenarioId) => sim.setScenario(id)} />

      <SignalLines
        env={frame.env}
        motion={frame.motion}
        tSeconds={frame.tSeconds}
        eventInWindow={eventInWindow}
        eventStartIdx={onsetRel}
        eventEndIdx={offsetRel}
      />

      <Controls run={run} onStart={sim.start} onPause={sim.pause} onResume={sim.resume} onReset={sim.reset} />

      <Text style={[styles.note, { color: c.textMuted }]}>Recorded SeizeIT2 data, rescaled. Not a diagnosis.</Text>
    </Card>
  );
}

function RunPill({ running }: { running: boolean }) {
  const c = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: running ? c.tint : c.inset }]} accessibilityLabel={running ? 'Replay running' : 'Replay stopped'}>
      <Text style={[styles.pillText, { color: running ? c.primary : c.textMuted }]}>{running ? 'Playing' : 'Stopped'}</Text>
    </View>
  );
}

function Controls({
  run, onStart, onPause, onResume, onReset,
}: { run: RunState; onStart: () => void; onPause: () => void; onResume: () => void; onReset: () => void }) {
  const c = useTheme();
  const primary =
    run === 'running'
      ? { label: 'Pause', icon: <Pause size={18} color={c.onPrimary} />, onPress: onPause }
      : run === 'paused'
        ? { label: 'Resume', icon: <Play size={18} color={c.onPrimary} />, onPress: onResume }
        : { label: run === 'done' ? 'Replay' : 'Start', icon: <Play size={18} color={c.onPrimary} />, onPress: onStart };
  return (
    <View style={styles.controls}>
      <Btn label={primary.label} icon={primary.icon} onPress={primary.onPress} primary />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reset"
        hitSlop={6}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          onReset();
        }}
        style={[styles.reset, { borderColor: c.divider, backgroundColor: c.surface }]}
      >
        <RotateCcw size={18} color={c.text} />
      </Pressable>
    </View>
  );
}

function Btn({ label, icon, onPress, primary }: { label: string; icon: React.ReactNode; onPress: () => void; primary?: boolean }) {
  const c = useTheme();
  const [pressed, setPressed] = useState(false);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: withTiming(pressed ? 0.97 : 1, { duration: pressed ? 90 : 160 }) }],
  }));
  return (
    <Animated.View style={[styles.grow, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPressIn={() => {
          setPressed(true);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        }}
        onPressOut={() => setPressed(false)}
        onPress={onPress}
        style={[styles.btn, { backgroundColor: primary ? c.primary : c.inset }]}
      >
        {icon}
        <Text style={[styles.btnText, { color: primary ? c.onPrimary : c.text }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.lg, gap: space.md },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  time: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, fontWeight: '700' },
  controls: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
  btn: { height: 46, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  btnText: { fontSize: 15, fontWeight: '700' },
  reset: { width: 46, height: 46, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 12, textAlign: 'center' },
});
