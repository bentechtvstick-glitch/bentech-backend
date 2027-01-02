// BenPub: app ekran piblisite (digital signage), tankou Bulletin.
// Yon TV nan yon biznis (Fire Stick / Android TV) montre imaj, videyo, paj web oswa YouTube an woulo,
// ak ticker, lè, meteyo, orè pa jou ak lè, epi "anons kominote" ki pase sou ekran plizyè biznis.
// Panel la jere tout ekran yo. TV a pa bezwen MAC ni playlist IPTV: li parèt ak yon kòd 6 chif, ou antre kòd la nan panel la.
import crypto from "node:crypto";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import express from "express";
import fs from "node:fs";
import { fetchWeather } from "./graphics.js";
import { createNotifier } from "./notify.js";

const ONLINE_MS = 75_000;
const PUBLIC_BASE = (process.env.BENPUB_PUBLIC_URL || "https://panel.galaxytvstick.net").replace(/\/+$/, "");   // TV a tcheke panel la chak 20 s
const TYPES = ["image", "video", "web", "youtube", "text"];
const TRANSITIONS = ["fade", "slide", "left", "up", "down", "zoomin", "bounce", "spin", "flip", "blur", "zoom", "pan", "none"];
const DAYS = [0, 1, 2, 3, 4, 5, 6]; // 0 = dimanch

const str = (v, n = 200) => String(v ?? "").trim().slice(0, n);
const num = (v, d, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const isUrl = (u) => /^https?:\/\/\S+$/i.test(String(u || ""));
const hhmm = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? String(v) : "");
const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
const rid = (n = 8) => crypto.randomBytes(n).toString("base64url").slice(0, n);

