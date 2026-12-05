/* Xception — trabajo en segundo plano.
   1. Sincronización con la app: cada vez que cambia algo guardado se manda todo
      al servidor de Iniciar-Xception.bat (localhost:8765). Si está cerrado,
      queda pendiente y se reintenta cada minuto.
   2. Capturas: se recorta lo que elegiste, se espera a que elijas colección y
      recién ahí se manda el PNG a Imágenes\Xception. Si el .bat está cerrado,
      la imagen espera acá hasta que lo abras.
   3. Links y videos de cualquier sitio: menú de clic derecho y botón del popup.
      De esos se guarda SOLO el link (y los links de su imagen y su video). */

const SERVER = "http://localhost:8765";
const KEYS = ["xception-items", "xception-known-collections", "xception-col-colors", "xception-col-recent", "xception-renames", "xception-edited", "xception-tomb", "xception-col-tomb"];
/* varios navegadores (Chrome y Brave) con la extensión: cada uno tiene su propia copia de lo guardado y antes
   cada uno pisaba el archivo del servidor con la suya. Ahora el archivo es el punto de encuentro: antes de mandar,
   cada navegador lee lo que dejó el otro y lo une con lo suyo. Para saber qué versión de un guardado es la nueva
   se anota cuándo cambió cada uno (xception-edited) y cuándo se borró (xception-tomb); las colecciones
   eliminadas, en xception-col-tomb */
const KEY_ID = "xception-browser-id", KEY_RENDONE = "xception-ren-done";
const keyOf = (i) => (i.kind ? i.id : i.statusId);
const KEY_STATE = "xception-sync";        // { ok, at, hash, error } — lo muestra el popup
const KEY_CAPQ = "xception-capture-queue"; // ids de capturas ya clasificadas que falta mandar
const RAW = (id) => "xcp-capraw:" + id;    // el PNG de una captura, hasta que llega a la carpeta

/* ══════════ 1. sincronización ══════════ */
async function payload() {
  const s = await chrome.storage.local.get(KEYS);
  // renames: las colecciones que renombraste en el popup, para que la app haga lo mismo (si no, veía una colección nueva y dejaba la vieja)
  const data = { items: s["xception-items"] || [], colors: s["xception-col-colors"] || {}, recent: s["xception-col-recent"] || {}, renames: s["xception-renames"] || [],
    cols: s["xception-known-collections"] || [], edited: s["xception-edited"] || {}, tomb: s["xception-tomb"] || {}, colTomb: s["xception-col-tomb"] || {} };
  return { data, hash: hashOf(JSON.stringify(data)) };
}
// huella del contenido: si no cambió desde el último envío exitoso, no se manda de nuevo
function hashOf(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ":" + str.length;
}
let running = false, again = false;
async function push(force = false) {
  if (running) { again = true; return; }
  running = true;
  try {
    const { data, hash } = await payload();
    const st = (await chrome.storage.local.get(KEY_STATE))[KEY_STATE] || {};
    if (!force && st.ok && st.hash === hash) return;   // ya está allá
    const body = JSON.stringify({ source: "xception-extension", version: 2, exportedAt: Date.now(), from: await browserId(), ...data });
    try {
      const r = await fetch(SERVER + "/extsync", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      if (!r.ok) throw new Error("el servidor respondió " + r.status);
      await chrome.storage.local.set({ [KEY_STATE]: { ok: true, at: Date.now(), hash } });
    } catch (e) {
      await chrome.storage.local.set({ [KEY_STATE]: { ok: false, at: st.at || 0, hash: st.hash || "", error: String(e.message || e) } });
    }
  } finally {
    running = false;
    if (again) { again = false; push(); }
  }
}
async function browserId() {
  let id = (await chrome.storage.local.get(KEY_ID))[KEY_ID];
  if (!id) { id = Math.random().toString(36).slice(2, 10); await chrome.storage.local.set({ [KEY_ID]: id }); }
  return id;
}
/* cuándo cambió cada guardado: se mira la diferencia entre antes y después de cada escritura (la haga quien la
   haga: el apartado, el popup, Instagram completando un @). Se anota aparte, así nunca se pisa lo guardado */
let selfWrite = "", stampQ = Promise.resolve();
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !ch["xception-items"]) return;
  const nv = ch["xception-items"].newValue || [], ov = ch["xception-items"].oldValue || [];
  if (selfWrite && hashOf(JSON.stringify(nv)) === selfWrite) return;   // la unión con el otro navegador: ya trae sus fechas
  stampQ = stampQ.then(async () => {
    const om = new Map(ov.map((i) => [keyOf(i), JSON.stringify(i)])), now = Date.now();
    const s = await chrome.storage.local.get(["xception-edited", "xception-tomb"]);
    const ed = s["xception-edited"] || {}, tb = s["xception-tomb"] || {};
    let n = 0; const seen = new Set();
    for (const i of nv) { const k = keyOf(i); seen.add(k); if (om.get(k) !== JSON.stringify(i)) { ed[k] = now; delete tb[k]; n++; } }
    for (const k of om.keys()) if (!seen.has(k)) { tb[k] = now; delete ed[k]; n++; }
    if (n) await chrome.storage.local.set({ "xception-edited": ed, "xception-tomb": tb });
  }).catch(() => { });
});
/* notas: varias por guardado. Se unen por número de nota y gana la última corrección (o el borrado). Una nota vieja
   (un solo texto) se numera por su texto, igual que en la app */
