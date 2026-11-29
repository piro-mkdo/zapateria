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

## Apartados
- En **Vender**, elige **🏷️ Apartado**, el cliente, el anticipo y la fecha límite (por omisión, 30 días).
- Los pares apartados salen del inventario disponible para que no se vendan a otra persona.
- En **Apartados** se ven los pendientes, los que están por vencer y los vencidos. Desde cada apartado se abona, se entrega (cobrando lo que resta) o se cancela.
- Al **entregar** se genera una venta de contado de ese día (cuenta en reportes), pero el dinero ya entró a la caja con cada pago del apartado.
- Al **cancelar** (solo encargados), los pares regresan al inventario y se registra cuánto se le devolvió al cliente; si es en efectivo, sale de la caja de ese día.
- Anticipos, abonos y devoluciones de apartados aparecen en el corte del día en su propio renglón.

## Cambios y devoluciones
- Desde cualquier venta (**Ventas**, **Corte** o la ficha del cliente) → **↩️ Cambio o devolución**.
- Se marca qué pares regresa (vuelven al inventario) y, si se lleva otros, se buscan y se agregan. Cada par regresado vale lo que realmente se pagó (con el descuento de la venta).
- Si lo nuevo cuesta más, paga la diferencia (o se le fía). Si cuesta menos o solo devuelve, el sobrante se le devuelve en dinero o se abona a su cuenta.
- **Apoyo** puede hacer cambios; **devolver dinero** solo los encargados.
- El corte muestra el dinero devuelto y la diferencia cobrada; los reportes restan las devoluciones de las ventas y de la utilidad.
- Una venta con cambios ya no se puede cancelar.

## Préstamos a otras tiendas
- **🤝 Préstamos → Prestar pares** (solo encargados): a quién (se da de alta como cliente), qué pares y a qué precio se los dejan si se quedan (se propone el costo).
- Los pares salen del inventario disponible. Inicio avisa cuando hay pares prestados desde hace 7 días o más.
- **Regresó o pagó…**: por cada par se marca si regresó (vuelve al inventario) o si lo paga (ahora o a su cuenta como fiado). Puede hacerse en partes; cuando no queda nada pendiente, el préstamo se cierra.

## Bloqueo automático
- Si nadie usa la laptop en 15 minutos, el sistema sale solo y pide el NIP. Lo que esté en el carrito de venta no se pierde.

## Botón de pánico
- Se activa apretando **F9 tres veces seguidas** en la ventana del sistema, en cualquier pantalla y aunque nadie haya entrado.
- Manda un aviso por **Telegram** (quién estaba en el sistema, hora y dirección) y luego **3 fotos** de la cámara de la laptop. No cambia nada en la pantalla; solo aparece un puntito verde junto a la hora cuando el aviso salió.
- Se configura una vez (y se puede volver a correr para agregar personas o grupos):
  `curl -fsSL https://raw.githubusercontent.com/piro-mkdo/zapateria/main/scripts/configurar-panico.sh | bash`
- La configuración (token del bot y chats) queda en `~/zapateria-datos/panico.json`, fuera del código. Cada activación se anota en `~/zapateria-datos/panico.log`.
- **Respaldos → Enviar una prueba** manda un mensaje de prueba; la primera vez hay que darle **Permitir** a la cámara en Chrome.

## Usuarios
- Al abrir el sistema se elige quién atiende (Martín, Claudia o Apoyo) y se escribe su NIP de 4 números. La primera vez, cada quien crea el suyo.
- **Encargados** pueden todo. **Apoyo** puede vender, fiar, cobrar abonos, apartar, abonar y entregar apartados, registrar gastos y entradas de mercancía, y capturar el fondo y el conteo de caja; no puede cancelar, bajar precios, dar descuentos, editar modelos, ajustar inventario ni ver reportes, respaldos o usuarios.
- Cada venta, abono, gasto y movimiento de inventario guarda quién lo hizo.
- Si alguien olvida su NIP, un encargado entra a **Usuarios → Borrar NIP**.

## Datos
- Base de datos: `~/zapateria-datos/zapateria.db` (fuera del código; las actualizaciones no la tocan).
- Respaldos: `~/zapateria-datos/respaldos/`. Se guarda uno automático cada día y se conservan los últimos 60. Además, el instalador guarda uno antes de cada actualización y conserva solo los 5 más recientes.

## Poner el sistema en cero
**Respaldos → Poner en cero…** (solo encargados). Borra ventas, fiados, abonos, apartados, gastos, cortes de caja y el historial de inventario; conserva modelos, tallas y precios pero deja las existencias en 0. Opcionalmente borra también los clientes. Usuarios y NIP no cambian. Antes de borrar guarda un respaldo `zapateria-FECHA-antes-de-poner-en-cero-HHMMSS.db` (y lo sube a Drive si está conectado). Hay que escribir BORRAR para confirmar.

## Comandos útiles
```bash
systemctl --user status zapateria      # ver si está corriendo
systemctl --user restart zapateria     # reiniciar
journalctl --user -u zapateria -n 50   # ver errores
```
