/* Xception — YouTube.
   1) En un video, junto a Compartir; en un Short, en la barra del costado debajo de Compartir:
      un X+ que guarda el LINK del video (no el archivo), con el título y el canal.
   2) En un canal, junto a Suscribirse: un X+ que guarda la cuenta en Cuentas (nombre, @, descripción y foto,
      que es un link de YouTube). */
(() => {
if (window.__XCP_YT) return; window.__XCP_YT = true;
const XCP = window.__XCP; if (!XCP) return;
const SUBP = "Cuentas/";
const txt = (e) => ((e && (e.innerText || e.textContent)) || "").trim();
const handleOf = (href) => { const m = (href || "").match(/\/@([^/?#\s]+)/); try { return m ? decodeURIComponent(m[1]) : ""; } catch (e) { return m ? m[1] : ""; } };
const AVA = /^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//;
const big = (src) => src.replace(/=s\d+(-[^=]*)?$/, "=s240-c-k-c0x00ffffff-no-rj");
const accOf = (handle, name, avatar) => handle ? { kind: "account", id: "acc_yt_" + handle.toLowerCase(), url: "https://www.youtube.com/@" + handle, platform: "youtube",
  site: "youtube.com", handle, name: name || handle, ...(avatar ? { avatar } : {}) } : null;

/* ── 1. el video ──────────────────────────────────────────────────────── */
function watchInfo() {
  const v = new URLSearchParams(location.search).get("v");
  if (location.pathname !== "/watch" || !v || !/^[\w-]{11}$/.test(v)) return null;
  // la página es una sola: al pasar a otro video, los datos tienen que ser ya los de ese
  const fl = document.querySelector("ytd-watch-flexy");
  if (fl && fl.getAttribute("video-id") && fl.getAttribute("video-id") !== v) return null;
  const md = document.querySelector("ytd-watch-metadata"); if (!md) return null;
  const title = txt(md.querySelector("h1"));
  const own = md.querySelector('#owner a[href*="/@"]');
  const handle = own ? handleOf(own.getAttribute("href")) : "";
  const chan = txt(md.querySelector("#owner #channel-name a") || md.querySelector("#owner #channel-name")).split("\n")[0];
  const img = md.querySelector("#owner #avatar img, #owner img");
  const avatar = img && AVA.test(img.src || "") ? big(img.src) : "";
  const rec = { kind: "link", id: "lnk_yt_" + v, url: "https://www.youtube.com/watch?v=" + v, provider: "youtube", vid: v, site: "youtube.com",
    handle: handle || "youtube.com", title: (title || "Video de YouTube").slice(0, 300), ...(chan ? { author: chan } : {}) };
  return { key: rec.id, record: rec, author: accOf(handle, chan, avatar) };
}
function shortInfo(bar) {
  const m = location.pathname.match(/^\/shorts\/([\w-]{11})/); if (!m) return null;
  const reel = bar.closest("ytd-reel-video-renderer");
  if (reel && document.querySelector("ytd-reel-video-renderer[is-active]") && !reel.hasAttribute("is-active")) return null;
  const scope = reel || document;
  const a = scope.querySelector('yt-reel-channel-bar-view-model a[href*="/@"]') || scope.querySelector('a[href*="/@"]');
  const handle = a ? handleOf(a.getAttribute("href")) : "";
  const name = a ? txt(a).replace(/^@/, "").split("\n")[0] : "";
  const title = txt(scope.querySelector("yt-shorts-video-title-view-model, h2"));
  const rec = { kind: "link", id: "lnk_yt_" + m[1], url: "https://www.youtube.com/shorts/" + m[1], provider: "youtube", vid: m[1], site: "youtube.com",
    handle: handle || "youtube.com", title: (title || "Short de YouTube").slice(0, 300), vertical: true, ...(name && name !== handle ? { author: name } : {}) };
  return { key: rec.id, record: rec, author: accOf(handle, name && name !== handle ? name : "", "") };
}
function paint(btn, cols, flash) {
  const on = cols && cols.length > 0;
  const c = on ? XCP.colorOf(XCP.sortCols(cols)[0]) : "";
  const face = btn.querySelector(".xcp-yt-c") || btn;
  // el color de la colección pisa al de YouTube (que va con prioridad)
  if (c) { face.style.setProperty("color", c, "important"); face.style.setProperty("border-color", c, "important"); }
  else { face.style.removeProperty("color"); face.style.removeProperty("border-color"); }
  btn.title = on ? "Ya guardado en: " + XCP.sortCols(cols).join(", ") : "Guardar en Xception";
  const s = XCP.sortCols(cols || []);
  if (btn.classList.contains("xcp-ytsh")) {   // el Short: círculo y una línea abajo, como sus botones
    face.textContent = on ? "✓" : "X+";
    const lab = btn.querySelector(".xcp-yt-l"), label = on ? s[0] + (s.length > 1 ? " +" + (s.length - 1) : "") : "Xception";
    if (flash) { lab.textContent = on ? "guardado" : "quitado"; setTimeout(() => (lab.textContent = label), 1500); } else lab.textContent = label;
    return;
  }
  const label = on ? "✓ " + s.slice(0, 2).join(" ") + (s.length > 2 ? " +" + (s.length - 2) : "") : "X+";
  if (flash) { btn.textContent = on ? "✓ guardado" : "× quitado"; setTimeout(() => (btn.textContent = label), 1500); } else btn.textContent = label;
}
async function refresh(btn) {
  const items = await XCP.items();
  const it = items.find((i) => i.kind && i.id === btn.dataset.key);
  paint(btn, it ? it.collections : []);
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
function makeBtn(cls, parts, getInfo) {
  const btn = document.createElement("button");
  btn.className = "xcp-btn " + cls; btn.type = "button";
  if (typeof parts === "string") btn.textContent = parts; else parts.forEach((p) => btn.appendChild(p));
  btn.addEventListener("click", (e) => {
    e.stopPropagation(); e.preventDefault();
    const p = getInfo(); if (!p) return;
    btn.dataset.key = p.key;
    XCP.open(btn, { key: p.key, label: p.record.title, record: p.record, author: p.author }, {
      onSaved: (sel) => paint(btn, sel, true),
      // la cuenta del canal: el botón lo avisa un momento y vuelve a decir lo del video
      onAuthorSaved: (sel) => { const t = sel && sel.length ? "cuenta ✓" : "cuenta ×", lab = btn.querySelector(".xcp-yt-l");
        if (lab) lab.textContent = t; else btn.textContent = t; setTimeout(() => refresh(btn), 1500); },
      onError: () => { btn.title = "No se guardó"; },
    });
  });
  return btn;
}
function inject() {
  // un video: al final de la fila de Me gusta / Compartir
  const row = document.querySelector("ytd-watch-metadata #top-level-buttons-computed");
  const w = row && watchInfo();
  if (row && w) {
    let btn = row.querySelector(":scope > .xcp-yt");
    if (!btn) { btn = makeBtn("xcp-yt", "X+", watchInfo); row.appendChild(btn); btn.dataset.key = w.key; refresh(btn); }
    else if (btn.dataset.key !== w.key) { btn.dataset.key = w.key; refresh(btn); }
  }
  // un Short: en su barra, después de Compartir
  for (const bar of document.querySelectorAll("reel-action-bar-view-model")) {
    const sh = bar.querySelector('button[aria-label="Compartir"],button[aria-label="Share"]');
    const item = sh && [...bar.children].find((c) => c.contains(sh)); if (!item) continue;
    const s = shortInfo(bar);
    let btn = bar.querySelector(":scope > .xcp-ytsh");
    if (!btn) {
      btn = makeBtn("xcp-ytsh", [el("span", "xcp-yt-c", "X+"), el("span", "xcp-yt-l", "Xception")], () => shortInfo(bar));
      item.after(btn); if (s) { btn.dataset.key = s.key; refresh(btn); }
    } else if (s && btn.dataset.key !== s.key) { btn.dataset.key = s.key; refresh(btn); }
  }
}

/* ── 2. el canal ──────────────────────────────────────────────────────── */
function channelInfo() {
  const m = location.pathname.match(/^\/@([^/?#]+)/); if (!m) return null;
  let handle = m[1]; try { handle = decodeURIComponent(handle); } catch (e) { }
  const hd = document.querySelector("#page-header yt-page-header-view-model") || document.querySelector("#page-header"); if (!hd) return null;
  // la cabecera tiene que ser de este canal: su @ está en los datos de la cabecera
  const meta = txt(hd.querySelector("yt-content-metadata-view-model"));
  if (!meta.toLowerCase().includes("@" + handle.toLowerCase())) return null;
  const name = txt(hd.querySelector("h1")).split("\n")[0];
  const bio = txt(hd.querySelector("yt-description-preview-view-model")).replace(/\s*(…|\.\.\.)\s*(más|more)\s*$/i, "").trim();
  const img = hd.querySelector("yt-avatar-shape img, yt-decorated-avatar-view-model img");
  const avatar = img && AVA.test(img.src || "") ? big(img.src) : "";
  const a = accOf(handle, name, avatar);
  if (bio) a.bio = bio.slice(0, 600);
  return a;
}
function paintAcc(btn, cols, flash) {
  const on = cols && cols.length > 0;
  const subs = (cols || []).filter((c) => c.startsWith(SUBP)).map((c) => c.slice(SUBP.length));
  const label = on ? "✓ " + (subs.length ? subs.slice(0, 2).join(" ") + (subs.length > 2 ? " +" + (subs.length - 2) : "") : "Cuentas") : "X+";
  btn.title = on ? "Cuenta guardada en: " + cols.map((c) => c.replace(SUBP, "Cuentas › ")).join(", ") : "Guardar el canal en Xception";
  if (flash) { btn.textContent = on ? "✓ guardada" : "× quitada"; setTimeout(() => (btn.textContent = label), 1500); }
  else btn.textContent = label;
}
async function refreshAcc(btn) {
  const items = await XCP.items();
  const it = items.find((i) => i.kind === "account" && i.id === btn.dataset.key);
  paintAcc(btn, it ? it.collections : []);
  // guardada desde un video (sin descripción): al abrir el canal se pone al día sola
  const p = it && channelInfo();
  if (p && p.id === it.id && ["name", "bio", "avatar"].some((k) => p[k] && p[k] !== it[k])) {
    for (const k of ["name", "bio", "avatar"]) if (p[k]) it[k] = p[k];
    await chrome.storage.local.set({ [XCP.KEY_ITEMS]: items });
  }
}
function injectChannel() {
  const info = channelInfo(); if (!info) return;
  const acts = document.querySelector("#page-header yt-flexible-actions-view-model"); if (!acts) return;
  let btn = acts.querySelector(".xcp-acc-btn");
  if (btn) { if (btn.dataset.key !== info.id) { btn.dataset.key = info.id; refreshAcc(btn); } return; }
  btn = document.createElement("button");
  btn.className = "xcp-btn xcp-yt xcp-acc-btn"; btn.type = "button"; btn.textContent = "X+"; btn.dataset.key = info.id;
  btn.addEventListener("click", (e) => {
    e.stopPropagation(); e.preventDefault();
    const i = channelInfo(); if (!i) return;
    btn.dataset.key = i.id;
    XCP.open(btn, { key: i.id, label: "@" + i.handle, record: i }, {
      onSaved: (sel) => paintAcc(btn, sel, true),
      onError: () => { btn.textContent = "✕ no se guardó"; },
    });
  });
  const wrap = document.createElement("div"); wrap.className = "xcp-yt-act"; wrap.appendChild(btn);
  acts.appendChild(wrap);
  refreshAcc(btn);
}

const css = document.createElement("style");
css.textContent = `
/* con los colores de YouTube (claro u oscuro) y con prioridad: sus estilos de botón no lo apagan */
.xcp-btn.xcp-yt{all:unset;box-sizing:border-box;display:inline-flex!important;align-items:center;height:36px;padding:0 16px;margin-left:8px;border-radius:18px;
  border:1.5px solid currentColor;color:var(--yt-spec-text-primary,#0f0f0f)!important;background:var(--yt-spec-badge-chip-background,rgba(0,0,0,.05))!important;
  opacity:1!important;font:500 14px/1 Roboto,Arial,sans-serif!important;cursor:pointer;white-space:nowrap;max-width:190px;overflow:hidden;text-overflow:ellipsis;flex-shrink:0}
.xcp-btn.xcp-yt:hover{background:var(--yt-spec-button-chip-background-hover,rgba(0,0,0,.1))!important}
.xcp-yt-act{display:inline-flex;align-items:center;margin:0 0 0 8px}
.xcp-yt-act .xcp-yt{margin-left:0}
.xcp-btn.xcp-ytsh{all:unset;box-sizing:border-box;display:flex!important;flex-direction:column;align-items:center;gap:6px;margin-top:16px;cursor:pointer;
  color:var(--yt-spec-text-primary,#0f0f0f)!important;opacity:1!important}
.xcp-ytsh .xcp-yt-c{box-sizing:border-box;width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:1.5px solid currentColor;
  background:var(--yt-spec-badge-chip-background,rgba(0,0,0,.05));font:500 14px/1 Roboto,Arial,sans-serif}
.xcp-ytsh:hover .xcp-yt-c{filter:brightness(1.25)}
.xcp-yt-l{font:400 12px/1.2 Roboto,Arial,sans-serif;max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;
(document.head || document.documentElement).appendChild(css);

// YouTube cambia el DOM todo el tiempo: se revisa como mucho una vez cada 300 ms
let t = 0, pend = false;
const run = () => { pend = false; t = Date.now(); try { inject(); } catch (e) { } try { injectChannel(); } catch (e) { } };
const kick = () => { if (pend) return; pend = true; setTimeout(() => requestAnimationFrame(run), Math.max(0, 300 - (Date.now() - t))); };
new MutationObserver(kick).observe(document.documentElement, { childList: true, subtree: true });
addEventListener("yt-navigate-finish", kick);
run();
XCP.onColors(() => document.querySelectorAll(".xcp-yt:not(.xcp-acc-btn),.xcp-ytsh").forEach(refresh));
chrome.storage.onChanged.addListener((ch) => { if (ch[XCP.KEY_ITEMS]) { document.querySelectorAll(".xcp-yt:not(.xcp-acc-btn),.xcp-ytsh").forEach(refresh); document.querySelectorAll(".xcp-acc-btn").forEach(refreshAcc); } });
})();
