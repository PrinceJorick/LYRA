// Phone-side port of the pod detector package (firmware/model, C99): window quality, the 13 features, the XGBoost
// model with Platt calibration, and the candidate-event state machine. Same maths and order as the C code (double
// accumulators, float32 inputs/outputs), checked against firmware/model/test/golden_vectors.bin by detector.check.ts.
// Experimental research component: not clinically validated. An opened event is a *possible* event, never a
// confirmed seizure.
import { CALIB_A, CALIB_B, COLUMNS, CONFIG, FEATURE, LEFT, N_TREES, RIGHT, ROOT, VALUE } from './model';

export const N_FEATURES = 13;
const ENV_RATE_HZ = 50;
const IMU_RATE_HZ = 25;
const EPS = 1e-12;
const MIN_IMU = 50;
const MAX_IMU = 100;
const MAX_SATURATED = 0.05;
const COH_NPERSEG = 16;
const COH_STEP = 8;
const COH_MIN_SEGMENTS = 4;
const DOM_TIE_REL = 1e-6;

export const OK = 0;
export const ERR_SIZE = -1;
export const ERR_NONFINITE = -2;
export const ERR_FLAT = -3;
export const ERR_SATURATED = -4;

const f32 = Math.fround;
const allFinite = (v: ArrayLike<number>, n: number) => {
  for (let i = 0; i < n; i++) if (!Number.isFinite(v[i])) return false;
  return true;
};
const sizesOk = (nEnv: number, nImu: number) =>
  nImu >= MIN_IMU && nImu <= MAX_IMU && nEnv === 2 * nImu && Math.floor((nImu - COH_NPERSEG) / COH_STEP) + 1 >= COH_MIN_SEGMENTS;

/** env: ENV at 50 Hz (uV-equivalent), acc/gyr: n x 3 interleaved (m/s², rad/s). */
export function windowValid(env: Float32Array, acc: Float32Array, gyr: Float32Array, nImu: number, saturation = Infinity): number {
  const nEnv = env.length;
  if (!sizesOk(nEnv, nImu)) return ERR_SIZE;
  if (!allFinite(env, nEnv) || !allFinite(acc, 3 * nImu) || !allFinite(gyr, 3 * nImu)) return ERR_NONFINITE;
  let lo = env[0], hi = env[0], sat = 0;
  for (let i = 0; i < nEnv; i++) {
    if (env[i] < lo) lo = env[i];
    if (env[i] > hi) hi = env[i];
    if (env[i] >= saturation) sat++;
  }
  if (!(hi > lo)) return ERR_FLAT;
  if (sat / nEnv > MAX_SATURATED) return ERR_SATURATED;
  for (let j = 1; j < nImu; j++)
    for (let c = 0; c < 3; c++)
      if (acc[3 * j + c] !== acc[3 * (j - 1) + c] || gyr[3 * j + c] !== gyr[3 * (j - 1) + c]) return OK;
  return ERR_FLAT;
}

