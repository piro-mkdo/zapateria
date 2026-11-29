// Servidor local de la zapatería
const path = require('path');
const express = require('express');
const crypto = require('crypto');
const { setUsuario, db, DATA_DIR, BACKUP_DIR, respaldar, respaldoDelDia } = require('./db');
const drive = require('./drive');
const panico = require('./panico');
panico.iniciar(DATA_DIR);

const PORT = Number(process.env.PORT) || 3030;
const HOST = process.env.HOST || '127.0.0.1';
const app = express();
app.use(express.json({ limit: '3mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- utilidades ----------
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const txt = (v) => (v == null ? '' : String(v).trim());
const METODOS = ['efectivo', 'tarjeta', 'transferencia'];

class ErrorUsuario extends Error {}
const falla = (msg) => { throw new ErrorUsuario(msg); };

// Envuelve un handler y responde errores de forma uniforme
const h = (fn) => (req, res) => {
  try {
    const out = fn(req, res);
    if (out !== undefined) res.json(out);
  } catch (e) {
    if (e instanceof ErrorUsuario) return res.status(400).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Error interno: ' + e.message });
  }
};

function fechaValida(f) {
  // Acepta 'YYYY-MM-DD' o 'YYYY-MM-DD HH:MM[:SS]'; devuelve null si viene vacío
  f = txt(f);
  if (!f) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(f)) {
    const ahora = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${f} ${p(ahora.getHours())}:${p(ahora.getMinutes())}:${p(ahora.getSeconds())}`;
  }
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(f)) {
    f = f.replace('T', ' ');
    return f.length === 16 ? f + ':00' : f;
  }
  falla('Fecha no válida');
}


// =====================================================================
// USUARIOS Y SESIONES
// =====================================================================
// Encargados (Martín, Claudia) pueden todo. "Apoyo" puede vender, cobrar
// abonos, registrar gastos y entradas de mercancía, pero no cancelar,
// cambiar precios, dar descuentos, ver reportes ni respaldos.
const SESION_HORAS = 12;
const sesiones = new Map();     // token -> { id, visto }
const intentos = new Map();     // usuario_id -> { fallas, hasta }

function hashNip(nip, sal = crypto.randomBytes(8).toString('hex')) {
  return sal + ':' + crypto.scryptSync(String(nip), sal, 32).toString('hex');
}
function nipCorrecto(nip, guardado) {
  if (!guardado) return false;
  const [sal, hash] = guardado.split(':');
  const prueba = crypto.scryptSync(String(nip), sal, 32);
  return crypto.timingSafeEqual(prueba, Buffer.from(hash, 'hex'));
}
const nipValido = (n) => /^\d{4}$/.test(String(n || ''));
const usuarioPublico = (u) => u && ({ id: u.id, nombre: u.nombre, rol: u.rol, encargado: u.rol === 'encargado' });

function leerCookie(req, nombre) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + nombre + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function usuarioDeReq(req) {
  const token = leerCookie(req, 'zs');
  const s = token && sesiones.get(token);
  if (!s) return null;
  if (Date.now() - s.visto > SESION_HORAS * 3600e3) { sesiones.delete(token); return null; }
  const u = db.prepare('SELECT id, nombre, rol FROM usuarios WHERE id=? AND activo=1').get(s.id);
  if (!u) { sesiones.delete(token); return null; }
  s.visto = Date.now();
  return u;
}
function nombresEncargados() {
  const n = db.prepare(`SELECT nombre FROM usuarios WHERE rol='encargado' AND activo=1 ORDER BY id`).all().map((r) => r.nombre);
  return n.length > 1 ? n.slice(0, -1).join(', ') + ' o ' + n[n.length - 1] : (n[0] || 'un encargado');
}

// El botón de pánico funciona aunque nadie haya entrado al sistema (el servidor solo escucha en la propia laptop)
const RUTAS_PUBLICAS = ['/api/version', '/api/sesion/usuarios', '/api/sesion/entrar', '/api/sesion/yo', '/api/sesion/salir', '/api/panico', '/api/panico/foto', '/api/panico/estado'];
// Lo que sí puede hacer "Apoyo" además de consultar
const APOYO_PUEDE = [
  ['POST', /^\/api\/ventas$/],
  ['POST', /^\/api\/abonos$/],
  ['POST', /^\/api\/clientes$/],
  ['PUT', /^\/api\/clientes\/\d+$/],
  ['POST', /^\/api\/gastos$/],
  ['POST', /^\/api\/corte\/caja$/],
  ['POST', /^\/api\/variantes\/\d+\/movimiento$/],   // solo entradas (se revisa abajo)
  ['POST', /^\/api\/sesion\/nip$/],
  ['POST', /^\/api\/ventas\/\d+\/devolucion$/],   // devolver dinero se revisa adentro
  ['POST', /^\/api\/apartados$/],
  ['POST', /^\/api\/apartados\/\d+\/pagos$/],
  ['POST', /^\/api\/apartados\/\d+\/entregar$/],
];
const APOYO_NO_VE = [/^\/api\/reportes/, /^\/api\/respaldos/, /^\/api\/usuarios/, /^\/api\/sistema/];

app.use('/api', (req, res, next) => {
  setUsuario(null);
  const ruta = req.baseUrl + req.path;
  const u = usuarioDeReq(req);
  req.usuario = u;
  if (RUTAS_PUBLICAS.includes(ruta)) return next();
  if (!u) return res.status(401).json({ error: 'Inicia sesión para continuar', sesion: true });
  if (u.rol !== 'encargado') {
    const negar = () => res.status(403).json({ error: `Esto solo lo puede hacer ${nombresEncargados()}` });
    if (req.method === 'GET') { if (APOYO_NO_VE.some((r) => r.test(ruta))) return negar(); }
    else if (!APOYO_PUEDE.some(([m, r]) => m === req.method && r.test(ruta))) return negar();
    else if (/\/movimiento$/.test(ruta) && req.body.tipo !== 'entrada') return negar();
  }
  setUsuario(u);
  next();
});

app.get('/api/sesion/usuarios', h(() =>
  db.prepare(`SELECT id, nombre, rol, nip IS NOT NULL AS tiene_nip FROM usuarios WHERE activo=1 ORDER BY rol='apoyo', id`).all()
    .map((u) => ({ ...u, tiene_nip: !!u.tiene_nip }))));

app.get('/api/sesion/yo', h((req) => ({ usuario: usuarioPublico(req.usuario) })));

app.post('/api/sesion/entrar', h((req, res) => {
  const id = parseInt(req.body.id, 10);
  const u = db.prepare('SELECT * FROM usuarios WHERE id=? AND activo=1').get(id);
  if (!u) falla('Usuario no encontrado');
  const nip = String(req.body.nip || '');
  const bloqueo = intentos.get(u.id);
  if (bloqueo && bloqueo.hasta > Date.now()) falla(`Demasiados intentos. Espera ${Math.ceil((bloqueo.hasta - Date.now()) / 1000)} segundos.`);
  if (!u.nip) {
    // Primera vez: el usuario crea su NIP
    if (!nipValido(nip)) falla('El NIP debe ser de 4 números');
    if (String(req.body.confirmar || '') !== nip) falla('Los dos NIP no coinciden');
    db.prepare('UPDATE usuarios SET nip=? WHERE id=?').run(hashNip(nip), u.id);
  } else if (!nipCorrecto(nip, u.nip)) {
    const f = (bloqueo?.fallas || 0) + 1;
    intentos.set(u.id, { fallas: f, hasta: f >= 5 ? Date.now() + 60e3 : 0 });
    falla(f >= 5 ? 'NIP incorrecto. Espera un minuto para volver a intentar.' : 'NIP incorrecto');
  }
  intentos.delete(u.id);
  const token = crypto.randomBytes(24).toString('hex');
  sesiones.set(token, { id: u.id, visto: Date.now() });
  res.setHeader('Set-Cookie', `zs=${token}; HttpOnly; SameSite=Strict; Path=/`);
  return { usuario: usuarioPublico(u) };
}));

app.post('/api/sesion/salir', (req, res) => {
  const token = leerCookie(req, 'zs');
  if (token) sesiones.delete(token);
  res.setHeader('Set-Cookie', 'zs=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.post('/api/sesion/nip', h((req) => {
  const u = db.prepare('SELECT * FROM usuarios WHERE id=?').get(req.usuario.id);
  if (!nipCorrecto(req.body.actual, u.nip)) falla('El NIP actual no es correcto');
  if (!nipValido(req.body.nuevo)) falla('El NIP nuevo debe ser de 4 números');
  db.prepare('UPDATE usuarios SET nip=? WHERE id=?').run(hashNip(req.body.nuevo), u.id);
  return { ok: true };
}));

// ---- Administración de usuarios (solo encargados) ----
app.get('/api/usuarios', h(() =>
  db.prepare(`SELECT id, nombre, rol, activo, nip IS NOT NULL AS tiene_nip, creado FROM usuarios ORDER BY activo DESC, rol='apoyo', id`).all()
    .map((u) => ({ ...u, tiene_nip: !!u.tiene_nip }))));

function datosUsuario(b) {
  const nombre = txt(b.nombre);
  if (!nombre) falla('Escribe el nombre');
  const rol = b.rol === 'encargado' ? 'encargado' : 'apoyo';
  return { nombre, rol };
}
function validarEncargados() {
  const n = db.prepare(`SELECT COUNT(*) n FROM usuarios WHERE rol='encargado' AND activo=1`).get().n;
  if (n < 1) falla('Debe quedar al menos un encargado activo');
}

app.post('/api/usuarios', h((req) => {
  const d = datosUsuario(req.body);
  if (db.prepare('SELECT 1 FROM usuarios WHERE nombre=? COLLATE NOCASE').get(d.nombre)) falla('Ya existe un usuario con ese nombre');
  const r = db.prepare('INSERT INTO usuarios (nombre, rol) VALUES (?,?)').run(d.nombre, d.rol);
  return { id: r.lastInsertRowid };
}));

app.put('/api/usuarios/:id', h((req) => {
  const d = datosUsuario(req.body);
  if (db.prepare('SELECT 1 FROM usuarios WHERE nombre=? COLLATE NOCASE AND id<>?').get(d.nombre, req.params.id)) falla('Ya existe un usuario con ese nombre');
  const activo = req.body.activo === undefined ? 1 : (req.body.activo ? 1 : 0);
  db.transaction(() => {
    db.prepare('UPDATE usuarios SET nombre=?, rol=?, activo=? WHERE id=?').run(d.nombre, d.rol, activo, req.params.id);
    validarEncargados();
  })();
  return { ok: true };
}));

app.post('/api/usuarios/:id/borrar-nip', h((req) => {
  db.prepare('UPDATE usuarios SET nip=NULL WHERE id=?').run(req.params.id);
  for (const [t, s] of sesiones) if (String(s.id) === String(req.params.id)) sesiones.delete(t);
  return { ok: true };
}));

// ---------- saldos ----------
const SQL_SALDO = `
    COALESCE((SELECT SUM(total - pago_inicial) FROM ventas
              WHERE cliente_id = c.id AND tipo IN ('credito','adeudo') AND cancelada = 0), 0)
  - COALESCE((SELECT SUM(monto) FROM abonos WHERE cliente_id = c.id AND cancelado = 0), 0)
`;

function saldoCliente(id) {
  const row = db.prepare(`SELECT ROUND(${SQL_SALDO}, 2) AS saldo FROM clientes c WHERE c.id = ?`).get(id);
  return row ? row.saldo : 0;
}

// =====================================================================
// INICIO / RESUMEN
// =====================================================================
app.get('/api/inicio', h(() => {
  const hoy = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN tipo='contado' THEN total END),0) AS contado,
      COALESCE(SUM(CASE WHEN tipo='credito' THEN total END),0) AS credito,
      COUNT(*) AS num
    FROM ventas WHERE cancelada=0 AND tipo IN ('contado','credito') AND date(fecha)=date('now','localtime')
  `).get();
  const abonosHoy = db.prepare(`SELECT COALESCE(SUM(monto),0) t FROM abonos WHERE cancelado=0 AND date(fecha)=date('now','localtime')`).get().t;
  const cartera = db.prepare(`
    SELECT COUNT(*) AS deudores, COALESCE(SUM(saldo),0) AS total FROM (
      SELECT ROUND(${SQL_SALDO},2) AS saldo FROM clientes c WHERE c.activo=1
    ) WHERE saldo > 0.009
  `).get();
  const bajos = db.prepare(`
    SELECT COUNT(*) n FROM variantes v JOIN productos p ON p.id=v.producto_id
    WHERE p.activo=1 AND v.existencia <= 0
      AND EXISTS (SELECT 1 FROM movimientos_inv m WHERE m.variante_id=v.id AND m.cantidad>0)
  `).get().n;
  const piezas = db.prepare(`
    SELECT COALESCE(SUM(v.existencia),0) n FROM variantes v JOIN productos p ON p.id=v.producto_id WHERE p.activo=1
  `).get().n;
  const caja = db.prepare(`SELECT fondo, contado, abierta, abrio, cerrada, cerro FROM cajas WHERE fecha=date('now','localtime')`).get() || null;
  // Días recientes con movimiento o caja abierta que no se cerraron
  const sinCerrar = db.prepare(`
    SELECT d FROM (
      SELECT DISTINCT date(fecha) d FROM ventas WHERE cancelada=0 AND tipo IN ('contado','credito')
        AND date(fecha) >= date('now','localtime','-7 day') AND date(fecha) < date('now','localtime')
      UNION SELECT fecha FROM cajas WHERE fecha >= date('now','localtime','-7 day') AND fecha < date('now','localtime')
    ) WHERE d NOT IN (SELECT fecha FROM cajas WHERE contado IS NOT NULL) ORDER BY d DESC
  `).all().map((r) => r.d);
  const ultDrive = drive.diaUltimaSubida();
  const diasSinDrive = !driveConectado ? null
    : ultDrive ? Math.round((new Date(hoyLocal() + 'T12:00') - new Date(ultDrive + 'T12:00')) / 864e5) : 999;
  const apartados = db.prepare(`
    SELECT COUNT(*) AS activos,
      COALESCE(SUM(CASE WHEN vence < date('now','localtime') THEN 1 ELSE 0 END),0) AS vencidos,
      COALESCE(SUM(CASE WHEN vence BETWEEN date('now','localtime') AND date('now','localtime','+3 day') THEN 1 ELSE 0 END),0) AS por_vencer
    FROM apartados WHERE estado='activo'
  `).get();
  const prestamos = db.prepare(`
    SELECT COUNT(DISTINCT p.id) AS abiertos, COALESCE(SUM(i.cantidad - i.regresados - i.pagados),0) AS pares,
      COALESCE(MAX(CAST(julianday(date('now','localtime')) - julianday(date(p.fecha)) AS INTEGER)),0) AS dias
    FROM prestamos p JOIN prestamo_items i ON i.prestamo_id=p.id WHERE p.estado='abierto'
  `).get();
  return { hoy: { ...hoy, abonos: abonosHoy }, cartera, apartados, prestamos, agotados: bajos, piezas, caja, sinCerrar, drive: { conectado: driveConectado, diasSin: diasSinDrive } };
}));

