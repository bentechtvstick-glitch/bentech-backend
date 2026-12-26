package com.galaxytvstick.app.data

import android.os.Build
import com.galaxytvstick.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Response
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

// ---------------------------------------------------------------------------
// Modèl done panel BenTech la voye bay app la (GET /api/devices/:mac/config)
// ---------------------------------------------------------------------------

/** Imoji k ap kouri sou ba ticker a. speed 1–10; flip = vire l (miwa). */
data class TickerRunner(val emoji: String, val speed: Int, val flip: Boolean)

/** Yon mesaj nan ticker a; color vid = koulè tèks jeneral la. */
data class TickerItem(val text: String, val color: String)

/** Ticker style chèn TV: etikèt agoch (BREAKING NEWS), separatè ant mesaj yo, lè adwat. */
data class Ticker(
    val text: String,
    val textColor: String,
    val bgColor: String,
    val speed: Int,
    val items: List<TickerItem> = emptyList(),
    val separator: String = "•",
    val label: String = "",
    val labelBg: String = "#E50914",
    val labelColor: String = "#FFFFFF",
    val showClock: Boolean = false,
    /** "12" = 8:45 PM, "24" = 20:45 */
    val clockFormat: String = "24",
    /** Kote lè a: right/left (nan ba a) oswa top-left/top-center/top-right (anlè ekran an). */
    val clockPos: String = "right",
    /** Gwosè tèks la an sp (12–40). */
    val textSize: Int = 20,
    /** Fon transparan: tèks la jwenn yon lonbraj pou l rete lizib sou videyo a. */
    val transparent: Boolean = false,
    /** Imoji yo bouje (drapo flote, machin kouri, balon vire…). */
    val animateEmoji: Boolean = true,
    /** Animasyon k ap kouri sou ba a (egz: 🏎️💨); null = pa gen. */
    val runner: TickerRunner? = null,
    /** GIF/imaj (opsyonèl): nan etikèt la, ant chak mesaj (separatè), ak kòm kourè. */
    val labelImg: String = "", val sepImg: String = "", val runnerImg: String = "",
    /** "left" = tèks la ale sou bò gòch (dwat → gòch, tankou chèn TV yo); "right" = gòch → dwat. */
    val direction: String = "left",
    /** true = mesaj yo repete san rete (ba a toujou plen); false = chak mesaj pase yon sèl fwa epi rekòmanse. */
    val repeat: Boolean = false,
    /** Mo kle (miniskil): chanèl/gwoup ki deja gen pwòp ticker yo → kache pa nou an. */
    val hideOn: List<String> = emptyList(),
    /** Mo kle (miniskil): chanèl/gwoup kote ticker pa nou an monte anlè ekran an. */
    val topOn: List<String> = emptyList(),
    /** Polis ak estil tèks la (menm lis ak logo bug la). */
    val font: String = "sans",
    val textStyle: String = "classic",
    val fxColor: String = "#1D4ED8",
    val italic: Boolean = false
) {
    /** 0 = nòmal (anba), 1 = kache, 2 = anlè, pou chanèl sa a. */
    fun modeFor(channelName: String, categoryName: String): Int {
        if (hideOn.isEmpty() && topOn.isEmpty()) return 0
        val hay = "$channelName\n$categoryName".lowercase()
        return when {
            hideOn.any { hay.contains(it) } -> 1
            topOn.any { hay.contains(it) } -> 2
            else -> 0
        }
    }
}
/** Mizajou app la panel la voye: nimewo bati a (versionCode), lyen APK a, obligatwa oswa non. */
/** Règ pakè chanèl panel la, pa NON gwoup / chanèl (lèt majiskil, san espas nan bout yo). */
data class PkgRules(
    val only: Boolean,
    val shownGroups: Set<String>, val hiddenGroups: Set<String>, val hiddenChannels: Set<String>,
    val extraGroups: Set<String>, val extraChannels: Set<String>,
    val removedGroups: Set<String> = emptySet(), val removedChannels: Set<String> = emptySet()
)

data class AppUpdate(val build: Int, val version: String, val url: String, val force: Boolean, val pushAt: String, val notes: String = "")
data class Chyron(val title: String, val subtitle: String, val logoUrl: String?)

/** Yon chyron / lower third jan panel la voye l (paj "Chyron / Lower Third"). Gwosè yo an sp. */
data class ChyronItem(
    val id: String,
    val headline: String,
    val name: String,
    val title: String,
    val logoUrl: String?,
    /** bottom-left, bottom-center, bottom-right, top-left, top-center, top-right */
    val position: String = "bottom-left",
    /** slide, fade, wipe, none */
    val animation: String = "slide",
    /** Segonn sou ekran an; 0 = toutan. */
    val duration: Int = 10,
    /** Opasite fon an (%). */
    val opacity: Int = 92,
    val bgColor: String = "#0B1630",
    val textColor: String = "#FFFFFF",
    val accentColor: String = "#E50914",
    val headlineSize: Int = 14,
    val nameSize: Int = 26,
    val titleSize: Int = 16,
    /** Gwo imoji anime bò kote chyron an (egz: 🇭🇹 k ap flote). */
    val sticker: String = "",
    /** Imoji nan tèks yo bouje. */
    val animateEmoji: Boolean = true,
    /** Machin k ap kouri sou chyron an (egz: 🏎️💨); vid = okenn. */
    val runner: String = "",
    val runnerSpeed: Int = 6,
    /** "right" = gòch → dwat, "left" = dwat → gòch. */
    val runnerDir: String = "right",
    val runnerFlip: Boolean = false,
    /** Polis tout tèks yo; estil la (glow, kontou…) sou non an sèlman. */
    val font: String = "sans",
    val textStyle: String = "plain",
    val fxColor: String = "#1D4ED8",
    val italic: Boolean = false
)

/** Banner imaj (imageUrl) oswa tèks (text). */
/** Estil yon tèks: menm lis estil/polis ak panel la (TextFx). */
data class TextSpec(val style: String, val font: String, val color: String, val color2: String, val italic: Boolean) {
    companion object {
        fun parse(o: org.json.JSONObject?, defStyle: String): TextSpec? = o?.let {
            TextSpec(it.optString("style", defStyle), it.optString("font", "sans"), it.optString("color", "#FFFFFF"), it.optString("color2", "#1D4ED8"), it.optBoolean("italic", false))
        }
    }
}

data class Banner(val id: String, val imageUrl: String, val text: String, val position: String)
data class Popup(val id: String, val title: String, val message: String, val imageUrl: String?, val showOnce: Boolean)
data class Ad(
    val id: String,
    val type: String,          // "image" oswa "video"
    val url: String,
    val placement: String,     // "preroll", "corner", "fullscreen", "break"
    val durationSec: Int,
    val skipAfterSec: Int,
    val name: String = ""
)

/**
 * Koupi piblisite (tankou chèn TV): spot yo pase plen ekran pandan kliyan an ap gade live,
 * epi TV a tounen sou chanèl la.
 */
