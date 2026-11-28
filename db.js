// Base de datos SQLite de la zapatería.
// El archivo de datos vive FUERA del código (por defecto ~/zapateria-datos),
// así las actualizaciones del programa nunca tocan la información.
const path = require('path');
const fs = require('fs');
const os = require('os');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.ZAPATERIA_DATOS || path.join(os.homedir(), 'zapateria-datos');
const DB_FILE = path.join(DATA_DIR, 'zapateria.db');
const BACKUP_DIR = path.join(DATA_DIR, 'respaldos');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Migraciones por versión (PRAGMA user_version)
const migraciones = [
  // v1: esquema inicial
  `
  CREATE TABLE productos (
    id INTEGER PRIMARY KEY,
    marca TEXT NOT NULL DEFAULT '',
    modelo TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '',
    categoria TEXT NOT NULL DEFAULT '',
    precio REAL NOT NULL DEFAULT 0,
    costo REAL NOT NULL DEFAULT 0,
    activo INTEGER NOT NULL DEFAULT 1,
    creado TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE variantes (
    id INTEGER PRIMARY KEY,
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    talla TEXT NOT NULL,
    existencia INTEGER NOT NULL DEFAULT 0,
    UNIQUE(producto_id, talla)
  );

  CREATE TABLE movimientos_inv (
    id INTEGER PRIMARY KEY,
    variante_id INTEGER NOT NULL REFERENCES variantes(id),
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    tipo TEXT NOT NULL,            -- inicial | entrada | ajuste | venta | cancelacion
    cantidad INTEGER NOT NULL,     -- + entra, - sale
    referencia TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE clientes (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    telefono TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '',
    activo INTEGER NOT NULL DEFAULT 1,
    creado TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE ventas (
    id INTEGER PRIMARY KEY,
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    tipo TEXT NOT NULL,                 -- contado | credito | adeudo (saldo anterior del cuaderno)
    cliente_id INTEGER REFERENCES clientes(id),
    subtotal REAL NOT NULL DEFAULT 0,
    descuento REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    pago_inicial REAL NOT NULL DEFAULT 0,   -- contado: igual al total; crédito: enganche
    metodo TEXT NOT NULL DEFAULT 'efectivo',
    notas TEXT NOT NULL DEFAULT '',
    cancelada INTEGER NOT NULL DEFAULT 0,
    cancelada_fecha TEXT
  );

  CREATE TABLE venta_items (
    id INTEGER PRIMARY KEY,
    venta_id INTEGER NOT NULL REFERENCES ventas(id),
    variante_id INTEGER REFERENCES variantes(id),
    descripcion TEXT NOT NULL,
    talla TEXT NOT NULL DEFAULT '',
    cantidad INTEGER NOT NULL,
    precio REAL NOT NULL,
    importe REAL NOT NULL
  );

  CREATE TABLE abonos (
    id INTEGER PRIMARY KEY,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    monto REAL NOT NULL,
    metodo TEXT NOT NULL DEFAULT 'efectivo',
    notas TEXT NOT NULL DEFAULT '',
    cancelado INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE gastos (
    id INTEGER PRIMARY KEY,
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    concepto TEXT NOT NULL,
    monto REAL NOT NULL,
    cancelado INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX ix_ventas_fecha ON ventas(fecha);
  CREATE INDEX ix_ventas_cliente ON ventas(cliente_id);
  CREATE INDEX ix_abonos_cliente ON abonos(cliente_id);
  CREATE INDEX ix_abonos_fecha ON abonos(fecha);
  CREATE INDEX ix_gastos_fecha ON gastos(fecha);
  CREATE INDEX ix_items_venta ON venta_items(venta_id);
  CREATE INDEX ix_mov_variante ON movimientos_inv(variante_id);
  `,
  // v2: fondo de caja y conteo al cerrar, uno por día
  `
  CREATE TABLE cajas (
    fecha TEXT PRIMARY KEY,          -- YYYY-MM-DD
    fondo REAL NOT NULL DEFAULT 0,   -- efectivo con el que abrieron
    contado REAL,                    -- efectivo contado al cerrar (NULL = aún no se cuenta)
    actualizado TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  `,
];

function migrar() {
  const actual = db.pragma('user_version', { simple: true });
  for (let v = actual; v < migraciones.length; v++) {
    db.transaction(() => {
      db.exec(migraciones[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
    console.log(`Base de datos actualizada a versión ${v + 1}`);
  }
}
migrar();

// ---------- Respaldos ----------
const MAX_RESPALDOS = 60;

function hoyStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function respaldar(etiqueta = '') {
  const nombre = `zapateria-${hoyStr()}${etiqueta ? '-' + etiqueta : ''}.db`;
  const destino = path.join(BACKUP_DIR, nombre);
  await db.backup(destino);
  // Borrar los más viejos
  const archivos = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort();
  while (archivos.length > MAX_RESPALDOS) {
    fs.unlinkSync(path.join(BACKUP_DIR, archivos.shift()));
  }
  return destino;
}

function respaldoDelDia() {
  const nombre = `zapateria-${hoyStr()}.db`;
  if (!fs.existsSync(path.join(BACKUP_DIR, nombre))) {
    return respaldar().then((d) => console.log('Respaldo creado:', d)).catch((e) => console.error('Error al respaldar:', e.message));
  }
}

module.exports = { db, DATA_DIR, DB_FILE, BACKUP_DIR, respaldar, respaldoDelDia };
