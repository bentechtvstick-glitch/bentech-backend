import { visibleDevices, isGhost } from "./visible.js";
import { tvEvents } from "./tvevents.js";
// ---------------------------------------------------------------------------
// Galaxy TV Stick — koneksyon ant app TV a ak panel BenTech la.
//
// App la idantifye chak aparèy ak yon MAC + Device Key. Admin nan antre MAC la
// nan panel la, ajoute playlist Xtream la, epi app la konekte poukont li.
//
// Tout sa ou deja jere nan panel la (tickers, banners, popups, live events,
// channel profiles, customers, settings) voye bay app la atravè /config.
// ---------------------------------------------------------------------------
import { mountWatch } from "./watch.js";
import { mountGuide } from "./guide.js";
import path from "node:path";
import crypto from "node:crypto";
import { deviceIndex } from "./perf.js";
import { buildGraphics, cityWithZip, fetchWeather, clientIp, ipPlace, onWeatherReady, TEXT_STYLES, TEXT_FONTS } from "./graphics.js";

const MAC_RE = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const ONLINE_MS = 3 * 60 * 1000; // aparèy la "Online" si li pale ak sèvè a nan 3 dènye minit yo

/** Chan ki pa janm soti nan route jenerik /api/devices yo (pa gen modpas oswa kle ki fwit). */
export const DEVICE_PRIVATE_FIELDS = ["deviceKey", "lastIp"];
/** Chan route jenerik yo pa gen dwa chanje (sèlman route Galaxy yo ki pwoteje). */
export const DEVICE_PROTECTED_FIELDS = ["deviceKey", "mac", "lastSeenAt"];

export function normMac(value = "") {
  const hex = String(value).toUpperCase().replace(/[^0-9A-F]/g, "");
  return hex.length === 12 ? hex.match(/.{2}/g).join(":") : String(value).toUpperCase().trim();
}

