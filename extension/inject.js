/* Xception — interceptor (corre en el MUNDO PRINCIPAL de x.com).
   Envuelve fetch/XHR y captura las respuestas de la API de X que traen tweets.
   De cada tweet arma un "snapshot" (texto, autor, imágenes y variantes .mp4) y lo
   manda al content script por postMessage. NO hace pedidos propios: solo lee lo que
   X ya trajo para vos (logueado y con edad verificada), así el contenido sensible entra. */
(function () {
  if (window.__xcpHooked) return;
  window.__xcpHooked = true;

  function mini(res) {
    let r = res;
    if (r && r.__typename === "TweetWithVisibilityResults" && r.tweet) r = r.tweet;
    const leg = r && r.legacy;
    if (!leg) return null;
    const ur = (r.core && r.core.user_results && r.core.user_results.result) || {};
    const uc = ur.core || {}, ul = ur.legacy || {};
    const note = r.note_tweet && r.note_tweet.note_tweet_results && r.note_tweet.note_tweet_results.result;
    const media = (leg.extended_entities && leg.extended_entities.media) || (leg.entities && leg.entities.media) || [];
    const photos = []; let video = null;
    for (const m of media) {
      if (m.type === "photo") photos.push({ url: m.media_url_https });
      else if (m.video_info) video = {
        poster: m.media_url_https,
        variants: (m.video_info.variants || []).map(v => ({ type: v.content_type, bitrate: v.bitrate || 0, src: v.url }))
      };
    }
    let text = (note && note.text) || leg.full_text || "";
    if (photos.length || video) text = text.replace(/\s*https:\/\/t\.co\/\w+\s*$/, "");
    const sn = uc.screen_name || ul.screen_name || "";
    return {
      text, created_at: leg.created_at,
      user: { name: uc.name || ul.name || "", screen_name: sn, profile_image_url_https: (ur.avatar && ur.avatar.image_url) || ul.profile_image_url_https || "" },
      photos, video, url: sn ? ("https://x.com/" + sn + "/status/" + (r.rest_id || leg.id_str || "")) : ""
    };
  }
  function collect(res, out) {
    let r = res;
    if (r && r.__typename === "TweetWithVisibilityResults" && r.tweet) r = r.tweet;
    const leg = r && r.legacy;
    const rid = r && (r.rest_id || (leg && leg.id_str));
    if (!leg || !rid) return;
    const base = mini(r);
    if (!base) return;
    base.__typename = "Tweet";
    if (r.quoted_status_result && r.quoted_status_result.result) { const q = mini(r.quoted_status_result.result); if (q) base.quoted = q; }
    out[String(rid)] = base;
  }

  function extract(json) {
    const out = {};
    (function walk(o, d) {
      if (!o || typeof o !== "object" || d > 40) return;
      if (o.result && typeof o.result === "object" && (o.result.__typename || o.result.rest_id || (o.result.tweet))) {
        try { collect(o.result, out); } catch (e) {}
      }
      for (const k in o) { try { walk(o[k], d + 1); } catch (e) {} }
    })(json, 0);
    return out;
  }

  function send(tweets) {
    const n = tweets && Object.keys(tweets).length;
    if (n) window.postMessage({ __xcp: 1, tweets }, "*");
  }

  function interesting(u) {
    return typeof u === "string" && (u.indexOf("/graphql/") >= 0 || u.indexOf("/2/timeline") >= 0);
  }

  const of = window.fetch;
  window.fetch = function () {
    const args = arguments;
    return of.apply(this, args).then(res => {
      try {
        const u = (res && res.url) || (typeof args[0] === "string" ? args[0] : (args[0] && args[0].url)) || "";
        if (interesting(u)) res.clone().json().then(j => { try { send(extract(j)); } catch (e) {} }).catch(() => {});
      } catch (e) {}
      return res;
    });
  };

  const oOpen = XMLHttpRequest.prototype.open, oSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__xcpU = u; return oOpen.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener("load", function () {
      try {
        if (interesting(this.__xcpU) && (this.responseType === "" || this.responseType === "text")) {
          send(extract(JSON.parse(this.responseText)));
        }
      } catch (e) {}
    });
    return oSend.apply(this, arguments);
  };
})();
