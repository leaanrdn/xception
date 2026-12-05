const KEY_ITEMS = "xception-items";
const KEY_COLS = "xception-known-collections";
const KEY_TRASH = "xception-col-trash";   // colecciones eliminadas: { nombre: { at, keys, color, recent } }, para restaurarlas

/* ── tamaño del panel: chico, mediano o grande (Chrome no deja pasar de 800 × 600), o una pestaña entera ──
   Se recuerda en este navegador. Va con localStorage (sincrónico) para que el panel abra ya con su tamaño, sin saltar */
const TAB = new URLSearchParams(location.search).has("tab");
const SIZES = [["sz-s", "chico"], ["sz-m", "mediano"], ["sz-l", "grande"]];
let SIZE = "sz-m";
try { SIZE = localStorage.getItem("xception-panel-size") || "sz-m"; } catch (e) { }
if (!SIZES.some(([k]) => k === SIZE)) SIZE = "sz-m";
document.body.classList.add(TAB ? "tab" : SIZE);
if (TAB) document.title = "Xception · panel";
function sizeTitle() {
  const b = document.getElementById("size"); if (!b) return;
  const i = SIZES.findIndex(([k]) => k === SIZE), nx = SIZES[(i + 1) % SIZES.length];
  b.title = `Tamaño: ${SIZES[i][1]} · tocá para ${nx[1]}`; b.setAttribute("aria-label", b.title); b.hidden = TAB;
}
document.getElementById("size").addEventListener("click", () => {
  document.body.classList.remove(SIZE);
  SIZE = SIZES[(SIZES.findIndex(([k]) => k === SIZE) + 1) % SIZES.length][0];
  document.body.classList.add(SIZE);
  try { localStorage.setItem("xception-panel-size", SIZE); } catch (e) { }
  sizeTitle();
});
sizeTitle();
document.getElementById("open-tab").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?tab=1") });
  window.close();
});

const GROUPS={red:{order:1,color:"#FF7A5C"},brown:{order:2,color:"#D3945A"},blue:{order:3,color:"#6E9BFF"},orange:{order:4,color:"#F5A63F"},gray:{order:5,color:"#AEB6C0"},cyan:{order:6,color:"#4FE0D6"},green:{order:6.3,color:"#7ED957"},yellow:{order:6.6,color:"#F2D94E"},darkmag:{order:7,color:"#B57BFF"},magenta:{order:8,color:"#FF6EC7"},white:{order:9,color:"#E8EAF0"}};
const EXPLICIT={};
const KEY_COLORS="xception-col-colors";   // colección -> grupo elegido a mano
let OVR={};
const GROUP_NAMES={red:"rojo caramelo",brown:"marrón",blue:"azul",orange:"naranja",gray:"gris antracita",cyan:"turquesa",green:"verde",yellow:"amarillo",darkmag:"violeta",magenta:"magenta",white:"blanco"};
// lo elegido a mano manda; si no hay, la paleta fija; si no está ahí, violeta
const groupOf=n=>OVR[n]||(Object.prototype.hasOwnProperty.call(EXPLICIT,n)?EXPLICIT[n]:"darkmag");
const colorOf=n=>GROUPS[groupOf(n)].color;
const orderOf=n=>GROUPS[groupOf(n)].order;
const chipStyle=n=>{const c=colorOf(n),r=parseInt(c.slice(1,3),16),g=parseInt(c.slice(3,5),16),b=parseInt(c.slice(5,7),16);return `color:${c};border-color:${c};background:rgba(${r},${g},${b},0.13)`};
const sortCols=a=>[...a].sort((x,y)=>orderOf(x)-orderOf(y)||x.localeCompare(y));
/* 27-11 (decisión de diseño: las cuentas no conviven con las colecciones): «Cuentas», sus subcolecciones y los posts traídos de
   una cuenta («@x», «@x · ig», «@x · tiktok»: HV_NET de harvest-bg.js) no se listan como colecciones. No se borra nada.
   Mismo criterio en picker.js (isAccountCol) y en la app (notCol / isHvName) */
const isAccountCol=c=>c==="Cuentas"||c.startsWith("Cuentas/")||/^@[\w.]+( · (ig|tiktok))?$/.test(c);

const norm = (s) => s.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// llave de cada guardado: id del tweet, o id propio de links y capturas
const keyOf = (i) => (i.kind ? i.id : i.statusId);
// cómo se nombra cada guardado en la lista: el glifo dice qué es antes de leer
const PLAT = { instagram: " · instagram", youtube: " · youtube", tiktok: " · tiktok" };
const labelOf = (i) => i.kind === "account" ? "◉ @" + i.handle + (PLAT[i.platform] || "")
  : i.kind === "capture" ? "▣ " + (i.site || "captura")
  : i.kind === "link" ? ((i.provider && i.provider !== "page") || i.video ? "▶ " : "↗ ") + (i.title || i.site || i.url)
  : "@" + i.handle;

/* ── buscador: cada palabra tiene que coincidir; "#x" solo etiquetas, "@x" solo usuarios,
   el resto busca en el texto del post, colección, usuario y etiquetas. Sin distinguir tildes ni mayúsculas.
   El texto de los tweets lo tiene la app: llega por kinLoad() (abajo) y queda copiado acá ── */
const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function terms() {
  const q = fold((document.getElementById("q")?.value || "").trim());
  return q.split(/\s+/).filter(Boolean)
    .map((w) => w[0] === "#" ? { k: "tag", v: w.slice(1) } : w[0] === "@" ? { k: "user", v: w.slice(1) } : { k: "any", v: w })
    .filter((x) => x.v);
}
function matchItem(it, T) {
  const h = fold((it.handle || "") + " " + (it.name || "") + " " + (it.title || "") + " " + (it.site || "")), tg = (it.tags || []).map(fold),
        cs = it.collections.map(fold), tx = fold(kinTextOf(it) + " " + (it.text || "") + " " + (it.bio || "") + " " + (it.note || ""));
  return T.every((x) => x.k === "tag" ? tg.some((g) => g.includes(x.v))
    : x.k === "user" ? h.includes(x.v)
    : h.includes(x.v) || tx.includes(x.v) || tg.some((g) => g.includes(x.v)) || cs.some((c) => c.includes(x.v)));
}

