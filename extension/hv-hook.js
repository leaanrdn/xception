/* Xception — «traer posts de una cuenta»: el oído (corre en el MUNDO PRINCIPAL de x.com, instagram.com y tiktok.com).
   No hace ningún pedido propio: lee las respuestas que la página ya pidió para mostrarte la búsqueda o el perfil,
   saca de ahí lo justo de cada post (id, fecha, texto, @, links de sus imágenes) y se lo pasa al content script
   (harvest.js). Así los datos salen exactos aunque cambie el HTML, y la red ve exactamente lo mismo que si
   scrollearas vos. Escucha tres respuestas y nada más:
   · X: la búsqueda (SearchByRawQuery / SearchTimeline)
   · Instagram: la grilla de un perfil (xdt_api__v1__feed__user_timeline_graphql_connection)
   · TikTok: la lista de videos de un perfil (/api/post/item_list/)
   Solo existe en la pestaña de la ventana de Xception (la marca harvest.js en sessionStorage antes de cargarla):
   en tus pestañas de siempre no se instala, y fetch y XMLHttpRequest quedan exactamente como los trae el navegador. */
(function () {
  if (window.__xcpHv) return;
  const on = () => { try { return sessionStorage.getItem("xcp-hv") === "1"; } catch (e) { return false; } };
  if (!on()) return;
  window.__xcpHv = true;
  const HOST = location.hostname;
  const post = (m) => { try { window.postMessage({ __xcpHv: 1, ...m }, location.origin); } catch (e) { } };

  /* ── X: el formato nuevo (details, media_entities2) y el de antes (legacy) ── */
  const SKIP = { quoted_tweet_results: 1, quoted_status_result: 1, quotedRefResult: 1, retweeted_status_results: 1, retweeted_status_result: 1 };
  function xTweet(r) {
    const leg = r.legacy || {}, det = r.details || {};
    const ur = (r.core && r.core.user_results && r.core.user_results.result) || {};
    const uc = ur.core || {}, ul = ur.legacy || {};
    const handle = uc.screen_name || ul.screen_name || "";
    if (!handle) return null;
    const note = r.note_tweet && r.note_tweet.note_tweet_results && r.note_tweet.note_tweet_results.result;
    let text = (note && note.text) || det.full_text || leg.full_text || "";
    // repost puro: no es de la cuenta (la búsqueda ya los excluye; esto es por las dudas)
    if (leg.retweeted_status_results || leg.retweeted_status_result || r.retweeted_status_results || /^RT @\w+:/.test(text)) return { rt: true };
    const when = Number(det.created_at_ms) || (leg.created_at ? Date.parse(leg.created_at) : 0);
    const media = Array.isArray(r.media_entities2) ? r.media_entities2 : ((leg.extended_entities && leg.extended_entities.media) || (leg.entities && leg.entities.media) || []);
    const photos = []; let video = null;
    for (const m of media) {
      const u = m && (m.media_url_https || (m.media_info && m.media_info.original_img_url));
      if (!u) continue;
      if (m.type === "photo" || m.__typename === "ApiImage") photos.push({ url: u });
      else if (!video) video = { poster: u };   // del video, solo la portada: nunca el archivo
    }
    if (photos.length || video) text = text.replace(/\s*https:\/\/t\.co\/\w+\s*$/, "");
    const avatar = (ur.avatar && ur.avatar.image_url) || ul.profile_image_url_https || "";
    return { id: String(r.rest_id), handle, name: uc.name || ul.name || "", avatar, text, when, photos, video,
      quote: !!(r.quoted_tweet_results || r.quotedRefResult || leg.quoted_status_result || leg.is_quote_status) };
  }
  function xExtract(json) {
    const out = [], seen = new Set(); let rts = 0;
    (function walk(o, d) {
      if (!o || typeof o !== "object" || d > 45) return;
      if (o.__typename === "TweetWithVisibilityResults" && o.tweet) o = o.tweet;
      // un post: tiene id y su autor adentro (un usuario tiene id pero no autor)
      if (o.rest_id && o.core && o.core.user_results) {
        const t = xTweet(o);
        if (t && t.rt) rts++; else if (t && !seen.has(t.id)) { seen.add(t.id); out.push(t); }
        return;   // lo de adentro (el citado, el reposteado) no es un post de la cuenta
      }
      for (const k in o) if (!SKIP[k]) { try { walk(o[k], d + 1); } catch (e) { } }
    })(json, 0);
    return { items: out, rts };
  }

  /* ── Instagram: la grilla de un perfil ── */
  function igExtract(json) {
    const c = json && json.data && json.data.xdt_api__v1__feed__user_timeline_graphql_connection;
    if (!c || !Array.isArray(c.edges)) return null;
    const items = [];
    for (const e of c.edges) {
      const n = e && e.node; if (!n || !n.code) continue;
      const w = n.original_width || 0, h = n.original_height || 0;
      items.push({ code: n.code, user: (n.user && n.user.username) || (n.owner && n.owner.username) || "", when: n.taken_at ? n.taken_at * 1000 : 0,
        cap: (n.caption && n.caption.text) || "", reel: n.product_type === "clips", ar: w && h ? Math.round((w / h) * 1000) / 1000 : 0,
        pinned: !!(n.timeline_pinned_user_ids && n.timeline_pinned_user_ids.length) });
    }
    return { items, end: !(c.page_info && c.page_info.has_next_page) };
  }

  /* ── TikTok: la lista de un perfil ── */
  function ttExtract(json) {
    if (!json || (!Array.isArray(json.itemList) && json.hasMore === undefined)) return null;
    const items = (json.itemList || []).map((it) => ({ id: String(it.id || ""), user: (it.author && it.author.uniqueId) || "", when: it.createTime ? it.createTime * 1000 : 0,
      desc: it.desc || "", photo: !!it.imagePost, pinned: !!it.isPinnedItem })).filter((x) => x.id);
    return { items, end: json.hasMore === false || json.hasMore === 0 };
  }

  function kindOf(u) {
    if (/(^|\.)(x|twitter)\.com$/.test(HOST) && /\/graphql\/[^/]+\/(SearchByRawQuery|SearchTimeline)\b/.test(u)) return "x";
    if (/(^|\.)instagram\.com$/.test(HOST) && /\/(api\/graphql|graphql\/query)/.test(u)) return "ig";
    if (/(^|\.)tiktok\.com$/.test(HOST) && /\/api\/post\/item_list\//.test(u)) return "tt";
    return "";
  }
  // algunas respuestas traen varios JSON seguidos (uno por línea) o un prefijo anti-robo: se leen todos
  function parseLoose(t) {
    t = String(t || "").replace(/^for \(;;\);/, "").trim();
    try { return [JSON.parse(t)]; } catch (e) { }
    const out = [];
    for (const l of t.split(/\r?\n/)) { const x = l.trim(); if (x) try { out.push(JSON.parse(x)); } catch (e) { } }
    return out;
  }
  function look(kind, status, hdr, getAll) {
    // el cupo que X informa en la respuesta (si lo deja leer): cuántas búsquedas quedan y cuándo se renueva
    let rl = null;
    const rem = hdr("x-rate-limit-remaining"), rs = hdr("x-rate-limit-reset");
    if (rem !== null && rem !== "" && !isNaN(rem)) rl = { rem: Number(rem), reset: Number(rs) || 0 };
    if (status && status >= 400) { post({ kind, error: status, rl }); return; }
    getAll().then((all) => {
      if (!all.length) return;
      if (kind === "x") {
        const items = [], seen = new Set(); let rts = 0, errs = null;
        for (const j of all) { const r = xExtract(j); rts += r.rts; for (const t of r.items) if (!seen.has(t.id)) { seen.add(t.id); items.push(t); } if (j && Array.isArray(j.errors) && j.errors.length) errs = j.errors; }
        if (errs && !items.length) { post({ kind, error: 429, rl, msg: String(errs[0].message || "").slice(0, 120) }); return; }
        // una página de la búsqueda sin posts (solo los cursores) es el final del tramo
        post({ kind, items, end: !items.length && !rts, rts, rl });
      } else if (kind === "ig") {
        for (const j of all) {
          if (j && (j.status === "fail" || /wait a few minutes/i.test(j.message || ""))) { post({ kind, error: 429 }); return; }
          const r = igExtract(j); if (r) post({ kind, ...r });
        }
      } else {
        for (const j of all) { const r = ttExtract(j); if (r) { post({ kind, ...r }); break; } }
      }
    }).catch(() => { });
  }

  const of = window.fetch;
  window.fetch = function () {
    const args = arguments;
    const p = of.apply(this, args);
    p.then((res) => {
      try {
        const u = (res && res.url) || (typeof args[0] === "string" ? args[0] : (args[0] && args[0].url)) || "";
        const kind = kindOf(String(u)); if (!kind) return;
        look(kind, res.status, (h) => res.headers.get(h), () => res.clone().text().then(parseLoose));
      } catch (e) { }
    }, () => { });
    return p;
  };
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__xcpU = u; return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    try {
      if (kindOf(String(this.__xcpU || ""))) this.addEventListener("load", () => {
        try {
          const kind = kindOf(String(this.responseURL || this.__xcpU || "")); if (!kind) return;
          if (this.responseType && this.responseType !== "text" && this.responseType !== "json") return;
          look(kind, this.status, (h) => { try { return this.getResponseHeader(h); } catch (e) { return null; } },
            () => Promise.resolve(this.responseType === "json" ? (this.response ? [this.response] : []) : parseLoose(this.responseText)));
        } catch (e) { }
      });
    } catch (e) { }
    return XS.apply(this, arguments);
  };
})();
