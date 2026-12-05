/* Xception — «traer posts de una cuenta»: el que scrollea (content script de x.com, instagram.com y tiktok.com).
   Dos papeles:
   1. En cualquier perfil: el botón ⇣ al lado del X+ de la cuenta. Abre un aviso corto y, si confirmás, le pide
      al trabajador en segundo plano (harvest-bg.js) que abra la ventana aparte.
   2. En la pestaña de esa ventana: baja la página a paso humano (cada 3 a 7 s, con variación), junta lo que el
      oído (hv-hook.js) lee de las respuestas y se lo pasa al trabajador. Si la página se traba, pide entrar con
      la cuenta, muestra un captcha o la ventana queda tapada, lo dice y espera: nada de eso lo resuelve solo. */
(() => {
if (window.__xcpHarvest) return;
window.__xcpHarvest = true;
const HOST = location.hostname;
const SITE = /(^|\.)(x|twitter)\.com$/.test(HOST) ? "x" : /(^|\.)instagram\.com$/.test(HOST) ? "ig" : /(^|\.)tiktok\.com$/.test(HOST) ? "tt" : "";
if (!SITE) return;
const HV_KEY = "xception-harvest";
const send = (m) => chrome.runtime.sendMessage(m).catch(() => null);
const jit = (ms) => Math.round(ms * (0.8 + Math.random() * 0.55));
const ready = (fn) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn());
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NET = { x: "X", ig: "Instagram", tt: "TikTok" };

/* ══════════ ¿esta pestaña es la de la ventana de Xception? ══════════
   El oído (hv-hook.js) solo se instala si la pestaña ya estaba marcada al empezar a cargar. La primera vez
   que la ventana carga, se marca y se recarga: desde ahí oye todo, y tus pestañas de siempre nunca lo tienen */
const MARKED = (() => { try { return sessionStorage.getItem("xcp-hv") === "1"; } catch (e) { return false; } })();
let job = null, pend = [];
addEventListener("message", (e) => {
  if (e.source !== window || !e.data || e.data.__xcpHv !== 1) return;
  if (job) onData(e.data); else if (pend) pend.push(e.data);
});
send({ type: "xcp-hv-who" }).then((r) => {
  if (r && r.job) {
    if (!MARKED) { try { sessionStorage.setItem("xcp-hv", "1"); location.reload(); return; } catch (e) { } }
    job = r.job;
    const q = pend; pend = null;
    ready(() => { banner(); for (const d of q) onData(d); if (SITE === "ig") igFirstPage(); if (job.state === "running") loop(); else banner(job.why); });
  } else {
    job = false; pend = null;
    try { sessionStorage.removeItem("xcp-hv"); } catch (e) { }
    ready(buttons);
  }
});
chrome.runtime.onMessage.addListener((m) => {
  if (!m || m.type !== "xcp-hv-cmd") return;
  if (m.op === "ask") { const b = document.querySelector(".xcp-hv-btn"); if (b) ask(b); return; }
  if (!job) return;
  if (m.job) Object.assign(job, m.job);
  if (m.op === "go") { job.state = "running"; banner(); if (m.nudge) nudge(); loop(); }
  if (m.op === "stop" || m.op === "wait" || m.op === "done") { stopLoop(); job.state = m.op === "done" ? "done" : m.op === "wait" ? "waiting" : "paused"; if (m.op === "done") try { sessionStorage.removeItem("xcp-hv"); } catch (e) { } }
  if (m.text) banner(m.text);
});

/* ══════════ el recorrido ══════════ */
let timer = 0, running = false, lastData = 0, gotAny = false, endAt = 0, trouble = "", rl = null, total = 0;
function loop() {
  if (running) return;
  running = true; lastData = Date.now(); endAt = 0; gotAny = gotAny || false;
  next(1500);
}
function stopLoop() { running = false; clearTimeout(timer); }
function next(ms) { clearTimeout(timer); timer = setTimeout(tick, ms); }
function step(why, extra) { if (!running) return; stopLoop(); send({ type: "xcp-hv-step", why, ...(extra || {}) }); }
// la ventana vuelve a verse: sigue en el acto (con la ventana tapada, los relojes de la página casi no corren)
document.addEventListener("visibilitychange", () => { if (running && !document.hidden) next(800); });

async function tick() {
  if (!running) return;
  const t = troubleNow();
  if (t === "limit") return step("limit", { reset: rl && rl.rem === 0 && rl.reset ? rl.reset * 1000 : 0 });
  if (t) {
    if (t !== trouble) { trouble = t; send({ type: "xcp-hv-trouble", kind: t }); banner(TROUBLE[t] || ""); }
    lastData = Date.now();   // esperar a una persona no cuenta como página trabada
    return next(t === "hidden" ? 5000 : 3000);
  }
  if (trouble) { trouble = ""; lastData = Date.now(); await send({ type: "xcp-hv-fine" }); banner(); }
  if (SITE === "x" && !/^\/search/.test(location.pathname)) { send({ type: "xcp-hv-step", why: "noresp" }); return stopLoop(); }   // te fuiste de la búsqueda
  scrollDown();
  const r = await send({ type: "xcp-hv-ping" });
  if (r && r.stop) { stopLoop(); return; }
  if (r && r.pace) job.pace = r.pace;
  if (r && r.label) bannerCount(r.label);
  const pace = job.pace || 4000, quiet = Date.now() - lastData;
  if (SITE === "x") {
    if (endAt && Date.now() - endAt > 1.6 * pace) return step("end");          // la búsqueda dijo «no hay más» y no llegó nada después
    if (quiet > 7 * pace) return step(gotAny ? "end" : "noresp");
  } else if (quiet > 10 * pace) return step(gotAny ? "stall" : "noresp");
  next(jit(pace));
}
function onData(d) {
  if (!d || d.kind !== SITE || !job) return;
  lastData = Date.now();
  if (d.rl) rl = d.rl;
  if (d.error) {
    if (!running) return;
    if (d.error === 401) { trouble = "login"; send({ type: "xcp-hv-trouble", kind: "login" }); banner(TROUBLE.login); return; }
    return step("limit", { reset: rl && rl.reset ? rl.reset * 1000 : 0 });
  }
  if (d.items && d.items.length) {
    gotAny = true; endAt = 0;
    send({ type: "xcp-hv-data", items: d.items, total: total || (total = totalNow()) }).then((r) => {
      if (!r) return;
      if (r.idle) { stopLoop(); return; }
      if (r.label) bannerCount(r.label);
      if (r.stop) step("known");
    });
  }
  if (d.end) { if (SITE === "x") endAt = Date.now(); else setTimeout(() => step("end"), 600); }   // que la última tanda llegue antes
  // X da 50 búsquedas cada 15 minutos y dice cuántas quedan: con la última usada, se espera a que se renueve
  if (SITE === "x" && rl && rl.rem === 0) setTimeout(() => step("quota", { reset: rl.reset * 1000 }), 600);
}

/* bajar: como apretar Fin. La página de TikTok a veces scrollea adentro de una caja: se busca la que crece */
function scroller() {
  const de = document.scrollingElement || document.documentElement;
  if (de.scrollHeight > innerHeight + 80) return de;
  let best = null, area = 0;
  for (const el of document.querySelectorAll("main, div")) {
    if (el.scrollHeight <= el.clientHeight + 80 || el.clientHeight < 200) continue;
    const oy = getComputedStyle(el).overflowY; if (oy !== "auto" && oy !== "scroll") continue;
    const a = el.clientWidth * el.clientHeight; if (a > area) { area = a; best = el; }
  }
  return best || de;
}
function scrollDown() {
  const sc = scroller();
  sc.scrollTop = sc.scrollHeight;
  if (sc === document.scrollingElement || sc === document.documentElement) window.scrollTo(0, sc.scrollHeight);
}
function nudge() {
  const sc = scroller();
  sc.scrollTop = Math.max(0, sc.scrollTop - 1600);
  setTimeout(scrollDown, 700);
}

/* lo que necesita a una persona (o que frenó) */
const TROUBLE = {
  hidden: "Esta ventana quedó tapada o minimizada y así la página no carga. Dejala a la vista, aunque sea chica: sigue sola.",
  login: SITE === "x" ? "Entrá a X con tu cuenta acá. Después sigue sola." : SITE === "ig" ? "Entrá a Instagram con tu cuenta acá (solo para traer posts). Después sigue sola." : "Entrá a TikTok con tu cuenta acá. Después sigue sola.",
  captcha: "TikTok pide un captcha: resolvelo vos acá. Cuando desaparezca, sigue sola.",
};
const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 20 && getComputedStyle(el).visibility !== "hidden"; };
function troubleNow() {
  if (document.hidden) return "hidden";
  const btnText = (root, re) => root && [...root.querySelectorAll('button,[role="button"]')].some((b) => re.test((b.innerText || "").trim()));
  if (SITE === "x") {
    if (/^\/(i\/flow\/(login|signup)|login|account\/access)/.test(location.pathname)) return "login";
    if (btnText(document.querySelector("main"), /^(reintentar|retry|volver a intentar|try again)$/i)) return "limit";   // «Algo salió mal»
  } else if (SITE === "ig") {
    if (/^\/(accounts\/login|challenge|accounts\/suspended)/.test(location.pathname)) return "login";
    // sin sesión: el formulario, o el botón «Entrar» a la vista sin el de mensajes (que solo tiene quien entró)
    if (document.querySelector('input[name="password"]') || ([...document.querySelectorAll('a[href^="/accounts/login"]')].some(visible) && !document.querySelector('a[href^="/direct/"]'))) return "login";
    const dlg = [...document.querySelectorAll('[role="dialog"]')].map((d) => d.innerText || "").join(" ");
    if (/espera unos minutos|please wait a few minutes|try again later|vuelve a intentarlo más tarde/i.test(dlg)) return "limit";
  } else {
    const c = document.querySelector('#captcha-verify-container-main-page, #captcha_container, .captcha-verify-container, .captcha_verify_container, [class*="captcha-verify"], [id^="captcha-verify"]');
    if (visible(c)) return "captcha";
  }
  return "";
}

