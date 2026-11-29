#!/usr/bin/env bash
# Crea 20 clientes de práctica (datos inventados) para enseñar el sistema.
# Los teléfonos empiezan con 000 para que WhatsApp no le escriba a nadie real.
# Se borran con Respaldos → "Poner en cero…" dejando marcada la casilla de clientes.
# Uso (en la Terminal de la laptop):
#   curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/scripts/clientes-demo.sh | bash
set -euo pipefail

DIR="$HOME/zapateria"
DATOS="$HOME/zapateria-datos"
DB="$DATOS/zapateria.db"

echo "===== Zapatería: clientes de práctica ====="
[ -f "$DB" ] || { echo "!!!!! No encontré la base de datos en $DB"; exit 1; }
cd "$DIR"

node - "$DB" "$DATOS/respaldos" <<'EOF'
const path = require('path');
const Database = require('better-sqlite3');
const [db_file, resp] = process.argv.slice(2);

const clientes = [
  ['María Guadalupe Hernández', 'Col. Centro, junto a la farmacia'],
  ['José Luis Martínez', 'Trabaja en el mercado, puesto 14'],
  ['Rosa Elena García', 'Calle Hidalgo 22'],
  ['Juan Carlos López', 'Mamá de los gemelos de la primaria'],
  ['Ana Karen Sánchez', 'Col. La Cruz'],
  ['Francisco Javier Ramírez', 'Taxista, sitio de la plaza'],
  ['Leticia Torres Flores', 'Calle Morelos 105'],
  ['Miguel Ángel Rivera', 'Maestro de la secundaria'],
  ['Verónica Gómez Díaz', 'Col. San Isidro'],
  ['Pedro Morales Cruz', 'Tienda de abarrotes "El Güero"'],
  ['Patricia Reyes Ortiz', 'Calle Juárez 48, casa azul'],
  ['Jorge Alberto Mendoza', 'Col. Las Flores'],
  ['Carmen Jiménez Ruiz', 'Vende tamales los domingos'],
  ['Ricardo Vázquez Castillo', 'Rancho El Mezquite'],
  ['Sofía Navarro Aguilar', 'Calle Allende 9'],
  ['Alejandro Domínguez Silva', 'Col. El Mirador'],
  ['Gabriela Romero Herrera', 'Enfermera del centro de salud'],
  ['Roberto Medina Castro', 'Calle Zaragoza 310'],
  ['Silvia Ortega Vargas', 'Col. Santa Fe, frente a la iglesia'],
  ['Daniel Salazar Guzmán', 'Albañil, obra de la calle Reforma'],
];

(async () => {
  const db = new Database(db_file);
  db.pragma('busy_timeout = 5000');
  db.function('usuario_actual', { deterministic: false }, () => 'Práctica');

  const p = (n) => String(n).padStart(2, '0');
  const d = new Date();
  const nombre = `zapateria-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-antes-de-clientes-demo-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.db`;
  await db.backup(path.join(resp, nombre));
  console.log('Respaldo previo:', nombre);

  const existe = db.prepare('SELECT 1 FROM clientes WHERE activo = 1 AND nombre = ? COLLATE NOCASE');
  const ins = db.prepare('INSERT INTO clientes (nombre, telefono, notas) VALUES (?, ?, ?)');
  let nuevos = 0;
  db.transaction(() => {
    clientes.forEach(([n, notas], i) => {
      if (existe.get(n)) return;
      ins.run(n, '000000' + String(1001 + i).slice(-4), notas + ' (cliente de práctica)');
      nuevos++;
    });
  })();
  const total = db.prepare('SELECT COUNT(*) AS n FROM clientes WHERE activo = 1').get().n;
  console.log(`Clientes nuevos: ${nuevos}${nuevos < clientes.length ? ` (${clientes.length - nuevos} ya existían)` : ''}`);
  console.log(`===== LISTO: ${total} clientes en el sistema =====`);
  db.close();
})().catch((e) => { console.error('!!!!! Error:', e.message); process.exit(1); });
EOF
echo "Recarga el sistema con F5 para verlos en Clientes y fiados."
