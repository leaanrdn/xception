/* Xception — «traer posts de una cuenta»: el que maneja los trabajos (corre dentro de background.js).
   Un trabajo = una cuenta de una red. Corre uno a la vez, en una ventana aparte que abre él mismo; los demás
   esperan en fila. Lo que se trae va a la colección «@cuenta» (Instagram: «@cuenta · ig», TikTok: «@cuenta ·
   tiktok») y la cuenta queda en Cuentas, con la marca de qué se trajo y hasta cuándo (para traer después solo
   lo nuevo).
   Cómo recorre cada red:
   · X: no hay un «todo» que se pueda scrollear, así que busca from:cuenta por tramos de fechas, del más nuevo
     al más viejo. Si X corta un tramo antes de llegar al principio, sigue el mismo tramo desde el día del
     último post que mostró. Tramos sin nada: el siguiente es el doble de largo (hasta 4 años), así una cuenta
     que estuvo callada años no cuesta cientos de búsquedas. Termina en la fecha en que se creó la cuenta
     (o en marzo de 2006, el primer tweet).
   · Instagram y TikTok: el perfil, de arriba hacia abajo, hasta que la página dice que no hay más.
   Frenos: si la red frena (límite, «algo salió mal»), espera 2, 5, 10, 15… minutos y sigue donde estaba; cada
   frenada hace el paso un poco más lento. Si pide algo que tiene que hacer una persona (entrar con la cuenta,
   un captcha, que la ventana se vea), avisa y espera. */
const HV_KEY = "xception-harvest", HV_BUF = "xcp-hv-buf";
const HV_DAY = 864e5, HV_FIRST = "2006-03-21";
const HV_PACE = { x: 3200, ig: 5200, tt: 3800 };          // ms entre bajadas (con variación, la pone harvest.js)
const HV_WAIT = [2, 5, 10, 15, 15, 20, 30, 30];           // minutos de espera tras cada frenada seguida
const HV_ACTIVE = ["running", "waiting", "human"];
const hvDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const hvMs = (d) => Date.parse(d + "T00:00:00Z");
const hvAdd = (d, n) => hvDay(hvMs(d) + n * HV_DAY);
const HV_NET = { x: "", ig: " · ig", tt: " · tiktok" };
const HV_PLAT = { x: "x", ig: "instagram", tt: "tiktok" };
const HV_SITE = { x: "x.com", ig: "instagram.com", tt: "tiktok.com" };
const hvProfile = (site, h) => site === "x" ? `https://x.com/${h}` : site === "ig" ? `https://www.instagram.com/${h}/` : `https://www.tiktok.com/@${h}`;
const hvSearch = (j) => "https://x.com/search?q=" + encodeURIComponent(`from:${j.handle} since:${j.since} until:${j.until} -filter:replies -filter:nativeretweets`) + "&src=typed_query&f=live";
const hvUrl = (j) => (j.site === "x" ? hvSearch(j) : hvProfile(j.site, j.handle));
const hvShort = (n) => (n >= 1e4 ? Math.round(n / 1e3) + "k" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k" : String(n));

/* todo lo que toca el estado pasa de a uno, en orden de llegada */
let hvQ = Promise.resolve();
function hvDo(fn) { const p = hvQ.then(() => fn()); hvQ = p.catch((e) => console.warn("xcp-hv", e)); return p; }
async function hvState() { const s = (await chrome.storage.local.get(HV_KEY))[HV_KEY]; return s && Array.isArray(s.jobs) ? s : { jobs: [] }; }
async function hvPut(st) {
  st.jobs = st.jobs.filter((j) => HV_ACTIVE.includes(j.state) || j.state === "queued" || j.state === "paused" || Date.now() - (j.updated || 0) < 30 * HV_DAY).slice(-30);
  await chrome.storage.local.set({ [HV_KEY]: st });
  hvBadge(st);
}
// el número del ícono es de esto mientras haya un trabajo; después se borra (salvo el «!» de una captura que falló)
async function hvBadge(st) {
  const a = st.jobs.find((j) => HV_ACTIVE.includes(j.state));
  try {
    const mine = (await chrome.storage.session.get("xcp-hv-badge"))["xcp-hv-badge"];
    if (!a) { if (mine) { await chrome.storage.session.remove("xcp-hv-badge"); if ((await chrome.action.getBadgeText({})) === mine) await chrome.action.setBadgeText({ text: "" }); } return; }
    const text = a.state === "human" ? "!" : hvShort(a.found || 0);
    await chrome.storage.session.set({ "xcp-hv-badge": text });
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color: a.state === "human" ? "#e06c6c" : a.state === "waiting" ? "#F5A63F" : "#3A4A5C" });
  } catch (e) { }
}

