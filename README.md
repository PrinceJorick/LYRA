# LYRA Companion

> New here (human or AI agent)? Start with [`HANDOFF.md`](HANDOFF.md).

Expo + React Native + TypeScript companion app for the **LYRA Pod**, an experimental sensor pod
(sEMG + 6-axis IMU) researching possible convulsive seizure events.

> LYRA is an experimental research project. It is not a diagnostic or treatment device and must not
> replace professional medical evaluation or emergency services.

**Demo and live are kept apart.** The bundled records and the demo pod are simulated and labelled *DEMO MODE*. A real
LYRA Pod connects over Bluetooth and is labelled *LIVE DEVICE*; only its own measurements are shown as live. Live
alerts go to the wearer's care team through **LYRA Cloud** (Supabase) and the **LYRA Care Dashboard** (web); when the
phone is offline, Android can text contacts from its own SIM (opt-in). No paid SMS service is used. Demo alerts never
notify anyone. The detector model
(`models/seizeit2/`, `firmware/model/`) is experimental and not clinically validated; per decision D11 it runs on the
pod, and **pod firmware 0.2 does not run it yet**, so no live alert can occur today.

## System

```
BMI270 --I2C--> ESP32-S3 (firmware 0.2, NimBLE GATT) ==BLE protocol v1==> LYRA app (Android/iOS)
   LYRA app --HTTPS (offline queue)--> Supabase (Postgres + RLS) --Realtime, private channels--> Care Dashboard (web)
   LYRA app --offline only, Android--> SIM SMS --> caregiver
```

| Part | Where | Status |
|---|---|---|
| BLE protocol v1 (status, events, commands, device info, BMI270 telemetry) | [`docs/BLE_PROTOCOL.md`](docs/BLE_PROTOCOL.md) | Implemented; C/Python/TypeScript byte parity tested |
| Pod firmware: BMI270 at 25 Hz, BLE advertising and streaming, MAX17048 | [`firmware/lyra_pod_fw`](firmware/README.md) | Implemented, compiles (ESP-IDF v6.1.1). **Pending hardware test** |
| App BLE link: scan, connect, discovery, streaming, reconnect | `src/services/pod/blePodLink.ts` | Implemented; tested with a fake BLE module. **Pending hardware test** |
| Live Signal Preview from real accelerometer and gyroscope | `src/components/signal/SignalPanel.tsx` | Implemented. Pending hardware test |
| LYRA Cloud: auth, roles, RLS, Realtime broadcast, audit | [`docs/SUPABASE.md`](docs/SUPABASE.md) | Implemented; 25 policy tests (PGlite) + 18 hosted end-to-end checks pass |
| Offline-first sync (outbox, retries, idempotent ids, conflicts) | [`docs/SYNC.md`](docs/SYNC.md) | Implemented; self-check passes |
| Care Dashboard (caregivers, clinicians, admins), same design as the app | [`docs/DASHBOARD.md`](docs/DASHBOARD.md) | Live at **https://lyra-care.vercel.app** |
| Possible-event detector on the phone (port of the pod package) | [`docs/DETECTOR.md`](docs/DETECTOR.md) | Bit-exact with golden vectors; waits for ENV from the pod |
| Gemma 4 on-device assistant | [`docs/AI_ASSISTANT.md`](docs/AI_ASSISTANT.md) | Implemented; downloads on request |
| Caregiver alerts: dashboard online, SIM SMS offline (Android), composer (iOS) | [`docs/CAREGIVER_ALERTS.md`](docs/CAREGIVER_ALERTS.md) | Implemented |
| Background pod link (Android foreground service, iOS bluetooth-central) | [`docs/BACKGROUND_BLE.md`](docs/BACKGROUND_BLE.md) | Implemented. **Pending hardware test** |
| MyoWare sEMG sampling, on-pod detector, live possible-event alerts | `firmware/components/lyra_pod`, `mlm/c99` | Detector C code done and host-tested; **not integrated in the firmware** |

## What the app does

- **History**: month, week and day calendar. Tap a date to list its events, each with its ID, duration,
  status and an Observe action.
- **Observation**: a patient, witness or caregiver questionnaire (sections A–G) worded after ILAE seizure
  terminology. Every answer is optional and drafts can be saved. It never classifies the event.
- **Insights**: daily check-ins, medication adherence counts, and *Observed Patterns & Context* (associations
  with their denominators). There are no risk scores and no forecasts.
- **LYRA AI Assistant** (sparkles button on every tab): answers questions about your records on the phone,
  showing its thinking steps and streaming the reply. In this build it is **simulated** (fixed rules over your
  records, labelled as such); on-device Gemma 4 plugs into `services/ai` later ([`docs/AI_ASSISTANT.md`](docs/AI_ASSISTANT.md)).
- **Pod (Device screen)**: scan for a LYRA Pod, connect, start/stop streaming, see firmware, device ID, BMI270 status,
  battery (only from a real fuel-gauge reading) and the last measurement. Reconnects after an unexpected drop. The demo pod
  stays available for demonstrations.
- **Live preview (Home)**: real gyroscope and accelerometer magnitudes while the pod streams; otherwise the recorded
  SeizeIT2 replay (demo).
