/* Xception — Instagram.
   1) Sin sesión, Instagram tapa la página con avisos de "Registrate / Entrar" y bloquea
      el scroll. Se esconden apenas aparecen y el scroll vuelve. Con sesión no aparecen:
      esta parte no encuentra nada y no hace nada. No usa ninguna cuenta.
   2) Junto al botón Guardar de cada post, un X+ que guarda el LINK del post (no el archivo). */
(() => {
if (window.__XCP_IG) return; window.__XCP_IG = true;

/* ── 1. avisos de cuenta ─────────────────────────────────────────────── */
const ACC = 'a[href*="/accounts/login"],a[href*="/accounts/emailsignup"],a[href*="/accounts/signup"]';
const ACC_TXT = /^(registrarte|regístrate|registrate|crear cuenta( nueva)?|entrar|iniciar sesión|inicia sesión|log in|sign up|create new account)$/i;
const css = document.createElement("style");
css.textContent = "[data-xcp-hide]{display:none!important}";
(document.head || document.documentElement).appendChild(css);

// Guardar sin guardar / ya guardado. El ya guardado cambia según el idioma: «Eliminar», «Quitar» o «Suprimir»
// (Instagram en español de España, medido en tu cuenta)
const SAVE = ["Guardar", "Eliminar", "Quitar", "Suprimir", "Save", "Remove"].map((l) => `svg[aria-label="${l}"]`).join(",");
const LIKE = 'svg[aria-label="Me gusta"],svg[aria-label="Ya no me gusta"],svg[aria-label="Like"],svg[aria-label="Unlike"]';
// la barra de un post también tiene Comentar o Compartir (la fila de un comentario tiene Me gusta, pero no esos)
const BAR2 = 'svg[aria-label="Comentar"],svg[aria-label="Compartir"],svg[aria-label="Comment"],svg[aria-label="Share"]';
// sin sesión no hay <article>: un post se reconoce por sus botones (Me gusta, Guardar) o su fecha
const POSTISH = "article,main,[role=main],nav,time," + SAVE + "," + LIKE;
const hasPost = (el) => !!el.querySelector(POSTISH);
// un aviso de cuenta: habla de entrar o registrarse y no tiene ningún post adentro
function isWall(el) {
  if (hasPost(el)) return false;
  if (el.querySelector(ACC)) return true;
  const t = [...el.querySelectorAll("a,button,[role=button]")].map((b) => (b.innerText || "").trim()).filter(Boolean);
  return t.length > 0 && t.length <= 10 && t.some((x) => ACC_TXT.test(x));
}
// lo que tapa: el aviso con su fondo oscuro. Se sube hasta justo antes de la página
// (body, main, o algo que ya contiene el post): en el post, el aviso vive adentro de <main>
function coverOf(el) {
  let top = el;
  for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (n.matches("main,[role=main],section,nav,header") || hasPost(n)) break;
    top = n;
  }
  return top;
}
const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const forced = new Set();   // lo que se tocó para destrabar el scroll, para devolverlo si abrís un post en ventana
let walls = 0;
function sweep() {
  // ventanas de aviso: primero su propia ✕ (así Instagram limpia lo suyo), y se esconden igual
  for (const d of document.querySelectorAll('[role=dialog],[aria-modal="true"]')) {
    if (d.closest("[data-xcp-hide]") || !isWall(d)) continue;
    const x = d.querySelector('svg[aria-label="Cerrar"],svg[aria-label="Close"]');
    const b = x && x.closest('[role=button],button');
    coverOf(d).setAttribute("data-xcp-hide", ""); walls++;
    if (b) try { b.click(); } catch (e) { }
  }
  // franjas fijas abajo con "Entrar / Registrarte" (la barra de arriba es la de Instagram y se deja)
  for (const a of document.querySelectorAll(ACC)) {
    if (a.closest("[data-xcp-hide]")) continue;
    let n = a, fixed = null;
    for (let i = 0; i < 14 && n && n !== document.body; i++, n = n.parentElement) {
      if (getComputedStyle(n).position === "fixed") { fixed = n; break; }
    }
    if (!fixed || hasPost(fixed)) continue;
    const r = fixed.getBoundingClientRect();
    if (r.top >= innerHeight * 0.5 && r.height < innerHeight * 0.5) { coverOf(fixed).setAttribute("data-xcp-hide", ""); walls++; }
  }
  if (!walls) return;   // con sesión no hay avisos: no se toca nada más
  // el scroll: con la ventana abierta, Instagram fija la página (position: fixed) o le saca el overflow.
  // Si lo único abierto eran avisos escondidos, se destraba; si abrís un post en ventana, se le devuelve.
  const realDialog = [...document.querySelectorAll('[role=dialog],[aria-modal="true"]')].some((d) => !d.closest("[data-xcp-hide]") && visible(d));
  if (realDialog) { for (const [el, prop] of forced) el.style.removeProperty(prop); forced.clear(); return; }
  for (const el of [document.documentElement, document.body]) {
    if (el && (getComputedStyle(el).overflow === "hidden" || getComputedStyle(el).overflowY === "hidden")) { el.style.setProperty("overflow", "auto", "important"); forced.add([el, "overflow"]); }
  }
  const main = document.querySelector("main,[role=main]");   // la página fijada es un contenedor de <main>
  for (let n = main && main.parentElement; n && n !== document.body; n = n.parentElement) {
    if (getComputedStyle(n).position !== "fixed") continue;
    n.style.setProperty("position", "relative", "important"); forced.add([n, "position"]);
  }
}

/* ── 2. el X+ junto a Guardar ────────────────────────────────────────── */
const XCP = window.__XCP;
const CODE = /\/(p|reel|reels|tv)\/(?!audio\/)([\w-]{5,})/;     // /reels/audio/… es la música, no un reel
/* de quién es el post. Con sesión Instagram ya no usa <header>: el @ se saca, en este orden, de
   1) el link al mismo post con el @ adelante (/usuario/reel/CODIGO/), que no deja dudas
   2) el <header> (sin sesión todavía existe)
   3) el primer link a un perfil que muestra un nombre: en una colaboración, el primero es el autor */
const PROF = /^\/([\w.]{1,30})\/(reels\/)?$/;   // el perfil, o su pestaña de reels (así enlaza al autor el visor de reels)
const profOf = (a) => { const m = (a.getAttribute("href") || "").match(PROF); return m && !IG_RESERVED.test(m[1]) ? m[1] : ""; };
function userOf(scope, code) {
  for (const a of scope.querySelectorAll("a[href]")) {
    const m = (a.getAttribute("href") || "").match(/^\/([\w.]{1,30})\/(p|reel|reels|tv)\/([\w-]{5,})/);
    if (m && m[3] === code && !IG_RESERVED.test(m[1])) return m[1];
  }
  const hd = scope.querySelector("header");
  const h = hd && [...hd.querySelectorAll("a[href]")].map(profOf).find(Boolean);
  if (h) return h;
  const profs = [...scope.querySelectorAll("a[href]")].filter(profOf);
  const a = profs.find((x) => (x.innerText || "").trim()) || profs[0];
  return a ? profOf(a) : "";
}
// la descripción: el texto más largo que está junto al link del autor (no el nombre, ni "Más publicaciones de…")
function captionOf(scope, user) {
  const lc = user.toLowerCase(); let best = "";
  for (const sp of scope.querySelectorAll("span")) {
    if (sp.closest("a") || sp.childElementCount > 12) continue;
    // la descripción está AL LADO del link del autor; un bloque que lo contiene es el contenedor, no la descripción
    if ([...sp.querySelectorAll("a[href]")].some((a) => profOf(a).toLowerCase() === lc)) continue;
    const t = (sp.innerText || "").trim(); if (t.length < 2 || t.length <= best.length) continue;
    const par = sp.parentElement;
    if (!par || ![...par.querySelectorAll("a[href]")].some((a) => profOf(a).toLowerCase() === lc)) continue;
    if (t.toLowerCase().startsWith(lc) || /^(más publicaciones de|more posts from) /i.test(t)) continue;
    best = t;
  }
  return best;
}
/* el visor de reels: uno debajo del otro, sin <article> y sin ningún link al propio reel (medido: el código
   solo está en la dirección, que Instagram cambia al reel que estás viendo). Cada reel es la primera caja,
   subiendo desde su Guardar, que tiene un video */
function reelBox(svg) {
  for (let n = svg.parentElement, i = 0; n && n !== document.body && i < 14; n = n.parentElement, i++)
    if (n.querySelector("video")) return n.querySelectorAll(SAVE).length <= 2 ? n : null;
  return null;
}
function postOf(svg) {
  const art = svg.closest("article"), dlg = !art && svg.closest('[role=dialog]');
  const scope = art || dlg || reelBox(svg) || document.querySelector("main") || document;
  let m = null, fromUrl = false;
  const stamp = scope.querySelector('a[href] time');            // la fecha del post enlaza al post
  if (stamp) m = (stamp.closest("a").getAttribute("href") || "").match(CODE);
  if (!m && !art) { m = location.pathname.match(CODE); fromUrl = !!m; }   // página o ventana de un solo post, o el reel que se ve
  if (!m) for (const a of scope.querySelectorAll("a[href]")) { m = (a.getAttribute("href") || "").match(CODE); if (m) break; }
  if (!m) { m = location.pathname.match(CODE); fromUrl = !!m; }
  if (!m) return null;
  const code = m[2], reel = m[1] === "reel" || m[1] === "reels";
  const user = userOf(scope, code);
  // el texto entero del post (es texto, no un archivo): sin sesión va en un h1; con sesión, junto al @ del autor
  const cap = (((scope.querySelector("h1") || {}).innerText || "") || (user ? captionOf(scope, user) : "")).replace(/[ \t]+/g, " ").replace(/\s*(…|\.\.\.)\s*(más|more)$/i, "").trim().slice(0, 2200);
  // la proporción de la foto o el video (la caja más grande del post): la app la usa para mostrar solo eso
  const big = [...scope.querySelectorAll("img,video")].map((e) => e.getBoundingClientRect()).filter((q) => q.width > 200 && q.height > 150)
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const ar = big ? Math.round((big.width / big.height) * 1000) / 1000 : 0;
  return {
    key: "lnk_ig_" + code, fromUrl,
    record: { kind: "link", id: "lnk_ig_" + code, url: `https://www.instagram.com/${reel ? "reel" : "p"}/${code}/`, provider: "instagram",
      vid: code, site: "instagram.com", handle: user || "instagram.com", title: cap || (user ? "Post de @" + user : "Post de Instagram"), ...(reel ? { vertical: true } : {}), ...(ar ? { ar } : {}) },
  };
}
function paint(btn, cols, flash) {
  const on = cols && cols.length > 0;
  const c = on ? XCP.colorOf(XCP.sortCols(cols)[0]) : "";
  btn.style.color = c; btn.style.borderColor = c;
  btn.title = on ? "Ya guardado en: " + XCP.sortCols(cols).join(", ") : "Guardar en Xception";
  const label = on ? "✓ " + XCP.sortCols(cols).slice(0, 2).join(" ") + (cols.length > 2 ? " +" + (cols.length - 2) : "") : "X+";
  // después del aviso se vuelve a leer: en el visor de reels el botón puede haber cambiado de reel mientras tanto
  if (flash) { btn.textContent = on ? "✓ guardado" : "× quitado"; setTimeout(() => refresh(btn), 1500); }
  else btn.textContent = label;
}
async function refresh(btn) {
  if (!XCP) return;
  const items = await XCP.items();
  const it = items.find((i) => i.kind && i.id === btn.dataset.key);
  paint(btn, it ? it.collections : []);
  // guardado antes sin el @ (o sin texto): al volver a ver el post, se completa
  const p = it && btn._post && (!it.handle || it.handle === "instagram.com" || /^Post de (@|Instagram)/.test(it.title || "")) && btn._post();
  if (p && p.key === it.id) {
    let ch = false;
    if ((!it.handle || it.handle === "instagram.com") && p.record.handle !== "instagram.com") { it.handle = p.record.handle; ch = true; }
    if (/^Post de (@|Instagram)/.test(it.title || "") && p.record.title && !/^Post de (@|Instagram)/.test(p.record.title)) { it.title = p.record.title; ch = true; }
    if (ch) await chrome.storage.local.set({ [XCP.KEY_ITEMS]: items });
  }
}
/* los X+ cuyo post solo se sabe por la dirección: la dirección es la de UN reel, el que más se ve.
   Ese X+ toma su código; los demás quedan sin código (X+ a secas) hasta que les toque. Antes todos tomaban
   el de la dirección: guardabas uno y todos se marcaban guardados */
function visibleArea(el) {
  const r = el.getBoundingClientRect();
  return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
}
function syncUrlKeys() {
  const btns = [...document.querySelectorAll(".xcp-ig[data-url]")].filter((b) => b.isConnected);
  if (!btns.length) return;
  const m = location.pathname.match(CODE), key = m ? "lnk_ig_" + m[2] : "";
  let act = btns[0];
  if (btns.length > 1) { let ba = -1; for (const b of btns) { const a = visibleArea(b._cont || b); if (a > ba) { ba = a; act = b; } } }
  for (const b of btns) { const k = b === act ? key : ""; if (b.dataset.key !== k) { b.dataset.key = k; refresh(b); } }
}
let lastHref = location.href, syncQ = false;
setInterval(() => { if (location.href !== lastHref) { lastHref = location.href; syncUrlKeys(); } }, 400);
addEventListener("scroll", () => { if (syncQ) return; syncQ = true; setTimeout(() => { syncQ = false; syncUrlKeys(); }, 150); }, { capture: true, passive: true });
function inject() {
  for (const svg of document.querySelectorAll(SAVE)) {
    if (svg.closest("[data-xcp-hide]")) continue;
    let sb = svg.closest("[role=button]");                         // el botón Guardar entero
    while (sb && sb.parentElement && sb.parentElement.closest("[role=button]")) sb = sb.parentElement.closest("[role=button]");
    if (!sb || !sb.parentElement) continue;
    // solo en una barra de acciones de post (la que también tiene Me gusta y Comentar o Compartir)
    let bar = sb.parentElement; for (let i = 0; i < 6 && bar && !(bar.querySelector(LIKE) && bar.querySelector(BAR2)); i++) bar = bar.parentElement;
    if (!bar || !bar.querySelector(LIKE) || !bar.querySelector(BAR2)) continue;
    /* el X+ va a la IZQUIERDA del Guardar, en su casilla de la barra, y fuera de todo lo que es de Guardar:
       metido adentro, Instagram tomaba el toque como suyo (guardaba el post y abría sus Colecciones) */
    let cell = sb; while (cell.parentElement && cell.parentElement !== bar) cell = cell.parentElement;
    if (cell.parentElement !== bar) continue;
    if (bar.querySelector(".xcp-ig")) continue;                    // uno por post
    // si Guardar comparte casilla con Me gusta (otro diseño de barra), va justo antes de Guardar, sin tocar la fila
    // y si el propio Guardar es la casilla, va antes de él en la barra (nunca adentro de un botón de Instagram)
    let host = cell, before = cell.firstChild, own = true;
    if (cell === sb) { host = bar; before = sb; own = false; }
    else if (cell.querySelector(LIKE)) { before = sb; while (before.parentElement && before.parentElement !== cell) before = before.parentElement; own = false; }
    const post = postOf(svg); if (!post) continue;
    const btn = document.createElement("button");
    btn.className = "xcp-btn xcp-ig"; btn.type = "button"; btn.textContent = "X+"; btn.dataset.key = post.fromUrl ? "" : post.key;
    if (post.fromUrl) { btn.dataset.url = "1"; btn._cont = reelBox(svg) || bar; }
    btn._post = () => postOf(svg);
    // ningún toque llega a Instagram: escucha al presionar (no solo al hacer clic) desde arriba de la página
    for (const ev of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "dblclick", "contextmenu"]) btn.addEventListener(ev, (e) => e.stopPropagation());
    btn.addEventListener("click", (e) => {
      e.stopPropagation(); e.preventDefault();
      // un reel que no es el que estás viendo: la dirección no es la suya, no se sabe cuál es
      if (btn.dataset.url) { syncUrlKeys(); if (!btn.dataset.key) { btn.textContent = "mirá este reel primero"; setTimeout(() => refresh(btn), 1500); return; } }
      const p = postOf(svg) || post;                                 // por si Instagram cambió el post en la misma barra
      btn.dataset.key = p.key;
      const u = p.record.handle;
      // sin @ (no se encontró el autor) no hay cuenta que ofrecer: "instagram.com" no es una cuenta
      const author = u && u !== "instagram.com" && /^[\w.]{1,30}$/.test(u) && !IG_RESERVED.test(u)
        ? { kind: "account", id: "acc_ig_" + u.toLowerCase(), url: `https://www.instagram.com/${u}/`, platform: "instagram", site: "instagram.com", handle: u } : null;
      XCP.open(btn, { key: p.key, label: p.record.title, record: p.record, author }, {
        onSaved: (sel) => paint(btn, sel, true),
        onAuthorSaved: (sel) => { btn.textContent = sel && sel.length ? "✓ cuenta" : "× cuenta"; setTimeout(() => refresh(btn), 1500); },
        onError: () => { btn.textContent = "✕ no se guardó"; btn.style.color = "#e06c6c"; },
      });
    });
    if (own) { cell.style.setProperty("display", "flex"); cell.style.setProperty("align-items", "center"); cell.style.setProperty("gap", "10px"); }
    else btn.style.marginRight = "10px";
    host.insertBefore(btn, before);
    refresh(btn);
  }
  syncUrlKeys();
}
/* ── cuentas: X+ en el perfil. Con sesión, al lado de Seguir; sin sesión no hay Seguir: al lado del
   @usuario. Nombre y bio salen de la descripción que Instagram pone en la página (si es de este perfil) ── */
