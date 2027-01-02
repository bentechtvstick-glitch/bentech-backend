package com.galaxytvstick.benpub

import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/** Yon atik ekran an montre: imaj, videyo, paj web oswa YouTube, ak orè li. */
data class Item(
    val id: String, val type: String, val url: String, val title: String, val business: String,
    val durationSec: Int, val days: Set<Int>, val from: String, val to: String,
    val startDate: String, val endDate: String, val mute: Boolean, val community: Boolean = false,
    val text: String = "", val color: Int = 0xFFE11D48.toInt(), val bg: String = "",
    val lk: String = "", val caption: String = "",
    val fit: String = "fit", val size: Int = 100, val fx: String = "",
    val tc: Int = 0xFF15161A.toInt(), val cb: Int = 0xF0FFFFFF.toInt(), // koulè tèks ak koulè kat la (anons tèks)
    val zoom: Int = 100, val px: Int = 50, val py: Int = 50, // zoom foto a ak ki pati ki rete nan mitan
    val ta: String = "", // animasyon tèks (anons tèks)
) {
    /** Èske atik la dwe pase kounye a (jou, lè, dat)? Lè TV a se lè lokal biznis la. */
    fun activeAt(c: Calendar): Boolean {
        val dow = c.get(Calendar.DAY_OF_WEEK) - 1 // 0 = dimanch, menm jan ak panel la
        if (days.isNotEmpty() && dow !in days) return false
        val today = "%04d-%02d-%02d".format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))
        if (startDate.isNotEmpty() && today < startDate) return false
        if (endDate.isNotEmpty() && today > endDate) return false
        if (from.isEmpty() && to.isEmpty()) return true
        val now = "%02d:%02d".format(c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE))
        val f = from.ifEmpty { "00:00" }; val t = to.ifEmpty { "23:59" }
        return if (f <= t) now in f..t else now >= f || now <= t // orè ki travèse minwi (egz: 22:00 → 02:00)
    }

    val label: String get() = title.ifBlank { business.ifBlank { url.substringAfterLast('/').take(60) } }

    companion object {
        fun parse(o: JSONObject, community: Boolean = false): Item? {
            val url = o.optString("url"); val type = o.optString("type", "image")
            if (type != "text" && !url.startsWith("http")) return null
            val d = o.optJSONArray("days") ?: JSONArray()
            return Item(
                o.optString("id"), type, url, o.optString("title"), o.optString("business"),
                o.optInt("durationSec", 10).coerceIn(3, 3600), (0 until d.length()).map { d.optInt(it) }.toSet(),
                o.optString("from"), o.optString("to"), o.optString("startDate"), o.optString("endDate"),
                o.optBoolean("mute", true), community,
                o.optString("text"), runCatching { android.graphics.Color.parseColor(o.optString("color", "#e11d48")) }.getOrDefault(0xFFE11D48.toInt()),
                o.optString("bg").takeIf { it.startsWith("http") } ?: "",
                o.optString("lk"), o.optString("caption"),
                o.optString("fit", "fit").ifEmpty { "fit" }, o.optInt("size", 100).coerceIn(40, 100), o.optString("fx"),
                runCatching { android.graphics.Color.parseColor(o.optString("tc").ifEmpty { "#15161a" }) }.getOrDefault(0xFF15161A.toInt()),
                runCatching { android.graphics.Color.parseColor(o.optString("cb").ifEmpty { "#ffffff" }) and 0x00FFFFFF or 0xF0000000.toInt() }.getOrDefault(0xF0FFFFFF.toInt()),
                o.optInt("zoom", 100).coerceIn(100, 300), o.optInt("px", 50).coerceIn(0, 100), o.optInt("py", 50).coerceIn(0, 100),
                o.optString("ta"),
            )
        }
    }
}

/** Ekran divize: dezyèm zòn nan (kote, lajè %, efè «up»/«down»/«fade», atik li yo). */
data class Zone(val left: Boolean, val width: Int, val effect: String, val items: List<Item>)