/* ── lo traído espera en la memoria de la sesión y se escribe de a tandas: escribir la lista entera por cada
   página de 12 posts trabaría todo. Si el trabajador se duerme, la tanda sigue ahí ── */
async function hvBufGet() { try { return (await chrome.storage.session.get(HV_BUF))[HV_BUF] || { recs: [], at: 0 }; } catch (e) { return { recs: [], at: 0 }; } }
async function hvBufSet(b) { await chrome.storage.session.set({ [HV_BUF]: b }); }
// qué hay ya en la colección del trabajo (para no contar dos veces y para saber cuándo empieza lo ya traído)
let hvIdx = null;
async function hvIndex(j) {
  if (hvIdx && hvIdx.col === j.col) return hvIdx.map;
  const items = (await chrome.storage.local.get("xception-items"))["xception-items"] || [];
  const m = new Map();
  for (const i of items) m.set(keyOf(i), (i.collections || []).includes(j.col));
  for (const r of (await hvBufGet()).recs) if (r.__col === j.col) m.set(keyOf(r), true);
  hvIdx = { col: j.col, map: m };
  return m;
}

/* ── un post, como lo guarda la extensión (el mismo formato que el X+) ── */
function hvRecord(j, it) {
  if (j.site === "x") {
    if (!it.id || String(it.handle || "").toLowerCase() !== j.handle.toLowerCase()) return null;   // un anuncio, otra cuenta
    const user = { name: it.name || it.handle, screen_name: it.handle };
    if (it.avatar) user.profile_image_url_https = it.avatar;
    // la copia (texto y links de sus fotos) es la que muestra la app si el post se borra
    const snapshot = { text: it.text || "", user, photos: (it.photos || []).slice(0, 4) };
    if (it.when) snapshot.created_at = new Date(it.when).toISOString();
    if (it.video && it.video.poster) snapshot.video = { poster: it.video.poster };
    return { handle: it.handle, statusId: it.id, url: `https://x.com/${it.handle}/status/${it.id}`, ...(it.when ? { posted: it.when } : {}), snapshot, via: "cuenta" };
  }
  if (j.site === "ig") {
    if (!it.code) return null;
    const user = it.user || j.handle, cap = String(it.cap || "").trim();
    // de Instagram, como siempre: el link y el texto; la app lo muestra con el reproductor de Instagram
    return { kind: "link", id: "lnk_ig_" + it.code, url: `https://www.instagram.com/${it.reel ? "reel" : "p"}/${it.code}/`, provider: "instagram", vid: it.code,
      site: "instagram.com", handle: user, title: cap ? cap.slice(0, 1000) : "Post de @" + user, ...(it.reel ? { vertical: true } : {}), ...(it.ar ? { ar: it.ar } : {}),
      ...(it.when ? { posted: it.when } : {}), via: "cuenta" };
  }
  if (!it.id) return null;
  const user = it.user || j.handle, desc = String(it.desc || "").trim();
  return { kind: "link", id: "lnk_tt_" + it.id, url: `https://www.tiktok.com/@${user}/${it.photo ? "photo" : "video"}/${it.id}`, provider: "tiktok", vid: it.id,
    site: "tiktok.com", handle: user, title: desc ? desc.slice(0, 1000) : "Video de @" + user, vertical: true, ...(it.when ? { posted: it.when } : {}), via: "cuenta" };
}