/* cuántos posts dice tener el perfil (para mostrar «de ~N»; X no lo dice para posts sin respuestas) */
function parseCount(s) {
  const m = String(s || "").match(/([\d.,]+)\s*(mil|k|m|mill\.?)?/i); if (!m) return 0;
  let n = m[1];
  n = /^\d{1,3}([.,]\d{3})+$/.test(n) ? Number(n.replace(/[.,]/g, "")) : Number(n.replace(",", "."));
  const u = (m[2] || "").toLowerCase();
  return Math.round(n * (u === "mil" || u === "k" ? 1e3 : u.startsWith("m") && u !== "mil" ? 1e6 : 1)) || 0;
}
function totalNow() {
  try {
    if (SITE === "ig") {
      const h = document.querySelector("header"), t = (h && h.innerText) || "";
      const m = t.match(/([\d.,]+\s*(?:mil|k|m|mill\.?)?)\s*(?:publicaciones|publicación|posts?)\b/i);
      return m ? parseCount(m[1]) : 0;
    }
    if (SITE === "tt") {
      const s = document.getElementById("__UNIVERSAL_DATA_FOR_REHYDRATION__");
      const d = s && JSON.parse(s.textContent), u = d && d.__DEFAULT_SCOPE__ && d.__DEFAULT_SCOPE__["webapp.user-detail"];
      const ui = u && u.userInfo, h = profileHandle();
      if (ui && ui.user && h && String(ui.user.uniqueId || "").toLowerCase() === h.toLowerCase()) return Number(ui.stats && ui.stats.videoCount) || 0;
    }
  } catch (e) { }
  return 0;
}
/* Instagram: la primera tanda de la grilla puede venir escrita en la página (no como respuesta aparte) */
function igFirstPage() {
  for (const s of document.querySelectorAll('script[type="application/json"]')) {
    const t = s.textContent || "";
    if (t.indexOf("xdt_api__v1__feed__user_timeline_graphql_connection") < 0) continue;
    try {
      let c = null;
      (function find(o, d) {
        if (c || !o || typeof o !== "object" || d > 60) return;
        if (o.xdt_api__v1__feed__user_timeline_graphql_connection) { c = o.xdt_api__v1__feed__user_timeline_graphql_connection; return; }
        for (const k in o) find(o[k], d + 1);
      })(JSON.parse(t), 0);
      if (c && Array.isArray(c.edges)) {
        const items = c.edges.map((e) => e && e.node).filter((n) => n && n.code).map((n) => ({ code: n.code, user: (n.user && n.user.username) || "", when: n.taken_at ? n.taken_at * 1000 : 0,
          cap: (n.caption && n.caption.text) || "", reel: n.product_type === "clips", ar: n.original_width && n.original_height ? Math.round(n.original_width / n.original_height * 1000) / 1000 : 0,
          pinned: !!(n.timeline_pinned_user_ids && n.timeline_pinned_user_ids.length) }));
        onData({ kind: "ig", items, end: !(c.page_info && c.page_info.has_next_page) });
        return;
      }
    } catch (e) { }
  }
}

