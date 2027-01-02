// ===========================================================================
// BenPub · panel admin. Paj sa a separe NÈT ak panel Galaxy / Ben Tech la:
// pwòp HTML, pwòp CSS, pwòp JS, pwòp tradiksyon. Chanje l pa janm touche /galaxy.
// Li itilize menm koneksyon admin nan (menm sit la), epi API /api/signage sèlman.
// ===========================================================================
(() => {
"use strict";
const API = "/api";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const DICT = window.BENPUB_I18N || {};
let lang = ls.get("galaxy_lang") || "en";
const token = ls.get("galaxy_admin_token") || "";
function t(key, ...args) { const s = (DICT[lang] && DICT[lang][key]) || key; return args.length ? s.replace(/\{(\d+)\}/g, (_, i) => args[+i] ?? "") : s; }
const original = new WeakMap();
function translateStatic(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) {
    if (!original.has(n)) { const raw = n.nodeValue.trim(); if (!raw || !/[A-Za-zÀ-ÿ]/.test(raw) || n.parentElement?.closest("script,style")) continue; original.set(n, n.nodeValue); }
    const src = original.get(n), key = src.trim(); n.nodeValue = src.replace(key, t(key));
  }
  root.querySelectorAll("[placeholder],[title]").forEach((el) => { for (const at of ["placeholder", "title"]) { if (!el.hasAttribute(at)) continue; const k = "data-src-" + at; if (!el.hasAttribute(k)) el.setAttribute(k, el.getAttribute(at)); el.setAttribute(at, t(el.getAttribute(k))); } });
}
let toastT;
function toast(m, ms = 2800) { const el = $("#toast"); el.textContent = t(m); el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), ms); }
function setMsg(el, text, ok) { el.textContent = text ? t(text) : ""; el.className = "msg" + (text ? (ok ? " s" : " e") : ""); }
function needLogin() { $("#bpLogin").hidden = false; $("#bpMain").hidden = true; }
async function api(method, path, body) {
  const r = await fetch(API + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401) { needLogin(); throw new Error(t("Sesyon ou fini. Konekte ankò.")); }
  const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (r.status === 403 && data && data.forbidden) throw new Error(t("🔒 Kont ou an pa gen dwa fè sa. Mande pwopriyetè panel la."));
  if (!r.ok) throw new Error(t((data && data.error) || t("Erè {0}", r.status)));
  return data;
}

