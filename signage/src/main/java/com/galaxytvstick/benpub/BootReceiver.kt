package com.galaxytvstick.benpub

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** TV a fin demare (oswa BenPub fèk mete ajou): louvri ekran an poukont li. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        KeepAliveService.start(context, boot = true)
        KeepAliveService.openApp(context)
    }
}
