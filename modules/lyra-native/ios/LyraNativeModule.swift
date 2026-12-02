import ExpoModulesCore
import UserNotifications

// iOS side of LyraNative. iOS has no public API to send SMS without the person pressing Send, and no foreground
// services: background BLE uses Core Bluetooth's bluetooth-central mode (app.json) instead. So the SMS and service
// functions report "unsupported"; only local notifications do something.
public class LyraNativeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LyraNative")

    Function("startLinkService") { (_: String, _: String) -> Bool in false }
    Function("stopLinkService") {}
    Function("isLinkServiceRunning") { false }
    Function("batteryStatus") { () -> [String: Any] in
      ["ignoringOptimizations": true, "manufacturer": "Apple", "sdk": 0]
    }
    Function("openBatterySettings") { false }
    Function("requestIgnoreBatteryOptimizations") { true }
    Function("openAppSettings") { () -> Bool in
      guard let url = URL(string: UIApplication.openSettingsURLString) else { return false }
      DispatchQueue.main.async { UIApplication.shared.open(url) }
      return true
    }

    AsyncFunction("requestNotifications") { (promise: Promise) in
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
        promise.resolve(granted)
      }
    }

    Function("notify") { (id: Int, title: String, body: String) -> Bool in
      let content = UNMutableNotificationContent()
      content.title = title
      content.body = body
      content.sound = .default
      let request = UNNotificationRequest(identifier: "lyra-\(id)", content: content, trigger: nil)
      UNUserNotificationCenter.current().add(request)
      return true
    }

    // iOS: the system decides vibration length; the JS side uses Vibration/Haptics there.
    Function("vibrateAlarm") { (_: [Int]) -> Bool in false }
    Function("cancelVibration") {}

    Function("smsStatus") { () -> [String: Any] in
      ["telephony": false, "sendPermission": false, "phoneStatePermission": false, "simReady": false,
       "subscriptions": [], "defaultSubscriptionId": -1]
    }
    AsyncFunction("sendSms") { (_: String, _: String, _: String, _: Int?) -> [String: Any] in
      ["status": "failed", "error": "unsupported_ios"]
    }
    Function("smsDelivery") { (_: String) -> String? in nil }
  }
}