const getAll = async () => {
  const s = await chrome.storage.local.get([KEY_ITEMS, KEY_COLS]);
  return { items: s[KEY_ITEMS] || [], cols: s[KEY_COLS] || [] };
};
const setAll = (items, cols) =>
  chrome.storage.local.set({ [KEY_ITEMS]: items, [KEY_COLS]: [...cols].sort() });

const flash = (t) => {
  document.getElementById("msg").textContent = t;
  setTimeout(() => (document.getElementById("msg").textContent = ""), 2000);
};

/* ── colecciones: renombrar (propaga a los guardados) y eliminar ── */
async function renderCols() {
  const { items, cols: all } = await getAll();
  const cols = all.filter((c) => !isAccountCol(c));
  const box = document.getElementById("cols");
  box.innerHTML = "";
  if (!cols.length) {
    box.innerHTML = '<div class="empty">Todavía no usaste ninguna colección.</div>';
    return;
  }
  // con búsqueda: las colecciones cuyo nombre coincide, o las que tienen guardados que coinciden
  const T = terms(), plain = T.filter((x) => x.k === "any").map((x) => x.v);
  const hitCols = new Set(items.filter((i) => T.length && matchItem(i, T)).flatMap((i) => i.collections));
  const shown = sortCols(cols).filter((name) => !T.length ||
    (plain.length === T.length && plain.every((w) => name.toLowerCase().includes(w))) || hitCols.has(name));
  if (!shown.length) box.innerHTML = '<div class="empty">Ninguna colección coincide.</div>';
  for (const name of shown) {
    const n = items.filter((i) => i.collections.includes(name)).length;
    const row = document.createElement("div");
    row.className = "row";
    row.dataset.col = name;
    row.innerHTML = `
      <button class="col-dot" style="${chipStyle(name)}" title="Cambiar color (${GROUP_NAMES[groupOf(name)]})"></button>
      <span class="name">${esc(name)}<span class="n">${n}</span></span>
      <button class="icon" title="Renombrar" aria-label="Renombrar"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l1-3.5 7-7 2.5 2.5-7 7zM9.5 4l2.5 2.5"/></svg></button>
      <button class="icon danger" title="Eliminar colección" aria-label="Eliminar colección"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9"/></svg></button>
    `;
    const [editBtn, delBtn] = row.querySelectorAll(".icon");
    row.querySelector(".name").title = "Ver sus guardados";
    row.querySelector(".name").addEventListener("click", () => {
      const q = document.getElementById("q"); q.value = name; renderAll(); });

    // paleta: elegir otra categoría de color para esta colección
    row.querySelector(".col-dot").addEventListener("click", () => {
      const open = row.nextElementSibling;
      if (open && open.classList.contains("palette")) { open.remove(); return; }
      document.querySelectorAll(".palette").forEach((p) => p.remove());
      const pal = document.createElement("div");
      pal.className = "palette";
      const cur = groupOf(name);
      pal.innerHTML = Object.keys(GROUPS).map((g) => {
        const c = GROUPS[g].color;
        return `<button class="sw${g===cur?" on":""}" data-g="${g}" title="${GROUP_NAMES[g]}" style="background:${c}"></button>`;
      }).join("") + (OVR[name] ? `<button class="sw-reset" title="Volver al color de fábrica">↺</button>` : "");
      pal.querySelectorAll(".sw").forEach((b) => b.addEventListener("click", async () => {
        OVR[name] = b.dataset.g;
        await chrome.storage.local.set({ [KEY_COLORS]: OVR });
        flash(`«${name}» ahora es ${GROUP_NAMES[b.dataset.g]} ✓`);
        renderAll();
      }));
      const rs = pal.querySelector(".sw-reset");
      if (rs) rs.addEventListener("click", async () => {
        delete OVR[name];
        await chrome.storage.local.set({ [KEY_COLORS]: OVR });
        flash("Color de fábrica ✓");
        renderAll();
      });
      row.after(pal);
    });

    editBtn.addEventListener("click", () => {
      row.innerHTML = "";
      const input = document.createElement("input");
      input.className = "in";
      input.value = name;
      const okB = document.createElement("button");
      okB.className = "icon";
      okB.innerHTML = '<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>'; okB.setAttribute("aria-label", "Listo");
      row.append(input, okB);
      input.focus();
      input.select();
      const save = async () => {
        const nv = input.value.trim();
        if (!nv || nv === name) return renderAll();
        const { items, cols } = await getAll();
        const cs = new Set(cols.filter((c) => c !== name));
        cs.add(nv);
        items.forEach((i) => {
          i.collections = [...new Set(i.collections.map((c) => (c === name ? nv : c)))];
        });
        await setAll(items, cs);
        // la marca de "reciente" se muda con el nombre nuevo
        const { "xception-col-recent": rec = {} } = await chrome.storage.local.get("xception-col-recent");
        if (name in rec) { rec[nv] = Math.max(rec[nv] || 0, rec[name]); delete rec[name]; }
        await chrome.storage.local.set({ "xception-col-recent": rec });
        if (OVR[name]) { OVR[nv] = OVR[name]; delete OVR[name]; await chrome.storage.local.set({ [KEY_COLORS]: OVR }); }
        // la app tiene que hacer lo mismo con SU colección (que tiene también lo que guardaste en la app): se le avisa
        const { "xception-renames": ren = [] } = await chrome.storage.local.get("xception-renames");
        ren.push({ from: name, to: nv, at: Date.now() });
        await chrome.storage.local.set({ "xception-renames": ren.slice(-100) });
        flash("Renombrada ✓");
        renderAll();
      };
      okB.addEventListener("click", save);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") save();
        if (e.key === "Escape") renderAll();
      });
    });

    delBtn.addEventListener("click", async () => {
      if (!confirm(`¿Eliminar la colección «${name}»? Los posts no se borran: solo salen de esta colección. Podés restaurarla desde «Eliminadas».`)) return;
      const { items, cols } = await getAll();
      const keys = items.filter((i) => i.collections.includes(name)).map(keyOf);
      const prev = await chrome.storage.local.get([KEY_TRASH, "xception-col-recent"]);
      const trash = prev[KEY_TRASH] || {};
      trash[name] = { at: Date.now(), keys, color: OVR[name] || "", recent: (prev["xception-col-recent"] || {})[name] || 0 };
      const { "xception-col-forgot": fg = {} } = await chrome.storage.local.get("xception-col-forgot"); delete fg[name];
      await chrome.storage.local.set({ [KEY_TRASH]: trash, "xception-col-forgot": fg });
      items.forEach((i) => (i.collections = i.collections.filter((c) => c !== name)));
      await setAll(items, cols.filter((c) => c !== name));
      const { "xception-col-recent": rec = {} } = await chrome.storage.local.get("xception-col-recent");
      delete rec[name];
      await chrome.storage.local.set({ "xception-col-recent": rec });
      if (OVR[name]) { delete OVR[name]; await chrome.storage.local.set({ [KEY_COLORS]: OVR }); }
      // que el otro navegador también la elimine (y no la vuelva a traer)
      const { "xception-col-tomb": ct = {} } = await chrome.storage.local.get("xception-col-tomb");
      ct[name] = Date.now(); await chrome.storage.local.set({ "xception-col-tomb": ct });
      flash("Eliminada ✓ · se restaura desde «Eliminadas»");
      renderAll();
    });

    box.appendChild(row);
  }
  kinIndex(items);
}

