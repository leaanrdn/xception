# Instalación paso a paso

Esta guía lleva de cero a Xception andando, con la extensión sincronizando. Toma unos 10
minutos. Al final hay una sección para [publicar una copia de solo lectura](#publicar-una-copia-de-solo-lectura-netlify)
y otra de [problemas comunes](#problemas-comunes).

**Índice**

1. [Instalar Python 3](#1-instalar-python-3)
2. [Bajar Xception](#2-bajar-xception)
3. [Abrir el servidor](#3-abrir-el-servidor)
4. [Verificar que anda](#4-verificar-que-anda)
5. [Pasar tu base (si ya tenías una)](#5-pasar-tu-base-si-ya-tenías-una)
6. [Instalar la extensión](#6-instalar-la-extensión)
7. [Cargar la sesión de X (opcional)](#7-cargar-la-sesión-de-x-opcional)
8. [Respaldos](#8-respaldos)
9. [Actualizar Xception](#9-actualizar-xception)

---

## 1. Instalar Python 3

El servidor es un programa en Python que usa solo lo que trae Python: no hay que instalar
paquetes.

**Mac.** Abrí la app **Terminal** y escribí:

```bash
python3 --version
```

Si responde `Python 3.x`, listo. Si te ofrece instalar las *herramientas de línea de
comandos*, aceptá y esperá a que termine. Si no pasa nada, corré:

```bash
xcode-select --install
```

**Windows.** Bajá el instalador de [python.org/downloads](https://www.python.org/downloads/).
En la primera pantalla **tildá "Add python.exe to PATH"** y después *Install Now*. Para
comprobarlo, abrí *Símbolo del sistema* y escribí `py --version`.

## 2. Bajar Xception

Elegí una carpeta fija donde va a vivir (por ejemplo `Documentos/Xception`). Ahí se va a
guardar tu base, así que no uses Descargas si la limpiás seguido.

- **Sin git:** en [github.com/leaanrdn/xception](https://github.com/leaanrdn/xception),
  botón verde **Code → Download ZIP**. Descomprimilo y mové la carpeta al lugar elegido.
- **Con git:**

  ```bash
  git clone https://github.com/leaanrdn/xception.git
  ```

La carpeta tiene que tener, juntos, `xception.html`, `xception_server.py` y los dos
`Iniciar-Xception`.

## 3. Abrir el servidor

**Mac:** doble clic en `Iniciar-Xception.command`.

> La primera vez macOS lo bloquea porque viene de internet. Hacé **clic derecho →
> Abrir → Abrir**. Si dice que no tiene permiso para ejecutarse, abrí Terminal en esa
> carpeta y corré `chmod +x Iniciar-Xception.command` una sola vez.

**Windows:** doble clic en `Iniciar-Xception.bat`.

> Si Windows muestra *"Windows protegió su PC"*, tocá **Más información → Ejecutar de
> todas formas**.

Se abre una ventana de terminal con el mensaje:

```
  Xception corriendo en http://localhost:8765/xception.html
  Dejá esta ventana abierta. Para cerrar Xception, cerrala.
```

y el navegador abre la app sola. **Esa ventana es el servidor: no la cierres mientras
uses Xception.** Para apagarlo, cerrá la ventana.

**Linux** (o si preferís la terminal): `python3 xception_server.py` desde la carpeta.
Con `--no-browser` no abre el navegador.

## 4. Verificar que anda

En `http://localhost:8765/xception.html`:

- **No tiene que aparecer ningún aviso naranja arriba.** Si dice *"no está corriendo sobre
  el servidor nuevo"* o *"la base se está guardando solo en este navegador"*, mirá
  [Problemas comunes](#problemas-comunes).
- Pegá un link de YouTube en el campo de guardar, creá una colección y guardalo.
- En la carpeta tiene que aparecer **`xception-data.json`**: esa es tu base.

¿Querés probar con contenido de ejemplo? Con el servidor cerrado, copiá
`ejemplos/xception-data.ejemplo.json` a la carpeta principal con el nombre
`xception-data.json` y volvé a abrirlo.

## 5. Pasar tu base (si ya tenías una)

Si ya usabas Xception en otra compu:

1. **Cerrá la ventana del servidor.**
2. Copiá a la carpeta, reemplazando si te pregunta:
   - `xception-data.json` (tu base: lo único imprescindible)
   - `extension-data.json` (lo último que mandó la extensión)
   - la carpeta `explayes/` (si tenías explayes)
   - `lectura.json` (si usabas Lectura)
3. Volvé a abrir `Iniciar-Xception`.

Las capturas van en `Imágenes/Xception` de tu usuario (en Mac, `~/Pictures/Xception`).
Si tenías, copialas ahí.

> Si guardaste cosas en el navegador antes de tener el servidor, la app las pasa sola al
> archivo la primera vez (aviso *"Base migrada al archivo"*), siempre que el archivo esté vacío.

## 6. Instalar la extensión

La extensión está en la carpeta [`extension/`](../extension/).

1. En el navegador abrí la página de extensiones:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
2. Activá **Modo de desarrollador** (interruptor arriba a la derecha).
3. Tocá **Cargar descomprimida** (*Load unpacked*) y elegí la carpeta **`extension`**.
4. Fijá el ícono: pieza de rompecabezas de la barra → 📌 al lado de Xception.
5. **Probala:** con el servidor abierto, entrá a x.com, tocá el **X+** de un tweet, elegí
   una colección. Volvé a la pestaña de Xception: arriba aparece un aviso con lo nuevo.

El ícono de la extensión muestra si la última sincronización salió bien. Si el servidor
está cerrado, la extensión guarda igual y lo manda cuando lo abras (reintenta cada minuto).

**Varios navegadores:** podés instalarla en Chrome y en Brave a la vez. Cada uno lee lo que
mandó el otro y lo une con lo suyo.

**Atajos:** **Alt+Shift+S** captura un recuadro de la pantalla. Se cambia en
`chrome://extensions/shortcuts`.

Más detalle: [extension/README.md](../extension/README.md).

## 7. Cargar la sesión de X (opcional)

Sirve para ver los tweets que X no muestra sin cuenta: contenido sensible o +18, cuentas
que piden iniciar sesión. Si solo guardás tweets públicos, podés saltear este paso.
Al guardarla, los tweets que antes no cargaban se vuelven a pedir.

> ⚠ Estas dos cookies equivalen a la contraseña de la cuenta. **Usá una cuenta secundaria.**

1. Entrá a `x.com` con esa cuenta.
2. Abrí las herramientas del navegador (**F12** o **Cmd+Opción+I**) → pestaña
   **Application** → **Cookies** → `https://x.com`.
3. Copiá el valor de `auth_token` y el de `ct0`.
4. En Xception, botón **Sesión de X** → pegá los dos → **Guardar**.
5. Tocá **Probar**: tiene que decir *"Sesión válida — conectado como @…"*.

Quedan en `cookies.txt`, en la carpeta. Para borrarlas: **Sesión de X → Cerrar sesión**.

## 8. Respaldos

- **Automático:** cada vez que la app guarda, el servidor deja la versión anterior en
  `xception-data.bak.json`. Sirve para deshacer el último cambio, no más.
- **Manual (recomendado cada tanto):** cerrá el servidor y copiá `xception-data.json` a una
  carpeta con la fecha, por ejemplo `_respaldo-2026-12-05/`. Para volver atrás, copiala de
  vuelta con el servidor cerrado.
- **Desde la extensión:** su ventanita tiene **Descargar JSON**, con todo lo que guardó.

## 9. Actualizar Xception

1. Cerrá el servidor.
2. Reemplazá `xception.html`, `xception_server.py`, los `Iniciar-Xception` y la carpeta
   `extension` por los nuevos. **No toques** `xception-data.json` ni los otros archivos de datos.
3. En `chrome://extensions`, tocá ↻ en la tarjeta de Xception.
4. Abrí `Iniciar-Xception` de nuevo.

---

## Publicar una copia de solo lectura (Netlify)

Para ver tu archivo desde el celular u otra compu. **Cualquiera con el link lo ve entero.**

1. Armá una carpeta **fuera del repo** con:
   - `xception.html` **renombrado a `index.html`**
   - `_redirects`, `_headers` y `robots.txt` de este repo
   - tu `xception-data.json`
   - `publicado.json` con la fecha, para que los navegadores sepan que hay una copia nueva:

     ```json
     {"at":"2026-12-05T12:00:00Z"}
     ```
2. Entrá a [app.netlify.com/drop](https://app.netlify.com/drop) y arrastrá la carpeta.
3. Netlify te da un link `https://<nombre>.netlify.app`. Arriba dice *"Copia publicada"*.

En la copia publicada no hay servidor propio: los tweets salen de la API pública de X
(gracias a `_redirects`) y lo que cambies queda solo en ese navegador. Para actualizarla,
repetí con una carpeta nueva y otra fecha en `publicado.json`.

---

## Problemas comunes

| Qué ves | Por qué | Qué hacer |
|---|---|---|
| Doble clic en `Iniciar-Xception` y no pasa nada / se cierra | Falta Python 3 | Paso 1. La ventana dice qué instalar |
| *"El puerto 8765 ya está en uso"* | Ya hay un Xception abierto | Usá esa ventana, o cerrala y volvé a abrir |
| Aviso naranja *"servidor nuevo"* o *"solo en este navegador"* | La página no la sirve el servidor | Abrí la app desde `Iniciar-Xception`, no con doble clic en `xception.html` |
| El X+ no aparece en un sitio, o sale el botón «X+ Guardar en Xception» abajo a la derecha | El sitio cambió su página | Guardá con ese botón o con clic derecho mientras tanto. Para arreglarlo: [ARREGLAR.md](ARREGLAR.md) |
| Lo de la extensión no aparece | Servidor cerrado o sincronización fallida | Abrí el ícono de la extensión: dice el estado y el error |
| Un tweet no carga | Está borrado, la cuenta es privada o X frenó el pedido | La ficha dice el motivo. Los restringidos se ven cargando la sesión de X (paso 7) |
| Algo que borraste volvió | Lo guardaste de nuevo con la extensión después de borrarlo | Es a propósito: borralo otra vez en la app |
| *"falta lectura.json"* | Lectura necesita ese archivo | Copialo a la carpeta (paso 5) |
| *"explayar todavía no está"* | El servidor de esta versión no escribe explayes | Se pueden leer los que ya tenías |
| Mac: *"no se puede abrir porque es de un desarrollador no identificado"* | macOS bloquea archivos bajados | Clic derecho → Abrir → Abrir |
