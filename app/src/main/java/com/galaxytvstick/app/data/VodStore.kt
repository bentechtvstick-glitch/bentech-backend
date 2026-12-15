package com.galaxytvstick.app.data

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File

/**
 * Lis Films ak Séries yo, prè davans pou pa gen okenn chajman lè w louvri yo:
 *  - yon sèl telechajman "tout" pa kalite; chak kategori se jis yon filt sou lis sa a (pa gen rezo);
 *  - kenbe sou aparèy la (fichye binè) → louvri touswit menm apre TV a etenn;
 *  - mete ajou an silans an aryè plan (pa janm bloke ekran an).
 */
object VodStore {
    private const val VERSION = 1
    private const val REFRESH_AFTER_MS = 3 * 60 * 60 * 1000L

    class Data(val categories: List<Category>, val items: List<VodItem>, val savedAt: Long) {
        // Kalkile touswit (sou fil an aryè plan kote Data kreye a), pa lè kliyan an klike sou yon kategori
        private val byCat: Map<String, List<VodItem>> = items.groupBy { it.categoryId }
        fun inCategory(id: String): List<VodItem> = byCat[id] ?: emptyList()
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val mem = HashMap<VodKind, Data>()
    private val locks = mapOf(VodKind.MOVIE to Mutex(), VodKind.SERIES to Mutex())
    private var memAccount = ""
    /** Rele lè yon lis fin mete ajou (VodActivity koute pou rafrechi ekran an an silans). */
    @Volatile var onUpdated: ((VodKind) -> Unit)? = null
    private val running = HashMap<VodKind, Job>()

    private fun accKey(a: Account) = Integer.toHexString("${a.server}|${a.username}|${a.password}".hashCode())
    private fun file(ctx: Context, a: Account, k: VodKind) = File(ctx.filesDir, "vod_${k.name.lowercase()}_${accKey(a)}.bin")

    private fun checkAccount(a: Account) {
        val k = accKey(a)
        if (k != memAccount) synchronized(mem) { mem.clear(); memAccount = k }
    }

    /** Sa ki deja an memwa (pa janm tann). */
    fun peek(a: Account, k: VodKind): Data? = edited(k, peekRaw(a, k))
    private fun peekRaw(a: Account, k: VodKind): Data? { checkAccount(a); return synchronized(mem) { mem[k] } }

    /** Memwa → disk. Pa itilize rezo. */
    suspend fun cached(ctx: Context, a: Account, k: VodKind): Data? = edited(k, cachedRaw(ctx, a, k))
    private suspend fun cachedRaw(ctx: Context, a: Account, k: VodKind): Data? {
        peekRaw(a, k)?.let { return it }
        return locks.getValue(k).withLock {
            synchronized(mem) { mem[k] } ?: kotlinx.coroutines.withContext(Dispatchers.IO) { read(file(ctx, a, k), k) }
                ?.also { synchronized(mem) { mem[k] = it } }
        }
    }

    /** Telechaje lis la (si l pa la oswa li twò ansyen) an aryè plan. */
    private val sentCats = java.util.Collections.synchronizedSet(HashSet<String>())

    /** Voye non kategori fim/seri yo bay panel la (yon fwa pa lis, oswa toujou si force), pou admin nan wè kontni granmoun yo. */
    fun report(ctx: Context, k: VodKind, cats: List<Category>, force: Boolean = false, count: Int = -1) {
        if (cats.isEmpty()) return
        val sig = "${k.name}:${cats.joinToString("|") { it.name }.hashCode()}:$count"
        if (!sentCats.add(sig) && !force) return
        val prefs = Prefs(ctx.applicationContext)
        com.galaxytvstick.app.GalaxyApp.scope.launch { runCatching { PanelApi(prefs).uploadVodCats(if (k == VodKind.MOVIE) "movies" else "series", cats, count) } }
    }

    /** Kòmand panel la ("vodcats"): voye lis kategori fim ak seri yo kounye a (disk la, oswa rezo a si pa gen anyen). */
    fun reportNow(ctx: Context, a: Account) {
        if (!a.isXtream) return
        val app = ctx.applicationContext
        scope.launch {
            for (k in VodKind.values()) {
                val d = cached(app, a, k) ?: runCatching { fetch(app, a, k) }.getOrNull() ?: continue
                report(app, k, d.categories, force = true, count = d.items.size)
            }
        }
    }

