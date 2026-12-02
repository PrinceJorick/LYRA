package expo.modules.lyranative

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Foreground service (type connectedDevice) shown while the app keeps a LYRA pod link. It holds no BLE state itself:
 * it keeps the app process at foreground priority so the BLE connection and the JS alert logic keep running when the
 * app is in the background or the screen is off. It cannot survive the person force-stopping the app, and some
 * manufacturers still stop it; see docs/BACKGROUND_BLE.md.
 */
class LyraLinkService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: "LYRA pod connected"
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: "Keeping the Bluetooth link to your pod."
    val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= 26)
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "Pod connection", NotificationManager.IMPORTANCE_LOW))
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val tap = PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val notification = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
      .setContentTitle(title)
      .setContentText(text)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setContentIntent(tap)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .build()
    try {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification,
        if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE else 0)
      running = true
    } catch (e: Exception) {
      // Missing Bluetooth permission or a background-start restriction: stop instead of crashing the app.
      running = false
      stopSelf()
    }
    // Not sticky: restarting the service without the app's JS would show a link that nothing maintains.
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  // The person swiped the app away: the JS that maintains the link is gone, so the notification must go too.
  override fun onTaskRemoved(rootIntent: Intent?) {
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  companion object {
    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"
    const val CHANNEL = "lyra_link"
    const val NOTIFICATION_ID = 4107
    @Volatile var running = false
  }
}
