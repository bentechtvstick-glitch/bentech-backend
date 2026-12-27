// ---------------------------------------------------------------------------
// Galaxy TV Stick — "An dirèk": sa chak TV ap gade kounye a + kòmand a distans.
//
// - App la voye estati li (chanèl, pwogram, kalite) chak fwa li chanje chanèl.
// - App la kenbe yon demann "long-poll" ouvè pou l resevwa kòmand panel la
//   an mwens pase yon segonn (chanje chanèl, mesaj, rechaje, redemare, dekonekte).
// - Tout sa rete an memwa: yo pa chaje db.json, epi yo pa gen enpòtans si sèvè a redemare.
// ---------------------------------------------------------------------------
import { visibleDevices } from "./visible.js";
import { hashPassword, checkPassword } from "./access.js";
import express from "express";
import { deviceIndex, gzipStatic } from "./perf.js";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { normMac, plHost, healthView, liveState } from "./galaxy.js";
import { mountAi } from "./ai.js";

const ONLINE_MS = 75_000;           // TV a "online" si li pale ak sèvè a nan dènye 75 segonn yo
const COMMAND_TTL_MS = 2 * 60_000;  // yon kòmand TV a pa resevwa nan 2 minit anile
const MAX_WAIT_S = 25;
const HISTORY = 25;

export const COMMAND_TYPES = {
  message: "Voye yon mesaj sou ekran an",
  play: "Chanje chanèl",
  reload: "Rechaje lis chanèl yo",
  channels: "Voye lis chanèl la bay panel la (an silans)",
  vodcats: "Voye lis kategori fim ak seri yo bay panel la (an silans)",
  restart: "Redemare app la",
  logout: "Dekonekte playlist la sou TV a",
  refresh: "Aplike chanjman panel la kounye a",
};

import { tvEvents } from "./tvevents.js";