- **Care**: contacts with E.164 numbers, Alert SMS on/off, primary contact, seizure first aid, LYRA Cloud status,
  *Offline SMS fallback* (Android, with consent, dual-SIM choice, test SMS) and the real status of each alert
  (uploaded, acknowledged, SMS sent/delivered/failed).
- **LYRA Cloud** (Settings): patient sign-in, sync status, queued records, care-team invitations.
- **Connection & background** (Settings): keep the pod linked with the screen off; battery-optimisation help.
- **Demo data**: one sample dataset for Nov 26 – Dec 3, 2026 (`src/data/sampleData.ts`), labelled as demo
  everywhere.

## Download

The latest Android APK is attached to the newest [GitHub release](https://github.com/PrinceJorick/LYRA/releases/latest).
It is an internal test build and is not signed for the Play Store. Bluetooth works in the APK, not in Expo Go. LYRA Cloud
works only in builds made with the `EXPO_PUBLIC_SUPABASE_*` variables ([`docs/SUPABASE.md`](docs/SUPABASE.md)).

## Run

```bash
npm install
npx expo start        # then press i / a, or scan the QR code with Expo Go (no Bluetooth in Expo Go)
npx tsc --noEmit      # typecheck
npx expo lint         # lint
bun src/services/insights/insights.check.ts   # Insights counts on the sample data
bun src/services/ai/ai.check.ts               # assistant replies, streaming and length
bun src/services/pod/blePodLink.check.ts      # BLE link with a fake BLE module
bun src/services/cloud/cloud.check.ts         # offline outbox: retries, idempotency, refused records kept
npm run test:db                               # Supabase RLS, RPCs, Realtime authorization (in-process Postgres)
(cd dashboard && npm install && npm run dev)  # Care Dashboard on http://localhost:5173
npx eas-cli build -p android --profile preview  # APK (EAS)
```

Setup guides: [mobile app and builds](docs/MOBILE_SETUP.md), [hardware](docs/HARDWARE_SETUP.md),
[firmware](firmware/README.md), [BLE protocol](docs/BLE_PROTOCOL.md), [architecture](docs/ARCHITECTURE.md),
[Supabase](docs/SUPABASE.md), [sync](docs/SYNC.md), [caregiver alerts](docs/CAREGIVER_ALERTS.md),
[background BLE](docs/BACKGROUND_BLE.md), [dashboard](docs/DASHBOARD.md), [AI assistant](docs/AI_ASSISTANT.md),
[clinical safety](docs/CLINICAL_SAFETY.md), [troubleshooting](docs/TROUBLESHOOTING.md).

## Structure

```
src/app/         Expo Router routes: 5 tabs (Home, History, Insights, Reports, Care) + pairing,
                 device, event, alert, observation, summary, context-log, caregiver, settings, about, assistant,
                 cloud (LYRA Cloud), background (connection & background)
src/data/        Mock and sample data; sampleData.ts is the one event / check-in dataset
src/services/    pod/ (BLE protocol, live BLE link, demo pod), device/ (demo pod pairing), ml/ (model seam), events/,
                 notifications/ (SIM SMS fallback, local notifications), cloud/ (Supabase sync), reports/, insights/,
                 observation/, ai/ (assistant)
modules/         lyra-native: local Expo module (Android foreground service, SIM SMS, notifications; iOS counterpart)
supabase/        migrations (schema, RLS, Realtime) and PGlite policy tests
dashboard/       LYRA Care Dashboard (Vite + React), shares tokens and wording with src/
firmware/        lyra_pod_fw/ (ESP32-S3 BLE firmware), components/lyra_pod/ (protocol codec, pod runtime)
src/state/       App state; theme, own check-ins and action plan persist (AsyncStorage)
src/components/  Reusable UI + brand graphics (logo from assets/lyra-mark.png, abstract pod SVG)
ml/seizeit2/     Reproducible SeizeIT2 training pipeline (Python); dataset stays in pj-training-data/
models/seizeit2/ Trained model (C99 header for the pod), inference config, metrics, model card
mlm/             lyra_mlm: multimodal ML foundation (contracts, quality, features, Stage 3 prep)
ml/lyra/         ENV-path (D12) pipeline: SeizeIT2 extraction, benchmark, C99 export, final evaluation
firmware/model/  ESP32-S3 detector package (C99 features, model, event state machine, golden tests)
docs/            Architecture, BLE, hardware, Supabase, sync, alerts, background BLE, dashboard, AI, clinical safety
reports/lyra/    Pipeline report, manifests, ablation and resource measurements
```

[`mlm/`](mlm/README.md) (`lyra_mlm`) prepares the data: quality states, simulated MyoWare ENV,
features, labels and event confirmation. `ml/seizeit2/` trains and exports a model on its Stage 3
windows into `models/seizeit2/`. `ml/lyra/` is the pipeline for the pod itself: it trains on the simulated MyoWare
ENV signal at 50 Hz (D12) and exports a measured C99 package to `firmware/model/`. Results and limits are in
[`reports/lyra/lyra_report.md`](reports/lyra/lyra_report.md). The merge status of the two pipelines is in
[`docs/MLM_MERGE_GUIDE.md`](docs/MLM_MERGE_GUIDE.md).

Screens depend on `services/pod` (demo pod and live BLE link, both decoded by `protocol.ts`) and
`services/notifications`. `services/ml/index.ts` stays the mock: the detector runs on the pod (D11), and the app
receives possible events over BLE.