// =====================================================================
// PRODUCTOS E INVENTARIO
// =====================================================================
function productoCompleto(id) {
  const p = db.prepare('SELECT * FROM productos WHERE id=?').get(id);
  if (!p) return null;
  p.variantes = db.prepare('SELECT * FROM variantes WHERE producto_id=? ORDER BY CAST(talla AS REAL), talla').all(id);
  p.existencia = p.variantes.reduce((s, v) => s + v.existencia, 0);
  return p;
}

app.get('/api/productos', h((req) => {
  const q = `%${txt(req.query.q)}%`;
  const incluirInactivos = req.query.inactivos === '1';
  const rows = db.prepare(`
    SELECT p.*, COALESCE(SUM(v.existencia),0) AS existencia,
           GROUP_CONCAT(v.talla || ':' || v.existencia, '|') AS tallas
    FROM productos p LEFT JOIN variantes v ON v.producto_id = p.id
    WHERE (p.marca LIKE ? OR p.modelo LIKE ? OR p.color LIKE ? OR p.categoria LIKE ?)
      ${incluirInactivos ? '' : 'AND p.activo = 1'}
    GROUP BY p.id
    ORDER BY p.marca, p.modelo, p.color
  `).all(q, q, q, q);
  for (const r of rows) {
    r.tallas = (r.tallas || '').split('|').filter(Boolean).map((t) => {
      const i = t.lastIndexOf(':');
      return { talla: t.slice(0, i), existencia: Number(t.slice(i + 1)) };
    }).sort((a, b) => (parseFloat(a.talla) - parseFloat(b.talla)) || a.talla.localeCompare(b.talla));
  }
  return rows;
}));

app.get('/api/productos/:id', h((req) => {
  const p = productoCompleto(req.params.id);
  if (!p) falla('Producto no encontrado');
  p.movimientos = db.prepare(`
    SELECT m.*, v.talla FROM movimientos_inv m JOIN variantes v ON v.id=m.variante_id
    WHERE v.producto_id=? ORDER BY m.fecha DESC, m.id DESC LIMIT 200
  `).all(p.id);
  return p;
}));

function datosProducto(b) {
  const d = {
    marca: txt(b.marca), modelo: txt(b.modelo), color: txt(b.color),
    categoria: txt(b.categoria), precio: r2(b.precio), costo: r2(b.costo),
  };
  if (!d.modelo) falla('Escribe el modelo');
  if (d.precio < 0 || d.costo < 0) falla('El precio no puede ser negativo');
  return d;
}

app.post('/api/productos', h((req) => {
  const d = datosProducto(req.body);
  const tallas = Array.isArray(req.body.tallas) ? req.body.tallas : [];
  const id = db.transaction(() => {
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO productos (marca, modelo, color, categoria, precio, costo)
      VALUES (@marca, @modelo, @color, @categoria, @precio, @costo)
    `).run(d);
    const vistas = new Set();
    for (const t of tallas) {
      const talla = txt(t.talla);
      if (!talla) continue;
      if (vistas.has(talla)) falla(`La talla ${talla} está repetida`);
      vistas.add(talla);
      const cant = parseInt(t.existencia, 10) || 0;
      if (cant < 0) falla('La existencia no puede ser negativa');
      const v = db.prepare('INSERT INTO variantes (producto_id, talla, existencia) VALUES (?,?,?)').run(lastInsertRowid, talla, cant);
      if (cant) db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, notas) VALUES (?, 'inicial', ?, 'Alta del producto')`).run(v.lastInsertRowid, cant);
    }
    return lastInsertRowid;
  })();
  return productoCompleto(id);
}));

app.put('/api/productos/:id', h((req) => {
  const d = datosProducto(req.body);
  const r = db.prepare(`
    UPDATE productos SET marca=@marca, modelo=@modelo, color=@color, categoria=@categoria,
      precio=@precio, costo=@costo WHERE id=@id
  `).run({ ...d, id: req.params.id });
  if (!r.changes) falla('Producto no encontrado');
  return productoCompleto(req.params.id);
}));

app.post('/api/productos/:id/activo', h((req) => {
  db.prepare('UPDATE productos SET activo=? WHERE id=?').run(req.body.activo ? 1 : 0, req.params.id);
  return productoCompleto(req.params.id);
}));

