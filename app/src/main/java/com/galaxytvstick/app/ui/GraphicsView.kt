package com.galaxytvstick.app.ui

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.TextUtils
import android.util.AttributeSet
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.widget.AppCompatTextView
import coil.load
import com.galaxytvstick.app.data.GfxBug
import com.galaxytvstick.app.data.GfxBumper
import com.galaxytvstick.app.data.GfxCountdown
import com.galaxytvstick.app.data.GfxIdent
import com.galaxytvstick.app.data.GfxSnipe
import com.galaxytvstick.app.data.GfxWeatherBar
import com.galaxytvstick.app.data.GfxLowerBar
import com.galaxytvstick.app.data.GfxSocial
import com.galaxytvstick.app.data.GfxScoreboard
import com.galaxytvstick.app.data.GfxWatermark
import com.galaxytvstick.app.data.GfxWeather
import com.galaxytvstick.app.data.Graphics

/**
 * Grafik TV tankou chèn televizyon yo, anlè videyo a:
 *  - logo bug, scoreboard, meteyo, countdown: nan youn nan 6 kwen yo (plizyè nan menm kwen an anpile)
 *  - watermark: tèks pal (egz: MAC kliyan an), ki ka chanje kwen chak 30 s
 *  - channel ident: logo/non chèn nan nan mitan ekran an pou kèk segonn, chak X minit
 *  - bumper: ekran plen anvan/apre koupi piblisite a (PlayerActivity ki lanse l)
 *
 * Menm desen ak "Live Preview" nan panel la (public/galaxy/gfx.js); mezi yo an dp/sp pou yon TV 960×540dp.
 */
