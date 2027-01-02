package com.galaxytvstick.benpub

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import coil.ImageLoader
import coil.decode.GifDecoder
import coil.decode.ImageDecoderDecoder
import coil.disk.DiskCache
import coil.request.ImageRequest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.text.DateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * BenPub: yon sèl ekran plen. Li:
 *  1. di panel la bonjou (id + kle), epi montre yon kòd 6 chif si panel la poko pran l;
 *  2. mande panel la chak 20 s sa pou l montre;
 *  3. fè atik yo pase youn apre lòt (imaj, videyo, paj web, YouTube), ak anons kominote yo chak N atik;
 *  4. montre lè, meteyo, ticker ak logo anlè videyo a.
 * Li sonje dènye lis la: si entènèt la koupe, ekran an kontinye montre sa l te genyen.
 */
@androidx.annotation.OptIn(UnstableApi::class)
class MainActivity : AppCompatActivity() {
    private val http = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(45, TimeUnit.SECONDS).build()
    private val prefs by lazy { getSharedPreferences("benpub", MODE_PRIVATE) }
    private val dp by lazy { resources.displayMetrics.density }

    // Vi yo
    private lateinit var root: FrameLayout
    private lateinit var rot: FrameLayout       // tout kontni an (li vire 90° si TV a vètikal)
    private lateinit var stage: FrameLayout
    private lateinit var image: ImageView
    private lateinit var videoBox: AspectRatioFrameLayout
    private lateinit var texture: TextureView
    private var web: WebView? = null
    // Anons tèks: foto dèyè + kat blan ak tit, mesaj, "Anons pa …"
    private lateinit var textBox: FrameLayout
    private lateinit var textBg: ImageView
    private lateinit var cardStripe: View
    private lateinit var cardTitle: TextView
    private lateinit var cardBody: TextView
    private lateinit var cardBy: TextView
    private lateinit var cardLk: TextView
    private lateinit var card: LinearLayout
    private lateinit var wash: View
    private lateinit var imageBlur: ImageView
    private lateinit var caption: TextView
    private lateinit var progress: View
    private var progAnim: android.animation.ObjectAnimator? = null
    // Ekran divize: dezyèm zòn nan
    private lateinit var zoneBox: FrameLayout
    private var zoneJob: Job? = null
    private var zoneSig = ""
    private var zoneIdx = 0
    private var zonePlayer: ExoPlayer? = null
    private lateinit var progressTrack: FrameLayout
    private lateinit var clockTv: TextView
    private lateinit var wxTv: TextView
    private lateinit var logoIv: ImageView
    private lateinit var ticker: TickerView
    private lateinit var tickerBar: FrameLayout
    private lateinit var qrBox: LinearLayout
    private lateinit var qrImg: ImageView
    private lateinit var qrTxt: TextView
    private var qrUrl = ""
    private lateinit var cover: LinearLayout     // ekran kòd / pa gen kontni / bloke
    private lateinit var coverTitle: TextView
    private lateinit var coverBig: TextView
    private lateinit var coverNote: TextView

    private lateinit var player: ExoPlayer
    private lateinit var images: ImageLoader

