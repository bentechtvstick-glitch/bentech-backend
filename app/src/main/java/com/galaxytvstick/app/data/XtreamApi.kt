package com.galaxytvstick.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Kliyan pou API Xtream Codes (player_api.php).
 */
class XtreamApi(private val account: Account) {

    companion object {
        /** Lyen M3U Xtream (…/get.php?username=…&password=…) → kont Xtream pou mande dat ekspirasyon an. null si se pa youn. */
        fun m3uAsXtream(url: String): Account? = runCatching {
            val u = java.net.URI(url.trim())
            val q = (u.rawQuery ?: "").split("&").mapNotNull { kv -> kv.split("=", limit = 2).takeIf { it.size == 2 }?.let { java.net.URLDecoder.decode(it[0], "UTF-8") to java.net.URLDecoder.decode(it[1], "UTF-8") } }.toMap()
            val user = q["username"]; val pass = q["password"]
            if (user.isNullOrBlank() || pass.isNullOrBlank()) return@runCatching null
            val port = if (u.port > 0) ":${u.port}" else ""
            Account("${u.scheme}://${u.host}$port", user, pass, type = "xtream")
        }.getOrNull()
        /** Menm fòm ak lòt app ki bati sou ExoPlayer/Media3 (kèk sèvè IPTV refize non yo pa konnen). */
        val DEFAULT_USER_AGENT = "Galaxy TV"
        @Volatile var USER_AGENT = DEFAULT_USER_AGENT
        /** Lòt non jwè videyo kouran, pou sèvè ki refize non yo pa konnen (menm jan ak reglaj "User-Agent" lòt app IPTV yo). */
        /**
         * Relè panel la: si rezo TV a pa ka pale ak API founisè a (li resevwa yon paj web), mande panel la chèche
         * menm repons lan pou li. (playlistId, paramèt demann lan) → JSON, oswa null.
         */
        @Volatile var relay: (suspend (playlistId: String, params: Map<String, String>) -> String?)? = null
        /** Sèvè ki deja bezwen relè a: pa re-eseye dirèk chak fwa (pi rapid). */
        private val relayHosts = java.util.Collections.synchronizedSet(HashSet<String>())

        /** App la sove User-Agent ki mache a pou sèvè sa a (Prefs.tune), pou pwochen fwa. */
        @Volatile var onUserAgentFound: ((server: String, ua: String) -> Unit)? = null
        val ALT_USER_AGENTS = listOf(
            "IPTVSmartersPlayer",
            "Mozilla/5.0 (Linux; Android 11; AFTKA) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
            "VLC/3.0.20 LibVLC/3.0.20",
            "okhttp/4.12.0",
            "Lavf/60.3.100",
            "ExoPlayerLib/2.19.1",
            "Dalvik/2.1.0 (Linux; U; Android ${android.os.Build.VERSION.RELEASE})"
        )

        val http: OkHttpClient = OkHttpClient.Builder()
            .dns(SafeDns) // DNS prive: routeur ki bloke sèvè IPTV yo pa ka chanje adrès la
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .followRedirects(true)
            .build()

        /** Li yon lis JSON objè pa objè (pa janm tout an memwa): nesesè pou gwo playlist sou Fire Stick. */
        fun readObjects(reader: java.io.Reader, each: (Map<String, String>) -> Unit) {
            android.util.JsonReader(reader).use { jr ->
                if (jr.peek() != android.util.JsonToken.BEGIN_ARRAY) { jr.skipValue(); return@use }
                jr.beginArray()
                while (jr.hasNext()) {
                    if (jr.peek() != android.util.JsonToken.BEGIN_OBJECT) { jr.skipValue(); continue }
                    val m = HashMap<String, String>(24)
                    jr.beginObject()
                    while (jr.hasNext()) {
                        val name = jr.nextName()
                        when (jr.peek()) {
                            android.util.JsonToken.STRING, android.util.JsonToken.NUMBER -> m[name] = jr.nextString()
                            android.util.JsonToken.BOOLEAN -> m[name] = jr.nextBoolean().toString()
                            android.util.JsonToken.NULL -> jr.nextNull()
                            else -> jr.skipValue()
                        }
                    }
                    jr.endObject()
                    each(m)
                }
                jr.endArray()
            }
        }

        fun readCategories(file: java.io.File): List<Category> {
            val out = ArrayList<Category>()
            readObjects(file.bufferedReader()) { m -> out.add(Category(m["category_id"].orEmpty(), m["category_name"].orEmpty())) }
            return out
        }

        fun readStreams(file: java.io.File): List<Channel> {
            val out = ArrayList<Channel>()
            readObjects(file.bufferedReader()) { m ->
                out.add(
                    Channel(
                        streamId = m["stream_id"]?.toIntOrNull() ?: 0,
                        num = m["num"]?.toIntOrNull() ?: (out.size + 1),
                        name = m["name"].orEmpty(),
                        icon = m["stream_icon"]?.takeIf { it.isNotBlank() && it != "null" },
                        categoryId = m["category_id"].orEmpty(),
                        epgChannelId = m["epg_channel_id"]?.takeIf { it.isNotBlank() && it != "null" },
                        tvArchive = m["tv_archive"] == "1",
                        archiveDays = (m["tv_archive_duration"]?.toIntOrNull() ?: 0).coerceIn(0, 30)
                    )
                )
            }
            return out
        }

        fun parseCategories(text: String): List<Category> {
            val arr = JSONArray(text)
            return (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                Category(o.optString("category_id"), o.optString("category_name"))
            }
        }

        fun parseStreams(text: String): List<Channel> {
            val arr = JSONArray(text)
            return (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                Channel(
                    streamId = o.optInt("stream_id"),
                    num = o.optInt("num", i + 1),
                    name = o.optString("name"),
                    icon = o.optString("stream_icon").takeIf { it.isNotBlank() && it != "null" },
                    categoryId = o.optString("category_id"),
                    epgChannelId = o.optString("epg_channel_id").takeIf { it.isNotBlank() && it != "null" },
                    tvArchive = o.optInt("tv_archive", 0) == 1,
                    archiveDays = o.optInt("tv_archive_duration", 0).coerceIn(0, 30)
                )
            }
        }

        /** Vre sèvè videyo a pa playlist (li nan server_info). */
        private val altBases = java.util.concurrent.ConcurrentHashMap<String, String>()
        /** true = chanèl yo jwe sou sèvè server_info a, pa sou adrès playlist la. */
        @Volatile var preferAlt = false

        /** Mete http:// si li manke epi retire "/" nan fen an. */
        fun normalizeServer(input: String): String {
            var s = input.trim().trimEnd('/')
            if (!s.startsWith("http://", true) && !s.startsWith("https://", true)) {
                s = "http://$s"
            }
            // Adrès pòtal MAG/Stalker (…/c, …/stalker_portal/c) oswa lyen M3U: API Xtream la sou rasin sèvè a
            s = s.replace(Regex("/(player_api\\.php|get\\.php|xmltv\\.php).*$", RegexOption.IGNORE_CASE), "").trimEnd('/')
            s = s.replace(Regex("/(stalker_portal/)?(c|server/load\\.php|portal\\.php)$", RegexOption.IGNORE_CASE), "").trimEnd('/')
            return s
        }
    }