// Agregar una talla nueva a un producto
app.post('/api/productos/:id/tallas', h((req) => {
  const talla = txt(req.body.talla);
  const cant = parseInt(req.body.existencia, 10) || 0;
  if (!talla) falla('Escribe la talla');
  if (cant < 0) falla('La existencia no puede ser negativa');
  if (!db.prepare('SELECT 1 FROM productos WHERE id=?').get(req.params.id)) falla('Producto no encontrado');
  if (db.prepare('SELECT 1 FROM variantes WHERE producto_id=? AND talla=?').get(req.params.id, talla)) falla(`La talla ${talla} ya existe`);
  db.transaction(() => {
    const v = db.prepare('INSERT INTO variantes (producto_id, talla, existencia) VALUES (?,?,?)').run(req.params.id, talla, cant);
    if (cant) db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, notas) VALUES (?, 'inicial', ?, 'Talla agregada')`).run(v.lastInsertRowid, cant);
  })();
  return productoCompleto(req.params.id);
}));

// Movimiento de inventario: entrada (suma) o ajuste (deja la existencia en el número indicado)
app.post('/api/variantes/:id/movimiento', h((req) => {
  const v = db.prepare('SELECT * FROM variantes WHERE id=?').get(req.params.id);
  if (!v) falla('Talla no encontrada');
  const tipo = req.body.tipo;
  const cant = parseInt(req.body.cantidad, 10);
  if (!Number.isFinite(cant)) falla('Escribe una cantidad');
  const notas = txt(req.body.notas);
  let delta;
  if (tipo === 'entrada') {
    if (cant <= 0) falla('La entrada debe ser mayor a cero');
    delta = cant;
  } else if (tipo === 'ajuste') {
    if (cant < 0) falla('La existencia no puede ser negativa');
    delta = cant - v.existencia;
    if (delta === 0) falla('La existencia ya es ' + cant);
  } else falla('Tipo de movimiento no válido');
  db.transaction(() => {
    db.prepare('UPDATE variantes SET existencia = existencia + ? WHERE id=?').run(delta, v.id);
    db.prepare('INSERT INTO movimientos_inv (variante_id, tipo, cantidad, notas) VALUES (?,?,?,?)').run(v.id, tipo, delta, notas);
  })();
  return productoCompleto(v.producto_id);
}));

// Borrar una talla (solo si nunca se ha vendido)
app.delete('/api/variantes/:id', h((req) => {
  const v = db.prepare('SELECT * FROM variantes WHERE id=?').get(req.params.id);
  if (!v) falla('Talla no encontrada');
  if (db.prepare('SELECT 1 FROM venta_items WHERE variante_id=?').get(v.id)) falla('Esa talla ya tiene ventas; deja su existencia en 0 en lugar de borrarla');
  if (db.prepare('SELECT 1 FROM prestamo_items WHERE variante_id=?').get(v.id)) falla('Esa talla tiene préstamos; deja su existencia en 0 en lugar de borrarla');
  if (db.prepare('SELECT 1 FROM apartado_items WHERE variante_id=?').get(v.id)) falla('Esa talla está en un apartado; deja su existencia en 0 en lugar de borrarla');
  db.transaction(() => {
    db.prepare('DELETE FROM movimientos_inv WHERE variante_id=?').run(v.id);
    db.prepare('DELETE FROM variantes WHERE id=?').run(v.id);
  })();
  return productoCompleto(v.producto_id);
}));

// =====================================================================
// CLIENTES, FIADOS Y ABONOS
// =====================================================================
app.get('/api/clientes', h((req) => {
  const q = `%${txt(req.query.q)}%`;
  const soloDeudores = req.query.deudores === '1';
  const rows = db.prepare(`
    SELECT * FROM (
      SELECT c.*, ROUND(${SQL_SALDO}, 2) AS saldo,
        (SELECT MAX(fecha) FROM abonos WHERE cliente_id=c.id AND cancelado=0) AS ultimo_abono,
        (SELECT MAX(fecha) FROM ventas WHERE cliente_id=c.id AND cancelada=0 AND tipo IN ('credito','adeudo')) AS ultimo_cargo
      FROM clientes c
      WHERE c.activo=1 AND (c.nombre LIKE ? OR c.telefono LIKE ?)
    ) ${soloDeudores ? 'WHERE saldo > 0.009' : ''}
    ORDER BY ${soloDeudores ? 'saldo DESC' : 'nombre COLLATE NOCASE'}
  `).all(q, q);
  return rows;
}));

app.post('/api/clientes', h((req) => {
  const nombre = txt(req.body.nombre);
  if (!nombre) falla('Escribe el nombre del cliente');
  const dup = db.prepare('SELECT id FROM clientes WHERE activo=1 AND nombre = ? COLLATE NOCASE').get(nombre);
  if (dup && !req.body.forzar) falla(`Ya existe un cliente llamado "${nombre}"`);
  const r = db.prepare('INSERT INTO clientes (nombre, telefono, notas) VALUES (?,?,?)').run(nombre, txt(req.body.telefono), txt(req.body.notas));
  return { ...db.prepare('SELECT * FROM clientes WHERE id=?').get(r.lastInsertRowid), saldo: 0 };
}));

app.put('/api/clientes/:id', h((req) => {
  const nombre = txt(req.body.nombre);
  if (!nombre) falla('Escribe el nombre del cliente');
  db.prepare('UPDATE clientes SET nombre=?, telefono=?, notas=? WHERE id=?').run(nombre, txt(req.body.telefono), txt(req.body.notas), req.params.id);
  return { ...db.prepare('SELECT * FROM clientes WHERE id=?').get(req.params.id), saldo: saldoCliente(req.params.id) };
}));

app.post('/api/clientes/:id/baja', h((req) => {
  const s = saldoCliente(req.params.id);
  if (s > 0.009) falla('No se puede dar de baja: todavía debe $' + s.toFixed(2));
  if (db.prepare(`SELECT 1 FROM prestamos WHERE cliente_id=? AND estado='abierto'`).get(req.params.id)) falla('No se puede dar de baja: tiene pares prestados');
  if (db.prepare(`SELECT 1 FROM apartados WHERE cliente_id=? AND estado='activo'`).get(req.params.id)) falla('No se puede dar de baja: tiene un apartado pendiente');
  db.prepare('UPDATE clientes SET activo=0 WHERE id=?').run(req.params.id);
  return { ok: true };
}));

// Estado de cuenta del cliente: cargos y abonos con saldo corrido
app.get('/api/clientes/:id', h((req) => {
  const c = db.prepare('SELECT * FROM clientes WHERE id=?').get(req.params.id);
  if (!c) falla('Cliente no encontrado');
  const cargos = db.prepare(`
    SELECT 'cargo' AS clase, id, fecha, tipo, total, pago_inicial, metodo, notas, cancelada AS cancelado, usuario
    FROM ventas WHERE cliente_id=? AND tipo IN ('credito','adeudo')
  `).all(c.id);
  const itemsStmt = db.prepare('SELECT descripcion, talla, cantidad FROM venta_items WHERE venta_id=?');
  for (const cg of cargos) cg.items = itemsStmt.all(cg.id);
  const abonos = db.prepare(`
    SELECT 'abono' AS clase, id, fecha, monto, metodo, notas, cancelado, usuario FROM abonos WHERE cliente_id=?
  `).all(c.id);
  const movs = [...cargos, ...abonos].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.clase === 'cargo' ? -1 : 1));
  let saldo = 0;
  for (const m of movs) {
    if (!m.cancelado) {
      if (m.clase === 'cargo') saldo += m.total - m.pago_inicial;
      else saldo -= m.monto;
    }
    m.saldo = r2(saldo);
  }
  c.saldo = r2(saldo);
  c.movimientos = movs.reverse();
  // Compras de contado (solo informativo)
  c.contado = db.prepare(`SELECT id, fecha, total, cancelada FROM ventas WHERE cliente_id=? AND tipo='contado' ORDER BY fecha DESC LIMIT 50`).all(c.id);
  return c;
}));

// Saldo anterior del cuaderno (deuda que ya traía el cliente)
app.post('/api/clientes/:id/adeudo', h((req) => {
  const monto = r2(req.body.monto);
  if (monto <= 0) falla('El monto debe ser mayor a cero');
  if (!db.prepare('SELECT 1 FROM clientes WHERE id=?').get(req.params.id)) falla('Cliente no encontrado');
  const fecha = fechaValida(req.body.fecha);
  const notas = txt(req.body.notas) || 'Saldo anterior (cuaderno)';
  db.transaction(() => {
    const v = db.prepare(`
      INSERT INTO ventas (fecha, tipo, cliente_id, subtotal, total, pago_inicial, notas)
      VALUES (COALESCE(?, datetime('now','localtime')), 'adeudo', ?, ?, ?, 0, ?)
    `).run(fecha, req.params.id, monto, monto, notas);
    db.prepare(`INSERT INTO venta_items (venta_id, descripcion, cantidad, precio, importe) VALUES (?,?,1,?,?)`)
      .run(v.lastInsertRowid, notas, monto, monto);
  })();
  return { saldo: saldoCliente(req.params.id) };
}));

app.post('/api/abonos', h((req) => {
  const clienteId = parseInt(req.body.cliente_id, 10);
  const monto = r2(req.body.monto);
  const metodo = METODOS.includes(req.body.metodo) ? req.body.metodo : 'efectivo';
  if (!db.prepare('SELECT 1 FROM clientes WHERE id=?').get(clienteId)) falla('Cliente no encontrado');
  if (monto <= 0) falla('El abono debe ser mayor a cero');
  const saldo = saldoCliente(clienteId);
  if (monto > saldo + 0.009) falla(`El abono ($${monto.toFixed(2)}) es mayor a lo que debe ($${saldo.toFixed(2)})`);
  const fecha = fechaValida(req.body.fecha);
  const r = db.prepare(`
    INSERT INTO abonos (cliente_id, fecha, monto, metodo, notas)
    VALUES (?, COALESCE(?, datetime('now','localtime')), ?, ?, ?)
  `).run(clienteId, fecha, monto, metodo, txt(req.body.notas));
  return { id: r.lastInsertRowid, saldo: saldoCliente(clienteId) };
}));

app.post('/api/abonos/:id/cancelar', h((req) => {
  const a = db.prepare('SELECT * FROM abonos WHERE id=?').get(req.params.id);
  if (!a) falla('Abono no encontrado');
  if (a.cancelado) falla('Ese abono ya estaba cancelado');
  db.prepare('UPDATE abonos SET cancelado=1 WHERE id=?').run(a.id);
  return { saldo: saldoCliente(a.cliente_id) };
}));

// =====================================================================
// VENTAS
// =====================================================================
// Revisa los artículos (existencia, precios, permisos) y calcula los importes.
// Se usa al vender y al apartar. Debe llamarse dentro de una transacción.
function armarLineas(items, descuentoPedido, esEncargado) {
  if (!items.length) falla('No hay artículos');
  const lineas = [];
  const usado = new Map(); // variante_id -> cantidad pedida
  for (const it of items) {
    const cantidad = parseInt(it.cantidad, 10);
    const precio = r2(it.precio);
    if (!(cantidad > 0)) falla('Hay una cantidad no válida');
    if (precio < 0) falla('Hay un precio negativo');
    let descripcion = txt(it.descripcion);
    let talla = txt(it.talla);
    const varianteId = it.variante_id ? parseInt(it.variante_id, 10) : null;
    if (varianteId) {
      const v = db.prepare(`
        SELECT v.*, p.marca, p.modelo, p.color, p.precio AS precio_lista FROM variantes v JOIN productos p ON p.id=v.producto_id WHERE v.id=?
      `).get(varianteId);
      if (!v) falla('Un artículo ya no existe en inventario');
      if (!esEncargado && precio < v.precio_lista) falla(`Bajar el precio solo lo puede hacer ${nombresEncargados()}`);
      const pedido = (usado.get(v.id) || 0) + cantidad;
      if (pedido > v.existencia) {
        falla(`No hay suficientes: ${[v.marca, v.modelo, v.color].filter(Boolean).join(' ')} talla ${v.talla} (hay ${v.existencia})`);
      }
      usado.set(v.id, pedido);
      descripcion = [v.marca, v.modelo, v.color].filter(Boolean).join(' ');
      talla = v.talla;
    } else if (!descripcion) falla('Hay un artículo sin descripción');
    lineas.push({ varianteId, descripcion, talla, cantidad, precio, importe: r2(cantidad * precio) });
  }
  const subtotal = r2(lineas.reduce((s, l) => s + l.importe, 0));
  const descuento = r2(descuentoPedido);
  if (descuento > 0 && !esEncargado) falla(`Los descuentos solo los puede dar ${nombresEncargados()}`);
  if (descuento < 0 || descuento > subtotal) falla('El descuento no es válido');
  return { lineas, subtotal, descuento, total: r2(subtotal - descuento) };
}

app.post('/api/ventas', h((req) => {
  const b = req.body;
  const tipo = b.tipo === 'credito' ? 'credito' : 'contado';
  const metodo = METODOS.includes(b.metodo) ? b.metodo : 'efectivo';
  const clienteId = b.cliente_id ? parseInt(b.cliente_id, 10) : null;
  const items = Array.isArray(b.items) ? b.items : [];
  const esEncargado = req.usuario && req.usuario.rol === 'encargado';
  if (!items.length) falla('La venta no tiene artículos');
  if (tipo === 'credito' && !clienteId) falla('Para vender a crédito elige un cliente');
  if (clienteId && !db.prepare('SELECT 1 FROM clientes WHERE id=? AND activo=1').get(clienteId)) falla('Cliente no encontrado');

  const id = db.transaction(() => {
    const { lineas, subtotal, descuento, total } = armarLineas(items, b.descuento, esEncargado);
    let pagoInicial = total;
    if (tipo === 'credito') {
      pagoInicial = r2(b.pago_inicial);
      if (pagoInicial < 0) falla('El enganche no puede ser negativo');
      if (pagoInicial >= total && total > 0) falla('El enganche cubre todo: mejor regístrala de contado');
    }
    let recibido = null;
    if (tipo === 'contado' && metodo === 'efectivo' && b.recibido !== null && b.recibido !== undefined && b.recibido !== '') {
      recibido = r2(b.recibido);
      if (recibido < total) falla('Lo que recibe es menor al total');
    }
    const fecha = fechaValida(b.fecha);
    const v = db.prepare(`
      INSERT INTO ventas (fecha, tipo, cliente_id, subtotal, descuento, total, pago_inicial, metodo, notas, recibido)
      VALUES (COALESCE(?, datetime('now','localtime')), ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(fecha, tipo, clienteId, subtotal, descuento, total, pagoInicial, metodo, txt(b.notas), recibido);
    const ventaId = v.lastInsertRowid;
    const insItem = db.prepare(`
      INSERT INTO venta_items (venta_id, variante_id, descripcion, talla, cantidad, precio, importe) VALUES (?,?,?,?,?,?,?)
    `);
    for (const l of lineas) {
      insItem.run(ventaId, l.varianteId, l.descripcion, l.talla, l.cantidad, l.precio, l.importe);
      if (l.varianteId) {
        db.prepare('UPDATE variantes SET existencia = existencia - ? WHERE id=?').run(l.cantidad, l.varianteId);
        db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, referencia) VALUES (?, 'venta', ?, ?)`)
          .run(l.varianteId, -l.cantidad, 'Venta #' + ventaId);
      }
    }
    return ventaId;
  })();
  return obtenerVenta(id);
}));

function obtenerVenta(id) {
  const v = db.prepare(`
    SELECT v.*, c.nombre AS cliente, c.telefono AS cliente_tel FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id WHERE v.id=?
  `).get(id);
  if (!v) return null;
  v.items = vendidoDe.all(id);
  v.devoluciones = db.prepare('SELECT id, fecha, valor, nuevos, venta_nueva_id, reembolso, a_cuenta, cobrado, usuario FROM devoluciones WHERE venta_id=? ORDER BY id').all(id);
  v.de_cambio = db.prepare('SELECT id, venta_id FROM devoluciones WHERE venta_nueva_id=?').get(id) || null;
  if (v.cliente_id) {
    v.saldo_cliente = saldoCliente(v.cliente_id);
    // Saldo que traía el cliente justo antes de esta venta
    const ant = db.prepare(`
      SELECT COALESCE((SELECT SUM(total - pago_inicial) FROM ventas
                        WHERE cliente_id=@c AND tipo IN ('credito','adeudo') AND cancelada=0 AND id < @id), 0)
           - COALESCE((SELECT SUM(monto) FROM abonos WHERE cliente_id=@c AND cancelado=0 AND fecha < @f), 0) AS s
    `).get({ c: v.cliente_id, id: v.id, f: v.fecha }).s;
    v.saldo_anterior = Math.round(ant * 100) / 100;
    v.saldo_despues = Math.round((ant + (v.tipo === 'credito' && !v.cancelada ? v.total - v.pago_inicial : 0)) * 100) / 100;
  }
  return v;
}

app.get('/api/ventas/:id', h((req) => {
  const v = obtenerVenta(req.params.id);
  if (!v) falla('Venta no encontrada');
  return v;
}));

app.get('/api/ventas', h((req) => {
  const desde = txt(req.query.desde) || '0000-01-01';
  const hasta = txt(req.query.hasta) || '9999-12-31';
  const tipos = req.query.adeudos === '1' ? `('contado','credito','adeudo')` : `('contado','credito')`;
  return db.prepare(`
    SELECT v.id, v.fecha, v.tipo, v.total, v.pago_inicial, v.metodo, v.cancelada, v.usuario, v.cancelada_por, v.apartado_id, v.prestamo_id, v.credito_devolucion, c.nombre AS cliente,
      (SELECT COUNT(*) FROM devoluciones d WHERE d.venta_id=v.id) AS cambios,
      (SELECT GROUP_CONCAT(descripcion || CASE WHEN talla<>'' THEN ' talla ' || talla ELSE '' END ||
              CASE WHEN cantidad>1 THEN ' x' || cantidad ELSE '' END, ', ')
       FROM venta_items WHERE venta_id=v.id) AS articulos
    FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id
    WHERE date(v.fecha) BETWEEN ? AND ? AND v.tipo IN ${tipos}
    ORDER BY v.fecha DESC, v.id DESC
  `).all(desde, hasta);
}));

app.post('/api/ventas/:id/cancelar', h((req) => {
  const v = db.prepare('SELECT * FROM ventas WHERE id=?').get(req.params.id);
  if (!v) falla('Venta no encontrada');
  if (v.cancelada) falla('Esa venta ya estaba cancelada');
  if (v.apartado_id) falla(`Esta venta es la entrega del apartado #${v.apartado_id}; no se puede cancelar`);
  if (v.prestamo_id) falla(`Esta venta es del préstamo #${v.prestamo_id}; no se puede cancelar`);
  if (v.tipo === 'adeudo' && v.total < 0) falla('Esa es una devolución abonada a la cuenta; no se puede cancelar');
  if (v.credito_devolucion > 0) falla('Esta venta es parte de un cambio; no se puede cancelar');
  if (db.prepare('SELECT 1 FROM devoluciones WHERE venta_id=?').get(v.id)) falla('Esta venta ya tiene cambios o devoluciones; no se puede cancelar');
  db.transaction(() => {
    db.prepare(`UPDATE ventas SET cancelada=1, cancelada_fecha=datetime('now','localtime') WHERE id=?`).run(v.id);
    const items = db.prepare('SELECT * FROM venta_items WHERE venta_id=? AND variante_id IS NOT NULL').all(v.id);
    for (const it of items) {
      db.prepare('UPDATE variantes SET existencia = existencia + ? WHERE id=?').run(it.cantidad, it.variante_id);
      db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, referencia) VALUES (?, 'cancelacion', ?, ?)`)
        .run(it.variante_id, it.cantidad, 'Cancelación venta #' + v.id);
    }
  })();
  return obtenerVenta(v.id);
}));

// =====================================================================
// APARTADOS
// =====================================================================
// El cliente deja un anticipo; los pares salen del inventario disponible
// (para que no se vendan a otra persona) y se entregan cuando termina de pagar.
// Al entregar se genera una venta de contado ligada al apartado (cuenta como
// venta ese día, pero el dinero ya entró en la caja con cada pago).
// Si se cancela, los pares regresan al inventario y se devuelve lo que se decida.
const DIAS_APARTADO = 30;
const SQL_PAGADO = `ROUND(
    COALESCE((SELECT SUM(CASE WHEN tipo='pago' THEN monto ELSE -monto END) FROM apartado_pagos
              WHERE apartado_id = a.id AND cancelado = 0), 0), 2)`;

function obtenerApartado(id) {
  const a = db.prepare(`
    SELECT a.*, ${SQL_PAGADO} AS pagado, c.nombre AS cliente, c.telefono AS cliente_tel
    FROM apartados a JOIN clientes c ON c.id = a.cliente_id WHERE a.id = ?
  `).get(id);
  if (!a) return null;
  a.items = db.prepare('SELECT * FROM apartado_items WHERE apartado_id=? ORDER BY id').all(id);
  a.pagos = db.prepare('SELECT * FROM apartado_pagos WHERE apartado_id=? ORDER BY fecha, id').all(id);
  a.resta = a.estado === 'activo' ? r2(a.total - a.pagado) : 0;
  return a;
}
function apartadoActivo(id) {
  const a = obtenerApartado(id);
  if (!a) falla('Apartado no encontrado');
  if (a.estado !== 'activo') falla(`Ese apartado ya está ${a.estado}`);
  return a;
}
function fechaVence(v) {
  v = txt(v);
  if (!v) return db.prepare(`SELECT date('now','localtime','+${DIAS_APARTADO} day') d`).get().d;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) falla('Fecha límite no válida');
  return v;
}

app.get('/api/apartados', h((req) => {
  const estado = ['activo', 'entregado', 'cancelado'].includes(req.query.estado) ? req.query.estado : null;
  const cliente = req.query.cliente_id ? parseInt(req.query.cliente_id, 10) : null;
  const q = `%${txt(req.query.q)}%`;
  return db.prepare(`
    SELECT a.id, a.fecha, a.total, a.vence, a.estado, a.usuario, a.cerrado, a.cerro, a.devuelto, a.venta_id,
      c.id AS cliente_id, c.nombre AS cliente, c.telefono AS cliente_tel, ${SQL_PAGADO} AS pagado,
      CAST(julianday(a.vence) - julianday(date('now','localtime')) AS INTEGER) AS dias,
      (SELECT GROUP_CONCAT(descripcion || CASE WHEN talla<>'' THEN ' talla ' || talla ELSE '' END ||
              CASE WHEN cantidad>1 THEN ' x' || cantidad ELSE '' END, ', ')
       FROM apartado_items WHERE apartado_id=a.id) AS articulos
    FROM apartados a JOIN clientes c ON c.id = a.cliente_id
    WHERE (? IS NULL OR a.estado = ?) AND (? IS NULL OR a.cliente_id = ?)
      AND (c.nombre LIKE ? OR c.telefono LIKE ? OR CAST(a.id AS TEXT) = ?)
    ORDER BY CASE a.estado WHEN 'activo' THEN 0 ELSE 1 END,
             CASE WHEN a.estado='activo' THEN a.vence END, a.fecha DESC
    LIMIT 300
  `).all(estado, estado, cliente, cliente, q, q, txt(req.query.q)).map((a) => ({ ...a, resta: a.estado === 'activo' ? r2(a.total - a.pagado) : 0 }));
}));

app.get('/api/apartados/:id', h((req) => {
  const a = obtenerApartado(req.params.id);
  if (!a) falla('Apartado no encontrado');
  return a;
}));

app.post('/api/apartados', h((req) => {
  const b = req.body;
  const clienteId = parseInt(b.cliente_id, 10);
  const metodo = METODOS.includes(b.metodo) ? b.metodo : 'efectivo';
  const items = Array.isArray(b.items) ? b.items : [];
  const esEncargado = req.usuario && req.usuario.rol === 'encargado';
  if (!clienteId) falla('Para apartar elige a qué cliente');
  if (!db.prepare('SELECT 1 FROM clientes WHERE id=? AND activo=1').get(clienteId)) falla('Cliente no encontrado');
  if (!items.length) falla('El apartado no tiene artículos');
  const vence = fechaVence(b.vence);
  if (vence < db.prepare(`SELECT date('now','localtime') d`).get().d) falla('La fecha límite ya pasó');
  const id = db.transaction(() => {
    const { lineas, subtotal, descuento, total } = armarLineas(items, b.descuento, esEncargado);
    const anticipo = r2(b.anticipo);
    if (!(anticipo > 0)) falla('Escribe cuánto deja de anticipo');
    if (anticipo > total) falla('El anticipo es mayor al total');
    const a = db.prepare(`
      INSERT INTO apartados (cliente_id, subtotal, descuento, total, vence, notas) VALUES (?,?,?,?,?,?)
    `).run(clienteId, subtotal, descuento, total, vence, txt(b.notas));
    const apId = a.lastInsertRowid;
    const insItem = db.prepare(`
      INSERT INTO apartado_items (apartado_id, variante_id, descripcion, talla, cantidad, precio, importe) VALUES (?,?,?,?,?,?,?)
    `);
    for (const l of lineas) {
      insItem.run(apId, l.varianteId, l.descripcion, l.talla, l.cantidad, l.precio, l.importe);
      if (l.varianteId) {
        db.prepare('UPDATE variantes SET existencia = existencia - ? WHERE id=?').run(l.cantidad, l.varianteId);
        db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, referencia) VALUES (?, 'apartado', ?, ?)`)
          .run(l.varianteId, -l.cantidad, 'Apartado #' + apId);
      }
    }
    db.prepare(`INSERT INTO apartado_pagos (apartado_id, tipo, monto, metodo, notas) VALUES (?, 'pago', ?, ?, 'Anticipo')`)
      .run(apId, anticipo, metodo);
    return apId;
  })();
  return obtenerApartado(id);
}));

