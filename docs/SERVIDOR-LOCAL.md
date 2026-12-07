# Servidor local (`xception_server.py`)

Un solo archivo en Python 3, sin paquetes externos. Sirve la app, guarda la base y
recibe lo que manda la extensión. Se abre con `Iniciar-Xception.command` (Mac) o
`Iniciar-Xception.bat` (Windows), o a mano:

```bash
python3 xception_server.py              # abre el navegador solo
python3 xception_server.py --no-browser # sin abrir el navegador
```

- **Dirección:** `http://localhost:8765` (la extensión espera ese puerto).
- **Solo escucha en `127.0.0.1`:** otras computadoras de tu red no lo ven.
- **Si el puerto está ocupado**, asume que Xception ya está abierto y abre el navegador ahí.
- Versión que informa en `/ping`: `xception-proxy v6-py`. La app chequea que diga
  `xception-proxy`; si no, muestra un aviso naranja.

## Rutas

### La base

| Ruta | Método | Qué hace |
|---|---|---|
| `/db` | GET | Devuelve `xception-data.json` (sin BOM). Si no existe, `{"collections": []}` |
| `/db` | POST | Guarda el cuerpo como la base. Verifica que sea JSON, mueve la anterior a `xception-data.bak.json` y escribe de forma atómica (archivo temporal + reemplazo) |

La app agrupa los cambios y escribe como mucho cada 400 ms.

### La extensión

| Ruta | Método | Qué hace |
|---|---|---|
| `/extsync` | POST | Recibe todo lo guardado en la extensión y lo escribe en `extension-data.json`. Exige una lista `items`. Cuerpo: `{ source: "xception-extension", version: 2, exportedAt, from, items, colors, recent, renames, cols, edited, tomb, colTomb }` |
| `/extension-data.json` | GET | Archivo estático: otro navegador con la extensión lee lo último que se mandó, para unirlo con lo suyo |
| `/autoimport` | GET | La app toma `extension-data.json` al abrirse o al volver a su pestaña. `200` con encabezados `X-File-Name` y `X-File-Mtime`; `204` si no hay nada. La app aplica cada archivo una sola vez (por nombre + fecha) |
| `/capture?f=` | POST | Recibe un PNG y lo guarda en `~/Pictures/Xception/<f>` (en Windows, `Imágenes\Xception`). El nombre tiene que terminar en `.png` y tener letras, números, espacios, `.`, `-` o `_` |
| `/capture?f=` | GET | Devuelve esa captura |

### Contenido de afuera

| Ruta | Qué hace |
|---|---|
| `/xdata?id=&token=` | Pide un tweet público a `cdn.syndication.twimg.com/tweet-result` y lo devuelve tal cual. `404`/`429` pasan como vienen; otros errores, `502` |
| `/xmedia?u=` | Reenvía un video de X (solo dominios `twimg.com`), respetando `Range` para poder adelantar. La app lo usa si el video directo falla (X responde 403 a pedidos con `Referer`) |
| `/dl?u=&name=` | Descarga un medio de X como archivo adjunto (hasta 500 MB) |
| `/meta?u=` | Vista previa de un link: `{ title, image, video, videoType, player, author, site }`. Para YouTube y Vimeo usa su oEmbed; para el resto, las etiquetas Open Graph / Twitter Card de la página (lee hasta 3 MB) |

### Sesión de X

| Ruta | Método | Qué hace |
|---|---|---|
| `/session` | GET | `{ active: true/false }` |
| `/session` | POST | `{ auth_token, ct0 }` los guarda en `cookies.txt`; vacíos, lo borra. Responde `{ ok, active }` |
| `/xcheck` | GET | Prueba la sesión contra `x.com/i/api/1.1/account/settings.json`. `{ ok: true, screen_name }` o `{ ok: false, detail }` |
| `/xauth?id=` | GET | El tweet con tu sesión (GraphQL `TweetResultByRestId` de X). `401` sin sesión o si venció. Si X cambia la consulta, se suma el código nuevo en `GQL_TWEET` |

