package expo.modules.shubixvideo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/** Keeps the Reel being made while the person is away: the screen off, another app. A notification says so as long as the
 * work runs, and the phone may not stop the app or put its processor to sleep meanwhile. Started while the app is on screen. */
class ShubixWorkService : Service() {
  private var cpu: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      val note = noticeFor(this, intent?.getStringExtra(TITLE) ?: "Shubix is working on your Reel")
      when {
        Build.VERSION.SDK_INT >= 35 -> startForeground(NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING)
        Build.VERSION.SDK_INT >= 29 -> startForeground(NOTE, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else -> startForeground(NOTE, note)
      }
      up = true
      // asked to end before the notice was up: end now that it is (ending first closed the whole app: 2026-12-16)
      if (!wanted) { stopSelf(); return START_NOT_STICKY }
      if (cpu == null) cpu = (getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "shubix:work").apply { setReferenceCounted(false); acquire(MAX_MS) }
    } catch (_: Exception) { stopSelf() } // the phone refused: the work goes on as long as the app is on screen
    return START_NOT_STICKY
  }

  /** Android's limit for this kind of work has passed */
  override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }

  override fun onDestroy() {
    up = false
    runCatching { if (cpu?.isHeld == true) cpu?.release() }; cpu = null
    super.onDestroy()
  }

  companion object {
    fun noticeFor(context: Context, title: String): Notification {
      val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) }
      val build = if (Build.VERSION.SDK_INT >= 26) {
        val all = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (all.getNotificationChannel(CHANNEL) == null) all.createNotificationChannel(NotificationChannel(CHANNEL, "Reels being made", NotificationManager.IMPORTANCE_LOW))
        Notification.Builder(context, CHANNEL)
      } else @Suppress("DEPRECATION") Notification.Builder(context)
      // Shubix's own mark (a frame with a spark): the upload arrow said "uploading" while a song was read or a Reel exported
      return build.setContentTitle(title).setSmallIcon(R.drawable.shubix_work).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open).build()
    }
    private const val NOTE = 4711; private const val CHANNEL = "shubix-work"; private const val TITLE = "title"
    private const val MAX_MS = 2 * 60 * 60 * 1000L
    @Volatile private var wanted = false
    @Volatile private var up = false
    fun start(context: Context, title: String) {
      wanted = true
      val intent = Intent(context, ShubixWorkService::class.java).putExtra(TITLE, title)
      runCatching { if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent) }
    }
    /** the notice's words for a newer job; only while it is up (else the next start shows them) */
    fun retitle(context: Context, title: String) {
      if (!up || !wanted) return
      // the same notice, posted again with the new words (no service start: refused from the background on Android 12+)
      runCatching { (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTE, noticeFor(context, title)) }
    }
    /** ends the work; before the notice is up the service ends itself once it is (see onStartCommand) */
    fun stop(context: Context) { wanted = false; if (up) runCatching { context.stopService(Intent(context, ShubixWorkService::class.java)) } }
  }
}
