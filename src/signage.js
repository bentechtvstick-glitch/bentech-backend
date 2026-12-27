// BenPub: app ekran piblisite (digital signage), tankou Bulletin.
// Yon TV nan yon biznis (Fire Stick / Android TV) montre imaj, videyo, paj web oswa YouTube an woulo,
// ak ticker, lè, meteyo, orè pa jou ak lè, epi "anons kominote" ki pase sou ekran plizyè biznis.
// Panel la jere tout ekran yo. TV a pa bezwen MAC ni playlist IPTV: li parèt ak yon kòd 6 chif, ou antre kòd la nan panel la.
import crypto from "node:crypto";
import { fetchWeather } from "./graphics.js";

const ONLINE_MS = 75_000;   // TV a tcheke panel la chak 20 s
const TYPES = ["image", "video", "web", "youtube", "text"];
const TRANSITIONS = ["fade", "slide", "zoom", "none"];
const DAYS = [0, 1, 2, 3, 4, 5, 6]; // 0 = dimanch

const str = (v, n = 200) => String(v ?? "").trim().slice(0, n);
const num = (v, d, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const isUrl = (u) => /^https?:\/\/\S+$/i.test(String(u || ""));
const hhmm = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? String(v) : "");
const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
const rid = (n = 8) => crypto.randomBytes(n).toString("base64url").slice(0, n);

/** Yon atik (imaj, videyo, paj web, YouTube) ak orè li. */
function cleanItem(x) {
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
    ...(isText ? { url: "", text: str(x?.text, 400), lk: str(x?.lk, 120), color: /^#[0-9a-f]{6}$/i.test(x?.color || "") ? x.color : "#e11d48", bg: isUrl(x?.bg) ? str(x.bg, 600) : "" } : {}),
  };
}
export function guessType(url) {
  const u = String(url || "").toLowerCase();
  if (/youtube\.com|youtu\.be/.test(u)) return "youtube";
  if (/\.(mp4|webm|mov|m4v|m3u8|mkv)(\?|#|$)/.test(u)) return "video";
  if (/\.(png|jpe?g|gif|webp|bmp)(\?|#|$)/.test(u)) return "image";
  return "web";
}

function cleanScreen(s, b) {
  if (b.name !== undefined) s.name = str(b.name, 60);
  if (b.business !== undefined) s.business = str(b.business, 60);
  if (b.city !== undefined) s.city = str(b.city, 40);
  if (b.orientation !== undefined) s.orientation = b.orientation === "portrait" ? "portrait" : "landscape";
  if (b.clock !== undefined) s.clock = !!b.clock;
  if (b.weather !== undefined) s.weather = !!b.weather;
  if (b.ticker !== undefined) s.ticker = { on: !!b.ticker?.on, text: str(b.ticker?.text, 500), speed: num(b.ticker?.speed, 5, 1, 10), color: /^#[0-9a-f]{6}$/i.test(b.ticker?.color || "") ? b.ticker.color : "#d4a017" };
  if (b.community !== undefined) s.community = { on: !!b.community?.on, every: num(b.community?.every, 3, 1, 20) };
  if (b.logo !== undefined) s.logo = b.logo !== false;
  if (b.progress !== undefined) s.progress = b.progress !== false;
  if (b.date !== undefined) s.date = b.date !== false;
  if (b.transition !== undefined) s.transition = TRANSITIONS.includes(b.transition) ? b.transition : "fade";
  if (b.items !== undefined) s.items = (Array.isArray(b.items) ? b.items : []).slice(0, 200).map(cleanItem).filter(Boolean);
  if (b.blocked !== undefined) s.blocked = !!b.blocked;
  return s;
}

export function mountSignage(app, db, { authenticate, auditLog = () => {} }) {
  const D = () => {
    db.data.signage ||= { screens: [], posts: [] };
    db.data.signage.screens ||= []; db.data.signage.posts ||= [];
    return db.data.signage;
  };
  const save = () => db.write().catch(() => {});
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
  const configFor = (s) => {
    const posts = s.community?.on ? D().posts.filter((p) => p.on !== false && (!p.screens?.length || p.screens.includes(s.id))) : [];
    const body = {
      id: s.id, name: s.name || "", business: s.business || "",
      orientation: s.orientation || "landscape",
      clock: s.clock !== false, logo: s.logo !== false, transition: s.transition || "fade", progress: s.progress !== false, date: s.date !== false,
      weather: s.weather && s.city ? weatherFor(s.city) : null,
      ticker: s.ticker?.on && s.ticker.text ? s.ticker : null,
      items: (s.items || []).filter((i) => i.on !== false),
      community: posts.length ? { every: s.community.every || 3, items: posts } : null,
      blocked: !!s.blocked,
      update: s.updReq || 0, // panel la peze «Voye mizajou»
    };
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
    if (req.query.now) s.nowPlaying = str(req.query.now, 120);
    if (req.query.v) s.appVersion = str(req.query.v, 20);
    if (req.query.upd !== undefined) s.updState = str(req.query.upd, 80);
    if (!s.claimed) { if (!s.code) s.code = newCode(); return res.json({ ok: true, claimed: false, code: s.code }); }
    const c = configFor(s);
    if (req.query.sig && req.query.sig === c.sig) return res.json({ ok: true, claimed: true, same: true, sig: c.sig });
    res.json({ ok: true, claimed: true, ...c });
  });

  // ---------------- Panel la ----------------
  const present = (s) => ({
    id: s.id, name: s.name, business: s.business, city: s.city, orientation: s.orientation || "landscape",
    clock: s.clock !== false, weather: !!s.weather, logo: s.logo !== false, transition: s.transition || "fade", progress: s.progress !== false, date: s.date !== false, ticker: s.ticker || { on: false, text: "" }, community: s.community || { on: true, every: 3 },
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
    cleanScreen(s, { name: b.name || "Ekran " + (D().screens.filter((x) => x.claimed).length), business: b.business || "", city: b.city || "" });
    save(); auditLog("signage-claim", `${s.name} (${s.id})`, req.user?.sub || "admin");
    res.status(201).json({ ok: true, screen: present(s) });
  });

  app.patch("/api/signage/screens/:id", authenticate, (req, res) => {
    const s = byId(req.params.id); if (!s || !s.claimed) return res.status(404).json({ ok: false, error: "Ekran sa a pa egziste" });
    cleanScreen(s, req.body || {}); s.updatedAt = Date.now();
    save(); res.json({ ok: true, screen: present(s) });
  });

  /** Kopye atik yon ekran sou lòt ekran (egz: menm meni nan 3 TV). */
  app.post("/api/signage/screens/:id/copy", authenticate, (req, res) => {
    const s = byId(req.params.id); if (!s) return res.status(404).json({ ok: false, error: "Ekran sa a pa egziste" });
    const to = (Array.isArray(req.body?.to) ? req.body.to : []).map(byId).filter((x) => x && x !== s && x.claimed);
    for (const t of to) t.items = (s.items || []).map((i) => ({ ...i, id: rid() }));
    save(); res.json({ ok: true, copied: to.length });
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
      return it;
    }).filter(Boolean);
    save(); res.json({ ok: true, posts: D().posts });
  });
}
