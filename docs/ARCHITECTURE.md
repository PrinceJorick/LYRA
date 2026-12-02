# LYRA architecture

EXPERIMENTAL research prototype, not a medical device. See [`CLINICAL_SAFETY.md`](CLINICAL_SAFETY.md).

```
LYRA pod (ESP32-S3 + BMI270)                         LYRA Cloud (Supabase)
  BLE GATT, protocol v1                               Postgres + RLS (source of truth)
        │                                             Auth (email + password)
        ▼                                             Realtime: private topic patient:<id>
Phone app (Expo, Android + iOS)  ── HTTPS upload ──►  RPC sync_event / tables
  records every event locally first                        │ trigger: minimal broadcast (ids only)
  outbox: retries, idempotent ids                          ▼
  offline fallback: SIM SMS (Android) /              Care dashboard (web, Vite + React)
                    composer + notification (iOS)      caregivers, clinicians, administrators
                                                       fetch through RLS, then subscribe;
  ◄── Realtime: acknowledgments ──────────────────     acknowledge, notes, observations
```

| Part | Where | Docs |
|---|---|---|
| Pod firmware | `firmware/lyra_pod_fw` | [`HARDWARE_SETUP.md`](HARDWARE_SETUP.md), [`BLE_PROTOCOL.md`](BLE_PROTOCOL.md) |
| Phone app | `src/` (Expo Router screens in `src/app`) | [`MOBILE_SETUP.md`](MOBILE_SETUP.md) |
| Native helpers | `modules/lyra-native` (local Expo module) | [`BACKGROUND_BLE.md`](BACKGROUND_BLE.md), [`CAREGIVER_ALERTS.md`](CAREGIVER_ALERTS.md) |
| Backend | `supabase/migrations`, tests in `supabase/tests` | [`SUPABASE.md`](SUPABASE.md) |
| Offline sync | `src/services/cloud` | [`SYNC.md`](SYNC.md) |
| Dashboard | `dashboard/` | [`DASHBOARD.md`](DASHBOARD.md) |
| Assistant (Gemma 4 on the phone) | `src/services/ai` | [`AI_ASSISTANT.md`](AI_ASSISTANT.md) |
| Possible-event detector (on the phone) | `src/services/detector` | [`DETECTOR.md`](DETECTOR.md) |
| First-run setup | `src/app/onboarding.tsx` | [`BACKGROUND_BLE.md`](BACKGROUND_BLE.md) |

## Principles

- **The phone records first.** An event exists on the phone before anything is sent. Upload failures never delete it.
- **The database is the record.** Realtime messages only say "something changed" (ids, no health data). Clients
  refetch through RLS. A client that was disconnected catches up with a fetch, not with replayed messages.
- **Access is explicit.** A patient owns their record and invites each caregiver or clinician by email. Roles
  (caregiver, clinician, administrator) never grant access to a patient by themselves.
- **No paid SMS service.** Online, caregivers see alerts on the dashboard. Offline, Android can text from the phone's
  own SIM; iOS offers the SMS composer (Apple allows no automatic SMS).
- **Honest status.** "Recorded on the phone", "uploaded", "acknowledged" and "SMS sent/delivered" are separate states.
  Uploaded is not seen; sent is not delivered.

## Shared code between app and dashboard

The dashboard imports from the app source (`../src`): design tokens (`src/theme/colors.ts`, turned into CSS
variables), event labels (`src/services/events`) and the ILAE-informed observation wording
(`src/services/observation`). One wording and one palette for both products.

## Platform parity

| Feature | Android | iOS | Why different |
|---|---|---|---|
| Screens, navigation, design | Same | Same | Shared React Native code |
| BLE pod link | react-native-ble-manager | same | — |
| Background link | Foreground service (connectedDevice) + notification | Core Bluetooth `bluetooth-central` mode + state restoration | OS mechanisms differ |
| Offline caregiver SMS | Automatic from the SIM (opt-in) | Composer, person presses Send | iOS has no public API for automatic SMS |
| Local notifications | Yes | Yes | — |
| Battery-optimisation settings | Yes (with maker-specific tips) | Not applicable | — |

iOS has not been built or run in this repository yet (no macOS/Apple developer account in this environment); see
[`MOBILE_SETUP.md`](MOBILE_SETUP.md#ios).
