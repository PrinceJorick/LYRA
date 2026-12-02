# LYRA: handoff for the next AI agent (or developer)

Last updated 2026-12-02 (app 0.4.3, dashboard live). Read this first, then `AGENTS.md` (Expo rules), then the doc for
the area you touch. `PROGRESS.md` is the session log; `context.md` is the long research and decision record
(decisions D1–D24, changelog at the end).

> LYRA is an EXPERIMENTAL research prototype, not a medical device. Never present simulated data as real, never call a
> possible event a seizure, never claim a test passed without evidence, never send unsolicited SMS to real people.

## 1. What LYRA is

A wearable pod (ESP32-S3 + BMI270 IMU, MyoWare sEMG planned, MAX17048 fuel gauge) streams sensor data over BLE to a
phone app. The phone runs an experimental possible-event detector, shows a 7–10 s cancel countdown, records the event,
and notifies the wearer's care team through LYRA Cloud (Supabase) and the LYRA Care Dashboard (web). Offline, Android
can text contacts from the phone's own SIM; iOS offers the SMS composer. No paid SMS service.

```
pod --BLE protocol v1--> phone app (Expo, Android/iOS) --outbox/HTTPS--> Supabase (Postgres + RLS)
                         detector on phone, Gemma 4 on phone             --Realtime (private, ids only)--> dashboard
```

## 2. Where things are

| Area | Path | Doc |
|---|---|---|
| Phone app (Expo SDK 58, RN 0.88 New Arch, Expo Router) | `src/` (screens in `src/app/`) | `docs/MOBILE_SETUP.md` |
| Native helpers (Kotlin/Swift local module) | `modules/lyra-native` | `docs/BACKGROUND_BLE.md`, `docs/CAREGIVER_ALERTS.md` |
| BLE link + protocol | `src/services/pod/` | `docs/BLE_PROTOCOL.md` |
| Detector on the phone | `src/services/detector/` | `docs/DETECTOR.md` |
| Assistant + Gemma 4 | `src/services/ai/` (`gemma.ts`) | `docs/AI_ASSISTANT.md` |
| Cloud sync (offline outbox) | `src/services/cloud/` | `docs/SYNC.md` |
| Backend (schema, RLS, Realtime) | `supabase/migrations/`, tests `supabase/tests/`, demo seed `supabase/seed/demo.ts` | `docs/SUPABASE.md` |
| Care Dashboard (Vite + React 19) | `dashboard/` (imports tokens/wording from `../src`) | `docs/DASHBOARD.md` |
| Pod firmware 0.2 (BMI270 + NimBLE, protocol v1) | `firmware/lyra_pod_fw/` | `firmware/README.md`, `docs/HARDWARE_SETUP.md` |
| Kyle's bench firmware (BOOT button = simulated event, draft protocol, no sensors) | `firmware/pod_ble/` | header of `main.c` |
| Detector C99 package (source of the phone port) | `firmware/model/` | its `README.md` |
| ML pipelines (SeizeIT2) | `ml/`, `mlm/`, `models/`, `reports/` | `docs/DETECTOR_COMPARISON.md`, `docs/MLM_MERGE_GUIDE.md` |
| Architecture, safety | — | `docs/ARCHITECTURE.md`, `docs/CLINICAL_SAFETY.md`, `docs/TROUBLESHOOTING.md` |

## 3. Live systems and accounts

| What | Where |
|---|---|
| Supabase project | `lyra`, ref `xxgninitbpuaumyijgie`, ap-southeast-1 (org of GitHub user PrinceJorick; free tier, 2-project limit: another project was paused to make room) |
| Dashboard | https://lyra-care.vercel.app (Vercel project `lyra-care`, static deploy of `dashboard/dist`) |
| EAS | project `@daks_69/lyra`, profile `preview` (APK, env `preview` holds `EXPO_PUBLIC_SUPABASE_URL` / `_PUBLISHABLE_KEY`) |
| Releases | GitHub `PrinceJorick/LYRA` releases (`v0.4.0-preview`, …) carry the APK |
| Demo accounts (password kept outside the repo, ask the owner; `supabase/seed/demo.ts` resets them with `DEMO_PASSWORD`) | `demo.patient@example.com` (phone), `demo.caregiver@example.com`, `demo.clinician@example.com` (verified) |
| Test phone | Xiaomi 14T, Android 16 / HyperOS, MediaTek (llama.rn GPU backend unsupported → CPU) |

