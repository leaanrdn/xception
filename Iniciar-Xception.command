#!/bin/bash
# Xception para Mac: doble clic. Deja esta ventana abierta mientras uses la app.
cd "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Falta Python 3. Abrí Terminal y escribí:  xcode-select --install"
  read -n 1 -s -r -p "Tocá una tecla para cerrar."; exit 1
fi
exec python3 xception_server.py