// «Mete l an 16:9»: chwa a rete anrejistre (pa defo: wi)
document.addEventListener("change", (e) => { if (e.target.matches("[data-c169]")) { ls.set("bp169", e.target.checked ? "1" : "0"); document.querySelectorAll("[data-c169]").forEach((x) => (x.checked = e.target.checked)); } });
setTimeout(() => document.querySelectorAll("[data-c169]").forEach((x) => (x.checked = ls.get("bp169") !== "0")), 0);
// Telechaje yon foto / videyo: lyen an mete tèt li nan bwat la ([data-upload="id"])
const upInput = Object.assign(document.createElement("input"), { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime,video/x-m4v,.mov,.m4v,.mp4", hidden: true });
document.body.appendChild(upInput); let upTarget = null;
document.addEventListener("click", (e) => { const b = e.target.closest("[data-upload]"); if (!b) return; upTarget = b.dataset.upload; upInput.value = ""; upInput.click(); });
/** Konvèti yon foto an 16:9 (1920×1080) anvan l monte, pou l plen tout ekran TV a.
 *  Foto ki deja prèske 16:9 → koupe yon ti kras pou l plen. Lòt yo (vètikal, kare) → tout foto a nan mitan, ak yon fon flou fèt ak menm foto a. */
function to169(f) {
  return new Promise((ok) => {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return ok(null);
    const img = new Image(), u = URL.createObjectURL(f);
    img.onerror = () => { URL.revokeObjectURL(u); ok(null); };
    img.onload = () => {
      const W = 1920, H = 1080, r = img.width / img.height, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
      g.imageSmoothingQuality = "high";
      const cover = () => { const k = Math.max(W / img.width, H / img.height); return [img.width * k, img.height * k]; };
      if (r >= 1.55 && r <= 2.0) { const [w, h] = cover(); g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
      else {
        // fon flou: rapetise anpil epi agrandi (mache sou tout navigatè, menm Safari ansyen)
        const t = document.createElement("canvas"); t.width = 48; t.height = 27; const tg = t.getContext("2d"); const [w, h] = cover();
        tg.drawImage(img, (48 - w * 48 / W) / 2, (27 - h * 27 / H) / 2, w * 48 / W, h * 27 / H);
        g.drawImage(t, 0, 0, W, H); g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 0, W, H);
        const k = Math.min(W / img.width, H / img.height), dw = img.width * k, dh = img.height * k;
        g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 40; g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      }
      URL.revokeObjectURL(u); c.toBlob((b) => ok(b ? new File([b], (f.name || "foto").replace(/\.[^.]+$/, "") + "-16x9.jpg", { type: "image/jpeg" }) : null), "image/jpeg", 0.9);
    };
    img.src = u;
  });
}
upInput.addEventListener("change", async () => {
  let f = upInput.files[0]; const id = upTarget; if (!f || !id) return;
  const btn0 = document.querySelector(`[data-upload="${id}"]`), c169 = btn0 && btn0.parentElement.querySelector("[data-c169]");
  if (c169 && c169.checked) { const g = await to169(f); if (g) f = g; }
  const msg = document.querySelector(`[data-upmsg="${id}"]`) || { set textContent(v) {} }, btn = document.querySelector(`[data-upload="${id}"]`);
  if (f.size > 400 * 1024 * 1024) { msg.textContent = t("Fichye a twò gwo (maks 400 MB). Rapetise videyo a (1080p) anvan w monte l."); return; }
  const mb = (f.size / 1048576).toFixed(1); if (btn) btn.disabled = true; msg.textContent = t("Ap telechaje… {0} MB", mb);
  try {
    const ctype = f.type || ({ mov: "video/quicktime", m4v: "video/x-m4v", mp4: "video/mp4", webm: "video/webm", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" }[(f.name.split(".").pop() || "").toLowerCase()] || "application/octet-stream");
    const r = await new Promise((res, rej) => {
      const x = new XMLHttpRequest(); x.open("POST", API + "/signage/media");
      x.setRequestHeader("Content-Type", ctype); x.setRequestHeader("Authorization", "Bearer " + token);
      x.upload.onprogress = (ev) => { if (ev.lengthComputable) msg.textContent = t("Ap telechaje… {0} MB", mb) + " · " + Math.floor((ev.loaded / ev.total) * 100) + "%"; };
      x.onload = () => res({ ok: x.status >= 200 && x.status < 300, status: x.status, body: x.responseText });
      x.onerror = () => rej(new Error(t("Koneksyon an koupe. Eseye ankò."))); x.ontimeout = x.onerror; x.timeout = 30 * 60_000; x.send(f);
    });
    const d = (() => { try { return JSON.parse(r.body || "{}"); } catch { return {}; } })();
    if (r.status === 413) throw new Error(d.error || t("Sèvè a refize fichye a paske li twò gwo. Rapetise videyo a (1080p, MP4) epi eseye ankò."));
    if (!r.ok) throw new Error(d.error || t("Erè {0}", r.status));
    const inp = document.getElementById(id); inp.value = d.url; inp.dispatchEvent(new Event("input", { bubbles: true })); inp.dispatchEvent(new Event("change", { bubbles: true }));
    msg.textContent = "✓ " + t("Fichye a monte. Peze Ajoute.");
  } catch (err) { msg.textContent = err.message; } finally { if (btn) btn.disabled = false; }
});

// ================= BenPub: ekran piblisite (tankou Bulletin) =================
const SG_DAYS = ["Dim", "Len", "Mad", "Mèk", "Jed", "Van", "Sam"];
const SG_COLORS = [["#12355b", "Ble"], ["#c8102e", "Wouj"], ["#f2b705", "Jòn"], ["#1b1b1f", "Nwa"], ["#ffffff", "Blan"], ["#0f7a5c", "Vèt"]];
const SG_DAYS_L = ["Dimanch", "Lendi", "Madi", "Mèkredi", "Jedi", "Vandredi", "Samdi"], SG_MON = ["janvye", "fevriye", "mas", "avril", "me", "jen", "jiyè", "out", "septanm", "oktòb", "novanm", "desanm"];
const SG_ICON = { image: "🖼️", video: "🎬", web: "🌐", youtube: "▶️" };
const sgGuess = (u) => { u = String(u || "").toLowerCase(); if (/youtube\.com|youtu\.be/.test(u)) return "youtube"; if (/\.(mp4|webm|mov|m4v|m3u8|mkv)(\?|#|$)/.test(u)) return "video"; if (/\.(png|jpe?g|gif|webp|bmp)(\?|#|$)/.test(u)) return "image"; return "web"; };
const sgYt = (u) => (String(u).match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/) || [])[1] || "";
let sg = { screens: [], cur: null, items: [], posts: [], dirty: false, pending: [], zone: { side: "right", width: 30, effect: "up", items: [] } }, sgAccHook = null, sgAddHook = null, sgPendOpen = null;
function sgRenderPending() {
  const pend = sg.pending || [], box = $("#sgPending");
  box.hidden = !pend.length;
  box.innerHTML = pend.length ? `<h3>${esc(t("Nouvo TV ki ap tann ({0})", pend.length))}</h3>` + pend.map((w) => `<div class="sg-prow"><span class="dot${w.online ? " ok" : ""}"></span><span style="flex:1;min-width:0"><b class="mono" style="font-size:18px;letter-spacing:.12em">${esc(String(w.code || "").replace(/(\d{3})(\d{3})/, "$1 $2"))}</b><small>${esc([w.model, w.appVersion && "v" + w.appVersion, w.ip, w.online ? t("sou entènèt") : t("dènye fwa: {0}", sgAgo(w.lastSeen))].filter(Boolean).join(" · "))}</small></span><button class="btn primary small" type="button" data-sgtake="${esc(w.code)}">+ ${esc(t("Ajoute"))}</button></div>
    ${sgPendOpen === w.code ? `<div class="sg-pform"><label>${esc(t("Non ekran an"))}<input type="text" data-pn maxlength="60" value="${esc(t("Ekran {0}", sg.screens.length + 1))}"></label>
      <label>${esc(t("Sa pou l montre"))}<select data-pc>${sgCopyOptsG()}</select></label>
      <label>${esc(t("Kont biznis"))}<select data-pa>${sgAccOptsG()}</select></label>
      <div class="inline"><button class="btn primary small" type="button" data-sgpok>✓ ${esc(t("Ajoute ekran an"))}</button><button class="btn small" type="button" data-sgpx>${esc(t("Anile"))}</button></div></div>` : ""}`).join("") : "";
}
let sgCopyOptsG = () => "", sgAccOptsG = () => "";
const sgAgo = (ms) => { if (!ms) return t("janm"); const s = Math.round((Date.now() - ms) / 1000); return s < 90 ? t("kounye a") : s < 3600 ? t("{0} min", Math.round(s / 60)) : s < 86400 ? t("{0} è", Math.round(s / 3600)) : t("{0} jou", Math.round(s / 86400)); };
async function loadSg() {
  try {
    const [r, p] = await Promise.all([api("GET", "/signage/screens"), api("GET", "/signage/posts")]);
    sg.screens = r.screens || []; sg.latest = r.latest || 0; if (!sg.posts.length || !sg.pDirty) sg.posts = p.posts || [];
    $("#sgWaiting").textContent = "";
    sg.pending = r.pending || []; if (sgPendOpen && !sg.pending.some((w) => w.code === sgPendOpen)) sgPendOpen = null;
    if (!$("#sgPending").contains(document.activeElement)) sgRenderPending();
    sgAddHook?.();
    sgRenderList(); if (!sg.pDirty) sgRenderPosts(); sgAccHook?.(); if (!$("#flBox").contains(document.activeElement)) window.__flRender?.(); window.__wallRender?.(); window.__bkTkFill?.(); window.__bkFill?.();
    if (sg.cur && !sg.dirty) { const s = sg.screens.find((x) => x.id === sg.cur); if (s) sgOpen(s.id, true); }
    else if (sg.cur) sgState();
  } catch (e) { setMsg($("#sgMsg"), e.message); }
}
function sgRenderList() {
  $("#sgCount").textContent = sg.screens.length ? t("{0} ekran · {1} sou entènèt", sg.screens.length, sg.screens.filter((s) => s.online).length) : "";
  $("#sgList").innerHTML = sg.screens.length ? sg.screens.map((s) => `<button type="button" class="sg-row${s.id === sg.cur ? " on" : ""}" data-sg="${esc(s.id)}"><span class="dot${s.online ? " ok" : ""}"></span><span style="min-width:0;flex:1"><b>${esc(s.name || s.id)}</b><small>${esc([s.business, s.follow ? "🔗 " + t("swiv {0}", sgName(s.follow)) : t("{0} atik", s.items.length), s.appVersion && "v" + s.appVersion + (sg.latest && sgBuild(s.appVersion) < sg.latest ? " ⚠" : ""), s.online ? (s.nowPlaying ? "▶ " + s.nowPlaying : t("sou entènèt")) : t("dènye fwa: {0}", sgAgo(s.lastSeen))].filter(Boolean).join(" · "))}</small></span></button>`).join("")
    : `<p class="note">${esc(t("Poko gen ekran. Enstale app BenPub la sou yon TV, epi antre kòd li a anba a."))}</p>`;
}
const sgBuild = (v) => +(String(v || "").split(".")[1] || 0);
const sgUpd = (u) => { u = String(u || ""); if (!u) return ""; if (u === "requested") return t("Mizajou voye, ap tann TV a…"); if (u === "up-to-date") return t("✓ Deja gen dènye vèsyon an");
  if (u.startsWith("downloading")) return t("Ap telechaje mizajou a…"); if (u.startsWith("installing")) return t("Ap enstale…"); if (u === "waiting-install") return t("Ap tann yon moun peze «Install» sou TV a");
  if (u === "needs-permission") return t("Sou TV a: limen «Allow from this source» pou BenPub (yon sèl fwa)"); if (u === "installed") return t("✓ Mizajou a enstale"); if (u === "cancelled") return t("Yo peze «Cancel» sou TV a"); return t("Erè mizajou: {0}", u.replace(/^failed: /, "")); };
function sgState() {
  const s = sg.screens.find((x) => x.id === sg.cur); if (!s) return;
  const old = sg.latest && s.appVersion && sgBuild(s.appVersion) < sg.latest;
  $("#sgEdState").innerHTML = `<span class="pill" style="background:${s.online ? "rgba(47,208,138,.18);color:var(--ok)" : "rgba(155,166,201,.15);color:var(--dim)"}">${esc(s.online ? t("Sou entènèt") : t("Pa konekte"))}</span>
    ${s.appVersion ? `<span class="pill" style="background:${old ? "rgba(255,176,32,.18);color:var(--warn)" : "rgba(155,166,201,.15);color:var(--dim)"}">v${esc(s.appVersion)}${old ? " → 1." + sg.latest : ""}</span>` : ""}
    <button class="btn small" type="button" id="sgUpdOne">📲 ${esc(t("Voye mizajou"))}</button>
    ${s.updState ? `<span class="note">${esc(sgUpd(s.updState))}</span>` : ""}`;
}
const sgName = (id) => { const x = sg.screens.find((y) => y.id === id); return x ? x.name || x.id : id; };
function sgFollowFill(s) {
  const sel = $("#sgFollow"), first = sel.options[0].outerHTML;
  sel.innerHTML = first + sg.screens.filter((x) => x.id !== s.id && x.follow !== s.id).map((x) => `<option value="${esc(x.id)}">${esc(x.name || x.id)}</option>`).join("");
  sel.value = s.follow || ""; sgFollowNote();
}
function sgFollowNote() {
  const f = $("#sgFollow").value, n = $("#sgFollowNote");
  n.hidden = !f; if (f) n.textContent = t("Ekran sa a ap montre menm bagay ak «{0}». Pou chanje sa l montre, chanje «{0}». Lis ki anba a pa itilize toutotan l ap swiv.", sgName(f));
}
// ---- Ticker: plizyè mesaj, chak youn ka chanje / efase / deplase ----
let tkMsgs = [];
const TK_SEP = "   •   ";
const tkSplit = (t) => String(t || "").split(/\s*•\s*/).map((x) => x.trim()).filter(Boolean);
const tkSync = () => { $("#sgTk").value = tkMsgs.map((x) => x.trim()).filter(Boolean).join(TK_SEP); };
const TK_BY = (b) => b === "admin" ? t("Ou menm (panel la, ekran sa a)") : b === "bulk" ? t("Ou menm (Chanje tout ekran yo an menm tan)") : b.startsWith("biz:") ? t("Biznis la sou telefòn ({0})", b.slice(4)) : b.startsWith("copy:") ? t("Kopye depi «{0}»", b.slice(5)) : b;
function tkInfo() {
  const s = sg.screens.find((x) => x.id === sg.cur), w = $("#sgTkWarn"), lb = $("#sgTkLogBox"); if (!w) return;
  const has = tkMsgs.some((x) => x.trim()), out = [];
  if ($("#sgTkOn").checked && !has) out.push(t("⚠ Ticker a limen men li pa gen okenn mesaj: li p ap parèt sou TV a."));
  if (!$("#sgTkOn").checked && has) out.push(t("⚠ Ticker a gen mesaj men li etenn: limen l pou l parèt sou TV a."));
  if (s?.follow) out.push(t("⚠ Ekran sa a ap swiv «{0}»: se ticker «{0}» ki parèt sou TV a, pa sa a.", sgName(s.follow)));
  w.innerHTML = out.map((x) => `<div>${esc(x)}</div>`).join(""); w.hidden = !out.length;
  const log = s?.tkLog || []; lb.hidden = !log.length;
  $("#sgTkLog").innerHTML = log.map((l) => `<div>${esc(new Date(l.at).toLocaleString())} — ${esc(TK_BY(l.by))} — ${esc(l.on && l.n ? t("{0} mesaj, limen", l.n) : l.n ? t("{0} mesaj, etenn", l.n) : t("vid"))}</div>`).join("");
}
const CH_F = { tz: "Zòn lè", clockAdj: "Koreksyon lè a", h12: "Fòma lè a", name: "Non", business: "Biznis", city: "Vil", orientation: "Pozisyon TV a", lang: "Lang sou TV a", clock: "Lè", weather: "Meteyo", ticker: "Ticker", community: "Anons kominote", logo: "Logo", progress: "Ba pwogrè", date: "Dat", transition: "Efè", items: "Lis atik yo", layout: "Ekran divize", zone: "Dezyèm zòn", blocked: "Bloke", follow: "Swiv yon ekran" };
const LANG_N = { "": "Lang TV a (otomatik)", ht: "Kreyòl", fr: "Français", en: "English", es: "Español" };
function sgLogRender() {
  const s = sg.screens.find((x) => x.id === sg.cur), box = $("#sgLogBox"); if (!box) return; const log = s?.chLog || [];
  box.hidden = !log.length;
  $("#sgLog").innerHTML = log.map((l) => `<div>${esc(new Date(l.at).toLocaleString())} — <b>${esc(l.by === "follow" ? t("Tout ekran yo montre menm bagay") : TK_BY(l.by))}</b> — ${esc(l.f.map((k) => t(CH_F[k] || k)).join(", "))}${l.lang !== undefined ? " → " + esc(t(LANG_N[l.lang] || l.lang)) : ""}</div>`).join("");
}
function tkRender() {
  const box = $("#sgTkList"); if (!box) return;
  if (!tkMsgs.length) tkMsgs = [""];
  box.innerHTML = tkMsgs.map((m, i) => `<div class="tk-row"><span class="n">${i + 1}</span><input type="text" maxlength="200" data-tki="${i}" value="${esc(m)}" placeholder="${esc(t("Egz: 🍔 Spesyal jodi a: 2 burger pou $10"))}">
    <button class="btn small" type="button" data-tkup="${i}" title="${esc(t("Monte"))}"${i ? "" : " disabled"}>↑</button><button class="btn small" type="button" data-tkdn="${i}" title="${esc(t("Desann"))}"${i < tkMsgs.length - 1 ? "" : " disabled"}>↓</button><button class="btn small" type="button" data-tkdel="${i}" title="${esc(t("Efase"))}">✕</button></div>`).join("");
  tkSync(); tkInfo();
}
/** Kòd QR (SVG) — bibliyotèk qrcode-generator (cdnjs). */
const qrSvg = (txt) => { try { const q = qrcode(0, "M"); q.addData(txt); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch { return ""; } };
const PP_URL = (id) => location.origin + "/benpub/post" + (id ? "?s=" + encodeURIComponent(id) : "");
let ppData = { on: true, cta: "📱 Poste anons ou isit", note: "" };
function sgPvQr() {
  const b = $("#sgPvQr"); if (!b) return; const on = $("#sgQr").checked && ppData.on !== false && !!sg.cur;
  b.hidden = !on; if (!on) return;
  const url = PP_URL(sg.cur); if (b.dataset.u !== url) { b.dataset.u = url; b.querySelector(".q").innerHTML = qrSvg(url); }
  b.querySelector("span").textContent = ppData.cta || t("📱 Poste anons ou isit");
}
/** Dat sou TV a dapre lang ekran an (menm mo ak app la). */
const TV_DATE = {
  ht: { d: ["Dimanch", "Lendi", "Madi", "Mèkredi", "Jedi", "Vandredi", "Samdi"], m: ["janvye", "fevriye", "mas", "avril", "me", "jen", "jiyè", "out", "septanm", "oktòb", "novanm", "desanm"] },
  fr: { d: ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"], m: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"] },
  en: { d: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], m: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] },
  es: { d: ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"], m: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"] },
};
function sgBody() {
  return { name: $("#sgName").value.trim(), business: $("#sgBiz").value.trim(), city: $("#sgCity").value.trim(), orientation: $("#sgOrient").value, lang: $("#sgLang").value, h12: $("#sgH12").value === "1", tz: $("#sgTz").value, clockAdj: Math.max(-720, Math.min(720, parseInt($("#sgAdj").value, 10) || 0)), logoOp: +$("#sgLogoOp").value, logoSz: +$("#sgLogoSz").value, transition: $("#sgTrans").value,
      clock: $("#sgClock").checked, weather: $("#sgWx").checked, logo: $("#sgLogo").checked, date: $("#sgDate").checked, progress: $("#sgProg").checked,
      community: { on: $("#sgComm").checked, every: parseInt($("#sgEvery").value, 10) || 3, qr: $("#sgQr").checked },
      ticker: { on: $("#sgTkOn").checked, text: $("#sgTk").value.trim(), speed: +$("#sgTkSpeed").value, color: $("#sgTkColor").value }, items: sg.items,
      follow: $("#sgFollow").value,       layout: sgLayout(), zones: (sg.zones || []).map((z) => ({ items: z.items })), zone: { side: $("#sgZSide").value, width: +$("#sgZW").value, effect: $("#sgZEff").value, items: sg.zone.items } };
}
function sgLogoUi() { $("#sgLogoOpV").textContent = $("#sgLogoOp").value + "%"; $("#sgLogoSzV").textContent = $("#sgLogoSz").value + "%"; $("#sgLogoOpts").hidden = !$("#sgLogo").checked; }
/** Anons tèks long: rapetise lèt yo (epi fè kat la pi laj) jiskaske tout mesaj la parèt, anlè ticker a. */
function fitCard(root, sel) {
  const card = root && root.querySelector(sel); if (!card) return;
  card.classList.toggle("long", (card.textContent || "").length > 260);
  let fs = 1; card.style.setProperty("--fs", "1");
  const box = card.parentElement, pb = parseFloat(getComputedStyle(box).paddingBottom) || 0, avail = (box.clientHeight - pb) * 0.92;
  for (let i = 0; i < 16 && avail > 0 && card.offsetHeight > avail; i++) { fs *= 0.9; card.style.setProperty("--fs", fs.toFixed(3)); }
}
/** Lè TV a ap montre: zòn lè panel la chwazi + koreksyon an (yon Date «lokal» ki gen menm chif ak lè sa a). */
function sgTvNow() {
  const adj = (parseInt($("#sgAdj").value, 10) || 0) * 60000, z = $("#sgTz").value, n = new Date(Date.now() + adj);
  if (!z) return n;
  try { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: z, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(n).map((x) => [x.type, x.value]));
    return new Date(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second); } catch { return n; }
}
function sgOpen(id, keep) {
  const s = sg.screens.find((x) => x.id === id); if (!s) return;
  sg.cur = id; sg.dirty = false; $("#sgEd").hidden = false;
  $("#sgEdTitle").textContent = s.name || s.id; sgState();
  $("#sgName").value = s.name || ""; $("#sgBiz").value = s.business || ""; $("#sgCity").value = s.city || ""; $("#sgOrient").value = s.orientation || "landscape"; $("#sgLang").value = s.lang || ""; $("#sgH12").value = s.h12 ? "1" : "0"; $("#sgTz").value = s.tz || ""; $("#sgAdj").value = s.clockAdj || 0;
  $("#sgLogoOp").value = s.logoOp ?? 92; $("#sgLogoSz").value = s.logoSz ?? 100; sgLogoUi(); $("#sgTrans").value = s.transition || "fade";
  $("#sgClock").checked = s.clock !== false; $("#sgWx").checked = !!s.weather; $("#sgLogo").checked = s.logo !== false; $("#sgDate").checked = s.date !== false; $("#sgProg").checked = s.progress !== false;
  $("#sgComm").checked = s.community?.on !== false; $("#sgEvery").value = s.community?.every || 3; $("#sgQr").checked = !!s.community?.qr;
  $("#sgTkOn").checked = !!s.ticker?.on; $("#sgTk").value = s.ticker?.text || ""; $("#sgTkColor").value = s.ticker?.color || "#d4a017";
  { const sp = +(s.ticker?.speed || 5); $("#sgTkSpeed").value = sp <= 3 ? "3" : sp >= 8 ? "8" : "5"; }
  tkMsgs = tkSplit(s.ticker?.text || ""); tkRender();
  sg.zone = { side: "right", width: 30, effect: "up", ...(s.zone || {}), items: ((s.zone && s.zone.items) || []).map((x) => ({ ...x })) };
  sg.lay = s.layout || "full"; sg.zones = [0, 1, 2].map((n) => ({ items: (((s.zones || [])[n] || {}).items || []).map((x) => ({ ...x })) }));
  sgFollowFill(s); setTimeout(sgLogRender); $("#sgTkOld").open = false; $("#sgSplit").checked = s.layout === "split"; setTimeout(sgLayUi); $("#sgZSide").value = sg.zone.side; $("#sgZEff").value = sg.zone.effect; $("#sgZW").value = sg.zone.width; $("#sgZWv").textContent = sg.zone.width + "%"; sgRenderZone();
  sg.items = (s.items || []).map((x) => ({ ...x })); sgRenderItems(); sgRenderList();
  $("#sgPvCard").hidden = false; if (!keep) sgPvReset(); else sgPvFollow();
  if (!keep) { setMsg($("#sgEdMsg"), ""); $("#sgEd").scrollIntoView({ behavior: "smooth", block: "start" }); }
  sg.base = JSON.parse(JSON.stringify(sgBody())); // sa sèvè a genyen kounye a (pou n voye sèlman sa ki chanje)
}
// ---- Modèl ak aplikasyon (motè afichaj BenPub: meni, pwomosyon, meteyo, dekont, QR…) ----
const BPOK = () => !!(window.BPR && window.BPR.AP);
const bpName = (k) => (BPOK() && BPR.AP[k] ? BPR.AP[k][0] : k);
const bpHtml = (it) => { try { return BPOK() ? BPR.html({ kind: it.kind, title: it.title, body: it.body, color: +it.color || 0, look: +it.look || 0, font: +it.font || 0 }, true) : ""; } catch { return ""; } };
function bpFields(it) {
  const A = BPOK() && BPR.AP[it.kind], nob = BPOK() && BPR.NOB.has(it.kind);
  return `${nob ? "" : `<textarea data-f="body" rows="4" maxlength="1500" placeholder="${esc(A ? A[4] || "" : "")}">${esc(it.body || "")}</textarea>${A && A[2] ? `<div class="note">💡 ${esc(A[2])}</div>` : ""}`}
    <div class="l1"><span class="sg-sw bp-sw">${(BPOK() ? BPR.COL : []).map(([bg, fg], n) => `<button type="button" data-bpcol="${n}" style="background:${bg};color:${fg}"${(+it.color || 0) === n ? ' class="on"' : ""}>A</button>`).join("")}</span>
      <label class="inline">${esc(t("Stil"))} <select data-f="look" style="width:auto">${(BPOK() ? BPR.LOOK : []).map((l, n) => `<option value="${n}"${(+it.look || 0) === n ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="inline">${esc(t("Lèt"))} <select data-f="font" style="width:auto">${(BPOK() ? BPR.FONT : []).map((l, n) => `<option value="${n}"${(+it.font || 0) === n ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div>`;
}
function sgItemHtml(it, i, kind) {
  const th = it.type === "app" ? `<div class="sg-th bpr-th"><div class="bpr">${bpHtml(it)}</div></div>` : it.type === "text" ? `<div class="sg-th sg-thtext" style="${it.bg ? `background-image:url('${esc(it.bg)}');` : ""}border-top:4px solid ${esc(it.color || "#e11d48")}"><span>${esc((it.title || it.text || "").slice(0, 28))}</span></div>`
    : it.type === "image" ? `<div class="sg-th" style="background-image:url('${esc(it.url)}')"></div>`
    : it.type === "youtube" && sgYt(it.url) ? `<div class="sg-th" style="background-image:url('https://img.youtube.com/vi/${sgYt(it.url)}/mqdefault.jpg')"></div>`
    : it.type === "video" ? `<div class="sg-th"><video src="${esc(it.url)}#t=1" muted preload="metadata"></video></div>` : `<div class="sg-th">${SG_ICON[it.type] || "🌐"}</div>`;
  const days = SG_DAYS.map((d, n) => `<button type="button" class="${(it.days || []).includes(n) ? "on" : ""}" data-sgday="${n}">${esc(t(d))}</button>`).join("");
  return `<div class="sg-it${it.on === false ? " off" : ""}${it.type === "app" ? " is-app" : ""}" data-sgi="${i}" data-sgk="${kind}">${th}
    <div class="sg-meta">
      <div class="l1"><span class="sg-type">${it.type === "app" ? "🧩 " + esc(t(bpName(it.kind))) : esc(t({ image: "Imaj", video: "Videyo", web: "Paj web", youtube: "YouTube", text: "Anons tèks" }[it.type] || it.type))}</span>
        ${kind === "p" && it.by ? `<span class="sg-st ${esc(it.status || "approved")}">${esc(t({ pending: "Ap tann", approved: "Ap pase", rejected: "Pa aksepte" }[it.status || "approved"]))}</span>${it.status !== "approved" ? `<button class="btn small primary" type="button" data-sgappr="approved">✓ ${esc(t("Apwouve"))}</button>` : ""}${it.status !== "rejected" ? `<button class="btn small" type="button" data-sgappr="rejected">✕ ${esc(t("Refize"))}</button>` : ""}` : ""}
        ${kind === "p" ? `<input type="text" data-f="business" value="${esc(it.business || "")}" placeholder="${esc(t("Biznis"))}" style="max-width:170px">` : ""}
        <input type="text" data-f="title" value="${esc(it.title || "")}" placeholder="${esc(t("Tit (opsyonèl)"))}">
        <label class="inline" title="${esc(t("Konbyen segonn li rete sou ekran an"))}"><input type="number" data-f="durationSec" min="3" max="3600" value="${+it.durationSec || 10}"> s</label>
        <label class="inline"><span class="sw"><input type="checkbox" data-f="on"${it.on !== false ? " checked" : ""}><i></i></span></label></div>
      ${kind === "p" && it.by === "public" ? `<div class="sg-from">📱 ${esc(t("Moun nan kominote a"))}${it.contact ? " · " + esc(it.contact) : ""}${it.from ? " · " + esc(t("depi ekran {0}", sgName(it.from))) : ""}${it.postedAt ? " · " + esc(new Date(it.postedAt).toLocaleString()) : ""}${it.type === "image" && it.text ? `<br>${esc(it.text)}` : ""}</div>` : ""}
      ${it.type === "app" ? bpFields(it) : ""}
      ${it.type === "text" ? `<textarea data-f="text" maxlength="400" rows="2" placeholder="${esc(t("Mesaj la (egz: Pote yon plat pou pataje. Tout fanmi yo envite.)"))}">${esc(it.text || "")}</textarea>
      <input type="text" data-f="lk" maxlength="120" value="${esc(it.lk || "")}" placeholder="${esc(t("Sit, telefòn oswa adrès (si ou vle)"))}">
      <div class="l1"><span class="sg-sw">${SG_COLORS.map(([c, l]) => `<button type="button" data-sgcol="${c}" title="${esc(t(l))}" style="background:${c}"${(it.color || "").toLowerCase() === c ? ' class="on"' : ""}></button>`).join("")}</span><label class="inline" title="${esc(t("Koulè"))}"><input type="color" data-f="color" value="${esc(it.color || "#e11d48")}" style="width:42px;height:32px;padding:2px"></label>
        <label class="inline" title="${esc(t("Koulè tèks la"))}">🅰 <input type="color" data-f="tc" value="${esc(it.tc || "#15161a")}" style="width:42px;height:32px;padding:2px"></label>
        <label class="inline" title="${esc(t("Koulè kat la (dèyè tèks la)"))}">▭ <input type="color" data-f="cb" value="${esc(it.cb || "#ffffff")}" style="width:42px;height:32px;padding:2px"></label>
        <input type="url" id="sgbg-${kind}-${i}" data-f="bg" value="${esc(it.bg || "")}" placeholder="${esc(t("Foto dèyè (opsyonèl)"))}" style="flex:1;min-width:140px;height:32px">
        <button class="btn small" type="button" data-upload="sgbg-${kind}-${i}">📤</button><span class="note" data-upmsg="sgbg-${kind}-${i}"></span></div>` : `<div class="sg-url">${esc(it.url)}</div>${it.type === "image" ? `<input type="text" data-f="caption" maxlength="120" value="${esc(it.caption || "")}" placeholder="${esc(t("Ti tèks anba foto a (si ou vle)"))}">` : ""}`}
      ${it.type === "image" || kind !== "z" ? `<div class="l1 sg-look">${it.type === "image" ? `<label class="inline">🖼 ${esc(t("Gwosè"))} <select data-f="fit" style="width:auto">${[["fit", "Tout foto a (fon flou)"], ["fill", "Plen ekran (koupe bò yo)"], ["stretch", "Rale pou plen ekran"]].map(([v, l]) => `<option value="${v}"${(it.fit || "fit") === v ? " selected" : ""}>${esc(t(l))}</option>`).join("")}</select></label>
        ${(it.fit || "fit") === "fit" ? `<label class="inline">${esc(t("Gwosè sou ekran an"))} <input type="range" data-f="size" min="40" max="100" step="5" value="${+it.size || 100}" style="width:120px"> <b data-szv>${+it.size || 100}%</b></label>` : ""}
        ${it.type === "image" ? `<label class="inline">🔍 ${esc(t("Zoom"))} <input type="range" data-f="zoom" min="100" max="300" step="5" value="${+it.zoom || 100}" style="width:120px"> <b data-zmv>${+it.zoom || 100}%</b></label>
        ${(+it.zoom || 100) > 100 || (it.fit || "fit") === "fill" || ((it.fit || "fit") === "fit" && (+it.size || 100) < 100) ? `<label class="inline" title="${esc(t("Ki pati foto a ki rete nan mitan ekran an"))}">↔ <input type="range" data-f="px" min="0" max="100" step="1" value="${it.px ?? 50}" style="width:90px"></label><label class="inline" title="${esc(t("Ki pati foto a ki rete nan mitan ekran an"))}">↕ <input type="range" data-f="py" min="0" max="100" step="1" value="${it.py ?? 50}" style="width:90px"></label><button class="btn small" type="button" data-zmc>${esc(t("Santre"))}</button>` : ""}` : ""}` : ""}
        ${it.type === "text" ? `<label class="inline">🅰✨ ${esc(t("Animasyon tèks la"))} <select data-f="ta" style="width:auto">${SG_TA.map(([v, l]) => `<option value="${v}"${(it.ta || "") === v ? " selected" : ""}>${esc(t(l))}</option>`).join("")}</select></label>` : ""}
        ${kind !== "z" ? `<label class="inline">✨ ${esc(t("Efè"))} <select data-f="fx" style="width:auto">${SG_FX.map(([v, l]) => `<option value="${v}"${(it.fx || "") === v ? " selected" : ""}>${esc(t(l))}</option>`).join("")}</select></label>` : ""}</div>` : ""}
      <div class="l1"><div class="sg-days" title="${esc(t("Ki jou (pa chwazi anyen = chak jou)"))}">${days}</div>
        <label class="inline">${esc(t("De"))} <input type="time" data-f="from" value="${esc(it.from || "")}"></label><label class="inline">${esc(t("a"))} <input type="time" data-f="to" value="${esc(it.to || "")}"></label></div>
      <div class="l1"><label class="inline">${esc(t("Kòmanse"))} <input type="date" data-f="startDate" value="${esc(it.startDate || "")}"></label><label class="inline">${esc(t("Fini"))} <input type="date" data-f="endDate" value="${esc(it.endDate || "")}"></label>
        ${it.type === "video" || it.type === "youtube" ? `<label class="inline"><span class="sw"><input type="checkbox" data-f="sound"${it.mute === false ? " checked" : ""}><i></i></span> ${esc(t("Son"))}</label>` : ""}</div>
    </div>
    <div class="sg-act"><button type="button" data-sgmv="-1" title="${esc(t("Monte"))}">↑</button><button type="button" data-sgmv="1" title="${esc(t("Desann"))}">↓</button><button type="button" data-sgrm title="${esc(t("Retire"))}">✕</button></div></div>`;
}
function sgRenderItems() { if (typeof sgPv !== "undefined" && sgPv.mode === "pv" && !sgPv.cur && !$("#sgPvCard").hidden) setTimeout(sgPvNext, 50);
  $("#sgItems").innerHTML = sg.items.length ? sg.items.map((it, i) => sgItemHtml(it, i, "i")).join("") : `<p class="note">${esc(t("Ekran sa a poko gen anyen. Ajoute yon imaj, yon videyo, yon paj web oswa yon lyen YouTube."))}</p>`; }
function sgRenderPosts() { $("#sgPosts").innerHTML = sg.posts.length ? sg.posts.map((it, i) => sgItemHtml(it, i, "p")).join("") : `<p class="note">${esc(t("Poko gen anons kominote."))}</p>`; }
const sgList = (k) => (k === "p" ? sg.posts : k === "b" ? bc.items : k === "z" ? sg.zone.items : k === "m" ? sgMzList() : sg.items);
const sgDirty = (k) => { if (k === "p") sg.pDirty = true; else if (k === "b") bc.dirty = true; else sg.dirty = true; if (k === "m") sgPvMulti(); };
const sgRerender = (k) => (k === "p" ? sgRenderPosts() : k === "b" ? bcRender() : k === "z" ? sgRenderZone() : k === "m" ? sgRenderMz() : (sgRenderItems(), sg.mzi === -1 && sgRenderMz()));
// ---- Plizyè zòn (2, 3, 4) ----
const SG_LAY = { h2: [[0, 0, 50, 100], [50, 0, 50, 100]], m2: [[0, 0, 70, 100], [70, 0, 30, 100]], v2: [[0, 0, 100, 76], [0, 76, 100, 24]], m3: [[0, 0, 68, 100], [68, 0, 32, 50], [68, 50, 32, 50]], g4: [[0, 0, 50, 50], [50, 0, 50, 50], [0, 50, 50, 50], [50, 50, 50, 50]], m4: [[0, 0, 70, 76], [70, 0, 30, 38], [70, 38, 30, 38], [0, 76, 100, 24]] };
function sgMzList() { if (sg.mzi === -1) return sg.items; sg.zones = sg.zones || []; while (sg.zones.length < 3) sg.zones.push({ items: [] }); return sg.zones[sg.mzi || 0].items; }
function sgLayout() { return sg.lay || "full"; }
function sgLayUi() {
  const l = sgLayout(); $$("#sgLays [data-lay]").forEach((b) => b.classList.toggle("on", b.dataset.lay === l));
  $("#sgSplit").checked = l === "split"; $("#sgSplitBox").hidden = l !== "split"; $("#sgMz").hidden = !SG_LAY[l];
  if (SG_LAY[l]) { const n = SG_LAY[l].length - 1; if (sg.mzi == null || sg.mzi >= n) sg.mzi = -1;
    $("#sgMzTabs").innerHTML = `<button type="button" data-mzi="-1" class="${sg.mzi === -1 ? "on" : ""}">${esc(t("Zòn 1 (slideshow)"))} (${sg.items.length})</button>` +
      Array.from({ length: n }, (_, i) => `<button type="button" data-mzi="${i}" class="${i === sg.mzi ? "on" : ""}">${esc(t("Zòn {0}", i + 2))} (${sgMzCount(i)})</button>`).join(""); sgRenderMz(); }
  sgPvMulti(); setTimeout(sgZWarn);
}
const sgMzCount = (i) => ((sg.zones || [])[i]?.items || []).length;
function sgRenderMz() { const box = $("#sgMzItems"); if (!box || $("#sgMz").hidden) return; const L = sgMzList(), k = sg.mzi === -1 ? "i" : "m";
  box.innerHTML = L.length ? L.map((it, i) => sgItemHtml(it, i, k)).join("") : `<p class="note">${esc(t("Zòn sa a vid. Ajoute yon foto, yon videyo, yon anons oswa yon modèl."))}</p>`;
  const tb = $(`#sgMzTabs [data-mzi="${sg.mzi}"]`); if (tb) tb.textContent = sg.mzi === -1 ? `${t("Zòn 1 (slideshow)")} (${L.length})` : `${t("Zòn {0}", sg.mzi + 2)} (${L.length})`; }
/** Preview: slideshow la nan premye rektang lan, premye atik chak zòn nan lòt yo. */
function sgPvMulti() {
  const R = SG_LAY[sgLayout()], m = $("#sgPvMedia"), box = $("#sgPvMz"); if (!m || !box) return;
  if (!R) { box.innerHTML = ""; m.style.left = m.style.top = m.style.width = m.style.height = ""; return; }
  const r = R[0]; Object.assign(m.style, { left: r[0] + "%", top: r[1] + "%", width: r[2] + "%", height: r[3] + "%" });
  box.innerHTML = R.slice(1).map((q, n) => { const it = ((sg.zones || [])[n]?.items || []).find((x) => x.on !== false);
    const inner = !it ? `<div class="mzt" style="opacity:.5">${esc(t("Zòn {0}", n + 2))}</div>` : it.type === "image" ? `<img src="${esc(it.url)}" alt="">` : it.type === "video" ? `<video src="${esc(it.url)}#t=1" muted preload="metadata" style="width:100%;height:100%;object-fit:cover"></video>`
      : it.type === "app" ? `<div class="bpr">${bpHtml(it)}</div>` : `<div class="mzt" style="background:${esc(it.color || "#12355b")}">${esc(it.title || it.text || "")}</div>`;
    return `<div style="left:${q[0]}%;top:${q[1]}%;width:${q[2]}%;height:${q[3]}%">${inner}</div>`; }).join("");
}
/** Di klèman poukisa ekran divize a pa ta parèt sou TV a. */
function sgZWarn() {
  const w = $("#sgZWarn"); if (!w) return; const s = sg.screens.find((x) => x.id === sg.cur), out = [];
  if ($("#sgSplit").checked) {
    if (!sg.zone.items.some((i) => i.on !== false)) out.push(t("⚠ Dezyèm zòn nan vid: ajoute omwen yon foto, yon videyo oswa yon tèks anba a, epi klike Sove. Toutotan li vid, TV a rete plen ekran."));
    if (s && s.appVersion && s.appVersion !== "web" && sgBuild(s.appVersion) < 5) out.push(t("⚠ TV sa a gen BenPub v{0}. Ekran divize a mande v1.5 oswa plis: klike «📲 Voye mizajou» anlè editè a.", s.appVersion));
    if (s && s.appVersion === "web") out.push(t("Sou navigatè TV a, rechaje paj la si ekran an pa divize apre 30 segonn."));
    if (sg.dirty) out.push(t("Pa bliye klike Sove."));
  }
  if ($("#sgFollow")?.value) out.push(t("Ekran sa a ap swiv yon lòt ekran: se ekran divize ekran prensipal la k ap parèt, pa sa a."));
  w.innerHTML = out.map((x) => `<div>${esc(x)}</div>`).join(""); w.hidden = !out.length;
}
function sgRenderZone() { setTimeout(sgZWarn); const box = $("#sgZItems"); if (box) box.innerHTML = sg.zone.items.length ? sg.zone.items.map((it, i) => sgItemHtml(it, i, "z")).join("") : `<p class="note">${esc(t("Ajoute imaj, videyo oswa anons tèks pou dezyèm zòn nan."))}</p>`; }
// ---- «Tout ekran yo»: anons pou tout ekran yo (broadcast) ----
let bc = { items: [], dirty: false, data: null };
function bcRender() { const box = $("#bcItems"); if (box) box.innerHTML = bc.items.length ? bc.items.map((it, i) => sgItemHtml(it, i, "b")).join("") : `<p class="note">${esc(t("Ajoute anons ki pou parèt sou tout ekran yo."))}</p>`; }
function sgNewItem(url, extra = {}) { return { id: Math.random().toString(36).slice(2, 10), type: sgGuess(url), url, title: "", durationSec: sgGuess(url) === "youtube" ? 60 : sgGuess(url) === "web" ? 30 : 10, on: true, days: [], from: "", to: "", startDate: "", endDate: "", mute: true, ...extra }; }
{
  const pane = $('main[data-pane="sg"]');
  pane.addEventListener("click", (e) => {
    const row = e.target.closest("[data-sg]"); if (row) { if (sg.dirty && row.dataset.sg !== sg.cur && !confirm(t("Ou gen chanjman ou poko sove. Kite yo?"))) return; return sgOpen(row.dataset.sg); }
    const box = e.target.closest("[data-sgi]"); if (!box) return;
    const k = box.dataset.sgk, L = sgList(k), i = +box.dataset.sgi, it = L[i]; if (!it) return;
    const cb = e.target.closest("[data-sgcol]");
    const bpc = e.target.closest("[data-bpcol]");
    if (bpc) { it.color = +bpc.dataset.bpcol; sgDirty(k); box.querySelectorAll("[data-bpcol]").forEach((x) => x.classList.toggle("on", x === bpc)); const th = box.querySelector(".bpr-th .bpr"); if (th) th.innerHTML = bpHtml(it); if (sgPv.cur === it && sgPv.mode === "pv") sgPvShow(it, true); return; }
    if (cb) { it.color = cb.dataset.sgcol; sgDirty(k); const ci = box.querySelector('[data-f="color"]'); if (ci) ci.value = it.color; box.querySelectorAll("[data-sgcol]").forEach((x) => x.classList.toggle("on", x === cb)); const th = box.querySelector(".sg-thtext"); if (th) th.style.borderTopColor = it.color; if (sgPv.cur === it && sgPv.mode === "pv") sgPvShow(it, true); return; }
    const d = e.target.closest("[data-sgday]");
    if (d) { const n = +d.dataset.sgday; it.days = (it.days || []).includes(n) ? it.days.filter((x) => x !== n) : [...(it.days || []), n].sort(); d.classList.toggle("on"); sgDirty(k); return; }
    const mv = e.target.closest("[data-sgmv]");
    if (mv) { const j = i + +mv.dataset.sgmv; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; sgDirty(k); return sgRerender(k); }
    if (e.target.closest("[data-sgrm]")) { L.splice(i, 1); sgDirty(k); return sgRerender(k); }
    if (e.target.closest("[data-zmc]")) { L[i].px = 50; L[i].py = 50; sgDirty(k); sgRerender(k); if (sgPv.mode === "pv") { sgPv.cur = L[i]; sgPvShow(L[i], true); } return; }
  });
  const onEdit = (e) => {
    const f = e.target.dataset.f, box = e.target.closest("[data-sgi]");
    if (box && f) { const k = box.dataset.sgk, it = sgList(k)[+box.dataset.sgi]; if (!it) return;
      if (f === "on") { it.on = e.target.checked; box.classList.toggle("off", !it.on); }
      else if (f === "sound") it.mute = !e.target.checked;
      else if (f === "durationSec") it.durationSec = Math.max(3, Math.min(3600, parseInt(e.target.value, 10) || 10));
      else if (f === "size") { it.size = +e.target.value; const l = box.querySelector("[data-szv]"); if (l) l.textContent = it.size + "%"; if (e.type === "change") { sgDirty(k); sgRerender(k); if (sgPv.mode === "pv") { sgPv.cur = it; sgPvShow(it, true); } return; } }
      else if (f === "zoom") { it.zoom = +e.target.value; const l = box.querySelector("[data-zmv]"); if (l) l.textContent = it.zoom + "%"; if (e.type === "change") { sgDirty(k); sgRerender(k); if (sgPv.mode === "pv") { sgPv.cur = it; sgPvShow(it, true); } return; } }
      else if (f === "px" || f === "py") it[f] = +e.target.value;
      else it[f] = e.target.value;
      if (it.type === "app" && ["body", "title", "look", "font"].includes(f)) { const th = box.querySelector(".bpr-th .bpr"); if (th) th.innerHTML = bpHtml(it); }
      if (e.type === "change" && f === "fit") { sgDirty(k); sgRerender(k); if (sgPv.cur === it && sgPv.mode === "pv") sgPvShow(it, true); return; }
      if ((f === "fx" || f === "ta") && sgPv.mode === "pv") { sgPv.cur = it; sgPvShow(it, false); return sgDirty(k); }
      if (e.type === "change" && (f === "bg" || f === "color")) { const th = box.querySelector(".sg-thtext"); if (th) { th.style.backgroundImage = it.bg ? `url('${it.bg}')` : ""; th.style.borderTopColor = it.color; } }
      if (sgPv.cur === it && sgPv.mode === "pv") sgPvShow(it, true);
      return sgDirty(k); }
    if (e.target.closest("#sgEd")) sg.dirty = true;
  };
  pane.addEventListener("input", onEdit); pane.addEventListener("change", onEdit);
  const addFrom = (inp, k, extra) => {
    const u = $(inp).value.trim(); if (!/^https?:\/\//i.test(u)) return toast(t("Kole yon lyen ki kòmanse ak http:// oswa https://, oswa chwazi yon fichye."));
    sgList(k).push(sgNewItem(u, extra)); $(inp).value = ""; sgDirty(k); sgRerender(k);
  };
  $("#sgAddItem").addEventListener("click", () => addFrom("#sgUrl", "i"));
  $("#sgZAdd").addEventListener("click", () => { const u = $("#sgZUrl").value.trim(); if (!/^https?:\/\//i.test(u)) return toast(t("Kole yon lyen ki kòmanse ak http:// oswa https://, oswa chwazi yon fichye.")); const ty = sgGuess(u);
    if (ty !== "image" && ty !== "video") return toast(t("Dezyèm zòn nan aksepte imaj, videyo ak anons tèks sèlman.")); sg.zone.items.push(sgNewItem(u)); $("#sgZUrl").value = ""; sg.dirty = true; sgRenderZone(); sgPvZone(true); });
  $("#sgZText").addEventListener("click", () => { sg.zone.items.push({ ...sgNewItem(""), type: "text", title: t("Nouvo anons"), text: "", color: "#12355b", bg: "", durationSec: 8 }); sg.dirty = true; sgRenderZone(); sgPvZone(true); });
  $("#sgZW").addEventListener("input", () => { $("#sgZWv").textContent = $("#sgZW").value + "%"; });
  const addText = (k, extra) => { sgList(k).push({ ...sgNewItem("", extra), type: "text", title: t("Nouvo anons"), text: "", color: "#c8102e", bg: "", durationSec: 12 }); sgDirty(k); sgRerender(k); };
  $("#sgAddText").addEventListener("click", () => addText("i"));
  $("#sgAddPostText").addEventListener("click", () => addText("p", { business: $("#sgPBiz").value.trim() }));
  $("#sgAddPost").addEventListener("click", () => addFrom("#sgPUrl", "p", { business: $("#sgPBiz").value.trim() }));
  // Chwa lè w ajoute yon ekran: «Sa pou l montre» (kopye yon lòt ekran) ak «Kont biznis»
  const sgCopyOpts = () => `<option value="">${esc(t("Anyen pou kounye a (m ap ajoute apre)"))}</option>` + sg.screens.map((x) => `<option value="${esc(x.id)}">${esc(t("Menm bagay ak: {0}", x.name || x.id))} (${esc(t("{0} atik", (x.items || []).length))})</option>`).join("");
  const sgAccOpts = () => `<option value="">${esc(t("Okenn kont"))}</option>` + (sgAccs || []).map((a) => `<option value="${esc(a.id)}">${esc(a.name)} · ${esc(a.code)}</option>`).join("");
  const sgFillAddSelects = () => { const c = $("#sgNewCopy"), a = $("#sgNewAcc"); if (c && !c.matches(":focus")) { const v = c.value; c.innerHTML = sgCopyOpts(); c.value = v; } if (a && !a.matches(":focus")) { const v = a.value; a.innerHTML = sgAccOpts(); a.value = v; } };
  sgAddHook = sgFillAddSelects; sgCopyOptsG = sgCopyOpts; sgAccOptsG = sgAccOpts;
  const sgAfterClaim = async (r) => { toast(r.warning || t((r.screen.items || []).length ? "Ekran an ajoute ak menm atik yo!" : "Ekran an ajoute! Ajoute sa pou l montre kounye a."), r.warning ? 6000 : 2800); sg.cur = r.screen.id; sg.dirty = false; sgPendOpen = null; await loadSg(); sgOpen(r.screen.id); sgLoadAccs(); };
  // Yon TV ki parèt nan «Nouvo TV ki ap tann»: klike «Ajoute», chwazi non an, sa pou l montre, ak kont biznis lan
  $("#sgPending").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-sgtake]");
    if (b) { sgPendOpen = sgPendOpen === b.dataset.sgtake ? null : b.dataset.sgtake; return sgRenderPending(); }
    if (e.target.closest("[data-sgpx]")) { sgPendOpen = null; return sgRenderPending(); }
    const ok = e.target.closest("[data-sgpok]"); if (!ok) return;
    const f = ok.closest(".sg-pform");
    try { ok.disabled = true; await sgAfterClaim(await api("POST", "/signage/claim", { code: sgPendOpen, name: f.querySelector("[data-pn]").value.trim(), copyFrom: f.querySelector("[data-pc]").value, account: f.querySelector("[data-pa]").value })); }
    catch (err) { ok.disabled = false; toast(err.message); }
  });
  $("#sgClaim").addEventListener("click", async () => {
    const code = $("#sgCode").value.replace(/\D/g, ""); if (code.length !== 6) return toast(t("Antre 6 chif kòd ki sou TV a."));
    try { const r = await api("POST", "/signage/claim", { code, name: $("#sgNewName").value.trim(), business: $("#sgNewBiz").value.trim(), city: $("#sgNewCity").value.trim(), copyFrom: $("#sgNewCopy").value, account: $("#sgNewAcc").value });
      ["#sgCode", "#sgNewName", "#sgNewBiz", "#sgNewCity"].forEach((x) => ($(x).value = "")); $("#sgNewCopy").value = ""; $("#sgNewAcc").value = ""; await sgAfterClaim(r); } catch (e) { toast(e.message); }
  });
  $("#sgFollow").addEventListener("change", () => { sg.dirty = true; sgFollowNote(); });
  $("#sgQr").addEventListener("change", () => { sg.dirty = true; sgPvQr(); });
  $("#sgLang").addEventListener("change", () => (sg.dirty = true));
  $("#sgH12").addEventListener("change", () => (sg.dirty = true));
  ["#sgTz", "#sgAdj"].forEach((q) => $(q).addEventListener("input", () => (sg.dirty = true)));
  $("#bkTz").addEventListener("change", () => ($("#bkTzU").checked = true));
  $("#bkH12").addEventListener("change", () => ($("#bkH12U").checked = true));
  ["#sgLogoOp", "#sgLogoSz", "#sgLogo"].forEach((q) => $(q).addEventListener("input", () => { sg.dirty = true; sgLogoUi(); }));
  $("#sgLogo").addEventListener("change", sgLogoUi);
  $("#bkLoOp").addEventListener("input", () => { $("#bkLoOpV").textContent = $("#bkLoOp").value + "%"; $("#bkLoOpU").checked = true; });
  // ---- Paj piblik pou moun poste ----
  const ppPaint = () => { $("#ppOn").checked = ppData.on !== false; $("#ppCta").value = ppData.cta || ""; $("#ppNote").value = ppData.note || ""; $("#ppLink").textContent = PP_URL(""); $("#ppOpen").href = PP_URL(""); };
  api("GET", "/signage/publicpost").then((r) => { ppData = r.publicPost || ppData; ppPaint(); sgPvQr(); }).catch(() => ppPaint());
  $("#ppCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(PP_URL("")); toast(t("Lyen an kopye!")); } catch { prompt(t("Kopye lyen an:"), PP_URL("")); } });
  $("#ppSave").addEventListener("click", async () => {
    try { const r = await api("PUT", "/signage/publicpost", { on: $("#ppOn").checked, cta: $("#ppCta").value.trim(), note: $("#ppNote").value.trim() }); ppData = r.publicPost; ppPaint(); sgPvQr(); setMsg($("#ppMsg"), "✓ Sove.", true); } catch (e) { setMsg($("#ppMsg"), e.message); }
  });
  $("#sgTkList").addEventListener("input", (e) => { const i = e.target.dataset.tki; if (i === undefined) return; tkMsgs[+i] = e.target.value; tkSync(); tkInfo(); sg.dirty = true; });
  $("#sgTkOn").addEventListener("change", tkInfo);
  // ↩ Ansyen ticker yo (istwa + kopi otomatik)
  let tkOld = [];
  $("#sgTkOld").addEventListener("toggle", async () => {
    if (!$("#sgTkOld").open || !sg.cur) return; const box = $("#sgTkOldList"); box.textContent = t("Ap chèche…");
    try { const r = await api("GET", "/signage/screens/" + encodeURIComponent(sg.cur) + "/old-tickers"); tkOld = r.tickers || [];
      box.innerHTML = tkOld.length ? tkOld.map((o, i) => `<div class="tk-old"><div><b>${esc(new Date(o.at).toLocaleString())}</b> · ${esc(o.from === "backup" ? t("kopi otomatik") : t("istwa"))} · ${esc(t("{0} mesaj", tkSplit(o.text).length))}</div><div class="tk-oldtx">${esc(tkSplit(o.text).join("  •  "))}</div><button class="btn small" type="button" data-tkold="${i}">${esc(t("Mete l nan editè a"))}</button></div>`).join("")
        : esc(t("Pa jwenn okenn ansyen ticker pou ekran sa a. (Istwa a kòmanse jodi a; kopi otomatik yo fèt yon fwa pa jou si sèvè a pèmèt li.)"));
    } catch (e) { box.textContent = e.message; }
  });
  $("#sgTkOldList").addEventListener("click", (e) => { const b = e.target.closest("[data-tkold]"); if (!b) return; const o = tkOld[+b.dataset.tkold]; if (!o) return;
    tkMsgs = tkSplit(o.text); $("#sgTkOn").checked = true; tkRender(); sg.dirty = true; $("#sgTkList").scrollIntoView({ behavior: "smooth", block: "center" });
    setMsg($("#sgEdMsg"), "Ansyen ticker a nan editè a. Klike Sove pou remete l sou TV a.", true); });
  $("#sgTkList").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.tkdel !== undefined) tkMsgs.splice(+d.tkdel, 1);
    else if (d.tkup !== undefined) { const i = +d.tkup; [tkMsgs[i - 1], tkMsgs[i]] = [tkMsgs[i], tkMsgs[i - 1]]; }
    else if (d.tkdn !== undefined) { const i = +d.tkdn; [tkMsgs[i + 1], tkMsgs[i]] = [tkMsgs[i], tkMsgs[i + 1]]; }
    else return; sg.dirty = true; tkRender(); });
  $("#sgTkAdd").addEventListener("click", () => { tkMsgs.push(""); tkRender(); sg.dirty = true; const ins = $$("#sgTkList input"); ins[ins.length - 1]?.focus(); });
  $("#sgTkSpeed").addEventListener("change", () => (sg.dirty = true));
  $("#sgSplit").addEventListener("change", () => { sg.dirty = true; sgZWarn(); });
  $("#sgLays").addEventListener("click", (e) => { const b = e.target.closest("[data-lay]"); if (!b) return; sg.lay = b.dataset.lay; sg.dirty = true; sgLayUi(); sgPvZone(true); });
  $("#sgMzTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-mzi]"); if (!b) return; sg.mzi = +b.dataset.mzi; sgLayUi(); });
  $("#sgMzAdd").addEventListener("click", () => { const u = $("#sgMzUrl").value.trim(); if (!/^https?:\/\//i.test(u)) return toast(t("Kole yon lyen ki kòmanse ak http:// oswa https://, oswa chwazi yon fichye."));
    const ty = sgGuess(u); if (sg.mzi !== -1 && ty !== "image" && ty !== "video") return toast(t("Zòn yo aksepte imaj, videyo, anons tèks ak modèl sèlman.")); sgMzList().push(sgNewItem(u)); $("#sgMzUrl").value = ""; sgDirty(sg.mzi === -1 ? "i" : "m"); if (sg.mzi === -1) sgRenderItems(); sgLayUi(); });
  $("#sgMzText").addEventListener("click", () => { sgMzList().push({ ...sgNewItem(""), type: "text", title: t("Nouvo anons"), text: "", color: "#12355b", bg: "", durationSec: 8 }); sgDirty(sg.mzi === -1 ? "i" : "m"); if (sg.mzi === -1) sgRenderItems(); sgLayUi(); });
  // ---- Tout ekran yo montre menm bagay ----
  const flRender = () => {
    const sel = $("#flLeader"), keep = sel.value;
    const followers = sg.screens.filter((x) => x.follow), leaders = [...new Set(followers.map((x) => x.follow))];
    sel.innerHTML = `<option value="">${esc(t("— Chwazi ekran prensipal la —"))}</option>` + sg.screens.map((x) => `<option value="${esc(x.id)}">${esc(x.name || x.id)}${x.business ? " · " + esc(x.business) : ""}</option>`).join("");
    sel.value = keep || (leaders.length === 1 ? leaders[0] : "");
    $("#flState").innerHTML = followers.length ? `<span class="sg-sub active">${esc(t("{0} ekran ap swiv", followers.length))}</span>` : `<span class="sg-sub none">${esc(t("Pa aktif"))}</span>`;
    $("#flMsg").innerHTML = followers.length ? leaders.map((l) => `<div class="note">🔗 ${esc(t("«{0}» → {1}", sgName(l), followers.filter((x) => x.follow === l).map((x) => x.name || x.id).join(", ")))}</div>`).join("") : "";
  };
  window.__flRender = flRender;
  $("#flApply").addEventListener("click", async () => {
    const leader = $("#flLeader").value; if (!leader) return setMsg($("#flMsg"), "Chwazi ekran prensipal la anvan.");
    if (!confirm(t("Tout lòt ekran yo ap montre menm bagay ak «{0}». Ou dakò?", sgName(leader)))) return;
    try { const r = await api("POST", "/signage/follow", { leader }); await loadSg(); flRender(); setMsg($("#flMsg"), t("✓ {0} ekran ap montre menm bagay ak «{1}» nan mwens pase 30 segonn.", r.changed, sgName(leader)), true); } catch (e) { setMsg($("#flMsg"), e.message); }
  });
  $("#flStop").addEventListener("click", async () => {
    try { const r = await api("POST", "/signage/follow", { leader: "" }); await loadSg(); flRender(); setMsg($("#flMsg"), "✓ Fini: chak ekran retounen montre pwòp lis li.", true); } catch (e) { setMsg($("#flMsg"), e.message); }
  });
  $("#sgSave").addEventListener("click", async () => {
    if (!sg.cur) return;
    // Voye SÈLMAN sa w chanje: konsa yon lòt onglè (oswa telefòn biznis la) ki gen ansyen valè pa ka efase chanjman ou yo
    const all = sgBody(), body = {};
    for (const k of Object.keys(all)) if (JSON.stringify(all[k]) !== JSON.stringify(sg.base?.[k])) body[k] = all[k];
    if (!Object.keys(body).length) { sg.dirty = false; return setMsg($("#sgEdMsg"), "Pa gen anyen pou sove: ou pa chanje anyen.", true); }
    try { setMsg($("#sgEdMsg"), "Ap sove…", true); const r = await api("PATCH", "/signage/screens/" + encodeURIComponent(sg.cur), body);
      const i = sg.screens.findIndex((x) => x.id === sg.cur); if (i >= 0) sg.screens[i] = r.screen; sg.dirty = false;
      setMsg($("#sgEdMsg"), "✓ Sove — ekran an ap mete l ajou nan mwens pase 30 segonn.", true); sgOpen(sg.cur, true); } catch (e) { setMsg($("#sgEdMsg"), e.message); }
  });
  $("#sgSavePosts").addEventListener("click", async () => {
    try { const r = await api("PUT", "/signage/posts", { posts: sg.posts }); sg.posts = r.posts || []; sg.pDirty = false; sgRenderPosts(); setMsg($("#sgPMsg"), "✓ Sove — anons yo ap parèt sou ekran kominote yo.", true); }
    catch (e) { setMsg($("#sgPMsg"), e.message); }
  });
  // Apwouve / refize yon anons kominote yon biznis voye
  $("#sgPosts").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-sgappr]"); if (!b) return; e.stopPropagation();
    const it = sg.posts[+b.closest("[data-sgi]").dataset.sgi]; if (!it) return;
    try { await api("POST", "/signage/posts/" + encodeURIComponent(it.id) + "/status", { status: b.dataset.sgappr }); it.status = b.dataset.sgappr; sgRenderPosts(); toast(t(b.dataset.sgappr === "approved" ? "Anons lan apwouve: l ap pase sou ekran kominote yo." : "Anons lan refize.")); }
    catch (err) { toast(err.message); }
  }, true);
  // ---- Kont biznis ----
  let sgAccs = [], sgPlans = [], sgTrial = 7, sgRenewOpen = null;
  async function sgLoadAccs() {
    try { const [r, p] = await Promise.all([api("GET", "/signage/accounts"), api("GET", "/signage/plans")]); sgAccs = r.accounts || []; sgPlans = p.plans || []; sgTrial = p.trialDays ?? 7; sgRenderPlans(); sgRenderAccs(); sgAddHook?.(); } catch {}
  }
  const sgMoney = (n) => "$" + (Math.round((+n || 0) * 100) / 100).toLocaleString("en-US");
  const sgDate = (ms) => (ms ? new Date(ms).toLocaleDateString(lang === "en" ? "en-US" : "fr", { day: "numeric", month: "short", year: "numeric" }) : "");
  function sgSubPill(sub) {
    if (!sub || sub.state === "none") return `<span class="sg-sub none">${esc(t("San abònman"))}</span>`;
    if (sub.state === "expired") return `<span class="sg-sub expired">${esc(t("Fini depi {0}", sgDate(sub.expiresAt)))}</span>`;
    const soon = sub.daysLeft <= 7;
    return `<span class="sg-sub ${sub.trial ? "trial" : soon ? "soon" : "active"}">${esc(sub.trial ? t("Esè gratis · {0} jou", sub.daysLeft) : soon ? t("Fini nan {0} jou", sub.daysLeft) : t("Aktif jiska {0}", sgDate(sub.expiresAt)))}</span>`;
  }
  function sgRenderPlans() {
    $("#sgAccPlan").innerHTML = sgPlans.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · ${sgMoney(p.price)}/${esc(t("ekran"))}/${esc(t("mwa"))}</option>`).join("");
    $("#sgAccTrialTx").textContent = t("Esè gratis {0} jou", sgTrial); $("#sgTrialDays").value = sgTrial;
    $("#sgPlans").innerHTML = sgPlans.map((p, i) => `<div class="sg-plan" data-pl="${i}"><input type="text" data-pf="name" value="${esc(p.name)}" maxlength="30" style="width:130px"><label class="inline note">${esc(t("Maks ekran"))} <input type="number" data-pf="screens" min="1" max="100" value="${+p.screens || 1}" style="width:70px"></label>
      <label class="inline note">${esc(t("Pri pa ekran pa mwa"))} $<input type="number" data-pf="price" min="0" step="0.01" value="${+p.price || 0}" style="width:90px"></label><label class="inline note"><span class="sw"><input type="checkbox" data-pf="community"${p.community ? " checked" : ""}><i></i></span> ${esc(t("Anons kominote"))}</label><button class="btn small" type="button" data-plrm title="${esc(t("Retire"))}">✕</button></div>`).join("");
  }
  function sgRenderAccs() {
    $("#sgAccList").innerHTML = sgAccs.length ? sgAccs.map((a) => { const pl = sgPlans.find((p) => p.id === a.sub?.plan) || sgPlans[0] || { price: 0, screens: 1 }, nsc = Math.max(1, a.screens.length), paid = (a.payments || []).reduce((n, x) => n + (+x.amount || 0), 0);
      return `<div class="sg-acc" data-acc="${esc(a.id)}"><div class="l1"><b style="flex:1">${esc(a.name)}</b>${a.phone ? `<span class="note">📞 ${esc(a.phone)}</span>` : ""}<span class="mono">${esc(a.code)}</span><span class="note">${esc(a.lastLogin ? t("dènye koneksyon: {0}", sgAgo(a.lastLogin)) : t("poko konekte"))}</span></div>
      <div class="l1">${sgSubPill(a.sub)}<select data-accplan style="width:auto;height:36px;padding:0 10px;font-size:13px">${sgPlans.map((p) => `<option value="${esc(p.id)}"${p.id === a.sub?.plan ? " selected" : ""}>${esc(p.name)} (${esc(t("maks {0} ekran", p.screens))})</option>`).join("")}</select>
        <span class="note">${esc(t("{0} × {1} ekran = {2}/mwa", sgMoney(pl.price), nsc, sgMoney(pl.price * nsc)))}</span><span style="flex:1"></span>${paid ? `<span class="note" title="${esc((a.payments || []).map((x) => sgDate(x.at) + ": " + sgMoney(x.amount) + " · " + x.months + " " + t("mwa") + (x.note ? " · " + x.note : "")).join("\n"))}">💵 ${esc(t("{0} peman · {1}", (a.payments || []).length, sgMoney(paid)))}</span>` : ""}<button class="btn small primary" type="button" data-accrenew>💵 ${esc(t("Renouvle"))}</button></div>
      ${sgRenewOpen === a.id ? `<div class="sg-renew"><b>${esc(t("Li peye pou:"))}</b><select data-rnmonths style="width:auto">${[1, 3, 6, 12].map((m) => `<option value="${m}">${m} ${esc(t("mwa"))}</option>`).join("")}</select><span class="note">${esc(t("Montan"))} $<input type="number" data-rnamount min="0" step="0.01" value="${pl.price * nsc}" style="width:100px"></span><input type="text" data-rnnote maxlength="80" placeholder="${esc(t("Nòt (egz: Zelle, kach, MonCash)"))}" style="width:200px"><button class="btn small primary" type="button" data-rnok>✓ ${esc(t("Mwen resevwa lajan an"))}</button><button class="btn small" type="button" data-rnx>${esc(t("Anile"))}</button></div>` : ""}
      <div class="l1"><span class="note">${esc(t("Ekran li ka chanje:"))}</span><span class="chips">${sg.screens.map((s) => `<button type="button" class="chip${a.screens.includes(s.id) ? " on" : ""}" data-accscr="${esc(s.id)}">${esc(s.name || s.id)}</button>`).join("") || `<span class="note">${esc(t("Ajoute yon ekran an premye."))}</span>`}</span></div>
      <div class="l1"><label class="inline note"><span class="sw"><input type="checkbox" data-accpost${a.canPost ? " checked" : ""}><i></i></span> ${esc(t("Ka voye anons kominote"))}</label><span style="flex:1"></span><button class="btn small" type="button" data-acclogin>✉️ ${esc(a.email ? a.email : t("Imèl + modpas"))}${a.hasPass ? " 🔒" : ""}</button><button class="btn small" type="button" data-accpin>🔑 ${esc(t("Nouvo PIN"))}</button><button class="btn small danger" type="button" data-accdel>${esc(t("Efase"))}</button></div></div>`; }).join("")
      : `<p class="note">${esc(t("Poko gen kont biznis."))}</p>`;
  }
  let sgAccLoaded = false; sgAccHook = () => { if (!sgAccLoaded) { sgAccLoaded = true; sgLoadAccs(); } else sgRenderAccs(); };
  function sgShowPin(a, pin) {
    const txt = t("BenPub: pou chanje anons sou ekran ou, louvri https://panel.galaxytvstick.net/benpub sou telefòn ou. Kòd: {0} · PIN: {1}", a.code, pin);
    $("#sgAccNew").hidden = false;
    $("#sgAccNew").innerHTML = `<b>${esc(a.name)}</b><span class="note">${esc(t("Bay biznis la enfòmasyon sa yo. PIN nan p ap parèt ankò."))}</span><span>${esc(t("Kòd"))}: <span class="big">${esc(a.code)}</span> · PIN: <span class="big">${esc(pin)}</span></span><span class="note">https://panel.galaxytvstick.net/benpub</span><div class="inline"><button class="btn small primary" type="button" id="sgAccCopy">📋 ${esc(t("Kopye mesaj pou biznis la"))}</button><button class="btn small" type="button" id="sgAccHide">${esc(t("Fèmen"))}</button></div>`;
    $("#sgAccCopy").onclick = () => { navigator.clipboard?.writeText(txt).then(() => toast(t("Kopye!"))).catch(() => prompt(t("Kopye mesaj pou biznis la"), txt)); };
    $("#sgAccHide").onclick = () => { $("#sgAccNew").hidden = true; $("#sgAccNew").innerHTML = ""; };
  }
  $("#sgAccAdd").addEventListener("click", async () => {
    const name = $("#sgAccName").value.trim(); if (!name) return toast(t("Ekri non biznis la."));
    const scr = sg.cur ? [sg.cur] : [];
    try { const r = await api("POST", "/signage/accounts", { name, screens: scr, phone: $("#sgAccPhone").value.trim(), email: $("#sgAccEmail").value.trim(), password: $("#sgAccPass").value, plan: $("#sgAccPlan").value, trial: $("#sgAccTrial").checked }); $("#sgAccName").value = ""; $("#sgAccPhone").value = ""; $("#sgAccEmail").value = ""; $("#sgAccPass").value = ""; sgShowPin(r.account, r.pin); sgLoadAccs(); } catch (e) { toast(e.message); }
  });
  $("#sgAccList").addEventListener("click", async (e) => {
    const box = e.target.closest("[data-acc]"); if (!box) return; const a = sgAccs.find((x) => x.id === box.dataset.acc); if (!a) return;
    const sc = e.target.closest("[data-accscr]");
    try {
      if (e.target.closest("[data-accrenew]")) { sgRenewOpen = sgRenewOpen === a.id ? null : a.id; return sgRenderAccs(); }
      if (e.target.closest("[data-rnx]")) { sgRenewOpen = null; return sgRenderAccs(); }
      if (e.target.closest("[data-rnok]")) {
        const months = +box.querySelector("[data-rnmonths]").value, amount = box.querySelector("[data-rnamount]").value, note = box.querySelector("[data-rnnote]").value.trim();
        const r = await api("POST", "/signage/accounts/" + a.id + "/renew", { months, amount, note }); Object.assign(a, r.account); sgRenewOpen = null; sgRenderAccs();
        return toast(t("✓ {0} renouvle jiska {1}.", a.name, sgDate(a.sub.expiresAt)));
      }
      if (sc) { const id = sc.dataset.accscr, screens = a.screens.includes(id) ? a.screens.filter((x) => x !== id) : [...a.screens, id]; Object.assign(a, (await api("PATCH", "/signage/accounts/" + a.id, { screens })).account); return sgRenderAccs(); }
      if (e.target.closest("[data-acclogin]")) {
        const em = prompt(t("Imèl pou «{0}» (kite l vid pou retire l):", a.name), a.email || ""); if (em === null) return;
        const pw = prompt(t("Nouvo modpas (omwen 8 karaktè). Kite l vid pou pa chanje l:"), ""); if (pw === null) return;
        try { await api("PATCH", "/signage/accounts/" + a.id, { email: em.trim(), password: pw }); toast(t("✓ Sove. Biznis la ka konekte ak imèl la ak modpas la kounye a.")); sgLoadAccs(); } catch (er) { toast(er.message); }
        return; }
      if (e.target.closest("[data-accpin]")) { if (!confirm(t("Bay «{0}» yon nouvo PIN? Ansyen an p ap mache ankò.", a.name))) return; const r = await api("POST", "/signage/accounts/" + a.id + "/pin"); return sgShowPin(a, r.pin); }
      if (e.target.closest("[data-accdel]")) { if (!confirm(t("Efase kont «{0}»? Biznis la p ap ka konekte ankò.", a.name))) return; await api("DELETE", "/signage/accounts/" + a.id); return sgLoadAccs(); }
    } catch (err) { toast(err.message); }
  });
  $("#sgAccList").addEventListener("change", async (e) => {
    const bx = e.target.closest("[data-acc]");
    if (bx && e.target.matches("[data-accplan]")) { try { const r = await api("PATCH", "/signage/accounts/" + bx.dataset.acc, { plan: e.target.value }); const a = sgAccs.find((x) => x.id === bx.dataset.acc); Object.assign(a, r.account); sgRenderAccs(); } catch (err) { toast(err.message); sgRenderAccs(); } return; }
    if (bx && e.target.matches("[data-rnmonths]")) { const a = sgAccs.find((x) => x.id === bx.dataset.acc), pl = sgPlans.find((p) => p.id === a.sub?.plan) || sgPlans[0]; bx.querySelector("[data-rnamount]").value = Math.round(pl.price * Math.max(1, a.screens.length) * +e.target.value * 100) / 100; return; }
    const box = e.target.closest("[data-acc]"); if (!box || !e.target.matches("[data-accpost]")) return;
    try { await api("PATCH", "/signage/accounts/" + box.dataset.acc, { canPost: e.target.checked }); } catch (err) { toast(err.message); }
  });
  $("#sgPlans").addEventListener("input", (e) => { const row = e.target.closest("[data-pl]"), f = e.target.dataset.pf; if (!row || !f) return; const p = sgPlans[+row.dataset.pl]; p[f] = f === "community" ? e.target.checked : f === "name" ? e.target.value : +e.target.value; });
  $("#sgPlans").addEventListener("change", (e) => { const row = e.target.closest("[data-pl]"); if (row && e.target.dataset.pf === "community") sgPlans[+row.dataset.pl].community = e.target.checked; });
  $("#sgPlans").addEventListener("click", (e) => { const row = e.target.closest("[data-pl]"); if (row && e.target.closest("[data-plrm]")) { sgPlans.splice(+row.dataset.pl, 1); sgRenderPlans(); } });
  $("#sgPlanAdd").addEventListener("click", () => { sgPlans.push({ id: "plan" + (sgPlans.length + 1) + Math.random().toString(36).slice(2, 5), name: t("Nouvo plan"), screens: 1, community: true, price: 0 }); sgRenderPlans(); });
  $("#sgPlansSave").addEventListener("click", async () => {
    try { const r = await api("PUT", "/signage/plans", { plans: sgPlans, trialDays: +$("#sgTrialDays").value || 0 }); sgPlans = r.plans; sgTrial = r.trialDays; sgRenderPlans(); sgRenderAccs(); toast(t("✓ Plan yo sove.")); } catch (e) { toast(e.message); }
  });
  const sgSendUpd = async (ids) => {
    try { const r = await api("POST", "/signage/update", ids ? { ids } : {}); toast(t("Mizajou voye bay {0} ekran ({1} sou entènèt). Yo ap tcheke l nan mwens pase 20 segonn.", r.sent, r.online)); setTimeout(loadSg, 1500); }
    catch (e) { toast(e.message); }
  };
  $("#sgUpdAll").addEventListener("click", () => sgSendUpd(null));
  $("#sgEd").addEventListener("click", (e) => { if (e.target.closest("#sgUpdOne") && sg.cur) sgSendUpd([sg.cur]); });
  $("#sgDel").addEventListener("click", async () => {
    const s = sg.screens.find((x) => x.id === sg.cur); if (!s || !confirm(t("Efase ekran «{0}»? TV a ap montre yon nouvo kòd.", s.name || s.id))) return;
    try { await api("DELETE", "/signage/screens/" + encodeURIComponent(s.id)); sg.cur = null; $("#sgEd").hidden = true; loadSg(); } catch (e) { toast(e.message); }
  });
  $("#sgCopy").addEventListener("click", async () => {
    const others = sg.screens.filter((x) => x.id !== sg.cur); if (!others.length) return toast(t("Pa gen lòt ekran."));
    if (sg.dirty) return toast(t("Sove chanjman yo an premye."));
    const pick = prompt(t("Kopye lis sa a sou ki ekran? Ekri nimewo yo (egz: 1,3) oswa «tout»:") + "\n" + others.map((x, n) => `${n + 1}. ${x.name || x.id}`).join("\n"));
    if (!pick) return; const to = /tout|all/i.test(pick) ? others.map((x) => x.id) : pick.split(/[ ,;]+/).map((n) => others[+n - 1]?.id).filter(Boolean);
    if (!to.length) return;
    try { const r = await api("POST", "/signage/screens/" + encodeURIComponent(sg.cur) + "/copy", { to }); toast(t("Lis la kopye sou {0} ekran.", r.copied)); loadSg(); } catch (e) { toast(e.message); }
  });
  setInterval(() => { if (!pane.hidden && document.visibilityState === "visible") loadSg(); }, 15000);
}
// ---- Preview BenPub: wè sa ekran an ap montre avan w voye l, oswa swiv TV a an dirèk ----
const SG_TA = [["", "Okenn (kat la parèt tou senp)"], ["slidein", "Kat la antre soti agoch"], ["pop", "Kat la parèt ak yon ti rebondi"], ["type", "Tèks la ekri poukont li"], ["rise", "Chak liy monte youn apre lòt"], ["pulse", "Kat la bat tankou yon kè"], ["shine", "Yon limyè pase sou kat la"]];
const SG_FX = [["", "Menm jan ak ekran an"], ["fade", "Fondi (fade)"], ["slide", "Glise soti adwat"], ["left", "Glise soti agoch"], ["up", "Monte soti anba"], ["down", "Desann soti anwo"], ["zoomin", "Grandi (zoom in)"], ["bounce", "Rebondi"], ["spin", "Vire antre"], ["flip", "Vire tankou yon paj (flip)"], ["blur", "Flou → klè"], ["zoom", "Zoom dousman (Ken Burns)"], ["pan", "Deplase dousman (pan)"], ["none", "Okenn"]];
const sgLabel = (it) => (it.title || "").trim() || (it.business || "").trim() || String(it.url || "").split("/").pop().slice(0, 60);
const sgActive = (it, d) => {
  if (it.on === false) return false;
  if ((it.days || []).length && !it.days.includes(d.getDay())) return false;
  const p = (n) => String(n).padStart(2, "0"), today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  if (it.startDate && today < it.startDate) return false; if (it.endDate && today > it.endDate) return false;
  if (!it.from && !it.to) return true;
  const now = `${p(d.getHours())}:${p(d.getMinutes())}`, f = it.from || "00:00", tt = it.to || "23:59";
  return f <= tt ? now >= f && now <= tt : now >= f || now <= tt;
};
const sgPv = { own: 0, comm: 0, since: 0, hist: [], pos: -1, cur: null, timer: null, playing: true, mode: "pv", left: 0, tick: null, lastTv: "" };
function sgPvLists() {
  const all = $("#sgPvAll").checked, d = new Date();
  const own = sg.items.filter((x) => x.on !== false && (all || sgActive(x, d)));
  const comm = $("#sgComm").checked ? sg.posts.filter((x) => x.on !== false && (all || sgActive(x, d))).map((x) => ({ ...x, community: true })) : [];
  return { own, comm, every: Math.max(1, parseInt($("#sgEvery").value, 10) || 3) };
}
function sgPvPick() {
  const { own, comm, every } = sgPvLists();
  if (comm.length && (!own.length || sgPv.since >= every)) { sgPv.since = 0; return comm[sgPv.comm++ % comm.length]; }
  if (own.length) { sgPv.since++; return own[sgPv.own++ % own.length]; }
  return null;
}
// Dezyèm zòn nan nan preview a (ekran divize): pwòp woulman pa l, ak efè monte / desann / fondi
let sgZ = { i: 0, timer: null };
function sgPvZone(restart) {
  const z = $("#sgPvZone"), m = $("#sgPvMedia"), on = $("#sgSplit").checked && sg.zone.items.some((x) => x.on !== false);
  const w = +$("#sgZW").value || 30, left = $("#sgZSide").value === "left";
  z.hidden = !on; z.style.width = w + "%"; z.style.left = left ? "0" : ""; z.style.right = left ? "" : "0";
  z.style.bottom = $("#sgTkOn").checked && $("#sgTk").value.trim() ? "7.5%" : "0"; // ticker a rete sou tout lajè ekran an, anba zòn nan
  m.style.left = on && left ? w + "%" : "0"; m.style.right = on && !left ? w + "%" : "0"; m.style.width = "auto";
  if (!on) { clearTimeout(sgZ.timer); z.innerHTML = ""; return; }
  if (restart || !z.firstElementChild) { clearTimeout(sgZ.timer); sgZNext(); }
}
function sgZNext() {
  clearTimeout(sgZ.timer);
  const z = $("#sgPvZone"), list = sg.zone.items.filter((x) => x.on !== false); if (!list.length || z.hidden) return;
  const it = list[sgZ.i++ % list.length], eff = $("#sgZEff").value;
  const el = document.createElement("div"); el.className = "z";
  el.innerHTML = it.type === "text" ? `<div class="zt" style="background:${it.bg ? `linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.35)),url('${esc(it.bg)}') center/cover` : esc(it.color || "#12355b")}"><h4>${esc(it.title || "")}</h4><p>${esc(it.text || "")}</p></div>`
    : it.type === "video" ? `<video src="${esc(it.url)}" autoplay muted loop playsinline></video>` : `<img src="${esc(it.url)}" alt="">`;
  const from = eff === "up" ? "translateY(100%)" : eff === "down" ? "translateY(-100%)" : "none";
  el.style.transform = from; if (eff === "fade") el.style.opacity = "0";
  const old = [...z.children]; z.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transform = "none"; el.style.opacity = "1";
    old.forEach((o) => { o.style.transform = eff === "up" ? "translateY(-100%)" : eff === "down" ? "translateY(100%)" : "none"; if (eff === "fade") o.style.opacity = "0"; setTimeout(() => o.remove(), 800); }); }));
  if (list.length > 1) sgZ.timer = setTimeout(sgZNext, Math.max(3, +it.durationSec || 8) * 1000);
}
function sgPvOverlay() {
  sgPvZone(false);
  const pv = $("#sgPv"); pv.classList.toggle("portrait", $("#sgOrient").value === "portrait");
  $("#sgPvLogo").hidden = !$("#sgLogo").checked; $("#sgPvLogo").style.opacity = +$("#sgLogoOp").value / 100; $("#sgPvLogo").style.transform = `scale(${+$("#sgLogoSz").value / 100})`; $("#sgPvLogo").style.transformOrigin = "top left";
  const tvNow = sgTvNow(), nd = tvNow, tm = $("#sgH12").value === "1" ? nd.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : nd.toLocaleTimeString("fr", { hour: "2-digit", minute: "2-digit" });
  $("#sgTzNow").textContent = t("Sou TV a: {0}", tm);
  const TVL = TV_DATE[$("#sgLang").value];
  $("#sgPvClock").textContent = [$("#sgDate").checked ? (TVL ? `${TVL.d[nd.getDay()]} ${nd.getDate()} ${TVL.m[nd.getMonth()]}` : `${t(SG_DAYS_L[nd.getDay()])} ${nd.getDate()} ${t(SG_MON[nd.getMonth()])}`) : "", $("#sgClock").checked ? tm : ""].filter(Boolean).join(" · ");
  $("#sgPvWx").textContent = $("#sgWx").checked && $("#sgCity").value.trim() ? "⛅ " + $("#sgCity").value.trim() : "";
  if (!$("#sgPvClock").textContent && !$("#sgPvWx").textContent) $("#sgPvCorner").style.display = "none"; else $("#sgPvCorner").style.display = "";
  const tk = $("#sgTkOn").checked && $("#sgTk").value.trim();
  sgPvQr();
  $("#sgPv").classList.toggle("hastk", !!tk);
  $("#sgPvTk").hidden = !tk; $("#sgPvProg").style.bottom = tk ? "7.5%" : "0"; $("#sgPvZone").style.bottom = tk ? "7.5%" : "0"; $("#sgPvTk").style.background = $("#sgTkColor").value;
  if (tk && $("#sgPvTkTxt").textContent !== $("#sgTk").value.trim()) $("#sgPvTkTxt").textContent = $("#sgTk").value.trim();
}
function sgPvShow(it, same) {
  clearTimeout(sgPv.timer); sgPv.cur = it;
  const m = $("#sgPvMedia"); m.innerHTML = ""; $("#sgPvIdle").classList.toggle("on", !it);
  if (!it) { $("#sgPvIdle").textContent = t("Ekran sa a poko gen anyen pou l montre kounye a (gade orè yo)."); $("#sgPvInfo").textContent = ""; if (sgPv.mode === "pv") sgPv.timer = setTimeout(sgPvNext, 5000); return; }
  if (it.type === "video") { m.innerHTML = `<video src="${esc(it.url)}" autoplay playsinline ${it.mute === false ? "" : "muted"}></video>`; const v = m.querySelector("video"); v.onended = () => sgPv.mode === "pv" && sgPv.playing && sgPvNext(); v.onerror = () => sgPv.mode === "pv" && (sgPv.timer = setTimeout(sgPvNext, 1500)); }
  else if (it.type === "text") { const c = it.color || "#12355b", bar = c.toLowerCase() === "#ffffff" ? "#c8102e" : c, by = it.business || $("#sgBiz").value;
    m.innerHTML = `<div class="sg-pvtext${it.bg ? " has" : ""}" style="background:${esc(c)};--c:${esc(bar)}">${it.bg ? `<img class="bg" src="${esc(it.bg)}" alt="" style="--kb:${(+it.durationSec || 10) + 8}s">` : ""}<div class="wash"></div><div class="sg-card${it.ta ? " ta-" + esc(it.ta) : ""}" style="background:${esc(it.cb || "#ffffff")};color:${esc(it.tc || "#15161a")}"><h4>${esc(it.title || "")}</h4>${it.text ? `<p>${esc(it.text)}</p>` : ""}${it.lk ? `<div class="lk">${esc(it.lk)}</div>` : ""}${by ? `<small>${esc(t("Anons pa"))} <b>${esc(by)}</b></small>` : ""}</div></div>`; }
  else if (it.type === "app") { m.innerHTML = `<div class="bpr" style="position:absolute;inset:0">${bpHtml(it)}</div>`; const box = m.firstChild;
    const tick = setInterval(() => { if (!box.isConnected) return clearInterval(tick); const h = bpHtml(it); if (box._h !== h) { if (box._h) box.classList.add("still"); box.innerHTML = h; box._h = h; } }, 1000); }
  else if (it.type === "image") m.innerHTML = `<div class="sg-pvfoto fit-${esc(it.fit || "fit")}" style="--sz:${(+it.size || 100) / 100};--zm:${(+it.zoom || 100) / 100};--ox:${it.px ?? 50}%;--oy:${it.py ?? 50}%">${(it.fit || "fit") === "fit" ? `<img class="blur" src="${esc(it.url)}" alt="">` : ""}<img class="main" src="${esc(it.url)}" alt="">${it.caption ? `<div class="cap">${esc(it.caption)}</div>` : ""}</div>`;
  else if (it.type === "youtube") m.innerHTML = `<iframe src="https://www.youtube.com/embed/${sgYt(it.url)}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&playsinline=1" allow="autoplay; encrypted-media"></iframe>`;
  else m.innerHTML = `<iframe src="${esc(it.url)}" sandbox="allow-scripts allow-same-origin"></iframe>`;
  if (it.type === "text") requestAnimationFrame(() => fitCard(m, ".sg-card"));
  const fx = it.fx || $("#sgTrans").value; if (!same && fx !== "none") { m.classList.remove(...SG_FX.map(([v]) => "fx-" + v)); void m.offsetWidth; m.classList.add("fx-" + fx); if (fx === "zoom" || fx === "pan") m.style.setProperty("--kb", (+it.durationSec || 10) + "s"); }
  if (it.community) m.insertAdjacentHTML("beforeend", `<span class="sg-pvtag">${esc(t("Anons kominote"))}${it.business ? " · " + esc(it.business) : ""}</span>`);
  sgPv.left = it.type === "video" ? 0 : +it.durationSec || 10;
  const pb = $("#sgPvProg"); pb.hidden = !$("#sgProg").checked; const pi = pb.querySelector("i"); pi.classList.remove("run"); void pi.offsetWidth;
  if (sgPv.left > 0 && sgPv.mode === "pv") { pi.style.animationDuration = sgPv.left + "s"; pi.classList.add("run"); }
  sgPvInfo();
  if (sgPv.mode === "pv" && sgPv.playing && it.type !== "video") sgPv.timer = setTimeout(sgPvNext, sgPv.left * 1000);
}
function sgPvInfo() {
  const it = sgPv.cur; if (!it) return;
  const typ = t({ image: "Imaj", video: "Videyo", web: "Paj web", youtube: "YouTube", text: "Anons tèks" }[it.type] || it.type);
  $("#sgPvInfo").textContent = `${typ} · ${sgLabel(it)}${sgPv.mode === "pv" && sgPv.left > 0 ? " · " + sgPv.left + " s" : ""}`;
}
function sgPvNext() { if (sgPv.pos < sgPv.hist.length - 1) { sgPv.pos++; return sgPvShow(sgPv.hist[sgPv.pos]); } const it = sgPvPick(); if (it) { sgPv.hist.push(it); if (sgPv.hist.length > 50) sgPv.hist.shift(); sgPv.pos = sgPv.hist.length - 1; } sgPvShow(it); }
function sgPvPrev() { if (sgPv.pos > 0) { sgPv.pos--; sgPvShow(sgPv.hist[sgPv.pos]); } }
function sgPvReset() { sgZ.i = 0; sgPvZone(true); Object.assign(sgPv, { own: 0, comm: 0, since: 0, hist: [], pos: -1 }); sgPvOverlay(); if (sgPv.mode === "pv") sgPvNext(); else sgPvFollow(true); }
/** «Swiv TV a»: montre atik TV a di l ap pase a (TV a voye non l chak 20 s). */
function sgPvFollow(force) {
  const s = sg.screens.find((x) => x.id === sg.cur); if (!s) return;
  $("#sgPvNow").textContent = s.online ? (s.nowPlaying ? t("Sou TV a: {0}", s.nowPlaying) : t("Sou entènèt")) : t("TV a pa konekte");
  if (sgPv.mode !== "tv") return;
  if (!s.online) { sgPvShow(null); $("#sgPvIdle").textContent = t("TV a pa konekte kounye a."); return; }
  if (!force && s.nowPlaying === sgPv.lastTv) return;
  sgPv.lastTv = s.nowPlaying || "";
  const all = [...(s.items || []), ...sg.posts.map((x) => ({ ...x, community: true }))];
  sgPvShow(all.find((x) => sgLabel(x) === s.nowPlaying) || null);
}
{
  $("#sgPvNext").addEventListener("click", () => { if (sgPv.mode === "tv") return; sgPvNext(); });
  $("#sgPvPrev").addEventListener("click", () => { if (sgPv.mode === "tv") return; sgPvPrev(); });
  $("#sgPvPlay").addEventListener("click", () => {
    sgPv.playing = !sgPv.playing; $("#sgPvPlay").textContent = sgPv.playing ? "⏸" : "▶";
    const v = $("#sgPvMedia video"); if (v) sgPv.playing ? v.play().catch(() => {}) : v.pause();
    clearTimeout(sgPv.timer); if (sgPv.playing && sgPv.cur && sgPv.cur.type !== "video" && sgPv.mode === "pv") sgPv.timer = setTimeout(sgPvNext, Math.max(1, sgPv.left) * 1000);
  });
  $("#sgPvMode").addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    $$("#sgPvMode button").forEach((x) => x.classList.toggle("on", x === b)); sgPv.mode = b.dataset.v;
    $("#sgPvPrev").disabled = $("#sgPvNext").disabled = $("#sgPvPlay").disabled = sgPv.mode === "tv";
    clearTimeout(sgPv.timer); sgPvReset(); if (sgPv.mode === "tv") loadSg();
  });
  $("#sgPvAll").addEventListener("change", sgPvReset);
  // Lè w chanje yon bagay nan editè a, preview a swiv touswit
  $('main[data-pane="sg"]').addEventListener("input", (e) => { if (e.target.closest("#sgEd")) sgPvOverlay(); });
  $('main[data-pane="sg"]').addEventListener("change", (e) => { if (e.target.closest("#sgEd")) sgPvOverlay(); });
  setInterval(() => {
    if ($("#sgPvCard").hidden || $('main[data-pane="sg"]').hidden) return;
    sgPvOverlay();
    if (sgPv.mode === "pv" && sgPv.playing && sgPv.left > 0) { sgPv.left--; sgPvInfo(); }
  }, 1000);
  // Swiv TV a: mande panel la chak 5 s
  setInterval(() => { if (sgPv.mode === "tv" && !$("#sgPvCard").hidden && !$('main[data-pane="sg"]').hidden && document.visibilityState === "visible") loadSg(); }, 5000);
}

