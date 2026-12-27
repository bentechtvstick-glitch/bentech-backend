package com.galaxytvstick.benpub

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

/**
 * Yon ekran piblisite dwe toujou sou ekran an. Fire Stick la pa etenn vre lè w etenn TV a: li dòmi.
 * Sèvis sa a tande lè TV a reveye (SCREEN_ON) epi li remete BenPub sou ekran an. Apre yon demaraj,
 * li eseye ankò apre 8 s ak 20 s paske ekran akèy Fire TV a konn parèt anlè l.
 */
class KeepAliveService : Service() {
    private val ui = Handler(Looper.getMainLooper())
    private var rx: BroadcastReceiver? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        runCatching {
            val nm = getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= 26) nm?.createNotificationChannel(NotificationChannel("keep", "BenPub", NotificationManager.IMPORTANCE_MIN))
            @Suppress("DEPRECATION")
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "keep") else Notification.Builder(this)
            val n = b.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("BenPub").setOngoing(true).build()
            if (Build.VERSION.SDK_INT >= 34) startForeground(7101, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) else startForeground(7101, n)
        }
        rx = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                ui.removeCallbacksAndMessages(null)
                ui.postDelayed({ openApp(c) }, 2500); ui.postDelayed({ openApp(c) }, 9000)
            }
        }
        runCatching { registerReceiver(rx, IntentFilter(Intent.ACTION_SCREEN_ON)) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.getBooleanExtra("boot", false) == true) {
            ui.postDelayed({ openApp(this) }, 8000); ui.postDelayed({ openApp(this) }, 20000)
        }
        return START_STICKY
    }

    override fun onDestroy() { ui.removeCallbacksAndMessages(null); runCatching { rx?.let { unregisterReceiver(it) } }; super.onDestroy() }

    companion object {
        @Volatile var visible = false

        fun start(c: Context, boot: Boolean = false) {
            val i = Intent(c, KeepAliveService::class.java).putExtra("boot", boot)
            runCatching { if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i) }
        }

        fun openApp(c: Context) {
            if (visible) return
            val i = Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            runCatching { c.startActivity(i) }
        }

        /** Android 10+ bloke yon app ki louvri poukont li, sof si li gen pèmisyon "Display over other apps". */
        fun needsOverlay(c: Context) = Build.VERSION.SDK_INT >= 29 && !android.provider.Settings.canDrawOverlays(c)
    }
}