    private fun apiUrl(action: String?, extra: Map<String, String> = emptyMap()): String {
        val b = "${account.server}/player_api.php".toHttpUrl().newBuilder()
            .addQueryParameter("username", account.username)
            .addQueryParameter("password", account.password)
        action?.let { b.addQueryParameter("action", it) }
        extra.forEach { (k, v) -> b.addQueryParameter(k, v) }
        return b.build().toString()
    }

    private suspend fun get(url: String): String = withContext(Dispatchers.IO) {
        // Lis M3U / pòtal Stalker: pa gen API Xtream (gid chanèl pa chanèl, fim, seri, catch-up…)
        if (!account.isXtream) throw IOException("Not available for this playlist type.")
        var finalHost = ""
        val looksJsonR = { s: String -> s.trimStart().let { it.startsWith("{") || it.startsWith("[") } }
        // Relè panel la (sèlman playlist panel la, pa kont manyèl)
        suspend fun viaPanel(): String? {
            val id = account.playlistId ?: return null
            val r = relay ?: return null
            val u = url.toHttpUrl()
            val params = u.queryParameterNames.filter { it != "username" && it != "password" }.associateWith { u.queryParameter(it).orEmpty() }
            return runCatching { r(id, params) }.getOrNull()?.takeIf { looksJsonR(it) }
        }
        if (account.server in relayHosts) viaPanel()?.let { return@withContext it }
        fun fetch(ua: String): Pair<Int, String> {
            val req = Request.Builder().url(url).header("User-Agent", ua).build()
            return http.newCall(req).execute().use { r -> finalHost = r.request.url.host; r.code to (r.body?.string() ?: "") }
        }
        // Si rezo TV a pa ka menm konekte sou sèvè founisè a (IP bloke, timeout…), eseye relè panel la anvan nou bay erè a
        val (code, body) = try { fetch(USER_AGENT) } catch (e: IOException) {
            viaPanel()?.let { relayHosts.add(account.server); return@withContext it }
            throw e
        }
        val looksJson = { s: String -> s.trimStart().let { it.startsWith("{") || it.startsWith("[") } }
        if (code in 200..299 && looksJson(body)) return@withContext body
        // Kèk sèvè (oswa pwoteksyon tankou Cloudflare) voye yon paj web oswa refize app yo pa rekonèt:
        // eseye User-Agent lòt app IPTV yo; si youn mache, kenbe l pou tout rès demann yo.
        for (ua in ALT_USER_AGENTS) {
            if (ua == USER_AGENT) continue
            val (c2, b2) = runCatching { fetch(ua) }.getOrNull() ?: continue
            if (c2 in 200..299 && looksJson(b2)) {
                USER_AGENT = ua
                runCatching { onUserAgentFound?.invoke(account.server, ua) }
                return@withContext b2
            }
        }
        // Dènye chans: panel la chèche l pou TV a (rezo TV a bloke API founisè a)
        if (code !in 200..299 || !looksJson(body)) viaPanel()?.let { relayHosts.add(account.server); return@withContext it }
        if (code !in 200..299) throw IOException("Server replied HTTP $code")
        if (body.isEmpty()) throw IOException("Server sent an empty reply")
        if (!looksJson(body)) {
            // Pou admin nan konnen ki paj sa a ye (Cloudflare, "Access denied", paj routè/otèl, 404…)
            val title = Regex("<title[^>]*>([^<]{1,80})", RegexOption.IGNORE_CASE).find(body)?.groupValues?.get(1)?.trim().orEmpty()
            val origHost = runCatching { url.toHttpUrl().host }.getOrDefault("")
            val moved = if (finalHost.isNotBlank() && finalHost != origHost) " → redirected to $finalHost" else ""
            throw IOException("The server sent a web page instead of IPTV data${if (title.isNotBlank()) " (\"$title\")" else ""}$moved. HTTP $code")
        }
        body
    }

    /** Retounen true si username/password la bon. */
    suspend fun login(): Boolean {
        if (account.isM3u) return withContext(Dispatchers.IO) { M3u.check(account.server) }
        if (account.isStalker) return withContext(Dispatchers.IO) { Stalker.forAccount(account).handshake() }
        val json = JSONObject(get(apiUrl(null)))
        val info = json.optJSONObject("user_info") ?: return false
        return info.optInt("auth", 0) == 1
    }

    /** Dat ekspirasyon kont lan kay founisè a (yyyy-MM-dd), oswa null si li pa di l / san limit. */
    suspend fun expiryDate(): String? = expiryInfo()?.let { fmtExp(it.exp) }

    /** Kont lan kay founisè a: dat ekspirasyon, estati, dat kreyasyon, esè — pou panel la jwenn plan an. */
    data class ProviderInfo(val exp: Long, val status: String, val created: Long, val trial: Boolean, val maxConnections: Int)

    /** Enfòmasyon kont lan kay founisè a, oswa null si founisè a pa reponn. exp/created an segonn Unix, 0 = pa gen. */
    suspend fun expiryInfo(): ProviderInfo? {
        // Kèlkeswa kalite playlist la: Xtream dirèk, lyen M3U ki soti nan yon sèvè Xtream, oswa pòtal Stalker (MAC)
        if (account.isStalker) return withContext(Dispatchers.IO) {
            runCatching { Stalker.forAccount(account).expiry() }.getOrNull()?.takeIf { it > 0 }?.let { exp -> // 0 = pòtal la pa di l: pa voye anyen
                ProviderInfo(exp, if (exp > 0 && exp * 1000 < System.currentTimeMillis()) "Expired" else "Active", 0L, false, 0)
            }
        }
        if (account.isM3u) return m3uAsXtream(account.server)?.let { XtreamApi(it).expiryInfo() }
        return xtreamExpiry()
    }

    private suspend fun xtreamExpiry(): ProviderInfo? = runCatching {
        val u = JSONObject(get(apiUrl(null))).optJSONObject("user_info") ?: return@runCatching null
        ProviderInfo(
            exp = (u.optString("exp_date").toLongOrNull() ?: 0L).coerceAtLeast(0L),
            status = u.optString("status"),
            created = (u.optString("created_at").toLongOrNull() ?: 0L).coerceAtLeast(0L),
            trial = u.optString("is_trial") == "1",
            maxConnections = u.optString("max_connections").toIntOrNull() ?: 0
        )
    }.getOrNull()

    fun fmtExp(exp: Long): String? =
        if (exp <= 0) null else java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.US).format(java.util.Date(exp * 1000))

