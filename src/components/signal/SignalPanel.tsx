import { Pause, Play, RotateCcw } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { blePodLink, decodeEventStatus, livePod, simulatedPodLink, useLivePod } from '../../services/pod';
import { EXCERPT, ONSET_INDEX } from '../../services/signal/excerpt';
import type { ScenarioId } from '../../services/signal/simulation';
import { REPLAY_SPEED, useSignalSimulation, WINDOW, type RunState } from '../../services/signal/useSignalSimulation';
import { space } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { PressScale } from '../motion/PressScale';
import { Button, Card } from '../ui';
import { SignalLines } from './SignalLines';
import { SignalModeSelector } from './SignalModeSelector';

const CONTROL_H = 52; // same height as every other button

/** Live pod streaming: real BMI270 data. Otherwise the recorded replay (demo). The two paths never mix. */
export function SignalPanel() {
  const live = useLivePod();
  return live.state === 'streaming' ? <LiveSignal lastSampleAt={live.lastSampleAt} lost={live.samplesLost} /> : <ReplaySignal />;
}

const LIVE_ODR_HZ = 25;
const ACC_FULL_G = 2; // |a| plotted 0..2 g
const GYR_FULL_DPS = 500; // |w| plotted 0..500 deg/s
const STALL_MS = 1500;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Real BMI270 magnitudes, redrawn 10x per second from the BLE link's buffer (not per notification). */
function LiveSignal({ lastSampleAt, lost }: { lastSampleAt: number | null; lost: number }) {
  const c = useTheme();
  const [frame, setFrame] = useState<{ acc: number[]; gyr: number[] }>({ acc: [], gyr: [] });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      const w = livePod.window(WINDOW);
      setNow(Date.now());
      setFrame({
        acc: w.map((s) => clamp01(Math.hypot(s.ax, s.ay, s.az) / ACC_FULL_G)),
        gyr: w.map((s) => clamp01(Math.hypot(s.gx, s.gy, s.gz) / GYR_FULL_DPS)),
      });
    }, 100);
    return () => clearInterval(t);
  }, []);
  const stalled = !lastSampleAt || now - lastSampleAt > STALL_MS;
  const pad = (v: number[]) => (v.length < WINDOW ? [...new Array<number>(WINDOW - v.length).fill(0), ...v] : v);
  return (
    <Card style={styles.card}>
      <View style={styles.meta}>
        <Text style={[styles.time, { color: c.textMuted }]}>
          {stalled ? `No data for ${lastSampleAt ? ((now - lastSampleAt) / 1000).toFixed(0) : '–'} s` : `${LIVE_ODR_HZ} Hz · ${lost} lost`}
        </Text>
        <View accessible style={[styles.pill, { backgroundColor: stalled ? c.warningBg : c.successBg }]} accessibilityLabel={stalled ? 'Live stream interrupted' : 'Live stream'}>
          <Text style={[styles.pillText, { color: stalled ? c.warningText : c.successText }]}>{stalled ? 'Interrupted' : 'LIVE DEVICE'}</Text>
        </View>
      </View>
      <SignalLines
        env={pad(frame.gyr)}
        motion={pad(frame.acc)}
        tSeconds={0}
        eventInWindow={false}
        eventStartIdx={0}
        eventEndIdx={0}
        live={{ labels: ['GYRO · |ω| deg/s', 'ACCEL · |a| g'], ticks: [['500', '250', '0'], ['2', '1', '0']], stepSeconds: 1 / LIVE_ODR_HZ }}
      />
      <Text style={[styles.note, { color: c.textMuted }]}>
        {stalled ? 'Stream interrupted: the traces show the last data received, not live values.' : 'Live BMI270 data from the pod. Not a diagnosis.'}
      </Text>
    </Card>
  );
}

/** The pod's simulation goes ACCUMULATING -> POSSIBLE_EVENT in ~4 s (board-test sketch: 2 hops of 2 s).
 * Starting the replay that far before the annotated onset makes the onset line up with the pod's alert. */
const POD_LEAD_SAMPLES = Math.round((4 * REPLAY_SPEED) / EXCERPT.stepSeconds);