// Abono a un apartado
app.post('/api/apartados/:id/pagos', h((req) => {
  const a = apartadoActivo(req.params.id);
  const monto = r2(req.body.monto);
  const metodo = METODOS.includes(req.body.metodo) ? req.body.metodo : 'efectivo';
  if (!(monto > 0)) falla('El abono debe ser mayor a cero');
  if (monto > a.resta + 0.009) falla(`El abono (${'$' + monto.toFixed(2)}) es mayor a lo que resta (${'$' + a.resta.toFixed(2)})`);
  const r = db.prepare(`INSERT INTO apartado_pagos (apartado_id, tipo, monto, metodo, notas) VALUES (?, 'pago', ?, ?, ?)`)
    .run(a.id, monto, metodo, txt(req.body.notas));
  return { ...obtenerApartado(a.id), pago_id: r.lastInsertRowid };
}));

// Cancelar un pago capturado por error (solo encargados)
app.post('/api/apartados/pagos/:id/cancelar', h((req) => {
  const p = db.prepare('SELECT * FROM apartado_pagos WHERE id=?').get(req.params.id);
  if (!p) falla('Pago no encontrado');
  if (p.cancelado) falla('Ese pago ya estaba cancelado');
  if (p.tipo !== 'pago') falla('Las devoluciones no se pueden cancelar');
  apartadoActivo(p.apartado_id);
  db.prepare('UPDATE apartado_pagos SET cancelado=1 WHERE id=?').run(p.id);
  return obtenerApartado(p.apartado_id);
}));

