// Parity of the phone detector (core.ts) with the pod package: same golden vectors and tolerances as
// firmware/model/lyra_model_test.c. Run: bun src/services/detector/detector.check.ts
// @ts-ignore bun runs this check; node types are not part of the app's type environment
import { readFileSync } from 'node:fs';
import { computeFeatures, EventDetector, N_FEATURES, OK, predict, windowValid } from './core';
import { CONFIG } from './model';

const buf = readFileSync(new URL('../../../firmware/model/test/golden_vectors.bin', import.meta.url));
const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
let o = 0;
const i32 = () => ((o += 4), dv.getInt32(o - 4, true));
const u32 = () => ((o += 4), dv.getUint32(o - 4, true));
const f32 = () => ((o += 4), dv.getFloat32(o - 4, true));
const f32s = (n: number) => Float32Array.from({ length: n }, () => f32());
if (buf.subarray(0, 8).toString() !== 'LYRAGV01') throw new Error('bad magic');
o = 8;
const nWin = i32();
let fails = 0, nFeat = 0, nProb = 0, maxRel = 0, maxProb = 0;
for (let w = 0; w < nWin; w++) {
  const n = i32();
  const env = f32s(2 * n), acc = f32s(3 * n), gyr = f32s(3 * n);
  const codeV = i32(), codeF = i32();
  const ref = f32s(N_FEATURES), refP = f32();
  if (n > 100) continue; // longer than the deployed window (the C test skips these too)
  const v = windowValid(env, acc, gyr, n);
  const x = computeFeatures(env, acc, gyr, n);
  const c = typeof x === 'number' ? x : OK;
  if (v !== codeV || c !== codeF) {
    console.log(`FAIL window ${w}: valid ${v}/${codeV} features ${c}/${codeF}`);
    fails++;
    continue;
  }
  if (typeof x === 'number') continue;
  for (let i = 0; i < N_FEATURES; i++) {
    const rel = Math.abs(x[i] - ref[i]) / Math.max(1, Math.abs(ref[i]));
    nFeat++;
    maxRel = Math.max(maxRel, rel);
    if (rel > 1e-5) {
      console.log(`FAIL window ${w} feature ${i}: ts ${x[i]} py ${ref[i]}`);
      fails++;
    }
  }
  const p = predict(ref);
  const dp = Math.abs(p - refP);
  nProb++;
  maxProb = Math.max(maxProb, dp);
  const thr = Math.fround(CONFIG.threshold);
  if (dp > 1e-6 || ((p >= thr) !== (refP >= thr) && Math.abs(refP - thr) > 1e-6)) {
    console.log(`FAIL window ${w} probability: ts ${p} py ${refP}`);
    fails++;
  }
}
const nSteps = i32();
const thr = f32(), nOpen = i32(), mClose = i32(), refr = u32(), gap = u32();
const d = new EventDetector({ threshold: thr, nOpen, mClose, refractoryMs: refr, maxGapMs: gap });
let detFails = 0;
for (let s = 0; s < nSteps; s++) {
  const op = dv.getUint8(o++);
  const p = f32(), t = u32(), want = u32();
  let got = 0;
  if (op === 1) d.reset();
  else got = d.update(p, t);
  if (got !== want) {
    console.log(`FAIL detector step ${s}: p ${p} t ${t} flags ts ${got} py ${want}`);
    detFails++;
  }
}
console.log(`windows ${nWin}, features ${nFeat} (max rel diff ${maxRel.toExponential(2)}), probabilities ${nProb} (max abs diff ${maxProb.toExponential(2)}), detector steps ${nSteps}, failures ${fails + detFails}`);
process.exit(fails + detFails ? 1 : 0);
