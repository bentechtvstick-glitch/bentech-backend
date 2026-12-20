package com.galaxytvstick.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import com.galaxytvstick.app.data.Prefs
import com.galaxytvstick.app.ui.LoginActivity

/**
 * Reglaj "Louvri app la lè aparèy la limen".
 *
 * Yon Fire Stick / Google TV pa etenn vre lè w peze bouton TV a: li dòmi (standby). Lè l reveye,
 * pa gen okenn "boot", kidonk BootReceiver pa t janm resevwa anyen. Sèvis sa a rete vivan an
 * aryè-plan (lè reglaj la limen sèlman), tande lè ekran an limen (SCREEN_ON), epi louvri app la.
 * Apre yon vrè demaraj, li louvri app la de fwa (8 s ak 20 s), paske ekran akèy Fire TV a
 * parèt anlè premye ouvèti a.
 */
class AutoStartService : Service() {
    private val ui = Handler(Looper.getMainLooper())
    private var screenRx: BroadcastReceiver? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        runCatching { goForeground() }
        screenRx = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                if (i.action == Intent.ACTION_SCREEN_ON && Prefs(c).autoStart) {
                    ui.removeCallbacksAndMessages(null)
                    ui.postDelayed({ openApp(c) }, 2500)
                    ui.postDelayed({ openApp(c) }, 9000)
                }
            }
        }
        runCatching { registerReceiver(screenRx, IntentFilter(Intent.ACTION_SCREEN_ON)) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!Prefs(this).autoStart) { stopSelf(); return START_NOT_STICKY }
        if (intent?.getBooleanExtra(EXTRA_BOOT, false) == true) {
            ui.postDelayed({ openApp(this) }, 8000)
            ui.postDelayed({ openApp(this) }, 20000)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        ui.removeCallbacksAndMessages(null)
        runCatching { screenRx?.let { unregisterReceiver(it) } }
        super.onDestroy()
    }

    private fun goForeground() {
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) nm?.createNotificationChannel(NotificationChannel(CH, getString(R.string.app_name), NotificationManager.IMPORTANCE_MIN))
        @Suppress("DEPRECATION")
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CH) else Notification.Builder(this)
        val n = b.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle(getString(R.string.app_name)).setOngoing(true).build()
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        else startForeground(ID, n)
    }

    companion object {
        private const val CH = "autostart"
        private const val ID = 4207
        const val EXTRA_BOOT = "boot"

        /** Limen / etenn sèvis la selon reglaj la. */
        fun sync(c: Context, boot: Boolean = false) {
            val i = Intent(c, AutoStartService::class.java).putExtra(EXTRA_BOOT, boot)
            if (!Prefs(c).autoStart) { runCatching { c.stopService(i) }; return }
            runCatching { if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i) }
        }

        /** Louvri app la (oswa mete l devan si l deja louvri), menm jan ak lè w klike sou ikòn nan. */
        fun openApp(c: Context) {
            if (GalaxyApp.visible > 0) return
            val pm = c.packageManager
            val i = (if (Build.VERSION.SDK_INT >= 21) pm.getLeanbackLaunchIntentForPackage(c.packageName) else null)
                ?: pm.getLaunchIntentForPackage(c.packageName)
                ?: Intent(c, LoginActivity::class.java)
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
            runCatching { c.startActivity(i) }
        }

        /** Android 10+ bloke yon app k ap louvri poukont li, sof si li gen pèmisyon "Afiche anlè lòt app yo". */
        fun needsOverlay(c: Context) = Build.VERSION.SDK_INT >= 29 && !android.provider.Settings.canDrawOverlays(c)
    }
}
