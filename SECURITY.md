# Seguridad

Xception corre entero en tu computadora: la app, el servidor (`127.0.0.1:8765`) y la
extensión. No hay cuentas ni nube. Esta página dice qué se protege, qué se revisó y qué
cuidar vos.

## Revisión de seguridad (diciembre de 2026)

Se revisó el código del servidor, la app y la extensión con la guía
[security-audit](https://github.com/cloudflare/security-audit-skill), en modo de revisión
enfocada (no una auditoría completa con informe formal). Commit revisado: `a35c844`.
Arreglos: commit `c26082d`.

### Lo que se encontró y se arregló

| | Qué pasaba | Arreglo |
|---|---|---|
| **Importante** | Una página web puede declarar un "reproductor" para su video (`twitter:player` u `og:video`). Si en vez de un link ponía código (`javascript:…`), Xception lo guardaba y, al tocar ▶ en esa ficha, el código corría dentro de la app: podía leer tu base o cambiar tu sesión de X. Hacía falta guardar una página armada a propósito y darle a reproducir | Se frena en tres lugares: el servidor (`/meta`), la app al leer el link (`cleanUrl`) y el reproductor antes de cargarlo. Solo pasan links `http`/`https` |
| Menor | El recuadro de elegir colección (que se abre en X, Instagram, TikTok, YouTube o cualquier página) se podía leer desde esa página: veía tus nombres de colección y la nota del guardado | El recuadro usa *shadow DOM* cerrado |
| Menor | El panel de la extensión no escapaba los nombres de colección. Chrome igual bloquea código ahí: era solo visual | Se escapan |

### Lo que se revisó y está bien

- **Servidor**
  - Rechaza pedidos de otras páginas web (`Origin`) y de otros nombres de host
    (*DNS rebinding*). Detalle: [docs/SERVIDOR-LOCAL.md](docs/SERVIDOR-LOCAL.md#seguridad).
  - Las rutas de archivos no pueden salir de la carpeta; `cookies.txt` nunca se sirve.
  - `/xmedia` y `/dl` solo bajan de dominios de X (`twimg.com`).
  - Los nombres de capturas y explayes se validan antes de escribir.
- **App**: tweets, títulos, nombres, bios y colecciones se muestran siempre escapados; los
  mensajes entre ventanas (`postMessage`) revisan quién los manda; no hay `eval` ni nada
  parecido.
- **Extensión**: las páginas web no le pueden mandar órdenes (no declara
  `externally_connectable`); los mensajes que escucha en X, Instagram y TikTok solo vienen
  de la propia página que ya estás viendo.
- **Repo e historial de git**: sin contraseñas, tokens, datos personales ni archivos privados.

### Lo que no cubrió

- No se probó la extensión instalada en un Chrome real, solo el código y pruebas aisladas.
- No se revisaron los sitios publicados en Netlify ni la configuración de cada computadora.
- Una revisión no garantiza que no haya otros problemas.

## Lo que tenés que cuidar vos

- **`cookies.txt` equivale a tu contraseña de X.** Usá una cuenta secundaria y no lo compartas.
- **`lectura.json` se muestra tal cual, como HTML.** Es a propósito (son tus textos con
  formato), así que solo usá uno que hayas escrito vos: **no cargues uno que te pase otra persona.**
- **Tu base es personal.** Si publicás una copia en Netlify, cualquiera con el link la ve.
- **Abrí la app siempre desde `Iniciar-Xception`** (`http://localhost:8765`), no como archivo suelto.

## Reportar un problema

El proyecto no tiene mantenimiento activo (ver el [README](README.md#mantenimiento-si-algo-se-rompe)).
Si encontrás un problema de seguridad, abrí un *issue* sin detalles que permitan
aprovecharlo, o mejor, mandá directamente un *pull request* con el arreglo.