    fun prefetch(ctx: Context, a: Account, force: Boolean = false) {
        if (!a.isXtream) return
        val app = ctx.applicationContext
        // Fim yo an premye, seri yo apre (pa fè de gwo telechajman an menm tan sou yon ti aparèy)
        val movies = refresh(app, a, VodKind.MOVIE, force)
        scope.launch { runCatching { movies?.join() }; refresh(app, a, VodKind.SERIES, force) }
    }

    /**
     * Lis la pou ekran an: memwa → disk → telechajman an (si l deja ap fèt depi aktivasyon an, tann li olye pou n kòmanse yon dezyèm).
     */
    suspend fun load(ctx: Context, a: Account, k: VodKind): Data {
        cached(ctx, a, k)?.let { return it }
        // Menm travay ak refresh(): si l deja ap fèt li reyitilize l, konsa pa janm gen de telechajman pou menm lis la
        refresh(ctx, a, k)?.join()
        peek(a, k)?.let { return it }
        return fetch(ctx, a, k) // refresh pa t reyisi: eseye yon dènye fwa pou montre erè a
    }

    // ------------------------------------------------------------ Chanjman panel la (editè «Fim & Seri»)
    // Kategori kache (non orijinal founisè a), fim/seri kache pa id, non chanje: aplike yon sèl fwa la a pou tout ekran yo
    // (Fim, Seri, Rechèch, Akèy). Lis ki sou disk la ak sa ki voye bay panel la rete jan founisè a bay yo.
    private class Memo(val raw: Data, val sig: Int, val out: Data)
    private val memo = HashMap<VodKind, Memo>()
    fun edited(k: VodKind, d: Data?): Data? {
        if (d == null) return null
        val cfg = com.galaxytvstick.app.ui.PanelState.config
        val movie = k == VodKind.MOVIE
        val blocked = if (movie) cfg.blockedMovies else cfg.blockedSeries
        val hidden = if (movie) cfg.hiddenMovies else cfg.hiddenSeries
        val names = if (movie) cfg.movieNames else cfg.seriesNames
        val catNames = if (movie) cfg.movieCatNames else cfg.seriesCatNames
        if (blocked.isEmpty() && hidden.isEmpty() && names.isEmpty() && catNames.isEmpty()) return d
        val sig = listOf(blocked, hidden, names, catNames).hashCode()
        synchronized(memo) { memo[k]?.let { if (it.raw === d && it.sig == sig) return it.out } }
        val gone = d.categories.filter { it.name.trim().uppercase() in blocked }.map { it.id }.toHashSet()
        val cats = d.categories.filter { it.id !in gone }.map { c -> catNames[c.name.trim().uppercase()]?.let { c.copy(name = it) } ?: c }
        val items = d.items.filter { it.categoryId !in gone && it.id !in hidden }.map { v -> names[v.id]?.let { v.copy(name = it) } ?: v }
        val out = Data(cats, items, d.savedAt)
        synchronized(memo) { memo[k] = Memo(d, sig, out) }
        return out
    }

    fun refresh(ctx: Context, a: Account, k: VodKind, force: Boolean = false): Job? {
        if (!a.isXtream) return null
        synchronized(running) { running[k]?.takeIf { it.isActive }?.let { return it } }
        val job = scope.launch {
            val cur = cachedRaw(ctx, a, k)
            cur?.let { report(ctx, k, it.categories, count = it.items.size) } // menm si lis la soti nan disk la
            if (!force && cur != null && System.currentTimeMillis() - cur.savedAt < REFRESH_AFTER_MS) return@launch
            runCatching { fetchRaw(ctx, a, k) }
        }
        synchronized(running) { running[k] = job }
        return job
    }

    /** Telechaje kounye a (sèvi sèlman lè pa gen anyen ditou sou aparèy la). */
    suspend fun fetch(ctx: Context, a: Account, k: VodKind): Data = edited(k, fetchRaw(ctx, a, k))!!
    private suspend fun fetchRaw(ctx: Context, a: Account, k: VodKind): Data {
        val api = XtreamApi(a)
        // Kategori ak lis la an menm tan (pa youn apre lòt), epi tout kalkil la an aryè plan
        val d = kotlinx.coroutines.withContext(Dispatchers.IO) {
            val catsJob = async { if (k == VodKind.MOVIE) api.vodCategories() else api.seriesCategories() }
            val items = if (k == VodKind.MOVIE) api.vodStreams(null) else api.series(null)
            val cats = catsJob.await()
            Data(cats, items.sortedByDescending { it.added }, System.currentTimeMillis())
        }
        val cats = d.categories
        checkAccount(a)
        report(ctx, k, cats, count = d.items.size)
        synchronized(mem) { mem[k] = d }
        runCatching { write(file(ctx, a, k), d) }
        onUpdated?.invoke(k)
        return d
    }

