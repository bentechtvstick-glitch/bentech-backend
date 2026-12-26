/*
 * Galaxy TV Stick pou TV LG (webOS).
 * Aktivasyon ak panel la (MAC + Device Key), chanèl an dirèk (lis panel la), gid TV (pwogram kounye a / apre),
 * favori, rechèch, nimewo chanèl ak remòt la, fim ak seri (VOD), ak tout grafik panel la (gfx.js).
 * Ekri an JavaScript ansyen (ES5) pou l mache sou TV LG ki gen plizyè ane.
 */
(function () {
  "use strict";

  var PANEL = "https://panel.galaxytvstick.net/api";
  var VERSION = "1.1.4";
  var $ = function (id) { return document.getElementById(id); };

  // ------------------------------------------------------------ Idantite TV a (yon sèl fwa, sove sou TV a)
  function ids() {
    var mac = null, key = null;
    try { mac = localStorage.getItem("gx_mac"); key = localStorage.getItem("gx_key"); } catch (e) {}
    if (mac && key) return { mac: mac, key: key };
    var b = [], i;
    for (i = 0; i < 9; i++) b.push(Math.floor(Math.random() * 256));
    var hex = function (n) { return (n < 16 ? "0" : "") + n.toString(16).toUpperCase(); };
    mac = [hex(b[0]), hex(b[1]), hex(b[2]), hex(b[3]), hex(b[4]), hex(b[5])].join(":");
    key = String(100000 + ((b[6] * 65536 + b[7] * 256 + b[8]) % 900000));
    try { localStorage.setItem("gx_mac", mac); localStorage.setItem("gx_key", key); } catch (e2) {}
    return { mac: mac, key: key };
  }
  var me = ids();
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem("gx_" + k) || "null"); localStorage.setItem("gx_" + k, JSON.stringify(v)); } catch (e) { return null; } }

  function xhr(method, url, body, cb, timeoutMs, panel) {
    var x = new XMLHttpRequest();
    x.open(method, url, true);
    x.timeout = timeoutMs || 20000;
    if (panel) {
      x.setRequestHeader("X-Device-Key", me.key);
      x.setRequestHeader("X-App-Version", VERSION);
      x.setRequestHeader("X-App-Brand", "galaxy");
    }
    if (body) x.setRequestHeader("Content-Type", "application/json");
    x.onload = function () {
      var data = null;
      try { data = JSON.parse(x.responseText); } catch (e) {}
      cb(x.status, data);
    };
    x.onerror = function () { cb(-1, null); };
    x.ontimeout = function () { cb(-2, null); };
    x.send(body ? JSON.stringify(body) : null);
  }
  function req(method, path, body, cb, timeoutMs) { xhr(method, PANEL + path, body, cb, timeoutMs, true); }

  // ------------------------------------------------------------ Eta
  var state = {
    registered: false,
    plSig: "",
    cfg: {},
    pl: null,        // playlist panel la (id pou relè a)
    live: null,      // {server,alt,formats,user,pass}
    cats: [],        // gwoup chanèl yo [{id,name}]
    chs: [],         // tout chanèl yo
    byCat: {},       // id gwoup → [chanèl]
    focus: "cats",   // cats | chans | video | vod | detail
    catI: 0,
    chI: 0,
    playList: [],
    playI: -1,
    firstLoad: true
  };
  // Meni agoch la, menm jan ak app Fire Stick la
  var NAV = [
    { id: "search", name: "Search", icon: "🔍" },
    { id: "tv", name: "TV", icon: "📺" },
    { id: "movies", name: "Movies", icon: "🎬" },
    { id: "series", name: "Series", icon: "🎞️" },
    { id: "fav", name: "Favorites", icon: "⭐" },
    { id: "settings", name: "Settings", icon: "⚙️" }
  ];
  state.navI = 1; state.sec = "tv"; state.vcats = { movie: null, series: null };
  var TVX = 2; // gwoup chanèl yo kòmanse apre «★ Favorites» ak «All channels»
  /** Kolòn mitan an: gwoup chanèl (TV) oswa kategori fim/seri. */
  function menu() {
    if (state.sec === "tv") return [{ id: "_fav", name: "★ Favorites" }, { id: "_all", name: "All channels" }].concat(state.cats);
    if (state.sec === "movies") return state.vcats.movie || [];
    if (state.sec === "series") return state.vcats.series || [];
    return [];
  }
  function curMenu() { return menu()[state.catI] || null; }

  $("macLbl").textContent = me.mac;
  $("keyLbl").textContent = me.key;

  function show(screen) {
    $("act").className = screen === "act" ? "" : "hidden";
    $("browse").className = screen === "browse" ? "" : "hidden";
    $("detail").className = screen === "detail" ? "" : "hidden";
    var v = screen === "video" || screen === "vod";
    $("video").className = v ? "" : screen === "browse" && previewing ? "pv" : "hidden";
    if (!v) { $("osd").className = "hidden"; $("err").className = "hidden"; $("vosd").className = "hidden"; }
    GxGfx.screen(screen === "vod" ? "vod" : screen);
  }

  // ------------------------------------------------------------ Panel la
  function register(done) {
    req("POST", "/devices/register", {
      deviceId: me.mac, mac: me.mac, deviceKey: me.key,
      model: "LG webOS TV", androidVersion: "webOS", appVersion: VERSION
    }, function (code) {
      if (code >= 200 && code < 300) state.registered = true;
      else if (code === 409) $("actMsg").textContent = "This MAC is already used with another Device Key. Contact customer service.";
      done();
    });
  }

  // Konfig la: touswit lè panel la di gen chanjman (koneksyon dirèk la anba a), epi chak 30 s kòm sekou
  var cfgBusy = false, cfgAgain = false, pollT = null;
  function fetchConfig() {
    if (cfgBusy) { cfgAgain = true; return; }
    cfgBusy = true;
    req("GET", "/devices/" + encodeURIComponent(me.mac) + "/config", null, function (code, cfg) {
      cfgBusy = false;
      if (code === 200 && cfg) onConfig(cfg);
      else if (!state.live) $("actMsg").textContent = "Can't reach the panel. Retrying…";
      if (cfgAgain) { cfgAgain = false; fetchConfig(); }
    });
  }
  function poll() {
    clearTimeout(pollT);
    var go = function () {
      fetchConfig();
      if (!listening) listen();
      pollT = setTimeout(poll, state.live ? 30000 : 15000);
    };
    if (!state.registered) register(go); else go();
  }

  // ------------------------------------------------------------ Koneksyon dirèk ak panel la (menm jan ak Fire Stick yo)
  // Panel la kenbe demann sa a louvri epi l reponn li touswit lè l gen yon chanjman oswa yon kòmand pou TV a.
  // TV a konfime sa l resevwa (ack): si yon repons pèdi an wout, panel la voye l ankò.
  var listening = false, lastAck = "", seen = [];
  function listen() {
    listening = true;
    req("GET", "/devices/" + encodeURIComponent(me.mac) + "/commands?wait=20&ack=" + encodeURIComponent(lastAck), null, function (code, d) {
      if (code !== 200 || !d) { setTimeout(listen, 2000); return; }
      var cmds = d.commands || [], i, list = [];
      for (i = 0; i < cmds.length; i++) list.push(cmds[i].id || "");
      if (cmds.length) lastAck = list.join(",");
      for (i = 0; i < cmds.length; i++) {
        var c = cmds[i];
        if (c.id && seen.indexOf(c.id) >= 0) continue;
        if (c.id) { seen.push(c.id); if (seen.length > 200) seen.shift(); }
        try { onCommand(c); } catch (e) {}
      }
      listen();
    }, 32000);
  }
  function onCommand(c) {
    var t = c.type;
    if (GxGfx.command(c)) return; // snipe, koupi piblisite
    if (t === "sync" || t === "refresh") fetchConfig();
    else if (t === "reload") { state.plSig = ""; fetchConfig(); }
    else if (t === "restart") { setTimeout(function () { location.reload(); }, 300); }
    else if (t === "logout") { state.plSig = ""; state.live = null; stopVideo(); show("act"); fetchConfig(); }
    else if (t === "message" && (c.text || c.imageUrl)) GxGfx.message("Message", c.text || "", c.imageUrl);
    else if (t === "channel" && c.channelId) playById(c.channelId);
  }

  function onConfig(cfg) {
    var pls = cfg.playlists || [];
    var st = String(cfg.status || "");
    var ok = pls.length > 0 && st !== "blocked" && st !== "expired" && st !== "maintenance";
    if (!ok) {
      state.plSig = ""; state.live = null;
      stopVideo(); show("act");
      var msg = "Waiting for activation. Give the MAC address and Device Key to customer service.";
      if (st === "blocked") msg = "This TV is blocked. Contact customer service.";
      if (st === "expired") msg = "Your subscription has expired. Contact customer service to renew.";
      if (st === "maintenance") msg = cfg.statusMessage || "Service is under maintenance. Please try again later.";
      $("actMsg").textContent = msg;
      return;
    }
    state.cfg = cfg; state.pl = pls[0];
    GxGfx.config(cfg); // ticker, logo, piblisite, mesaj… (gfx.js)
    // Panel la chanje fim/seri kache oswa non yo: rechaje lis fim ak seri yo
    var vsig = JSON.stringify([cfg.hiddenVod, cfg.vodNames, cfg.vodCatNames, cfg.blockedCats, cfg.forceHideAdult]);
    if (vsig !== state.vodSig) { if (state.vodSig !== undefined) { vodCache = {}; state.vcats = { movie: null, series: null }; search.all = null; vod.stack = []; } state.vodSig = vsig; }
    // Rechaje lis la sèlman si playlist la oswa chanèl/gwoup kache yo chanje
    var sig = JSON.stringify([pls[0].server, pls[0].username, cfg.hiddenChannels, cfg.hiddenCategories, cfg.categoryNames, cfg.channelNames, cfg.channelNumbering]);
    if (sig !== state.plSig) {
      if (sig.split('"')[1] !== state.plSig.split('"')[1]) vodCache = {};
      state.plSig = sig;
      loadChannels();
    }
  }

  function loadChannels() {
    if (state.focus !== "video" && state.focus !== "vod" && state.focus !== "detail") show("browse");
    $("listMsg").textContent = "Loading channels…";
    req("GET", "/devices/" + encodeURIComponent(me.mac) + "/live", null, function (code, d) {
      if (code !== 200 || !d) {
        $("listMsg").textContent = "Could not load the channels (" + (d && d.error ? d.error : "code " + code) + "). Retrying…";
        state.plSig = "";
        return;
      }
      state.live = d.live;
      state.cats = d.cats || [];
      state.chs = d.chs || [];
      state.byCat = {};
      for (var i = 0; i < state.chs.length; i++) {
        var c = state.chs[i];
        c.kind = "ch";
        (state.byCat[c.c] = state.byCat[c.c] || []).push(c);
      }
      state.cats = state.cats.filter(function (c) { return state.byCat[c.id]; });
      $("listMsg").textContent = "";
      if (state.firstLoad) {
        state.firstLoad = false;
        // Ouvri sou premye gwoup chanèl la, epi rekòmanse dènye chanèl kliyan an t ap gade a
        state.catI = 1; // All channels
        var last = store("last");
        if (last && playById(last, true)) return;
      }
      if (state.sec === "tv" && state.catI >= menu().length) state.catI = 1;
      state.chI = Math.min(state.chI, Math.max(0, curList().length - 1));
      render();
    }, 60000);
  }

  // ------------------------------------------------------------ API founisè a (dirèk, oswa pa relè panel la si rezo TV a bloke l)
  var direct = null; // null = poko konnen, true/false apre premye eseye a
  function xt(params, cb) {
    var L = state.live; if (!L) { cb(null); return; }
    var q = "", k;
    for (k in params) if (params.hasOwnProperty(k)) q += "&" + k + "=" + encodeURIComponent(params[k]);
    var relay = function () {
      req("GET", "/devices/" + encodeURIComponent(me.mac) + "/xtream?pl=" + encodeURIComponent(state.pl ? state.pl.id : "") + q, null, function (code, d) { cb(code === 200 ? d : null); }, 45000);
    };
    if (direct === false) { relay(); return; }
    xhr("GET", L.server + "/player_api.php?username=" + encodeURIComponent(L.user) + "&password=" + encodeURIComponent(L.pass) + q, null, function (code, d) {
      if (code === 200 && d) { direct = true; cb(d); return; }
      if (direct === null && code <= 0) direct = false;
      relay();
    }, 30000);
  }

  // ------------------------------------------------------------ Gid TV (pwogram kounye a ak apre)
  var epg = {}, epgWait = {};
  function b64(s) {
    try { return decodeURIComponent(escape(atob(String(s || "")))); } catch (e) { try { return atob(String(s || "")); } catch (e2) { return String(s || ""); } }
  }
  function epgFor(id, cb) {
    var e = epg[id];
    if (e && Date.now() - e.at < 300000 && (!e.list[0] || e.list[0].end * 1000 > Date.now())) { cb(e.list); return; }
    if (epgWait[id]) { epgWait[id].push(cb); return; }
    epgWait[id] = [cb];
    xt({ action: "get_short_epg", stream_id: id, limit: 3 }, function (d) {
      var arr = d && d.epg_listings ? d.epg_listings : [], now = Date.now() / 1000, list = [];
      for (var i = 0; i < arr.length; i++) {
        var p = arr[i], s = Number(p.start_timestamp) || Date.parse(String(p.start).replace(" ", "T")) / 1000, en = Number(p.stop_timestamp) || Date.parse(String(p.end || p.stop).replace(" ", "T")) / 1000;
        if (en && en < now) continue;
        list.push({ title: b64(p.title), desc: b64(p.description), start: s, end: en });
      }
      epg[id] = { at: Date.now(), list: list };
      var w = epgWait[id]; delete epgWait[id];
      for (var j = 0; j < w.length; j++) w[j](list);
    });
  }
  function hm(t) {
    var d = new Date(t * 1000), h = d.getHours(), m = d.getMinutes();
    return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + " " + (h >= 12 ? "PM" : "AM");
  }
  function noInfo() { return state.cfg.epgNoInfo || "No program information"; }

  // ------------------------------------------------------------ Favori
  var favs = store("favs") || [];
  function isFav(id) { return favs.indexOf(id) >= 0; }
  function toggleFav(c) {
    if (!c || c.kind !== "ch") return;
    var i = favs.indexOf(c.id);
    if (i >= 0) favs.splice(i, 1); else favs.push(c.id);
    store("favs", favs);
    toast(i >= 0 ? "Removed from favorites" : "★ Added to favorites");
  }
  var toastT = null;
  function toast(t) {
    var e = $("toast"); e.textContent = t; e.className = "";
    clearTimeout(toastT); toastT = setTimeout(function () { e.className = "hidden"; }, 2200);
  }

  // ------------------------------------------------------------ Fim ak seri
  var vodCache = {}, vod = { stack: [] }; // stack: [{title, items, i}]
  var ADULT = /(xxx|porn|adult(?!\s*swim)|adulte|adulto|18\s*\+|\+\s*18)/i;
  function vodBlocked(kind, name) {
    var bc = state.cfg.blockedCats || {}, list = (kind === "movie" ? bc.movies : bc.series) || [], n = String(name || "").trim().toUpperCase();
    for (var i = 0; i < list.length; i++) if (String(list[i]).trim().toUpperCase() === n) return true;
    return !!state.cfg.forceHideAdult && ADULT.test(n);
  }
  function vodCats(kind, cb) {
    var k = kind + ":cats";
    if (vodCache[k]) { cb(vodCache[k]); return; }
    xt({ action: kind === "movie" ? "get_vod_categories" : "get_series_categories" }, function (d) {
      // Editè «Fim & Seri» panel la: non kategori chanje (kle: non orijinal an majiskil)
      var cn = (state.cfg.vodCatNames || {})[kind === "movie" ? "movies" : "series"] || {};
      var out = (d && d.length ? d : []).filter(function (c) { return !vodBlocked(kind, c.category_name); })
        .map(function (c) { return { kind: "vcat", vk: kind, id: c.category_id, name: cn[String(c.category_name || "").trim().toUpperCase()] || c.category_name }; });
      if (d) vodCache[k] = out;
      cb(out);
    });
  }
  function vodItems(kind, catId, cb) {
    var k = kind + ":" + catId;
    if (vodCache[k]) { cb(vodCache[k]); return; }
    var p = { action: kind === "movie" ? "get_vod_streams" : "get_series" };
    if (catId !== "") p.category_id = catId;
    xt(p, function (d) {
      // Editè «Fim & Seri» panel la: fim/seri kache pa id, non chanje pa id
      var kk = kind === "movie" ? "movies" : "series", hid = {}, hl = (state.cfg.hiddenVod || {})[kk] || [], nm = (state.cfg.vodNames || {})[kk] || {};
      for (var h = 0; h < hl.length; h++) hid[hl[h]] = 1;
      var out = (d && d.length ? d : []).filter(function (v) { return !hid[kind === "movie" ? v.stream_id : v.series_id]; }).map(function (v) {
        var id = kind === "movie" ? v.stream_id : v.series_id;
        if (nm[id]) v = { stream_id: v.stream_id, series_id: v.series_id, name: nm[id], stream_icon: v.stream_icon, cover: v.cover, container_extension: v.container_extension, rating: v.rating, plot: v.plot, category_id: v.category_id };
        return kind === "movie"
          ? { kind: "movie", id: v.stream_id, name: v.name, icon: v.stream_icon, ext: v.container_extension || "mp4", rating: v.rating, cat: v.category_id }
          : { kind: "series", id: v.series_id, name: v.name, icon: v.cover, rating: v.rating, plot: v.plot, cat: v.category_id };
      });
      if (d) vodCache[k] = out;
      cb(out);
    });
  }
  /** Kategori fim oswa seri yo (kolòn mitan an), epi afich premye kategori a. */
  function loadVodCats(kind) {
    if (state.vcats[kind]) { loadVodItems(); return; }
    $("listMsg").textContent = "Loading…";
    vodCats(kind, function (cats) {
      state.vcats[kind] = cats;
      $("listMsg").textContent = cats.length ? "" : "Nothing available.";
      render(); loadVodItems();
    });
  }
  var viT = null;
  /** Afich kategori ki chwazi a (yon ti tan apre remòt la kanpe, pou pa chaje chak kategori w pase sou li). */
  function loadVodItems() {
    clearTimeout(viT);
    var kind = state.sec === "movies" ? "movie" : state.sec === "series" ? "series" : "";
    var m = curMenu(); if (!kind || !m) return;
    if (vodCache[kind + ":" + m.id]) { $("listMsg").textContent = ""; render(); return; }
    $("listMsg").textContent = "Loading…";
    viT = setTimeout(function () {
      vodItems(kind, m.id, function (items) {
        if (curMenu() !== m) return;
        $("listMsg").textContent = items.length ? "" : "Nothing in this category.";
        render();
      });
    }, 350);
  }
  function pushVod(title, items) { vod.stack.push({ title: title, items: items, i: state.chI }); state.chI = 0; render(); }
  function openVodItem(it) {
    if (it.kind === "series") {
      $("listMsg").textContent = "Loading…";
      xt({ action: "get_series_info", series_id: it.id }, function (d) {
        $("listMsg").textContent = "";
        var eps = d && d.episodes ? d.episodes : {}, seasons = [], k;
        for (k in eps) if (eps.hasOwnProperty(k)) seasons.push({ kind: "season", name: "Season " + k, n: k, icon: it.icon,
          eps: (eps[k] || []).map(function (e) {
            var inf = e.info || {};
            return { kind: "ep", id: e.id, name: "E" + (e.episode_num || "") + "  " + (e.title || ""), title: it.name + " · S" + k + "E" + (e.episode_num || ""), ext: e.container_extension || "mp4",
              icon: inf.movie_image || it.icon, plot: inf.plot || "", dur: inf.duration || "" };
          }) });
        seasons.sort(function (a, b) { return Number(a.n) - Number(b.n); });
        pushVod(String(it.name), seasons);
      });
    } else if (it.kind === "season") pushVod(vod.stack[vod.stack.length - 1].title + " · " + it.name, it.eps);
    else if (it.kind === "movie" || it.kind === "ep") openDetail(it);
  }

  // Fich fim lan / epizòd la: afich, rezime, bouton Gade / Kontinye / Rekòmanse
  var det = { it: null, btns: [], i: 0 };
  function openDetail(it) {
    det.it = it; det.i = 0;
    var pos = store("pos_" + it.kind + it.id) || 0;
    det.btns = pos > 60 ? [{ t: "▶  Resume " + clockOf(pos), a: "resume" }, { t: "⟲  Start over", a: "start" }] : [{ t: "▶  Play", a: "start" }];
    $("dTitle").textContent = it.title || it.name;
    $("dPoster").src = it.icon || "logo.png";
    $("dPlot").textContent = it.plot || "";
    $("dMeta").textContent = (it.rating ? "★ " + it.rating + "   " : "") + (it.dur || "");
    state.focus = "detail"; show("detail"); drawDetail();
    if (it.kind === "movie" && !it.infoLoaded) {
      xt({ action: "get_vod_info", vod_id: it.id }, function (d) {
        var inf = d && d.info ? d.info : {};
        it.infoLoaded = true; it.plot = inf.plot || inf.description || ""; it.dur = inf.duration || ""; it.rating = it.rating || inf.rating;
        if (inf.cover_big || inf.movie_image) it.icon = it.icon || inf.cover_big || inf.movie_image;
        if (det.it === it && state.focus === "detail") { $("dPlot").textContent = it.plot; $("dMeta").textContent = (it.rating ? "★ " + it.rating + "   " : "") + (inf.genre ? inf.genre + "   " : "") + (it.dur || ""); }
      });
    }
  }
  function drawDetail() {
    var h = "";
    for (var i = 0; i < det.btns.length; i++) h += '<div class="btn' + (i === det.i ? " sel" : "") + '">' + esc(det.btns[i].t) + "</div>";
    $("dBtns").innerHTML = h;
  }
  function clockOf(s) {
    s = Math.floor(s); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (ss < 10 ? "0" : "") + ss;
  }

  // Lektè fim / epizòd
  var vp = { it: null, saveT: null, osdT: null };
  function playVod(it, from) {
    var L = state.live; if (!L) return;
    vp.it = it;
    stopVideo();
    state.focus = "vod"; show("vod");
    var url = L.server + "/" + (it.kind === "movie" ? "movie" : "series") + "/" + encodeURIComponent(L.user) + "/" + encodeURIComponent(L.pass) + "/" + it.id + "." + (it.ext || "mp4");
    video.src = url;
    var seekTo = from || 0;
    var onMeta = function () { video.removeEventListener("loadedmetadata", onMeta); if (seekTo > 0) try { video.currentTime = seekTo; } catch (e) {} };
    video.addEventListener("loadedmetadata", onMeta);
    try { var p = video.play(); if (p && p.catch) p.catch(function () {}); } catch (e2) {}
    clearInterval(vp.saveT);
    vp.saveT = setInterval(saveVodPos, 10000);
    vodOsd();
    sendStatus();
  }
  function saveVodPos() {
    if (!vp.it || state.focus !== "vod") return;
    var t = video.currentTime || 0, d = video.duration || 0;
    store("pos_" + vp.it.kind + vp.it.id, d && t > d - 120 ? 0 : t); // fini = rekòmanse depi kòmansman pwochen fwa
  }
  function vodOsd() {
    $("vTitle").textContent = vp.it ? (vp.it.title || vp.it.name) : "";
    var draw = function () {
      var t = video.currentTime || 0, d = video.duration || 0;
      $("vTime").textContent = clockOf(t) + (d && isFinite(d) ? " / " + clockOf(d) : "") + (video.paused ? "   ❚❚" : "");
      $("vBar").style.width = d && isFinite(d) ? Math.min(100, t / d * 100) + "%" : "0";
    };
    draw();
    $("vosd").className = "";
    clearInterval(vp.osdI); vp.osdI = setInterval(draw, 500);
    clearTimeout(vp.osdT); vp.osdT = setTimeout(function () { if (!video.paused) { $("vosd").className = "hidden"; clearInterval(vp.osdI); } }, 4000);
  }
  function stopVod() {
    saveVodPos(); clearInterval(vp.saveT); clearInterval(vp.osdI);
    stopVideo();
    state.focus = "detail"; show("detail");
    if (det.it) openDetail(det.it);
    sendStatus();
  }

  // ------------------------------------------------------------ Paj prensipal la: meni | gwoup | preview + gid TV / afich
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (m) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]; }); }
  function win(i, n, rows, before) { return Math.max(0, Math.min(i - before, n - rows)); }

  var search = { q: "", res: [], all: null };
  /** Sa ki adwat la, selon seksyon an ak gwoup ki chwazi a. */
  function curList() {
    if (state.sec === "search") return [{ kind: "input", name: search.q ? "🔍  " + search.q : "🔍  Type to search…" }].concat(search.res);
    if (state.sec === "movies" || state.sec === "series") {
      var top = vod.stack[vod.stack.length - 1]; if (top) return top.items;
      var m = curMenu(); return (m && vodCache[(state.sec === "movies" ? "movie" : "series") + ":" + m.id]) || [];
    }
    if (state.sec !== "tv") return [];
    var m2 = curMenu(); if (!m2) return [];
    if (m2.id === "_fav") return state.chs.filter(function (c) { return isFav(c.id); });
    if (m2.id === "_all") return state.chs;
    return state.byCat[m2.id] || [];
  }
  /** Kijan pou montre lis la: gid TV (chanèl), afich (fim/seri) oswa liy (sezon, epizòd, rechèch). */
  function view(list) {
    if (state.sec === "tv") return "epg";
    if (state.sec === "search" || state.sec === "settings") return "rows";
    return list.length && (list[0].kind === "movie" || list[0].kind === "series") ? "grid" : "rows";
  }

  function render() {
    var list = curList();
    if (state.focus === "chans") state.chI = Math.max(0, Math.min(state.chI, list.length - 1));
    // Lè w nan lis chanèl yo, meni an ak gwoup yo kache: preview la ak gid la pran tout ekran an (menm jan ak Fire Stick la)
    document.body.className = state.sec === "tv" && state.focus === "chans" ? "wide" : "";
    renderNav(); renderCats(); renderRight(list);
  }
  function renderNav() {
    var h = "";
    for (var i = 0; i < NAV.length; i++) h += '<div class="nv' + (i === state.navI ? " sel" : "") + '"><i>' + NAV[i].icon + "</i>" + esc(NAV[i].name) + "</div>";
    $("navList").innerHTML = h;
    $("navList").className = state.focus === "nav" ? "focus" : "";
  }
  function renderCats() {
    var el = $("cats"), list = menu(), n = list.length, R = 13, s = win(state.catI, n, R, 5), h = "";
    for (var i = s; i < Math.min(n, s + R); i++) h += '<div class="tile' + (i === state.catI ? " sel" : "") + '">' + esc(list[i].name) + "</div>";
    el.innerHTML = h;
    el.className = state.focus === "cats" ? "focus" : "";
  }
  var epgT = null;
  function renderRight(list) {
    var tv = state.sec === "tv", g = $("grid"), v = view(list);
    $("pvBox").className = tv ? "" : "hidden";
    $("pvInfo").className = tv ? "" : "hidden";
    g.className = (tv ? "" : "full") + (state.focus === "chans" ? " focus" : "");
    if (state.sec === "settings") { g.innerHTML = settingsHtml(); return; }
    if (v === "epg") { g.innerHTML = epgHtml(list); renderInfo(list[state.chI]); }
    else if (v === "grid") g.innerHTML = posterHtml(list);
    else g.innerHTML = rowsHtml(list);
    if (tv && !list.length && !$("listMsg").textContent) $("listMsg").textContent = curMenu() && curMenu().id === "_fav" ? "No favorites yet. Press the YELLOW button on a channel to add it." : "";
    else if (list.length && /^No favorites/.test($("listMsg").textContent)) $("listMsg").textContent = "";
    // Gid la pou chanèl ki parèt yo (yon ti tan apre remòt la kanpe)
    if (v === "epg") {
      clearTimeout(epgT);
      var s = win(state.chI, list.length, EROWS, 3);
      epgT = setTimeout(function () {
        for (var j = s; j < Math.min(list.length, s + EROWS); j++) if (!epg[list[j].id]) epgFor(list[j].id, function () { renderSoon(); });
      }, 400);
    }
  }
  var rcT = null;
  function renderSoon() { clearTimeout(rcT); rcT = setTimeout(function () { if ($("browse").className !== "hidden") render(); }, 150); }

  // Gid TV a: 1 è 30 sou lajè a, ak yon liy pou lè kounye a
  var EROWS = 8, SPAN = 5400, PW = 922;
  function epgHtml(list) {
    PW = document.body.className === "wide" ? 1612 : 922;
    var now = Date.now() / 1000, t0 = Math.floor(now / 1800) * 1800, n = list.length, s = win(state.chI, n, EROWS, 3);
    var d = new Date(), DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var h = '<div class="gh">' + DAYS[d.getDay()] + " " + d.getDate() + " " + MON[d.getMonth()];
    for (var k = 0; k < 3; k++) h += '<span style="left:' + (248 + k * PW / 3) + 'px">' + hm(t0 + k * 1800) + "</span>";
    h += "</div>";
    for (var i = s; i < Math.min(n, s + EROWS); i++) {
      var c = list[i], e = epg[c.id], pg = "";
      var progs = e ? e.list.filter(function (p) { return p.end > t0 && p.start < t0 + SPAN; }) : [];
      for (var j = 0; j < progs.length; j++) {
        var p = progs[j], l = Math.max(0, (p.start - t0) / SPAN * PW), r = Math.min(PW, (p.end - t0) / SPAN * PW);
        pg += '<div class="pg' + (p.start <= now && p.end > now ? " now" : "") + '" style="left:' + l + "px;width:" + Math.max(0, r - l) + 'px">' + esc(p.title) + "</div>";
      }
      if (!progs.length) pg = '<div class="pg" style="left:0;width:' + PW + 'px">' + esc(e ? noInfo() : "…") + "</div>";
      h += '<div class="gr' + (i === state.chI ? " sel" : "") + '"><div class="gc"><span class="n">' + c.n + "</span>" +
        (c.icon ? '<img src="' + esc(c.icon) + '" alt="" onerror="this.style.visibility=\'hidden\'">' : "") +
        '<span class="t">' + (isFav(c.id) ? "★ " : "") + esc(c.name) + '</span></div><div class="gp">' + pg + "</div></div>";
    }
    if (n) h += '<div class="nowline" style="left:' + (248 + (now - t0) / SPAN * PW) + 'px"></div>';
    return h;
  }
  /** Anlè adwat: chanèl ki chwazi a ak pwogram k ap pase a. */
  function renderInfo(c) {
    if (!c) { $("piCh").textContent = ""; $("piTitle").textContent = ""; $("piTime").textContent = ""; $("piDesc").textContent = ""; return; }
    var e = epg[c.id], p = e && e.list[0];
    $("piCh").textContent = c.n + "  " + c.name;
    $("piTitle").textContent = p ? p.title : (e ? noInfo() : "");
    $("piTime").textContent = p ? hm(p.start) + " – " + hm(p.end) + (e.list[1] ? "   ·   Next: " + e.list[1].title : "") : "";
    $("piDesc").textContent = p ? p.desc : "";
  }
  var GC = 5, GR = 3;
  function posterHtml(list) {
    var n = list.length, r0 = Math.max(0, Math.min(Math.floor(state.chI / GC) - 1, Math.ceil(n / GC) - GR)), h = "", m = curMenu();
    h += '<div class="gtitle">' + esc(m ? m.name : "") + '</div><div class="posters">';
    for (var i = r0 * GC; i < Math.min(n, (r0 + GR) * GC); i++) {
      var it = list[i];
      h += '<div class="pc' + (i === state.chI ? " sel" : "") + '"><div class="im" style="background-image:url(\'' + esc(String(it.icon || "").replace(/'/g, "%27")) + '\')">' +
        (it.rating ? "<b>★ " + esc(it.rating) + "</b>" : "") + '</div><div class="tt">' + esc(it.name) + "</div></div>";
    }
    return h + "</div>";
  }
  var LROWS = 12;
  function rowsHtml(list) {
    var n = list.length, s = win(state.chI, n, LROWS, 5), h = "", top = vod.stack[vod.stack.length - 1];
    if (top && state.sec !== "search") h += '<div class="gtitle">' + esc(top.title) + "</div>";
    for (var i = s; i < Math.min(n, s + LROWS); i++) {
      var c = list[i], sub = c.kind === "season" ? c.eps.length + " episodes" : c.kind === "movie" ? "Movie" : c.kind === "series" ? "Series" : c.kind === "ch" && epg[c.id] && epg[c.id].list[0] ? epg[c.id].list[0].title : "";
      h += '<div class="row' + (i === state.chI ? " sel" : "") + '">' + (c.kind === "ch" ? '<span class="n">' + c.n + "</span>" : "") +
        (c.icon && c.kind !== "input" ? '<img src="' + esc(c.icon) + '" alt="" onerror="this.style.visibility=\'hidden\'">' : "") +
        '<span class="t">' + esc(c.name) + "</span>" + (sub ? '<span class="s">' + esc(sub) + "</span>" : "") + "</div>";
    }
    return h;
  }
  function settingsHtml() {
    return '<div class="gtitle">Settings</div><div class="card">MAC address: <b>' + esc(me.mac) + "</b><br>Device key: <b>" + esc(me.key) + "</b><br>App version: <b>" + VERSION +
      "</b><br>Channels: <b>" + state.chs.length + "</b><br>Playback: <b>" + esc(goodMode || "auto") + "</b></div>";
  }

  // Preview: chanèl ki chwazi a jwe nan ti ekran an anlè a (apre 1 segonn), menm jan ak Fire Stick la
  var pvT = null, previewing = false;
  function schedulePreview() {
    clearTimeout(pvT);
    if (state.sec !== "tv" || state.focus !== "chans") return;
    var list = curList(), c = list[state.chI]; if (!c) return;
    pvT = setTimeout(function () {
      if (state.focus !== "chans" || curList()[state.chI] !== c) return;
      if (previewing && state.playList[state.playI] === c) return;
      state.playList = list; previewing = true; play(state.chI, false, true);
    }, 900);
  }
  function stopPreview() { document.body.className = ""; clearTimeout(pvT); if (previewing) { previewing = false; stopVideo(); $("err").className = "hidden"; show("browse"); sendStatus(); } }

  // ------------------------------------------------------------ Rechèch
  var sT = null;
  function openSearch() {
    var inp = $("q");
    inp.value = search.q; inp.className = "";
    setTimeout(function () { inp.focus(); }, 50); // klavye TV LG a parèt
  }
  $("q").addEventListener("input", function () { clearTimeout(sT); sT = setTimeout(runSearch, 400); });
  $("q").addEventListener("keydown", function (e) {
    var k = e.keyCode;
    if (k === 13 || k === 461 || k === 27 || k === 40 || k === 38) { e.stopPropagation(); e.preventDefault(); closeSearch(); }
  });
  $("q").addEventListener("blur", function () { setTimeout(closeSearch, 100); });
  function closeSearch() {
    var inp = $("q"); if (inp.className === "hidden") return;
    inp.blur(); inp.className = "hidden"; runSearch(); render();
  }
  function runSearch() {
    search.q = String($("q").value || "").trim();
    var q = search.q.toLowerCase(), out = [];
    if (q.length >= 2) {
      for (var i = 0; i < state.chs.length && out.length < 200; i++) if (String(state.chs[i].name).toLowerCase().indexOf(q) >= 0) out.push(state.chs[i]);
      var add = function (list) { for (var j = 0; j < list.length && out.length < 400; j++) if (String(list[j].name).toLowerCase().indexOf(q) >= 0) out.push(list[j]); };
      if (search.all) { add(search.all.movie); add(search.all.series); }
      else if (!search.loading) {
        // Premye rechèch: chèche tout fim ak seri yo yon fwa (pa kategori bloke yo)
        search.loading = true;
        vodCats("movie", function (mc) { vodCats("series", function (sc) {
          var okM = {}, okS = {}, i2;
          for (i2 = 0; i2 < mc.length; i2++) okM[mc[i2].id] = 1;
          for (i2 = 0; i2 < sc.length; i2++) okS[sc[i2].id] = 1;
          vodItems("movie", "", function (m) { vodItems("series", "", function (s) {
            search.all = { movie: m.filter(function (x) { return okM[x.cat]; }), series: s.filter(function (x) { return okS[x.cat]; }) };
            search.loading = false; runSearch();
          }); });
        }); });
      }
    }
    search.res = out;
    if (state.sec === "search") { state.chI = Math.min(state.chI, out.length); render(); }
  }

  // ------------------------------------------------------------ Gade chanèl
  var video = $("video"), osdT = null;

  /*
   * Fason pou jwe chanèl la, youn apre lòt (sou sèvè playlist la, epi sou sèvè videyo founisè a si l diferan):
   *  1. HLS (.m3u8) ak lektè TV a, ak tip la endike (webOS bezwen l)
   *  2. HLS ak hls.js (si TV a pa li HLS li menm)
   *  3. MPEG-TS (.ts) ak mpegts.js (menm fòma ak Fire Stick yo)
   *  4. MPEG-TS ak lektè TV a
   * Si youn pa bay imaj nan 12 s oswa li bay yon erè, app la eseye pwochen an, epi l ekri rezon yo.
   * Fason ki mache a sonje pou pwochen chanèl yo (chanjman pi rapid).
   */
  var tries = [], tryI = 0, stallT = null, lastErr = "", token = 0, hls = null, mp = null, goodMode = store("mode");
  function candidates(c) {
    var L = state.live, out = [], i, U = encodeURIComponent(L.user), P = encodeURIComponent(L.pass);
    // Sèvè yo: sèvè playlist la, sèvè videyo founisè a (alt), epi adrès HTTPS founisè a (routè ki bloke IPTV pa wè anndan HTTPS)
    var bases = [{ b: L.server, t: "" }];
    if (L.alt && L.alt !== L.server) bases.push({ b: L.alt, t: " alt" });
    if (L.ssl && L.ssl !== L.server && L.ssl !== L.alt) bases.push({ b: L.ssl, t: " https" });
    var tsFirst = (L.formats || []).length && (L.formats || []).indexOf("m3u8") < 0;
    for (i = 0; i < bases.length; i++) {
      var B = bases[i].b, t = bases[i].t, u = B + "/live/" + U + "/" + P + "/" + c.id, s = B + "/" + U + "/" + P + "/" + c.id;
      var hlsTries = [{ mode: "native", url: u + ".m3u8", type: "application/vnd.apple.mpegurl", label: "m3u8" + t },
                      { mode: "hlsjs", url: u + ".m3u8", label: "hls.js" + t }];
      var tsTries = [{ mode: "mpegts", url: u + ".ts", label: "mpegts.js" + t },
                     { mode: "native", url: u + ".ts", type: "video/mp2t", label: "ts" + t }];
      // Lyen kout la (san /live/ ni .ts): menm chanèl la, men kèk routè (Xfinity/Cox "Advanced Security") bloke sèlman fòm /live/ la
      var shortTries = [{ mode: "mpegts", url: s, label: "mpegts.js short" + t },
                        { mode: "native", url: s, type: "video/mp2t", label: "ts short" + t },
                        { mode: "hlsjs", url: s + ".m3u8", label: "hls.js short" + t }];
      out = out.concat(tsFirst ? tsTries.concat(hlsTries) : hlsTries.concat(tsTries), shortTries);
    }
    // Dènye chans lan: chanèl la pase pa panel la an HTTPS («VPN» app la) — routè ki bloke /live/ (Xfinity/Cox) pa wè anndan
    var relay = PANEL + "/devices/" + encodeURIComponent(me.mac) + "/stream/" + c.id + "?k=" + encodeURIComponent(me.key);
    out.push({ mode: "mpegts", url: relay, label: "panel" }, { mode: "native", url: relay, type: "video/mp2t", label: "panel ts" });
    if (goodMode) out.sort(function (a, b) { return (b.label === goodMode) - (a.label === goodMode); });
    return out;
  }

  function play(i, fromList, pv) {
    var list = state.playList;
    if (!state.live || i < 0 || i >= list.length) return;
    if (pv) {
      state.playI = i; store("last", list[i].id);
      tries = candidates(list[i]); tryI = 0; lastErr = ""; playErr = "";
      $("err").className = "hidden"; show("browse"); startTry(); sendStatus();
      return;
    }
    previewing = false;
    if (fromList) {
      // Piblisite preroll panel la (si genyen), epi chanèl la
      state.focus = "video"; state.playI = i; show("video");
      GxGfx.preroll(function () { if (state.focus === "video") play(i); });
      return;
    }
    state.playI = i;
    store("last", list[i].id);
    GxGfx.channelChanged();
    tries = candidates(list[i]); tryI = 0; lastErr = ""; playErr = "";
    $("err").className = "hidden";
    state.focus = "video";
    show("video");
    startTry();
    showOsd();
    sendStatus();
  }
  /** Jwe yon chanèl pa id (dènye chanèl la, kòmand panel la). */
  function playById(id, fromList) {
    id = Number(id);
    for (var i = 0; i < state.chs.length; i++) if (state.chs[i].id === id) return playCh(state.chs[i], fromList);
    return false;
  }
  function playCh(c, fromList) {
    var list = state.byCat[c.c] || [c];
    state.sec = "tv"; state.navI = 1;
    for (var k = 0; k < state.cats.length; k++) if (state.cats[k].id === c.c) state.catI = TVX + k;
    state.playList = list;
    var i = list.indexOf(c);
    state.chI = Math.max(0, i);
    play(Math.max(0, i), fromList);
    return true;
  }

  function clearEngines() {
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    if (mp) { try { mp.pause(); mp.unload(); mp.detachMediaElement(); mp.destroy(); } catch (e2) {} mp = null; }
    try { video.pause(); } catch (e3) {}
    while (video.firstChild) video.removeChild(video.firstChild);
    video.removeAttribute("src");
    try { video.load(); } catch (e4) {}
  }

  function startTry() {
    clearTimeout(stallT);
    clearEngines();
    var t = tries[tryI]; if (!t) return;
    var my = ++token;
    var fail = function (why) { if (my === token) nextTry(why); };
    if (t.mode === "hlsjs") {
      if (!(window.Hls && window.Hls.isSupported())) { fail("not available"); return; }
      hls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
      hls.on(window.Hls.Events.ERROR, function (ev, d) {
        if (d && d.fatal) fail(d.type + " " + d.details + (d.response && d.response.code ? " HTTP " + d.response.code : "") + peek(d.networkDetails));
      });
      hls.loadSource(t.url);
      hls.attachMedia(video);
    } else if (t.mode === "mpegts") {
      if (!(window.mpegts && window.mpegts.getFeatureList().mseLivePlayback)) { fail("not available"); return; }
      mp = window.mpegts.createPlayer({ type: "mpegts", isLive: true, url: t.url }, { enableWorker: true, lazyLoad: false, liveBufferLatencyChasing: false });
      mp.on(window.mpegts.Events.ERROR, function (type, detail, info) {
        fail(type + " " + detail + (info && info.code ? " HTTP " + info.code : "") + (info && info.msg ? " " + info.msg : ""));
      });
      mp.attachMediaElement(video);
      mp.load();
    } else {
      var src = document.createElement("source");
      src.src = t.url; src.type = t.type;
      src.addEventListener("error", function () { fail("source error"); });
      video.appendChild(src);
      try { video.load(); } catch (e0) {}
    }
    try { var pr = video.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
    stallT = setTimeout(function () { fail("no picture after 12 s"); }, 12000);
  }

  /** Sa sèvè a voye vrèman (lè l di "200" men se pa videyo): kalite fichye a, kote l redirije, ak premye mo yo. */
  function peek(x) {
    try {
      if (!x || !x.getResponseHeader) return "";
      var t = String(x.responseText || "").replace(/\s+/g, " ").slice(0, 50);
      var u = String(x.responseURL || ""), host = u.replace(/^https?:\/\/([^\/]+).*$/, "$1");
      return " [" + (x.getResponseHeader("Content-Type") || "no type") + (host ? " · " + host : "") + " · \"" + t + "\"]";
    } catch (e) { return ""; }
  }

  // Sa panel la wè: erè ak chajman (paj Live TV a montre sa k ap pase vrèman sou TV a)
  var playErr = "", buffering = false, bufT = null;
  function setBuffering(on) {
    clearTimeout(bufT);
    if (on) bufT = setTimeout(function () { if (!buffering) { buffering = true; sendStatus(); } }, 3000);
    else if (buffering) { buffering = false; sendStatus(); }
  }
  video.addEventListener("waiting", function () { setBuffering(true); });

  var retryT = null;
  /** Ekran «difikilte teknik» la: logo Galaxy a ak mesaj la, sou tout ekran an (oswa nan ti ekran preview la). */
  function troubleScreen(msg) {
    var e = $("err");
    e.innerHTML = '<img src="logo.png" alt=""><div>' + esc(msg) + "</div>";
    e.className = "trouble" + (previewing && state.focus !== "video" ? " pv" : "");
  }

  function nextTry(why) {
    if (state.focus !== "video" && !previewing) return;
    clearTimeout(stallT);
    lastErr += (lastErr ? " · " : "") + (tries[tryI] ? tries[tryI].label : "?") + ": " + why;
    tryI++;
    // Routè a bloke (paj safebrowse/HTML olye de videyo): ale dirèk sou pasaj panel la, pa pèdi tan ak lòt yo
    // «Failed to fetch» = TV a pa ka li repons founisè a menm (CORS oswa koneksyon bloke): menm bagay
    if (/safebrowse|text\/html|Failed to fetch/i.test(why)) for (var j = tryI; j < tries.length; j++) if (tries[j].label === "panel") { tryI = j; break; }
    if (tryI < tries.length) { startTry(); return; }
    clearEngines();
    playErr = (/safebrowse/i.test(lastErr) ? "Router blocks live TV (Xfinity/Cox Advanced Security)" : "Channel not available: " + lastErr).slice(0, 190);
    buffering = false; sendStatus();
    // Menm ekran ak app Fire Stick la: logo a ak yon mesaj pou kliyan an (rezon teknik la ale nan panel la, paj Live TV)
    troubleScreen("We're sorry, we're experiencing technical difficulties with this channel. We're working to restore it.");
    // Panel la pa t ka jwenn chanèl la kay founisè a: mande l poukisa pou paj Live TV a ka montre rezon an
    var ch = state.playList[state.playI], my = token;
    if (ch && /panel/.test(lastErr)) req("GET", "/devices/" + encodeURIComponent(me.mac) + "/stream/" + ch.id + "?why=1&k=" + encodeURIComponent(me.key), null, function (code, d) {
      if (my !== token || !d || !d.tried) return;
      var w = d.tried.map(function (x) { return x.host + " " + x.path + " " + x.ua + ": " + x.why; }).join(" · ");
      playErr = ("Panel relay failed: " + w).slice(0, 190); sendStatus();
    }, 90000);
    // Eseye chanèl la ankò poukont li chak 30 s pandan kliyan an rete sou li
    clearTimeout(retryT);
    retryT = setTimeout(function () { if (my === token && (state.focus === "video" || previewing) && state.playList[state.playI] === ch) { tries = candidates(ch); tryI = 0; lastErr = ""; startTry(); } }, 30000);
  }

  video.addEventListener("error", function () {
    if (state.focus === "vod") { troubleScreen("We're sorry, we're experiencing technical difficulties with this video. We're working to restore it."); return; }
    if (hls || mp || !tries[tryI] || video.firstChild) return; // hls.js / mpegts.js / <source> bay pwòp erè yo
    var e = video.error, code = e ? e.code : 0;
    var names = { 1: "aborted", 2: "network", 3: "decode", 4: "format not supported" };
    nextTry("error " + code + " " + (names[code] || ""));
  });
  video.addEventListener("playing", function () {
    clearTimeout(stallT); $("err").className = "hidden";
    if (playErr) { playErr = ""; sendStatus(); }
    setBuffering(false);
    if ((state.focus === "video" || previewing) && tries[tryI] && goodMode !== tries[tryI].label) { goodMode = tries[tryI].label; store("mode", goodMode); }
  });
  video.addEventListener("ended", function () { if (state.focus === "vod") { store("pos_" + vp.it.kind + vp.it.id, 0); stopVod(); } });

  function stopVideo() {
    clearTimeout(stallT); clearTimeout(retryT);
    token++;
    clearEngines();
  }

  function showOsd() {
    var c = state.playList[state.playI]; if (!c) return;
    $("osdNum").textContent = c.n; $("osdName").textContent = (isFav(c.id) ? "★ " : "") + c.name;
    $("osdProg").textContent = "";
    epgFor(c.id, function (list) {
      if (state.playList[state.playI] !== c) return;
      var p = list[0], q = list[1];
      $("osdProg").innerHTML = p ? "<b>NOW</b> " + hm(p.start) + " – " + hm(p.end) + "  " + esc(p.title) + (q ? "&nbsp;&nbsp;&nbsp;<b>NEXT</b> " + hm(q.start) + "  " + esc(q.title) : "") : esc(noInfo());
    });
    $("osd").className = "";
    clearTimeout(osdT); osdT = setTimeout(function () { $("osd").className = "hidden"; }, 5000);
  }

  function sendStatus() {
    var body = { screen: "home", appVersion: VERSION, adBreak: GxGfx.inBreak(), error: playErr, buffering: buffering };
    if ((state.focus === "video" || previewing) && state.playI >= 0 && state.playList[state.playI]) {
      var c = state.playList[state.playI], cat = null;
      for (var k = 0; k < state.cats.length; k++) if (state.cats[k].id === c.c) cat = state.cats[k];
      body.screen = "player";
      body.channel = { id: c.id, num: c.n, name: c.name, category: cat ? cat.name : "" };
      var e = epg[c.id]; if (e && e.list[0]) body.program = { title: e.list[0].title, start: e.list[0].start * 1000, end: e.list[0].end * 1000 };
    } else if (state.focus === "vod" && vp.it) {
      body.screen = "vod";
      body.channel = { id: Number(vp.it.id) || 0, num: 0, name: vp.it.title || vp.it.name, category: vp.it.kind === "movie" ? "Movie" : "Series" };
    } else if (state.focus === "detail") body.screen = "vod";
    req("POST", "/devices/" + encodeURIComponent(me.mac) + "/status", body, function () {});
  }
  setInterval(sendStatus, 60000);

  function backToList() {
    // Chanèl la kontinye jwe nan ti ekran preview la (si l t ap jwe), menm jan ak Fire Stick la
    previewing = $("err").className === "hidden";
    if (!previewing) stopVideo();
    state.focus = "chans";
    // Retounen sou chanèl ki t ap jwe a nan lis la
    var c = state.playList[state.playI];
    if (c) playListPos(c);
    show("browse"); render();
    sendStatus();
  }
  function playListPos(c) {
    var list = curList(), i = list.indexOf(c);
    if (i < 0) { state.sec = "tv"; state.navI = 1; for (var k = 0; k < state.cats.length; k++) if (state.cats[k].id === c.c) state.catI = TVX + k; list = curList(); i = list.indexOf(c); }
    state.chI = Math.max(0, i);
  }

  // ------------------------------------------------------------ Nimewo chanèl ak remòt la (0-9)
  var num = "", numT = null;
  function digit(d) {
    num = (num + d).slice(-5);
    $("numBox").textContent = num; $("numBox").className = "";
    clearTimeout(numT);
    numT = setTimeout(function () {
      var n = Number(num); num = ""; $("numBox").className = "hidden";
      for (var i = 0; i < state.chs.length; i++) if (state.chs[i].n === n) { playCh(state.chs[i], state.focus !== "video"); return; }
      toast("Channel " + n + " not found");
    }, 1500);
  }

  // ------------------------------------------------------------ Remòt la
  var RED = 403, GREEN = 404, YELLOW = 405, BLUE = 406;
  document.addEventListener("keydown", function (e) {
    var k = e.keyCode;
    if (document.activeElement === $("q")) return; // klavye rechèch la
    if (GxGfx.key(k)) { e.preventDefault(); return; } // yon mesaj oswa yon piblisite sou ekran an
    var BACK = k === 461 || k === 8 || k === 27, UP = k === 38, DOWN = k === 40, LEFT = k === 37, RIGHT = k === 39, OK = k === 13;
    var PGUP = k === 33, PGDN = k === 34;
    if (k >= 48 && k <= 57 && (state.focus === "video" || state.focus === "chans" || state.focus === "cats") && state.chs.length) { digit(k - 48); e.preventDefault(); return; }

    if (state.focus === "video") {
      var cur = state.playList[state.playI];
      if (BACK) { backToList(); e.preventDefault(); return; }
      var n = state.playList.length;
      if ((UP || DOWN || PGUP || PGDN) && n) { play((state.playI + (UP || PGUP ? 1 : -1) + n) % n); e.preventDefault(); return; }
      if (k === YELLOW || k === GREEN) { toggleFav(cur); showOsd(); e.preventDefault(); return; }
      if (OK || k === 457) { showOsd(); e.preventDefault(); }
      return;
    }
    if (state.focus === "vod") {
      if (BACK) { stopVod(); e.preventDefault(); return; }
      if (OK || k === 415 || k === 19) { if (video.paused) video.play(); else video.pause(); }
      else if (LEFT || k === 412) { try { video.currentTime = Math.max(0, video.currentTime - 10); } catch (e1) {} }
      else if (RIGHT || k === 417) { try { video.currentTime = video.currentTime + 30; } catch (e2) {} }
      else if (k === 413) { stopVod(); e.preventDefault(); return; }
      vodOsd(); e.preventDefault(); return;
    }
    if (state.focus === "detail") {
      if (LEFT && det.i > 0) det.i--;
      else if (RIGHT && det.i < det.btns.length - 1) det.i++;
      else if (OK) { var a = det.btns[det.i].a; playVod(det.it, a === "resume" ? store("pos_" + det.it.kind + det.it.id) || 0 : 0); e.preventDefault(); return; }
      else if (BACK) { state.focus = "chans"; show("browse"); render(); e.preventDefault(); return; }
      drawDetail(); e.preventDefault(); return;
    }
    if ($("browse").className === "hidden") { if (BACK) { e.preventDefault(); window.close(); } return; }

    var list = curList(), v = view(list);
    if (state.focus === "nav") {
      if (UP && state.navI > 0) state.navI--;
      else if (DOWN && state.navI < NAV.length - 1) state.navI++;
      else if (RIGHT || OK) { openSection(NAV[state.navI].id); e.preventDefault(); return; }
      else if (BACK) { e.preventDefault(); window.close(); return; } // fèmen app la (tankou lòt app LG yo)
      else return;
    } else if (state.focus === "cats") {
      var ml = menu().length, old = state.catI;
      if (UP && state.catI > 0) state.catI--;
      else if (DOWN && state.catI < ml - 1) state.catI++;
      else if (PGUP) state.catI = Math.max(0, state.catI - 10);
      else if (PGDN) state.catI = Math.min(ml - 1, state.catI + 10);
      else if ((RIGHT || OK) && curList().length) { state.focus = "chans"; render(); schedulePreview(); e.preventDefault(); return; }
      else if (LEFT || BACK) state.focus = "nav";
      else return;
      if (state.catI !== old) { state.chI = 0; vod.stack = []; $("listMsg").textContent = ""; if (state.sec !== "tv") loadVodItems(); }
    } else {
      var top = vod.stack[vod.stack.length - 1], n = list.length, before = state.chI;
      if (v === "grid") {
        if (LEFT) { if (state.chI % GC === 0) state.focus = "cats"; else state.chI--; }
        else if (RIGHT && state.chI < n - 1 && state.chI % GC < GC - 1) state.chI++;
        else if (UP && state.chI >= GC) state.chI -= GC;
        else if (DOWN && Math.floor(state.chI / GC) < Math.floor((n - 1) / GC)) state.chI = Math.min(n - 1, state.chI + GC);
        else if (BACK) state.focus = "cats";
        else if (OK && n) { openVodItem(list[state.chI]); e.preventDefault(); return; }
        else return;
      } else {
        if (UP && state.chI > 0) state.chI--;
        else if (DOWN && state.chI < n - 1) state.chI++;
        else if (PGUP) state.chI = Math.max(0, state.chI - 8);
        else if (PGDN) state.chI = Math.min(n - 1, state.chI + 8);
        else if (LEFT || BACK) {
          if (top && state.sec !== "tv") { vod.stack.pop(); state.chI = top.i || 0; $("listMsg").textContent = ""; }
          else state.focus = state.sec === "search" ? "nav" : "cats";
        }
        else if ((k === YELLOW || k === GREEN) && list[state.chI]) toggleFav(list[state.chI]);
        else if (OK && n) {
          var it = list[state.chI];
          if (it.kind === "input") { openSearch(); e.preventDefault(); return; }
          if (it.kind === "ch") {
            var chs = state.sec === "tv" ? list : list.filter(function (x) { return x.kind === "ch"; });
            if (previewing && state.playList[state.playI] === it) {
              // Chanèl ki deja ap jwe nan preview la: plen ekran touswit, san rekòmanse l
              previewing = false; state.focus = "video"; show("video");
              $("err").className = $("err").className.replace(/\s*pv\b/, ""); // ekran erè a vin plen ekran tou
              GxGfx.channelChanged(); showOsd(); sendStatus();
            } else { state.playList = chs; play(chs.indexOf(it), true); }
            e.preventDefault(); return;
          }
          openVodItem(it); e.preventDefault(); return;
        }
        else return;
      }
      if (state.chI !== before) schedulePreview();
    }
    e.preventDefault();
    render();
  });

  /** Louvri yon seksyon nan meni agoch la. */
  function openSection(id) {
    $("listMsg").textContent = "";
    if (id === "fav") { if (state.sec !== "tv") stopPreview(); state.sec = "tv"; state.catI = 0; state.chI = 0; state.focus = curList().length ? "chans" : "cats"; render(); schedulePreview(); return; }
    if (id !== state.sec) { if (id !== "tv") stopPreview(); vod.stack = []; state.chI = 0; state.catI = id === "tv" ? 1 : 0; }
    state.sec = id;
    if (id === "tv") state.focus = "cats";
    else if (id === "movies" || id === "series") { state.focus = "cats"; loadVodCats(id === "movies" ? "movie" : "series"); }
    else if (id === "search") { state.focus = "chans"; state.chI = 0; render(); openSearch(); return; }
    else state.focus = "nav";
    render();
  }

  // ------------------------------------------------------------ Lè a
  function clock() {
    var d = new Date(), h = d.getHours(), m = d.getMinutes(), ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    $("clock").textContent = h + ":" + (m < 10 ? "0" : "") + m + " " + ap;
  }
  clock(); setInterval(clock, 20000);

  // Koupi piblisite: chanèl la kanpe pandan spot yo, epi l rekòmanse apre
  GxGfx.init({
    breakStart: function () { stopVideo(); $("osd").className = "hidden"; },
    breakEnd: function () { if (state.focus === "video") play(state.playI); },
    status: function () { sendStatus(); }
  });

  show("act");
  poll();
})();
