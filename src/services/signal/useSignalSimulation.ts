import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EXCERPT, EXCERPT_LENGTH, ONSET_INDEX } from './excerpt';
import { pipelineFor, SCENARIOS, type PipelineState, type ScenarioId } from './simulation';

export const TICK_MS = 33; // ~30 Hz UI refresh
export const WINDOW = 96; // samples shown: 24 s of recording at 4 Hz
/** Replay speed in recording seconds per real second. */
export const REPLAY_SPEED = 4;
const SAMPLES_PER_RECORD_SECOND = 1 / EXCERPT.stepSeconds;

export type RunState = 'idle' | 'running' | 'paused' | 'done';

export interface SimFrame {
  env: number[]; // oldest -> newest, 0..1
  motion: number[];
  hr: (number | null)[]; // bpm from the hospital ECG; null = unreadable or before the recording
  tSeconds: number; // position relative to annotated onset
  index: number;
  pipeline: PipelineState;
}

export interface SignalSimulation {
  scenario: ScenarioId;
  run: RunState;
  frame: SimFrame;
  setScenario: (id: ScenarioId) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  /** Plays the full record from sample `index` without the replay's own alert (the pod already raised one). */
  playFrom: (index: number) => void;
}

/** Replays the excerpt. Position is a float sample index; the window is sliced from the recording. */
export function useSignalSimulation(onEventEligible: () => void): SignalSimulation {
  const [scenario, setScenarioState] = useState<ScenarioId>('pre');
  const [run, setRun] = useState<RunState>('idle');
  const [focused, setFocused] = useState(true);
  // Start with a full window on screen: the first WINDOW-1 samples are the segment's lead-in.
  const pos = useRef(Math.max(SCENARIOS[0].start, WINDOW - 1));
  const fired = useRef(false);
  const [frame, setFrame] = useState<SimFrame>(() => frameAt(Math.max(SCENARIOS[0].start, WINDOW - 1)));
  const onEligibleRef = useRef(onEventEligible);
  useEffect(() => {
    onEligibleRef.current = onEventEligible;
  });

  const meta = SCENARIOS.find((s) => s.id === scenario)!;
  const active = run === 'running' && focused;

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      pos.current += (TICK_MS / 1000) * REPLAY_SPEED * SAMPLES_PER_RECORD_SECOND;
      const done = pos.current >= meta.end;
      if (done) pos.current = meta.end - 1;
      const idx = Math.floor(pos.current);
      if (!fired.current && scenario !== 'pre' && idx >= ONSET_INDEX) {
        fired.current = true; // one simulated alert per run
        onEligibleRef.current();
      }
      setFrame(frameAt(idx));
      if (done) setRun('done');
    }, TICK_MS);
    return () => clearInterval(id);
  }, [active, scenario, meta]);

  const resetTo = useCallback((id: ScenarioId) => {
    const seg = SCENARIOS.find((s) => s.id === id)!;
    pos.current = Math.max(seg.start, WINDOW - 1);
    fired.current = false;
    setFrame(frameAt(pos.current));
  }, []);

  const setScenario = useCallback(
    (id: ScenarioId) => {
      setScenarioState(id);
      resetTo(id);
      setRun('running');
    },
    [resetTo],
  );
  const start = useCallback(() => setRun('running'), []);
  const pause = useCallback(() => setRun((r) => (r === 'running' ? 'paused' : r)), []);
  const resume = useCallback(() => setRun((r) => (r === 'paused' ? 'running' : r)), []);
  const reset = useCallback(() => {
    resetTo(scenario);
    setRun('idle');
  }, [resetTo, scenario]);
  const playFrom = useCallback((index: number) => {
    setScenarioState('full');
    pos.current = Math.max(0, index); // may start before a full window: frameAt pads the left edge flat
    fired.current = true;
    setFrame(frameAt(pos.current));
    setRun('running');
  }, []);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  return { scenario, run, frame, setScenario, start, pause, resume, reset, playFrom };
}

function frameAt(index: number): SimFrame {
  const i = Math.min(EXCERPT_LENGTH - 1, Math.max(0, index));
  const from = Math.max(0, i - WINDOW + 1);
  const env = EXCERPT.env.slice(from, i + 1);
  const motion = EXCERPT.motion.slice(from, i + 1);
  const hr = EXCERPT.hr?.slice(from, i + 1) ?? new Array<null>(env.length).fill(null);
  const pad = WINDOW - env.length;
  return {
    env: pad ? [...new Array<number>(pad).fill(0), ...env] : env,
    motion: pad ? [...new Array<number>(pad).fill(0), ...motion] : motion,
    hr: pad ? [...new Array<null>(pad).fill(null), ...hr] : hr,
    tSeconds: i * EXCERPT.stepSeconds - EXCERPT.onsetSeconds,
    index: i,
    pipeline: pipelineFor(i),
  };
}
