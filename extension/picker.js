/* Xception — selector de colecciones (el apartado del X+), compartido.
   Lo usan los tweets en x.com y, en cualquier otra página, los links, videos y
   capturas. Vive dentro de un shadow DOM: el CSS de la página no lo alcanza y
   el suyo no se derrama sobre la página.
   Se puede inyectar varias veces en la misma pestaña: la segunda no hace nada. */
(() => {
if (window.__XCP) return;

const KEY_ITEMS = "xception-items";
const KEY_COLS = "xception-known-collections";
const KEY_RECENT = "xception-col-recent"; // colección -> último momento en que recibió algo
const KEY_COLORS = "xception-col-colors"; // colección -> grupo elegido a mano

const norm = (s) => s.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
/* YouTube exige "Trusted Types": no deja poner HTML como texto sin una política propia. Con política, el
   apartado anda en cualquier página; si la página no la permite, se usa el texto tal cual (donde no se exige) */
const toHTML = (() => {
  try { if (window.trustedTypes && trustedTypes.createPolicy) { const p = trustedTypes.createPolicy("xception-picker", { createHTML: (s) => s }); return (s) => p.createHTML(s); } } catch (e) { }
  return (s) => s;
})();
/* notas: varias por guardado, cada una con su fecha. Se pueden agregar, corregir y borrar acá o en la app.
   Una nota vieja (un solo texto) pasa a ser la primera; su número sale del texto, igual que en la app, así es la misma */
const fnvH = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + ":" + str.length; };
function notesFrom(it) {
  if (Array.isArray(it.notes)) return it.notes.map((n) => ({ ...n }));
  const t = String(it.note || "").trim();
  return t ? [{ id: "m_" + fnvH(t), t, at: it.savedAt || Date.now() }] : [];
}
const liveNotes = (ns) => ns.filter((n) => !n.del && String(n.t || "").trim());
const notesText = (ns) => liveNotes(ns).sort((a, b) => a.at - b.at).map((n) => n.t).join("\n");
const nid = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// llave de cada guardado: el id del tweet, o el id propio de links y capturas
const keyOf = (i) => (i.kind ? i.id : i.statusId);

/* ── paleta: grupo → color intenso y orden de aparición ───────────────── */
const GROUPS = {
  red:     { order: 1, color: "#FF7A5C" }, // rojo caramelo
  brown:   { order: 2, color: "#D3945A" }, // marrón
  blue:    { order: 3, color: "#6E9BFF" }, // azul no clarito
  orange:  { order: 4, color: "#F5A63F" }, // naranja
  gray:    { order: 5, color: "#AEB6C0" }, // gris antracita
  cyan:    { order: 6, color: "#4FE0D6" }, // turquesa
  green:   { order: 6.3, color: "#7ED957" }, // verde: anuncios y edición (23-11)
  yellow:  { order: 6.6, color: "#F2D94E" }, // amarillo: negocio y marketing (23-11)
  darkmag: { order: 7, color: "#B57BFF" }, // dark magenta
  magenta: { order: 8, color: "#FF6EC7" }, // magenta
  white:   { order: 9, color: "#E8EAF0" }, // blanco: colecciones nuevas sin categoría
};

/* coincidencia exacta y sensible a mayúsculas: "AI" es turquesa, "ai" es magenta */
const EXPLICIT = {};

/* lo guardado, leído una vez y al día con cada cambio. Los botones de cada post lo consultan para pintarse:
   con miles de guardados (una cuenta traída entera), leerlo entero por cada botón trababa la página */
let ITEMS = null, itemsP = null;
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch[KEY_ITEMS]) ITEMS = ch[KEY_ITEMS].newValue || []; });
const cachedItems = () => ITEMS ? Promise.resolve(ITEMS)
  : (itemsP || (itemsP = chrome.storage.local.get(KEY_ITEMS).then((s) => { itemsP = null; if (!ITEMS) ITEMS = s[KEY_ITEMS] || []; return ITEMS; })));

/* colores elegidos a mano desde el popup: mandan sobre la paleta fija */
let OVR = {};
const colorListeners = [];
chrome.storage.local.get(KEY_COLORS).then((s) => { OVR = s[KEY_COLORS] || {}; colorListeners.forEach((f) => f()); });
chrome.storage.onChanged.addListener((ch) => {
  if (ch[KEY_COLORS]) { OVR = ch[KEY_COLORS].newValue || {}; colorListeners.forEach((f) => f()); }
});

function groupOf(name) {
  if (OVR[name]) return OVR[name];
  if (Object.prototype.hasOwnProperty.call(EXPLICIT, name)) return EXPLICIT[name];
  return "darkmag"; // resto (dos caracteres minúscula y cualquier otra) → violeta
}
const colorOf = (n) => GROUPS[groupOf(n)].color;
const orderOf = (n) => GROUPS[groupOf(n)].order;

/* borde y texto en el color; fondo = el negro del panel teñido con ese tono */
function chipStyle(name, on) {
  const c = colorOf(name);
  const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
  return `color:${c};border-color:${c};background:rgba(${r},${g},${b},${on ? 0.26 : 0.11})`;
}
const sortCols = (arr) => [...arr].sort((a, b) => orderOf(a) - orderOf(b) || a.localeCompare(b));

