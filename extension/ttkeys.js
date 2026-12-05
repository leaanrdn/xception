/* Xception en TikTok: mientras estás adentro del recuadro de guardar, TikTok no recibe ninguna tecla.
   Por qué así:
   · TikTok registra sus atajos (C subtítulos, espacio pausa, flechas cambian de video) apenas carga la página.
     Un filtro que llega después corre después: por eso este archivo se carga antes que la página (document_start)
     y queda primero en la fila de cada tecla.
   · Se frena toda tecla cuyo camino pasa por el recuadro de Xception (su anfitrión <xception-picker>), escribas en la nota,
     en las etiquetas o estés parado en un botón.
   · Frenarla en la ventana también la frenaría para el recuadro. Entonces se le reenvía una copia adentro, que no sale
     del recuadro: Enter, Esc, la coma y el resto siguen andando ahí, y TikTok no se entera.
   · Lo que escribís se escribe igual: frenar el aviso de la tecla no frena la escritura. */
(() => {
  const inPicker = (path) => path.findIndex((n) => n && n.tagName === "XCEPTION-PICKER");
  for (const type of ["keydown", "keypress", "keyup"]) {
    window.addEventListener(type, (e) => {
      if (!e.isTrusted) return;
      const path = e.composedPath ? e.composedPath() : [];
      const h = inPicker(path);
      if (h < 0) return;
      e.stopImmediatePropagation();
      const t = path[0];
      if (!t || t === path[h] || !t.dispatchEvent) return;
      const copy = new KeyboardEvent(type, {
        key: e.key, code: e.code, location: e.location, repeat: e.repeat, isComposing: e.isComposing,
        ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
        bubbles: true, cancelable: true, composed: false
      });
      if (!t.dispatchEvent(copy)) e.preventDefault();
    }, true);
  }
})();
