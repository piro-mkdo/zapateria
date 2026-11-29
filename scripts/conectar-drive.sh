#!/usr/bin/env bash
# Conecta la cuenta de Google Drive de la zapatería para subir los respaldos.
# Se corre UNA sola vez en la laptop (en la Terminal):
#   curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/scripts/conectar-drive.sh | bash
set -euo pipefail

REMOTO="zapateria-drive"
CARPETA="Respaldos Zapatería"
DATOS="$HOME/zapateria-datos"

echo "===== Zapatería: conectar Google Drive ====="

# 1) rclone
if ! command -v rclone >/dev/null; then
  echo "Instalando rclone (te pedirá la contraseña de la laptop)…"
  # Si Linux Mint está buscando actualizaciones, espera hasta 10 min a que termine
  ESPERA="-o DPkg::Lock::Timeout=600"
  sudo apt-get $ESPERA install -y -qq rclone || { sudo apt-get $ESPERA update -qq; sudo apt-get $ESPERA install -y -qq rclone; }
fi
echo "$(rclone version | head -1)"

# 2) Autorizar la cuenta de Google (abre el navegador)
if rclone listremotes | grep -qx "$REMOTO:"; then
  echo "La cuenta de Google ya estaba conectada."
else
  echo
  echo ">>> Se va a abrir el navegador."
  echo ">>> Entra con la cuenta de Gmail de la ZAPATERÍA (no con la tuya) y dale 'Permitir'."
  echo ">>> Cuando el navegador diga 'Success', regresa a esta ventana."
  echo
  rclone config create "$REMOTO" drive scope=drive.file
fi

# 3) Probar: crear carpeta y subir el respaldo más reciente
rclone mkdir "$REMOTO:$CARPETA"
ULTIMO=$(ls -1t "$DATOS"/respaldos/*.db 2>/dev/null | head -1 || true)
if [ -n "$ULTIMO" ]; then
  echo "Subiendo $(basename "$ULTIMO")…"
  rclone copyto "$ULTIMO" "$REMOTO:$CARPETA/$(basename "$ULTIMO")"
fi
echo "En Drive hay:"
rclone lsl "$REMOTO:$CARPETA" | tail -5

# 4) Reiniciar el sistema para que empiece a subir solo
systemctl --user restart zapateria.service 2>/dev/null || true

echo "===== LISTO: Google Drive conectado (carpeta \"$CARPETA\") ====="
