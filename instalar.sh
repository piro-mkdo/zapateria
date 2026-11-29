#!/usr/bin/env bash
# Instala o actualiza el sistema de la zapatería en esta laptop.
# Uso (en la Terminal de la laptop):
#   curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/instalar.sh | bash
set -euo pipefail

REPO="https://github.com/piro-mkdo/zapateria.git"
DIR="$HOME/zapateria"
PUERTO=3030
URL="http://localhost:$PUERTO"

echo "===== Zapatería: instalación / actualización ====="

# 1) Requisitos
if ! command -v git >/dev/null || ! command -v node >/dev/null; then
  echo "Falta Node.js o Git; instalando (te pedirá la contraseña)…"
  sudo apt-get update
  sudo apt-get install -y git curl build-essential
  if ! command -v node >/dev/null; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
    sudo apt-get install -y nodejs
  fi
fi
echo "Node $(node -v) · $(git --version)"

# 2) Código
if [ -d "$DIR/.git" ]; then
  echo "Actualizando código…"
  git -C "$DIR" fetch --quiet origin
  git -C "$DIR" reset --hard --quiet origin/main
else
  echo "Descargando código…"
  git clone --quiet "$REPO" "$DIR"
fi
cd "$DIR"
npm install --omit=dev --no-audit --no-fund --loglevel=error

# 3) Respaldo antes de actualizar (si ya hay datos)
# Se hace con SQLite (no con cp): la base trabaja en modo WAL y una copia
# simple del archivo sale sin los cambios recientes.
DATOS="$HOME/zapateria-datos"
RESP="$DATOS/respaldos"
if [ -f "$DATOS/zapateria.db" ]; then
  mkdir -p "$RESP"
  # Borrar los respaldos "antes de actualizar" vacíos que dejaban versiones anteriores
  find "$RESP" -maxdepth 1 -name 'zapateria-*-antes-de-actualizar.db' -size -5k -delete
  DESTINO="$RESP/zapateria-$(date +%F-%H%M%S)-antes-de-actualizar.db"
  if node -e '
    const Database = require("better-sqlite3");
    new Database(process.argv[1], { readonly: true }).backup(process.argv[2])
      .then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
  ' "$DATOS/zapateria.db" "$DESTINO"; then
    echo "Respaldo previo: $(basename "$DESTINO")"
  else
    echo "!!!!! No se pudo hacer el respaldo previo; no se reinicia el sistema."
    exit 1
  fi
  # Conservar solo los 5 respaldos "antes de actualizar" más recientes
  ls -1 "$RESP"/zapateria-*-antes-de-actualizar.db 2>/dev/null | sort | head -n -5 | xargs -r rm -f
fi

# 4) Servicio que arranca solo al iniciar sesión
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/zapateria.service" <<EOF
[Unit]
Description=Sistema de la zapatería
After=network.target

[Service]
WorkingDirectory=$DIR
ExecStart=$(command -v node) $DIR/server.js
Environment=PORT=$PUERTO
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable zapateria.service >/dev/null 2>&1
systemctl --user restart zapateria.service

# 5) Ícono en el escritorio y en el menú
if command -v google-chrome >/dev/null; then
  ABRIR="google-chrome --app=$URL --start-maximized"
elif command -v chromium >/dev/null; then
  ABRIR="chromium --app=$URL --start-maximized"
else
  ABRIR="xdg-open $URL"
fi
ICONO_TXT="[Desktop Entry]
Type=Application
Name=Zapatería Liz
Comment=Ventas, fiados e inventario
Exec=$ABRIR
Icon=applications-office
Terminal=false
Categories=Office;"
mkdir -p "$HOME/.local/share/applications"
echo "$ICONO_TXT" > "$HOME/.local/share/applications/zapateria.desktop"
ESCRITORIO="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Escritorio")"
mkdir -p "$ESCRITORIO"
echo "$ICONO_TXT" > "$ESCRITORIO/zapateria.desktop"
chmod +x "$ESCRITORIO/zapateria.desktop" "$HOME/.local/share/applications/zapateria.desktop"
gio set "$ESCRITORIO/zapateria.desktop" metadata::trusted true 2>/dev/null || true

# 6) Verificación
echo -n "Esperando al servidor"
for i in $(seq 1 20); do
  if curl -fs "$URL/api/version" >/dev/null; then break; fi
  echo -n "."; sleep 1
done
echo
if curl -fs "$URL/api/version" >/dev/null; then
  echo "===== LISTO: versión $(curl -fs "$URL/api/version" | sed 's/.*"version":"\([^"]*\)".*/\1/') funcionando en $URL ====="
  echo "Datos en: $DATOS"
else
  echo "!!!!! El servidor no respondió. Revisa con: journalctl --user -u zapateria -n 30"
  exit 1
fi