class GraphicsView @JvmOverloads constructor(
    context: Context, attrs: AttributeSet? = null
) : FrameLayout(context, attrs) {

    private val dm = resources.displayMetrics
    private fun dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, dm).toInt()
    private val ui = Handler(Looper.getMainLooper())

    private var gfx: Graphics? = null
    private var signature = ""
    private val stacks = HashMap<String, LinearLayout>()
    private var wmView: TextView? = null
    private var wmCorner = -1
    private var cdView: TextView? = null
    /** Kouch plen ekran pou ident ak bumper (toujou anlè lòt grafik yo). */
    private val full = FrameLayout(context).apply { visibility = GONE }
    private var lastIdentAt = SystemClock.elapsedRealtime()
    private var identShowing = false
    private var bumperShowing = false
    private var ticking = false
    /** Snipe: imaj anime anba ekran an (kouch pa l, anlè ticker a). */
    private var snipeView: View? = null
    private var snipeImg: ImageView? = null
    private var snipeIndex = 0
    /** Animasyon k ap woule pandan snipe la sou ekran an (pilse, flote, balanse). */
    private var snipeLoop: android.animation.Animator? = null
    private var snipeShowing = false
    private var lastSnipeAt = SystemClock.elapsedRealtime()
    private var snipeSig = ""
    /** Lè pou montre snipe la yon fwa apre panel la fin chanje l (0 = non). */
    private var snipePreviewAt = 0L
    /** Rezo sosyal (WhatsApp, Facebook…): yon ti pilil nan kwen an, rezo yo chanje youn apre lòt. */
    private var soView: LinearLayout? = null
    private var soShowing = false
    private var soShownAt = 0L
    private var soItemAt = 0L
    private var soIndex = 0
    private var lastSoAt = SystemClock.elapsedRealtime()
    private var soSig = ""
    private var soPreviewAt = 0L
    /** Bandeau chèn nan (tankou Kajou TV). */
    private var lbView: FrameLayout? = null
    private var lbClock: TextView? = null
    private var lbShowing = false
    private var lbShownAt = 0L
    private var lastLbAt = SystemClock.elapsedRealtime()
    private var lbSig = ""
    private var lbPreviewAt = 0L
    /** Bann meteyo a (anba oswa anlè ekran an). */
    private var wbView: LinearLayout? = null
    private var wbCells: LinearLayout? = null
    private var wbShowing = false
    private var wbPage = 0
    private var wbShownAt = 0L
    private var wbPageAt = 0L
    private var lastWbAt = SystemClock.elapsedRealtime()
    private var wbSig = ""
    private var wbPreviewAt = 0L

    /** Espas anba a (pou grafik anba yo rete anlè ticker a). */
    var bottomInset: Int = dp(60f)
        set(value) {
            if (field == value) return
            field = value
            stacks.forEach { (pos, v) -> if (pos.startsWith("bottom")) (v.layoutParams as LayoutParams).let { it.bottomMargin = value; v.layoutParams = it } }
            wmView?.let { placeWatermark(it, gfx?.watermark) }
        }

    /** true pandan piblisite: kache bug, scoreboard, elatriye (tankou sou TV), epi pa lanse ident. */
    var suppressed: Boolean = false
        set(value) {
            if (field == value) return
            field = value
            if (value && identShowing) { ui.removeCallbacks(endIdent); hideFull() } // piblisite kòmanse: retire ident la
            if (value && snipeShowing) hideSnipe()
            applyVisibility()
        }

    init {
        isFocusable = false
        clipChildren = false
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        addView(full, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    }

    /** Lè ticker a anlè ekran an (panel la: "Anlè ekran an"); null = pa gen. */
    var topClock: com.galaxytvstick.app.data.Ticker? = null
    private var clockView: android.widget.TextView? = null
    private var clockFmt: java.text.SimpleDateFormat? = null

    /** Mete grafik panel la voye yo. Si anyen pa chanje, sa ki sou ekran an rete jan l ye. */
    fun setGraphics(g: Graphics?) {
        val hadIdent = gfx?.ident != null
        gfx = g
        if (g?.ident != null && !hadIdent) lastIdentAt = SystemClock.elapsedRealtime()
        val sos = g?.social?.toString() ?: ""
        if (sos != soSig) {
            soSig = sos
            hideSocial(false)
            if (g?.social != null) { lastSoAt = SystemClock.elapsedRealtime(); soPreviewAt = SystemClock.elapsedRealtime() + 3_000L }
        }
        // Bandeau chèn: reglaj la chanje → rekonstwi l (parèt nan 1-3 s)
        val lbs = g?.lowerBar?.toString() ?: ""
        if (lbs != lbSig) {
            lbSig = lbs
            hideLowerBar(false)
            if (g?.lowerBar != null) { lastLbAt = SystemClock.elapsedRealtime(); lbPreviewAt = SystemClock.elapsedRealtime() + (if (g.lowerBar.everyMin == 0) 500L else 3_000L) }
        }
        // Bann meteyo: chanjman nan reglaj yo → montre l nan 3 s; done (tanperati) ki chanje sèlman → mete l ajou san rekòmanse
        val wbs = g?.weatherBar?.let { "${it.title}|${it.subtitle}|${it.offset}|${it.condensed}|${it.subColor}|${it.titleFont}|${it.titleSize}|${it.subSize}|${it.titleItalic}|${it.titleY}|${it.subY}|${it.perPage}|${it.position}|${it.bgColor}|${it.accentColor}|${it.textColor}|${it.everyMin}|${it.durationSec}|${it.unit}" } ?: ""
        if (wbs != wbSig) {
            wbSig = wbs
            hideWeatherBar(false)
            if (g?.weatherBar != null) { lastWbAt = SystemClock.elapsedRealtime(); wbPreviewAt = SystemClock.elapsedRealtime() + 3_000L }
        }
        // Nouvo snipe (oswa li chanje): montre l nan 20 s pou admin nan wè l, apre sa chak X minit
        val ss = g?.snipe?.toString() ?: ""
        if (ss != snipeSig) {
            snipeSig = ss
            if (g?.snipe == null) { hideSnipe(); snipePreviewAt = 0L }
            else {
                lastSnipeAt = SystemClock.elapsedRealtime(); snipePreviewAt = SystemClock.elapsedRealtime() + 3_000L
                // Chaje imaj yo davans (GIF yo ka lou): lè snipe la dwe parèt, li parèt touswit
                g.snipe.images.forEach { u -> runCatching { coil.Coil.imageLoader(context).enqueue(coil.request.ImageRequest.Builder(context).data(u).build()) } }
            }
        }
        val tc = topClock
        val sig = (if (g == null) "" else listOf(g.bug, g.watermark, g.scoreboard, g.weather, g.countdown).toString()) +
            (tc?.let { listOf(it.clockPos, it.clockFormat, it.font, it.textStyle, it.fxColor, it.italic, it.textColor, it.textSize).toString() } ?: "")
        if (sig != signature) { signature = sig; rebuild(g) }
        val needTick = (g != null && (g.countdown != null || g.watermark?.move == true || (g.ident?.everyMin ?: 0) > 0 || g.snipe != null || g.weatherBar != null || g.lowerBar != null || g.social != null)) || tc != null
        if (needTick && !ticking) { ticking = true; ui.post(tick) }
        if (!needTick && ticking) { ticking = false; ui.removeCallbacks(tick) }
        visibility = if (g == null && tc == null && !bumperShowing) GONE else VISIBLE
    }

    fun stop() {
        ticking = false
        ui.removeCallbacksAndMessages(null)
        hideSnipe(); snipeSig = ""
        hideWeatherBar(false); wbSig = ""
        hideLowerBar(false); lbSig = ""
        hideSocial(false); soSig = ""
        wxRotate = null; signature = "" // pwochen setGraphics rekonstwi l (epi relanse vil k ap vire yo)
        hideFull()
    }

    override fun onDetachedFromWindow() { stop(); super.onDetachedFromWindow() }

    // ------------------------------------------------------------ Grafik ki rete sou ekran an
    private var wxRotate: Runnable? = null

    private fun rebuild(g: Graphics?) {
        wxRotate?.let { ui.removeCallbacks(it) }; wxRotate = null
        stacks.values.forEach { removeView(it) }
        stacks.clear()
        wmView?.let { removeView(it) }
        wmView = null; cdView = null; wmCorner = -1; clockView = null
        // Lè ticker a anlè ekran an
        topClock?.let { t ->
            clockFmt = java.text.SimpleDateFormat(if (t.clockFormat == "12") "h:mm a" else "HH:mm", java.util.Locale.getDefault())
            val v = FxTextView(context, t.textStyle, TextFx.color(t.textColor, Color.WHITE), TextFx.color(t.fxColor, 0xFF1D4ED8.toInt())).apply {
                setTextSize(TypedValue.COMPLEX_UNIT_SP, t.textSize * 1.1f)
                typeface = TextFx.typeface(context, t.font, t.italic)
                fontFeatureSettings = "tnum"
                maxLines = 1
                text = clockFmt?.format(java.util.Date())
                applyStyle()
                if (t.textStyle == "plain") setShadowLayer(dp(3f).toFloat(), 0f, dp(1.5f).toFloat(), 0xE6000000.toInt())
            }
            put(t.clockPos, "top-right", v)
            clockView = v
        }
        if (g == null) { applyVisibility(); return }
        g.bug?.let { put(it.position, "top-right", bug(it)) }
        g.scoreboard?.let { put(it.position, "top-left", scoreboard(it)) }
        g.weather?.let { put(it.position, "top-right", weather(it)) }
        g.countdown?.let { put(it.position, "top-center", countdown(it)) }
        g.watermark?.let { w ->
            val v = FxTextView(context, w.style, TextFx.color(w.color, Color.WHITE), TextFx.color(w.color2, Color.BLACK)).apply {
                text = w.text
                setTextSize(TypedValue.COMPLEX_UNIT_SP, w.size.toFloat())
                typeface = TextFx.typeface(context, w.font, w.italic)
                maxLines = 1
                applyStyle()
                if (w.style == "plain") setShadowLayer(dp(1f).toFloat(), 0f, dp(1f).toFloat(), 0x80000000.toInt())
                alpha = w.opacity / 100f
            }
            addView(v, childCount - 1, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT))
            placeWatermark(v, w)
            wmView = v
        }
        applyVisibility()
        updateTick()
    }

    private fun applyVisibility() {
        val vis = if (suppressed) INVISIBLE else VISIBLE
        stacks.values.forEach { it.visibility = vis }
        wmView?.visibility = vis
    }

    /** Mete yon grafik nan kwen li. Plizyè grafik nan menm kwen an anpile (anba yo: soti anba monte). */
    private fun put(position: String, fallback: String, v: View) {
        val pos = if (position in POSITIONS) position else fallback
        val stack = stacks.getOrPut(pos) {
            LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                clipChildren = false; clipToPadding = false
                gravity = hGravity(pos)
                val lp = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT)
                lp.gravity = (if (pos.startsWith("top")) Gravity.TOP else Gravity.BOTTOM) or hGravity(pos)
                lp.marginStart = dp(36f); lp.marginEnd = dp(36f)
                lp.topMargin = dp(30f); lp.bottomMargin = bottomInset
                this@GraphicsView.addView(this, this@GraphicsView.childCount - 1, lp)
            }
        }
        val lp = (v.layoutParams as? LinearLayout.LayoutParams)
            ?: LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        val bottom = pos.startsWith("bottom")
        if (stack.childCount > 0) { if (bottom) lp.bottomMargin = dp(8f) else lp.topMargin = dp(8f) }
        if (bottom) stack.addView(v, 0, lp) else stack.addView(v, lp)
    }

    private fun hGravity(pos: String) = when {
        pos.endsWith("right") -> Gravity.END
        pos.endsWith("center") -> Gravity.CENTER_HORIZONTAL
        else -> Gravity.START
    }

    private fun bug(b: GfxBug): View {
        val url = b.imageUrl
        return if (url != null) ImageView(context).apply {
            adjustViewBounds = true
            maxWidth = dp(320f)
            scaleType = ImageView.ScaleType.FIT_CENTER
            alpha = b.opacity / 100f
            importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(b.size.toFloat()))
            load(url)
        } else FxTextView(context, b.style, TextFx.color(b.color, Color.WHITE), TextFx.color(b.color2, 0xFF1D4ED8.toInt())).apply {
            text = if (b.caps) b.text.uppercase() else b.text
            setTextSize(TypedValue.COMPLEX_UNIT_SP, b.size * 0.6f)
            typeface = TextFx.typeface(context, b.font, b.italic)
            maxLines = 1
            letterSpacing = 0.04f
            applyStyle()
            alpha = b.opacity / 100f
        }
    }

    private fun scoreboard(s: GfxScoreboard): View {
        val dark = 0xB3080C1A.toInt()
        val root = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply { setColor(dark); cornerRadius = dp(6f).toFloat() }
            clipToOutline = true
            elevation = dp(4f).toFloat()
        }
        if (s.league.isNotBlank()) root.addView(label(s.league.uppercase(), 11f, 0xFFCBD5F5.toInt(), bold = true).apply {
            letterSpacing = 0.1f
            setPadding(dp(10f), dp(3f), dp(10f), dp(3f))
        })
        val row = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        fun team(name: String, color: String) = label(name, 18f, Color.WHITE, bold = true).apply {
            maxWidth = dp(150f)
            setBackgroundColor(parse(color, 0xFF1D4ED8.toInt()))
            setPadding(dp(12f), dp(8f), dp(12f), dp(8f))
        }
        fun score(n: String) = label(n, 18f, Color.WHITE, bold = true).apply {
            gravity = Gravity.CENTER
            minWidth = dp(42f)
            fontFeatureSettings = "tnum"
            setPadding(dp(10f), dp(8f), dp(10f), dp(8f))
        }
        row.addView(team(s.home, s.homeColor))
        row.addView(score(s.homeScore))
        row.addView(score(s.awayScore))
        row.addView(team(s.away, s.awayColor))
        if (s.clock.isNotBlank()) row.addView(label(s.clock, 14f, 0xFF00E5FF.toInt(), bold = true).apply {
            fontFeatureSettings = "tnum"
            setPadding(dp(12f), dp(8f), dp(12f), dp(8f))
        })
        root.addView(row)
        return root
    }

    private fun weather(w: GfxWeather): View = LinearLayout(context).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        // San fon: tèks la sèlman, ak yon lonbraj pou l rete lizib sou nenpòt imaj
        setPadding(dp(4f), dp(4f), dp(4f), dp(4f))
        val shade = { v: android.widget.TextView -> v.apply { setShadowLayer(dp(2.5f).toFloat(), 0f, dp(1f).toFloat(), 0x8C000000.toInt()) } }
        val iconV = WxIcon(context).apply { set(w.icon) }
        val tempV = shade(label(w.temp, 20f, Color.WHITE, bold = true))
        val cityV = shade(label(w.city, 13f, Color.WHITE, bold = true)).apply { maxWidth = dp(160f) }
        if (w.icon.isNotBlank() || w.list.isNotEmpty()) addView(iconV, LinearLayout.LayoutParams(dp(30f), dp(30f)).apply { marginEnd = dp(8f) })
        addView(tempV, gap(8f))
        addView(cityV)
        // Plizyè vil: youn apre lòt, ak yon ti fondu (tankou CNN)
        if (w.list.size > 1 && w.flashSec > 0) {
            // Vil prensipal la (list[0]) rete; chak {everySec} s yon lòt vil parèt {flashSec} s, epi li tounen sou vil prensipal la
            var k = 0
            val row = this
            val show = { idx: Int ->
                row.animate().alpha(0f).setDuration(220).withEndAction {
                    val (c, t, ic) = w.list[idx]
                    cityV.text = c; tempV.text = t; iconV.set(ic)
                    row.animate().alpha(1f).setDuration(220).start()
                }.start()
            }
            val r = object : Runnable {
                var away = false
                override fun run() {
                    if (!away) {
                        k = k % (w.list.size - 1) + 1
                        show(k); away = true
                        ui.postDelayed(this, w.flashSec * 1000L + 440L)
                    } else {
                        show(0); away = false
                        ui.postDelayed(this, w.everySec * 1000L)
                    }
                }
            }
            wxRotate = r
            ui.postDelayed(r, w.everySec * 1000L)
        } else if (w.list.size > 1) {
            var i = 0
            val row = this
            val r = object : Runnable {
                override fun run() {
                    i = (i + 1) % w.list.size
                    row.animate().alpha(0f).setDuration(250).withEndAction {
                        val (c, t, ic) = w.list[i]
                        cityV.text = c; tempV.text = t; iconV.set(ic)
                        row.animate().alpha(1f).setDuration(250).start()
                    }.start()
                    ui.postDelayed(this, w.everySec * 1000L)
                }
            }
            wxRotate = r
            ui.postDelayed(r, w.everySec * 1000L)
        }
    }

    private fun countdown(c: GfxCountdown): View = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        if (c.box) background = GradientDrawable().apply { setColor(0x73080C1A.toInt()); cornerRadius = dp(10f).toFloat() }
        setPadding(dp(16f), dp(6f), dp(16f), dp(8f))
        val c1 = TextFx.color(c.color, Color.WHITE); val c2 = TextFx.color(c.color2, 0xFF1D4ED8.toInt())
        if (c.title.isNotBlank()) addView(FxTextView(context, if (c.style == "box") "classic" else c.style, c1, c2).apply {
            text = c.title.uppercase(); setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f); typeface = TextFx.typeface(context, c.font, c.italic)
            letterSpacing = 0.1f; maxLines = 1; applyStyle(); alpha = 0.9f
        })
        val time = FxTextView(context, c.style, c1, c2).apply {
            text = countdownText(c); setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f); typeface = TextFx.typeface(context, c.font, c.italic)
            fontFeatureSettings = "tnum"; maxLines = 1; applyStyle()
        }
        addView(time)
        cdView = time
    }

    private fun gap(end: Float) = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(end) }

    private fun placeWatermark(v: View, w: GfxWatermark?) {
        val pos = if (w?.move == true && wmCorner >= 0) WM_CORNERS[wmCorner % 4] else w?.position ?: "bottom-right"
        val lp = v.layoutParams as LayoutParams
        lp.gravity = when (pos) {
            "center" -> Gravity.CENTER
            "top-left" -> Gravity.TOP or Gravity.START
            "top-right" -> Gravity.TOP or Gravity.END
            "bottom-left" -> Gravity.BOTTOM or Gravity.START
            else -> Gravity.BOTTOM or Gravity.END
        }
        lp.marginStart = dp(48f); lp.marginEnd = dp(48f)
        lp.topMargin = dp(90f); lp.bottomMargin = bottomInset + dp(60f)
        v.layoutParams = lp
    }

    // ------------------------------------------------------------ Chak segonn
    private val tick = object : Runnable {
        override fun run() {
            if (!ticking) return
            updateTick()
            ui.postDelayed(this, 1000)
        }
    }

    private fun updateTick() {
        clockView?.let { cv -> val now = clockFmt?.format(java.util.Date()); if (now != null && cv.text.toString() != now) cv.text = now }
        val g = gfx ?: return
        val c = g.countdown
        val cd = cdView
        if (c != null && cd != null) { val t = countdownText(c); if (cd.text.toString() != t) cd.text = t }
        val w = g.watermark
        val wv = wmView
        if (w != null && w.move && wv != null) {
            val corner = ((System.currentTimeMillis() / 30_000L) % 4).toInt()
            if (corner != wmCorner) { wmCorner = corner; placeWatermark(wv, w) }
        }
        val i = g.ident
        if (i != null && i.everyMin > 0 && !suppressed && !identShowing && !bumperShowing &&
            SystemClock.elapsedRealtime() - lastIdentAt >= i.everyMin * 60_000L) showIdent()
        val sn = g.snipe
        if (sn != null && !suppressed && !identShowing && !bumperShowing && !snipeShowing) {
            val now = SystemClock.elapsedRealtime()
            val preview = snipePreviewAt in 1..now
            val auto = sn.everyMin > 0 && now - lastSnipeAt >= sn.everyMin * 60_000L
            if (preview || auto) { snipePreviewAt = 0L; showSnipe() }
        }
        val so = g.social
        if (so != null) {
            val now = SystemClock.elapsedRealtime()
            if (suppressed || bumperShowing) { if (soShowing) hideSocial(false) }
            else if (!soShowing) {
                val preview = soPreviewAt in 1..now
                if (preview || (so.everyMin == 0 && soPreviewAt == 0L) || (so.everyMin > 0 && now - lastSoAt >= so.everyMin * 60_000L)) { soPreviewAt = 0L; showSocial(so) }
            } else if (so.everyMin > 0 && now - soShownAt >= so.durationSec * 1000L) hideSocial(true)
            else if (so.items.size > 1 && now - soItemAt >= so.perSec * 1000L) nextSocial(so)
        }
        val lb = g.lowerBar
        if (lb != null) {
            val now = SystemClock.elapsedRealtime()
            if (suppressed || bumperShowing) { if (lbShowing) hideLowerBar(false) }
            else if (!lbShowing) {
                val preview = lbPreviewAt in 1..now
                if ((lb.everyMin == 0 && (lbPreviewAt == 0L || preview)) || preview || (lb.everyMin > 0 && now - lastLbAt >= lb.everyMin * 60_000L)) { lbPreviewAt = 0L; showLowerBar(lb) }
            } else if (lb.everyMin > 0 && now - lbShownAt >= lb.durationSec * 1000L) hideLowerBar(true)
            lbClock?.text = lbTime(lb)
        }
        val wb = g.weatherBar
        if (wb != null) {
            val now = SystemClock.elapsedRealtime()
            if (suppressed || bumperShowing) { if (wbShowing) hideWeatherBar(false) }
            else if (!wbShowing) {
                val preview = wbPreviewAt in 1..now
                if (wb.everyMin == 0 || preview || now - lastWbAt >= wb.everyMin * 60_000L) { wbPreviewAt = 0L; showWeatherBar(wb) }
            } else if (wb.everyMin > 0 && now - wbShownAt >= wb.durationSec * 1000L) hideWeatherBar(true)
            else if (now - wbPageAt >= wb.pageSec * 1000L && wb.items.size > wb.perPage) nextWbPage(wb)
        }
    }

    // ------------------------------------------------------------ Bann meteyo (tankou BFM)
    private fun showWeatherBar(wb: GfxWeatherBar) {
        hideWeatherBar(false)
        wbShowing = true; wbPage = 0
        val now = SystemClock.elapsedRealtime()
        wbShownAt = now; wbPageAt = now; lastWbAt = now
        val txt = parse(wb.textColor, Color.WHITE)
        val bar = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val bg = parse(wb.bgColor, 0xFF1D4ED8.toInt())
            setBackgroundColor(bg)
            elevation = if (Color.alpha(bg) == 0) 0f else dp(5f).toFloat() // transparan: pa gen lonbraj bwat
            importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        // Etikèt la: polis, gwosè, italik ak pozisyon chak liy (panel la chwazi yo)
        val face = TextFx.typeface(context, wb.titleFont, italic = false)
        val tag = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.START or Gravity.CENTER_VERTICAL; clipChildren = false; clipToPadding = false }
        tag.addView(label(wb.title.uppercase(), wb.titleSize.toFloat(), Color.WHITE, bold = true).apply {
            typeface = TextFx.typeface(context, wb.titleFont, italic = wb.titleItalic)
            setShadowLayer(0f, 0f, dp(2f).toFloat(), 0x40000000)
            translationY = dp(wb.titleY.toFloat()).toFloat()
        })
        if (wb.subtitle.isNotBlank()) tag.addView(label(wb.subtitle.uppercase(), wb.subSize.toFloat(), parse(wb.subColor, 0xFF0B1630.toInt()), bold = true).apply {
            typeface = face
            translationY = dp(wb.subY.toFloat()).toFloat()
            setPadding(dp(8f), dp(2f), dp(8f), dp(2f))
            background = GradientDrawable().apply { cornerRadius = dp(4f).toFloat(); setColor(parse(wb.accentColor, 0xFFF59E0B.toInt())) }
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(2f) })
        tag.minimumWidth = dp(150f)
        bar.addView(tag, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(16f); marginEnd = dp(8f) })
        bar.clipChildren = false; bar.minimumHeight = dp(78f)
        val cells = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        cells.minimumHeight = dp(78f)
        bar.addView(cells, LinearLayout.LayoutParams(0, dp(78f), 1f))
        fillWbCells(cells, wb, txt)
        val top = wb.position == "top"
        addView(bar, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, if (top) Gravity.TOP else Gravity.BOTTOM).apply {
            // Admin nan ka monte/desann bann nan (offset an px)
            if (top) topMargin = dp(wb.offset.toFloat()).coerceAtLeast(0) else bottomMargin = (bottomInset + dp(wb.offset.toFloat())).coerceAtLeast(0)
        })
        wbView = bar; wbCells = cells
        bar.translationY = if (top) -dp(90f).toFloat() else (dp(90f) + bottomInset).toFloat()
        bar.animate().translationY(0f).setDuration(500).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
    }

    private fun fillWbCells(cells: LinearLayout, wb: GfxWeatherBar, txt: Int) {
        cells.removeAllViews()
        // Fon transparan: lonbraj sou tèks yo pou yo rete lizib sou videyo a
        val clear = Color.alpha(parse(wb.bgColor, 0xFF1D4ED8.toInt())) == 0
        fun TextView.sh() = apply { if (clear) setShadowLayer(dp(3f).toFloat(), 0f, dp(1f).toFloat(), 0xD9000000.toInt()) }
        val pages = (wb.items.size + wb.perPage - 1) / wb.perPage
        val start = (wbPage % pages.coerceAtLeast(1)) * wb.perPage
        val list = wb.items.drop(start).take(wb.perPage)
        list.forEachIndexed { i, it ->
            if (i > 0) cells.addView(View(context).apply { setBackgroundColor(parse(wb.accentColor, 0xFFF59E0B.toInt())) },
                LinearLayout.LayoutParams(dp(2f), dp(44f)))
            val cell = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(dp(14f), 0, dp(10f), 0) }
            cell.addView(label(it.icon, 30f, txt, bold = false), LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(10f) })
            val col = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
            val cf = if (wb.condensed) Typeface.create("sans-serif-condensed", Typeface.BOLD) else Typeface.DEFAULT_BOLD
            col.addView(label(it.city, if (wb.condensed) 20f else 18f, txt, bold = true).apply { typeface = cf; maxLines = 1; ellipsize = TextUtils.TruncateAt.END }.sh())
            val row = LinearLayout(context).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
            fun chip(v: Int?, c: Int) = label(if (v == null) "–" else "$v°", if (wb.condensed) 19f else 17f, Color.WHITE, bold = true).apply {
                typeface = cf
                setPadding(dp(8f), dp(1f), dp(8f), dp(1f))
                background = GradientDrawable().apply { cornerRadius = dp(4f).toFloat(); setColor(c) }
            }
            row.addView(chip(it.min, 0xFF2563EB.toInt()))
            row.addView(chip(it.max, 0xFFF97316.toInt()), LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(6f) })
            if (wb.showNow && it.now != null) row.addView(label("  ${it.now}°${wb.unit}", 14f, txt, bold = false).apply { alpha = if (clear) 1f else 0.85f }.sh())
            col.addView(row, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(3f) })
            cell.addView(col)
            cells.addView(cell, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        }
    }

    private fun nextWbPage(wb: GfxWeatherBar) {
        val cells = wbCells ?: return
        wbPageAt = SystemClock.elapsedRealtime()
        cells.animate().alpha(0f).translationY(-dp(12f).toFloat()).setDuration(250).withEndAction {
            wbPage++
            fillWbCells(cells, wb, parse(wb.textColor, Color.WHITE))
            cells.translationY = dp(12f).toFloat()
            cells.animate().alpha(1f).translationY(0f).setDuration(300).start()
        }.start()
    }

    // ------------------------------------------------------------ Rezo sosyal / WhatsApp
    /** Koulè ak ti ikòn jeneral pou chak rezo (non rezo a ekri an tèks; pa gen logo mak). */
    private fun socialMeta(net: String): Triple<String, Int, String> = when (net) {
        "whatsapp" -> Triple("WhatsApp", 0xFF25D366.toInt(), "\u260E")
        "facebook" -> Triple("Facebook", 0xFF1877F2.toInt(), "f")
        "instagram" -> Triple("Instagram", 0xFFE1306C.toInt(), "\u25CE")
        "tiktok" -> Triple("TikTok", 0xFF111111.toInt(), "\u266A")
        "youtube" -> Triple("YouTube", 0xFFFF0000.toInt(), "\u25B6")
        "x" -> Triple("X", 0xFF000000.toInt(), "\u2715")
        else -> Triple("Web", 0xFF2563EB.toInt(), "\uD83C\uDF10")
    }

    private fun fillSocial(box: LinearLayout, so: GfxSocial) {
        box.removeAllViews()
        val it = so.items[soIndex % so.items.size]
        val (name, color, glyph) = socialMeta(it.net)
        val k = so.size / 100f
        val face = TextFx.typeface(context, so.font, false)
        val txt = parse(so.textColor, Color.WHITE)
        // Ikòn ofisyèl admin nan telechaje nan panel la; sinon ti ikòn jeneral la
        val ic: View = if (it.icon.isNotBlank()) ImageView(context).apply { scaleType = ImageView.ScaleType.FIT_CENTER; load(it.icon) }
        else label(glyph, 24f * k, Color.WHITE, bold = true).apply {
            gravity = Gravity.CENTER
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) }
        }
        box.addView(ic, LinearLayout.LayoutParams(dp(46f * k), dp(46f * k)))
        val col = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12f * k), 0, 0, 0) }
        val clear = Color.alpha(parse(so.bgColor, 0xFF0B1630.toInt())) == 0
        fun TextView.sh() = apply { typeface = face; if (clear) setShadowLayer(dp(3f).toFloat(), 0f, dp(1f).toFloat(), 0xD9000000.toInt()) }
        if (so.title.isNotBlank()) col.addView(label(so.title.uppercase(), 12f * k, txt, bold = false).apply { alpha = 0.8f }.sh())
        col.addView(label(name, 14f * k, txt, bold = true).apply { alpha = 0.85f }.sh())
        col.addView(label(it.handle, 22f * k, txt, bold = true).apply { maxLines = 1 }.sh())
        box.addView(col)
    }

    private fun showSocial(so: GfxSocial) {
        hideSocial(false)
        soShowing = true; soIndex = 0
        val now = SystemClock.elapsedRealtime(); soShownAt = now; soItemAt = now; lastSoAt = now
        val k = so.size / 100f
        val bg = parse(so.bgColor, 0xFF0B1630.toInt())
        val box = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8f * k), dp(8f * k), dp(18f * k), dp(8f * k))
            if (Color.alpha(bg) != 0) { background = GradientDrawable().apply { cornerRadius = dp(40f * k).toFloat(); setColor(bg) }; elevation = dp(5f).toFloat() }
            importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        fillSocial(box, so)
        val top = so.position.startsWith("top"); val right = so.position.endsWith("right")
        addView(box, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, (if (top) Gravity.TOP else Gravity.BOTTOM) or (if (right) Gravity.END else Gravity.START)).apply {
            marginStart = dp(48f); marginEnd = dp(48f)
            if (top) topMargin = (dp(30f) + dp(so.offset.toFloat())).coerceAtLeast(0) else bottomMargin = (bottomInset + dp(16f) + dp(so.offset.toFloat())).coerceAtLeast(0)
        })
        soView = box
        box.alpha = 0f; box.translationY = dp(20f).toFloat(); box.scaleX = 0.9f; box.scaleY = 0.9f
        box.animate().alpha(1f).translationY(0f).scaleX(1f).scaleY(1f).setDuration(450).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
    }

    private fun nextSocial(so: GfxSocial) {
        val box = soView ?: return
        soItemAt = SystemClock.elapsedRealtime()
        box.animate().alpha(0f).translationY(-dp(10f).toFloat()).setDuration(250).withEndAction {
            soIndex++; fillSocial(box, so)
            box.translationY = dp(10f).toFloat()
            box.animate().alpha(1f).translationY(0f).setDuration(300).start()
        }.start()
    }

    private fun hideSocial(animated: Boolean) {
        val v = soView ?: run { soShowing = false; return }
        soView = null; soShowing = false
        if (!animated) { v.animate().cancel(); removeView(v); return }
        v.animate().alpha(0f).translationY(dp(20f).toFloat()).setDuration(400).withEndAction { removeView(v) }.start()
    }

    // ------------------------------------------------------------ Bandeau chèn (lower third tankou Kajou TV)
    /** Fòm paralelogram (onglè a: 2 bò panche; tèks fiks la: sèlman bò gòch la koupe). */
    private class Slant(private val color: Int, private val left: Float, private val right: Float) : android.graphics.drawable.Drawable() {
        private val p = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { this.color = this@Slant.color }
        override fun draw(c: android.graphics.Canvas) {
            val b = bounds; val path = android.graphics.Path()
            path.moveTo(b.left + left, b.top.toFloat()); path.lineTo(b.right.toFloat(), b.top.toFloat())
            path.lineTo(b.right - right, b.bottom.toFloat()); path.lineTo(b.left.toFloat(), b.bottom.toFloat()); path.close()
            c.drawPath(path, p)
        }
        override fun setAlpha(a: Int) { p.alpha = a }
        override fun setColorFilter(cf: android.graphics.ColorFilter?) { p.colorFilter = cf }
        @Deprecated("Deprecated in Java") override fun getOpacity() = android.graphics.PixelFormat.TRANSLUCENT
    }

    private fun lbTime(lb: GfxLowerBar): String =
        java.text.SimpleDateFormat(if (lb.clock12) "h:mm a" else "HH:mm", java.util.Locale.US).format(java.util.Date())

    private fun showLowerBar(lb: GfxLowerBar) {
        hideLowerBar(false)
        lbShowing = true
        val now = SystemClock.elapsedRealtime(); lbShownAt = now; lastLbAt = now
        val k = lb.size / 100f
        fun d(v: Float) = dp(v * k)
        val face = TextFx.typeface(context, lb.font, false)
        val hasLogo = lb.logoUrl.isNotBlank()
        val root = FrameLayout(context).apply { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
        val col = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        // Liy anlè a: onglè (agoch) ak tèks fiks (adwat, kole sou gwo bann nan)
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.BOTTOM
            setPadding(dp(40f), 0, if (hasLogo) d(200f) else d(28f), 0)
        }
        if (lb.tab.isNotBlank()) {
            val tv = label(lb.tab, 20f * k, parse(lb.tabColor, Color.WHITE), bold = true).apply {
                typeface = TextFx.typeface(context, lb.font, true)
                gravity = Gravity.CENTER_VERTICAL; maxLines = 1
                setPadding(d(22f), 0, d(22f), 0)
                background = Slant(parse(lb.tabBg, 0xFFE11D2E.toInt()), d(8f).toFloat(), d(8f).toFloat())
                elevation = dp(3f).toFloat()
            }
            row.addView(tv, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, d(30f)).apply { bottomMargin = d(4f) })
        }
        row.addView(View(context), LinearLayout.LayoutParams(0, 1, 1f))
        if (lb.info.isNotBlank()) {
            val ibg = parse(lb.infoBg, Color.WHITE)
            val it = label(lb.info, 15f * k, parse(lb.infoColor, 0xFF111111.toInt()), bold = true).apply {
                typeface = face; gravity = Gravity.CENTER_VERTICAL; maxLines = 1; ellipsize = TextUtils.TruncateAt.END
                setPadding(d(20f), 0, d(14f), 0)
                if (Color.alpha(ibg) != 0) background = Slant(ibg, d(14f).toFloat(), 0f)
                else setShadowLayer(dp(3f).toFloat(), 0f, dp(1f).toFloat(), 0xD9000000.toInt())
            }
            row.addView(it, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, d(28f)))
        }
        col.addView(row, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, d(34f)))
        // Gwo bann koulè a, ak lè a adwat
        val bar = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.END or Gravity.CENTER_VERTICAL
            setBackgroundColor(parse(lb.barColor, 0xFFF0511E.toInt()))
            setPadding(d(28f), 0, if (hasLogo) d(200f) else d(28f), 0)
        }
        lbClock = if (lb.showClock) label(lbTime(lb), 18f * k, parse(lb.clockColor, Color.WHITE), bold = true).apply {
            typeface = face; setShadowLayer(dp(2f).toFloat(), 0f, dp(1f).toFloat(), 0x66000000)
        }.also { bar.addView(it) } else null
        col.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, d(32f)))
        root.addView(col, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
        if (hasLogo) {
            val logo = ImageView(context).apply { adjustViewBounds = true; maxWidth = d(170f); maxHeight = d(66f); scaleType = ImageView.ScaleType.FIT_CENTER }
            root.addView(logo, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, d(66f), Gravity.END or Gravity.BOTTOM).apply { marginEnd = d(24f); bottomMargin = d(4f) })
            logo.load(lb.logoUrl)
        }
        addView(root, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.BOTTOM).apply {
            bottomMargin = (bottomInset + dp(lb.offset.toFloat())).coerceAtLeast(0)
        })
        lbView = root
        root.translationY = (d(90f) + bottomInset).toFloat()
        root.animate().translationY(0f).setDuration(500).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
    }

    private fun hideLowerBar(animated: Boolean) {
        val v = lbView ?: run { lbShowing = false; lbClock = null; return }
        lbView = null; lbClock = null; lbShowing = false
        if (!animated) { v.animate().cancel(); removeView(v); return }
        v.animate().translationY((v.height + bottomInset).toFloat()).setDuration(450)
            .setInterpolator(android.view.animation.AccelerateInterpolator()).withEndAction { removeView(v) }.start()
    }

    private fun hideWeatherBar(animated: Boolean) {
        val v = wbView ?: run { wbShowing = false; return }
        wbView = null; wbCells = null; wbShowing = false
        if (!animated) { v.animate().cancel(); removeView(v); return }
        val top = gfx?.weatherBar?.position == "top"
        v.animate().translationY(if (top) -v.height.toFloat() else (v.height + bottomInset).toFloat()).setDuration(450)
            .setInterpolator(android.view.animation.AccelerateInterpolator()).withEndAction { removeView(v) }.start()
    }

    // ------------------------------------------------------------ Snipe
    /** Panel la mande pou snipe la parèt touswit (si pa gen piblisite oswa ident sou ekran an). */
    /** "📺 Montre l sou TV yo kounye a" pou Channel ident nan panel la. */
    fun showIdentNow() {
        if (gfx?.ident == null || suppressed || identShowing || bumperShowing) return
        showIdent()
    }

    fun showSnipeNow() {
        if (gfx?.snipe == null || suppressed || identShowing || bumperShowing) return
        showSnipe()
    }

    private fun showSnipe() {
        val sn: GfxSnipe = gfx?.snipe ?: return
        lastSnipeAt = SystemClock.elapsedRealtime()
        hideSnipe()
        snipeShowing = true
        val h = dp(sn.size.toFloat())
        val grav = Gravity.BOTTOM or when (sn.position) { "bottom-left" -> Gravity.START; "bottom-center" -> Gravity.CENTER_HORIZONTAL; else -> Gravity.END }
        // Plizyè imaj: chak fwa se pwochen an
        val url = sn.images.takeIf { it.isNotEmpty() }?.let { it[snipeIndex++ % it.size] }
        val box = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            alpha = 0f
            elevation = dp(6f).toFloat()
            importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        var img: ImageView? = null
        if (url != null) {
            img = ImageView(context).apply {
                adjustViewBounds = true
                maxHeight = h; maxWidth = dp(640f)
                scaleType = ImageView.ScaleType.FIT_CENTER
            }
            box.addView(img, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, h))
        }
        if (sn.text.isNotBlank()) {
            val tv = label(sn.text, (sn.size / 4.2f).coerceIn(16f, 46f), parse(sn.textColor, Color.WHITE), bold = true).apply {
                maxLines = 2; maxWidth = dp(760f)
                setPadding(dp(18f), dp(10f), dp(18f), dp(10f))
                background = GradientDrawable().apply { cornerRadius = dp(10f).toFloat(); setColor(parse(sn.bgColor, 0xCC0B1630.toInt())) }
                setShadowLayer(dp(3f).toFloat(), 0f, dp(1f).toFloat(), 0x88000000.toInt())
            }
            box.addView(tv, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (img != null) marginStart = dp(12f) })
        }
        addView(box, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, grav).apply {
            bottomMargin = bottomInset + dp(16f); marginStart = dp(48f); marginEnd = dp(48f)
        })
        snipeView = box; snipeImg = img
        if (img != null && url != null) {
            // Antre a kòmanse lè imaj la (oswa GIF la) fin chaje
            img.load(url) {
                listener(onSuccess = { _, _ -> if (snipeShowing && snipeView === box) animateSnipeIn(box, sn) },
                    onError = { _, _ -> if (sn.text.isNotBlank() && snipeView === box) { box.removeView(img); snipeImg = null; animateSnipeIn(box, sn) } else hideSnipe() })
            }
        } else animateSnipeIn(box, sn)
    }

    private fun snipeOffset(v: View, sn: GfxSnipe): Pair<Float, Float> {
        val w = (v.width.takeIf { it > 0 } ?: dp(300f)).toFloat() + dp(80f)
        val down = (v.height.coerceAtLeast(dp(sn.size.toFloat())) + bottomInset + dp(40f)).toFloat()
        return when (sn.anim) {
            "rise", "bounce", "float" -> 0f to down
            "slide", "shake", "roll" -> (if (sn.position == "bottom-left") -w else w) to 0f
            else -> 0f to 0f
        }
    }

    private fun loop(a: android.animation.Animator) { snipeLoop?.cancel(); snipeLoop = a; a.start() }

    private fun animateSnipeIn(v: View, sn: GfxSnipe) {
        v.post {
            if (!snipeShowing || snipeView !== v) return@post
            v.animate().cancel()
            v.cameraDistance = 8000 * resources.displayMetrics.density
            val (dx, dy) = snipeOffset(v, sn)
            val d = dp(1f).toFloat()
            when (sn.anim) {
                "bounce" -> {
                    v.translationY = -dp(240f).toFloat(); v.alpha = 1f
                    v.animate().translationY(0f).setDuration(1100).setInterpolator(android.view.animation.BounceInterpolator()).start()
                }
                "flip" -> {
                    v.rotationY = 90f
                    v.animate().alpha(1f).rotationY(0f).setDuration(700).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                }
                "wipe" -> {
                    v.alpha = 1f
                    android.animation.ValueAnimator.ofFloat(0f, 1f).apply {
                        duration = 800
                        addUpdateListener { a -> v.clipBounds = android.graphics.Rect(0, 0, (v.width * (a.animatedValue as Float)).toInt(), v.height) }
                        addListener(object : android.animation.AnimatorListenerAdapter() { override fun onAnimationEnd(animation: android.animation.Animator) { v.clipBounds = null } })
                    }.start()
                }
                "zoom" -> {
                    v.scaleX = 2.2f; v.scaleY = 2.2f
                    blur(v, 25f)
                    android.animation.ValueAnimator.ofFloat(1f, 0f).apply { duration = 700; addUpdateListener { a -> blur(v, 25f * (a.animatedValue as Float)) } }.start()
                    v.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(700).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                }
                "shake" -> {
                    v.translationX = dx
                    v.animate().alpha(1f).translationX(0f).setDuration(550).setInterpolator(android.view.animation.DecelerateInterpolator())
                        .withEndAction { android.animation.ObjectAnimator.ofFloat(v, "translationX", 0f, -14 * d, 12 * d, -8 * d, 6 * d, -3 * d, 0f).setDuration(700).start() }.start()
                }
                "shine" -> {
                    v.animate().alpha(1f).setDuration(600).start()
                    val im = snipeImg
                    if (im != null) loop(android.animation.ValueAnimator.ofFloat(0f, 1f, 0f).apply {
                        duration = 1600; startDelay = 500; repeatCount = 2
                        addUpdateListener { a -> bright(im, a.animatedValue as Float) }
                        addListener(object : android.animation.AnimatorListenerAdapter() { override fun onAnimationEnd(animation: android.animation.Animator) { im.colorFilter = null } })
                    }) else loop(android.animation.ObjectAnimator.ofFloat(v, "alpha", 1f, 0.6f, 1f).apply { duration = 1600; startDelay = 600; repeatCount = 2 })
                }
                "roll" -> {
                    v.translationX = dx; v.rotation = if (dx < 0) -360f else 360f
                    v.animate().alpha(1f).translationX(0f).rotation(0f).setDuration(900).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                }
                "swing" -> {
                    v.pivotX = v.width / 2f; v.pivotY = 0f
                    v.alpha = 1f; v.rotation = 25f
                    android.animation.ObjectAnimator.ofFloat(v, "rotation", 25f, -18f, 12f, -7f, 4f, -2f, 0f).setDuration(1600).start()
                    loop(android.animation.ObjectAnimator.ofFloat(v, "rotation", 0f, 2.5f, 0f, -2.5f, 0f).apply { duration = 2400; startDelay = 1600; repeatCount = android.animation.ValueAnimator.INFINITE })
                }
                "elastic" -> {
                    v.alpha = 1f; v.scaleX = 0f; v.scaleY = 0f
                    android.animation.AnimatorSet().apply {
                        playTogether(android.animation.ObjectAnimator.ofFloat(v, "scaleX", 0f, 1.25f, 0.85f, 1.08f, 0.96f, 1f),
                            android.animation.ObjectAnimator.ofFloat(v, "scaleY", 0f, 0.8f, 1.15f, 0.94f, 1.03f, 1f))
                        duration = 1000
                    }.start()
                }
                "pulse" -> {
                    v.scaleX = 0.8f; v.scaleY = 0.8f
                    v.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(500).start()
                    loop(android.animation.AnimatorSet().apply {
                        val sx = android.animation.ObjectAnimator.ofFloat(v, "scaleX", 1f, 1.08f, 1f).apply { repeatCount = android.animation.ValueAnimator.INFINITE }
                        val sy = android.animation.ObjectAnimator.ofFloat(v, "scaleY", 1f, 1.08f, 1f).apply { repeatCount = android.animation.ValueAnimator.INFINITE }
                        playTogether(sx, sy); duration = 1200; startDelay = 500
                    })
                }
                "float" -> {
                    v.translationY = dy
                    v.animate().alpha(1f).translationY(0f).setDuration(700).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                    loop(android.animation.ObjectAnimator.ofFloat(v, "translationY", 0f, -9 * d, 0f).apply {
                        duration = 2200; startDelay = 700; repeatCount = android.animation.ValueAnimator.INFINITE
                        interpolator = android.view.animation.AccelerateDecelerateInterpolator()
                    })
                }
                "glitch" -> {
                    v.alpha = 1f
                    val im = snipeImg
                    android.animation.ValueAnimator.ofInt(0, 10).apply {
                        duration = 700
                        addUpdateListener { a ->
                            val k = a.animatedValue as Int
                            v.translationX = if (k < 10) ((k * 37) % 13 - 6) * d * 2 else 0f
                            v.alpha = if (k < 10 && k % 3 == 1) 0.35f else 1f
                            im?.colorFilter = if (k < 10) android.graphics.PorterDuffColorFilter(if (k % 2 == 0) 0x55FF2040 else 0x5500E5FF, android.graphics.PorterDuff.Mode.SRC_ATOP) else null
                        }
                    }.start()
                }
                "blink" -> {
                    android.animation.ObjectAnimator.ofFloat(v, "alpha", 0f, 1f, 0f, 1f, 0f, 1f).setDuration(1200).start()
                }
                else -> {
                    v.translationX = dx; v.translationY = dy
                    if (sn.anim == "pop") { v.scaleX = 0.5f; v.scaleY = 0.5f }
                    v.animate().alpha(1f).translationX(0f).translationY(0f).scaleX(1f).scaleY(1f)
                        .setDuration(if (sn.anim == "fade") 700 else 550)
                        .setInterpolator(android.view.animation.OvershootInterpolator(if (sn.anim == "pop") 1.6f else 0.6f)).start()
                }
            }
            ui.removeCallbacks(endSnipe)
            ui.postDelayed(endSnipe, sn.durationSec * 1000L)
        }
    }

    /** Flou (Android 12+ sèlman; sou ansyen aparèy yo zoom nan rete san flou). */
    private fun blur(v: View, r: Float) {
        if (android.os.Build.VERSION.SDK_INT >= 31) v.setRenderEffect(if (r < 0.5f) null else android.graphics.RenderEffect.createBlurEffect(r, r, android.graphics.Shader.TileMode.DECAL))
    }

    /** Klète: 0 = nòmal, 1 = pi klè (pou efè "Klere"). */
    private fun bright(v: ImageView, f: Float) {
        val add = 90f * f
        v.colorFilter = android.graphics.ColorMatrixColorFilter(android.graphics.ColorMatrix(floatArrayOf(
            1f, 0f, 0f, 0f, add, 0f, 1f, 0f, 0f, add, 0f, 0f, 1f, 0f, add, 0f, 0f, 0f, 1f, 0f)))
    }

    private val endSnipe = Runnable {
        val v = snipeView; val sn = gfx?.snipe
        if (!snipeShowing || v == null) return@Runnable
        snipeLoop?.cancel(); snipeLoop = null
        val (dx, dy) = if (sn != null) snipeOffset(v, sn) else 0f to 0f
        when (sn?.anim) {
            "flip" -> v.animate().alpha(0f).rotationY(-90f).setDuration(600).withEndAction { hideSnipe() }.start()
            "wipe" -> android.animation.ValueAnimator.ofFloat(0f, 1f).apply {
                duration = 700
                addUpdateListener { a -> v.clipBounds = android.graphics.Rect((v.width * (a.animatedValue as Float)).toInt(), 0, v.width, v.height) }
                addListener(object : android.animation.AnimatorListenerAdapter() { override fun onAnimationEnd(animation: android.animation.Animator) { hideSnipe() } })
            }.start()
            "zoom" -> {
                android.animation.ValueAnimator.ofFloat(0f, 1f).apply { duration = 500; addUpdateListener { a -> blur(v, 20f * (a.animatedValue as Float)) } }.start()
                v.animate().alpha(0f).scaleX(1.6f).scaleY(1.6f).setDuration(500).withEndAction { hideSnipe() }.start()
            }
            "roll" -> v.animate().alpha(0f).translationX(dx).rotation(if (dx < 0) -360f else 360f).setDuration(700).setInterpolator(android.view.animation.AccelerateInterpolator()).withEndAction { hideSnipe() }.start()
            "elastic", "pulse" -> v.animate().alpha(0f).scaleX(0f).scaleY(0f).setDuration(450).setInterpolator(android.view.animation.AnticipateInterpolator()).withEndAction { hideSnipe() }.start()
            "glitch", "blink" -> android.animation.ObjectAnimator.ofFloat(v, "alpha", 1f, 0f, 1f, 0f, 0.6f, 0f).setDuration(600).apply {
                addListener(object : android.animation.AnimatorListenerAdapter() { override fun onAnimationEnd(animation: android.animation.Animator) { hideSnipe() } })
            }.start()
            "swing" -> v.animate().alpha(0f).rotation(30f).setDuration(500).withEndAction { hideSnipe() }.start()
            else -> v.animate().alpha(0f).translationX(dx).translationY(dy).scaleX(if (sn?.anim == "pop") 0.5f else 1f).scaleY(if (sn?.anim == "pop") 0.5f else 1f)
                .setDuration(500).setInterpolator(android.view.animation.AccelerateInterpolator()).withEndAction { hideSnipe() }.start()
        }
    }

    private fun hideSnipe() {
        ui.removeCallbacks(endSnipe)
        snipeLoop?.cancel(); snipeLoop = null
        snipeView?.let { it.animate().cancel(); removeView(it) }
        snipeView = null; snipeImg = null
        snipeShowing = false
    }

    private fun countdownText(c: GfxCountdown): String {
        val left = c.targetAt - System.currentTimeMillis() / 1000
        if (left <= 0) return c.doneText.ifBlank { "00:00" }
        val d = left / 86400; val h = (left % 86400) / 3600; val m = (left % 3600) / 60; val s = left % 60
        return buildString {
            if (d > 0) append(d).append("d ")
            if (d > 0 || h > 0) append("%02d:".format(h))
            append("%02d:%02d".format(m, s))
        }
    }

    // ------------------------------------------------------------ Channel ident
    /** Kliyan an chanje chanèl: montre ident la si panel la mande sa. */
    fun onChannelChanged() {
        val sn = gfx?.snipe
        if (sn != null && sn.onChannelChange && !suppressed && !identShowing && !bumperShowing && !snipeShowing) ui.postDelayed({ if (!snipeShowing) showSnipe() }, 1500)
        val i = gfx?.ident ?: return
        if (i.onChannelChange && !suppressed && !identShowing && !bumperShowing) showIdent()
    }

    private fun showIdent() {
        val i: GfxIdent = gfx?.ident ?: return
        lastIdentAt = SystemClock.elapsedRealtime()
        identShowing = true
        full.removeAllViews()
        full.setBackgroundColor(0x66080C1A)
        full.addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(80f), dp(40f), dp(80f), dp(40f))
            i.imageUrl?.let { url ->
                addView(ImageView(context).apply {
                    adjustViewBounds = true
                    maxWidth = dp(420f); maxHeight = dp(220f)
                    scaleType = ImageView.ScaleType.FIT_CENTER
                    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
                    load(url)
                }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            }
            if (i.text.isNotBlank()) addView(label(i.text, 54f, Color.WHITE, bold = true).apply {
                letterSpacing = 0.04f
                maxWidth = dp(800f)
                setShadowLayer(dp(9f).toFloat(), 0f, dp(4f).toFloat(), 0x99000000.toInt())
            })
            if (i.tagline.isNotBlank()) addView(label(i.tagline, 22f, 0xE6FFFFFF.toInt(), bold = false).apply {
                maxWidth = dp(800f)
                setShadowLayer(dp(4f).toFloat(), 0f, dp(2f).toFloat(), 0x99000000.toInt())
                (layoutParams as LinearLayout.LayoutParams).topMargin = dp(14f)
            })
        }, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        full.animate().cancel()
        full.alpha = 0f
        full.scaleX = 0.92f; full.scaleY = 0.92f
        full.visibility = VISIBLE
        full.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(600).start()
        ui.removeCallbacks(endIdent)
        ui.postDelayed(endIdent, i.durationSec * 1000L - 700L)
    }

    private val endIdent = Runnable {
        if (identShowing) full.animate().alpha(0f).setDuration(700).withEndAction { if (identShowing) hideFull() }.start()
    }

    // ------------------------------------------------------------ Bumper (anvan / apre piblisite)
    /** Montre bumper a plen ekran. Retounen false si pa gen bumper pou bò sa a. */
    fun showBumper(out: Boolean): Boolean {
        val b: GfxBumper = gfx?.bumper ?: return false
        if (!b.has(out)) return false
        ui.removeCallbacks(endIdent)
        identShowing = false
        bumperShowing = true
        full.animate().cancel()
        full.removeAllViews()
        full.scaleX = 1f; full.scaleY = 1f
        val bc = parse(b.bgColor, 0xFF0B1630.toInt())
        full.setBackgroundColor(if (Color.alpha(bc) == 0) Color.TRANSPARENT else bc or 0xFF000000.toInt()) // transparan: videyo a parèt dèyè
        val url = if (out) b.outUrl else b.inUrl
        if (url != null) {
            full.addView(ImageView(context).apply {
                scaleType = ImageView.ScaleType.FIT_CENTER
                importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
                load(url)
            }, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        } else {
            full.addView(label(if (out) b.outText else b.inText, 48f, parse(b.textColor, Color.WHITE), bold = true).apply {
                maxLines = 3
                maxWidth = dp(800f)
                gravity = Gravity.CENTER
            }, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER))
        }
        full.alpha = 0f
        full.visibility = VISIBLE
        visibility = VISIBLE
        full.animate().alpha(1f).setDuration(350).start()
        return true
    }

    fun hideBumper() {
        if (!bumperShowing) return
        hideFull()
        if (gfx == null) visibility = GONE
    }

    private fun hideFull() {
        full.animate().cancel()
        full.visibility = GONE
        full.removeAllViews()
        full.alpha = 1f; full.scaleX = 1f; full.scaleY = 1f
        identShowing = false
        bumperShowing = false
    }

    // ------------------------------------------------------------ Zouti
    /** TextView ki montre tout imoji yo (AppCompat itilize EmojiCompat otomatikman). */
    private fun label(s: String, sizeSp: Float, color: Int, bold: Boolean) = AppCompatTextView(context).apply {
        text = s
        setTextColor(color)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
        typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
        includeFontPadding = false
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }

    private fun parse(s: String, d: Int): Int = runCatching { Color.parseColor(s.trim()) }.getOrDefault(d)

    companion object {
        private val POSITIONS = setOf("top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right")
        private val WM_CORNERS = arrayOf("top-left", "bottom-right", "top-right", "bottom-left")
    }
}