// ======================= Vi: «Ekran pa ekran» / «Tout ekran yo» / «Rapò» =======================
{
  const views = { one: "#bpViewOne", all: "#bpViewAll", rep: "#bpViewRep" };
  let view = ls.get("bpView2") || "every";
  // «Tout nan yon paj»: tout seksyon yo youn anba lòt (pa defo). Onglè yo rete pou moun ki vle yon sèl pati.
  const show = (v) => { view = v === "every" || views[v] ? v : "every"; ls.set("bpView2", view);
    for (const [k, sel] of Object.entries(views)) $(sel).hidden = view !== "every" && k !== view;
    $$(".bp-vhead").forEach((h) => (h.hidden = view !== "every"));
    $$("#bpViews [data-v]").forEach((b) => b.classList.toggle("on", b.dataset.v === view));
    if (view === "all" || view === "every") { wallRender(); bcLoad(); } if (view === "rep" || view === "every") repLoad(); };
  $("#bpViews").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) show(b.dataset.v); });

  // --- Mi ekran: tout ekran yo an dirèk ---
  const thumbOf = (it) => {
    if (!it) return `<div class="wl-media wl-idle">—</div>`;
    if (it.type === "image") return `<div class="wl-media" style="background-image:url('${esc(it.url)}')"></div>`;
    if (it.type === "youtube" && sgYt(it.url)) return `<div class="wl-media" style="background-image:url('https://img.youtube.com/vi/${sgYt(it.url)}/mqdefault.jpg')"><span class="wl-ic">▶️</span></div>`;
    if (it.type === "video") return `<div class="wl-media"><video src="${esc(it.url)}#t=2" muted preload="metadata" playsinline></video><span class="wl-ic">🎬</span></div>`;
    if (it.type === "text") return `<div class="wl-media wl-text" style="background:${it.bg ? `url('${esc(it.bg)}') center/cover` : esc(it.color || "#12355b")}"><div><b>${esc(it.title || "")}</b><small>${esc((it.text || "").slice(0, 60))}</small></div></div>`;
    return `<div class="wl-media wl-idle">🌐</div>`;
  };
  window.__wallRender = () => { if (!$("#bpViewAll").hidden) wallRender(); };
  function wallRender() {
    const box = $("#wall"); if (!box) return;
    const on = sg.screens.filter((x) => x.online).length;
    $("#wallCount").textContent = t("{0} ekran · {1} sou entènèt", sg.screens.length, on);
    box.innerHTML = sg.screens.length ? sg.screens.map((s) => {
      const lead = s.follow && sg.screens.find((x) => x.id === s.follow);
      const all = [...(s.items || []), ...((lead && lead.items) || []), ...((s.zone && s.zone.items) || []), ...(sg.posts || []), ...((bc.data && bc.data.items) || [])];
      const it = s.online && s.nowPlaying ? all.find((x) => sgLabel(x) === s.nowPlaying) : null;
      return `<button type="button" class="wl${s.online ? "" : " off"}" data-wl="${esc(s.id)}">${s.online ? thumbOf(it || { type: "web" }) : `<div class="wl-media wl-idle">${esc(t("Pa konekte"))}</div>`}
        <div class="wl-cap"><span class="dot${s.online ? " ok" : ""}"></span><b>${esc(s.name || s.id)}</b><small>${esc(s.online ? (s.nowPlaying || t("sou entènèt")) : t("dènye fwa: {0}", sgAgo(s.lastSeen)))}</small></div></button>`;
    }).join("") : `<p class="note">${esc(t("Poko gen ekran."))}</p>`;
  }
  $("#wallUpd").addEventListener("click", (e) => { e.stopPropagation(); $("#sgUpdAll").click(); });
  $("#wall").addEventListener("click", (e) => { const b = e.target.closest("[data-wl]"); if (!b) return; if (view !== "every") show("one"); sgOpen(b.dataset.wl); $("#sgEd").scrollIntoView({ behavior: "smooth", block: "start" }); });
  setInterval(() => { if ((view === "all" || view === "every") && document.visibilityState === "visible") loadSg().then(wallRender); }, 5000);

  // --- Anons pou tout ekran yo ---
  const dtl = (ms) => { if (!ms) return ""; const d = new Date(ms), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  async function bcLoad() {
    if (bc.dirty) return;
    try { const r = await api("GET", "/signage/broadcast"); bc.data = r.broadcast; const b = r.broadcast || {};
      bc.items = (b.items || []).map((x) => ({ ...x })); $("#bcOn").checked = !!b.on; $("#bcMode").value = b.mode || "mix";
      $("#bcStart").value = dtl(b.start); $("#bcEnd").value = dtl(b.end); bcState(r.active, r.why); bcRender(); } catch (e) { toast(e.message); }
  }
  const BC_WHY = { off: "Li etenn: limen l epi klike Sove.", empty: "Pa gen anons nan lis la: ajoute omwen youn.", badRange: "Dat «Fini» an dwe apre dat «Kòmanse» a.",
    ended: "Dat «Fini» an pase deja: chanje l oswa efase l.", later: "L ap kòmanse nan dat «Kòmanse» a." };
  const bcState = (active, why) => { $("#bcState").innerHTML = active ? `<span class="sg-sub active">${esc(t("Ap pase kounye a"))}</span>` : `<span class="sg-sub ${why === "later" ? "trial" : "none"}">${esc(t(why === "later" ? "Pwograme" : "Pa aktif"))}</span>${why && BC_WHY[why] ? ` <span class="note">${esc(t(BC_WHY[why]))}</span>` : ""}`; };
  $("#bcAddUrl").addEventListener("click", () => { const u = $("#bcUrl").value.trim(); if (!/^https?:\/\//i.test(u)) return toast(t("Kole yon lyen ki kòmanse ak http:// oswa https://, oswa chwazi yon fichye.")); bc.items.push(sgNewItem(u)); $("#bcUrl").value = ""; bc.dirty = true; bcRender(); });
  // ---- Galri: modèl pa kalite biznis ak aplikasyon ----
  { const G = $("#bpGal"); let tab = "m", tgt = "i", shown = 48, list = [];
    const all = () => {
      if (!BPOK()) return [];
      if (tab === "m") { const D = window.DESEN || [[0, 0, 0]]; return (window.MODELES || []).map(([c, kind, title, body, color, look], n) => ({ c, n: title, s: { kind, title, body, color: color ?? D[n % D.length][0], look: look ?? D[n % D.length][1], font: D[n % D.length][2] } })).filter((x) => BPR.AP[x.s.kind]); }
      const D = window.DESEN || [[1, 0, 0]];
      return Object.entries(BPR.AP).filter(([k, a]) => a[5]).map(([k, a], n) => ({ c: a[1], n: a[0], d: a[2], s: { kind: k, title: a[3] || "", body: a[4] || "", color: D[n % D.length][0], look: D[n % D.length][1], font: D[n % D.length][2] } }));
    };
    const draw = () => {
      const cat = $("#bpGalCat").value, q = $("#bpGalQ").value.trim().toLowerCase();
      list = all().filter((x) => (!cat || x.c === cat) && (!q || (x.n + " " + (x.s.title || "") + " " + (x.c || "")).toLowerCase().includes(q)));
      $("#bpGalN").textContent = t("{0} chwa. Klike sou youn pou w ajoute l, epi chanje tèks la jan w vle.", list.length);
      $("#bpGalG").innerHTML = list.slice(0, shown).map((x, i) => `<button type="button" class="bp-card" data-bpi="${i}" title="${esc(x.d || "")}"><div class="bpr">${bpHtml(x.s)}</div><span>${esc(x.n)}${tab === "m" ? " · " + esc(x.c) : ""}</span></button>`).join("");
      $("#bpGalMore").hidden = list.length <= shown;
    };
    const cats = () => { const c = [...new Set(all().map((x) => x.c))]; $("#bpGalCat").innerHTML = `<option value="">${esc(t(tab === "m" ? "Tout kalite biznis" : "Tout gwoup"))}</option>` + c.map((x) => `<option>${esc(x)}</option>`).join(""); };
    document.addEventListener("click", (e) => { const b = e.target.closest("[data-bpgal]"); if (!b) return;
      if (!BPOK()) return toast(t("Motè modèl yo poko chaje. Rechaje paj la."));
      tgt = b.dataset.bpgal; shown = 48; cats(); draw(); G.showModal ? G.showModal() : G.setAttribute("open", ""); });
    $("#bpGalX").addEventListener("click", () => G.close());
    $("#bpGalTab").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (!b) return; tab = b.dataset.t; $$("#bpGalTab button").forEach((x) => x.classList.toggle("on", x === b)); shown = 48; $("#bpGalQ").value = ""; cats(); draw(); });
    $("#bpGalCat").addEventListener("change", () => { shown = 48; draw(); }); $("#bpGalQ").addEventListener("input", () => { shown = 48; draw(); });
    $("#bpGalMore").addEventListener("click", () => { shown += 48; draw(); });
    $("#bpGalG").addEventListener("click", (e) => { const c = e.target.closest("[data-bpi]"); if (!c) return; const x = list[+c.dataset.bpi]; if (!x) return;
      const it = { ...sgNewItem(""), type: "app", url: "", kind: x.s.kind, title: x.s.title, body: x.s.body, color: x.s.color, look: x.s.look, font: x.s.font, durationSec: 10 };
      if (tgt === "b") { bc.items.push(it); bc.dirty = true; bcRender(); } else if (tgt === "m") { sgMzList().push(it); sgDirty(sg.mzi === -1 ? "i" : "m"); if (sg.mzi === -1) sgRenderItems(); sgLayUi(); } else { sgList("i").push(it); sgDirty("i"); sgRerender("i"); }
      G.close(); toast(t("Ajoute! Chanje tèks la, epi klike Sove.")); });
  }
  $("#bcAddText").addEventListener("click", () => { bc.items.push({ ...sgNewItem(""), type: "text", title: t("Nouvo anons"), text: "", color: "#c8102e", bg: "", durationSec: 12 }); bc.dirty = true; bcRender(); });
  $("#bcSave").addEventListener("click", async () => {
    const toIso = (v) => (v ? new Date(v).toISOString() : "");
    const st = $("#bcStart").value ? new Date($("#bcStart").value).getTime() : 0, en = $("#bcEnd").value ? new Date($("#bcEnd").value).getTime() : 0;
    if ($("#bcOn").checked && !bc.items.length) return setMsg($("#bcMsg"), "Pa gen anons nan lis la: ajoute omwen youn.");
    if (en && st && en <= st) return setMsg($("#bcMsg"), "Dat «Fini» an dwe apre dat «Kòmanse» a.");
    if ($("#bcOn").checked && en && en < Date.now()) return setMsg($("#bcMsg"), "Dat «Fini» an pase deja: chanje l oswa efase l.");
    try { const r = await api("PUT", "/signage/broadcast", { on: $("#bcOn").checked, mode: $("#bcMode").value, items: bc.items, start: toIso($("#bcStart").value), end: toIso($("#bcEnd").value) });
      bc.dirty = false; bc.data = r.broadcast; bcState(r.active, r.why); setMsg($("#bcMsg"), r.active ? "✓ Sove — tout ekran yo ap montre l nan mwens pase 30 segonn." : r.why === "later" ? "✓ Sove — l ap kòmanse nan dat «Kòmanse» a." : "✓ Sove.", true); } catch (e) { setMsg($("#bcMsg"), e.message); }
  });
  $("#bcStop").addEventListener("click", async () => { $("#bcOn").checked = false; $("#bcSave").click(); });
  ["#bcOn", "#bcMode", "#bcStart", "#bcEnd"].forEach((x) => $(x).addEventListener("change", () => (bc.dirty = true)));
  $("#bcBox").addEventListener("click", (e) => { const c = e.target.closest("[data-bcclr]"); if (!c) return; $("#" + c.dataset.bcclr).value = ""; bc.dirty = true; });
  $("#bcBox").addEventListener("input", (e) => { if (e.target.closest("[data-sgi]")) bc.dirty = true; });

  // --- Chanje tout ekran yo an menm tan ---
  $("#bkApply").addEventListener("click", async () => {
    const set = {}, use = (id) => $("#" + id).checked;
    if (use("bkTkU") && $("#bkTkOn").checked && !$("#bkTk").value.trim()) return setMsg($("#bkMsg"), "Ticker a vid: ekri omwen yon mesaj, oswa retire tik «Ticker» la pou w pa efase ticker ekran yo.");
    if (use("bkTkU")) set.ticker = { on: $("#bkTkOn").checked, text: $("#bkTk").value.trim(), speed: +$("#bkTkSpeed").value, color: $("#bkTkColor").value };
    if (use("bkTrU")) set.transition = $("#bkTr").value;
    if (use("bkLgU")) set.lang = $("#bkLg").value;
    if (use("bkH12U")) set.h12 = $("#bkH12").value === "1";
    if (use("bkTzU")) set.tz = $("#bkTz").value;
    if (use("bkLoOpU")) set.logoOp = +$("#bkLoOp").value;
    for (const [u, k, id] of [["bkClU", "clock", "bkCl"], ["bkWxU", "weather", "bkWx"], ["bkLoU", "logo", "bkLo"], ["bkDaU", "date", "bkDa"], ["bkPrU", "progress", "bkPr"]]) if (use(u)) set[k] = $("#" + id).checked;
    if (use("bkCoU")) set.community = { on: $("#bkCo").checked, every: parseInt($("#bkEvery").value, 10) || 3 };
    if (!Object.keys(set).length) return toast(t("Chwazi omwen yon bagay pou chanje."));
    if (!confirm(t("Chanje sa yo sou tout {0} ekran yo?", sg.screens.length))) return;
    try { const r = await api("POST", "/signage/bulk", { set }); setMsg($("#bkMsg"), t("✓ Chanje sou {0} ekran.", r.changed), true); loadSg(); } catch (e) { setMsg($("#bkMsg"), e.message); }
  });
  // Kat «Chanje tout ekran yo» montre reglaj ekran yo genyen kounye a (sa ki pi komen an), pa valè pa defo
  let bkFilled = false;
  window.__bkFill = () => {
    if (bkFilled || !sg.screens.length || $("#bkBox").contains(document.activeElement) || $$("#bkBox [data-use]").some((u) => u.checked)) return; bkFilled = true;
    const common = (f) => { const c = {}; for (const x of sg.screens) { const v = JSON.stringify(f(x)); c[v] = (c[v] || 0) + 1; } return JSON.parse(Object.keys(c).sort((a, b) => c[b] - c[a])[0]); };
    $("#bkTr").value = common((x) => x.transition || "fade");
    $("#bkLg").value = common((x) => x.lang || ""); $("#bkH12").value = common((x) => (x.h12 ? "1" : "0")); $("#bkTz").value = common((x) => x.tz || "");
    $("#bkLoOp").value = common((x) => x.logoOp ?? 92); $("#bkLoOpV").textContent = $("#bkLoOp").value + "%";
    for (const [k, id, def] of [["clock", "bkCl", true], ["weather", "bkWx", false], ["logo", "bkLo", true], ["date", "bkDa", true], ["progress", "bkPr", true]]) $("#" + id).checked = common((x) => (x[k] === undefined ? def : !!x[k]));
    $("#bkCo").checked = common((x) => x.community?.on !== false); $("#bkEvery").value = common((x) => x.community?.every || 3);
  };
  // Ticker «tout ekran yo»: menm editè mesaj yo
  { let m = [""]; const tick = () => { $("#bkTkU").checked = true; };
    const sync = () => { $("#bkTk").value = m.map((x) => x.trim()).filter(Boolean).join(TK_SEP); };
    const render = () => { if (!m.length) m = [""]; $("#bkTkList").innerHTML = m.map((x, i) => `<div class="tk-row"><span class="n">${i + 1}</span><input type="text" maxlength="200" data-bki="${i}" value="${esc(x)}" placeholder="${esc(t("Egz: 🍔 Spesyal jodi a: 2 burger pou $10"))}">
      <button class="btn small" type="button" data-bkup="${i}"${i ? "" : " disabled"}>↑</button><button class="btn small" type="button" data-bkdn="${i}"${i < m.length - 1 ? "" : " disabled"}>↓</button><button class="btn small" type="button" data-bkdel="${i}">✕</button></div>`).join(""); sync(); };
    render();
    // Mete ticker ekran yo deja genyen an (sa ki pi komen an) nan lis la, pou w ka modifye l olye rekòmanse
    let filled = false;
    window.__bkTkFill = () => { if (filled || $("#bkTkU").checked || m.some((x) => x.trim())) return; const cnt = {};
      for (const sc of sg.screens) { const tx = sc.ticker?.text; if (tx) cnt[tx] = (cnt[tx] || 0) + 1; }
      const best = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]; if (!best) return; filled = true;
      const sc = sg.screens.find((x) => x.ticker?.text === best); m = tkSplit(best); render();
      $("#bkTkOn").checked = sc.ticker.on !== false; $("#bkTkColor").value = sc.ticker.color || "#d4a017"; const sp = +(sc.ticker.speed || 5); $("#bkTkSpeed").value = sp <= 3 ? "3" : sp >= 8 ? "8" : "5"; };
    $("#bkTkList").addEventListener("input", (e) => { const i = e.target.dataset.bki; if (i === undefined) return; m[+i] = e.target.value; sync(); tick(); });
    $("#bkTkList").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
      if (d.bkdel !== undefined) m.splice(+d.bkdel, 1); else if (d.bkup !== undefined) { const i = +d.bkup; [m[i - 1], m[i]] = [m[i], m[i - 1]]; }
      else if (d.bkdn !== undefined) { const i = +d.bkdn; [m[i + 1], m[i]] = [m[i], m[i + 1]]; } else return; render(); tick(); });
    $("#bkTkAdd").addEventListener("click", () => { m.push(""); render(); tick(); const ins = $$("#bkTkList input"); ins[ins.length - 1]?.focus(); });
  }
  $("#bkBox").addEventListener("change", (e) => { const row = e.target.closest(".bk-row"); if (row && !e.target.matches("[data-use]")) { const u = row.querySelector("[data-use]"); if (u) u.checked = true; } });
  $("#bkBox").addEventListener("input", (e) => { const row = e.target.closest(".bk-row"); if (row && !e.target.matches("[data-use]")) { const u = row.querySelector("[data-use]"); if (u) u.checked = true; } });

  // --- Rapò ---
  let rep = null;
  async function repLoad() {
    try { rep = await api("GET", "/signage/report?days=" + $("#repDays").value); repRender(); } catch (e) { toast(e.message); }
  }
  const hm = (m) => (m >= 60 ? t("{0} è {1} min", Math.floor(m / 60), m % 60) : t("{0} min", m));
  function repRender() {
    if (!rep) return;
    $("#repScreens").innerHTML = `<table class="rep"><thead><tr><th>${esc(t("Ekran"))}</th><th>${esc(t("Biznis"))}</th><th>${esc(t("Sou entènèt"))}</th><th>%</th><th>${esc(t("Sa ki pase plis"))}</th></tr></thead><tbody>` +
      rep.screens.map((s) => `<tr><td><span class="dot${s.online ? " ok" : ""}" style="display:inline-block;margin-right:6px"></span>${esc(s.name || s.id)}</td><td>${esc(s.business || "")}</td><td>${esc(hm(s.mins))}</td>
        <td><div class="rep-bar"><i style="width:${s.pct}%"></i></div>${s.pct}%</td><td>${s.plays.slice(0, 5).map((p) => `${esc(p.label)} <b>×${p.n}</b>`).join(" · ") || "—"}</td></tr>`).join("") + "</tbody></table>";
    $("#repComm").innerHTML = rep.community.length ? `<table class="rep"><thead><tr><th>${esc(t("Anons"))}</th><th>${esc(t("Biznis"))}</th><th>${esc(t("Fwa li pase"))}</th><th>${esc(t("Sou konbyen ekran"))}</th></tr></thead><tbody>` +
      rep.community.map((c) => `<tr><td>${esc(c.label)}</td><td>${esc(c.by)}</td><td><b>${c.n}</b></td><td>${c.screens}</td></tr>`).join("") + "</tbody></table>" : `<p class="note">${esc(t("Pa gen anons kominote ki pase nan peryòd sa a."))}</p>`;
  }
  $("#repDays").addEventListener("change", repLoad);
  $("#repCsv").addEventListener("click", () => {
    if (!rep) return; const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Screen", "Business", "Online minutes", "Online %", "Item", "Plays"]];
    for (const s of rep.screens) { if (!s.plays.length) rows.push([s.name, s.business, s.mins, s.pct, "", ""]); for (const p of s.plays) rows.push([s.name, s.business, s.mins, s.pct, p.label, p.n]); }
    const blob = new Blob([rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `benpub-rapo-${rep.days}j.csv` }); document.body.appendChild(a); a.click(); a.remove();
  });
  show(view);
}