/**
 * Replays the recorded SeizeIT2 excerpt as two traces. Pick a segment and press Start. The simulated
 * alert fires once when replay reaches the annotated onset. A simulated episode on the pod also starts
 * the replay; it is a simulation shown alongside, never a reading from the pod.
 */
function ReplaySignal() {
  const c = useTheme();
  const sim = useSignalSimulation(() => simulatedPodLink.simulatePossibleEvent());
  const { frame, run, scenario, playFrom } = sim;
  const [podDriven, setPodDriven] = useState(false);
  useEffect(() => {
    let armed = false; // the replay already started on ACCUMULATING for this episode
    return blePodLink.subscribe(() => undefined, (bytes) => {
      let ev;
      try {
        ev = decodeEventStatus(bytes);
      } catch {
        return; // AppState logs malformed payloads
      }
      if (ev.origin !== 'simulated') return; // only the pod's simulation drives the replay
      if (ev.state === 'accumulating' && !armed) {
        armed = true;
        playFrom(ONSET_INDEX - POD_LEAD_SAMPLES);
        setPodDriven(true);
      } else if (ev.state === 'possible_event' && ev.cancellation === 'none') {
        if (!armed) playFrom(ONSET_INDEX);
        armed = false;
        setPodDriven(true);
      } else if (ev.state === 'idle' || ev.state === 'refractory') armed = false;
    });
  }, [playFrom]);
  const manual = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => {
    setPodDriven(false);
    f(...a);
  };
  const windowStart = frame.index - (WINDOW - 1);
  const onsetRel = ONSET_INDEX - windowStart;
  const offsetRel = onsetRel + Math.round(EXCERPT.eventSeconds / EXCERPT.stepSeconds);
  const eventInWindow = offsetRel > 0 && onsetRel < WINDOW;
  const sign = frame.tSeconds >= 0 ? '+' : '−';

  return (
    <Card style={styles.card}>
      <View style={styles.meta}>
        <Text style={[styles.time, { color: c.textMuted }]}>{sign}{Math.abs(frame.tSeconds).toFixed(1)} s from onset</Text>
        <RunPill running={run === 'running'} simulated={podDriven} />
      </View>

      <SignalModeSelector value={scenario} onChange={manual((id: ScenarioId) => sim.setScenario(id))} />

      <SignalLines
        env={frame.env}
        motion={frame.motion}
        tSeconds={frame.tSeconds}
        eventInWindow={eventInWindow}
        eventStartIdx={onsetRel}
        eventEndIdx={offsetRel}
        hr={frame.hr}
      />

      <Controls run={run} onStart={manual(sim.start)} onPause={sim.pause} onResume={sim.resume} onReset={manual(sim.reset)} />

      <Text style={[styles.note, { color: c.textMuted }]}>
        {podDriven
          ? 'Simulation started by the pod: recorded SeizeIT2 data, rescaled. Not a reading from the pod. Not a diagnosis.'
          : 'Recorded SeizeIT2 data, rescaled. Not a diagnosis.'}
        {' Heart rate comes from the hospital chest ECG, not the pod (a pulse sensor is planned). Gaps: the ECG was unreadable, often during shaking.'}
      </Text>
    </Card>
  );
}

function RunPill({ running, simulated }: { running: boolean; simulated: boolean }) {
  const c = useTheme();
  const label = simulated ? 'Simulated' : running ? 'Playing' : 'Stopped';
  return (
    <View accessible style={[styles.pill, { backgroundColor: running ? c.tint : c.inset }]} accessibilityLabel={simulated ? 'Simulated replay started by the pod' : running ? 'Replay running' : 'Replay stopped'}>
      <Text style={[styles.pillText, { color: running ? c.primary : c.textMuted }]}>{label}</Text>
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
      <View style={styles.grow}>
        <Button label={primary.label} icon={primary.icon} onPress={primary.onPress} />
      </View>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel="Reset"
        hitSlop={6}
        onPress={onReset}
        style={[styles.reset, { backgroundColor: c.inset }]}
      >
        <RotateCcw size={18} color={c.text} />
      </PressScale>
    </View>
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
  reset: { width: CONTROL_H, height: CONTROL_H, borderRadius: CONTROL_H / 2, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 12, textAlign: 'center' },
});
