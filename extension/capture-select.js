/* Xception — elegir qué parte de la pantalla capturar.
   Arrastrar marca un recuadro; un clic sin arrastrar toma toda la pantalla
   visible; Esc cancela. La capa se quita ANTES de la foto: así no sale en ella. */
(() => {
if (document.querySelector("xception-select")) return;   // ya hay una selección abierta

const host = document.createElement("xception-select");
host.style.cssText = "position:fixed;inset:0;z-index:2147483647";
const root = host.attachShadow({ mode: "open" });
root.innerHTML = `<style>
  .layer { position: fixed; inset: 0; cursor: crosshair; background: rgba(5,7,10,.32); }
  /* el recuadro se ve "limpio": la sombra gigante oscurece todo lo demás */
  .box { position: fixed; border: 1.5px solid #d9a441; box-shadow: 0 0 0 9999px rgba(5,7,10,.45); display: none; }
  .layer.drag { background: transparent; }
  .size { position: absolute; right: 0; bottom: -22px; font: 11px monospace; color: #d9a441; background: #0b0e12;
    padding: 2px 6px; border-radius: 4px; white-space: nowrap; }
  .hint { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); background: #0f1218; color: #e8eaf0;
    border: 1px solid #4a5568; border-radius: 999px; font: 12px system-ui, sans-serif; padding: 8px 14px;
    box-shadow: 0 6px 24px rgba(0,0,0,.5); pointer-events: none; white-space: nowrap; }
  .hint b { color: #d9a441; font-weight: 600; }
</style>
<div class="layer"></div>
<div class="box"><span class="size"></span></div>
<div class="hint"><b>Xception</b> · arrastrá para marcar el recuadro · clic: toda la pantalla · Esc: cancelar</div>`;
(document.body || document.documentElement).appendChild(host);

const layer = root.querySelector(".layer"), box = root.querySelector(".box"), size = root.querySelector(".size");
let x0 = 0, y0 = 0, rect = null, down = false;

function finish(r) {
  host.remove();
  removeEventListener("keydown", onKey, true);
  removeEventListener("mousemove", onMove, true);
  removeEventListener("mouseup", onUp, true);
  if (!r) { chrome.runtime.sendMessage({ type: "xcp-region-cancel" }); return; }
  // dos cuadros de pantalla: el navegador ya pintó la página sin la capa
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => {
    chrome.runtime.sendMessage({ type: "xcp-region", rect: r, vw: innerWidth, vh: innerHeight,
      title: document.title, url: location.href });
  }, 30)));
}
function onKey(e) {
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); }
  if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); finish({ x: 0, y: 0, w: innerWidth, h: innerHeight }); }
}
addEventListener("keydown", onKey, true);

layer.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  down = true; x0 = e.clientX; y0 = e.clientY; rect = null;
});
function onMove(e) {
  if (!down) return;
  const x = Math.min(x0, e.clientX), y = Math.min(y0, e.clientY);
  const w = Math.abs(e.clientX - x0), h = Math.abs(e.clientY - y0);
  if (w < 4 && h < 4) return;
  rect = { x, y, w, h };
  layer.classList.add("drag");
  Object.assign(box.style, { display: "block", left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
  size.textContent = `${Math.round(w)} × ${Math.round(h)}`;
}
function onUp(e) {
  if (!down) return;
  down = false;
  // sin arrastre (o un recuadro diminuto): toda la pantalla visible
  if (!rect || rect.w < 8 || rect.h < 8) finish({ x: 0, y: 0, w: innerWidth, h: innerHeight });
  else finish(rect);
}
addEventListener("mousemove", onMove, true);
addEventListener("mouseup", onUp, true);
})();