/* ── la cuenta, en Cuentas, con la marca de lo traído ── */
function hvAccount(items, at, j, cols) {
  let n = at.get(j.acc), a = n === undefined ? null : items[n];
  if (!a) {
    a = { kind: "account", id: j.acc, url: hvProfile(j.site, j.handle), platform: HV_PLAT[j.site], site: HV_SITE[j.site], handle: j.handle,
      name: (j.info && j.info.name) || j.handle, collections: ["Cuentas"], tags: [], note: "", savedAt: Date.now() };
    if (j.info && j.info.bio) a.bio = String(j.info.bio).slice(0, 600);
    if (j.site === "x" && j.info && j.info.avatar) a.avatar = j.info.avatar;   // de Instagram y TikTok, sin foto (no se puede / vence)
    items.push(a); at.set(j.acc, items.length - 1); cols.add("Cuentas");
  } else if (!(a.collections || []).some((c) => c === "Cuentas" || c.startsWith("Cuentas/"))) a.collections = ["Cuentas", ...(a.collections || [])];
  let total = 0; for (const i of items) if (i.kind !== "account" && (i.collections || []).includes(j.col)) total++;
  const prev = a.harvest || {};
  a.harvest = { col: j.col, n: total, at: Date.now(), state: j.state === "done" ? "done" : prev.state === "done" ? "done" : "partial",
    newest: Math.max(prev.newest || 0, j.newest || 0), ...(j.state === "done" || prev.oldest ? { oldest: Math.min(prev.oldest || Infinity, j.oldest || Infinity) } : {}) };
  if (!isFinite(a.harvest.oldest)) delete a.harvest.oldest;
}
async function hvFlush(jobs) {
  const buf = await hvBufGet();
  const touched = (jobs || []).filter(Boolean);
  if (!buf.recs.length && !touched.length) return;
  const s = await chrome.storage.local.get(["xception-items", "xception-known-collections", "xception-col-colors", "xception-col-recent"]);
  const items = s["xception-items"] || [], at = new Map(items.map((i, n) => [keyOf(i), n]));
  const cols = new Set(s["xception-known-collections"] || []), colors = { ...(s["xception-col-colors"] || {}) }, recent = { ...(s["xception-col-recent"] || {}) };
  const now = Date.now();
  for (const r0 of buf.recs) {
    const { __col: col, ...r } = r0, n = at.get(keyOf(r));
    if (n === undefined) { items.push({ ...r, collections: [col], tags: [], note: "", savedAt: r.savedAt || now }); at.set(keyOf(r), items.length - 1); }
    else {
      // ya estaba guardado (con el X+, en otra colección): se suma a esta y se completa lo que le faltaba; lo tuyo no se toca
      const it = items[n];
      if (!(it.collections || []).includes(col)) it.collections = [...(it.collections || []), col];
      if (r.posted && !it.posted) it.posted = r.posted;
      if (r.snapshot && !it.snapshot) it.snapshot = r.snapshot;
      if (it.kind === "link") {
        if (r.handle && (!it.handle || it.handle === it.site)) it.handle = r.handle;
        if (r.title && !/^(Post|Video) de /.test(r.title) && (!it.title || /^(Post|Video) de /.test(it.title))) it.title = r.title;
        if (r.ar && !it.ar) it.ar = r.ar;
      }
    }
    cols.add(col); if (!colors[col]) colors[col] = "white"; recent[col] = now;
  }
  for (const j of touched) { cols.add(j.col); if (!colors[j.col]) colors[j.col] = "white"; hvAccount(items, at, j, cols); }
  await chrome.storage.local.set({ "xception-items": items, "xception-known-collections": [...cols].sort(), "xception-col-colors": colors, "xception-col-recent": recent });
  await hvBufSet({ recs: [], at: now });
}
let hvLastFlush = 0;
async function hvMaybeFlush(j, force) {
  const buf = await hvBufGet();
  // con muchos guardados, cada escritura pesa más: las tandas se espacian solas
  const every = Math.max(40e3, Math.min(150e3, (hvIdx ? hvIdx.map.size : 0) * 6));
  if (force || buf.recs.length >= 150 || (buf.recs.length && Date.now() - hvLastFlush > every)) { hvLastFlush = Date.now(); await hvFlush([j]); }
}

