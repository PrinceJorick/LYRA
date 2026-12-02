# Possible-event detector (runs on the phone)

The trained detector does not run on the pod's ESP32-S3 in this product. The pod streams sensor data over BLE and the
phone app runs the detector: `src/services/detector/`.

| File | What |
|---|---|
| `core.ts` | Port of `firmware/model` (C99): window quality, 13 features, XGBoost model + Platt calibration, candidate-event state machine |
| `model.ts` | Generated from `firmware/model/lyra_model.h` by `node scripts/export_detector_ts.mjs` (40 trees, `lyra-esp32s3-convulsive`) |
| `index.ts` | Live pipeline: 4 s windows every 2 s from the live pod; alerts start the normal countdown |
| `detector.check.ts` | Parity with the pod package on `firmware/model/test/golden_vectors.bin` |

`bun src/services/detector/detector.check.ts`: 43 windows, 312 features (max relative difference 0), 24 probabilities
(max absolute difference 0), 438 state-machine steps, 0 failures: the phone computes exactly what the C package does.

## Inputs and status

- Motion: BMI270 telemetry (g, °/s) converted to m/s² and rad/s.
- Muscle: MyoWare 2.0 ENV at 50 Hz, calibrated to uV-equivalent (see `firmware/model/README.md`). **Pod firmware 0.2
  does not sample or stream ENV, and BLE protocol v1 has no ENV field.** Until it does, every window is invalid and the
  detector holds (Device screen: *Waiting for ENV*). It never alerts on motion alone, because the model was not
  trained or validated for that.
- Lost samples reset the window; a gap longer than 6 s resets the state machine.
- Alerts: threshold 0.015, 3 windows to open, 3 to close, 60 s refractory (from `lyra_detector_config.h`).

## To finish

1. Firmware: sample the MyoWare ENV pin (≥ 1 kHz ADC, 20 ms bins → 50 Hz) with the per-device gain calibration.
2. Protocol: add ENV samples to the telemetry characteristic (or a new one) and call `phoneDetector.pushEnv`.
3. Test on recorded and live data. The model is experimental and not clinically validated.