// en qué colecciones está, sin las de cuentas: una cuenta dice «en Cuentas»; un post traído de una cuenta, «de una cuenta»
function colsLine(it) {
  const vis = it.collections.filter((c) => !isAccountCol(c));
  if (vis.length) return sortCols(vis).map((c) => `<span style="color:${colorOf(c)}">${esc(c)}</span>`).join(", ");
  return it.kind === "account" ? "en Cuentas" : it.collections.length ? "◉ de una cuenta" : "sin colección";
}
/* ── guardados: etiquetas editables por ítem, y borrar ítem ── */
async function renderItems() {
  const { items } = await getAll();
  const box = document.getElementById("items");
  box.innerHTML = "";
  document.getElementById("count").textContent =
    items.length === 0
      ? "Nada guardado todavía."
      : `${items.length} guardado${items.length === 1 ? "" : "s"}.`;
  if (!items.length) {
    box.innerHTML = '<div class="empty">Guardá tweets con el botón X+ en x.com, o links, videos y capturas con los botones de arriba.</div>';
    return;
  }

  const T = terms();
  const list = [...items].filter((it) => !T.length || matchItem(it, T)).sort((a, b) => b.savedAt - a.savedAt);
  if (T.length) document.getElementById("count").textContent = `${list.length} de ${items.length} guardados.`;
  if (!list.length) box.innerHTML = '<div class="empty">Ningún guardado coincide.</div>';
  // con miles (las cuentas traídas enteras), dibujar todo traba el panel: los 400 más nuevos y el buscador para el resto
  const CAP = 400;
  if (list.length > CAP) { const more = document.createElement("div"); more.className = "empty"; more.textContent = `Se ven los ${CAP} más nuevos de ${list.length}: buscá para encontrar el resto.`; box.appendChild(more); }
  for (const it of list.slice(0, CAP)) {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <div class="item-top">
        <span class="handle" title="${esc(labelOf(it))}">${esc(labelOf(it))}</span>
        <span class="cols">${colsLine(it)}</span>
        <button class="icon move-toggle" title="Cambiar de colección" aria-label="Cambiar de colección"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h4l1.5 1.5h5.5v6.5h-11zM8 8v3M6.5 9.5h3"/></svg></button>
        <button class="icon tag-toggle" title="Etiquetas">#</button>
        <button class="icon" title="Abrir" aria-label="Abrir"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5h6.5V10M12.5 3.5 4 12"/></svg></button>
        <button class="icon danger" title="Borrar este guardado" aria-label="Borrar este guardado"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 9h5.8l.6-9"/></svg></button>
      </div>
      <div class="tags"${(it.tags||[]).length ? "" : " hidden"}></div>
    `;
    const [, , openBtn, delBtn] = div.querySelectorAll(".item-top .icon");
    div.querySelector(".move-toggle").addEventListener("click", () => toggleMove(div, it));
    div.querySelector(".tag-toggle").addEventListener("click", () => {
      const t = div.querySelector(".tags");
      t.hidden = false;
      t.querySelector(".tag-add")?.focus();
    });
    // clic: abre y pasa a esa pestaña. Rueda del mouse: abre en otra pestaña sin cerrar este panel
    openBtn.title = (it.kind ? "Abrir la página" : "Abrir en X") + " · rueda del mouse: en otra pestaña";
    openBtn.addEventListener("click", () => chrome.tabs.create({ url: it.url }));
    openBtn.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // sin autoscroll
    openBtn.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      e.preventDefault();
      chrome.tabs.create({ url: it.url, active: false });
    });
    // borrar: se borra ya (y le llega al otro navegador), pero por 5 s queda en su lugar una fila para deshacerlo
    delBtn.addEventListener("click", async () => {
      const { items, cols } = await getAll();
      const at = items.findIndex((x) => keyOf(x) === keyOf(it));
      if (at < 0) return renderAll();
      const was = items[at];
      await setAll(items.filter((x, i) => i !== at), cols);
      const und = document.createElement("div");
      und.className = "item undo";
      und.innerHTML = `<span>Borrado <b>${esc(labelOf(was))}</b></span><button class="undo-b">Deshacer</button>`;
      div.replaceWith(und);
      const t = setTimeout(() => renderAll(), 5000);
      und.querySelector(".undo-b").addEventListener("click", async () => {
        clearTimeout(t);
        const s = await getAll();
        if (!s.items.some((x) => keyOf(x) === keyOf(was))) s.items.splice(Math.min(at, s.items.length), 0, was);
        await setAll(s.items, s.cols);
        renderAll();
      });
      und.querySelector(".undo-b").focus();
    });

    const tagsBox = div.querySelector(".tags");
    for (const g of it.tags || []) {
      const b = document.createElement("button");
      b.className = "tag";
      b.textContent = `#${g} ×`;
      b.title = "Quitar etiqueta";
      b.addEventListener("click", async () => {
        const { items, cols } = await getAll();
        const target = items.find((x) => keyOf(x) === keyOf(it));
        target.tags = (target.tags || []).filter((x) => x !== g);
        await setAll(items, cols);
        renderAll();
      });
      tagsBox.appendChild(b);
    }
    const add = document.createElement("input");
    add.className = "tag-add";
    add.placeholder = "+ etiqueta";
    const commit = async () => {
      const v = norm(add.value);
      add.value = "";
      if (!v) return;
      const { items, cols } = await getAll();
      const target = items.find((x) => keyOf(x) === keyOf(it));
      if (!(target.tags || []).includes(v)) target.tags = [...(target.tags || []), v];
      await setAll(items, cols);
      renderAll();
    };
    add.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        commit();
      }
    });
    add.addEventListener("blur", commit);
    tagsBox.appendChild(add);

    box.appendChild(div);
  }
}

