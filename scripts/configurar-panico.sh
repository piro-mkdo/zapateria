#!/usr/bin/env bash
# Configura el botón de pánico (avisos por Telegram).
# Antes: crea un bot con @BotFather en Telegram y copia su token.
# Uso (en la Terminal de la laptop):
#   curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/scripts/configurar-panico.sh | bash
# Se puede volver a correr para cambiar el token o agregar más personas/grupos.
set -euo pipefail

DIR="$HOME/zapateria"
DATOS="$HOME/zapateria-datos"
CONF="$DATOS/panico.json"
mkdir -p "$DATOS"
cd "$DIR"

echo "===== Zapatería: configurar botón de pánico (Telegram) ====="
TOKEN_ACTUAL=$(node -e 'try{process.stdout.write(require(process.argv[1]).token||"")}catch{}' "$CONF")
if [ -n "$TOKEN_ACTUAL" ]; then
  read -r -p "Ya hay un bot configurado. Enter para usar el mismo, o pega un token nuevo: " TOKEN </dev/tty
  TOKEN="${TOKEN:-$TOKEN_ACTUAL}"
else
  read -r -p "Pega el token del bot (te lo dio @BotFather): " TOKEN </dev/tty
fi
TOKEN="$(echo "$TOKEN" | tr -d '[:space:]')"

node - "$TOKEN" "$CONF" <<'EOF'
const fs = require('fs');
const readline = require('readline');
const [token, conf] = process.argv.slice(2);
const api = async (m, body = {}) => {
  const r = await fetch(`https://api.telegram.org/bot${token}/${m}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.description || 'error de Telegram');
  return j.result;
};
const tty = fs.createReadStream('/dev/tty');
const rl = readline.createInterface({ input: tty, output: process.stdout });
const preguntar = (q) => new Promise((ok) => rl.question(q, ok));

(async () => {
  let previo = {};
  try { previo = JSON.parse(fs.readFileSync(conf, 'utf8')); } catch {}
  const bot = await api('getMe').catch((e) => { throw new Error('El token no es válido (' + e.message + ')'); });
  console.log(`✔ Bot encontrado: @${bot.username}`);
  await api('deleteWebhook').catch(() => {});

  const destinos = new Map((previo.token === token ? previo.destinos || [] : []).map((d) => [String(d.id), d]));
  if (destinos.size) console.log('Ya avisa a: ' + [...destinos.values()].map((d) => d.nombre).join(', '));
  console.log(`
Ahora, desde Telegram:
  • Para avisar a un GRUPO: agrega a @${bot.username} al grupo y escribe en el grupo: /start@${bot.username}
  • Para avisar a una PERSONA: que abra @${bot.username} y le escriba /start
Pueden ser varios. Cuando terminen, regresa aquí.`);
  let offset = 0;
  for (;;) {
    const r = await preguntar('\nEnter para buscar los chats (o escribe "listo" para terminar): ');
    if (r.trim().toLowerCase() === 'listo') break;
    const ups = await api('getUpdates', { offset, timeout: 0, allowed_updates: ['message', 'my_chat_member'] });
    for (const u of ups) {
      offset = u.update_id + 1;
      const chat = (u.message || u.my_chat_member || {}).chat;
      if (!chat) continue;
      if (u.my_chat_member && ['left', 'kicked'].includes(u.my_chat_member.new_chat_member.status)) { destinos.delete(String(chat.id)); continue; }
      const nombre = chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username || String(chat.id);
      if (!destinos.has(String(chat.id))) console.log(`  + ${chat.type === 'private' ? 'Persona' : 'Grupo'}: ${nombre}`);
      destinos.set(String(chat.id), { id: chat.id, nombre });
    }
    console.log(destinos.size ? `Avisará a: ${[...destinos.values()].map((d) => d.nombre).join(', ')}` : 'Todavía no encuentro ningún chat. ¿Ya escribieron /start?');
  }
  if (!destinos.size) throw new Error('No se configuró ningún chat; no se guardó nada');

  const dir = await preguntar(`\nDirección de la tienda para el aviso (Enter para ${previo.direccion ? 'dejar "' + previo.direccion + '"' : 'no poner'}): `);
  const direccion = dir.trim() || previo.direccion || '';
  rl.close(); tty.destroy();

  const datos = { token, bot: bot.username, destinos: [...destinos.values()], direccion };
  fs.writeFileSync(conf, JSON.stringify(datos, null, 2), { mode: 0o600 });
  fs.chmodSync(conf, 0o600);
  for (const d of datos.destinos) {
    await api('sendMessage', { chat_id: d.id, text: `✅ Botón de pánico de Zapatería Liz conectado.\nAquí llegarán los avisos (con fotos de la cámara) cuando alguien apriete F9 tres veces seguidas en la laptop de la tienda.` })
      .then(() => console.log(`  ✔ Mensaje de prueba enviado a ${d.nombre}`))
      .catch((e) => console.log(`  ✖ No se pudo enviar a ${d.nombre}: ${e.message}`));
  }
  console.log(`\n===== LISTO: botón de pánico configurado (${datos.destinos.length} ${datos.destinos.length === 1 ? 'chat' : 'chats'}) =====`);
  console.log('Falta un paso: en el sistema, entra a Respaldos → "Enviar una prueba" y dale Permitir a la cámara.');
})().catch((e) => { console.error('\n!!!!! ' + e.message); process.exit(1); });
EOF
