#!/usr/bin/env python3
"""Xception: servidor local (Mac, Windows o Linux).

Reemplaza al servidor PowerShell que vivía adentro de Iniciar-Xception.bat. Solo usa la
biblioteca estándar de Python 3. Sirve la app en http://localhost:8765/xception.html,
guarda la base en xception-data.json y recibe lo que manda la extensión.

Rutas:
  /ping                  versión del servidor (la app la chequea)
  /db            GET/POST la base de la app (xception-data.json)
  /extsync       POST    lo que manda la extensión (queda en extension-data.json)
  /autoimport    GET     la app toma lo de la extensión al abrirse
  /meta?u=       GET     título, imagen y video de un link
  /xdata?id=&token=      tweet público (cdn.syndication.twimg.com)
  /xmedia?u=     GET     videos de X por el servidor, si el navegador falla
  /dl?u=&name=   GET     descarga media de X
  /capture?f=    GET/POST capturas de pantalla (en Imágenes/Xception)
  /xauth?id=     GET     un tweet con tu sesión de X: lo restringido que la vía pública no ve
  /session, /xcheck      cookies de X (cookies.txt)
  /explayes      GET/POST los explayes guardados (carpeta explayes/)
  /explayar      todavía no está en esta versión
  el resto       archivos de la carpeta (xception.html, lectura.json, ...)

Quién puede hablarle: solo la app (servida por este mismo servidor) y la extensión
(chrome-extension://). Un pedido que llega desde cualquier otra página se rechaza con 403,
y también uno cuyo Host no sea localhost:8765 (así un dominio que apunte a 127.0.0.1 no
puede hacerse pasar por la app).
"""
import json, os, re, sys, threading, time, urllib.parse, urllib.request, webbrowser
from html import unescape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 8765
VERSION = "xception-proxy v6-py"
HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(HERE, "xception-data.json")
EXT = os.path.join(HERE, "extension-data.json")
COOKIES = os.path.join(HERE, "cookies.txt")
EXPL = os.path.join(HERE, "explayes")
CAPS = os.path.join(os.path.expanduser("~"), "Pictures", "Xception")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
BEARER = "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA"
TYPES = {".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8", ".js": "text/javascript",
         ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ico": "image/x-icon",
         ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8"}
lock = threading.Lock()
# consulta de un tweet de X (GraphQL TweetResultByRestId). Si X la cambia, sumá el código nuevo al principio:
# se ve en x.com con las herramientas del navegador (pestaña Red, filtro "TweetResultByRestId")
GQL_TWEET = ["Xl5pC_lBk_gcO2ItU39DQw", "7xflPyRiUxGVbJd4uWmbfg", "V3vfsYzNEyD9tsf4xoFRgw"]
GQL_OK = [GQL_TWEET[0]]
GQL_FEATURES = {"longform_notetweets_consumption_enabled": True, "responsive_web_twitter_article_tweet_consumption_enabled": True,
                "longform_notetweets_rich_text_read_enabled": True, "longform_notetweets_inline_media_enabled": True,
                "tweet_awards_web_tipping_enabled": False, "creator_subscriptions_tweet_preview_api_enabled": True,
                "responsive_web_graphql_exclude_directive_enabled": True, "verified_phone_label_enabled": False,
                "responsive_web_graphql_timeline_navigation_enabled": True, "view_counts_everywhere_api_enabled": True,
                "standardized_nudges_misinfo": True, "freedom_of_speech_not_reach_fetch_enabled": True,
                "responsive_web_edit_tweet_api_enabled": True, "graphql_is_translatable_rweb_tweet_is_translatable_enabled": True,
                "tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled": True,
                "responsive_web_graphql_skip_user_profile_image_extensions_enabled": False, "responsive_web_enhance_cards_enabled": False}
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}", f"[::1]:{PORT}"}
SELF_ORIGINS = {"http://" + h for h in HOSTS}
EXT_SCHEMES = ("chrome-extension://", "moz-extension://", "safari-web-extension://")


def origin_ok(origin):
    """Sin Origin (navegar, pedidos de la misma página por GET) o la app misma o una extensión."""
    return not origin or origin in SELF_ORIGINS or origin.startswith(EXT_SCHEMES)


def write_atomic(path, data: bytes, backup=False):
    with lock:
        if backup and os.path.exists(path):
            bak = path[:-5] + ".bak.json"
            try:
                os.replace(path, bak)
            except OSError:
                pass
        tmp = path + ".tmp"
        with open(tmp, "wb") as f:
            f.write(data)
        os.replace(tmp, path)


