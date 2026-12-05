/* Xception — content script de x.com.
   Inyecta un botón "X+" en la barra de acciones de cada tweet. El apartado de
   colecciones es el compartido (picker.js): el mismo que se abre en cualquier
   otra página para links, videos y capturas. */

const XCP = window.__XCP;
const SEL = window.__XCP_SEL.x;   // dónde va el X+ en X: selectores.js
const KEY_ITEMS = XCP.KEY_ITEMS;

/* ── datos del tweet en el DOM ────────────────────────────────────────── */
/* El post es el del link de SU hora. Tomar la primera hora del tweet fallaba con un post que cita a otro:
   adentro va la tarjeta del citado, con su hora y su link, y en la página del post X pone la hora propia
   abajo de todo, después del citado. Así el X+ guardaba (y marcaba) el citado en vez del tuyo.
   Ahora: las horas de adentro de un citado no cuentan (su tarjeta es un role=link adentro del tweet, o la
   hora va en un segundo nombre de autor) y, en la página de un post, gana la que apunta a ese post. */
const STATUS_RE = /(?:twitter|x)\.com\/([A-Za-z0-9_]{1,20})\/status\/(\d+)/;
/* X cambió el DOM (nov 2026): sin data-testid y sin <time>. Ahora:
   · cada post es un <article>; el post citado es OTRO <article> adentro del primero, sin barra de acciones
   · la hora es un link a /usuario/status/ID a secas (los de /photo/1 o /analytics son de la foto y las vistas)
   · la tarjeta del citado trae además un link vacío a SU post, afuera de su <article>: se descarta por ID
   Lo de antes (role=link, User-Name) queda como respaldo, por si X muestra el diseño viejo a alguna cuenta. */
const OWN_PATH = /^\/([A-Za-z0-9_]{1,20})\/status\/(\d+)\/?$/;
const ownOf = (el, article) => el.closest("article") === article;   // no está adentro de un citado
function timeLinks(article) {
  const firstName = article.querySelector('[data-testid="User-Name"]');
  const quotedIds = new Set();
  for (const q of article.querySelectorAll("article"))
    for (const a of q.querySelectorAll('a[href*="/status/"]')) { const m = a.pathname.match(OWN_PATH); if (m) quotedIds.add(m[2]); }
  const out = [];
  for (const a of article.querySelectorAll('a[href*="/status/"]')) {
    const m = a.pathname.match(OWN_PATH);
    if (!m) continue;
    const card = a.closest('[role="link"]'), name = a.closest('[data-testid="User-Name"]');
    const oldQuoted = !!(card && card !== article && article.contains(card)) || !!(name && firstName && name !== firstName);
    out.push({ handle: m[1], statusId: m[2], quoted: !ownOf(a, article) || quotedIds.has(m[2]) || oldQuoted });
  }
  return out;
}
function tweetInfo(article) {
  const all = timeLinks(article);
  if (!all.length) return null;
  const own = all.filter((x) => !x.quoted);
  const page = (location.pathname.match(/\/status\/(\d+)/) || [])[1];
  const onPage = (l) => page && l.find((x) => x.statusId === page);
  const m = onPage(own) || own[0] || onPage(all) || all[0];
  return { handle: m.handle, statusId: m.statusId, url: `https://x.com/${m.handle}/status/${m.statusId}` };
}