/* ── estilos: van dentro del shadow DOM, así ninguna página los pisa ── */
const CSS = `
:host { all: initial; }
.xcp-pop { position: absolute; z-index: 2147483647; width: 300px; box-sizing: border-box; background: #14171c;
  border: 1px solid #2f3640; border-radius: 12px; box-shadow: 0 10px 40px rgba(0,0,0,.6); color: #e8eaf0;
  font: 13px/1.4 system-ui, sans-serif; padding: 14px; text-align: left;
  color-scheme: dark; /* barras de scroll oscuras aunque la página sea clara */ }
.xcp-pop.fixed { position: fixed; }
.xcp-pop * { box-sizing: border-box; }
.xcp-pop button, .xcp-pop input, .xcp-pop textarea { font-family: inherit; margin: 0; }
/* lo primero del apartado arranca pegado al borde, sea cual sea */
.xcp-pop > :first-child { margin-top: 0; }
.xcp-pop label { display: block; margin: 12px 0 6px; font-size: 12px; color: #9aa3b2; }
.xcp-dim { color: #808a9c; font-size: 11px; }
.xcp-handle { font: 600 13px system-ui, sans-serif; color: #EAF2FF; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.xcp-sub { color: #808a9c; font: 11px system-ui, sans-serif; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* la captura que estás por guardar: confirmar qué quedó antes de elegir colección */
.xcp-prev { display: block; width: 100%; max-height: 170px; object-fit: contain; background: #0b0e12;
  border: 1px solid #2f3640; border-radius: 8px; margin-top: 10px; }
.xcp-already { margin-top: 10px; background: rgba(76,196,76,.07); border: 1px solid rgba(76,196,76,.32); border-radius: 10px; padding: 9px 11px; }
.xcp-already-t { color: #6fdc6f; font: 700 11px system-ui, sans-serif; letter-spacing: .03em; }
.xcp-already-c { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; }
.xcp-mini { border: 1px solid; border-radius: 999px; font: 700 11px/1 system-ui, sans-serif; padding: 4px 9px; }
.xcp-already-g { color: #7d8797; font: 10px system-ui, sans-serif; margin-top: 6px; }
.xcp-already-d { color: #808a9c; font: 10px system-ui, sans-serif; margin-top: 4px; }
.xcp-in { width: 100%; background: #0b0e12; border: 1px solid #2f3640; border-radius: 8px; color: #e8eaf0;
  font-size: 13px; padding: 7px 10px; outline: none; margin-top: 6px; }
.xcp-in:focus { border-color: #EAF2FF; }
.xcp-chips { display: flex; flex-wrap: wrap; gap: 6px; max-height: 200px; overflow-y: auto; padding: 2px;
  scrollbar-width: thin; scrollbar-color: #2f3640 transparent; }
/* apagado vs elegido se distingue por relleno, peso y check, nunca por opacidad */
.xcp-chip { border: 1px solid; border-radius: 999px; cursor: pointer; font: 600 11.5px/1 system-ui, sans-serif;
  letter-spacing: .02em; padding: 6px 11px; transition: box-shadow .12s, filter .12s; }
.xcp-chip:hover { filter: brightness(1.25); }
.xcp-chip.on { font-weight: 800; box-shadow: 0 0 0 2px currentColor inset, 0 0 10px -2px currentColor; }
.xcp-chip.on::after { content: " ✓"; }
.xcp-chip.xcp-flash { animation: xcpFlash .9s ease-out; }
@keyframes xcpFlash { 0% { box-shadow: 0 0 0 2px currentColor inset, 0 0 22px 4px currentColor; } 100% { box-shadow: 0 0 0 2px currentColor inset, 0 0 10px -2px currentColor; } }
@media (prefers-reduced-motion: reduce) { .xcp-chip.xcp-flash { animation: none; } }
/* apretar: 0,96 en 150 ms (nunca deshabilitado, y nada con «reducir movimiento») */
.xcp-chip, .xcp-save, .xcp-cancel, .xcp-tag, .xcp-fold, .xcp-acc, .xcp-nt-x { transition: scale .15s ease-out, box-shadow .12s, filter .12s, background .15s, color .15s, border-color .15s; }
@media (prefers-reduced-motion: no-preference) { :is(.xcp-chip, .xcp-save, .xcp-cancel, .xcp-tag, .xcp-fold, .xcp-acc, .xcp-nt-x):not(:disabled):active { scale: .96; } }
.xcp-tags { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; margin-top: 10px; }
.xcp-tag { background: #0b0e12; border: 1px solid #2f3640; border-radius: 999px; color: #9aa3b2; cursor: pointer; font: 11px system-ui, sans-serif; padding: 3px 9px; }
.xcp-tag:hover { color: #e06c6c; border-color: rgba(224,108,108,.4); }
.xcp-tagin:focus { border-bottom: 1px solid #EAF2FF; }
.xcp-tagin { background: transparent; border: none; border-bottom: 1px dashed #808a9c; color: #e8eaf0; font: 11px system-ui, sans-serif; outline: none; padding: 3px 2px; width: 84px; }
.xcp-row { display: flex; gap: 8px; margin-top: 12px; align-items: center; }
.xcp-save { background: rgba(169,198,255,.15); border: 1px solid rgba(169,198,255,.4); border-radius: 8px; color: #EAF2FF; cursor: pointer; font-weight: 600; padding: 8px 14px; }
.xcp-cancel { background: transparent; border: 1px solid #2f3640; border-radius: 8px; color: #9aa3b2; cursor: pointer; padding: 8px 14px; }
.xcp-recents { max-height: none; overflow: visible; }
/* sin título: la línea punteada es lo que separa el atajo de la lista entera */
.xcp-rec { padding-bottom: 10px; border-bottom: 1px dashed #2f3640; }
.xcp-chips-all { margin-top: 10px; }
/* abierto hacia arriba del X+: los recientes bajan al piso, pegados al botón del que viene el cursor */
.xcp-pop.up .xcp-rec { padding: 10px 0 0; border-bottom: 0; border-top: 1px dashed #2f3640; margin-top: 12px; }
/* notas: a la vista, porque es lo que vas a querer leer después en la app */
.xcp-note { display: block; width: 100%; resize: none; background: #0b0e12; border: 1px solid #2f3640; border-radius: 8px; color: #e8eaf0;
  font-size: 13px; line-height: 1.4; padding: 7px 10px; outline: none; scrollbar-width: thin; scrollbar-color: #2f3640 transparent; }
.xcp-note:focus { border-color: #EAF2FF; }
.xcp-nts { margin-top: 8px; display: flex; flex-direction: column; gap: 5px; max-height: 150px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #2f3640 transparent; }
.xcp-nt { display: flex; gap: 6px; align-items: flex-start; background: #11161d; border: 1px solid #232a33; border-radius: 8px; padding: 6px 8px; }
.xcp-nt-t { flex: 1; min-width: 0; color: #e8eaf0; font-size: 12.5px; line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; cursor: text; }
.xcp-nt-d { color: #808a9c; font: 10.5px system-ui, sans-serif; white-space: nowrap; padding-top: 2px; }
.xcp-nt-x { background: none; border: 0; color: #808a9c; cursor: pointer; font-size: 14px; line-height: 1; padding: 0; min-width: 24px; min-height: 24px; border-radius: 6px;
  display: inline-flex; align-items: center; justify-content: center; }
.xcp-nt-x:hover { color: #e06c5f; }
.xcp-nt-in { flex: 1; min-width: 0; resize: none; background: #0b0e12; border: 1px solid #EAF2FF; border-radius: 6px; color: #e8eaf0; font-size: 12.5px; line-height: 1.4; padding: 4px 6px; outline: none; }
/* etiquetas plegadas: el renglón dice cuáles hay sin abrirlo */
/* el pliegue de etiquetas es un # en la fila de Guardar: no gasta renglón.
   Si hay etiquetas, las muestra; si no, el # solo, apagado */
.xcp-fold { min-width: 0; max-width: 120px; height: 34px; padding: 0 10px; border-radius: 8px; border: 1px solid transparent;
  background: none; color: #808a9c; cursor: pointer; font: 12px system-ui, sans-serif; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.xcp-fold.has { color: #9aa3b2; }
.xcp-fold:hover, .xcp-fold[aria-expanded="true"] { color: #e8eaf0; border-color: #2f3640; background: #0b0e12; }
.xcp-tags[hidden] { display: none; }
/* cuentas: «Cuentas» va siempre (no se toca), sus subcolecciones al lado; abajo, las colecciones comunes */
.xcp-accs { padding-bottom: 10px; margin-bottom: 10px; border-bottom: 1px dashed #2f3640; }
/* la cuenta del autor, al pie: es otra cosa (una persona, no el post), por eso va separada y chica */
.xcp-author { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding-top: 8px; border-top: 1px dashed #2f3640; font-size: 12px; color: #9aa3b2; min-width: 0; }
.xcp-pop .xcp-au-save { background: none; border: 0; color: #cfd5df; cursor: pointer; padding: 2px 0; margin: 0; font: inherit; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.xcp-pop .xcp-au-save:hover { color: #EAF2FF; }
.xcp-au-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.xcp-au-t b { color: #EAF2FF; font-weight: 600; }
.xcp-pop .xcp-au-go { background: none; border: 1px solid #2f3640; border-radius: 6px; color: #9aa3b2; cursor: pointer; padding: 3px 8px; margin: 0; font: inherit; flex-shrink: 0; }
.xcp-pop .xcp-au-go:hover { color: #e8eaf0; border-color: #4a5363; }
.xcp-author.flash .xcp-au-t { animation: xcpfl 1.4s ease-out; }
@keyframes xcpfl { from { color: #EAF2FF; } to { color: #9aa3b2; } }
.xcp-acc { border: 1px solid #E8EAF0; border-radius: 999px; background: rgba(232,234,240,.16); color: #E8EAF0; font: 800 11.5px/1 system-ui, sans-serif; padding: 6px 11px; }
.xcp-pop .xcp-newsub { margin-top: 8px; }
/* el reset de márgenes de botones y campos tiene más peso: estos van con el prefijo */
.xcp-pop .xcp-newcol, .xcp-pop .xcp-note { margin-top: 8px; }
.xcp-pop .xcp-fold { margin-left: auto; }
/* cada categoría de color empieza su propio renglón */
.xcp-break { flex-basis: 100%; height: 0; }
/* fuera de x.com no hay botón X+: esta etiqueta fija arriba a la derecha dice qué se está guardando */
.xcp-badge { position: fixed; top: 14px; right: 14px; z-index: 2147483647; max-width: 300px; box-sizing: border-box;
  background: #0f1218; border: 1px solid #4a5568; border-radius: 999px; color: #7B8CFF; font: 600 12px/1 system-ui, sans-serif;
  padding: 7px 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; box-shadow: 0 6px 24px rgba(0,0,0,.5); }
.xcp-badge.ok { color: #6fdc6f; border-color: rgba(76,196,76,.5); }
.xcp-badge.err { color: #e06c6c; border-color: rgba(224,108,108,.5); }
`;