def fetch(url, headers=None, timeout=15, limit=3_000_000):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "es,en;q=0.8", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.headers, r.read(limit), r.geturl()


def is_x_media(u):
    try:
        h = urllib.parse.urlparse(u).hostname or ""
    except ValueError:
        return False
    return h == "twimg.com" or h.endswith(".twimg.com")


def meta_of(url):
    """Título, imagen, video y autor de una página (Open Graph / Twitter Card / oEmbed)."""
    host = (urllib.parse.urlparse(url).hostname or "").lower()
    out = {}
    oe = None
    if re.search(r"(^|\.)(youtube\.com|youtu\.be)$", host):
        oe = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(url, safe="")
    elif re.search(r"(^|\.)vimeo\.com$", host):
        oe = "https://vimeo.com/api/oembed.json?url=" + urllib.parse.quote(url, safe="")
    if oe:
        try:
            _, _, body, _ = fetch(oe)
            j = json.loads(body)
            out.update({k: v for k, v in {"title": j.get("title"), "image": j.get("thumbnail_url"),
                                          "author": j.get("author_name"), "site": j.get("provider_name")}.items() if v})
            if out.get("title"):
                return out
        except Exception:
            pass
    try:
        _, hd, body, final = fetch(url)
    except Exception:
        return out
    if "html" not in (hd.get("Content-Type") or "").lower():
        return out
    html = body.decode("utf-8", "replace")
    tags = {}
    for m in re.finditer(r"<meta\b[^>]*>", html, re.I):
        t = m.group(0)
        k = re.search(r'(?:property|name|itemprop)\s*=\s*["\']([^"\']+)["\']', t, re.I)
        v = re.search(r'content\s*=\s*["\']([^"\']*)["\']', t, re.I)
        if k and v:
            tags.setdefault(k.group(1).lower(), unescape(v.group(1)).strip())
    title = tags.get("og:title") or tags.get("twitter:title")
    if not title:
        m = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
        title = unescape(m.group(1)).strip() if m else ""
    def abs_(u):
        """Link absoluto y solo http(s): un javascript: o data: de la página no pasa."""
        v = urllib.parse.urljoin(final, u) if u else ""
        return v if re.match(r"^https?://", v, re.I) else ""
    res = {"title": title,
           "image": abs_(tags.get("og:image") or tags.get("og:image:url") or tags.get("twitter:image")),
           "video": abs_(tags.get("og:video:secure_url") or tags.get("og:video:url") or tags.get("og:video")),
           "videoType": tags.get("og:video:type", ""),
           "player": abs_(tags.get("twitter:player")),
           "author": tags.get("author") or tags.get("article:author") or tags.get("twitter:creator", ""),
           "site": tags.get("og:site_name", "")}
    out.update({k: v[:2000] for k, v in res.items() if v})
    return out


def read_cookies():
    try:
        with open(COOKIES, encoding="utf-8") as f:
            c = json.load(f)
        return c if c.get("auth_token") and c.get("ct0") else None
    except Exception:
        return None