// Cambiar la fecha límite (solo encargados)
app.post('/api/apartados/:id/vence', h((req) => {
  const a = apartadoActivo(req.params.id);
  const vence = fechaVence(req.body.vence);
  db.prepare('UPDATE apartados SET vence=? WHERE id=?').run(vence, a.id);
  return obtenerApartado(a.id);
}));

// Entregar: si falta algo, se cobra en ese momento. Genera la venta.
app.post('/api/apartados/:id/entregar', h((req) => {
  const ventaId = db.transaction(() => {
    const a = apartadoActivo(req.params.id);
    const monto = r2(req.body.monto);
    const metodo = METODOS.includes(req.body.metodo) ? req.body.metodo : 'efectivo';
    if (monto < 0) falla('El pago no puede ser negativo');
    if (monto > a.resta + 0.009) falla(`El pago es mayor a lo que resta ($${a.resta.toFixed(2)})`);
    if (monto > 0) {
      db.prepare(`INSERT INTO apartado_pagos (apartado_id, tipo, monto, metodo, notas) VALUES (?, 'pago', ?, ?, 'Liquidación al entregar')`)
        .run(a.id, monto, metodo);
    }
    const falta = r2(a.resta - monto);
    if (falta > 0.009) falla(`Todavía faltan $${falta.toFixed(2)} para poder entregar`);
    const ultimo = db.prepare(`SELECT metodo FROM apartado_pagos WHERE apartado_id=? AND tipo='pago' AND cancelado=0 ORDER BY id DESC LIMIT 1`).get(a.id);
    const v = db.prepare(`
      INSERT INTO ventas (tipo, cliente_id, subtotal, descuento, total, pago_inicial, metodo, notas, apartado_id)
      VALUES ('contado', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(a.cliente_id, a.subtotal, a.descuento, a.total, a.total, ultimo ? ultimo.metodo : 'efectivo', `Entrega del apartado #${a.id}`, a.id);
    const vid = v.lastInsertRowid;
    const insItem = db.prepare(`
      INSERT INTO venta_items (venta_id, variante_id, descripcion, talla, cantidad, precio, importe) VALUES (?,?,?,?,?,?,?)
    `);
    // El inventario ya se descontó al apartar
    for (const i of a.items) insItem.run(vid, i.variante_id, i.descripcion, i.talla, i.cantidad, i.precio, i.importe);
    db.prepare(`UPDATE apartados SET estado='entregado', venta_id=?, cerrado=datetime('now','localtime'), cerro=? WHERE id=?`)
      .run(vid, req.usuario ? req.usuario.nombre : null, a.id);
    return vid;
  })();
  return { apartado: obtenerApartado(db.prepare('SELECT apartado_id FROM ventas WHERE id=?').get(ventaId).apartado_id), venta: obtenerVenta(ventaId) };
}));

// Cancelar (solo encargados): los pares regresan al inventario y se devuelve lo indicado
app.post('/api/apartados/:id/cancelar', h((req) => {
  db.transaction(() => {
    const a = apartadoActivo(req.params.id);
    const devolver = r2(req.body.devolver);
    const metodo = METODOS.includes(req.body.metodo) ? req.body.metodo : 'efectivo';
    if (devolver < 0) falla('La devolución no puede ser negativa');
    if (devolver > a.pagado + 0.009) falla(`No se puede devolver más de lo que pagó ($${a.pagado.toFixed(2)})`);
    for (const i of a.items) {
      if (!i.variante_id) continue;
      db.prepare('UPDATE variantes SET existencia = existencia + ? WHERE id=?').run(i.cantidad, i.variante_id);
      db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, referencia) VALUES (?, 'apartado-cancelado', ?, ?)`)
        .run(i.variante_id, i.cantidad, 'Cancelación apartado #' + a.id);
    }
    if (devolver > 0) {
      db.prepare(`INSERT INTO apartado_pagos (apartado_id, tipo, monto, metodo, notas) VALUES (?, 'devolucion', ?, ?, ?)`)
        .run(a.id, devolver, metodo, txt(req.body.notas) || 'Devolución al cancelar');
    }
    db.prepare(`UPDATE apartados SET estado='cancelado', devuelto=?, cerrado=datetime('now','localtime'), cerro=?,
                notas=CASE WHEN ?<>'' THEN TRIM(notas || ' · ' || ?, ' ·') ELSE notas END WHERE id=?`)
      .run(devolver, req.usuario ? req.usuario.nombre : null, txt(req.body.motivo), txt(req.body.motivo), a.id);
  })();
  return obtenerApartado(req.params.id);
}));

// =====================================================================
// CAMBIOS Y DEVOLUCIONES
// =====================================================================
// Sobre una venta: el cliente regresa pares (vuelven al inventario) y
// opcionalmente se lleva otros (venta nueva). El valor de lo que regresa
// paga primero lo nuevo; si sobra, se le devuelve dinero o se abona a su
// cuenta; si falta, paga la diferencia ahora o se le fía.
const vendidoDe = db.prepare(`
  SELECT i.*, COALESCE((SELECT SUM(d.cantidad) FROM devolucion_items d WHERE d.venta_item_id = i.id), 0) AS devuelto
  FROM venta_items i WHERE i.venta_id = ? ORDER BY i.id`);

function obtenerDevolucion(id) {
  const d = db.prepare(`
    SELECT d.*, c.nombre AS cliente, c.telefono AS cliente_tel, v.fecha AS venta_fecha
    FROM devoluciones d JOIN ventas v ON v.id = d.venta_id LEFT JOIN clientes c ON c.id = d.cliente_id WHERE d.id = ?`).get(id);
  if (!d) return null;
  d.regresa = db.prepare('SELECT * FROM devolucion_items WHERE devolucion_id=? ORDER BY id').all(id);
  d.lleva = d.venta_nueva_id ? db.prepare('SELECT * FROM venta_items WHERE venta_id=? ORDER BY id').all(d.venta_nueva_id) : [];
  d.venta_nueva = d.venta_nueva_id ? db.prepare('SELECT id, tipo, total, pago_inicial, metodo, recibido, credito_devolucion FROM ventas WHERE id=?').get(d.venta_nueva_id) : null;
  if (d.cliente_id) d.saldo_cliente = saldoCliente(d.cliente_id);
  return d;
}

app.get('/api/devoluciones/:id', h((req) => {
  const d = obtenerDevolucion(req.params.id);
  if (!d) falla('Cambio no encontrado');
  return d;
}));

app.post('/api/ventas/:id/devolucion', h((req) => {
  const b = req.body;
  const esEncargado = req.usuario && req.usuario.rol === 'encargado';
  const id = db.transaction(() => {
    const v = db.prepare('SELECT * FROM ventas WHERE id=?').get(req.params.id);
    if (!v) falla('Venta no encontrada');
    if (v.cancelada) falla('Esa venta está cancelada');
    if (!['contado', 'credito'].includes(v.tipo)) falla('Esa nota no es una venta');
    if (v.prestamo_id) falla('Esa venta es de un préstamo; los regresos se manejan desde el préstamo');
    const vendidos = new Map(vendidoDe.all(v.id).map((i) => [i.id, i]));
    const factor = v.subtotal > 0 ? v.total / v.subtotal : 1;   // reparte el descuento de la venta
    const regresa = [];
    for (const r of Array.isArray(b.regresa) ? b.regresa : []) {
      const cant = parseInt(r.cantidad, 10);
      if (!cant) continue;
      const it = vendidos.get(parseInt(r.venta_item_id, 10));
      if (!it) falla('Un artículo no es de esta venta');
      if (cant < 0 || cant > it.cantidad - it.devuelto) falla(`De ${it.descripcion} solo puede regresar ${it.cantidad - it.devuelto}`);
      regresa.push({ it, cant, importe: r2(it.precio * factor * cant) });
    }
    if (!regresa.length) falla('Elige qué pares regresa el cliente');
    const valor = r2(regresa.reduce((s, x) => s + x.importe, 0));

    const d = db.prepare('INSERT INTO devoluciones (venta_id, cliente_id, valor, notas) VALUES (?,?,?,?)')
      .run(v.id, v.cliente_id, valor, txt(b.notas));
    const devId = d.lastInsertRowid;
    // 1) Lo que regresa vuelve al inventario
    for (const x of regresa) {
      db.prepare(`INSERT INTO devolucion_items (devolucion_id, venta_item_id, variante_id, descripcion, talla, cantidad, importe) VALUES (?,?,?,?,?,?,?)`)
        .run(devId, x.it.id, x.it.variante_id, x.it.descripcion, x.it.talla, x.cant, x.importe);
      if (x.it.variante_id) {
        db.prepare('UPDATE variantes SET existencia = existencia + ? WHERE id=?').run(x.cant, x.it.variante_id);
        db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, referencia) VALUES (?, 'devolucion', ?, ?)`)
          .run(x.it.variante_id, x.cant, `Cambio #${devId} (venta #${v.id})`);
      }
    }
    // 2) Lo que se lleva (venta nueva)
    const nuevosItems = Array.isArray(b.items) ? b.items : [];
    let nuevos = 0, ventaNueva = null, cobrado = 0;
    if (nuevosItems.length) {
      const L = armarLineas(nuevosItems, b.descuento, esEncargado);
      nuevos = L.total;
      const aplicado = r2(Math.min(valor, nuevos));
      const dif = r2(nuevos - valor);
      const fiar = dif > 0.009 && b.pago === 'cuenta';
      if (fiar && !v.cliente_id) falla('Para fiar la diferencia, la venta original debe tener cliente');
      const metodo = METODOS.includes(b.metodo) ? b.metodo : 'efectivo';
      let recibido = null;
      if (dif > 0.009 && !fiar && metodo === 'efectivo' && b.recibido !== null && b.recibido !== undefined && b.recibido !== '') {
        recibido = r2(b.recibido);
        if (recibido < dif) falla('Lo que recibe es menor a la diferencia');
      }
      const nv = db.prepare(`
        INSERT INTO ventas (tipo, cliente_id, subtotal, descuento, total, pago_inicial, metodo, notas, recibido, credito_devolucion)
        VALUES (?,?,?,?,?,?,?,?,?,?)
      `).run(fiar ? 'credito' : 'contado', v.cliente_id, L.subtotal, L.descuento, nuevos, fiar ? aplicado : nuevos, metodo,
        `Cambio #${devId} de la venta #${v.id}`, recibido, aplicado);
      ventaNueva = nv.lastInsertRowid;
      const insItem = db.prepare('INSERT INTO venta_items (venta_id, variante_id, descripcion, talla, cantidad, precio, importe) VALUES (?,?,?,?,?,?,?)');
      for (const l of L.lineas) {
        insItem.run(ventaNueva, l.varianteId, l.descripcion, l.talla, l.cantidad, l.precio, l.importe);
        if (l.varianteId) {
          db.prepare('UPDATE variantes SET existencia = existencia - ? WHERE id=?').run(l.cantidad, l.varianteId);
          db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, referencia) VALUES (?, 'venta', ?, ?)`)
            .run(l.varianteId, -l.cantidad, `Venta #${ventaNueva} (cambio #${devId})`);
        }
      }
      if (dif > 0.009 && !fiar) cobrado = dif;
    }
    // 3) Si sobra a favor del cliente: dinero o abono a su cuenta
    const favor = r2(valor - nuevos);
    let reembolso = 0, reembolsoMetodo = null, aCuenta = 0;
    if (favor > 0.009) {
      if (!esEncargado) falla(`Devolver dinero solo lo puede hacer ${nombresEncargados()}`);
      if (b.favor === 'cuenta') {
        if (!v.cliente_id) falla('Esa venta no tiene cliente para abonarle a su cuenta');
        aCuenta = favor;
        const nota = `Devolución (cambio #${devId}, venta #${v.id})`;
        const a = db.prepare(`INSERT INTO ventas (tipo, cliente_id, subtotal, total, pago_inicial, notas) VALUES ('adeudo', ?, ?, ?, 0, ?)`)
          .run(v.cliente_id, -favor, -favor, nota);
        db.prepare(`INSERT INTO venta_items (venta_id, descripcion, cantidad, precio, importe) VALUES (?,?,1,?,?)`).run(a.lastInsertRowid, nota, -favor, -favor);
      } else {
        reembolso = favor;
        reembolsoMetodo = METODOS.includes(b.favor) ? b.favor : 'efectivo';
      }
    }
    db.prepare(`UPDATE devoluciones SET nuevos=?, venta_nueva_id=?, reembolso=?, reembolso_metodo=?, a_cuenta=?, cobrado=? WHERE id=?`)
      .run(nuevos, ventaNueva, reembolso, reembolsoMetodo, aCuenta, cobrado, devId);
    return devId;
  })();
  return obtenerDevolucion(id);
}));