    suspend fun liveCategoriesRaw(): String = get(apiUrl("get_live_categories"))
    suspend fun liveStreamsRaw(): String = get(apiUrl("get_live_streams"))

    suspend fun liveCategories(): List<Category> = parseCategories(liveCategoriesRaw())

    /** categoryId = null → tout chanèl yo. */
    suspend fun liveStreams(categoryId: String?): List<Channel> {
        val extra = if (categoryId != null) mapOf("category_id" to categoryId) else emptyMap()
        return parseStreams(get(apiUrl("get_live_streams", extra)))
    }

    private fun base(alt: Boolean) = if (alt) altBases[account.server] ?: account.server else account.server
    /** Adrès pou fim, seri ak catch-up: menm sèvè ki mache pou chanèl yo. */
    private val mediaBase get() = base(preferAlt)

    /**
     * Kèk founisè bay yon adrès pou lis la (player_api) men videyo yo sou yon lòt sèvè.
     * Vre adrès videyo a nan "server_info". null si se menm adrès la oswa si sèvè a pa di l.
     */
    suspend fun resolveAltBase(): String? {
        if (altBases.containsKey(account.server)) return altBases[account.server]
        val found = runCatching {
            val si = JSONObject(get(apiUrl(null))).optJSONObject("server_info") ?: return@runCatching null
            val host = si.optString("url").trim().removePrefix("http://").removePrefix("https://").trimEnd('/')
            if (host.isBlank()) return@runCatching null
            val https = si.optString("server_protocol").equals("https", true)
            val port = (if (https) si.optString("https_port") else si.optString("port")).trim()
            val b = (if (https) "https://" else "http://") + host + (if (port.isBlank() || host.contains(":") || port == (if (https) "443" else "80")) "" else ":$port")
            b.takeIf { !it.equals(account.server, true) }
        }.getOrNull()
        if (found != null) altBases[account.server] = found
        return found
    }