`cookies.txt` es un JSON (`{"auth_token": "…", "ct0": "…"}`) y **nunca se sirve**: pedirlo
por la web da `403`.

### Explayes

| Ruta | Método | Qué hace |
|---|---|---|
| `/explayes` | GET | Todos los explayes de la carpeta `explayes/`, como `{ clave: explaye }` |
| `/explayes?k=` | POST | Guarda uno en `explayes/<k>.json` (`k`: letras, números, `-`, `_`) |
| `/explayar` | GET/POST | **Todavía no está** (`404`/`501`). En la versión de Windows lanzaba Gemini por la CLI de Antigravity (`agy`) sin permisos para correr comandos ni leer archivos |

### Archivos

Cualquier otra ruta sirve un archivo de la carpeta (`/` → `xception.html`). No sale de la
carpeta (las rutas con `..` dan 404) y nunca sirve `cookies.txt` ni `xauth.config.json`.

## Cómo busca la app cada tweet

1. **Con servidor:** `/xdata` (público). Si X dice que está borrado o que la cuenta no
   existe, se corta ahí. Si no, prueba `/xauth`, con tu sesión.
2. **Sin servidor:** directo a `cdn.syndication.twimg.com` y, si el navegador lo bloquea,
   por JSONP. Casi siempre lo bloquea: por eso conviene el servidor.
3. **Copia publicada:** solo `/xdata`, que en Netlify es una redirección (`_redirects`).

Los tweets que X confirma como borrados se anotan en `gone` dentro de la base, para no
volver a pedirlos.

## Los tres modos de la app

| Modo | Cómo se detecta | De dónde lee | Dónde guarda |
|---|---|---|---|
| **Con servidor** | Abierta en `localhost`, `127.0.0.1` o `[::1]` y `/db` responde | `/db` | `/db` + copia en el navegador |
| **Sin servidor** | Abierta como archivo (`file://`) o `/db` no responde | El navegador (`localStorage`) | Solo el navegador |
| **Publicada** | Cualquier otra dirección `http(s)` | `/xception-data.json` | Solo ese navegador, hasta que se publique una copia nueva (`publicado.json` marca la fecha) |

## Archivos que crea en la carpeta

```
xception/
├── xception-data.json        tu base
├── xception-data.bak.json    la versión anterior (se pisa en cada guardado)
├── extension-data.json       lo último que mandó la extensión
├── cookies.txt               sesión de X (¡secreto!)
├── explayes/                 un .json por explaye
└── lectura.json              textos de Lectura (lo ponés vos)

~/Pictures/Xception/          capturas PNG
```

Todos están en `.gitignore`.

## Seguridad

- **Solo escucha en `127.0.0.1`**: otras computadoras de tu red no lo ven.
- **Solo le responde a la app y a la extensión.** Cada pedido se revisa antes de
  atenderlo:

  | Encabezado | Se acepta | Si no |
  |---|---|---|
  | `Host` | `localhost:8765`, `127.0.0.1:8765` o `[::1]:8765` | `403 host no permitido` |
  | `Origin` | ninguno (navegación o pedido de la misma app), `http://localhost:8765` / `http://127.0.0.1:8765`, o una extensión (`chrome-extension://…`) | `403 origen no permitido` |

  Así, una página web abierta al mismo tiempo no puede leer tu base, borrarla ni cambiar
  tu sesión de X, y un dominio que apunte a `127.0.0.1` (*DNS rebinding*) tampoco puede
  hacerse pasar por la app.
- **CORS solo para la extensión**: el servidor devuelve `Access-Control-Allow-Origin` con
  el origen de la extensión que pidió. La app no lo necesita porque la sirve el mismo
  servidor.
- **La app abierta como archivo suelto** (`file://`) no puede usar el servidor: manda
  `Origin: null` y se rechaza. Abrila siempre desde `Iniciar-Xception`.
- **`cookies.txt` nunca se sirve** (403), y los archivos se sirven solo desde la carpeta.