/** "2 min ago" / "Online" kalkile an dirèk apati lastSeenAt. */
// ---- Sante chanèl yo (pataje ak galaxy-live.js) ----
/** Adrès founisè a (host) pou yon sèvè playlist: kle mezi sante chanèl yo. */
export function plHost(server) {
  const s = String(server || "").trim();
  if (!s) return "";
  try { return new URL(/^[a-z][\w+.-]*:\/\//i.test(s) ? s : "http://" + s).host.toLowerCase(); } catch { return ""; }
}
/** 0 = pa mache · 1 = fèb · 2 = mwayen · 3 = bon · 4 = fò · null = poko gen done. */
export function healthScore(h) {
  if (!h || !h.n) return null;
  if (h.fail >= 0.5) return 0;
  const st = h.start ?? 99999, cut = h.cuts ?? 0; // cuts = koupi pa 10 minit
  if (st <= 1500 && cut < 0.5 && h.fail < 0.15) return 4;
  if (st <= 3000 && cut < 1.5 && h.fail < 0.3) return 3;
  if (st <= 6000 && cut < 4) return 2;
  return 1;
}
/** Sa panel la montre pou yon chanèl. */
export const healthView = (h) => (h ? { s: healthScore(h), start: h.start ?? null, cuts: h.cuts ?? null, fail: Math.round((h.fail || 0) * 100), n: h.n, at: h.at,
  auto: h.auto && !h.keep ? h.auto : null, keep: !!h.keep, back: h.back || null } : null);

/** Online an tan reyèl (galaxy-live.js mete fonksyon an): menm repons sou tout paj panel la (Aparèy, Live TV, AI, siveyans). */
export const liveState = { online: null };
const onlineNow = (d) => (liveState.online && d?.mac ? liveState.online(d.mac) : !!d?.lastSeenAt && Date.now() - Date.parse(d.lastSeenAt) < ONLINE_MS);

export function presentDevice(d) {
  if (!d || !d.lastSeenAt) return d;
  const ms = Date.now() - Date.parse(d.lastSeenAt);
  return { ...d, status: onlineNow(d) ? "Online" : "Offline", lastSeen: timeAgo(ms) };
}

// Non vre aparèy la selon kòd modèl Android la (egz: Amazon AFTKA → Fire TV Stick 4K Max)
const DEV_MODELS = [
  [/^AFTKRT/i, "Fire TV Stick 4K Max (2023)"], [/^AFTKA/i, "Fire TV Stick 4K Max (2021)"],
  [/^AFTKM/i, "Fire TV Stick 4K (2023)"], [/^AFTMM/i, "Fire TV Stick 4K (2018)"],
  [/^AFTSSS/i, "Fire TV Stick (3rd Gen)"], [/^AFTSS/i, "Fire TV Stick Lite"],
  [/^AFTT$/i, "Fire TV Stick (2nd Gen)"], [/^AFTM$/i, "Fire TV Stick (1st Gen)"],
  [/^AFTGAZL/i, "Fire TV Cube (3rd Gen)"], [/^AFTR$/i, "Fire TV Cube (2nd Gen)"], [/^AFTA$/i, "Fire TV Cube (1st Gen)"],
  [/^AFTN$/i, "Fire TV (3rd Gen)"], [/^AFTS$/i, "Fire TV (2nd Gen)"], [/^AFTB$/i, "Fire TV (1st Gen)"],
  [/^AFT/i, "Fire TV Smart TV"],
];
function devModelName(model) {
  const m = String(model || "").trim(); const code = m.split(/\s+/).pop();
  for (const [re, name] of DEV_MODELS) if (re.test(code)) return name;
  if (/chromecast/i.test(m)) return "Chromecast Google TV";
  if (/onn/i.test(m)) return "onn. Google TV";
  if (/shield/i.test(m)) return "NVIDIA Shield";
  return m || "Android TV";
}

function timeAgo(ms) {
  const min = Math.floor(ms / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}

const isActive = (x) => {
  if (!x) return false;
  if (x.enabled === false) return false;
  const s = String(x.status ?? x.active ?? "Active").toLowerCase();
  return ["active", "yes", "true", "live", "upcoming", "on"].includes(s);
};
const same = (a, b) => String(a ?? "").trim().toUpperCase() === String(b ?? "").trim().toUpperCase();
const isUrl = (s) => /^https?:\/\//i.test(String(s || "").trim());
const hashId = (s) => crypto.createHash("sha1").update(String(s)).digest("hex").slice(0, 12);

/** Offset (ms) yon zòn lè a yon moman bay. */
function tzOffsetMs(timeZone, utcMs) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p = Object.fromEntries(dtf.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * Konvèti "2026-07-12T19:00" (lè lokal panel la) oswa "2026-08-31" an segonn Unix.
 * endOfDay = true → yon dat san lè vle di fen jounen an.
 */
export function toEpochSec(value, timeZone, endOfDay = false) {
  if (!value) return 0;
  if (typeof value === "number") return value > 1e12 ? Math.floor(value / 1000) : value;
  const s = String(value).trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) {
    const t = Date.parse(s);
    return Number.isNaN(t) ? 0 : Math.floor(t / 1000);
  }
  let iso = s.replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) iso += endOfDay ? "T23:59:59" : "T00:00:00";
  else if (/T\d{2}:\d{2}$/.test(iso)) iso += ":00";
  const naive = Date.parse(iso + "Z");
  if (Number.isNaN(naive)) return 0;
  // 2 pas pou chanjman lè ete/ivè yo
  let utc = naive - tzOffsetMs(timeZone, naive);
  utc = naive - tzOffsetMs(timeZone, utc);
  return Math.floor(utc / 1000);
}

export function mountGalaxy(app, db, { authenticate, auditLog, syncTvs = () => {} }) {
  onWeatherReady(() => syncTvs()); // meteyo yon vil fèk rive → TV yo montre l touswit
  const hexc = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v) : d);
  const textSpec = (o, defStyle, c1, c2) => {
    if (!o || typeof o !== "object") return null;
    return { style: TEXT_STYLES.includes(o.style) ? o.style : defStyle, font: TEXT_FONTS.includes(o.font) ? o.font : "sans",
      color: hexc(o.color, c1), color2: hexc(o.color2, c2), italic: !!o.italic };
  };
  const data = () => db.data;
  const ensure = () => {
    const d = data();
    d.devices ??= [];
    d.devicePlaylists ??= {};   // { MAC: [ {id,name,server,username,password,createdAt} ] }
    d.deviceChannels ??= {};    // { MAC: hash lis chanèl li }
    d.channelLists ??= {};      // { hash: [ {id,num,name,categoryId,categoryName} ] } — pataje ant aparèy ki gen menm lis
    d.deletedDevices ??= [];    // MAC admin nan efase (pou app la pa rekreye yo otomatikman)
    d.mediaAds ??= [];
  };
  ensure();

  // Yon sèl fwa: retire 4 fo egzanp Channel Profile ki te vin ak panel la (yo te sèlman yon non + yon chif).
  // Nou efase yo sèlman si yo egzakteman jan yo te ye; yon pakè admin nan kreye (pkg) pa janm touche.
  if (!data().samplesRemoved) {
    const SAMPLES = { "50 Channels Starter": 50, "Sports Plus": 45, "Haiti Bundle": 32, "USA Bundle": 110 };
    const gone = new Set();
    data().channelProfiles = (data().channelProfiles || []).filter((p) => {
      const sample = p.pkg !== true && SAMPLES[p.name] === Number(p.channels);
      if (sample) gone.add(p.name);
      return !sample;
    });
    for (const d of data().devices) if (gone.has(d.channelProfile)) d.channelProfile = "";
    data().samplesRemoved = true;
    db.write().catch(() => {});
  }

  const findDevice = deviceIndex(() => data().devices);
  const playlistsOf = (mac) => (data().devicePlaylists[mac] ??= []);
  const settings = () => data().settings || {};
  const tz = () => settings().timezone || process.env.PANEL_TZ || "America/New_York";
  const admin = (req) => req.user?.sub || "admin";

  /** Lis chanèl yon aparèy (li ka pataje ak lòt aparèy ki sou menm pakè a). */
  const channelsOf = (mac) => {
    const ref = data().deviceChannels[mac];
    if (Array.isArray(ref)) return ref; // ansyen fòma
    return (ref && data().channelLists[ref]) || [];
  };

  /** Efase lis chanèl pèsonn pa itilize ankò. */
  const pruneChannelLists = () => {
    const used = new Set(Object.values(data().deviceChannels).filter((v) => typeof v === "string"));
    for (const h of Object.keys(data().channelLists)) if (!used.has(h)) delete data().channelLists[h];
  };

  // "lastSeen" chanje chak minit pou chak TV: pa reekri tout db.json la chak fwa.
  let lastTouchWrite = 0;
  const touchWrite = () => {
    if (Date.now() - lastTouchWrite < 30_000) return;
    lastTouchWrite = Date.now();
    db.write().catch(() => {});
  };

  // =========================================================================
  // 1) ROUTE APP TV A RELE (pa bezwen JWT; pwoteje pa MAC + Device Key)
  // =========================================================================

  /** App la anrejistre tèt li. Si l te gentan gen yon playlist e sèvè a pèdi done yo, li restore l. */
  /**
   * Kliyan ki te kreye ak MAC TV a ANVAN TV a te konekte: konekte yo kounye a.
   * (Fòm kliyan an mete MAC la, men TV a pa t egziste toujou → panel la pa t ka konekte yo.)
   * Retounen true si TV a fèk konekte ak yon kliyan.
   */
  function linkCustomerByMac(device) {
    if (!device?.mac || device.customer) return false;
    if (isGhost(data(), device)) return false; // TV admin nan efase: pa re-lye l ak ansyen kliyan an poukont li
    const c = (data().customers || []).find((x) => x.mac && normMac(x.mac) === device.mac);
    if (!c) return false;
    device.customer = c.name || c.id;
    auditLog("device-link", `TV ${device.mac} linked to customer ${device.customer} (MAC on customer)`, "system");
    return true;
  }

  app.post("/api/devices/register", async (req, res) => {
    ensure();
    const b = req.body || {};
    const mac = normMac(b.mac || b.deviceId);
    const key = String(b.deviceKey || "").trim();
    if (!MAC_RE.test(mac)) return res.status(400).json({ ok: false, error: "MAC pa valid" });
    if (!/^\d{6}$/.test(key)) return res.status(400).json({ ok: false, error: "Device Key pa valid" });

    let device = findDevice(mac);
    if (device?.deviceKey && device.deviceKey !== key) {
      // Yon lòt aparèy ap eseye itilize MAC sa a (oswa app la te re-enstale): panel la montre l bay admin nan
      device.keyConflictAt = new Date().toISOString(); touchWrite();
      return res.status(409).json({ ok: false, error: "Device Key pa matche" });
    }

    const nowIso = new Date().toISOString();
    const isFireTv = /amazon|aft/i.test(b.model || "");
    if (!device) {
      device = {
        deviceId: mac,
        mac,
        deviceName: b.model ? devModelName(b.model) : "Galaxy TV Stick",
        customer: "",
        type: devModelName(b.model),
        status: "Online",
        activated: "",
        lastSeen: "Just now",
        limit: 1,
        blocked: false,
        channelProfile: "",
        maxChannels: 0,
        hiddenChannels: [],
        hiddenCategories: [],
        createdAt: nowIso,
      };
      data().devices.push(device);
      auditLog("device-register", `Device ${mac} registered`);

      // Restore: sèvè a te pèdi done yo, men app la toujou gen playlist panel la te ba li
      const r = b.restorePlaylist;
      if (r && r.username && r.password && !data().deletedDevices.includes(mac)) {
        playlistsOf(mac).push({
          id: String(r.id || crypto.randomUUID()),
          name: String(r.name || r.username),
          server: String(r.server || ""),
          username: String(r.username),
          password: String(r.password),
          createdAt: nowIso,
          restored: true,
        });
        device.activated = nowIso.slice(0, 10);
        auditLog("device-restore", `Playlist restored for ${mac}`);
      }
    }

    device.deviceKey = device.deviceKey || key;
    device.model = b.model || device.model || "";
    if (device.model) device.type = devModelName(device.model);
    device.androidVersion = b.androidVersion || device.androidVersion || "";
    device.appVersion = b.appVersion || device.appVersion || "";
    if (b.xtreamUser) device.xtreamUser = b.xtreamUser;
    device.lastSeenAt = nowIso;
    if (linkCustomerByMac(device)) { activateCustomer(device); syncTvs(); }
    await db.write();
    res.json({ ok: true });
  });

  /** Konfigirasyon konplè aparèy la. App la rele l chak minit. */
  const cfgSigs = new Map(); // mac → siyati dènye konfig TV a resevwa
  app.get("/api/devices/:mac/config", async (req, res) => {
    ensure();
    const mac = normMac(req.params.mac);
    const device = findDevice(mac);
    // Mak app la (Galaxy oswa Ben Tech): chak mak gen pwòp logo, meteyo, ticker ak piblisite li
    const brand = (String(req.get("X-App-Brand") || "").toLowerCase().match(/^(bentech|magic)$/) || [])[1] || "galaxy";
    const s0 = settings();
    const bs = brand === "galaxy" ? null : ((s0.brandSettings || {})[brand] || {});
    // Yon lòt mak ki poko gen grafik pa l: li pa janm montre logo/watermark/ident Galaxy a
    const s = !bs ? s0 : { ...s0, ...bs, ...(bs.gfx ? {} : { gfx: { ...(s0.gfx || {}), bug: {}, watermark: {}, ident: {}, bumper: {}, snipe: {}, social: {}, lowerBar: {} } }) };
    const forBrand = (it) => { const b = String(it?.brand || "galaxy"); return b === "all" || b === brand; };
    // TV yo resevwa chanjman panel la touswit pa siyal "sync" la (long-poll); demann konfig sa a se sèlman yon sekou.
    // 120 s olye 30 s: 4 fwa mwens trafik sou Render (bandwidth la peye), san okenn reta pou kliyan an.
    const refreshSec = Number(s.appRefreshSec) || 120;

    if (!device) {
      // known:false → app la pa chanje anyen, li jis re-anrejistre tèt li
      // deleted:true → admin nan efase TV sa a: app la dekonekte l (pa konfonn ak yon sèvè ki pèdi done li)
      return res.json({ known: false, deleted: data().deletedDevices.includes(mac), status: "pending", playlists: [], refreshSec: 15 });
    }
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) {
      return res.status(403).json({ ok: false, error: "Device Key pa bon" });
    }

    device.lastSeenAt = new Date().toISOString();
    // App 1.0.89+ voye vèsyon li nan chak demann konfig
    const av = String(req.get("X-App-Version") || "").trim().slice(0, 20);
    if (/^\d+\.\d+\.\d+/.test(av)) device.appVersion = av;
    // Kote mizajou app la ye sou TV sa a (app 1.0.251+)
    const us = String(req.get("X-Update-State") || "").trim().slice(0, 120);
    if (us && us !== device.updateState) { device.updateState = us; device.updateStateAt = new Date().toISOString(); }
    const sdk = Number(req.get("X-Android-Sdk")) || 0; if (sdk) device.androidSdk = sdk;
    if (device.brand !== brand) device.brand = brand;
    touchWrite();

    const now = Math.floor(Date.now() / 1000);
    const zone = tz();
    const playlists = playlistsOf(mac);
    // Chak 6 è: reverifye plan/ekspirasyon kliyan an kay founisè a (an aryè plan, TV a pa tann)
    syncCustomerFromProvider(device).then((c) => { if (c) syncTvs(); }).catch(() => {});
    // Dat TV a te voye a (si sèvè a pa ka kontakte founisè a), oswa dat la fin pase → kliyan an "Expired"
    if (linkCustomerByMac(device)) { touchWrite(); syncTvs(); }
    if (applyProviderExp(device)) touchWrite();
    if (activateCustomer(device)) { touchWrite(); syncTvs(); }

    // ---- Estati ----
    const customer = device.customer
      ? (data().customers || []).find((c) => same(c.name, device.customer) || c.id === device.customer) // majiskil/miniskil pa konte
      : null;
    let status = playlists.length ? "active" : "pending";
    let statusMessage = "";
    if (customer) {
      const cs = String(customer.status || "").toLowerCase();
      if (cs === "suspended") status = "blocked";
      else if (cs === "expired" || (customer.expiry && toEpochSec(customer.expiry, zone, true) < now)) status = "expired";
    }
    // TV san kliyan: sèvi ak dat founisè a TV a voye a (menm dat panel la montre a), pou TV a ak panel la toujou dakò
    else if (playlists.length && ((Number(device.providerExp) > 0 && Number(device.providerExp) < now) || String(device.providerStatus || "").toLowerCase() === "expired")) status = "expired";
    if (device.blocked) status = "blocked";
    if (s.maintenanceMode) {
      status = "maintenance";
      statusMessage = s.maintenanceMessage || "";
    }

    // ---- Limit chanèl: maxChannels aparèy la, oswa Channel Profile li ----
    let maxChannels = Number(device.maxChannels) || 0;
    if (!maxChannels && device.channelProfile) {
      const profile = (data().channelProfiles || []).find((p) => p.name === device.channelProfile);
      maxChannels = Number(profile?.channels) || 0;
    }

    // ---- Pakè: si Channel Profile aparèy la se yon pakè, se pakè a ki deside gwoup/chanèl/non TV a wè ----
    const eff = effectiveChannels(device);

    // ---- Ticker (style chèn TV): mesaj ak koulè pa yo, etikèt agoch, separatè, lè adwat ----
    // Chak mesaj ka gen yon orè (start/end nan zòn lè panel la): li parèt sèlman ant de lè sa yo
    // TV yon revandè: se mesaj ticker revandè a ki parèt (pa pa pwopriyetè a), ak logo pa l (pi ba a)
    const rb = device.owner ? (data().resellerBrand || {})[String(device.owner).toLowerCase()] || {} : null;
    const tickerItems = rb ? (rb.tickerOn === false ? [] : (rb.tickers || []).filter((t) => t && t.active !== false && String(t.message || "").trim())
      .slice(0, 30).map((t) => ({ text: String(t.message).trim().slice(0, 300), color: /^#[0-9a-f]{6}$/i.test(t.color || "") ? t.color : "" })))
      : (data().tickers || []).filter(isActive).filter(forBrand)
      .filter((t) => { const a = toEpochSec(t.start, zone), b = toEpochSec(t.end, zone, true); return (!a || a <= now) && (!b || b >= now); })
      .map((t) => ({ text: String(t.message || "").trim(), color: /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(t.color || "") ? t.color : "" }))
      .filter((t) => t.text);
    // ---- Promo Manager: pwomosyon ki konsène TV sa a (mak, revandè, kliyan ki pral ekspire / ki ekspire) ----
    const custExp = customer?.expiry ? toEpochSec(customer.expiry, zone, true) : Number(device.providerExp) > 0 ? Number(device.providerExp) : 0;
    const promoEdges = [];
    const promos = (data().promos || []).filter((p) => p && p.active !== false).filter((p) => {
      const a = toEpochSec(p.start, zone), b = toEpochSec(p.end, zone, true);
      if (a > now) promoEdges.push(a); else if (b && b >= now) promoEdges.push(b + 1);
      if ((a && a > now) || (b && b < now)) return false;
      const pb = String(p.brand || "all"); if (pb !== "all" && pb !== brand) return false;
      const po = String(p.owner || "").toLowerCase(); if (po && po !== String(device.owner || "").toLowerCase()) return false;
      const aud = String(p.audience || "all"), days = Math.max(1, Math.min(60, Number(p.days) || 7));
      if (aud === "expiring") return !!custExp && custExp >= now && custExp - now <= days * 86400;
      if (aud === "expired") return !!custExp && custExp < now;
      return true;
    });
    if (promos.length) {
      const reach = (data().promoReach ??= {});
      for (const p of promos) { const r = (reach[p.id] ??= {}); if (!r[device.mac] || now - r[device.mac] > 3600) r[device.mac] = now; }
      for (const p of promos) if (p.kind === "ticker" || p.kind === "both") {
        const txt = String(p.text || "").trim().slice(0, 300);
        if (txt && !rb) tickerItems.push({ text: txt, color: /^#[0-9a-f]{6}$/i.test(p.color || "") ? p.color : "" });
      }
    }

    // Pwochen lè yon mesaj kòmanse oswa fini: TV a rechaje konfig la jis lè sa a
    const tickerEdge = (data().tickers || []).filter(isActive).filter(forBrand)
      .flatMap((t) => [toEpochSec(t.start, zone), toEpochSec(t.end, zone, true) + 1])
      .filter((x) => x > now).reduce((m, x) => Math.min(m, x - now), Infinity);
    const sep = String(s.tickerSeparator ?? "•");
    const tickerOn = s.tickerActive !== false && String(s.tickerActive).toLowerCase() !== "inactive";
    const ticker = tickerOn && tickerItems.length
      ? {
          text: tickerItems.map((t) => t.text).join(`   ${sep}   `), // pou ansyen vèsyon app la
          items: tickerItems,
          separator: sep,
          textColor: s.tickerTextColor || "#FFFFFF",
          bgColor: s.tickerBgTransparent ? "#00000000" : s.tickerBgColor || "#CC7C4DFF",
          transparent: !!s.tickerBgTransparent, // fon transparan: app la mete lonbraj anba tèks la pou l rete lizib
          speed: Number(s.tickerSpeed) || 5,
          textSize: Math.min(40, Math.max(12, Number(s.tickerTextSize) || 20)), // sp
          label: s.tickerLabelOn === false ? "" : String(s.tickerLabel || ""), // switch etikèt la (tèks la kenbe menm si l etenn)
          labelBg: s.tickerLabelBgTransparent ? "#00000000" : s.tickerLabelBg || "#E50914",
          labelColor: s.tickerLabelColor || "#FFFFFF",
          // Chanèl/gwoup ki deja gen pwòp ticker yo: mo kle (nan non chanèl la oswa non gwoup la)
          hideOn: String(s.tickerHideOn || "").split(/[\n,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 100),
          topOn: String(s.tickerTopOn || "").split(/[\n,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 100),
          // false (pa defo) = mesaj yo pase yon sèl fwa epi rekòmanse; true = yo repete san rete pou ba a toujou plen
          repeat: s.tickerRepeat === true,
          showClock: !!s.tickerClock,
          // Kote lè a: nan ba a (adwat/agoch) oswa anlè ekran an (agoch, mitan, adwat)
          clockPos: ["right", "left", "top-left", "top-center", "top-right"].includes(s.tickerClockPos) ? s.tickerClockPos : "right",
          clockFormat: String(s.tickerClockFormat) === "12" ? "12" : "24", // lè a: 12h (8:45 PM) oswa 24h (20:45)
          direction: s.tickerDirection === "right" ? "right" : "left", // left = defile de dwat a gòch (tankou chèn TV yo)
          animateEmoji: s.tickerAnimEmoji !== false, // drapo flote, machin kouri, balon vire, kè bat…
          // Polis ak estil tèks la (menm lis ak logo bug la)
          font: TEXT_FONTS.includes(s.tickerFont) ? s.tickerFont : "sans",
          textStyle: TEXT_STYLES.includes(s.tickerTextStyle) ? s.tickerTextStyle : "classic",
          fxColor: /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(s.tickerFxColor || "") ? s.tickerFxColor : "#1D4ED8",
          italic: !!s.tickerItalic,
          // Animasyon k ap kouri sou ba ticker a (egz: 🏎️💨)
          runner: s.tickerRunnerOn && (String(s.tickerRunner || "").trim() || isUrl(s.tickerRunnerImg))
            ? { emoji: String(s.tickerRunner || "").trim().slice(0, 32), speed: Math.min(10, Math.max(1, Number(s.tickerRunnerSpeed) || 6)), flip: !!s.tickerRunnerFlip }
            : null,
          // GIF/imaj anime: nan etikèt la, ant mesaj yo (separatè), ak kòm kourè
          labelImg: s.tickerLabelOn !== false && isUrl(s.tickerLabelImg) ? String(s.tickerLabelImg).slice(0, 500) : "",
          sepImg: isUrl(s.tickerSepImg) ? String(s.tickerSepImg).slice(0, 500) : "",
          runnerImg: s.tickerRunnerOn && isUrl(s.tickerRunnerImg) ? String(s.tickerRunnerImg).slice(0, 500) : "",
        }
      : null;

    // ---- Banner: imaj (URL) oswa tèks ----
    const banners = (data().banners || []).filter(isActive).filter(forBrand).map((b) => {
      const img = b.imageUrl || (isUrl(b.content) ? b.content : "");
      return {
        id: b.id || hashId(b.content || img),
        imageUrl: img,
        text: img ? "" : String(b.content || ""),
        position: b.position || "top",
      };
    }).filter((b) => b.imageUrl || b.text);

    // ---- Pop-up nan dat yo ----
    const popups = (data().popups || []).filter((p) => {
      if (!isActive(p) || !forBrand(p)) return false;
      const start = toEpochSec(p.start, zone);
      const end = toEpochSec(p.end, zone, true);
      return (!start || start <= now) && (!end || end >= now);
    }).map((p) => ({
      id: p.id || hashId(`${p.title}|${p.start}|${p.end}`),
      title: p.title || "",
      message: p.message || p.content || p.body || "",
      imageUrl: p.imageUrl || null,
      showOnce: p.showOnce !== false,
    }));

    // ---- Media Ads ----
    const ads = (data().mediaAds || []).filter(isActive).filter(forBrand).filter((a) => a.url).map((a) => ({
      id: a.id || hashId(a.url),
      name: String(a.name || ""),
      type: a.type === "video" || /\.(mp4|m3u8|webm|mkv|mov|m4v)(\?|$)/i.test(a.url) ? "video" : "image",
      url: a.url,
      placement: a.placement || "corner",
      durationSec: Number(a.durationSec) || 10,
      skipAfterSec: Number(a.skipAfterSec ?? 5),
    }));

    // ---- Koupi piblisite (tankou chèn TV): spot yo pase plen ekran pandan kliyan an ap gade live ----
    const orderOf = new Map((data().mediaAds || []).map((a, i) => [String(a.id), Number.isFinite(Number(a.order)) && a.order !== "" && a.order != null ? Number(a.order) : 1e6 + i]));
    const breakSpots = ads.filter((a) => a.placement === "break").sort((a, b) => (orderOf.get(String(a.id)) ?? 0) - (orderOf.get(String(b.id)) ?? 0));
    const adBreak = breakSpots.length
      ? {
          auto: !!s.adBreakAuto,
          everyMin: s.adBreakEveryMin === undefined || s.adBreakEveryMin === "" ? 15 : Math.min(240, Math.max(0, Number(s.adBreakEveryMin) || 0)), // chak konbyen minit (0 = sèlman lè fiks)
          times: String(s.adBreakTimes || "").split(/[\s,;]+/).filter((t) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t)).map((t) => t.padStart(5, "0")), // lè fiks (zòn lè TV a)
          spotsPerBreak: Math.min(10, Math.max(1, Number(s.adBreakSpots) || 2)),
          skipAfterSec: Math.min(120, Math.max(0, Number(s.adBreakSkipSec) || 0)), // 0 = kliyan an pa ka sote
          spots: breakSpots,
        }
      : null;

    // Etikèt "PIBLISITE · 1/2 · 0:15" sou TV a pandan piblisite yo: OFF pa defo
    const adShowLabel = s.adBreakShowLabel === true;

    // ---- Broadcast: mesaj ijans nan Settings ----
    const broadcast = s.emergencyActive && s.emergencyText
      ? {
          id: hashId(`${s.emergencyText}|${s.emergencySeverity}`),
          message: s.emergencyText,
          level: s.emergencySeverity === "critical" || s.emergencySeverity === "danger" ? "urgent" : (s.emergencySeverity || "info"),
        }
      : null;

    // ---- Live Events (chanèl pa non, oswa lyen dirèk) ----
    const liveEvents = (data().liveEvents || []).filter((e) => String(e.status || "").toLowerCase() !== "cancelled")
      .map((e) => ({
        id: e.id || hashId(`${e.title}|${e.start}`),
        title: e.title || "",
        channelId: Number(e.channelId) || 0,
        channelName: e.channel || "",
        streamUrl: e.streamUrl || "",
        startsAt: toEpochSec(e.start, zone),
        endsAt: toEpochSec(e.end, zone),
        imageUrl: e.imageUrl || null,
        featured: !!e.featured,
      }))
      .filter((e) => !e.endsAt || e.endsAt >= now);

    // ---- Chyron / Lower third: plizyè, chak ak pozisyon, animasyon, dire ak koulè pa l ----
    const hex = (v, d) => (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v || "") ? v : d);
    const num = (v, d, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : d));
    const POS = ["bottom-left", "bottom-center", "bottom-right", "top-left", "top-center", "top-right"];
    const ANIM = ["slide", "fade", "wipe", "none"];
    const chyrons = (data().chyrons || []).filter(isActive).filter(forBrand)
      .map((c) => ({
        id: String(c.id),
        headline: String(c.headline || "").trim(),
        name: String(c.name || "").trim(),
        title: String(c.title || "").trim(),
        logoUrl: isUrl(c.logoUrl) ? c.logoUrl : null,
        position: POS.includes(c.position) ? c.position : "bottom-left",
        animation: ANIM.includes(c.animation) ? c.animation : "slide",
        duration: num(c.duration, 10, 0, 3600), // segonn sou ekran an; 0 = toujou
        opacity: num(c.opacity, 92, 10, 100), // % opasite fon an
        bgColor: hex(c.bgColor, "#0B1630"),
        textColor: hex(c.textColor, "#FFFFFF"),
        accentColor: hex(c.accentColor, "#E50914"),
        headlineSize: num(c.headlineSize, 14, 8, 40),
        nameSize: num(c.nameSize, 26, 10, 60),
        titleSize: num(c.titleSize, 16, 8, 40),
        sticker: String(c.sticker || "").trim().slice(0, 32), // gwo imoji anime bò kote chyron an (egz: 🇭🇹 k ap flote)
        animateEmoji: c.animateEmoji !== false,
        runner: String(c.runner || "").trim().slice(0, 32), // machin k ap kouri sou chyron an (egz: 🏎️💨)
        runnerSpeed: num(c.runnerSpeed, 6, 1, 10),
        runnerDir: c.runnerDir === "left" ? "left" : "right",
        runnerFlip: !!c.runnerFlip,
        font: TEXT_FONTS.includes(c.font) ? c.font : "sans",
        textStyle: TEXT_STYLES.includes(c.textStyle) ? c.textStyle : "plain",
        fxColor: hex(c.fxColor, "#1D4ED8"),
        italic: !!c.italic,
      }))
      .filter((c) => c.headline || c.name || c.title);
    // Ansyen paramèt (chyronActive/chyronTitle) toujou mache si pa gen chyron nan lis la
    if (!chyrons.length && s.chyronActive && s.chyronTitle) {
      chyrons.push({ id: "legacy", headline: "", name: s.chyronTitle, title: s.chyronSubtitle || "", logoUrl: s.chyronLogoUrl || null,
        position: "bottom-left", animation: "slide", duration: 0, opacity: 92, bgColor: "#0B1630", textColor: "#FFFFFF", accentColor: "#7C4DFF",
        headlineSize: 14, nameSize: 26, titleSize: 16, sticker: "", animateEmoji: true });
    }

    // ---- Grafik TV: logo bug, watermark, scoreboard, meteyo, countdown, ident, bumper ----
    const ip = clientIp(req);
    if (ip && device.lastIp !== ip) device.lastIp = ip;
    const geo = ipPlace(ip); // vil selon IP a (pou meteyo "kote kliyan an ye")
    if (geo && device.geoCity !== geo.name) device.geoCity = geo.name;
    const gfx = buildGraphics(s.gfx, { mac, deviceName: device.deviceName || "", customer: customer?.name || device.customer || "", toEpoch: (v) => toEpochSec(v, zone),
      ip, deviceCity: device.city || "", customerCity: customer?.city || "" });
    // Logo revandè a (nan kwen ekran an) ranplase logo pwopriyetè a sou TV li yo
    if (rb) {
      const rbBug = rb.bug && rb.bug.on ? buildGraphics({ bug: rb.bug }, { toEpoch: () => 0 }).graphics.bug : null;
      if (gfx.graphics) { if (rbBug) gfx.graphics.bug = rbBug; else delete gfx.graphics.bug; }
    }
    // Sa TV a montre kounye a pou meteyo (panel la montre l nan lis TV yo)
    { const w = gfx.graphics?.weather; const f = w ? (Array.isArray(w.list) && w.list.length ? w.list[0] : w) : null;
      device.lastWx = f && f.temp ? { temp: String(f.temp), icon: String(f.icon || ""), city: String(f.city || ""), rotating: Array.isArray(w.list) && w.list.length > 1, at: Date.now() } : null; }
    // Promo kalite "snipe": li parèt kòm snipe (imaj/GIF + tèks), avan snipe nòmal la
    const promoSnipes = promos.filter((p) => (p.kind === "snipe" || p.kind === "both") && (/^https?:\/\//i.test(p.imageUrl || "") || String(p.text || "").trim()));
    if (promoSnipes.length) {
      gfx.graphics ??= {};
      const p0 = promoSnipes[0], base = gfx.graphics.snipe;
      const imgs = promoSnipes.map((p) => String(p.imageUrl || "")).filter((u) => /^https?:\/\//i.test(u)).slice(0, 10);
      gfx.graphics.snipe = { ...(base || {}), imageUrl: imgs[0] || null, images: imgs, text: imgs.length ? String(p0.imageText || "").slice(0, 80) : String(p0.text || "").trim().slice(0, 80),
        textColor: base?.textColor || "#FFFFFF", bgColor: base?.bgColor || "#E11D2E", position: ["bottom-left", "bottom-center", "bottom-right"].includes(p0.position) ? p0.position : base?.position || "bottom-right",
        size: base?.size || 120, everyMin: Math.max(0, Math.min(240, Number(p0.everyMin) || 5)), durationSec: Math.max(3, Math.min(30, Number(p0.durationSec) || 8)),
        anim: p0.anim || base?.anim || "slide", onChannelChange: false };
    }
    const nextEdge = Math.min(tickerEdge, gfx.edge, ...promoEdges.filter((x) => x > now).map((x) => x - now));

    const payload = {
      known: true,
      status,
      statusMessage,
      deviceName: device.deviceName || "",
      maxChannels,
      // Mizajou app la: panel la "voye" yon vèsyon (bouton nan paj Sistèm); app la pwopoze l si l pi ansyen
      update: appUpdate(brand),
      // Kont kliyan an, pou ekran akèy app la (non, plan, ekspirasyon)
      account: customer ? { name: customer.name || "", plan: customer.plan || "", expiry: customer.expiry || "" } : null,
      // Avètisman: plan kliyan an prèske fini (TV a montre l dousman, li rete kèk segonn, li disparèt)
      expiryNotice: expiryNotice(s, customer, device, now, zone),
      // Kache pa mèt la + chanèl sistèm nan kache paske yo pa mache ditou (yo tounen poukont yo lè yo mache)
      hiddenChannels: [...new Set([...eff.hiddenChannels, ...autoHiddenFor(device.mac)])],
      hiddenCategories: eff.hiddenCategories,
      // Non admin nan chanje nan panel la (egz: gwoup "CARIBBEAN" → "HAITI")
      categoryNames: eff.categoryNames,
      channelNames: eff.channelNames,
      // Nimewo chanèl panel la chwazi: "provider" (nimewo founisè a) oswa "list" (1, 2, 3… nan lòd lis la),
      // + nimewo fiks pa NON chanèl (egz: TELE GINEN → 1) pou tout TV ki gen chanèl la
      channelNumbering: { mode: s.chNumMode === "provider" ? "provider" : "list", // pa defo: 1, 2, 3… nan lòd lis la
        fixed: Object.fromEntries(Object.entries(s.chNums || {}).filter(([k, v]) => k && Number(v) >= 1 && Number(v) <= 99999).map(([k, v]) => [String(k).trim().toUpperCase(), Math.floor(Number(v))])) },
      // Règ pakè a pa NON (app la aplike yo sou pwòp lis konplè li): konsa gwoup / chanèl panel la poko konnen yo kache tou
      pkgRules: pkgRules(device),
      // Gwoup pa admin nan (egz: "Miami", "Tampa"): chanèl ki gen mo kle yo nan non yo oswa nan non gwoup yo
      customGroups: [], // «My groups» retire nan panel la (ranplase pa «Lis kliyan an»)
      forceHideAdult: !!device.forceHideAdult,
      // Tèks mèt la pou chanèl ki pa gen enfòmasyon nan gid la (pa mak: Galaxy / Ben Tech)
      epgNoInfo: String(s.epgNoInfo || "").trim().slice(0, 80),
      // Menm tèks la pa lang: app la chwazi selon lang kategori chanèl la (egz: «EU | FRANCE» → fr)
      epgNoInfoL: Object.fromEntries(["ht", "en", "fr", "es"].map((l) => [l, String(s.epgNoInfoL?.[l] || "").trim().slice(0, 80)]).filter(([, v]) => v)),
      blockedCats: { live: device.blockedCats?.live || [], movies: device.blockedCats?.movies || [], series: device.blockedCats?.series || [] },
      hiddenVod: { movies: device.hiddenVod?.movies || [], series: device.hiddenVod?.series || [] },
      vodNames: { movies: device.vodNames?.movies || {}, series: device.vodNames?.series || {} },
      vodCatNames: { movies: device.vodCatNames?.movies || {}, series: device.vodCatNames?.series || {} },
      playlists: playlists.map(({ id, name, server, username, password, type, epgUrl }) => ({ id, name, server, username: username || "", password: password || "", type: plType({ type }), epgUrl: epgUrl || "" })),
      ticker,
      // Lè a poukont li (menm jan ak logo a, meteyo a): lè ticker a etenn oswa pa gen mesaj, TV a montre lè a kanmenm
      clock: !ticker && s.tickerClock ? {
        text: "", showClock: true, textColor: s.tickerTextColor || "#FFFFFF",
        textSize: Math.min(40, Math.max(12, Number(s.tickerTextSize) || 20)),
        clockPos: ["right", "left", "top-left", "top-center", "top-right"].includes(s.tickerClockPos) ? s.tickerClockPos : "right",
        clockFormat: String(s.tickerClockFormat) === "12" ? "12" : "24",
        font: TEXT_FONTS.includes(s.tickerFont) ? s.tickerFont : "sans",
        textStyle: TEXT_STYLES.includes(s.tickerTextStyle) ? s.tickerTextStyle : "classic",
        fxColor: /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(s.tickerFxColor || "") ? s.tickerFxColor : "#1D4ED8",
        italic: !!s.tickerItalic,
      } : null,
      chyrons,
      // Pou ansyen vèsyon app la: premye chyron aktif la
      chyron: chyrons[0] ? { title: chyrons[0].name || chyrons[0].headline, subtitle: chyrons[0].title, logoUrl: chyrons[0].logoUrl } : null,
      banners,
      popups,
      // Estil tèks banner ak pop-up yo (menm lis estil/polis ak logo bug la)
      bannerStyle: textSpec(s.bannerStyle, "classic", "#FFFFFF", "#1D4ED8"),
      popupStyle: textSpec(s.popupStyle, "plain", "#FFFFFF", "#1D4ED8"),
      ads,
      adBreak,
      adShowLabel,
      graphics: gfx.graphics,
      broadcast,
      liveEvents,
      forceRefreshAt: s.forceRefreshAt || "",
      refreshSec: Number.isFinite(nextEdge) ? Math.max(5, Math.min(refreshSec, nextEdge)) : refreshSec,
    };
    // «✅ Aplike sou TV …» sèlman pou TV ki resevwa yon vrè chanjman (pa pou chak TV ki rechaje san anyen nouvo pou li)
    const sig = crypto.createHash("sha1").update(JSON.stringify({ ...payload, refreshSec: 0, expiryNotice: null })).digest("hex");
    const prevSig = cfgSigs.get(device.mac); cfgSigs.set(device.mac, sig);
    tvEvents.configFetched(device, prevSig === undefined || prevSig !== sig);
    res.json(payload);
  });

  /**
   * Lis chanèl pou TV ki pa Android (Roku, LG webOS): sèvè a chèche l kay founisè a pou yo (sèvè IPTV yo pa pèmèt yon
   * app web rele yo dirèkteman), aplike gwoup/chanèl kache yo, epi bay nimewo yo menm jan ak app Android la
   * (nimewo fiks panel la, gwoup pa gwoup, A→Z). Repons kout: {cats:[{id,name}], chs:[{id,n,name,c,icon}], live:{server,user,pass}}.
   */
  // ------------------------------------------------------------ "VPN" app LG la: chanèl la pase pa panel la an HTTPS
  // Kèk routè (Xfinity/Cox «Advanced Security», filt DNS…) bloke lyen /live/ founisè a sou TV LG yo (paj safebrowse.io).
  // Lè sa rive, app LG a mande chanèl la isit la: panel la chèche l kay founisè a (menm idantite ak Fire Stick yo)
  // epi l voye l bay TV a an HTTPS — routè a pa wè anndan, kidonk li pa ka bloke l. Se sèlman TV ki bloke yo ki sèvi ak sa.
  const relayStreams = new Map(); // MAC → AbortController (1 chanèl pa TV: nouvo a fèmen ansyen an)
  const RELAY_MAX = Number(process.env.STREAM_RELAY_MAX || 60);
  app.get("/api/devices/:mac/stream/:id", async (req, res) => {
    ensure();
    const mac = normMac(req.params.mac), device = findDevice(mac);
    if (!device) return res.status(404).end();
    const key = req.get("X-Device-Key") || String(req.query.k || "");
    if (device.deviceKey && key !== device.deviceKey) return res.status(403).end();
    if (device.blocked) return res.status(403).end();
    const customer = device.customer ? (data().customers || []).find((c) => same(c.name, device.customer) || c.id === device.customer) : null;
    const cs = String(customer?.status || "").toLowerCase();
    if (cs === "suspended" || cs === "expired" || (customer?.expiry && toEpochSec(customer.expiry, tz(), true) < Math.floor(Date.now() / 1000))) return res.status(403).end();
    const pl = playlistsOf(device.mac).find((p) => plType(p) === "xtream");
    const id = Number(req.params.id);
    if (!pl || !(id > 0)) return res.status(404).end();
    relayStreams.get(mac)?.abort();
    if (relayStreams.size >= RELAY_MAX) return res.status(503).json({ error: "busy" });
    const ctl = new AbortController();
    relayStreams.set(mac, ctl);
    const done = () => { ctl.abort(); if (relayStreams.get(mac) === ctl) relayStreams.delete(mac); };
    req.on("close", done);
    try {
      const L = await fetchLive(pl).catch(() => null);
      const bases = [...new Set([L?.alt, String(pl.server || "").replace(/\/+$/, "")].filter(Boolean))];
      const U = encodeURIComponent(pl.username), P = encodeURIComponent(pl.password || "");
      // Menm idantite ak app Fire Stick la an premye («Galaxy TV»), epi lòt yo si founisè a refize l
      const UAS = ["Galaxy TV", PLAY_UA["User-Agent"], "VLC/3.0.20 LibVLC/3.0.20"];
      const tried = [];
      let up = null, first = null;
      outer: for (const base of bases) for (const path of [`/live/${U}/${P}/${id}.ts`, `/${U}/${P}/${id}`]) for (const ua of UAS) {
        if (ctl.signal.aborted) break outer;
        const t = setTimeout(() => tctl.abort(), 10_000), tctl = new AbortController();
        const onAbort = () => tctl.abort(); ctl.signal.addEventListener("abort", onAbort);
        let r = null, why = "";
        try { r = await fetch(base + path, { signal: tctl.signal, redirect: "follow", headers: { "User-Agent": ua, Accept: "*/*" } }); }
        catch (e) { why = String(e?.cause?.code || e?.name || e?.message || e); }
        const host = (() => { try { return new URL(r?.url || base).host; } catch { return ""; } })();
        const ty = r?.headers.get("content-type") || "";
        if (r?.ok && r.body) {
          // Videyo TS kòmanse ak bit 0x47: se sa ki di si se vrè chanèl la (pa paj tèks), kèlkeswa tip founisè a mete
          const reader = r.body.getReader();
          const c0 = await Promise.race([reader.read(), new Promise((z) => setTimeout(() => z(null), 10_000))]).catch(() => null);
          const buf = c0?.value ? Buffer.from(c0.value) : null;
          if (buf && (buf[0] === 0x47 || buf.indexOf(0x47) >= 0 && buf.indexOf(0x47) < 188 && buf[buf.indexOf(0x47) + 188] === 0x47)) {
            clearTimeout(t); up = { reader, tctl, onAbort }; first = buf; break outer;
          }
          why = "not video" + (buf ? ': "' + buf.slice(0, 60).toString("latin1").replace(/[^\x20-\x7e]/g, ".") + '"' : " (no data)");
          reader.cancel().catch(() => {});
        } else if (r) { why = "HTTP " + r.status; r.body?.cancel?.().catch(() => {}); }
        clearTimeout(t); ctl.signal.removeEventListener("abort", onAbort);
        tried.push({ host, path: path.startsWith("/live/") ? "live" : "short", ua: ua.slice(0, 12), type: ty.slice(0, 40), why: why.slice(0, 120) });
      }
      // Dyagnostik (?why=1): sa panel la jwenn kay founisè a pou chak eseye
      if (req.query.why === "1") {
        up?.reader.cancel().catch(() => {}); done();
        return res.json({ ok: !!up, tried });
      }
      if (!up) {
        done();
        console.warn("[relay]", device.mac, id, JSON.stringify(tried).slice(0, 600));
        return res.status(502).set("X-Relay-Why", JSON.stringify(tried.slice(0, 3)).slice(0, 900)).end();
      }
      res.status(200).set({ "Content-Type": "video/mp2t", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      res.flushHeaders?.();
      const reader = up.reader;
      res.write(first);
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end || res.destroyed) break;
        if (!res.write(Buffer.from(value))) await new Promise((r) => { res.once("drain", r); res.once("close", r); });
      }
      res.end();
    } catch { if (!res.headersSent) res.status(502); res.end(); }
    finally { done(); }
  });

  app.get("/api/devices/:mac/live", async (req, res) => {
    ensure();
    const device = findDevice(normMac(req.params.mac));
    if (!device) return res.status(404).json({ error: "TV a pa anrejistre" });
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) return res.status(403).json({ error: "Device Key pa bon" });
    if (device.blocked) return res.status(403).json({ error: "blocked" });
    const pl = playlistsOf(device.mac).find((p) => plType(p) === "xtream");
    if (!pl) return res.status(404).json({ error: "Pa gen playlist Xtream pou TV sa a" });
    let live;
    try { live = await fetchLive(pl, req.query.fresh === "1"); }
    catch (e) { return res.status(502).json({ error: String(e.message || e) }); }
    const eff = effectiveChannels(device), hidC = new Set(eff.hiddenCategories.map(String)), hid = new Set(eff.hiddenChannels.map(Number));
    const catNames = eff.categoryNames || {}, chNames = eff.channelNames || {};
    const cats = live.categories.filter((c) => !hidC.has(String(c.id))).map((c) => ({ id: String(c.id), name: catNames[c.id] || c.name }));
    const catPos = new Map(cats.map((c, i) => [c.id, i]));
    let chs = live.channels.filter((c) => !hid.has(c.id) && catPos.has(c.categoryId));
    const st = settings(), fixed = st.chNums || {}, useProvider = st.chNumMode === "provider";
    const coll = new Intl.Collator(undefined, { sensitivity: "base" });
    const key = (c) => String(chNames[c.id] || c.name).replace(/^[^\p{L}\p{N}]+/u, "");
    if (!useProvider) chs = chs.map((c, i) => [c, i]).sort((a, b) => catPos.get(a[0].categoryId) - catPos.get(b[0].categoryId) || coll.compare(key(a[0]), key(b[0])) || a[1] - b[1]).map((x) => x[0]);
    const used = new Set(), num = new Map();
    for (const c of chs) { const f = Number(fixed[nkey(c.name)]); if (f >= 1 && !used.has(f)) { used.add(f); num.set(c.id, f); } }
    let next = 1;
    for (const c of chs) {
      if (num.has(c.id)) continue;
      const pn = Number(c.num);
      if (useProvider && pn >= 1 && !used.has(pn)) { used.add(pn); num.set(c.id, pn); continue; }
      while (used.has(next)) next++; used.add(next); num.set(c.id, next);
    }
    res.set("Cache-Control", "no-store");
    res.json({
      cats,
      chs: chs.map((c) => ({ id: c.id, n: num.get(c.id), name: chNames[c.id] || c.name, c: c.categoryId, icon: c.icon || "" })),
      live: { server: String(pl.server || "").replace(/\/+$/, ""), alt: live.alt || "", ssl: live.ssl || "", formats: live.formats || [], user: pl.username, pass: pl.password },
    });
  });

  // ---- Gwoup pa m: kategori admin nan kreye pa mo kle (vil, tèm…), menm sou tout TV yo ----
  const cgClean = (list) => (Array.isArray(list) ? list : []).slice(0, 60).map((g) => ({
    id: String(g.id || crypto.randomUUID()).slice(0, 40),
    name: String(g.name || "").trim().slice(0, 40),
    keywords: [...new Set(String(Array.isArray(g.keywords) ? g.keywords.join(",") : g.keywords || "").split(/[,\n;]+/).map((k) => k.trim().slice(0, 40)).filter(Boolean))].slice(0, 30),
    on: g.on !== false,
  })).filter((g) => g.name);
  app.get("/api/galaxy/custom-groups", authenticate, (req, res) => res.json(data().customGroups || []));
  app.put("/api/galaxy/custom-groups", authenticate, async (req, res) => {
    data().customGroups = cgClean(req.body?.groups);
    await db.write();
    auditLog("custom-groups", `Custom groups: ${data().customGroups.map((g) => g.name).join(", ") || "none"}`, admin(req));
    syncTvs();
    res.json(data().customGroups);
  });

  // ---- Relè API Xtream: lè rezo TV a pa ka pale ak API founisè a (li resevwa yon paj web), panel la chèche lis yo pou li ----
  // Sèlman pou playlist TV sa a (pa okenn lòt adrès), ak Device Key TV a, epi limite (pa videyo: lis yo sèlman).
  const relayHits = new Map();
  const RELAY_KEYS = ["action", "category_id", "stream_id", "vod_id", "series_id", "limit"];
  app.get("/api/devices/:mac/xtream", async (req, res) => {
    ensure();
    const device = findDevice(normMac(req.params.mac));
    if (!device) return res.status(404).json({ ok: false });
    if (!device.deviceKey || req.get("X-Device-Key") !== device.deviceKey) return res.status(403).json({ ok: false });
    const now = Date.now(), h = (relayHits.get(device.mac) || []).filter((t) => now - t < 60000);
    if (h.length >= 40) return res.status(429).json({ ok: false, error: "Too many requests" });
    h.push(now); relayHits.set(device.mac, h);
    const pl = playlistsOf(device.mac).find((p) => p.id === String(req.query.pl || "")) || null;
    if (!pl || plType(pl) !== "xtream") return res.status(404).json({ ok: false, error: "Playlist not found" });
    const cl = xtreamClient(pl); if (cl.error) return res.status(400).json({ ok: false, error: cl.error });
    const act = RELAY_KEYS.filter((k) => req.query[k] != null && String(req.query[k]).length < 60)
      .map((k, i) => (i === 0 && k === "action" ? encodeURIComponent(String(req.query[k])) : `${k}=${encodeURIComponent(String(req.query[k]))}`));
    const action = req.query.action ? act[0] + (act.length > 1 ? "&" + act.slice(1).join("&") : "") : "";
    try {
      const data = await cl.get(action, 45000);
      device.relayAt = new Date().toISOString();
      res.type("application/json").send(JSON.stringify(data));
    } catch (e) { res.status(502).json({ ok: false, error: e.message }); }
  });

  /** App la voye lis chanèl Xtream kliyan an, pou admin nan ka hide/show yo. */
  /** Sove lis chanèl yon aparèy (pataje ant aparèy ki gen egzakteman menm lis la). */
  /** Transfere chanèl/gwoup kache pa non (ranplasman aparèy): { cats: [non gwoup], chans: [non chanèl] } → ID nouvo lis la. */
  function applyHideByName(device, list) {
    const k = (v) => String(v ?? "").trim().toUpperCase();
    const cats = new Set((device.hideByName.cats || []).map(k)), chans = new Set((device.hideByName.chans || []).map(k));
    // Ajoute sou sa ki deja kache a (pa janm retire anyen admin nan te kache)
    const hc = new Set((device.hiddenCategories || []).map(String)), hch = new Set((device.hiddenChannels || []).map(Number));
    for (const ch of list) {
      if (cats.has(k(ch.categoryName))) hc.add(String(ch.categoryId));
      if (chans.has(k(ch.name))) hch.add(Number(ch.id));
    }
    device.hiddenCategories = [...hc]; device.hiddenChannels = [...hch];
    delete device.hideByName;
    touchWrite();
  }
  const channelsAt = new Map(); // MAC → dènye fwa panel la konpare lis la ak founisè a
  // ------------------------------------------------------------ Founisè a ajoute oswa retire chanèl: panel la ak TV yo swiv touswit
  // Chak 5 minit, panel la mande lis chanèl chak kont founisè (yon sèl fwa pa kont, menm si plizyè TV pataje l).
  // Si lis la chanje, li mete lis chak TV sa yo ajou, epi l di TV ki limen yo rechaje chanèl yo an silans (videyo a pa kanpe).
  const provSig = new Map(); let provBusy = false;
  const idsSig = (list) => { const ids = list.map((c) => Number(c.id)).sort((x, y) => x - y); let h = 0; for (const n of ids) h = (h * 31 + n) | 0; return ids.length + ":" + h; };
  async function watchProviders() {
    if (provBusy) return; provBusy = true;
    try {
      const groups = new Map();
      for (const d of data().devices || []) {
        if (!d.mac || d.blocked) continue;
        const pl = playlistsOf(d.mac).find((p) => plType(p) === "xtream"); if (!pl) continue;
        const key = `${String(pl.server || "").replace(/\/+$/, "").toLowerCase()}|${pl.username}|${pl.password}`;
        (groups.get(key) || groups.set(key, { pl, macs: [] }).get(key)).macs.push(d.mac);
      }
      for (const [key, g] of groups) {
        const r = await fetchLive(g.pl, true).catch(() => null);
        if (!r || !r.channels.length) continue;
        const sig = idsSig(r.channels), prev = provSig.get(key);
        provSig.set(key, sig);
        for (const mac of g.macs) {
          // Premye tou (apre yon redemaraj): konpare ak lis panel la te genyen, men pa deranje TV yo
          if (prev === undefined ? idsSig(channelsOf(mac)) === sig : prev === sig) continue;
          const old = new Map(channelsOf(mac).map((c) => [Number(c.id), c]));
          await storeChannels(mac, r.channels.map((c) => old.get(Number(c.id)) || c));
          channelsAt.set(mac, Date.now());
          if (prev !== undefined && liveState.online?.(mac)) liveState.send?.(mac, "reload");
        }
        if (prev !== undefined && prev !== sig) console.log(`[provider watch] channel list changed for ${g.macs.length} TV(s): ${prev} → ${sig}`);
      }
    } catch (e) { console.warn("[provider watch]", e?.message || e); }
    finally { provBusy = false; }
  }
  setTimeout(() => watchProviders(), 90_000).unref?.();
  setInterval(() => watchProviders(), 5 * 60_000).unref?.();
  async function storeChannels(mac, channels) {
    const list = (Array.isArray(channels) ? channels : []).slice(0, 80000).map((c) => ({
      id: Number(c.id), num: Number(c.num) || 0, name: String(c.name || "").slice(0, 200),
      categoryId: String(c.categoryId || ""), categoryName: String(c.categoryName || "").slice(0, 200),
      ...(Number.isInteger(Number(c.cat)) && Number(c.cat) >= 0 ? { cat: Number(c.cat) } : {}), // lòd gwoup la sou TV a
    }));
    const hash = crypto.createHash("sha1").update(JSON.stringify(list)).digest("hex");
    // Aparèy ki fèk ranplase yon lòt: chanèl/gwoup kache yo transfere pa NON sou nouvo lis la (ID yo ka diferan)
    const dv = findDevice(mac);
    if (dv?.hideByName && list.length) { applyHideByName(dv, list); }
    if (data().deviceChannels[mac] !== hash) {
      data().channelLists[hash] ??= list;
      data().deviceChannels[mac] = hash;
      pruneChannelLists();
      await db.write();
    }
    return list;
  }

  // Kontni granmoun: TV a voye non kategori fim ak seri li yo (panel la chèche sa ki pou granmoun ladan yo)
  const ADULT_RX = /(xxx|porn|adult(?!\s*swim)|adulte|adulto|18\s*\+|\+\s*18)/i;
  app.post("/api/devices/:mac/vodcats", async (req, res) => {
    ensure();
    const device = findDevice(normMac(req.params.mac));
    if (!device) return res.status(404).json({ ok: false });
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) return res.status(403).json({ ok: false });
    const kind = req.body?.kind === "series" ? "series" : "movies";
    const names = [...new Set((Array.isArray(req.body?.categories) ? req.body.categories : []).map((c) => String(c?.name || "").trim().slice(0, 120)).filter(Boolean))].slice(0, 3000);
    device.vodCats ??= {}; device.vodCats[kind] = names; device.vodCatsAt = new Date().toISOString();
    // Konbyen fim / seri app la jwenn (app 1.0.154+)
    const cnt = Math.floor(Number(req.body?.count));
    if (Number.isFinite(cnt) && cnt >= 0) { device.vodCounts ??= {}; device.vodCounts[kind] = cnt; }
    touchWrite();
    res.json({ ok: true, count: names.length });
  });
  /** Panel la li menm mande founisè a lis kategori fim ak seri yo (Xtream, oswa M3U ki soti nan yon sèvè Xtream). */
  const vodFetching = new Set();
  async function fetchProviderCats(d, { force = false } = {}) {
    if (!force && d.vodCatsAt && Date.now() - Date.parse(d.vodCatsAt) < 6 * 3600000) return false;
    let pl = playlistsOf(d.mac)[0]; if (!pl || vodFetching.has(d.mac)) return false;
    if (plType(pl) === "m3u") {
      try { const u = new URL(String(pl.server || "").trim()), user = u.searchParams.get("username"), pass = u.searchParams.get("password");
        if (!user || !pass) return false; pl = { server: `${u.protocol}//${u.host}`, username: user, password: pass }; } catch { return false; }
    } else if (plType(pl) !== "xtream") return false;
    const cl = xtreamClient(pl); if (cl.error) return false;
    vodFetching.add(d.mac);
    try {
      const names = (arr) => [...new Set((Array.isArray(arr) ? arr : []).map((c) => String(c?.category_name || "").trim().slice(0, 120)).filter(Boolean))].slice(0, 3000);
      const [mv, sr] = await Promise.all([cl.get("get_vod_categories", 15000).catch(() => null), cl.get("get_series_categories", 15000).catch(() => null)]);
      if (!mv && !sr) return false;
      d.vodCats = { movies: mv ? names(mv) : d.vodCats?.movies || [], series: sr ? names(sr) : d.vodCats?.series || [] };
      d.vodCatsAt = new Date().toISOString(); touchWrite();
      return true;
    } finally { vodFetching.delete(d.mac); }
  }
  /** Gwoup/kategori pou granmoun ki VIZIB toujou sou yon TV (pou siveyans lan ak AI a). */
  function adultVisible(d) {
    if (d.forceHideAdult) return { live: [], movies: [], series: [] };
    const bl = d.blockedCats || {}, hid = (k) => new Set((bl[k] || []).map(nkey));
    const live = [...new Set(channelsOf(d.mac).map((c) => String(c.categoryName || "").trim()).filter(Boolean))];
    const vis = (names, k) => [...new Set(names)].filter((n) => ADULT_RX.test(n) && !hid(k).has(nkey(n)));
    return { live: vis(live, "live"), movies: vis(d.vodCats?.movies || [], "movies"), series: vis(d.vodCats?.series || [], "series") };
  }

  /** Sa ki pou granmoun sou TV sa a (chanèl, fim, seri) + sa admin nan deja kache. */
  app.get("/api/galaxy/devices/:mac/adult", authenticate, async (req, res) => {
    const d = findDevice(normMac(req.params.mac)); if (!d) return res.status(404).json({ error: "Not found" });
    await fetchProviderCats(d, { force: req.query.fresh === "1" }).catch(() => false);
    const bl = d.blockedCats || {};
    const pick = (names, blocked) => { const b = new Set((blocked || []).map(nkey)); return [...new Set(names)].map((n) => ({ name: n, adult: ADULT_RX.test(n), hidden: b.has(nkey(n)) })); };
    const live = [...new Set(channelsOf(d.mac).map((c) => String(c.categoryName || "").trim()).filter(Boolean))];
    res.json({ forceHideAdult: !!d.forceHideAdult, vodKnown: !!d.vodCatsAt,
      live: pick(live, bl.live), movies: pick(d.vodCats?.movies || [], bl.movies), series: pick(d.vodCats?.series || [], bl.series) });
  });

  app.post("/api/devices/:mac/channels", async (req, res) => {
    ensure();
    const mac = normMac(req.params.mac);
    const device = findDevice(mac);
    if (!device) return res.status(404).json({ ok: false, error: "Aparèy pa jwenn" });
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) {
      return res.status(403).json({ ok: false, error: "Device Key pa bon" });
    }
    const list = await storeChannels(mac, req.body?.channels);
    res.json({ ok: true, count: list.length });
  });

  // =========================================================================
  // 2) ROUTE PANEL ADMIN NAN (JWT obligatwa: modpas playlist yo sansib)
  // =========================================================================

  // ---- Non founisè yo: mèt la bay chak sèvè (host playlist la) yon non, panel la montre l sou chak TV ----
  const hostOf = (server) => { try { return new URL(/^https?:\/\//i.test(server) ? server : "http://" + server).hostname.toLowerCase(); } catch { return ""; } };
  const providerNames = () => (data().providerNames ||= {});
  // Non otomatik: pati prensipal non domèn nan (egz: line.megaott.net → "Megaott"). Pa posib pou yon adrès IP.
  const autoProvider = (host) => {
    if (!host || /^[\d.]+$/.test(host) || host.includes(":")) return "";
    const parts = host.split(".").filter(Boolean);
    if (parts.length < 2) return "";
    const sld = parts.length >= 3 && /^(co|com|net|org)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2 ? parts[parts.length - 3] : parts[parts.length - 2];
    return sld ? sld.charAt(0).toUpperCase() + sld.slice(1, 30) : "";
  };
  const providerOf = (server) => { const h = hostOf(server); return providerNames()[h] || autoProvider(h); };
  const providerIsAuto = (server) => { const h = hostOf(server); return !providerNames()[h] && !!autoProvider(h); };
  app.get("/api/galaxy/provider-hosts", authenticate, (req, res) => {
    ensure();
    const hosts = new Map();
    for (const [mac, list] of Object.entries(data().devicePlaylists || {})) for (const p of list || []) {
      const h = hostOf(p.server); if (!h) continue;
      const e = hosts.get(h) || { host: h, tvs: new Set() }; e.tvs.add(mac); hosts.set(h, e);
    }
    res.json([...hosts.values()].map((e) => ({ host: e.host, tvs: e.tvs.size, name: providerNames()[e.host] || "", auto: autoProvider(e.host) })).sort((a, b) => b.tvs - a.tvs));
  });
  app.put("/api/galaxy/provider-names", authenticate, async (req, res) => {
    if (!["owner", "Super Administrator", "Administrator"].includes(req.role)) return res.status(403).json({ ok: false, error: "Only the owner or an Administrator can name providers.", forbidden: true });
    const names = req.body?.names && typeof req.body.names === "object" ? req.body.names : {};
    const P = providerNames();
    for (const [h, n] of Object.entries(names).slice(0, 500)) {
      const host = String(h).toLowerCase().slice(0, 200), name = String(n || "").trim().slice(0, 40);
      if (!host) continue; if (name) P[host] = name; else delete P[host];
    }
    await db.write();
    res.json({ ok: true });
  });

  const adminDevice = (d) => {
    const mac = d.mac || null; // aparèy ansyen panel la (DVC-…) pa gen MAC
    const { deviceKey: _k, ...rest } = presentDevice(d);
    return {
      ...rest,
      deviceKey: mac ? d.deviceKey || "" : undefined,
      galaxy: !!mac,
      waiting: isGhost(data(), d), // efase, men toujou limen sou ekran aktivasyon an
      playlists: mac ? playlistsOf(mac).map(({ id, name, server, username, createdAt, restored, type, epgUrl }) => ({
        id, name, server, username, createdAt, restored: !!restored, type: type || "xtream", epgUrl: epgUrl || "", provider: providerOf(server), providerAuto: providerIsAuto(server),
      })) : [],
      channelCount: mac ? channelsOf(mac).length : 0,
    };
  };

  const loadDevice = (req, res) => {
    ensure();
    const mac = normMac(req.params.mac || req.query.mac);
    const device = findDevice(mac);
    if (!device) {
      res.status(404).json({ ok: false, error: "Pa gen aparèy ak MAC sa a. Louvri app Galaxy TV Stick la sou aparèy la an premye." });
      return null;
    }
    return device;
  };

  /** Admin nan tape MAC la → aparèy la parèt (Device Key, modèl, estati, playlist). */
  /** Panel la teste meteyo yon vil (pou grafik Meteyo a). */
  app.get("/api/galaxy/weather", authenticate, async (req, res) => {
    try { res.json({ ok: true, ...(await fetchWeather(req.query.city)) }); }
    catch (err) { res.status(502).json({ ok: false, error: err.name === "AbortError" ? "Sèvis meteyo a pa reponn" : err.message }); }
  });

  app.get("/api/galaxy/devices/lookup", authenticate, (req, res) => {
    const device = loadDevice(req, res);
    if (device && linkCustomerByMac(device)) { activateCustomer(device); touchWrite(); syncTvs(); }
    if (device) res.json(adminDevice(device));
  });

  app.get("/api/galaxy/devices", authenticate, (req, res) => {
    ensure();
    let linked = false;
    // TV admin nan efase: si l toujou limen, li tounen sou ekran aktivasyon an epi li re-anrejistre l poukont li.
    // Pa montre l nan lis la (sinon li sanble efase a pa t mache); li tounen nan lis la lè admin nan ba l yon playlist ankò.
    const visible = visibleDevices(data());
    for (const d of visible) if (linkCustomerByMac(d)) { activateCustomer(d); linked = true; }
    if (linked) { touchWrite(); syncTvs(); }
    // Tout aparèy yo: TV Galaxy yo (ak MAC) ak aparèy ki te deja nan panel la (DVC-…)
    res.json(visible.map(adminDevice));
  });

  /** Chanje aparèy la: blocked, deviceName, customer, channelProfile, maxChannels, hide/show, reset kle. */
  app.patch("/api/galaxy/devices/:mac", authenticate, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    const b = req.body || {};
    const oldCity = String(device.city || "").trim();
    if (typeof b.city === "string") b.city = await cityWithZip(b.city.trim());
    for (const k of ["deviceName", "customer", "channelProfile", "blocked", "limit", "city"]) {
      if (b[k] !== undefined) device[k] = b[k];
    }
    // Vil / ZIP TV a parèt tou nan paj Customers la: si kliyan an pa gen vil, oswa si se sèl TV li, oswa si vil li te menm ak ansyen vil TV a
    if (b.city !== undefined && device.customer) {
      const city = String(b.city || "").trim().slice(0, 30);
      const cust = (data().customers || []).find((c) => same(c.name, device.customer) || c.id === device.customer);
      if (cust && city) {
        const tvs = (data().devices || []).filter((d) => d.customer && (same(d.customer, cust.name) || d.customer === cust.id)).length;
        const cur = String(cust.city || "").trim();
        if (!cur || tvs <= 1 || cur.toLowerCase() === oldCity.toLowerCase()) cust.city = city;
      }
    }
    if (b.maxChannels !== undefined) device.maxChannels = Math.max(0, parseInt(b.maxChannels, 10) || 0);
    // Admin nan chanje sa ki kache alamen: chwa li a genyen (pa aplike transfè pa non ki t ap tann nan ankò)
    if (Array.isArray(b.hiddenChannels) || Array.isArray(b.hiddenCategories)) delete device.hideByName;
    if (Array.isArray(b.hiddenChannels)) device.hiddenChannels = b.hiddenChannels.map(Number).filter(Number.isFinite);
    if (Array.isArray(b.hiddenCategories)) device.hiddenCategories = b.hiddenCategories.map(String);
    // Siplemantè anplis pakè a (pa NON gwoup / chanèl), pou TV sa a sèlman
    const nameList = (l) => [...new Set(l.map((x) => String(x ?? "").trim().slice(0, 200)).filter(Boolean))].slice(0, 5000);
    if (Array.isArray(b.extraGroups)) device.extraGroups = nameList(b.extraGroups);
    if (Array.isArray(b.extraChannels)) device.extraChannels = nameList(b.extraChannels);
    // Sa TV sa a pa vle nan pakè a (gwoup / chanèl retire pou li sèlman)
    if (Array.isArray(b.removedGroups)) device.removedGroups = nameList(b.removedGroups);
    if (Array.isArray(b.removedChannels)) device.removedChannels = nameList(b.removedChannels);
    // Kontni granmoun / kategori kache pa non (chanèl, fim, seri)
    if (typeof b.forceHideAdult === "boolean") device.forceHideAdult = b.forceHideAdult;
    if (b.blockedCats && typeof b.blockedCats === "object") {
      device.blockedCats = { live: nameList(b.blockedCats.live || []), movies: nameList(b.blockedCats.movies || []), series: nameList(b.blockedCats.series || []) };
    }
    // Non chanje: { id: "nouvo non" }; yon non vid retire chanjman an
    const names = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [String(k), String(v ?? "").trim().slice(0, 80)]).filter(([, v]) => v).slice(0, 80000));
    if (b.categoryNames && typeof b.categoryNames === "object" && !Array.isArray(b.categoryNames)) device.categoryNames = names(b.categoryNames);
    if (b.channelNames && typeof b.channelNames === "object" && !Array.isArray(b.channelNames)) device.channelNames = names(b.channelNames);
    // Fim ak seri (editè «Fim & Seri» panel la): { movies: [id…], series: [id…] } kache, { movies: { id: "non" } } non chanje,
    // { movies: { "NON KATEGORI": "nouvo non" } } non kategori chanje
    const ids = (l) => [...new Set((Array.isArray(l) ? l : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100000);
    if (b.hiddenVod && typeof b.hiddenVod === "object") device.hiddenVod = { movies: ids(b.hiddenVod.movies), series: ids(b.hiddenVod.series) };
    const obj = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
    if (b.vodNames && typeof b.vodNames === "object") device.vodNames = { movies: names(obj(b.vodNames.movies)), series: names(obj(b.vodNames.series)) };
    const catKeys = (o) => Object.fromEntries(Object.entries(names(obj(o))).map(([k, v]) => [k.trim().toUpperCase(), v]));
    if (b.vodCatNames && typeof b.vodCatNames === "object") device.vodCatNames = { movies: catKeys(b.vodCatNames.movies), series: catKeys(b.vodCatNames.series) };
    if (b.resetDeviceKey) device.deviceKey = ""; // pwochen fwa app la anrejistre, li pran nouvo kle a
    await db.write();
    auditLog("device-update", `Device ${device.mac} updated`, admin(req));
    if (b.customer !== undefined) await syncCustomerFromProvider(device, { force: true }); if (activateCustomer(device)) await db.write();
    syncTvs();
    res.json(adminDevice(device));
  });

  // Ranplase aparèy: tout sa ansyen TV a te genyen (playlist, kliyan, chanèl kache, non, vil…) ale sou nouvo a, epi ansyen an efase.
  const COPY_KEYS = ["customer", "deviceName", "channelProfile", "limit", "city", "maxChannels", "hiddenChannels", "hiddenCategories",
    "extraGroups", "extraChannels", "removedGroups", "removedChannels", "forceHideAdult", "blockedCats", "categoryNames", "channelNames", "activated",
    "hiddenVod", "vodNames", "vodCatNames", "owner", "xtreamUser", "providerStatus", "providerExp", "providerExpAt", "providerTrial", "providerMaxConn", "providerCreated"];
  app.post("/api/galaxy/devices/:mac/replace", authenticate, async (req, res) => {
    const from = loadDevice(req, res);
    if (!from) return;
    const toMac = normMac(req.body?.to);
    const to = findDevice(toMac);
    if (!to) return res.status(404).json({ ok: false, error: "Nouvo aparèy la pa jwenn. Louvri app la sou li an premye." });
    if (to === from) return res.status(400).json({ ok: false, error: "Chwazi yon lòt aparèy." });
    // Non gwoup ak chanèl ki kache sou ansyen TV a (pou nouvo TV a, menm si l gen yon lòt playlist ak lòt ID)
    const oldList = channelsOf(from.mac);
    const hcSet = new Set((from.hiddenCategories || []).map(String)), hchSet = new Set((from.hiddenChannels || []).map(Number));
    const byName = {
      cats: [...new Set(oldList.filter((ch) => hcSet.has(String(ch.categoryId))).map((ch) => ch.categoryName).filter(Boolean))],
      chans: [...new Set(oldList.filter((ch) => hchSet.has(Number(ch.id))).map((ch) => ch.name).filter(Boolean))],
    };
    const newHadList = !!data().deviceChannels[to.mac];
    for (const k of COPY_KEYS) if (from[k] !== undefined) to[k] = JSON.parse(JSON.stringify(from[k]));
    // Chanèl ki te poko aplike sou ansyen TV a (hideByName) vin ansanm ak sa yo
    if (from.hideByName) { byName.cats = [...new Set([...byName.cats, ...(from.hideByName.cats || [])])]; byName.chans = [...new Set([...byName.chans, ...(from.hideByName.chans || [])])]; }
    if (byName.cats.length || byName.chans.length) {
      to.hideByName = byName;
      // Nouvo TV a gen pwòp lis li deja: aplike l kounye a; sinon l ap aplike lè TV a voye lis li
      if (newHadList) applyHideByName(to, channelsOf(to.mac));
    }
    // Playlist yo: deplase yo (san doub si nouvo a te deja gen menm kont lan)
    // Playlist ansyen TV a vin an premye, nan menm lòd la (se li TV a louvri); sa nouvo a te genyen deja rete apre
    const keyOf = (p) => `${p.server}|${p.username}|${p.type || "xtream"}`;
    const oldPls = playlistsOf(from.mac), oldKeys = new Set(oldPls.map(keyOf));
    data().devicePlaylists[to.mac] = [...oldPls, ...playlistsOf(to.mac).filter((p) => !oldKeys.has(keyOf(p)))];
    if (!data().deviceChannels[to.mac] && data().deviceChannels[from.mac]) data().deviceChannels[to.mac] = data().deviceChannels[from.mac];
    data().deletedDevices = data().deletedDevices.filter((m) => m !== to.mac);
    // Ansyen an efase (TV a retounen sou ekran aktivasyon an si l limen)
    data().devices = data().devices.filter((d) => d !== from);
    delete data().devicePlaylists[from.mac];
    delete data().deviceChannels[from.mac];
    if (!data().deletedDevices.includes(from.mac)) data().deletedDevices.push(from.mac);
    pruneChannelLists();
    await db.write();
    auditLog("device-replace", `Device ${from.mac} replaced by ${to.mac}`, admin(req));
    await syncCustomerFromProvider(to, { force: true }).catch(() => {});
    if (activateCustomer(to)) await db.write();
    syncTvs();
    res.json({ ok: true, device: adminDevice(to) });
  });

  // ---- Lis chanèl ak fim kliyan an resevwa: yon paj pou voye bay kliyan an (lyen prive, san modpas ni MAC) ----
  const LINEUP_NOTE = {
    ht: "Enpòtan: chanèl yo soti dirèkteman kay founisè a, se pa tout chanèl ki ap travay an menm tan. Gen chanèl ki pase sèlman lè gen yon evènman (match, PPV, espò), gen ki ka an antretyen pou kèk minit oswa kèk èdtan, e gen ki chanje non oswa plas. Si yon chanèl pa travay, eseye menm chanèl la nan yon lòt kalite (HD, FHD, SD) oswa nan yon lòt gwoup, oswa tounen pita. Si anpil chanèl pa travay ansanm, tcheke entènèt ou (redemare routè a), epi kontakte nou si sa kontinye.",
    en: "Important: channels come straight from the provider, and not every channel works at the same time. Some channels only air during an event (a match, PPV, sports), some can be under maintenance for a few minutes or hours, and some change name or position. If a channel doesn't work, try the same channel in another quality (HD, FHD, SD) or another group, or come back later. If many channels stop at once, check your internet (restart the router) and contact us if it continues.",
    fr: "Important : les chaînes viennent directement du fournisseur et elles ne fonctionnent pas toutes en même temps. Certaines chaînes ne diffusent que pendant un événement (match, PPV, sport), certaines peuvent être en maintenance quelques minutes ou quelques heures, et certaines changent de nom ou de place. Si une chaîne ne marche pas, essayez la même chaîne dans une autre qualité (HD, FHD, SD) ou un autre groupe, ou revenez plus tard. Si beaucoup de chaînes s'arrêtent en même temps, vérifiez votre internet (redémarrez le routeur) et contactez-nous si cela continue.",
    es: "Importante: los canales vienen directamente del proveedor y no todos funcionan al mismo tiempo. Algunos canales solo transmiten durante un evento (partido, PPV, deportes), otros pueden estar en mantenimiento unos minutos u horas, y otros cambian de nombre o de lugar. Si un canal no funciona, prueba el mismo canal en otra calidad (HD, FHD, SD) o en otro grupo, o vuelve más tarde. Si muchos canales fallan a la vez, revisa tu internet (reinicia el router) y contáctanos si continúa.",
  };
  function lineupOf(device) {
    const eff = effectiveChannels(device);
    const hidCh = new Set([...(eff.hiddenChannels || []), ...autoHiddenFor(device.mac)].map(Number));
    const hidCat = new Set((eff.hiddenCategories || []).map(String));
    const bl = device.blockedCats || {}, hid = (k) => new Set((bl[k] || []).map(nkey));
    const blLive = hid("live");
    const adultOk = (n) => !(device.forceHideAdult && ADULT_RX.test(n));
    const groups = new Map();
    for (const c of channelsOf(device.mac)) {
      const cid = String(c.categoryId || ""), gname = String(eff.categoryNames?.[cid] || c.categoryName || "").trim() || "—";
      if (hidCat.has(cid) || hidCh.has(Number(c.id)) || blLive.has(nkey(c.categoryName)) || !adultOk(gname) || !adultOk(String(c.name || ""))) continue;
      const name = String(eff.channelNames?.[String(c.id)] || c.name || "").trim(); if (!name) continue;
      if (!groups.has(gname)) groups.set(gname, []);
      groups.get(gname).push(name);
    }
    const vod = (k) => [...new Set(device.vodCats?.[k] || [])].filter((n) => !hid(k).has(nkey(n)) && adultOk(n));
    const c = customerOf(device);
    return {
      brand: device.brand === "bentech" ? "Ben Tech TV" : device.brand === "magic" ? "Magic TV" : "Galaxy TV",
      expiry: c?.providerExp > 0 ? Number(c.providerExp) : Number(device.providerExp) > 0 ? Number(device.providerExp) : 0,
      expiryTz: c?.providerTz || device.providerTz || tz(),
      channels: [...groups].map(([name, list]) => ({ name, channels: list })),
      movies: vod("movies"), series: vod("series"),
      listKnown: channelsOf(device.mac).length > 0, vodKnown: !!device.vodCatsAt,
      note: LINEUP_NOTE, extraNote: String(settings().lineupNote || "").trim().slice(0, 1000),
      contact: String(settings().lineupContact || "").trim().slice(0, 120),
      updatedAt: new Date().toISOString(),
    };
  }
  // Admin nan: rezime + lyen pou kliyan an
  app.get("/api/galaxy/devices/:mac/lineup", authenticate, async (req, res) => {
    const d = findDevice(normMac(req.params.mac)); if (!d) return res.status(404).json({ error: "Not found" });
    if (!d.lineupToken || req.query.newLink === "1") { d.lineupToken = crypto.randomBytes(12).toString("hex"); await db.write(); }
    await fetchProviderCats(d).catch(() => false);
    const L = lineupOf(d);
    res.json({ token: d.lineupToken, groups: L.channels.length, channels: L.channels.reduce((n, g) => n + g.channels.length, 0),
      movies: L.movies.length, series: L.series.length, listKnown: L.listKnown, vodKnown: L.vodKnown,
      phone: customerOf(d)?.phone || "", extraNote: L.extraNote, contact: L.contact });
  });
  // Kliyan an: paj piblik la li done sa yo ak tokèn nan (pa gen MAC, modpas, ni adrès founisè)
  app.get("/api/lineup/:token", (req, res) => {
    const t = String(req.params.token || "");
    const d = /^[0-9a-f]{24}$/.test(t) ? (data().devices || []).find((x) => x.lineupToken === t) : null;
    if (!d) return res.status(404).json({ ok: false });
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, ...lineupOf(d) });
  });

  // Promo: konbyen TV ki resevwa chak pwomosyon (24 è / 7 jou)
  app.get("/api/galaxy/promos/reach", authenticate, (req, res) => {
    const now = Math.floor(Date.now() / 1000), out = {};
    for (const [id, r] of Object.entries(data().promoReach || {})) {
      const v = Object.values(r || {});
      out[id] = { day: v.filter((t) => now - t < 86400).length, week: v.filter((t) => now - t < 7 * 86400).length };
    }
    res.json(out);
  });

  // Lyen kout pou WhatsApp: /l/<tokèn> → paj la (tokèn nan rete apre "#", li pa ale nan jounal sèvè yo)
  app.get("/l/:token", (req, res) => {
    const t = String(req.params.token || "");
    if (!/^[0-9a-f]{24}$/.test(t)) return res.status(404).send("Not found");
    res.redirect(302, `/galaxy/lineup.html#${t}`);
  });

  // ---- Revandè: pwòp ticker ak pwòp logo pou TV pa l yo ----
  const rbOf = (email) => ((data().resellerBrand ||= {})[String(email).toLowerCase()] ||= { tickerOn: true, tickers: [], bug: { on: false } });
  app.get("/api/reseller/brand", authenticate, (req, res) => {
    if (req.role !== "Reseller" || !req.uid) return res.status(400).json({ ok: false, error: "Reseller accounts only." });
    res.json(rbOf(req.uid));
  });
  app.put("/api/reseller/brand", authenticate, async (req, res) => {
    if (req.role !== "Reseller" || !req.uid) return res.status(400).json({ ok: false, error: "Reseller accounts only." });
    const b = req.body || {}, rb = rbOf(req.uid);
    if (typeof b.tickerOn === "boolean") rb.tickerOn = b.tickerOn;
    if (Array.isArray(b.tickers)) rb.tickers = b.tickers.slice(0, 30).map((t) => ({ message: String(t?.message || "").trim().slice(0, 300), color: /^#[0-9a-f]{6}$/i.test(t?.color || "") ? t.color : "", active: t?.active !== false })).filter((t) => t.message);
    if (b.bug && typeof b.bug === "object") {
      const g = b.bug;
      rb.bug = { on: !!g.on, imageUrl: /^https?:\/\//i.test(g.imageUrl || "") || /^\/media\//.test(g.imageUrl || "") ? String(g.imageUrl).slice(0, 500) : "", text: String(g.text || "").slice(0, 24),
        position: ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"].includes(g.position) ? g.position : "top-right",
        size: Math.min(160, Math.max(16, Number(g.size) || 44)), opacity: Math.min(100, Math.max(10, Number(g.opacity) || 85)) };
    }
    await db.write();
    syncTvs();
    res.json(rb);
  });

  app.delete("/api/galaxy/devices/:mac", authenticate, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    const mac = device.mac;
    // ?customer=1 → efase kliyan TV a tou (sèlman si okenn lòt TV pa sèvi ak li)
    let custGone = "";
    if (req.query.customer === "1") {
      const c = customerOf(device);
      const others = c && data().devices.some((d) => d !== device && d.customer && (same(d.customer, c.name) || d.customer === c.id));
      if (c && !others) { data().customers = (data().customers || []).filter((x) => x !== c); custGone = c.name || c.id || ""; }
    }
    data().devices = data().devices.filter((d) => d !== device);
    delete data().devicePlaylists[mac];
    delete data().deviceChannels[mac];
    pruneChannelLists();
    if (!data().deletedDevices.includes(mac)) data().deletedDevices.push(mac);
    await db.write();
    auditLog("device-delete", `Device ${mac} deleted${custGone ? ` (customer ${custGone} deleted too)` : ""}`, admin(req));
    if (custGone) return res.json({ ok: true, customerDeleted: custGone });
    res.status(204).end();
  });

  /**
   * Lis chanèl live playlist aparèy la, chèche pa sèvè a (yon navigatè pa ka rele sèvè IPTV a dirèkteman).
   * Se "Customer TV" (TV tès panel la) ki sèvi ak li. Kenbe 10 minit nan memwa.
   */
  const liveListCache = new Map();
  /** Chèche lis chanèl yon playlist dirèk kay founisè a (10 min nan memwa). */
  async function fetchLive(pl, fresh = false) {
    if (plType(pl) !== "xtream") throw new Error("Playlist sa a pa Xtream: se TV a ki voye lis chanèl la.");
    const key = `${pl.server}|${pl.username}|${pl.password}`;
    const hit = liveListCache.get(key);
    if (hit && Date.now() - hit.at < 600_000 && !fresh) return hit.data;
    const cl = xtreamClient(pl);
    if (cl.error) throw Object.assign(new Error(cl.error), { status: 400 });
    const info = await cl.get("");
    if (!info?.user_info || Number(info.user_info.auth) === 0) throw new Error("Username oswa password la pa bon (sèvè a refize kont lan).");
    const [cats, live] = await Promise.all([cl.get("get_live_categories", 20000), cl.get("get_live_streams", 30000)]);
    const catName = new Map((Array.isArray(cats) ? cats : []).map((c) => [String(c.category_id), String(c.category_name || "")]));
    const catPos = new Map([...catName.keys()].map((id, i) => [id, i]));
    const channels = (Array.isArray(live) ? live : []).slice(0, 80000).map((c, i) => ({
      id: Number(c.stream_id), num: Number(c.num) || i + 1, name: String(c.name || "").slice(0, 200),
      categoryId: String(c.category_id || ""), categoryName: (catName.get(String(c.category_id)) || "").slice(0, 200),
      ...(catPos.has(String(c.category_id)) ? { cat: catPos.get(String(c.category_id)) } : {}),
      icon: isUrl(c.stream_icon) ? String(c.stream_icon).slice(0, 500) : "",
    })).filter((c) => Number.isFinite(c.id));
    // Kèk founisè bay videyo yo sou yon lòt adrès (server_info): menm jan ak app Android la
    let alt = "", ssl = "";
    try {
      const si = info.server_info || {}, host = String(si.url || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
      const https = String(si.server_protocol || "").toLowerCase() === "https", port = String((https ? si.https_port : si.port) || "").trim();
      if (host) alt = (https ? "https://" : "http://") + host + (!port || host.includes(":") || port === (https ? "443" : "80") ? "" : ":" + port);
      // Adrès HTTPS founisè a (si l genyen): routè ki bloke IPTV (Xfinity/Cox "Advanced Security") pa ka wè anndan HTTPS
      const hp = String(si.https_port || "").trim(), h0 = host.replace(/:\d+$/, "");
      if (h0 && hp && hp !== "0") ssl = "https://" + h0 + (hp === "443" ? "" : ":" + hp);
    } catch {}
    const out = { ok: true, playlist: pl.name || pl.username, categories: [...catName].map(([id, name]) => ({ id, name })), channels, alt, ssl,
      formats: Array.isArray(info.user_info?.allowed_output_formats) ? info.user_info.allowed_output_formats.map(String) : [] };
    liveListCache.set(key, { at: Date.now(), data: out });
    if (liveListCache.size > 200) liveListCache.delete(liveListCache.keys().next().value);
    return out;
  }

  app.get("/api/devices/:mac/xtream/live", async (req, res) => {
    ensure();
    const mac = normMac(req.params.mac);
    const device = findDevice(mac);
    if (!device) return res.status(404).json({ ok: false, error: "Aparèy pa jwenn" });
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) return res.status(403).json({ ok: false, error: "Device Key pa bon" });
    const pl = playlistsOf(mac).find((p) => p.id === req.query.playlist) || playlistsOf(mac)[0];
    if (!pl) return res.status(404).json({ ok: false, error: "Pa gen playlist sou aparèy sa a" });
    try {
      const r = await fetchLive(pl, req.query.fresh === "1");
      // App LG / Roku: sèlman gwoup yo (?cats=1) oswa chanèl yon sèl gwoup (?cat=ID), pou TV a pa telechaje dè milye chanèl an menm tan
      if (req.query.cats === "1") return res.json({ ok: true, playlist: r.playlist, categories: r.categories });
      if (req.query.cat != null) return res.json({ ok: true, playlist: r.playlist, channels: r.channels.filter((c) => c.categoryId === String(req.query.cat)) });
      res.json(r);
    }
    catch (e) { res.status(e.status || 502).json({ ok: false, error: e.message || "Sèvè IPTV a pa reponn." }); }
  });

  // =========================================================================
  // Jwe yon chanèl nan "Customer TV" panel la (navigatè a)
  // Yon navigatè pa ka li flux IPTV yo dirèkteman (http sou yon paj https, pa gen CORS).
  // Sèvè a sèvi kòm relè: li chèche playlist HLS la ak moso videyo yo, epi li pase yo bay navigatè a.
  // Sèlman pou admin ki konekte (JWT), e sèlman sou sèvè playlist aparèy la.
  // =========================================================================
  const playHosts = new Map(); // MAC → Set(host otorize pou relè a)
  const PLAY_UA = { "User-Agent": "Mozilla/5.0 (Linux; Android 9; AFTKA) GalaxyTVStick/1.0", Accept: "*/*" };
  const b64u = (v) => Buffer.from(v).toString("base64url");
  const adminPlay = (req, res, next) => {
    // hls.js voye JWT a nan header; Safari (HLS natif) pa kapab, kidonk nou aksepte ?t= tou
    if (!req.headers.authorization && req.query.t) req.headers.authorization = "Bearer " + req.query.t;
    authenticate(req, res, next);
  };
  const isPrivateHost = (h) => process.env.XTREAM_ALLOW_LOCAL !== "1" && /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1|\[)/i.test(h);
  const allowHost = (mac, url) => { const h = new URL(url).host; (playHosts.get(mac) || playHosts.set(mac, new Set()).get(mac)).add(h); };
  const targetOf = (req, res, mac) => {
    let url;
    try { url = new URL(Buffer.from(String(req.query.u || ""), "base64url").toString()); } catch { res.status(400).json({ ok: false, error: "Lyen pa valid" }); return null; }
    if (!/^https?:$/.test(url.protocol) || isPrivateHost(url.hostname) || !playHosts.get(mac)?.has(url.host)) { res.status(403).json({ ok: false, error: "Lyen sa a pa otorize" }); return null; }
    return url;
  };
  /** Reekri yon playlist HLS pou tout lyen ladan l pase pa relè a. */
  const rewriteM3u8 = (text, baseUrl, mac, t) => {
    const prefix = `/api/galaxy/devices/${encodeURIComponent(mac)}/play`;
    const tq = t ? `&t=${encodeURIComponent(t)}` : "";
    const via = (uri, kind) => { const abs = new URL(uri, baseUrl).toString(); allowHost(mac, abs); return `${prefix}/${kind}?u=${b64u(abs)}${tq}`; };
    return text.split(/\r?\n/).map((line) => {
      const l = line.trim();
      if (!l) return line;
      if (l.startsWith("#")) return line.replace(/URI="([^"]+)"/g, (_, uri) => `URI="${via(uri, /\.m3u8(\?|$)/i.test(uri) ? "pl" : "seg")}"`);
      return via(l, /\.m3u8(\?|$)/i.test(l) ? "pl" : "seg");
    }).join("\n");
  };
  const sendPlaylist = async (res, url, mac, t) => {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: PLAY_UA });
      if (!r.ok) return res.status(502).json({ ok: false, error: `Sèvè IPTV a reponn HTTP ${r.status} pou chanèl sa a.` });
      const text = await r.text();
      if (!text.includes("#EXTM3U")) return res.status(502).json({ ok: false, error: "Sèvè IPTV a pa bay chanèl sa a an HLS (.m3u8)." });
      allowHost(mac, r.url || url);
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "no-store");
      res.end(rewriteM3u8(text, r.url || url, mac, t));
    } catch (e) {
      if (!res.headersSent) res.status(502).json({ ok: false, error: e.name === "AbortError" ? "Sèvè IPTV a pran twòp tan." : "Sèvè IPTV a pa reponn." });
    } finally { clearTimeout(tm); }
  };

  app.get("/api/galaxy/devices/:mac/play/pl", adminPlay, async (req, res) => {
    const mac = normMac(req.params.mac);
    const url = targetOf(req, res, mac);
    if (url) await sendPlaylist(res, url.toString(), mac, req.query.t);
  });

  app.get("/api/galaxy/devices/:mac/play/seg", adminPlay, async (req, res) => {
    const mac = normMac(req.params.mac);
    const url = targetOf(req, res, mac);
    if (!url) return;
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 30000);
    res.on?.("close", () => ctl.abort()); // navigatè a fèmen: kanpe telechajman an
    try {
      const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: PLAY_UA });
      if (!r.ok || !r.body) return res.status(502).json({ ok: false, error: `HTTP ${r.status}` });
      res.setHeader("Content-Type", r.headers.get("content-type") || "video/mp2t");
      res.setHeader("Cache-Control", "no-store");
      const len = r.headers.get("content-length"); if (len) res.setHeader("Content-Length", len);
      for await (const chunk of r.body) { if (res.write(chunk) === false) await new Promise((ok) => res.once?.("drain", ok) || ok()); }
      res.end();
    } catch {
      if (!res.headersSent) res.status(502).json({ ok: false, error: "Sèvè IPTV a pa reponn." }); else res.end();
    } finally { clearTimeout(tm); }
  });

  app.get("/api/galaxy/devices/:mac/play/:streamId/index.m3u8", adminPlay, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    const pl = playlistsOf(device.mac)[0];
    if (!pl) return res.status(404).json({ ok: false, error: "Pa gen playlist sou aparèy sa a" });
    const id = String(req.params.streamId);
    if (!/^\d+$/.test(id)) return res.status(400).json({ ok: false, error: "Chanèl pa valid" });
    const base = normServer(pl.server);
    let host; try { host = new URL(base).hostname; } catch { return res.status(400).json({ ok: false, error: "Adrès sèvè a pa valid." }); }
    if (isPrivateHost(host)) return res.status(403).json({ ok: false, error: "Adrès sa a pa otorize." });
    playHosts.set(device.mac, new Set()); // nouvo chanèl: rekòmanse lis host otorize yo
    await sendPlaylist(res, `${base}/live/${encodeURIComponent(pl.username)}/${encodeURIComponent(pl.password)}/${id}.m3u8`, device.mac, req.query.t);
  });

  /** Lis konplè fim oswa seri kliyan an (kategori + tit), pou editè «Fim & Seri» panel la. 10 minit nan memwa. */
  const vodListCache = new Map();
  app.get("/api/galaxy/devices/:mac/vod", authenticate, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    const kind = req.query.kind === "series" ? "series" : "movies";
    const pl = playlistsOf(device.mac).find((p) => plType(p) === "xtream");
    if (!pl) return res.status(400).json({ ok: false, error: "TV sa a pa gen yon playlist Xtream: panel la pa ka wè fim ak seri li yo." });
    const key = `${kind}|${pl.server}|${pl.username}|${pl.password}`;
    let hit = vodListCache.get(key);
    if (!hit || Date.now() - hit.at > 600_000 || req.query.fresh === "1") {
      const cl = xtreamClient(pl);
      if (cl.error) return res.status(400).json({ ok: false, error: cl.error });
      try {
        const [cats, list] = await Promise.all([
          cl.get(kind === "movies" ? "get_vod_categories" : "get_series_categories", 30000),
          cl.get(kind === "movies" ? "get_vod_streams" : "get_series", 90000),
        ]);
        const isUrl = (u) => /^https?:\/\//i.test(String(u || ""));
        hit = { at: Date.now(), data: {
          cats: (Array.isArray(cats) ? cats : []).map((c) => ({ id: String(c.category_id), name: String(c.category_name || "").slice(0, 200) })),
          items: (Array.isArray(list) ? list : []).slice(0, 150000).map((v) => ({
            id: Number(kind === "movies" ? v.stream_id : v.series_id), name: String(v.name || "").slice(0, 200), cat: String(v.category_id || ""),
            icon: isUrl(kind === "movies" ? v.stream_icon : v.cover) ? String(kind === "movies" ? v.stream_icon : v.cover).slice(0, 400) : "",
            year: String(v.year || v.releaseDate || v.release_date || "").slice(0, 4), rating: Number(v.rating) || 0,
          })).filter((v) => Number.isInteger(v.id) && v.id > 0),
        } };
        vodListCache.set(key, hit);
        if (vodListCache.size > 60) vodListCache.delete(vodListCache.keys().next().value);
      } catch (e) {
        console.warn("[vod list]", device.mac, kind, String(e?.message || e).slice(0, 160));
        return res.status(502).json({ ok: false, error: kind === "movies" ? "Founisè a pa reponn pou lis fim yo. Eseye ankò nan kèk minit." : "Founisè a pa reponn pou lis seri yo. Eseye ankò nan kèk minit." });
      }
    }
    res.json({ ok: true, kind, ...hit.data,
      hidden: device.hiddenVod?.[kind] || [], names: device.vodNames?.[kind] || {}, catNames: device.vodCatNames?.[kind] || {},
      blocked: device.blockedCats?.[kind] || [] });
  });

  /** Lis chanèl kliyan an ak eta hide/show chak grenn. */
  app.get("/api/galaxy/devices/:mac/channels", authenticate, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    // TV a poko voye lis li (li pa janm louvri, oswa ansyen vèsyon app la)? Panel la al chèche l li menm kay founisè a.
    // ?refresh=1: admin nan mande lis la ankò kay founisè a (si sèvè a bloke Render, n kenbe lis TV a te voye a)
    // Epi chak 10 minit poukont li: chanèl founisè a ajoute (oswa retire) pou kliyan an parèt nan panel la san peze anyen.
    // (Avan, lis la te chanje sèlman lè TV a voye yon nouvo lis — sa ka pran plizyè èdtan — oswa lè w peze «Rechaje».)
    const stale = Date.now() - (channelsAt.get(device.mac) || 0) > 600_000;
    if (!channelsOf(device.mac).length || req.query.refresh === "1" || stale) {
      const pl = playlistsOf(device.mac).find((p) => plType(p) === "xtream") || playlistsOf(device.mac)[0];
      if (pl) await fetchLive(pl, req.query.refresh === "1").then((r) => {
        channelsAt.set(device.mac, Date.now());
        if (!r.channels.length) return;
        // Kenbe sa TV a te voye pou chak chanèl ki la deja (lòd gwoup li, nimewo li); ajoute nouvo yo, retire sa ki pa la ankò
        const old = new Map(channelsOf(device.mac).map((c) => [Number(c.id), c]));
        return storeChannels(device.mac, r.channels.map((c) => old.get(Number(c.id)) || c));
      }).catch(() => {});
    }
    const hidden = new Set((device.hiddenChannels || []).map(Number));
    const hiddenCats = new Set((device.hiddenCategories || []).map(String));
    res.json(channelsOf(device.mac).map((c) => ({
      ...c, hidden: hidden.has(c.id), categoryHidden: hiddenCats.has(c.categoryId),
    })));
  });

  // ---- Tès playlist Xtream (sèvè a li menm kontakte sèvè IPTV a: pa gen pwoblèm CORS/http nan navigatè a) ----
  const normServer = (v) => {
    let u = String(v || "").trim();
    if (!u) return "";
    if (!/^https?:\/\//i.test(u)) u = "http://" + u;
    u = u.replace(/\/(player_api\.php|get\.php|xmltv\.php)[^]*$/i, "").replace(/\/+$/, "");
    // Adrès pòtal MAG/Stalker (…/c, …/stalker_portal/c, …/portal.php): API Xtream la sou rasin sèvè a
    return u.replace(/\/(stalker_portal\/)?(c|server\/load\.php|portal\.php)$/i, "").replace(/\/+$/, "");
  };
  /** Prepare yon kliyan Xtream (player_api.php) pou yon playlist. Retounen { error } oswa { get, host, base }. */
  // ---- Pakè chanèl (Channel Profile ki gen pkg:true) ----
  // Yon pakè sove chwa yo pa NON founisè a (pa ID), pou menm pakè a mache sou tout aparèy ki gen menm gwoup yo.
  const nkey = (v) => String(v ?? "").trim().toUpperCase();
  const pkgCache = new Map();
  function pkgRules(device) {
    const p = device.channelProfile ? (data().channelProfiles || []).find((x) => x.name === device.channelProfile) : null;
    if (!p || p.pkg !== true) return null;
    const keys = (a) => [...new Set((a || []).map(nkey).filter(Boolean))];
    return {
      mode: p.mode === "only" ? "only" : "hide",
      shownGroups: keys(p.shownGroups), hiddenGroups: keys(p.hiddenGroups), hiddenChannels: keys(p.hiddenChannels),
      extraGroups: keys(device.extraGroups), extraChannels: keys(device.extraChannels),
      removedGroups: keys(device.removedGroups), removedChannels: keys(device.removedChannels),
    };
  }

  function effectiveChannels(device) {
    const p = device.channelProfile ? (data().channelProfiles || []).find((x) => x.name === device.channelProfile) : null;
    if (!p || p.pkg !== true) {
      return {
        hiddenChannels: (device.hiddenChannels || []).map(Number).filter(Number.isFinite),
        hiddenCategories: (device.hiddenCategories || []).map(String),
        categoryNames: device.categoryNames || {}, channelNames: device.channelNames || {},
      };
    }
    const chs = channelsOf(device.mac);
    // Siplemantè TV sa a sèlman, anplis pakè a (egz: Miami + CNN + gwoup HAITI)
    const xg = new Set((device.extraGroups || []).map(nkey)), xc = new Set((device.extraChannels || []).map(nkey));
    const rg = new Set((device.removedGroups || []).map(nkey)), rc = new Set((device.removedChannels || []).map(nkey));
    const ck = `${p.name}|${p.updatedAt || ""}|${chs.length}|${chs[0]?.id ?? ""}|${chs[chs.length - 1]?.id ?? ""}|${[...xg].join("\u0001")}|${[...xc].join("\u0001")}|${[...rg].join("\u0001")}|${[...rc].join("\u0001")}`;
    const hit = pkgCache.get(device.mac);
    if (hit && hit.ck === ck) return hit.out;
    const hg = new Set((p.hiddenGroups || []).map(nkey)), hc = new Set((p.hiddenChannels || []).map(nkey));
    const gn = Object.fromEntries(Object.entries(p.groupNames || {}).map(([k, v]) => [nkey(k), v]));
    const cn = Object.fromEntries(Object.entries(p.channelNames || {}).map(([k, v]) => [nkey(k), v]));
    // mode "only": TV a wè sèlman gwoup ki nan shownGroups (nouvo gwoup founisè a ajoute rete kache)
    const only = p.mode === "only", sg = new Set((p.shownGroups || []).map(nkey));
    const cats = new Set(); const out = { hiddenChannels: [], hiddenCategories: [], categoryNames: {}, channelNames: {} };
    // Gwoup pakè a kache men ki gen omwen yon chanèl siplemantè: gwoup la rete vizib, lòt chanèl li yo kache youn pa youn
    const partial = new Set();
    if (xc.size) for (const c of chs) { const g = nkey(c.categoryName); if ((only ? !sg.has(g) : hg.has(g)) && !xg.has(g) && xc.has(nkey(c.name))) partial.add(String(c.categoryId)); }
    for (const c of chs) {
      const g = nkey(c.categoryName), n = nkey(c.name), cid = String(c.categoryId);
      const gHidden = ((only ? !sg.has(g) : hg.has(g)) && !xg.has(g)) || rg.has(g);
      if (gHidden && !partial.has(cid)) cats.add(cid);
      if (gn[g]) out.categoryNames[cid] = gn[g];
      if (xc.has(n)) { /* siplemantè: toujou vizib */ }
      else if (hc.has(n) || rc.has(n) || (gHidden && partial.has(cid))) out.hiddenChannels.push(Number(c.id));
      if (cn[n]) out.channelNames[String(c.id)] = cn[n];
    }
    out.hiddenCategories = [...cats];
    if (pkgCache.size > 5000) pkgCache.clear();
    pkgCache.set(device.mac, { ck, out });
    return out;
  }

  // ---- Plan ak ekspirasyon kliyan an soti nan founisè a (Xtream user_info) ----

  const customerOf = (device) => device?.customer
    ? (data().customers || []).find((c) => same(c.name, device.customer) || c.id === device.customer) || null
    : null;

  /** Segonn → "YYYY-MM-DDTHH:MM" nan zòn lè panel la (menm fòma ak kaz Ekspirasyon an). */
  const localStamp = (sec) => new Intl.DateTimeFormat("sv-SE", {
    timeZone: tz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(sec * 1000)).replace(" ", "T").replace(/^(\d{4}-\d{2}-\d{2})T24:/, "$1T00:");

  const planForDays = (days) => days < 8 ? "Trial" : days <= 49 ? "1 Month" : days <= 137 ? "3 Months" : days <= 274 ? "6 Months" : "12 Months";

  /**
   * Plan selon founisè a. Xtream pa bay non pakè a, donk nou dedui l:
   * - kont esè (is_trial) → Trial
   * - premye fwa nou wè kont lan → dire total li (kreyasyon → ekspirasyon)
   * - founisè a pwolonje dat la (renouvèlman) → dire renouvèlman an
   * - anyen pa chanje → kite plan an jan l ye
   */
  function providerPlan(u, customer) {
    if (String(u.is_trial) === "1") return "Trial";
    const exp = Number(u.exp_date), created = Number(u.created_at), prev = Number(customer.providerExp) || 0;
    if (!(exp > 0)) return null;
    const now = Date.now() / 1000;
    if (prev > 0) return exp > prev + 86400 ? planForDays((exp - Math.max(prev, now)) / 86400) : null;
    return created > 0 && exp > created ? planForDays((exp - created) / 86400) : null;
  }

  const SYNC_EVERY_MS = 10 * 60 * 1000; // chak 10 minit: yon renouvèlman kay founisè a parèt prèske touswit nan panel la
  const syncing = new Set();

  /**
   * Mete plan + ekspirasyon kliyan an ajou ak sa founisè playlist la di.
   * Sèlman si kliyan an gen "Plan otomatik" limen (autoPlan !== false) epi aparèy la gen yon playlist.
   */
  async function syncCustomerFromProvider(device, { force = false } = {}) {
    const customer = customerOf(device);
    if (!customer || customer.autoPlan === false) return null;
    let pl = playlistsOf(device.mac)[0];
    if (!pl) return null;
    // Lis M3U ki soti nan yon sèvè Xtream (…/get.php?username=…&password=…): mande API Xtream nan menm sèvè a
    if (plType(pl) === "m3u") {
      try {
        const u = new URL(String(pl.server || "").trim()), user = u.searchParams.get("username"), pass = u.searchParams.get("password");
        if (!user || !pass) return null;
        pl = { server: `${u.protocol}//${u.host}`, username: user, password: pass };
      } catch { return null; }
    } else if (plType(pl) !== "xtream") return null; // Stalker: se TV a ki voye dat la (li sèl ki ka konekte ak MAC la)
    // Plan an poko parèt: re-eseye chak 2 minit (pa tann 6 è) jiskaske founisè a reponn
    const every = customer.plan ? SYNC_EVERY_MS : 2 * 60 * 1000;
    if (!force && customer.providerSyncAt && Date.now() - Date.parse(customer.providerSyncAt) < every) return null;
    const key = String(customer.id || customer.name);
    if (syncing.has(key)) return null;
    const cl = xtreamClient(pl);
    if (cl.error) return null;
    syncing.add(key);
    try {
      customer.providerSyncAt = new Date().toISOString(); // menm si l echwe: pa relanse chak segonn
      const info = await cl.get("").catch(() => null);
      const u = info?.user_info;
      if (u && Number(u.max_connections) > 0) device.providerMaxConn = Number(u.max_connections);
      if (!u || Number(u.auth) === 0) return null;
      const exp = Number(u.exp_date);
      // Si founisè a pa bay dat kreyasyon an, plan an dedui apati tan ki rete a, pou kaz Plan an pa janm rete vid
      const plan = providerPlan(u, customer) || (!customer.plan && exp > 0 ? planForDays(Math.max(0, exp - Date.now() / 1000) / 86400) : null);
      if (plan) customer.plan = plan;
      customer.providerExp = exp > 0 ? exp : 0;
      customer.expiry = exp > 0 ? localStamp(exp) : ""; // pa gen dat = kont san limit
      // Zòn lè sèvè founisè a: panel la montre dat la menm jan ak panel founisè a
      const ptz = String(info.server_info?.timezone || "").trim();
      try { if (ptz) { new Intl.DateTimeFormat("en-US", { timeZone: ptz }); customer.providerTz = ptz; device.providerTz = ptz; } } catch { /* zòn lè pa valid */ }
      const ps = String(u.status || "").toLowerCase();
      if (String(customer.status || "").toLowerCase() !== "suspended") {
        if (ps === "expired" || (exp > 0 && exp * 1000 < Date.now())) customer.status = "Expired";
        else if (ps === "active") customer.status = "Active";
      }
      customer.providerStatus = String(u.status || "");
      // Dat TV a te voye a vin ansyen: ranplase l ak sa founisè a fèk di a (sinon li ta remete ansyen dat la)
      device.providerExp = customer.providerExp; device.providerStatus = customer.providerStatus; device.providerExpAt = new Date().toISOString();
      const ca = Number(u.created_at); if (ca > 0) device.providerCreated = ca;
      if (String(u.is_trial) === "1" || String(u.is_trial) === "0") device.providerTrial = String(u.is_trial) === "1";
      await db.write();
      return customer;
    } catch { return null; } finally { syncing.delete(key); }
  }

  /**
   * TV a li menm voye dat ekspirasyon founisè a (TV a toujou ka kontakte founisè a, menm lè l bloke sèvè cloud yo).
   * Si TV a gen yon kliyan ak "Plan otomatik", kliyan an pran dat sa a. Retounen true si kliyan an chanje.
   */
  function applyProviderExp(device) {
    const customer = customerOf(device);
    if (!customer || customer.autoPlan === false || device.providerExp == null) return false;
    const exp = Number(device.providerExp) || 0;
    const nowSec = Date.now() / 1000;
    const status = String(customer.status || "").toLowerCase() === "suspended" ? customer.status
      : (exp > 0 && exp < nowSec) || String(device.providerStatus || "").toLowerCase() === "expired" ? "Expired" : "Active";
    const expiry = exp > 0 ? localStamp(exp) : "";
    // Plan an: menm règ ak sèvè a (esè → Trial, dire kont lan, renouvèlman) ak enfòmasyon TV a voye yo
    const u = { exp_date: exp, created_at: Number(device.providerCreated) || 0, is_trial: device.providerTrial ? "1" : "0" };
    const plan = providerPlan(u, customer) || (!customer.plan && exp > 0 ? planForDays(Math.max(0, exp - nowSec) / 86400) : null) || customer.plan || "";
    if (Number(customer.providerExp || 0) === exp && customer.expiry === expiry && customer.status === status && (customer.plan || "") === plan) return false;
    if (plan) customer.plan = plan;
    customer.providerExp = exp;
    customer.expiry = expiry;
    customer.status = status;
    if (device.providerStatus) customer.providerStatus = device.providerStatus;
    return true;
  }

  // Lè yon abònman rive nan dat li (oswa renouvle), TV a dwe konnen l touswit: chak 20 segonn,
  // si estati "ekspire" yon TV chanje, voye siyal la bay TV yo (yo rechaje konfig la nan kèk segonn).
  const expState = new Map();
  const expiredNow = (d) => {
    const c = customerOf(d), now = Math.floor(Date.now() / 1000);
    if (c) { const cs = String(c.status || "").toLowerCase(); return cs === "suspended" || cs === "expired" || (!!c.expiry && toEpochSec(c.expiry, tz(), true) < now); }
    return (Number(d.providerExp) > 0 && Number(d.providerExp) < now) || String(d.providerStatus || "").toLowerCase() === "expired";
  };
  setInterval(() => {
    try {
      let changed = false;
      for (const d of (data().devices || [])) {
        if (!d.mac) continue;
        const x = expiredNow(d), was = expState.get(d.mac);
        if (was !== undefined && was !== x) changed = true;
        expState.set(d.mac, x);
      }
      if (changed) syncTvs();
    } catch {}
  }, 20 * 1000).unref?.();

  // Siveyans an aryè plan: chak 2 minit, mande founisè a pou kliyan ki pa t tcheke depi 10 minit (maks 40 chak fwa,
  // pou pa chaje founisè a). Lè dat la chanje, TV kliyan an mete l ajou touswit.
  setInterval(async () => {
    try {
      const now = Date.now(); let n = 0;
      // MAC ki nan fòm kliyan an men TV a pa t konekte: konekte yo kounye a
      for (const d of (data().devices || [])) if (linkCustomerByMac(d)) touchWrite();
      // Chak kliyan ak tout TV li yo; kliyan ki san dat yo pase an premye
      const groups = new Map();
      for (const d of (data().devices || [])) {
        if (!d.mac) continue;
        const c = customerOf(d); if (!c || c.autoPlan === false) continue;
        const k = c.id || c.name; if (!groups.has(k)) groups.set(k, { c, devs: [] });
        groups.get(k).devs.push(d);
      }
      const order = [...groups.values()].sort((a, b) => (!!a.c.expiry - !!b.c.expiry));
      for (const { c, devs } of order) {
        if (n >= 40) break;
        const every = c.expiry ? SYNC_EVERY_MS : 3 * 60 * 1000; // san dat: re-eseye chak 3 minit
        if (c.providerSyncAt && now - Date.parse(c.providerSyncAt) < every) continue;
        n++;
        const before = `${c.expiry}|${c.status}|${c.plan}`;
        // Eseye chak TV kliyan an (premye a ka pa gen playlist oswa yon playlist Stalker)
        let r = null;
        for (const d of devs.filter((x) => playlistsOf(x.mac).length)) {
          c.providerSyncAt = ""; // pou syncCustomerFromProvider pa sote TV sa a
          r = await syncCustomerFromProvider(d, { force: true }).catch(() => null);
          if (r) break;
        }
        if (!r) {
          c.providerSyncAt = new Date().toISOString();
          // Sèvè panel la pa rive jwenn founisè a: sèvi ak dat TV a li menm te voye (dènye a)
          const tv = devs.filter((x) => x.providerExpAt && x.providerExp != null).sort((a, b) => Date.parse(b.providerExpAt) - Date.parse(a.providerExpAt))[0];
          if (tv && applyProviderExp(tv)) r = c;
          c.providerSyncError = r ? "" : !devs.some((x) => playlistsOf(x.mac).length) ? "noPlaylist" : "provider";
        } else c.providerSyncError = "";
        if (r && `${r.expiry}|${r.status}|${r.plan}` !== before) {
          auditLog("customer-sync", `Customer ${c.name || c.id}: provider expiry ${before.split("|")[0] || "—"} → ${r.expiry || "—"}`, "system");
          syncTvs();
        }
        touchWrite();
      }
      // Kliyan ki pa gen okenn TV: panel la pa ka mande founisè a
      const linked = new Set([...groups.values()].map((g) => g.c));
      for (const c of (data().customers || [])) if (c.autoPlan !== false && !linked.has(c) && c.providerSyncError !== "noTv") { c.providerSyncError = "noTv"; touchWrite(); }
      // TV san kliyan: mete dat founisè a ajou chak 10 minit (pou yon renouvèlman debloke TV a poukont li)
      let k = 0;
      for (const d of (data().devices || [])) {
        if (k >= 20) break;
        if (!d.mac || customerOf(d) || (d.providerSyncAt && now - Date.parse(d.providerSyncAt) < SYNC_EVERY_MS)) continue;
        let pl = playlistsOf(d.mac)[0]; if (!pl) continue;
        if (plType(pl) === "m3u") { try { const u = new URL(String(pl.server || "").trim()), user = u.searchParams.get("username"), pass = u.searchParams.get("password"); if (!user || !pass) continue; pl = { server: `${u.protocol}//${u.host}`, username: user, password: pass }; } catch { continue; } }
        else if (plType(pl) !== "xtream") continue;
        const cl = xtreamClient(pl); if (cl.error) continue;
        k++; d.providerSyncAt = new Date().toISOString();
        const u = (await cl.get("").catch(() => null))?.user_info;
        if (!u || Number(u.auth) === 0) continue;
        const exp = Math.max(0, Math.floor(Number(u.exp_date) || 0)), st = String(u.status || "").slice(0, 30);
        if (d.providerExp !== exp || (d.providerStatus || "") !== st) { d.providerExp = exp; d.providerStatus = st; d.providerExpAt = new Date().toISOString(); touchWrite(); syncTvs(); }
      }
      // Kategori fim/seri yo (pou kontni granmoun): maks 10 TV chak 2 minit, chak 6 è pou chak TV
      let v = 0;
      for (const d of (data().devices || [])) { if (v >= 10) break; if (!d.mac || (d.vodCatsAt && now - Date.parse(d.vodCatsAt) < 6 * 3600000)) continue; v++; await fetchProviderCats(d).catch(() => false); }
    } catch { /* n ap eseye ankò nan 2 minit */ }
  }, 2 * 60 * 1000).unref?.();

  /** Bouton "Pran dat founisè a" nan paj Kliyan yo: mande founisè a kounye a pou tout kliyan ki gen "Plan otomatik". */
  app.post("/api/galaxy/customers/sync-provider", authenticate, async (req, res) => {
    ensure();
    let ok = 0, fail = 0, skip = 0;
    const seen = new Set();
    for (const d of (data().devices || []).filter((x) => x.mac)) {
      linkCustomerByMac(d);
      const c = customerOf(d);
      if (!c || c.autoPlan === false || seen.has(c.id || c.name)) { skip++; continue; }
      seen.add(c.id || c.name);
      const r = await syncCustomerFromProvider(d, { force: true }).catch(() => null);
      if (r) ok++; else fail++;
    }
    await db.write();
    syncTvs();
    auditLog("customer-sync", `Provider expiry sync: ${ok} updated, ${fail} failed`, admin(req));
    res.json({ ok: true, updated: ok, failed: fail });
  });

  // ---- Sante chanèl yo: TV yo mezire chak chanèl kliyan yo gade (vitès, koupi, erè) ----
  /** Kle founisè a (adrès sèvè playlist la): menm chanèl, menm founisè → menm mezi pou tout TV yo. */
  const healthHost = (mac) => {
    const pl = playlistsOf(mac)[0];
    return pl ? plHost(pl.server) : "";
  };
  /** Mwayèn ki bliye dousman ansyen mezi yo (dènye yo konte plis). */
  const ema = (old, v, k = 0.3) => (old == null ? v : old * (1 - k) + v * k);

  // ---- Chanèl ki PA MACHE DITOU: sistèm nan kache yo poukont li, epi remete yo depi yo mache ankò ----
  // "Pa mache ditou" = omwen 3 echèk youn dèyè lòt (san okenn siksè), sou 2 TV diferan oswa pandan 20 minit.
  // Chanèl ki fè buffering sèlman PA kache. Mèt la ka di «toujou montre l» (keep).
  const AUTO_MIN_FAILS = 3;
  function autoTrack(host, id, h, device, failed) {
    const now = Date.now(), mac = device.mac;
    if (failed) {
      h.fs = (h.fs || 0) + 1; h.ff ||= now;
      h.fm = [...new Set([...(h.fm || []), mac])].slice(-5);
      // Kache sèlman si LÒT chanèl mache sou TV a (sinon se kont li, entènèt li oswa tout founisè a ki tonbe — pa chanèl la)
      const tvWorks = device.okAt && now - device.okAt < 30 * 60000;
      if (!h.auto && !h.keep && h.fs >= AUTO_MIN_FAILS && tvWorks && (h.fm.length >= 2 || now - h.ff >= 20 * 60000)) {
        h.auto = { at: now, tvs: h.fm.length, fails: h.fs };
        try { auditLog("auto-hide", `channel ${h.name || id} hidden by the system (not working)`, "system"); } catch {}
        setTimeout(() => syncTvs(), 50);
      }
    } else {
      device.okAt = now;
      h.fs = 0; h.ff = 0; h.fm = []; h.ok = now;
      if (h.auto) { h.auto = null; h.back = now; setTimeout(() => syncTvs(), 50); }
    }
  }
  /** Chanèl sistèm nan kache pou sèvè playlist TV sa a (pa sa mèt la di «toujou montre»). */
  const autoHiddenFor = (mac) => {
    const byHost = data().channelHealth?.[healthHost(mac)] || {};
    return Object.entries(byHost).filter(([, h]) => h.auto && !h.keep).map(([id]) => Number(id));
  };
  // Tcheke chanèl ki kache yo chak 15 minit: si yo mache ankò, remete yo. Nou itilize kont yon TV ki PA sou liy
  // (pou pa janm pran koneksyon yon kliyan k ap gade), epi nou li sèlman kèk octet nan kòmansman chanèl la.
  async function probeAutoHidden() {
    const all = data().channelHealth || {}; let budget = 12;
    const offline = (d) => !d.lastSeenAt || Date.now() - Date.parse(d.lastSeenAt) > 15 * 60000;
    for (const [host, byHost] of Object.entries(all)) {
      const ids = Object.entries(byHost).filter(([, h]) => h.auto && !h.keep && Date.now() - (h.probeAt || 0) > 20 * 60000);
      if (!ids.length) continue;
      let acct = null;
      for (const d of data().devices || []) {
        if (!d.mac || !offline(d)) continue;
        const pl = (data().devicePlaylists?.[d.mac] || []).find((p) => plHost(p.server) === host && (p.type || "xtream") === "xtream" && p.username);
        if (pl) { acct = pl; break; }
      }
      if (!acct) continue;
      const base = String(acct.server).replace(/\/+$/, "").replace(/^(?!https?:\/\/)/i, "http://");
      for (const [id, h] of ids) {
        if (budget-- <= 0) return;
        h.probeAt = Date.now();
        try {
          const r = await fetch(`${base}/live/${encodeURIComponent(acct.username)}/${encodeURIComponent(acct.password || "")}/${id}.ts`,
            { headers: { "User-Agent": "Galaxy TV", Range: "bytes=0-4095" }, redirect: "follow", signal: AbortSignal.timeout(10000) });
          const buf = r.ok ? new Uint8Array(await r.arrayBuffer().catch(() => new ArrayBuffer(0))) : new Uint8Array(0);
          try { r.body?.cancel?.(); } catch {}
          const head = Buffer.from(buf.slice(0, 16)).toString("latin1");
          const video = buf.length > 188 && (buf[0] === 0x47 || head.startsWith("#EXTM3U") || /ftyp|moof/.test(head));
          if (video) { h.auto = null; h.back = Date.now(); h.fs = 0; h.fm = []; h.ff = 0; syncTvs(); }
        } catch {}
      }
    }
  }
  setInterval(() => { probeAutoHidden().then(() => touchWrite()).catch(() => {}); }, 15 * 60000).unref?.();

  /** Panel la: «toujou montre chanèl sa a» (sistèm nan p ap janm kache l) oswa kite sistèm nan jere l ankò. */
  app.post("/api/galaxy/devices/:mac/auto-keep", authenticate, async (req, res) => {
    ensure();
    const device = findDevice(normMac(req.params.mac));
    if (!device) return res.status(404).json({ ok: false });
    const id = Math.floor(Number(req.body?.id) || 0), host = healthHost(device.mac);
    const h = id > 0 && host ? data().channelHealth?.[host]?.[id] : null;
    if (!h) return res.status(404).json({ ok: false, error: "Channel not found." });
    h.keep = !!req.body?.keep; if (h.keep) h.auto = null;
    await db.write(); syncTvs();
    res.json({ ok: true, health: healthView(h) });
  });

  app.post("/api/devices/:mac/health", (req, res) => {
    ensure();
    const device = findDevice(normMac(req.params.mac));
    if (!device) return res.status(404).json({ ok: false });
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) return res.status(403).json({ ok: false });
    const b = req.body || {};
    const id = Math.floor(Number(b.id) || 0), host = healthHost(device.mac);
    // Dyagnostik pou panel la: kilè TV sa a te voye dènye mezi a
    device.healthAt = new Date().toISOString(); device.healthCount = (device.healthCount || 0) + 1;
    device.healthLast = id <= 0 ? "id" : !host ? "host" : "ok";
    // Kalite entènèt TV sa a (tout chanèl ansanm): koupi pa 10 minit, tan pou kòmanse, vitès (app 1.0.120+)
    {
      const n = (device.net ??= {}), bw = Math.max(0, Number(b.bwKbps) || 0), w = Math.max(0, Number(b.watchSec) || 0), st = Math.max(0, Number(b.stalls) || 0);
      if (bw > 0) n.bw = Math.round(ema(n.bw, Math.min(bw, 200000)));
      if (b.kind === "watch" && !b.fail && w >= 60) { n.cuts = Math.round(ema(n.cuts, (st / w) * 600) * 100) / 100; n.n = (n.n || 0) + 1; n.watchMin = Math.round((n.watchMin || 0) + w / 60); }
      if (b.kind === "start" && Number(b.startMs) >= 0) n.start = Math.round(ema(n.start, Math.min(Number(b.startMs), 60000)));
      n.at = Date.now();
    }
    if (id <= 0 || !host) { touchWrite(); return res.json({ ok: true }); }
    const all = (data().channelHealth ??= {}), byHost = (all[host] ??= {});
    const h = (byHost[id] ??= { n: 0 });
    const fail = b.fail ? 1 : 0, startMs = Number(b.startMs), watch = Math.max(0, Number(b.watchSec) || 0), stalls = Math.max(0, Number(b.stalls) || 0);
    // App 1.0.88+: "start" (li kòmanse), "fail" (li pa mache), "watch" (koupi yo lè kliyan an kite chanèl la)
    if (b.kind !== "watch") {
      h.n = (h.n || 0) + 1;
      h.fail = ema(h.fail, fail);
      autoTrack(host, id, h, device, !!fail);
      if (!fail && startMs >= 0) h.start = Math.round(ema(h.start, Math.min(startMs, 60000)));
    }
    // Koupi pa 10 minit (sèlman si kliyan an gade omwen 1 minit, pou yon sèl koupi pa twò lou)
    if (!fail && watch >= 60) h.cuts = Math.round(ema(h.cuts, (stalls / watch) * 600) * 100) / 100;
    h.name = String(b.name || h.name || "").slice(0, 120);
    h.at = Date.now();
    // Pa kite lis la grandi san fen: retire chanèl pa gen mezi depi 30 jou
    if (Math.random() < 0.01) for (const [k, v] of Object.entries(byHost)) if (Date.now() - (v.at || 0) > 30 * 86400000) delete byHost[k];
    touchWrite();
    res.json({ ok: true });
  });

  /**
   * Notifikasyon pwoblèm chanèl: TV a voye detay teknik la isit la (kliyan an wè yon mesaj senp sèlman).
   * Menm TV + menm chanèl nan 30 minit = yon sèl notifikasyon (konte konbyen fwa).
   */
  app.post("/api/devices/:mac/alert", (req, res) => {
    ensure();
    const device = findDevice(normMac(req.params.mac));
    if (!device) return res.status(404).json({ ok: false });
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) return res.status(403).json({ ok: false });
    const b = req.body || {};
    const list = (data().channelAlerts ??= []);
    const id = Math.floor(Number(b.id) || 0), now = Date.now();
    const type = ["live", "movie", "episode", "catchup"].includes(b.type) ? b.type : "live";
    const prev = list.find((a) => a.mac === device.mac && a.channelId === id && (a.type || "live") === type && now - a.at < 30 * 60000);
    if (prev) { prev.count = (prev.count || 1) + 1; prev.at = now; prev.detail = String(b.detail || prev.detail).slice(0, 400); }
    else {
      list.push({ id: crypto.randomBytes(5).toString("hex"), at: now, mac: device.mac, channelId: id, type,
        channel: String(b.name || "").slice(0, 120), detail: String(b.detail || "").slice(0, 400), count: 1 });
      if (list.length > 300) list.splice(0, list.length - 300);
    }
    db.write().catch(() => {});
    res.json({ ok: true });
  });

  /** Panel la: notifikasyon pwoblèm chanèl yo (dènye 3 jou). */
  app.get("/api/galaxy/alerts", authenticate, (req, res) => {
    ensure();
    const since = Date.now() - 3 * 86400000;
    const nameOf = (mac) => { const d = findDevice(mac); return d ? (d.name || d.deviceName || "") : ""; };
    const items = (data().channelAlerts || []).filter((a) => a.at >= since).sort((a, b) => b.at - a.at).slice(0, 100)
      .map((a) => ({ ...a, device: nameOf(a.mac), time: new Date(a.at).toISOString() }));
    res.json({ items, seenAt: data().alertsSeenAt || 0 });
  });

  /** Panel la: make notifikasyon yo kòm li (oswa efase yo). */
  app.post("/api/galaxy/alerts/seen", authenticate, async (req, res) => {
    ensure();
    if (req.body?.clear) data().channelAlerts = [];
    data().alertsSeenAt = Date.now();
    await db.write();
    res.json({ ok: true });
  });

  /** Panel la: sante chanèl playlist TV sa a { streamId: { s, start, cuts, fail, n, at } }. */
  app.get("/api/galaxy/devices/:mac/health", authenticate, (req, res) => {
    ensure();
    const device = findDevice(normMac(req.params.mac));
    if (!device) return res.json({});
    const byHost = data().channelHealth?.[healthHost(device.mac)] || {};
    const out = {};
    for (const [id, h] of Object.entries(byHost)) out[id] = healthView(h);
    res.json(out);
  });

  /**
   * TV kliyan an konfigire (li gen yon playlist) → kliyan an "Active", sof si li sispann (Suspended)
   * oswa dat ekspirasyon li fin pase (lè sa a li "Expired"). Retounen true si estati a chanje.
   */
  function activateCustomer(device) {
    const c = customerOf(device);
    if (!c || !device?.mac) return false;
    const cur = String(c.status || "");
    if (cur.toLowerCase() === "suspended") return false;
    const exp = c.expiry ? toEpochSec(c.expiry, tz(), true) : 0;
    let next = cur;
    if (exp > 0 && exp < Date.now() / 1000) next = "Expired";
    else if (playlistsOf(device.mac).length) next = "Active";
    if (next === cur) return false;
    c.status = next;
    auditLog("customer-status", `Customer ${c.name || c.id}: ${cur || "—"} → ${next} (TV ${device.mac})`, "system");
    return true;
  }

  /**
   * Mesaj "plan an prèske fini" pou yon TV: null si li etenn, si pa gen dat, si dat la twò lwen oswa si li deja pase.
   * Tèks la ka gen {days}, {date}, {contact}, {name} (oswa {jou}, {dat}, {kontak}, {non}).
   */
  function expiryNotice(s, customer, device, now, zone) {
    if (s.expiryWarnOn === false) return null;
    const days = Math.min(60, Math.max(1, Number(s.expiryWarnDays) || 3));
    let exp = customer?.expiry ? toEpochSec(customer.expiry, zone, true) : 0;
    if (!(exp > 0) && Number(device.providerExp) > 0) exp = Number(device.providerExp);
    if (!(exp > now) || exp - now > days * 86400) return null;
    const left = Math.max(1, Math.round((exp - now) / 86400));
    const date = new Intl.DateTimeFormat("en-US", { timeZone: zone, month: "2-digit", day: "2-digit", year: "numeric" }).format(new Date(exp * 1000));
    const contact = String(s.expiryWarnContact || "").trim();
    // Angle pa defo (menm lang ak panel la); ti mo kreyòl yo ({jou}, {dat}, {kontak}, {non}) toujou mache tou
    const saved = String(s.expiryWarnText || "").trim();
    const tpl = (saved === "⏰ Abònman ou ap fini nan {jou} jou ({dat}). Kontakte founisè ou pou renouvle l. {kontak}" ? "" : saved) || "⏰ Your subscription ends in {days} days ({date}). Contact your provider to renew. {contact}";
    const text = tpl.replace(/\{(days|jou)\}/gi, String(left)).replace(/\{(date|dat)\}/gi, date).replace(/\{(contact|kontak)\}/gi, contact)
      .replace(/\{(name|non)\}/gi, customer?.name || "").replace(/\s{2,}/g, " ").trim().slice(0, 300);
    return { text, daysLeft: left, repeatMin: Math.min(1440, Math.max(15, Number(s.expiryWarnEveryMin) || 120)), showSec: 12 };
  }

  /** App la voye dat ekspirasyon kont lan kay founisè a (exp = segonn Unix, 0 = san limit). */
  app.post("/api/devices/:mac/expiry", async (req, res) => {
    ensure();
    const device = findDevice(normMac(req.params.mac));
    if (!device) return res.status(404).json({ ok: false });
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) return res.status(403).json({ ok: false, error: "Device Key pa bon" });
    const b = req.body || {};
    const exp = Math.max(0, Math.floor(Number(b.exp) || 0));
    const st = String(b.status || "").slice(0, 30);
    const changed = device.providerExp !== exp || (device.providerStatus || "") !== st || (b.created != null && device.providerCreated !== Math.floor(Number(b.created) || 0)) || (b.trial != null && !!device.providerTrial !== !!b.trial);
    device.providerExp = exp;
    device.providerStatus = st;
    // App 1.0.90+: dat kreyasyon, esè, koneksyon → plan otomatik nan Customers
    if (b.created != null) device.providerCreated = Math.max(0, Math.floor(Number(b.created) || 0));
    if (b.trial != null) device.providerTrial = !!b.trial;
    if (b.maxConnections != null) device.providerMaxConn = Math.max(0, Math.floor(Number(b.maxConnections) || 0));
    device.providerExpAt = new Date().toISOString();
    const cust = applyProviderExp(device);
    if (changed || cust) await db.write();
    if (cust) syncTvs();
    res.json({ ok: true });
  });

  function xtreamClient({ server, username, password }) {
    const base = normServer(server);
    if (!base) return { error: "Mete adrès sèvè a (DNS) pou n ka teste playlist la." };
    if (!String(username || "").trim() || !String(password || "").trim()) return { error: "Username ak password obligatwa." };
    let host;
    try { host = new URL(base).hostname; } catch { return { error: "Adrès sèvè a pa valid." }; }
    if (process.env.XTREAM_ALLOW_LOCAL !== "1" && /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|::1)/i.test(host)) return { error: "Adrès sa a pa otorize." };
    const q = `username=${encodeURIComponent(String(username).trim())}&password=${encodeURIComponent(String(password).trim())}`;
    const get = async (action, ms = 12000) => {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
      try {
        const r = await fetch(`${base}/player_api.php?${q}${action ? "&action=" + action : ""}`, {
          signal: ctl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 9; AFTKA) GalaxyTVStick/1.0", Accept: "application/json,*/*" },
        });
        if (!r.ok) throw Object.assign(new Error(`Sèvè a reponn HTTP ${r.status}.`), { http: r.status });
        const text = await r.text();
        try { return JSON.parse(text); } catch { throw new Error("Sèvè a pa bay yon repons Xtream (verifye adrès la ak pò a)."); }
      } catch (e) {
        if (e.name === "AbortError") throw new Error("Sèvè a pran twòp tan pou l reponn.");
        const c = e.cause?.code || e.code;
        if (c === "ENOTFOUND" || c === "EAI_AGAIN") throw new Error("Adrès sèvè a pa egziste (DNS).");
        if (c === "ECONNREFUSED" || c === "ECONNRESET" || c === "EHOSTUNREACH" || c === "UND_ERR_CONNECT_TIMEOUT") throw new Error("Sèvè a pa reponn sou pò sa a.");
        throw e;
      } finally { clearTimeout(tm); }
    };
    return { get, host, base };
  }

  const plType = (pl) => (pl?.type === "m3u" || pl?.type === "stalker" ? pl.type : "xtream");

  /** Tès yon lis M3U (lyen): li kòmansman lis la epi li konte chanèl ak gwoup yo. */
  async function m3uTest(pl) {
    const url = String(pl.server || "").trim();
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: "Mete lyen M3U a (li kòmanse ak http:// oswa https://)." };
    let host; try { host = new URL(url).hostname; } catch { return { ok: false, error: "Lyen M3U a pa valid." }; }
    if (isPrivateHost(host)) return { ok: false, error: "Adrès sa a pa otorize." };
    const t0 = Date.now(); const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 9; AFTKA) GalaxyTVStick/1.0" } });
      if (!r.ok) return { ok: false, error: `Sèvè a reponn HTTP ${r.status}.`, ms: Date.now() - t0 };
      const reader = r.body.getReader(); const dec = new TextDecoder(); let text = "", n = 0;
      while (text.length < 3_000_000) { const { done, value } = await reader.read(); if (done) break; text += dec.decode(value, { stream: true }); n++; }
      try { await reader.cancel(); } catch {}
      if (!/#EXTM3U/i.test(text.slice(0, 2000))) return { ok: false, error: "Lyen sa a pa bay yon lis M3U.", ms: Date.now() - t0 };
      const groups = new Map(); let count = 0;
      for (const m of text.matchAll(/#EXTINF[^\n]*/g)) { count++; const g = /group-title="([^"]*)"/i.exec(m[0])?.[1] || ""; if (g) groups.set(g, 1); }
      const partial = text.length >= 3_000_000;
      return { ok: true, ms: Date.now() - t0, status: "M3U", expDate: null, maxConnections: 0, activeConnections: 0,
        liveChannels: partial ? `${count}+` : count, liveCategories: partial ? `${groups.size}+` : groups.size,
        categories: [...groups.keys()].slice(0, 12), server: { url: host, port: "", timezone: "" } };
    } catch (e) {
      return { ok: false, error: e.name === "AbortError" ? "Sèvè a pran twòp tan pou l reponn." : (e.message || "Tès la echwe."), ms: Date.now() - t0 };
    } finally { clearTimeout(tm); }
  }

  /** Tès nenpòt kalite playlist (Xtream, M3U, Stalker). */
  async function playlistTest(pl) {
    const t = plType(pl);
    if (t === "m3u") return m3uTest(pl);
    if (t === "stalker") return { ok: true, status: "Stalker", ms: 0, expDate: null, maxConnections: 0, activeConnections: 0, liveChannels: null, liveCategories: null, categories: [], server: { url: String(pl.server || ""), port: "", timezone: "" } };
    return xtreamTest(pl);
  }

  async function xtreamTest(pl) {
    const cl = xtreamClient(pl);
    if (cl.error) return { ok: false, error: cl.error };
    const { get, host, base } = cl;
    const t0 = Date.now();
    try {
      const info = await get("");
      const ms = Date.now() - t0;
      const u = info?.user_info || {};
      if (!info?.user_info || Number(u.auth) === 0) return { ok: false, error: "Username oswa password la pa bon (sèvè a refize kont lan).", ms };
      const [cats, live] = await Promise.all([get("get_live_categories", 20000).catch(() => null), get("get_live_streams", 25000).catch(() => null)]);
      const exp = Number(u.exp_date) > 0 ? new Date(Number(u.exp_date) * 1000).toISOString() : null;
      return {
        ok: true, ms, base,
        status: String(u.status || "Unknown"),
        expDate: exp,
        isTrial: String(u.is_trial) === "1",
        maxConnections: Number(u.max_connections) || 0,
        activeConnections: Number(u.active_cons) || 0,
        createdAt: Number(u.created_at) > 0 ? new Date(Number(u.created_at) * 1000).toISOString() : null,
        liveCategories: Array.isArray(cats) ? cats.length : null,
        liveChannels: Array.isArray(live) ? live.length : null,
        categories: Array.isArray(cats) ? cats.slice(0, 12).map((c) => String(c.category_name || "")).filter(Boolean) : [],
        server: { url: info.server_info?.url || host, port: info.server_info?.port || "", timezone: info.server_info?.timezone || "", https: String(info.server_info?.server_protocol || "").toLowerCase() === "https" },
      };
    } catch (e) {
      return { ok: false, error: e.message || "Tès la echwe.", ms: Date.now() - t0 };
    }
  }

  /** Bouton "Teste" nan fòm Ajoute Playlist la (anvan w sove l). */
  app.post("/api/galaxy/xtream/test", authenticate, async (req, res) => {
    res.json(await playlistTest(req.body || {}));
  });

  /** Teste yon playlist ki deja sou yon aparèy (ak password ki sove a). */
  app.post("/api/galaxy/devices/:mac/playlists/:id/test", authenticate, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    const pl = playlistsOf(device.mac).find((p) => p.id === req.params.id);
    if (!pl) return res.status(404).json({ ok: false, error: "Playlist pa jwenn" });
    const out = await playlistTest(pl);
    if (out.ok) {
      // Limit koneksyon kont lan selon founisè a (paj Aparèy la montre l)
      if (Number(out.maxConnections) > 0) { device.providerMaxConn = Number(out.maxConnections); await db.write(); }
      await syncCustomerFromProvider(device, { force: true }); if (activateCustomer(device)) await db.write(); syncTvs();
    }
    auditLog("playlist-test", `Playlist "${pl.name}" on ${device.mac}: ${out.ok ? out.status : out.error}`, admin(req));
    res.json(out);
  });

  // ---- Playlist ----

  app.get("/api/galaxy/devices/:mac/playlists", authenticate, (req, res) => {
    const device = loadDevice(req, res);
    if (device) res.json(adminDevice(device).playlists);
  });

  /** Bouton "Submit" fòm Ajoute Playlist la. */
  app.post("/api/galaxy/devices/:mac/playlists", authenticate, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    const { name, server = "", username, password, deviceKey, epgUrl = "" } = req.body || {};
    const type = plType(req.body || {});
    if (!String(name || "").trim()) return res.status(400).json({ ok: false, error: "Non playlist la obligatwa" });
    if (type === "xtream" && (!String(username || "").trim() || !String(password || "").trim())) {
      return res.status(400).json({ ok: false, error: "Non playlist, username ak password obligatwa" });
    }
    if (type !== "xtream" && !/^https?:\/\//i.test(String(server).trim())) {
      return res.status(400).json({ ok: false, error: type === "m3u" ? "Mete lyen M3U a (http:// oswa https://)." : "Mete adrès pòtal la (http://…)." });
    }
    if (server && !/^https?:\/\/|^[\w.-]+(:\d+)?(\/.*)?$/i.test(String(server).trim())) {
      return res.status(400).json({ ok: false, error: "Adrès sèvè a pa valid" });
    }
    if (epgUrl && !/^https?:\/\//i.test(String(epgUrl).trim())) return res.status(400).json({ ok: false, error: "Lyen EPG a dwe kòmanse ak http:// oswa https://" });
    if (deviceKey && device.deviceKey && String(deviceKey).trim() !== device.deviceKey) {
      return res.status(403).json({ ok: false, error: "Device Key la pa matche ak aparèy sa a" });
    }
    const playlist = {
      id: crypto.randomUUID(),
      name: String(name).trim(),
      type,
      // M3U: lyen an rete jan l ye (pa retire get.php…); Xtream/Stalker: adrès sèvè a netwaye
      server: type === "m3u" ? String(server).trim() : type === "stalker" ? String(server).trim().replace(/\/+$/, "") : server ? normServer(server) : "",
      username: String(username || "").trim(),
      password: String(password || "").trim(),
      epgUrl: String(epgUrl || "").trim(),
      createdAt: new Date().toISOString(),
    };
    playlistsOf(device.mac).push(playlist);
    if (!device.activated) device.activated = playlist.createdAt.slice(0, 10);
    data().deletedDevices = data().deletedDevices.filter((m) => m !== device.mac);
    await db.write();
    auditLog("playlist-add", `Playlist "${playlist.name}" added to ${device.mac}`, admin(req));
    await syncCustomerFromProvider(device, { force: true }); if (activateCustomer(device)) await db.write();
    syncTvs();
    const { password: _pw, ...safe } = playlist;
    res.status(201).json({ ok: true, playlist: safe, device: adminDevice(device) });
  });

  app.put("/api/galaxy/devices/:mac/playlists/:id", authenticate, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    const pl = playlistsOf(device.mac).find((p) => p.id === req.params.id);
    if (!pl) return res.status(404).json({ ok: false, error: "Playlist pa jwenn" });
    for (const k of ["name", "server", "username", "password"]) {
      if (req.body?.[k] !== undefined && String(req.body[k]).trim() !== "") pl[k] = String(req.body[k]).trim();
    }
    if (req.body?.type !== undefined) pl.type = plType(req.body);
    if (req.body?.epgUrl !== undefined) pl.epgUrl = String(req.body.epgUrl || "").trim();
    if (req.body?.server === "") pl.server = "";
    if (pl.server && plType(pl) === "xtream") pl.server = normServer(pl.server);
    await db.write();
    await syncCustomerFromProvider(device, { force: true }); if (activateCustomer(device)) await db.write();
    syncTvs();
    auditLog("playlist-update", `Playlist "${pl.name}" updated on ${device.mac}`, admin(req));
    res.json(adminDevice(device));
  });

  app.delete("/api/galaxy/devices/:mac/playlists/:id", authenticate, async (req, res) => {
    const device = loadDevice(req, res);
    if (!device) return;
    const list = playlistsOf(device.mac);
    const pl = list.find((p) => p.id === req.params.id);
    data().devicePlaylists[device.mac] = list.filter((p) => p.id !== req.params.id);
    await db.write();
    syncTvs();
    auditLog("playlist-delete", `Playlist "${pl?.name || req.params.id}" removed from ${device.mac}`, admin(req));
    res.json(adminDevice(device));
  });

  // =========================================================================
  // Espas: kisa ki pran plas nan baz done a + netwayaj otomatik TV ki ekspire
  // =========================================================================

  /** Konbyen jou apre ekspirasyon kliyan an yon TV efase otomatikman (0 = janm). */
  const purgeDays = () => { const v = Number(settings().autoPurgeDays ?? 15); return Number.isFinite(v) && v >= 0 ? Math.min(3650, Math.floor(v)) : 15; };

  /** TV ki gen yon kliyan ki ekspire: [{ device, customer, expiredSec (depi konbyen segonn) }]. */
  /** Dat règ netwayaj la kòmanse (segonn): pa gen TV ki efase mwens pase N jou apre dat sa a, menm si l te ekspire lontan anvan. */
  const purgeSince = () => {
    const s = data().settings ||= {};
    if (!s.autoPurgeSince) s.autoPurgeSince = new Date().toISOString();
    return Math.floor(new Date(s.autoPurgeSince).getTime() / 1000) || 0;
  };

  const expiredDevices = () => {
    const zone = tz(), now = Math.floor(Date.now() / 1000), since = purgeSince(), out = [];
    for (const device of data().devices || []) {
      if (!device.mac || !device.customer) continue;
      const customer = (data().customers || []).find((c) => same(c.name, device.customer) || c.id === device.customer);
      if (!customer || !customer.expiry) continue; // san dat ekspirasyon: nou pa janm efase l otomatikman
      const exp = toEpochSec(customer.expiry, zone, true);
      // graceSec: tan ki konte pou netwayaj la (depi ekspirasyon an, oswa depi règ la kòmanse si sa pi resan)
      if (exp > 0 && exp < now) out.push({ device, customer, expiredSec: now - exp, graceSec: now - Math.max(exp, since) });
    }
    return out;
  };

  async function purgeExpired() {
    ensure();
    const days = purgeDays();
    if (!days) return 0;
    const gone = expiredDevices().filter((x) => x.graceSec > days * 86400);
    if (!gone.length) return 0;
    for (const { device, customer } of gone) {
      const mac = device.mac;
      data().devices = data().devices.filter((d) => d !== device);
      delete data().devicePlaylists[mac];
      delete data().deviceChannels[mac];
      if (!data().deletedDevices.includes(mac)) data().deletedDevices.push(mac);
      auditLog("device-auto-delete", `Device ${mac} (${customer.name || ""}) deleted automatically: expired more than ${days} days ago`, "system");
    }
    pruneChannelLists();
    await db.write();
    syncTvs();
    return gone.length;
  }
  // Yon fwa 2 minit apre sèvè a limen, epi chak 6 è
  setTimeout(() => purgeExpired().catch(() => {}), 2 * 60 * 1000).unref?.();
  setInterval(() => purgeExpired().catch(() => {}), 6 * 60 * 60 * 1000).unref?.();

  app.get("/api/galaxy/storage", authenticate, (req, res) => {
    ensure();
    const size = (v) => Buffer.byteLength(JSON.stringify(v ?? null));
    const count = (v) => (Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0);
    const d = db.data;
    const parts = Object.keys(d).map((key) => ({ key, bytes: size(d[key]), count: count(d[key]) })).sort((a, b) => b.bytes - a.bytes);
    const nameOf = (mac) => { const x = (d.devices || []).find((y) => y.mac === mac); return x ? (x.name || x.customer || mac) : mac; };
    const lists = Object.entries(d.channelLists || {}).map(([hash, list]) => ({
      channels: Array.isArray(list) ? list.length : 0, bytes: size(list),
      devices: Object.entries(d.deviceChannels || {}).filter(([, h]) => h === hash).map(([mac]) => nameOf(mac)),
    })).sort((a, b) => b.bytes - a.bytes);
    const days = purgeDays();
    res.json({
      total: parts.reduce((n, p) => n + p.bytes, 0), parts, lists, purgeDays: days,
      expired: expiredDevices().map((x) => ({
        mac: x.device.mac, name: x.device.name || "", customer: x.customer.name || "", expiry: x.customer.expiry,
        daysExpired: Math.floor(x.expiredSec / 86400), daysLeft: days ? Math.max(0, Math.ceil(days - x.graceSec / 86400)) : null,
      })).sort((a, b) => b.daysExpired - a.daysExpired),
    });
  });

  // =========================================================================
  // Mizajou app la: admin nan voye dènye APK a bay TV yo depi paj Sistèm
  // =========================================================================
  const APK_LINK = process.env.APK_URL || "https://github.com/bentechtvstick-glitch/bentech-backend/releases/download/apk-latest/GalaxyTvStick.apk";
  const RELEASE_API = process.env.APK_RELEASE_API || "https://api.github.com/repos/bentechtvstick-glitch/bentech-backend/releases/tags/apk-latest";
  let latestApk = { build: 0, at: 0, publishedAt: "" };

  /** Nimewo dènye APK ki pibliye a (tit release la: "... (build 43)"). Kenbe 5 minit. */
  const VERSION_LINK = process.env.APK_VERSION_URL || APK_LINK.replace(/[^/]+$/, "version.json");
  async function latestBuild(force = false) {
    if (!force && latestApk.build && Date.now() - latestApk.at < 5 * 60 * 1000) return latestApk;
    // 1) Ti fichye version.json ki pibliye ak APK a (pa gen limit kantite demann)
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(`${VERSION_LINK}?t=${Date.now()}`, { signal: ctl.signal, redirect: "follow", headers: { "User-Agent": "GalaxyTVStick-panel" } });
      clearTimeout(tm);
      if (r.ok) { const j = JSON.parse(await r.text()); const b = Number(j.build); if (b > 0) { latestApk = { build: b, at: Date.now(), publishedAt: latestApk.publishedAt || "" }; return latestApk; } }
    } catch { /* eseye API GitHub la */ }
    // 2) API GitHub la (limite: 60 demann pa èdtan)
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(RELEASE_API, { signal: ctl.signal, headers: { "User-Agent": "GalaxyTVStick-panel", Accept: "application/vnd.github+json" } });
      clearTimeout(tm);
      if (r.ok) {
        const j = await r.json();
        const m = /build\s+(\d+)/i.exec(String(j.name || "")) || /1\.0\.(\d+)/.exec(String(j.body || ""));
        if (m) latestApk = { build: Number(m[1]), at: Date.now(), publishedAt: j.published_at || j.created_at || "" };
      }
    } catch { /* kenbe dènye valè nou konnen an */ }
    return latestApk;
  }

  /** Sa app la resevwa nan /config: null toutotan admin nan pa voye okenn mizajou. */
  /**
   * Mizajou ki voye pou yon mak. Galaxy ak Ben Tech pataje menm mizajou a (jan l te ye toujou);
   * Magic TV Stick gen pa l APA (settings.updatePushMagic), voye sèlman lè admin nan chwazi Magic.
   */
  const pushOf = (s, app) => app === "magic"
    ? { build: Number(s.updatePushMagic?.build) || 0, at: s.updatePushMagic?.at || "", force: !!s.updatePushMagic?.force, notes: String(s.updatePushMagic?.notes || "") }
    : { build: Number(s.updatePushBuild) || 0, at: s.updatePushAt || "", force: !!s.updateForce, notes: String(s.updateNotes || "") };
  function appUpdate(brand) {
    const p = pushOf(settings(), brand === "magic" ? "magic" : "main");
    if (!p.build) return null;
    return { build: p.build, version: `1.0.${p.build}`, url: APK_LINK, force: p.force, pushAt: String(p.at), notes: p.notes };
  }

  app.get("/api/galaxy/app-update", authenticate, async (req, res) => {
    const l = await latestBuild(req.query.fresh === "1");
    const s = settings();
    const appSel = req.query.app === "magic" ? "magic" : "main", push = pushOf(s, appSel);
    // Chak TV ki te konekte nan 7 dènye jou yo (pou app ki chwazi a): ki vèsyon li genyen ak kote mizajou a ye
    const target = push.build || l.build || 0, nowMs = Date.now();
    const tvs = (data().devices || []).filter((d) => d.lastSeenAt && nowMs - Date.parse(d.lastSeenAt) < 7 * 86400000)
      .filter((d) => (d.brand === "magic") === (appSel === "magic")).map((d) => {
      const b = Number(String(d.appVersion || "").split(".")[2]) || 0;
      const cust = d.customer ? { name: d.customer } : null;
      return { mac: d.mac, name: d.name || cust?.name || d.type || d.model || "", build: b, version: d.appVersion || "", brand: d.brand || "galaxy",
        sdk: Number(d.androidSdk) || 0, android: d.androidVersion || "", state: d.updateState || "", stateAt: d.updateStateAt || "",
        online: nowMs - Date.parse(d.lastSeenAt) < 3 * 60000, lastSeenAt: d.lastSeenAt, upToDate: !!target && b >= target };
    }).sort((a, b) => a.upToDate - b.upToDate || b.online - a.online);
    res.json({ latestBuild: l.build, latestVersion: l.build ? `1.0.${l.build}` : "", publishedAt: l.publishedAt,
      app: appSel, pushedBuild: push.build, pushedAt: push.at, force: push.force, target, tvs });
  });

  // Voye dènye vèsyon an bay tout TV yo (oswa { cancel: true } pou sispann pwopoze l)
  app.post("/api/galaxy/app-update", authenticate, async (req, res) => {
    ensure();
    const s = (data().settings ||= {});
    const magic = req.body?.app === "magic";
    let build = 0;
    if (!req.body?.cancel) {
      const l = await latestBuild(true);
      if (!l.build) return res.status(502).json({ error: "Pa ka jwenn dènye vèsyon app la kounye a. Eseye ankò nan yon ti moman." });
      build = l.build;
    }
    const at = build ? new Date().toISOString() : "", force = !!build && !!req.body?.force, notes = build ? String(req.body?.notes || "").slice(0, 600) : "";
    if (magic) s.updatePushMagic = { build, at, force, notes };
    else { s.updatePushBuild = build; s.updatePushAt = at; s.updateForce = force; s.updateNotes = notes; }
    await db.write();
    syncTvs();
    const who = magic ? "every Magic TV Stick" : "every Galaxy / Ben Tech TV";
    auditLog("app-update", req.body?.cancel ? `App update push cancelled (${who})` : `App update 1.0.${build} sent to ${who}${force ? " (forced)" : ""}`, admin(req));
    res.json({ ok: true, app: magic ? "magic" : "main", pushedBuild: build, pushedAt: at, force });
  });

  /** Pakè yon TV: konbyen non gwoup/chanèl pakè a jwenn nan lis TV sa a (si 0: pakè a pa ka chanje anyen). */
  function pkgCheck(device) {
    const p = device.channelProfile ? (data().channelProfiles || []).find((x) => x.name === device.channelProfile) : null;
    if (!p) return device.channelProfile ? { profile: device.channelProfile, missing: true } : null;
    if (p.pkg !== true) return { profile: p.name, pkg: false };
    const chs = channelsOf(device.mac); if (!chs.length) return { profile: p.name, pkg: true, noList: true };
    const groups = new Set(chs.map((c) => nkey(c.categoryName))), names = new Set(chs.map((c) => nkey(c.name)));
    const want = p.mode === "only" ? (p.shownGroups || []) : (p.hiddenGroups || []);
    const gMatch = want.filter((g) => groups.has(nkey(g))).length, cMatch = (p.hiddenChannels || []).filter((c) => names.has(nkey(c))).length;
    const eff = effectiveChannels(device), hidC = new Set(eff.hiddenCategories.map(String)), hid = new Set(eff.hiddenChannels.map(Number));
    const visible = chs.filter((c) => !hid.has(Number(c.id)) && !hidC.has(String(c.categoryId))).length;
    return { profile: p.name, pkg: true, mode: p.mode === "only" ? "only" : "hide", groupsInPkg: want.length, groupsMatched: gMatch, channelsInPkg: (p.hiddenChannels || []).length, channelsMatched: cMatch, total: chs.length, visible };
  }
  app.get("/api/galaxy/devices/:mac/pkgcheck", authenticate, (req, res) => {
    const d = findDevice(normMac(req.params.mac)); if (!d) return res.status(404).json({ error: "Not found" });
    res.json(pkgCheck(d) || {});
  });

  // Gid TV a: chèche ki chanèl k ap bay yon pwogram (match, nouvèl, fim…)
  mountGuide(app, db, {
    authenticate, xtreamClient, plType, providerOf, tz,
    playlistsAll: () => Object.values(data().devicePlaylists || {}).flat().filter(Boolean),
    dataDir: process.env.DB_FILE ? path.dirname(process.env.DB_FILE) : ".",
  });

  // Siveyans panel la (pwoblèm + koreksyon pwopoze; admin nan deside)
  mountWatch(app, db, {
    authenticate, latestBuild, customerOf, toEpochSec, tz, playlistsOf, pkgCheck, adultVisible,
    isOnline: (dv) => onlineNow(dv),
    isExpired: (dv) => { const c = customerOf(dv); if (!c) return false; const cs = String(c.status || "").toLowerCase();
      return cs === "suspended" || cs === "expired" || (!!c.expiry && toEpochSec(c.expiry, tz(), true) < Math.floor(Date.now() / 1000)); },
  });

  // =========================================================================
  // Kopi done yo: telechaje tout baz done a, epi remete l (si sèvè a oswa disk la pèdi)
  // =========================================================================
  app.get("/api/galaxy/backup", authenticate, (req, res) => {
    ensure();
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="galaxy-panel-backup-${stamp}.json"`);
    res.send(JSON.stringify({ galaxyBackup: 1, savedAt: new Date().toISOString(), data: db.data }));
    auditLog("backup", "Panel data backup downloaded", admin(req));
  });

  app.post("/api/galaxy/restore", authenticate, async (req, res) => {
    const b = req.body || {};
    const d = b.galaxyBackup && b.data && typeof b.data === "object" ? b.data : null;
    if (!d || Array.isArray(d) || !Array.isArray(d.devices)) return res.status(400).json({ error: "Fichye sa a pa yon kopi done panel la." });
    // Kenbe kont admin aktyèl yo si kopi a pa gen youn (pou pa fèmen pòt la sou tèt nou)
    if (!Array.isArray(d.users) || !d.users.length) d.users = db.data.users || [];
    db.data = d;
    ensure();
    pkgCache.clear();
    await db.write();
    syncTvs();
    auditLog("restore", `Panel data restored from a backup saved at ${String(b.savedAt || "?").slice(0, 19)}`, admin(req));
    res.json({ ok: true, devices: d.devices.length, customers: (d.customers || []).length });
  });
}