data class AdBreak(
    /** true = TV a lanse koupi yo poukont li (chak [everyMin] minit ak nan [times]). */
    val auto: Boolean,
    val everyMin: Int,
    /** Lè fiks "HH:mm" (lè TV a). */
    val times: List<String>,
    val spotsPerBreak: Int,
    /** 0 = kliyan an pa ka sote piblisite a. */
    val skipAfterSec: Int,
    val spots: List<Ad>
)
data class Broadcast(val id: String, val message: String, val level: String)

/** Kòmand sèvis kliyan an voye soti nan panel la (chanje chanèl, mesaj, rechaje…). */
data class RemoteCommand(
    val id: String, val type: String, val text: String, val channelId: Int,
    /** Pou "adbreak": spot pou jwe yo. */
    val ads: List<Ad> = emptyList(),
    val skipAfterSec: Int = 0,
    /** Pou "message": imaj oswa GIF panel la voye ak mesaj la (opsyonèl). */
    val imageUrl: String? = null
)

/** Erè kòd aktivasyon: [code] = not_found, revoked, used, no_playlist, too_many. */

/** Playlist admin nan ajoute pou aparèy la nan panel la. */
data class PanelPlaylist(
    val id: String,
    val name: String,
    val server: String,   // vid = itilize DEFAULT_SERVER app la
    val username: String,
    val password: String,
    val type: String = "xtream",
    val epgUrl: String = ""
) {
    /** Kont app la pou playlist sa a (null si li manke adrès sèvè a). */
    fun toAccount(defaultServer: String): Account? {
        val label = name.ifBlank { username.ifBlank { "Playlist" } }
        val epg = epgUrl.trim().takeIf { it.startsWith("http") }
        return when (type) {
            "m3u" -> server.trim().takeIf { it.startsWith("http") }?.let { Account(it, "", "", label, id, "m3u", epg) }
            "stalker" -> server.trim().takeIf { it.startsWith("http") }?.let { Account(it.trimEnd('/'), username.trim().uppercase(), "", label, id, "stalker", epg) }
            else -> server.ifBlank { defaultServer }.takeIf { it.isNotBlank() }?.let { Account(XtreamApi.normalizeServer(it), username.trim(), password.trim(), label, id, "xtream", epg) }
        }
    }
}

/**
 * Evènman an dirèk. Li ka lye ak yon chanèl Xtream (channelId oswa channelName),
 * oswa gen pwòp lyen stream pa l (streamUrl).
 */
data class LiveEvent(
    val id: String,
    val title: String,
    val channelId: Int,
    val channelName: String,
    val streamUrl: String,
    val startsAt: Long,
    val endsAt: Long,
    val imageUrl: String?,
    val featured: Boolean
)

// ---------------------------------------------------------------- Grafik TV
/** Ti logo chèn nan nan yon kwen (imaj oswa tèks). [size] = wotè an dp, [opacity] an %. */
data class GfxBug(
    val imageUrl: String?, val text: String, val position: String, val size: Int, val opacity: Int,
    /** Estil tèks la: classic, outline, glow, box, gradient · polis: sans, condensed, black, serif, mono, script */
    val style: String = "classic", val font: String = "sans", val color: String = "#FFFFFF", val color2: String = "#1D4ED8",
    val italic: Boolean = false, val caps: Boolean = true,
)
/** Tèks pal sou imaj la (egz: MAC kliyan an). [move] = chanje kwen chak 30 s. */
data class GfxWatermark(val text: String, val position: String, val size: Int, val opacity: Int, val move: Boolean,
    val style: String = "plain", val font: String = "sans", val color: String = "#FFFFFF", val color2: String = "#000000", val italic: Boolean = false)
data class GfxScoreboard(
    val league: String, val home: String, val away: String, val homeScore: String, val awayScore: String,
    val clock: String, val homeColor: String, val awayColor: String, val position: String
)
/** [temp] deja fòmate pa sèvè a (egz: "31°C"); [icon] se yon imoji. */
data class GfxWeather(val city: String, val temp: String, val icon: String, val position: String,
    /** Plizyè vil youn apre lòt (tankou CNN): vil, tanperati, ikòn. Vid = yon sèl vil. */
    val list: List<Triple<String, String, String>> = emptyList(), val everySec: Int = 8,
    /** > 0: list[0] se vil prensipal la; chak lòt vil parèt [flashSec] segonn epi ekran an tounen sou vil prensipal la. */
    val flashSec: Int = 0)
/** [targetAt] an segonn epoch. Apre lè a: [doneText] (si genyen). */
data class GfxCountdown(val title: String, val targetAt: Long, val doneText: String, val position: String,
    val style: String = "classic", val font: String = "sans", val color: String = "#FFFFFF", val color2: String = "#1D4ED8", val italic: Boolean = false, val box: Boolean = true)
/** Logo/non chèn nan nan mitan ekran an pou [durationSec] segonn, chak [everyMin] minit (0 = pa otomatik). */
data class GfxIdent(val imageUrl: String?, val text: String, val tagline: String, val everyMin: Int, val durationSec: Int, val onChannelChange: Boolean)
/** Ekran anvan ("in") ak apre ("out") koupi piblisite a. */
data class GfxBumper(
    val inUrl: String?, val inText: String, val outUrl: String?, val outText: String,
    val durationSec: Int, val bgColor: String, val textColor: String
) {
    fun has(out: Boolean) = if (out) outUrl != null || outText.isNotBlank() else inUrl != null || inText.isNotBlank()
}
/** Snipe: imaj/GIF anime anba ekran an, [durationSec] segonn, chak [everyMin] minit (0 = pa otomatik). */
data class GfxSnipe(val images: List<String>, val position: String, val size: Int, val everyMin: Int, val durationSec: Int, val anim: String, val onChannelChange: Boolean,
    /** Tèks (opsyonèl) bò kote imaj la, oswa poukont li. */
    val text: String = "", val textColor: String = "#FFFFFF", val bgColor: String = "#CC0B1630")
/** Rezo sosyal / WhatsApp: youn apre lòt nan kwen ekran an. */
data class SocialItem(val net: String, val handle: String, val icon: String = "")
data class GfxSocial(val items: List<SocialItem>, val title: String, val position: String, val everyMin: Int, val durationSec: Int, val perSec: Int,
    val size: Int, val offset: Int, val bgColor: String, val textColor: String, val font: String)
/** Bandeau chèn (tankou Kajou TV): onglè non emisyon an, tèks fiks, gwo bann koulè, logo ak lè a. */
data class GfxLowerBar(val tab: String, val info: String, val logoUrl: String, val barColor: String, val tabBg: String, val tabColor: String,
    val infoBg: String, val infoColor: String, val showClock: Boolean, val clock12: Boolean, val clockColor: String, val font: String,
    val size: Int, val offset: Int, val everyMin: Int, val durationSec: Int)