    private var cfg: ScreenConfig? = null
    private var current: Item? = null
    private var advanceJob: Job? = null
    private var ownIdx = 0; private var commIdx = 0; private var sinceComm = 0
    private var lastBack = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        buildUi()
        setContentView(root)
        images = ImageLoader.Builder(this)
            .components { if (Build.VERSION.SDK_INT >= 28) add(ImageDecoderDecoder.Factory()) else add(GifDecoder.Factory()) }
            .diskCache { DiskCache.Builder().directory(File(cacheDir, "img")).maxSizeBytes(300L * 1024 * 1024).build() }
            .crossfade(true).build()
        player = buildPlayer()
        KeepAliveService.start(this)
        // Dènye lis la (pou ekran an kòmanse touswit, menm san entènèt)
        prefs.getString("cfg", null)?.let { runCatching { applyCfg(ScreenConfig.parse(JSONObject(it))) } }
        if (cfg == null) showCover(getString(R.string.pair_wait), "", "")
        // Di panel la ki modèl ak ki vèsyon (yon fwa chak fwa app la louvri)
        if (prefs.getString("id", null) != null) lifecycleScope.launch { hello() }
        lifecycleScope.launch { pollLoop() }
        lifecycleScope.launch { clockLoop() }
        lifecycleScope.launch { delay(90_000); while (isActive) { Updater.check(this@MainActivity, http); delay(3600_000L) } } // tcheke nouvo vèsyon chak èdtan
    }

    override fun onStart() { super.onStart(); KeepAliveService.visible = true; hideBars() }
    override fun onStop() { KeepAliveService.visible = false; super.onStop() }
    override fun onDestroy() { advanceJob?.cancel(); zoneJob?.cancel(); zonePlayer?.release(); player.release(); web?.destroy(); super.onDestroy() }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) hideBars() }

    @Suppress("DEPRECATION")
    private fun hideBars() {
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    }

    // ---------------------------------------------------------------- UI
    private fun buildUi() {
        val MP = ViewGroup.LayoutParams.MATCH_PARENT; val WC = ViewGroup.LayoutParams.WRAP_CONTENT
        root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        rot = FrameLayout(this)
        root.addView(rot, FrameLayout.LayoutParams(MP, MP))
        stage = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        rot.addView(stage, FrameLayout.LayoutParams(MP, MP))
        zoneBox = FrameLayout(this).apply { setBackgroundColor(0xFF0B0D14.toInt()); clipChildren = true; visibility = View.GONE }
        rot.addView(zoneBox, FrameLayout.LayoutParams(0, MP, Gravity.END))
        // Foto: yon kopi flou plen ekran an dèyè (pa gen bann nwa), foto a anlè, ak yon ti tèks anba si gen youn
        imageBlur = ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP; visibility = View.GONE
            setColorFilter(0x8C000000.toInt(), android.graphics.PorterDuff.Mode.SRC_ATOP) }
        stage.addView(imageBlur, FrameLayout.LayoutParams(MP, MP))
        image = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER; visibility = View.GONE }
        stage.addView(image, FrameLayout.LayoutParams(MP, MP))
        caption = TextView(this).apply {
            setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; visibility = View.GONE
            background = android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0, 0xBF000000.toInt()))
        }
        stage.addView(caption, FrameLayout.LayoutParams(MP, WC, Gravity.BOTTOM))
        videoBox = AspectRatioFrameLayout(this).apply { resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT; visibility = View.GONE }
        texture = TextureView(this)
        videoBox.addView(texture, FrameLayout.LayoutParams(MP, MP))
        stage.addView(videoBox, FrameLayout.LayoutParams(MP, MP, Gravity.CENTER))

        textBox = FrameLayout(this).apply { setBackgroundColor(0xFF12355B.toInt()); visibility = View.GONE }
        textBg = ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
        textBox.addView(textBg, FrameLayout.LayoutParams(MP, MP))
        wash = View(this)
        textBox.addView(wash, FrameLayout.LayoutParams(MP, MP))
        card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = android.graphics.drawable.GradientDrawable().apply { setColor(0xF0FFFFFF.toInt()); cornerRadius = 16 * dp }
            clipToOutline = true; elevation = 18 * dp
        }
        cardStripe = View(this)
        card.addView(cardStripe, LinearLayout.LayoutParams(MP, (8 * dp).toInt()))
        val inner = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        cardTitle = TextView(this).apply { setTextColor(0xFF15161A.toInt()); typeface = Typeface.DEFAULT_BOLD; letterSpacing = -0.02f; setLineSpacing(0f, 1.03f) }
        cardBody = TextView(this).apply { setTextColor(0xFF15161A.toInt()); setLineSpacing(0f, 1.32f) }
        cardLk = TextView(this).apply { setTextColor(0xFF4A4C53.toInt()); typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD) }
        cardBy = TextView(this).apply { setTextColor(0xFF6B6D74.toInt()) }
        inner.addView(cardTitle); inner.addView(cardBody); inner.addView(cardLk)
        inner.addView(View(this).apply { setBackgroundColor(0xFFDCD8CE.toInt()) }, LinearLayout.LayoutParams(MP, 1).apply { topMargin = (22 * dp).toInt() })
        inner.addView(cardBy)
        card.addView(inner)
        textBox.addView(card, FrameLayout.LayoutParams((560 * dp).toInt(), WC, Gravity.CENTER_VERTICAL or Gravity.START))
        stage.addView(textBox, FrameLayout.LayoutParams(MP, MP))

        // Logo agoch anlè, lè + meteyo adwat anlè
        logoIv = ImageView(this).apply { setImageResource(R.drawable.benpub_logo); adjustViewBounds = true; alpha = 0.92f }
        logoIv.scaleType = ImageView.ScaleType.FIT_START
        logoIv.elevation = 6 * dp
        rot.addView(logoIv, FrameLayout.LayoutParams(WC, (80 * dp).toInt(), Gravity.TOP or Gravity.START).apply { setMargins((40 * dp).toInt(), (22 * dp).toInt(), 0, 0) })
        val corner = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.END
        }
        clockTv = label(22f, true); wxTv = label(18f, false)
        corner.addView(clockTv); corner.addView(wxTv)
        rot.addView(corner, FrameLayout.LayoutParams(WC, WC, Gravity.TOP or Gravity.END).apply { setMargins(0, (24 * dp).toInt(), (40 * dp).toInt(), 0) })

        // Kòd QR pou moun nan kominote a poste yon anons (anba adwat)
        qrBox = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; visibility = View.GONE
            background = android.graphics.drawable.GradientDrawable().apply { setColor(0xF5FFFFFF.toInt()); cornerRadius = 12 * dp }
            setPadding((8 * dp).toInt(), (8 * dp).toInt(), (16 * dp).toInt(), (8 * dp).toInt()); elevation = 6 * dp
        }
        qrImg = ImageView(this)
        qrTxt = TextView(this).apply { setTextColor(0xFF111111.toInt()); typeface = Typeface.DEFAULT_BOLD; setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f); maxWidth = (260 * dp).toInt(); setPadding((12 * dp).toInt(), 0, 0, 0) }
        qrBox.addView(qrImg, LinearLayout.LayoutParams((110 * dp).toInt(), (110 * dp).toInt())); qrBox.addView(qrTxt)
        rot.addView(qrBox, FrameLayout.LayoutParams(WC, WC, Gravity.BOTTOM or Gravity.END).apply { setMargins(0, 0, (28 * dp).toInt(), (24 * dp).toInt()) })
        // Ticker anba
        tickerBar = FrameLayout(this).apply { visibility = View.GONE }
        ticker = TickerView(this)
        tickerBar.addView(ticker, FrameLayout.LayoutParams(MP, MP))
        rot.addView(tickerBar, FrameLayout.LayoutParams(MP, (46 * dp).toInt(), Gravity.BOTTOM))
        // Ba pwogrè an lò anba (konbyen tan ki rete pou atik sa a)
        progress = View(this).apply { setBackgroundColor(0xFFF2B705.toInt()); pivotX = 0f; scaleX = 0f }
        val track = FrameLayout(this).apply { setBackgroundColor(0x26FFFFFF) }
        track.addView(progress, FrameLayout.LayoutParams(MP, MP))
        rot.addView(track, FrameLayout.LayoutParams(MP, (5 * dp).toInt(), Gravity.BOTTOM))
        progressTrack = track

        // Ekran kòd / mesaj
        cover = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
            setBackgroundColor(0xF2050508.toInt()); visibility = View.GONE
        }
        cover.addView(ImageView(this).apply { setImageResource(R.drawable.benpub_logo); adjustViewBounds = true }, LinearLayout.LayoutParams((420 * dp).toInt(), WC).apply { bottomMargin = (18 * dp).toInt() })
        coverTitle = label(26f, true).apply { gravity = Gravity.CENTER }
        coverBig = label(92f, true).apply { gravity = Gravity.CENTER; setTextColor(0xFFF5C542.toInt()); letterSpacing = 0.18f }
        coverNote = label(18f, false).apply { gravity = Gravity.CENTER; setTextColor(0xFFB8BCCB.toInt()) }
        cover.addView(coverTitle); cover.addView(coverBig); cover.addView(coverNote)
        rot.addView(cover, FrameLayout.LayoutParams(MP, MP))

        root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or_, ob -> if (r - l != or_ - ol || b - t != ob - ot) layoutRotation() }
    }

    private fun label(sp: Float, bold: Boolean) = TextView(this).apply {
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sp); setTextColor(Color.WHITE)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setShadowLayer(6f, 0f, 2f, 0xAA000000.toInt())
    }

    /** TV ki kanpe (vètikal): nou vire tout kontni an 90° pou l parèt dwat. */
    private fun layoutRotation() {
        val w = root.width; val h = root.height; if (w == 0 || h == 0) return
        val portrait = cfg?.portrait == true
        val lp = rot.layoutParams as FrameLayout.LayoutParams
        if (portrait) { lp.width = h; lp.height = w; lp.gravity = Gravity.CENTER; rot.rotation = 90f }
        else { lp.width = w; lp.height = h; lp.gravity = Gravity.CENTER; rot.rotation = 0f }
        rot.layoutParams = lp
        layoutZone()
    }

    /** Ekran divize: slideshow la pran (100 − lajè)% e dezyèm zòn nan pran rès la, agoch oswa adwat. */
    // ---------------------------------------------------------------- Plizyè zòn (2, 3, 4)
    private val multiViews = mutableListOf<android.webkit.WebView>()
    private var multiSig = ""
    /** Mete slideshow la nan premye rektang lan, ak yon WebView (paj zone.html) pou chak lòt zòn. Retounen true si ekran an an plizyè zòn. */
    private fun layoutMulti(): Boolean {
        val m = cfg?.multi
        if (m == null || m.rects.isEmpty()) {
            if (multiViews.isNotEmpty()) { multiViews.forEach { rot.removeView(it); it.destroy() }; multiViews.clear(); multiSig = "" }
            (stage.layoutParams as FrameLayout.LayoutParams).apply { leftMargin = 0; topMargin = 0; height = ViewGroup.LayoutParams.MATCH_PARENT }
            return false
        }
        val lp0 = rot.layoutParams as? FrameLayout.LayoutParams
        val W = lp0?.width?.takeIf { it > 0 } ?: root.width; val H = lp0?.height?.takeIf { it > 0 } ?: root.height
        if (W <= 0 || H <= 0) { rot.post { layoutMulti() }; return true }
        fun place(v: View, r: IntArray) { val lp = (v.layoutParams as? FrameLayout.LayoutParams) ?: FrameLayout.LayoutParams(0, 0)
            lp.width = W * r[2] / 100; lp.height = H * r[3] / 100; lp.leftMargin = W * r[0] / 100; lp.topMargin = H * r[1] / 100; lp.gravity = Gravity.TOP or Gravity.START; v.layoutParams = lp }
        zoneBox.visibility = View.GONE; place(stage, m.rects[0])
        val sig = m.layout + "|" + m.urls.joinToString("|")
        if (sig != multiSig) {
            multiViews.forEach { rot.removeView(it); it.destroy() }; multiViews.clear(); multiSig = sig
            m.urls.forEachIndexed { i, u -> if (i + 1 >= m.rects.size) return@forEachIndexed
                val wv = android.webkit.WebView(this).apply {
                    settings.javaScriptEnabled = true; settings.domStorageEnabled = true; settings.mediaPlaybackRequiresUserGesture = false
                    setBackgroundColor(Color.BLACK); isFocusable = false; loadUrl(u) }
                rot.addView(wv, rot.indexOfChild(tickerBar).coerceAtLeast(0)); multiViews += wv
            }
        }
        multiViews.forEachIndexed { i, v -> place(v, m.rects[i + 1]) }
        return true
    }

    private fun layoutZone() {
        if (layoutMulti()) return
        val z = cfg?.zone
        val w = (rot.layoutParams as? FrameLayout.LayoutParams)?.width?.takeIf { it > 0 } ?: root.width
        val slp = stage.layoutParams as FrameLayout.LayoutParams
        val zlp = zoneBox.layoutParams as FrameLayout.LayoutParams
        if (z == null || w <= 0) { slp.width = ViewGroup.LayoutParams.MATCH_PARENT; slp.gravity = Gravity.START; zoneBox.visibility = View.GONE }
        else {
            val zw = w * z.width / 100
            zlp.width = zw; zlp.gravity = if (z.left) Gravity.START else Gravity.END
            slp.width = w - zw; slp.gravity = if (z.left) Gravity.END else Gravity.START
            zoneBox.visibility = View.VISIBLE
        }
        // Ticker a rete anba sou tout lajè ekran an: zòn nan kanpe anlè l pou anyen pa kache dèyè l
        zlp.bottomMargin = if (cfg?.ticker != null) (46 * resources.displayMetrics.density).toInt() else 0
        stage.layoutParams = slp; zoneBox.layoutParams = zlp
    }

    private fun applyZone(z: Zone?) {
        layoutZone()
        val sig = z?.let { "${it.left}|${it.width}|${it.effect}|" + it.items.joinToString { i -> i.id + i.url + i.title + i.text + i.bg + i.color + i.durationSec } } ?: ""
        if (sig == zoneSig) return
        zoneSig = sig; zoneIdx = 0; zoneJob?.cancel()
        if (z == null) { zoneBox.removeAllViews(); zonePlayer?.stop(); return }
        zoneJob = lifecycleScope.launch {
            while (isActive) {
                val now = tvNow()
                val list = (cfg?.zone?.items ?: emptyList()).filter { it.activeAt(now) }
                if (list.isEmpty()) { delay(30_000); continue }
                val it = list[zoneIdx++ % list.size]
                showZone(it, cfg?.zone?.effect ?: "up")
                if (list.size == 1) { while (isActive && zoneSig == sig) delay(30_000); return@launch }
                delay(it.durationSec * 1000L)
            }
        }
    }

    private fun zoneView(it: Item): View = when (it.type) {
        "text" -> FrameLayout(this).apply {
            setBackgroundColor(it.color)
            if (it.bg.isNotEmpty()) addView(ImageView(this@MainActivity).apply { scaleType = ImageView.ScaleType.CENTER_CROP; setColorFilter(0x59000000, android.graphics.PorterDuff.Mode.SRC_ATOP)
                images.enqueue(ImageRequest.Builder(this@MainActivity).data(it.bg).target(this).size(960, 1080).build()) }, FrameLayout.LayoutParams(-1, -1))
            val w = (zoneBox.layoutParams.width.takeIf { x -> x > 0 } ?: 600).toFloat()
            val col = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_VERTICAL; setPadding((w * .08f).toInt(), 0, (w * .08f).toInt(), 0) }
            col.addView(TextView(this@MainActivity).apply { text = it.title; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; setTextSize(TypedValue.COMPLEX_UNIT_PX, w * .09f); setShadowLayer(8f, 0f, 2f, 0x99000000.toInt()); visibility = if (it.title.isBlank()) View.GONE else View.VISIBLE })
            col.addView(TextView(this@MainActivity).apply { text = it.text; setTextColor(Color.WHITE); setTextSize(TypedValue.COMPLEX_UNIT_PX, w * .055f); setPadding(0, (w * .03f).toInt(), 0, 0); setShadowLayer(8f, 0f, 2f, 0x99000000.toInt()); visibility = if (it.text.isBlank()) View.GONE else View.VISIBLE })
            addView(col, FrameLayout.LayoutParams(-1, -1))
        }
        "video" -> TextureView(this).also { tv ->
            val p = zonePlayer ?: ExoPlayer.Builder(this).build().also { zp -> zp.volume = 0f; zp.repeatMode = Player.REPEAT_MODE_ONE; zonePlayer = zp }
            p.setVideoTextureView(tv); p.setMediaItem(MediaItem.fromUri(it.url)); p.prepare(); p.play()
        }
        else -> ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP; images.enqueue(ImageRequest.Builder(this@MainActivity).data(it.url).target(this).size(960, 1080).build()) }
    }

    /** Nouvo atik la antre (monte, desann oswa fondi), ansyen an soti. */
    private fun showZone(it: Item, effect: String) {
        val h = zoneBox.height.takeIf { x -> x > 0 }?.toFloat() ?: root.height.toFloat()
        val v = zoneView(it)
        val old = (0 until zoneBox.childCount).map { i -> zoneBox.getChildAt(i) }
        zoneBox.addView(v, FrameLayout.LayoutParams(-1, -1))
        when (effect) {
            "fade" -> { v.alpha = 0f; v.animate().alpha(1f).setDuration(800).start(); old.forEach { o -> o.animate().alpha(0f).setDuration(800).withEndAction { zoneBox.removeView(o) }.start() } }
            else -> {
                val dir = if (effect == "down") -1f else 1f
                v.translationY = h * dir; v.animate().translationY(0f).setDuration(800).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                old.forEach { o -> o.animate().translationY(-h * dir).setDuration(800).withEndAction { zoneBox.removeView(o) }.start() }
            }
        }
        if (it.type != "video") zonePlayer?.let { p -> if (old.any { o -> o is TextureView }) lifecycleScope.launch { delay(900); if (zoneBox.children().none { c -> c is TextureView }) p.stop() } }
    }
    private fun ViewGroup.children() = (0 until childCount).map { getChildAt(it) }

    private fun showCover(title: String, big: String, note: String) {
        coverTitle.text = title; coverBig.text = big; coverBig.visibility = if (big.isEmpty()) View.GONE else View.VISIBLE
        coverNote.text = note; cover.visibility = View.VISIBLE
    }

    // ---------------------------------------------------------------- Panel la
    private suspend fun hello(): JSONObject? = withContext(Dispatchers.IO) {
        @SuppressLint("HardwareIds")
        val devId = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID) ?: "x"
        val body = JSONObject().put("deviceId", devId).put("id", prefs.getString("id", "") ?: "")
            .put("model", Build.MANUFACTURER + " " + Build.MODEL).put("appVersion", BuildConfig.VERSION_NAME)
        runCatching {
            http.newCall(Request.Builder().url(BuildConfig.API + "/signage/hello").post(body.toString().toRequestBody("application/json".toMediaType())).build())
                .execute().use { if (it.isSuccessful) JSONObject(it.body!!.string()) else null }
        }.getOrNull()
    }

    private suspend fun pollLoop() {
        var failures = 0
        while (lifecycleScope.isActive) {
            var id = prefs.getString("id", null); var key = prefs.getString("key", null)
            if (id == null || key == null) {
                val h = hello()
                if (h == null) { failures++; if (cfg == null) showCover(getString(R.string.offline), "", ""); delay(10_000); continue }
                id = h.optString("id"); key = h.optString("key")
                prefs.edit().putString("id", id).putString("key", key).apply()
            }
            val url = BuildConfig.API + "/signage/screens/$id/config?k=" + Uri.encode(key) +
                "&sig=" + Uri.encode(cfg?.sig ?: "") + "&now=" + Uri.encode(current?.label ?: "") +
                "&v=" + Uri.encode(BuildConfig.VERSION_NAME) + "&upd=" + Uri.encode(Updater.state) + "&wait=1"
            val t0 = System.currentTimeMillis(); var quickSame = false
            val r = withContext(Dispatchers.IO) {
                runCatching { http.newCall(Request.Builder().url(url).build()).execute().use { it.code to (it.body?.string() ?: "") } }.getOrNull()
            }
            when {
                r == null -> { failures++; if (cfg == null) showCover(getString(R.string.offline), "", "") }
                r.first == 404 -> { prefs.edit().remove("id").remove("key").remove("cfg").apply(); clearContent(); continue } // ekran an efase nan panel la
                r.first == 200 -> {
                    failures = 0
                    val o = runCatching { JSONObject(r.second) }.getOrNull()
                    o?.optLong("ts", 0L)?.takeIf { x -> x > 0 }?.let { ts -> val sk = ts - System.currentTimeMillis(); skew = if (kotlin.math.abs(sk) > 3000) sk else 0L }
                    // Panel la peze «Voye mizajou»: tcheke touswit (pa tann 6 è)
                    val upd = o?.optLong("update") ?: 0L
                    if (upd > prefs.getLong("updDone", 0L)) { prefs.edit().putLong("updDone", upd).apply(); lifecycleScope.launch { Updater.check(this@MainActivity, http, force = true) } }
                    if (o != null && !o.optBoolean("claimed")) {
                        clearContent(); quickSame = System.currentTimeMillis() - t0 < 3000
                        val perm = if (KeepAliveService.needsOverlay(this)) "\n\n" + getString(R.string.perm) else ""
                        showCover(getString(R.string.pair_title), o.optString("code").chunked(3).joinToString(" "), getString(R.string.pair_where) + perm)
                    } else if (o != null && o.optBoolean("same")) {
                        quickSame = System.currentTimeMillis() - t0 < 3000
                    } else if (o != null) {
                        prefs.edit().putString("cfg", r.second).apply()
                        applyCfg(ScreenConfig.parse(o))
                    }
                }
            }
            // Sèvè a kenbe demann lan jiskaske panel la chanje kichòy (jiska 25 s): chanjman yo rive nan 1–2 segonn.
            delay(if (failures > 0) 15_000 else if (quickSame) 20_000 else 500)
        }
    }

    /** Tèks sou TV a nan lang panel la chwazi pou ekran sa a (vid = lang TV a). Kreyòl = dosye «values» pa defo a. */
    private var tvResLang = "-"; private var tvResCache: android.content.res.Resources? = null
    private fun tvRes(): android.content.res.Resources {
        val l = cfg?.lang ?: ""
        if (l.isEmpty()) return resources
        if (l != tvResLang || tvResCache == null) {
            val conf = android.content.res.Configuration(resources.configuration)
            conf.setLocale(if (l == "ht") java.util.Locale("ht") else java.util.Locale(l))
            tvResCache = createConfigurationContext(conf).resources; tvResLang = l
        }
        return tvResCache!!
    }

    private fun applyQr(c: ScreenConfig) {
        val q = c.qr
        if (q == null) { qrBox.visibility = View.GONE; return }
        if (q.url != qrUrl) runCatching {
            val m = com.google.zxing.qrcode.QRCodeWriter().encode(q.url, com.google.zxing.BarcodeFormat.QR_CODE, 0, 0, mapOf(com.google.zxing.EncodeHintType.MARGIN to 1))
            val w = m.width; val h = m.height; val px = IntArray(w * h) { i -> if (m.get(i % w, i / w)) Color.BLACK else Color.WHITE }
            val bmp = android.graphics.Bitmap.createBitmap(px, w, h, android.graphics.Bitmap.Config.ARGB_8888)
            qrImg.setImageDrawable(android.graphics.drawable.BitmapDrawable(resources, bmp).apply { setFilterBitmap(false) }); qrUrl = q.url
        }.onFailure { qrBox.visibility = View.GONE; return }
        qrTxt.text = q.text; qrTxt.visibility = if (q.text.isBlank()) View.GONE else View.VISIBLE
        (qrBox.layoutParams as FrameLayout.LayoutParams).bottomMargin = ((if (c.ticker != null) 60 else 18) * resources.displayMetrics.density).toInt()
        qrBox.requestLayout(); qrBox.visibility = View.VISIBLE
    }

    private fun clearContent() { zoneJob?.cancel(); zoneSig = ""; zoneBox.removeAllViews(); zoneBox.visibility = View.GONE; zonePlayer?.stop(); cfg = null; current = null; advanceJob?.cancel(); player.stop(); image.visibility = View.GONE; videoBox.visibility = View.GONE; web?.visibility = View.GONE; textBox.visibility = View.GONE; tickerBar.visibility = View.GONE; qrBox.visibility = View.GONE }

    /** Nouvo reglaj soti nan panel la. */
    private fun applyCfg(c: ScreenConfig) {
        val old = cfg; cfg = c
        if (old?.portrait != c.portrait) layoutRotation()
        applyZone(c.zone); layoutZone()
        logoIv.visibility = if (c.logo) View.VISIBLE else View.GONE
        logoIv.alpha = c.logoOp / 100f
        (logoIv.layoutParams as FrameLayout.LayoutParams).let { lp -> val h = (80 * dp * c.logoSz / 100f).toInt(); if (lp.height != h) { lp.height = h; logoIv.layoutParams = lp } }
        updateClock()
        if (c.ticker != null) { tickerBar.setBackgroundColor(c.ticker.color); ticker.set(c.ticker.text, c.ticker.speed); tickerBar.visibility = View.VISIBLE }
        else tickerBar.visibility = View.GONE
        applyQr(c)
        progressTrack.visibility = if (c.progress) View.VISIBLE else View.GONE
        (progressTrack.layoutParams as FrameLayout.LayoutParams).bottomMargin = if (c.ticker != null) (46 * dp).toInt() else 0
        progressTrack.requestLayout()
        if (c.blocked) { advanceJob?.cancel(); player.stop(); showCover(getString(R.string.blocked), "", ""); return }
        // Si atik k ap pase a toujou nan lis la, kite l fini; sinon, pase nan pwochen an touswit
        // Yon atik ki fèk ajoute nan panel la (oswa yon nouvo anons pou tout ekran yo): montre l touswit
        if (old != null) {
            val was = old.items.map { it.id }.toSet(); val now = tvNow()
            val own = c.items.filter { it.activeAt(now) }; val k = own.indexOfFirst { it.id !in was }
            if (k >= 0) { ownIdx = k; sinceComm = 0; next(); return }
        }
        val still = current?.let { cur -> (c.items + c.community).any { it.id == cur.id && it.url == cur.url } } == true
        if (!still || cover.visibility == View.VISIBLE) next()
    }

    // ---------------------------------------------------------------- Lekti
    private fun pick(): Item? {
        val c = cfg ?: return null
        val now = tvNow()
        val own = c.items.filter { it.activeAt(now) }
        val comm = c.community.filter { it.activeAt(now) }
        if (comm.isNotEmpty() && (own.isEmpty() || sinceComm >= c.every)) { sinceComm = 0; return comm[commIdx++ % comm.size] }
        if (own.isNotEmpty()) { sinceComm++; return own[ownIdx++ % own.size] }
        return null
    }

    private fun next() {
        advanceJob?.cancel()
        val c = cfg ?: return
        if (c.blocked) return
        val it = pick()
        if (it == null) {
            current = null; player.stop(); hideMedia(); runProgress(0)
            showCover(c.business.ifBlank { c.name }, "", getString(R.string.idle))
            advanceJob = lifecycleScope.launch { delay(30_000); next() } // tcheke orè a ankò
            return
        }
        cover.visibility = View.GONE
        current = it
        when (it.type) {
            "video" -> playVideo(it)
            "web", "youtube" -> showWeb(it)
            "text" -> showText(it)
            else -> showImage(it)
        }
        prefetch()
    }

    /** Ba pwogrè a ranpli pandan [ms]. 0 = kache l (videyo ki poko konnen longè l). */
    private fun runProgress(ms: Long) {
        progAnim?.cancel(); progress.scaleX = 0f
        if (ms <= 0 || cfg?.progress == false) return
        progAnim = android.animation.ObjectAnimator.ofFloat(progress, "scaleX", 0f, 1f).apply { duration = ms; interpolator = android.view.animation.LinearInterpolator(); start() }
    }
    private fun hideMedia() { taAnims.forEach { a -> a.cancel() }; taAnims.clear(); image.visibility = View.GONE; imageBlur.visibility = View.GONE; caption.visibility = View.GONE; videoBox.visibility = View.GONE; web?.visibility = View.GONE; textBox.visibility = View.GONE }

    private fun later(sec: Int) { advanceJob?.cancel(); advanceJob = lifecycleScope.launch { delay(sec * 1000L); next() } }

    private fun showImage(it: Item) {
        player.stop(); hideMedia()
        // Kijan foto a chita: tout foto a ak fon flou, plen ekran (koupe), oswa rale
        image.scaleType = when (it.fit) { "fill" -> ImageView.ScaleType.CENTER_CROP; "stretch" -> ImageView.ScaleType.FIT_XY; else -> ImageView.ScaleType.FIT_CENTER }
        // «Tout foto a»: foto a kanpe anlè ticker a pou pyès tèks pa kache dèyè l
        image.setPadding(0, 0, 0, if (it.fit == "fit" && cfg?.ticker != null) (46 * dp).toInt() else 0)
        imageBlur.visibility = if (it.fit == "fit") View.VISIBLE else View.GONE; image.visibility = View.VISIBLE; fx(image, it)
        // Yon ti kopi (48×27) ki agrandi = fon flou, menm sou ansyen Fire Stick (pa bezwen RenderEffect)
        images.enqueue(ImageRequest.Builder(this).data(it.url).target(imageBlur).size(48, 27).crossfade(false).build())
        images.enqueue(ImageRequest.Builder(this).data(it.url).target(image).size(1920, 1080)
            .listener(onError = { _, _ ->
                // GIF twò lou pou TV a: eseye montre premye imaj la san animasyon, olye sote l
                if (it.url.lowercase().substringBefore('?').endsWith(".gif") && current === it) images.enqueue(ImageRequest.Builder(this).data(it.url).target(image).size(1920, 1080)
                    .decoderFactory(coil.decode.BitmapFactoryDecoder.Factory()).listener(onError = { _, _ -> later(2) }).build())
                else later(2)
            }, onSuccess = { _, r -> if (it.fit == "fill") cropAt(r.drawable, it) }).build())
        if (it.caption.isNotBlank()) {
            val w = stage.width.takeIf { x -> x > 0 } ?: resources.displayMetrics.widthPixels
            caption.text = it.caption; caption.setTextSize(TypedValue.COMPLEX_UNIT_PX, w * 0.036f)
            caption.setPadding((w * 0.06).toInt(), (w * 0.04).toInt(), (w * 0.06).toInt(), (w * 0.035).toInt() + if (cfg?.ticker != null) (46 * dp).toInt() else 0)
            caption.visibility = View.VISIBLE
        }
        runProgress(it.durationSec * 1000L); later(it.durationSec)
    }

    /** Anons tèks long: kat la vin pi laj epi lèt yo rapetise jiskaske tout mesaj la parèt anlè ticker a. */
    private fun fitCard(it: Item, w: Float) {
        val long = (it.title.length + it.text.length) > 260
        val cw = (w * (if (long) 0.62f else 0.46f)).toInt().coerceAtMost(((if (long) 1200 else 900) * dp).toInt())
        (card.layoutParams as FrameLayout.LayoutParams).width = cw
        val h = (stage.height.takeIf { x -> x > 0 } ?: resources.displayMetrics.heightPixels).toFloat()
        val avail = ((h - (if (cfg?.ticker != null) 46 * dp else 0f)) * 0.9f).toInt()
        val base = floatArrayOf(w * 0.046f, w * 0.023f, w * 0.015f, w * 0.011f); val views = listOf(cardTitle, cardBody, cardLk, cardBy)
        var k = 1f
        for (i in 0 until 16) {
            views.forEachIndexed { j, v -> v.setTextSize(TypedValue.COMPLEX_UNIT_PX, base[j] * k) }
            card.measure(View.MeasureSpec.makeMeasureSpec(cw, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
            if (card.measuredHeight <= avail) break
            k *= 0.9f
        }
        // kat la kanpe anlè ticker a
        textBox.setPadding(0, 0, 0, if (cfg?.ticker != null) (46 * dp).toInt() else 0)
        card.requestLayout()
    }

    private var taAnims = mutableListOf<android.animation.Animator>()
    /** Animasyon tèks la (kat la antre, rebondi, ekri poukont li, liy yo monte, bat, limyè). */
    private fun textAnim(it: Item) {
        taAnims.forEach { a -> a.cancel() }; taAnims.clear()
        val parts = listOf<View>(cardTitle, cardBody, cardLk, cardBy)
        card.animate().cancel(); card.translationX = 0f; card.scaleX = 1f; card.scaleY = 1f; card.alpha = 1f
        parts.forEach { v -> v.animate().cancel(); v.alpha = 1f; v.translationY = 0f }
        val w = (stage.width.takeIf { x -> x > 0 } ?: 1920).toFloat()
        when (it.ta) {
            "slidein" -> { card.translationX = -w * 0.6f; card.alpha = 0f; card.animate().translationX(0f).alpha(1f).setStartDelay(150).setDuration(900).setInterpolator(android.view.animation.DecelerateInterpolator(2f)).start() }
            "pop" -> { card.scaleX = 0.4f; card.scaleY = 0.4f; card.alpha = 0f; card.animate().scaleX(1f).scaleY(1f).alpha(1f).setStartDelay(150).setDuration(800).setInterpolator(android.view.animation.OvershootInterpolator(1.8f)).start() }
            "rise" -> parts.forEachIndexed { i, v -> v.alpha = 0f; v.translationY = 40 * dp; v.animate().alpha(1f).translationY(0f).setStartDelay(200L + i * 350L).setDuration(700).start() }
            "type" -> {
                val full = listOf(it.title, it.text)
                val views = listOf(cardTitle, cardBody)
                var delay = 200L
                views.forEachIndexed { i, tv -> val txt = full[i]; if (txt.isBlank()) return@forEachIndexed
                    tv.text = ""
                    val a = android.animation.ValueAnimator.ofInt(0, txt.length).apply {
                        startDelay = delay; duration = (txt.length * 45L).coerceIn(500L, 4000L); interpolator = android.view.animation.LinearInterpolator()
                        addUpdateListener { x -> tv.text = txt.substring(0, x.animatedValue as Int) }
                    }
                    a.start(); taAnims += a; delay += a.duration + 200 }
            }
            "pulse" -> {
                val a = android.animation.ObjectAnimator.ofPropertyValuesHolder(card,
                    android.animation.PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.035f), android.animation.PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.035f)).apply {
                    duration = 900; repeatCount = android.animation.ValueAnimator.INFINITE; repeatMode = android.animation.ValueAnimator.REVERSE; startDelay = 500 }
                a.start(); taAnims += a
            }
            "shine" -> { // limyè: fè kat la vin yon ti jan pi klè epi retounen, an boukle
                val a = android.animation.ObjectAnimator.ofFloat(card, View.ALPHA, 1f, 0.82f).apply {
                    duration = 1200; repeatCount = android.animation.ValueAnimator.INFINITE; repeatMode = android.animation.ValueAnimator.REVERSE; startDelay = 600 }
                a.start(); taAnims += a
            }
        }
    }

    private fun showText(it: Item) {
        player.stop(); hideMedia()
        val w = (stage.width.takeIf { x -> x > 0 } ?: resources.displayMetrics.widthPixels).toFloat()
        val white = it.color == Color.WHITE
        textBox.setBackgroundColor(it.color)
        cardStripe.setBackgroundColor(if (white) 0xFFC8102E.toInt() else it.color)
        (card.background as? android.graphics.drawable.GradientDrawable)?.setColor(it.cb)
        cardTitle.setTextColor(it.tc); cardBody.setTextColor(it.tc)
        val sub = (it.tc and 0x00FFFFFF) or 0xB3000000.toInt(); cardLk.setTextColor(sub); cardBy.setTextColor((it.tc and 0x00FFFFFF) or 0x99000000.toInt())
        (card.layoutParams as FrameLayout.LayoutParams).apply { width = (w * 0.46f).toInt().coerceAtMost((900 * dp).toInt()); marginStart = (w * 0.06f).toInt() }
        val pad = (w * 0.034f).toInt(); (cardTitle.parent as View).setPadding(pad, pad, pad, (pad * 0.8f).toInt())
        cardTitle.setTextSize(TypedValue.COMPLEX_UNIT_PX, w * 0.046f); cardTitle.text = it.title; cardTitle.visibility = if (it.title.isBlank()) View.GONE else View.VISIBLE
        cardBody.setTextSize(TypedValue.COMPLEX_UNIT_PX, w * 0.023f); cardBody.setPadding(0, (w * 0.016f).toInt(), 0, 0)
        cardBody.text = it.text; cardBody.visibility = if (it.text.isBlank()) View.GONE else View.VISIBLE
        cardLk.setTextSize(TypedValue.COMPLEX_UNIT_PX, w * 0.015f); cardLk.setPadding(0, (w * 0.02f).toInt(), 0, 0)
        cardLk.text = it.lk; cardLk.visibility = if (it.lk.isBlank()) View.GONE else View.VISIBLE
        val by = it.business.ifBlank { cfg?.business ?: "" }
        cardBy.setTextSize(TypedValue.COMPLEX_UNIT_PX, w * 0.011f); cardBy.setPadding(0, (w * 0.012f).toInt(), 0, 0)
        @Suppress("DEPRECATION")
        cardBy.text = if (by.isNotBlank()) android.text.Html.fromHtml(tvRes().getString(R.string.posted_by, "<b><font color='" + String.format("#%06X", it.tc and 0xFFFFFF) + "'>" + android.text.TextUtils.htmlEncode(by) + "</font></b>")) else ""
        cardBy.visibility = if (by.isBlank()) View.GONE else View.VISIBLE
        (cardBy.parent as LinearLayout).getChildAt(3).visibility = cardBy.visibility
        card.requestLayout()
        fitCard(it, w)
        textAnim(it)
        wash.background = if (it.bg.isNotEmpty())
            android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.LEFT_RIGHT, intArrayOf(0x73000000, 0x00000000, 0x00000000))
        else android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.BL_TR, intArrayOf(0x59000000, 0x00000000, 0x2EFFFFFF))
        if (it.bg.isNotEmpty()) { textBg.visibility = View.VISIBLE; images.enqueue(ImageRequest.Builder(this).data(it.bg).target(textBg).size(1920, 1080).build()); kenBurns(textBg, it) }
        else { textBg.setImageDrawable(null); textBg.visibility = View.GONE }
        textBox.visibility = View.VISIBLE; fx(textBox, it)
        runProgress(it.durationSec * 1000L); later(it.durationSec)
    }

    /** Efè slideshow ant chak atik (panel la chwazi l): fondi, glise, zoom dousman, oswa anyen. */
    /** «Plen ekran»: koupe foto a, men kenbe pati panel la chwazi (↔ ↕) olye toujou koupe nan mitan. */
    private fun cropAt(d: android.graphics.drawable.Drawable, it: Item) {
        val vw = image.width.toFloat().takeIf { x -> x > 0 } ?: return; val vh = image.height.toFloat().takeIf { x -> x > 0 } ?: return
        val dw = d.intrinsicWidth.toFloat().takeIf { x -> x > 0 } ?: return; val dh = d.intrinsicHeight.toFloat().takeIf { x -> x > 0 } ?: return
        val sc = maxOf(vw / dw, vh / dh)
        val m = android.graphics.Matrix(); m.setScale(sc, sc); m.postTranslate((vw - dw * sc) * it.px / 100f, (vh - dh * sc) * it.py / 100f)
        image.scaleType = ImageView.ScaleType.MATRIX; image.imageMatrix = m
    }

    /** Gwosè foto a sou ekran an: «Tout foto a» × gwosè %, × zoom. */
    private fun baseScale(it: Item) = (if (it.fit == "fit") it.size / 100f else 1f) * (it.zoom / 100f)

    private fun fx(v: View, it: Item) {
        val isImg = v === image && it.type == "image"
        val bs = if (isImg) baseScale(it) else 1f
        val sw = (stage.width.takeIf { w -> w > 0 } ?: 1920).toFloat()
        val h = (stage.height.takeIf { x -> x > 0 } ?: 1080).toFloat()
        v.animate().cancel(); v.alpha = 1f; v.translationX = 0f; v.translationY = 0f; v.rotation = 0f; v.rotationY = 0f; v.scaleX = bs; v.scaleY = bs
        // Zoom: pati foto a panel la chwazi (↔ ↕) rete nan mitan
        v.pivotX = if (isImg) sw * it.px / 100f else sw / 2f; v.pivotY = if (isImg) h * it.py / 100f else h / 2f
        if (android.os.Build.VERSION.SDK_INT >= 31) v.setRenderEffect(null)
        val dec = android.view.animation.DecelerateInterpolator()
        when (it.fx.ifEmpty { cfg?.transition ?: "fade" }) {
            "fade" -> { v.alpha = 0f; v.animate().alpha(1f).setDuration(600).start() }
            "slide" -> { v.translationX = sw; v.animate().translationX(0f).setDuration(650).setInterpolator(dec).start() }
            "left" -> { v.translationX = -sw; v.animate().translationX(0f).setDuration(650).setInterpolator(dec).start() }
            "up" -> { v.translationY = h; v.animate().translationY(0f).setDuration(650).setInterpolator(dec).start() }
            "down" -> { v.translationY = -h; v.animate().translationY(0f).setDuration(650).setInterpolator(dec).start() }
            "zoomin" -> { v.alpha = 0f; v.scaleX = bs * 0.6f; v.scaleY = bs * 0.6f; v.animate().alpha(1f).scaleX(bs).scaleY(bs).setDuration(650).setInterpolator(dec).start() }
            "bounce" -> { v.alpha = 0f; v.scaleX = bs * 0.3f; v.scaleY = bs * 0.3f; v.animate().alpha(1f).scaleX(bs).scaleY(bs).setDuration(800).setInterpolator(android.view.animation.OvershootInterpolator(2.2f)).start() }
            "spin" -> { v.alpha = 0f; v.rotation = -14f; v.scaleX = bs * 0.5f; v.scaleY = bs * 0.5f; v.animate().alpha(1f).rotation(0f).scaleX(bs).scaleY(bs).setDuration(700).setInterpolator(dec).start() }
            "flip" -> { v.cameraDistance = 12000 * resources.displayMetrics.density; v.rotationY = 90f; v.alpha = 0.2f; v.animate().rotationY(0f).alpha(1f).setDuration(700).setInterpolator(dec).start() }
            "blur" -> {
                v.alpha = 0f; v.scaleX = bs * 1.06f; v.scaleY = bs * 1.06f; v.animate().alpha(1f).scaleX(bs).scaleY(bs).setDuration(900).setInterpolator(dec).start()
                if (android.os.Build.VERSION.SDK_INT >= 31) android.animation.ValueAnimator.ofFloat(40f, 0.1f).apply {
                    duration = 900; addUpdateListener { a -> val r = a.animatedValue as Float; v.setRenderEffect(if (r < 0.5f) null else android.graphics.RenderEffect.createBlurEffect(r, r, android.graphics.Shader.TileMode.CLAMP)) }
                }.start()
            }
            "zoom" -> { v.alpha = 0f; v.animate().alpha(1f).setDuration(600).start(); if (v === image) kenBurns(v, it) }
            "pan" -> { v.alpha = 0f; v.scaleX = bs * 1.12f; v.scaleY = bs * 1.12f; v.translationX = sw * 0.04f
                v.animate().alpha(1f).setDuration(600).withEndAction { v.animate().translationX(-sw * 0.04f).setDuration(((it.durationSec + 2) * 1000L)).setInterpolator(android.view.animation.LinearInterpolator()).start() }.start() }
        }
    }
    private fun kenBurns(v: View, it: Item) { val bs = baseScale(it); v.animate().cancel(); v.scaleX = 1.02f * bs; v.scaleY = 1.02f * bs; v.animate().scaleX(1.12f * bs).scaleY(1.12f * bs).setDuration((it.durationSec + 8) * 1000L).setInterpolator(android.view.animation.DecelerateInterpolator()).start() }

    /** Prepare imaj pwochen an davans pou l parèt san tann. */
    private fun prefetch() {
        val c = cfg ?: return
        (c.items + c.community).filter { it.type == "image" }.take(30).forEach { images.enqueue(ImageRequest.Builder(this).data(it.url).size(1920, 1080).build()) }
    }

    private fun playVideo(it: Item) {
        hideMedia(); runProgress(0)
        videoBox.visibility = View.VISIBLE; fx(videoBox, it)
        player.volume = if (it.mute) 0f else 1f
        player.setMediaItem(MediaItem.fromUri(it.url)); player.prepare(); player.play()
        // Yon videyo fini poukont li; yon stream ki pa janm fini (m3u8) pase pou tan ki nan panel la
        advanceJob?.cancel()
        val live = it.url.contains(".m3u8", true)
        advanceJob = lifecycleScope.launch {
            if (live) { delay(it.durationSec * 1000L); next(); return@launch }
            // Gad: si videyo a fini san Android pa di l (oswa li bloke), pase sou pwochen atik la olye kanpe
            var lastPos = -1L; var still = 0; val start = System.currentTimeMillis()
            while (isActive) {
                delay(2000)
                if (current !== it) return@launch
                val d = player.duration; val p = player.currentPosition
                if (player.playbackState == Player.STATE_ENDED || (d > 0 && p >= d - 400)) { next(); return@launch }
                if (p == lastPos && player.playbackState != Player.STATE_BUFFERING) still++ else still = 0
                if (player.playbackState == Player.STATE_BUFFERING && p == lastPos) still++
                lastPos = p
                if (still >= 10 || System.currentTimeMillis() - start > 3 * 3600_000L) { next(); return@launch } // 20 s san bouje
            }
        }
    }

    private fun buildPlayer(): ExoPlayer {
        // Kach videyo (500 MB): yon videyo ki pase an woulo telechaje yon sèl fwa
        val cache = videoCache(this)
        val upstream = DefaultDataSource.Factory(this, OkHttpDataSource.Factory(http))
        val ds = CacheDataSource.Factory().setCache(cache).setUpstreamDataSourceFactory(upstream).setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
        return ExoPlayer.Builder(this).setMediaSourceFactory(DefaultMediaSourceFactory(ds)).build().apply {
            setVideoTextureView(texture)
            repeatMode = Player.REPEAT_MODE_OFF
            addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(state: Int) {
                    if (state == Player.STATE_ENDED && current?.type == "video") next()
                    if (state == Player.STATE_READY && current?.type == "video" && duration > 0 && progAnim?.isRunning != true) runProgress(duration - currentPosition)
                }
                override fun onPlayerError(error: PlaybackException) { if (current?.type == "video") later(2) }
                override fun onVideoSizeChanged(v: VideoSize) { if (v.width > 0 && v.height > 0) videoBox.setAspectRatio(v.width * v.pixelWidthHeightRatio / v.height) }
            })
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun webView(): WebView = web ?: WebView(this).also { w ->
        w.setBackgroundColor(Color.BLACK)
        w.settings.javaScriptEnabled = true; w.settings.domStorageEnabled = true
        w.settings.mediaPlaybackRequiresUserGesture = false
        w.settings.useWideViewPort = true; w.settings.loadWithOverviewMode = true
        w.webViewClient = WebViewClient(); w.webChromeClient = WebChromeClient()
        w.isFocusable = false
        stage.addView(w, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        web = w
    }

    private fun showWeb(it: Item) {
        player.stop(); hideMedia()
        val w = webView(); w.visibility = View.VISIBLE; fx(w, it)
        runProgress(it.durationSec * 1000L)
        if (it.type == "youtube") {
            val id = Regex("(?:v=|youtu\\.be/|embed/|shorts/|live/)([\\w-]{11})").find(it.url)?.groupValues?.get(1) ?: ""
            val mute = if (it.mute) 1 else 0
            val html = """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{border:0;width:100%;height:100%}</style></head>
                <body><iframe src="https://www.youtube.com/embed/$id?autoplay=1&mute=$mute&controls=0&loop=1&playlist=$id&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3" allow="autoplay; encrypted-media"></iframe></body></html>"""
            w.loadDataWithBaseURL("https://panel.galaxytvstick.net/", html, "text/html", "utf-8", null)
        } else w.loadUrl(it.url)
        later(it.durationSec)
    }

    // ---------------------------------------------------------------- Lè ak meteyo
    /** Lè TV a: lè sèvè a si revèy TV a mal, nan zòn lè panel la chwazi, plis koreksyon alamen an. */
    @Volatile private var skew = 0L
    private fun tvNow(): Calendar {
        val c = cfg; val tz = c?.tz?.takeIf { it.isNotEmpty() }?.let { java.util.TimeZone.getTimeZone(it) } ?: java.util.TimeZone.getDefault()
        return Calendar.getInstance(tz).apply { timeInMillis = System.currentTimeMillis() + skew + (c?.clockAdj ?: 0) * 60_000L }
    }

    private fun updateClock() {
        val c = cfg
        val now = tvNow()
        val fmt = if (c?.h12 == true) java.text.SimpleDateFormat("h:mm a", Locale.US) else java.text.SimpleDateFormat("HH:mm", Locale.FRENCH)
        fmt.timeZone = now.timeZone; val time = fmt.format(now.time)
        val r = tvRes(); val days = r.getStringArray(R.array.days); val months = r.getStringArray(R.array.months)
        val date = "${days[now.get(Calendar.DAY_OF_WEEK) - 1]} ${now.get(Calendar.DAY_OF_MONTH)} ${months[now.get(Calendar.MONTH)]}"
        clockTv.text = listOfNotNull(date.takeIf { c?.date != false }, time.takeIf { c?.clock != false }).joinToString(" · ")
        clockTv.visibility = if (clockTv.text.isNullOrEmpty()) View.GONE else View.VISIBLE
        val w = c?.weather
        if (w != null) {
            val f = Locale.getDefault().country.equals("US", true) || Locale.getDefault().country.isEmpty()
            wxTv.text = "${w.icon} ${if (f) "${w.tempF}°F" else "${w.tempC}°C"}"; wxTv.visibility = View.VISIBLE
        } else wxTv.visibility = View.GONE
        (clockTv.parent as View).visibility = if (clockTv.visibility == View.VISIBLE || w != null) View.VISIBLE else View.GONE
    }

    private suspend fun clockLoop() { while (lifecycleScope.isActive) { updateClock(); delay(15_000) } }

    // ---------------------------------------------------------------- Remòt
    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        when (keyCode) {
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                if (cover.visibility == View.VISIBLE && KeepAliveService.needsOverlay(this)) {
                    runCatching { startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))) }
                    return true
                }
            }
            KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_MEDIA_NEXT -> { next(); return true }
            KeyEvent.KEYCODE_BACK -> {
                // Yon ekran piblisite pa dwe fèmen pa aksidan: peze Back 2 fwa
                val now = System.currentTimeMillis()
                if (now - lastBack < 2500) { finish(); return true }
                lastBack = now; Toast.makeText(this, R.string.exit_again, Toast.LENGTH_SHORT).show(); return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    companion object {
        private var cache: SimpleCache? = null
        /** Yon sèl kach pou tout pwosesis la (SimpleCache pa aksepte 2 kopi sou menm dosye a). */
        @Synchronized fun videoCache(c: android.content.Context): SimpleCache = cache ?: SimpleCache(
            File(c.cacheDir, "video"), LeastRecentlyUsedCacheEvictor(500L * 1024 * 1024), StandaloneDatabaseProvider(c.applicationContext)
        ).also { cache = it }
    }
}