// =====================================================================
// PRÉSTAMOS A OTRAS TIENDAS
// =====================================================================
// Se prestan pares (salen del inventario disponible). Después, por cada par:
// regresa (vuelve al inventario) o se paga al precio acordado (venta de
// contado, o a su cuenta como fiado). Solo encargados.
const SQL_PREST_PEND = `(SELECT COALESCE(SUM(cantidad - regresados - pagados),0) FROM prestamo_items WHERE prestamo_id = p.id)`;
function obtenerPrestamo(id) {
  const p = db.prepare(`
    SELECT p.*, c.nombre AS cliente, c.telefono AS cliente_tel, ${SQL_PREST_PEND} AS pendientes
    FROM prestamos p JOIN clientes c ON c.id = p.cliente_id WHERE p.id = ?`).get(id);
  if (!p) return null;
  p.items = db.prepare('SELECT *, cantidad - regresados - pagados AS pendientes FROM prestamo_items WHERE prestamo_id=? ORDER BY id').all(id);
  p.movs = db.prepare('SELECT * FROM prestamo_movs WHERE prestamo_id=? ORDER BY fecha, id').all(id);
  p.valor_pendiente = r2(p.items.reduce((s, i) => s + i.pendientes * i.precio, 0));
  return p;
}

app.get('/api/prestamos', h((req) => {
  const estado = ['abierto', 'cerrado'].includes(req.query.estado) ? req.query.estado : null;
  const cliente = req.query.cliente_id ? parseInt(req.query.cliente_id, 10) : null;
  return db.prepare(`
    SELECT p.id, p.fecha, p.estado, p.usuario, p.cerrado, c.id AS cliente_id, c.nombre AS cliente, c.telefono AS cliente_tel,
      ${SQL_PREST_PEND} AS pendientes,
      (SELECT COALESCE(SUM(cantidad),0) FROM prestamo_items WHERE prestamo_id=p.id) AS pares,
      (SELECT ROUND(COALESCE(SUM((cantidad - regresados - pagados) * precio),0),2) FROM prestamo_items WHERE prestamo_id=p.id) AS valor_pendiente,
      CAST(julianday(date('now','localtime')) - julianday(date(p.fecha)) AS INTEGER) AS dias,
      (SELECT GROUP_CONCAT(descripcion || ' talla ' || talla || CASE WHEN cantidad>1 THEN ' x' || cantidad ELSE '' END, ', ')
       FROM prestamo_items WHERE prestamo_id=p.id) AS articulos
    FROM prestamos p JOIN clientes c ON c.id = p.cliente_id
    WHERE (? IS NULL OR p.estado = ?) AND (? IS NULL OR p.cliente_id = ?)
    ORDER BY CASE p.estado WHEN 'abierto' THEN 0 ELSE 1 END, p.fecha ${estado === 'abierto' ? 'ASC' : 'DESC'}
    LIMIT 300
  `).all(estado, estado, cliente, cliente);
}));

app.get('/api/prestamos/:id', h((req) => {
  const p = obtenerPrestamo(req.params.id);
  if (!p) falla('Préstamo no encontrado');
  return p;
}));

app.post('/api/prestamos', h((req) => {
  const b = req.body;
  const clienteId = parseInt(b.cliente_id, 10);
  if (!clienteId || !db.prepare('SELECT 1 FROM clientes WHERE id=? AND activo=1').get(clienteId)) falla('Elige a quién se le prestan');
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.some((i) => !i.variante_id)) falla('Solo se pueden prestar pares del inventario');
  const id = db.transaction(() => {
    const { lineas } = armarLineas(items, 0, true);
    const r = db.prepare('INSERT INTO prestamos (cliente_id, notas) VALUES (?,?)').run(clienteId, txt(b.notas));
    const pid = r.lastInsertRowid;
    const ins = db.prepare('INSERT INTO prestamo_items (prestamo_id, variante_id, descripcion, talla, cantidad, precio) VALUES (?,?,?,?,?,?)');
    for (const l of lineas) {
      ins.run(pid, l.varianteId, l.descripcion, l.talla, l.cantidad, l.precio);
      db.prepare('UPDATE variantes SET existencia = existencia - ? WHERE id=?').run(l.cantidad, l.varianteId);
      db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, referencia) VALUES (?, 'prestamo', ?, ?)`)
        .run(l.varianteId, -l.cantidad, 'Préstamo #' + pid);
    }
    const pares = lineas.reduce((s, l) => s + l.cantidad, 0);
    db.prepare('INSERT INTO prestamo_movs (prestamo_id, detalle) VALUES (?,?)').run(pid, `Se prestaron ${pares} ${pares === 1 ? 'par' : 'pares'}`);
    return pid;
  })();
  return obtenerPrestamo(id);
}));

app.post('/api/prestamos/:id/resolver', h((req) => {
  const b = req.body;
  const out = db.transaction(() => {
    const p = obtenerPrestamo(req.params.id);
    if (!p) falla('Préstamo no encontrado');
    if (p.estado !== 'abierto') falla('Ese préstamo ya está cerrado');
    const items = new Map(p.items.map((i) => [i.id, i]));
    const regresa = [], paga = [];
    for (const l of Array.isArray(b.lineas) ? b.lineas : []) {
      const it = items.get(parseInt(l.item_id, 10));
      if (!it) falla('Un par no es de este préstamo');
      const rg = parseInt(l.regresa, 10) || 0, pg = parseInt(l.paga, 10) || 0;
      if (rg < 0 || pg < 0) falla('Cantidad no válida');
      if (rg + pg > it.pendientes) falla(`De ${it.descripcion} talla ${it.talla} solo quedan ${it.pendientes} pendientes`);
      if (rg) regresa.push({ it, n: rg });
      if (pg) paga.push({ it, n: pg });
    }
    if (!regresa.length && !paga.length) falla('No marcaste ningún par');
    const partes = [];
    for (const { it, n } of regresa) {
      db.prepare('UPDATE prestamo_items SET regresados = regresados + ? WHERE id=?').run(n, it.id);
      db.prepare('UPDATE variantes SET existencia = existencia + ? WHERE id=?').run(n, it.variante_id);
      db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, referencia) VALUES (?, 'prestamo-regreso', ?, ?)`)
        .run(it.variante_id, n, 'Regreso préstamo #' + p.id);
    }
    if (regresa.length) { const n = regresa.reduce((s, x) => s + x.n, 0); partes.push(`Regresó ${n} ${n === 1 ? 'par' : 'pares'}`); }
    let ventaId = null;
    if (paga.length) {
      const fiar = b.forma === 'cuenta';
      const metodo = METODOS.includes(b.metodo) ? b.metodo : 'efectivo';
      const total = r2(paga.reduce((s, x) => s + x.n * x.it.precio, 0));
      const v = db.prepare(`
        INSERT INTO ventas (tipo, cliente_id, subtotal, total, pago_inicial, metodo, notas, prestamo_id) VALUES (?,?,?,?,?,?,?,?)
      `).run(fiar ? 'credito' : 'contado', p.cliente_id, total, total, fiar ? 0 : total, metodo, `Préstamo #${p.id}`, p.id);
      ventaId = v.lastInsertRowid;
      const ins = db.prepare('INSERT INTO venta_items (venta_id, variante_id, descripcion, talla, cantidad, precio, importe) VALUES (?,?,?,?,?,?,?)');
      for (const { it, n } of paga) {
        ins.run(ventaId, it.variante_id, it.descripcion, it.talla, n, it.precio, r2(n * it.precio));   // el inventario ya salió al prestar
        db.prepare('UPDATE prestamo_items SET pagados = pagados + ? WHERE id=?').run(n, it.id);
      }
      const n = paga.reduce((s, x) => s + x.n, 0);
      partes.push(`${fiar ? 'Se cargaron a su cuenta' : 'Pagó'} ${n} ${n === 1 ? 'par' : 'pares'} (${'$' + total.toFixed(2)}${fiar ? '' : ', ' + metodo})`);
    }
    db.prepare('INSERT INTO prestamo_movs (prestamo_id, detalle, venta_id) VALUES (?,?,?)').run(p.id, partes.join(' · '), ventaId);
    const quedan = db.prepare(`SELECT COALESCE(SUM(cantidad - regresados - pagados),0) n FROM prestamo_items WHERE prestamo_id=?`).get(p.id).n;
    if (!quedan) db.prepare(`UPDATE prestamos SET estado='cerrado', cerrado=datetime('now','localtime') WHERE id=?`).run(p.id);
    return { ventaId };
  })();
  return { prestamo: obtenerPrestamo(req.params.id), venta: out.ventaId ? obtenerVenta(out.ventaId) : null };
}));

