package expo.modules.lyranative

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import android.telephony.TelephonyManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap

class LyraNativeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("No React context")

  /** Delivery reports by message key: "delivered" / "failed". Absent = no report (yet). Carriers may never send one. */
  private val deliveries = ConcurrentHashMap<String, String>()

  private fun granted(permission: String) =
    ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

  override fun definition() = ModuleDefinition {
    Name("LyraNative")

    // ---------- BLE link foreground service ----------
    Function("startLinkService") { title: String, text: String ->
      val intent = Intent(context, LyraLinkService::class.java)
        .putExtra(LyraLinkService.EXTRA_TITLE, title)
        .putExtra(LyraLinkService.EXTRA_TEXT, text)
      // Android 14+ refuses a connectedDevice service without a granted Bluetooth permission: report it, never crash.
      try {
        ContextCompat.startForegroundService(context, intent)
        true
      } catch (e: Exception) {
        false
      }
    }

    Function("stopLinkService") {
      context.stopService(Intent(context, LyraLinkService::class.java))
    }

    Function("isLinkServiceRunning") { LyraLinkService.running }

    // ---------- Battery optimisation ----------
    Function("batteryStatus") {
      val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      mapOf(
        "ignoringOptimizations" to pm.isIgnoringBatteryOptimizations(context.packageName),
        "manufacturer" to Build.MANUFACTURER,
        "sdk" to Build.VERSION.SDK_INT,
      )
    }

    // Opens the system list (no special permission). The person chooses; the app never changes it silently.
    Function("openBatterySettings") {
      open(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
    }

    // The system dialog that exempts LYRA from battery optimisation (the person confirms it).
    Function("requestIgnoreBatteryOptimizations") {
      val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      if (pm.isIgnoringBatteryOptimizations(context.packageName)) return@Function true
      open(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}")))
    }

    Function("openAppSettings") {
      open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
    }

    // ---------- Alert vibration ----------
    // Flagged as an alarm vibration: Android 13+ and some makers (HyperOS) drop app vibrations without a usage when the
    // phone is silent, in Do Not Disturb, or has touch haptics off. Pattern: [wait, on, wait, on, …] in ms.
    Function("vibrateAlarm") { pattern: List<Double> ->
      val v = vibrator() ?: return@Function false
      if (!v.hasVibrator()) return@Function false
      val timings = pattern.map { it.toLong() }.toLongArray()
      try {
        if (Build.VERSION.SDK_INT >= 33) {
          val amps = IntArray(timings.size) { i -> if (i % 2 == 1) 255 else 0 }
          v.vibrate(VibrationEffect.createWaveform(timings, amps, -1), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        } else if (Build.VERSION.SDK_INT >= 26) {
          val amps = IntArray(timings.size) { i -> if (i % 2 == 1) 255 else 0 }
          @Suppress("DEPRECATION")
          v.vibrate(VibrationEffect.createWaveform(timings, amps, -1),
            AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        } else {
          @Suppress("DEPRECATION")
          v.vibrate(timings, -1)
        }
        true
      } catch (e: Exception) {
        false
      }
    }

    Function("cancelVibration") {
      vibrator()?.cancel()
    }

    // ---------- Local notifications ----------
    Function("notify") { id: Int, title: String, body: String ->
      if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS)) return@Function false
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= 26)
        nm.createNotificationChannel(NotificationChannel(ALERT_CHANNEL, "Possible event alerts", NotificationManager.IMPORTANCE_HIGH).apply {
          // Same rhythm as the in-app alert (services/alertHaptics.ts): three strong 500 ms pulses.
          enableVibration(true)
          vibrationPattern = longArrayOf(0, 500, 250, 500, 250, 500)
        })
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      val tap = PendingIntent.getActivity(context, id, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      val n = NotificationCompat.Builder(context, ALERT_CHANNEL)
        .setSmallIcon(android.R.drawable.stat_sys_warning)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setCategory(NotificationCompat.CATEGORY_ALARM)
        .setVibrate(longArrayOf(0, 500, 250, 500, 250, 500))
        .setContentIntent(tap)
        .setAutoCancel(true)
        .build()
      nm.notify(id, n)
      true
    }

    // ---------- SIM SMS (offline fallback) ----------
    Function("smsStatus") {
      val pm = context.packageManager
      val telephony = pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY_MESSAGING)
      val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager?
      val subs = mutableListOf<Map<String, Any?>>()
      val phoneState = granted(Manifest.permission.READ_PHONE_STATE)
      if (telephony && phoneState) {
        val sm = context.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as SubscriptionManager
        try {
          sm.activeSubscriptionInfoList?.forEach {
            subs.add(mapOf("id" to it.subscriptionId, "slot" to it.simSlotIndex, "label" to it.displayName?.toString(),
              "carrier" to it.carrierName?.toString()))
          }
        } catch (_: SecurityException) {
        }
      }
      mapOf(
        "telephony" to telephony,
        "sendPermission" to granted(Manifest.permission.SEND_SMS),
        "phoneStatePermission" to phoneState,
        "simReady" to (tm?.simState == TelephonyManager.SIM_STATE_READY),
        "subscriptions" to subs,
        "defaultSubscriptionId" to SubscriptionManager.getDefaultSmsSubscriptionId(),
      )
    }

    /**
     * Sends one SMS (split into parts when long) from the SIM. Resolves when the radio reports every part:
     * "sent" (handed to the carrier, not proof of delivery) or "failed" with the reason. Never retries itself.
     */
    AsyncFunction("sendSms") { key: String, to: String, body: String, subscriptionId: Int?, promise: Promise ->
      if (!granted(Manifest.permission.SEND_SMS)) {
        promise.resolve(mapOf("status" to "failed", "error" to "permission_denied"))
        return@AsyncFunction
      }
      val manager: SmsManager = try {
        smsManager(subscriptionId)
      } catch (e: Exception) {
        promise.resolve(mapOf("status" to "failed", "error" to "no_sms_manager"))
        return@AsyncFunction
      }
      val parts = manager.divideMessage(body)
      val sentAction = "com.lyra.SMS_SENT.$key"
      val deliveredAction = "com.lyra.SMS_DELIVERED.$key"
      var remaining = parts.size
      var error: String? = null
      var done = false
      val handler = Handler(Looper.getMainLooper())

      lateinit var sentReceiver: BroadcastReceiver
      fun finish(result: Map<String, Any?>) {
        if (done) return
        done = true
        try { context.unregisterReceiver(sentReceiver) } catch (_: Exception) {}
        promise.resolve(result)
      }
      sentReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
          if (resultCode != Activity.RESULT_OK && error == null) error = sentError(resultCode)
          remaining -= 1
          if (remaining <= 0) finish(if (error == null) mapOf("status" to "sent", "parts" to parts.size)
            else mapOf("status" to "failed", "error" to error))
        }
      }
      val deliveredReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
          // One report per part; any failure wins. Kept registered until the app process ends (rare, small).
          if (deliveries[key] != "failed") deliveries[key] = if (resultCode == Activity.RESULT_OK) "delivered" else "failed"
        }
      }
      ContextCompat.registerReceiver(context, sentReceiver, IntentFilter(sentAction), ContextCompat.RECEIVER_NOT_EXPORTED)
      ContextCompat.registerReceiver(context, deliveredReceiver, IntentFilter(deliveredAction), ContextCompat.RECEIVER_NOT_EXPORTED)
      val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_ONE_SHOT
      val sent = ArrayList(parts.indices.map {
        PendingIntent.getBroadcast(context, key.hashCode() * 31 + it, Intent(sentAction).setPackage(context.packageName), flags)
      })
      val delivered = ArrayList(parts.indices.map {
        PendingIntent.getBroadcast(context, key.hashCode() * 37 + it, Intent(deliveredAction).setPackage(context.packageName), flags)
      })
      try {
        if (parts.size == 1) manager.sendTextMessage(to, null, body, sent[0], delivered[0])
        else manager.sendMultipartTextMessage(to, null, parts, sent, delivered)
      } catch (e: Exception) {
        finish(mapOf("status" to "failed", "error" to (e.message ?: "send_failed")))
        return@AsyncFunction
      }
      // No radio report within 60 s: outcome unknown (never reported as sent).
      handler.postDelayed({ finish(mapOf("status" to "unknown", "error" to "no_radio_report")) }, 60_000)
    }

    Function("smsDelivery") { key: String -> deliveries[key] }
  }

  private fun vibrator(): Vibrator? =
    if (Build.VERSION.SDK_INT >= 31) (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager?)?.defaultVibrator
    else @Suppress("DEPRECATION") (context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator?)

  private fun smsManager(subscriptionId: Int?): SmsManager {
    val id = subscriptionId ?: SubscriptionManager.getDefaultSmsSubscriptionId()
    return if (Build.VERSION.SDK_INT >= 31) {
      val base = context.getSystemService(SmsManager::class.java)
      if (id != SubscriptionManager.INVALID_SUBSCRIPTION_ID) base.createForSubscriptionId(id) else base
    } else {
      @Suppress("DEPRECATION")
      if (id != SubscriptionManager.INVALID_SUBSCRIPTION_ID) SmsManager.getSmsManagerForSubscriptionId(id) else SmsManager.getDefault()
    }
  }

  private fun sentError(code: Int) = when (code) {
    SmsManager.RESULT_ERROR_NO_SERVICE -> "no_service"
    SmsManager.RESULT_ERROR_RADIO_OFF -> "radio_off"
    SmsManager.RESULT_ERROR_NULL_PDU -> "null_pdu"
    SmsManager.RESULT_ERROR_GENERIC_FAILURE -> "generic_failure"
    else -> "error_$code"
  }

  private fun open(intent: Intent): Boolean {
    val activity = appContext.currentActivity
    return try {
      if (activity != null) activity.startActivity(intent)
      else context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    } catch (_: Exception) {
      false
    }
  }

  companion object {
    const val ALERT_CHANNEL = "lyra_alerts_v2" // v2: vibration pattern (channel settings are fixed once created)
  }
}
