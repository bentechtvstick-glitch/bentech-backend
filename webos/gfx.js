/*
 * Galaxy TV Stick pou LG — tout sa panel la mete sou ekran an, menm jan ak Fire Stick yo:
 * ticker, lè, logo (bug), watermark, meteyo, ba meteyo, kont a rebou, tablo eskò, bandeau chèn (lower bar),
 * rezo sosyal, snipe, ident, chyron, banner, piblisite nan kwen, preroll, koupi piblisite (ad breaks),
 * pop-up, mesaj broadcast ak avi abònman an.
 * Ekran an fè 1920x1080: 1 dp Android = 2 px isit la.
 */
(function () {
  "use strict";
  var DP = 2;
  var root = document.getElementById("gfx");
  var cfg = {}, screen = "act", opts = {};
  var timers = {};

  // ------------------------------------------------------------ Ti zouti
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (m) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]; }); }
  /** Koulè panel la: #RRGGBB oswa #AARRGGBB (fòma Android). */
  function col(c, def) {
    c = String(c || def || "#FFFFFF");
    var m = /^#([0-9a-f]{2})([0-9a-f]{6})$/i.exec(c);
    if (m) {
      var a = parseInt(m[1], 16) / 255, h = m[2];
      return "rgba(" + parseInt(h.substr(0, 2), 16) + "," + parseInt(h.substr(2, 2), 16) + "," + parseInt(h.substr(4, 2), 16) + "," + a.toFixed(3) + ")";
    }
    return /^#[0-9a-f]{3,6}$/i.test(c) || /^rgba?\(/i.test(c) ? c : (def || "#FFFFFF");
  }
  function font(f) {
    return { condensed: '"Roboto Condensed","Arial Narrow",Arial,sans-serif', serif: 'Georgia,"Times New Roman",serif', mono: '"Courier New",monospace',
      rounded: '"Arial Rounded MT Bold",Arial,sans-serif', impact: 'Impact,"Arial Black",sans-serif' }[f] || 'Arial,"LG Smart UI",sans-serif';
  }
  /** Estil tèks panel la (classic = lonbraj, outline, glow, box, plain). */
  function textFx(e, style, c2) {
    var c = col(c2, "#1D4ED8");
    if (style === "outline") e.style.textShadow = "-2px -2px 0 " + c + ",2px -2px 0 " + c + ",-2px 2px 0 " + c + ",2px 2px 0 " + c;
    else if (style === "glow") e.style.textShadow = "0 0 10px " + c + ",0 0 20px " + c;
    else if (style === "box") { e.style.background = c; e.style.padding = "4px 14px"; e.style.borderRadius = "8px"; }
    else if (style === "plain") e.style.textShadow = "none";
    else e.style.textShadow = "0 2px 6px rgba(0,0,0,.85)";
  }
  /** Mete yon eleman nan kwen panel la chwazi a. */
  function place(e, pos, mx, my) {
    mx = mx == null ? 60 : mx; my = my == null ? 50 : my;
    var s = e.style; s.position = "absolute"; s.left = s.right = s.top = s.bottom = ""; s.transform = "";
    pos = String(pos || "top-right");
    if (pos.indexOf("top") === 0) s.top = my + "px"; else if (pos.indexOf("bottom") === 0) s.bottom = my + "px"; else { s.top = "50%"; s.transform = "translateY(-50%)"; }
    if (/left$/.test(pos)) s.left = mx + "px";
    else if (/right$/.test(pos)) s.right = mx + "px";
    else { s.left = "50%"; s.transform = (s.transform ? s.transform + " " : "") + "translateX(-50%)"; }
  }
  function clear(k) { if (timers[k]) { clearTimeout(timers[k]); clearInterval(timers[k]); timers[k] = null; } }
  function layer(k) {
    var e = document.getElementById("gx-" + k);
    if (!e) { e = el("div", "gxl"); e.id = "gx-" + k; root.appendChild(e); }
    return e;
  }
  function kill(k) { clear(k); clear(k + "2"); var e = document.getElementById("gx-" + k); if (e) e.parentNode.removeChild(e); }
  function sig(x) { try { return JSON.stringify(x); } catch (e) { return String(Math.random()); } }
  var sigs = {};
  /** Rekonstwi yon pati sèlman si panel la chanje l (pou animasyon yo pa rekòmanse pou anyen). */
  function changed(k, v) { var s = sig(v) + "|" + screen; if (sigs[k] === s) return false; sigs[k] = s; return true; }
  function seen(k) { try { return localStorage.getItem("gx_seen_" + k) === "1"; } catch (e) { return false; } }
  function markSeen(k) { try { localStorage.setItem("gx_seen_" + k, "1"); } catch (e) {} }
  function clockText(fmt) {
    var d = new Date(), h = d.getHours(), m = d.getMinutes(), mm = (m < 10 ? "0" : "") + m;
    if (String(fmt) === "24") return (h < 10 ? "0" : "") + h + ":" + mm;
    return (h % 12 || 12) + ":" + mm + " " + (h >= 12 ? "PM" : "AM");
  }
  /** Montre yon bagay chak X minit pandan Y segonn (0 minit = toujou la). */
  function cycle(k, e, everyMin, durSec, onShow) {
    clear(k);
    var showIt = function () {
      e.style.visibility = "visible"; if (onShow) onShow();
      if (everyMin > 0) timers[k] = setTimeout(function () { e.style.visibility = "hidden"; timers[k] = setTimeout(showIt, everyMin * 60000); }, durSec * 1000);
    };
    showIt();
  }

  /** Espas anba ekran an pou grafik yo pa kouvri ticker a. */
  function low(extra) {
    var t = cfg.ticker, h = 0;
    if (t && t.enabled !== false && (t.text || (t.items || []).length) && (t.topOn || []).indexOf("player") < 0) h = Math.round(Math.max(12, Math.min(40, t.textSize || 20)) * DP * 2.1);
    return Math.max(40, h + 16) + (extra || 0);
  }
  var onVideo = function () { return screen === "video" && !inBreak; };

  // ------------------------------------------------------------ Ticker ak lè
  function renderTicker() {
    var t = cfg.ticker && cfg.ticker.enabled !== false && (cfg.ticker.text || (cfg.ticker.items || []).length) ? cfg.ticker : null;
    if (!changed("ticker", [t, onVideo()])) return;
    kill("ticker");
    if (!t || !onVideo()) return;
    var e = layer("ticker"), size = Math.max(12, Math.min(40, t.textSize || 20)) * DP;
    var top = (t.topOn || []).indexOf("player") >= 0;
    e.style.cssText = "position:absolute;left:0;right:0;" + (top ? "top:0" : "bottom:0") + ";height:" + Math.round(size * 2.1) + "px;display:flex;align-items:center;overflow:hidden;" +
      "background:" + (t.transparent ? "transparent" : col(t.bgColor, "#CC7C4DFF")) + ";color:" + col(t.textColor, "#FFFFFF") + ";font-size:" + size + "px;font-family:" + font(t.font) + ";" + (t.italic ? "font-style:italic;" : "");
    var items = (t.items || []).filter(function (x) { return x && x.text; });
    var sep = t.sepImg ? ' <img src="' + esc(t.sepImg) + '" style="height:' + size + 'px;vertical-align:middle"> ' : " &nbsp;" + esc(t.separator || "•") + "&nbsp; ";
    var body = items.length ? items.map(function (x) { return '<span style="color:' + col(x.color, t.textColor || "#FFFFFF") + '">' + esc(x.text) + "</span>"; }).join(sep) : esc(t.text);
    if (t.label || t.labelImg) {
      var lb = el("div", "", t.labelImg ? '<img src="' + esc(t.labelImg) + '" style="height:' + Math.round(size * 1.6) + 'px">' : esc(t.label));
      lb.style.cssText = "flex:none;height:100%;display:flex;align-items:center;padding:0 24px;font-weight:700;z-index:2;background:" + col(t.labelBg, "#E50914") + ";color:" + col(t.labelColor, "#FFFFFF");
      e.appendChild(lb);
    }
    var track = el("div"); track.style.cssText = "flex:1;position:relative;height:100%;overflow:hidden";
    var run = el("div", "", body + sep + body); run.style.cssText = "position:absolute;top:50%;white-space:nowrap;transform:translateY(-50%);will-change:transform";
    textFx(run, t.textStyle, t.fxColor);
    track.appendChild(run); e.appendChild(track);
    if (t.showClock) {
      var ck = el("div"); ck.style.cssText = "flex:none;padding:0 24px;font-weight:700;height:100%;display:flex;align-items:center;background:rgba(0,0,0,.35)";
      var tick = function () { ck.textContent = clockText(t.clockFormat); };
      tick(); timers.ticker2 = setInterval(tick, 15000);
      if (t.clockPos === "left") e.insertBefore(ck, e.firstChild); else e.appendChild(ck);
    }
    // Defilman: vitès 1-10 panel la
    var pxs = (40 + (Number(t.speed) || 5) * 22) * DP / 2 * 1.6, x = track.offsetWidth || 1600, last = Date.now(), rtl = t.direction === "right";
    var w = 0;
    timers.ticker = setInterval(function () {
      var now = Date.now(), dt = (now - last) / 1000; last = now;
      if (!w) w = run.offsetWidth / 2 || 1;
      x -= pxs * dt;
      if (x < -w) x += w;
      run.style.transform = "translate(" + Math.round(rtl ? -x - w : x) + "px,-50%)";
    }, 33);
  }

  function renderClock() {
    var c = cfg.clock && cfg.clock.showClock ? cfg.clock : null;
    if (!changed("clock", [c, onVideo()])) return;
    kill("clock");
    if (!c || !onVideo()) return;
    var e = layer("clock"), size = Math.max(12, Math.min(40, c.textSize || 20)) * DP;
    e.style.cssText = "font-size:" + size + "px;font-weight:700;color:" + col(c.textColor) + ";font-family:" + font(c.font) + ";" + (c.italic ? "font-style:italic;" : "");
    var pos = { right: "bottom-right", left: "bottom-left" }[c.clockPos] || c.clockPos;
    place(e, pos, 60, 40); textFx(e, c.textStyle, c.fxColor);
    var tick = function () { e.textContent = clockText(c.clockFormat); };
    tick(); timers.clock = setInterval(tick, 15000);
  }

  // ------------------------------------------------------------ Grafik yo (logo, watermark, meteyo…)
  function g() { return cfg.graphics || {}; }

  function renderBug() {
    var b = g().bug;
    if (!changed("bug", [b, onVideo()])) return;
    kill("bug");
    if (!b || !(b.imageUrl || b.text) || !onVideo()) return;
    var e = layer("bug"), size = Math.max(16, Math.min(160, b.size || 44)) * DP;
    e.style.opacity = Math.max(10, Math.min(100, b.opacity || 85)) / 100;
    if (b.imageUrl) e.innerHTML = '<img src="' + esc(b.imageUrl) + '" style="height:' + size + 'px;display:block">';
    else {
      e.textContent = b.caps === false ? b.text : String(b.text).toUpperCase();
      e.style.fontSize = Math.round(size * 0.6) + "px"; e.style.fontWeight = "800"; e.style.color = col(b.color);
      e.style.fontFamily = font(b.font); if (b.italic) e.style.fontStyle = "italic";
      textFx(e, b.style, b.color2);
    }
    place(e, b.position || "top-right", 60, 46);
  }

  function renderWatermark() {
    var w = g().watermark;
    if (!changed("wm", [w, onVideo()])) return;
    kill("wm");
    if (!w || !w.text || !onVideo()) return;
    var e = layer("wm");
    e.textContent = w.text;
    e.style.fontSize = Math.max(8, Math.min(60, w.size || 16)) * DP + "px"; e.style.opacity = Math.max(3, Math.min(100, w.opacity || 25)) / 100;
    e.style.color = col(w.color); e.style.fontFamily = font(w.font); if (w.italic) e.style.fontStyle = "italic";
    textFx(e, w.style, w.color2);
    var spots = ["top-left", "top-right", "bottom-left", "bottom-right"], i = 0;
    place(e, w.position || "bottom-right", 80, low(60));
    if (w.move) timers.wm = setInterval(function () { i = (i + 1) % spots.length; place(e, spots[i], 80, 90); }, 30000);
  }

  var WX = { clear: "☀️", sun: "☀️", sunny: "☀️", cloud: "☁️", clouds: "☁️", cloudy: "☁️", partly: "⛅", rain: "🌧️", drizzle: "🌦️", storm: "⛈️", thunder: "⛈️", snow: "❄️", fog: "🌫️", mist: "🌫️", wind: "💨", night: "🌙" };
  function wxIcon(i) {
    i = String(i || "").toLowerCase();
    if (/^https?:/.test(i)) return '<img src="' + esc(i) + '" style="height:1.2em;vertical-align:middle">';
    for (var k in WX) if (i.indexOf(k) >= 0) return WX[k];
    return i.length <= 3 ? esc(i) : "🌡️";
  }

  function renderWeather() {
    var w = g().weather;
    if (!changed("wx", [w, onVideo()])) return;
    kill("wx");
    if (!w || !(w.temp || (w.list || []).length) || !onVideo()) return;
    var e = layer("wx"), list = (w.list || []).filter(function (x) { return x && x.temp; });
    if (!list.length) list = [{ city: w.city, temp: w.temp, icon: w.icon }];
    e.style.cssText = "font-size:" + 17 * DP + "px;font-weight:700;color:#fff;background:rgba(6,11,36,.72);padding:10px 22px;border-radius:12px;white-space:nowrap";
    place(e, w.position || "top-right", 60, 140);
    var i = 0, draw = function () { var x = list[i % list.length]; e.innerHTML = wxIcon(x.icon) + " " + esc(x.temp) + (x.city ? ' <span style="font-weight:400;color:#C9CFEA">' + esc(x.city) + "</span>" : ""); i++; };
    draw();
    if (list.length > 1) timers.wx = setInterval(draw, Math.max(4, Math.min(60, w.everySec || 8)) * 1000);
  }

  function renderWeatherBar() {
    var w = g().weatherBar;
    if (!changed("wxb", [w, onVideo()])) return;
    kill("wxb");
    if (!w || !(w.items || []).length || !onVideo()) return;
    var e = layer("wxb"), off = (w.offset || 0) * DP;
    e.style.cssText = "position:absolute;left:80px;right:80px;" + (w.position === "top" ? "top:" + (60 + off) : "bottom:" + (70 + off)) + "px;display:flex;align-items:stretch;height:" + 64 * DP + "px;color:" + col(w.textColor) + ";font-family:" + font(w.font === false ? "sans" : "condensed");
    var head = el("div", "", '<div style="font-size:' + (w.titleSize || 30) * 1.4 + "px;font-weight:800;" + (w.titleItalic !== false ? "font-style:italic;" : "") + '">' + esc(w.title || "METEYO JODI A") + '</div><div style="font-size:' + (w.subSize || 14) * 1.6 + "px;color:" + col(w.subColor, "#0B1630") + ';font-weight:700">' + esc(w.subtitle || "") + "</div>");
    head.style.cssText = "flex:none;padding:0 28px;display:flex;flex-direction:column;justify-content:center;background:" + col(w.accentColor, "#F59E0B");
    var body = el("div"); body.style.cssText = "flex:1;display:flex;background:" + col(w.bgColor, "#1D4ED8");
    e.appendChild(head); e.appendChild(body);
    var per = Math.max(2, Math.min(5, w.perPage || 3)), page = 0, unit = w.unit === "C" ? "°C" : "°F";
    var draw = function () {
      var h = "", items = w.items, n = Math.ceil(items.length / per), s = (page % n) * per;
      for (var i = s; i < Math.min(items.length, s + per); i++) {
        var x = items[i];
        h += '<div style="flex:1;display:flex;align-items:center;gap:18px;padding:0 24px;font-size:' + 15 * DP + 'px;border-left:2px solid rgba(255,255,255,.15)"><span style="font-size:1.6em">' + wxIcon(x.icon) + '</span><span style="font-weight:800">' + esc(x.city) + "</span>" +
          (w.showNow !== false && x.now != null ? '<span style="font-size:1.4em;font-weight:800">' + x.now + unit + "</span>" : "") +
          (x.min != null && x.max != null ? '<span style="opacity:.8">' + x.min + "° / " + x.max + "°</span>" : "") + "</div>";
      }
      body.innerHTML = h; page++;
    };
    draw();
    timers.wxb2 = setInterval(draw, Math.max(3, Math.min(30, w.pageSec || 6)) * 1000);
    cycle("wxb", e, w.everyMin == null ? 10 : w.everyMin, Math.max(5, w.durationSec || 20), function () { page = 0; draw(); });
  }

  function renderCountdown() {
    var c = g().countdown;
    if (!changed("cd", [c, onVideo()])) return;
    kill("cd");
    if (!c || !c.targetAt || !onVideo()) return;
    var e = layer("cd");
    e.style.cssText = "font-size:" + 20 * DP + "px;font-weight:800;color:" + col(c.color) + ";font-family:" + font(c.font) + ";text-align:center;" + (c.italic ? "font-style:italic;" : "") +
      (c.box !== false ? "background:rgba(6,11,36,.78);padding:12px 30px;border-radius:14px;" : "");
    if (c.box === false) textFx(e, c.style, c.color2);
    place(e, c.position || "top-center", 60, 50);
    var tick = function () {
      var ms = Number(c.targetAt) - Date.now();
      if (ms <= 0) { e.innerHTML = esc(c.doneText || ""); if (!c.doneText) e.style.display = "none"; return; }
      var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
      var p = function (n) { return (n < 10 ? "0" : "") + n; };
      e.innerHTML = (c.title ? '<div style="font-size:.6em;color:#C9CFEA">' + esc(c.title) + "</div>" : "") + (d ? d + "d " : "") + p(h) + ":" + p(m) + ":" + p(ss);
    };
    tick(); timers.cd = setInterval(tick, 1000);
  }

  function renderScoreboard() {
    var s = g().scoreboard;
    if (!changed("sb", [s, onVideo()])) return;
    kill("sb");
    if (!s || !(s.home || s.away) || !onVideo()) return;
    var e = layer("sb");
    var team = function (n, sc, c) { return '<span style="background:' + col(c) + ';padding:8px 18px">' + esc(n) + '</span><span style="padding:8px 18px;background:#fff;color:#0B1630;font-weight:800">' + esc(sc) + "</span>"; };
    e.innerHTML = (s.league ? '<span style="padding:8px 16px;background:#0B1630">' + esc(s.league) + "</span>" : "") + team(s.home, s.homeScore, s.homeColor || "#1D4ED8") + team(s.away, s.awayScore, s.awayColor || "#DC2626") +
      (s.clock ? '<span style="padding:8px 16px;background:#0B1630">' + esc(s.clock) + "</span>" : "");
    e.style.cssText = "display:flex;font-size:" + 16 * DP + "px;font-weight:700;color:#fff;border-radius:10px;overflow:hidden";
    place(e, s.position || "top-left", 60, 50);
  }

  // Bandeau chèn (lower bar): tab + enfòmasyon + logo, anba ekran an
  function renderLowerBar() {
    var b = g().lowerBar;
    if (!changed("lb", [b, onVideo()])) return;
    kill("lb");
    if (!b || !(b.tab || b.info || b.logoUrl) || !onVideo()) return;
    var e = layer("lb"), k = Math.max(60, Math.min(160, b.size || 100)) / 100, off = (b.offset || 0) * DP;
    e.style.cssText = "position:absolute;left:0;right:0;bottom:" + (low(10) + off) + "px;height:" + Math.round(46 * DP * k) + "px;display:flex;align-items:stretch;font-family:" + font(b.font || "condensed") + ";font-size:" + Math.round(20 * DP * k) + "px;font-weight:800";
    var h = '<div style="width:80px;background:' + col(b.barColor, "#F0511E") + '"></div>';
    if (b.logoUrl) h += '<div style="background:#fff;display:flex;align-items:center;padding:0 16px"><img src="' + esc(b.logoUrl) + '" style="height:80%"></div>';
    if (b.tab) h += '<div style="background:' + col(b.tabBg, "#E11D2E") + ";color:" + col(b.tabColor) + ';display:flex;align-items:center;padding:0 30px;transform:skewX(-12deg)"><span style="transform:skewX(12deg)">' + esc(b.tab) + "</span></div>";
    if (b.info) h += '<div style="flex:1;background:' + col(b.infoBg, "#FFFFFF") + ";color:" + col(b.infoColor, "#111111") + ';display:flex;align-items:center;padding:0 30px;white-space:nowrap;overflow:hidden">' + esc(b.info) + "</div>";
    else h += '<div style="flex:1;background:' + col(b.barColor, "#F0511E") + '"></div>';
    e.innerHTML = h;
    cycle("lb", e, b.everyMin || 0, Math.max(5, b.durationSec || 30));
  }

  // Rezo sosyal: ikon + non kont lan, youn apre lòt
  var NET = { facebook: ["f", "#1877F2"], instagram: ["◎", "#E1306C"], whatsapp: ["✆", "#25D366"], tiktok: ["♪", "#000000"], youtube: ["▶", "#FF0000"], x: ["𝕏", "#000000"], twitter: ["𝕏", "#000000"],
    telegram: ["➤", "#229ED9"], snapchat: ["👻", "#FFFC00"], web: ["🌐", "#0B1630"], website: ["🌐", "#0B1630"], phone: ["☎", "#0B1630"], email: ["✉", "#0B1630"] };
  function renderSocial() {
    var s = g().social;
    if (!changed("so", [s, onVideo()])) return;
    kill("so");
    var items = s ? (s.items || []).filter(function (x) { return x && x.handle; }) : [];
    if (!items.length || !onVideo()) return;
    var e = layer("so"), k = Math.max(60, Math.min(160, s.size || 100)) / 100;
    e.style.cssText = "display:flex;align-items:center;gap:16px;padding:10px 26px 10px 10px;border-radius:" + 40 * k + "px;font-family:" + font(s.font || "condensed") + ";font-size:" + Math.round(20 * DP * k) + "px;font-weight:800;" +
      "background:" + col(s.bgColor, "#0B1630") + ";color:" + col(s.textColor);
    place(e, s.position || "bottom-left", 60, (/^bottom/.test(s.position || "bottom-left") ? low(20) + (g().lowerBar ? 120 : 0) : 70) + (s.offset || 0) * DP);
    var i = 0, draw = function () {
      var x = items[i % items.length], n = NET[String(x.net || "").toLowerCase()] || ["@", "#7C4DFF"], ih = Math.round(36 * DP * k);
      var icon = x.icon ? '<img src="' + esc(x.icon) + '" style="width:' + ih + "px;height:" + ih + 'px;border-radius:50%;object-fit:contain;background:#fff">'
        : '<span style="width:' + ih + "px;height:" + ih + "px;border-radius:50%;background:" + n[1] + ';display:flex;align-items:center;justify-content:center;font-size:.9em;color:#fff">' + n[0] + "</span>";
      e.innerHTML = icon + (s.title ? '<span style="opacity:.75;font-weight:400">' + esc(s.title) + "</span>" : "") + "<span>" + esc(x.handle) + "</span>";
      i++;
    };
    draw();
    timers.so2 = setInterval(draw, Math.max(2, Math.min(30, s.perSec || 5)) * 1000);
    cycle("so", e, s.everyMin == null ? 5 : s.everyMin, Math.max(5, s.durationSec || 20), function () { i = 0; draw(); });
  }

  // Snipe: ti imaj/tèks ki glise nan kwen an chak X minit (oswa lè w chanje chanèl / "Montre l kounye a")
  var snipeEl = null;
  function renderSnipe() {
    var s = g().snipe;
    if (!changed("sn", [s, onVideo()])) return;
    kill("sn"); snipeEl = null;
    if (!s || !((s.images || []).length || s.imageUrl || s.text) || !onVideo()) return;
    snipeEl = layer("sn");
    snipeEl.style.display = "none";
    place(snipeEl, s.position || "bottom-right", 60, 120);
    if (s.everyMin > 0) timers.sn2 = setInterval(showSnipe, s.everyMin * 60000);
  }
  var snipeI = 0;
  function showSnipe() {
    var s = g().snipe; if (!s || !snipeEl || !onVideo()) return;
    var imgs = (s.images || []).length ? s.images : (s.imageUrl ? [s.imageUrl] : []), h = Math.max(40, Math.min(300, s.size || 120)) * DP;
    var html = imgs.length ? '<img src="' + esc(imgs[snipeI++ % imgs.length]) + '" style="height:' + h + 'px;display:block">' : "";
    if (s.text) html += '<div style="font-size:' + 16 * DP + "px;font-weight:700;padding:8px 18px;color:" + col(s.textColor) + ";background:" + col(s.bgColor, "#CC0B1630") + ';border-radius:8px;margin-top:6px">' + esc(s.text) + "</div>";
    snipeEl.innerHTML = html;
    snipeEl.style.display = "";
    snipeEl.style.opacity = "0"; snipeEl.style.transition = "opacity .6s";
    setTimeout(function () { if (snipeEl) snipeEl.style.opacity = "1"; }, 30);
    clear("sn");
    timers.sn = setTimeout(function () { if (snipeEl) { snipeEl.style.opacity = "0"; setTimeout(function () { if (snipeEl) snipeEl.style.display = "none"; }, 700); } }, Math.max(3, Math.min(30, s.durationSec || 8)) * 1000);
  }

  // Ident: logo/tèks chèn nan plen ekran yon ti moman
  var identEl = null;
  function renderIdent() {
    var d = g().ident;
    if (!changed("id", [d, onVideo()])) return;
    kill("id"); identEl = null;
    if (!d || !(d.imageUrl || d.text) || !onVideo()) return;
    identEl = layer("id");
    identEl.style.cssText = "position:absolute;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;background:rgba(6,11,36,.55);transition:opacity .6s";
    identEl.innerHTML = (d.imageUrl ? '<img src="' + esc(d.imageUrl) + '" style="max-width:900px;max-height:420px">' : "") +
      (d.text ? '<div style="font-size:84px;font-weight:800;text-shadow:0 4px 14px #000">' + esc(d.text) + "</div>" : "") +
      (d.tagline ? '<div style="font-size:40px;color:#C9CFEA;margin-top:10px">' + esc(d.tagline) + "</div>" : "");
    if (d.everyMin > 0) timers.id2 = setInterval(showIdent, d.everyMin * 60000);
  }
  function showIdent() {
    var d = g().ident; if (!d || !identEl || !onVideo()) return;
    identEl.style.display = "flex"; identEl.style.opacity = "1";
    clear("id");
    timers.id = setTimeout(function () { if (identEl) { identEl.style.opacity = "0"; setTimeout(function () { if (identEl) identEl.style.display = "none"; }, 700); } }, Math.max(2, Math.min(15, d.durationSec || 5)) * 1000);
  }

  // Chyron (lower third): tit / non / sou-tit, nan kwen panel la chwazi a
  function renderChyrons() {
    var list = (cfg.chyrons || []).filter(function (c) { return c && (c.headline || c.name || c.title); });
    if (!list.length && cfg.chyron && cfg.chyron.title) list = [{ name: cfg.chyron.title, title: cfg.chyron.subtitle, logoUrl: cfg.chyron.logoUrl, duration: 0, accentColor: "#7C4DFF" }];
    if (!changed("ch", [list, onVideo()])) return;
    kill("ch");
    if (!list.length || !onVideo()) return;
    var e = layer("ch"), i = 0;
    var draw = function () {
      var c = list[i % list.length]; i++;
      e.style.cssText = "display:flex;align-items:stretch;max-width:1500px;border-radius:10px;overflow:hidden;font-family:" + font(c.font) + ";opacity:" + Math.max(10, Math.min(100, c.opacity || 92)) / 100 + ";" + (c.italic ? "font-style:italic;" : "");
      place(e, c.position || "bottom-left", 80, /^bottom/.test(c.position || "bottom-left") ? low(40) + (g().lowerBar ? 110 : 0) : 60);
      e.innerHTML = '<div style="width:14px;background:' + col(c.accentColor, "#E50914") + '"></div>' +
        (c.logoUrl ? '<div style="background:#fff;display:flex;align-items:center;padding:10px"><img src="' + esc(c.logoUrl) + '" style="height:90px"></div>' : "") +
        '<div style="background:' + col(c.bgColor, "#0B1630") + ";color:" + col(c.textColor) + ';padding:12px 30px">' +
        (c.headline ? '<div style="font-size:' + (c.headlineSize || 14) * DP + "px;font-weight:800;color:" + col(c.accentColor, "#E50914") + '">' + esc(c.headline) + (c.sticker ? " " + esc(c.sticker) : "") + "</div>" : "") +
        (c.name ? '<div style="font-size:' + (c.nameSize || 26) * DP + 'px;font-weight:800">' + esc(c.name) + "</div>" : "") +
        (c.title ? '<div style="font-size:' + (c.titleSize || 16) * DP + 'px;opacity:.9">' + esc(c.title) + "</div>" : "") + "</div>";
      var tx = e.lastChild; textFx(tx, c.textStyle || "plain", c.fxColor);
      e.style.visibility = "visible";
      var dur = Number(c.duration);
      if (dur > 0) timers.ch = setTimeout(function () { e.style.visibility = "hidden"; if (list.length > 1) timers.ch = setTimeout(draw, 800); }, dur * 1000);
      else if (list.length > 1) timers.ch = setTimeout(draw, 10000);
    };
    draw();
  }

  // ------------------------------------------------------------ Banner (sou lis chanèl yo) ak piblisite nan kwen (sou videyo a)
  function renderBanners() {
    var list = screen === "browse" ? (cfg.banners || []).filter(function (b) { return b && (b.imageUrl || b.text); }) : [];
    if (!changed("bn", [list, cfg.bannerStyle])) return;
    kill("bn");
    if (!list.length) return;
    var e = layer("bn"), st = cfg.bannerStyle || {}, i = 0;
    e.style.cssText = "position:absolute;left:640px;right:60px;bottom:24px;height:120px;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:12px";
    var draw = function () {
      var b = list[i % list.length]; i++;
      if (b.imageUrl) e.innerHTML = '<img src="' + esc(b.imageUrl) + '" style="max-height:120px;max-width:100%">';
      else {
        e.innerHTML = '<div style="font-size:' + 34 + "px;font-weight:700;color:" + col(st.color) + ";font-family:" + font(st.font) + ";" + (st.italic ? "font-style:italic;" : "") + '">' + esc(b.text) + "</div>";
        textFx(e.firstChild, st.style || "classic", st.color2);
      }
    };
    draw();
    if (list.length > 1) timers.bn = setInterval(draw, 8000);
  }

  function renderCornerAds() {
    var list = onVideo() ? (cfg.ads || []).filter(function (a) { return a && a.url && a.placement === "corner" && a.type === "image"; }) : [];
    if (!changed("ca", list)) return;
    kill("ca");
    if (!list.length) return;
    var e = layer("ca"), i = 0;
    e.style.cssText = "position:absolute;right:60px;bottom:" + low(60) + "px;display:none";
    var showAd = function () {
      var a = list[i % list.length]; i++;
      e.innerHTML = '<img src="' + esc(a.url) + '" style="max-width:520px;max-height:300px;border-radius:10px;display:block">' + adTag();
      e.style.display = "";
      timers.ca = setTimeout(function () { e.style.display = "none"; timers.ca = setTimeout(showAd, 20000); }, Math.max(3, a.durationSec || 10) * 1000);
    };
    timers.ca = setTimeout(showAd, 5000);
  }
  function adTag() { return cfg.adShowLabel ? '<div style="position:absolute;left:8px;top:8px;background:#F59E0B;color:#000;font-size:20px;font-weight:800;padding:2px 10px;border-radius:6px">AD</div>' : ""; }

  // ------------------------------------------------------------ Piblisite plen ekran (preroll + koupi piblisite)
  var inBreak = false, breakDone = null, breakSpots = [], breakI = 0, breakSkip = 0, breakT = null, breakTick = null, lastBreakAt = Date.now();
  var adv = null, adBox = null;
  function adLayer() {
    if (!adBox) {
      adBox = el("div"); adBox.id = "gx-ad";
      adBox.style.cssText = "position:absolute;inset:0;background:#000;display:none;z-index:50";
      adv = el("video"); adv.style.cssText = "position:absolute;inset:0;width:1920px;height:1080px";
      adv.setAttribute("playsinline", "");
      var img = el("img"); img.id = "gx-adimg"; img.style.cssText = "position:absolute;inset:0;width:1920px;height:1080px;object-fit:contain;display:none";
      var info = el("div"); info.id = "gx-adinfo"; info.style.cssText = "position:absolute;left:60px;top:50px;font-size:26px;font-weight:700;background:rgba(0,0,0,.6);padding:8px 18px;border-radius:8px";
      var skip = el("div"); skip.id = "gx-adskip"; skip.style.cssText = "position:absolute;right:60px;bottom:80px;font-size:28px;font-weight:700;background:rgba(0,0,0,.7);padding:12px 26px;border-radius:10px;border:2px solid rgba(255,255,255,.5)";
      var bar = el("div"); bar.id = "gx-adbar"; bar.style.cssText = "position:absolute;left:0;bottom:0;height:8px;background:#F59E0B;width:0";
      adBox.appendChild(adv); adBox.appendChild(img); adBox.appendChild(info); adBox.appendChild(skip); adBox.appendChild(bar);
      document.body.appendChild(adBox);
      adv.addEventListener("ended", function () { nextSpot(); });
      adv.addEventListener("error", function () { nextSpot(); });
    }
    return adBox;
  }
  /** Jwe yon lis spot youn apre lòt, epi rele done() lè yo fini (oswa lè kliyan an sote yo). */
  function runAds(spots, skipAfter, done) {
    spots = (spots || []).filter(function (a) { return a && a.url; });
    if (!spots.length) { done(); return; }
    inBreak = true; breakSpots = spots; breakI = 0; breakSkip = skipAfter || 0; breakDone = done;
    adLayer().style.display = "";
    refresh();
    if (opts.status) opts.status();
    playSpot();
  }
  var spotStart = 0, spotLen = 10;
  function playSpot() {
    clearTimeout(breakT); clearInterval(breakTick);
    var a = breakSpots[breakI]; if (!a) { endBreak(); return; }
    var img = document.getElementById("gx-adimg"), isImg = a.type === "image" || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url);
    spotStart = Date.now(); spotLen = Math.max(3, a.durationSec || 10);
    if (isImg) {
      try { adv.pause(); } catch (e) {}
      adv.style.display = "none"; img.style.display = ""; img.src = a.url;
      breakT = setTimeout(nextSpot, spotLen * 1000);
    } else {
      img.style.display = "none"; adv.style.display = "";
      adv.src = a.url;
      try { var p = adv.play(); if (p && p.catch) p.catch(function () {}); } catch (e2) {}
      breakT = setTimeout(nextSpot, 120000); // sekou si videyo a pa janm fini
    }
    var label = cfg.adShowLabel;
    document.getElementById("gx-adinfo").style.display = label ? "" : "none";
    document.getElementById("gx-adbar").style.display = label ? "" : "none";
    breakTick = setInterval(drawAdInfo, 250); drawAdInfo();
  }
  function spotElapsed() { return adv.style.display !== "none" && adv.currentTime ? adv.currentTime : (Date.now() - spotStart) / 1000; }
  function spotDuration() { return adv.style.display !== "none" && adv.duration && isFinite(adv.duration) ? adv.duration : spotLen; }
  function drawAdInfo() {
    var el2 = spotElapsed(), d = spotDuration(), left = Math.max(0, Math.ceil(d - el2));
    document.getElementById("gx-adinfo").textContent = "ADVERTISEMENT · AD " + (breakI + 1) + "/" + breakSpots.length + " · " + Math.floor(left / 60) + ":" + (left % 60 < 10 ? "0" : "") + left % 60;
    document.getElementById("gx-adbar").style.width = Math.min(100, el2 / d * 100) + "%";
    var sk = document.getElementById("gx-adskip");
    if (breakSkip > 0) { var w = Math.ceil(breakSkip - el2); sk.style.display = ""; sk.textContent = w > 0 ? "Skip in " + w : "Skip ▶ (OK)"; }
    else sk.style.display = "none";
  }
  function nextSpot() { if (!inBreak) return; breakI++; if (breakI >= breakSpots.length) endBreak(); else playSpot(); }
  function endBreak() {
    clearTimeout(breakT); clearInterval(breakTick);
    try { adv.pause(); adv.removeAttribute("src"); adv.load(); } catch (e) {}
    if (adBox) adBox.style.display = "none";
    inBreak = false; lastBreakAt = Date.now();
    var d = breakDone; breakDone = null;
    refresh();
    if (d) d();
    if (opts.status) opts.status();
    checkMessages();
  }
  /** Remòt la pandan yon piblisite: OK sote l (si panel la pèmèt), BACK kite l. */
  function adKey(k) {
    if (!inBreak) return false;
    if (k === 13 && breakSkip > 0 && spotElapsed() >= breakSkip) nextSpot();
    else if (k === 461 || k === 8 || k === 27) { if (breakSkip > 0 && spotElapsed() >= breakSkip) endBreak(); }
    return true;
  }
  function startBreak(spots, skipAfter) {
    if (inBreak || screen !== "video") return;
    if (opts.breakStart) opts.breakStart();
    runAds(spots, skipAfter, function () { if (opts.breakEnd) opts.breakEnd(); });
  }
  // Koupi otomatik: chak X minit oswa a lè fiks panel la mete yo
  var lastTimeKey = "";
  setInterval(function () {
    var ab = cfg.adBreak;
    if (!ab || !ab.auto || !(ab.spots || []).length || screen !== "video" || inBreak) return;
    var d = new Date(), hm = (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes();
    var atTime = (ab.times || []).indexOf(hm) >= 0 && lastTimeKey !== hm;
    var due = ab.everyMin > 0 && Date.now() - lastBreakAt >= ab.everyMin * 60000;
    if (!atTime && !due) return;
    if (atTime) lastTimeKey = hm;
    var n = Math.max(1, Math.min(10, ab.spotsPerBreak || 2)), out = [];
    for (var i = 0; i < Math.min(n, ab.spots.length); i++) out.push(ab.spots[(breakRot + i) % ab.spots.length]);
    breakRot += out.length;
    startBreak(out, ab.skipAfterSec || 0);
  }, 15000);
  var breakRot = 0;

  // ------------------------------------------------------------ Mesaj (pop-up, broadcast, avi abònman)
  var msgBox = null, msgQueue = [], msgOpen = false;
  function msgLayer() {
    if (!msgBox) {
      msgBox = el("div"); msgBox.id = "gx-msg";
      msgBox.style.cssText = "position:absolute;inset:0;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;z-index:60";
      document.body.appendChild(msgBox);
    }
    return msgBox;
  }
  function popup(title, text, imageUrl, onClose, style) {
    msgQueue.push([title, text, imageUrl, onClose, style]);
    if (!msgOpen) nextMsg();
  }
  function nextMsg() {
    var m = msgQueue.shift(); if (!m) { msgOpen = false; return; }
    msgOpen = true;
    var st = m[4] || {}, b = msgLayer();
    b.innerHTML = '<div style="width:1100px;max-height:900px;overflow:hidden;background:#0F1636;border-radius:22px;padding:50px 60px;text-align:center;box-shadow:0 20px 60px #000">' +
      (m[2] ? '<img src="' + esc(m[2]) + '" style="max-width:100%;max-height:420px;border-radius:12px;margin-bottom:24px">' : "") +
      (m[0] ? '<div style="font-size:48px;font-weight:800;margin-bottom:20px">' + esc(m[0]) + "</div>" : "") +
      '<div style="font-size:34px;line-height:1.35;white-space:pre-wrap;color:' + col(st.color, "#E6E9F8") + ";font-family:" + font(st.font) + '">' + esc(m[1]) + "</div>" +
      '<div style="display:inline-block;margin-top:36px;background:#fff;color:#070B1F;font-size:30px;font-weight:800;padding:14px 60px;border-radius:12px">OK</div></div>';
    b.style.display = "flex";
    b._close = m[3];
  }
  function msgKey(k) {
    if (!msgOpen) return false;
    if (k === 13 || k === 461 || k === 8 || k === 27) {
      msgBox.style.display = "none";
      var c = msgBox._close; msgBox._close = null; if (c) c();
      nextMsg();
    }
    return true;
  }
  function checkMessages() {
    if (screen === "act" || inBreak) return;
    var b = cfg.broadcast;
    if (b && b.message && !seen("b:" + b.id)) {
      var t = { warning: "⚠ Notice", urgent: "🔴 Important" }[b.level] || "📢 Message";
      markSeen("b:" + b.id); popup(t, b.message, null, null, cfg.popupStyle);
    }
    var ps = (cfg.popups || []).filter(function (p) { return p && (p.title || p.message); });
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i], k = "p:" + p.id;
      if (p.showOnce !== false && seen(k)) continue;
      if (shownNow[k]) continue;
      shownNow[k] = 1;
      (function (k2, once) { popup(p.title, p.message, p.imageUrl, function () { if (once) markSeen(k2); }, cfg.popupStyle); })(k, p.showOnce !== false);
      break;
    }
  }
  var shownNow = {};
  var lastNotice = 0;
  function expiryNotice() {
    var n = cfg.expiryNotice;
    if (!n || !n.text || screen === "act") return;
    var rep = Math.max(15, Math.min(1440, n.repeatMin || 120)) * 60000;
    if (lastNotice && Date.now() - lastNotice < rep) return;
    lastNotice = Date.now();
    var e = layer("exp");
    e.style.cssText = "position:absolute;left:50%;top:40px;transform:translateX(-50%);max-width:1500px;text-align:center;font-size:32px;font-weight:700;background:rgba(180,30,30,.9);padding:16px 36px;border-radius:14px;opacity:0;transition:opacity 1s;z-index:40";
    e.textContent = n.text;
    setTimeout(function () { e.style.opacity = "1"; }, 3000);
    setTimeout(function () { e.style.opacity = "0"; }, 3000 + Math.max(4, Math.min(60, n.showSec || 12)) * 1000);
  }
  setInterval(expiryNotice, 60000);

  // ------------------------------------------------------------ Tout ansanm
  function refresh() {
    renderTicker(); renderClock(); renderBug(); renderWatermark(); renderWeather(); renderWeatherBar(); renderCountdown();
    renderScoreboard(); renderLowerBar(); renderSocial(); renderSnipe(); renderIdent(); renderChyrons(); renderBanners(); renderCornerAds();
    root.style.display = inBreak ? "none" : "";
  }

  window.GxGfx = {
    init: function (o) { opts = o || {}; },
    config: function (c) { cfg = c || {}; refresh(); checkMessages(); expiryNotice(); },
    screen: function (s) { if (s === screen) return; screen = s; refresh(); checkMessages(); },
    channelChanged: function () {
      var s = g().snipe, d = g().ident;
      if (s && s.onChannelChange) setTimeout(showSnipe, 2500);
      if (d && d.onChannelChange) setTimeout(showIdent, 400);
    },
    command: function (c) {
      if (c.type === "snipe") { showSnipe(); return true; }
      if (c.type === "ident") { if (g().ident) showIdent(); return true; }
      if (c.type === "adbreak") { startBreak(c.ads || [], c.skipAfterSec || 0); return true; }
      return false;
    },
    /** Preroll: yon piblisite plen ekran anvan premye chanèl la (yon fwa chak fwa w louvri yon chanèl depi lis la). */
    preroll: function (done) {
      var a = (cfg.ads || []).filter(function (x) { return x && x.url && (x.placement === "preroll" || x.placement === "fullscreen"); })[0];
      if (!a) { done(); return; }
      runAds([a], a.skipAfterSec || 0, done);
    },
    key: function (k) { return msgKey(k) || adKey(k); },
    inBreak: function () { return inBreak; },
    message: function (title, text, imageUrl) { popup(title, text, /^https?:\/\//i.test(imageUrl || "") ? imageUrl : null, null, cfg.popupStyle); }
  };
})();
