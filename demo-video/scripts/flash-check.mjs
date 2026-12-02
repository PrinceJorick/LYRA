// Photosensitivity check modelled on WCAG 2.3.1 "general flash" and "red flash" thresholds.
// Decodes the film at 96×54, splits it into a 3×3 grid (each cell ≈ 11% of the screen, about the 10° field the
// guideline uses at typical viewing distance), and in each cell tracks mean relative luminance per frame.
// A transition = change of ≥ 0.1 relative luminance where the darker state is < 0.8; a flash = a pair of opposing
// transitions. Fails if any cell has more than 3 flashes in any 1-second window, or any saturated-red transition.
//   node scripts/flash-check.mjs output/lyra-demo.mp4
import { spawnSync } from 'node:child_process';

const file = process.argv[2] || 'output/lyra-demo.mp4';
const W = 96, H = 54, FPS = 60, G = 3;
const raw = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
  { maxBuffer: 1 << 30 }).stdout;
const N = raw.length / (W * H * 3);
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const LUT = Float64Array.from({ length: 256 }, (_, i) => lin(i));

// per frame, per cell: mean relative luminance and mean "red saturation" (R/(R+G+B) on linear values)
const L = [], R = [];
for (let f = 0; f < N; f++) {
  const l = new Float64Array(G * G), r = new Float64Array(G * G), n = new Float64Array(G * G);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (f * W * H + y * W + x) * 3, cell = Math.floor((y * G) / H) * G + Math.floor((x * G) / W);
    const rl = LUT[raw[o]], gl = LUT[raw[o + 1]], bl = LUT[raw[o + 2]];
    l[cell] += 0.2126 * rl + 0.7152 * gl + 0.0722 * bl;
    r[cell] += rl / (rl + gl + bl + 1e-9);
    n[cell]++;
  }
  for (let c = 0; c < G * G; c++) { l[c] /= n[c]; r[c] /= n[c]; }
  L.push(l); R.push(r);
}

let worst = { flashesPerSecond: 0, cell: -1, atSecond: 0 }, maxDelta = 0, maxDeltaAt = 0, redFails = 0;
for (let c = 0; c < G * G; c++) {
  // transitions: walk the luminance curve, record a transition each time it moves ≥ 0.1 from the last extreme
  const trans = []; let ref = L[0][c], dir = 0;
  for (let f = 1; f < N; f++) {
    const v = L[f][c], d = v - ref, dark = Math.min(v, ref);
    if (Math.abs(L[f][c] - L[f - 1][c]) > maxDelta) { maxDelta = Math.abs(L[f][c] - L[f - 1][c]); maxDeltaAt = f; }
    if (Math.abs(d) >= 0.1 && dark < 0.8) {
      const nd = Math.sign(d);
      if (nd !== dir) { trans.push(f); dir = nd; }
      ref = v;
    } else if ((dir > 0 && v > ref) || (dir < 0 && v < ref)) ref = v; // follow the extreme
    // red flash: saturated red (≥ 0.8 red share) appearing or disappearing in a cell
    if (Math.abs(R[f][c] - R[f - 1][c]) > 0.2 && Math.max(R[f][c], R[f - 1][c]) >= 0.8) redFails++;
  }
  // flashes in any 1 s window = floor(transitions / 2)
  for (let i = 0; i < trans.length; i++) {
    let j = i; while (j + 1 < trans.length && trans[j + 1] - trans[i] < FPS) j++;
    const flashes = Math.floor((j - i + 1) / 2);
    if (flashes > worst.flashesPerSecond) worst = { flashesPerSecond: flashes, cell: c, atSecond: +(trans[i] / FPS).toFixed(2) };
  }
}
const pass = worst.flashesPerSecond <= 3 && redFails === 0;
console.log(JSON.stringify({ file, frames: N, grid: `${G}x${G}`, worstFlashesInAnySecond: worst, largestFrameToFrameLuminanceChange: +maxDelta.toFixed(4),
  atFrame: maxDeltaAt, redFlashTransitions: redFails, pass }, null, 1));
process.exit(pass ? 0 : 1);