/* ── cambiar un post de colección: todas tus colecciones como chispas. Prendida = el post está ahí.
   Tocás para sumarlo o sacarlo; escribís para buscar, y si no existe, la creás ahí mismo ── */
function toggleMove(div, it) {
  const open = div.querySelector(".movebox");
  if (open) { open.remove(); return; }
  document.querySelectorAll(".movebox").forEach((b) => b.remove());
  const box = document.createElement("div");
  box.className = "movebox";
  box.innerHTML = `<input class="mv-q" placeholder="buscar o crear colección" aria-label="Buscar o crear colección" autocomplete="off" spellcheck="false"><div class="mv-list"></div>`;
  div.querySelector(".item-top").after(box);
  const q = box.querySelector(".mv-q"), list = box.querySelector(".mv-list");
  const paint = async () => {
    const { items, cols } = await getAll();
    const cur = items.find((x) => keyOf(x) === keyOf(it)); if (!cur) { box.remove(); return; }
    const f = fold(q.value.trim()), raw = q.value.trim();
    const names = sortCols(cols.filter((c) => !isAccountCol(c))).filter((c) => !f || fold(c).includes(f));
    list.innerHTML = names.map((c) => `<button class="mv${cur.collections.includes(c) ? " on" : ""}" data-c="${esc(c)}" style="${cur.collections.includes(c) ? chipStyle(c) : ""}">${cur.collections.includes(c) ? "✓ " : ""}${esc(c)}</button>`).join("")
      + (raw && !cols.some((c) => c.toLowerCase() === raw.toLowerCase()) ? `<button class="mv new" data-new="1" data-c="${esc(raw)}">+ crear «${esc(raw)}»</button>` : "")
      || '<span class="empty">Ninguna colección coincide.</span>';
    list.querySelectorAll(".mv").forEach((b) => b.addEventListener("click", () => setIn(b.dataset.c, !cur.collections.includes(b.dataset.c))));
  };
  const setIn = async (name, on) => {
    const { items, cols } = await getAll();
    const t = items.find((x) => keyOf(x) === keyOf(it)); if (!t) return;
    t.collections = on ? [...new Set([...t.collections, name])] : t.collections.filter((c) => c !== name);
    const cs = new Set(cols); if (on) cs.add(name);
    await setAll(items, cs);
    if (on) {
      const { "xception-col-recent": rec = {}, "xception-col-tomb": ct = {} } = await chrome.storage.local.get(["xception-col-recent", "xception-col-tomb"]);
      rec[name] = Date.now(); delete ct[name];   // usarla de nuevo la saca de las eliminadas
      await chrome.storage.local.set({ "xception-col-recent": rec, "xception-col-tomb": ct });
    }
    it.collections = t.collections;
    div.querySelector(".cols").innerHTML = colsLine(t);
    flash(on ? `Ahora en «${name}» ✓` : `Fuera de «${name}» ✓`);
    if (q.value) q.value = "";
    paint(); renderCols(); renderTrash();
  };
  q.addEventListener("input", paint);
  q.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { box.remove(); return; }
    if (e.key !== "Enter") return;
    const first = list.querySelector(".mv"); if (first) first.click();
  });
  paint(); q.focus();
}

/* ── colecciones eliminadas: restaurarlas con los posts que tenían (los que sigan guardados) ──
   Además de las que se eliminan desde acá, se listan las que figuran como eliminadas de antes (sin la lista de
   posts: vuelven vacías) */
async function renderTrash() {
  const s = await chrome.storage.local.get([KEY_TRASH, "xception-col-tomb", KEY_COLS, "xception-col-forgot"]);
  const trash = s[KEY_TRASH] || {}, ct = s["xception-col-tomb"] || {}, cols = new Set(s[KEY_COLS] || []), fg = s["xception-col-forgot"] || {};
  const all = new Map();
  for (const [n, at] of Object.entries(ct)) if (!cols.has(n) && !isAccountCol(n) && !fg[n]) all.set(n, { at, keys: [] });
  for (const [n, e] of Object.entries(trash)) if (!cols.has(n)) all.set(n, e);
  const list = [...all].sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 40);
  const det = document.getElementById("trash"), box = document.getElementById("trash-list");
  det.hidden = !list.length;
  det.querySelector("summary").textContent = `Eliminadas (${list.length})`;
  box.innerHTML = list.map(([n, e]) => `<div class="row" data-n="${esc(n)}"><span class="name">${esc(n)}<span class="n">${(e.keys || []).length || ""}</span></span>
    <span class="when">${e.at ? ago(e.at) : ""}</span>
    <button class="icon" data-op="restore" title="Restaurar con sus posts" aria-label="Restaurar"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6.5h6a3.5 3.5 0 0 1 0 7H6M3.5 6.5 6.5 3.5M3.5 6.5l3 3"/></svg></button>
    <button class="icon danger" data-op="forget" title="Sacar de la lista (no se puede deshacer)" aria-label="Sacar de la lista"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>`).join("");
  box.querySelectorAll("button[data-op]").forEach((b) => b.addEventListener("click", () => {
    const n = b.closest(".row").dataset.n;
    if (b.dataset.op === "restore") restoreCol(n); else forgetCol(n);
  }));
}
async function restoreCol(name) {
  const s = await chrome.storage.local.get([KEY_TRASH, "xception-col-tomb", "xception-col-recent", KEY_COLORS]);
  const trash = s[KEY_TRASH] || {}, e = trash[name] || {}, keys = new Set(e.keys || []);
  const { items, cols } = await getAll();
  let n = 0;
  for (const i of items) if (keys.has(keyOf(i)) && !i.collections.includes(name)) { i.collections = [...i.collections, name]; n++; }
  const ct = s["xception-col-tomb"] || {}; delete ct[name];
  delete trash[name];
  OVR = s[KEY_COLORS] || {}; if (e.color && !OVR[name]) OVR[name] = e.color;
  const rec = s["xception-col-recent"] || {}; rec[name] = Math.max(rec[name] || 0, e.recent || Date.now());
  await chrome.storage.local.set({ "xception-col-tomb": ct, [KEY_TRASH]: trash, [KEY_COLORS]: OVR, "xception-col-recent": rec });
  await setAll(items, new Set([...cols, name]));
  const gone = keys.size - n;
  flash(`«${name}» restaurada con ${n} post${n === 1 ? "" : "s"}${gone > 0 ? ` (${gone} ya no estaban guardados)` : ""} ✓`);
  renderAll();
}
async function forgetCol(name) {
  if (!confirm(`¿Sacar «${name}» de Eliminadas? Ya no se va a poder restaurar.`)) return;
  const s = await chrome.storage.local.get(KEY_TRASH);
  const trash = s[KEY_TRASH] || {}; delete trash[name];
  await chrome.storage.local.set({ [KEY_TRASH]: trash });
  // sigue anotada como eliminada (para que el otro navegador no la reviva): solo deja de listarse
  const { "xception-col-forgot": fg = {} } = await chrome.storage.local.get("xception-col-forgot");
  fg[name] = Date.now(); await chrome.storage.local.set({ "xception-col-forgot": fg });
  renderTrash();
}