// =====================================================================
// GASTOS / SALIDAS DE CAJA
// =====================================================================
app.post('/api/gastos', h((req) => {
  const concepto = txt(req.body.concepto);
  const monto = r2(req.body.monto);
  if (!concepto) falla('Escribe el concepto del gasto');
  if (monto <= 0) falla('El monto debe ser mayor a cero');
  const fecha = fechaValida(req.body.fecha);
  const r = db.prepare(`INSERT INTO gastos (fecha, concepto, monto) VALUES (COALESCE(?, datetime('now','localtime')), ?, ?)`)
    .run(fecha, concepto, monto);
  return { id: r.lastInsertRowid };
}));

app.post('/api/gastos/:id/cancelar', h((req) => {
  const r = db.prepare('UPDATE gastos SET cancelado=1 WHERE id=? AND cancelado=0').run(req.params.id);
  if (!r.changes) falla('Gasto no encontrado o ya cancelado');
  return { ok: true };
}));

// =====================================================================
// CORTE DEL DÍA
// =====================================================================
app.get('/api/corte', h((req) => {
  const fecha = txt(req.query.fecha) || db.prepare(`SELECT date('now','localtime') d`).get().d;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) falla('Fecha no válida');
  const porMetodo = () => Object.fromEntries(METODOS.map((m) => [m, 0]));
  const entradas = { contado: porMetodo(), enganches: porMetodo(), abonos: porMetodo(), apartados: porMetodo(), devoluciones: porMetodo() };

  const ventas = db.prepare(`
    SELECT v.*, c.nombre AS cliente FROM ventas v LEFT JOIN clientes c ON c.id=v.cliente_id
    WHERE date(v.fecha)=? AND v.tipo IN ('contado','credito') ORDER BY v.fecha
  `).all(fecha);
  const itemsStmt = db.prepare('SELECT descripcion, talla, cantidad, importe FROM venta_items WHERE venta_id=?');
  let ventaCredito = 0, ventaContado = 0, piezas = 0, canceladas = 0;
  for (const v of ventas) {
    v.items = itemsStmt.all(v.id);
    if (v.cancelada) { canceladas++; continue; }
    piezas += v.items.reduce((s, i) => s + i.cantidad, 0);
    // La entrega de un apartado cuenta como venta, pero su dinero ya entró con los pagos del apartado
    // En un cambio, lo que se paga con el valor de lo regresado (credito_devolucion) no es dinero nuevo
    if (v.tipo === 'contado') { ventaContado += v.total; if (!v.apartado_id) entradas.contado[v.metodo] += v.total - v.credito_devolucion; }
    else { ventaCredito += v.total; entradas.enganches[v.metodo] += v.pago_inicial - v.credito_devolucion; }
  }
  const abonos = db.prepare(`
    SELECT a.*, c.nombre AS cliente FROM abonos a JOIN clientes c ON c.id=a.cliente_id
    WHERE date(a.fecha)=? ORDER BY a.fecha
  `).all(fecha);
  for (const a of abonos) if (!a.cancelado) entradas.abonos[a.metodo] += a.monto;
  const pagosApartados = db.prepare(`
    SELECT p.*, a.cliente_id, c.nombre AS cliente FROM apartado_pagos p
    JOIN apartados a ON a.id=p.apartado_id JOIN clientes c ON c.id=a.cliente_id
    WHERE date(p.fecha)=? ORDER BY p.fecha
  `).all(fecha);
  for (const p of pagosApartados) if (!p.cancelado) entradas.apartados[p.metodo] += p.tipo === 'pago' ? p.monto : -p.monto;
  const devoluciones = db.prepare(`
    SELECT d.*, c.nombre AS cliente,
      (SELECT GROUP_CONCAT(descripcion || CASE WHEN talla<>'' THEN ' talla ' || talla ELSE '' END, ', ') FROM devolucion_items WHERE devolucion_id=d.id) AS regresa
    FROM devoluciones d LEFT JOIN clientes c ON c.id=d.cliente_id WHERE date(d.fecha)=? ORDER BY d.fecha
  `).all(fecha);
  for (const d of devoluciones) if (d.reembolso > 0) entradas.devoluciones[d.reembolso_metodo] -= d.reembolso;
  const valorDevuelto = devoluciones.reduce((s, d) => s + d.valor, 0);
  const gastos = db.prepare(`SELECT * FROM gastos WHERE date(fecha)=? ORDER BY fecha`).all(fecha);
  const totalGastos = gastos.filter((g) => !g.cancelado).reduce((s, g) => s + g.monto, 0);

  const totalPorMetodo = porMetodo();
  for (const grupo of Object.values(entradas)) for (const m of METODOS) totalPorMetodo[m] += grupo[m];
  for (const g of Object.values(entradas)) for (const m of METODOS) g[m] = r2(g[m]);
  for (const m of METODOS) totalPorMetodo[m] = r2(totalPorMetodo[m]);

  const caja = db.prepare('SELECT fondo, contado, usuario, abierta, abrio, cerrada, cerro FROM cajas WHERE fecha=?').get(fecha) || { fondo: 0, contado: null, usuario: null };
  const efectivoMovs = r2(totalPorMetodo.efectivo - totalGastos);
  const esperado = r2(caja.fondo + efectivoMovs);

  return {
    fecha,
    caja: {
      fondo: r2(caja.fondo),
      contado: caja.contado === null ? null : r2(caja.contado),
      esperado,
      diferencia: caja.contado === null ? null : r2(caja.contado - esperado),
      usuario: caja.usuario,
      abierta: caja.abierta || null, abrio: caja.abrio || null,
      cerrada: caja.cerrada || null, cerro: caja.cerro || null,
    },
    resumen: {
      venta_contado: r2(ventaContado),
      venta_credito: r2(ventaCredito),
      venta_total: r2(ventaContado + ventaCredito),
      piezas, canceladas, devuelto: r2(valorDevuelto),
      gastos: r2(totalGastos),
      entradas, total_por_metodo: totalPorMetodo,
      ingreso_total: r2(METODOS.reduce((s, m) => s + totalPorMetodo[m], 0)),
      efectivo_en_caja: efectivoMovs,
    },
    ventas, abonos, gastos, apartados: pagosApartados, devoluciones,
  };
}));

// Fondo de caja (al abrir) y efectivo contado (al cerrar) de un día
app.post('/api/corte/caja', h((req) => {
  const fecha = txt(req.body.fecha) || db.prepare(`SELECT date('now','localtime') d`).get().d;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) falla('Fecha no válida');
  const actual = db.prepare('SELECT fondo, contado FROM cajas WHERE fecha=?').get(fecha) || { fondo: 0, contado: null };
  let { fondo, contado } = actual;
  if ('fondo' in req.body) {
    fondo = r2(req.body.fondo);
    if (!(fondo >= 0)) falla('El fondo no puede ser negativo');
  }
  if ('contado' in req.body) {
    contado = req.body.contado === null || req.body.contado === '' ? null : r2(req.body.contado);
    if (contado !== null && !(contado >= 0)) falla('El efectivo contado no puede ser negativo');
  }
  db.prepare(`
    INSERT INTO cajas (fecha, fondo, contado) VALUES (?,?,?)
    ON CONFLICT(fecha) DO UPDATE SET fondo=excluded.fondo, contado=excluded.contado, actualizado=datetime('now','localtime')
  `).run(fecha, fondo, contado);
  const quien = req.usuario ? req.usuario.nombre : null;
  if ('fondo' in req.body) {
    db.prepare(`UPDATE cajas SET abierta=COALESCE(abierta, datetime('now','localtime')), abrio=COALESCE(abrio, ?) WHERE fecha=?`).run(quien, fecha);
  }
  if ('contado' in req.body) {
    db.prepare(`UPDATE cajas SET cerrada=CASE WHEN contado IS NULL THEN NULL ELSE datetime('now','localtime') END,
                                 cerro=CASE WHEN contado IS NULL THEN NULL ELSE ? END WHERE fecha=?`).run(quien, fecha);
  }
  if ('contado' in req.body && contado !== null) respaldoAlCerrar();
  return { fecha, fondo, contado };
}));

// Al cerrar la caja se rehace el respaldo del día (ya con las ventas) y se sube a Drive
function respaldoAlCerrar() {
  respaldar().then((r) => drive.subir(r)).catch((e) => console.error('Error al respaldar al cerrar caja:', e.message));
}