function notesOfItem(it) {
  if (Array.isArray(it.notes)) return it.notes;
  const t = String(it.note || "").trim();
  return t ? [{ id: "m_" + hashOf(t), t, at: it.savedAt || Date.now() }] : [];
}
function mergeNoteList(a, b) {
  const m = new Map(), ts = (n) => n.ed || n.at || 0;
  for (const n of [...(a || []), ...(b || [])]) { if (!n || !n.id) continue; const o = m.get(n.id); if (!o || ts(n) > ts(o)) m.set(n.id, { ...n }); }
  return [...m.values()].sort((x, y) => (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : 1));
}
const noteText = (ns) => ns.filter((n) => !n.del && String(n.t || "").trim()).map((n) => n.t).join("\n");
/* las que escribiste o corregiste en la app vuelven acá: la app las guarda en su base (notes: { guardado: [notas] }) */
async function pullNotes() {
  let db; try { const r = await fetch(SERVER + "/db", { cache: "no-store" }); if (!r.ok) return; db = await r.json(); } catch (e) { return; }
  const map = db && db.notes; if (!map || typeof map !== "object") return;
  const KEY = "xception-items", items = (await chrome.storage.local.get(KEY))[KEY] || [];   // se lee recién, justo antes de escribir
  let n = 0;
  for (const it of items) {
    const app = map[keyOf(it)]; if (!Array.isArray(app) || !app.length) continue;
    const mine = notesOfItem(it), merged = mergeNoteList(mine, app);
    if (JSON.stringify(merged) !== JSON.stringify(mergeNoteList(mine, []))) { it.notes = merged; it.note = noteText(merged); n++; }
  }
  if (n) await chrome.storage.local.set({ [KEY]: items });
}
/* leer lo que dejó el otro navegador y unirlo con lo de acá */
const stampOf = (i, ed) => ed[keyOf(i)] || i.savedAt || 0;
function mergeAll(L, R) {
  const LI = new Map(L.items.map((i) => [keyOf(i), i])), RI = new Map(R.items.map((i) => [keyOf(i), i]));
  const ed = { ...R.edited }, tomb = { ...R.tomb };
  for (const [k, v] of Object.entries(L.edited)) ed[k] = Math.max(ed[k] || 0, v);
  for (const [k, v] of Object.entries(L.tomb)) tomb[k] = Math.max(tomb[k] || 0, v);
  const out = [], put = (k, l, r) => {
    let pick = l || r;
    if (l && r) {
      const tl = stampOf(l, L.edited), tr = stampOf(r, R.edited);
      // empate (guardados de antes, sin fecha de cambio): los dos navegadores eligen igual, así convergen
      const cj = (x) => JSON.stringify(Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])));
      pick = tr > tl ? r : tr < tl ? l : cj(r) > cj(l) ? r : l;
    }
    const t = pick === l ? stampOf(l, L.edited) : stampOf(r, R.edited);
    if ((tomb[k] || 0) >= t && tomb[k]) return;        // se borró después de su último cambio
    delete tomb[k];
    // las notas de los dos se juntan aunque gane una versión (una nota agregada en cada navegador no se pierde)
    if (l && r && (notesOfItem(l).length || notesOfItem(r).length)) {
      const ns = mergeNoteList(notesOfItem(l), notesOfItem(r));
      pick = { ...pick, notes: ns, note: noteText(ns) };
    }
    out.push(pick);
  };
  for (const [k, l] of LI) put(k, l, RI.get(k));
  for (const r of [...RI.values()].filter((r) => !LI.has(keyOf(r))).sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0))) put(keyOf(r), null, r);
  const old = Date.now() - 120 * 864e5;
  for (const k of Object.keys(tomb)) if (tomb[k] < old) delete tomb[k];
  // colecciones: las de los dos, menos las eliminadas (salvo que algo todavía las use)
  const colTomb = { ...R.colTomb }; for (const [k, v] of Object.entries(L.colTomb)) colTomb[k] = Math.max(colTomb[k] || 0, v);
  const used = new Set(out.flatMap((i) => i.collections || []));
  let cols = [...new Set([...L.cols, ...R.cols])].filter((c) => !colTomb[c] || used.has(c));
  const colors = { ...R.colors, ...L.colors }, recent = { ...R.recent };
  // una colección eliminada (en colTomb y sin uso) tampoco deja su color: si no, el del otro lado la revivía en los
  // colores, y la app (que une sin mayúsculas) le pasaba ese color a su gemela: «abc» blanco pintaba «ABC» (27-11)
  for (const k of Object.keys(colors)) if (colTomb[k] && !cols.includes(k)) delete colors[k];
  for (const [k, v] of Object.entries(L.recent)) recent[k] = Math.max(recent[k] || 0, v);
  const rk = (x) => x.from + "\u0000" + x.to + "\u0000" + x.at;
  const renames = [...new Map([...R.renames, ...L.renames].map((x) => [rk(x), x])).values()].sort((a, b) => a.at - b.at).slice(-100);
  return { items: out, edited: ed, tomb, colTomb, cols, colors, recent, renames };
}
// para comparar sin que importe el orden (cada navegador guarda en su orden): todo ordenado
function canon(M) {
  const so = (o) => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const deep = (v) => Array.isArray(v) ? v.map(deep) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, deep(v[k])])) : v;
  return JSON.stringify({ items: [...M.items].map(deep).sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1)), edited: so(M.edited), tomb: so(M.tomb), colTomb: so(M.colTomb),
    cols: [...M.cols].sort(), colors: so(M.colors), recent: so(M.recent), renames: M.renames.map(deep) });
}
let pulling = false;
async function pull() {
  if (pulling) return; pulling = true;
  try {
    let R;
    try { const r = await fetch(SERVER + "/extension-data.json", { cache: "no-store" }); if (!r.ok) return; R = await r.json(); } catch (e) { return; }
    if (!R || R.source !== "xception-extension" || !Array.isArray(R.items)) return;
    const me = await browserId();
    if (R.from === me) return;                                   // lo último lo mandó este mismo navegador
    const norm = (x) => ({ items: x.items || [], edited: x.edited || {}, tomb: x.tomb || {}, colTomb: x.colTomb || {}, cols: x.cols || [], colors: x.colors || {}, recent: x.recent || {}, renames: x.renames || [] });
    const { data: L0 } = await payload(), L = norm(L0), M = mergeAll(L, norm(R));
    // las colecciones que el otro navegador renombró: lo de acá que todavía tiene el nombre viejo, también
    const done = (await chrome.storage.local.get(KEY_RENDONE))[KEY_RENDONE] || {};
    for (const x of M.renames) {
      const k = x.from + "\u0000" + x.to + "\u0000" + x.at; if (done[k]) continue; done[k] = 1;
      for (const i of M.items) if ((i.collections || []).includes(x.from)) { i.collections = [...new Set(i.collections.map((c) => (c === x.from ? x.to : c)))]; M.edited[keyOf(i)] = Math.max(M.edited[keyOf(i)] || 0, x.at); }
      M.cols = [...new Set(M.cols.map((c) => (c === x.from ? x.to : c)))];
      if (M.colors[x.from] && !M.colors[x.to]) M.colors[x.to] = M.colors[x.from]; delete M.colors[x.from];
    }
    const same = canon(M) === canon(L);
    if (!same) {
      selfWrite = hashOf(JSON.stringify(M.items));
      await chrome.storage.local.set({ "xception-items": M.items, "xception-edited": M.edited, "xception-tomb": M.tomb, "xception-col-tomb": M.colTomb,
        "xception-known-collections": M.cols, "xception-col-colors": M.colors, "xception-col-recent": M.recent, "xception-renames": M.renames, [KEY_RENDONE]: done });
    } else await chrome.storage.local.set({ [KEY_RENDONE]: done });
    // si el archivo no tiene lo de acá (lo pisó el otro con lo suyo), se manda la unión
    if (canon(mergeAll(norm(R), norm(R))) !== canon(M)) await push(true);
  } finally { pulling = false; }
}
// cambios: se agrupan ráfagas (guardar varias cosas seguidas = un solo envío)
let t = null;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !KEYS.some((k) => k in ch)) return;   // ignora su propio estado
  clearTimeout(t); t = setTimeout(push, 800);
});
/* 23-11: las colecciones que estaban en blanco se reparten en colores, con dos grupos nuevos
   (verde = anuncios y edición · amarillo = negocio y marketing; las cuentas no llevan grupo). Va acá y no en el json porque, al unir,
   el color de cada navegador gana sobre el del archivo. Se aplica UNA vez por navegador y sólo a las que
   siguen en blanco (o sin color): lo que ya hayas cambiado a mano no se toca. */