// redibujar sin perder el lugar: cada lista conserva su propio scroll
async function renderAll() {
  const c = document.getElementById("cols"), i = document.getElementById("items");
  const sc = c.scrollTop, si = i.scrollTop;
  const s = await chrome.storage.local.get(KEY_COLORS);
  OVR = s[KEY_COLORS] || {};
  await Promise.all([renderCols(), renderItems(), renderTrash()]);
  c.scrollTop = sc; i.scrollTop = si;
}

/* ── exportar / vaciar ── */
// el respaldo lleva todo lo que no se puede reconstruir: guardados, colores y recientes
async function payloadFull() {
  const s = await chrome.storage.local.get([KEY_ITEMS, KEY_COLORS, "xception-col-recent"]);
  return JSON.stringify({ source: "xception-extension", version: 2, exportedAt: Date.now(),
    items: s[KEY_ITEMS] || [], colors: s[KEY_COLORS] || {}, recent: s["xception-col-recent"] || {} }, null, 2);
}

document.getElementById("export").addEventListener("click", async () => {
  const { items } = await getAll();
  const blob = new Blob([await payloadFull()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  // directo a Descargas\XCEPTION data, con fecha: la app toma siempre el más nuevo
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  const name = `XCEPTION data/xception-${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.json`;
  if (chrome.downloads) {
    chrome.downloads.download({ url, filename: name, conflictAction: "uniquify", saveAs: false },
      () => flash(chrome.runtime.lastError ? "No se pudo guardar ✕" : "Guardado en Descargas › XCEPTION data ✓"));
  } else {
    const a = document.createElement("a"); a.href = url; a.download = "xception-export.json"; a.click();
  }
});

document.getElementById("copy").addEventListener("click", async () => {
  const { items } = await getAll();
  await navigator.clipboard.writeText(await payloadFull());
  flash("Copiado ✓");
});

/* ── restaurar desde un JSON (fusiona, no pisa) ── */
async function restoreJson(raw) {
  let incoming, bColors = {}, bRecent = {};
  try {
    const p = JSON.parse(raw);
    incoming = Array.isArray(p) ? p : p.items;
    if (!Array.isArray(p)) { bColors = p.colors || {}; bRecent = p.recent || {}; }
  } catch (e) {
    flash("JSON inválido ✕");
    return;
  }
  if (!Array.isArray(incoming) || !incoming.length) {
    flash("El JSON no trae guardados ✕");
    return;
  }

  const { items, cols } = await getAll();
  const known = new Set(cols);
  const byId = new Map(items.map((i) => [keyOf(i), i]));
  let added = 0, merged = 0, skipped = 0;

  for (const raw of incoming) {
    if (raw && (raw.kind === "link" || raw.kind === "capture")) {   // links y capturas: vienen completos
      if (!raw.id) { skipped++; continue; }
      const cs = Array.isArray(raw.collections) ? raw.collections.filter(Boolean) : [];
      cs.forEach((c) => known.add(c));
      const prev = byId.get(raw.id);
      if (prev) { prev.collections = [...new Set([...prev.collections, ...cs])]; prev.tags = [...new Set([...(prev.tags || []), ...(raw.tags || [])])]; merged++; }
      else { const it = { ...raw, collections: cs, tags: raw.tags || [], savedAt: raw.savedAt || Date.now() }; items.push(it); byId.set(raw.id, it); added++; }
      continue;
    }
    const sid = raw.statusId ? String(raw.statusId) :
      (String(raw.url || "").match(/status\/(\d+)/) || [])[1];
    const handle = raw.handle ||
      (String(raw.url || "").match(/(?:twitter|x)\.com\/([A-Za-z0-9_]{1,20})\//) || [])[1];
    if (!sid || !handle) { skipped++; continue; }

    const collections = Array.isArray(raw.collections) ? raw.collections.filter(Boolean) : [];
    const tags = Array.isArray(raw.tags) ? raw.tags.filter(Boolean) : [];
    collections.forEach((c) => known.add(c));

    const prev = byId.get(sid);
    if (prev) {
      const before = prev.collections.length + (prev.tags || []).length;
      prev.collections = [...new Set([...prev.collections, ...collections])];
      prev.tags = [...new Set([...(prev.tags || []), ...tags])];
      if (!prev.note && raw.note) prev.note = raw.note;
      if (prev.collections.length + prev.tags.length !== before) merged++;
    } else {
      const it = {
        handle, statusId: sid,
        url: raw.url || `https://x.com/${handle}/status/${sid}`,
        collections, tags, note: raw.note || "",
        savedAt: raw.savedAt || Date.now(),
      };
      items.push(it);
      byId.set(sid, it);
      added++;
    }
  }

  await setAll(items, known);
  // colores y recientes del respaldo: completan lo que no tengas; lo actual manda
  const cur = await chrome.storage.local.get([KEY_COLORS, "xception-col-recent"]);
  const colors = { ...bColors, ...(cur[KEY_COLORS] || {}) };
  const recent = { ...bRecent };
  for (const [k, v] of Object.entries(cur["xception-col-recent"] || {})) recent[k] = Math.max(recent[k] || 0, v);
  await chrome.storage.local.set({ [KEY_COLORS]: colors, "xception-col-recent": recent });
  const nc = Object.keys(bColors).length;
  flash(`+${added} nuevos · ${merged} fusionados${nc ? ` · ${nc} colores` : ""}${skipped ? ` · ${skipped} inválidos` : ""}`);
  renderAll();
}

document.getElementById("restore-file").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => restoreJson(String(r.result));
  r.readAsText(f);
  e.target.value = "";
});

document.getElementById("paste-restore").addEventListener("click", () => {
  const box = document.getElementById("paste-box");
  if (box.innerHTML) { box.innerHTML = ""; return; }
  box.innerHTML = `<textarea rows="4" placeholder='{"items":[…]}'></textarea>
    <div class="mini-row"><button class="primary" id="paste-go">Restaurar</button>
    <button class="ghost" id="paste-cancel">Cancelar</button></div>`;
  const ta = box.querySelector("textarea");
  ta.focus();
  box.querySelector("#paste-go").addEventListener("click", () => {
    if (!ta.value.trim()) return;
    restoreJson(ta.value);
    box.innerHTML = "";
  });
  box.querySelector("#paste-cancel").addEventListener("click", () => (box.innerHTML = ""));
});

document.getElementById("clear").addEventListener("click", async () => {
  if (!confirm("¿Vaciar todos los guardados de la extensión? (Lo que ya importaste en Xception no se toca.)")) return;
  await chrome.storage.local.remove(KEY_ITEMS);
  renderAll();
});

let qT = null;
document.getElementById("q").addEventListener("input", () => { clearTimeout(qT); qT = setTimeout(renderAll, 120); });
document.getElementById("q").focus();
/* ── estado de la sincronización con la app ── */
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? "recién" : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
}
async function renderSync() {
  const st = (await chrome.storage.local.get("xception-sync"))["xception-sync"];
  const box = document.getElementById("sync"), t = document.getElementById("sync-t");
  box.className = "sync" + (st ? (st.ok ? " ok" : " wait") : "");
  const q = ((await chrome.storage.local.get("xception-capture-queue"))["xception-capture-queue"] || []).length;
  const caps = q ? ` · ${q} captura${q === 1 ? "" : "s"} esperando` : "";
  if (q && st && st.ok) box.className = "sync wait";
  t.textContent = (!st ? "Todavía no se sincronizó con Xception"
    : st.ok ? `Sincronizado con Xception ${ago(st.at)}`
    : "Pendiente: abrí Iniciar-Xception y se manda solo") + caps;
}
document.getElementById("sync-now").addEventListener("click", async () => {
  document.getElementById("sync-t").textContent = "Mandando…";
  try { await chrome.runtime.sendMessage({ type: "xception-sync-now" }); } catch (e) {}
  renderSync();
});
chrome.storage.onChanged.addListener((ch) => { if (ch["xception-sync"] || ch["xception-capture-queue"]) renderSync(); });

/* ── capturar y guardar la página: los hace el trabajador en segundo plano,
   sobre la pestaña que estabas mirando. El popup se cierra para no tapar. ── */
async function onTab(type) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const r = await chrome.runtime.sendMessage({ type, tabId: tab.id }).catch(() => null);
  if (r && r.error) { flash(r.error + " ✕"); return; }
  window.close();
}
document.getElementById("cap").addEventListener("click", () => onTab("xcp-capture-start"));
/* el atajo: Chrome no siempre asigna el sugerido (no lo hizo al agregarlo en una actualización).
   Se muestra el que hay de verdad; si no hay, un link a la página donde se asigna. */