/* ── un solo anfitrión por pestaña, con su shadow root ── */
let host = null, root = null, cur = null;   // cur = apartado abierto { pop, commit, finish }
function ensureRoot() {
  if (host && host.isConnected) return root;
  host = document.createElement("xception-picker");
  host.style.cssText = "position:absolute;top:0;left:0;width:0;height:0;z-index:2147483647";
  // cerrado: la página donde se abre (x.com, cualquier sitio) no puede leer tus colecciones ni tus notas desde afuera
  root = host.attachShadow({ mode: "closed" });
  const st = document.createElement("style");
  st.textContent = CSS;
  root.appendChild(st);
  (document.body || document.documentElement).appendChild(host);
  return root;
}

function closePopover() {
  if (!cur) return;
  const c = cur; cur = null;
  c.pop.remove();
  c.finish();
}

/* clic afuera: si ya habías entrado al apartado, cuenta como salir (guarda); si no, solo cierra */
document.addEventListener("click", (e) => {
  if (!cur) return;
  const path = e.composedPath();
  if (host && path.includes(host)) return;
  if (path.some((n) => n.classList && n.classList.contains("xcp-btn"))) return;
  cur.commit();
}, true);

/* ── el apartado ──────────────────────────────────────────────────────
   anchor: el elemento junto al que aparece (el X+, o la etiqueta flotante)
   info:   { key, label, sub?, preview?, record }   record = lo que se guarda
   opts:   { fixed, onSaved(sel), onCancel() } */