const KEY_COLMIG = "xception-colmig-2026-11-23";
const COLMIG = {};
async function migrateColors() {
  const s = await chrome.storage.local.get([KEY_COLMIG, "xception-col-colors"]);
  if (s[KEY_COLMIG]) return;
  const colors = { ...(s["xception-col-colors"] || {}) }; let n = 0;
  for (const [g, names] of Object.entries(COLMIG)) for (const name of names)
    if (!colors[name] || colors[name] === "white") { colors[name] = g; n++; }
  await chrome.storage.local.set({ "xception-col-colors": colors, [KEY_COLMIG]: { at: Date.now(), n } });
}
/* 27-11: colecciones duplicadas que aparecieron con 1 guardado cada una. Mismo patrón que
   migrateColors(): UNA vez por navegador. El guardado pasa a la colección de destino (edited = ahora, así gana
   al unir con el otro navegador y con el archivo) y la vieja queda en colTomb y sale de cols/colores/recientes.
   colTomb se compara EXACTO en mergeAll y en el popup: colTomb["ABC"] no toca «abc» ni colTomb["abc"]
   toca «ABC». La app no lee colTomb; une por nombre sin mayúsculas, así que allá nunca hubo dos. Sin
   «renames» a propósito: en la app un rename sin mayúsculas cae sobre la misma colección. */