Secrets are not in the repo: the DB password and service-role key were kept outside it. Public values (URL,
publishable key) are in git-ignored `.env` and `dashboard/.env`. Never commit the service-role key.

## 4. Commands

```bash
npx tsc --noEmit && npx expo lint          # required before calling anything done (AGENTS.md)
npx expo-doctor
npm run test:db                            # 26 RLS/RPC/Realtime-authorization tests (PGlite, offline)
bun src/services/detector/detector.check.ts   # phone detector vs pod golden vectors (must be 0 failures)
bun src/services/cloud/cloud.check.ts         # offline outbox
bun src/services/pod/blePodLink.check.ts      # BLE link state machine (fake BLE)
bun src/services/ai/ai.check.ts && bun src/services/insights/insights.check.ts
(cd mlm && uv run --extra dev pytest tests/test_firmware_core.py tests/test_app_pod_protocol.py)  # protocol parity
SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node supabase/tests/hosted.e2e.mjs  # 18 hosted checks
(cd dashboard && npm run build)            # then: npx vercel deploy dist --prod (from a copy of dist)
npx eas-cli build -p android --profile preview --non-interactive   # APK; bump app.json version + versionCode first
supabase db push --remote                  # migrations (needs SUPABASE_DB_PASSWORD)
node scripts/export_detector_ts.mjs        # regenerate src/services/detector/model.ts after ml/lyra/export_c.py
```

Gotchas:
- Use `npx expo install` for packages. `llama.rn` needs its postinstall (downloads native libs); it is approved in
  `package.json` → `allowScripts` and pinned to `0.13.0-rc.12`. Upgrading changes the key: re-approve.
