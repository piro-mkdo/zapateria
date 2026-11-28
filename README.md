# Zapatería

Sistema local para administrar la zapatería: ventas de contado y fiado, abonos de clientes, inventario por modelo y talla, corte del día, reportes y respaldos automáticos.

Corre en la laptop (Linux Mint) con Node.js y SQLite. Se abre en Chrome en `http://localhost:3030`.

## Instalar o actualizar
En la Terminal de la laptop:

```bash
curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/instalar.sh | bash
```

El mismo comando sirve para instalar la primera vez y para actualizar.

## Datos
- Base de datos: `~/zapateria-datos/zapateria.db` (fuera del código; las actualizaciones no la tocan).
- Respaldos: `~/zapateria-datos/respaldos/`. Se guarda uno automático cada día, más uno antes de cada actualización, y se conservan los últimos 60.

## Comandos útiles
```bash
systemctl --user status zapateria      # ver si está corriendo
systemctl --user restart zapateria     # reiniciar
journalctl --user -u zapateria -n 50   # ver errores
```
