package com.galaxytvstick.benpub

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File

/**
 * Mizajou BenPub. Li tcheke chak 6 è, oswa touswit lè panel la peze «Voye mizajou».
 * Android 12+: depi BenPub te enstale tèt li yon fwa, mizajou yo fèt an silans (pa gen bouton pou peze).
 * Aparèy ki pi ansyen (Fire OS 7/8): ekran «Install» la parèt, yon moun dwe peze l.
 */
object Updater {
    /** Dènye sa k pase (panel la wè l: «ap telechaje», «ap tann Install», «erè…»). */
    @Volatile var state = ""

    suspend fun check(ctx: Context, http: OkHttpClient, force: Boolean = false): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val v = http.newCall(Request.Builder().url(BuildConfig.RELEASE + "version-benpub.json?t=" + System.currentTimeMillis()).build()).execute()
                .use { if (it.isSuccessful) JSONObject(it.body!!.string()) else null } ?: run { state = "failed: version"; return@runCatching false }
            val build = v.optInt("build")
            if (build <= BuildConfig.VERSION_CODE) { if (force) state = "up-to-date"; return@runCatching false }
            if (Build.VERSION.SDK_INT >= 26 && !ctx.packageManager.canRequestPackageInstalls()) {
                // Premye fwa: Android dwe kite BenPub enstale APK. Louvri paj la (yon moun sou TV a dwe limen l).
                state = "needs-permission"
                withContext(Dispatchers.Main) {
                    runCatching { ctx.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                }
                return@runCatching false
            }
            state = "downloading 1.$build"
            val dir = File(ctx.cacheDir, "update").apply { mkdirs() }
            val f = File(dir, "BenPub.apk")
            http.newCall(Request.Builder().url(BuildConfig.RELEASE + "BenPub.apk?b=$build").build()).execute().use { r ->
                if (!r.isSuccessful) { state = "failed: download ${r.code}"; return@runCatching false }
                f.outputStream().use { out -> r.body!!.byteStream().copyTo(out, 64 * 1024) }
            }
            if (f.length() < 500_000) { state = "failed: file"; return@runCatching false }
            state = "installing 1.$build"
            if (!installSession(ctx, f)) withContext(Dispatchers.Main) { installView(ctx, f) }
            true
        }.getOrElse { state = "failed: " + (it.message ?: it.javaClass.simpleName).take(60); false }
    }

    /** PackageInstaller: an silans sou Android 12+ (BenPub mete tèt li ajou), sinon sistèm nan mande konfimasyon. */
    private fun installSession(ctx: Context, file: File): Boolean = runCatching {
        val installer = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        val id = installer.createSession(params)
        installer.openSession(id).use { s ->
            s.openWrite("base.apk", 0, file.length()).use { out -> file.inputStream().use { it.copyTo(out) }; s.fsync(out) }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val pi = PendingIntent.getBroadcast(ctx, id, Intent(ctx, InstallResult::class.java), flags)
            s.commit(pi.intentSender)
        }
        true
    }.getOrDefault(false)

    private fun installView(ctx: Context, f: File) {
        val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".files", f)
        @Suppress("DEPRECATION")
        val i = Intent(if (Build.VERSION.SDK_INT >= 24) Intent.ACTION_INSTALL_PACKAGE else Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { ctx.startActivity(i) }
        state = "waiting-install"
    }

    /** Rezilta PackageInstaller: si sistèm nan mande konfimasyon, montre ekran «Install» la touswit. */
    class InstallResult : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION")
                    val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    state = "waiting-install"
                    runCatching { context.startActivity(confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                }
                PackageInstaller.STATUS_SUCCESS -> state = "installed"
                PackageInstaller.STATUS_FAILURE_ABORTED -> state = "cancelled"
                else -> state = "failed: " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty().take(60)
            }
        }
    }
}
