# Formato de la base (`xception-data.json`)

Toda la información de Xception vive en **un solo archivo JSON**. La app lo lee al abrir y
lo reescribe entero cada vez que cambiás algo. Hay un ejemplo completo y válido en
[`ejemplos/xception-data.ejemplo.json`](../ejemplos/xception-data.ejemplo.json).

> El archivo puede empezar con un BOM de UTF-8 (lo agrega Windows). Si lo leés con otro
> programa, usá `utf-8-sig` (Python) o quitá el BOM antes de parsear.

## Raíz

```jsonc
{
  "collections": [ /* Colección */ ],
  "gone":       { "tweets": {}, "cols": {} }, // lo que borraste: no vuelve con la sincronización
  "alias":      {},   // renombres: nombre viejo (de la extensión) → colección renombrada
  "autoImport": {},   // último respaldo aplicado: { name, mtime, at }
  "lecHl":      [],   // subrayados hechos en el modo Lectura
  "accLinks":   {},   // cuentas unidas (misma persona en X e Instagram)
  "notes":      {}    // notas por guardado: { statusId: [notas] }. La extensión las lee para mostrarlas
}
```

## Colección

```jsonc
{
  "id": "zbo8zk45mw0sumt4",    // generado por la app
  "name": "referencias",
  "color": "blue",             // opcional: red, brown, blue, orange, gray, cyan, darkmag, magenta, white
  "cover": { "none": true, "n": 4, "first": "…" }, // portada calculada (opcional)
  "createdAt": 1793717103352,  // milisegundos desde 1970
  "updatedAt": 1793717103352,
  "tweets": [ /* Elemento */ ]
}
```

- El **color** agrupa las colecciones en la pantalla de inicio: cada color es una sección
  con su línea divisoria. Viene de la extensión; las colecciones creadas en la app nacen blancas.
- Las colecciones que se llaman `Cuentas` o `Cuentas/<nombre>` son especiales: guardan
  **cuentas** (perfiles), no posts, y se ven desde el botón de Cuentas.
- Una colección llamada `lectura` activa el **modo Lectura** (necesita `lectura.json`).

## Elemento

Aunque la lista se llama `tweets`, adentro conviven cuatro tipos. El campo `kind` los
distingue; si no está, es un tweet.

### Tweet (sin `kind`)

```jsonc
{
  "id": "…",                    // id interno
  "statusId": "2117304709308719192", // id del tweet en X
  "url": "https://x.com/usuario/status/2117304709308719192",
  "handle": "usuario",
  "uname": "Nombre visible",
  "text": "texto del tweet (copia guardada)",
  "note": "tu nota",
  "extNote": "nota que vino de la extensión",
  "tags": ["etiqueta"],
  "addedAt": 1793682554490
}
```

Las fotos y videos **no se guardan**: se piden a X cada vez que se muestra la ficha.

### Link (`"kind": "link"`)

Un link de YouTube, Vimeo, Instagram, TikTok o cualquier página. Se guarda solo la
dirección (y los links de su imagen y su video).

```jsonc
{
  "kind": "link",
  "statusId": "lnk_yt_jNQXAC9IVRw", // lnk_yt_ / lnk_vm_ / lnk_ig_ / lnk_tt_ + id, o lnk_ + hash para páginas
  "url": "https://www.youtube.com/watch?v=jNQXAC9IVRw",
  "provider": "youtube",            // youtube, vimeo, instagram, tiktok o page
  "vid": "jNQXAC9IVRw",             // id del video en su plataforma
  "site": "youtube.com",
  "vertical": true,                 // opcional: shorts, TikTok, reels
  "title": "…", "image": "…", "video": "…", "player": "…", // vista previa (de /meta)
  "metaTry": 1793717499751          // última vez que se pidió la vista previa
  // + note, extNote, tags, addedAt, como un tweet
}
```

### Captura (`"kind": "capture"`)

Una imagen PNG de una página. El archivo vive en `Imágenes\Xception`; en la base solo va
su nombre (`file`) y se muestra por `/capture?f=<file>`.

### Cuenta (`"kind": "account"`)

Un perfil guardado de X o Instagram.

```jsonc
{
  "kind": "account",
  "platform": "x",       // x o instagram
  "handle": "usuario",
  "name": "Nombre",
  "bio": "…",
  "url": "https://x.com/usuario"
  // + note, extNote, tags, addedAt
}
```

Una cuenta se enlaza sola con los posts guardados del mismo `@` en la misma red.

## `gone`: lo borrado

```jsonc
"gone": {
  "tweets": { "<colección>|<statusId>": 1791583202078 }, // cuándo lo borraste
  "cols":   { "<nombre>": 1791583202078 }
}
```

Cada respaldo de la extensión trae **todo** lo guardado allá. Sin esta lista, cada
sincronización devolvería lo que borraste en la app. Un elemento borrado solo vuelve si
lo guardás de nuevo en la extensión **después** de borrarlo.
