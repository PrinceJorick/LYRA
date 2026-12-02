# LYRA 40-second product film

A 40.000 s, 1920×1080, 60 fps (2,400 frames) film of LYRA, made with **HyperFrames 0.10.10** and **GSAP 3.15.0**.
Output: `output/lyra-demo.mp4` (H.264 High, yuv420p, AAC 48 kHz stereo).

Read `AUDIT.md` for where every on-screen fact comes from, and `VERIFICATION.md` for the checks and their results.

## Build

```bash
cd demo-video
npm install                      # hyperframes, gsap, font (exact versions)
npm run render                   # = scripts/render.sh: lint → sound → render → mux → ffprobe
npm run check:flash              # photosensitivity check on the output
npm run check:countdown          # ring and number agree on every countdown frame
```

`scripts/render.sh` renders with `--no-browser-gpu --workers 1` (SwiftShader, one worker). That is the most repeatable
path on this machine (see VERIFICATION.md). It takes about 3 minutes. With Docker access, `npx hyperframes render --docker`
works too (about 1 minute), but its renders are not byte-identical either.

The wearable footage is pre-rendered and checked in as `assets/wearable/wearable.mp4`. To rebuild it you need the
3D demo served locally, then two scripts:

```bash
cd ../web-app && npx vite preview --outDir . --port 4180 --host 127.0.0.1   # serves the 3D demo, unchanged
cd ../demo-video
node scripts/capture-wearable.mjs        # 480 transparent PNGs + labels.json (about 30 min, software WebGL); resumable
node scripts/build-wearable-video.mjs    # composite onto the film backdrop → wearable.mp4, labels.js, first/last stills
node scripts/make-audio.mjs              # sound cues → assets/audio/sfx-mix.wav
```

## Architecture

| File | Role |
|---|---|
| `index.html` | The composition root: `data-composition-id="main"`, 40 s, 1920×1080. All layers are static DOM. |
| `timeline.js` | The one paused GSAP timeline, registered as `window.__timelines.main`. Every state is set by tweens at absolute times. |
| `styles.css` | App tokens from `src/theme/colors.ts`, type scale, self-hosted Plus Jakarta Sans. |
| `lib/prng.js` | `mulberry32` seeded PRNG. |
| `lib/wave.js` | Simulated sEMG envelope and motion traces, precomputed once from seed `20261202`. |
| `lib/countdown.js` | Maps countdown progress to the real 7 s duration; ring and number both come from it. |
| `assets/wearable/` | Wearable clip, first/last stills, per-frame part anchors (`labels.js`). |
| `assets/audio/sfx-mix.wav` | Pre-mixed sound cues, muxed after rendering. |
| `assets/shadows/` | Drop shadows pre-rendered as 9-slice images (`scripts/make-shadows.mjs`). |
| `scripts/` | Capture, build, render, flash check, countdown check, contact sheets. |

How it stays deterministic:

- One root timeline, created paused. Nothing runs on its own: no `requestAnimationFrame` loops, `Date.now`, unseeded
  `Math.random`, CSS animations or transitions, timers, iframes or network requests.
- Things drawn per frame (label positions, leader lines, waveforms, countdown, link chip) are redrawn by a single
  linear 40 s "clock" tween's `onUpdate`, as pure functions of its value. The label box size is fixed in CSS, so the
  per-frame code never measures the DOM. Path lengths are precomputed constants.
- The wearable is a pre-rendered video clip. Its label anchors come from the same render, indexed by frame.
- Fonts, GSAP and images are local files.

## Scenes and frame map (60 fps)

| Scene | Frames | Time | What happens |
|---|---|---|---|
| 1 Hook | 0–239 | 0–4 s | Logo reveal; "More than monitoring." / "Support before. During. After."; wearable, phone and portal slide in; push into the wearable |
| 2 Technology | 240–719 | 4–12 s | Slow orbit of the real 3D assembly; "Reads muscle and movement."; explodes 5.5–7.0 s; labels in two groups of ≤ 3 (6.3 s, 8.55 s); reassembles 10.5–12 s; "Prototype design" tag |
| 3 Before | 720–1019 | 12–17 s | Phone turns in; "Build awareness through daily patterns."; check-in: Sleep, Medication, Stress (taps at 13.45, 14.0, 14.55 s); "Saved for today."; observed-pattern card |
| 4 During | 1020–1799 | 17–30 s | "Detect possible events. Alert caregivers."; Live preview with simulated traces (pattern changes at 18.6 s); alert screen 20.0 s; 7 s countdown time-lapsed 20.4–22.9 s; "Sent to your care team"; LYRA Cloud · Realtime link 23.45 s; portal alert card 24.6 s; three highlights 27.0, 27.9, 28.8 s |
| 5 After | 1800–2159 | 30–36 s | "Turn events into useful records."; History with the new event; Add observations / Export summary; report lifts into the portal with two separate sections |
| 6 Ecosystem | 2160–2399 | 36–40 s | Pull back to all three surfaces; LYRA lockup and tagline at 37.0 s; static from 38.0 s. The disclaimer is on screen from 35.0 s to the end |

## Asset provenance

| Asset | Source | Licence |
|---|---|---|
| Wearable footage and stills | Rendered from this repo's 3D product demo (`web-app/index.html`, `window.__pod3d`) by `scripts/capture-wearable.mjs`. The demo source was not changed. | Project's own |
| Logo mark | `assets/lyra-mark.png` (repo root) | Project's own |
| Colours, copy, UI layouts | App and dashboard source (see AUDIT.md) | Project's own |
| Plus Jakarta Sans | `@fontsource/plus-jakarta-sans` 5.2.8 | SIL Open Font License 1.1 |
| GSAP | `gsap` 3.15.0, vendored to `assets/vendor/gsap.min.js` | GSAP Standard License (free, including commercial use) |
| Sound | Synthesized by `scripts/make-audio.mjs` with ffmpeg `aevalsrc` (sine tones and sweeps). No samples, no music. | Original |

No music track was supplied, so the film uses only original sound cues: soft tones for the logo, taps, cards and the
alert, sweeps for camera moves. No alarms or sirens.