/** Bann meteyo (tankou BFM «Météo aujourd'hui»): plizyè vil ansanm, ti ak gwo tanperati jodi a. */
data class WxItem(val city: String, val icon: String, val now: Int?, val min: Int?, val max: Int?)
data class GfxWeatherBar(val title: String, val items: List<WxItem>, val unit: String, val perPage: Int, val pageSec: Int,
    val everyMin: Int, val durationSec: Int, val position: String, val bgColor: String, val accentColor: String, val textColor: String, val showNow: Boolean,
    val subtitle: String = "JODI A", val offset: Int = 0, val condensed: Boolean = true, val subColor: String = "#0B1630",
    val titleFont: String = "condensed", val titleSize: Int = 30, val subSize: Int = 14, val titleItalic: Boolean = true, val titleY: Int = 0, val subY: Int = 0)
data class Graphics(
    val bug: GfxBug? = null, val watermark: GfxWatermark? = null, val scoreboard: GfxScoreboard? = null,
    val weather: GfxWeather? = null, val countdown: GfxCountdown? = null, val ident: GfxIdent? = null, val bumper: GfxBumper? = null,
    val snipe: GfxSnipe? = null,
    val weatherBar: GfxWeatherBar? = null,
    val lowerBar: GfxLowerBar? = null,
    val social: GfxSocial? = null
)

/** Avètisman ekspirasyon: tèks la, konbyen jou ki rete, chak konbyen minit pou repete l, konbyen segonn li rete. */
data class ExpiryNotice(val text: String, val daysLeft: Int, val repeatMin: Int, val showSec: Int)