/* ── la ventana ── */
async function hvTell(j, cmd) { if (!j.tabId) return false; try { await chrome.tabs.sendMessage(j.tabId, { type: "xcp-hv-cmd", ...cmd }); return true; } catch (e) { return false; } }
async function hvGo(j, url) {
  if (j.tabId) { try { await chrome.tabs.update(j.tabId, { url }); return; } catch (e) { j.tabId = null; } }
  let geo = {};
  try {   // a la derecha de la ventana en la que estás, angosta: tiene que verse (si queda tapada, la página no carga)
    const w = await chrome.windows.getLastFocused();
    if (w && w.width) { const W = Math.min(620, Math.max(480, Math.round(w.width * 0.36))); geo = { left: w.left + w.width - W, top: w.top, width: W, height: w.height }; }
  } catch (e) { }
  let win;
  try { win = await chrome.windows.create({ url, focused: true, type: "normal", ...geo }); }
  catch (e) { win = await chrome.windows.create({ url, focused: true, type: "normal" }); }   // esa posición cae fuera de la pantalla: donde Chrome quiera
  j.winId = win.id; j.tabId = win.tabs && win.tabs[0] ? win.tabs[0].id : null;
}
function hvTick() { chrome.alarms.create("xcp-hv-tick", { periodInMinutes: 1 }); }

/* ── empezar ── */
async function hvStart(m) {
  const st = await hvState();
  const site = m.site, handle = String(m.handle || "").replace(/^@/, "");
  if (!HV_PLAT[site] || !/^[\w.\-]{1,40}$/.test(handle)) return { error: "No reconozco la cuenta" };
  const id = site + ":" + handle.toLowerCase();
  let j = st.jobs.find((x) => x.id === id);
  if (j && (HV_ACTIVE.includes(j.state) || j.state === "queued")) {
    if (j.winId) try { await chrome.windows.update(j.winId, { focused: true }); } catch (e) { }
    return { ok: true, already: true };
  }
  // en pausa o frenado del todo: sigue desde donde iba (no empieza de cero)
  if (j && (j.state === "paused" || j.state === "error") && !m.full) return hvCtl({ id, op: "resume" });
  // ¿ya se trajo antes? entonces solo lo nuevo (salvo que pidas todo de nuevo)
  const items = (await chrome.storage.local.get("xception-items"))["xception-items"] || [];
  const accId = "acc_" + site + "_" + handle.toLowerCase();
  const acc = items.find((i) => i.kind === "account" && i.id === accId);
  const prev = acc && acc.harvest && acc.harvest.state === "done" && acc.harvest.newest ? acc.harvest : null;
  const incremental = !!prev && !m.full;
  const now = Date.now();
  j = { id, site, handle, col: "@" + handle + HV_NET[site], acc: accId, info: m.info || {}, state: "queued", why: "",
    created: now, updated: now, t0: now, seq: 0, found: 0, known: 0, total: Number(m.total) || 0, fails: 0, pace: HV_PACE[site],
    incremental, knownRun: 0, newest: 0, oldest: 0, tabId: null, winId: null, lastData: 0, lastPing: 0 };
  if (site === "x") {
    let floor = HV_FIRST;
    if (m.joined && m.joined > hvMs(HV_FIRST)) floor = hvAdd(hvDay(m.joined), -2);
    if (incremental) floor = hvAdd(hvDay(prev.newest), -2);
    j.floor = floor; j.until = hvAdd(hvDay(now), 1); j.since = hvAdd(j.until, -60);
    if (j.since < floor) j.since = floor;
    j.span = 60; j.empty = 0; j.cont = 0; j.winNew = 0; j.segN = 0; j.segNew = 0; j.segOld = 0;
  }
  st.jobs = st.jobs.filter((x) => x.id !== id);
  st.jobs.push(j);
  await hvPut(st);
  hvTick();
  await hvNext(st);
  return { ok: true, queued: j.state === "queued" };
}
// si no hay ninguno corriendo, arranca el primero de la fila
async function hvNext(st) {
  if (st.jobs.some((j) => HV_ACTIVE.includes(j.state))) return;
  const j = st.jobs.find((x) => x.state === "queued"); if (!j) return;
  j.state = "running"; j.why = ""; j.updated = Date.now(); j.lastData = j.lastPing = Date.now();
  await hvGo(j, hvUrl(j));
  await hvPut(st);
}
async function hvFinish(st, j, state, why) {
  j.state = state; j.why = why || ""; j.updated = j.finished = Date.now(); j.retryAt = 0;
  await hvFlush([j]);
  hvIdx = null;
  await hvPut(st);
  const text = state === "done" ? `✓ Listo: ${j.found} ${j.found === 1 ? "post nuevo" : "posts nuevos"} en «${j.col}»` : why;
  await hvTell(j, { op: "done", text });
  // la ventana la abrió Xception: se cierra sola un rato después (si sigue en esa red)
  if (state === "done" && j.tabId) {
    const tab = j.tabId;
    setTimeout(async () => { try { const t = await chrome.tabs.get(tab); if (new RegExp(HV_SITE[j.site].replace(".", "\\.")).test(t.url || "")) await chrome.tabs.remove(tab); } catch (e) { } }, 7000);
  }
  j.tabId = null; j.winId = null;
  await hvPut(st);
  await hvNext(st);
}