/* el autor del tweet, como cuenta: nombre y foto salen de la cabecera del tweet (la bio no está en el feed) */
function authorOf(article, handle) {
  const h = handle.toLowerCase();
  let name = "";
  // el nombre es el link al perfil que no es la foto ni el @ (en un repost, el link del que reposteó va a otro perfil)
  for (const a of article.querySelectorAll("a[href]")) {
    if (!ownOf(a, article) || a.closest("[data-post-avatar]") || a.querySelector("img") || a.pathname.toLowerCase() !== "/" + h) continue;
    const t = (a.innerText || "").split("\n")[0].trim();
    if (t && !t.startsWith("@")) { name = t; break; }
  }
  if (!name) {   // diseño anterior
    const un = [...article.querySelectorAll('[data-testid="User-Name"]')].find((u) => (u.innerText || "").toLowerCase().includes("@" + h));
    const lines = un ? un.innerText.split("\n").map((x) => x.trim()).filter(Boolean) : [];
    name = lines[0] && !lines[0].startsWith("@") ? lines[0] : handle;
  }
  const img = [...article.querySelectorAll('[data-post-avatar] img, [data-testid="Tweet-User-Avatar"] img')]
    .find((i) => ownOf(i, article) && (!/^@/.test(i.alt || "") || i.alt.slice(1).toLowerCase() === h));
  const avatar = img && /^https:\/\/pbs\.twimg\.com\//.test(img.src) ? img.src.replace(/_(normal|bigger|mini|reasonably_small|200x200)\./, "_400x400.") : "";
  return { kind: "account", id: "acc_x_" + h, url: `https://x.com/${handle}`, platform: "x", site: "x.com", handle, name, ...(avatar ? { avatar } : {}) };
}
function openFor(btn, article) {
  const info = tweetInfo(article);
  if (!info) {
    btn.textContent = "✕ sin link";
    setTimeout(() => (btn.textContent = "X+"), 1500);
    return;
  }
  XCP.open(btn, { key: info.statusId, label: "@" + info.handle, record: info, author: authorOf(article, info.handle) }, {
    onSaved: (sel) => paintButton(btn, sel, true),
    // la cuenta del autor: el botón lo avisa un momento y vuelve a decir lo del post
    onAuthorSaved: (sel) => { btn.textContent = sel && sel.length ? "✓ cuenta" : "× cuenta"; setTimeout(() => refreshButton(btn, info.statusId), 1500); },
    onError: () => { btn.textContent = "✕ no se guardó"; btn.style.color = "#e06c6c"; },   // el apartado ya no está: el aviso va al botón
  });
}

/* ── botón por tweet: refleja el estado guardado, incluso tras recargar ── */
function savedLabel(collections) {
  const s = XCP.sortCols(collections);
  const head = s.slice(0, 2).join(" ");
  return "✓ " + head + (s.length > 2 ? " +" + (s.length - 2) : "");
}
function paintButton(btn, collections, flash) {
  const on = collections && collections.length > 0;
  btn.classList.toggle("xcp-on", on);
  if (on) {
    const c = XCP.colorOf(XCP.sortCols(collections)[0]);
    btn.style.color = c;
    btn.style.borderColor = c;
    btn.title = "Ya guardado en: " + XCP.sortCols(collections).join(", ");
  } else {
    btn.style.color = "";
    btn.style.borderColor = "";
    btn.title = "Guardar en Xception";
  }
  const label = on ? savedLabel(collections) : "X+";
  if (flash) {
    btn.textContent = on ? "✓ guardado" : "× quitado";
    setTimeout(() => (btn.textContent = label), 1500);
  } else {
    btn.textContent = label;
  }
}

async function refreshButton(btn, statusId) {
  const items = await XCP.items();
  const it = items.find((i) => !i.kind && i.statusId === statusId);
  paintButton(btn, it ? it.collections : []);
}

// los posts de la lista: los <article> que no están adentro de otro (los de adentro son citados)
const topArticles = () => [...document.querySelectorAll(SEL.post)].filter((a) => !(a.parentElement && a.parentElement.closest(SEL.post)));
function inject(article) {
  if (article.querySelector(".xcp-btn")) return;
  const bar = [...article.querySelectorAll(SEL.actionBar)].find((g) => ownOf(g, article));
  if (!bar) return;
  const info = tweetInfo(article);
  if (!info) return;   // un anuncio no tiene link propio: sin botón (si el link llega después, el próximo cambio de la página lo pone)
  const btn = document.createElement("button");
  btn.className = "xcp-btn";
  btn.textContent = "X+";
  btn.title = "Guardar en Xception";
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    e.preventDefault();
    openFor(btn, article);
  });
  bar.appendChild(btn);
  if (info) refreshButton(btn, info.statusId);
}

