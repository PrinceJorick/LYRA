# Keeping the pod connected in the background

Settings → **Connection & background**. Code: [`src/services/pod/background.ts`](../src/services/pod/background.ts),
[`src/services/pod/blePodLink.ts`](../src/services/pod/blePodLink.ts),
[`modules/lyra-native`](../modules/lyra-native).

**No phone OS guarantees an uninterrupted Bluetooth link.** LYRA shows when the link is down and reconnects when it can.

## What "Keep connected in the background" does

| | Android | iOS |
|---|---|---|
| Keeps the app running | Foreground service `LyraLinkService`, type `connectedDevice`, with a low-priority "LYRA pod link active" notification, while a pod link exists (connecting … streaming, reconnecting, Bluetooth off) | `UIBackgroundModes: bluetooth-central` (app.json). iOS delivers pod notifications to the suspended app |
| Reconnects after a drop | 1, 2, 5, 10, 20 s, then every 30 s without a limit (off: 5 tries, then Retry) | same |
| Bluetooth off → on | Reconnects to the same pod | same |
| App relaunched | Reconnects to the last pod (unless the person disconnected it by hand) | same; plus Core Bluetooth state restoration (`restoreIdentifierKey: lyra-pod-central`) can relaunch the app for pod events after iOS ended it |
| Possible event while in the background | Local notification "Open LYRA now to cancel" | same |

The service is started once per link, while the app is in the foreground (the person tapped Connect, or the app
reconnected at launch). It is not restarted from the background, which Android 12+ restricts.

## Limits

- **Swiped away / force-stopped:** the link ends (Android stops the service in `onTaskRemoved`; iOS does not relaunch
  apps the person closed). Open LYRA to reconnect.
- **Phone restart:** nothing runs until LYRA is opened. A boot receiver was not added: without the app's JS, a service
  could not maintain the link.
- **Battery savers:** stock Android respects the foreground service. Several makers stop apps anyway. LYRA shows the
  battery-optimisation state, opens the system list, and shows steps for Xiaomi/HyperOS, Samsung, Huawei, OnePlus,
  OPPO/realme and vivo. See https://dontkillmyapp.com.
- **Out of range, pod battery flat:** reconnect attempts continue (background mode) and the dashboard's pod status
  goes stale ("last reported connected N min ago").
- **Companion Device Manager:** not used. `react-native-ble-manager` supports CDM association (`companionScan`), which
  would allow starting the service from the background and some battery exemptions. Deferred until there is a pod to
  test the association flow with; the plugin option is `companionDeviceEnabled`.

## Permissions

| Android | Permission | When asked |
|---|---|---|
| 12+ | `BLUETOOTH_SCAN` (neverForLocation), `BLUETOOTH_CONNECT` | First scan |
| ≤ 11 | `ACCESS_FINE_LOCATION` | First scan |
| all | `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_CONNECTED_DEVICE` | Install-time |
| 13+ | `POST_NOTIFICATIONS` | Turning background mode on |

Android 14+ refuses a `connectedDevice` service without a granted Bluetooth permission; LYRA then simply runs without
it (no crash).

Not used for this: Accessibility Services (they are for assistive features, not for keeping apps alive).

## Testing

Needs a pod running firmware 0.2+ ([`HARDWARE_SETUP.md`](HARDWARE_SETUP.md)).

1. Settings → Connection & background → on (allow notifications). Connect the pod.
2. `adb shell dumpsys activity services com.lyra.companion | grep LyraLinkService` shows the service, and the
   notification is visible.
3. Screen off 10 min; the pod's event still opens the alert. Home → Live preview resumes.
4. Pod off → Reconnecting; pod on → reconnects without touching the phone.
5. Disconnect by hand → the notification disappears, no reconnect.
6. Swipe the app away → notification disappears.