async function renderCapInfo() {
  const el = document.getElementById("capinfo"); if (!el) return;
  let key = "";
  try { const cmds = await chrome.commands.getAll(); key = (cmds.find((c) => c.name === "xcp-capture") || {}).shortcut || ""; } catch (e) { }
  const last = (await chrome.storage.local.get("xception-cap-last"))["xception-cap-last"];
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const k = key ? `Atajo: <b>${esc(key)}</b>` : `Sin atajo de teclado · <a id="cap-keys">asignar</a>`;
  let l = "";
  if (last && Date.now() - last.at < 7 * 864e5)
    l = last.ok ? `<br><span class="good">✓ Última captura ${ago(last.at)}</span>`
      : `<br><span class="bad">✕ Última captura (${ago(last.at)}): falló al ${esc(last.step)}</span><br>${esc(last.error)}`;
  el.innerHTML = k + l;
  const a = document.getElementById("cap-keys");
  if (a) a.addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));
  document.getElementById("cap").title = "Marcá un recuadro de la pantalla" + (key ? ` (atajo: ${key})` : "") + ". Va a Imágenes › Xception";
  try { if (!last || last.ok) await chrome.action.setBadgeText({ text: "" }); } catch (e) { }
}
chrome.storage.onChanged.addListener((ch) => { if (ch["xception-cap-last"]) renderCapInfo(); });
renderCapInfo();
document.getElementById("savepage").addEventListener("click", () => onTab("xcp-save-page"));
/* ══ palabras que se repiten en una colección (1.43) ══
   Al pasar el mouse por una colección aparecen, debajo, las palabras que se repiten en sus posts: las que están en al
   menos el 10% de sus posts con texto, y en 2 como mínimo (en una colección chica, el 10% sería un solo post).
   Van de la más repetida a la menos, hasta 8.
   Palabras con peso: sin artículos, preposiciones, links, @menciones ni números; sin tildes para comparar.
   El texto de cada post lo tiene la app: se pide a Iniciar-Xception.bat al abrir el popup y queda copiado acá,
   así sigue andando con el .bat cerrado (con lo último que trajo). */