export function mountGalaxyLive(app, db, { authenticate, auditLog }) {
  const live = new Map();     // MAC → dènye estati
  globalThis.galaxyLive = live; // pou siveyans lan (watch.js): TV ki bloke sou ekran aktivasyon an
  // Sa chak TV ap gade a siviv yon redemaraj sèvè a (chak mizajou panel): kopi sou disk chak 30 s, li remete l lè sèvè a limen.
  // Avan, apre chak redemaraj, tout TV yo te parèt «p ap gade okenn chanèl» jiskaske kliyan an chanje chanèl.
  const liveFile = path.join(process.env.DB_FILE ? path.dirname(process.env.DB_FILE) : ".", "live-status.json");
  try {
    const saved = JSON.parse(fs.readFileSync(liveFile, "utf8"));
    for (const [mac, st] of Object.entries(saved || {})) if (st && Date.now() - (st.updatedAt || 0) < 15 * 60_000) live.set(mac, st);
  } catch {}
  const saveLive = () => { try { fs.writeFileSync(liveFile, JSON.stringify(Object.fromEntries(live))); } catch {} };
  setInterval(saveLive, 30_000).unref();
  for (const sig of ["SIGTERM", "SIGINT"]) process.prependOnceListener(sig, saveLive);
  const history = new Map();  // MAC → [ {id,num,name,at} ]
  const queues = new Map();   // MAC → [ kòmand ]
  const waiters = new Map();  // MAC → Set(fonksyon pou reponn long-poll la)

  const findDevice = deviceIndex(() => db.data.devices);

  /** Verifye MAC + Device Key app la voye. Retounen aparèy la oswa null (e li deja reponn). */
  const deviceFromApp = (req, res) => {
    const mac = normMac(req.params.mac);
    const device = findDevice(mac);
    if (!device) { res.status(404).json({ ok: false, error: "Aparèy pa jwenn" }); return null; }
    if (device.deviceKey && req.get("X-Device-Key") !== device.deviceKey) {
      res.status(403).json({ ok: false, error: "Device Key pa bon" }); return null;
    }
    device.lastSeenAt = new Date().toISOString();
    return device;
  };

  // An tan reyèl: yon app ki louvri kenbe yon koneksyon dirèk ak panel la (long-poll) tout tan.
  // Si koneksyon sa a fèmen epi TV a pa tounen nan 35 s, li pa online ankò (avan: 75 s pou tout TV).
  // TV ki pa gen koneksyon dirèk sa a (ansyen vèsyon, Roku) kenbe 75 s, paske yo pale ak panel la mwens souvan.
  const lpSeen = new Map(); // MAC → dènye fwa TV a te louvri koneksyon dirèk la
  const LP_ONLINE_MS = 35_000;
  const lastContact = (mac) => {
    const d = findDevice(mac);
    return Math.max(live.get(mac)?.updatedAt || 0, d?.lastSeenAt ? Date.parse(d.lastSeenAt) : 0);
  };
  const isOnline = (mac) => {
    const set = waiters.get(mac);
    if (set?.size && [...set].some((f) => !f.alive || f.alive())) return true;
    const lp = Date.now() - (lpSeen.get(mac) || 0) < 10 * 60_000;
    return Date.now() - lastContact(mac) < (lp ? LP_ONLINE_MS : ONLINE_MS);
  };
  // Yon TV k ap jwe voye estati l chak minit: si l pa voye anyen depi 2 min 30, sa panel la konnen an ka pa vre ankò
  const STALE_MS = 150_000;
  const WATCH_SCREENS = ["player", "vod", "catchup", "movie", "series"];
  const isStale = (L) => !!L && WATCH_SCREENS.includes(L.screen) && Date.now() - (L.updatedAt || 0) > STALE_MS;
  /** Vrèman ap gade: online, sou yon chanèl, san erè, TV a pa etenn, epi nouvèl la fre. */
  liveState.online = isOnline;
  /** Voye yon kòmand bay yon TV depi lòt pati panel la (egz: «reload» lè founisè a ajoute chanèl). */
  liveState.send = (mac, type) => {
    const q = pendingFor(mac);
    if (!q.some((c) => c.type === type)) q.push({ id: Math.random().toString(36).slice(2, 10), type, createdAt: Date.now() });
    return flush(mac);
  };
  const isWatching = (mac) => {
    const L = live.get(mac);
    return !!L && isOnline(mac) && !!L.channel && WATCH_SCREENS.includes(L.screen) && !L.error && !isStale(L);
  };

  const askedChannels = new Map(), askedVod = new Map();
  const pendingFor = (mac) => {
    const q = (queues.get(mac) || []).filter((c) => Date.now() - c.createdAt < COMMAND_TTL_MS);
    queues.set(mac, q);
    return q;
  };

  /** Voye kòmand ki ap tann yo bay TV a si l gen yon long-poll ouvè. */
  // Kòmand TV a poko di l resevwa (app ki voye ?ack=): si yon koneksyon te mouri an wout, yo voye ankò nan pwochen demann lan.
  // Avan, yon kòmand ki tonbe sou yon ansyen koneksyon mouri (TV a chanje ekran, WiFi koupe) te pèdi nèt:
  // TV a te wè chanjman an sèlman lè l tcheke poukont li, yon minit oswa plis apre.
  const unacked = new Map(); // MAC → [kòmand]
  const sent = (mac, cmds) => {
    const u = (unacked.get(mac) || []).filter((c) => Date.now() - c.createdAt < COMMAND_TTL_MS);
    for (const c of cmds) if (!u.some((x) => x.id === c.id)) u.push(c);
    unacked.set(mac, u.slice(-50));
  };
  const flush = (mac) => {
    const set = waiters.get(mac);
    const q = pendingFor(mac);
    if (!set?.size || !q.length) return false;
    // Dènye koneksyon ki louvri a (se li k ap viv): yon ansyen ka mouri san sèvè a poko konnen
    const all = [...set].reverse();
    const target = all.find((f) => f.alive?.()) || all[0];
    const cmds = q.splice(0);
    target(cmds);
    sent(mac, cmds);
    tvEvents.delivered(findDevice(mac) || { mac }, cmds);
    return true;
  };

  // =========================================================================
  // 1) APP TV A
  // =========================================================================

  /** App la di sa l ap montre kounye a. */
  app.post("/api/devices/:mac/status", (req, res) => {
    const device = deviceFromApp(req, res);
    if (!device) return;
    const mac = device.mac;
    const b = req.body || {};
    const prev = live.get(mac);
    // TV a voye vèsyon app li chak fwa: panel la toujou montre vèsyon ki enstale kounye a (apre yon mizajou)
    const av = String(b.appVersion || "").trim().slice(0, 20);
    if (/^\d+\.\d+\.\d+/.test(av) && device.appVersion !== av) { device.appVersion = av; db.write().catch(() => {}); }
    const ch = b.channel && typeof b.channel === "object"
      ? {
          id: Number(b.channel.id) || 0,
          num: Number(b.channel.num) || 0,
          name: String(b.channel.name || "").slice(0, 200),
          category: String(b.channel.category || "").slice(0, 200),
        }
      : null;
    const changed = ch && ch.id !== prev?.channel?.id;
    const state = {
      screen: String(b.screen || "player"),
      channel: ch,
      program: b.program && typeof b.program === "object"
        ? { title: String(b.program.title || "").slice(0, 200), start: Number(b.program.start) || 0, end: Number(b.program.end) || 0 }
        : null,
      quality: String(b.quality || ""),
      resolution: String(b.resolution || ""),
      codec: String(b.codec || ""),
      buffering: !!b.buffering,
      adBreak: !!b.adBreak,
      error: b.error ? String(b.error).slice(0, 200) : "",
      playlistName: String(b.playlistName || ""),
      appVersion: String(b.appVersion || device.appVersion || ""),
      since: changed || !prev ? Date.now() : prev.since,
      updatedAt: Date.now(),
    };
    live.set(mac, state);
    // Panel la (paj Live TV) ap tann chanjman: reveye l touswit si sa TV a montre chanje
    const sig = (x) => x ? [x.screen, x.channel?.id, x.program?.title, x.buffering, x.error, x.adBreak, x.quality].join("|") : "";
    if (sig(prev) !== sig(state)) bumpLive();
    if (changed) {
      const h = history.get(mac) || [];
      h.unshift({ id: ch.id, num: ch.num, name: ch.name, at: Date.now() });
      history.set(mac, h.slice(0, HISTORY));
    }
    res.json({ ok: true });
  });

  /** Long-poll: TV a tann kòmand panel la (repons touswit si genyen, sinon apre ~25 s). */
  app.get("/api/devices/:mac/commands", (req, res) => {
    const device = deviceFromApp(req, res);
    if (!device) return;
    const mac = device.mac;
    lpSeen.set(mac, Date.now());
    const q = pendingFor(mac);
    // App ki konfime sa l resevwa (?ack=id1,id2 = dènye kòmand li te resevwa yo): sa ki pa konfime yo retounen nan file a
    if (req.query.ack !== undefined) {
      const got = new Set(String(req.query.ack || "").split(",").filter(Boolean));
      const back = (unacked.get(mac) || []).filter((c) => !got.has(c.id) && Date.now() - c.createdAt < COMMAND_TTL_MS && !q.some((x) => x.id === c.id));
      unacked.delete(mac);
      if (back.length) q.unshift(...back);
    }
    // Panel la pa gen lis chanèl TV sa a (egz: apre yon reenstalasyon): mande l an silans, maks yon fwa chak 10 minit
    const ref = db.data.deviceChannels?.[mac];
    const hasList = Array.isArray(ref) ? ref.length > 0 : !!(ref && db.data.channelLists?.[ref]?.length);
    if (!hasList && (db.data.devicePlaylists?.[mac] || []).length && Date.now() - (askedChannels.get(mac) || 0) > 10 * 60000 && !q.some((c) => c.type === "channels")) {
      askedChannels.set(mac, Date.now());
      q.push({ id: Math.random().toString(36).slice(2, 10), type: "channels", createdAt: Date.now() });
    }
    // Panel la pa gen lis kategori fim/seri TV a (app 1.0.134+): mande l an silans, maks yon fwa chak 10 minit
    const build = Number(/^1\.0\.(\d+)/.exec(String(device.appVersion || ""))?.[1] || 0);
    if (build >= 134 && !device.vodCatsAt && Date.now() - (askedVod.get(mac) || 0) > 10 * 60000 && !q.some((c) => c.type === "vodcats")) {
      askedVod.set(mac, Date.now());
      q.push({ id: Math.random().toString(36).slice(2, 10), type: "vodcats", createdAt: Date.now() });
    }
    if (q.length) { const cmds = q.splice(0); sent(mac, cmds); tvEvents.delivered(device, cmds); return res.json({ commands: cmds }); }

    const wait = Math.min(Math.max(parseInt(req.query.wait, 10) || 20, 0), MAX_WAIT_S);
    if (!wait) return res.json({ commands: [] });

    let done = false;
    const set = waiters.get(mac) || new Set();
    waiters.set(mac, set);
    const finish = (commands) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      set.delete(finish);
      if (!res.headersSent) res.json({ commands });
    };
    finish.alive = () => !done && !res.writableEnded && !res.destroyed && !res.socket?.destroyed;
    const timer = setTimeout(() => finish([]), wait * 1000);
    set.add(finish);
    // "close" sou res (pa sou req: nan Node resan, req fèmen touswit pou yon GET)
    res.on?.("close", () => { if (!done) { done = true; clearTimeout(timer); set.delete(finish); } });
  });

  // =========================================================================
  // 2) PANEL ADMIN NAN (JWT)
  // =========================================================================

  const liveView = (d) => {
    const mac = d.mac;
    return {
      mac,
      deviceName: d.deviceName || "",
      customer: d.customer || "",
      model: d.model || "",
      blocked: !!d.blocked,
      online: isOnline(mac),
      watching: isWatching(mac),
      stale: isStale(live.get(mac)),
      lastContact: lastContact(mac) || null,
      // Yon TV san playlist poko yon TV "an sèvis": panel la pa montre l Online/Offline
      configured: (db.data.devicePlaylists?.[mac] || []).length > 0,
      live: live.get(mac) || null,
      pendingCommands: pendingFor(mac).length,
      // Sante chanèl TV a ap gade a (📶)
      health: (() => {
        const id = live.get(mac)?.channel?.id, pl = (db.data.devicePlaylists?.[mac] || [])[0];
        return id && pl ? healthView(db.data.channelHealth?.[plHost(pl.server)]?.[id]) : null;
      })(),
    };
  };

  // Long-poll pou panel la: repons touswit lè yon TV chanje chanèl/ekran (pa tann 5 s)
  let liveVer = 1; const liveWaiters = new Set();
  function bumpLive() { liveVer++; for (const w of liveWaiters) w(); liveWaiters.clear(); }
  // Chak 3 s: si yon TV vin online/offline oswa nouvèl li vin twò ansyen, paj Live TV a mete l ajou touswit
  // (avan, yon TV ki etenn te rete «online» sou ekran panel la jiskaske paj la rechaje).
  let liveSig = "";
  setInterval(() => {
    const sig = (db.data.devices || []).filter((d) => d.mac).map((d) => (isOnline(d.mac) ? 1 : 0) + "" + (isStale(live.get(d.mac)) ? 1 : 0)).join("");
    if (sig !== liveSig) { const first = !liveSig; liveSig = sig; if (!first) bumpLive(); }
  }, 3000).unref?.();
  app.get("/api/galaxy/live/wait", authenticate, (req, res) => {
    const since = Number(req.query.v) || 0;
    if (since !== liveVer) return res.json({ v: liveVer });
    let done = false;
    const finish = () => { if (done) return; done = true; clearTimeout(tm); liveWaiters.delete(finish); res.json({ v: liveVer }); };
    const tm = setTimeout(finish, 25000);
    liveWaiters.add(finish);
    req.on("close", () => { if (!done) { done = true; clearTimeout(tm); liveWaiters.delete(finish); } });
  });

  /** Konfimasyon TV yo (panel la montre "✅ aplike sou TV …"). ?since=<id> */
  app.get("/api/galaxy/tv-events", authenticate, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(tvEvents.since(Number(req.query.since) || 0));
  });

  /** Tout TV Galaxy yo, sa ki online an premye, ak sa yo ap gade. */
  app.get("/api/galaxy/live", authenticate, (req, res) => {
    const list = visibleDevices(db.data).filter((d) => d.mac).map(liveView);
    list.sort((a, b) => ((b.online && b.configured) - (a.online && a.configured)) || ((b.live?.updatedAt || 0) - (a.live?.updatedAt || 0)));
    res.json({
      online: list.filter((x) => x.online && x.configured).length,
      watching: list.filter((x) => x.watching).length,
      devices: list,
    });
  });

  app.get("/api/galaxy/devices/:mac/live", authenticate, (req, res) => {
    const d = findDevice(normMac(req.params.mac));
    if (!d) return res.status(404).json({ ok: false, error: "Aparèy pa jwenn" });
    res.json({ ...liveView(d), history: history.get(d.mac) || [] });
  });

  /** Voye yon kòmand bay yon TV. */
  app.post("/api/galaxy/devices/:mac/commands", authenticate, (req, res) => {
    const d = findDevice(normMac(req.params.mac));
    if (!d) return res.status(404).json({ ok: false, error: "Aparèy pa jwenn" });
    const b = req.body || {};
    const type = String(b.type || "");
    if (!COMMAND_TYPES[type]) return res.status(400).json({ ok: false, error: "Kòmand sa a pa egziste" });
    const cmd = { id: Math.random().toString(36).slice(2, 10), type, createdAt: Date.now() };
    if (type === "message") {
      cmd.text = String(b.text || "").trim().slice(0, 500);
      const img = String(b.imageUrl || "").trim().slice(0, 500);
      if (img) { if (!/^https?:\/\//i.test(img)) return res.status(400).json({ ok: false, error: "Lyen imaj la dwe kòmanse ak http:// oswa https://" }); cmd.imageUrl = img; }
      if (!cmd.text && !cmd.imageUrl) return res.status(400).json({ ok: false, error: "Mesaj la vid" });
    }
    if (type === "play") {
      cmd.channelId = Number(b.channelId);
      if (!Number.isFinite(cmd.channelId) || cmd.channelId <= 0) return res.status(400).json({ ok: false, error: "Chwazi yon chanèl" });
    }
    const q = pendingFor(d.mac);
    q.push(cmd);
    const delivered = flush(d.mac);
    auditLog("device-command", `${type} → ${d.mac}`, req.user?.sub || "admin");
    res.status(201).json({ ok: true, command: cmd, delivered, online: isOnline(d.mac) });
  });

  // ---- Koupi piblisite (tankou chèn TV) ----
  const adIsOn = (a) => a && a.url && a.enabled !== false && ["active", "yes", "true", "on"].includes(String(a.status ?? "Active").toLowerCase());
  const breakSpots = (ids) => (db.data.mediaAds || []).map((a, i) => [a, Number.isFinite(Number(a.order)) && a.order !== "" && a.order != null ? Number(a.order) : 1e6 + i])
    .filter(([a]) => adIsOn(a) && a.placement === "break").sort((x, y) => x[1] - y[1]).map(([a]) => a)
    .filter((a) => !ids?.length || ids.includes(String(a.id)))
    .map((a) => ({ id: String(a.id), name: String(a.name || ""), url: a.url, durationSec: Number(a.durationSec) || 10,
      type: a.type === "video" || /\.(mp4|m3u8|webm|mkv)(\?|$)/i.test(a.url) ? "video" : "image" }));

  /**
   * "▶ Pase piblisite kounye a": voye yon koupi piblisite bay yon TV (mac) oswa bay tout TV ki konekte.
   * Body: { mac?: "AA:BB:…", adIds?: ["…"] }  (san adIds = tout spot aktif yo, nan lòd lis la)
   */
  app.post("/api/galaxy/adbreak", authenticate, (req, res) => {
    const b = req.body || {};
    const ads = breakSpots(Array.isArray(b.adIds) ? b.adIds.map(String) : null);
    if (!ads.length) return res.status(400).json({ ok: false, error: "Pa gen spot piblisite aktif. Ajoute youn an premye." });
    const s = db.data.settings || {};
    const skipAfterSec = Math.min(120, Math.max(0, Number(s.adBreakSkipSec) || 0));
    let targets;
    if (b.mac) {
      const d = findDevice(normMac(b.mac));
      if (!d) return res.status(404).json({ ok: false, error: "Aparèy pa jwenn" });
      targets = [d.mac];
    } else {
      targets = [...waiters.keys()].filter((m) => waiters.get(m)?.size);
    }
    let delivered = 0;
    for (const mac of targets) {
      const q = pendingFor(mac);
      q.push({ id: Math.random().toString(36).slice(2, 10), type: "adbreak", ads, skipAfterSec, createdAt: Date.now() });
      if (flush(mac)) delivered++;
    }
    auditLog("ad-break", `${ads.length} spot → ${b.mac ? targets[0] : `${targets.length} TV`}`, req.user?.sub || "admin");
    res.status(201).json({ ok: true, spots: ads.length, targets: targets.length, delivered });
  });

  /** "▶ Montre l sou TV yo kounye a": snipe la parèt touswit sou tout TV ki konekte (oswa yon sèl, ak mac). */
  app.post("/api/galaxy/snipe/now", authenticate, (req, res) => {
    const b = req.body || {};
    const targets = b.mac ? [normMac(b.mac)] : [...waiters.keys()].filter((m) => waiters.get(m)?.size);
    let delivered = 0;
    for (const mac of targets) {
      // Lè w sove, panel la deja voye nouvo snipe la bay TV yo; isit la nou jis di yo montre l
      const q = pendingFor(mac);
      q.push({ id: Math.random().toString(36).slice(2, 10), type: "snipe", createdAt: Date.now() });
      if (flush(mac)) delivered++;
    }
    auditLog("snipe-now", `snipe → ${targets.length} TV`, req.user?.sub || "admin");
    res.status(201).json({ ok: true, targets: targets.length, delivered });
  });

  /** "📺 Montre l sou TV yo kounye a" pou Channel ident: li parèt touswit, san tann "chak X minit". */
  app.post("/api/galaxy/ident/now", authenticate, (req, res) => {
    const b = req.body || {};
    const targets = b.mac ? [normMac(b.mac)] : [...waiters.keys()].filter((m) => waiters.get(m)?.size);
    let delivered = 0;
    for (const mac of targets) {
      pendingFor(mac).push({ id: Math.random().toString(36).slice(2, 10), type: "ident", createdAt: Date.now() });
      if (flush(mac)) delivered++;
    }
    auditLog("ident-now", `ident → ${targets.length} TV`, req.user?.sub || "admin");
    res.status(201).json({ ok: true, targets: targets.length, delivered });
  });

  /** TV a di yon spot kòmanse / fini (pou konte konbyen fwa chak pub pase). */
  let statsTimer = null;
  app.post("/api/devices/:mac/ad-events", (req, res) => {
    const device = deviceFromApp(req, res);
    if (!device) return;
    const id = String(req.body?.adId || "").slice(0, 80);
    const ev = req.body?.event === "complete" ? "completes" : "starts";
    if (id) {
      const st = ((db.data.adStats ??= {})[id] ??= { starts: 0, completes: 0, lastAt: "" });
      st[ev] = (st[ev] || 0) + 1; st.lastAt = new Date().toISOString();
      if (!statsTimer) statsTimer = setTimeout(() => { statsTimer = null; db.write().catch(() => {}); }, 5000);
    }
    res.json({ ok: true });
  });

  app.get("/api/galaxy/ad-stats", authenticate, (req, res) => res.json(db.data.adStats || {}));

  /**
   * Panel la chanje yon bagay ki parèt sou TV yo (paramèt, ticker, chyron, banner…):
   * voye yon siyal "sync" an silans bay tout TV ki konekte, pou yo chèche nouvo konfig la touswit
   * (olye yo tann pwochen minit lan). Regroupe chanjman ki rive youn dèyè lòt.
   */
  let syncTimer = null;
  const broadcastSync = () => {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      // Tout TV ki online yo, pa sèlman sa k ap tann kounye a: yon TV ki ant 2 demann (li fèk resevwa yon repons)
      // pa dwe rate siyal la. Li rete nan file a epi TV a pran l nan pwochen demann li (kèk milisegonn apre).
      const macs = new Set([...waiters.keys()].filter((m) => waiters.get(m)?.size));
      for (const d of db.data.devices || []) if (d.mac && isOnline(d.mac)) macs.add(d.mac);
      for (const mac of macs) {
        const q = pendingFor(mac);
        if (!q.some((c) => c.type === "sync")) q.push({ id: Math.random().toString(36).slice(2, 10), type: "sync", createdAt: Date.now() });
        flush(mac);
      }
    }, 150);
  };

  // =========================================================================
  // 3) PAJ PANEL GALAXY LA (/galaxy)
  // =========================================================================
  const here = path.dirname(fileURLToPath(import.meta.url));
  const publicDir = path.join(here, "..", "public", "galaxy");
  app.use(gzipStatic("/galaxy", publicDir)); // HTML/JS konprese + kenbe nan memwa
  app.use("/galaxy", express.static(publicDir, { maxAge: "1h" }));

  /** Kapasite disk sèvè a (kote baz done a ye): total, sa ki rete. */
  const diskInfo = () => {
    try {
      const st = fs.statfsSync(path.dirname(path.resolve(process.env.DB_FILE || "./db.json")));
      // "Used" = sa ki vrèman ekri (blocks - bfree). Linux kenbe ~5% disk la pou sistèm nan (bfree - bavail):
      // nou pa konte pati sa a kòm "itilize" pou chif la pa sanble pi gwo pase sa l ye.
      return { diskTotal: st.blocks * st.bsize, diskFree: st.bavail * st.bsize, diskUsed: (st.blocks - st.bfree) * st.bsize };
    } catch { return {}; }
  };
  /** Sante sistèm nan: gwosè baz done a, memwa, vitès ekriti, konbyen eleman. */
  app.get("/api/galaxy/system", authenticate, (req, res) => {
    const d = db.data, mem = process.memoryUsage(), perf = db.perf || {};
    const count = (v) => (Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0);
    const channels = Object.values(d.channelLists || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0)
      + Object.values(d.deviceChannels || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0);
    let online = 0; for (const x of d.devices || []) if (x.mac && (d.devicePlaylists?.[x.mac] || []).length && isOnline(x.mac)) online++;
    res.json({
      uptimeSec: Math.round(process.uptime()), node: process.version, lastStart: globalThis.galaxyLastStart || null, machineUpSec: Math.round(os.uptime()),
      memoryMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576),
      dbBytes: perf.lastBytes || 0, dbWriteMs: perf.lastMs || 0, dbWrites: perf.writes || 0, dbWriteErrors: perf.errors || 0, dbLastWriteAt: perf.lastAt || null, dbPending: !!perf.pending, chBytes: perf.splitBytes || 0, chFiles: perf.splitFiles || 0,
      persistent: !!process.env.DB_FILE && process.env.DB_FILE !== "./db.json",
      ...diskInfo(),
      memTotalMb: Math.round(os.totalmem() / 1048576), memFreeMb: Math.round(os.freemem() / 1048576), cpus: os.cpus().length,
      devices: visibleDevices(d).length, online, connected: [...waiters.values()].filter((s) => s.size).length,
      playlists: Object.values(d.devicePlaylists || {}).reduce((n, l) => n + count(l), 0), channelLists: count(d.channelLists), channels,
      customers: count(d.customers), auditLogs: count(d.auditLogs),
      tv: ["tickers", "chyrons", "banners", "popups", "liveEvents", "mediaAds"].reduce((n, k) => n + count(d[k]), 0),
    });
  });

  // Nòt prive admin nan (kòd Downloader, sèvè, domèn…). Rete sou sèvè a sèlman:
  // pa janm voye bay TV yo, pa nan AI a, pa nan jounal aktivite a. Yo antre nan kopi done yo (backup).
  const cleanNote = (n) => ({
    id: String(n?.id || "").slice(0, 40) || Math.random().toString(36).slice(2, 12),
    title: String(n?.title || "").trim().slice(0, 120),
    body: String(n?.body || "").slice(0, 8000),
    secret: !!n?.secret,
    color: ["yellow", "pink", "blue", "green", "purple", "orange"].includes(n?.color) ? n.color : "yellow",
    updatedAt: String(n?.updatedAt || new Date().toISOString()).slice(0, 30),
  });
  app.get("/api/galaxy/notes", authenticate, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(db.data.adminNotes || []);
  });
  app.put("/api/galaxy/notes", authenticate, async (req, res) => {
    const list = Array.isArray(req.body?.notes) ? req.body.notes : null;
    if (!list) return res.status(400).json({ error: "Bad request" });
    db.data.adminNotes = list.slice(0, 300).map(cleanNote).filter((n) => n.title || n.body);
    await db.write();
    res.json(db.data.adminNotes);
  });

  // Peman pou sonje (egz: sèvè Hetzner chak mwa): panel la fè w sonje kèk jou anvan, ak notifikasyon sou telefòn
  const cleanBill = (b) => ({
    id: String(b?.id || Math.random().toString(36).slice(2, 10)).slice(0, 20),
    name: String(b?.name || "").trim().slice(0, 60),
    amount: String(b?.amount || "").trim().slice(0, 20),
    day: Math.min(31, Math.max(1, Math.round(Number(b?.day) || 1))),
    before: Math.min(30, Math.max(0, Math.round(Number(b?.before ?? 3)))),
    every: b?.every === "year" ? "year" : "month",       // chak mwa oswa yon fwa pa ane
    month: Math.min(12, Math.max(1, Math.round(Number(b?.month) || 1))), // pou "year": ki mwa
    paidMonth: /^\d{4}(-\d{2})?$/.test(String(b?.paidMonth || "")) ? String(b.paidMonth) : "", // "2026-10" (mwa) oswa "2026" (ane)
  });
  // ---- Launcher box Android (app «GoSmart Home»): PIN admin nan ak app ki pèmèt yo, menm pou tout box yo ----
  // PIN lan sove kòm hash sèlman; box yo pa janm resevwa l: yo voye PIN yo tape a, sèvè a di si l bon.
  const DEF_APPS = "YouTube, Netflix";
  const launcherCfg = () => {
    const L = (db.data.launcher ||= { pinHash: "", apps: DEF_APPS });
    L.slides ||= { galaxy: [], bentech: [] }; L.message ||= { galaxy: "", bentech: "" }; L.contacts ||= { galaxy: "", bentech: "" }; L.messageL ||= { galaxy: {}, bentech: {} };
    return L;
  };
  const LBRANDS = ["galaxy", "bentech"];
  const lBrand = (v) => (LBRANDS.includes(String(v)) ? String(v) : "galaxy");
  const boxes = () => (db.data.launcherBoxes ||= {});
  const cleanSlide = (s) => ({
    imageUrl: /^(https?:\/\/|\/media\/)/.test(String(s?.imageUrl || "")) ? String(s.imageUrl).slice(0, 500) : "",
    title: String(s?.title || "").trim().slice(0, 60), text: String(s?.text || "").trim().slice(0, 120),
  });
  const boxWrites = new Map([["_all", 0]]); // dènye fwa "dènye fwa box yo" te sove sou disk la
  app.get("/api/launcher/config", (req, res) => {
    const L = launcherCfg(), brand = lBrand(req.query.brand);
    // Box la idantifye tèt li (ANDROID_ID): panel la wè ki box ki gen launcher a, ki vèsyon, epi si l sou liy
    const id = String(req.query.id || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
    if (id) {
      const B = boxes(), isNew = !B[id];
      if (isNew && Object.keys(B).length >= 5000) { /* twòp: pa ajoute */ } else {
        B[id] = { brand, v: Math.max(0, Number(req.query.v) || 0), model: String(req.query.model || "").slice(0, 60), home: req.query.home === "1" ? true : req.query.home === "0" ? false : undefined, os: Math.max(0, Number(req.query.os) || 0) || undefined, seen: new Date().toISOString(), first: B[id]?.first || new Date().toISOString() };
        // Ekri fichye baz done a pi piti posib: yon nouvo box touswit; "dènye fwa" yo sèlman yon fwa chak 10 minit pou TOUT box yo
        if (isNew || Date.now() - boxWrites.get("_all") > 10 * 60_000) { boxWrites.set("_all", Date.now()); db.write().catch(() => {}); }
      }
    }
    res.json({ apps: String(L.apps ?? DEF_APPS), hasPin: !!L.pinHash, v: Number(L.v) || 0,
      slides: (L.slides[brand] || []).filter((s) => s.imageUrl), message: String(L.message[brand] || ""), messageL: L.messageL[brand] || {}, contacts: String(L.contacts[brand] || ""), updateAt: String(L.updateAt || "") });
  });
  const unlockHits = new Map(); // ip → [lè]
  app.post("/api/launcher/unlock", (req, res) => {
    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
    const now = Date.now(), h = (unlockHits.get(ip) || []).filter((t) => now - t < 10 * 60_000);
    if (h.length >= 6) return res.status(429).json({ ok: false, error: "Too many attempts. Try again in 10 minutes." });
    h.push(now); unlockHits.set(ip, h);
    if (unlockHits.size > 5000) unlockHits.delete(unlockHits.keys().next().value);
    const L = launcherCfg();
    if (!L.pinHash) return res.json({ ok: true }); // poko gen PIN: paramèt yo louvri
    const ok = checkPassword(String(req.body?.pin || ""), L.pinHash);
    if (ok) unlockHits.delete(ip);
    res.json({ ok });
  });
  // Long-poll: box ki sou ekran akèy la rete konekte (jiska 25 s). Depi panel la sove yon chanjman, nou reponn
  // yo tout touswit → chanjman an rive sou box la nan 1–2 segonn olye 30.
  const lnWaiters = new Set();
  const lnNotify = () => { const v = Number(launcherCfg().v) || 0; for (const w of lnWaiters) { clearTimeout(w.t); try { w.res.json({ v }); } catch {} } lnWaiters.clear(); };
  app.get("/api/launcher/wait", (req, res) => {
    const L = launcherCfg(), cur = Number(L.v) || 0;
    if ((Number(req.query.v) || 0) !== cur || lnWaiters.size >= 5000) return res.json({ v: cur });
    const w = { res, t: setTimeout(() => { lnWaiters.delete(w); res.json({ v: cur }); }, 25_000) };
    lnWaiters.add(w);
    req.on("close", () => { clearTimeout(w.t); lnWaiters.delete(w); });
  });
  const launcherView = () => {
    const L = launcherCfg();
    const list = Object.entries(boxes()).map(([id, b]) => ({ id, ...b, online: Date.now() - Date.parse(b.seen || 0) < 8 * 60_000 }))
      .sort((a, b) => String(b.seen).localeCompare(String(a.seen)));
    return { apps: String(L.apps ?? DEF_APPS), hasPin: !!L.pinHash, slides: L.slides, message: L.message, contacts: L.contacts, boxes: list, updateAt: String(L.updateAt || "") };
  };
  app.get("/api/galaxy/launcher", authenticate, (req, res) => res.json(launcherView()));
  app.delete("/api/galaxy/launcher/boxes/:id", authenticate, async (req, res) => {
    if (!["owner", "Super Administrator", "Administrator"].includes(req.role)) return res.status(403).json({ ok: false, error: "Only the owner or an Administrator can change the launcher.", forbidden: true });
    delete boxes()[String(req.params.id)];
    await db.write();
    res.json(launcherView());
  });
  app.put("/api/galaxy/launcher", authenticate, async (req, res) => {
    if (!["owner", "Super Administrator", "Administrator"].includes(req.role)) return res.status(403).json({ ok: false, error: "Only the owner or an Administrator can change the launcher.", forbidden: true });
    const L = launcherCfg();
    const b = req.body || {};
    if (typeof b.apps === "string") L.apps = b.apps.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean).slice(0, 30).join(", ");
    if (b.pin !== undefined) {
      const pin = String(b.pin || "");
      if (pin && !/^\d{4,8}$/.test(pin)) return res.status(400).json({ ok: false, error: "The PIN must be 4 to 8 digits." });
      L.pinHash = pin ? hashPassword(pin) : "";
    }
    // "Voye mizajou": box yo tcheke touswit (nan 3 minit) si gen yon nouvo vèsyon launcher, olye yo tann 6 èdtan
    if (b.pushUpdate === true) L.updateAt = new Date().toISOString();
    if (b.brand !== undefined) {
      const br = lBrand(b.brand);
      if (Array.isArray(b.slides)) L.slides[br] = b.slides.slice(0, 8).map(cleanSlide).filter((s) => s.imageUrl);
      if (typeof b.message === "string") L.message[br] = b.message.trim().slice(0, 200);
      // Mesaj la tradui (ht/en/fr/es): launcher a montre l nan lang box la
      if (b.messageL && typeof b.messageL === "object") L.messageL[br] = Object.fromEntries(["ht", "en", "fr", "es"].map((l) => [l, String(b.messageL[l] || "").trim().slice(0, 200)]).filter(([, v]) => v));
      if (typeof b.contacts === "string") L.contacts[br] = b.contacts.split("\n").map((s) => s.trim().slice(0, 80)).filter(Boolean).slice(0, 7).join("\n");
    }
    L.v = (Number(L.v) || 0) + 1;
    await db.write();
    lnNotify();
    res.json(launcherView());
  });

  app.get("/api/galaxy/bills", authenticate, (req, res) => res.json(db.data.bills || []));
  app.put("/api/galaxy/bills", authenticate, async (req, res) => {
    const list = Array.isArray(req.body?.bills) ? req.body.bills : null;
    if (!list) return res.status(400).json({ error: "Bad request" });
    db.data.bills = list.slice(0, 30).map(cleanBill).filter((b) => b.name);
    await db.write();
    res.json(db.data.bills);
  });
  app.post("/api/galaxy/bills/:id/paid", authenticate, async (req, res) => {
    const b = (db.data.bills || []).find((x) => x.id === req.params.id);
    if (!b) return res.status(404).json({ error: "Not found" });
    const m = String(req.body?.month || ""); b.paidMonth = /^\d{4}(-\d{2})?$/.test(m) ? m : new Date().toISOString().slice(0, b.every === "year" ? 4 : 7);
    await db.write();
    res.json(b);
  });

  // Asistan AI panel la
  mountAi(app, db, { authenticate, isOnline });

  return { broadcastSync };
}