/* ══════════ la franja de arriba, en la ventana de Xception ══════════ */
let bar = null;
function banner(text) {
  if (!document.body) return;
  if (!bar) {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:calc(100vw - 16px)";
    const sh = host.attachShadow({ mode: "open" });
    sh.innerHTML = `<style>
      .b{box-sizing:border-box;display:flex;flex-direction:column;gap:4px;padding:9px 14px 10px;border-radius:10px;background:rgba(10,11,13,.94);color:#EEF0F3;
         border:1px solid rgba(205,210,218,.28);box-shadow:0 10px 30px -10px rgba(0,0,0,.8);font:500 13px/1.4 system-ui,sans-serif;min-width:260px}
      .r{display:flex;align-items:center;gap:10px}.t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .n{color:#A4A9B2;font-variant-numeric:tabular-nums;white-space:nowrap}.w{color:#F5C08A;font-size:12.5px;white-space:normal}.w:empty{display:none}
      button{all:unset;cursor:pointer;width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;color:#CDD2DA}
      button:hover{background:rgba(238,240,243,.08);color:#fff}svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.4}</style>
      <div class="b"><div class="r"><span class="t"></span><span class="n"></span>
      <button class="p" title="Pausar (sigue desde acá con ▶ en el ícono de Xception)"><svg viewBox="0 0 16 16"><path d="M5.5 3.5v9M10.5 3.5v9"/></svg></button></div>
      <div class="w"></div></div>`;
    sh.querySelector(".p").onclick = () => job && send({ type: "xcp-hv-ctl", id: job.id, op: "pause" });
    document.body.appendChild(host);
    bar = sh;
  }
  bar.querySelector(".t").textContent = `⇣ Xception trae los posts de @${job.handle} → «${job.col}»`;
  bar.querySelector(".w").textContent = text || "";
  if (job.label) bannerCount(job.label);
}
function bannerCount(label) { if (job) job.label = label; if (bar) bar.querySelector(".n").textContent = label; }