const KIN_SERVER = "http://localhost:8765", KEY_TEXTS = "xception-texts";
const KIN_STOP = new Set(`de la que el en y a los del se las por un para con no una su al lo como mas pero sus le ya o este si porque esta entre
cuando muy sin sobre tambien me hasta hay donde quien desde todo nos durante todos uno les ni contra otros ese eso ante ellos e esto mi antes
algunos unos yo otro otras otra tanto esa estos mucho quienes nada muchos cual poco ella estar estas algunas algo nosotros mis tu te ti tus
ellas os mio mia tuyo tuya suyo suya nuestro nuestra es son fue ser era hace hacer tiene tener va voy vas solo asi aca ahi aqui bien cada vez
veces menos tan aunque segun cosa cosas sea ver vos sos tenes podes the an and or of to in on at for with by from is are was were be been
being it its this that these those as but not yes so if then than too very can will just do does did have has had you he she we they him
her us them my your his our their what which who whom how why when where all any both each few more most other some such only own same into
over under again once here there about above below up down out off also via get got like one two now rt amp https http www com`.split(/\s+/));
const kinFold = (w) => w.normalize("NFD").replace(/[̀-ͯ]/g, "");
function kinWords(s) {
  const out = new Map();   // forma para comparar → forma para mostrar
  const t = String(s || "").toLowerCase().replace(/https?:\/\/\S+|www\.\S+|@[\w.]+/g, " ");
  for (const w of t.match(/\p{L}{3,}/gu) || []) { const f = kinFold(w); if (!KIN_STOP.has(f) && !out.has(f)) out.set(f, w); }
  return out;
}
const KIN = { texts: null, cols: new Map(), cur: null, next: null, t: 0 };
const kinTextOf = (it) => (KIN.texts && (KIN.texts[it.statusId] || KIN.texts[it.url])) || [it.title, it.name, it.snapshot && it.snapshot.text].filter(Boolean).join(" ");
// por colección: { n: posts con texto, words: [[palabra, en cuántos posts]] } ya filtrado y ordenado
function kinIndex(items) {
  KIN.cols.clear();
  if (!KIN.texts) return;
  const acc = new Map();
  for (const it of items) {
    const ws = kinWords(kinTextOf(it)); if (!ws.size) continue;
    for (const c of it.collections) {
      let a = acc.get(c); if (!a) acc.set(c, (a = { n: 0, cnt: new Map(), show: new Map() }));
      a.n++;
      for (const [f, w] of ws) { a.cnt.set(f, (a.cnt.get(f) || 0) + 1); if (!a.show.has(f)) a.show.set(f, w); }
    }
  }
  for (const [c, a] of acc) {
    const min = Math.max(2, Math.ceil(a.n * 0.10));
    const words = [...a.cnt].filter(([, k]) => k >= min).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 8)
      .map(([f, k]) => [a.show.get(f), k]);
    if (words.length) KIN.cols.set(c, { n: a.n, words });
  }
}
function kinHide() {
  clearTimeout(KIN.t); KIN.cur = KIN.next = null;
  const box = document.getElementById("cols");
  box.querySelector(".kin-pop")?.remove();
  box.querySelectorAll(".kin-src").forEach((e) => e.classList.remove("kin-src"));
}
function kinShow(row) {
  kinHide(); KIN.cur = row;
  const r = KIN.cols.get(row.dataset.col); if (!r || !row.querySelector(".name")) return;   // sin palabras, o renombrándose
  const box = document.getElementById("cols");
  row.classList.add("kin-src");
  const pop = document.createElement("div");
  pop.className = "kin-pop";
  pop.innerHTML = r.words.map(([w, k]) => `<span class="kw">${esc(w)}</span>`).join("");
  box.appendChild(pop);
  // debajo de la colección; si no entra en lo visible, arriba
  let top = row.offsetTop + row.offsetHeight + 2;
  if (top + pop.offsetHeight > box.scrollTop + box.clientHeight) top = Math.max(box.scrollTop, row.offsetTop - pop.offsetHeight - 2);
  pop.style.top = top + "px";
}
(function kinWire() {
  const box = document.getElementById("cols");
  // con mousemove (no mouseover): después de un scroll, el menor movimiento sobre la misma colección la vuelve a mostrar
  box.addEventListener("mousemove", (e) => {
    const row = e.target.closest(".row[data-col]");
    if (!row || row === KIN.cur || row === KIN.next) return;
    KIN.next = row;
    clearTimeout(KIN.t);
    KIN.t = setTimeout(() => { KIN.next = null; kinShow(row); }, 140);   // al pasar de largo, no parpadea
  });
  box.addEventListener("mouseleave", kinHide);
  box.addEventListener("scroll", kinHide, { passive: true });
  box.addEventListener("click", kinHide);          // abrir la paleta o renombrar: que no tape
})();
async function kinLoad() {
  const s = await chrome.storage.local.get(KEY_TEXTS);
  KIN.texts = s[KEY_TEXTS] || null;
  let fresh = null;
  try {
    const r = await fetch(KIN_SERVER + "/db", { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (r.ok) {
      const db = await r.json(); fresh = {};
      for (const c of (db && db.collections) || []) for (const t of c.tweets || []) {
        const tx = [t.title && t.title !== t.text ? t.title : "", t.text || ""].filter(Boolean).join(" ").trim(); if (!tx) continue;
        if (t.statusId && !fresh[t.statusId]) fresh[t.statusId] = tx;
        if (t.url && !fresh[t.url]) fresh[t.url] = tx;
      }
    }
  } catch (e) { }
  if (fresh) {
    // se guarda solo lo de los guardados de la extensión: es lo único que este panel compara
    const { items } = await getAll(), keep = {};
    for (const it of items) for (const k of [it.statusId, it.url]) if (k && fresh[k]) keep[k] = fresh[k];
    KIN.texts = keep;
    await chrome.storage.local.set({ [KEY_TEXTS]: keep });
  }
  if (KIN.texts) kinIndex((await getAll()).items);
  if (terms().length) renderAll();   // con una búsqueda escrita, que ya cuente el texto recién llegado de la app
}
kinLoad();
renderSync();
renderAll();

/* ── traer los posts de una cuenta: el botón (si la pestaña es un perfil) y los trabajos ── */
const HV_KEY = "xception-harvest";
const HV_RES = { x: /^(home|explore|notifications|messages|i|settings|search|compose|bookmarks|lists|communities|premium|jobs|grok|hashtag|tos|privacy|login|signup)$/i,
  ig: /^(p|reel|reels|tv|explore|stories|accounts|direct|about|developer|legal|web|emails|challenge|session|graphql|api|ajax|static|privacy)$/i };
function hvProfileOf(url) {
  let u; try { u = new URL(url); } catch (e) { return null; }
  const h = u.hostname, seg = u.pathname.split("/").filter(Boolean);
  if (/^(x|twitter)\.com$/.test(h) && seg[0] && /^[A-Za-z0-9_]{1,20}$/.test(seg[0]) && !HV_RES.x.test(seg[0]) && seg[1] !== "status") return { site: "x", handle: seg[0] };
  if (h === "www.instagram.com" && seg.length === 1 && /^[\w.]{1,30}$/.test(seg[0]) && !HV_RES.ig.test(seg[0])) return { site: "ig", handle: seg[0] };
  if (h === "www.tiktok.com" && seg.length === 1 && /^@[\w.\-]{1,40}$/.test(seg[0])) return { site: "tt", handle: seg[0].slice(1) };
  return null;
}
(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const p = tab && hvProfileOf(tab.url || "");
  const b = document.getElementById("harvest");
  if (!p) return;
  b.hidden = false;
  b.querySelector("span").textContent = "Traer los posts de @" + p.handle;
  b.addEventListener("click", async () => {
    const r = await chrome.runtime.sendMessage({ type: "xcp-hv-ask", tabId: tab.id }).catch(() => null);
    if (r && r.error) { flash(r.error); return; }
    window.close();
  });
})();
const HV_ICON = {
  pause: '<path d="M5.5 3.5v9M10.5 3.5v9"/>', play: '<path d="M5 3.2v9.6L12.6 8z"/>', win: '<path d="M2.5 3.5h11v9h-11zM2.5 6h11"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8"/>',
};
const hvIcon = (k, title, op) => `<button class="icon" data-op="${op}" title="${title}" aria-label="${title}"><svg class="i" viewBox="0 0 16 16" aria-hidden="true">${HV_ICON[k]}</svg></button>`;
const HV_NET = { x: "x", ig: "instagram", tt: "tiktok" };
function hvAgo(t) { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? "recién" : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; }
function hvPct(j) {
  if (j.site === "x" && j.until && j.floor) { const a = Date.parse(j.floor), z = j.created || Date.now(), u = Date.parse(j.until); return z > a ? Math.max(0, Math.min(1, (z - u) / (z - a))) : 0; }
  if (j.total) return Math.max(0, Math.min(1, ((j.found || 0) + (j.known || 0)) / j.total));
  return 0;
}
async function renderHv() {
  const s = (await chrome.storage.local.get(HV_KEY))[HV_KEY];
  const rank = (j) => ({ human: 0, running: 1, waiting: 2, queued: 3, paused: 4, error: 5 }[j.state] ?? 6);
  const jobs = ((s && s.jobs) || []).slice().sort((a, b) => rank(a) - rank(b) || (b.updated || 0) - (a.updated || 0)).slice(0, 6);
  const box = document.getElementById("hv"), list = document.getElementById("hv-list");
  box.hidden = !jobs.length;
  const html = jobs.map((j) => {
    const act = ["running", "waiting", "human", "queued"].includes(j.state);
    const st = j.state === "running" ? "trayendo" + (j.site === "x" && j.until ? " · va por " + j.until.slice(0, 7) : "")
      : j.state === "queued" ? "en fila: empieza cuando termine el otro" : j.state === "done" ? "listo · " + hvAgo(j.finished || j.updated) : j.state === "paused" ? (j.why || "en pausa")
      : j.state === "canceled" ? "cancelado" : (j.why || j.state);
    const why = (j.state === "waiting" || j.state === "human" || j.state === "error") && j.why ? j.why : st;
    const ctl = (act && j.state !== "queued" ? hvIcon("win", "Ver la ventana", "focus") : "")
      + (act ? hvIcon("pause", "Pausar", "pause") : j.state === "paused" || j.state === "error" ? hvIcon("play", "Seguir desde donde iba", "resume") : "")
      + (act || j.state === "paused" ? hvIcon("x", "Cancelar (lo traído queda)", "cancel") : hvIcon("x", "Sacar de la lista", "forget"));
    return `<div class="hv-row" data-id="${esc(j.id)}"><div class="hv-top"><span class="hv-h" title="${esc(j.col)}">@${esc(j.handle)} <i>${HV_NET[j.site]}</i></span>
      <span class="hv-n">${j.found || 0} nuevos</span>${ctl}</div>
      ${act ? `<div class="hv-bar"><i style="width:${Math.round(hvPct(j) * 100)}%"></i></div>` : ""}
      <div class="hv-why${j.state === "human" || j.state === "waiting" ? " warn" : ""}">${esc(why)}</div></div>`;
  }).join("");
  if (html === list.dataset.html) return;   // la pestaña avisa que sigue viva cada pocos segundos: si no cambió nada, no se redibuja
  list.dataset.html = html; list.innerHTML = html;
  list.querySelectorAll("button[data-op]").forEach((b) => b.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "xcp-hv-ctl", id: b.closest(".hv-row").dataset.id, op: b.dataset.op }).catch(() => { });
  }));
}
chrome.storage.onChanged.addListener((ch) => { if (ch[HV_KEY]) renderHv(); });
renderHv();