// =====================================================================
// REPORTES
// =====================================================================
app.get('/api/reportes', h((req) => {
  const desde = txt(req.query.desde) || '0000-01-01';
  const hasta = txt(req.query.hasta) || '9999-12-31';
  const totales = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN tipo='contado' THEN total END),0) AS contado,
      COALESCE(SUM(CASE WHEN tipo='credito' THEN total END),0) AS credito,
      COUNT(*) AS num_ventas
    FROM ventas WHERE cancelada=0 AND tipo IN ('contado','credito') AND date(fecha) BETWEEN ? AND ?
  `).get(desde, hasta);
  totales.abonos = db.prepare(`SELECT COALESCE(SUM(monto),0) t FROM abonos WHERE cancelado=0 AND date(fecha) BETWEEN ? AND ?`).get(desde, hasta).t;
  totales.gastos = db.prepare(`SELECT COALESCE(SUM(monto),0) t FROM gastos WHERE cancelado=0 AND date(fecha) BETWEEN ? AND ?`).get(desde, hasta).t;
  const g = db.prepare(`
    SELECT COALESCE(SUM(i.importe),0) AS venta, COALESCE(SUM(i.cantidad * p.costo),0) AS costo, COALESCE(SUM(i.cantidad),0) AS piezas
    FROM venta_items i JOIN ventas v ON v.id=i.venta_id
    LEFT JOIN variantes va ON va.id=i.variante_id LEFT JOIN productos p ON p.id=va.producto_id
    WHERE v.cancelada=0 AND v.tipo IN ('contado','credito') AND date(v.fecha) BETWEEN ? AND ?
  `).get(desde, hasta);
  totales.piezas = g.piezas;
  totales.costo = r2(g.costo);
  const descuentos = db.prepare(`SELECT COALESCE(SUM(descuento),0) d FROM ventas WHERE cancelada=0 AND tipo IN ('contado','credito') AND date(fecha) BETWEEN ? AND ?`).get(desde, hasta).d;
  const dv = db.prepare(`
    SELECT COALESCE(SUM(di.importe),0) AS valor, COALESCE(SUM(di.cantidad * COALESCE(p.costo,0)),0) AS costo, COALESCE(SUM(di.cantidad),0) AS piezas
    FROM devolucion_items di JOIN devoluciones d ON d.id=di.devolucion_id
    LEFT JOIN variantes va ON va.id=di.variante_id LEFT JOIN productos p ON p.id=va.producto_id
    WHERE date(d.fecha) BETWEEN ? AND ?
  `).get(desde, hasta);
  totales.devoluciones = r2(dv.valor);
  totales.piezas_devueltas = dv.piezas;
  totales.costo = r2(g.costo - dv.costo);
  totales.utilidad = r2(g.venta - descuentos - g.costo - (dv.valor - dv.costo));
  for (const k of ['contado', 'credito', 'abonos', 'gastos']) totales[k] = r2(totales[k]);

  const porDia = db.prepare(`
    SELECT date(fecha) AS dia,
      ROUND(SUM(CASE WHEN tipo='contado' THEN total ELSE 0 END),2) AS contado,
      ROUND(SUM(CASE WHEN tipo='credito' THEN total ELSE 0 END),2) AS credito
    FROM ventas WHERE cancelada=0 AND tipo IN ('contado','credito') AND date(fecha) BETWEEN ? AND ?
    GROUP BY dia ORDER BY dia
  `).all(desde, hasta);
  const top = db.prepare(`
    SELECT i.descripcion, SUM(i.cantidad) AS piezas, ROUND(SUM(i.importe),2) AS importe
    FROM venta_items i JOIN ventas v ON v.id=i.venta_id
    WHERE v.cancelada=0 AND v.tipo IN ('contado','credito') AND date(v.fecha) BETWEEN ? AND ?
    GROUP BY i.descripcion ORDER BY piezas DESC, importe DESC LIMIT 15
  `).all(desde, hasta);
  const tallas = db.prepare(`
    SELECT i.talla, SUM(i.cantidad) AS piezas
    FROM venta_items i JOIN ventas v ON v.id=i.venta_id
    WHERE v.cancelada=0 AND v.tipo IN ('contado','credito') AND i.talla<>'' AND date(v.fecha) BETWEEN ? AND ?
    GROUP BY i.talla ORDER BY piezas DESC LIMIT 15
  `).all(desde, hasta);
  const agotados = db.prepare(`
    SELECT p.id, p.marca, p.modelo, p.color, v.talla, v.existencia
    FROM variantes v JOIN productos p ON p.id=v.producto_id
    WHERE p.activo=1 AND v.existencia <= 0
      AND EXISTS (SELECT 1 FROM movimientos_inv m WHERE m.variante_id=v.id AND m.cantidad>0)
    ORDER BY p.marca, p.modelo, v.talla
  `).all();
  const valorInv = db.prepare(`
    SELECT COALESCE(SUM(v.existencia * p.costo),0) AS costo, COALESCE(SUM(v.existencia * p.precio),0) AS venta, COALESCE(SUM(v.existencia),0) AS piezas
    FROM variantes v JOIN productos p ON p.id=v.producto_id WHERE p.activo=1 AND v.existencia > 0
  `).get();
  return { desde, hasta, totales, porDia, top, tallas, agotados, inventario: { costo: r2(valorInv.costo), venta: r2(valorInv.venta), piezas: valorInv.piezas } };
}));

// =====================================================================
// RESPALDOS
// =====================================================================
app.get('/api/respaldos', h(() => {
  const fs = require('fs');
  const archivos = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort().reverse()
    .map((f) => { const st = fs.statSync(path.join(BACKUP_DIR, f)); return { archivo: f, tamano: st.size, fecha: st.mtime }; });
  return { carpeta: BACKUP_DIR, datos: DATA_DIR, archivos };
}));

app.get('/api/respaldos/drive', async (req, res) => {
  try { res.json(await drive.estado()); } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/respaldos/drive', async (req, res) => {
  try {
    if (!(await drive.configurado())) return res.status(400).json({ error: 'Google Drive todavía no está conectado en esta laptop' });
    const ruta = await respaldar();
    const est = await drive.subir(ruta);
    driveConectado = true;
    if (est.error) return res.status(500).json({ error: 'No se pudo subir: ' + est.error });
    res.json(await drive.estado());
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/respaldos', async (req, res) => {
  try {
    const hora = new Date().toTimeString().slice(0, 5).replace(':', '');
    const destino = await respaldar('manual-' + hora);
    res.json({ archivo: path.basename(destino) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// =====================================================================
// PONER EN CERO (para arrancar de verdad después de las pruebas)
// =====================================================================
// Borra ventas, fiados, abonos, gastos, cajas e historial de inventario.
// Conserva modelos, tallas y precios, pero deja todas las existencias en 0.
// Los clientes se borran solo si se pide. Usuarios y NIPs no se tocan.
// Antes de borrar hace un respaldo (y lo sube a Drive si está conectado).
app.get('/api/sistema/conteo', h(() => {
  const n = (t, w = '') => db.prepare(`SELECT COUNT(*) AS n FROM ${t} ${w}`).get().n;
  return {
    ventas: n('ventas'), abonos: n('abonos'), gastos: n('gastos'), cajas: n('cajas'), apartados: n('apartados'), prestamos: n('prestamos'), devoluciones: n('devoluciones'),
    clientes: n('clientes'), modelos: n('productos'), tallas: n('variantes'),
    piezas: db.prepare('SELECT COALESCE(SUM(existencia),0) AS n FROM variantes').get().n,
  };
}));

app.post('/api/sistema/poner-en-cero', async (req, res) => {
  try {
    if (txt(req.body.confirmacion).toUpperCase() !== 'BORRAR') {
      return res.status(400).json({ error: 'Escribe BORRAR para confirmar' });
    }
    const conClientes = !!req.body.clientes;
    const hora = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
    const respaldo = await respaldar('antes-de-poner-en-cero-' + hora);
    let drive_ok = null;
    if (await drive.configurado()) {
      const est = await drive.subir(respaldo).catch((e) => ({ error: e.message }));
      drive_ok = !est.error;
    }
    setUsuario(req.usuario);
    db.transaction(() => {
      db.exec(`
        DELETE FROM devolucion_items;
        DELETE FROM devoluciones;
        DELETE FROM prestamo_movs;
        DELETE FROM prestamo_items;
        DELETE FROM prestamos;
        DELETE FROM apartado_pagos;
        DELETE FROM apartado_items;
        DELETE FROM apartados;
        DELETE FROM venta_items;
        DELETE FROM ventas;
        DELETE FROM abonos;
        DELETE FROM gastos;
        DELETE FROM cajas;
        DELETE FROM movimientos_inv;
        UPDATE variantes SET existencia = 0;
      `);
      if (conClientes) db.exec('DELETE FROM clientes;');
    })();
    console.log(`Sistema puesto en cero por ${req.usuario.nombre}${conClientes ? ' (con clientes)' : ''}. Respaldo previo: ${respaldo}`);
    res.json({ respaldo: path.basename(respaldo), drive_ok, clientes: conClientes });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo poner en cero: ' + e.message });
  }
});

app.get('/api/respaldos/:archivo', (req, res) => {
  const nombre = path.basename(req.params.archivo);
  if (!nombre.endsWith('.db')) return res.status(400).end();
  res.download(path.join(BACKUP_DIR, nombre));
});

// =====================================================================
// BOTÓN DE PÁNICO
// =====================================================================
app.get('/api/panico/estado', (req, res) => res.json(panico.estado()));
app.post('/api/panico', async (req, res) => {
  try { res.json(await panico.alerta({ quien: req.usuario ? req.usuario.nombre : null, prueba: !!req.body.prueba })); }
  catch (e) { console.error('Pánico:', e.message); res.status(500).json({ error: e.message }); }
});
app.post('/api/panico/foto', async (req, res) => {
  try { res.json(await panico.foto({ imagen: req.body.imagen, numero: req.body.numero, prueba: !!req.body.prueba })); }
  catch (e) { console.error('Pánico (foto):', e.message); res.status(500).json({ error: e.message }); }
});

app.get('/api/version', (req, res) => res.json({ version: require('./package.json').version }));

// Cualquier otra ruta devuelve la app
app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, HOST, () => {
  console.log(`Zapatería Liz lista en http://localhost:${PORT}  (datos en ${DATA_DIR})`);
  revisarRespaldos();
  setInterval(revisarRespaldos, 60 * 60 * 1000); // revisa cada hora
});

// Respaldo del día y, si hay Drive conectado y hoy no se ha subido nada, lo sube
let driveConectado = false;
function hoyLocal() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
async function revisarRespaldos() {
  try {
    await respaldoDelDia();
    driveConectado = await drive.configurado();
    if (driveConectado && drive.diaUltimaSubida() !== hoyLocal()) {
      const hoy = path.join(BACKUP_DIR, `zapateria-${hoyLocal()}.db`);
      if (require('fs').existsSync(hoy)) await drive.subir(hoy);
    }
  } catch (e) { console.error('Error al revisar respaldos:', e.message); }
}
