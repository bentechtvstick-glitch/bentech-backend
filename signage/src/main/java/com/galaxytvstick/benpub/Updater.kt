package com.galaxytvstick.benpub

import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File

/** Mizajou BenPub: li gade version-benpub.json sou GitHub; si gen yon pi nouvo, li telechaje APK a epi li mande enstale l. */
object Updater {
    suspend fun check(ctx: Context, http: OkHttpClient): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val v = http.newCall(Request.Builder().url(BuildConfig.RELEASE + "version-benpub.json?t=" + System.currentTimeMillis()).build()).execute()
                .use { if (it.isSuccessful) JSONObject(it.body!!.string()) else null } ?: return@runCatching false
            if (v.optInt("build") <= BuildConfig.VERSION_CODE) return@runCatching false
            val dir = File(ctx.cacheDir, "update").apply { mkdirs() }
            val f = File(dir, "BenPub.apk")
            http.newCall(Request.Builder().url(BuildConfig.RELEASE + "BenPub.apk").build()).execute().use { r ->
                if (!r.isSuccessful) return@runCatching false
                f.outputStream().use { out -> r.body!!.byteStream().copyTo(out) }
            }
            if (f.length() < 500_000) return@runCatching false
            withContext(Dispatchers.Main) {
                val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".files", f)
                @Suppress("DEPRECATION")
                val i = Intent(if (Build.VERSION.SDK_INT >= 24) Intent.ACTION_INSTALL_PACKAGE else Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                ctx.startActivity(i)
            }
            true
        }.getOrDefault(false)
    }
}