data class PanelConfig(
    /** false = sèvè a pa konnen aparèy sa a (egz: li pèdi done li yo). */
    val known: Boolean,
    /** Admin nan efase TV sa a nan panel la (pa yon sèvè ki pèdi done li). */
    val deleted: Boolean = false,
    val status: String,                 // active, pending, blocked, expired, maintenance
    val statusMessage: String,
    val deviceName: String,
    val maxChannels: Int,               // 0 = pa gen limit
    val hiddenChannels: Set<Int>,
    val hiddenCategories: Set<String>,
    /** Non admin nan chanje nan panel la: ID kategori → non, ID chanèl → non. */
    val categoryNames: Map<String, String> = emptyMap(),
    val channelNames: Map<Int, String> = emptyMap(),
    /** Nimewo chanèl panel la: "provider" oswa "list" (1, 2, 3…), ak nimewo fiks pa NON chanèl (majiskil). */
    val chNumMode: String = "provider",
    val chNumFixed: Map<String, Int> = emptyMap(),
    val pkgRules: PkgRules? = null,
    /** Panel la mande kache tout kontni granmoun (kliyan an pa ka retire sa nan Settings). */
    val forceHideAdult: Boolean = false,
    /** Tèks mèt la chwazi pou chanèl ki pa gen enfòmasyon nan gid la (vid = tèks app la). */
    val epgNoInfo: String = "",
    /** Menm tèks la pa lang (ht, en, fr, es): app la chwazi selon lang kategori chanèl la. */
    val epgNoInfoL: Map<String, String> = emptyMap(),
    /** Gwoup admin nan kreye pa mo kle (egz: "Miami" → miami, wsvn…). */
    val customGroups: List<Pair<String, List<String>>> = emptyList(),
    /** Kategori panel la kache pa non (an majiskil): chanèl, fim, seri. */
    val blockedLive: Set<String> = emptySet(),
    val blockedMovies: Set<String> = emptySet(),
    val blockedSeries: Set<String> = emptySet(),
    /** Editè «Fim & Seri» panel la: fim/seri kache pa id, non chanje pa id, non kategori chanje (kle: non orijinal an majiskil). */
    val hiddenMovies: Set<Int> = emptySet(),
    val hiddenSeries: Set<Int> = emptySet(),
    val movieNames: Map<Int, String> = emptyMap(),
    val seriesNames: Map<Int, String> = emptyMap(),
    val movieCatNames: Map<String, String> = emptyMap(),
    val seriesCatNames: Map<String, String> = emptyMap(),
    /** Kont kliyan an nan panel la (vid si aparèy la pa lye ak yon kliyan). */
    val accountName: String = "",
    val accountPlan: String = "",
    val accountExpiry: String = "",
    /** Mesaj "plan an prèske fini" (null = pa montre anyen). */
    val expiryNotice: ExpiryNotice? = null,
    val ticker: Ticker?,
    /** Lè a sou ekran an lè ticker a pa parèt (menm estil ak lè ticker a). */
    val clock: Ticker? = null,
    val chyron: Chyron?,
    /** Tout chyron aktif yo (vèsyon pwofesyonèl la). */
    val chyrons: List<ChyronItem> = emptyList(),
    val banners: List<Banner>,
    val popups: List<Popup>,
    /** Estil tèks banner yo ak tit pop-up yo (null = estil pa defo app la). */
    val bannerStyle: TextSpec? = null,
    val popupStyle: TextSpec? = null,
    val ads: List<Ad>,
    /** Koupi piblisite otomatik (null = pa gen spot). */
    val adBreak: AdBreak? = null,
    /** Etikèt "PIBLISITE · 1/2 · 0:15" pandan piblisite yo (panel la: Show AD label; OFF pa defo). */
    val adShowLabel: Boolean = false,
    /** Grafik TV: logo bug, watermark, scoreboard, meteyo, countdown, ident, bumper. */
    val graphics: Graphics? = null,
    val broadcast: Broadcast?,
    val liveEvents: List<LiveEvent>,
    val refreshSec: Int,
    val playlists: List<PanelPlaylist> = emptyList(),
    val forceRefreshAt: String = "",
    /** Mizajou admin nan voye depi panel la; null = pa gen. */
    val update: AppUpdate? = null
) {
    /**
     * Sèlman desizyon admin nan bloke TV a (bloke, ekspire, mentenans).
     * "pending" pa janm bloke yon kliyan k ap gade TV deja.
     */
    val isBlocking get() = known && status in setOf("blocked", "expired", "maintenance")

    /** Aplike règ panel la: kache chanèl/kategori epi limite kantite chanèl. */
    fun filterChannels(all: List<Channel>): List<Channel> {
        val visible = all.filter { it.streamId !in hiddenChannels && it.categoryId !in hiddenCategories }
        val limited = if (maxChannels > 0) visible.take(maxChannels) else visible
        return if (channelNames.isEmpty()) limited else limited.map { c -> channelNames[c.streamId]?.let { c.copy(name = it) } ?: c }
    }

    fun filterCategories(all: List<Category>): List<Category> =
        all.filter { it.id !in hiddenCategories }.map { c -> categoryNames[c.id]?.let { Category(c.id, it) } ?: c }

    companion object {
        /** Konfig pa defo si panel la pa reponn (app la kontinye mache nòmal). */
        val OFFLINE = PanelConfig(
            known = false, status = "pending", statusMessage = "", deviceName = "", maxChannels = 0,
            hiddenChannels = emptySet(), hiddenCategories = emptySet(), ticker = null, chyron = null,
            banners = emptyList(), popups = emptyList(), ads = emptyList(), broadcast = null,
            liveEvents = emptyList(), refreshSec = 60
        )

        fun parse(o: JSONObject): PanelConfig = PanelConfig(
            known = o.optBoolean("known", true),
            deleted = o.optBoolean("deleted", false),
            status = o.optString("status", "pending"),
            statusMessage = o.optString("statusMessage"),
            deviceName = o.optString("deviceName"),
            maxChannels = o.optInt("maxChannels", 0),
            hiddenChannels = o.optJSONArray("hiddenChannels").ints().toSet(),
            hiddenCategories = o.optJSONArray("hiddenCategories").strings().toSet(),
            categoryNames = o.optJSONObject("categoryNames").stringMap(),
            accountName = o.optJSONObject("account")?.optString("name").orEmpty(),
            accountPlan = o.optJSONObject("account")?.optString("plan").orEmpty(),
            accountExpiry = o.optJSONObject("account")?.optString("expiry").orEmpty(),
            expiryNotice = o.optJSONObject("expiryNotice")?.let {
                ExpiryNotice(it.optString("text"), it.optInt("daysLeft"), it.optInt("repeatMin", 120).coerceIn(15, 1440), it.optInt("showSec", 12).coerceIn(4, 60))
            }?.takeIf { it.text.isNotBlank() },
            channelNames = o.optJSONObject("channelNames").stringMap().mapNotNull { (k, v) -> k.toIntOrNull()?.let { it to v } }.toMap(),
            chNumMode = o.optJSONObject("channelNumbering")?.optString("mode", "provider") ?: "provider",
            chNumFixed = o.optJSONObject("channelNumbering")?.optJSONObject("fixed")?.let { f ->
                f.keys().asSequence().mapNotNull { k -> f.optInt(k, 0).takeIf { it in 1..99999 }?.let { k.trim().uppercase() to it } }.toMap()
            } ?: emptyMap(),
            ticker = o.optJSONObject("ticker")?.takeIf { it.optBoolean("enabled", true) }?.let { parseTicker(it) }?.takeIf { it.text.isNotBlank() },
            // Lè a poukont li (ticker a etenn oswa pa gen mesaj): menm estil ak lè ticker a
            clock = o.optJSONObject("clock")?.let { parseTicker(it) },
            chyron = o.optJSONObject("chyron")?.takeIf { it.optBoolean("enabled", true) }?.let {
                Chyron(it.optString("title"), it.optString("subtitle"), it.optStringOrNull("logoUrl"))
            }?.takeIf { it.title.isNotBlank() },
            chyrons = o.optJSONArray("chyrons").objects().map {
                ChyronItem(
                    id = it.optString("id"),
                    headline = it.optString("headline"),
                    name = it.optString("name"),
                    title = it.optString("title"),
                    logoUrl = it.optStringOrNull("logoUrl"),
                    position = it.optString("position", "bottom-left"),
                    animation = it.optString("animation", "slide"),
                    duration = it.optInt("duration", 10).coerceIn(0, 3600),
                    opacity = it.optInt("opacity", 92).coerceIn(10, 100),
                    bgColor = it.optString("bgColor", "#0B1630"),
                    textColor = it.optString("textColor", "#FFFFFF"),
                    accentColor = it.optString("accentColor", "#E50914"),
                    headlineSize = it.optInt("headlineSize", 14).coerceIn(8, 40),
                    nameSize = it.optInt("nameSize", 26).coerceIn(10, 60),
                    titleSize = it.optInt("titleSize", 16).coerceIn(8, 40),
                    sticker = it.optString("sticker").trim(),
                    animateEmoji = it.optBoolean("animateEmoji", true),
                    runner = it.optString("runner").trim(),
                    runnerSpeed = it.optInt("runnerSpeed", 6).coerceIn(1, 10),
                    runnerDir = if (it.optString("runnerDir") == "left") "left" else "right",
                    runnerFlip = it.optBoolean("runnerFlip", false),
                    font = it.optString("font", "sans"),
                    textStyle = it.optString("textStyle", "plain"),
                    fxColor = it.optString("fxColor", "#1D4ED8"),
                    italic = it.optBoolean("italic", false)
                )
            }.filter { it.headline.isNotBlank() || it.name.isNotBlank() || it.title.isNotBlank() }
                // Ansyen backend: sèlman "chyron" (tit + sou-tit)
                .ifEmpty {
                    o.optJSONObject("chyron")?.takeIf { it.optString("title").isNotBlank() }?.let {
                        listOf(ChyronItem("legacy", "", it.optString("title"), it.optString("subtitle"), it.optStringOrNull("logoUrl"),
                            duration = 0, accentColor = "#7C4DFF"))
                    } ?: emptyList()
                },
            banners = o.optJSONArray("banners").objects().map {
                Banner(
                    it.optString("id"), it.optString("imageUrl"), it.optString("text"),
                    it.optString("position", "top")
                )
            }.filter { it.imageUrl.isNotBlank() || it.text.isNotBlank() },
            popups = o.optJSONArray("popups").objects().map {
                Popup(
                    it.optString("id"), it.optString("title"), it.optString("message"),
                    it.optStringOrNull("imageUrl"), it.optBoolean("showOnce", true)
                )
            }.filter { it.title.isNotBlank() || it.message.isNotBlank() },
            bannerStyle = TextSpec.parse(o.optJSONObject("bannerStyle"), "classic"),
            popupStyle = TextSpec.parse(o.optJSONObject("popupStyle"), "plain"),
            ads = o.optJSONArray("ads").objects().map {
                Ad(
                    it.optString("id"), it.optString("type", "image"), it.optString("url"),
                    it.optString("placement", "corner"), it.optInt("durationSec", 10),
                    it.optInt("skipAfterSec", 5), it.optString("name")
                )
            }.filter { it.url.isNotBlank() },
            adShowLabel = o.optBoolean("adShowLabel", false),
            adBreak = o.optJSONObject("adBreak")?.let { ab ->
                AdBreak(
                    auto = ab.optBoolean("auto", false),
                    everyMin = ab.optInt("everyMin", 15).coerceIn(0, 240), // 0 = pa gen entèval (sèlman lè fiks)
                    times = ab.optJSONArray("times").strings(),
                    spotsPerBreak = ab.optInt("spotsPerBreak", 2).coerceIn(1, 10),
                    skipAfterSec = ab.optInt("skipAfterSec", 0).coerceIn(0, 120),
                    spots = ab.optJSONArray("spots").objects().map { parseAd(it, "break") }.filter { it.url.isNotBlank() }
                )
            }?.takeIf { it.spots.isNotEmpty() },
            graphics = o.optJSONObject("graphics")?.let { g ->
                Graphics(
                    bug = g.optJSONObject("bug")?.let {
                        GfxBug(it.optStringOrNull("imageUrl"), it.optString("text"), it.optString("position", "top-right"),
                            it.optInt("size", 44).coerceIn(16, 160), it.optInt("opacity", 85).coerceIn(10, 100),
                            it.optString("style", "classic"), it.optString("font", "sans"), it.optString("color", "#FFFFFF"),
                            it.optString("color2", "#1D4ED8"), it.optBoolean("italic", false), it.optBoolean("caps", true))
                    }?.takeIf { it.imageUrl != null || it.text.isNotBlank() },
                    watermark = g.optJSONObject("watermark")?.let {
                        GfxWatermark(it.optString("text"), it.optString("position", "bottom-right"),
                            it.optInt("size", 16).coerceIn(8, 60), it.optInt("opacity", 25).coerceIn(3, 100), it.optBoolean("move", false),
                            it.optString("style", "plain"), it.optString("font", "sans"), it.optString("color", "#FFFFFF"), it.optString("color2", "#000000"), it.optBoolean("italic", false))
                    }?.takeIf { it.text.isNotBlank() },
                    scoreboard = g.optJSONObject("scoreboard")?.let {
                        GfxScoreboard(it.optString("league"), it.optString("home"), it.optString("away"),
                            it.optString("homeScore", "0"), it.optString("awayScore", "0"), it.optString("clock"),
                            it.optString("homeColor", "#1D4ED8"), it.optString("awayColor", "#DC2626"), it.optString("position", "top-left"))
                    },
                    weather = g.optJSONObject("weather")?.let {
                        val arr = it.optJSONArray("list")
                        val list = if (arr == null) emptyList() else (0 until arr.length()).mapNotNull { i -> arr.optJSONObject(i)?.let { o -> Triple(o.optString("city"), o.optString("temp"), o.optString("icon")) } }.filter { t -> t.second.isNotBlank() }
                        // Ak yon lis: pa konte vil "kounye a" sèvè a chwazi a, pou ekran an pa rekòmanse chak minit
                        if (list.size > 1) GfxWeather(list[0].first, list[0].second, list[0].third, it.optString("position", "top-right"), list, it.optInt("everySec", 8).coerceIn(4, 60), it.optInt("flashSec", 0).coerceIn(0, 10))
                        else GfxWeather(it.optString("city"), it.optString("temp"), it.optString("icon"), it.optString("position", "top-right"))
                    }?.takeIf { it.temp.isNotBlank() },
                    countdown = g.optJSONObject("countdown")?.let {
                        GfxCountdown(it.optString("title"), it.optLong("targetAt"), it.optString("doneText"), it.optString("position", "top-center"),
                            it.optString("style", "classic"), it.optString("font", "sans"), it.optString("color", "#FFFFFF"), it.optString("color2", "#1D4ED8"),
                            it.optBoolean("italic", false), it.optBoolean("box", true))
                    }?.takeIf { it.targetAt > 0 },
                    ident = g.optJSONObject("ident")?.let {
                        GfxIdent(it.optStringOrNull("imageUrl"), it.optString("text"), it.optString("tagline"),
                            it.optInt("everyMin", 30).coerceIn(0, 240), it.optInt("durationSec", 5).coerceIn(2, 15), it.optBoolean("onChannelChange", false))
                    }?.takeIf { it.imageUrl != null || it.text.isNotBlank() },
                    social = g.optJSONObject("social")?.let { so ->
                        val items = so.optJSONArray("items").objects().map { x -> SocialItem(x.optString("net"), x.optString("handle"), x.optString("icon").takeIf { u -> u.startsWith("http") } ?: "") }.filter { it.handle.isNotBlank() }
                        if (items.isEmpty()) null else GfxSocial(items, so.optString("title"), so.optString("position", "bottom-left"),
                            so.optInt("everyMin", 5).coerceIn(0, 240), so.optInt("durationSec", 20).coerceIn(5, 300), so.optInt("perSec", 5).coerceIn(2, 30),
                            so.optInt("size", 100).coerceIn(60, 160), so.optInt("offset", 0).coerceIn(-200, 600), so.optString("bgColor", "#0B1630"),
                            so.optString("textColor", "#FFFFFF"), so.optString("font", "condensed"))
                    },
                    lowerBar = g.optJSONObject("lowerBar")?.let { b ->
                        val tab = b.optString("tab").trim(); val info = b.optString("info").trim(); val logo = b.optString("logoUrl").takeIf { u -> u.startsWith("http") } ?: ""
                        if (tab.isEmpty() && info.isEmpty() && logo.isEmpty()) null else GfxLowerBar(tab, info, logo,
                            b.optString("barColor", "#F0511E"), b.optString("tabBg", "#E11D2E"), b.optString("tabColor", "#FFFFFF"),
                            b.optString("infoBg", "#FFFFFF"), b.optString("infoColor", "#111111"), b.optBoolean("showClock", true),
                            b.optBoolean("clock12", true), b.optString("clockColor", "#FFFFFF"), b.optString("font", "condensed"),
                            b.optInt("size", 100).coerceIn(60, 160), b.optInt("offset", 0).coerceIn(-200, 600),
                            b.optInt("everyMin", 0).coerceIn(0, 240), b.optInt("durationSec", 30).coerceIn(5, 600))
                    },
                    weatherBar = g.optJSONObject("weatherBar")?.let { w ->
                        fun JSONObject.intOrNull(k: String) = if (has(k) && !isNull(k)) optInt(k) else null
                        val items = w.optJSONArray("items").objects().map { x ->
                            WxItem(x.optString("city"), x.optString("icon"), x.intOrNull("now"), x.intOrNull("min"), x.intOrNull("max"))
                        }.filter { it.city.isNotBlank() }
                        if (items.isEmpty()) null else GfxWeatherBar(w.optString("title", "METEYO JODI A"), items, w.optString("unit", "F"),
                            w.optInt("perPage", 3).coerceIn(2, 5), w.optInt("pageSec", 6).coerceIn(3, 30), w.optInt("everyMin", 10).coerceIn(0, 240),
                            w.optInt("durationSec", 20).coerceIn(5, 120), w.optString("position", "bottom"), w.optString("bgColor", "#1D4ED8"),
                            w.optString("accentColor", "#F59E0B"), w.optString("textColor", "#FFFFFF"), w.optBoolean("showNow", true),
                            w.optString("subtitle", "JODI A"), w.optInt("offset", 0).coerceIn(-200, 600),
                            w.optString("font", "condensed") != "normal", w.optString("subColor", "#0B1630"),
                            w.optString("titleFont", "condensed"), w.optInt("titleSize", 30).coerceIn(14, 64), w.optInt("subSize", 14).coerceIn(9, 36),
                            w.optBoolean("titleItalic", true), w.optInt("titleY", 0).coerceIn(-60, 60), w.optInt("subY", 0).coerceIn(-60, 60))
                    },
                    snipe = g.optJSONObject("snipe")?.let {
                        val imgs = (it.optJSONArray("images")?.let { a -> (0 until a.length()).mapNotNull { i -> a.optString(i).takeIf { u -> u.startsWith("http") } } }
                            ?: listOfNotNull(it.optStringOrNull("imageUrl"))).take(10)
                        val text = it.optString("text").trim()
                        if (imgs.isEmpty() && text.isBlank()) return@let null
                        GfxSnipe(imgs, it.optString("position", "bottom-right"), it.optInt("size", 120).coerceIn(40, 300),
                            it.optInt("everyMin", 10).coerceIn(0, 240), it.optInt("durationSec", 8).coerceIn(3, 30),
                            it.optString("anim", "slide"), it.optBoolean("onChannelChange", false),
                            text, it.optString("textColor", "#FFFFFF"), it.optString("bgColor", "#CC0B1630"))
                    },
                    bumper = g.optJSONObject("bumper")?.let {
                        GfxBumper(it.optStringOrNull("inUrl"), it.optString("inText"), it.optStringOrNull("outUrl"), it.optString("outText"),
                            it.optInt("durationSec", 4).coerceIn(2, 15), it.optString("bgColor", "#0B1630"), it.optString("textColor", "#FFFFFF"))
                    }?.takeIf { it.has(false) || it.has(true) }
                )
            },
            broadcast = o.optJSONObject("broadcast")?.let {
                Broadcast(it.optString("id"), it.optString("message"), it.optString("level", "info"))
            }?.takeIf { it.message.isNotBlank() },
            liveEvents = o.optJSONArray("liveEvents").objects().map {
                LiveEvent(
                    id = it.optString("id"),
                    title = it.optString("title"),
                    channelId = it.optInt("channelId", 0),
                    channelName = it.optString("channelName"),
                    streamUrl = it.optString("streamUrl"),
                    startsAt = it.optLong("startsAt"),
                    endsAt = it.optLong("endsAt"),
                    imageUrl = it.optStringOrNull("imageUrl"),
                    featured = it.optBoolean("featured", false)
                )
            },
            forceHideAdult = o.optBoolean("forceHideAdult", false),
            epgNoInfo = o.optString("epgNoInfo", "").trim().take(80),
            epgNoInfoL = o.optJSONObject("epgNoInfoL")?.let { j -> listOf("ht", "en", "fr", "es").associateWith { j.optString(it, "").trim().take(80) }.filterValues { it.isNotEmpty() } } ?: emptyMap(),
            customGroups = o.optJSONArray("customGroups")?.let { arr -> (0 until arr.length()).mapNotNull { i -> arr.optJSONObject(i)?.let { g ->
                val keys = g.optJSONArray("keywords")?.let { k -> (0 until k.length()).map { k.optString(it) }.filter { it.isNotBlank() } } ?: emptyList()
                if (g.optString("name").isBlank() || keys.isEmpty()) null else g.optString("name") to keys
            } } } ?: emptyList(),
            blockedLive = o.optJSONObject("blockedCats")?.optJSONArray("live").strings().map { it.trim().uppercase() }.toSet(),
            blockedMovies = o.optJSONObject("blockedCats")?.optJSONArray("movies").strings().map { it.trim().uppercase() }.toSet(),
            blockedSeries = o.optJSONObject("blockedCats")?.optJSONArray("series").strings().map { it.trim().uppercase() }.toSet(),
            hiddenMovies = o.optJSONObject("hiddenVod")?.optJSONArray("movies").strings().mapNotNull { it.toIntOrNull() }.toHashSet(),
            hiddenSeries = o.optJSONObject("hiddenVod")?.optJSONArray("series").strings().mapNotNull { it.toIntOrNull() }.toHashSet(),
            movieNames = o.optJSONObject("vodNames")?.optJSONObject("movies").stringMap().mapNotNull { (k, v) -> k.toIntOrNull()?.let { it to v } }.toMap(),
            seriesNames = o.optJSONObject("vodNames")?.optJSONObject("series").stringMap().mapNotNull { (k, v) -> k.toIntOrNull()?.let { it to v } }.toMap(),
            movieCatNames = o.optJSONObject("vodCatNames")?.optJSONObject("movies").stringMap().mapKeys { it.key.trim().uppercase() },
            seriesCatNames = o.optJSONObject("vodCatNames")?.optJSONObject("series").stringMap().mapKeys { it.key.trim().uppercase() },
            pkgRules = o.optJSONObject("pkgRules")?.let { r ->
                fun set(k: String) = r.optJSONArray(k).strings().map { it.trim().uppercase() }.toHashSet()
                PkgRules(r.optString("mode") == "only", set("shownGroups"), set("hiddenGroups"), set("hiddenChannels"), set("extraGroups"), set("extraChannels"), set("removedGroups"), set("removedChannels"))
            },
            update = o.optJSONObject("update")?.let { u ->
                AppUpdate(u.optInt("build", 0), u.optString("version"), u.optString("url"), u.optBoolean("force", false), u.optString("pushAt"), u.optString("notes"))
            }?.takeIf { it.build > 0 && it.url.startsWith("http") },
            refreshSec = o.optInt("refreshSec", 60).coerceIn(5, 600), // 5 s lè yon mesaj ticker pral kòmanse/fini
            playlists = o.optJSONArray("playlists").objects().map {
                PanelPlaylist(
                    it.optString("id"), it.optString("name"), it.optString("server"),
                    it.optString("username"), it.optString("password"),
                    it.optString("type", "xtream").ifBlank { "xtream" }, it.optString("epgUrl")
                )
            }.filter { it.id.isNotBlank() && (it.username.isNotBlank() || it.type == "m3u") },
            forceRefreshAt = o.optString("forceRefreshAt")
        )
    }
}

