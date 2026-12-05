/* Xception — el reproductor de Instagram adentro de la app.
   Un post guardado sin su @ (de antes del arreglo) se completaba solo si volvías a abrirlo en Instagram.
   Pero la app ya muestra cada post con el reproductor oficial, y ese reproductor trae el autor (a.Username).
   Este script corre solo ahí (el reproductor dentro de la app en localhost:8765): lee el @, completa el
   guardado y le avisa a la app. No le pide nada a Instagram (lee lo que la app ya cargó) y solo completa
   lo que estaba sin @: lo que ya tenía autor no se toca. */
(() => {
if (window.top === window || window.__XCP_IGE) return;
window.__XCP_IGE = true;
const app = (location.ancestorOrigins && location.ancestorOrigins[0]) || "";
if (!/^http:\/\/(localhost|127\.0\.0\.1):8765$/.test(app)) return;          // solo adentro de la app
const m = location.pathname.match(/^\/(?:p|reel|tv)\/([\w-]{5,40})\/embed/);
if (!m) return;
const code = m[1], KEY = "xception-items";
const RESERVED = /^(p|reel|reels|tv|explore|accounts|stories|direct|about|developer|legal|web|instagram\.com)$/i;
const placeholder = (h) => !h || h === "instagram.com";
function author() {
  const a = document.querySelector("a.Username") || document.querySelector(".HeaderText a[href], .Header a[href]");
  if (!a) return "";
  let u = (a.textContent || "").trim();
  if (!/^[\w.]{1,30}$/.test(u)) { const h = (a.getAttribute("href") || "").match(/instagram\.com\/([\w.]{1,30})\/?(\?|$)/); u = h ? h[1] : ""; }
  return u && /^[\w.]{1,30}$/.test(u) && !RESERVED.test(u) ? u : "";
}
let tries = 0;
async function look() {
  const u = author();
  if (!u) { if (++tries < 40) setTimeout(look, 250); return; }          // el reproductor se arma solo: hasta 10 s
  try { parent.postMessage({ type: "xcp-ig-author", code, user: u }, app); } catch (e) { }
  try {
    const { [KEY]: items = [] } = await chrome.storage.local.get(KEY);
    const it = items.find((i) => i.kind === "link" && i.id === "lnk_ig_" + code);
    if (!it || !placeholder(it.handle)) return;
    it.handle = u;
    if (!it.title || /^Post de (@|Instagram)/.test(it.title)) it.title = "Post de @" + u;
    await chrome.storage.local.set({ [KEY]: items });
  } catch (e) { }
}
look();
})();