- Web browser notifications: `dashboard/src/lib/notify.ts` (LYRA's own on/off on top of the browser permission; a page cannot revoke the permission itself).
- APK is arm64-v8a only (`expo-build-properties`). `android/` and `ios/` are generated; never edit them.
- Expo Router hash links: the dashboard uses hash routes; Supabase auth redirects add `#access_token…`, handled in
  `dashboard/src/App.tsx` (`routeOf`, `PASSWORD_RECOVERY`).
- HyperOS ignores the standard "ignore battery optimisation" dialog and opens its own Battery saver page; choose
  "No restrictions" (verified on the test phone).

## 5. State of every feature (2026-12-02)

| Feature | State | Evidence |
|---|---|---|
| Sample/demo data, history, ILAE-informed observation, insights, reports | Done | earlier sessions |
| BLE protocol v1 + firmware 0.2 (BMI270 streaming) | Implemented, compiles | **never run on an assembled pod** |
| App BLE link, live preview, background reconnect, Android foreground service | Implemented | fake-BLE check; no pod tested |
| Detector on the phone | Bit-exact port | golden vectors 0 failures; **holds forever until the pod streams MyoWare ENV** (firmware/protocol work) |
| LYRA Cloud: auth, RLS, Realtime, audit, account deletion, delete_my_account | Done | 26 PGlite + 18 hosted tests; phone↔web round trip, offline queue verified on the phone |
| Care Dashboard | Live | browser checks at 390/1280 px, light/dark |
| Caregiver alerts: dashboard online, SIM SMS (Android) / composer (iOS) offline | Implemented | SIM SMS never actually sent (needs consent + a real recipient) |
| Gemma 4 E2B/E4B on-device assistant | Done | user confirmed it works on the Xiaomi 14T (E2B) |
| Onboarding (Bluetooth/background, battery, notifications) | Done | walked through on the Xiaomi 14T: permissions granted, LYRA in the doze whitelist |
| Sign-in redesign (phone + web), eye button, password reset | Done | phone eye toggle + sign-in verified; web reset email flow not exercised end to end |
| iOS | Not built (user said don't build yet) | — |
| Web Push / native push | Not implemented | — |

## 6. Alert vibration

`src/services/alertHaptics.ts`: on a possible event, three strong 500 ms pulses (250 ms gaps); then an 80 ms pulse each
second, a double pulse in the last 3 seconds; a 700 ms buzz when the countdown ends; vibration stops with one short
pulse on cancel. Android vibrates through `LyraNative.vibrateAlarm` with **alarm usage**: plain RN `Vibration` /
expo-haptics did nothing on the HyperOS test phone (silent / Do Not Disturb / touch haptics off drop vibrations without
a usage). The background notification channel (`lyra_alerts_v2`) uses the same 3-pulse pattern. Care → Alert
settings → *Vibrate during alerts* (default on). iOS has fixed-length vibrations; it gets the same rhythm.

## 7. Demo data

Both apps show one fixed sample history (Nov 26 – Dec 3, 2026: 5 events, 3 observations, 5 check-ins), defined once in
`src/data/sampleData.ts`. *Reset demo data*: phone Settings → Demo (local history + the cloud record when signed in
with a demo account); web Settings → Demo (demo accounts only). The cloud side is `reset_demo_data()`
(`supabase/migrations/20261202000300_reset_demo.sql`, generated by `TZ=Asia/Manila bun scripts/gen_demo_reset_sql.ts`;
regenerate it whenever the sample data changes).

## 8. Wi-Fi

- App: `expo-network` shows the connection type (LYRA Cloud screen) and warns before the Gemma download on mobile data.
  Sync itself works on any connection.
- Pod link over Wi-Fi (Kyle, `src/services/pod/wifi.ts`, `docs/BLE_PROTOCOL.md` → *Wi-Fi transport*): where there is
  no BLE module (Expo Go, web) the app reaches the pod at `ws://lyra-pod.local/pod` (or `EXPO_PUBLIC_POD_HOST`), same
  payloads as BLE (status, event, command, device info; no telemetry channel, so the phone detector does not run over
  Wi-Fi). No authentication or encryption yet.
- Pod firmware: neither `firmware/lyra_pod_fw` nor `firmware/pod_ble` in this repo implements that WebSocket server
  (BLE only; `lyra_pod_fw` REQUIRES `bt`, not `esp_wifi`). The pod side must be added before Wi-Fi works end to end.
  Uploading straight from the pod to LYRA Cloud would also need provisioning, TLS and device credentials.

## 9. Open tasks (priority order)

1. **Verify Gemma on the phone**: Settings → On-device AI → Download E2B, then ask the assistant; record load time,
   tokens/s and memory in `PROGRESS.md`.
2. **MyoWare ENV**: firmware must sample the ENV pin (≥1 kHz ADC → 20 ms bins → 50 Hz, gain calibration) and stream it
   (protocol v1 extension), then call `phoneDetector.pushEnv`. Until then no automatic alert exists.
3. **Pod bring-up**: flash `firmware/lyra_pod_fw`, confirm pins (GPIO8/9 defaults are unverified), run the checklist in
   `docs/HARDWARE_SETUP.md`. Note: the app requires the protocol-v1 characteristics incl. device info and telemetry;
   Kyle's `firmware/pod_ble` (draft protocol) will be rejected as "GATT service incomplete" unless the app or that
   firmware is aligned.
4. SIM SMS real-send test (to a consenting own number), background link test with a pod (`docs/BACKGROUND_BLE.md`).
5. iOS build (needs an Apple Developer account), Web Push / native push, Companion Device Manager.
6. Turn off "Allow public access" in Supabase Realtime settings (hardening; private broadcasts already require RLS).

## 10. Rules the user has set

- Concise reports; say what was tested and what was not. Do not invent results.
- Design: copy the native app's look (tokens in `src/theme/colors.ts`), no "AI slop" (no pulsing badges, gradients for
  decoration, generic cards). Long text goes behind "More info" pop-ups. Theme default = System.
- No Google/Apple sign-in for now. No paid SMS. Don't build iOS yet.
- The user often asks to "push merge deploy": feature branch → PR → merge commit into `main` → deploy dashboard →
  EAS APK → GitHub release with the APK.