/* ── X: el tramo siguiente (o el mismo, desde donde cortó) ── */
async function hvNextWindow(st, j) {
  const segN = j.segN, segNew = j.segNew, oldest = j.segOld;
  j.segN = j.segNew = 0; j.segOld = 0;
  if (segN >= 10 && segNew > 0 && oldest && hvDay(oldest) > j.since && j.cont < 40) {
    j.until = hvAdd(hvDay(oldest), 1); j.cont++;   // X cortó el tramo: sigue desde el día del último post visto
  } else {
    if (j.since <= j.floor) return hvFinish(st, j, "done");
    const had = j.winNew; j.winNew = 0; j.cont = 0;
    j.empty = had ? 0 : (j.empty || 0) + 1;
    j.span = had ? (had > 400 ? 30 : 60) : Math.min(60 * 2 ** j.empty, 1460);
    j.until = hvAdd(j.since, 1);            // un día de solapamiento: lo repetido no se cuenta dos veces
    j.since = hvAdd(j.until, -j.span);
    if (j.since < j.floor) j.since = j.floor;
  }
  j.updated = Date.now();
  await hvPut(st);
  await hvGo(j, hvSearch(j));
}
/* ── frenó: espera y sigue ── */
// soft: el cupo normal de X (no es una frenada: no cuenta como falla ni hace el paso más lento)
async function hvWait(st, j, why, reset, soft) {
  if (!soft) j.fails = (j.fails || 0) + 1;
  if (j.fails > HV_WAIT.length + 2) return hvFinish(st, j, "error", "La red no responde hace rato: lo traído quedó guardado. Probá más tarde (▶ sigue desde acá).");
  const mins = HV_WAIT[Math.max(0, Math.min(j.fails - 1, HV_WAIT.length - 1))];
  let at = Date.now() + mins * 60e3 * (0.9 + Math.random() * 0.25);
  if (reset && reset > Date.now() && reset < Date.now() + 3600e3) at = reset + 20e3 + Math.random() * 40e3;   // X dijo cuándo se renueva el cupo
  // X: al volver, el tramo sigue desde el último día que mostró (repetir lo ya visto gastaría búsquedas)
  if (j.site === "x" && j.segOld && hvDay(j.segOld) > j.since) { j.until = hvAdd(hvDay(j.segOld), 1); j.segN = j.segNew = 0; j.segOld = 0; }
  j.state = "waiting"; j.retryAt = Math.round(at); j.updated = Date.now();
  if (!soft) { j.lastLimit = Date.now(); j.pace = Math.min(Math.round(j.pace * 1.35), 20000); }
  const hh = new Date(at), hm = String(hh.getHours()).padStart(2, "0") + ":" + String(hh.getMinutes()).padStart(2, "0");
  j.why = (why || "La red frenó") + ` · sigue sola a las ${hm}`;
  chrome.alarms.create("xcp-hv-retry", { when: j.retryAt });
  await hvMaybeFlush(j, true);
  await hvPut(st);
  await hvTell(j, { op: "wait", text: j.why });
}
async function hvRetry() {
  const st = await hvState();
  for (const j of st.jobs) {
    if (j.state !== "waiting" || (j.retryAt || 0) > Date.now() + 5e3) continue;
    j.state = "running"; j.why = ""; j.updated = j.lastData = j.lastPing = Date.now();
    await hvPut(st);
    // X: el tramo de nuevo (desde donde iba). Instagram y TikTok: primero se mueve la página donde quedó;
    // recién si sigue trabada se recarga (y recorre desde arriba lo ya traído, sin contarlo dos veces)
    if (j.site === "x" || j.fails >= 3 || !(await hvTell(j, { op: "go", nudge: true, job: hvPublic(j) }))) await hvGo(j, hvUrl(j));
  }
  const next = st.jobs.filter((j) => j.state === "waiting").map((j) => j.retryAt).sort()[0];
  if (next) chrome.alarms.create("xcp-hv-retry", { when: Math.max(Date.now() + 5e3, next) });
}