async function open(anchor, info, opts = {}) {
  closePopover();
  ensureRoot();

  const store = await chrome.storage.local.get([KEY_ITEMS, KEY_COLS, KEY_RECENT]);
  const items = store[KEY_ITEMS] || [];
  const known = [...(store[KEY_COLS] || [])];
  const saved = items.find((i) => keyOf(i) === info.key);
  // una página ya guardada que se vuelve a guardar: lo que ahora se encontró (su reproductor, su video, su imagen)
  // se suma en el acto, aunque en el apartado no cambies nada
  if (saved && info.record && info.record.kind === "link") {
    const add = ["player", "video", "videoType", "image"].filter((k) => info.record[k] && !saved[k]);
    if (add.length) { for (const k of add) saved[k] = info.record[k]; await chrome.storage.local.set({ [KEY_ITEMS]: items }); }
  }
  /* una CUENTA (perfil de X o Instagram) va siempre a «Cuentas»; además, a las subcolecciones de
     Cuentas ("Cuentas/Diseño") y, si querés, a colecciones comunes. Los posts no ven esas colecciones. */
  const ACC = "Cuentas", SUBP = "Cuentas/";
  const isAcc = !!(info.record && info.record.kind === "account");
  const isAccCol = (c) => c === ACC || c.startsWith(SUBP);
  /* 27-11 (decisión de diseño: las cuentas no conviven con las colecciones): además de Cuentas, los posts traídos de una cuenta
     («@x», «@x · ig», «@x · tiktok»: HV_NET de harvest-bg.js) no se ofrecen como colección. Si el post ya está ahí,
     sigue estando (va en sel sin mostrarse). Mismo criterio en popup.js (isAccountCol) y en la app (notCol) */
  const isAccountCol = (c) => isAccCol(c) || /^@[\w.]+( · (ig|tiktok))?$/.test(c);
  // en el apartado de un post: la cuenta de su autor, para guardarla desde el feed
  const author = !isAcc && info.author && info.author.id ? info.author : null;
  let authorSaved = author ? items.find((i) => keyOf(i) === author.id) || null : null;

  // las 5 colecciones que recibieron algo más recientemente.
  // Sin registro (datos viejos), se deduce de la fecha de cada guardado.
  const stored = store[KEY_RECENT] || {};
  const recentMap = { ...stored };
  for (const it of items)
    for (const c of it.collections)
      if (!(c in stored)) recentMap[c] = Math.max(recentMap[c] || 0, it.savedAt || 0);
  const recents = isAcc ? [] : Object.keys(recentMap)
    .filter((c) => known.includes(c) && !isAccountCol(c))
    .sort((a, b) => recentMap[b] - recentMap[a])
    .slice(0, 5);

  // arranca marcado con lo que ya está guardado: así lo recuerda al reabrir
  let sel = saved ? saved.collections.filter((c) => !(isAcc && c === ACC)) : [];
  let removeAcc = false;
  const isTweet = !!(info.record && !info.record.kind);
  let tags = saved ? [...(saved.tags || [])] : [];
  let note = "";                                   // lo que estás escribiendo para agregar
  let notes = saved ? notesFrom(saved) : [];        // las que ya tiene (con las borradas, para que el borrado viaje)
  const initNotes = JSON.stringify(notes);
  let editing = null;                               // la nota que estás corrigiendo
  let tagsOpen = false;   // las etiquetas arrancan plegadas

  const pop = document.createElement("div");
  pop.className = "xcp-pop" + (opts.fixed ? " fixed" : "");
  root.appendChild(pop);
  // lo que tipeás acá no sale del apartado: en x.com las letras sueltas son atajos de la página
  for (const t of ["keydown", "keypress", "keyup"])
    pop.addEventListener(t, (e) => { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.stopPropagation(); });

  // dentro de la pantalla visible, sin mover el scroll: debajo del ancla si
  // entra, si no arriba, y si tampoco, pegado al borde.
  // La dirección (abajo / arriba del ancla) se decide al abrir y no cambia: si al
  // desplegar las etiquetas creciera, crece hacia el lado contrario al botón.
  let dir = null;
  function place() {
    const r = anchor.getBoundingClientRect();
    const m = 8, vh = window.innerHeight;
    if (!dir) {
      const h0 = pop.offsetHeight;
      if (r.bottom + m + h0 <= vh - m) dir = "down";
      else if (r.top - m - h0 >= m) dir = "up";
      else { const t0 = Math.max(m, vh - m - h0); dir = (t0 + h0 / 2 < (r.top + r.bottom) / 2) ? "up" : "down"; }
    }
    // los recientes, del lado del botón: arriba si abre hacia abajo, en el piso si abre hacia arriba
    const up = dir === "up";
    pop.classList.toggle("up", up);
    const rec = pop.querySelector(".xcp-rec");
    if (rec && up && rec !== pop.lastElementChild) pop.appendChild(rec);
    const h = pop.offsetHeight;
    let top = up ? r.top - m - h : r.bottom + m;
    top = Math.max(m, Math.min(top, vh - m - h));
    const left = Math.max(m, Math.min(r.left, window.innerWidth - 300 - m));
    const ox = opts.fixed ? 0 : window.scrollX, oy = opts.fixed ? 0 : window.scrollY;
    pop.style.top = `${oy + top}px`;
    pop.style.left = `${ox + left}px`;
  }

  const chipHtml = (c, label = c) =>
    `<button class="xcp-chip${sel.includes(c) ? " on" : ""}" style="${chipStyle(c, sel.includes(c))}" data-col="${esc(c)}">${esc(label)}</button>`;
  const shown = (c) => (c.startsWith(SUBP) ? "Cuentas › " + c.slice(SUBP.length) : c);

  let flushInputs = () => {}, finishNotes = () => {};
  /* guardar la cuenta del autor: un clic y queda en Cuentas, sin cerrar el apartado del post.
     Ya guardada, "editar ›" pasa al apartado de la cuenta (subcolecciones, nota) */
  const subsOf = (it) => it.collections.filter((c) => c.startsWith(SUBP)).map((c) => c.slice(SUBP.length));
  const authorRow = () => authorSaved
    ? `<span class="xcp-au-t" title="${esc("Cuenta guardada en " + authorSaved.collections.map(shown).join(", "))}">◉ @${esc(author.handle)} <b>✓</b> ${esc(subsOf(authorSaved).length ? subsOf(authorSaved).join(" · ") : "en Cuentas")}</span><button class="xcp-au-go" title="Subcolecciones, colecciones y nota de la cuenta">editar ›</button>`
    : `<button class="xcp-au-save" title="${author.platform === "instagram" ? "La guarda en Cuentas con su @. Nombre y bio se completan solos la próxima vez que abras su perfil"
      : author.platform === "tiktok" ? "La guarda en Cuentas con su nombre y @ (sin foto: las de TikTok vencen). La bio se completa sola la próxima vez que abras su perfil"
      : author.platform === "youtube" ? "Guarda el canal en Cuentas con su nombre, @ y foto. La descripción se completa sola la próxima vez que abras el canal"
      : "La guarda en Cuentas con su nombre, @ y foto. La bio se completa sola la próxima vez que abras su perfil"}">◉ Guardar la cuenta @${esc(author.handle)}</button>`;
  let authorP = Promise.resolve();   // el guardado del post espera a este: así uno no pisa al otro
  function wireAuthor() {
    const asv = pop.querySelector(".xcp-au-save");
    if (asv) asv.addEventListener("mousedown", (e) => { e.preventDefault(); saveAuthor(); });
    const ago = pop.querySelector(".xcp-au-go");
    if (ago) ago.addEventListener("mousedown", (e) => { e.preventDefault(); switchToAuthor(); });
  }
  function saveAuthor() {
    authorP = authorP.then(async () => {
      const s = await chrome.storage.local.get([KEY_ITEMS, KEY_COLS]);
      const list = s[KEY_ITEMS] || [];
      let it = list.find((i) => keyOf(i) === author.id);
      if (!it) { it = { ...author, collections: [ACC], tags: [], note: "", savedAt: Date.now() }; list.push(it); }
      await chrome.storage.local.set({ [KEY_ITEMS]: list, [KEY_COLS]: [...new Set([...(s[KEY_COLS] || []), ACC])].sort() });
      authorSaved = it;
      const box = pop.querySelector(".xcp-author");
      if (box) { box.innerHTML = toHTML(authorRow()); wireAuthor(); box.classList.add("flash"); }
      opts.onAuthorSaved && opts.onAuthorSaved(it.collections);
    }).catch((err) => opts.onError && opts.onError(err));
  }
  async function switchToAuthor() {
    flushInputs();
    const changed = JSON.stringify([...sel].sort()) !== initSel || JSON.stringify([...tags].sort()) !== initTags || note.trim() !== initNote || JSON.stringify(notes) !== initNotes;
    if (changed) await save(); else closePopover();   // lo elegido para el post no se pierde
    await authorP;
    open(anchor, { key: author.id, label: "@" + author.handle, record: author }, { onSaved: opts.onAuthorSaved, onError: opts.onError, switched: true });
  }
  let centerOn = null;   // la colección recién escrita: la lista la centra al redibujar
  function render() {
    // si algo obliga a redibujar (nueva colección, etiqueta), la lista vuelve al mismo lugar
    const prevScroll = pop.querySelector(".xcp-chips-all")?.scrollTop || 0;
    const centerNow = centerOn; centerOn = null;
    const ta0 = pop.querySelector(".xcp-note"); if (ta0) note = ta0.value;   // no perder lo escrito al redibujar
    const ed0 = pop.querySelector(".xcp-nt-in"); if (ed0 && editing) editing.draft = ed0.value;
    const pool = [...new Set([...known, ...sel])];
    const all = sortCols(pool.filter((c) => !isAccountCol(c)));
    const savedShown = saved ? saved.collections.filter((c) => !isAccountCol(c) || isAccCol(c)) : [];   // Cuentas sí se nombra en la cuenta misma
    const subs = pool.filter((c) => c.startsWith(SUBP)).sort((a, b) => a.localeCompare(b));
    pop.innerHTML = toHTML(`
      ${isTweet ? "" : `<div class="xcp-handle" title="${esc(info.label)}">${esc(info.label)}</div>`}
      ${info.sub ? `<div class="xcp-sub" title="${esc(info.sub)}">${esc(info.sub)}</div>` : ""}
      ${info.preview ? `<img class="xcp-prev" src="${esc(info.preview)}" alt="">` : ""}
      ${recents.length ? `<div class="xcp-rec" title="Recientes · también están en la lista">
      <div class="xcp-chips xcp-recents">${recents.map((c) => chipHtml(c)).join("")}</div></div>` : ""}
      ${saved && saved.collections.length ? `<div class="xcp-already">
        <div class="xcp-already-t">${savedShown.length ? "✓ Ya lo guardaste en" : "✓ Ya está: traído de su cuenta"}</div>
        ${savedShown.length ? `<div class="xcp-already-c">${sortCols(savedShown).map((c) => `<span class="xcp-mini" style="${chipStyle(c, true)}">${esc(shown(c))}</span>`).join("")}</div>` : ""}
        ${(saved.tags || []).length ? `<div class="xcp-already-g">${saved.tags.map((t) => "#" + esc(t)).join(" ")}</div>` : ""}
        <div class="xcp-already-d">guardado el ${new Date(saved.savedAt).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" })}</div>
      </div>` : ""}
      ${isAcc ? `<div class="xcp-accs">
        <div class="xcp-chips xcp-subs"><span class="xcp-acc" title="Toda cuenta guardada va acá">✓ Cuentas</span>${subs.map((c) => chipHtml(c, c.slice(SUBP.length))).join("")}</div>
        <input class="xcp-in xcp-newsub" placeholder="+ subcolección de Cuentas" autocomplete="off"></div>` : ""}
      <div class="xcp-chips xcp-chips-all">
        ${all.map((c, i) => (i && groupOf(c) !== groupOf(all[i - 1]) ? '<span class="xcp-break"></span>' : "") + chipHtml(c)).join("")}
      </div>
      <input class="xcp-in xcp-newcol" placeholder="${isAcc ? "+ también en una colección nueva" : "+ nueva colección"}" autocomplete="off">
      ${liveNotes(notes).length ? `<div class="xcp-nts">${liveNotes(notes).sort((a, b) => a.at - b.at).map((n) => `<div class="xcp-nt" data-id="${esc(n.id)}">
        ${editing && editing.id === n.id ? `<textarea class="xcp-nt-in" rows="2">${esc(editing.draft)}</textarea>` : `<span class="xcp-nt-t" title="Tocá para corregirla">${esc(n.t)}</span>`}
        <span class="xcp-nt-d">${new Date(n.at).toLocaleDateString("es-AR", { day: "numeric", month: "short" })}</span>
        <button class="xcp-nt-x" title="Borrar esta nota">×</button></div>`).join("")}</div>` : ""}
      <textarea class="xcp-note" rows="2" placeholder="${liveNotes(notes).length ? "+ otra nota" : isAcc ? "Nota: por qué la seguís, qué hace…" : "Nota: por qué lo guardás…"}">${esc(note)}</textarea>
      <div class="xcp-tags"${tagsOpen ? "" : " hidden"}>
        ${tags.map((t) => `<button class="xcp-tag" data-tag="${esc(t)}">#${esc(t)} ×</button>`).join("")}
        <input class="xcp-tagin" placeholder="+ etiqueta" autocomplete="off">
      </div>
      <div class="xcp-row">
        <button class="xcp-save">${isAcc || sel.length ? "Guardar" : saved ? "Quitar del archivo" : "Guardar"}</button>
        <button class="xcp-cancel">Cancelar</button>
        ${isAcc && saved ? `<button class="xcp-cancel xcp-unacc" title="Sacarla de Cuentas y de todas sus colecciones">Quitar</button>` : ""}
        <button class="xcp-fold${tags.length ? " has" : ""}" aria-expanded="${tagsOpen}" title="Etiquetas (coma o Enter)">${tags.length ? tags.map((t) => "#" + esc(t)).join(" ") : "#"}</button>
      </div>
      ${author ? `<div class="xcp-author">${authorRow()}</div>` : ""}
    `);
    wireAuthor();

    pop.querySelectorAll(".xcp-chip").forEach((c) => c.addEventListener("click", () => toggleCol(c.dataset.col)));
    const all2 = pop.querySelector(".xcp-chips-all");
    if (all2) all2.scrollTop = prevScroll;
    if (all2 && centerNow) {
      const ch = [...all2.querySelectorAll(".xcp-chip")].find((c) => c.dataset.col === centerNow);
      if (ch) {
        const r = ch.getBoundingClientRect(), b = all2.getBoundingClientRect();
        const top = Math.max(0, Math.min(all2.scrollHeight - all2.clientHeight, all2.scrollTop + (r.top - b.top) - (b.height - r.height) / 2));
        const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
        all2.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
        ch.classList.add("xcp-flash");
      }
    }
    const img = pop.querySelector(".xcp-prev");
    if (img && !img.complete) img.addEventListener("load", place, { once: true });
    if (pop.isConnected) place();

    const ta = pop.querySelector(".xcp-note");
    ta.addEventListener("input", () => { note = ta.value; });
    // corregir una nota: tocás el texto; Enter (o salir) la deja, Esc la descarta. × la borra
    const endEdit = (keep) => {
      if (!editing) return;
      const n = notes.find((x) => x.id === editing.id), v = editing.draft.trim();
      if (keep && n && v !== n.t) { if (v) { n.t = v; n.ed = Date.now(); } else { n.del = n.ed = Date.now(); n.t = ""; } }
      editing = null;
    };
    pop.querySelectorAll(".xcp-nt-t").forEach((el) => el.addEventListener("click", () => {
      endEdit(true); const n = notes.find((x) => x.id === el.closest(".xcp-nt").dataset.id); if (!n) return;
      editing = { id: n.id, draft: n.t }; render();
      const inp = pop.querySelector(".xcp-nt-in"); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }));
    const ein = pop.querySelector(".xcp-nt-in");
    if (ein) {
      ein.addEventListener("input", () => { editing.draft = ein.value; });
      ein.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); endEdit(true); render(); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); endEdit(false); render(); }
      });
    }
    pop.querySelectorAll(".xcp-nt-x").forEach((b) => b.addEventListener("click", () => {
      endEdit(true); const n = notes.find((x) => x.id === b.closest(".xcp-nt").dataset.id); if (n) { n.del = n.ed = Date.now(); n.t = ""; } render();
    }));
    finishNotes = () => endEdit(true);
    const fb = pop.querySelector(".xcp-fold"), tg = pop.querySelector(".xcp-tags");
    fb.addEventListener("click", () => {
      tagsOpen = !tagsOpen; tg.hidden = !tagsOpen; fb.setAttribute("aria-expanded", tagsOpen);
      if (tagsOpen) tg.querySelector(".xcp-tagin").focus({ preventScroll: true });
      place();
    });

    const ns = pop.querySelector(".xcp-newsub");
    const addSub = (redraw = true) => {
      if (!ns) return false;
      const v = ns.value.trim().replace(/\//g, "-");
      ns.value = "";
      const full = SUBP + v;
      if (!v || sel.includes(full)) return false;
      sel.push(full);
      if (!known.includes(full)) { known.push(full); created.add(full); OVR[full] = "white"; }
      if (redraw) render();
      return true;
    };
    if (ns) {
      ns.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addSub(); if (!inside) leaveSoon(); } });
      ns.addEventListener("blur", () => addSub(false));
    }
    const ua = pop.querySelector(".xcp-unacc");
    if (ua) ua.addEventListener("mousedown", (e) => { e.preventDefault(); removeAcc = true; sel = []; save(); });

    const nc = pop.querySelector(".xcp-newcol");
    const addCol = (redraw = true) => {
      const v = nc.value.trim();
      nc.value = "";
      if (!v) return false;
      centerOn = v;
      if (sel.includes(v)) { if (redraw) render(); return false; }
      sel.push(v);
      if (!known.includes(v)) { known.push(v); created.add(v); OVR[v] = "white"; }
      if (redraw) render();
      return true;
    };
    nc.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); addCol(); if (!inside) leaveSoon(); else { const n2 = pop.querySelector(".xcp-newcol"); if (n2) n2.focus({ preventScroll: true }); } }   // Enter con el cursor afuera: terminaste, guarda
    });
    // sin redibujar: redibujar en blur mataba el clic que venía en camino
    nc.addEventListener("blur", () => addCol(false));

    pop.querySelectorAll(".xcp-tag").forEach((t) =>
      t.addEventListener("click", () => { tags = tags.filter((x) => x !== t.dataset.tag); render(); }));
    const ti = pop.querySelector(".xcp-tagin");
    const addTag = (redraw = true) => {
      const v = norm(ti.value);
      ti.value = "";
      if (!v || tags.includes(v)) return;
      tags.push(v);
      if (redraw) { render(); pop.querySelector(".xcp-tagin").focus({ preventScroll: true }); }
    };
    ti.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); if (e.key === "Enter" && !inside) leaveSoon(); }
    });
    ti.addEventListener("blur", () => addTag(false));

    // mousedown dispara ANTES que el blur de los inputs: el clic nunca se pierde
    pop.querySelector(".xcp-cancel").addEventListener("mousedown", (e) => { e.preventDefault(); closePopover(); });
    pop.querySelector(".xcp-save").addEventListener("mousedown", (e) => {
      e.preventDefault();
      addCol(false); addSub(false);   // toma lo tipeado sin redibujar
      addTag(false);
      save();
    });
    flushInputs = () => { addCol(false); addSub(false); addTag(false); note = ta.value; finishNotes(); };
  }

  /* ── el apartado vive mientras el cursor está encima ──
     Al salir, guarda lo elegido y se cierra. Resguardos:
     · si estás escribiendo un nombre, no se cierra hasta que termines (Enter)
     · si no cambiaste nada, solo se cierra, sin "guardado" */
  let inside = false, entered = false, leaveT = null;
  const initSel = JSON.stringify([...sel].sort()), initTags = JSON.stringify([...tags].sort()), initNote = note.trim();
  const typing = () => {
    const a = root.activeElement;
    return a && pop.contains(a) && a.tagName === "INPUT" && a.value.trim() !== "";
  };
  function commitAndClose() {
    if (!pop.isConnected) return;
    if (typing()) return;                      // se reintenta al apretar Enter
    flushInputs();
    // una cuenta nueva va a Cuentas aunque no elijas nada más: entrar al apartado y salir ya la guarda
    const changed = JSON.stringify([...sel].sort()) !== initSel || JSON.stringify([...tags].sort()) !== initTags || note.trim() !== initNote || JSON.stringify(notes) !== initNotes || (isAcc && !saved);
    if (!changed) { closePopover(); return; }
    save();
  }
  function leaveSoon() { clearTimeout(leaveT); leaveT = setTimeout(commitAndClose, 0); }
  pop.addEventListener("mouseenter", () => { inside = entered = true; clearTimeout(leaveT); });
  // abierto desde el apartado de un post: ya estabas adentro. Clic afuera guarda lo que cambies
  if (opts.switched) entered = true;
  // salir del apartado: guarda y cierra en el acto
  pop.addEventListener("mouseleave", () => { inside = false; if (entered) commitAndClose(); });
  // si salís del ancla sin llegar a entrar al apartado, también se cierra (nada que guardar).
  // Margen de 250 ms para cruzar los 8 px que separan el ancla del apartado.
  anchor.addEventListener("mouseleave", () => {
    if (!entered && pop.isConnected) { clearTimeout(leaveT); leaveT = setTimeout(() => { if (!entered) commitAndClose(); }, 250); }
  }, { once: true });

  // cambia el estado sin tocar el DOM de la lista: el scroll no se mueve.
  function toggleCol(n) {
    sel = sel.includes(n) ? sel.filter((x) => x !== n) : [...sel, n];
    const on = sel.includes(n);
    pop.querySelectorAll(".xcp-chip").forEach((c) => {
      if (c.dataset.col !== n) return;
      c.classList.toggle("on", on);
      c.setAttribute("style", chipStyle(n, on));
    });
    const sb = pop.querySelector(".xcp-save");
    if (sb) sb.textContent = isAcc || sel.length ? "Guardar" : saved ? "Quitar del archivo" : "Guardar";
  }

  const created = new Set();   // colecciones inventadas en este apartado
  let saving = false, result = null;   // result: colecciones con que quedó guardado
  async function save() {
    finishNotes();
    if (note.trim()) { const now = Date.now(); notes.push({ id: nid(), t: note.trim(), at: now, ed: now }); note = ""; }
    if (saving) return;
    saving = true;
    const fin = isAcc ? (removeAcc ? [] : [ACC, ...sel.filter((c) => c !== ACC)]) : [...sel];
    result = fin;
    closePopover();   // desaparece en el acto; el guardado sigue por detrás
    try {
      await authorP;
      const s = await chrome.storage.local.get([KEY_ITEMS, KEY_COLS, KEY_RECENT]);
      let list = s[KEY_ITEMS] || [];
      const cols = new Set([...(s[KEY_COLS] || []), ...fin]);
      // solo cuentan como "recientes" las colecciones que recién recibieron esto
      const rec = { ...(s[KEY_RECENT] || {}) };
      const before = new Set(saved ? saved.collections : []);
      const now = Date.now();
      fin.forEach((c) => { if (!before.has(c) && !isAccCol(c)) rec[c] = now; });
      if (!fin.length) {
        list = list.filter((i) => keyOf(i) !== info.key);   // sin colecciones = fuera
      } else {
        const prev = list.find((i) => keyOf(i) === info.key);
        if (prev) {
          prev.collections = [...fin]; prev.tags = [...tags]; prev.notes = notes; prev.note = notesText(notes);
          if (isAcc) Object.assign(prev, info.record);   // una cuenta: nombre y bio al día
          // una página guardada de nuevo: si ahora se encontró su reproductor (o su video, su imagen), se suma
          else if (info.record && info.record.kind === "link") for (const k of ["player", "video", "videoType", "image"]) if (info.record[k] && !prev[k]) prev[k] = info.record[k];
        }
        else list.push({ ...info.record, collections: [...fin], tags: [...tags], notes, note: notesText(notes), savedAt: now });
      }
      // las colecciones nuevas quedan guardadas como blancas (solo si siguen elegidas)
      const colorStore = (await chrome.storage.local.get(KEY_COLORS))[KEY_COLORS] || {};
      for (const c of created) if (fin.includes(c) && !colorStore[c]) colorStore[c] = "white";
      await chrome.storage.local.set({ [KEY_ITEMS]: list, [KEY_COLS]: [...cols].sort(), [KEY_RECENT]: rec, [KEY_COLORS]: colorStore });
      opts.onSaved && opts.onSaved(fin, saved);
    } catch (err) {
      opts.onError && opts.onError(err);
    }
  }

  cur = {
    pop,
    commit: () => { clearTimeout(leaveT); entered ? commitAndClose() : closePopover(); },
    // al cerrar sin guardar nada nuevo: avisar (una captura descartada se borra)
    finish: () => { if (!result || (!result.length && !saved)) opts.onCancel && opts.onCancel(); },
  };

  render();
  place();
  pop.querySelector(".xcp-newcol").focus({ preventScroll: true });
  pop.addEventListener("keydown", (e) => { if (e.key === "Escape") closePopover(); });
}

/* ── fuera de x.com: etiqueta fija arriba a la derecha + el apartado debajo ── */
function openFloating(info) {
  ensureRoot();
  root.querySelector(".xcp-badge")?.remove();
  const badge = document.createElement("div");
  badge.className = "xcp-badge";
  badge.textContent = "Xception · " + info.label;
  root.appendChild(badge);
  const done = (cls, text, ms) => {
    badge.className = "xcp-badge " + cls; badge.textContent = text;
    setTimeout(() => badge.remove(), ms);
  };
  open(badge, info, {
    fixed: true,
    onSaved: (sel) => {
      done("ok", sel.length ? "✓ guardado en " + sortCols(sel).join(", ") : "× quitado", 1600);
      if (info.record && info.record.kind === "capture" && sel.length) chrome.runtime.sendMessage({ type: "xcp-capture-commit", id: info.key });
    },
    onCancel: () => {
      badge.remove();
      if (info.record && info.record.kind === "capture") chrome.runtime.sendMessage({ type: "xcp-capture-discard", id: info.key });
    },
    onError: () => done("err", "✕ no se guardó", 2400),
  });
}

/* aviso suelto (página donde no se puede abrir nada, error de captura, etc.) */
function notice(text, cls = "err") {
  ensureRoot();
  root.querySelector(".xcp-badge")?.remove();
  const b = document.createElement("div");
  b.className = "xcp-badge " + cls; b.textContent = text;
  root.appendChild(b);
  setTimeout(() => b.remove(), 2600);
}

window.__XCP = { open, openFloating, notice, close: closePopover, keyOf, groupOf, colorOf, sortCols, chipStyle, items: cachedItems,
  onColors: (f) => colorListeners.push(f), KEY_ITEMS, KEY_COLORS };
})();
