// Copia de los respaldos a Google Drive usando rclone.
// La conexión se hace una sola vez con scripts/conectar-drive.sh, que crea
// el remoto "zapateria-drive" en ~/.config/rclone/rclone.conf.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { DATA_DIR } = require('./db');

const REMOTO = 'zapateria-drive';
const CARPETA = 'Respaldos Zapatería';
const ESTADO = path.join(DATA_DIR, 'drive-estado.json');
const DIAS_EN_DRIVE = 365;

// rclone se instala en ~/.local/bin (el servicio no siempre tiene esa carpeta en el PATH)
const os = require('os');
const RCLONE_LOCAL = path.join(os.homedir(), '.local', 'bin', 'rclone');
const rclone = () => (fs.existsSync(RCLONE_LOCAL) ? RCLONE_LOCAL : 'rclone');

function correr(args, timeout = 5 * 60 * 1000) {
  return new Promise((ok, mal) => {
    execFile(rclone(), args, { timeout }, (e, stdout, stderr) => {
      if (e) {
        const msg = (stderr || e.message || '').trim().split('\n').filter(Boolean).pop() || 'Error desconocido';
        return mal(new Error(e.code === 'ENOENT' ? 'rclone no está instalado' : msg));
      }
      ok(stdout);
    });
  });
}

function leerEstado() {
  try { return JSON.parse(fs.readFileSync(ESTADO, 'utf8')); } catch { return {}; }
}
function guardarEstado(e) {
  try { fs.writeFileSync(ESTADO, JSON.stringify(e, null, 2)); } catch { /* sin estado no pasa nada */ }
}

// ¿Ya se conectó la cuenta de Google?
async function configurado() {
  try { return (await correr(['listremotes'], 15000)).split('\n').includes(REMOTO + ':'); }
  catch { return false; }
}

let subiendo = null;
// Sube un archivo de respaldo. Nunca lanza error: lo deja anotado en el estado.
function subir(ruta) {
  if (subiendo) return subiendo;
  subiendo = (async () => {
    const est = leerEstado();
    if (!(await configurado())) return est;
    const nombre = path.basename(ruta);
    est.intento = new Date().toISOString();
    try {
      await correr(['copyto', ruta, `${REMOTO}:${CARPETA}/${nombre}`, '--retries', '3', '--low-level-retries', '5']);
      Object.assign(est, { ok: new Date().toISOString(), archivo: nombre, error: null });
      console.log('Respaldo subido a Drive:', nombre);
      // De vez en cuando, borrar en Drive los respaldos de más de un año
      if (!est.limpieza || Date.now() - new Date(est.limpieza) > 7 * 864e5) {
        await correr(['delete', `${REMOTO}:${CARPETA}`, '--min-age', `${DIAS_EN_DRIVE}d`]).catch(() => {});
        est.limpieza = new Date().toISOString();
      }
    } catch (e) {
      est.error = e.message;
      console.error('No se pudo subir a Drive:', e.message);
    }
    guardarEstado(est);
    return est;
  })().finally(() => { subiendo = null; });
  return subiendo;
}

async function estado() {
  const est = leerEstado();
  return { configurado: await configurado(), ok: est.ok || null, archivo: est.archivo || null, error: est.error || null, intento: est.intento || null, carpeta: CARPETA };
}

// Hora local (YYYY-MM-DD) de la última subida buena
function diaUltimaSubida() {
  const est = leerEstado();
  if (!est.ok) return null;
  const d = new Date(est.ok);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

module.exports = { subir, estado, configurado, diaUltimaSubida, REMOTO, CARPETA };
