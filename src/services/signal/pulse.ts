import { EXCERPT } from './excerpt';

const stdev = (v: number[]) => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
};

/**
 * A stretch of the recorded SeizeIT2 motion trace, smoothed and rescaled to 0..1 with its peaks
 * accentuated, for the loading pulse. Several stretches are tried from `seed` and the most spiky one
 * is kept, so each launch shows a different recorded pattern that still reads as a pulse. Decorative:
 * it is a real recording shape, not a reading or a clinical signal.
 */
export function seizeitPulse(seed: number, length = 72): number[] {
  const src = EXCERPT.motion;
  const span = src.length - length;
  let best: number[] = [];
  let bestSpread = -1;
  for (let k = 0; k < 6; k++) {
    const start = Math.floor((((seed + k / 6) % 1) * span));
    const raw = src.slice(start, start + length);
    const smooth = raw.map((v, i) => ((raw[i - 1] ?? v) + 2 * v + (raw[i + 1] ?? v)) / 4);
    const lo = Math.min(...smooth);
    const hi = Math.max(...smooth);
    const norm = smooth.map((v) => (v - lo) / Math.max(1e-6, hi - lo));
    const spread = stdev(norm);
    if (spread > bestSpread) {
      bestSpread = spread;
      best = norm;
    }
  }
  return best.map((v) => v ** 2.2); // peaks rise sharply above a low baseline
}