const KEY_DUPMIG = "xception-dupmig-2026-11-27";
const DUPMIG = {};   // { "nombre duplicado": "colección de destino" }
async function migrateDupCols() {
  const s = await chrome.storage.local.get([KEY_DUPMIG, "xception-items", "xception-edited", "xception-col-tomb",
    "xception-known-collections", "xception-col-colors", "xception-col-recent"]);
  if (s[KEY_DUPMIG]) return;
  const own = (k) => Object.prototype.hasOwnProperty.call(DUPMIG, k), now = Date.now();
  const items = s["xception-items"] || [], ed = { ...(s["xception-edited"] || {}) }, ct = { ...(s["xception-col-tomb"] || {}) };
  const colors = { ...(s["xception-col-colors"] || {}) }, rec = { ...(s["xception-col-recent"] || {}) };
  let cols = s["xception-known-collections"] || [], n = 0;
  for (const it of items) {
    const cs = it.collections || [];
    if (!cs.some(own)) continue;
    it.collections = [...new Set(cs.map((c) => (own(c) ? DUPMIG[c] : c)))];
    ed[keyOf(it)] = now; n++;
  }
  for (const [old, to] of Object.entries(DUPMIG)) {
    ct[old] = now; delete colors[old];
    if (old in rec) { rec[to] = Math.max(rec[to] || 0, rec[old]); delete rec[old]; }
  }
  cols = [...new Set(cols.filter((c) => !own(c)).concat(n ? Object.values(DUPMIG) : []))].sort();
  selfWrite = hashOf(JSON.stringify(items));   // las fechas ya van puestas acá (igual que en pull)
  await chrome.storage.local.set({ "xception-items": items, "xception-edited": ed, "xception-col-tomb": ct, "xception-known-collections": cols,
    "xception-col-colors": colors, "xception-col-recent": rec, [KEY_DUPMIG]: { at: now, n } });
}
// reintentos: cada minuto. Si no hay nada pendiente no se manda nada.
chrome.alarms.create("xception-sync", { periodInMinutes: 1 });
// antes de mandar, lo del otro navegador (pull une y, si hace falta, manda)
chrome.alarms.onAlarm.addListener(async (a) => { if (a.name === "xception-sync") { await migrateColors(); await migrateDupCols(); flushCaptures(); await pull(); await pullNotes(); push(); cleanRaw(); backfillPlayers(); } });
chrome.runtime.onStartup.addListener(async () => { await migrateColors(); await migrateDupCols(); flushCaptures(); await pull(); await pullNotes(); push(); backfillPlayers(); });
chrome.runtime.onInstalled.addListener(async () => { makeMenus(); await migrateColors(); await migrateDupCols(); flushCaptures(); await pull(); await pullNotes(); push(true); backfillPlayers(); });

/* ══════════ 2. capturas ══════════ */
const z = (n) => String(n).padStart(2, "0");
const siteOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
function b64(buf) {
  const bytes = new Uint8Array(buf); let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(str) { const bin = atob(str); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

/* resultado del último intento de captura: lo muestra el popup, y si falló el
   ícono lleva un "!". Antes, si la capa no llegaba a abrirse, no pasaba nada y no se sabía por qué. */
const KEY_CAPLAST = "xception-cap-last";
async function capLog(step, ok, error = "", url = "") {
  await chrome.storage.local.set({ [KEY_CAPLAST]: { at: Date.now(), step, ok, error: String(error || "").slice(0, 200), url: String(url || "").slice(0, 300) } });
  try {
    await chrome.action.setBadgeText({ text: ok ? "" : "!" });
    if (!ok) await chrome.action.setBadgeBackgroundColor({ color: "#e06c6c" });
  } catch (e) { }
}
async function startCapture(tab) {
  if (!tab || !tab.id) { await capLog("abrir la capa", false, "no hay pestaña activa"); return { error: "sin pestaña" }; }
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["capture-select.js"] });
    return { ok: true };
  } catch (e) {
    await capLog("abrir la capa", false, e.message || e, tab.url);
    return { error: "Chrome no deja capturar esta página" };   // chrome://, Web Store, visor de PDF
  }
}