    // ---------------------------------------------------------------- detay (rezime, sezon, epizòd)

    private val movieInfo = object : LinkedHashMap<Int, VodDetail>(64, 0.75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<Int, VodDetail>?) = size > 150 }
    private val seriesInfo = object : LinkedHashMap<Int, SeriesDetail>(64, 0.75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<Int, SeriesDetail>?) = size > 80 }
    private val pending = HashMap<String, kotlinx.coroutines.Deferred<Any?>>()

    fun movieDetailNow(id: Int): VodDetail? = synchronized(movieInfo) { movieInfo[id] }
    fun seriesDetailNow(id: Int): SeriesDetail? = synchronized(seriesInfo) { seriesInfo[id] }

    private fun detailJob(a: Account, item: VodItem): kotlinx.coroutines.Deferred<Any?> = synchronized(pending) {
        val key = "${item.kind}:${item.id}"
        pending[key]?.takeIf { it.isActive || (it.isCompleted && it.getCompletionExceptionOrNull() == null) }?.let { return it }
        val api = XtreamApi(a)
        val job = scope.async {
            if (item.kind == VodKind.MOVIE) api.vodInfo(item.id).also { synchronized(movieInfo) { movieInfo[item.id] = it } }
            else api.seriesInfo(item.id).also { synchronized(seriesInfo) { seriesInfo[item.id] = it } }
        }
        job.invokeOnCompletion { synchronized(pending) { pending.remove(key) } }
        pending[key] = job
        job
    }

    /** Kòmanse chaje detay yon afich (lè remòt la kanpe sou li), pou paj la louvri touswit. */
    fun prefetchDetail(a: Account, item: VodItem) {
        if (!a.isXtream) return
        if (item.kind == VodKind.MOVIE && movieDetailNow(item.id) != null) return
        if (item.kind == VodKind.SERIES && seriesDetailNow(item.id) != null) return
        detailJob(a, item)
    }

    suspend fun movieDetail(a: Account, item: VodItem): VodDetail = movieDetailNow(item.id) ?: (detailJob(a, item).await() as VodDetail)
    suspend fun seriesDetail(a: Account, item: VodItem): SeriesDetail = seriesDetailNow(item.id) ?: (detailJob(a, item).await() as SeriesDetail)

    // ---------------------------------------------------------------- fichye

    private fun write(f: File, d: Data) {
        val tmp = File(f.parentFile, f.name + ".tmp")
        val cut = { v: String -> if (v.length > 8000) v.take(8000) else v }
        java.io.DataOutputStream(java.io.BufferedOutputStream(tmp.outputStream(), 1 shl 16)).use { o ->
            o.writeInt(VERSION); o.writeLong(d.savedAt)
            o.writeInt(d.categories.size); d.categories.forEach { o.writeUTF(cut(it.id)); o.writeUTF(cut(it.name)) }
            o.writeInt(d.items.size)
            d.items.forEach { v ->
                o.writeInt(v.id); o.writeUTF(cut(v.name)); o.writeUTF(cut(v.poster.orEmpty())); o.writeDouble(v.rating)
                o.writeUTF(cut(v.categoryId)); o.writeUTF(cut(v.ext)); o.writeLong(v.added); o.writeUTF(cut(v.year))
            }
        }
        tmp.renameTo(f)
    }

    private fun read(f: File, k: VodKind): Data? = runCatching {
        if (!f.exists()) return null
        java.io.DataInputStream(java.io.BufferedInputStream(f.inputStream(), 1 shl 16)).use { d ->
            if (d.readInt() != VERSION) return null
            val at = d.readLong()
            val nc = d.readInt()
            val cats = ArrayList<Category>(nc)
            repeat(nc) { cats.add(Category(d.readUTF(), d.readUTF())) }
            val n = d.readInt()
            val items = ArrayList<VodItem>(n)
            repeat(n) {
                val id = d.readInt(); val name = d.readUTF(); val poster = d.readUTF().ifEmpty { null }; val rating = d.readDouble()
                val cat = d.readUTF(); val ext = d.readUTF(); val added = d.readLong(); val year = d.readUTF()
                items.add(VodItem(id, k, name, poster, rating, cat, ext, added, year))
            }
            Data(cats, items, at)
        }
    }.getOrNull()
}
