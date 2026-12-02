// Builds assets/audio/sfx-mix.wav: original, synthesized sound cues (ffmpeg aevalsrc, no samples, no music) placed at
// fixed film times (frame-exact at 60 fps) and mixed into one 40 s track. Calm tones only: no alarms, no sirens.
//   node scripts/make-audio.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const DIR = new URL('../assets/audio/', import.meta.url).pathname;
const TMP = `${DIR}cues/`;
fs.mkdirSync(TMP, { recursive: true });
const SR = 48000;
const ff = (args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);

// Each cue: expression of t (seconds since cue start), its length, and the film time (seconds) it starts.
const tone = (f, decay) => `sin(2*PI*${f}*t)*exp(-t*${decay})`;
const CUES = {
  logo: { d: 1.6, e: `0.30*(${tone(523.25, 3)}+0.6*${tone(783.99, 3.5)})*(1-exp(-t*60))` },
  whoosh: { d: 0.7, e: '0.22*sin(PI*t/0.7)*sin(2*PI*(180+520*t)*t)*0.6' },
  explode: { d: 1.1, e: '0.18*sin(PI*t/1.1)*sin(2*PI*(110+260*t)*t)' },
  settle: { d: 0.35, e: `0.22*${tone(330, 12)}` },
  pop: { d: 0.25, e: `0.16*${tone(880, 18)}*(1-exp(-t*200))` },
  tick: { d: 0.06, e: `0.12*${tone(2200, 80)}` },
  card: { d: 0.4, e: `0.14*(${tone(659.25, 9)}+0.5*${tone(987.77, 11)})` },
  chime: { d: 1.4, e: `0.24*(${tone(659.25, 3)}+0.7*sin(2*PI*830.61*(t-0.14))*exp(-(t-0.14)*3)*gte(t,0.14))*(1-exp(-t*80))` },
  cd: { d: 0.05, e: `0.06*${tone(1600, 90)}` },
  link: { d: 1.3, e: '0.16*sin(PI*t/1.3)*sin(2*PI*(220+300*t)*t)' },
  portal: { d: 1.0, e: `0.2*(${tone(587.33, 4)}+0.6*sin(2*PI*880*(t-0.12))*exp(-(t-0.12)*4)*gte(t,0.12))` },
  slide: { d: 0.8, e: '0.16*sin(PI*t/0.8)*sin(2*PI*(260+380*t)*t)' },
  brand: { d: 2.8, e: `0.22*(${tone(261.63, 1.3)}+0.8*${tone(329.63, 1.4)}+0.7*${tone(392, 1.5)})*(1-exp(-t*30))` },
};
// Film times are multiples of 1/60 s so cues land on frames.
const F = (s) => Math.round(s * 60) / 60;
const PLACE = [
  ['logo', 0.05], ['whoosh', 3.45], ['explode', 5.5], ['explode', 10.5], ['settle', 11.9],
  ['pop', 12.15], ['tick', 13.45], ['tick', 14.0], ['tick', 14.55], ['card', 15.15],
  ['chime', 20.0],
  ...[1, 2, 3, 4, 5, 6].map((k) => ['cd', 20.4 + (k * 2.5) / 7]),
  ['link', 23.45], ['portal', 24.6], ['tick', 27.0], ['tick', 27.9], ['tick', 28.8],
  ['pop', 30.75], ['slide', 32.45], ['card', 33.5], ['brand', 37.0],
].map(([k, s]) => [k, F(s)]);

for (const [k, c] of Object.entries(CUES)) ff(['-f', 'lavfi', '-i', `aevalsrc='${c.e}':s=${SR}:d=${c.d}`, '-ac', '1', `${TMP}${k}.wav`]);
const inputs = PLACE.flatMap(([k]) => ['-i', `${TMP}${k}.wav`]);
const delays = PLACE.map(([, s], i) => `[${i}]adelay=${Math.round(s * 1000)}|${Math.round(s * 1000)}[a${i}]`).join(';');
const mix = `${delays};${PLACE.map((_, i) => `[a${i}]`).join('')}amix=inputs=${PLACE.length}:normalize=0,apad=whole_dur=40,atrim=0:40,volume=7dB,` +
  'alimiter=limit=0.84:level=false,aformat=sample_fmts=s16:channel_layouts=stereo[out]';
ff([...inputs, '-filter_complex', mix, '-map', '[out]', '-ar', String(SR), `${DIR}sfx-mix.wav`]);
fs.writeFileSync(`${DIR}cues.json`, JSON.stringify(PLACE.map(([k, s]) => ({ cue: k, time: s, frame: Math.round(s * 60) })), null, 1));
console.log(`sfx-mix.wav: ${PLACE.length} cues`);