async function onRegion(msg, tab) {
  let dataUrl;
  try { dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }); }
  catch (e) { await capLog("sacar la foto", false, e.message || e, msg.url); return notice(tab.id, "✕ no se pudo capturar: " + (e.message || e)); }
  try { await cropAndPick(msg, tab, dataUrl); }
  catch (e) { await capLog("recortar y guardar", false, e.message || e, msg.url); notice(tab.id, "✕ la captura falló: " + (e.message || e)); }
}
async function cropAndPick(msg, tab, dataUrl) {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  // escala real: píxeles de la foto por píxel de la página (pantalla, zoom)
  const s = bmp.width / msg.vw;
  const r = msg.rect;
  const sx = Math.max(0, Math.round(r.x * s)), sy = Math.max(0, Math.round(r.y * s));
  const sw = Math.min(bmp.width - sx, Math.round(r.w * s)), sh = Math.min(bmp.height - sy, Math.round(r.h * s));
  const cv = new OffscreenCanvas(sw, sh);
  cv.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
  const png = await cv.convertToBlob({ type: "image/png" });
  // vista previa liviana para el apartado; el PNG completo queda guardado acá
  const pw = Math.min(560, sw), ph = Math.round(sh * pw / sw);
  const pv = new OffscreenCanvas(pw, ph);
  pv.getContext("2d").drawImage(cv, 0, 0, pw, ph);
  const preview = "data:image/jpeg;base64," + b64(await (await pv.convertToBlob({ type: "image/jpeg", quality: 0.82 })).arrayBuffer());

  const d = new Date();
  const stamp = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
  const rnd = Math.random().toString(36).slice(2, 6);
  const site = siteOf(msg.url);
  const safeSite = site.replace(/[^A-Za-z0-9.-]/g, "-").slice(0, 40) || "pagina";
  const id = `cap_${stamp}_${rnd}`;
  const file = `xception_${stamp}_${safeSite}_${rnd}.png`;
  await chrome.storage.local.set({ [RAW(id)]: { file, b64: b64(await png.arrayBuffer()), at: Date.now() } });

  const record = { kind: "capture", id, file, url: msg.url, title: msg.title || "", site, handle: site, w: sw, h: sh };
  const op = await openPicker(tab.id, { key: id, label: "▣ Captura · " + (site || "página"), sub: msg.title || msg.url, preview, record });
  if (op && op.error) { await capLog("abrir el apartado", false, op.error, msg.url); notice(tab.id, "✕ " + op.error); }
}

// cola: solo las capturas que ya elegiste guardar. Se mandan en orden; las que
// fallan (servidor cerrado) quedan para el próximo intento.
let flushing = false;
async function flushCaptures() {
  if (flushing) return; flushing = true;
  try {
    const q = (await chrome.storage.local.get(KEY_CAPQ))[KEY_CAPQ] || [];
    const left = [];
    for (const id of q) {
      const raw = (await chrome.storage.local.get(RAW(id)))[RAW(id)];
      if (!raw) continue;   // ya no está: nada que mandar
      try {
        const r = await fetch(`${SERVER}/capture?f=${encodeURIComponent(raw.file)}`, { method: "POST", headers: { "Content-Type": "image/png" }, body: unb64(raw.b64) });
        if (!r.ok) throw new Error(String(r.status));
        await chrome.storage.local.remove(RAW(id));
        await capLog("listo", true, raw.file);
      } catch (e) { left.push(id); }
    }
    // la cola puede haber crecido mientras se mandaba: se conserva lo nuevo
    const now = (await chrome.storage.local.get(KEY_CAPQ))[KEY_CAPQ] || [];
    await chrome.storage.local.set({ [KEY_CAPQ]: [...new Set([...left, ...now.filter((id) => !q.includes(id))])] });
  } finally { flushing = false; }
}
// capturas abandonadas (cerraste la pestaña con el apartado abierto): fuera a la hora
async function cleanRaw() {
  const all = await chrome.storage.local.get(null);
  const q = new Set(all[KEY_CAPQ] || []);
  const old = Object.keys(all).filter((k) => k.startsWith("xcp-capraw:") && !q.has(k.slice(11)) && Date.now() - (all[k].at || 0) > 3600e3);
  if (old.length) await chrome.storage.local.remove(old);
}