/* ── cuentas: un X+ en el perfil, al lado de Seguir. Guarda la cuenta (nombre, @, bio y foto, que
   son links y texto) en «Cuentas»; en el apartado se elige subcolección o colección común ── */
const RESERVED = /^(home|explore|notifications|messages|i|settings|search|compose|bookmarks|lists|communities|premium|jobs|grok|hashtag|tos|privacy|login|signup)$/i;
const SUBP = "Cuentas/";
/* la cabecera del perfil. Diseño nuevo: lo que contiene a la foto (/usuario/photo) y al botón de seguir
   (su etiqueta nombra al @) o al de editar tu perfil. Ahí: el nombre es el h1, el @ el primer texto que empieza con @,
   la bio el primer bloque de texto (dir) entre el nombre y los seguidores */
function profileHead() {
  const seg = location.pathname.split("/").filter(Boolean);
  if (!seg.length || RESERVED.test(seg[0]) || seg[1] === "status" || !/^[A-Za-z0-9_]{1,20}$/.test(seg[0])) return null;
  const old = document.querySelector('[data-testid="primaryColumn"]');
  if (old && old.querySelector('[data-testid="UserName"]')) return { old, seg };
  const main = document.querySelector("main"); if (!main) return null;
  const ph = main.querySelector(`a[href="/${seg[0]}/photo" i]`);
  const out = (b) => !b.closest("article");
  const act = [...main.querySelectorAll(`button[aria-label*="@${seg[0]}" i], a[href="/settings/profile"]`)].find(out)
    || [...main.querySelectorAll("a, button")].find((b) => out(b) && /^(editar perfil|edit profile)$/i.test((b.innerText || "").trim()));   // tu propio perfil
  if (!ph || !act) return null;
  let head = ph; while (head && !head.contains(act)) head = head.parentElement;
  return head ? { head, ph, act, seg } : null;
}
function profileInfo(P = profileHead()) {
  if (!P) return null;
  const { seg } = P;
  let handle = seg[0], name = "", bio = "", img = null;
  if (P.old) {   // diseño anterior
    const un = P.old.querySelector('[data-testid="UserName"]');
    const lines = un.innerText.split("\n").map((x) => x.trim()).filter(Boolean);
    const at = lines.find((l) => l.startsWith("@"));
    if (at) handle = at.slice(1);
    name = lines[0] && !lines[0].startsWith("@") ? lines[0] : "";
    bio = ((P.old.querySelector('[data-testid="UserDescription"]') || {}).innerText || "").trim();
    img = P.old.querySelector('a[href$="/photo"] img');
  } else {
    const { head } = P, h1 = head.querySelector("h1");
    const at = [...head.querySelectorAll("span")].find((x) => !x.children.length && /^@[A-Za-z0-9_]{1,20}$/.test(x.textContent.trim()));
    if (at) handle = at.textContent.trim().slice(1);
    name = h1 ? h1.innerText.trim() : "";
    const stop = head.querySelector('a[href$="/following"], a[href$="/followers"], a[href$="/verified_followers"], a[href$="/about"]');
    const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const d = [...head.querySelectorAll("div[dir]")].find((x) => !x.closest("h1") && (!h1 || after(h1, x)) && (!stop || after(x, stop)));
    bio = d ? d.innerText.trim() : "";
    img = P.ph.querySelector("img");
  }
  if (handle.toLowerCase() !== seg[0].toLowerCase()) return null;   // todavía muestra el perfil anterior
  const avatar = img && /^https:\/\/pbs\.twimg\.com\//.test(img.src) ? img.src.replace(/_(normal|bigger|mini|reasonably_small|200x200)\./, "_400x400.") : "";
  return { kind: "account", id: "acc_x_" + handle.toLowerCase(), url: `https://x.com/${handle}`, platform: "x", site: "x.com",
    handle, name: name || handle, bio: bio.slice(0, 600), ...(avatar ? { avatar } : {}) };
}
function paintAcc(btn, cols, flash) {
  const on = cols && cols.length > 0;
  const subs = (cols || []).filter((c) => c.startsWith(SUBP)).map((c) => c.slice(SUBP.length));
  const label = on ? "✓ " + (subs.length ? subs.slice(0, 2).join(" ") + (subs.length > 2 ? " +" + (subs.length - 2) : "") : "Cuentas") : "X+";
  btn.classList.toggle("xcp-on", on);
  btn.style.color = on ? "#E8EAF0" : ""; btn.style.borderColor = on ? "#E8EAF0" : "";
  btn.title = on ? "Cuenta guardada en: " + cols.map((c) => c.replace(SUBP, "Cuentas › ")).join(", ") : "Guardar la cuenta en Xception";
  if (flash) { btn.textContent = on ? "✓ guardada" : "× quitada"; setTimeout(() => (btn.textContent = label), 1500); }
  else btn.textContent = label;
}
async function refreshAcc(btn) {
  const items = await XCP.items();
  const it = items.find((i) => i.kind === "account" && i.id === btn.dataset.key);
  paintAcc(btn, it ? it.collections : []);
  // guardada desde el feed (sin bio) o con datos viejos: al abrir su perfil se pone al día sola
  const p = it && profileInfo();
  if (p && p.id === it.id && ["name", "bio", "avatar"].some((k) => p[k] && p[k] !== it[k])) {
    for (const k of ["name", "bio", "avatar"]) if (p[k]) it[k] = p[k];
    await chrome.storage.local.set({ [KEY_ITEMS]: items });
  }
}
function injectProfile() {
  const P = profileHead(); if (!P) return;
  let anchor;
  if (P.old) anchor = P.old.querySelector('[data-testid="placementTracking"], [data-testid="editProfileButton"]');
  else {   // el botón suele venir envuelto: se sube hasta la fila donde está junto a «Mensaje»
    anchor = P.act;
    while (anchor.parentElement && anchor.parentElement !== P.head && anchor.parentElement.children.length < 2) anchor = anchor.parentElement;
  }
  if (!anchor || !anchor.parentElement) return;
  const info = profileInfo(P); if (!info) return;
  const row = anchor.parentElement;
  let btn = row.querySelector(":scope > .xcp-acc-btn");
  if (btn) { if (btn.dataset.key !== info.id) { btn.dataset.key = info.id; refreshAcc(btn); } return; }
  btn = document.createElement("button");
  btn.className = "xcp-btn xcp-acc-btn"; btn.textContent = "X+"; btn.dataset.key = info.id; btn.title = "Guardar la cuenta en Xception";
  btn.addEventListener("click", (e) => {
    e.stopPropagation(); e.preventDefault();
    const i = profileInfo(); if (!i) return;
    btn.dataset.key = i.id;
    XCP.open(btn, { key: i.id, label: "@" + i.handle, record: i }, {
      onSaved: (sel) => paintAcc(btn, sel, true),
      onError: () => { btn.textContent = "✕ no se guardó"; btn.style.color = "#e06c6c"; },
    });
  });
  row.appendChild(btn);
  refreshAcc(btn);
}

const scan = () => { topArticles().forEach(inject); injectProfile(); };
new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
window.__XCP_WATCH("x");
scan();

function refreshAllButtons() {
  topArticles().forEach((a) => {
    const b = a.querySelector(".xcp-btn");
    const i = tweetInfo(a);
    if (b && i) refreshButton(b, i.statusId);
  });
}

// si el popup cambia guardados o colores, los botones visibles se actualizan solos
XCP.onColors(refreshAllButtons);
chrome.storage.onChanged.addListener((ch) => { if (ch[KEY_ITEMS]) { refreshAllButtons(); document.querySelectorAll(".xcp-acc-btn").forEach(refreshAcc); } });
