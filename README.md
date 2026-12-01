# LYRA Companion

Expo + React Native + TypeScript companion app for the **LYRA Pod**, an experimental sensor pod
(sEMG + 6-axis IMU) researching possible convulsive seizure events.

> LYRA is an experimental research project. It is not a diagnostic or treatment device and must not
> replace professional medical evaluation or emergency services.

**Everything in this app is simulated demo data:** pod pairing and battery, the possible-event alert
and caregiver notification. No Bluetooth, SMS or calls. An experimental model trained on the public
SeizeIT2 dataset is exported for the pod firmware (`models/seizeit2/`, see its README). Per decision
D11 it runs on the pod, not in the app, so the app does not use it yet. It is not clinically validated.

## What the app does

- **History**: month, week and day calendar. Tap a date to list its events, each with its ID, duration,
  status and an Observe action.
- **Observation**: a patient, witness or caregiver questionnaire (sections A–G) worded after ILAE seizure
  terminology. Every answer is optional and drafts can be saved. It never classifies the event.
- **Insights**: daily check-ins, medication adherence counts, and *Observed Patterns & Context* (associations
  with their denominators). There are no risk scores and no forecasts.
- **LYRA AI Assistant** (sparkles button on every tab): answers questions about your records on the phone,
  showing its thinking steps and streaming the reply. In this build it uses a records engine; on-device Gemma
  plugs into `services/ai` later.
- **Demo data**: one sample dataset for Nov 26 – Dec 3, 2026 (`src/data/sampleData.ts`), labelled as demo
  everywhere.

## Download

The latest Android APK is attached to the newest [GitHub release](https://github.com/PrinceJorick/LYRA/releases/latest).
It is an internal test build and is not signed for the Play Store.

## Run

```bash
npm install
npx expo start        # then press i / a, or scan the QR code with Expo Go
npx tsc --noEmit      # typecheck
npx eslint src        # lint
bun src/services/insights/insights.check.ts   # Insights counts on the sample data
bun src/services/ai/ai.check.ts               # assistant replies, streaming and length
npx eas-cli build -p android --profile preview  # APK (EAS)
```

## Structure

```
src/app/         Expo Router routes: 5 tabs (Home, History, Insights, Reports, Care) + pairing,
                 device, event, alert, observation, summary, context-log, caregiver, settings, about, assistant
src/data/        Mock and sample data; sampleData.ts is the one event / check-in dataset
src/services/    device/ (BLE seam), ml/ (model seam), events/, notifications/, reports/,
                 insights/ (adherence + associations), observation/ (questionnaire), ai/ (assistant)
src/state/       App state; theme, own check-ins and action plan persist (AsyncStorage)
src/components/  Reusable UI + brand graphics (logo from assets/lyra-mark.png, abstract pod SVG)
ml/seizeit2/     Reproducible SeizeIT2 training pipeline (Python); dataset stays in pj-training-data/
models/seizeit2/ Trained model (C99 header for the pod), inference config, metrics, model card
mlm/             lyra_mlm: multimodal ML foundation (contracts, quality, features, Stage 3 prep)
ml/lyra/         ENV-path (D12) pipeline: SeizeIT2 extraction, benchmark, C99 export, final evaluation
firmware/model/  ESP32-S3 detector package (C99 features, model, event state machine, golden tests)
reports/lyra/    Pipeline report, manifests, ablation and resource measurements
```

[`mlm/`](mlm/README.md) (`lyra_mlm`) prepares the data: quality states, simulated MyoWare ENV,
features, labels and event confirmation. `ml/seizeit2/` trains and exports a model on its Stage 3
windows into `models/seizeit2/`. `ml/lyra/` is the pipeline for the pod itself: it trains on the simulated MyoWare
ENV signal at 50 Hz (D12) and exports a measured C99 package to `firmware/model/`. Results and limits are in
[`reports/lyra/lyra_report.md`](reports/lyra/lyra_report.md). The merge status of the two pipelines is in
[`docs/MLM_MERGE_GUIDE.md`](docs/MLM_MERGE_GUIDE.md).

To integrate real parts, replace the exports in `services/device/index.ts` (BLE) and
`services/notifications/index.ts` (SMS/push); screens only depend on those interfaces.
`services/ml/index.ts` stays the mock: the detector runs on the pod (D11), and the app will receive
possible events over BLE.