/* ══════════ 3. links y videos ══════════ */
const YT = /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com)$/;
function providerOf(url) {
  let u; try { u = new URL(url); } catch (e) { return { provider: "page" }; }
  const h = u.hostname.toLowerCase();
  let m;
  if (YT.test(h)) {
    const v = u.searchParams.get("v");
    if (v && /^[\w-]{11}$/.test(v)) return { provider: "youtube", vid: v };
    if ((m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/))) return { provider: "youtube", vid: m[1], short: u.pathname.startsWith("/shorts") };
  }
  if (h === "youtu.be" && (m = u.pathname.match(/^\/([\w-]{11})/))) return { provider: "youtube", vid: m[1] };
  if (/(^|\.)vimeo\.com$/.test(h)) {
    if ((m = u.pathname.match(/^\/video\/(\d+)/))) return { provider: "vimeo", vid: m[1], vhash: u.searchParams.get("h") || "" };
    if ((m = u.pathname.match(/\/(\d{5,})(?:\/([0-9a-f]{6,}))?\/?$/))) return { provider: "vimeo", vid: m[1], vhash: m[2] || "" };
  }
  // un post de Instagram es su código, venga de /p/, /reel/ o /usuario/p/: así no se guarda dos veces
  if (/(^|\.)instagram\.com$/.test(h) && (m = u.pathname.match(/\/(p|reel|reels|tv)\/([\w-]{5,})/)))
    return { provider: "instagram", vid: m[2], short: m[1] === "reel" || m[1] === "reels" };
  if (/(^|\.)tiktok\.com$/.test(h) && (m = u.pathname.match(/^\/@([\w.\-]{1,40})\/(video|photo)\/(\d{8,25})/)))
    return { provider: "tiktok", vid: m[3], user: m[1], ttkind: m[2] };
  if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(u.pathname)) return { provider: "file" };
  return { provider: "page" };
}
// el link de siempre, sin rastreadores: así el mismo video no se guarda dos veces
function canonical(url, p) {
  if (p.provider === "youtube") return `https://www.youtube.com/${p.short ? "shorts/" + p.vid : "watch?v=" + p.vid}`;
  if (p.provider === "vimeo") return `https://vimeo.com/${p.vid}${p.vhash ? "/" + p.vhash : ""}`;
  if (p.provider === "instagram") return `https://www.instagram.com/${p.short ? "reel" : "p"}/${p.vid}/`;
  if (p.provider === "tiktok") return `https://www.tiktok.com/@${p.user}/${p.ttkind}/${p.vid}`;
  try {
    const u = new URL(url); u.hash = "";
    [...u.searchParams.keys()].forEach((k) => { if (/^(utm_|fbclid$|gclid$|igsh$|si$)/i.test(k)) u.searchParams.delete(k); });
    return u.toString();
  } catch (e) { return url; }
}
function linkRecord(url, meta = {}) {
  const p = providerOf(url);
  const curl = canonical(url, p);
  const id = p.provider === "youtube" ? "lnk_yt_" + p.vid : p.provider === "vimeo" ? "lnk_vm_" + p.vid : p.provider === "instagram" ? "lnk_ig_" + p.vid : p.provider === "tiktok" ? "lnk_tt_" + p.vid : "lnk_" + hashOf(curl).replace(":", "_");
  const site = siteOf(curl);
  const rec = { kind: "link", id, url: curl, provider: p.provider, site, handle: p.provider === "tiktok" ? p.user : site };
  if (p.provider === "tiktok") rec.vertical = true;
  if (p.vid) rec.vid = p.vid;
  if (p.vhash) rec.vhash = p.vhash;
  if (p.short) rec.vertical = true;
  // de Instagram solo el link y el título: sus imágenes son links firmados que vencen, la app usa el reproductor de Instagram
  // TikTok, igual: sus miniaturas también son links firmados que vencen
  for (const k of p.provider === "instagram" || p.provider === "tiktok" ? ["title"] : ["title", "image", "video", "videoType", "player", "page"]) if (meta[k]) rec[k] = String(meta[k]).slice(0, 2000);
  return rec;
}
// lo que la página declara para compartirse, leído del DOM de la pestaña abierta
async function readPageMeta(tabId) {
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      const q = (s) => { const e = document.querySelector(s); return e ? (e.getAttribute("content") || "") : ""; };
      const abs = (x) => { try { return x ? new URL(x, location.href).href : ""; } catch (e) { return ""; } };
      const v = document.querySelector("video");
      let direct = v ? (v.currentSrc || v.src || "") : "";
      if (!/^https?:/.test(direct)) direct = "";   // blob: no es un link, no sirve guardarlo
      const ogv = abs(q('meta[property="og:video:secure_url"]') || q('meta[property="og:video:url"]') || q('meta[property="og:video"]'));
      const ogt = q('meta[property="og:video:type"]');
      const page = /text\/html/i.test(ogt);          // og:video que es una página: un reproductor, no un archivo
      /* el reproductor para insertar, en el orden en que los sitios lo declaran:
         · twitter:player (el que usan X y otras para incrustar)
         · la ficha de video para buscadores (schema.org VideoObject, embedUrl)
         · og:video cuando es una página
         · si no declaran nada: el /embed/ del propio sitio para ESTE video, con el mismo código que la dirección
           (muchos sitios lo tienen para su botón «insertar» aunque no lo anuncien) */
      let vo = null;
      const walk = (o) => {
        if (!o || typeof o !== "object") return null;
        if (Array.isArray(o)) { for (const x of o) { const r = walk(x); if (r) return r; } return null; }
        if ([].concat(o["@type"] || []).includes("VideoObject")) return o;
        for (const k of ["@graph", "video", "mainEntity", "subjectOf"]) { const r = walk(o[k]); if (r) return r; }
        return null;
      };
      for (const sc of document.querySelectorAll('script[type="application/ld+json"]')) { try { vo = walk(JSON.parse(sc.textContent)); } catch (e) { } if (vo) break; }
      const https = (u) => (/^https:\/\//.test(u) && u.split("#")[0] !== location.href.split("#")[0] ? u : "");
      let embed = "";
      const ids = location.pathname.split(/[\/\-_.~]+/).filter((x) => x.length >= 5 && (/\d/.test(x) || (/[a-z]/.test(x) && /[A-Z]/.test(x))));
      if (ids.length) {
        const html = document.documentElement.innerHTML.slice(0, 4e6).replace(/\\\//g, "/").replace(/&amp;/g, "&");
        for (const m of html.matchAll(/(?:https?:)?\/\/[\w.-]+\/[^"'\s<>\\]*?embed[^"'\s<>\\]*|\/[\w.\/-]*embed\/[^"'\s<>\\]*/gi)) {
          const u = https(abs(m[0].startsWith("//") ? "https:" + m[0] : m[0]));
          if (u && ids.some((id) => u.includes(id))) { embed = u; break; }
        }
      }
      const player = https(abs(q('meta[name="twitter:player"]') || q('meta[property="twitter:player"]'))) || https(abs((vo && vo.embedUrl) || "")) || (page ? https(ogv) : "") || embed;
      const cu = vo && abs(vo.contentUrl || "");
      const file = (u) => (/\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(u) ? u : "");
      return {
        title: q('meta[property="og:title"]') || q('meta[name="twitter:title"]') || document.title,
        image: abs(q('meta[property="og:image"]') || q('meta[property="og:image:url"]') || q('meta[name="twitter:image"]') || (vo && [].concat(vo.thumbnailUrl || [])[0]) || ""),
        video: (page ? "" : ogv) || file(cu || "") || direct,
        videoType: (page ? "" : ogt) || (file(cu || "") || direct ? "video/mp4" : ""),
        player,
      };
    } });
    return result || {};
  } catch (e) { return {}; }
}
/* lo mismo que readPageMeta, pero sobre el HTML de la página (cuando se guardó su link sin abrirla: clic
   derecho en una miniatura). Sin DOM: el trabajador en segundo plano no tiene; se lee con expresiones, como el servidor */