// ---------------------------------------------------------------------------
// Kliyan HTTP pou backend panel la
// ---------------------------------------------------------------------------

/**
 * Adrès panel la. App la eseye pwòp domèn nou an an premye (panel.galaxytvstick.net), epi Render si domèn nan pa reponn.
 * Konsa nou ka deplase sèvè a (egz: Render → Hetzner) san TV yo pa pèdi panel la: se sèlman DNS domèn nan ki chanje.
 */
object PanelHost {
    val CANDIDATES = listOf("https://panel.galaxytvstick.net/api", BuildConfig.PANEL_URL.trimEnd('/')).distinct()
    @Volatile var base: String = ""
    @Volatile private var checking = false
    @Volatile private var checkedAt = 0L

    fun init(prefs: Prefs) {
        if (base.isEmpty()) base = prefs.panelBase.takeIf { it in CANDIDATES } ?: CANDIDATES.last()
        if (System.currentTimeMillis() - checkedAt > 10 * 60_000L) check(prefs)
    }

    /** Teste adrès yo youn apre lòt (/health) an aryè plan, epi kenbe premye a ki reponn. */
    fun check(prefs: Prefs) {
        if (checking) return
        checking = true
        com.galaxytvstick.app.GalaxyApp.scope.launch(Dispatchers.IO) {
            try {
                val quick = XtreamApi.http.newBuilder().callTimeout(4, java.util.concurrent.TimeUnit.SECONDS).build()
                for (c in CANDIDATES) {
                    val ok = runCatching {
                        quick.newCall(Request.Builder().url("$c/health").build()).execute().use { r -> r.isSuccessful && (r.body?.string() ?: "").contains("\"ok\":true") }
                    }.getOrDefault(false)
                    if (ok) { base = c; prefs.panelBase = c; break }
                }
                checkedAt = System.currentTimeMillis()
            } finally { checking = false }
        }
    }
}

