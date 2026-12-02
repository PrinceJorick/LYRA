# LYRA film: verification

Run on 2026-12-03 against `output/lyra-demo.mp4`, built by `scripts/render.sh`. HyperFrames 0.10.10, GSAP 3.15.0,
ffmpeg n9.1, Chrome stable (SwiftShader). Artefacts are in `verification/`.

## Summary

| Check | Result |
|---|---|
| Lint (`hyperframes lint`) | 0 errors, 3 warnings (below) |
| Output format | H.264 High, yuv420p, 1920×1080, 60/1 fps, **2,400 frames**, 40.000000 s; AAC LC 48 kHz stereo |
| Photosensitivity | **Pass**: worst 1 flash in any 1 s window; no red-flash transitions; largest frame-to-frame luminance change 0.044 |
| Countdown sync | **Pass**: 163 frames checked, 0 mismatches, starts at 7, ends at 0 |
| Loudness | −16.1 LUFS integrated, −4.5 dBTP true peak (targets −16 LUFS, ≤ −1 dBTP) |
| Seek determinism | **Pass**: stills at 9.0, 25.5, 34.5 and 39.0 s are pixel-identical across separate processes |
| Full-render repeatability | Not byte-identical, in any render mode including `--docker`: Chrome's capture varies by 1 level on a few pixels per run (≥ 50 dB PSNR, invisible). See below |
| Final frames settled | Frames 2280–2399 (38–40 s) differ only by encoder noise: 71.1 dB PSNR between 38.0 s and 39.98 s |
| Scene boundaries | No pops at ±2 frames around 240, 720, 1020, 1800, 2160 (`verification/boundary-*.png`) |

## Details

**ffprobe** (`verification/ffprobe.txt`):

```
stream|codec_name=h264|profile=High|width=1920|height=1080|pix_fmt=yuv420p|r_frame_rate=60/1|nb_read_frames=2400
stream|codec_name=aac|profile=LC|sample_rate=48000|channels=2|nb_read_frames=1875
format|duration=40.000000|size=16662207
```

**Lint warnings** (all reviewed, none affects output):
- `duplicate_media_discovery_risk`: the logo PNG appears in four places. They are plain images, not timed media.
- `gsap_callback_dom_measurement`: `placeHL()` reads `offsetLeft`/`offsetWidth` to place the three portal
  highlights. It runs once at build time and again after fonts load, never inside a timeline callback. The
  highlights look correct in the render (28.5 s on the contact sheet).
- `negative_z_index`: the drop-shadow `::before` elements use `z-index: -1`. Each card sets `isolation: isolate`, so
  the shadow stays inside its own card's stacking context and paints just outside the card, not behind the backdrop.

**Photosensitivity** (`scripts/flash-check.mjs`, `verification/flash-check.json`). Every frame is split into a 3×3 grid
(each cell ≈ 11% of the screen). In each cell, a transition is a relative-luminance change ≥ 0.1 with the darker
state < 0.8; a flash is two opposing transitions; red flash = a change in saturated-red share. Result: worst 1 flash
per second (cell 1, 23.6 s, the portal sliding in). As a control, a synthetic 5 Hz black/white strobe gives 5 flashes
per second and fails, so the check does catch strobing. Design rules also followed: alerts are amber, never red; no
white-flash cuts; the only pulse is one 0.9 s scale pulse on "Cancel alert".

**Countdown** (`scripts/check-countdown.mjs`): seeks every frame from 20.3 s to 23.0 s in a browser and reads the
ring's `stroke-dashoffset` and the number from the DOM. The number always equals ⌈7 × ring fraction⌉ and never goes up.

**Determinism**. The brief's requirement is a deterministic composition: one paused timeline, nothing driven by
wall-clock time or unseeded randomness. That holds. Seeking is deterministic: the same instant gives the same pixels
in separate browser processes (stills at 9.0, 25.5, 34.5 and 39.0 s).

