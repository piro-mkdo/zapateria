// Botón de pánico: manda un aviso por Telegram (texto + fotos de la cámara).
// La configuración vive FUERA del código, en ~/zapateria-datos/panico.json:
//   { "token": "123:ABC...", "destinos": [{ "id": -100123, "nombre": "Familia" }], "direccion": "..." }
// Se crea con scripts/configurar-panico.sh
const fs = require('fs');
const path = require('path');

let ARCHIVO = null;
let LOG = null;
function iniciar(dataDir) {
  ARCHIVO = path.join(dataDir, 'panico.json');
  LOG = path.join(dataDir, 'panico.log');
}
function config() {
  try {
    const c = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));
    if (c.token && Array.isArray(c.destinos) && c.destinos.length) return c;
  } catch { /* sin configurar */ }
  return null;
}
function anotar(t) {
  try { fs.appendFileSync(LOG, `${new Date().toLocaleString('es-MX')} · ${t}\n`); } catch { /* nada */ }
}

// TELEGRAM_API solo se usa para pruebas con un Telegram simulado
const API = process.env.TELEGRAM_API || 'https://api.telegram.org';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Llama a la API de Telegram; reintenta varias veces por si se fue el internet
async function telegram(c, metodo, cuerpo, intentos = 6) {
  let ultimo;
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetch(`${API}/bot${c.token}/${metodo}`, { method: 'POST', body: cuerpo, signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      if (j.ok) return j;
      ultimo = new Error(j.description || 'Telegram respondió con error');
      if (r.status >= 400 && r.status < 500 && r.status !== 429) break; // error de configuración: no reintentar
    } catch (e) { ultimo = e; }
    await espera(Math.min(30000, 3000 * (i + 1)));
  }
  throw ultimo;
}

function fechaLarga(d = new Date()) {
  return d.toLocaleString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

async function alerta({ quien, prueba }) {
  const c = config();
  if (!c) throw new Error('El botón de pánico no está configurado en esta laptop');
  const texto = prueba
    ? `✅ PRUEBA del botón de pánico · Zapatería Liz\nLa hizo: ${quien || 'sin sesión'}\n${fechaLarga()}\n\nEsto es solo una prueba, todo está bien.`
    : `🚨🚨 ALERTA · ZAPATERÍA LIZ 🚨🚨\nSe activó el botón de pánico.\nEn la tienda: ${quien || 'no se sabe (nadie había entrado al sistema)'}\n${fechaLarga()}${c.direccion ? `\n📍 ${c.direccion}` : ''}\n\nLlamen a la tienda o al 911. Las fotos de la cámara llegan en seguida.`;
  anotar(`${prueba ? 'PRUEBA' : 'ALERTA'} · ${quien || 'sin sesión'}`);
  const res = await Promise.allSettled(c.destinos.map((d) => {
    const f = new FormData();
    f.append('chat_id', String(d.id)); f.append('text', texto);
    return telegram(c, 'sendMessage', f);
  }));
  const ok = res.filter((r) => r.status === 'fulfilled').length;
  res.filter((r) => r.status === 'rejected').forEach((r) => anotar('Error al enviar: ' + r.reason.message));
  if (!ok) throw new Error('No se pudo enviar el aviso: ' + res[0].reason.message);
  return { enviados: ok, destinos: c.destinos.length };
}

async function foto({ imagen, numero, prueba }) {
  const c = config();
  if (!c) throw new Error('El botón de pánico no está configurado');
  const m = /^data:image\/jpeg;base64,(.+)$/.exec(imagen || '');
  if (!m) throw new Error('Foto no válida');
  const buf = Buffer.from(m[1], 'base64');
  await Promise.allSettled(c.destinos.map((d) => {
    const f = new FormData();
    f.append('chat_id', String(d.id));
    f.append('caption', `${prueba ? 'Prueba · ' : '🚨 '}Foto ${numero || ''} de la cámara · ${new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`);
    f.append('photo', new Blob([buf], { type: 'image/jpeg' }), 'camara.jpg');
    return telegram(c, 'sendPhoto', f).catch((e) => anotar('Error al enviar foto: ' + e.message));
  }));
  return { ok: true };
}

function estado() {
  const c = config();
  return { configurado: !!c, destinos: c ? c.destinos.map((d) => d.nombre) : [] };
}

module.exports = { iniciar, alerta, foto, estado };
