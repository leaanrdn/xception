/* Xception — TikTok.
   1) Junto a Compartir de cada video, un X+ que guarda el LINK del video (no el archivo).
      Sirve en el feed (con el diseño de una columna, donde la barra flota sobre el video activo,
      y con el de fichas) y en la página de un video.
   2) En el perfil, un X+ que guarda la cuenta en Cuentas. Sin foto: las de TikTok son links firmados
      que vencen en días. */
(() => {
if (window.__XCP_TT) return; window.__XCP_TT = true;
const XCP = window.__XCP; if (!XCP) return;
const SUBP = "Cuentas/";
const txt = (e) => ((e && (e.innerText || e.textContent)) || "").trim();
const RESERVED = /^(foryou|explore|following|friends|live|upload|messages|search|tag|music|discover|login|signup|setting|business|coin|inbox|profile|channel)$/i;
const USER = /^\/@([\w.\-]{1,40})/;
const SHARE = '[data-e2e="share-icon"],[data-e2e="browse-share-icon"]';

/* ── 1. el video de una barra ─────────────────────────────────────────── */
const idOfWrapper = (w) => { const m = w && w.id.match(/(\d{8,25})$/); return m ? m[1] : null; };
// el reproductor que más se ve: en el diseño de una columna la barra es una sola y es la del video activo
function mostVisible() {
  let best = null, area = 0;
  for (const w of document.querySelectorAll('[id^="xgwrapper-"]')) {
    // el contenedor puede medir 0 de alto (el alto lo da el video de adentro): se mide lo que se ve
    const box = w.offsetHeight > 0 ? w : (w.querySelector("video") || w.closest('article,[data-e2e="recommend-list-item-container"]') || w);
    const r = box.getBoundingClientRect();
    const a = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    if (a > area) { area = a; best = w; }
  }
  return best;
}
const userOfLink = (a) => { const m = a && (a.getAttribute("href") || "").match(USER); return m && !RESERVED.test(m[1]) ? m[1] : ""; };
function postOf(share) {
  const item = share.closest('article,[data-e2e="recommend-list-item-container"],[data-e2e="user-post-item"]');
  const host = share.closest('[data-e2e="anchoring-chrome-host"]') || item;
  const url = location.pathname.match(/^\/@([\w.\-]{1,40})\/(video|photo)\/(\d{8,25})/);
  let id = null, kind = "video", user = "";
  if (item) {
    id = idOfWrapper(item.querySelector('[id^="xgwrapper-"]'));
    const a = item.querySelector('a[href*="/video/"],a[href*="/photo/"]');
    const m = a && a.getAttribute("href").match(/\/@([\w.\-]{1,40})\/(video|photo)\/(\d{8,25})/);
    if (m) { if (!id) id = m[3]; if (m[3] === id) { kind = m[2]; user = m[1]; } }
  }
  if (!id) id = idOfWrapper(mostVisible());
  if (!id && url) id = url[3];
  if (!id) return null;
  if (url && url[3] === id) { kind = url[2]; user = user || url[1]; }
  // el autor y la descripción: en la misma ficha, junto a la barra, o en la ficha del video activo
  const mv = mostVisible(), active = mv && mv.closest('article,[data-e2e="recommend-list-item-container"]');
  const scopes = [item, host, active].filter(Boolean);
  if (!scopes.length) scopes.push(document);
  const first = (sel) => { for (const sc of scopes) { const e = sc.querySelector(sel); if (e) return e; } return null; };
  const links = () => scopes.flatMap((sc) => [...sc.querySelectorAll('a[href^="/@"]')]).filter((a) => userOfLink(a) && a.getAttribute("data-e2e") !== "nav-profile");
  if (!user) user = userOfLink(links()[0]);
  if (!user) return null;
  const named = links().find((a) => userOfLink(a).toLowerCase() === user.toLowerCase() && txt(a));
  const nick = txt(first('[data-e2e="video-author-nickname"],[data-e2e="browse-user-nickname"]')) || (named ? txt(named).split("\n")[0] : "");
  const desc = txt(first('[data-e2e="video-desc"],[data-e2e="browse-video-desc"]')).replace(/\s+/g, " ").slice(0, 2200);
  const rec = { kind: "link", id: "lnk_tt_" + id, url: `https://www.tiktok.com/@${user}/${kind}/${id}`, provider: "tiktok", vid: id,
    site: "tiktok.com", handle: user, title: desc || "Video de @" + user, vertical: true };
  const author = { kind: "account", id: "acc_tt_" + user.toLowerCase(), url: `https://www.tiktok.com/@${user}`, platform: "tiktok",
    site: "tiktok.com", handle: user, ...(nick && nick.toLowerCase() !== user.toLowerCase() ? { name: nick } : {}) };
  return { key: rec.id, record: rec, author };
}
function paint(btn, cols, flash) {
  const on = cols && cols.length > 0;
  const c = on ? XCP.colorOf(XCP.sortCols(cols)[0]) : "";
  const circle = btn.querySelector(".xcp-tt-c"), lab = btn.querySelector(".xcp-tt-l");
  circle.style.color = c; circle.style.borderColor = c;
  btn.title = on ? "Ya guardado en: " + XCP.sortCols(cols).join(", ") : "Guardar en Xception";
  circle.textContent = on ? "✓" : "X+";
  const label = on ? XCP.sortCols(cols)[0] + (cols.length > 1 ? " +" + (cols.length - 1) : "") : "Xception";
  if (flash) { lab.textContent = on ? "guardado" : "quitado"; setTimeout(() => (lab.textContent = label), 1500); }
  else lab.textContent = label;
}
async function refresh(btn) {
  const items = await XCP.items();
  const it = items.find((i) => i.kind && i.id === btn.dataset.key);
  paint(btn, it ? it.collections : []);
}
/* los comentarios: ¿están a la vista? Si no, se tocan. Devuelve true si los abrió */
const COMMENTS_OPEN = '[data-e2e="comment-list"],[data-e2e="comment-level-1"],[data-e2e="comment-input"],[data-e2e="search-comment-container"],div[class*="DivCommentListContainer"],div[class*="DivCommentContainer"]';
const seen = (e) => !!e && e.offsetHeight > 0 && e.getClientRects().length > 0;
function openComments(btn) {
  if ([...document.querySelectorAll(COMMENTS_OPEN)].some(seen)) return false;
  const bar = btn.parentElement;
  const icon = (bar && bar.querySelector('[data-e2e="comment-icon"],[data-e2e="browse-comment-icon"]'))
    || document.querySelector('[data-e2e="browse-comment-icon"]');
  const b = icon && (icon.closest("button") || icon);
  if (!b) return false;
  b.click();
  return true;
}
function ttButton(cls, getPost) {
  const btn = document.createElement("button");
  btn.className = "xcp-btn xcp-tt " + cls; btn.type = "button";
  for (const [c, t] of [["xcp-tt-c", "X+"], ["xcp-tt-l", "Xception"]]) { const sp = document.createElement("span"); sp.className = c; sp.textContent = t; btn.appendChild(sp); }
  btn.addEventListener("click", (e) => {
    e.stopPropagation(); e.preventDefault();
    const p = getPost();
    if (!p) { btn.querySelector(".xcp-tt-l").textContent = "sin link"; setTimeout(() => refresh(btn), 1500); return; }
    btn.dataset.key = p.key;
    const go = () => XCP.open(btn, { key: p.key, label: p.record.title, record: p.record, author: p.author }, {
      onSaved: (sel) => paint(btn, sel, true),
      onAuthorSaved: (sel) => { btn.querySelector(".xcp-tt-l").textContent = sel && sel.length ? "cuenta ✓" : "cuenta ×"; setTimeout(() => refresh(btn), 1500); },
      onError: () => { btn.querySelector(".xcp-tt-l").textContent = "no se guardó"; },
    });
    if (openComments(btn)) setTimeout(go, 280); else go();   // si se abrieron, se espera a que la barra termine de moverse
  });
  return btn;
}
/* la vista de un video (la que se abre al tocar un video, con los comentarios al costado): una fila
   horizontal Me gusta · Comentarios · Favoritos. El video es el de la dirección */
function browsePost() {
  const m = location.pathname.match(/^\/@([\w.\-]{1,40})\/(video|photo)\/(\d{8,25})/); if (!m) return null;
  const [, user, kind, id] = m;
  /* en esta vista "browse-username" es el NOMBRE ("Lucia") y "browser-nickname" el @ con la fecha
     ("itssluciaf · 2024-11-18"). El @ seguro es el link de la foto del autor */
  const lc = user.toLowerCase();
  const av = document.querySelector('[data-e2e="browse-user-avatar"]'), link = av && av.closest('a[href^="/@"]');
  const lines = [txt(document.querySelector('[data-e2e="browse-username"]')), txt(document.querySelector('[data-e2e="browser-nickname"],[data-e2e="browse-nickname"]'))]
    .map((x) => x.split("\n")[0].trim());
  // todavía muestra el video anterior: el autor que se ve no es el de la dirección
  if (link ? userOfLink(link).toLowerCase() !== lc : lines.some(Boolean) && !lines.some((x) => x.toLowerCase() === lc)) return null;
  const nick = lines.find((x) => x && x.toLowerCase() !== lc) || "";
  const desc = txt(document.querySelector('[data-e2e="browse-video-desc"]')).replace(/\s+/g, " ").slice(0, 2200);
  const rec = { kind: "link", id: "lnk_tt_" + id, url: `https://www.tiktok.com/@${user}/${kind}/${id}`, provider: "tiktok", vid: id,
    site: "tiktok.com", handle: user, title: desc || "Video de @" + user, vertical: true };
  const author = { kind: "account", id: "acc_tt_" + user.toLowerCase(), url: `https://www.tiktok.com/@${user}`, platform: "tiktok",
    site: "tiktok.com", handle: user, ...(nick ? { name: nick } : {}) };
  return { key: rec.id, record: rec, author };
}
function injectBrowse() {
  const icon = document.querySelector('[data-e2e="browse-favorite-icon"]') || document.querySelector('[data-e2e="browse-comment-icon"]'); if (!icon) return;
  const b0 = icon.closest("button"), wrap = b0 && b0.parentElement, row = wrap && wrap.parentElement; if (!row) return;
  const post = browsePost();
  let btn = row.querySelector(":scope > .xcp-ttb");
  if (!btn) { btn = ttButton("xcp-ttb", browsePost); wrap.after(btn); if (post) { btn.dataset.key = post.key; refresh(btn); } }
  else if (post && btn.dataset.key !== post.key) { btn.dataset.key = post.key; refresh(btn); }
}
function inject() {
  for (const share of document.querySelectorAll(SHARE)) {
    const col = share.closest("section") || (share.parentElement && share.parentElement.parentElement);
    if (!col) continue;
    const item = [...col.children].find((c) => c.contains(share)); if (!item) continue;
    let btn = col.querySelector(":scope > .xcp-tt");
    const post = postOf(share);
    if (btn) {   // la barra es la misma pero el video cambió (diseño de una columna)
      if (post && btn.dataset.key !== post.key) { btn.dataset.key = post.key; refresh(btn); }
      continue;
    }
    btn = ttButton("xcp-ttv", () => postOf(share));
    if (post) btn.dataset.key = post.key;
    item.after(btn);
    refresh(btn);
  }
}

/* ── 2. el perfil ─────────────────────────────────────────────────────── */
function ttProfileInfo() {
  const m = location.pathname.match(/^\/@([\w.\-]{1,40})\/?$/);
  if (!m || RESERVED.test(m[1])) return null;
  const user = m[1];
  // la página tiene que ser de este perfil (al navegar, TikTok cambia la dirección antes que el contenido)
  const sub = txt(document.querySelector('[data-e2e="user-subtitle"]')), ttl = txt(document.querySelector('[data-e2e="user-title"]'));
  const lc = user.toLowerCase();
  if (sub.toLowerCase() !== lc && ttl.toLowerCase() !== lc) return null;
  const name = sub.toLowerCase() === lc ? ttl : sub;
  const bio = txt(document.querySelector('[data-e2e="user-bio"]'));
  return { kind: "account", id: "acc_tt_" + lc, url: `https://www.tiktok.com/@${user}`, platform: "tiktok", site: "tiktok.com",
    handle: user, ...(name && name.toLowerCase() !== lc ? { name } : {}), ...(bio && !/^(no bio yet|sin biografía)/i.test(bio) ? { bio: bio.slice(0, 600) } : {}) };
}
// «traer posts» (harvest.js) usa lo mismo para nombre y bio de la cuenta
window.__xcpProfile = ttProfileInfo;
function paintAcc(btn, cols, flash) {
  const on = cols && cols.length > 0;
  const subs = (cols || []).filter((c) => c.startsWith(SUBP)).map((c) => c.slice(SUBP.length));
  const label = on ? "✓ " + (subs.length ? subs.slice(0, 2).join(" ") + (subs.length > 2 ? " +" + (subs.length - 2) : "") : "Cuentas") : "X+";
  btn.title = on ? "Cuenta guardada en: " + cols.map((c) => c.replace(SUBP, "Cuentas › ")).join(", ") : "Guardar la cuenta en Xception";
  if (flash) { btn.textContent = on ? "✓ guardada" : "× quitada"; setTimeout(() => (btn.textContent = label), 1500); }
  else btn.textContent = label;
}
async function refreshAcc(btn) {
  const items = await XCP.items();
  const it = items.find((i) => i.kind === "account" && i.id === btn.dataset.key);
  paintAcc(btn, it ? it.collections : []);
  // guardada desde un video (solo con el @): al abrir su perfil toma nombre y bio
  const p = it && ttProfileInfo();
  if (p && p.id === it.id && ["name", "bio"].some((k) => p[k] && p[k] !== it[k])) {
    for (const k of ["name", "bio"]) if (p[k]) it[k] = p[k];
    await chrome.storage.local.set({ [XCP.KEY_ITEMS]: items });
  }
}
function injectProfile() {
  const info = ttProfileInfo(); if (!info) return;
  // con sesión, al lado de Seguir; sin sesión no hay Seguir: antes de los tres puntitos, o al lado del @
  const fb = document.querySelector('[data-e2e="follow-button"],[data-e2e="edit-profile-entrance"]');
  const more = document.querySelector('[data-e2e="user-more"]');
  const sub = document.querySelector('[data-e2e="user-subtitle"]');
  const anchor = fb || more || sub; if (!anchor || !anchor.parentElement) return;
  const place = (b) => { if (anchor === more) { if (b.nextElementSibling !== anchor) anchor.before(b); } else if (anchor.nextElementSibling !== b) anchor.after(b); };
  let btn = document.querySelector(".xcp-ttp.xcp-acc-btn");
  if (btn) { place(btn); if (btn.dataset.key !== info.id) { btn.dataset.key = info.id; refreshAcc(btn); } return; }
  btn = document.createElement("button");
  btn.className = "xcp-btn xcp-ttp xcp-acc-btn"; btn.type = "button"; btn.textContent = "X+"; btn.dataset.key = info.id;
  btn.addEventListener("click", (e) => {
    e.stopPropagation(); e.preventDefault();
    const i = ttProfileInfo(); if (!i) return;
    btn.dataset.key = i.id;
    XCP.open(btn, { key: i.id, label: "@" + i.handle, record: i }, {
      onSaved: (sel) => paintAcc(btn, sel, true),
      onError: () => { btn.textContent = "✕ no se guardó"; },
    });
  });
  place(btn);
  refreshAcc(btn);
}

const css = document.createElement("style");
css.textContent = `
.xcp-btn.xcp-tt{all:unset;box-sizing:border-box;display:flex!important;flex-direction:column;align-items:center;gap:4px;margin:8px 0 0;cursor:pointer;color:#fff!important;transition:opacity .2s}
.xcp-tt .xcp-tt-c{box-sizing:border-box;width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:1.5px solid rgba(255,255,255,.9);
  color:#fff;background:rgba(84,84,84,.5);font:700 14px/1 system-ui,sans-serif;letter-spacing:.02em;text-shadow:0 1px 2px rgba(0,0,0,.4)}
.xcp-tt:hover .xcp-tt-c{background:rgba(110,110,110,.65)}
.xcp-tt .xcp-tt-l{font:700 12px/1.2 system-ui,sans-serif;color:rgba(255,255,255,.9);max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.5)}
.xcp-btn.xcp-ttb{flex-direction:row;gap:6px;margin:0 14px 0 16px;align-self:center;color:inherit!important}
.xcp-ttb .xcp-tt-c{width:32px;height:32px;font-size:11px;border-color:currentColor;color:inherit;background:rgba(127,127,127,.18);text-shadow:none}
.xcp-ttb .xcp-tt-l{color:inherit;opacity:.85;text-shadow:none;max-width:110px}
.xcp-ttp{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;height:32px;padding:0 12px;margin:0 8px;border:1.5px solid currentColor;
  border-radius:8px;color:inherit;font:700 13px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap;max-width:170px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}
.xcp-ttp:hover{filter:brightness(1.2)}`;
(document.head || document.documentElement).appendChild(css);

/* TikTok apaga sus íconos cuando el cursor no está sobre el video: el X+ se apaga con ellos
   (copia la opacidad que tiene, en la pantalla, el ícono de Compartir de su misma barra) */
function fadeOf(share, col) {
  let o = 1;
  for (let n = share; n && n !== col; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.visibility === "hidden" || cs.display === "none") return 0; o *= parseFloat(cs.opacity) || 0; }
  return o;
}
setInterval(() => {
  for (const btn of document.querySelectorAll(".xcp-tt")) {
    const col = btn.parentElement, share = col && col.querySelector(SHARE); if (!share) continue;
    const o = fadeOf(share, col), v = String(Math.round(o * 100) / 100);
    if (btn.style.getPropertyValue("opacity") !== v) btn.style.setProperty("opacity", v, "important");
    btn.style.pointerEvents = o < 0.05 ? "none" : "";
  }
}, 300);
let queued = false;
const run = () => { queued = false; try { inject(); } catch (e) { } try { injectBrowse(); } catch (e) { } try { injectProfile(); } catch (e) { } };
const kick = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
new MutationObserver(kick).observe(document.documentElement, { childList: true, subtree: true });
// en el diseño de una columna el video cambia al scrollear sin que cambie la barra
addEventListener("scroll", kick, { passive: true, capture: true });
run();
XCP.onColors(() => document.querySelectorAll(".xcp-tt").forEach(refresh));
chrome.storage.onChanged.addListener((ch) => { if (ch[XCP.KEY_ITEMS]) { document.querySelectorAll(".xcp-tt").forEach(refresh); document.querySelectorAll(".xcp-acc-btn").forEach(refreshAcc); } });
})();
