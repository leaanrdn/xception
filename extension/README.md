# Extensión de Xception (v1.49)

Extensión para Chrome, Brave y Edge (Manifest V3). Agrega un botón **X+** en X, Instagram,
TikTok y YouTube para guardar en tus colecciones sin salir de la página, y se sincroniza
sola con la app.

## Qué hace

| Dónde | Qué agrega |
|---|---|
| **X** | Un **X+** en la barra de cada tweet. Guarda el tweet con su texto, autor, imágenes y videos, también los de cuentas +18 o protegidas que tu sesión ya ve |
| **Instagram** | Un **X+** junto a Guardar de cada post (guarda el link). Sin sesión, esconde los carteles de "Registrate" que bloquean el scroll |
| **TikTok** | Un **X+** junto a Compartir de cada video y en cada perfil (guarda la cuenta en Cuentas) |
| **YouTube** | Un **X+** en videos y Shorts, y junto a Suscribirse en cada canal |
| **Cualquier página** | Clic derecho → *Guardar link / video / esta página en Xception* |
| **Capturas** | **Alt+Shift+S**: arrastrás un recuadro (o un clic toma la pantalla visible) y elegís colección |
| **Traer posts de una cuenta** | Botón **⇣** en un perfil: abre una ventana aparte y baja la página a ritmo humano (3 a 7 s) juntando todos los posts en la colección `@cuenta`. Si aparece un login o un captcha, se detiene y avisa: no los resuelve solo |
| **Panel** (el ícono de la barra) | El panel de Xception: ver abajo |

### Si un sitio cambia

Los sitios cambian sus páginas sin aviso y a veces el X+ deja de encontrar su lugar. La
extensión se da cuenta sola: si abrís un post o un video y a los 10 segundos no hay X+,
aparece abajo a la derecha un botón **«X+ Guardar en Xception»** que guarda igual, y el
panel avisa qué sitio cambió. Clic derecho → *Guardar esta página en Xception* también
sigue andando.

Todos los lugares donde se engancha el X+ están en un solo archivo,
[`selectores.js`](selectores.js). Cómo arreglarlo paso a paso:
[docs/ARREGLAR.md](../docs/ARREGLAR.md).

## El panel

Tocando el ícono de Xception en la barra del navegador se abre el panel, para manejar todo
sin abrir la app:

- **Tamaño:** el botón ⤢ cambia entre chico, mediano y grande. Chrome no deja que el
  recuadro pase de 800 × 600, así que el botón ▭ abre el mismo panel **en una pestaña
  entera**. El tamaño elegido se recuerda.
- **Buscar:** en el texto del post, el usuario, las etiquetas y la colección, sin
  distinguir tildes ni mayúsculas. `@usuario` busca solo usuarios y `#etiqueta` solo
  etiquetas. Varias palabras: tienen que estar todas. El texto de los tweets lo trae de la
  app cuando el servidor está abierto, y queda copiado para buscar sin él.
- **Colecciones:** cambiar el color (la chispa), **renombrar** (lápiz) y **eliminar**
  (tacho). Tocar el nombre muestra sus posts.
- **Eliminadas:** las colecciones eliminadas quedan acá y se **restauran** con los posts
  que tenían, si siguen guardados, y con su color.
- **Cambiar un post de colección:** el ícono de carpeta de cada post muestra todas tus
  colecciones; prendida = el post está ahí. Tocás para sumarlo o sacarlo, y si escribís un
  nombre que no existe, la creás ahí mismo (Enter).
- **Por post:** etiquetas, abrir el original y borrar (con *Deshacer* por 5 segundos).
- **Copia y restauración:** descargar, copiar, cargar o pegar un respaldo JSON.

## Cómo se sincroniza con la app

```
 Extensión ── POST /extsync ──► servidor (localhost:8765) ──► extension-data.json
     ▲                                                              │
     └──── GET /extension-data.json ◄── otro navegador ─────────────┘
     └──── GET /db (notas que escribiste en la app)
 Capturas ── POST /capture ──► Imágenes\Xception\*.png
```

- Cada cambio se manda al servidor (agrupado: varios guardados seguidos = un envío). Si
  el servidor está cerrado, queda pendiente y se reintenta **cada minuto**.
- **Varios navegadores** (por ejemplo Chrome y Brave) con la extensión: el archivo del
  servidor es el punto de encuentro. Cada uno une lo del otro antes de mandar, usando la
  fecha de cada cambio y la de cada borrado.
- Las **notas** que escribís en la app vuelven a la extensión.
- Las **capturas** esperan guardadas en la extensión hasta que el servidor esté abierto.

## Instalar

1. Abrí `chrome://extensions` (en Brave `brave://extensions`, en Edge `edge://extensions`).
2. Activá **Modo de desarrollador** (arriba a la derecha).
3. **Cargar descomprimida** → elegí esta carpeta, `extension/`.
4. Fijá el ícono de Xception en la barra (ícono de pieza de rompecabezas → 📌).
5. Abrí `Iniciar-Xception` (`.command` en Mac, `.bat` en Windows) para que la extensión
   tenga a quién mandarle lo guardado.
   El popup muestra si la última sincronización salió bien.

Para actualizarla: reemplazá los archivos de esta carpeta y tocá ↻ en la tarjeta de la
extensión.

## Archivos

| Archivo | Qué hace |
|---|---|
| `manifest.json` | Permisos, sitios donde corre cada script y atajo de captura |
| `background.js` | Trabajo en segundo plano: sincronización, capturas, menú de clic derecho, migraciones |
| `selectores.js` | **Dónde va el X+ en cada sitio** (lo único que suele romperse cuando un sitio cambia) y el vigía que muestra el botón de repuesto y avisa al panel |
| `picker.js` | El recuadro de elegir colección (compartido por todos los sitios, en *shadow DOM*) |
| `content.js` + `content.css` | Botón X+ en X |
| `inject.js` | Lee las respuestas que X ya trajo para armar el tweet completo (no hace pedidos propios) |
| `ig.js` / `igembed.js` | Instagram, y completar el @ de posts viejos desde el reproductor dentro de la app |
| `tt.js` / `ttkeys.js` | TikTok, y evitar que sus atajos de teclado se coman lo que escribís en el recuadro |
| `yt.js` | YouTube |
| `harvest.js` / `harvest-bg.js` / `hv-hook.js` | Traer posts de una cuenta: el que scrollea, el que maneja la fila de trabajos y el que lee las respuestas |
| `capture-select.js` | Elegir el recuadro de la captura |
| `popup.html` / `popup.js` | La ventanita del ícono |

## Permisos y privacidad

- `<all_urls>`: hace falta para guardar links y capturas de cualquier página.
- **No hace pedidos propios a X, Instagram ni TikTok**: lee lo que la página ya cargó para
  vos. La función de traer posts scrollea como una persona.
- **Lo guardado no sale de tu computadora**: solo se manda a `http://localhost:8765`. Para
  armar la vista previa de un link guardado, la extensión abre esa página como la
  abrirías vos (con tu sesión): de a poco, 4 por minuto y una vez por semana como mucho.
- Lo guardado vive en el almacenamiento de la extensión (`chrome.storage.local`) y en el
  servidor local.
