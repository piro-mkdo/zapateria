#!/usr/bin/env bash
# Pone 10 pares en TODAS las tallas de los modelos activos, para practicar y
# enseñar el sistema. Después se regresa todo a cero con
# Respaldos → "Poner en cero…" (que también borra las ventas de práctica).
# Uso (en la Terminal de la laptop):
#   curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/scripts/existencia-demo.sh | bash
# Opcional: otra cantidad →  ... | bash -s 5
set -euo pipefail

CANT="${1:-10}"
DIR="$HOME/zapateria"
DATOS="$HOME/zapateria-datos"
DB="$DATOS/zapateria.db"

echo "===== Zapatería: existencia de práctica ($CANT pares por talla) ====="
[ -f "$DB" ] || { echo "!!!!! No encontré la base de datos en $DB"; exit 1; }
cd "$DIR"

node - "$DB" "$DATOS/respaldos" "$CANT" <<'EOF'
const path = require('path');
const Database = require('better-sqlite3');
const [db_file, resp, cantTxt] = process.argv.slice(2);
const cant = parseInt(cantTxt, 10);
if (!(cant >= 0)) { console.error('Cantidad no válida'); process.exit(1); }

(async () => {
  const db = new Database(db_file);
  db.pragma('busy_timeout = 5000');
  // Los triggers guardan quién hizo cada movimiento
  db.function('usuario_actual', { deterministic: false }, () => 'Práctica');

  // Respaldo antes de tocar nada
  const p = (n) => String(n).padStart(2, '0');
  const d = new Date();
  const nombre = `zapateria-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-antes-de-existencia-demo-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.db`;
  await db.backup(path.join(resp, nombre));
  console.log('Respaldo previo:', nombre);

  const tallas = db.prepare(`
    SELECT v.id, v.existencia FROM variantes v JOIN productos p ON p.id = v.producto_id
    WHERE p.activo = 1 AND v.existencia <> ?
  `).all(cant);
  const upd = db.prepare('UPDATE variantes SET existencia = ? WHERE id = ?');
  const mov = db.prepare(`INSERT INTO movimientos_inv (variante_id, tipo, cantidad, notas) VALUES (?, 'ajuste', ?, 'Existencia de práctica')`);
  db.transaction(() => {
    for (const t of tallas) { upd.run(cant, t.id); mov.run(t.id, cant - t.existencia); }
  })();
  const r = db.prepare(`
    SELECT COUNT(DISTINCT p.id) AS modelos, COUNT(*) AS tallas, COALESCE(SUM(v.existencia),0) AS pares
    FROM variantes v JOIN productos p ON p.id = v.producto_id WHERE p.activo = 1
  `).get();
  console.log(`Tallas cambiadas: ${tallas.length}`);
  console.log(`===== LISTO: ${r.modelos} modelos · ${r.tallas} tallas · ${r.pares} pares en inventario =====`);
  db.close();
})().catch((e) => { console.error('!!!!! Error:', e.message); process.exit(1); });
EOF
echo "Recarga el sistema con F5 para ver la existencia."