// Chak seksyon gen yon bouton pou ouvri l oswa kache l (navigatè a sonje chwa a)
{
  const KEY = "sgFold", pane = $('main[data-pane="sg"]');
  let st = {}; try { st = JSON.parse(ls.get(KEY) || "{}") || {}; } catch {}
  const save = () => ls.set(KEY, JSON.stringify(st));
  const items = [];
  const add = (box, head, key, defCol) => {
    head.classList.add("tkfoldhead");
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "gxfold"; btn.innerHTML = "<i>▾</i>";
    const set = (col) => { box.classList.toggle("tkcol", col); btn.title = t(col ? "Ouvri seksyon an" : "Kache seksyon an"); st[key] = col ? 1 : 0; };
    btn.addEventListener("click", () => { set(!box.classList.contains("tkcol")); save(); });
    head.appendChild(btn); items.push(set); set(key in st ? !!st[key] : defCol);
  };
  pane.querySelectorAll("#sgEd .sgsec").forEach((sec, i) => { const head = sec.querySelector(":scope > .sgsec-h"); if (head) add(sec, head, "s" + i, false); });
  pane.querySelectorAll(".card:not(#sgEd)").forEach((card, i) => { const head = card.querySelector(":scope > .cardhead"); if (head) add(card, head, "c" + i, false); });
  pane.addEventListener("click", (e) => { const b = e.target.closest("[data-tkfoldall]"); if (!b) return; const col = b.dataset.tkfoldall === "1"; items.forEach((f) => f(col)); save(); });
}

// Lang + demaraj
$("#bpLang").value = DICT[lang] || lang === "ht" ? lang : "en";
$("#bpLang").addEventListener("change", (e) => { lang = e.target.value; ls.set("galaxy_lang", lang); translateStatic(document.body); loadSg(); });
translateStatic(document.body);
if (!token) needLogin(); else loadSg();
})();
