# Zapatería

Sistema local para administrar la zapatería: ventas de contado y fiado, abonos de clientes, inventario por modelo y talla, corte del día, reportes y respaldos automáticos.

Corre en la laptop (Linux Mint) con Node.js y SQLite. Se abre en Chrome en `http://localhost:3030`.

## Instalar o actualizar
En la Terminal de la laptop:

```bash
curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/instalar.sh | bash
```

El mismo comando sirve para instalar la primera vez y para actualizar.

## Caja del día
- Al entrar, si la caja de hoy no está abierta, el sistema pregunta con cuánto efectivo abren (fondo).
- Al terminar el día: **Inicio → Cerrar caja (corte)**, cuentan el efectivo y el sistema dice si cuadra, sobra o falta.
- Si un día no se cerró la caja, Inicio lo avisa.
- Apoyo no ve los totales de venta ni cuánto debería haber hasta que cierra la caja (conteo a ciegas).

## Usuarios
- Al abrir el sistema se elige quién atiende (Martín, Claudia o Apoyo) y se escribe su NIP de 4 números. La primera vez, cada quien crea el suyo.
- **Encargados** pueden todo. **Apoyo** puede vender, fiar, cobrar abonos, registrar gastos y entradas de mercancía, y capturar el fondo y el conteo de caja; no puede cancelar, bajar precios, dar descuentos, editar modelos, ajustar inventario ni ver reportes, respaldos o usuarios.
- Cada venta, abono, gasto y movimiento de inventario guarda quién lo hizo.
- Si alguien olvida su NIP, un encargado entra a **Usuarios → Borrar NIP**.

## Datos
- Base de datos: `~/zapateria-datos/zapateria.db` (fuera del código; las actualizaciones no la tocan).
- Respaldos: `~/zapateria-datos/respaldos/`. Se guarda uno automático cada día y se conservan los últimos 60. Además, el instalador guarda uno antes de cada actualización y conserva solo los 5 más recientes.

## Poner el sistema en cero
**Respaldos → Poner en cero…** (solo encargados). Borra ventas, fiados, abonos, gastos, cortes de caja y el historial de inventario; conserva modelos, tallas y precios pero deja las existencias en 0. Opcionalmente borra también los clientes. Usuarios y NIP no cambian. Antes de borrar guarda un respaldo `zapateria-FECHA-antes-de-poner-en-cero-HHMMSS.db` (y lo sube a Drive si está conectado). Hay que escribir BORRAR para confirmar.

## Comandos útiles
```bash
systemctl --user status zapateria      # ver si está corriendo
systemctl --user restart zapateria     # reiniciar
journalctl --user -u zapateria -n 50   # ver errores
```