/* ══════════ el botón ⇣ en los perfiles ══════════ */
function profileHandle() {
  const p = location.pathname;
  const m = SITE === "x" ? p.match(/^\/([A-Za-z0-9_]{1,20})(?:\/|$)/) : SITE === "ig" ? p.match(/^\/([\w.]{1,30})\/?/) : p.match(/^\/@([\w.\-]{1,40})/);
  return m ? m[1] : "";
}
// lo que el X+ de la cuenta ya sabe leer del perfil (nombre, bio, foto), si está a mano
function profileData() {
  try { const f = SITE === "x" ? (typeof profileInfo === "function" ? profileInfo : null) : window.__xcpProfile; const i = f && f(); if (i) return i; } catch (e) { }
  return null;
}
function joinedX() {
  const MES = { ene: 0, jan: 0, feb: 1, mar: 2, abr: 3, apr: 3, may: 4, jun: 5, jul: 6, ago: 7, aug: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11, dec: 11 };
  const t = ((document.querySelector("main") || document.body).innerText || "").slice(0, 20000);
  // «Se unió en marzo de 2015», «Te uniste el agosto de 2021» (así lo escribe X hoy), «Joined March 2015»
  const m = t.match(/(?:Se unió|Te uniste|Joined)\s+(?:en\s+|el\s+)?([A-Za-zÁÉÍÓÚáéíóúñ]+)(?:\s+de)?\s+(\d{4})/i);
  if (!m) return 0;
  const mi = MES[m[1].slice(0, 3).toLowerCase()];
  return mi === undefined ? Date.UTC(+m[2], 0, 1) : Date.UTC(+m[2], mi, 1);
}
let hvJobs = [], autoAsk = /(^|#)xcp-traer\b/.test(location.hash), asked = false;
async function loadJobs() { try { const s = (await chrome.storage.local.get(HV_KEY))[HV_KEY]; hvJobs = (s && s.jobs) || []; } catch (e) { hvJobs = []; } }
const jobOf = (key) => { const m = key.match(/^acc_(x|ig|tt)_(.+)$/); return m ? hvJobs.find((j) => j.id === m[1] + ":" + m[2]) : null; };
const short = (n) => (n >= 1e4 ? Math.round(n / 1e3) + "k" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k" : String(n));
function paint(b) {
  const j = jobOf(b.dataset.key || "");
  const act = j && ["running", "waiting", "human", "queued"].includes(j.state);
  b.textContent = act ? (j.state === "human" ? "! " : j.state === "queued" ? "… " : "⇣ ") + short(j.found || 0) : j && j.state === "paused" ? "⏸ " + short(j.found || 0) : j && j.state === "done" ? "✓ posts" : "⇣ posts";
  b.title = act ? `Trayendo sus posts: ${j.found || 0} nuevos${j.why ? " — " + j.why : ""}` : j && j.state === "done" ? `Ya trajiste sus posts (${j.found} nuevos la última vez). Tocá para traer los nuevos`
    : j && j.state === "paused" ? "En pausa: tocá para seguir" : "Traer todos sus posts a Xception";
}
function buttons() {
  const css = document.createElement("style");
  // en Instagram, el aspecto del X+ sin su clase (ig.js repinta todo lo que la tenga como si fuera el X+ de un post)
  css.textContent = `.xcp-hv-btn{margin-left:8px!important}.xcp-btn.xcp-hv-btn:not(.xcp-hvig):not(.xcp-ttp){height:36px;padding:0 14px;font-size:13px}
.xcp-hvig{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;align-self:center;height:28px;padding:0 10px;border:1.5px solid currentColor;border-radius:999px;color:inherit;
  font:700 12px/1 system-ui,sans-serif;letter-spacing:.02em;cursor:pointer;white-space:nowrap;opacity:.92}.xcp-hvig:hover{opacity:1;filter:brightness(1.2)}`;
  (document.head || document.documentElement).appendChild(css);
  let q = false;
  const place = () => {
    q = false;
    for (const acc of document.querySelectorAll(".xcp-acc-btn")) {
      const key = acc.dataset.key || "";
      if (!key.startsWith("acc_" + SITE + "_")) continue;
      let b = acc.nextElementSibling;
      if (b && b.classList.contains("xcp-hv-btn")) { if (b.dataset.key !== key) { b.dataset.key = key; paint(b); } continue; }
      document.querySelectorAll(".xcp-hv-btn").forEach((x) => x.remove());   // el perfil anterior
      b = document.createElement("button");
      b.type = "button";
      b.className = SITE === "ig" ? "xcp-btn xcp-hvig xcp-hv-btn" : acc.className.replace(/\b(xcp-acc-btn|xcp-on)\b/g, "").replace(/\s+/g, " ").trim() + " xcp-hv-btn";
      b.dataset.key = key;
      b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); ask(b); });
      acc.after(b);
      paint(b);
      if (autoAsk && !asked) { asked = true; setTimeout(() => ask(b), 500); }
    }
  };
  loadJobs().then(() => { place(); document.querySelectorAll(".xcp-hv-btn").forEach(paint); });
  new MutationObserver(() => { if (!q) { q = true; requestAnimationFrame(place); } }).observe(document.documentElement, { childList: true, subtree: true });
  chrome.storage.onChanged.addListener((ch) => { if (ch[HV_KEY]) { hvJobs = (ch[HV_KEY].newValue && ch[HV_KEY].newValue.jobs) || []; document.querySelectorAll(".xcp-hv-btn").forEach(paint); } });
}