/* ── lo que manda la pestaña ── */
const hvPublic = (j) => ({ id: j.id, site: j.site, handle: j.handle, col: j.col, state: j.state, pace: j.pace, found: j.found, why: j.why, incremental: j.incremental,
  label: hvLabel(j) });
function hvLabel(j) {
  let s = `${j.found} ${j.found === 1 ? "nuevo" : "nuevos"}`;
  if (j.site === "x" && j.until) s += ` · va por ${hvFmt(j.until)}`;
  else if (j.total) s += ` · de ~${j.total}`;
  return s;
}
const HV_MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const hvFmt = (d) => { const x = new Date(hvMs(d)); return HV_MES[x.getUTCMonth()] + " " + x.getUTCFullYear(); };
const hvMine = (st, tabId) => st.jobs.find((j) => j.tabId === tabId && HV_ACTIVE.includes(j.state));

async function hvData(tabId, m) {
  const st = await hvState(), j = hvMine(st, tabId);
  if (!j || j.state !== "running") return { idle: true };
  if (m.total > 0 && !j.total) j.total = m.total;
  const idx = await hvIndex(j), recs = [];
  for (const it of m.items || []) {
    const r = hvRecord(j, it); if (!r) continue;
    if (j.site === "x") { j.segN++; if (r.posted) j.segOld = j.segOld ? Math.min(j.segOld, r.posted) : r.posted; }
    if (r.posted) { j.newest = Math.max(j.newest || 0, r.posted); j.oldest = j.oldest ? Math.min(j.oldest, r.posted) : r.posted; }
    if (j.site === "x" && !j.info.name) j.info = { ...j.info, name: it.name || j.handle, ...(it.avatar ? { avatar: it.avatar.replace(/_(normal|bigger|mini)\./, "_400x400.") } : {}) };
    const k = keyOf(r);
    if (idx.get(k) === true) { j.known++; if (!it.pinned) j.knownRun++; continue; }
    j.knownRun = 0;
    idx.set(k, true);
    r.savedAt = j.t0 - j.seq++;   // en el orden en que salen (lo más nuevo primero): «Recientes» los muestra así
    r.__col = j.col;
    recs.push(r);
  }
  j.found += recs.length;
  if (j.site === "x") { j.segNew += recs.length; j.winNew += recs.length; }
  j.lastData = Date.now(); j.updated = Date.now();
  if (m.items && m.items.length) j.fails = 0;
  if (recs.length) { const b = await hvBufGet(); b.recs.push(...recs); await hvBufSet(b); }
  // traer solo lo nuevo: cuando aparecen dos docenas seguidas que ya estaban, lo que sigue también está
  const stop = j.site !== "x" && j.incremental && j.knownRun >= 24;
  await hvPut(st);
  await hvMaybeFlush(j);
  return { stop, label: hvLabel(j) };
}
async function hvStep(tabId, m) {
  const st = await hvState(), j = hvMine(st, tabId);
  if (!j || j.state !== "running") return;
  j.lastData = Date.now();
  const why = m.why;
  if (why === "quota") return hvWait(st, j, "Se usaron las 50 búsquedas que X da cada 15 minutos", m.reset, true);
  if (why === "limit") return hvWait(st, j, j.site === "x" ? "X frenó las búsquedas" : j.site === "ig" ? "Instagram pidió esperar" : "TikTok frenó", m.reset);
  if (why === "noresp") {
    // la primera vez, recargar alcanza (la página pudo cargar antes de que la pestaña quedara marcada)
    if (!j.noresp) { j.noresp = 1; await hvPut(st); return hvGo(j, hvUrl(j)); }
    j.noresp++;
    return hvWait(st, j, "La página no trae posts");
  }
  j.noresp = 0;
  if (j.site === "x") return hvNextWindow(st, j);
  if (why === "end" || why === "known") return hvFinish(st, j, "done");
  // se trabó sin decir que terminó
  if (j.total && j.found + j.known >= j.total * 0.97) return hvFinish(st, j, "done");
  j.stalls = (j.stalls || 0) + 1;
  if (j.stalls >= 4) return hvFinish(st, j, "done", "");
  return hvWait(st, j, "La página dejó de cargar");
}
async function hvTrouble(tabId, kind) {
  const st = await hvState(), j = hvMine(st, tabId);
  if (!j) return;
  const T = {
    hidden: "La ventana de Xception quedó tapada o minimizada: así la página no carga. Dejala a la vista (puede ser chica).",
    login: j.site === "x" ? "Entrá a X con tu cuenta en la ventana de Xception: sigue sola." : j.site === "ig" ? "Entrá a Instagram con tu cuenta en la ventana de Xception: sigue sola." : "TikTok pide entrar con tu cuenta en la ventana de Xception.",
    captcha: "TikTok pide un captcha: resolvelo vos en la ventana de Xception. Cuando desaparezca, sigue sola.",
    away: "La ventana de Xception salió del perfil: vuelve sola en un momento.",
  };
  j.state = "human"; j.why = T[kind] || "Necesita que mires la ventana de Xception."; j.updated = Date.now(); j.lastData = Date.now();
  await hvMaybeFlush(j, true);
  await hvPut(st);
}
async function hvFine(tabId) {
  const st = await hvState(), j = st.jobs.find((x) => x.tabId === tabId && x.state === "human");
  if (!j) return;
  j.state = "running"; j.why = ""; j.updated = j.lastData = Date.now();
  await hvPut(st);
}
async function hvCtl(m) {
  const st = await hvState(), j = st.jobs.find((x) => x.id === m.id);
  if (!j) return { error: "no está" };
  if (m.op === "focus") { if (j.winId) try { await chrome.windows.update(j.winId, { focused: true, state: "normal" }); } catch (e) { } return { ok: true }; }
  if (m.op === "pause" && (HV_ACTIVE.includes(j.state) || j.state === "queued")) {
    j.state = "paused"; j.why = "En pausa"; j.updated = Date.now(); j.retryAt = 0;
    await hvFlush([j]); await hvPut(st); await hvTell(j, { op: "stop", text: "⏸ En pausa: tocá ▶ en el ícono de Xception para seguir" });
    await hvNext(st);
  }
  if (m.op === "resume" && (j.state === "paused" || j.state === "error" || j.state === "canceled")) {
    j.state = "queued"; j.why = ""; j.fails = 0; j.stalls = 0; j.noresp = 0; j.updated = Date.now();
    j.knownRun = 0;   // Instagram/TikTok vuelven a recorrer desde arriba: lo ya traído pasa sin contarse dos veces
    hvIdx = null;
    await hvPut(st); hvTick(); await hvNext(st);
  }
  if (m.op === "cancel" && j.state !== "done") {
    const tab = j.tabId;
    j.state = "canceled"; j.why = "Cancelado: lo traído hasta acá quedó guardado"; j.updated = Date.now(); j.retryAt = 0;
    await hvFlush([j]); hvIdx = null; j.tabId = null; j.winId = null; await hvPut(st);
    if (tab) try { await chrome.tabs.remove(tab); } catch (e) { }
    await hvNext(st);
  }
  if (m.op === "forget" && !HV_ACTIVE.includes(j.state)) { st.jobs = st.jobs.filter((x) => x !== j); await hvPut(st); }
  return { ok: true };
}
// cada minuto: escribir lo pendiente, despertar una pestaña trabada, aflojar el freno si hace rato que no frena
async function hvMinute() {
  let st = await hvState();
  if (st.jobs.some((j) => j.state === "waiting" && j.retryAt && j.retryAt < Date.now() - 60e3)) { await hvRetry(); st = await hvState(); }   // la alarma se perdió
  const live = st.jobs.filter((j) => HV_ACTIVE.includes(j.state) || j.state === "queued");
  if (!live.length) { chrome.alarms.clear("xcp-hv-tick"); const b = await hvBufGet(); if (b.recs.length) await hvFlush([]); return; }
  let changed = false;
  for (const j of live) {
    if (j.state !== "running") continue;
    await hvMaybeFlush(j);
    if (j.lastLimit && Date.now() - j.lastLimit > 15 * 60e3 && j.pace > HV_PACE[j.site]) { j.pace = Math.max(HV_PACE[j.site], Math.round(j.pace * 0.85)); j.lastLimit = Date.now(); changed = true; }
    const quiet = Date.now() - Math.max(j.lastData || 0, j.lastPing || 0);
    if (quiet > 3 * 60e3) {   // la pestaña no da señales: se la vuelve a poner en su página
      j.lastData = j.lastPing = Date.now(); j.fails = (j.fails || 0) + 1; changed = true;
      if (j.fails > HV_WAIT.length + 2) { await hvFinish(st, j, "error", "La ventana de Xception no responde: lo traído quedó guardado (▶ sigue desde acá)."); continue; }
      try { await hvGo(j, hvUrl(j)); } catch (e) { }
    }
  }
  if (changed) await hvPut(st);
}

