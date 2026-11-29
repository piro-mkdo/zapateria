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

// Usuario que está haciendo la operación actual. Lo fija el servidor en cada
// petición y lo leen los triggers para guardar quién hizo cada movimiento.
let usuarioActual = null;
const setUsuario = (u) => { usuarioActual = u; };
db.function('usuario_actual', { deterministic: false }, () => (usuarioActual ? usuarioActual.nombre : null));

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
  // v3: usuarios con NIP y registro de quién hizo cada movimiento
  `
  CREATE TABLE usuarios (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL UNIQUE,
    rol TEXT NOT NULL DEFAULT 'apoyo',   -- encargado | apoyo
    nip TEXT,                            -- sal:hash (NULL = lo crea al entrar la primera vez)
    activo INTEGER NOT NULL DEFAULT 1,
    creado TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  INSERT INTO usuarios (nombre, rol) VALUES ('Martín','encargado'), ('Claudia','encargado'), ('Apoyo','apoyo');

  ALTER TABLE ventas ADD COLUMN usuario TEXT;
  ALTER TABLE ventas ADD COLUMN cancelada_por TEXT;
  ALTER TABLE abonos ADD COLUMN usuario TEXT;
  ALTER TABLE abonos ADD COLUMN cancelado_por TEXT;
  ALTER TABLE gastos ADD COLUMN usuario TEXT;
  ALTER TABLE gastos ADD COLUMN cancelado_por TEXT;
  ALTER TABLE movimientos_inv ADD COLUMN usuario TEXT;
  ALTER TABLE clientes ADD COLUMN usuario TEXT;
  ALTER TABLE cajas ADD COLUMN usuario TEXT;

  CREATE TRIGGER tr_ventas_usr AFTER INSERT ON ventas BEGIN UPDATE ventas SET usuario = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_ventas_canc AFTER UPDATE OF cancelada ON ventas WHEN NEW.cancelada = 1 AND OLD.cancelada = 0
    BEGIN UPDATE ventas SET cancelada_por = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_abonos_usr AFTER INSERT ON abonos BEGIN UPDATE abonos SET usuario = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_abonos_canc AFTER UPDATE OF cancelado ON abonos WHEN NEW.cancelado = 1 AND OLD.cancelado = 0
    BEGIN UPDATE abonos SET cancelado_por = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_gastos_usr AFTER INSERT ON gastos BEGIN UPDATE gastos SET usuario = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_gastos_canc AFTER UPDATE OF cancelado ON gastos WHEN NEW.cancelado = 1 AND OLD.cancelado = 0
    BEGIN UPDATE gastos SET cancelado_por = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_mov_usr AFTER INSERT ON movimientos_inv BEGIN UPDATE movimientos_inv SET usuario = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_clientes_usr AFTER INSERT ON clientes BEGIN UPDATE clientes SET usuario = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_cajas_ins AFTER INSERT ON cajas BEGIN UPDATE cajas SET usuario = usuario_actual() WHERE fecha = NEW.fecha; END;
  CREATE TRIGGER tr_cajas_upd AFTER UPDATE OF fondo, contado ON cajas BEGIN UPDATE cajas SET usuario = usuario_actual() WHERE fecha = NEW.fecha; END;
  `,
  // v4: apertura y cierre de caja (quién y a qué hora)
  `
  ALTER TABLE cajas ADD COLUMN abierta TEXT;
  ALTER TABLE cajas ADD COLUMN abrio TEXT;
  ALTER TABLE cajas ADD COLUMN cerrada TEXT;
  ALTER TABLE cajas ADD COLUMN cerro TEXT;
  UPDATE cajas SET abierta = actualizado, abrio = usuario;
  UPDATE cajas SET cerrada = actualizado, cerro = usuario WHERE contado IS NOT NULL;
  `,
  // v5: efectivo que entregó el cliente (para mostrar el cambio en la nota)
  `
  ALTER TABLE ventas ADD COLUMN recibido REAL;
  `,
  // v6: apartados (el cliente deja un anticipo, el par se separa del inventario
  // y se entrega cuando termina de pagar)
  `
  CREATE TABLE apartados (
    id INTEGER PRIMARY KEY,
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    subtotal REAL NOT NULL DEFAULT 0,
    descuento REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    vence TEXT NOT NULL,                       -- YYYY-MM-DD: fecha límite para liquidar
    estado TEXT NOT NULL DEFAULT 'activo',     -- activo | entregado | cancelado
    notas TEXT NOT NULL DEFAULT '',
    usuario TEXT,
    venta_id INTEGER REFERENCES ventas(id),    -- venta que se generó al entregar
    devuelto REAL NOT NULL DEFAULT 0,          -- dinero devuelto al cancelar
    cerrado TEXT,                              -- cuándo se entregó o canceló
    cerro TEXT                                 -- quién lo entregó o canceló
  );
  CREATE TABLE apartado_items (
    id INTEGER PRIMARY KEY,
    apartado_id INTEGER NOT NULL REFERENCES apartados(id),
    variante_id INTEGER REFERENCES variantes(id),
    descripcion TEXT NOT NULL,
    talla TEXT NOT NULL DEFAULT '',
    cantidad INTEGER NOT NULL,
    precio REAL NOT NULL,
    importe REAL NOT NULL
  );
  CREATE TABLE apartado_pagos (
    id INTEGER PRIMARY KEY,
    apartado_id INTEGER NOT NULL REFERENCES apartados(id),
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    tipo TEXT NOT NULL DEFAULT 'pago',         -- pago | devolucion
    monto REAL NOT NULL,                       -- siempre positivo
    metodo TEXT NOT NULL DEFAULT 'efectivo',
    notas TEXT NOT NULL DEFAULT '',
    cancelado INTEGER NOT NULL DEFAULT 0,
    usuario TEXT,
    cancelado_por TEXT
  );
  CREATE INDEX ix_apartados_cliente ON apartados(cliente_id);
  CREATE INDEX ix_apartados_estado ON apartados(estado);
  CREATE INDEX ix_apitems_apartado ON apartado_items(apartado_id);
  CREATE INDEX ix_appagos_apartado ON apartado_pagos(apartado_id);
  CREATE INDEX ix_appagos_fecha ON apartado_pagos(fecha);
  ALTER TABLE ventas ADD COLUMN apartado_id INTEGER;

  CREATE TRIGGER tr_apartados_usr AFTER INSERT ON apartados BEGIN UPDATE apartados SET usuario = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_appagos_usr AFTER INSERT ON apartado_pagos BEGIN UPDATE apartado_pagos SET usuario = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_appagos_canc AFTER UPDATE OF cancelado ON apartado_pagos WHEN NEW.cancelado = 1 AND OLD.cancelado = 0
    BEGIN UPDATE apartado_pagos SET cancelado_por = usuario_actual() WHERE id = NEW.id; END;
  `,
  // v7: cambios y devoluciones; préstamos de pares a otras tiendas
  `
  CREATE TABLE devoluciones (
    id INTEGER PRIMARY KEY,
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    venta_id INTEGER NOT NULL REFERENCES ventas(id),     -- venta original
    cliente_id INTEGER REFERENCES clientes(id),
    valor REAL NOT NULL DEFAULT 0,          -- lo que valen los pares que regresan (con el descuento de la venta)
    nuevos REAL NOT NULL DEFAULT 0,         -- lo que vale lo que se lleva
    venta_nueva_id INTEGER REFERENCES ventas(id),
    reembolso REAL NOT NULL DEFAULT 0,      -- dinero devuelto al cliente
    reembolso_metodo TEXT,                  -- efectivo | tarjeta | transferencia
    a_cuenta REAL NOT NULL DEFAULT 0,       -- lo que se le abonó a su cuenta de fiado
    cobrado REAL NOT NULL DEFAULT 0,        -- diferencia que pagó en ese momento
    notas TEXT NOT NULL DEFAULT '',
    usuario TEXT
  );
  CREATE TABLE devolucion_items (
    id INTEGER PRIMARY KEY,
    devolucion_id INTEGER NOT NULL REFERENCES devoluciones(id),
    venta_item_id INTEGER NOT NULL REFERENCES venta_items(id),
    variante_id INTEGER REFERENCES variantes(id),
    descripcion TEXT NOT NULL,
    talla TEXT NOT NULL DEFAULT '',
    cantidad INTEGER NOT NULL,
    importe REAL NOT NULL
  );
  CREATE INDEX ix_devol_venta ON devoluciones(venta_id);
  CREATE INDEX ix_devol_fecha ON devoluciones(fecha);
  CREATE INDEX ix_devitems_dev ON devolucion_items(devolucion_id);
  CREATE INDEX ix_devitems_vi ON devolucion_items(venta_item_id);
  -- Parte de una venta pagada con el valor de lo que el cliente regresó (no es dinero nuevo)
  ALTER TABLE ventas ADD COLUMN credito_devolucion REAL NOT NULL DEFAULT 0;
  ALTER TABLE ventas ADD COLUMN prestamo_id INTEGER;
  CREATE TRIGGER tr_devol_usr AFTER INSERT ON devoluciones BEGIN UPDATE devoluciones SET usuario = usuario_actual() WHERE id = NEW.id; END;

  CREATE TABLE prestamos (
    id INTEGER PRIMARY KEY,
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),   -- la tienda o persona a quien se prestó
    estado TEXT NOT NULL DEFAULT 'abierto',                -- abierto | cerrado
    notas TEXT NOT NULL DEFAULT '',
    usuario TEXT,
    cerrado TEXT
  );
  CREATE TABLE prestamo_items (
    id INTEGER PRIMARY KEY,
    prestamo_id INTEGER NOT NULL REFERENCES prestamos(id),
    variante_id INTEGER NOT NULL REFERENCES variantes(id),
    descripcion TEXT NOT NULL,
    talla TEXT NOT NULL DEFAULT '',
    cantidad INTEGER NOT NULL,
    precio REAL NOT NULL,             -- precio acordado si se queda con ellos
    regresados INTEGER NOT NULL DEFAULT 0,
    pagados INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE prestamo_movs (
    id INTEGER PRIMARY KEY,
    prestamo_id INTEGER NOT NULL REFERENCES prestamos(id),
    fecha TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    detalle TEXT NOT NULL,
    venta_id INTEGER REFERENCES ventas(id),
    usuario TEXT
  );
  CREATE INDEX ix_prest_cliente ON prestamos(cliente_id);
  CREATE INDEX ix_prestitems ON prestamo_items(prestamo_id);
  CREATE TRIGGER tr_prest_usr AFTER INSERT ON prestamos BEGIN UPDATE prestamos SET usuario = usuario_actual() WHERE id = NEW.id; END;
  CREATE TRIGGER tr_prestmov_usr AFTER INSERT ON prestamo_movs BEGIN UPDATE prestamo_movs SET usuario = usuario_actual() WHERE id = NEW.id; END;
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

module.exports = { setUsuario, db, DATA_DIR, DB_FILE, BACKUP_DIR, respaldar, respaldoDelDia };