/* el aviso antes de empezar: qué va a pasar y dónde va a quedar */
let pop = null;
function closePop() { if (pop) { pop.remove(); pop = null; document.removeEventListener("mousedown", outside, true); } }
function outside(e) { if (pop && !e.composedPath().includes(pop)) closePop(); }
async function ask(b) {
  closePop();
  await loadJobs();
  const handle = (profileData() || {}).handle || profileHandle();
  if (!handle) return;
  const j = jobOf(b.dataset.key || "");
  const col = "@" + handle + (SITE === "x" ? "" : SITE === "ig" ? " · ig" : " · tiktok");
  const act = j && ["running", "waiting", "human", "queued"].includes(j.state);
  const done = j && j.state === "done", paused = j && (j.state === "paused" || j.state === "error");
  const host = document.createElement("div");
  const r = b.getBoundingClientRect();
  host.style.cssText = `position:fixed;z-index:2147483647;top:${Math.min(innerHeight - 260, r.bottom + 8)}px;left:${Math.max(8, Math.min(innerWidth - 348, r.left))}px`;
  const sh = host.attachShadow({ mode: "open" });
  const what = act ? `Trayendo: <b>${j.found || 0}</b> nuevos${j.why ? `<div class="w">${esc(j.why)}</div>` : ""}`
    : paused ? `En pausa con <b>${j.found || 0}</b> traídos.${j.why ? `<div class="w">${esc(j.why)}</div>` : ""}`
    : done ? `La última vez trajo <b>${j.found || 0}</b>. Ahora trae solo lo publicado desde entonces.`
    : SITE === "x" ? "Todo lo que publicó (sin respuestas ni reposts), del más nuevo al más viejo."
    : "Todo lo que hay en su perfil, del más nuevo al más viejo.";
  sh.innerHTML = `<style>
    .p{box-sizing:border-box;width:340px;padding:14px 16px 14px;border-radius:10px;background:rgba(10,11,13,.97);color:#EEF0F3;border:1px solid rgba(205,210,218,.3);
       box-shadow:0 18px 40px -14px rgba(0,0,0,.9);font:13px/1.5 system-ui,sans-serif}
    h3{margin:0 0 6px;font:600 14px/1.3 system-ui,sans-serif}.d{color:#C3C8CF}.d b{color:#fff}.w{color:#F5C08A;margin-top:4px}
    .f{color:#A4A9B2;font-size:12px;margin-top:8px}.c{display:inline-block;border:1px solid rgba(232,234,240,.55);border-radius:999px;padding:0 8px;color:#E8EAF0}
    .a{display:flex;gap:8px;margin-top:12px;align-items:center}button{all:unset;box-sizing:border-box;cursor:pointer;border-radius:6px;padding:7px 12px;font:600 12.5px system-ui,sans-serif}
    .go{border:1px solid rgba(238,240,243,.55);color:#fff}.go:hover{background:rgba(238,240,243,.08)}.x{color:#A4A9B2}.x:hover{color:#fff}
    .full{color:#A4A9B2;font-weight:500;text-decoration:underline;text-underline-offset:3px;margin-left:auto;padding:7px 2px}.full:hover{color:#fff}</style>
    <div class="p"><h3>Traer los posts de @${esc(handle)} · ${NET[SITE]}</h3>
      <div class="d">${what}</div>
      <div class="f">Van a la colección <span class="c">${esc(col)}</span> y la cuenta queda en Cuentas.
        ${act ? "" : `Se abre una ventana aparte que va a paso humano: dejala a la vista (puede ser chica). Si ${NET[SITE]} frena, espera y sigue sola.`}${SITE === "x" && !act ? " En X tenés que estar con tu cuenta; si tenés «ocultar contenido sensible» en la búsqueda, esos posts no salen." : ""}${SITE === "ig" && !act ? " En Instagram usa tu sesión, solo para esto." : ""}</div>
      <div class="a">${act ? `<button class="go" data-op="focus">Ver la ventana</button><button class="x" data-op="pause">Pausar</button>`
        : paused ? `<button class="go" data-op="resume">Seguir</button><button class="x" data-op="close">Ahora no</button><button class="full" data-op="full">empezar de cero</button>`
        : `<button class="go" data-op="start">${done ? "Traer lo nuevo" : "Traer todo"}</button><button class="x" data-op="close">Ahora no</button>${done ? `<button class="full" data-op="full">todo de nuevo</button>` : ""}`}</div></div>`;
  sh.querySelectorAll("button").forEach((x) => x.addEventListener("click", async () => {
    const op = x.dataset.op;
    if (op === "close") return closePop();
    if (op === "focus" || op === "pause" || op === "resume") { send({ type: "xcp-hv-ctl", id: j.id, op }); return closePop(); }
    const info = profileData() || {};
    const r2 = await send({ type: "xcp-hv-start", site: SITE, handle, full: op === "full",
      info: { name: info.name || "", bio: info.bio || "", ...(SITE === "x" && info.avatar ? { avatar: info.avatar } : {}) },
      total: totalNow(), joined: SITE === "x" ? joinedX() : 0 });
    closePop();
    if (r2 && r2.error) { b.textContent = "✕ " + r2.error; setTimeout(() => paint(b), 2500); }
  }));
  document.body.appendChild(host);
  pop = host;
  setTimeout(() => document.addEventListener("mousedown", outside, true), 0);
  host.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
}
})();