function metaFromHtml(html, base) {
  const abs = (x) => { try { return x ? new URL(x.replace(/&amp;/g, "&"), base).href : ""; } catch (e) { return ""; } };
  const m = {};
  for (const tag of html.slice(0, 600000).match(/<meta\b[^>]*>/gi) || []) {
    const k = ((tag.match(/(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1] || "").toLowerCase();
    const v = (tag.match(/content\s*=\s*"([^"]*)"/i) || tag.match(/content\s*=\s*'([^']*)'/i) || [])[1];
    if (k && v && !(k in m)) m[k] = v;
  }
  let vo = null;
  const walk = (o) => {
    if (!o || typeof o !== "object") return null;
    if (Array.isArray(o)) { for (const x of o) { const r = walk(x); if (r) return r; } return null; }
    if ([].concat(o["@type"] || []).includes("VideoObject")) return o;
    for (const k of ["@graph", "video", "mainEntity", "subjectOf"]) { const r = walk(o[k]); if (r) return r; }
    return null;
  };
  for (const sc of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { vo = walk(JSON.parse(sc[1])); } catch (e) { } if (vo) break; }
  const here = String(base).split("#")[0];
  const https = (u) => (/^https:\/\//.test(u) && u.split("#")[0] !== here ? u : "");
  const ogv = abs(m["og:video:secure_url"] || m["og:video:url"] || m["og:video"] || ""), ogt = m["og:video:type"] || "";
  const page = /text\/html/i.test(ogt);
  let embed = "";
  let path = ""; try { path = new URL(base).pathname; } catch (e) { }
  const ids = path.split(/[\/\-_.~]+/).filter((x) => x.length >= 5 && (/\d/.test(x) || (/[a-z]/.test(x) && /[A-Z]/.test(x))));
  if (ids.length) {
    const h = html.slice(0, 4e6).replace(/\\\//g, "/").replace(/&amp;/g, "&");
    for (const mm of h.matchAll(/(?:https?:)?\/\/[\w.-]+\/[^"'\s<>\\]*?embed[^"'\s<>\\]*|\/[\w.\/-]*embed\/[^"'\s<>\\]*/gi)) {
      const u = https(abs(mm[0].startsWith("//") ? "https:" + mm[0] : mm[0]));
      if (u && ids.some((id) => u.includes(id))) { embed = u; break; }
    }
  }
  const cu = vo ? abs(vo.contentUrl || "") : "";
  const file = (u) => (/\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(u) ? u : "");
  const title = m["og:title"] || m["twitter:title"] || ((html.match(/<title[^>]*>([^<]{1,300})<\/title>/i) || [])[1] || "").trim();
  const dec = (x) => x.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#039;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  return {
    title: dec(title),
    image: abs(m["og:image:secure_url"] || m["og:image"] || m["og:image:url"] || m["twitter:image"] || (vo && [].concat(vo.thumbnailUrl || [])[0]) || ""),
    video: (page ? "" : ogv) || file(cu),
    videoType: (page ? "" : ogt) || (file(cu) ? "video/mp4" : ""),
    player: https(abs(m["twitter:player"] || "")) || https(abs((vo && vo.embedUrl) || "")) || (page ? https(ogv) : "") || embed,
  };
}
// la página de un link, leída como la leés vos (con tu sesión), hasta 3 MB y 8 s
async function fetchMeta(url) {
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(url, { credentials: "include", redirect: "follow", signal: ctl.signal });
    if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) { clearTimeout(to); return {}; }
    const rd = r.body.getReader(), dec = new TextDecoder(); let html = "";
    while (html.length < 3e6) { const { done, value } = await rd.read(); if (done) break; html += dec.decode(value, { stream: true }); }
    try { rd.cancel(); } catch (e) { }
    clearTimeout(to);
    return metaFromHtml(html, r.url || url);
  } catch (e) { return {}; }
}
/* las páginas guardadas antes (o con el link, sin abrirlas) que no tienen reproductor: se leen de a poco
   (4 por minuto), una sola vez cada una por semana. Lo que se encuentre llega a la app como cualquier cambio */
let filling = false;
async function backfillPlayers() {
  if (filling) return; filling = true;
  try {
    const KEY = "xception-items", now = Date.now();
    const items = (await chrome.storage.local.get(KEY))[KEY] || [];
    const todo = items.filter((i) => i.kind === "link" && i.provider === "page" && !i.player && !/\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(i.url || "") && !(i.playerTry > now - 7 * 864e5)).slice(0, 4);
    if (!todo.length) return;
    const found = {};
    for (const it of todo) found[it.id] = await fetchMeta(it.url);
    const cur = (await chrome.storage.local.get(KEY))[KEY] || [];   // releer: pudo cambiar mientras tanto
    for (const it of cur) {
      const m = found[it.id]; if (!m) continue;
      it.playerTry = now;
      for (const k of ["player", "video", "videoType", "image", "title"]) if (m[k] && !it[k]) it[k] = String(m[k]).slice(0, 2000);
    }
    await chrome.storage.local.set({ [KEY]: cur });
  } finally { filling = false; }
}
const TWEET = /(?:twitter|x)\.com\/([A-Za-z0-9_]{1,20})\/status\/(\d+)/;
async function saveLink(tab, url, fromPage, extra = {}) {
  const tw = url.match(TWEET);
  if (tw) {   // un tweet es un tweet, venga de donde venga
    const rec = { handle: tw[1], statusId: tw[2], url: `https://x.com/${tw[1]}/status/${tw[2]}` };
    return openPicker(tab.id, { key: tw[2], label: "@" + tw[1], record: rec });
  }
  // un link guardado sin abrirlo (clic derecho en una miniatura): se lee su página. Si tarda, se abre el apartado
  // igual y lo completa después la lectura de a poco
  const meta = fromPage ? await readPageMeta(tab.id)
    : providerOf(url).provider === "page" ? await Promise.race([fetchMeta(url), new Promise((r) => setTimeout(() => r({}), 2500))]) : {};
  const rec = linkRecord(url, { ...meta, ...extra });
  const isVideo = rec.provider === "instagram" ? !!rec.vertical : rec.provider !== "page" || !!rec.video;   // TikTok: siempre video
  return openPicker(tab.id, { key: rec.id, label: (isVideo ? "▶ " : "↗ ") + (rec.title || rec.site), sub: rec.url, record: rec });
}

async function openPicker(tabId, info) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["picker.js"] });
    await chrome.scripting.executeScript({ target: { tabId }, func: (i) => window.__XCP.openFloating(i), args: [info] });
    return { ok: true };
  } catch (e) {
    if (info.record && info.record.kind === "capture") await chrome.storage.local.remove(RAW(info.key));
    return { error: "Chrome no deja abrir Xception en esta página" };
  }
}
async function notice(tabId, text) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["picker.js"] });
    await chrome.scripting.executeScript({ target: { tabId }, func: (t) => window.__XCP.notice(t), args: [text] });
  } catch (e) { }
}

