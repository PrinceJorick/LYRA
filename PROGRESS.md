# LYRA Companion: Progress Log

Working notes for future sessions. This file records what was built and what was decided. It is not a product spec and does not replace `context.md`.

## Session 1 (2026-11-20): first full build of the app

### What exists
Expo SDK 58 / React Native 0.88 / Expo Router / TypeScript (strict) app, iOS and Android. In-memory state only. No real BLE, SMS or ML.

- **Tabs:** Home, History, Insights, Reports, Care.
- **Other routes:** pairing, pod details, event details, possible-event alert, observation form, clinician summary preview, context log, caregiver form, settings, about.
- **Before/During/After flow:**
  - Before: context notes, triggers, user-entered medication log (no advice).
  - During: full-screen alert with a 7–10 s cancel countdown (default 8) and a simulated caregiver notification.
  - After: observation form, then a clinician summary preview.
- **Theme:** lavender/white, deep-purple buttons, amber warnings. Light by default, dark mode in Settings.

### Where things live
| Area | Path |
|---|---|
| Routes | `src/app/` |
| Shared UI and graphics | `src/components/ui.tsx`, `graphics.tsx`, `EventCard.tsx`, `NotificationStatus.tsx`, `HardwareList.tsx` |
| State (reducer + context) | `src/state/AppState.tsx` |
| Theme / palettes | `src/theme/colors.ts`, `useTheme.ts` |
| Mock data (central) | `src/data/` |
| Service seams | `src/services/{device,ml,events,notifications,reports}/` |
| Types | `src/types/index.ts` |

### Integration seams (where real code replaces the mocks)
- `DeviceService` (`src/services/device`): swap the mock for real BLE.
- `MlService` (`src/services/ml`): swap the mock for a real model. The contracts are `SensorWindow`, `ModelMetadata` and `DetectionResult`. The mock `detect` always returns `no_event`, and `demoTrigger()` produces the demo alert.
- `NotificationService` (`src/services/notifications`): swap the mock for real push/SMS. Sending, delivery and acknowledgment are separate statuses; acknowledgment is "not simulated".

