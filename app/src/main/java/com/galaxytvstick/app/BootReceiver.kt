package com.galaxytvstick.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.galaxytvstick.app.data.Prefs

/** Reglaj "Louvri app la lè aparèy la limen": apre Fire Stick / Android TV fin demare, oswa apre yon mizajou. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val a = intent.action ?: return
        if (a != Intent.ACTION_BOOT_COMPLETED && a != "android.intent.action.QUICKBOOT_POWERON" && a != "com.htc.intent.action.QUICKBOOT_POWERON") return
        if (!Prefs(context).autoStart) return
        AutoStartService.sync(context, boot = true)
        // Premye eseye touswit (Fire OS 7 / Android 9 kite l pase); sèvis la eseye ankò lè ekran akèy la fin parèt
        AutoStartService.openApp(context)
    }
}
