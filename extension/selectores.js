/* Xception — DÓNDE se engancha el botón X+ en cada sitio.

   X, Instagram, TikTok y YouTube cambian sus páginas sin aviso. Cuando eso pasa, lo único que se
   rompe casi siempre es UNA de estas líneas: el "selector" que dice en qué parte de la página va el X+.
   Todo lo demás (guardar, colecciones, sincronizar) sigue andando.

   Si un día el X+ no aparece en un sitio:
     1. Mientras tanto, guardá con el botón flotante «X+ Guardar en Xception» (abajo a la derecha),
        con clic derecho → «Guardar esta página en Xception», o con «Guardar página» en el panel.
     2. Para arreglarlo, seguí docs/ARREGLAR.md: se abre el sitio, se busca el botón vecino
        (Compartir, Guardar…) con el inspector del navegador y se cambia la línea de acá abajo.
        No hace falta saber programar.

   Cada selector es CSS común (lo mismo que se escribe en el inspector con Ctrl+F / Cmd+F).
   Varias opciones van separadas por coma: alcanza con que una encuentre algo. Para no romper lo que
   anda, AGREGÁ la nueva opción al lado de la vieja en vez de borrarla. */

(() => {
if (window.__XCP_SEL) return;
const svgs = (labels) => labels.map((l) => `svg[aria-label="${l}"]`).join(",");

window.__XCP_SEL = {
  /* ── X (x.com) · content.js ── */
  x: {
    post: "article",                        // cada post; un post citado es otro <article> adentro
    actionBar: 'div[role="group"]',         // la fila Responder / Repost / Me gusta: el X+ va al final
    // en qué páginas TIENE que haber un X+ (para el aviso de "no apareció")
    expect: /^\/[A-Za-z0-9_]{1,20}\/status\/\d+/,
    ours: ".xcp-btn:not(.xcp-acc-btn)",
  },

  /* ── Instagram · ig.js ── El X+ va a la izquierda del botón Guardar (el del marcador). Se reconoce por su
     texto oculto (aria-label), que cambia con el idioma: por eso hay varias palabras. */
  ig: {
    save: svgs(["Guardar", "Eliminar", "Quitar", "Suprimir", "Save", "Remove"]),
    like: svgs(["Me gusta", "Ya no me gusta", "Like", "Unlike"]),
    // la barra de un post también tiene Comentar o Compartir (la fila de un comentario tiene Me gusta, pero no estos)
    bar2: svgs(["Comentar", "Compartir", "Comment", "Share"]),
    close: svgs(["Cerrar", "Close"]),
    profileHeader: "header",
    followText: /^(Seguir|Siguiendo|Follow|Following|Editar perfil|Edit profile|Seguir también|Follow back)$/i,
    expect: /^\/(p|reel|reels|tv)\/[\w-]+/,
    ours: ".xcp-ig:not(.xcp-acc-btn)",
  },

  /* ── TikTok · tt.js ── TikTok marca sus botones con data-e2e="…" */
  tt: {
    share: '[data-e2e="share-icon"],[data-e2e="browse-share-icon"]',   // el X+ va después de Compartir
    browseFavorite: '[data-e2e="browse-favorite-icon"]',               // página de un video: fila de Favoritos…
    browseComment: '[data-e2e="browse-comment-icon"]',                 // …o de Comentarios
    profileFollow: '[data-e2e="follow-button"],[data-e2e="edit-profile-entrance"]',
    profileMore: '[data-e2e="user-more"]',
    profileSubtitle: '[data-e2e="user-subtitle"]',
    expect: /^\/@[\w.\-]+\/(video|photo)\/\d+/,
    ours: ".xcp-tt,.xcp-ttb",
  },

  /* ── YouTube · yt.js ── */
  yt: {
    watchRow: "ytd-watch-metadata #top-level-buttons-computed",        // video: la fila Me gusta / Compartir
    shortsBar: "reel-action-bar-view-model",                           // Short: la barra del costado…
    shortsShare: 'button[aria-label="Compartir"],button[aria-label="Share"]',   // …después de Compartir
    channelActions: "#page-header yt-flexible-actions-view-model",     // canal: al lado de Suscribirse
    expect: /^\/(watch|shorts\/[\w-]+)/,
    ours: ".xcp-yt:not(.xcp-acc-btn),.xcp-ytsh",
  },
};

/* ── el vigía ─────────────────────────────────────────────────────────────
   En una página donde TIENE que haber un X+ (un post, un video), si a los 10 segundos no hay ninguno:
   · aparece un botón flotante que guarda la página igual (lo mismo que el clic derecho), y
   · queda anotado en "xception-health" para que el panel avise qué sitio cambió.
   Cuando el X+ vuelve a aparecer (porque se arregló), el aviso se borra solo. */
const HEALTH = "xception-health";
const NAMES = { x: "X", ig: "Instagram", tt: "TikTok", yt: "YouTube" };
const GRACE = 10000;

function watch(site) {
  const S = window.__XCP_SEL[site];
  let url = "", since = Date.now(), fb = null, hidden = false, last = null;
  const alive = () => { try { return !!chrome.runtime.id; } catch (e) { return false; } };   // la extensión se actualizó: esta copia queda muerta

  async function report(ok) {
    if (last === ok || !alive()) return; last = ok;
    try {
      const h = (await chrome.storage.local.get(HEALTH))[HEALTH] || {};
      const prev = h[site];
      if (ok && (!prev || prev.ok)) return;
      h[site] = ok ? { ok: true, at: Date.now() } : { ok: false, at: Date.now(), name: NAMES[site], path: location.pathname.replace(/\d{6,}/g, "…") };
      await chrome.storage.local.set({ [HEALTH]: h });
    } catch (e) { }
  }

  function show() {
    if (fb || hidden) return;
    fb = document.createElement("div");
    fb.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483646";
    const sh = fb.attachShadow({ mode: "closed" });
    sh.innerHTML = `<style>
      .b{all:initial;display:flex;align-items:center;gap:10px;padding:10px 12px 10px 14px;border-radius:14px;background:#15171b;color:#F4EEE2;
        border:1.5px solid #4FE0D6;box-shadow:0 6px 24px rgba(0,0,0,.35);font:600 13px/1.25 system-ui,sans-serif;cursor:pointer;max-width:300px}
      .b:hover{border-color:#F4EEE2}
      .p{font-weight:800;border:1.5px solid currentColor;border-radius:999px;padding:3px 8px;flex-shrink:0}
      small{display:block;font-weight:400;color:#A4A9B2;font-size:11.5px;margin-top:2px}
      .x{all:initial;color:#A4A9B2;font:16px/1 system-ui,sans-serif;cursor:pointer;padding:2px 4px;margin-left:2px}
      .x:hover{color:#F4EEE2}</style>
      <div class="b" role="button" tabindex="0" title="El botón X+ de siempre no apareció: ${NAMES[site]} cambió su página. Este guarda el link igual.">
        <span class="p">X+</span><span>Guardar en Xception<small>${NAMES[site]} cambió su página: el X+ de siempre no apareció</small></span>
        <span class="x" role="button" title="Ocultar en esta página">×</span></div>`;
    const b = sh.querySelector(".b");
    sh.querySelector(".x").addEventListener("click", (e) => { e.stopPropagation(); hidden = true; hide(); });
    const go = () => { if (!alive()) return; chrome.runtime.sendMessage({ type: "xcp-save-here" }).catch(() => { }); };
    b.addEventListener("click", go);
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    document.documentElement.appendChild(fb);
  }
  function hide() { if (fb) { fb.remove(); fb = null; } }

  function tick() {
    if (!alive()) { hide(); clearInterval(timer); return; }
    if (location.href !== url) { url = location.href; since = Date.now(); hidden = false; hide(); }
    if (!S.expect.test(location.pathname)) { hide(); return; }
    if (document.querySelector(S.ours)) { hide(); report(true); return; }
    if (document.visibilityState !== "visible" || Date.now() - since < GRACE) return;
    show(); report(false);
  }
  const timer = setInterval(tick, 2000);
}
window.__XCP_WATCH = watch;
})();