    /** Zòn lè sèvè a (pou catch-up). null si sèvè a pa di l. */
    suspend fun serverTimezone(): String? = runCatching {
        JSONObject(get(apiUrl(null))).optJSONObject("server_info")?.optString("timezone")?.takeIf { it.isNotBlank() }
    }.getOrNull()

    // ------------------------------------------------------------ Films (VOD)

    suspend fun vodCategories(): List<Category> = categories("get_vod_categories")
    suspend fun seriesCategories(): List<Category> = categories("get_series_categories")

    private suspend fun categories(action: String): List<Category> {
        val arr = JSONArray(get(apiUrl(action)))
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Category(o.optString("category_id"), o.optString("category_name"))
        }
    }

    /**
     * Li yon gwo lis JSON an "streaming" (san mete tout repons lan an memwa):
     * pèmèt chaje dè dizèn milye fim sou yon Fire Stick san pwoblèm memwa.
     */
    private suspend fun streamObjects(url: String, each: (Map<String, String>) -> Unit) = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(url).header("User-Agent", USER_AGENT).build()
        val client = http.newBuilder().readTimeout(90, TimeUnit.SECONDS).build()
        client.newCall(req).execute().use { r ->
            if (!r.isSuccessful) throw IOException("Server replied HTTP ${r.code}")
            val body = r.body ?: throw IOException("Server sent an empty reply")
            readObjects(body.charStream(), each)
        }
    }

    /** Telechaje yon repons dirèk nan yon fichye (san mete l an memwa). */
    private suspend fun downloadTo(url: String, file: java.io.File) = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(url).header("User-Agent", USER_AGENT).build()
        val client = http.newBuilder().readTimeout(90, TimeUnit.SECONDS).build()
        client.newCall(req).execute().use { r ->
            if (!r.isSuccessful) throw IOException("Server replied HTTP ${r.code}")
            val body = r.body ?: throw IOException("Server sent an empty reply")
            file.outputStream().use { out -> body.byteStream().copyTo(out, 64 * 1024) }
        }
    }

    suspend fun downloadLiveCategories(file: java.io.File) = downloadTo(apiUrl("get_live_categories"), file)
    suspend fun downloadLiveStreams(file: java.io.File) = downloadTo(apiUrl("get_live_streams"), file)

    private fun Map<String, String>.clean(key: String): String? =
        this[key]?.trim()?.takeIf { it.isNotEmpty() && it != "null" }

    private fun Map<String, String>.rating(): Double =
        (this["rating"]?.toDoubleOrNull() ?: ((this["rating_5based"]?.toDoubleOrNull() ?: 0.0) * 2)).takeIf { it.isFinite() } ?: 0.0

    /** Films yon kategori (null = tout). */
    suspend fun vodStreams(categoryId: String?): List<VodItem> {
        val extra = if (categoryId != null) mapOf("category_id" to categoryId) else emptyMap()
        val out = ArrayList<VodItem>()
        streamObjects(apiUrl("get_vod_streams", extra)) { o ->
            val id = o["stream_id"]?.toIntOrNull() ?: return@streamObjects
            val name = o["name"].orEmpty()
            out += VodItem(id, VodKind.MOVIE, name, o.clean("stream_icon"), o.rating(), o["category_id"].orEmpty(),
                o.clean("container_extension") ?: "mp4", o["added"]?.toLongOrNull() ?: 0L, yearOf(name, o["year"].orEmpty()))
        }
        return out
    }

    suspend fun vodInfo(id: Int): VodDetail {
        val o = JSONObject(get(apiUrl("get_vod_info", mapOf("vod_id" to id.toString()))))
        val info = o.optJSONObject("info") ?: JSONObject()
        val data = o.optJSONObject("movie_data") ?: JSONObject()
        return VodDetail(
            plot = info.cleanString("plot") ?: info.cleanString("description") ?: "",
            cast = info.cleanString("cast") ?: info.cleanString("actors") ?: "",
            director = info.cleanString("director") ?: "",
            genre = info.cleanString("genre") ?: "",
            releaseDate = info.cleanString("releasedate") ?: info.cleanString("release_date") ?: "",
            durationSecs = info.optInt("duration_secs", 0),
            rating = info.optString("rating").toDoubleOrNull() ?: 0.0,
            backdrop = info.optJSONArray("backdrop_path")?.optString(0)?.takeIf { it.isNotBlank() } ?: info.cleanString("cover_big"),
            poster = info.cleanString("movie_image") ?: info.cleanString("cover_big"),
            ext = data.cleanString("container_extension")
        )
    }

    /** Seri yon kategori (null = tout). */
    suspend fun series(categoryId: String?): List<VodItem> {
        val extra = if (categoryId != null) mapOf("category_id" to categoryId) else emptyMap()
        val out = ArrayList<VodItem>()
        streamObjects(apiUrl("get_series", extra)) { o ->
            val id = o["series_id"]?.toIntOrNull() ?: return@streamObjects
            val name = o["name"].orEmpty()
            out += VodItem(id, VodKind.SERIES, name, o.clean("cover"), o.rating(), o["category_id"].orEmpty(), "",
                o["last_modified"]?.toLongOrNull() ?: 0L, yearOf(name, o["releaseDate"] ?: o["release_date"].orEmpty()))
        }
        return out
    }

    suspend fun seriesInfo(id: Int): SeriesDetail {
        val o = JSONObject(get(apiUrl("get_series_info", mapOf("series_id" to id.toString()))))
        val info = o.optJSONObject("info") ?: JSONObject()
        val seasons = sortedMapOf<Int, List<Episode>>()
        // "episodes" ka yon objè {"1":[…]} oswa yon lis lis
        val eps = o.opt("episodes")
        val groups: List<JSONArray> = when (eps) {
            is JSONObject -> eps.keys().asSequence().mapNotNull { eps.optJSONArray(it) }.toList()
            is JSONArray -> (0 until eps.length()).mapNotNull { eps.optJSONArray(it) }
            else -> emptyList()
        }
        for (g in groups) {
            for (i in 0 until g.length()) {
                val e = g.optJSONObject(i) ?: continue
                val ei = e.optJSONObject("info") ?: JSONObject()
                val season = e.optInt("season", 1)
                val ep = Episode(
                    id = e.optString("id"), season = season, num = e.optInt("episode_num", i + 1),
                    title = e.cleanString("title") ?: "", ext = e.cleanString("container_extension") ?: "mp4",
                    plot = ei.cleanString("plot") ?: "", durationSecs = ei.optInt("duration_secs", 0),
                    image = ei.cleanString("movie_image")
                )
                seasons[season] = (seasons[season] ?: emptyList()) + ep
            }
        }
        return SeriesDetail(
            plot = info.cleanString("plot") ?: "",
            cast = info.cleanString("cast") ?: "",
            director = info.cleanString("director") ?: "",
            genre = info.cleanString("genre") ?: "",
            releaseDate = info.cleanString("releaseDate") ?: info.cleanString("release_date") ?: "",
            rating = info.optString("rating").toDoubleOrNull() ?: 0.0,
            backdrop = info.optJSONArray("backdrop_path")?.optString(0)?.takeIf { it.isNotBlank() },
            poster = info.cleanString("cover"),
            seasons = seasons.mapValues { (_, l) -> l.sortedBy { it.num } }
        )
    }

    fun movieUrl(id: Int, ext: String): String = "$mediaBase/movie/${account.username}/${account.password}/$id.$ext"
    fun episodeUrl(ep: Episode): String = "$mediaBase/series/${account.username}/${account.password}/${ep.id}.${ep.ext}"

    // ------------------------------------------------------------ Catch-up

    /**
     * Lyen catch-up (timeshift) Xtream: /timeshift/user/pass/MINIT/YYYY-MM-DD:HH-MM/ID.ts
     * Lè kòmansman an dwe nan zòn lè sèvè a.
     */
    fun catchupUrl(ch: Channel, startMs: Long, minutes: Int, serverTz: String?): String {
        val fmt = java.text.SimpleDateFormat("yyyy-MM-dd:HH-mm", java.util.Locale.US).apply {
            timeZone = serverTz?.let { java.util.TimeZone.getTimeZone(it) } ?: java.util.TimeZone.getDefault()
        }
        return "$mediaBase/timeshift/${account.username}/${account.password}/${minutes.coerceAtLeast(1)}/${fmt.format(java.util.Date(startMs))}/${ch.streamId}.ts"
    }

    /** Tout EPG yon chanèl, ak pwogram ki pase yo (pou catch-up). Tit yo an base64. */
    /** Gid kout yon chanèl (kounye a + pwochen pwogram yo): repons piti, rapid — pou gid la parèt touswit. */
    suspend fun shortEpg(streamId: Int, limit: Int = 30): List<Program> {
        val o = JSONObject(get(apiUrl("get_short_epg", mapOf("stream_id" to streamId.toString(), "limit" to limit.toString()))))
        val arr = o.optJSONArray("epg_listings") ?: return emptyList()
        return (0 until arr.length()).mapNotNull { i ->
            val e = arr.optJSONObject(i) ?: return@mapNotNull null
            var start = e.optLong("start_timestamp", 0L) * 1000
            var end = e.optLong("stop_timestamp", 0L) * 1000
            if (start <= 0) start = parseEpgTime(e.optString("start"))
            if (end <= 0) end = parseEpgTime(e.optString("end").ifBlank { e.optString("stop") })
            if (start <= 0 || end <= start) null else Program(start, end, b64(e.optString("title")), b64(e.optString("description")))
        }.sortedBy { it.start }
    }

    private fun parseEpgTime(v: String): Long = runCatching {
        java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.US).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.parse(v)!!.time
    }.getOrDefault(0L)

    suspend fun archiveEpg(streamId: Int): List<Program> {
        val o = JSONObject(get(apiUrl("get_simple_data_table", mapOf("stream_id" to streamId.toString()))))
        val arr = o.optJSONArray("epg_listings") ?: return emptyList()
        return (0 until arr.length()).mapNotNull { i ->
            val e = arr.optJSONObject(i) ?: return@mapNotNull null
            val start = e.optLong("start_timestamp", 0L) * 1000
            val end = e.optLong("stop_timestamp", 0L) * 1000
            if (start <= 0 || end <= start) null else Program(start, end, b64(e.optString("title")), b64(e.optString("description")))
        }.sortedBy { it.start }
    }

    private fun b64(s: String): String = runCatching {
        String(android.util.Base64.decode(s, android.util.Base64.DEFAULT), Charsets.UTF_8)
    }.getOrDefault(s).trim()

    private fun JSONObject.cleanString(key: String): String? =
        optString(key).trim().takeIf { it.isNotEmpty() && it != "null" && it != "[]" }

    private val rxYear = Regex("""(?<![0-9])(19[3-9][0-9]|20[0-9]{2})(?![0-9])""")
    /** Ane fim nan: chan "year" founisè a, sinon yon ane nan non an: "(2025)", "[2025]", "- 2025", "Title 2025"… */
    private fun yearOf(name: String, year: String): String {
        year.take(4).takeIf { it.length == 4 && it.all(Char::isDigit) && it != "0000" }?.let { return it }
        val max = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR) + 1
        // Dènye ane valab nan non an (pou "2001 A Space Odyssey (1968)" → 1968)
        return rxYear.findAll(name).map { it.value }.filter { it.toInt() <= max }.lastOrNull() ?: ""
    }

    /** Gid EPG konplè a nan fòma XMLTV. */
    fun xmltvUrl(): String = account.epgUrl?.takeIf { it.isNotBlank() }
        ?: if (account.isM3u) M3u.headerEpg[account.server].orEmpty()
        else if (account.isStalker) ""
        else "${account.server}/xmltv.php".toHttpUrl().newBuilder()
        .addQueryParameter("username", account.username)
        .addQueryParameter("password", account.password)
        .build().toString()

    /** ext = "m3u8" (HLS) oswa "ts" (MPEG-TS). */
    fun streamUrl(channel: Channel, ext: String = "m3u8", alt: Boolean = false): String =
        channel.directUrl
            ?: "${base(alt)}/live/${account.username}/${account.password}/${channel.streamId}.$ext"

    private fun hide(s: String): String {
        var out = s
        if (account.username.isNotBlank()) out = out.replace(account.username, "***")
        if (account.password.isNotBlank()) out = out.replace(account.password, "***")
        return out
    }

    /** Ansyen fòm lyen Xtream (san "/live" ni ekstansyon): kèk sèvè bay sèlman sa a. */
    fun streamUrlBare(channel: Channel, alt: Boolean = false): String =
        channel.directUrl ?: "${base(alt)}/${account.username}/${account.password}/${channel.streamId}"

    /**
     * Gade sa sèvè a reponn vre pou yon lyen stream (pou esplike poukisa yon chanèl pa jwe).
     * Pa janm retounen username/password.
     */
    /** kind: "ts", "hls" (videyo) · "html", "empty", "other", "error" (pa videyo). */
    class Probe(val kind: String, val summary: String, val code: Int = 0,
        /** true = repons lan se yon paj blokaj rezo a (sekirite routè a / founisè entènèt la), pa sèvè chanèl la. */
        val blockedByNetwork: Boolean = false) { val isVideo get() = kind == "ts" || kind == "hls" }

    suspend fun probe(url: String, ua: String = USER_AGENT): Probe = withContext(Dispatchers.IO) {
        runCatching {
            val client = http.newBuilder().connectTimeout(8, TimeUnit.SECONDS).readTimeout(8, TimeUnit.SECONDS).build()
            val req = Request.Builder().url(url).header("User-Agent", ua).build()
            val startHost = req.url.host
            client.newCall(req).execute().use { r ->
                val type = r.header("Content-Type")?.substringBefore(';')?.trim().orEmpty()
                val buf = ByteArray(16384)
                var n = 0
                r.body?.byteStream()?.let { ins ->
                    while (n < buf.size) { val k = ins.read(buf, n, buf.size - n); if (k <= 0) break; n += k
                        if (n >= 376 && buf[0] == 0x47.toByte()) break }
                }
                val endHost = r.request.url.host
                val redirected = if (endHost != startHost) " (redirected to $endHost)" else ""
                val head = "HTTP ${r.code} $type".trim() + redirected
                when {
                    n == 0 -> Probe("empty", "$head · empty reply", r.code)
                    buf[0] == 0x47.toByte() && (n <= 188 || buf[188] == 0x47.toByte()) -> Probe("ts", "$head · MPEG-TS", r.code)
                    String(buf, 0, minOf(n, 7)) == "#EXTM3U" -> Probe("hls", "$head · HLS", r.code)
                    else -> {
                        val all = String(buf, 0, n)
                        val clean = { t: String -> hide(t.replace(Regex("[^\\x20-\\x7E]"), " ").replace(Regex("\\s+"), " ").trim()) }
                        val title = Regex("<title[^>]*>([^<]{1,80})", RegexOption.IGNORE_CASE).find(all)?.groupValues?.get(1)?.let(clean).orEmpty()
                        val isHtml = all.contains("<html", true) || all.contains("<!doctype", true)
                        val body = if (!isHtml) clean(all) else clean(
                            all.replace(Regex("(?is)<(script|style|head)[^>]*>.*?</\\1>"), " ").replace(Regex("(?s)<[^>]*>"), " ")
                        )
                        Probe(if (isHtml) "html" else "other",
                            head + (if (isHtml) " · web page" else "") + (if (title.isNotBlank()) " \"$title\"" else "") +
                                (if (body.isNotBlank()) " · " + body.take(110) else ""), r.code,
                            // Routè a (egz: Xfinity "Advanced Security") oswa founisè entènèt la ranplase videyo a ak yon paj avètisman
                            // Pa konfonn ak yon paj erè founisè a li menm («Access denied» pou kont ekspire, twòp ekran…):
                            // se blokaj rezo sèlman si paj la soti sou sèvè yon filt (safebrowse.io, OpenDNS…), oswa si l redirije
                            // sou yon lòt sèvè ak mo yon filt sekirite, oswa si l gen mo ki pa janm nan paj founisè (Advanced Security…).
                            blockedByNetwork = isHtml && (
                                Regex("safebrowse|opendns|cleanbrowsing|xfinity|cox\\.|spectrum|norton|nextdns|umbrella|fortiguard|sonicwall|barracuda|securly|lightspeed", RegexOption.IGNORE_CASE).containsMatchIn(endHost + " " + title) ||
                                Regex("advanced security|potential threat|threat detected|site could be risky|parental control|content filter|web ?filter|safe ?browsing", RegexOption.IGNORE_CASE).containsMatchIn("$title $body") ||
                                (endHost != startHost && Regex("blocked access|site is blocked|access (is )?(blocked|restricted)", RegexOption.IGNORE_CASE).containsMatchIn("$title $body"))))
                    }
                }
            }
        }.getOrElse { Probe("error", hide(it.javaClass.simpleName + " " + (it.message ?: "")).take(120)) }
    }

    /** Kèk sèvè bay videyo sèlman bay app yo rekonèt. Chèche yon User-Agent sèvè a aksepte. */
    suspend fun findUserAgent(url: String): String? {
        for (ua in ALT_USER_AGENTS) if (ua != USER_AGENT && probe(url, ua).isVideo) return ua
        return null
    }

    /**
     * Li kòmansman lis M3U founisè a (get.php) pou wè ki adrès li menm li bay pou videyo yo.
     * Retounen adrès sèvè videyo a si li diferan de sa nou deja eseye; sinon null.
     */
    suspend fun discoverFromM3u(): String? = withContext(Dispatchers.IO) {
        runCatching {
            val url = "${account.server}/get.php".toHttpUrl().newBuilder()
                .addQueryParameter("username", account.username)
                .addQueryParameter("password", account.password)
                .addQueryParameter("type", "m3u_plus")
                .addQueryParameter("output", "ts")
                .build()
            val client = http.newBuilder().connectTimeout(8, TimeUnit.SECONDS).readTimeout(10, TimeUnit.SECONDS).build()
            client.newCall(Request.Builder().url(url).header("User-Agent", USER_AGENT).build()).execute().use { r ->
                if (!r.isSuccessful) return@use null
                val reader = r.body?.byteStream()?.bufferedReader() ?: return@use null
                val marker = "/${account.username}/${account.password}/"
                var found: String? = null
                var lines = 0
                while (lines++ < 400 && found == null) {
                    val line = reader.readLine() ?: break
                    if (line.length > 4000) break
                    val l = line.trim()
                    val at = l.indexOf(marker)
                    if (l.startsWith("http", true) && at > 0) found = l.substring(0, at).removeSuffix("/live").trimEnd('/')
                }
                found?.takeIf { !it.equals(account.server, true) && !it.equals(altBases[account.server], true) }
                    ?.also { altBases[account.server] = it }
            }
        }.getOrNull()
    }

    val altBase: String? get() = altBases[account.server]
    fun restoreAltBase(base: String) { altBases[account.server] = base }
}
