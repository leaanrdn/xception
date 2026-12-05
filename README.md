# Xception

**Un archivo personal para guardar, ordenar y volver a encontrar lo que ves en internet:**
tweets, posts de Instagram y TikTok, videos de YouTube, links y capturas, organizados en
colecciones de colores, con notas y etiquetas.

Funciona en tu computadora (Mac, Windows o Linux), sin cuentas ni nube: tu archivo es un
JSON en tu disco. Son tres piezas:

| Pieza | Qué es |
|---|---|
| **[`xception.html`](xception.html)** | La app (v77): HTML, CSS y JavaScript en un solo archivo, sin dependencias ni compilación |
| **[`xception_server.py`](xception_server.py)** | El servidor local: Python 3, solo biblioteca estándar. Se abre con `Iniciar-Xception` |
| **[`extension/`](extension/)** | La extensión de Chrome, Brave o Edge (v1.49): un botón **X+** para guardar mientras navegás y un panel para manejar todo desde la barra del navegador |

> **Este repo no trae datos personales.** Tu base (`xception-data.json`), lo que manda la
> extensión, la sesión de X (`cookies.txt`), los respaldos y las capturas quedan fuera por
> [`.gitignore`](.gitignore). Ver [Privacidad y seguridad](#privacidad-y-seguridad).

---

## Índice

- [Empezar en 3 pasos](#empezar-en-3-pasos)
- [Qué hace](#qué-hace)
- [Cómo está armado](#cómo-está-armado)
- [Qué anda y qué todavía no](#qué-anda-y-qué-todavía-no)
- [Privacidad y seguridad](#privacidad-y-seguridad)
- [Mantenimiento: si algo se rompe](#mantenimiento-si-algo-se-rompe)
- [Archivos del repo](#archivos-del-repo)
- [Documentación](#documentación)

---

## Empezar en 3 pasos

Necesitás **Python 3** (en Mac viene con las herramientas de Xcode; en Windows se baja de
[python.org](https://www.python.org/downloads/), tildando *Add to PATH*).

1. **Bajá el repo**: botón verde **Code → Download ZIP** y descomprimilo, o
   `git clone https://github.com/leaanrdn/xception.git`.
2. **Abrí el servidor**: doble clic en `Iniciar-Xception.command` (Mac) o
   `Iniciar-Xception.bat` (Windows). Se abre una ventana de terminal: **dejala abierta**.
   El navegador abre solo `http://localhost:8765/xception.html`.
3. **Instalá la extensión** (opcional): `chrome://extensions` → *Modo de desarrollador* →
   *Cargar descomprimida* → carpeta `extension`.

**👉 Paso a paso completo, con lo que vas a ver en cada paso y qué hacer si algo falla:
[docs/INSTALACION.md](docs/INSTALACION.md)**

¿Querés verla con contenido antes de guardar nada? Copiá
`ejemplos/xception-data.ejemplo.json` como `xception-data.json` al lado de
`xception.html` antes del paso 2.

## Qué hace

**Guardar**
- **Tweets de X** con su texto, fotos y videos (los medios se piden a X al mostrarlos, no se descargan).
- **Links** de YouTube, Vimeo, Instagram, TikTok o cualquier página, con vista previa.
- **Capturas** de pantalla con **Alt+Shift+S** desde la extensión.
- **Cuentas** de X, Instagram, TikTok y YouTube, enlazadas con todo lo que guardaste de
  ellas. Si guardás 5 posts o más de alguien, su cuenta se agrega sola.
- **Traer posts de una cuenta**: la extensión recorre un perfil entero, a ritmo humano, y
  junta todo en una colección `@cuenta`.

**Ordenar**
- Colecciones agrupadas por **familias de color**, que se pliegan y despliegan.
- **Notas** y **etiquetas** en cada elemento.
- **Por procesar**: lo guardado que todavía no tiene nota tuya, de hoy, ayer o la semana.
  Anotar o marcar *listo* lo saca de la lista.
- **Cambiar de colección** desde el menú ⋯ de cada ficha, o crear una nueva ahí mismo.
- **Elegir para mezclar**: seleccionás fichas de varias colecciones y las juntás.
- Orden por recientes, antiguos o aleatorio (que no se reordena solo mientras trabajás).

**Ver**
- **Inicio en cinco vistas**: portadas (por defecto), constelación, índice, profundidad u órbitas.
- **Pestañas** como en Figma: una de vistazo que se reemplaza y fijas con Ctrl+clic.
- **Lienzo**: cualquier pestaña se convierte en un moodboard sin bordes para mover,
  agrandar y conectar piezas.
- Grilla estable: nada salta de lugar mientras carga.
- Videos con autoplay silenciado al pasar; los que reproducís vos siguen sonando.
- **Lupa**: cursor quieto 0,8 s sobre una foto y se ve entera.
- Buscador en todo el archivo.

**Leer y pensar**
- **Explayes**: cada guardado explicado, expandido, conectado y aplicado por una IA
  (Gemini), con una pregunta para que pienses tu propia conexión antes de leer la suya.
  *En esta versión del servidor solo se leen los explayes ya hechos* (ver abajo).
- **Lectura**: la colección `lectura` tiene lector con tema noche o papel, foco, lectura en
  voz alta, glosario y subrayados que se guardan como notas (necesita `lectura.json`).

**Sincronizar**
- La extensión manda todo al servidor; al volver a la pestaña de Xception, ya está.
- Varios navegadores con la extensión (Chrome y Brave) se unen sin pisarse.
- **El panel de la extensión** (el ícono de la barra) maneja todo sin abrir la app: buscar
  por texto, @usuario, #etiqueta o colección; renombrar, eliminar y restaurar colecciones;
  cambiar posts de colección. Tiene tres tamaños y se puede abrir en una pestaña entera.
- Lo que borrás en la app **no vuelve** con la próxima sincronización.
- Las notas que escribís en la app vuelven a la extensión.

## Cómo está armado

```
 ┌──────────────────────────┐
 │ Extensión (X+ en X,      │── /extsync  (lo guardado)  ──┐
 │ Instagram, TikTok,       │── /capture  (capturas PNG) ──┤
 │ YouTube y capturas)      │◄─ /db       (tus notas)    ──┤
 └──────────────────────────┘                              ▼
                                     ┌──────────────────────────────────────┐
  Iniciar-Xception ────levanta─────► │ xception_server.py  (127.0.0.1:8765) │
  (.command / .bat)                  │ · base: lee y escribe       /db      │
                                     │ · tweets públicos de X      /xdata   │
                                     │ · vista previa de links     /meta    │
                                     │ · videos de X               /xmedia  │
                                     └──────────────────┬───────────────────┘
                                                        │ sirve
                                                        ▼
                                     ┌──────────────────────────────────────┐
                                     │ xception.html  (la app)              │
                                     └──────────────────┬───────────────────┘
                                                        │ guarda
                                                        ▼
                    xception-data.json  (+ xception-data.bak.json, la versión anterior)
```

El servidor escucha **solo en tu computadora** (`127.0.0.1`): nadie de tu red lo ve. Cada
vez que guarda la base, deja la versión anterior como `xception-data.bak.json`.

La app detecta sola en qué modo está:

| Modo | Cuándo | Guarda en |
|---|---|---|
| **Con servidor** | Abierta en `localhost:8765` | `xception-data.json` (y copia en el navegador) |
| **Sin servidor** | Abierta como archivo suelto | Solo el navegador |
| **Publicada** | En cualquier otra dirección (Netlify, etc.) | Lee el `xception-data.json` publicado; lo que cambies queda solo en ese navegador |

Detalle de cada ruta del servidor: [docs/SERVIDOR-LOCAL.md](docs/SERVIDOR-LOCAL.md).

## Qué anda y qué todavía no

El servidor en Python reemplazó en diciembre de 2026 al de PowerShell que vivía adentro del
`.bat`. Algunas funciones todavía no se pasaron:

| | Estado |
|---|---|
| App, guardar, colecciones, notas, etiquetas, cuentas | ✅ |
| Sincronización con la extensión (uno o varios navegadores) | ✅ |
| Tweets públicos, links, videos, capturas | ✅ |
| Leer explayes ya hechos (carpeta `explayes/`) | ✅ |
| Cargar y probar la sesión de X | ✅ |
| **Ver tweets restringidos con tu sesión** (`/xauth`) | ⏳ responde "todavía no está"; la app usa la vía pública |
| **Escribir explayes nuevos** (`/explayar`) | ⏳ necesita la CLI de Antigravity (`agy`) con Gemini |
| **Lectura** | Necesita tu `lectura.json` (es personal: no viene en el repo) |

## Privacidad y seguridad

- **`cookies.txt` equivale a tu contraseña de X.** Con `auth_token` y `ct0` cualquiera
  puede actuar como vos. Usá una **cuenta secundaria**, no lo compartas ni lo subas. El
  servidor nunca lo sirve por la web (responde 403).
- **Tu base es personal**: dice todo lo que guardaste. No va al repo; si publicás una copia
  en Netlify, cualquiera con el link la ve (`noindex` frena a los buscadores, no a las personas).
- **`.gitignore` protege por defecto**: base, respaldos, lo de la extensión, explayes,
  lectura, sesión y capturas quedan fuera aunque copies tu carpeta entera adentro del repo.
- **El token `BEARER` de `xception_server.py` no es un secreto**: es el token público que
  usa la web de X para todos sus visitantes. Solo se usa para probar tu sesión.
- **El servidor solo le responde a la app y a la extensión.** Si otra página web que
  tengas abierta intenta leer o cambiar tu base pidiéndole a `localhost:8765`, recibe un
  `403`. También rechaza pedidos que lleguen con otro nombre de host (protege contra
  *DNS rebinding*).
- **Revisión de seguridad** (diciembre de 2026): qué se encontró, qué se arregló y qué
  cuidar vos, en [SECURITY.md](SECURITY.md).

## Mantenimiento: si algo se rompe

**Este proyecto no tiene mantenimiento activo.** Está pensado para seguir andando solo y,
cuando algo cambie, para que lo pueda arreglar cualquiera:

- **Lo que más se rompe** es el botón X+ cuando X, Instagram, TikTok o YouTube cambian su
  página. Si pasa, la extensión lo detecta, muestra un botón de repuesto que guarda igual
  y avisa en el panel. Clic derecho → *Guardar esta página en Xception* siempre funciona.
- **Arreglarlo** es cambiar una línea de [`extension/selectores.js`](extension/selectores.js).
  Paso a paso, sin saber programar: [docs/ARREGLAR.md](docs/ARREGLAR.md).
- **Tus datos no dependen de nada de esto**: son un JSON en tu disco.

Los *issues* pueden quedar sin respuesta. Si lo arreglaste o lo mejoraste, mandá un
*pull request* o hacé tu propio *fork*: son bienvenidos. Licencia [MIT](LICENSE).

## Archivos del repo

```
xception/
├── xception.html                 la app (v77)
├── xception_server.py            servidor local (Python 3)
├── Iniciar-Xception.command      abrir en Mac (doble clic)
├── Iniciar-Xception.bat          abrir en Windows (doble clic)
├── extension/                    extensión de navegador (v1.49), con su README
├── ejemplos/
│   └── xception-data.ejemplo.json   base de ejemplo
├── docs/
│   ├── INSTALACION.md            paso a paso de seteo
│   ├── SERVIDOR-LOCAL.md         rutas del servidor y modos de la app
│   ├── FORMATO-DE-DATOS.md       estructura de la base JSON
│   └── ARREGLAR.md               qué hacer si un sitio cambia y el X+ no aparece
├── _redirects  _headers  robots.txt   configuración para publicar en Netlify
├── LICENSE                       MIT
├── SECURITY.md                   revisión de seguridad y qué cuidar
└── .gitignore                    deja afuera todo lo personal
```

## Documentación

- [docs/INSTALACION.md](docs/INSTALACION.md): instalación paso a paso en Mac y Windows,
  extensión, sesión de X, respaldos, copia publicada y problemas comunes.
- [extension/README.md](extension/README.md): qué hace la extensión en cada sitio, cómo
  se sincroniza y qué permisos usa.
- [docs/SERVIDOR-LOCAL.md](docs/SERVIDOR-LOCAL.md): cada ruta del servidor, qué recibe y
  qué devuelve; cómo busca cada tweet; dónde guarda cada cosa.
- [docs/FORMATO-DE-DATOS.md](docs/FORMATO-DE-DATOS.md): la base JSON campo por campo.
- [docs/ARREGLAR.md](docs/ARREGLAR.md): qué hacer cuando un sitio cambia y el X+ deja de aparecer.
- [SECURITY.md](SECURITY.md): revisión de seguridad, arreglos y qué cuidar.
