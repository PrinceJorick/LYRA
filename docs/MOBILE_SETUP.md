# Mobile app setup (Expo, BLE, builds)

## Versions

| | Version |
|---|---|
| Expo SDK | 58 (`expo ~58.1.0`) |
| React Native | 0.88.1 (New Architecture only) |
| Expo Router | 58 |
| BLE library | `react-native-ble-manager` 13.0.2 (TurboModule, Expo config plugin included) |
| Backend client | `@supabase/supabase-js` 2.120 (session in AsyncStorage) |
| Native helpers | `modules/lyra-native` (local Expo module: foreground service, SIM SMS, local notifications, battery settings) |
| On-device LLM | `llama.rn` 0.13 (llama.cpp) for Gemma 4, `expo-file-system` for the model download |

`react-native-ble-plx` was not used: its compatibility table stops at Expo 51, and RN 0.88 has no legacy
architecture. `react-native-ble-manager` 12+ targets the New Architecture.

## Expo Go vs builds

Expo Go contains neither the BLE module nor `lyra-native`. In Expo Go and on the web, the app runs normally, but the Live pod
section says *Bluetooth unavailable*. The demo pod, history, insights, reports and care screens all work.

To use a real pod, install a build that contains the native module: the **preview APK** (below) or a local build.

```bash
npx expo run:android        # local debug build on a connected phone (needs Android SDK; generates android/)
npx eas-cli build -p android --profile preview   # installable APK from EAS (what releases use)
```

A dedicated development-client profile is not set up (it would add `expo-dev-client`). The preview APK is the BLE
test build.

`android/` and `ios/` are generated (Continuous Native Generation) and git-ignored. Native settings live in
`app.json`.

## BLE configuration (`app.json`)

```json
["react-native-ble-manager", {
  "isBleRequired": false,
  "neverForLocation": true,
  "bluetoothAlwaysPermission": "LYRA connects to your LYRA Pod over Bluetooth to …"
}]
```

- `isBleRequired: false`: the app installs on phones without BLE (the live pod is optional).
- `neverForLocation: true`: Android 12+ scans without location; location permissions get `maxSdkVersion 30`.
- Background BLE: Android foreground service from `modules/lyra-native`; iOS `ios.infoPlist.UIBackgroundModes:
  ["bluetooth-central"]` in app.json. See [`BACKGROUND_BLE.md`](BACKGROUND_BLE.md).

### Android permissions

| Android | Declared | Asked at runtime (first scan) |
|---|---|---|
| 12+ (API 31+) | `BLUETOOTH_SCAN` (neverForLocation), `BLUETOOTH_CONNECT` | Nearby devices |
| ≤ 11 | `BLUETOOTH`, `BLUETOOTH_ADMIN`, `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` (max SDK 30) | Location |

If Bluetooth is off, the Device screen shows *Turn on Bluetooth* (Android opens the system prompt).

### iOS

`NSBluetoothAlwaysUsageDescription` is set by the plugin. iOS asks on first scan. Denied → state *Bluetooth off* with
"Bluetooth permission was denied"; change it in Settings → LYRA.

**Not built or run on iOS yet.** An iOS build needs an Apple Developer account (EAS manages signing):

```bash
npx eas-cli build -p ios --profile preview     # internal distribution (registered devices) or a simulator build
```

Differences by design: no automatic SMS (composer instead), no foreground service (Core Bluetooth background mode),
no battery-optimisation screen. The Swift side of `lyra-native` implements notifications and reports the rest as
unsupported.

## Startup safety

- The BLE native module is loaded on the first **Scan**, inside `try/catch`, never at app start. Missing module (Expo
  Go, web), unsupported hardware or a failed `start()` → state *unsupported*, never a crash.
- `react-native-ble-manager` throws at import when its native module is missing; the lazy `require` avoids that.
- `lyra-native` is loaded with `requireOptionalNativeModule`: missing (Expo Go, web, old APK) = features report
  unavailable, never a crash.
- LYRA Cloud with no `EXPO_PUBLIC_SUPABASE_URL`: the app stays phone-only and says so.
- Storage reads fall back to defaults on any error.

## EAS profiles (`eas.json`)

| Profile | Output | Use |
|---|---|---|
| `preview` | Android APK, internal distribution | Testing and the GitHub release APK |

Environment variables (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) are read at build time;
see [`SUPABASE.md`](SUPABASE.md#setup). `.env` is not uploaded to EAS (`.easignore`); use EAS environment variables.

Version: `app.json` `version` 0.4.1, Android `versionCode` 5, iOS `buildNumber` 5. Bump all for each release.

The APK is built for arm64-v8a only (`expo-build-properties`), which keeps llama.rn's native libraries small. `llama.rn` is pinned to `0.13.0-rc.12` and its postinstall (native library download) is approved in `package.json` → `allowScripts`.

## Checks

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
bun src/services/pod/blePodLink.check.ts          # BLE link state machine with a fake BLE module
bun src/services/cloud/cloud.check.ts             # offline outbox, retries, idempotency
bun src/services/insights/insights.check.ts
bun src/services/ai/ai.check.ts
npm run test:db                                   # Supabase RLS / RPC / Realtime authorization (PGlite)
(cd dashboard && npm run build)                   # web dashboard typecheck + build
cd mlm && uv run --extra dev pytest tests/test_firmware_core.py tests/test_app_pod_protocol.py   # protocol parity
```

## Install the APK

Download from the build page or the GitHub release, open it on the phone, allow "Install unknown apps" for the
browser/file manager. An APK signed with the same EAS keystore installs over the previous version and keeps data.