data class Qr(val url: String, val text: String)
/** Plizyè zòn: rektang yo an % [x, y, lajè, wotè] (premye a = slideshow la) ak adrès paj chak lòt zòn. */
data class Multi(val layout: String, val rects: List<IntArray>, val urls: List<String>)
data class Ticker(val text: String, val speed: Int, val color: Int)
data class Weather(val city: String, val tempC: Int, val tempF: Int, val icon: String)

data class ScreenConfig(
    val sig: String, val name: String, val business: String, val portrait: Boolean, val transition: String,
    val clock: Boolean, val logo: Boolean, val weather: Weather?, val ticker: Ticker?,
    val items: List<Item>, val community: List<Item>, val every: Int, val blocked: Boolean,
    val progress: Boolean = true, val date: Boolean = true,
    val zone: Zone? = null,
    val qr: Qr? = null,
    val lang: String = "",
    val logoOp: Int = 92, val logoSz: Int = 100, // transparans ak gwosè logo a
    val h12: Boolean = false, // lè a an 12 è (3:45 PM)
    val tz: String = "", val clockAdj: Int = 0, // zòn lè ak koreksyon alamen (minit)
    val multi: Multi? = null,
) {
    companion object {
        fun parse(o: JSONObject): ScreenConfig {
            val arr = { a: JSONArray?, comm: Boolean -> (0 until (a?.length() ?: 0)).mapNotNull { a!!.optJSONObject(it)?.let { x -> Item.parse(x, comm) } } }
            val c = o.optJSONObject("community")
            val tk = o.optJSONObject("ticker")
            val wx = o.optJSONObject("weather")
            return ScreenConfig(
                o.optString("sig"), o.optString("name"), o.optString("business"), o.optString("orientation") == "portrait", o.optString("transition", "fade"),
                o.optBoolean("clock", true), o.optBoolean("logo", true),
                wx?.let { Weather(it.optString("city"), it.optInt("tempC"), it.optInt("tempF"), it.optString("icon")) },
                tk?.takeIf { it.optString("text").isNotBlank() }?.let {
                    Ticker(it.optString("text"), it.optInt("speed", 5).coerceIn(1, 10),
                        runCatching { android.graphics.Color.parseColor(it.optString("color", "#d4a017")) }.getOrDefault(0xFFD4A017.toInt()))
                },
                arr(o.optJSONArray("items"), false), arr(c?.optJSONArray("items"), true), c?.optInt("every", 3)?.coerceIn(1, 20) ?: 3,
                o.optBoolean("blocked", false), o.optBoolean("progress", true), o.optBoolean("date", true),
                o.optJSONObject("zone")?.let { z -> Zone(z.optString("side") == "left", z.optInt("width", 30).coerceIn(20, 50), z.optString("effect", "up"), arr(z.optJSONArray("items"), false)) }?.takeIf { it.items.isNotEmpty() },
                o.optJSONObject("qr")?.let { q -> Qr(q.optString("url"), q.optString("text")) }?.takeIf { it.url.startsWith("http") },
                o.optString("lang").takeIf { it in setOf("ht", "en", "fr", "es") } ?: "",
                o.optInt("logoOp", 92).coerceIn(10, 100), o.optInt("logoSz", 100).coerceIn(50, 150),
                o.optBoolean("h12", false),
                o.optString("tz"), o.optInt("clockAdj", 0).coerceIn(-720, 720),
                o.optJSONObject("multi")?.let { m -> val ra = m.optJSONArray("rects"); val za = m.optJSONArray("zones")
                    if (ra == null || za == null) null else Multi(m.optString("layout"),
                        (0 until ra.length()).map { i -> val r = ra.getJSONArray(i); IntArray(4) { j -> r.optInt(j) } },
                        (0 until za.length()).map { i -> za.getJSONObject(i).optString("url") }) },
            )
        }
    }
}