### Decisions worth remembering
- **Never** use the labels "Seizure Confirmed" or "Seizure Detected". The UI says "Possible Event".
- No fake confidence scores or risk percentages anywhere. The ML screen says "ML model not integrated".
- All demo data is labelled ("Demo data", "Simulated", "Illustrative Sample Data"). Events carry `origin` (`demo_sample` | `simulated_alert`) and `outcome` (`sample_record` | `cancelled` | `notification_simulated`).
- The device is a **pod**, not a smartwatch or wristband. Say "LYRA Pod" / "LYRA Device" / "Connected Pod".
- `context.md` is **not** a source of truth for this app. Don't create or update it unless asked.
- Status text colours (`successText` #1B7452, `warningText` #8F5A0A) are darkened from the brief for AA contrast. Fill colours still follow the brief.
- Insights windows are anchored to the most recent record, so the fixed Nov-2026 sample dates stay meaningful.
- Alert countdown uses a wall-clock deadline (not tick counting) and ignores preference changes made mid-alert. Android back is blocked during the countdown; use the Cancel Alert button.
- `useStyles(factory)` needs a module-level factory (memoised on the palette only).
- Hardware parts shown in the app (ESP32-S3, MyoWare 2.0, BMI270, LiPo, BQ24074, TPS63031, MAX17048) come from the user's brief. They are descriptive only, with no hardware claims.

### Gotchas hit
- `tsconfig.json` **must** exclude `dist` or `tsc` crashes on exported bundles. Expo also rewrites `include` to `["src","*.d.ts"]` on start; that's fine.
- Web tab labels clip unless the tab bar has an explicit web height (set in `(tabs)/_layout.tsx`).
- SVG gradient ids collide when several pods are mounted, so `PodGraphic` uses a `useId`-based id.
- React 19 lint rules (`react-hooks` refs/purity) shaped `alert.tsx`: deadline kept in a ref set inside the effect, callbacks kept in a ref updated in an effect.

### Verified
- `npx tsc --noEmit` and `npx eslint src` are clean.
- Web build driven with headless Chrome (puppeteer-core), no console errors: alert cancel and timeout, pod disconnect/pair/reconnect, observation → summary ready → summary preview, caregiver add/edit/remove with confirm, countdown cap at 10 s, alert with no caregivers, dark mode.

### Not verified / known limits
- **Never run on iOS or Android.** No simulators were installed. Back gesture, screen-reader announcements and the native Share sheet are untested.
- **No hardware testing or real-device validation of any kind.**
- State is in memory and resets on app restart.
- The pod graphic is an abstract SVG, not a real render.
- Default countdown is 8 s; the hardware spec mentions a 10 s pod cancel window. Confirm which is intended.
- Only the Ponytail skill is installed. Superpowers, UIUX Promax and Caveman were not available and were not used.
- (Superseded: session 1 work was later committed as `5c0e664` and `e97cd8f`.)

### How to run
```bash
npm install
npx expo start          # scan QR with Expo Go, or press w for web
npx tsc --noEmit
npx eslint src
```
The dev server was last left running on `http://localhost:8081` (web). Stop it with `pkill -f "expo start"`.

### Suggested next steps
1. Run on a real phone via Expo Go and fix whatever native-only issues appear.
2. Persist state (e.g. `expo-sqlite` or AsyncStorage) behind the existing reducer.
3. Decide the 8 s vs 10 s cancel window.
4. Replace `mockDeviceService` with real BLE once the pod firmware's GATT profile is defined (needs a development build, not Expo Go).
5. Replace `mockMlService` once a model and its `ModelMetadata` exist.
6. Real notification channel, with caregiver consent flow.

## Session 2 (2026-11-21): MLM software foundation, pre-training phase

### What exists
A Python package in `mlm/` (separate from the Expo app; `src/` stays JS-only). Python >= 3.11, numpy, scipy, pytest. Venv at `mlm/.venv` (uv, Python 3.12).
- Modules in `mlm/src/lyra_mlm/`: signals, annotations, sync, preprocess, quality, windows, features, model, inference, confirmation, evaluation, datasets, ble.
- 104 pytest tests on synthetic fixtures (`mlm/tests/`), all passing. `StubScorePredictor` exists in `tests/synthetic.py` only.
- Docs: `mlm/README.md`, `mlm/docs/{ARCHITECTURE,DATASETS,TRAINING_PLAN,BLE_PROTOCOL}.md`.

### Hard boundaries kept
No model trained (`.fit()` never called; a test greps for it). No dataset downloaded. No metrics. No export. Wi-Fi CSI not integrated.

### Decisions worth remembering
- Native sampling rates are preserved end to end. `resample()` needs an explicit method and is never called by the pipeline.
- Quality states (VALID/DEGRADED/INVALID/MISSING/UNSYNCHRONIZED) live in `quality.py`, which must not import model code.
- SUPPRESSED predictions have `score=None, class=None` and never count as negatives. `invalid_window_policy` defaults to "hold".
- EMG feature names include the signal type (`emg_env_*` vs `emg_raw_*`). Multimodal currently supports ENV only.
- RECT/ENV filters may only be lowpass. ENV frequency features stay unavailable until `bandwidth_hz` is declared.
- Confirmation states are IDLE/ACCUMULATING/POSSIBLE_EVENT/REFRACTORY. There is no "confirmed seizure" state.

### Open items
- MyoWare ENV sample rate and analog bandwidth: not specified.
- Required alert text "Possible convulsive seizure detected. This is not a diagnosis." differs from the app's "Possible Event" wording. The app was not changed.
- The app's `MlService` assumes phone-side detection and equal channel lengths, which conflicts with on-pod inference and native rates. Align when BLE lands.
- context.md §5/§14 is out of date against the finalized hardware brief. Not edited (policy: only when asked).
- Superpowers and Research Superpowers are not installed. Installing them needs the user's authorization.
- `node_modules` was absent at session start, so the app's tsc/eslint were not re-run. The app code was not touched.

### How to run
```bash
cd mlm && .venv/bin/python -m pytest -q
```

## Session 3 (2026-11-21): Stage 3, dataset preparation (complete)

### What exists
- SeizeIT2 wearable subset in `mlm/data/seizeit2/` (gitignored): 13,568 files, 52.8 GB, size-checked, SHA-256 for every file. EEG and ECG were not downloaded.
- `mlm/data/processed/` (gitignored): 2,806 window files (20,296,484 windows), plus `inventory.json`, `feature_schema.json`, `windows_manifest.json`, `splits_manifest.json` and `audit.json`.
- New code: `edf.py` (EDF reader), `seizeit2.py` (adapter + mapper), `prep.py`, `raw_to_simulated_env`, `label_window`, `split_manifest`, `inherit_source_quality`. Scripts: `download_seizeit2.py`, `prepare_seizeit2.py`, `audit_stage3.py`.
- 134 tests pass. The guard test still forbids `.fit(`, ML imports and model files. sklearn and the like are not installed.
- context.md updated (v1.2: hardware, decisions D9–D18, status). `src/services/ml/` is marked legacy; the app was not modified.

### Verified facts
125 participants, 2,850 recordings, 11,626 h, 883 seizures, **55 FBTCS (37 participants), 0 GTCS**. EMG 256 Hz and MOV 25 Hz on every file. 44 recordings have no EMG and no chest IMU and are excluded. sub-097 has no usable recordings. 5 negative-duration `impd` rows were skipped (sub-031 run-07, sub-043 run-02). FBTCS with usable windows: 30/33 Train/CV, 17/22 held-out.

### Defects found and fixed in the Stage 3 audit
- `resample_poly` zero padding distorted run edges by up to ~40% → `padtype="edge"`.
- Checksums missed 4 top-level files → now hashed from the download listing (13,568).
- Window files lacked the SIMULATED_ENV_FROM_RAW provenance → stored, and 299 old files backfilled.
- The simulated ENV of flatlined RAW was rated VALID (92,382 windows, 378 recordings, no positives) → derived quality now inherits the source quality. Affected recordings were reprocessed, and an old-vs-new diff showed only the EMG-quality fields changed.

### Gotchas
- 8 GB RAM: 5 workers thrashed (Chrome + VS Code use ~6 GB). 3 workers fit: about 2,400 windows/s, ~2.5 h for everything.
- macOS uses spawn: pass paths to workers explicitly. Background runs from the Claude session die with it unless detached (PPID 1).
- SeizeIT2 IMU: the EDF labels the gyro "g" and resting |acc| ≈ 0.5, so units are kept as given (unverified).

### Git incident after Stage 3 (fixed)
- A rebase followed by a pull produced merge `0a50a6e` ("Initial Commit"), which was pushed with unresolved conflict markers in 9 files. `lyra_mlm` stopped importing and pytest collected nothing.
- Fixed in `5919031` (pushed): the 9 files were restored from `1c1a9a6`. The tree now matches `1c1a9a6` exactly, and 134 tests pass on a clean checkout of `origin/main`.
- History now shows each Stage 2–3 commit twice (identical trees, different commit dates). That's cosmetic; it was deliberately left alone, with no force-push.
- A local `.git/hooks/pre-commit` runs `git diff --cached --check` and blocks commits with conflict markers or trailing whitespace. It isn't versioned, so other clones need it added by hand.

### State at end of session
`main` = `origin/main`, working tree clean, 134 tests passing. Stage 3 processing and audit are done, but two blockers (below) were found afterwards, so **Stage 4 must not start yet**.

### Stage 4 blockers (found after the Stage 3 audit)
1. **SeizeIT2 accelerometer scale is inconsistent between recordings.** This is a Stage 3 data defect, verified on Train/CV recordings only. The median |acc| per recording falls into clusters instead of one value: ~0.167 (1,403 recordings, 62 participants; likely ±6 g scaled to ±1), ~0.5 (203; ±2 g), 32.768 (203, 6 participants: **ACC Z corrupted**, swinging between the ±32.768 rails) and other (49, e.g. sub-083 ~0.07).
   - Stage 3 missed it: there are no known SeizeIT2 saturation limits, and "resting |acc| ≈ 0.5" came from a single recording. Corrupted-Z windows were rated DEGRADED/VALID.
   - The positive rate differs ~2.7× between clusters (176 vs 65 positives per 1M negatives), so a model could learn device configuration instead of seizures.
   - Affected: `imu_acc_mag_mean/std`, `imu_acc_jerk_rms`, `imu_acc_band_power`, `xmod_energy_log_ratio`, and anything using ACC Z. EMG is not affected. Gyro scale is also unverified.
   - Proposed fix (needs sign-off): mark ACC samples at the ±32.768 rails INVALID; calibrate each recording so gravity at rest = 1 g (that recording's data only, same rule for all, nothing fitted across participants); add an audit check; first check `github.com/biomedepi/seizeit2` for official scaling. Then rerun the IMU features only.
2. **Branch `origin/seizeit2-model` (PrinceJorick) uses a different participant split.** It adds a second pipeline (`ml/seizeit2/`), a trained HGB model (`models/seizeit2/`, 5 s windows) and phone-side app integration (`src/services/ml/seizeit2/`).
   - 22 of our 29 locked held-out participants (sub-097..sub-125) are in its training folds and the other 7 are in its test set. 18 of its 25 test participants come from our Train/CV.
   - Using its window length, hyperparameters, threshold, findings or metrics in our Stage 4 would leak held-out information, and its model cannot be fairly scored on our held-out set.
   - Phone-side inference conflicts with D11 (inference on the ESP32-S3).
   - Its fix of the `0a50a6e` conflicts matches ours.
   - Recommendation: keep the locked split, tune Stage 4 only by CV within sub-001..sub-096, and don't merge `seizeit2-model` into `main` until the split and the inference location are agreed.

### Next
1. Decide on blocker 1 (accelerometer fix) and blocker 2 (keep the locked split; the branch stays independent).
2. Decide the open training choices in `mlm/docs/TRAINING_PLAN.md`: IGNORE/artifact windows in the loss, the event-matching rule, unavailable-feature handling, and the active-event gap rule.
3. Only then authorize Stage 4.

`mlm/data/processed_superseded/` (384 MB) can be deleted.

## Session 4 (2026-11-22): Step 1 IMU investigation, Stage 3.5 remediation, Stage 4

### Step 1 (read-only, Train/CV only)
- The authors' loader (`biomedepi/seizeit2`, which redirects to `mbhagubai/seizeit2`, commit
  `fcde7a7`, pre-v1.1.0) only calls `pyedflib.readSignal()`, which returns EDF physical units. It
  does no movement scaling, and the authors' model uses EEG only. EDF physical min/max are taken
  from the data, so they carry no sensor full-scale information.
- v1.0.0 exported ACC Z as an exact copy of Y. v1.1.0 ("Corrected accelerometer data") re-exported
  Z only. In 221 Train/CV recordings (sub-066/067/068/084/086/088) the new Z is garbage.
- Stored ACC/GYR = sensor / D, with D = 6 or 2 per recording:
  - both sensors clip at exactly 8/D;
  - both modules of a recording share D;
  - the ACC axes share one scale;
  - GYR ≈ counts/4096 at ±1000 deg/s (125·D deg/s per unit, medium confidence).
- Device faults: sub-083 runs 01–20, the sub-074 Y offset progressing to a stuck axis, sub-075 Y
  stuck, sub-084 Z stuck.

### Stage 3.5 (approved rule, D19)
- Code:
  - `seizeit2.assess_imu_scale` / `convert_imu` / `rest_gravity`.
  - `SignalStream.untrusted`: a rejected stream, which quality rates INVALID.
  - Saturation limits ±8 g / ±1000 deg/s.
  - `imu_scale_manifest.json`.
  - Audit `--baseline`.
  - `tests/test_stage35.py`.
- Train/CV: 1,552 accepted (1,376 D6, 176 D2) and 306 rejected. The 21 rejections beyond the Step 1
  list come from the approved axis-disagreement and post-conversion checks.
- Held-out (aggregate only): 474 accepted, 157 rejected (153 of them corrupted Z).
- Full recompute: 2 h 13 min, 3 workers. The old files are in `mlm/data/processed_pre35/`, which can
  be deleted once Stage 4 is accepted.
- Audit: 0 problems.
  - Non-IMU arrays are bit-identical in 2,806 of 2,806 recordings.
  - All 2,026 accepted IMU rest at 0.93–1.08 g.
  - Usable positives (multimodal) fell 3,456 → 2,980 (Train/CV 2,022).
  - Usable FBTCS (overall / SIMULATED_ENV): Train/CV 29 / 30 of 33, held-out 15 / 21 of 22.
- Environment: `brew install libomp` (xgboost); scikit-learn, xgboost and m2cgen are in the `train`
  extra. emlearn was evaluated and rejected: its 8-bit leaf probabilities miss the 1e-5 parity
  tolerance.
- Blocked: ESP32-S3 Flash/RAM measurement needs Espressif's xtensa toolchain. Auto mode denied
  downloading it, so the user must install it (ESP-IDF) or allow it.

### Stage 4 (authorized 2026-11-22; protocol in `mlm/docs/TRAINING_PLAN.md` §6, results in §7)
- Code commit `1de1b13`: `lyra_mlm.training`, `scripts/train_stage4.py`, `evaluate_heldout.py`,
  `export_c99.py`, the replaced guard test, the `train` extra and `uv.lock`. Training takes about 6 min.
- At the locked entry threshold 0.65, CV gave about 48 interictal FA/24h (multimodal RF), so that
  threshold is unusable as is. The owner chose two pre-declared points per configuration: locked 0.65
  and a CV-selected entry threshold (lowest grid value with CV interictal FA ≤ 1/24h). Selected:
  multimodal 0.95, multimodal + fallback 0.97, SIMULATED_ENV 0.97, IMU 0.99.
- Held-out, run once (`mlm/models/heldout_report.json`; a second run is refused):
  - Primary, multimodal + SIMULATED_ENV fallback at 0.97: 17/21 FBTCS detected (81%, macro 83%).
    Without sub-115 and sub-116, 7/11.
  - Interictal FA 0.68/24h, of which 61 of the 78 alarms come from sub-114. Non-FBTCS seizure alert
    rate 1.4%; median latency 67 s.
  - At locked 0.65: 19/21 detected but 49.9 FA/24h.
- D2 vs D6 (CV): FA rates are low in both groups, but 27 of the 30 Train/CV events are in D6
  participants, so D2 sensitivity is unmeasurable (cohort confound).
- C99 (`mlm/export/c99/`, untracked, about 1.7 MB per model):
  - m2cgen; exact (max |Δp| = 3.3e-16; 100% agreement on 1,200 boundary vectors per model).
  - ESP32-S3 Flash/RAM not measured, because the xtensa toolchain is unavailable. The host arm64 proxy
    is about 360 KB of code per model, with no RAM data.

### After the push (same session)
- `mlm/export/` is gitignored: regenerate it with `scripts/export_c99.py` from the frozen models.
  `mlm/data/processed_pre35/` and `processed_superseded/` were deleted (2.3 GB).
- **Item 3 started: C99 port for the pod** (`mlm/c99/`, `tests/test_c99_port.py`).
  - `lyra_features.c/.h`: all 22 features in training order, mirroring scipy's periodogram/Welch
    defaults, using a plain DFT and static buffers (no malloc).
  - `lyra_confirm.c/.h`: `EventConfirmation` with the locked policies.
  - Parity on 116 synthetic windows cut by the real `segment()`: max absolute difference 2.8e-13, with
    peak frequencies and lag identical. NaN patterns match on edge cases (flat envelope, still IMU,
    no IMU). Alerts are identical to the Python reference on 10 random sequences.
  - Host arm64 size: features about 11 KB of code + 22.6 KB of static RAM; confirmation about 0.5 KB.
  - Precondition: gap-free windows whose quality gate passed.
  - Quality gate (`lyra_quality.c/.h`, `tests/test_c99_quality.py`):
    - `lyra_assess` is `assess_modality` with `check_timestamps`, and uses the same state codes as
      the window files. `lyra_combine` is `combine`, where the caller passes the clock check, because
      Python's `check_sync` is recording-level.
    - `lyra_route_window` picks multimodal, SIMULATED_ENV fallback or SUPPRESSED, as in
      `training.track_status` / `fallback_status`.
    - Parity on 59 synthetic windows with injected dropouts, outages, inf samples, flat channels, a
      gap, jitter, a duplicate timestamp and light/heavy saturation: every state matches, coverage
      matches to 1e-12, and all three routes are exercised.
    - Host size: about 4.5 KB of code, no static RAM.
  - `lyra_step()` (`lyra_pipeline.c/.h`, `tests/test_c99_step.py`): one call per window chains the
    quality gate → features → RF → confirmation.
    - RF scorers are function pointers with the generated `lyra_*_rf_predict` signature. A NULL
      fallback means policy "suppress".
    - Pod rule, stricter than Python: a modality's features are computed only from a clean window
      (every sample OK, regular, no gap). Python may still score a usable but gappy window.
    - Parity against a Python reference chain (`segment` quality → `extract_features` → training
      routing → same scorer → `training.confirm`) on a bursty and a defect-injected recording, with and
      without fallback: routes, statuses, scores, features and alerts are all identical.
    - With the real exported forests linked in, scores are within 1e-5 of scikit-learn.
    - The fix found by this test: `xmod_env_accmag_corr` uses the covered IMU bins (≥ 20) as Python
      does; only lag and coherence need full coverage.
  - Host total: hand-written code about 18 KB of code + 22.6 KB of static RAM; forests about 360 KB
    of code each.
  - Still firmware-side: window buffering (4 s / 2 s ring buffers), the running clock check
    (`clocks_ok`), BLE notification.
- **Step 2: ESP32-S3 build** (`mlm/scripts/size_esp32s3.py`).
  - Toolchain: Espressif crosstool-NG `esp-14.4.0_20261030` (xtensa GCC 14.4.0), verified against its
    published SHA-256 (checksum file kept next to it). It is installed in
    `~/.espressif/tools/xtensa-esp-elf/esp-14.4.0_20261030/` (ESP-IDF layout, outside the repo), which
    is the size script's default.
  - Found on the S3 only: each m2cgen forest was a single ~370 KB function. Xtensa can't build that
    (L32R literal reach is 256 KB and J reach is 128 KB), and neither `-mtext-section-literals` nor
    `-mauto-litpools` fixes it. `export_c99.py` now emits one static function per tree (50 × ~7 KB)
    plus an averaging wrapper. C parity is unchanged: the boundary-vector and `lyra_step` real-forest
    tests pass.
  - The DFT now uses a twiddle table, so the trig calls happen once per length instead of per sample
    × bin. Results are bit-identical.
  - Sizes (`-mlongcalls -O2`, objects and a test link from `lyra_step` with newlib libm and libgcc
    soft-float): 593 KB of Flash and 26.7 KB of static RAM in total. The forests are about 350 KB
    each; the hand-written code is about 13 KB plus the 26.7 KB of scratch RAM. The largest stack
    frame is 240 B.
  - That excludes FreeRTOS, drivers and BLE. ESP-IDF's default 1 MB app partition will be tight with
    NimBLE, so use a larger app partition (the board has 8 MB of flash).
  - Not measured: per-window latency, which needs the board. A rough estimate is ~30 ms per window,
    because doubles are software-emulated on the S3's single-precision FPU. Compare with the 2 s step.

### Item 3: pod data-collection plan and tooling
- `mlm/docs/POD_DATA_PROTOCOL.md` (draft v1) covers:
  - governance: consent approval first, pseudonyms, data never in git;
  - questions Q1–Q4: ENV mapping, domain gap, hard negatives and false alarms per 24 h, engineering
    checks;
  - hardware setup: data-collection firmware records RAW 1000 Hz + ENV 50 Hz in mV and IMU 25 Hz on
    one clock;
  - the Phase 1 lab script (about 75 min, using the existing activity vocabulary) and Phase 2
    (24 h free living);
  - session format schema v1, the report, decision gates and rules.
- New kind `AnnotationKind.SIMULATED_CONVULSION` (scripted movement by healthy volunteers). It blocks
  NEGATIVE labels and is excluded from every seizure metric.
- `lyra_mlm.pod`: `PodAdapter` with `HARDWARE` origin, plus `check_session`.
  - It refuses sessions without consent, without a pseudonym, with a wrong schema, or with
    wrong units.
  - Events are mapped onto the taxonomy, and unknown labels become UNMAPPED.
- `lyra_mlm.domain` + `scripts/pod_report.py`: per session, quality, the `env` path (hardware ENV) and
  the `simenv` path (pod RAW → trained schema) against the SeizeIT2 Train/CV reference.
  - The comparison gives percentiles, the share outside the 1st–99th percentile range, KS values,
    simulated convulsions vs FBTCS, and MyoWare ENV vs simulated ENV (r, ratio, line).
  - The reference is cached in `data/processed/reference_traincv.npz`: 261,232 negatives and 2,021
    positives from the 96 Train/CV participants.
- `tests/test_pod.py` (9 tests) uses synthetic sessions. The script was also run end to end on a
  synthetic session against the real reference, and its output was deleted.
- Not built yet: the data-collection firmware mode and the laptop/phone logger that writes this format.
  They depend on the firmware (step 3 of the roadmap).

### Firmware: hardware-independent core (`firmware/`)
- `firmware/components/lyra_pod/` (C99, static allocation):
  - `lyra_pod`: the streaming runtime. It keeps ring buffers, cuts 4 s / 2 s windows from t = 0 (the
    `segment()` grid), runs a per-window clock check (median interval within 5000 ppm), calls
    `lyra_step`, and produces BLE event payloads on event start and end, cancel and device status.
  - `lyra_ble`: a codec byte-exact with `ble.py`.
  - `lyra_logline`: the data-collection line format.
- `mlm/c99/lyra_confirm_reset` matches `EventConfirmation.reset`, and is parity-tested.
- `mlm/scripts/pod_logger.py` turns a captured stream into a protocol session folder. It drops and
  counts malformed lines, refuses to overwrite, and runs `check_session`.
- `mlm/tests/test_firmware_core.py` (6 tests):
  - BLE byte parity, including rejected payloads;
  - streaming parity against the Python chain, with samples pushed one at a time on the bursty and
    defective recordings (routes, statuses, scores, alerts and the clock flag identical);
  - event, cancel and device-status payloads decoded by the Python parser;
  - the capture → logger → `PodAdapter` round trip, with a corrupted line dropped and overwriting
    refused.
- ESP32-S3: 646 KB of Flash and 54.7 KB of static RAM linked, with a largest stack frame of 448 B
  (`scripts/size_esp32s3.py` now includes the firmware core).
- `firmware/README.md` holds the ESP-IDF integration contract and the bring-up checks:
  - the BMI270's real ODR vs the 5000 ppm clock check;
  - the domain gap: no validated meaning on the pod yet;
  - on-board parity and timing.
- Not done:
  - the ESP-IDF platform layer (ADC, BMI270, timer, button, NimBLE, USB serial). ESP-IDF isn't
    installed; installing it is the owner's decision;
  - GATT UUIDs.

### App: pod BLE consumer (item 6)
- `src/services/pod/`:
  - `protocol.ts`: decodes DeviceStatus / EventStatus and encodes them for the simulator. It is
    byte-exact with `ble.py` and `lyra_ble.c` and rejects unknown versions, origins, codes and lengths.
  - `PodLink` interface.
  - `simulatedPodLink`: emits real payload bytes with origin SIMULATED, plus a 15 s heartbeat.
- `AppState` subscribes and decodes, dropping malformed payloads.
  - Status updates the battery and sync time, but only while a pod is paired.
  - POSSIBLE_EVENT opens `/alert`.
  - A pod-button cancel ends the matching countdown ("Alert cancelled on the pod").
  - Events keep the payload origin. SIMULATED → "Simulated"; HARDWARE → the new origin `pod_hardware`
    → "LYRA Pod".
- The alert now reads "Possible convulsive seizure detected" / "This is not a diagnosis.". The owner
  approved this as part of item 6. Simulated events add "Simulated pod event (no Bluetooth)." The Home
  demo button now goes through the simulated pod. `demoTrigger` is removed.
- Checks:
  - `tsc --noEmit` and `expo lint` are clean, and the web export bundles.
  - `mlm/tests/test_app_pod_protocol.py`: Node runs the TS decoder against Python, with 300 payloads
    byte-exact and 8 malformed ones rejected by both.
  - The web build was driven in headless Chromium: Home → alert (wording and simulated notice) →
    cancel → History "Cancelled by user", with no console errors.
- Not done:
  - a real BLE link (needs GATT UUIDs and a native BLE module, hence a dev build);
  - the phone → pod cancel message (protocol gap, see BLE_PROTOCOL.md);
  - showing sensor quality from status payloads.

### Item A: draft GATT layout and phone → pod cancel (pending owner approval)
- One custom service on a random 128-bit base (`28b7xxxx-8eb8-490a-aaa2-b981ca09340c`):
  - device status: read + notify;
  - event status: read + **indicate**;
  - device config: read + write;
  - phone command: write with response.

  The table is in `mlm/docs/BLE_PROTOCOL.md`.
- New `PhoneCommandPayload` `<BBBH` (5 B): CANCEL_EVENT + event_id. The pod cancels the current event
  like its button and indicates `(IDLE, CANCELLED_ON_PHONE)`; a stale id is ignored and malformed
  bytes are rejected.
- Implemented identically in `ble.py`, `lyra_ble.c` / `lyra_pod_on_phone_command`, and the app's
  `protocol.ts` / `PodLink.sendCommand` / simulated pod. The alert's Cancel now tells the pod.
- Tests: the UUID strings are equal in all three; the command bytes are equal across Python, C and
  TS; malformed commands are rejected by all three; the pod handler returns 0 / 1 / −1 correctly.
  `tsc` and lint are clean, and the web flow was re-driven with no console errors.
- Still open (owner): approve the layout; pairing and bonding/security, connection parameters, the
  standard Battery / Device Information services.

### State at end of session (2026-11-22)
- `main` = `origin/main` = `9237c29` (github.com/PrinceJorick/LYRA). Working tree clean. 227 `mlm` tests pass,
  and app `tsc` and `expo lint` are clean.
- Done this session:
  - Stage 3.5 and Stage 4. The held-out set is spent: `heldout_report.json` refuses a rerun.
  - The C99 pod pipeline (`mlm/c99`) and the ESP32-S3 sizing.
  - The pod data protocol and tooling.
  - The firmware core (`firmware/components/lyra_pod`).
  - The app pod consumer (`src/services/pod`).
  - The DRAFT GATT layout and phone → pod cancel command.
  - PR #2 merged.
  - `docs/DETECTOR_COMPARISON.md`.
- `mlm/models/`, `mlm/export/` and `mlm/data/` are gitignored. Regenerate the export with
  `scripts/export_c99.py`.

### Next (owner decisions first)
1. **Detector choice** (with PrinceJorick, `docs/DETECTOR_COMPARISON.md`). Proposed: re-run `ml/lyra`'s
   XGB selection on the D19 windows with A's participant folds and event rules, on development data
   only (one raw Train/CV pass of about 2 h, plus training). Needs both owners' agreement.
2. **Approve the DRAFT GATT layout** (`mlm/docs/BLE_PROTOCOL.md`), plus the pairing/bonding mode,
   connection parameters and the Battery/DIS services.
3. **ESP-IDF platform layer** (`firmware/README.md` contract). PrinceJorick's Session 6 notes say
   ESP-IDF v5.5.6 is installed in `~/esp/esp-idf` on his machine. It isn't installed on Kyle's (only
   the xtensa compiler in `~/.espressif/tools`).
4. **Ethics/consent approval**, then Phase 1 pod recordings → `pod_logger.py` → `pod_report.py` → ENV
   calibration or retraining.
5. **Small, no decision needed:**
   - export A's forests as compact arrays (about 2× less flash, float inputs);
   - show EMG/IMU quality from the status payloads on the Device screen.

## Branch sessions: `seizeit2-model` and `lyra-esp32-ml` (PrinceJorick)

These sessions ran on branches in parallel with the main-line sessions above, so their numbers restart at 4. Merged into `main` with Kyle's Stage 3.5/4 work on 2026-11-22.

### Session 4 (2026-11-21): SeizeIT2 model trained and integrated (branch `seizeit2-model`)

Developed in parallel with Sessions 2–3 (`mlm/`), from the older base `9ef25ed`. How the two pipelines differ and how to merge them: `docs/MLM_MERGE_GUIDE.md`.

#### What exists
- `ml/seizeit2/`: reproducible pipeline (fetch + SHA256-verify EDFs, features, subject-level split, 5-fold grouped CV, one-time test evaluation, JSON export, Python↔TS parity check). Reuses `lyra_mlm.annotations` for label mapping.
- `models/seizeit2/`: `lyra-seizeit2-fbtcs` v1.0.0 (HGB, 300 trees, 5 s windows), config, labels, metadata, metrics, plots, model card (`README.md`).
- `src/services/ml/seizeit2/`: TS feature extractor, tree evaluator + streaming detector, `MlService` implementation. `services/ml/index.ts` now serves it (falls back to the mock if the bundled assets are incompatible).
- Insights/About wording updated: "experimental, not clinically validated, no live pod data".

#### Decisions worth remembering
- Target = FBTCS (`sz_foc_f2b`); other seizures are excluded from training negatives and from the false-alarm count. `context.md` U1 still needs owner sign-off.
- Model shipped as JSON evaluated in TypeScript, not `.tflite`: no native runtime in the app, keeps Expo Go working.
- SeizeIT2 accelerometer files use per-file scales (~1/2, ~1/6, or pinned at 32.768): runs are rescaled to g by their median |acc|; invalid runs excluded. Gyro unit unknown → only scale-invariant gyro features.
- Held-out test (25 subjects, 1,983 h): 11/12 FBTCS (CI 0.62–1.00), 0.22 false alarms/24 h, median latency 43 s from annotated onset. Hospital data only.
- `detect()` is not called anywhere yet (no real sensor stream); the alert flow is unchanged.

#### Gotchas
- `pj-training-data/ds005873` is a DataLad clone without EDF content; `preprocessing.py` downloads from the public bucket. Don't `git annex`/`datalad` inside it.
- Run Python modules from the repo root (`python -m ml.seizeit2.<module>`); pickled models need `ml.seizeit2.train` importable.
- `evaluate.py` refuses to evaluate the test set twice for the same run.

#### Not verified
- No run on a phone; no LYRA pod data; MyoWare/BMI270 units and placement not matched to SeizeIT2.

### Session 5 (2026-11-22): v2 retrained on all participants under D9–D18 (branch `seizeit2-model`)

Owner instruction: retrain on all participants and all seizures, follow Kyle's locked hardware decisions, fix the bug in Kyle's prepared data, push and open a PR (do not merge).

#### What exists
- **`lyra_mlm` IMU fix (`218a656`):** `seizeit2.calibrate_imu` puts ACC in g (per-recording median |acc|) and GYR in deg/s (125 deg/s per unit, estimated by `ml/seizeit2/gyro_calibration.py`). Impossible scales are marked INVALID. 7 new tests; 141 pass.
- **App follows D11 (`93a3f24`):** `src/services/ml/seizeit2/` is removed and `services/ml/index.ts` is the mock again. Insights/About wording is restored.
- **`ml/seizeit2/` v2 pipeline:**
  - `prepare.py`: streams and verifies EDFs, then runs Kyle's Stage 3 worker. All 2,850 recordings were regenerated, 0 failed.
  - `train.py`: nested participant-grouped CV over all 124 usable participants. Thresholds are chosen in inner CV only.
  - `evaluate.py`: `confirm_alarms` is an exact, fast replica of `EventConfirmation`, checked by `test_evaluate.py` on 300 streams.
  - `export.py`: writes the C99 header and checks it with gcc parity.
  - `preprocessing.py` and the TS parity files are deleted.
- **`models/seizeit2/` v2.0.0:** RF 50 × 8 (D18), with `lyra_seizeit2_model.h`, `model_config.json`/`export_manifest.json` (Kyle's contracts) and the model card.

#### Results (nested 5-fold CV, no held-out set)
- **Primary RF:**
  - 42/44 evaluable FBTCS (CI 0.85–0.99).
  - 0.32 FA/24 h (CI 0.27–0.38) over 9,985 valid hours.
  - Median latency 54 s.
- **Fusion vs single modality:** ENV-only reaches 2.0 FA/24 h and IMU-only 0.71.
- **HGB:** 0.21 FA/24 h at 41/44.
- **D17 default thresholds (0.65/0.45):** 37 FA/24 h. Final thresholds are entry 0.9684, exit 0.7684.

#### Decisions worth remembering
- All participants are used, so no SeizeIT2 test set remains. The next independent check needs new data.
- D17 entry/exit are tuned, because the defaults are unusable with uncalibrated forest scores. HGB stands in for XGBoost.
- Python 3.14 uses forkserver. Set `OMP_NUM_THREADS=1` for the Stage 3 worker pool, or each worker spawns about 34 threads and runs about 15× slower.

#### Not verified
- The 22 features have no C99 port.
- The header has never run on an ESP32-S3.
- The MyoWare ENV gain has not been calibrated against the simulated envelope.
- The gyro unit is an estimate.
- There is no pod data.

### Session 6 (2026-11-22): ENV-path pipeline and ESP32-S3 package (branch `lyra-esp32-ml`)

Owner brief: an end-to-end, patient-wise, cached SeizeIT2 pipeline with a C99 export for the ESP32-S3. The owner ruled that D12 (MyoWare ENV pin at 50 Hz) is the deployable signal path, set the FAR cap to ≤ 1 per 24 h, and approved installing ESP-IDF.

#### What exists
- **`ml/lyra/`** (see its README for the commands):
  - Extraction, benchmark, deploy, parity, final evaluation, ADL loader and report.
  - 224 tests, all passing.
- **`firmware/model/`:** C99 features, XGB model, detector state machine, golden vectors and host test.
- **`firmware/esp32s3_app/`:** an ESP-IDF size probe, not product firmware.
- **`reports/lyra/`:** `lyra_report.md`/`.json`, dataset and experiment manifests, `ablation_results.csv`, `oof_metrics.json`, `resource_report.json`.
- **ESP-IDF v5.5.6** for esp32s3 is installed in `~/esp/esp-idf`.

#### Results
- **Development (sub-001..096, subject-wise 5-fold OOF):**
  - Selected model: w4 (4 s window, 2 s hop), fusion, XGB 40 × 4, threshold 0.015, N=3, M=3.
  - 26/29 events at 0.79 FA/24 h, median latency 55.5 s.
  - No configuration reaches a median latency below 20 s.
- **Final evaluation (sub-097..125, run once):**
  - 12/15 events (bootstrap CI 0.60–1.00) at 0.24 FA/24 h (CI 0.10–0.43), median latency 47.5 s.
  - IMU-only: 10/15. sEMG-only: 0/15.
- **ESP32-S3 (measured with xtensa gcc 14.2 -Os):**
  - 15,898 B flash and 6,024 B SRAM, against targets of 60 KB and 8 KB.
  - Python/C parity is bit-exact on the golden vectors and on 31,206 real windows.

#### Decisions worth remembering
- **EMG rate:** EMG is 256 Hz in every file, not 250.
- **ENV simulation:** a 1st-order 20.8 Hz HPF, rectification, a 1st-order 3.6 Hz LPF and 20 ms bin means, all causal.
- **Threshold grid:** calibrated probabilities follow the true prevalence, so the grid is extended down to 0.005. Within the brief's 0.20–0.80 grid, the best result is 1/29 events.
- **Dominant frequency:** uses a tie-tolerant argmax (relative 1e-6). Quantised still signals give exact periodogram ties, and a plain argmax broke Python/C parity.
- **XGB export:** m2cgen 0.10 fails on XGBoost 3.x, so XGB uses its own exporter. emlearn 0.23 sets `numpy.seterr(all='raise')` on import, and `export_c.py` restores the previous state.

#### Not verified
- **Hardware:** nothing has run on a board.
- **Calibration:** the MyoWare ENV gain and the BMI270 units are not calibrated against the simulation. The SeizeIT2 gyro unit is an estimate.
- **Daily-life data:** no ADL or pod data exists yet.
- **Test cohort:** the final cohort was used to train v1/v2, so it is not pristine.
- **Latency:** measured from the annotated focal onset, not from the convulsive phase.
- **IMU rule predates D19.** `ml/lyra` scales the IMU with the legacy `calibrate_imu` (median |acc|), not Kyle's Stage 3.5 rule (D19, merged afterwards). The legacy rule lacks the Z-corruption, ceiling and rest-spread rejections. Some included recordings may carry a corrupt v1.1.0 Z axis. Re-extract under D19 before relying on these numbers.
- **`ml/seizeit2` after the merge.** The adapter now applies D19. Rerunning `ml/seizeit2/prepare.py` will not reproduce the data that `models/seizeit2` v2 was trained on.

## Session 5 (2026-12-02): calendar history, ILAE-informed observation, Insights patterns, assistant, Android quit fix

### Android auto-quit: root cause (verified on a phone)
- Device: 2406APNFAG ("degas"), Android 16 / API 36, arm64, 12 GB RAM. APK from EAS build `f7663e71` (commit `dcaa737`).
- The app did not quit at launch. It died the moment the **Reports** tab opened:
  `JSApplicationIllegalArgumentException: Error while updating property 'accessibilityRole' … Invalid accessibility role value: row`.
- `EventReportsTable` used `accessibilityRole="row"`. Android's `accessibilityRole` enum
  (`ReactAccessibilityDelegate.AccessibilityRole`) has no `row`, so Fabric throws while preallocating the view; release
  builds treat that as fatal. Fix: use the cross-platform `role` prop (`role="grid"` / `role="row"`), whose Android enum
  does include `row`. Every other `accessibilityRole` value in `src/` was checked against the enum.
- After the fix, Reports opened without error in Expo Go 58 on the same phone. The new APK (EAS build `e0d9367b`) still
  needs a physical-device run.
- Gotcha: a stale Metro (`expo start --web`, started Nov 30) on 8081/8082 served bundles with a worklets Babel mismatch
  (0.13.0 vs 0.13.1) in Expo Go. A fresh `--clear` Metro fixed it. `node_modules` has only 0.13.0.

### What changed
- **One sample dataset**: `src/data/sampleData.ts` (Nov 26 – Dec 3, 2026). It replaces `mockEvents.ts` / `mockCheckIns.ts`.
  5 events (2 needs review, 2 reviewed, 1 cancelled; 1 draft and 2 complete observations, 1 sample clinician
  classification) and 5 check-ins. Nov 29 and Dec 2 have no check-in. Dec 3 is planned (no records; Insights shows it
  as planned and keeps it out of denominators).
- Check-ins are stored under `lyra.checkIns.v2` with the person's own entries only, merged over the samples. The v1 key
  held old samples.
- **History**: tapping a date in Month or Week selects it, and the list narrows to that date ("Show whole month" clears
  it). A date with records gets a purple tint plus one dot for its most pressing status. Rows show event ID, duration,
  classification state and an Observe / Finish observation chip.
- **Observation** (`services/observation`): sections A–G worded after ILAE terms (Beniczky et al., Epilepsia 2025
  updated classification; Fisher et al. 2017). Every answer is optional; Unsure / Not seen are allowed; Save draft vs
  Save. Not an ILAE-validated instrument, and it never derives a seizure type. Clinician classification is a separate
  field, shown separately.
- **Insights** (`services/insights`): adherence distribution with day and event counts, sentences computed from the
  counts, context factors (Pattern observed / Insufficient information / No clear association), and record-keeping
  suggestions only. No risk percentages, no forecast. Self-check: `bun src/services/insights/insights.check.ts`.
- **LYRA AI Assistant** (`/assistant`, from Insights): `services/ai`: `buildContext` picks the window and topics and
  only those records; a records answerer composes replies from the Insights counts. Forecast, medication-change and
  diagnosis questions get fixed refusals. No network, no stored conversation, Clear button. `LocalModelRuntime` is the
  seam for Gemma. Self-check: `bun src/services/ai/ai.check.ts`.

### Gemma (decision 2026-12-02: records-only for now)
- Candidate: Gemma 4 E4B (or E2B on ≤ 8 GB phones) as GGUF through `llama.rn`. It is a native module, so it needs a dev
  build (not Expo Go) and the New Architecture. Latest npm tag is `0.13.0-rc.12`. E4B Q4 is about 5 GB on disk and
  needs about 5 GB RAM. Download on first use; never bundle. Gemma terms of use apply.
- Not installed, to keep native crash risk out while the quit bug is fixed. Implementing `localModel` in
  `services/ai/index.ts` is the only change the UI needs.

### Not verified
- The new APK on the phone (build queued at session end).
- iOS.
- Light theme on device (the phone was in dark mode).
- `.easignore` added (the upload was 325 MB, mostly `LYRA_HQ_STILLS`). It copies `.gitignore` and adds the non-app
  folders; keep the two files in sync.

### Session 5, part 2 (2026-12-02): History alignment, assistant shortcut, streaming
- History rows: title, time and chevron on one line; ID · duration · classification below; a divided footer with
  pattern + status on the left and a small Observe / Finish / Observed pill on the right. The pill sits beside the
  row button (absolute), not inside it, because nested buttons are invalid on web. "Show whole month" is a text link.
- `KeyValue` stacks values longer than 24 characters under the label (left-aligned) everywhere. Event Details groups
  answered observation questions by section and only counts unanswered ones.
- `AssistantButton` (sparkles) sits in every tab header via `Screen top`. The Insights bottom button is removed.
- Assistant replies come from `brief()` in `services/ai`: one short paragraph or list per topic, ≤ 12 non-empty lines
  (checked in `ai.check.ts`). `contextText()` stays the full fact list for a future Gemma prompt. `ask()` takes
  `onText`. Records replies are revealed 1–2 words per 30–75 ms after a 350 ms pause; a model runtime streams
  through the same callback. Stop button aborts mid-reply.
- Checked on web at 400 px. Not re-checked on the phone (it was in use). EAS build `e0d9367b` predates part 2.

### Session 5, part 3 (2026-12-02): assistant thinking and streaming polish, release
- Thinking phase: `thinkingSteps(context)` lists the real work for the question (e.g. "Reading 5 events in the last
  7 days", "Checking 5 medication check-ins"), ending with "Writing a short answer". `ask()` now takes an options
  object `{ signal, onText, onThink, now }`. `ThinkingPanel` (`components/assistant/Reply.tsx`) shows a breathing
  sparkle, bouncing dots, done steps with checks and the current step shimmering. It collapses to "Thought for
  X s · N steps" once the answer starts. Stop during thinking shows "Stopped while thinking".
- Streaming: `StreamText` lays the reply out word by word; each word fades and rises 4 pt over 320 ms, with a glowing
  caret. Lines ending in ":" are bold.
- Gotcha: reanimated layout `entering` animations with `withInitialValues` leave elements `position: absolute` on
  web, so words overlapped. Words use a mount-time `withTiming` instead. The thinking steps keep `FadeInDown`, which
  behaves on web.
- Docs: README (features, download, checks), context.md v1.5 (§13.1b, D22–D24, changelog), this log.
- Not checked on the phone (in use); checked on web at 400 px.

## Session 6 (2026-12-02): real BLE pod link, pod firmware 0.2, caregiver SMS, docs, APK 0.2.0

### What changed
- **Protocol v1** (`docs/BLE_PROTOCOL.md`, moved from `mlm/docs/`): kept every existing payload and UUID; added Device
  information (`…0006`, 15 B: firmware, logical device id from NVS, IMU ranges, sensor flags), IMU telemetry (`…0007`,
  notify, 1–8 samples of mg / 0.1 °/s with sample index, t0 and status bits) and stream commands 2/3 on Phone command.
  Battery_mv 0 now means "no fuel-gauge reading". Codecs in `ble.py`, `lyra_ble.c`, `protocol.ts`; new parity tests in
  `test_firmware_core.py` and `test_app_pod_protocol.py` (15 pass). `lyra_pod_on_phone_command` ignores stream commands.
- **Firmware 0.2** (`firmware/lyra_pod_fw`): `espressif/bmi270` 1.1.0 over I2C (GPIO8/9 default, Kconfig), polled at
  25 Hz, ±8 g / ±1000 °/s; NimBLE GATT server, advertising `LYRA-XXXX`; telemetry batches of ≤ 5 sized to the MTU;
  read failures skipped and flagged, re-init after 10; MAX17048 optional; status every 5 s. No detector, so event status
  stays IDLE. Builds on ESP-IDF v6.1.1 (installed in `~/esp/esp-idf`). **Not flashed.**
- **App**: `react-native-ble-manager` 13.0.2 (New-Arch TurboModule; ble-plx's support stops at Expo 51) with its config
  plugin (`neverForLocation`). `services/pod/blePodLink.ts`: lazy native module (no crash in Expo Go/web), permission and
  adapter checks, scan by service UUID, connect/discover with timeouts, protocol check, notifications, telemetry ring
  buffer with gap/duplicate handling, 5-step reconnect, manual disconnect stops retries. Device screen: Live pod section
  with Scan/Connect/Start/Stop/Disconnect/Retry, LIVE DEVICE vs DEMO MODE badges. Home pod card and Signal Preview use
  live data when streaming (redrawn at 10 Hz from the buffer; "Interrupted" after 1.5 s without data).
- **SMS**: `server/` (Node, no deps): `POST /v1/sms` with fixed server-side templates, E.164 validation, idempotency
  store, stale-alert refusal (15 min), rate limits, Twilio send/status refresh, signed delivery callbacks. App
  `services/notifications`: statuses not_configured → pending → submitting → accepted → sent → delivered / failed /
  delivery_unknown; offline retries with one key; demo alerts never call the server; live SMS needs consent in Care.
  Contacts: E.164, Alert SMS toggle, primary, test SMS. Contacts, prefs, alert events and test results now persist.
- Docs: README, `docs/{BLE_PROTOCOL,HARDWARE_SETUP,SMS_NOTIFICATIONS,MOBILE_SETUP,TROUBLESHOOTING}.md`,
  `firmware/README.md`, `.env.example`, `server/.env.example`, context.md v1.6.

### Checks run
- `npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor` (20/20): clean.
- `bun src/services/pod/blePodLink.check.ts`, `bun src/services/notifications/sms.check.ts`: pass.
- `npm run test:sms-server`: 12/12. Protocol parity pytest: 15/15. `idf.py build` (firmware): OK, no warnings in LYRA code.
- `npx expo export -p android -p web`: bundles build.

### Not verified
- Anything on hardware: flashing, BMI270 wiring/pins, advertising, connection, live data, reconnects.
- Real SMS (no Twilio credentials, no deployed server). The release APK is built without an SMS server URL, so it shows
  "SMS server not configured".
- New APK on a phone; iOS; web render of the new screens (local server for a browser check was not allowed).

## Session 7 (2026-12-02): LYRA Cloud, Care Dashboard, offline-first sync, SIM SMS fallback, background BLE, APK 0.3.0

### What changed
- **Removed** the Twilio SMS server (`server/`) and its app client. No paid SMS service remains.
- **LYRA Cloud (Supabase)**: `supabase/migrations/` (schema, RLS, RPCs `sync_event` / `set_event_status` /
  `accept_care_invite` / `admin_set_role`, private Realtime broadcasts with id-only payloads, audit log, account
  deletion). Hosted project `lyra` (ref `xxgninitbpuaumyijgie`, ap-southeast-1) created and migrated.
- **App**: `services/cloud` (session, persisted outbox, ordered idempotent uploads with backoff, refused records kept,
  Realtime catch-up), screens `cloud` (sign-in, sync status, care-team invites) and `background` (connection &
  background, battery optimisation, maker tips). Event screen shows upload and acknowledgment state. Live alerts: wait
  up to 20 s for LYRA Cloud, then Android SIM SMS (opt-in, consent, dual SIM) or local notification + composer.
  `modules/lyra-native` (Kotlin foreground service `connectedDevice`, SmsManager, notifications, battery settings;
  Swift counterpart). BLE: unlimited reconnect in background mode, restore last pod, Bluetooth on→reconnect, iOS
  `restoreIdentifierKey`; app.json `UIBackgroundModes: bluetooth-central`. Assistant labelled simulated; "Try asking"
  rows replace pill chips. Care: seizure first-aid card. Version 0.3.0 (versionCode 3, iOS build 3).
- **Care Dashboard** (`dashboard/`, Vite + React): patients, needs-attention band, timeline + detail (observations,
  notes, history), calendar, trends, append-only notes, alert history, simulated summary, access management,
  invitations, administration. Shares tokens and clinical wording with the app.
- Docs: `docs/{ARCHITECTURE,SUPABASE,SYNC,CAREGIVER_ALERTS,BACKGROUND_BLE,DASHBOARD,AI_ASSISTANT,CLINICAL_SAFETY}.md`
  new; README, MOBILE_SETUP, TROUBLESHOOTING, context.md v1.7 updated; `SMS_NOTIFICATIONS.md` removed.

### Checks run
- `tsc`, `expo lint`, `expo-doctor` (20/20); `npm run test:db` 25/25 (PGlite); `cloud.check`, `blePodLink.check`,
  `ai.check`, `insights.check`; protocol pytest 15/15; dashboard `npm run build`.
- Hosted `supabase/tests/hosted.e2e.mjs`: 18/18, Realtime ~130 ms each way. Found and fixed: helpers returned NULL
  (read as "allowed") for no access; account deletion blocked by foreign keys.
- EAS build `4433db47-…` (0.3.0) installed on a Xiaomi 14T (Android 16): launches; sign-in, patient record, private
  channel *Live*; invitation from the phone accepted on the dashboard; demo alert appeared on the dashboard without
  reload; web acknowledgment shown on the phone; review change synced; alert raised with Wi-Fi and data off stayed
  queued and uploaded once ~5 s after reconnecting, flagged "recorded while the phone was offline".
- Dashboard rendered at 1280 px and 390 px; assistant suggestions at 320 px (web build).

### Not verified
- Anything with a pod (none available): BLE link, foreground service in use, background reconnect, live alerts.
- SIM SMS sending (would send a real SMS; not done) and the offline live-alert fallback (needs a hardware event).
- iOS (no build). Web Push / native push (not implemented). Companion Device Manager (not used).
- The installed APK predates two wording fixes (Home demo text, notification caption).

## Session 8 (2026-12-02): dashboard redesign to match the app, account deletion, demo accounts, deployment

### What changed
- **Dashboard** rebuilt on the app's components and tokens: LYRA logo (mark + wordmark, white in dark mode), the app's
  launch loader, floating frosted tab bar on phones and an icon rail on tablet/desktop, centred column, segmented
  controls, pill buttons, round icon buttons, toasts, skeletons, staggered entrances, theme switch with circular reveal
  (System default, persisted choice). New pages: Alerts, Safety (first aid, emergency call, ILAE-informed wording,
  verified references), Settings (appearance, name, notifications, privacy, delete account). Patient page shows every
  synced record: overview counts, timeline with all event fields, calendar, check-ins table, all observations, trends,
  notes, pod, alert history, summary, care team. Deployed: https://lyra-care.vercel.app (Vercel, static).
- **Supabase:** user deletion in Studio confirmed working (migration `…000100`); new `delete_my_account()` RPC
  (`…000200`) used by both apps. Auth site URL set to the dashboard. `supabase/seed/demo.ts` creates demo patient,
  caregiver and verified clinician with the app's sample dataset (labelled demo); password from env, not in git.
- **App:** phone numbers grouped by country code (`+63 000 000 0000` for the sample contact; existing installs
  updated on launch), smoother assistant streaming (steady 28 words/s by elapsed time, opacity-only fade, no caret),
  Delete account in Settings → LYRA Cloud, first-aid text shared with the dashboard (`src/services/safety`).

### Checks run
- `tsc`, `expo lint` clean; `npm run test:db` 26/26; cloud, BLE, AI, insights self-checks pass; dashboard build.
- Hosted: user deletion in both orders with full data; self-deletion via RPC (user gone).
- Dashboard reviewed in a browser at 390 px (phone tab bar), 1280 px (rail), light and dark; demo sign-in on the
  production URL.

### Not verified
- The native changes are not in an APK yet (no build this session). iOS still unbuilt.

## Session 9 (2026-12-02): detector on the phone, Gemma 4, onboarding, sign-in redesign, app 0.4.0

### What changed
- **Detector on the phone** (`src/services/detector`, docs/DETECTOR.md): bit-exact port of the pod package; holds
  until the pod streams MyoWare ENV (firmware 0.2 does not).
- **Gemma 4** (llama.rn 0.13.0-rc.12, postinstall approved in `allowScripts`): E2B/E4B download, load, stream, stop.
  APK built for arm64-v8a only (`expo-build-properties`).
- **Phone app:** onboarding (Bluetooth + background link, battery-optimisation prompt, notifications); LYRA Cloud
  sign-in after the reference designs (icon tile, icon fields, eye button, forgot password, first/last name); delete
  account in a pop-up with DELETE confirmation; Settings and Connection screens shortened with “More info” pop-ups
  (`components/common/Sheet.tsx`); Settings theme change cross-fades (circle reveal stays on the header button);
  Insights forecasting note removed; wider centred layout on tablets, iPad enabled, rotation allowed.
- **Web app:** split-panel / centred-card sign-in with eye button, reset and set-new-password flows; quiet static live
  status; centred page titles except Home; native glow on the loader; Settings at the bottom of the sidebar; Settings
  and Safety shortened with dialogs; Sign out above Delete account; delete in a dialog with DELETE confirmation.

### Checks run
- `tsc`, `expo lint`, `expo-doctor` 20/20; `npm run test:db` 26/26; detector parity 0 failures; dashboard build; web
  sign-in, password eye, delete dialog checked in a browser at 390 px and 1280 px.

## Session 10 (2026-12-02): sign-in polish, phone testing, handoff, app 0.4.1

- Web sign-in: the arrow tile (read as "sign out") is replaced by the LYRA mark; mark and trace centred in the violet
  panel; phones use the same panel + form layout as desktop; autofill colours fixed. Phone sign-in tile = LYRA mark.
- Phone header aligned with the wider content column in landscape/tablet.
- On the Xiaomi 14T (0.4.0): onboarding walked through (Bluetooth and notifications granted; HyperOS battery page →
  No restrictions; LYRA confirmed in the doze whitelist), LYRA Cloud sign-in with the eye toggle, sync *Up to date*,
  live updates *Live*, landscape layout. Gemma download started from On-device AI but not verified (phone in use).
- `HANDOFF.md`: full context for the next agent. Docs updated (mobile setup, architecture, dashboard, troubleshooting).

## Session 11 (2026-12-02): calendar, demo reset, Gemma speed, Wi-Fi check, app 0.4.1

- Native calendar: week marks are tappable (open the event), pinch or −/+ to zoom the week grid (10–48 pt/hour, finer
  hour labels when zoomed), title opens a month/year picker. Web calendar: title is a month picker.
- Demo data: fixed sample history on both apps with *Reset demo data* (phone: local + cloud for demo accounts; web:
  demo accounts only), `reset_demo_data()` verified on the hosted project (5 events with statuses, notes by caregiver
  and clinician, 3 observations, 5 check-ins; anonymous call refused).
- Gemma: at most 3 short sentences, 120 tokens, 1.8 k chars of records, context 2048, 6 threads, flash attention auto.
- Logo: wordmark descender no longer clipped (onboarding); sign-in tiles use the LYRA mark (web panel art centred).
- Wi-Fi: app shows connection type and warns before downloading the model on mobile data; firmware has no Wi-Fi.

- Web Settings: browser notifications reduced to one on/off switch (`dashboard/src/lib/notify.ts`).

## Session 12 (2026-12-02): alert vibration, app 0.4.2

- Possible-event vibration (`src/services/alertHaptics.ts`, Care toggle, default on): 3 × 500 ms pulses at the start,
  heavy tap per second, double tap in the last 3 s, 700 ms buzz when sent, stop + light haptic on cancel; background
  notification channel `lyra_alerts_v2` vibrates with the same pattern.
- HANDOFF corrected for Kyle's pod Wi-Fi transport (`src/services/pod/wifi.ts`): app side only; no pod firmware for it
  in the repo yet.

## Session 13 (2026-12-02): vibration fix, week blocks, app 0.4.3

- Vibration did nothing on the test phone: Android 13+ / HyperOS drop app vibrations without a usage on silent, Do Not
  Disturb or with touch haptics off. Now `LyraNative.vibrateAlarm` (VibrationAttributes USAGE_ALARM, full amplitude).
- Week calendar: events are blocks like the day view (time, status when zoomed in), tap to open.
- Gemma confirmed working on the phone by the user.
