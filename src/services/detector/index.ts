import { useSyncExternalStore } from 'react';
import { livePod, type ImuSample } from '../pod';
import { computeFeatures, EV, EventDetector, predict, windowValid } from './core';
import { CONFIG, MODEL_ID } from './model';

/**
 * The possible-event detector, running on the phone (the pod streams sensor data; docs/DETECTOR.md). Windows of
 * 4 s every 2 s from the live pod: BMI270 motion at 25 Hz plus MyoWare ENV at 50 Hz. The model needs both; until the
 * pod streams ENV (firmware 0.2 streams motion only) every window is invalid and the detector holds, so it can never
 * alert on motion alone. Experimental, not clinically validated: an alert is a *possible* event.
 */

export type DetectorState = 'idle' | 'waiting_env' | 'running';
export interface DetectorSnapshot {
  state: DetectorState;
  modelId: string;
  windows: number; // valid windows scored since the stream started
  invalid: number;
  lastProbability: number | null;
  alerts: number;
}

const G = 9.80665;
const RAD = Math.PI / 180;
const N = CONFIG.windowImuSamples;
const HOP = CONFIG.hopImuSamples;

let snap: DetectorSnapshot = { state: 'idle', modelId: MODEL_ID, windows: 0, invalid: 0, lastProbability: null, alerts: 0 };
const listeners = new Set<() => void>();
const alertListeners = new Set<(at: number, probability: number) => void>();
const set = (patch: Partial<DetectorSnapshot>) => {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
};

const detector = new EventDetector();
let acc: number[] = []; // interleaved m/s²
let gyr: number[] = []; // interleaved rad/s
let env: number[] = []; // uV-equivalent at 50 Hz, aligned with the IMU window end
let sinceHop = 0;
const t0 = Date.now();

function reset() {
  acc = [];
  gyr = [];
  env = [];
  sinceHop = 0;
  detector.reset();
}

function onSamples(batch: ImuSample[]) {
  if (!batch.length) return reset(); // lost samples: a window across the gap would be wrong
  for (const s of batch) {
    acc.push(s.ax * G, s.ay * G, s.az * G);
    gyr.push(s.gx * RAD, s.gy * RAD, s.gz * RAD);
    sinceHop++;
  }
  if (acc.length > 3 * N) {
    acc = acc.slice(-3 * N);
    gyr = gyr.slice(-3 * N);
  }
  if (acc.length < 3 * N || sinceHop < HOP) return;
  sinceHop = 0;
  const t = Date.now() - t0;
  const e = Float32Array.from(env.slice(-2 * N));
  const a = Float32Array.from(acc), g = Float32Array.from(gyr);
  let prob = NaN;
  if (e.length === 2 * N && windowValid(e, a, g, N) === 0) {
    const x = computeFeatures(e, a, g, N);
    if (typeof x !== 'number') prob = predict(x);
  }
  const flags = detector.update(prob, t);
  if (flags & EV.INVALID) set({ invalid: snap.invalid + 1, state: e.length < 2 * N ? 'waiting_env' : 'running' });
  else set({ windows: snap.windows + 1, lastProbability: prob, state: 'running' });
  if (flags & EV.ALERT) {
    set({ alerts: snap.alerts + 1 });
    alertListeners.forEach((l) => l(Date.now(), prob));
  }
}

let started = false;
export const phoneDetector = {
  get: () => snap,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  /** Starts listening to the live pod once for the app's lifetime. */
  start() {
    if (started) return;
    started = true;
    livePod.onSamples(onSamples);
    livePod.subscribe(() => {
      const st = livePod.get().state;
      if (st !== 'streaming' && snap.state !== 'idle') {
        reset();
        set({ state: 'idle' });
      } else if (st === 'streaming' && snap.state === 'idle') set({ state: 'waiting_env', windows: 0, invalid: 0, lastProbability: null });
    });
  },
  /** ENV samples (50 Hz, calibrated) when the pod streams them. Not in BLE protocol v1 yet. */
  pushEnv(samples: number[]) {
    env.push(...samples);
    if (env.length > 2 * N) env = env.slice(-2 * N);
  },
  onAlert(l: (at: number, probability: number) => void) {
    alertListeners.add(l);
    return () => {
      alertListeners.delete(l);
    };
  },
};

export const usePhoneDetector = () => useSyncExternalStore(phoneDetector.subscribe, phoneDetector.get, phoneDetector.get);