/* ── menú de clic derecho ── */
function makeMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "xcp-link", title: "Guardar link en Xception", contexts: ["link"] });
    chrome.contextMenus.create({ id: "xcp-video", title: "Guardar video en Xception", contexts: ["video"] });
    chrome.contextMenus.create({ id: "xcp-page", title: "Guardar esta página en Xception", contexts: ["page"] });
    chrome.contextMenus.create({ id: "xcp-cap", title: "Capturar un recuadro para Xception", contexts: ["all"] });
  });
}
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "xcp-link") saveLink(tab, info.linkUrl, false);
  if (info.menuItemId === "xcp-page") saveLink(tab, info.pageUrl || tab.url, true);
  if (info.menuItemId === "xcp-cap") startCapture(tab);
  if (info.menuItemId === "xcp-video") {
    const src = info.srcUrl || "";
    // archivo de video con link propio: ese es el link. Si es blob: (YouTube,
    // Instagram…) no existe como link: se guarda la página que lo contiene.
    if (/^https?:/.test(src)) saveLink(tab, src, false, { page: tab.url, title: tab.title });
    else saveLink(tab, info.pageUrl || tab.url, true);
  }
});
chrome.commands.onCommand.addListener((cmd, tab) => { if (cmd === "xcp-capture") startCapture(tab); });

/* ── mensajes: popup, selector de recuadro y apartado ── */
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m) return;
  if (m.type === "xception-sync-now") { flushCaptures().then(() => push(true)).then(() => reply({ done: true })); return true; }
  if (m.type === "xcp-capture-start") { chrome.tabs.get(m.tabId).then(startCapture).then(reply); return true; }
  // el botón flotante de selectores.js (cuando el X+ no apareció porque el sitio cambió): guarda la página de esa pestaña
  if (m.type === "xcp-save-here" && sender.tab) { saveLink(sender.tab, sender.tab.url, true).then(reply); return true; }
  if (m.type === "xcp-save-page") { chrome.tabs.get(m.tabId).then((tab) => saveLink(tab, tab.url, true)).then(reply); return true; }
  if (m.type === "xcp-region" && sender.tab) { onRegion(m, sender.tab); return; }
  if (m.type === "xcp-capture-commit") {
    (async () => {
      const q = (await chrome.storage.local.get(KEY_CAPQ))[KEY_CAPQ] || [];
      if (!q.includes(m.id)) q.push(m.id);
      await chrome.storage.local.set({ [KEY_CAPQ]: q });
      await flushCaptures();
    })();
    return;
  }
  if (m.type === "xcp-capture-discard") { chrome.storage.local.remove(RAW(m.id)); return; }
});

/* ══════════ 4. traer los posts de una cuenta (X, Instagram, TikTok) ══════════ */
importScripts("harvest-bg.js");