class PanelApi(private val prefs: Prefs) {

    private val deviceId get() = prefs.deviceId

    init { PanelHost.init(prefs) }
    private val base get() = PanelHost.base
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    private suspend fun call(req: Request): String = withContext(Dispatchers.IO) {
        // Vèsyon app la nan chak demann: panel la toujou konnen vèsyon ki enstale sou TV a
        try {
            XtreamApi.http.newCall(req.newBuilder().header("X-App-Version", BuildConfig.VERSION_NAME).header("X-App-Brand", BuildConfig.BRAND).header("X-Update-State", com.galaxytvstick.app.ui.Updater.state).header("X-Android-Sdk", android.os.Build.VERSION.SDK_INT.toString()).build()).execute().use { r ->
                if (!r.isSuccessful) throw IOException("Panel HTTP ${r.code}")
                r.body?.string() ?: ""
            }
        } catch (e: IOException) {
            // Panel la pa reponn sou adrès sa a (rezo, DNS, sèvè deplase…): reverifye ki adrès ki mache
            if (e.message?.startsWith("Panel HTTP 4") != true) PanelHost.check(prefs)
            throw e
        }
    }

    /**
     * Anrejistre aparèy la nan panel la.
     * restore = playlist app la ap itilize kounye a; sèvè a remete l si l te pèdi done li yo.
     */
    suspend fun register(xtreamUser: String?, restore: Account? = null) {
        val body = JSONObject()
            .put("deviceId", deviceId)
            .put("mac", prefs.mac)
            .put("deviceKey", prefs.deviceKey)
            .put("model", "${Build.MANUFACTURER} ${Build.MODEL}")
            .put("androidVersion", Build.VERSION.RELEASE)
            .put("appVersion", BuildConfig.VERSION_NAME)
            .put("xtreamUser", xtreamUser ?: JSONObject.NULL)
        if (restore?.playlistId != null) {
            body.put(
                "restorePlaylist", JSONObject()
                    .put("id", restore.playlistId)
                    .put("name", restore.name ?: restore.username)
                    .put("server", restore.server)
                    .put("username", restore.username)
                    .put("password", restore.password)
            )
        }
        call(Request.Builder().url("$base/devices/register").post(body.toString().toRequestBody(jsonType)).build())
    }