/* ── mensajes ── */
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || typeof m.type !== "string" || !m.type.startsWith("xcp-hv-")) return;
  const tabId = sender.tab && sender.tab.id;
  const run = (fn) => { hvDo(fn).then((r) => reply(r || {}), (e) => reply({ error: String(e && e.message || e) })); return true; };
  switch (m.type) {
    case "xcp-hv-who": return run(async () => { const st = await hvState(), j = hvMine(st, tabId); return { job: j ? hvPublic(j) : null }; });
    case "xcp-hv-ping": return run(async () => {
      const st = await hvState(), j = hvMine(st, tabId); if (!j) return { stop: true };
      j.lastPing = Date.now(); await chrome.storage.local.set({ [HV_KEY]: st });   // sin repintar nada
      return { state: j.state, pace: j.pace, label: hvLabel(j) };
    });
    case "xcp-hv-data": return run(() => hvData(tabId, m));
    case "xcp-hv-step": return run(() => hvStep(tabId, m));
    case "xcp-hv-trouble": return run(() => hvTrouble(tabId, m.kind));
    case "xcp-hv-fine": return run(() => hvFine(tabId));
    case "xcp-hv-start": return run(() => hvStart(m));
    case "xcp-hv-ctl": return run(() => hvCtl(m));
    case "xcp-hv-ask": return run(async () => { try { await chrome.tabs.sendMessage(m.tabId, { type: "xcp-hv-cmd", op: "ask" }); return { ok: true }; } catch (e) { return { error: "Abrí el perfil de nuevo (la página se cargó antes que la extensión)" }; } });
  }
});
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "xcp-hv-retry") hvDo(hvRetry);
  if (a.name === "xcp-hv-tick") hvDo(hvMinute);
});
// cerraste la ventana: queda en pausa (lo traído, guardado)
chrome.tabs.onRemoved.addListener((tabId) => hvDo(async () => {
  const st = await hvState(), j = st.jobs.find((x) => x.tabId === tabId && (HV_ACTIVE.includes(x.state)));
  if (!j) return;
  j.state = "paused"; j.why = "Cerraste la ventana: ▶ sigue desde donde iba"; j.tabId = null; j.winId = null; j.updated = Date.now();
  await hvFlush([j]); hvIdx = null; await hvPut(st); await hvNext(st);
}));
// la extensión se actualizó o se recargó: la pestaña que scrolleaba quedó sin su parte de la extensión
chrome.runtime.onInstalled.addListener(() => hvDo(async () => {
  const st = await hvState(); let n = 0;
  for (const j of st.jobs) if (HV_ACTIVE.includes(j.state) || j.state === "queued") { j.state = "paused"; j.why = "La extensión se actualizó: ▶ sigue desde donde iba"; n++; }
  const b = await hvBufGet(); if (b.recs.length) await hvFlush([]);
  if (n) await hvPut(st); else hvBadge(st);
}));
// al abrir Chrome: lo que estaba corriendo queda en pausa (la ventana ya no existe)
chrome.runtime.onStartup.addListener(() => hvDo(async () => {
  const st = await hvState(); let n = 0;
  for (const j of st.jobs) if (HV_ACTIVE.includes(j.state)) { j.state = "paused"; j.why = "Chrome se cerró: ▶ sigue desde donde iba"; j.tabId = null; j.winId = null; n++; }
  const b = await hvBufGet(); if (b.recs.length) await hvFlush([]);
  if (n) await hvPut(st); else hvBadge(st);
}));