class H(BaseHTTPRequestHandler):
    server_version = "Xception"

    def log_message(self, fmt, *a):
        pass

    def send(self, code=200, body=b"", ctype="application/json; charset=utf-8", extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.cors()
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    def cors(self):
        """CORS solo para la extensión: la app es del mismo origen y no lo necesita."""
        o = self.headers.get("Origin") or ""
        if o.startswith(EXT_SCHEMES):
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Access-Control-Expose-Headers", "X-File-Name, X-File-Mtime")
        self.send_header("Vary", "Origin")

    def allowed(self):
        """Corta lo que no viene de la app ni de la extensión. Devuelve False si ya respondió."""
        if (self.headers.get("Host") or "").lower() not in HOSTS:
            self.send(403, {"error": "host no permitido"})
            return False
        if not origin_ok(self.headers.get("Origin")):
            self.send(403, {"error": "origen no permitido"})
            return False
        return True

    def do_OPTIONS(self):
        if not self.allowed():
            return
        self.send_response(204)
        self.cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def route(self):
        u = urllib.parse.urlparse(self.path)
        return u.path.strip("/"), {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}

    # ── GET ──────────────────────────────────────────────────────────────
    def do_GET(self):
        if not self.allowed():
            return
        p, q = self.route()
        try:
            fn = getattr(self, "get_" + p.replace("-", "_").replace(".", "_"), None) if re.fullmatch(r"[a-z]+", p) else None
            if fn:
                return fn(q)
            return self.static(p or "xception.html")
        except Exception as e:
            return self.send(500, {"error": str(e)[:200]})

    do_HEAD = do_GET

    def get_ping(self, q):
        self.send(200, VERSION, "text/plain; charset=utf-8")

    def get_db(self, q):
        if not os.path.exists(DB):
            return self.send(200, {"collections": []})
        with open(DB, "rb") as f:
            data = f.read()
        if data.startswith(b"\xef\xbb\xbf"):
            data = data[3:]
        self.send(200, data)

    def get_autoimport(self, q):
        if not os.path.exists(EXT) or os.path.getsize(EXT) < 10:
            return self.send(204)
        with open(EXT, "rb") as f:
            data = f.read()
        self.send(200, data, extra={"X-File-Name": "extension-data.json",
                                    "X-File-Mtime": str(int(os.path.getmtime(EXT) * 1000))})

    def get_meta(self, q):
        u = q.get("u", "")
        if not re.match(r"^https?://", u):
            return self.send(400, {})
        self.send(200, meta_of(u))

    def get_xdata(self, q):
        i, t = q.get("id", ""), q.get("token", "")
        if not re.fullmatch(r"\d{1,25}", i) or not re.fullmatch(r"[a-z0-9]{1,40}", t):
            return self.send(400, {})
        try:
            _, _, body, _ = fetch(f"https://cdn.syndication.twimg.com/tweet-result?id={i}&token={t}&lang=es")
            self.send(200, body)
        except urllib.error.HTTPError as e:
            self.send(e.code if e.code in (404, 429) else 502, {})
        except Exception:
            self.send(502, {})

    def get_xauth(self, q):
        """Un tweet con tu sesión de X (cookies.txt): la única vía que ve lo restringido (sensible, +18,
        cuentas que pide iniciar sesión). Responde lo mismo que X (data.tweetResult.result)."""
        c = read_cookies()
        if not c:
            return self.send(401, {"error": "no hay sesión cargada"})
        i = q.get("id", "")
        if not re.fullmatch(r"\d{1,25}", i):
            return self.send(400, {})
        hdr = {"authorization": "Bearer " + BEARER, "x-csrf-token": c["ct0"], "x-twitter-auth-type": "OAuth2Session",
               "x-twitter-active-user": "yes", "content-type": "application/json",
               "Cookie": f"auth_token={c['auth_token']}; ct0={c['ct0']}"}
        var = urllib.parse.quote(json.dumps({"tweetId": i, "withCommunity": False, "includePromotedContent": False, "withVoice": False}))
        feat = urllib.parse.quote(json.dumps(GQL_FEATURES))
        last = "X no respondió"
        # X cambia cada tanto el código de la consulta: se prueban los conocidos, el que anduvo primero
        for qid in sorted(GQL_TWEET, key=lambda k: k != GQL_OK[0]):
            try:
                _, _, body, _ = fetch(f"https://x.com/i/api/graphql/{qid}/TweetResultByRestId?variables={var}&features={feat}", hdr)
                GQL_OK[0] = qid
                return self.send(200, body)
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    last = "X cambió la consulta de tweets (ver docs/ARREGLAR.md)"; continue
                if e.code in (401, 403):
                    return self.send(401, {"error": "tu sesión de X venció: cargala de nuevo"})
                return self.send(429 if e.code == 429 else 502, {"error": f"X respondió {e.code}"})
            except Exception as e:
                return self.send(502, {"error": str(e)[:140]})
        self.send(502, {"error": last})

    def get_xmedia(self, q):
        u = q.get("u", "")
        if not is_x_media(u):
            return self.send(400, {})
        hdr = {"Range": self.headers["Range"]} if self.headers.get("Range") else {}
        try:
            req = urllib.request.Request(u, headers={"User-Agent": UA, **hdr})
            with urllib.request.urlopen(req, timeout=20) as r:
                self.send_response(r.status)
                for k in ("Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"):
                    if r.headers.get(k):
                        self.send_header(k, r.headers[k])
                self.cors()
                self.end_headers()
                while True:
                    chunk = r.read(262144)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            self.send(502, {})

    def get_dl(self, q):
        u = q.get("u", "")
        if not is_x_media(u):
            return self.send(400, {})
        try:
            _, hd, body, _ = fetch(u, timeout=60, limit=500_000_000)
        except Exception:
            return self.send(502, {})
        name = re.sub(r"[^\w.\-]", "_", q.get("name") or os.path.basename(urllib.parse.urlparse(u).path))
        self.send(200, body, hd.get("Content-Type") or "application/octet-stream",
                  {"Content-Disposition": f'attachment; filename="{name}"'})

    def get_capture(self, q):
        f = os.path.basename(q.get("f", ""))
        path = os.path.join(CAPS, f)
        if not f or not os.path.isfile(path):
            return self.send(404, {})
        with open(path, "rb") as fh:
            self.send(200, fh.read(), "image/png")

    def get_session(self, q):
        self.send(200, {"active": bool(read_cookies())})

    def get_xcheck(self, q):
        c = read_cookies()
        if not c:
            return self.send(200, {"ok": False, "detail": "no hay cookies guardadas"})
        hdr = {"authorization": "Bearer " + BEARER, "x-csrf-token": c["ct0"], "x-twitter-auth-type": "OAuth2Session",
               "x-twitter-active-user": "yes", "Cookie": f"auth_token={c['auth_token']}; ct0={c['ct0']}"}
        try:
            _, _, body, _ = fetch("https://x.com/i/api/1.1/account/settings.json", hdr)
            self.send(200, {"ok": True, "screen_name": json.loads(body).get("screen_name", "")})
        except urllib.error.HTTPError as e:
            self.send(200, {"ok": False, "detail": f"X respondió {e.code}"})
        except Exception as e:
            self.send(200, {"ok": False, "detail": str(e)[:140]})

    def get_explayes(self, q):
        out = {}
        if os.path.isdir(EXPL):
            for n in os.listdir(EXPL):
                if n.endswith(".json"):
                    try:
                        with open(os.path.join(EXPL, n), encoding="utf-8") as f:
                            out[n[:-5]] = json.load(f)
                    except Exception:
                        pass
        self.send(200, out)

    def get_explayar(self, q):
        self.send(404, {"error": "explayar todavía no está en esta versión del servidor"})

    def static(self, p):
        path = os.path.realpath(os.path.join(HERE, urllib.parse.unquote(p)))
        if not path.startswith(HERE + os.sep) or not os.path.isfile(path):
            return self.send(404, b"no encontrado", "text/plain; charset=utf-8")
        if os.path.basename(path) in ("cookies.txt", "xauth.config.json"):
            return self.send(403, b"", "text/plain")
        with open(path, "rb") as f:
            self.send(200, f.read(), TYPES.get(os.path.splitext(path)[1].lower(), "application/octet-stream"))

    # ── POST ─────────────────────────────────────────────────────────────
    def do_POST(self):
        if not self.allowed():
            return
        p, q = self.route()
        data = self.body()
        try:
            if p == "db":
                json.loads(data)
                write_atomic(DB, data, backup=True)
                return self.send(200, {"ok": True})
            if p == "extsync":
                j = json.loads(data)
                if not isinstance(j.get("items"), list):
                    return self.send(400, {"error": "sin items"})
                write_atomic(EXT, data)
                return self.send(200, {"ok": True, "n": len(j["items"])})
            if p == "capture":
                f = os.path.basename(q.get("f", ""))
                if not re.fullmatch(r"[\w.\- ]{1,120}\.png", f):
                    return self.send(400, {})
                os.makedirs(CAPS, exist_ok=True)
                with open(os.path.join(CAPS, f), "wb") as fh:
                    fh.write(data)
                return self.send(200, {"ok": True})
            if p == "session":
                j = json.loads(data or b"{}")
                a, c = str(j.get("auth_token", "")).strip(), str(j.get("ct0", "")).strip()
                if a and c:
                    write_atomic(COOKIES, json.dumps({"auth_token": a, "ct0": c}).encode())
                elif os.path.exists(COOKIES):
                    os.remove(COOKIES)
                return self.send(200, {"ok": True, "active": bool(read_cookies())})
            if p == "explayes":
                k = q.get("k", "")
                if not re.fullmatch(r"[\w\-]{1,80}", k):
                    return self.send(400, {})
                json.loads(data)
                os.makedirs(EXPL, exist_ok=True)
                write_atomic(os.path.join(EXPL, k + ".json"), data)
                return self.send(200, {"ok": True})
            if p == "explayar":
                return self.send(501, {"error": "explayar todavía no está en esta versión del servidor"})
            return self.send(404, {})
        except json.JSONDecodeError:
            return self.send(400, {"error": "JSON inválido"})
        except Exception as e:
            return self.send(500, {"error": str(e)[:200]})


def main():
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    except OSError:
        print(f"  El puerto {PORT} ya está en uso: Xception ya está abierto en otra ventana.")
        webbrowser.open(f"http://localhost:{PORT}/xception.html")
        return
    url = f"http://localhost:{PORT}/xception.html"
    print(f"\n  Xception corriendo en {url}\n  Dejá esta ventana abierta. Para cerrar Xception, cerrala.\n")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