/* ── aviso: un sitio cambió y el X+ no aparece (lo anota selectores.js) ── */
const HEALTH = "xception-health", FIX_URL = "https://github.com/leaanrdn/xception/blob/main/docs/ARREGLAR.md";
async function renderHealth() {
  const box = document.getElementById("health"); if (!box) return;
  const h = (await chrome.storage.local.get(HEALTH))[HEALTH] || {};
  const week = Date.now() - 7 * 864e5;
  const bad = Object.entries(h).filter(([, v]) => v && !v.ok && v.at > week);
  box.hidden = !bad.length; if (!bad.length) { box.innerHTML = ""; return; }
  const names = bad.map(([, v]) => esc(v.name || "")).join(" y ");
  box.innerHTML = `<button title="Ocultar este aviso" aria-label="Ocultar">×</button><b>${names} cambió su página</b> y el botón X+ no aparece.
    Mientras tanto guardá con el botón flotante «X+ Guardar en Xception» (abajo a la derecha de la página), con clic derecho →
    «Guardar esta página en Xception» o con «Guardar página» de este panel. <a href="${FIX_URL}" target="_blank" rel="noopener">Cómo arreglarlo</a>`;
  box.querySelector("button").addEventListener("click", async () => {
    const cur = (await chrome.storage.local.get(HEALTH))[HEALTH] || {};
    for (const [k] of bad) delete cur[k];
    await chrome.storage.local.set({ [HEALTH]: cur });
  });
}
chrome.storage.onChanged.addListener((ch) => { if (ch[HEALTH]) renderHealth(); });
renderHealth();