const IG_RESERVED = /^(p|reel|reels|tv|explore|stories|accounts|direct|about|developer|legal|web|emails|challenge|session|graphql|api|ajax|static|privacy)$/i;
const SUBP = "Cuentas/";
function igProfileInfo() {
  const m = location.pathname.match(/^\/([\w.]{1,30})\/?$/);
  if (!m || IG_RESERVED.test(m[1])) return null;
  const user = m[1], hd = document.querySelector("header");
  const h2 = hd && hd.querySelector("h2");
  if (!h2 || h2.innerText.trim().toLowerCase() !== user.toLowerCase()) return null;
  let name = "", bio = "";
  const md = (document.querySelector('meta[name="description"]') || {}).content || "";
  const mm = md.match(/-\s*(.+?)\s*\(@([\w.]+)\)[^:"]*:\s*"([\s\S]*)"\s*$/);
  if (mm && mm[2].toLowerCase() === user.toLowerCase()) { name = mm[1].trim(); bio = mm[3].trim(); }
  return { kind: "account", id: "acc_ig_" + user.toLowerCase(), url: `https://www.instagram.com/${user}/`, platform: "instagram", site: "instagram.com",
    handle: user, name: name || user, bio: bio.slice(0, 600) };
}
// «traer posts» (harvest.js) usa lo mismo para nombre y bio de la cuenta
window.__xcpProfile = igProfileInfo;
function paintAcc(btn, cols, flash) {
  const on = cols && cols.length > 0;
  const subs = (cols || []).filter((c) => c.startsWith(SUBP)).map((c) => c.slice(SUBP.length));
  const label = on ? "✓ " + (subs.length ? subs.slice(0, 2).join(" ") + (subs.length > 2 ? " +" + (subs.length - 2) : "") : "Cuentas") : "X+";
  btn.style.color = ""; btn.style.borderColor = "";
  btn.title = on ? "Cuenta guardada en: " + cols.map((c) => c.replace(SUBP, "Cuentas › ")).join(", ") : "Guardar la cuenta en Xception";
  if (flash) { btn.textContent = on ? "✓ guardada" : "× quitada"; setTimeout(() => (btn.textContent = label), 1500); }
  else btn.textContent = label;
}
async function refreshAcc(btn) {
  if (!XCP) return;
  const items = await XCP.items();
  const it = items.find((i) => i.kind === "account" && i.id === btn.dataset.key);
  paintAcc(btn, it ? it.collections : []);
  // guardada desde el feed (solo con el @): al abrir su perfil toma nombre y bio, si la página los trae
  const p = it && igProfileInfo();
  if (p && p.id === it.id && ["name", "bio"].some((k) => p[k] && p[k] !== p.handle && p[k] !== it[k])) {
    for (const k of ["name", "bio"]) if (p[k] && p[k] !== p.handle) it[k] = p[k];
    await chrome.storage.local.set({ [XCP.KEY_ITEMS]: items });
  }
}
function injectProfile() {
  const info = igProfileInfo(); if (!info) return;
  const hd = document.querySelector("header");
  const fb = [...hd.querySelectorAll("button,[role=button]")].find((b) => /^(Seguir|Siguiendo|Follow|Following|Editar perfil|Edit profile|Seguir también|Follow back)$/i.test((b.innerText || "").trim()));
  let row = null;
  if (fb) { row = fb; for (let i = 0; i < 4 && row.parentElement; i++) { row = row.parentElement; if (getComputedStyle(row).display === "flex" && row.children.length >= 2) break; } }
  else { const h2 = hd.querySelector("h2"); row = h2.parentElement && h2.parentElement.parentElement; }
  if (!row) return;
  let btn = row.querySelector(":scope > .xcp-acc-btn");
  if (btn) { if (btn.dataset.key !== info.id) { btn.dataset.key = info.id; refreshAcc(btn); } return; }
  btn = document.createElement("button");
  btn.className = "xcp-btn xcp-ig xcp-acc-btn"; btn.type = "button"; btn.textContent = "X+"; btn.dataset.key = info.id;
  btn.addEventListener("click", (e) => {
    e.stopPropagation(); e.preventDefault();
    const i = igProfileInfo(); if (!i) return;
    btn.dataset.key = i.id;
    XCP.open(btn, { key: i.id, label: "@" + i.handle, record: i }, {
      onSaved: (sel) => paintAcc(btn, sel, true),
      onError: () => { btn.textContent = "✕ no se guardó"; btn.style.color = "#e06c6c"; },
    });
  });
  btn.style.alignSelf = "center"; btn.style.marginLeft = "10px";
  row.appendChild(btn);
  refreshAcc(btn);
}
const btnCss = document.createElement("style");
btnCss.textContent = `.xcp-ig{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;height:28px;padding:0 10px;border:1.5px solid currentColor;
  border-radius:999px;color:inherit;font:700 12px/1 system-ui,sans-serif;letter-spacing:.02em;cursor:pointer;white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis;opacity:.92}
.xcp-ig:hover{opacity:1;filter:brightness(1.2)}`;
(document.head || document.documentElement).appendChild(btnCss);

let queued = false;
const run = () => { queued = false; try { sweep(); } catch (e) { } try { if (XCP) { inject(); injectProfile(); } } catch (e) { } };
// nodos nuevos (avisos, posts que cargan) y el estilo de html/body (donde Instagram traba el scroll)
const kick = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
new MutationObserver(kick).observe(document.documentElement, { childList: true, subtree: true });
const mo2 = new MutationObserver(kick);
mo2.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
if (document.body) mo2.observe(document.body, { attributes: true, attributeFilter: ["style", "class"] });
run();
if (XCP) {
  XCP.onColors(() => document.querySelectorAll(".xcp-ig:not(.xcp-acc-btn)").forEach(refresh));
  chrome.storage.onChanged.addListener((ch) => { if (ch[XCP.KEY_ITEMS]) { document.querySelectorAll(".xcp-ig:not(.xcp-acc-btn)").forEach(refresh); document.querySelectorAll(".xcp-acc-btn").forEach(refreshAcc); } });
}
})();