/** Yon atik (imaj, videyo, paj web, YouTube) ak orè li. */
function cleanItem(x) {
  // Modèl / aplikasyon (meni, pwomosyon, meteyo, dekont, QR…): desen pa motè afichaj la, pa bezwen fichye
  if (x?.type === "app") { const kind = str(x?.kind, 24); if (!/^[a-z0-9]+$/.test(kind)) return null;
    const days = Array.isArray(x?.days) ? [...new Set(x.days.map(Number).filter((d) => DAYS.includes(d)))].sort() : [];
    return { id: str(x?.id, 16) || rid(), type: "app", url: "", kind, title: str(x?.title, 90), body: String(x?.body ?? "").slice(0, 1500),
      color: num(x?.color, 0, 0, 14), look: num(x?.look, 0, 0, 9), font: num(x?.font, 0, 0, 2), durationSec: num(x?.durationSec, 10, 3, 3600),
      on: x?.on !== false, days, from: hhmm(x?.from), to: hhmm(x?.to), startDate: ymd(x?.startDate), endDate: ymd(x?.endDate), fx: FX.includes(x?.fx) ? x.fx : "", business: str(x?.business, 60) }; }
  const url = str(x?.url, 600);
  const isText = x?.type === "text"; // anons tèks: tit + mesaj (+ foto dèyè), pa bezwen lyen
  if (!isText && !isUrl(url)) return null;
  if (isText && !str(x?.title) && !str(x?.text)) return null;
  let type = TYPES.includes(x?.type) ? x.type : guessType(url);
  const days = Array.isArray(x?.days) ? [...new Set(x.days.map(Number).filter((d) => DAYS.includes(d)))].sort() : [];
  return {
    id: str(x?.id, 16) || rid(),
    type, url,
    title: str(x?.title, 80),
    business: str(x?.business, 60),
    durationSec: num(x?.durationSec, type === "youtube" ? 60 : type === "web" ? 30 : 10, 3, 3600),
    on: x?.on !== false,
    days,                       // vid = chak jou
    from: hhmm(x?.from), to: hhmm(x?.to), // vid = tout jounen an
    startDate: ymd(x?.startDate), endDate: ymd(x?.endDate),
    mute: x?.mute !== false,    // videyo / YouTube san son pa defo (yon biznis pa vle bri)
    caption: type === "image" ? str(x?.caption, 120) : "",
    // Foto: kijan l chita sou ekran an (fit = tout foto a ak fon flou, fill = plen ekran, stretch = rale), gwosè % ak efè pa l
    ...(type === "image" ? { fit: ["fit", "fill", "stretch"].includes(x?.fit) ? x.fit : "fit", size: num(x?.size, 100, 40, 100),
      zoom: num(x?.zoom, 100, 100, 300), px: num(x?.px, 50, 0, 100), py: num(x?.py, 50, 0, 100) } : {}),
    fx: FX.includes(x?.fx) ? x.fx : "",       // vid = efè ekran an
    ...(isText ? { url: "", text: str(x?.text, 400), lk: str(x?.lk, 120), color: /^#[0-9a-f]{6}$/i.test(x?.color || "") ? x.color : "#e11d48",
      tc: /^#[0-9a-f]{6}$/i.test(x?.tc || "") ? x.tc : "#15161a", ta: ["slidein", "pop", "type", "rise", "pulse", "shine"].includes(x?.ta) ? x.ta : "", cb: /^#[0-9a-f]{6}$/i.test(x?.cb || "") ? x.cb : "#ffffff", bg: isUrl(x?.bg) ? str(x.bg, 600) : "" } : {}),
  };
}
export const FX = ["fade", "slide", "left", "up", "down", "zoomin", "bounce", "spin", "flip", "blur", "zoom", "pan", "none"];
export function guessType(url) {
  const u = String(url || "").toLowerCase();
  if (/youtube\.com|youtu\.be/.test(u)) return "youtube";
  if (/\.(mp4|webm|mov|m4v|m3u8|mkv)(\?|#|$)/.test(u)) return "video";
  if (/\.(png|jpe?g|gif|webp|bmp)(\?|#|$)/.test(u)) return "image";
  return "web";
}

/** Dispozisyon ekran an: [x, y, lajè, wotè] an %. Premye a = slideshow prensipal la, lòt yo = zòn 2, 3, 4. */
export const MULTI = { h2: [[0, 0, 50, 100], [50, 0, 50, 100]], m2: [[0, 0, 70, 100], [70, 0, 30, 100]], v2: [[0, 0, 100, 76], [0, 76, 100, 24]],
  m3: [[0, 0, 68, 100], [68, 0, 32, 50], [68, 50, 32, 50]], g4: [[0, 0, 50, 50], [50, 0, 50, 50], [0, 50, 50, 50], [50, 50, 50, 50]], m4: [[0, 0, 70, 76], [70, 0, 30, 38], [70, 38, 30, 38], [0, 76, 100, 24]] };
const LOGGED = ["name", "business", "city", "orientation", "lang", "clock", "weather", "ticker", "community", "logo", "logoOp", "logoSz", "h12", "tz", "clockAdj", "progress", "date", "transition", "items", "layout", "zone", "zones", "blocked", "follow"];
function cleanScreen(s, b, by = "") {
  const tkBefore = JSON.stringify(s.ticker || null);
  const before = by ? Object.fromEntries(LOGGED.map((k) => [k, JSON.stringify(s[k] ?? null)])) : null;
  if (b.name !== undefined) s.name = str(b.name, 60);
  if (b.business !== undefined) s.business = str(b.business, 60);
  if (b.city !== undefined) s.city = str(b.city, 40);
  if (b.orientation !== undefined) s.orientation = b.orientation === "portrait" ? "portrait" : "landscape";
  if (b.lang !== undefined) s.lang = ["ht", "en", "fr", "es"].includes(b.lang) ? b.lang : ""; // lang sou TV a (dat, «Anons pa»); vid = lang TV a
  if (b.clock !== undefined) s.clock = !!b.clock;
  if (b.weather !== undefined) s.weather = !!b.weather;
  if (b.ticker !== undefined) s.ticker = { on: !!b.ticker?.on, text: str(b.ticker?.text, 3000), speed: num(b.ticker?.speed, 5, 1, 10), color: /^#[0-9a-f]{6}$/i.test(b.ticker?.color || "") ? b.ticker.color : "#d4a017" };
  // Istwa tout chanjman ekran an: ki moun, ki lè, ki reglaj (pou w ka konnen poukisa yon bagay chanje)
  // Istwa ticker a: ki moun ki chanje l, ki lè (pou w ka konnen poukisa l disparèt)
  if (by && JSON.stringify(s.ticker || null) !== tkBefore) {
    const tk = s.ticker || {}, old = JSON.parse(tkBefore) || {};
    s.tkLog = [{ at: Date.now(), by, on: !!tk.on, n: tk.text ? tk.text.split(/\s*•\s*/).filter(Boolean).length : 0, prev: old.text || "", prevOn: !!old.on }, ...(s.tkLog || [])].slice(0, 8);
  }
  if (b.community !== undefined) s.community = { on: !!b.community?.on, every: num(b.community?.every, 3, 1, 20), qr: !!b.community?.qr };
  if (b.logo !== undefined) s.logo = b.logo !== false;
  if (b.tz !== undefined) { const z = str(b.tz, 60); let ok = !z; try { if (z) { new Intl.DateTimeFormat("en", { timeZone: z }); ok = true; } } catch {} s.tz = ok ? z : ""; } // zòn lè TV a (vid = sa TV a genyen)
  if (b.clockAdj !== undefined) s.clockAdj = num(b.clockAdj, 0, -720, 720); // korije lè a alamen (minit)
  if (b.h12 !== undefined) s.h12 = !!b.h12; // lè a an 12 è (3:45 PM) olye 24 è (15:45)
  if (b.logoOp !== undefined) s.logoOp = num(b.logoOp, 92, 10, 100); // transparans logo a (pou l pa kache sa k sou ekran an)
  if (b.logoSz !== undefined) s.logoSz = num(b.logoSz, 100, 50, 150);
  if (b.progress !== undefined) s.progress = b.progress !== false;
  if (b.date !== undefined) s.date = b.date !== false;
  if (b.transition !== undefined) s.transition = TRANSITIONS.includes(b.transition) ? b.transition : "fade";
  if (b.items !== undefined) s.items = (Array.isArray(b.items) ? b.items : []).slice(0, 200).map(cleanItem).filter(Boolean);
  // Ekran divize an 2: zòn prensipal la (slideshow) + yon dezyèm zòn ak pwòp lis li (fondi, oswa li monte / desann)
  if (b.layout !== undefined) s.layout = b.layout === "split" || MULTI[b.layout] ? b.layout : "full";
  // Plizyè zòn (2, 3 oswa 4): chak zòn anplis gen pwòp lis li (foto, videyo, anons, modèl)
  if (b.zones !== undefined) s.zones = (Array.isArray(b.zones) ? b.zones : []).slice(0, 3).map((z) => ({
    items: (Array.isArray(z?.items) ? z.items : []).slice(0, 60).map(cleanItem).filter((i) => i && ["image", "text", "video", "app"].includes(i.type)) }));
  if (b.zone !== undefined) {
    const z = b.zone || {};
    s.zone = { side: z.side === "left" ? "left" : "right", width: num(z.width, 30, 20, 50), effect: ["fade", "up", "down"].includes(z.effect) ? z.effect : "up",
      items: (Array.isArray(z.items) ? z.items : []).slice(0, 100).map(cleanItem).filter((i) => i && ["image", "text", "video"].includes(i.type)) };
  }
  if (b.blocked !== undefined) s.blocked = !!b.blocked;
  if (b.follow !== undefined) s.follow = b.follow && b.follow !== s.id ? str(b.follow, 20) : "";
  if (before) { const f = LOGGED.filter((k) => JSON.stringify(s[k] ?? null) !== before[k]);
    if (f.length) s.chLog = [{ at: Date.now(), by, f, lang: f.includes("lang") ? s.lang || "" : undefined }, ...(s.chLog || [])].slice(0, 20); }
  return s;
}

export function mountSignage(app, db, { authenticate, auditLog = () => {}, mediaDir = "media" }) {
  const D = () => {
    db.data.signage ||= { screens: [], posts: [] };
    db.data.signage.screens ||= []; db.data.signage.posts ||= []; db.data.signage.accounts ||= [];
    db.data.signage.secret ||= crypto.randomBytes(32).toString("hex");
    // Plan abònman yo (ou ka chanje yo nan panel la). Pri a se pa ekran, pa mwa.
    db.data.signage.plans ||= [
      { id: "basic", name: "Basic", screens: 1, community: false, price: 20 },
      { id: "pro", name: "Pro", screens: 3, community: true, price: 15 },
    ];
    db.data.signage.trialDays ??= 7;
    return db.data.signage;
  };
  /** TV ki ap tann yon chanjman (long-poll): yo resevwa l touswit, pa bezwen tann 20 s. */
  const waiters = new Set();
  let wakeT = null;
  const wake = () => { if (wakeT) return; wakeT = setTimeout(() => { wakeT = null; for (const w of [...waiters]) { try { w.check(); } catch {} } }, 150); };
  setInterval(wake, 10_000).unref?.(); // anons ki gen lè kòmanse/fini, ak orè atik yo
  const save = () => { wake(); return db.write().catch(() => {}); };
  // Paj web BenPub yo: /benpub/tv (lektè pou nenpòt Smart TV oswa òdinatè) ak /benpub/ (kont biznis)
  const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "benpub");
  app.get("/benpub", (req, res) => res.redirect(302, "/benpub/"));
  app.get("/benpub/tv", (req, res) => res.sendFile(path.join(pub, "tv.html")));
  // Chak deplwaman gen pwòp vèsyon: navigatè a pa ka melanje yon ansyen admin.js ak yon nouvo admin.html.
  const BUILD = String(process.env.RENDER_GIT_COMMIT || "").slice(0, 7) || Date.now().toString(36);
  const BUILT_AT = new Date();
  let adminHtml = null;
  app.get(["/benpub/admin", "/benpub/admin/"], (req, res) => {
    try { adminHtml ||= fs.readFileSync(path.join(pub, "admin.html"), "utf8").replace(/(\/benpub\/admin(?:-i18n)?\.(?:js|css))"/g, `$1?v=${BUILD}"`)
      .replace("<b>BenPub · Admin</b>", `<b>BenPub · Admin</b><small class="bp-build" title="${BUILD}">${BUILT_AT.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</small>`); }
    catch { return res.sendFile(path.join(pub, "admin.html")); }
    res.set("Cache-Control", "no-cache").type("html").send(adminHtml);
  });
  app.use("/benpub", express.static(pub, { maxAge: "10m", setHeaders: (r, f) => { if (/\.(html|js|css)$/.test(f)) r.setHeader("Cache-Control", "no-cache"); } }));
  const byId = (id) => D().screens.find((s) => s.id === id);
  const online = (s) => Date.now() - (s.lastSeen || 0) < ONLINE_MS;
  const newCode = () => { let c; do c = String(crypto.randomInt(100000, 1000000)); while (D().screens.some((s) => s.code === c)); return c; };

  // Meteyo pou ekran yo (kach 15 minit pa vil)
  const wx = new Map();
  const weatherFor = (city) => {
    const k = String(city || "").toLowerCase(); if (!k) return null;
    const c = wx.get(k);
    if (!c || Date.now() - c.at > 15 * 60_000) {
      wx.set(k, { at: Date.now(), data: c?.data || null });
      fetchWeather(city).then((d) => wx.set(k, { at: Date.now(), data: d })).catch(() => {});
    }
    const d = wx.get(k)?.data;
    return d && Number.isFinite(d.tempC) ? { city: d.city, tempC: Math.round(d.tempC), tempF: Math.round(d.tempC * 9 / 5 + 32), icon: d.icon } : null;
  };

  /** Sa TV a resevwa: atik ekran an + anons kominote yo, ak yon "sig" pou l konnen lè gen chanjman. */
  // Anons pou tout ekran yo (panel → «Tout ekran yo»): «takeover» = se sèl li ki pase; «mix» = li ajoute nan lis chak ekran
  const bcActive = () => { const b = D().broadcast; if (!b?.on || !(b.items || []).length) return null; const n = Date.now(); if (b.start && n < b.start) return null; if (b.end && n > b.end) return null; return b; };
  const broadcastFor = (s) => {
    const b = bcActive(); if (!b || (b.screens?.length && !b.screens.includes(s.id))) return {};
    const items = b.items.filter((i) => i.on !== false).map((i) => ({ ...i, broadcast: true }));
    return b.mode === "takeover" ? { items, community: null, broadcast: b.id } : { items: [...items, ...(s.items || []).filter((i) => i.on !== false)], broadcast: b.id };
  };
  /** «Swiv yon ekran»: ekran sa a montre egzakteman sa ekran prensipal la montre (atik, zòn, ticker, efè…). */
  const leaderOf = (s) => { let cur = s; const seen = new Set([s.id]);
    for (let i = 0; i < 5 && cur.follow; i++) { const nx = byId(cur.follow); if (!nx || !nx.claimed || seen.has(nx.id)) break; seen.add(nx.id); cur = nx; }
    return cur; };
  /** Ekran ki pa gen zòn lè: pran sa pi fò ekran yo genyen, pou tout TV yo montre menm lè. */
  const commonTz = () => { const c = {}; for (const x of D().screens) if (x.claimed && x.tz) c[x.tz] = (c[x.tz] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || ""; };
  const SHARED = ["items", "zone", "zones", "layout", "ticker", "transition", "community"]; // sa ki pase sou ekran an; aparans lan (lè, dat, logo, meteyo, lang) rete pou chak ekran
  const configFor = (s0) => {
    const L = leaderOf(s0), s = L === s0 ? s0 : { ...s0, ...Object.fromEntries(SHARED.map((k) => [k, L[k]])), city: s0.city || L.city };
    const posts = s.community?.on ? D().posts.filter((p) => p.on !== false && (p.status || "approved") === "approved" && (!p.screens?.length || p.screens.includes(s.id))) : [];
    const body = {
      id: s.id, name: s.name || "", business: s.business || "",
      orientation: s.orientation || "landscape", lang: s0.lang || L.lang || "", // lang ekran sa a si l genyen youn, sinon lang ekran prensipal la
      clock: s.clock !== false, h12: !!s.h12, tz: s0.tz || commonTz(), clockAdj: s0.clockAdj || 0, logo: s.logo !== false, logoOp: s.logoOp ?? 92, logoSz: s.logoSz ?? 100, transition: s.transition || "fade", progress: s.progress !== false, date: s.date !== false,
      weather: s.weather && s.city ? weatherFor(s.city) : null,
      ticker: s.ticker?.on && s.ticker.text ? s.ticker : null,
      items: (s.items || []).filter((i) => i.on !== false),
      community: posts.length ? { every: s.community.every || 3, items: posts.map(({ contact, from, ...p }) => p) } : null,
      // Kòd QR sou TV a: moun nan kominote a eskane l pou voye yon anons (apwobasyon admin anvan l parèt)
      qr: s.community?.qr && D().publicPost?.on !== false ? { url: `${PUBLIC_BASE}/benpub/post?s=${encodeURIComponent(s0.id)}`, text: D().publicPost?.cta || "📱 Poste anons ou isit" } : null,
      ...broadcastFor(s),
      zone: s.layout === "split" && (s.zone?.items || []).some((i) => i.on !== false) ? { ...s.zone, items: s.zone.items.filter((i) => i.on !== false) } : null,
      // Plizyè zòn: TV a mete slideshow la nan premye rektang lan, epi yon paj /benpub/zone.html pou chak lòt zòn
      multi: MULTI[s.layout] ? { layout: s.layout, rects: MULTI[s.layout], zones: MULTI[s.layout].slice(1).map((_, n) => ({
        url: `${PUBLIC_BASE}/benpub/zone.html?id=${encodeURIComponent(s0.id)}&k=${encodeURIComponent(s0.key)}&z=${n}`,
        items: ((s.zones || [])[n]?.items || []).filter((i) => i.on !== false) })) } : null,
      blocked: !!s.blocked,
      update: s.updReq || 0, // panel la peze «Voye mizajou»
    };
    // TV yo (menm ansyen vèsyon app la) montre yon modèl/aplikasyon tankou yon paj web: /benpub/slide.html#<done yo>
    const tv = (i) => i.type !== "app" ? i : { ...i, type: "web", app: i.kind, url: `${PUBLIC_BASE}/benpub/slide.html#` + Buffer.from(JSON.stringify({ kind: i.kind, title: i.title, body: i.body, color: i.color, look: i.look, font: i.font })).toString("base64url") };
    body.items = body.items.map(tv); if (body.zone) body.zone = { ...body.zone, items: body.zone.items.map(tv) };
    body.sig = crypto.createHash("sha1").update(JSON.stringify({ ...body, weather: body.weather && [body.weather.tempC, body.weather.icon] })).digest("hex").slice(0, 12);
    return body;
  };

  // ---------------- TV a (pa bezwen login: id + kle sekrè) ----------------
  /** TV a limen: li jwenn (oswa li kreye) ekran li, ak yon kòd 6 chif si panel la poko pran l. */
  app.post("/api/signage/hello", (req, res) => {
    const b = req.body || {};
    const deviceId = str(b.deviceId, 64);
    if (!deviceId) return res.status(400).json({ ok: false, error: "deviceId" });
    let s = D().screens.find((x) => x.deviceId === deviceId && (!b.id || x.id === b.id));
    if (!s) {
      s = { id: "S" + rid(7), key: rid(24), deviceId, code: newCode(), claimed: false, name: "", business: "", city: "", items: [], clock: true, weather: false,
        ticker: { on: false, text: "", speed: 5, color: "#d4a017" }, community: { on: true, every: 3 }, orientation: "landscape", logo: true, createdAt: Date.now() };
      D().screens.push(s);
    }
    s.model = str(b.model, 60); s.appVersion = str(b.appVersion, 20); s.lastSeen = Date.now();
    s.ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
    save();
    res.json({ ok: true, id: s.id, key: s.key, claimed: !!s.claimed, code: s.claimed ? null : s.code });
  });

  /** TV a mande sa pou l montre (chak 20 s). Si anyen pa chanje (?sig=), repons lan kout. */
  app.get("/api/signage/screens/:id/config", (req, res) => {
    const s = byId(req.params.id);
    if (!s || s.key !== String(req.query.k || req.headers["x-screen-key"] || "")) return res.status(404).json({ ok: false, error: "unknown" });
    s.lastSeen = Date.now(); s.ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
    if (req.query.zone === "1") return res.json({ ok: true, ...(s.claimed ? configFor(s) : { claimed: false }), ts: Date.now() }); // paj yon zòn: pa konte l kòm TV a
    if (s.claimed) track(s, req.query.now ? str(req.query.now, 120) : "");
    if (req.query.now) s.nowPlaying = str(req.query.now, 120);
    if (req.query.v) s.appVersion = str(req.query.v, 20);
    if (req.query.upd !== undefined) s.updState = str(req.query.upd, 80);
    const reply = (sc) => { if (!sc.claimed) { if (!sc.code) sc.code = newCode(); return { ok: true, claimed: false, code: sc.code }; } return { ok: true, claimed: true, ...configFor(sc) }; };
    const sig = String(req.query.sig || ""), first = reply(s);
    const same = (r) => r.claimed && sig && r.sig === sig;
    // App ki konn tann (wait=1): kenbe demann lan jiska 25 s; reponn touswit kou gen yon chanjman nan panel la.
    if (req.query.wait === "1" && (same(first) || (!first.claimed && !s.claimed))) {
      const w = { done: false };
      const finish = (r) => { if (w.done) return; w.done = true; waiters.delete(w); clearTimeout(w.t); const sc = byId(s.id); if (sc) sc.lastSeen = Date.now();
        if (!res.writableEnded) res.json({ ...(r ? r : first.claimed ? { ok: true, claimed: true, same: true, sig } : first), ts: Date.now() }); };
      w.check = () => { const sc = byId(s.id); if (!sc) return finish(null); const r = reply(sc);
        if (first.claimed ? !same(r) : r.claimed) finish(r); };
      w.t = setTimeout(() => finish(null), 25_000);
      waiters.add(w); res.on("close", () => { w.done = true; waiters.delete(w); clearTimeout(w.t); });
      return;
    }
    if (same(first)) return res.json({ ok: true, claimed: true, same: true, sig, ts: Date.now() }); // ts: lè sèvè a, pou TV a korije pwòp lè li
    res.json({ ...first, ts: Date.now() });
  });

  // ---------------- Panel la ----------------
  const present = (s) => ({
    id: s.id, name: s.name, business: s.business, city: s.city, orientation: s.orientation || "landscape", lang: s.lang || "", tkLog: s.tkLog || [], chLog: s.chLog || [],
    follow: s.follow || "", clock: s.clock !== false, h12: !!s.h12, tz: s.tz || "", clockAdj: s.clockAdj || 0, weather: !!s.weather, logo: s.logo !== false, logoOp: s.logoOp ?? 92, logoSz: s.logoSz ?? 100, transition: s.transition || "fade", progress: s.progress !== false, date: s.date !== false, layout: s.layout || "full", zones: s.zones || [], zone: s.zone || { side: "right", width: 30, effect: "up", items: [] }, ticker: s.ticker || { on: false, text: "" }, community: s.community || { on: true, every: 3 },
    items: s.items || [], blocked: !!s.blocked, model: s.model || "", appVersion: s.appVersion || "", updState: s.updState || "", ip: s.ip || "",
    online: online(s), lastSeen: s.lastSeen || 0, nowPlaying: online(s) ? s.nowPlaying || "" : "", createdAt: s.createdAt || 0,
  });

  // Dènye vèsyon BenPub ki pibliye (GitHub Releases), kach 10 minit
  let latest = { at: 0, build: 0 };
  const latestBuild = () => {
    if (Date.now() - latest.at > 10 * 60_000) {
      latest.at = Date.now();
      fetch("https://github.com/bentechtvstick-glitch/bentech-backend/releases/download/apk-latest/version-benpub.json?t=" + Date.now())
        .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.build) latest.build = +j.build; }).catch(() => {});
    }
    return latest.build;
  };

  /** «📲 Voye mizajou»: ekran yo tcheke nouvo vèsyon an touswit (nan mwens pase 20 s). */
  app.post("/api/signage/update", authenticate, (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : null;
    const list = D().screens.filter((s) => s.claimed && (!ids || ids.includes(s.id)));
    const now = Date.now();
    for (const s of list) { s.updReq = now; s.updState = "requested"; }
    latest.at = 0; latestBuild();
    save(); auditLog("signage-update", `BenPub update → ${list.length} ekran`, req.user?.sub || "admin");
    res.json({ ok: true, sent: list.length, online: list.filter(online).length });
  });

  app.get("/api/signage/screens", authenticate, (req, res) => {
    // TV ki fèk enstale BenPub yo parèt touswit nan panel la (menm jan ak Galaxy / Ben Tech): ou jis klike «Ajoute»
    const waiting = D().screens.filter((s) => !s.claimed && Date.now() - (s.lastSeen || 0) < 10 * 60_000)
      .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0))
      .map((s) => ({ code: s.code, model: s.model || "", appVersion: s.appVersion || "", ip: s.ip || "", online: online(s), lastSeen: s.lastSeen || 0 }));
    res.json({ ok: true, screens: D().screens.filter((s) => s.claimed).map(present), waiting: waiting.length, pending: waiting, latest: latestBuild() });
  });

  /** Antre kòd 6 chif ki sou TV a pou mete l nan panel la. */
  app.post("/api/signage/claim", authenticate, (req, res) => {
    const b = req.body || {};
    const code = String(b.code || "").replace(/\D/g, "");
    const s = D().screens.find((x) => !x.claimed && x.code === code);
    if (!s) return res.status(404).json({ ok: false, error: "Kòd sa a pa koresponn ak okenn ekran. Gade kòd ki sou TV a ankò." });
    s.claimed = true; s.code = null; s.claimedAt = Date.now();
    // «Sa pou l montre»: kopye lis ak reglaj yon lòt ekran (egz: menm meni sou 2 TV)
    const src = b.copyFrom && byId(b.copyFrom);
    if (src && src.claimed) {
      for (const k of ["city", "orientation", "clock", "weather", "logo", "date", "progress", "transition", "layout"]) if (src[k] !== undefined) s[k] = src[k];
      if (src.zone) s.zone = { ...src.zone, items: (src.zone.items || []).map((i) => ({ ...i, id: rid() })) };
      if (src.zones) s.zones = src.zones.map((z) => ({ items: (z.items || []).map((i) => ({ ...i, id: rid() })) }));
      if (JSON.stringify(src.ticker || null) !== JSON.stringify(s.ticker || null)) s.tkLog = [{ at: Date.now(), by: "copy:" + (src.name || src.id), on: !!src.ticker?.on, n: src.ticker?.text ? src.ticker.text.split(/\s*•\s*/).filter(Boolean).length : 0 }, ...(s.tkLog || [])].slice(0, 8);
      s.ticker = src.ticker ? { ...src.ticker } : s.ticker; s.community = src.community ? { ...src.community } : s.community;
      s.items = (src.items || []).map((i) => ({ ...i, id: rid() }));
    }
    cleanScreen(s, { name: b.name || "Ekran " + (D().screens.filter((x) => x.claimed).length), business: b.business || src?.business || "", city: b.city || src?.city || "" });
    // Nouvo ekran: pran lang ak logo (transparans, gwosè) pi fò ekran yo genyen deja, pou w pa oblije remete yo chak fwa
    if (!src) { const others = D().screens.filter((x) => x.claimed && x.id !== s.id);
      const common = (k) => { const c = {}; for (const o of others) if (o[k] !== undefined && o[k] !== "") c[JSON.stringify(o[k])] = (c[JSON.stringify(o[k])] || 0) + 1; const best = Object.keys(c).sort((a, b) => c[b] - c[a])[0]; return best === undefined ? undefined : JSON.parse(best); };
      for (const k of ["lang", "logoOp", "logoSz", "logo", "date", "clock", "h12", "tz", "clockAdj", "transition"]) { const v = common(k); if (v !== undefined && s[k] === undefined) s[k] = v; } }
    // Mete l nan kont yon biznis (li ka chanje l sou telefòn li)
    let acctMsg = "";
    const a = b.account && D().accounts.find((x) => x.id === b.account);
    if (a) {
      const max = planOf(a).screens || 99;
      if ((a.screens || []).length < max) { a.screens = [...(a.screens || []), s.id]; if (!s.business) s.business = a.name; }
      else acctMsg = `Plan ${planOf(a).name} ${a.name} gen dwa ${max} ekran sèlman: ekran an ajoute, men li pa nan kont lan.`;
    }
    save(); auditLog("signage-claim", `${s.name} (${s.id})`, req.user?.sub || "admin");
    if (acctMsg) return res.status(201).json({ ok: true, screen: present(s), warning: acctMsg });
    res.status(201).json({ ok: true, screen: present(s) });
  });

  app.patch("/api/signage/screens/:id", authenticate, (req, res) => {
    const s = byId(req.params.id); if (!s || !s.claimed) return res.status(404).json({ ok: false, error: "Ekran sa a pa egziste" });
    cleanScreen(s, req.body || {}, "admin"); s.updatedAt = Date.now();
    save(); res.json({ ok: true, screen: present(s) });
  });

  /** Kopye atik yon ekran sou lòt ekran (egz: menm meni nan 3 TV). */
  app.post("/api/signage/screens/:id/copy", authenticate, (req, res) => {
    const s = byId(req.params.id); if (!s) return res.status(404).json({ ok: false, error: "Ekran sa a pa egziste" });
    const to = (Array.isArray(req.body?.to) ? req.body.to : []).map(byId).filter((x) => x && x !== s && x.claimed);
    for (const t of to) { t.items = (s.items || []).map((i) => ({ ...i, id: rid() })); t.chLog = [{ at: Date.now(), by: "copy:" + (s.name || s.id), f: ["items"] }, ...(t.chLog || [])].slice(0, 20); }
    save(); res.json({ ok: true, copied: to.length });
  });

  // Done deyò pou aplikasyon yo (meteyo MET Norway, nouvèl RSS, to chanj, tranblemanntè) — pwoteje kont adrès prive, ak kach
  if (!process.env.PUBLIC_URL) process.env.PUBLIC_URL = PUBLIC_BASE; // MET Norway mande yon idantifikasyon
  let EXT = null; try { EXT = createRequire(import.meta.url)("./benpub-ext.cjs"); } catch (e) { console.error("benpub-ext:", e.message); }
  const extHits = new Map();
  app.get("/api/ext/:name", async (req, res) => {
    const f = EXT && Object.hasOwn(EXT.API, req.params.name) && EXT.API[req.params.name]; if (!f) return res.status(404).json({ error: "Pa jwenn." });
    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim(), t = extHits.get(ip) || [0, Date.now()];
    if (Date.now() - t[1] > 600_000) { t[0] = 0; t[1] = Date.now(); } if (++t[0] > 600) return res.status(429).json({ error: "Twòp demann." }); extHits.set(ip, t);
    try { res.set("Cache-Control", "no-store").json(await f(new URL(req.originalUrl || req.url, "http://x").searchParams)); }
    catch (e) { res.status(422).json({ error: e instanceof EXT.ExtErr ? e.message : "Nou pa ka jwenn done yo." }); }
  });

  /** Ansyen ticker ekran sa a nan kopi otomatik yo (sèlman li, pa janm chanje anyen). */
  app.get("/api/signage/screens/:id/old-tickers", authenticate, async (req, res) => {
    const id = req.params.id, out = [];
    const dbFile = path.resolve(process.env.DB_FILE || "./db.json"), dir = process.env.BACKUP_DIR || path.join(path.dirname(dbFile), "backups");
    let files = []; try { files = fs.readdirSync(dir).filter((f) => /^galaxy-auto-.*\.json\.gz$/.test(f)).sort().reverse().slice(0, 10); } catch {}
    for (const f of files) {
      try { const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f))).toString("utf8"));
        const sc = (j.data?.signage?.screens || []).find((x) => x.id === id); const tk = sc?.ticker;
        if (tk?.text) out.push({ from: "backup", at: Date.parse(j.savedAt) || fs.statSync(path.join(dir, f)).mtimeMs, text: tk.text, on: !!tk.on }); } catch {}
    }
    const s = byId(id); for (const l of s?.tkLog || []) if (l.prev) out.push({ from: "log", at: l.at, text: l.prev, on: !!l.prevOn, by: l.by });
    const seen = new Set(); res.json({ ok: true, tickers: out.sort((a, b) => b.at - a.at).filter((x) => !seen.has(x.text) && seen.add(x.text)) });
  });

  app.delete("/api/signage/screens/:id", authenticate, (req, res) => {
    const d = D(); const i = d.screens.findIndex((s) => s.id === req.params.id);
    if (i < 0) return res.status(404).json({ ok: false, error: "Ekran sa a pa egziste" });
    const [s] = d.screens.splice(i, 1);
    for (const p of d.posts) if (Array.isArray(p.screens)) p.screens = p.screens.filter((x) => x !== s.id);
    save(); auditLog("signage-delete", `${s.name} (${s.id})`, req.user?.sub || "admin");
    res.json({ ok: true });
  });

  // Anons kominote: yon biznis poste, li pase sou ekran tout biznis ki aksepte kominote a (oswa sou ekran ou chwazi yo)
  app.get("/api/signage/posts", authenticate, (req, res) => res.json({ ok: true, posts: D().posts }));
  app.put("/api/signage/posts", authenticate, (req, res) => {
    const ids = new Set(D().screens.map((s) => s.id));
    D().posts = (Array.isArray(req.body?.posts) ? req.body.posts : []).slice(0, 300).map((p) => {
      const it = cleanItem(p); if (!it) return null;
      it.screens = Array.isArray(p.screens) ? p.screens.filter((x) => ids.has(x)) : [];
      it.status = ["pending", "approved", "rejected"].includes(p.status) ? p.status : "approved";
      if (p.by) it.by = str(p.by, 20);
      if (p.postedAt) it.postedAt = +p.postedAt || 0;
      if (p.contact) it.contact = str(p.contact, 120);
      if (p.from) it.from = str(p.from, 20);
      return it;
    }).filter(Boolean);
    save(); res.json({ ok: true, posts: D().posts });
  });

  // ======================= Rapò: konbyen tan chak ekran sou entènèt, konbyen fwa chak anons pase =======================
  // TV a mande panel la chak ~20 s: chak demann = 1/3 minit sou entènèt. Lè non sa k ap pase a chanje = 1 fwa li pase.
  const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
  const track = (s, now) => {
    const st = (D().stats ||= {}), k = dayKey(), d = ((st[s.id] ||= {})[k] ||= { polls: 0, plays: {} });
    const gap = Date.now() - (s.lastPollAt || 0); s.lastPollAt = Date.now();
    if (gap > 5000) d.polls += gap < 90_000 ? Math.round(gap / 2000) / 10 : 1; // 1 = 20 s sou entènèt (TV ki tann 25 s yo konte kòrèk)
    if (now && now !== s.lastCounted) { d.plays[now] = (d.plays[now] || 0) + 1; s.lastCounted = now; }
    if (Math.random() < 0.01) { const old = dayKey(Date.now() - 62 * 86400_000); for (const id of Object.keys(st)) for (const day of Object.keys(st[id])) if (day < old) delete st[id][day]; }
  };
  /** Rapò pou X dènye jou yo: minit sou entènèt, % tan, atik ki pase plis yo. */
  app.get("/api/signage/report", authenticate, (req, res) => {
    const days = num(req.query.days, 7, 1, 60), st = D().stats || {}, from = dayKey(Date.now() - (days - 1) * 86400_000);
    const posts = new Map(D().posts.map((p) => [p.title || p.business || String(p.url || "").split("/").pop().slice(0, 60), p]));
    const screens = D().screens.filter((x) => x.claimed).map((sc) => {
      let polls = 0; const plays = {};
      for (const [day, d] of Object.entries(st[sc.id] || {})) if (day >= from) { polls += d.polls || 0; for (const [l, n] of Object.entries(d.plays || {})) plays[l] = (plays[l] || 0) + n; }
      const mins = Math.round(polls / 3), total = days * 1440;
      return { id: sc.id, name: sc.name, business: sc.business, online: online(sc), mins, pct: Math.min(100, Math.round((mins / total) * 1000) / 10),
        plays: Object.entries(plays).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([label, n]) => ({ label, n, community: posts.has(label), by: posts.get(label)?.business || "" })) };
    });
    // Anons kominote: total sou tout ekran yo (pou montre biznis yo konbyen fwa anons yo pase)
    const comm = {};
    for (const sc of screens) for (const p of sc.plays) if (p.community) { const c = (comm[p.label] ||= { label: p.label, by: p.by, n: 0, screens: 0 }); c.n += p.n; c.screens++; }
    res.json({ ok: true, days, screens, community: Object.values(comm).sort((a, b) => b.n - a.n) });
  });

  /** «Tout ekran yo montre menm bagay»: tout ekran yo (oswa sa w chwazi yo) swiv ekran prensipal la. leader "" = sispann swiv. */
  app.post("/api/signage/follow", authenticate, (req, res) => {
    const leader = str(req.body?.leader, 20), L = leader && byId(leader);
    if (leader && (!L || !L.claimed)) return res.status(404).json({ ok: false, error: "Ekran sa a pa egziste" });
    if (L) L.follow = "";
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : null;
    const list = D().screens.filter((x) => x.claimed && x.id !== leader && (!ids || ids.includes(x.id)));
    for (const sc of list) { if ((sc.follow || "") !== (leader || "")) sc.chLog = [{ at: Date.now(), by: "follow", f: ["follow"] }, ...(sc.chLog || [])].slice(0, 20); sc.follow = leader || ""; }
    save(); auditLog("signage-follow", `${list.length} ekran → ${L ? L.name : "(pèsonn)"}`, req.user?.sub || "admin");
    res.json({ ok: true, changed: list.length });
  });

  // ======================= Chanje tout ekran yo an menm tan =======================
  const BULK = ["transition", "clock", "weather", "logo", "date", "progress", "ticker", "community", "orientation", "lang", "logoOp", "logoSz", "h12", "tz", "clockAdj"];
  app.post("/api/signage/bulk", authenticate, (req, res) => {
    const set = req.body?.set || {}, ids = Array.isArray(req.body?.ids) ? req.body.ids : null, body = {};
    for (const k of BULK) if (set[k] !== undefined) body[k] = set[k];
    if (!Object.keys(body).length) return res.status(400).json({ ok: false, error: "Chwazi omwen yon bagay pou chanje." });
    const list = D().screens.filter((x) => x.claimed && (!ids || ids.includes(x.id)));
    for (const sc of list) { const b = { ...body }; if (b.ticker) b.ticker = { ...(sc.ticker || {}), ...b.ticker }; if (b.community) b.community = { ...(sc.community || {}), ...b.community }; cleanScreen(sc, b, "bulk"); sc.updatedAt = Date.now(); }
    save(); auditLog("signage-bulk", `${Object.keys(body).join(",")} → ${list.length} ekran`, req.user?.sub || "admin");
    res.json({ ok: true, changed: list.length });
  });

  // ======================= Anons pou tout ekran yo =======================
  /** Poukisa anons lan pa pase (pou panel la ka di l klè). */
  const bcWhy = () => { const b = D().broadcast; if (!b?.on) return "off"; if (!(b.items || []).length) return "empty"; const n = Date.now();
    if (b.end && b.start && b.end <= b.start) return "badRange"; if (b.end && n > b.end) return "ended"; if (b.start && n < b.start) return "later"; return ""; };
  app.get("/api/signage/broadcast", authenticate, (req, res) => res.json({ ok: true, broadcast: D().broadcast || null, active: !!bcActive(), why: bcWhy() }));
  app.put("/api/signage/broadcast", authenticate, (req, res) => {
    const b = req.body || {}, ids = new Set(D().screens.map((x) => x.id));
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 20).map(cleanItem).filter(Boolean);
    const start = b.start ? Date.parse(b.start) : 0, end = b.end ? Date.parse(b.end) : 0;
    D().broadcast = { id: rid(), on: !!b.on && items.length > 0, mode: b.mode === "takeover" ? "takeover" : "mix", items,
      start: Number.isFinite(start) ? start : 0, end: Number.isFinite(end) ? end : 0,
      screens: (Array.isArray(b.screens) ? b.screens : []).filter((x) => ids.has(x)), updatedAt: Date.now() };
    save(); auditLog("signage-broadcast", `${D().broadcast.on ? "ON" : "OFF"} ${D().broadcast.mode} ${items.length} atik`, req.user?.sub || "admin");
    res.json({ ok: true, broadcast: D().broadcast, active: !!bcActive(), why: bcWhy() });
  });

  // ======================= Kont biznis (tankou bulletin.io) =======================
  // Chak biznis gen yon kòd (egz: BP-4821) ak yon PIN 6 chif. Li konekte sou /benpub/ (telefòn li),
  // li chanje sa ki sou ekran pa l yo sèlman, epi li voye anons kominote ke ou apwouve anvan yo pase.
  const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString("hex");
  const newPin = () => String(crypto.randomInt(100000, 1000000));
  const newAcctCode = () => { let c; do c = "BP-" + crypto.randomInt(1000, 10000); while (D().accounts.some((a) => a.code === c)); return c; };
  const sign = (o) => { const b = Buffer.from(JSON.stringify(o)).toString("base64url"); return b + "." + crypto.createHmac("sha256", D().secret).update(b).digest("base64url"); };
  const unsign = (t) => {
    const [b, sig] = String(t || "").split("."); if (!b || !sig) return null;
    const ok = crypto.createHmac("sha256", D().secret).update(b).digest("base64url");
    if (ok.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(ok), Buffer.from(sig))) return null;
    try { const o = JSON.parse(Buffer.from(b, "base64url").toString()); return o.exp > Date.now() ? o : null; } catch { return null; }
  };
  const DAY = 24 * 3600_000;
  const planOf = (a) => D().plans.find((p) => p.id === a.plan) || D().plans[0] || { id: "", name: "", screens: 99, community: true, price: 0 };
  /** Abònman: «trial» (esè gratis), «active», «expired». Lè l fini, biznis la pa ka konekte ankò (ekran an kontinye mache). */
  const subOf = (a) => {
    const exp = a.expiresAt || 0, left = exp ? Math.ceil((exp - Date.now()) / DAY) : null;
    return { plan: planOf(a).id, planName: planOf(a).name, expiresAt: exp, daysLeft: left, trial: !!a.trial,
      state: !exp ? "none" : Date.now() > exp ? "expired" : a.trial ? "trial" : "active" };
  };
  const acct = (a) => ({ id: a.id, code: a.code, name: a.name, phone: a.phone || "", email: a.email || "", hasPass: !!a.passHash, screens: a.screens || [], canPost: a.canPost !== false, createdAt: a.createdAt || 0, lastLogin: a.lastLogin || 0,
    sub: subOf(a), payments: (a.payments || []).slice(-12) });

  // --- Panel la (ou) ---
  app.get("/api/signage/accounts", authenticate, (req, res) => res.json({ ok: true, accounts: D().accounts.map(acct) }));
  /** Imèl + modpas pou yon kont biznis (chak imèl inik). Retounen yon mesaj erè oswa "". */
  const setLogin = (a, b) => {
    if (b.email !== undefined) { const em = str(b.email, 120).toLowerCase();
      if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return "Imèl la pa bon.";
      if (em && D().accounts.some((x) => x !== a && x.email === em)) return "Yon lòt kont gen imèl sa a deja.";
      a.email = em; }
    if (b.password !== undefined && b.password !== "") { const pw = String(b.password); if (pw.length < 8) return "Modpas la dwe gen omwen 8 karaktè.";
      a.passSalt = rid(16); a.passHash = hashPin(pw, a.passSalt); a.ver = (a.ver || 1) + 1; } // ansyen koneksyon yo fini
    return "";
  };
  app.post("/api/signage/accounts", authenticate, (req, res) => {
    const b = req.body || {}; const name = str(b.name, 60);
    if (!name) return res.status(400).json({ ok: false, error: "Ekri non biznis la." });
    const ids = new Set(D().screens.map((x) => x.id));
    const pin = newPin(), salt = rid(16);
    const plan = D().plans.find((p) => p.id === b.plan) || D().plans[0];
    const trialDays = b.trial === false ? 0 : num(b.trialDays ?? D().trialDays, 7, 0, 90);
    const a = { id: "A" + rid(7), code: newAcctCode(), name, phone: str(b.phone, 30), salt, pinHash: hashPin(pin, salt), screens: (Array.isArray(b.screens) ? b.screens : []).filter((x) => ids.has(x)).slice(0, plan?.screens || 99),
      canPost: b.canPost !== false, ver: 1, createdAt: Date.now(), plan: plan?.id || "", trial: trialDays > 0, expiresAt: Date.now() + (trialDays > 0 ? trialDays : 0) * DAY, payments: [] };
    const le = setLogin(a, { email: b.email, password: b.password }); if (le) return res.status(400).json({ ok: false, error: le });
    D().accounts.push(a); save(); auditLog("benpub-account", `${a.code} ${a.name}`, req.user?.sub || "admin");
    res.status(201).json({ ok: true, account: acct(a), pin });
  });
  app.patch("/api/signage/accounts/:id", authenticate, (req, res) => {
    const a = D().accounts.find((x) => x.id === req.params.id); if (!a) return res.status(404).json({ ok: false, error: "Kont sa a pa egziste" });
    const b = req.body || {}; const ids = new Set(D().screens.map((x) => x.id));
    if (b.name !== undefined) a.name = str(b.name, 60) || a.name;
    if (b.plan !== undefined && D().plans.some((p) => p.id === b.plan)) a.plan = b.plan;
    if (b.phone !== undefined) a.phone = str(b.phone, 30);
    if (b.expiresAt !== undefined) { const t = Date.parse(b.expiresAt); if (Number.isFinite(t)) { a.expiresAt = t; a.trial = false; } }
    if (b.screens !== undefined) {
      const list = (Array.isArray(b.screens) ? b.screens : []).filter((x) => ids.has(x)), max = planOf(a).screens || 99;
      if (list.length > max) return res.status(400).json({ ok: false, error: `Plan ${planOf(a).name} la gen dwa ${max} ekran sèlman. Chanje plan an an premye.` });
      a.screens = list;
    }
    if (b.canPost !== undefined) a.canPost = !!b.canPost;
    { const le = setLogin(a, b); if (le) return res.status(400).json({ ok: false, error: le }); }
    save(); res.json({ ok: true, account: acct(a) });
  });
  /** Nouvo PIN (egz: biznis la bliye l). Ansyen koneksyon yo fèmen. */
  app.post("/api/signage/accounts/:id/pin", authenticate, (req, res) => {
    const a = D().accounts.find((x) => x.id === req.params.id); if (!a) return res.status(404).json({ ok: false, error: "Kont sa a pa egziste" });
    const pin = newPin(); a.salt = rid(16); a.pinHash = hashPin(pin, a.salt); a.ver = (a.ver || 1) + 1;
    save(); res.json({ ok: true, pin });
  });
  /** «💵 Renouvle»: ou resevwa lajan an (kach, Zelle, MonCash…). Nou ajoute mwa yo apre dat ekspirasyon an (oswa apre jodi a si l te fini). */
  app.post("/api/signage/accounts/:id/renew", authenticate, (req, res) => {
    const a = D().accounts.find((x) => x.id === req.params.id); if (!a) return res.status(404).json({ ok: false, error: "Kont sa a pa egziste" });
    const months = num(req.body?.months, 1, 1, 36), plan = D().plans.find((p) => p.id === req.body?.plan) || planOf(a);
    const start = Math.max(Date.now(), a.trial ? Date.now() : a.expiresAt || 0);
    const d = new Date(start); d.setMonth(d.getMonth() + months);
    const screens = Math.max(1, (a.screens || []).length);
    const amount = req.body?.amount !== undefined && req.body.amount !== "" ? Math.max(0, Number(req.body.amount) || 0) : Math.round(plan.price * screens * months * 100) / 100;
    a.plan = plan.id; a.trial = false; a.expiresAt = d.getTime(); a.remind = {};
    (a.payments ||= []).push({ at: Date.now(), months, amount, plan: plan.id, screens, note: str(req.body?.note, 80), by: req.user?.sub || "admin" });
    save(); auditLog("benpub-renew", `${a.code} ${a.name}: ${months} mwa, $${amount}`, req.user?.sub || "admin");
    res.json({ ok: true, account: acct(a) });
  });
  app.get("/api/signage/plans", authenticate, (req, res) => res.json({ ok: true, plans: D().plans, trialDays: D().trialDays }));
  app.put("/api/signage/plans", authenticate, (req, res) => {
    const list = (Array.isArray(req.body?.plans) ? req.body.plans : []).slice(0, 10).map((p, i) => ({
      id: str(p.id, 20).toLowerCase().replace(/[^a-z0-9-]/g, "") || "plan" + (i + 1), name: str(p.name, 30) || "Plan " + (i + 1),
      screens: num(p.screens, 1, 1, 100), community: !!p.community, price: Math.max(0, Math.round((Number(p.price) || 0) * 100) / 100),
    }));
    if (!list.length) return res.status(400).json({ ok: false, error: "Fòk gen omwen yon plan." });
    D().plans = list; D().trialDays = num(req.body?.trialDays, 7, 0, 90);
    save(); res.json({ ok: true, plans: D().plans, trialDays: D().trialDays });
  });
  app.delete("/api/signage/accounts/:id", authenticate, (req, res) => {
    const i = D().accounts.findIndex((x) => x.id === req.params.id); if (i < 0) return res.status(404).json({ ok: false, error: "Kont sa a pa egziste" });
    D().accounts.splice(i, 1); save(); res.json({ ok: true });
  });
  /** Apwouve / refize yon anons kominote yon biznis voye. */
  app.post("/api/signage/posts/:id/status", authenticate, (req, res) => {
    const p = D().posts.find((x) => x.id === req.params.id); if (!p) return res.status(404).json({ ok: false, error: "Anons sa a pa egziste" });
    p.status = req.body?.status === "rejected" ? "rejected" : "approved"; save(); res.json({ ok: true, post: p });
  });

  // --- Biznis la (sou telefòn li) ---
  const tries = new Map(); // IP → [kantite, depi]
  app.post("/api/benpub/login", (req, res) => {
    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
    const t = tries.get(ip) || [0, Date.now()]; if (Date.now() - t[1] > 15 * 60_000) { t[0] = 0; t[1] = Date.now(); }
    if (t[0] >= 10) return res.status(429).json({ ok: false, error: "Twòp eseyaj. Eseye ankò nan 15 minit." });
    const raw = String(req.body?.code || req.body?.email || "").trim();
    let a = null;
    if (raw.includes("@")) { // imèl + modpas
      const em = raw.toLowerCase(), pw = String(req.body?.pin || req.body?.password || "");
      a = D().accounts.find((x) => x.email && x.email === em);
      if (!a || !a.passHash || !pw || hashPin(pw, a.passSalt) !== a.passHash) { t[0]++; tries.set(ip, t); return res.status(401).json({ ok: false, error: "Imèl la oswa modpas la pa bon." }); }
    } else { // kòd BP + PIN
      const code = raw.toUpperCase().replace(/^BP-?/, "BP-"), pin = String(req.body?.pin || "").replace(/\D/g, "");
      a = D().accounts.find((x) => x.code === code);
      if (!a || !pin || hashPin(pin, a.salt) !== a.pinHash) { t[0]++; tries.set(ip, t); return res.status(401).json({ ok: false, error: "Kòd la oswa PIN nan pa bon." }); }
    }
    tries.delete(ip);
    if (subOf(a).state === "expired") return res.status(402).json({ ok: false, expired: true, error: "Abònman BenPub ou a fini. Kontakte BenPub pou renouvle l." });
    a.lastLogin = Date.now(); save();
    res.json({ ok: true, token: sign({ a: a.id, v: a.ver || 1, exp: Date.now() + 60 * 24 * 3600_000 }), name: a.name });
  });
  const biz = (req, res, next) => {
    const o = unsign(String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""));
    const a = o && D().accounts.find((x) => x.id === o.a && (x.ver || 1) === o.v);
    if (!a) return res.status(401).json({ ok: false, error: "Konekte ankò." });
    if (subOf(a).state === "expired") return res.status(402).json({ ok: false, expired: true, error: "Abònman BenPub ou a fini. Kontakte BenPub pou renouvle l." });
    req.acct = a; next();
  };  /** Biznis la chanje pwòp modpas li (oswa mete premye a), ak PIN oswa ansyen modpas la. */
  app.post("/api/benpub/password", biz, (req, res) => {
    const a = req.acct, b = req.body || {}, old = String(b.old || "");
    const okOld = (a.passHash && hashPin(old, a.passSalt) === a.passHash) || hashPin(old.replace(/\D/g, ""), a.salt) === a.pinHash;
    if (!okOld) return res.status(401).json({ ok: false, error: "Ansyen modpas la (oswa PIN nan) pa bon." });
    const le = setLogin(a, { email: b.email, password: b.password }); if (le) return res.status(400).json({ ok: false, error: le });
    save(); res.json({ ok: true, token: sign({ a: a.id, v: a.ver || 1, exp: Date.now() + 60 * 24 * 3600_000 }), email: a.email || "" });
  });

  const bizScreen = (s) => ({ id: s.id, name: s.name, business: s.business, online: online(s), lastSeen: s.lastSeen || 0, nowPlaying: online(s) ? s.nowPlaying || "" : "",
    orientation: s.orientation || "landscape", items: s.items || [], ticker: s.ticker || { on: false, text: "", color: "#d4a017" }, transition: s.transition || "fade" });
  app.get("/api/benpub/me", biz, (req, res) => {
    const a = req.acct;
    res.json({ ok: true, name: a.name, code: a.code, email: a.email || "", hasPass: !!a.passHash, canPost: a.canPost !== false && planOf(a).community !== false, sub: subOf(a),
      screens: D().screens.filter((s) => s.claimed && (a.screens || []).includes(s.id)).map(bizScreen),
      posts: D().posts.filter((p) => p.by === a.id) });
  });
  app.patch("/api/benpub/screens/:id", biz, (req, res) => {
    const s = byId(req.params.id);
    if (!s || !(req.acct.screens || []).includes(s.id)) return res.status(403).json({ ok: false, error: "Ou pa ka chanje ekran sa a." });
    const b = req.body || {}, allowed = {};
    if (b.items !== undefined) allowed.items = b.items;
    if (b.ticker !== undefined) allowed.ticker = { ...(s.ticker || {}), ...b.ticker };
    if (b.transition !== undefined) allowed.transition = b.transition;
    cleanScreen(s, allowed, "biz:" + req.acct.code); s.updatedAt = Date.now(); s.updatedBy = req.acct.code;
    save(); res.json({ ok: true, screen: bizScreen(s) });
  });
  /** Biznis la voye yon anons kominote: li tann apwobasyon ou anvan l pase sou lòt ekran yo. */
  app.post("/api/benpub/posts", biz, (req, res) => {
    const a = req.acct; if (a.canPost === false || planOf(a).community === false) return res.status(403).json({ ok: false, error: "Plan ou a pa gen anons kominote. Pran plan Pro a." });
    if (D().posts.filter((p) => p.by === a.id && p.status === "pending").length >= 10) return res.status(429).json({ ok: false, error: "Ou gen 10 anons k ap tann deja." });
    const it = cleanItem({ ...(req.body || {}), business: a.name }); if (!it) return res.status(400).json({ ok: false, error: "Anons lan pa konplè." });
    Object.assign(it, { status: "pending", by: a.id, postedAt: Date.now(), screens: [] });
    D().posts.push(it); save(); auditLog("benpub-post", `${a.code} → ${it.title || it.url}`, a.code);
    res.status(201).json({ ok: true, post: it });
  });
  app.delete("/api/benpub/posts/:id", biz, (req, res) => {
    const i = D().posts.findIndex((p) => p.id === req.params.id && p.by === req.acct.id); if (i < 0) return res.status(404).json({ ok: false, error: "Anons sa a pa egziste" });
    D().posts.splice(i, 1); save(); res.json({ ok: true });
  });
  /** Foto oswa videyo biznis la voye depi telefòn li (maks 60 MB). */
  const TYPES_UP = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/x-m4v": "m4v" };
  app.post("/api/benpub/media", biz, (req, res) => upload(req, res, 200, false));
  // Admin BenPub: pwòp telechajman l (videyo jiska 400 MB), pou l pa depann de limit 80 MB panel Galaxy la
  app.post("/api/signage/media", authenticate, (req, res) => upload(req, res, 400, false));
  /** Sove yon fichye ki vini dirèk nan kò demann lan. */
  function upload(req, res, mb, imagesOnly) {
    const ext = TYPES_UP[String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase()];
    if (!ext || (imagesOnly && !/^(png|jpg|gif|webp)$/.test(ext))) return res.status(400).json({ ok: false, error: imagesOnly ? "Chwazi yon foto (JPG oswa PNG)." : "Chwazi yon foto (JPG, PNG) oswa yon videyo (MP4, MOV)." });
    const MAX = mb * 1024 * 1024; if (Number(req.headers["content-length"] || 0) > MAX) return res.status(413).json({ ok: false, error: `Fichye a twò gwo (maks ${mb} MB).` });
    try { fs.mkdirSync(mediaDir, { recursive: true }); } catch {}
    const name = `bp-${Date.now().toString(36)}-${rid(8)}.${ext}`, file = path.join(mediaDir, name), out = fs.createWriteStream(file);
    let size = 0, failed = false; const src = req.raw && typeof req.raw.pipe === "function" ? req.raw : req;
    src.on("data", (c) => { size += c.length; if (size > MAX && !failed) { failed = true; src.unpipe(out); out.destroy(); fs.rm(file, () => {}); res.status(413).json({ ok: false, error: `Fichye a twò gwo (maks ${mb} MB).` }); } });
    src.pipe(out);
    out.on("finish", () => { if (failed) return; if (size < 100) { fs.rm(file, () => {}); return res.status(400).json({ ok: false, error: "Fichye a vid." }); }
      const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0];
      res.json({ ok: true, url: `${proto}://${req.headers.host}/media/${name}`, size }); });
    out.on("error", () => { if (!failed) { failed = true; res.status(500).json({ ok: false, error: "Pa ka sove fichye a." }); } });
  }

  // ---------------- Moun nan kominote a (paj piblik, san kont) ----------------
  // Nenpòt moun ka voye yon anons depi kòd QR ki sou TV a. Li rete «Ap tann» jiskaske admin nan apwouve l.
  const pubHits = new Map(); // IP → [kantite, depi]
  const ipOf = (req) => String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
  const pubLimit = (req, max) => { const ip = ipOf(req), t = pubHits.get(ip) || [0, Date.now()]; if (Date.now() - t[1] > 3600_000) { t[0] = 0; t[1] = Date.now(); } t[0]++; pubHits.set(ip, t); return t[0] > max; };
  app.get("/benpub/post", (req, res) => res.sendFile(path.join(pub, "post.html")));
  app.get("/api/benpub/public/info", (req, res) => {
    const pp = D().publicPost || {}, sc = byId(String(req.query.s || ""));
    res.json({ ok: true, open: pp.on !== false, screen: sc && sc.claimed ? { name: sc.business || sc.name || "" } : null, note: pp.note || "" });
  });
  app.post("/api/benpub/public/media", (req, res) => {
    if (D().publicPost?.on === false) return res.status(403).json({ ok: false, error: "Piblikasyon fèmen pou kounye a." });
    if (pubLimit(req, 30)) return res.status(429).json({ ok: false, error: "Twòp fichye. Eseye ankò pita." });
    upload(req, res, 12, true);
  });
  app.post("/api/benpub/public/posts", (req, res) => {
    const pp = D().publicPost || {}; if (pp.on === false) return res.status(403).json({ ok: false, error: "Piblikasyon fèmen pou kounye a." });
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // pyèj pou robo (chan kache)
    if (pubLimit(req, 12)) return res.status(429).json({ ok: false, error: "Ou voye twòp anons. Eseye ankò pita." });
    const name = str(b.name, 60), title = str(b.title, 80), text = str(b.text, 400), contact = str(b.contact, 120);
    if (!name || !title) return res.status(400).json({ ok: false, error: "Mete non w ak yon tit." });
    if (D().posts.filter((p) => p.by === "public" && p.status === "pending").length >= 100) return res.status(429).json({ ok: false, error: "Gen twòp anons k ap tann. Eseye ankò demen." });
    const img = isUrl(b.url) && /\/media\/bp-/.test(b.url) ? str(b.url, 600) : ""; // sèlman foto ki voye isit la
    const sc = byId(str(b.s, 20));
    const it = cleanItem(img ? { type: "image", url: img, title, caption: text.slice(0, 120), business: name, durationSec: 10 }
      : { type: "text", title, text, business: name, color: /^#[0-9a-f]{6}$/i.test(b.color || "") ? b.color : "#12355b", durationSec: 10 });
    if (!it) return res.status(400).json({ ok: false, error: "Anons lan pa konplè." });
    if (img && text) it.text = text; // admin nan wè tout mesaj la
    Object.assign(it, { status: "pending", by: "public", postedAt: Date.now(), screens: [], contact, from: sc ? sc.id : "" });
    D().posts.push(it); save(); auditLog("benpub-public-post", `${name} → ${title}`, "public");
    res.status(201).json({ ok: true });
  });
  app.get("/api/signage/publicpost", authenticate, (req, res) => res.json({ ok: true, publicPost: { on: true, cta: "📱 Poste anons ou isit", note: "", ...(D().publicPost || {}) } }));
  app.put("/api/signage/publicpost", authenticate, (req, res) => {
    const b = req.body || {}; D().publicPost = { on: b.on !== false, cta: str(b.cta, 60) || "📱 Poste anons ou isit", note: str(b.note, 300) };
    save(); res.json({ ok: true, publicPost: D().publicPost });
  });

  // Rapèl: 7 jou ak 1 jou anvan abònman yon biznis fini (sou telefòn ou si notifikasyon yo limen, ak nan panel la)
  const notifier = createNotifier(db);
  const remind = () => {
    for (const a of D().accounts) {
      const sub = subOf(a); if (sub.state === "none" || sub.state === "expired" || sub.daysLeft == null) continue;
      a.remind ||= {};
      for (const d of [7, 1]) {
        if (sub.daysLeft <= d && !a.remind[d]) {
          a.remind[d] = Date.now();
          const when = new Date(sub.expiresAt).toLocaleDateString("fr");
          notifier.sendText(`BenPub: ${a.name}`, `${sub.trial ? "Esè gratis" : "Abònman"} ${a.name} (${a.code}) fini nan ${sub.daysLeft} jou (${when}). Renouvle l nan panel la → BenPub → Kont biznis.`, { priority: d === 1 ? 4 : 3, tags: "moneybag" }).catch(() => {});
          save();
        }
      }
    }
  };
  setTimeout(remind, 60_000).unref?.(); setInterval(remind, 3600_000).unref?.();
}
