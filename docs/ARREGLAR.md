# Arreglar el botón X+ cuando un sitio cambia

X, Instagram, TikTok y YouTube cambian sus páginas cada tanto, sin aviso. Cuando pasa, lo
que se rompe casi siempre es **una sola cosa**: el botón **X+** ya no encuentra dónde
ponerse. Guardar, las colecciones, el panel y la sincronización siguen andando.

> **Este proyecto no tiene mantenimiento activo.** Está hecho para que lo puedas arreglar
> vos en unos minutos, sin saber programar, siguiendo esta guía. Si lo arreglás, un
> *pull request* o un *fork* ayuda a la próxima persona.

## 1. Cómo te enterás

- **En la página:** a los 10 segundos de abrir un post o un video sin que aparezca el X+,
  aparece abajo a la derecha un botón **«X+ Guardar en Xception»** con el aviso
  *«(sitio) cambió su página»*.
- **En el panel** (el ícono de la extensión): un recuadro naranja dice qué sitio cambió.

## 2. Mientras tanto, guardá igual

Cualquiera de estas tres guarda el link del post o video, sin depender del X+:

- El **botón flotante** «X+ Guardar en Xception».
- **Clic derecho** en la página → **«Guardar esta página en Xception»**.
- En el panel, **«Guardar página»**.

## 3. Arreglarlo (unos 10 minutos)

Todo lo que puede cambiar está en **un solo archivo**:
[`extension/selectores.js`](../extension/selectores.js). Cada sitio tiene su bloque
(`x`, `ig`, `tt`, `yt`) y cada línea dice al lado, en castellano, qué busca.

### Paso a paso

1. **Abrí un post** del sitio roto (uno donde debería estar el X+).
2. **Buscá el botón vecino** del X+. Va al lado de:

   | Sitio | El X+ va al lado de | Línea en `selectores.js` |
   |---|---|---|
   | X | la fila Responder / Repostear / Me gusta | `x.actionBar` |
   | Instagram | el botón **Guardar** (el marcador) | `ig.save`, y la barra que tiene `ig.like` y `ig.bar2` |
   | TikTok | el botón **Compartir** | `tt.share` (página de un video: `tt.browseFavorite`) |
   | YouTube (video) | la fila Me gusta / Compartir | `yt.watchRow` |
   | YouTube (Short) | **Compartir** en la barra del costado | `yt.shortsBar` y `yt.shortsShare` |

3. **Inspeccioná ese botón**: clic derecho sobre él → **Inspeccionar**. Se abre el panel
   de herramientas con una línea resaltada, por ejemplo:

   ```html
   <button aria-label="Compartir" data-e2e="share-icon" class="css-1x2y3z">
   ```

4. **Elegí un dato estable** de esa línea. En orden de preferencia:
   - `data-e2e="…"`, `data-testid="…"` o `role="…"` → se escriben `[data-e2e="share-icon"]`
   - `aria-label="…"` (el texto oculto del botón) → `[aria-label="Compartir"]`
     o, si es un ícono, `svg[aria-label="Compartir"]`
   - un nombre de etiqueta propio del sitio, como `reel-action-bar-view-model`
   - **evitá** las clases con letras y números al azar (`css-1x2y3z`, `x1lliihq`): cambian
     cada semana.

5. **Probalo antes de tocar nada.** En el panel de herramientas, pestaña **Elementos**,
   apretá **Ctrl+F** (**Cmd+F** en Mac) y pegá lo que armaste. Tiene que decir *1 de 1*
   (o uno por post, si hay varios en pantalla).

6. **Agregalo en `selectores.js`**, al lado del que había, separado por una coma. Así
   sigue andando si el sitio vuelve al diseño viejo:

   ```js
   // antes
   share: '[data-e2e="share-icon"],[data-e2e="browse-share-icon"]',
   // después
   share: '[data-e2e="share-icon"],[data-e2e="browse-share-icon"],[data-e2e="share-btn"]',
   ```

   En Instagram las opciones son palabras sueltas (cambian con el idioma): agregá la
   palabra nueva a la lista, entre comillas.

7. **Recargá la extensión**: `chrome://extensions` → en Xception, el ícono de la flechita
   circular. Después **recargá la página** del sitio (F5).

8. Si aparece el X+, listo: el aviso del panel se borra solo la próxima vez que lo veas.

### Si no alcanza

A veces el sitio cambia también **cómo arma la fila** (por ejemplo, el botón queda adentro
de otra caja). Entonces el selector encuentra el botón pero el X+ no sabe dónde ponerse.
La lógica de dónde se inserta está en la función `inject()` de cada archivo:

| Sitio | Archivo |
|---|---|
| X | [`extension/content.js`](../extension/content.js) |
| Instagram | [`extension/ig.js`](../extension/ig.js) |
| TikTok | [`extension/tt.js`](../extension/tt.js) |
| YouTube | [`extension/yt.js`](../extension/yt.js) |

Un asistente de IA (Claude, por ejemplo) lo arregla bien si le pasás tres cosas: el
archivo del sitio, `selectores.js` y la línea que copiaste del inspector (clic derecho
sobre la línea resaltada → **Copiar → Copiar elemento**, del botón y de la fila que lo
contiene).

## 4. Otras cosas que pueden cambiar

| Qué deja de andar | Dónde mirar |
|---|---|
| Los tweets no muestran texto ni fotos en la app | X cambió su servicio público de tweets. Ruta `/xdata` en [`xception_server.py`](../xception_server.py) |
| Los tweets restringidos dicen «X cambió la consulta de tweets» | En x.com, con las herramientas del navegador (pestaña **Red**, filtro `TweetResultByRestId`), abrí un tweet y copiá el código que va antes de `/TweetResultByRestId` en la dirección. Sumalo al principio de `GQL_TWEET` en [`xception_server.py`](../xception_server.py) y reiniciá el servidor |
| La vista previa de links sale vacía | Ruta `/meta` del servidor: lee las etiquetas Open Graph de cada página |
| «Traer sus posts» no avanza | [`extension/harvest.js`](../extension/harvest.js) y [`hv-hook.js`](../extension/hv-hook.js) |
| Chrome dejó de aceptar la extensión | [`extension/manifest.json`](../extension/manifest.json) (Manifest V3) |

Tu base (`xception-data.json`) es un JSON común: aunque todo lo demás dejara de andar,
lo que guardaste sigue ahí y se puede leer con cualquier programa.