    /** Chèche konfigirasyon aparèy la (playlist, règ chanèl, ticker, ads, elatriye). */
    suspend fun config(): PanelConfig {
        val text = call(
            Request.Builder().url("$base/devices/${enc(deviceId)}/config")
                .header("X-Device-Key", prefs.deviceKey).get().build()
        )
        return PanelConfig.parse(JSONObject(text))
    }

    /** Voye lis chanèl yo bay panel la pou admin nan ka hide/show yo. */
    suspend fun uploadChannels(channels: List<Channel>, categories: List<Category>) {
        val catNames = categories.associate { it.id to it.name }
        val catIdx = HashMap<String, Int>(); categories.forEachIndexed { i, c -> catIdx.putIfAbsent(c.id, i) }
        val arr = JSONArray()
        channels.forEach {
            arr.put(
                JSONObject()
                    .put("id", it.streamId)
                    .put("num", it.num)
                    .put("name", it.name)
                    .put("categoryId", it.categoryId)
                    .put("categoryName", catNames[it.categoryId] ?: "")
                    .put("cat", catIdx[it.categoryId] ?: -1) // lòd gwoup la sou TV a (pou panel la montre menm nimewo yo)
            )
        }
        val body = JSONObject().put("channels", arr)
        call(
            Request.Builder().url("$base/devices/${enc(deviceId)}/channels")
                .header("X-Device-Key", prefs.deviceKey)
                .post(body.toString().toRequestBody(jsonType)).build()
        )
    }

    /** Voye non kategori fim oswa seri yo bay panel la (pou admin nan wè/kache kontni granmoun yo). */
    /** Relè API Xtream pa panel la (lè rezo TV a bloke founisè a). */
    suspend fun xtreamRelay(playlistId: String, params: Map<String, String>): String = withContext(Dispatchers.IO) {
        val u = "$base/devices/${enc(deviceId)}/xtream".toHttpUrl().newBuilder().addQueryParameter("pl", playlistId)
        params.forEach { (k, v) -> u.addQueryParameter(k, v) }
        val client = XtreamApi.http.newBuilder().readTimeout(60, TimeUnit.SECONDS).build()
        client.newCall(Request.Builder().url(u.build()).header("X-Device-Key", prefs.deviceKey).header("X-App-Version", BuildConfig.VERSION_NAME).build()).execute().use { r ->
            if (!r.isSuccessful) throw IOException("Panel relay HTTP ${r.code}")
            r.body?.string() ?: ""
        }
    }

    suspend fun uploadVodCats(kind: String, categories: List<Category>, count: Int = -1) {
        val arr = JSONArray()
        categories.take(3000).forEach { arr.put(JSONObject().put("id", it.id).put("name", it.name)) }
        call(
            Request.Builder().url("$base/devices/${enc(deviceId)}/vodcats")
                .header("X-Device-Key", prefs.deviceKey)
                .post(JSONObject().put("kind", kind).put("categories", arr).put("count", count).toString().toRequestBody(jsonType)).build()
        )
    }

    /** Di panel la yon spot piblisite kòmanse ("start") oswa fini ("complete"), pou konte yo. */
    suspend fun adEvent(adId: String, event: String) {
        call(
            Request.Builder().url("$base/devices/${enc(deviceId)}/ad-events")
                .header("X-Device-Key", prefs.deviceKey)
                .post(JSONObject().put("adId", adId).put("event", event).toString().toRequestBody(jsonType)).build()
        )
    }

    /** Di panel la sa TV a ap montre kounye a (chanèl, pwogram, kalite). */
    /** Dat ekspirasyon kont lan kay founisè a (segonn Unix, 0 = san limit). */
    suspend fun reportExpiry(info: XtreamApi.ProviderInfo) {
        val body = JSONObject().put("exp", info.exp).put("status", info.status)
            .put("created", info.created).put("trial", info.trial).put("maxConnections", info.maxConnections)
        call(
            Request.Builder().url("$base/devices/${enc(deviceId)}/expiry")
                .header("X-Device-Key", prefs.deviceKey)
                .post(body.toString().toRequestBody(jsonType)).build()
        )
    }

    /** Mezi yon chanèl (vitès, koupi, erè) pou siy sante a nan panel la. */
    suspend fun health(body: JSONObject) {
        call(
            Request.Builder().url("$base/devices/${enc(deviceId)}/health")
                .header("X-Device-Key", prefs.deviceKey)
                .post(body.toString().toRequestBody(jsonType)).build()
        )
    }