Two full renders of the film are still not byte-identical, and this cannot be fixed from the composition. Tests:

| Render mode | Frames identical across two renders |
|---|---|
| GPU capture, parallel workers | about 1/3 |
| `--no-browser-gpu --workers 1` (what `render.sh` uses) | 1,725–2,090 of 2,400 |
| Same, plus Chrome `--num-raster-threads=1` | 1,725 of 2,400 |
| `--docker` (HyperFrames' container) | 1,526 of 2,400 |

Rendering 33–36 s to PNG twice shows where it comes from: 1 frame in 180 differs, in 2 pixels, by 1 level (on a
rounded-corner edge in a frame where nothing moves). H.264 then carries that difference through the following
P-frames, which is why whole runs of frames differ. The worst frame-to-frame PSNR between two renders is about 50 dB,
and the difference images are blank at 40× contrast.

Changes made to remove the variation where the composition could cause it: drop shadows are pre-rendered images
(`scripts/make-shadows.mjs`) instead of live blurs on moving cards, GSAP uses 2D transforms only
(`force3D: false`), and `will-change` is gone. These removed specific differences that I had found, but not all.

**Contact sheet**: `verification/contact-sheet.png`, frames at 0.5, 2.5, 4.5, 7.0, 10.0, 12.5, 15.5, 18.5, 21.0,
23.5, 26.0, 28.5, 31.0, 34.0, 36.5 and 39.9 s (left to right, top to bottom).

## Readability

| Element | Size | Brief minimum |
|---|---|---|
| Headlines | 76 px (Scene 1: 96 px; Scene 5: 72 px) | 72 px |
| Stage labels (eyebrows) | 30 px | 28 px |
| Hardware labels | 28 px name / 26 px detail | 26 px |
| Tags and chips (simulated, time-lapse, prototype, transport) | 26 px | 26 px |
| Disclaimer | 26 px | 24 px |

Reading time, from entrance start to exit start, against max(0.8 s, words ÷ 3):

| Text | Words | Needed | On screen |
|---|---|---|---|
| More than monitoring. | 3 | 1.0 s | 2.05 s |
| Support before. During. After. | 4 | 1.33 s | 1.4 s |
| Reads muscle and movement. | 4 | 1.33 s | 1.7 s |
| Build awareness through daily patterns. | 5 | 1.67 s | 4.0 s |
| Detect possible events. Alert caregivers. | 5 | 1.67 s | 5.7 s |
| Turn events into useful records. | 5 | 1.67 s | 5.7 s |
| Connected epilepsy monitoring & caregiver support. | 6 | 2.0 s | 2.8 s (to the end) |
| Disclaimer | 15 | 5.0 s | 5.0 s (35.0 s to the end) |

The disclaimer starts at 35.0 s, so it is on screen from before 37.5 s (as the brief requires) and gets the full 5 s
its 15 words need. It sits along the bottom edge, below the phone, so it does not cover Scene 5.

A Scene 2 sub-line ("sEMG + IMU on an adhesive skin patch") was cut because it could only get 1.6 s of the 2.3 s it
needs; the hardware labels carry the same information.

## Limitations

- Text inside the phone and portal mock-ups is 18–24 px, as in the apps at this scale. It is part of the depicted UI,
  not a callout; the overlays that carry the message all meet the 26 px rule.
- The `<audio>` clip was removed from the composition: with it, the renderer switched to its screenshot path and
  stalled at frame 5 on this machine. The sound is muxed with ffmpeg in `render.sh` instead. Cue times are on frame
  boundaries (`assets/audio/cues.json`).
- The wearable was rendered from the three.js demo with software WebGL. It is not a Blender render, because the repo
  has no `.blend` source.
- The logo is a PNG, so the "draw-on" is a bottom-up mask reveal, not an SVG stroke animation.
- Integrated loudness is measured over a mostly quiet track (LRA 16.9 LU), so the cues are short and peak well below
  the limit.