const hann = (i: number, n: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
function dftBin(d: ArrayLike<number>, n: number, k: number): [number, number] {
  let r = 0, s = 0;
  for (let j = 0; j < n; j++) {
    const a = (2 * Math.PI * ((j * k) % n)) / n;
    r += d[j] * Math.cos(a);
    s -= d[j] * Math.sin(a);
  }
  return [r, s];
}
const safeDiv = (num: number, den: number) => (den > EPS ? num / den : 0);

/** The 13 features in spec order, or an error code (the window is then invalid: no score). */
export function computeFeatures(env: Float32Array, acc: Float32Array, gyr: Float32Array, nImu: number): Float32Array | number {
  const nEnv = env.length;
  if (!sizesOk(nEnv, nImu)) return ERR_SIZE;
  if (!allFinite(env, nEnv) || !allFinite(acc, 3 * nImu) || !allFinite(gyr, 3 * nImu)) return ERR_NONFINITE;

  let sum = 0, sq = 0, mav = 0, wl = 0;
  for (let i = 0; i < nEnv; i++) {
    const e = env[i];
    sum += e;
    sq += e * e;
    mav += Math.abs(e);
    if (i) wl += Math.abs(e - env[i - 1]);
  }
  const mean = sum / nEnv;
  let varSum = 0;
  for (let i = 0; i < nEnv; i++) varSum += (env[i] - mean) * (env[i] - mean);
  let acf = -Infinity;
  for (let lag = ENV_RATE_HZ / 5; lag <= ENV_RATE_HZ && lag < nEnv; lag++) {
    let s = 0;
    for (let t = 0; t + lag < nEnv; t++) s += (env[t] - mean) * (env[t + lag] - mean);
    if (s > acf) acf = s;
  }

  const mag = new Float64Array(nImu);
  let msum = 0, gsum = 0, jerk = 0;
  for (let j = 0; j < nImu; j++) {
    const ax = acc[3 * j], ay = acc[3 * j + 1], az = acc[3 * j + 2];
    const gx = gyr[3 * j], gy = gyr[3 * j + 1], gz = gyr[3 * j + 2];
    mag[j] = Math.sqrt(ax * ax + ay * ay + az * az);
    msum += mag[j];
    gsum += Math.sqrt(gx * gx + gy * gy + gz * gz);
    if (j) {
      const dj = (mag[j] - mag[j - 1]) * IMU_RATE_HZ;
      jerk += dj * dj;
    }
  }
  const mmean = msum / nImu;
  const scratch = new Float64Array(nImu);
  const pow = new Float64Array(Math.floor(nImu / 2) + 1);
  let band = 0, total = 0, bestP = -1, bestF = 0;
  for (let j = 0; j < nImu; j++) scratch[j] = (mag[j] - mmean) * hann(j, nImu);
  for (let k = 0; k <= nImu / 2; k++) {
    const [re, im] = dftBin(scratch, nImu, k);
    const p = re * re + im * im, f = (k * IMU_RATE_HZ) / nImu;
    pow[k] = p;
    if (k >= 1) total += p;
    if (f >= 1 && f <= 5) band += p;
    if (f >= 0.5 && f <= 8 && p > bestP) bestP = p;
  }
  for (let k = 0; k <= nImu / 2; k++) {
    const f = (k * IMU_RATE_HZ) / nImu;
    if (f >= 0.5 && f <= 8 && pow[k] >= bestP * (1 - DOM_TIE_REL)) {
      bestF = f;
      break;
    }
  }
  const g1 = [0, 0, 0], g2 = [0, 0, 0];
  for (let j = 0; j < IMU_RATE_HZ; j++)
    for (let c = 0; c < 3; c++) {
      g1[c] += acc[3 * j + c];
      g2[c] += acc[3 * (nImu - IMU_RATE_HZ + j) + c];
    }
  for (let c = 0; c < 3; c++) {
    g1[c] /= IMU_RATE_HZ;
    g2[c] /= IMU_RATE_HZ;
  }
  const cx = g1[1] * g2[2] - g1[2] * g2[1], cy = g1[2] * g2[0] - g1[0] * g2[2], cz = g1[0] * g2[1] - g1[1] * g2[0];
  const n1 = Math.sqrt(g1[0] * g1[0] + g1[1] * g1[1] + g1[2] * g1[2]);
  const n2 = Math.sqrt(g2[0] * g2[0] + g2[1] * g2[1] + g2[2] * g2[2]);
  const tilt = n1 > EPS && n2 > EPS
    ? (Math.atan2(Math.sqrt(cx * cx + cy * cy + cz * cz), g1[0] * g2[0] + g1[1] * g2[1] + g1[2] * g2[2]) * 180) / Math.PI
    : 0;

  let xs = 0;
  for (let j = 0; j < nImu; j++) {
    scratch[j] = 0.5 * (env[2 * j] + env[2 * j + 1]);
    xs += scratch[j];
  }
  const xm = xs / nImu;
  let sxy = 0, sxx = 0, syy = 0;
  for (let j = 0; j < nImu; j++) {
    const dx = scratch[j] - xm, dy = mag[j] - mmean;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  const r = sxx > EPS && syy > EPS ? sxy / Math.sqrt(sxx * syy) : 0;
  const pxx = [0, 0, 0], pyy = [0, 0, 0], pxr = [0, 0, 0], pxi = [0, 0, 0];
  const nseg = Math.floor((nImu - COH_NPERSEG) / COH_STEP) + 1;
  const dx = new Float64Array(COH_NPERSEG), dy = new Float64Array(COH_NPERSEG);
  for (let s = 0; s < nseg; s++) {
    let mx = 0, my = 0;
    for (let i = 0; i < COH_NPERSEG; i++) {
      mx += scratch[s * COH_STEP + i];
      my += mag[s * COH_STEP + i];
    }
    mx /= COH_NPERSEG;
    my /= COH_NPERSEG;
    for (let i = 0; i < COH_NPERSEG; i++) {
      dx[i] = (scratch[s * COH_STEP + i] - mx) * hann(i, COH_NPERSEG);
      dy[i] = (mag[s * COH_STEP + i] - my) * hann(i, COH_NPERSEG);
    }
    for (let b = 0; b < 3; b++) {
      const [xr, xi] = dftBin(dx, COH_NPERSEG, b + 1);
      const [yr, yi] = dftBin(dy, COH_NPERSEG, b + 1);
      pxx[b] += xr * xr + xi * xi;
      pyy[b] += yr * yr + yi * yi;
      pxr[b] += xr * yr + xi * yi;
      pxi[b] += xi * yr - xr * yi;
    }
  }
  let coh = 0;
  for (let b = 0; b < 3; b++) coh += safeDiv(pxr[b] * pxr[b] + pxi[b] * pxi[b], pxx[b] * pyy[b]);

  return Float32Array.from([
    Math.sqrt(sq / nEnv), mav / nEnv, wl, Math.sqrt(varSum / nEnv), safeDiv(acf, varSum),
    mmean, gsum / nImu, Math.sqrt(jerk / (nImu - 1)), safeDiv(band, total), bestP > EPS ? bestF : 0, tilt,
    r, coh / 3,
  ]);
}

/** Calibrated probability of a target convulsive window (float32 maths, like the C model). */
export function predict(features: Float32Array): number {
  const x = new Float32Array(COLUMNS.length);
  for (let i = 0; i < x.length; i++) x[i] = features[COLUMNS[i]];
  let acc = 0;
  for (let t = 0; t < N_TREES; t++) {
    const r = ROOT[t];
    let n = 0;
    while (FEATURE[r + n] >= 0) n = x[FEATURE[r + n]] < VALUE[r + n] ? LEFT[r + n] : RIGHT[r + n];
    acc = f32(acc + VALUE[r + n]);
  }
  return f32(1 / (1 + Math.exp(-(CALIB_A * acc + CALIB_B))));
}

export const EV = { NONE: 0, OPENED: 1, ALERT: 2, SUPPRESSED: 4, CLOSED: 8, INVALID: 16 } as const;

export interface DetectorConfig { threshold: number; nOpen: number; mClose: number; refractoryMs: number; maxGapMs: number }

/** Candidate-event state machine (lyra_detector.c). Timestamps are monotonic milliseconds of the window end. */
export class EventDetector {
  private runPos = 0;
  private runNeg = 0;
  private open = false;
  private hasValid = false;
  private hasAlert = false;
  private lastValid = 0;
  private lastAlert = 0;
  constructor(private readonly cfg: DetectorConfig = CONFIG) {}

  reset() {
    this.runPos = this.runNeg = 0;
    this.open = this.hasValid = this.hasAlert = false;
    this.lastValid = this.lastAlert = 0;
  }

  update(prob: number, t: number): number {
    if (!(prob >= 0 && prob <= 1)) return EV.INVALID;
    let flags: number = EV.NONE;
    const u32 = (v: number) => v >>> 0;
    if (this.hasValid && u32(t - this.lastValid) > this.cfg.maxGapMs) {
      this.runPos = this.runNeg = 0;
      if (this.open) {
        this.open = false;
        flags |= EV.CLOSED;
      }
    }
    this.hasValid = true;
    this.lastValid = t;
    if (prob >= f32(this.cfg.threshold)) {
      if (this.runPos < 0xffff) this.runPos++;
      this.runNeg = 0;
      if (!this.open && this.runPos >= this.cfg.nOpen) {
        this.open = true;
        flags |= EV.OPENED;
        if (!this.hasAlert || u32(t - this.lastAlert) >= this.cfg.refractoryMs) {
          this.hasAlert = true;
          this.lastAlert = t;
          flags |= EV.ALERT;
        } else flags |= EV.SUPPRESSED;
      }
    } else {
      this.runPos = 0;
      if (this.open && ++this.runNeg >= this.cfg.mClose) {
        this.open = false;
        this.runNeg = 0;
        flags |= EV.CLOSED;
      }
    }
    return flags;
  }
}