    /** Pwoblèm yon chanèl (ak detay teknik la) pou notifikasyon panel la. */
    suspend fun alert(body: JSONObject) {
        call(
            Request.Builder().url("$base/devices/${enc(deviceId)}/alert")
                .header("X-Device-Key", prefs.deviceKey)
                .post(body.toString().toRequestBody(jsonType)).build()
        )
    }

    suspend fun status(body: JSONObject) {
        call(
            Request.Builder().url("$base/devices/${enc(deviceId)}/status")
                .header("X-Device-Key", prefs.deviceKey)
                .post(body.toString().toRequestBody(jsonType)).build()
        )
    }

    /**
     * Tann kòmand panel la (long-poll). Sèvè a reponn touswit si gen yon kòmand,
     * sinon apre [waitSec] segonn ak yon lis vid. Si coroutine nan anile, demann lan anile tou
     * (pou yon lòt ekran ka pran relè a san kòmand pa pèdi).
     */
    suspend fun commands(waitSec: Int = 20): List<RemoteCommand> {
        val req = Request.Builder().url("$base/devices/${enc(deviceId)}/commands?wait=$waitSec&ack=${enc(CommandAck.last)}")
            .header("X-Device-Key", prefs.deviceKey).get().build()
        val call = longPoll.newCall(req)
        val text = suspendCancellableCoroutine { cont ->
            cont.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) { if (cont.isActive) cont.resumeWithException(e) }
                override fun onResponse(call: Call, response: Response) {
                    response.use { r ->
                        if (!r.isSuccessful) { cont.resumeWithException(IOException("Panel HTTP ${r.code}")); return }
                        cont.resume(r.body?.string() ?: "")
                    }
                }
            })
        }
        val all = JSONObject(text).optJSONArray("commands").objects()
        // Di panel la nan pwochen demann lan sa nou resevwa (sa l pa tande konfimasyon yo, li voye yo ankò),
        // epi pa egzekite 2 fwa yon kòmand ki te deja rive (menm id).
        if (all.isNotEmpty()) CommandAck.last = all.joinToString(",") { it.optString("id") }
        return all.filter { CommandAck.fresh(it.optString("id")) }.map {
            RemoteCommand(
                it.optString("id"), it.optString("type"), it.optString("text"), it.optInt("channelId", 0),
                ads = it.optJSONArray("ads").objects().map { a -> parseAd(a, "break") }.filter { a -> a.url.isNotBlank() },
                skipAfterSec = it.optInt("skipAfterSec", 0).coerceIn(0, 120),
                imageUrl = it.optString("imageUrl").trim().takeIf { u -> u.startsWith("http") }
            )
        }
    }

    // Sèvè a reponn apre 20 s maks: si pa gen anyen apre 32 s, koneksyon an mouri, louvri yon lòt touswit
    private val longPoll = XtreamApi.http.newBuilder().readTimeout(32, TimeUnit.SECONDS).build()

    /** MAC la gen ":" ladan l, kode l pou URL la. */
    private fun enc(s: String) = java.net.URLEncoder.encode(s, "UTF-8")
}

// ---------------------------------------------------------------------------
// Ti fonksyon JSON
// ---------------------------------------------------------------------------

/** Li yon piblisite nan JSON (kòmand "adbreak" ak konfig adBreak). */
private fun parseTicker(it: JSONObject) = Ticker(
        text = it.optString("text"),
        textColor = it.optString("textColor", "#FFFFFF"),
        bgColor = it.optString("bgColor", "#CC7C4DFF"),
        speed = it.optInt("speed", 5),
        items = it.optJSONArray("items").objects().map { x -> TickerItem(x.optString("text"), x.optString("color")) }
            .filter { x -> x.text.isNotBlank() },
        separator = it.optString("separator", "•"),
        label = it.optString("label"),
        labelBg = it.optString("labelBg", "#E50914"),
        labelColor = it.optString("labelColor", "#FFFFFF"),
        showClock = it.optBoolean("showClock", false),
        clockFormat = if (it.optString("clockFormat") == "12") "12" else "24",
        clockPos = it.optString("clockPos", "right"),
        textSize = it.optInt("textSize", 20).coerceIn(12, 40),
        transparent = it.optBoolean("transparent", false),
        animateEmoji = it.optBoolean("animateEmoji", true),
        labelImg = it.optString("labelImg").takeIf { u -> u.startsWith("http") } ?: "",
        sepImg = it.optString("sepImg").takeIf { u -> u.startsWith("http") } ?: "",
        runnerImg = it.optString("runnerImg").takeIf { u -> u.startsWith("http") } ?: "",
        runner = it.optJSONObject("runner")?.let { r ->
            TickerRunner(r.optString("emoji").trim(), r.optInt("speed", 6).coerceIn(1, 10), r.optBoolean("flip", false))
        }?.takeIf { r -> r.emoji.isNotBlank() || it.optString("runnerImg").startsWith("http") },
        direction = it.optString("direction", "left"),
        repeat = it.optBoolean("repeat", false),
        hideOn = it.optJSONArray("hideOn").strings(),
        topOn = it.optJSONArray("topOn").strings(),
        font = it.optString("font", "sans"),
        textStyle = it.optString("textStyle", "classic"),
        fxColor = it.optString("fxColor", "#1D4ED8"),
        italic = it.optBoolean("italic", false)
    )

private fun parseAd(o: JSONObject, placement: String) = Ad(
    o.optString("id"), o.optString("type", "video"), o.optString("url"), o.optString("placement", placement),
    o.optInt("durationSec", 10), o.optInt("skipAfterSec", 0), o.optString("name")
)

private fun JSONArray?.objects(): List<JSONObject> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

private fun JSONArray?.ints(): List<Int> =
    if (this == null) emptyList() else (0 until length()).map { optInt(it) }

private fun JSONArray?.strings(): List<String> =
    if (this == null) emptyList() else (0 until length()).map { optString(it) }

private fun JSONObject.optStringOrNull(key: String): String? =
    if (!has(key) || isNull(key)) null else optString(key).takeIf { it.isNotBlank() }

private fun JSONObject?.stringMap(): Map<String, String> {
    if (this == null) return emptyMap()
    val out = HashMap<String, String>()
    val it = keys()
    while (it.hasNext()) { val k = it.next(); val v = optString(k).trim(); if (v.isNotEmpty()) out[k] = v }
    return out
}

/** Kòmand panel la TV a deja resevwa (pou tout ekran yo): konfimasyon pou panel la, epi pa egzekite youn 2 fwa. */
object CommandAck {
    @Volatile var last: String = ""
    private val seen = LinkedHashSet<String>()
    @Synchronized fun fresh(id: String): Boolean {
        if (id.isBlank()) return true
        if (!seen.add(id)) return false
        while (seen.size > 200) seen.remove(seen.first())
        return true
    }
}
