# Troubleshooting

## BLE and hardware

| Symptom | Check |
|---|---|
| Live pod says *Bluetooth unavailable* | You are in Expo Go or the web build. Install the APK ([MOBILE_SETUP.md](MOBILE_SETUP.md)) |
| *Permission required* | Android: Settings → Apps → LYRA Companion → Permissions → Nearby devices (Android ≤ 11: Location) → Allow. Then Scan again |
| *Bluetooth off* | Turn Bluetooth on (button on the Device screen on Android). iOS: also Settings → LYRA → Bluetooth |
| "No LYRA pod found" | `idf.py monitor` must show `advertising as LYRA-XXXX`. Pod powered? Already connected to another phone (one connection only; disconnect it)? Within a few metres? Android ≤ 11 also needs Location services on |
| Pod found, connection fails / times out | Move closer; power-cycle the pod; toggle phone Bluetooth. Android error 133 is common on the first try; Retry. The app retries 5 times after an unexpected drop |
| "LYRA GATT service incomplete (missing …)" | The pod runs older firmware or a different app. Flash `firmware/lyra_pod_fw` 0.2+. On Android, stale GATT caches clear when you toggle Bluetooth |
| "Incompatible pod firmware (unsupported protocol version N)" | App and firmware speak different protocol versions. Update whichever is older; never mix |
| Connected, BMI270 shows *Not detected at boot* | Log shows `BMI270 init failed at 0x68`. Check 3.3 V, GND, SDA/SCL pins (`idf.py menuconfig` → LYRA pod), SDO level vs address (0x68/0x69), CSB tied high, pull-ups |
| BMI270 *Read errors* | Loose wire or bus noise. Shorten wires, add 2.2–4.7 kΩ pull-ups. The firmware re-initialises after 10 failures |
| Start streaming, but no data | The status shows "No data for N s". Check the log for `telemetry stream started`. Write error 0x81 = ATT MTU too small (old Android BLE stack); the app requests MTU 185 |
| Many "lost" samples | Weak link or a busy phone. Losses are counted, not hidden. Move closer; keep the app in the foreground |
| Preview says *Interrupted* | No packet for 1.5 s: pod off, out of range, or reconnecting. The traces are the last data received, not live |
| Unexpected disconnects | Battery low (brown-out resets show in the log as a reboot), range, or the phone's battery saver. Exempt LYRA from battery optimisation |
| Battery says "No fuel gauge reading" | MAX17048 not found at 0x36 (`W fuel:` in the log). Expected without a gauge; no percentage is invented |

## LYRA Cloud and alerts

| Symptom | Check |
|---|---|
| Settings → LYRA Cloud: *Not set up in this build* | The APK was built without `EXPO_PUBLIC_SUPABASE_URL`/`_PUBLISHABLE_KEY`. Set the EAS env vars and rebuild |
| *Check your email to confirm the account* | Supabase email confirmation is on. Confirm, then sign in |
| *Not a patient account* | The phone app uploads a patient's records. Caregivers and clinicians use the web dashboard |
| *Offline, records queued* | No connection or server unreachable; retries automatically. Records stay on the phone |
| *Some records were refused* | LYRA Cloud rejected them (e.g. access changed). They stay on the phone; Settings → LYRA Cloud → Retry |
| *Live updates: Reconnecting* | Realtime connection lost; it rejoins and refetches. Check "Allow public access" is off **and** the migration's Realtime policy exists |
| Dashboard shows no patients | Accept the invitation under Invitations (signed in with the invited email). Clinician invitations need admin verification first |
| Acknowledgment not shown on the phone | The phone refetches on Realtime messages and when opened. Pull it to the foreground; check *Live updates* |
| Alert says *Caregivers not notified* | The event did not reach LYRA Cloud within 20 s and no SIM SMS went out (iOS, fallback off, no SIM/permission). Text or call the contact |
| SIM SMS *Failed* (`generic_failure`) | Often no credit / no SMS plan / blocked premium routes. Try a normal SMS from the phone |
| SIM SMS *Sent* but never *Delivered* | Many carriers send no delivery report. Sent = left the phone |
| No test SMS button | Android only, and only after turning on Offline SMS fallback (it asks for SMS permission) |
| No SMS after a demo alert | Correct: demo alerts never send |

## Background link

| Symptom | Check |
|---|---|
| Link drops when the screen is off | Settings → Connection & background: on; battery optimisation *Unrestricted*; maker steps shown there (Xiaomi: Battery saver → No restrictions + Autostart) |
| No "LYRA pod link active" notification | Notifications denied (Android 13+), or no pod link yet. The service only runs while a pod link exists |
| Link gone after swiping LYRA away | Expected. Open LYRA; with background mode on it reconnects to the last pod |

## Onboarding, background and AI

| Symptom | Check |
|---|---|
| Battery step opens a "Battery details" page instead of a dialog | HyperOS / MIUI: choose **No restrictions**, then go back; the step shows "Done" |
| Setup does not appear | It shows once. Settings → *Show setup again* |
| *Download incomplete* for Gemma | Wi-Fi dropped or the app was closed; download again (partial files are deleted) |
| Assistant still says *Simulated* after downloading | Close and reopen the assistant; the model is checked when it opens |
| Gemma answers slowly or *Could not load the model* | E4B needs ~5 GB free memory; use E2B. On MediaTek phones it runs on the CPU |

## Android

| Symptom | Check |
|---|---|
| App exits on startup | `adb logcat -b crash` and `adb logcat *:E ReactNativeJS:V`. Earlier quit bug (Reports tab, invalid `accessibilityRole="row"`) is fixed in 0.1.0+. BLE is not touched at startup |
| Native module initialisation failure | Seen as *Bluetooth unavailable* in the app, not a crash. A build without `react-native-ble-manager` in `app.json` plugins lacks permissions; rebuild |
| BLE permissions missing in system settings | The APK predates the BLE plugin (0.1.x). Install 0.2.0+ |
| SMS / notification permissions missing | The APK predates `lyra-native` (0.2.x). Install 0.3.0+ |
| APK does not install | Uninstall a version signed with a different key; allow unknown sources; `versionCode` must not go down |
| EAS build fails | Run `npx expo-doctor` and `npx expo install --fix`; read the "Run gradlew" step in the EAS log |
