# Zapatería

Sistema local para administrar la zapatería: ventas de contado y fiado, abonos de clientes, inventario por modelo y talla, corte del día, reportes y respaldos automáticos.

Corre en la laptop (Linux Mint) con Node.js y SQLite. Se abre en Chrome en `http://localhost:3030`.

## Instalar o actualizar
En la Terminal de la laptop:

```bash
curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/instalar.sh | bash
```

El mismo comando sirve para instalar la primera vez y para actualizar.

## Usuarios
- Al abrir el sistema se elige quién atiende (Martín, Claudia o Apoyo) y se escribe su NIP de 4 números. La primera vez, cada quien crea el suyo.
- **Encargados** pueden todo. **Apoyo** puede vender, fiar, cobrar abonos, registrar gastos y entradas de mercancía, y capturar el fondo y el conteo de caja; no puede cancelar, bajar precios, dar descuentos, editar modelos, ajustar inventario ni ver reportes, respaldos o usuarios.
- Cada venta, abono, gasto y movimiento de inventario guarda quién lo hizo.
- Si alguien olvida su NIP, un encargado entra a **Usuarios → Borrar NIP**.

## Datos
- Base de datos: `~/zapateria-datos/zapateria.db` (fuera del código; las actualizaciones no la tocan).
- Respaldos: `~/zapateria-datos/respaldos/`. Se guarda uno automático cada día, más uno antes de cada actualización, y se conservan los últimos 60.

## Comandos útiles
```bash
systemctl --user status zapateria      # ver si está corriendo
systemctl --user restart zapateria     # reiniciar
journalctl --user -u zapateria -n 50   # ver errores
```
