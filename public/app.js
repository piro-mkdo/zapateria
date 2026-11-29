// =====================================================================
// Zapatería — interfaz (JavaScript sin dependencias)
// =====================================================================
'use strict';

// ---------- utilidades ----------
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
const app = $('#app');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtMoneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const $m = (n) => fmtMoneda.format(Number(n) || 0);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function fFecha(s, conHora = true) {
  if (!s) return '';
  const [d, t] = String(s).split(' ');
  const [y, m, dd] = d.split('-');
  return `${Number(dd)} ${MESES[Number(m) - 1]} ${y}${conHora && t ? ' ' + t.slice(0, 5) : ''}`;
}
const p2 = (n) => String(n).padStart(2, '0');
const isoDia = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const nombreProd = (p) => [p.marca, p.modelo, p.color].filter(Boolean).join(' ');
const quien = (u) => (u ? ` <span class="quien">· ${esc(u)}</span>` : '');
const METODOS = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
const opcionesMetodo = (sel = 'efectivo') => Object.entries(METODOS).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
const ordenTalla = (a, b) => (parseFloat(a) - parseFloat(b)) || String(a).localeCompare(String(b));
const masDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDia(d); };
function diasDesde(s) {
  if (!s) return null;
  const d = new Date(s.replace(' ', 'T'));
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

async function api(metodo, url, cuerpo) {
  const opts = { method: metodo, headers: {} };
  if (cuerpo !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(cuerpo); }
  let res;
  try { res = await fetch(url, opts); } catch { throw new Error('No hay conexión con el sistema. ¿Está prendido el servidor?'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.sesion) { pantallaEntrar(); throw new Error(data.error); }
  if (!res.ok) throw new Error(data.error || 'Error ' + res.status);
  return data;
}
const GET = (u) => api('GET', u);
const POST = (u, b = {}) => api('POST', u, b);
const PUT = (u, b) => api('PUT', u, b);
const DEL = (u) => api('DELETE', u);

let avisoTimer;
function aviso(msg, error = false) {
  const el = $('#aviso');
  el.textContent = msg;
  el.className = 'aviso' + (error ? ' error' : '');
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => el.classList.add('oculto'), error ? 5000 : 2600);
}
const err = (e) => aviso(e.message || String(e), true);

function abrirModal(html, ancho = false) {
  const caja = $('#modal-caja');
  caja.className = 'modal-caja' + (ancho ? ' ancho' : '');
  caja.innerHTML = html;
  $('#modal').classList.remove('oculto');
  const primero = caja.querySelector('input:not([type=hidden]), select, textarea');
  if (primero) setTimeout(() => primero.focus(), 30);
  return caja;
}
function cerrarModal() { $('#modal').classList.add('oculto'); $('#modal-caja').innerHTML = ''; }
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') cerrarModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').classList.contains('oculto')) cerrarModal(); });

function confirmar(mensaje, textoBoton = 'Sí, continuar', peligro = true) {
  return new Promise((resolve) => {
    const caja = abrirModal(`
      <h2>¿Seguro?</h2><p>${mensaje}</p>
      <div class="fila fin"><button data-no>No</button><button class="${peligro ? 'prim' : 'verde'}" data-si>${esc(textoBoton)}</button></div>`);
    caja.querySelector('[data-no]').onclick = () => { cerrarModal(); resolve(false); };
    caja.querySelector('[data-si]').onclick = () => { cerrarModal(); resolve(true); };
    setTimeout(() => caja.querySelector('[data-si]').focus(), 40);
  });
}

function imprimirPagina() {
  document.body.classList.add('imprime-pagina');
  window.print();
  setTimeout(() => document.body.classList.remove('imprime-pagina'), 500);
}

// Reloj
function tic() {
  const d = new Date();
  $('#reloj').innerHTML = `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}<br><b style="font-size:18px;color:#fff">${p2(d.getHours())}:${p2(d.getMinutes())}</b>`;
}
tic(); setInterval(tic, 15000);

// ---------- ruteo ----------
const rutas = {};
async function navegar() {
  const hash = location.hash.replace(/^#\/?/, '') || 'inicio';
  const [nombreCrudo, ...params] = hash.split('/');
  const nombre = nombreCrudo.split('?')[0];
  $$('.menu a').forEach((a) => a.classList.toggle('activo', a.dataset.ruta === nombre || (nombre === 'cliente' && a.dataset.ruta === 'clientes') || (nombre === 'producto' && a.dataset.ruta === 'inventario') || (nombre === 'apartado' && a.dataset.ruta === 'apartados') || (nombre === 'prestamo' && a.dataset.ruta === 'prestamos')));
  const vista = rutas[nombre] || rutas.inicio;
  cerrarModal();
  app.innerHTML = '<div class="vacio">Cargando…</div>';
  try { await vista(...params); } catch (e) { app.innerHTML = `<div class="panel rojo">${esc(e.message)}</div>`; }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', navegar);

// Buscador de clientes reutilizable (con alta rápida)
function buscadorClientes(contenedor, alElegir) {
  contenedor.innerHTML = `
    <div class="fila"><input class="crecer" placeholder="Buscar cliente por nombre o teléfono…" data-bc>
    <button type="button" data-nuevo>+ Nuevo</button></div>
    <div class="sugerencias oculto" data-sug></div>`;
  const inp = $('[data-bc]', contenedor), sug = $('[data-sug]', contenedor);
  let t;
  inp.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const q = inp.value.trim();
      if (!q) { sug.classList.add('oculto'); return; }
      const lista = await GET('/api/clientes?q=' + encodeURIComponent(q));
      sug.innerHTML = lista.length ? lista.slice(0, 12).map((c) => `
        <div data-id="${c.id}"><span>${esc(c.nombre)} <span class="suave chico">${esc(c.telefono)}</span></span>
        <span class="${c.saldo > 0 ? 'rojo' : 'suave'} chico">${c.saldo > 0 ? 'debe ' + $m(c.saldo) : 'sin adeudo'}</span></div>`).join('')
        : '<div class="suave">No se encontró. Usa “+ Nuevo”.</div>';
      sug.classList.remove('oculto');
      $$('[data-id]', sug).forEach((d) => d.onclick = () => {
        alElegir(lista.find((c) => c.id == d.dataset.id));
      });
    }, 180);
  });
  $('[data-nuevo]', contenedor).onclick = () => formCliente(null, (c) => alElegir(c), inp.value.trim());
}

// Buscador de productos reutilizable: al tocar una talla con existencia llama alElegir(producto, variante)
function selectorProductos(contenedor, alElegir) {
  contenedor.innerHTML = `<input class="crecer" placeholder="Busca por marca, modelo o color…" data-sp style="width:100%">
    <div class="lista-scroll" data-res style="max-height:260px;margin-top:8px"></div>`;
  const inp = $('[data-sp]', contenedor), res = $('[data-res]', contenedor);
  let t;
  const buscar = async () => {
    const q = inp.value.trim();
    if (!q) { res.innerHTML = ''; return; }
    const lista = await GET('/api/productos?q=' + encodeURIComponent(q));
    res.innerHTML = lista.length ? lista.slice(0, 20).map((p) => `<div class="resultado-prod">
      <div class="entre"><b>${esc(nombreProd(p))}</b><span>${$m(p.precio)}</span></div>
      <div class="tallas" style="margin-top:6px">${p.tallas.map((t) => `<div class="talla ${t.existencia <= 0 ? 'agotada' : ''}" data-p="${p.id}" data-t="${esc(t.talla)}"><b>${esc(t.talla)}</b><small>${t.existencia}</small></div>`).join('')}</div></div>`).join('')
      : '<div class="vacio">No hay productos con ese nombre.</div>';
    $$('.talla:not(.agotada)', res).forEach((el) => el.onclick = async () => {
      const prod = await GET('/api/productos/' + el.dataset.p);
      alElegir(prod, prod.variantes.find((x) => x.talla === el.dataset.t));
    });
  };
  inp.oninput = () => { clearTimeout(t); t = setTimeout(buscar, 200); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); buscar(); } };
}

// =====================================================================
// INICIO
// =====================================================================
rutas.inicio = async () => {
  const [d, deudores] = await Promise.all([GET('/api/inicio'), GET('/api/clientes?deudores=1')]);
  const ap = d.apartados || { activos: 0, vencidos: 0, por_vencer: 0 };
  const pr = d.prestamos || { abiertos: 0, pares: 0, dias: 0 };
  const cj = d.caja;
  const estadoCaja = !cj || !cj.abierta
    ? `<div class="panel caja-estado aviso-caja"><div><b>🔓 La caja de hoy no se ha abierto</b><div class="chico suave">Indiquen con cuánto efectivo empiezan el día.</div></div><button class="prim" data-abrir>Abrir caja</button></div>`
    : cj.contado === null
      ? `<div class="panel caja-estado"><div><b>🟢 Caja abierta</b> por ${esc(cj.abrio || '—')} a las ${cj.abierta.slice(11, 16)} con ${$m(cj.fondo)}</div><button class="prim" data-cerrar-caja>🔒 Cerrar caja (corte)</button></div>`
      : `<div class="panel caja-estado"><div><b>🔒 Caja cerrada</b>${cj.cerro ? ` por ${esc(cj.cerro)}` : ''} a las ${(cj.cerrada || '').slice(11, 16)}</div><div class="fila"><button class="solo-enc" data-reabrir>🔓 Reabrir caja</button><a class="btn" href="#/corte">Ver corte</a></div></div>`;
  app.innerHTML = `
    <h1>Hola, ${esc(USR?.nombre || '')} 👋</h1>
    ${d.drive && d.drive.conectado && d.drive.diasSin >= 3 ? `<div class="panel caja-estado aviso-caja solo-enc"><div>☁️ <b>${d.drive.diasSin >= 999 ? 'Todavía no se ha subido ningún respaldo a Google Drive.' : `Hace ${d.drive.diasSin} días que no se sube el respaldo a Google Drive.`}</b> <span class="chico suave">Revisen que la laptop tenga internet.</span></div><a class="btn" href="#/respaldos">Ver respaldos</a></div>` : ''}
    ${d.sinCerrar.map((f) => `<div class="panel caja-estado aviso-caja"><div>⚠️ <b>El ${DIAS[new Date(f + 'T12:00').getDay()]} ${fFecha(f, false)} no se cerró la caja.</b> <span class="chico suave">Capturen lo que contaron ese día.</span></div><a class="btn" href="#/corte/${f}">Ir a ese corte</a></div>`).join('')}
    ${estadoCaja}
    ${ap.vencidos ? `<div class="panel caja-estado aviso-caja"><div>🏷️ <b>${ap.vencidos === 1 ? 'Hay 1 apartado vencido' : `Hay ${ap.vencidos} apartados vencidos`}.</b> <span class="chico suave">Llamen al cliente o decidan si se cancela.</span></div><a class="btn" href="#/apartados">Ver apartados</a></div>` : ''}
    ${pr.pares && pr.dias >= 7 ? `<div class="panel caja-estado aviso-caja"><div>🤝 <b>Hay ${pr.pares} ${pr.pares === 1 ? 'par prestado' : 'pares prestados'}; el más antiguo desde hace ${pr.dias} días.</b> <span class="chico suave">Pregunten si los van a regresar o a pagar.</span></div><a class="btn" href="#/prestamos">Ver préstamos</a></div>` : ''}
    <div class="fila" style="margin-bottom:16px">
      <a class="btn prim" href="#/vender" style="padding:12px 20px;font-size:16px">🛒 Nueva venta</a>
      <button data-abono style="padding:12px 20px;font-size:16px">💰 Registrar abono</button>
      <a class="btn" href="#/apartados" style="padding:12px 20px;font-size:16px">🏷️ Apartados</a>
      <a class="btn" href="#/corte" style="padding:12px 20px;font-size:16px">💵 Corte del día</a>
    </div>
    <div class="tarjetas solo-enc">
      <div class="tarjeta"><div class="etq">Vendido hoy (contado)</div><div class="num">${$m(d.hoy.contado)}</div></div>
      <div class="tarjeta"><div class="etq">Vendido hoy (fiado)</div><div class="num">${$m(d.hoy.credito)}</div></div>
      <div class="tarjeta"><div class="etq">Abonos de hoy</div><div class="num verde-t">${$m(d.hoy.abonos)}</div></div>
      <div class="tarjeta clic" data-ir="#/clientes?deudores"><div class="etq">Por cobrar (${d.cartera.deudores} clientes)</div><div class="num rojo">${$m(d.cartera.total)}</div></div>
    </div>
    <div class="tarjetas">
      <div class="tarjeta clic" data-ir="#/inventario"><div class="etq">Pares en inventario</div><div class="num">${d.piezas}</div>
        ${d.agotados ? `<div class="chico rojo">${d.agotados} ${d.agotados === 1 ? 'talla se agotó' : 'tallas se agotaron'}</div>` : ''}</div>
      <div class="tarjeta clic" data-ir="#/apartados"><div class="etq">🏷️ Apartados pendientes</div><div class="num">${ap.activos}</div>
        ${ap.vencidos ? `<div class="chico rojo">${ap.vencidos} ${ap.vencidos === 1 ? 'vencido' : 'vencidos'}</div>` : ''}${ap.por_vencer ? `<div class="chico" style="color:#8a5f08">${ap.por_vencer} por vencer (3 días)</div>` : ''}</div>
      ${pr.pares ? `<div class="tarjeta clic" data-ir="#/prestamos"><div class="etq">🤝 Pares prestados</div><div class="num">${pr.pares}</div><div class="chico suave">${pr.abiertos} ${pr.abiertos === 1 ? 'préstamo' : 'préstamos'} · el más antiguo hace ${pr.dias} ${pr.dias === 1 ? 'día' : 'días'}</div></div>` : ''}
    </div>
    <div class="panel">
      <div class="entre"><h2>Quién debe más</h2><a href="#/clientes?deudores" class="chico">Ver todos</a></div>
      ${deudores.length ? `<table><thead><tr><th>Cliente</th><th>Último abono</th><th class="num">Debe</th></tr></thead><tbody>
        ${deudores.slice(0, 8).map((c) => filaDeudor(c)).join('')}</tbody></table>` : '<div class="vacio">Nadie debe nada 🎉</div>'}
    </div>`;
  $$('[data-ir]').forEach((el) => el.onclick = () => location.hash = el.dataset.ir);
  $('[data-abrir]')?.addEventListener('click', () => abrirCaja(() => rutas.inicio()));
  $('[data-cerrar-caja]')?.addEventListener('click', () => cerrarCaja(isoDia(), () => { location.hash = '#/corte'; }));
  $('[data-reabrir]')?.addEventListener('click', () => reabrirCaja(isoDia(), () => rutas.inicio()));
  $$('tr[data-cliente]').forEach((tr) => tr.onclick = () => location.hash = '#/cliente/' + tr.dataset.cliente);
  $('[data-abono]').onclick = () => {
    const caja = abrirModal('<h2>Registrar abono</h2><p class="suave">¿Quién va a abonar?</p><div data-bc></div><div class="fila fin" style="margin-top:14px"><button data-cerrar>Cancelar</button></div>');
    caja.querySelector('[data-cerrar]').onclick = cerrarModal;
    buscadorClientes(caja.querySelector('[data-bc]'), (c) => {
      if (!(c.saldo > 0)) return aviso(`${c.nombre} no debe nada`, true);
      formAbono(c, () => navegar());
    });
  };
};

function filaDeudor(c) {
  const dias = diasDesde(c.ultimo_abono || c.ultimo_cargo);
  const alerta = dias == null ? '' : dias > 60 ? 'roja' : dias > 30 ? 'amarilla' : '';
  return `<tr class="clic" data-cliente="${c.id}">
    <td><b>${esc(c.nombre)}</b> <span class="suave chico">${esc(c.telefono)}</span></td>
    <td>${c.ultimo_abono ? fFecha(c.ultimo_abono, false) : '<span class="suave">nunca</span>'}
      ${alerta ? `<span class="etiqueta ${alerta}">hace ${dias} días</span>` : ''}</td>
    <td class="num rojo"><b>${$m(c.saldo)}</b></td></tr>`;
}

// =====================================================================
// VENDER (punto de venta)
// =====================================================================
const carrito = { items: [], tipo: 'contado', cliente: null, metodo: 'efectivo', descuento: 0, pago_inicial: 0, anticipo: 0, vence: '', recibe: '', notas: '' };
function vaciarCarrito() { Object.assign(carrito, { items: [], tipo: 'contado', cliente: null, metodo: 'efectivo', descuento: 0, pago_inicial: 0, anticipo: 0, vence: '', recibe: '', notas: '' }); }
const subtotalCarrito = () => r2(carrito.items.reduce((s, i) => s + i.cantidad * i.precio, 0));
const totalCarrito = () => r2(subtotalCarrito() - (Number(carrito.descuento) || 0));

rutas.vender = async () => {
  app.innerHTML = `
    <h1>Nueva venta</h1>
    <div class="cols-pos">
      <div>
        <div class="panel">
          <div class="fila"><input id="buscaProd" class="crecer" placeholder="Busca por marca, modelo o color… (Enter)" autocomplete="off">
          <button id="libre" title="Artículo que no está en el inventario">+ Artículo libre</button></div>
          <div id="resultados" class="lista-scroll" style="margin-top:10px"></div>
        </div>
      </div>
      <div>
        <div class="panel" id="panelCarrito"></div>
      </div>
    </div>`;
  const inp = $('#buscaProd');
  let t;
  const buscar = async () => {
    const lista = await GET('/api/productos?q=' + encodeURIComponent(inp.value.trim()));
    const res = $('#resultados');
    if (!lista.length) { res.innerHTML = '<div class="vacio">No hay productos con ese nombre.</div>'; return; }
    res.innerHTML = lista.slice(0, 40).map((p) => `
      <div class="resultado-prod">
        <div class="entre"><div><b>${esc(nombreProd(p))}</b> ${p.categoria ? `<span class="etiqueta">${esc(p.categoria)}</span>` : ''}</div><b>${$m(p.precio)}</b></div>
        <div class="tallas" style="margin-top:6px">
          ${p.tallas.length ? p.tallas.map((t) => `
            <div class="talla ${t.existencia <= 0 ? 'agotada' : ''}" data-p="${p.id}" data-t="${esc(t.talla)}">
              <b>${esc(t.talla)}</b><small>${t.existencia} ${t.existencia === 1 ? 'par' : 'pares'}</small></div>`).join('')
            : '<span class="suave chico">Sin tallas registradas</span>'}
        </div>
      </div>`).join('');
    $$('.talla:not(.agotada)', res).forEach((el) => el.onclick = async () => {
      const prod = await GET('/api/productos/' + el.dataset.p);
      const v = prod.variantes.find((x) => x.talla === el.dataset.t);
      agregarAlCarrito(prod, v);
    });
  };
  inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(buscar, 200); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(t); buscar(); } });
  $('#libre').onclick = () => {
    const caja = abrirModal(`
      <h2>Artículo libre</h2><p class="suave chico">Para cosas que no llevas en inventario (agujetas, plantillas, reparación…).</p>
      <form class="form">
        <label style="grid-column:1/-1">Descripción<input name="d" required></label>
        <label>Precio<input name="p" type="number" step="0.01" min="0" required></label>
        <label>Cantidad<input name="c" type="number" min="1" value="1" required></label>
        <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Agregar</button></div>
      </form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      carrito.items.push({ variante_id: null, descripcion: f.get('d').trim(), talla: '', cantidad: parseInt(f.get('c'), 10) || 1, precio: r2(f.get('p')), max: Infinity });
      cerrarModal(); pintarCarrito();
    };
  };
  buscar();
  pintarCarrito();
  inp.focus();
};

function agregarAlCarrito(prod, v) {
  const ya = carrito.items.find((i) => i.variante_id === v.id);
  if (ya) {
    if (ya.cantidad + 1 > v.existencia) return aviso(`Solo hay ${v.existencia} de la talla ${v.talla}`, true);
    ya.cantidad++;
  } else {
    carrito.items.push({ variante_id: v.id, descripcion: nombreProd(prod), talla: v.talla, cantidad: 1, precio: prod.precio, max: v.existencia });
  }
  aviso(`Agregado: ${nombreProd(prod)} #${v.talla}`);
  pintarCarrito();
}

function pintarCarrito() {
  const el = $('#panelCarrito');
  if (!el) return;
  const sub = subtotalCarrito(), total = totalCarrito();
  const credito = carrito.tipo === 'credito';
  const apartado = carrito.tipo === 'apartado';
  if (apartado && !carrito.vence) carrito.vence = masDias(30);
  const resta = r2(total - (Number(carrito.pago_inicial) || 0));
  const restaAp = r2(total - (Number(carrito.anticipo) || 0));
  el.innerHTML = `
    <div class="entre"><h2>Venta</h2>${carrito.items.length ? '<button class="chico peligro" id="vaciar">Vaciar</button>' : ''}</div>
    ${carrito.items.length ? `
    <table class="carrito"><thead><tr><th>Artículo</th><th>Cant.</th><th>Precio</th><th class="num">Importe</th><th></th></tr></thead><tbody>
      ${carrito.items.map((i, k) => `<tr>
        <td>${esc(i.descripcion)}${i.talla ? ` <span class="etiqueta">#${esc(i.talla)}</span>` : ''}</td>
        <td><input type="number" min="1" ${Number.isFinite(i.max) ? `max="${i.max}"` : ''} value="${i.cantidad}" data-cant="${k}" style="width:64px"></td>
        <td><input type="number" min="0" step="0.01" value="${i.precio}" data-precio="${k}" style="width:96px"></td>
        <td class="num">${$m(i.cantidad * i.precio)}</td>
        <td><button class="chico peligro" data-quitar="${k}" title="Quitar">✕</button></td></tr>`).join('')}
    </tbody></table>
    <div class="fila fin" style="margin-top:10px">
      <span class="suave">Subtotal ${$m(sub)}</span>
      <label style="flex-direction:row;align-items:center;gap:6px">Descuento $<input type="number" min="0" step="0.01" id="desc" value="${carrito.descuento || ''}" style="width:96px"></label>
    </div>
    <div class="entre" style="margin:12px 0"><span class="suave">Total</span><span class="total-grande">${$m(total)}</span></div>
    <hr style="border:none;border-top:1px solid var(--borde)">
    <div class="fila" style="margin:12px 0">
      <div class="seg"><button data-tipo="contado" class="${carrito.tipo === 'contado' ? 'on' : ''}">💵 Contado</button><button data-tipo="credito" class="${credito ? 'on' : ''}">📒 Fiado (crédito)</button><button data-tipo="apartado" class="${apartado ? 'on' : ''}">🏷️ Apartado</button></div>
    </div>
    <div id="zonaCliente" style="margin-bottom:12px"></div>
    <div class="form">
      ${credito ? `<label>Enganche (lo que paga hoy)<input type="number" min="0" step="0.01" id="enganche" value="${carrito.pago_inicial || ''}" placeholder="0"></label>` : ''}
      ${apartado ? `<label>Anticipo (lo que deja hoy)<input type="number" min="0" step="0.01" id="anticipo" value="${carrito.anticipo || ''}" placeholder="0"></label>` : ''}
      <label>Forma de pago<select id="metodo">${opcionesMetodo(carrito.metodo)}</select></label>
      ${apartado ? `<label>Fecha límite para liquidar<input type="date" id="vence" value="${carrito.vence}" min="${isoDia()}"></label>` : ''}
      ${carrito.tipo === 'contado' && carrito.metodo === 'efectivo' ? `<label>Recibe<input type="number" min="0" step="0.01" id="recibe" value="${carrito.recibe}"></label>` : ''}
    </div>
    ${credito ? `<p>Queda a deber: <b class="rojo">${$m(resta)}</b>${carrito.cliente ? ` · saldo anterior ${$m(carrito.cliente.saldo || 0)} → nuevo saldo <b>${$m((carrito.cliente.saldo || 0) + resta)}</b>` : ''}</p>` : ''}
    ${apartado ? `<p>Resta por pagar: <b class="rojo">${$m(restaAp)}</b> antes del <b>${fFecha(carrito.vence, false)}</b>.<br><span class="chico suave">Los pares se separan del inventario y se entregan cuando termine de pagar.</span></p>` : ''}
    ${carrito.tipo === 'contado' ? `<p id="cambio" style="font-size:18px;min-height:1em"></p>` : ''}
    <label style="margin-top:10px">Notas (opcional)<input id="notas" value="${esc(carrito.notas)}"></label>
    <div class="fila fin" style="margin-top:14px"><button class="verde grande" id="cobrar">${apartado ? `Apartar · recibir ${$m(carrito.anticipo || 0)}` : `${credito ? 'Registrar fiado' : 'Cobrar'} ${$m(total)}`}</button></div>
    ` : '<div class="vacio">Toca una talla para agregarla a la venta.</div>'}`;
  if (!carrito.items.length) return;

  $('#vaciar').onclick = () => { vaciarCarrito(); pintarCarrito(); };
  $$('[data-cant]', el).forEach((i) => i.onchange = () => {
    const it = carrito.items[i.dataset.cant];
    let v = parseInt(i.value, 10) || 1;
    if (v > it.max) { aviso(`Solo hay ${it.max} en existencia`, true); v = it.max; }
    it.cantidad = Math.max(1, v); pintarCarrito();
  });
  $$('[data-precio]', el).forEach((i) => i.onchange = () => { carrito.items[i.dataset.precio].precio = r2(i.value); pintarCarrito(); });
  $$('[data-quitar]', el).forEach((b) => b.onclick = () => { carrito.items.splice(b.dataset.quitar, 1); pintarCarrito(); });
  $('#desc').onchange = (e) => { carrito.descuento = r2(e.target.value); pintarCarrito(); };
  $$('[data-tipo]', el).forEach((b) => b.onclick = () => { carrito.tipo = b.dataset.tipo; pintarCarrito(); });
  $('#metodo').onchange = (e) => { carrito.metodo = e.target.value; pintarCarrito(); };
  const pintaCambio = () => {
    const pc = $('#cambio'); if (!pc) return;
    if (carrito.metodo !== 'efectivo' || carrito.recibe === '') { pc.innerHTML = ''; return; }
    const c = r2(Number(carrito.recibe) - total);
    pc.className = c < 0 ? 'rojo' : 'verde-t';
    pc.innerHTML = c < 0 ? 'Faltan ' + $m(-c) : 'Cambio: <b>' + $m(c) + '</b>';
  };
  if ($('#recibe')) $('#recibe').oninput = (e) => { carrito.recibe = e.target.value; pintaCambio(); };
  pintaCambio();
  if ($('#enganche')) $('#enganche').onchange = (e) => { carrito.pago_inicial = r2(e.target.value); pintarCarrito(); };
  if ($('#anticipo')) $('#anticipo').onchange = (e) => { carrito.anticipo = r2(e.target.value); pintarCarrito(); };
  if ($('#vence')) $('#vence').onchange = (e) => { carrito.vence = e.target.value; pintarCarrito(); };
  $('#notas').onchange = (e) => { carrito.notas = e.target.value; };

  const zc = $('#zonaCliente');
  if (carrito.cliente) {
    zc.innerHTML = `<div class="entre panel" style="margin:0;padding:10px 12px"><div>👤 <b>${esc(carrito.cliente.nombre)}</b>
      ${carrito.cliente.saldo > 0 ? `<span class="rojo chico"> · debe ${$m(carrito.cliente.saldo)}</span>` : ''}</div>
      <button class="chico" id="quitaCliente">Cambiar</button></div>`;
    $('#quitaCliente').onclick = () => { carrito.cliente = null; pintarCarrito(); };
  } else if (credito || apartado) {
    buscadorClientes(zc, (c) => { carrito.cliente = c; cerrarModal(); pintarCarrito(); });
  } else {
    zc.innerHTML = '<button class="chico" id="ponCliente">+ Asignar cliente (opcional)</button>';
    $('#ponCliente').onclick = () => { buscadorClientes(zc, (c) => { carrito.cliente = c; cerrarModal(); pintarCarrito(); }); $('[data-bc]', zc).focus(); };
  }
  $('#cobrar').onclick = cobrar;
}

async function cobrar() {
  if (carrito.tipo === 'apartado') return apartar();
  const credito = carrito.tipo === 'credito';
  if (credito && !carrito.cliente) return aviso('Elige a qué cliente se le fía', true);
  const total = totalCarrito();
  if (!credito && carrito.metodo === 'efectivo' && carrito.recibe !== '' && Number(carrito.recibe) < total) return aviso('Lo que recibe es menor al total', true);
  const btn = $('#cobrar'); btn.disabled = true;
  try {
    const venta = await POST('/api/ventas', {
      tipo: carrito.tipo, cliente_id: carrito.cliente?.id || null, metodo: carrito.metodo,
      descuento: carrito.descuento || 0, pago_inicial: carrito.pago_inicial || 0, notas: carrito.notas,
      recibido: !credito && carrito.metodo === 'efectivo' && carrito.recibe !== '' ? Number(carrito.recibe) : null,
      items: carrito.items.map((i) => ({ variante_id: i.variante_id, descripcion: i.descripcion, talla: i.talla, cantidad: i.cantidad, precio: i.precio })),
    });
    const cambio = !credito && carrito.recibe !== '' ? r2(Number(carrito.recibe) - total) : null;
    vaciarCarrito();
    mostrarVenta(venta, { recienHecha: true, cambio });
    rutas.vender();
  } catch (e) { err(e); btn.disabled = false; }
}

async function apartar() {
  if (!carrito.cliente) return aviso('Elige a qué cliente se le aparta', true);
  const total = totalCarrito();
  if (!(Number(carrito.anticipo) > 0)) return aviso('Escribe cuánto deja de anticipo', true);
  if (Number(carrito.anticipo) > total) return aviso('El anticipo es mayor al total', true);
  const btn = $('#cobrar'); btn.disabled = true;
  try {
    const a = await POST('/api/apartados', {
      cliente_id: carrito.cliente.id, metodo: carrito.metodo, descuento: carrito.descuento || 0,
      anticipo: carrito.anticipo, vence: carrito.vence, notas: carrito.notas,
      items: carrito.items.map((i) => ({ variante_id: i.variante_id, descripcion: i.descripcion, talla: i.talla, cantidad: i.cantidad, precio: i.precio })),
    });
    vaciarCarrito();
    mostrarApartado(a, { recien: true });
    rutas.vender();
  } catch (e) { err(e); btn.disabled = false; }
}

const NEGOCIO = 'Zapatería Liz';

// ---------- WhatsApp ----------
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
  }
  aviso('Copiado. Pégalo en WhatsApp con Ctrl + V');
}
function botonesWhats() {
  return '<button data-img-wa class="verde">🖼️ Copiar imagen para WhatsApp</button><button data-copiar-wa>📋 Copiar texto</button>';
}
function conectarWhats(caja, tel, texto, imagen = null) {
  caja.querySelector('[data-copiar-wa]')?.addEventListener('click', () => copiarTexto(texto()));
  caja.querySelector('[data-img-wa]')?.addEventListener('click', () => imagen ? imagen() : copiarImagen(texto()));
}

// Dibuja el comprobante (logo + texto) en una imagen PNG
let logoImg = null;
function cargarLogo() {
  if (logoImg) return Promise.resolve(logoImg);
  return new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(logoImg = i); i.onerror = mal; i.src = '/logo.png'; });
}
async function imagenComprobante(texto) {
  const logo = await cargarLogo();
  const W = 640, M = 36, FS = 24, LH = 34, LOGO = 240;
  const fuente = (neg) => `${neg ? 'bold ' : ''}${FS}px "DejaVu Sans Mono", ui-monospace, Consolas, monospace`;
  const medir = document.createElement('canvas').getContext('2d');
  // Prepara renglones: quita el nombre del negocio (ya va en el logo) y los * de negritas
  const crudas = texto.split('\n');
  crudas[0] = crudas[0].includes(' · ') ? crudas[0].split(' · ').slice(1).join(' · ') : crudas[0];
  const filas = [];
  crudas.forEach((t, n) => {
    const neg = /\*/.test(t); const limpio = t.replace(/\*/g, '');
    medir.font = fuente(neg);
    let linea = '';
    for (const palabra of limpio.split(' ')) {
      const prueba = linea ? linea + ' ' + palabra : palabra;
      if (medir.measureText(prueba).width > W - 2 * M && linea) { filas.push({ t: linea, neg, centro: n < 2 }); linea = '   ' + palabra; }
      else linea = prueba;
    }
    filas.push({ t: linea, neg, centro: n < 2 });
  });
  const H = M + LOGO + 20 + filas.length * LH + M;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.drawImage(logo, (W - LOGO) / 2, M, LOGO, LOGO);
  let y = M + LOGO + 20 + FS;
  g.fillStyle = '#222';
  for (const f of filas) {
    g.font = fuente(f.neg);
    if (f.t.startsWith('= ') || f.t.startsWith('*= ')) { g.fillStyle = '#7a1f1f'; }
    g.textAlign = f.centro ? 'center' : 'left';
    g.fillText(f.t, f.centro ? W / 2 : M, y);
    g.fillStyle = '#222';
    y += LH;
  }
  return new Promise((ok) => cv.toBlob(ok, 'image/png'));
}
// Dibuja el estado de cuenta del cliente como tabla (logo + movimientos + saldo)
const MAX_MOVS_IMG = 15;
async function imagenEstadoCuenta(c) {
  const logo = await cargarLogo();
  const W = 1000, M = 36, LOGO = 170;
  const F = (px, neg) => `${neg ? 'bold ' : ''}${px}px "Ubuntu", "DejaVu Sans", Arial, sans-serif`;
  const g0 = document.createElement('canvas').getContext('2d');
  // Columnas: fecha | concepto | cargo | abono | saldo
  const X = { fecha: M, concepto: M + 172, cargo: W - M - 290, abono: W - M - 150, saldo: W - M };
  // Divisiones entre columnas (donde va la raya vertical)
  const B = { izq: M - 10, concepto: X.concepto - 12, cargo: X.cargo - 128, abono: X.cargo + 12, saldo: X.abono + 12, der: W - M + 10 };
  const anchoConcepto = B.cargo - 14 - X.concepto;
  const partir = (t, px) => {
    g0.font = F(px); const out = []; let l = '';
    for (const w of String(t).split(' ')) {
      const p = l ? l + ' ' + w : w;
      if (g0.measureText(p).width > anchoConcepto && l) { out.push(l); l = w; } else l = p;
    }
    out.push(l); return out;
  };
  const movs = c.movimientos.filter((m) => !m.cancelado);      // del más nuevo al más viejo
  const vis = movs.slice(0, MAX_MOVS_IMG);
  const filas = vis.map((m) => {
    if (m.clase === 'cargo') {
      const desc = m.tipo === 'adeudo' ? m.notas || 'Saldo anterior'
        : `Compra #${m.id}: ` + m.items.map((i) => i.descripcion + (i.talla ? ' talla ' + i.talla : '') + (i.cantidad > 1 ? ' x' + i.cantidad : '')).join(', ');
      return { fecha: fFecha(m.fecha, false), lineas: partir(desc, 22),
        sub: m.pago_inicial > 0 ? partir(`Total ${$m(m.total)} − enganche ${$m(m.pago_inicial)}`, 18) : [],
        cargo: m.total < 0 ? '' : $m(m.total - m.pago_inicial), abono: m.total < 0 ? $m(-m.total) : '', saldo: $m(m.saldo) };
    }
    return { fecha: fFecha(m.fecha, false), lineas: partir(`Abono (${METODOS[m.metodo]})`, 22), sub: [], cargo: '', abono: $m(m.monto), saldo: $m(m.saldo) };
  });
  if (movs.length > vis.length) {
    const u = vis[vis.length - 1];
    const ant = u.clase === 'cargo' ? u.saldo - (u.total - u.pago_inicial) : u.saldo + u.monto;
    filas.push({ fecha: '', lineas: ['Saldo anterior'], sub: [], cargo: '', abono: '', saldo: $m(ant), gris: true });
  }
  filas.forEach((f) => { f.alto = 18 + f.lineas.length * 30 + f.sub.length * 24; });
  const ENC = M + LOGO + 95, CAB = 44;
  const H = ENC + CAB + filas.reduce((s, f) => s + f.alto, 0) + (filas.length ? 0 : 60) + 110;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.drawImage(logo, M, M, LOGO, LOGO);
  // Encabezado a la derecha del logo
  g.textAlign = 'right'; g.fillStyle = '#222';
  g.font = F(30, true); g.fillText('Estado de cuenta', W - M, M + 40);
  g.font = F(22); g.fillStyle = '#666'; g.fillText(fFecha(`${isoDia()} 00:00`, false), W - M, M + 74);
  g.fillStyle = '#666'; g.font = F(22); g.fillText(c.saldo < 0 ? 'Saldo a favor' : 'Saldo pendiente', W - M, M + 124);
  g.fillStyle = c.saldo > 0 ? '#b03a2e' : '#2e7d32'; g.font = F(44, true); g.fillText($m(Math.abs(c.saldo)), W - M, M + 172);
  g.textAlign = 'left'; g.fillStyle = '#222'; g.font = F(32, true);
  g.fillText(c.nombre, M, M + LOGO + 60);
  // Cabecera de la tabla
  // Fondos de color por columna y rayas verticales
  const finTabla = ENC + CAB + filas.reduce((s2, f) => s2 + f.alto, 0) + (filas.length ? 0 : 60);
  [[B.cargo, B.abono, '#fbecec'], [B.abono, B.saldo, '#eaf5eb'], [B.saldo, B.der, '#f1eee8']].forEach(([a, b2, col]) => {
    g.fillStyle = col; g.fillRect(a, ENC, b2 - a, finTabla - ENC);
  });
  g.fillStyle = '#f6f2ea'; g.fillRect(B.izq, ENC, B.cargo - B.izq, CAB);
  g.strokeStyle = '#c9bfae'; g.lineWidth = 1.5;
  [B.concepto, B.cargo, B.abono, B.saldo].forEach((x) => { g.beginPath(); g.moveTo(x, ENC); g.lineTo(x, finTabla); g.stroke(); });
  g.fillStyle = '#222';
  let y = ENC;
  g.font = F(18, true); g.fillStyle = '#444';
  g.fillText('FECHA', X.fecha, y + 28); g.fillText('CONCEPTO', X.concepto, y + 28);
  g.textAlign = 'right'; g.fillStyle = '#a33a2e'; g.fillText('CARGO', X.cargo, y + 28); g.fillStyle = '#2e7d32'; g.fillText('ABONO', X.abono, y + 28); g.fillStyle = '#444'; g.fillText('SALDO', X.saldo, y + 28);
  y += CAB;
  const raya = (yy, color = '#ddd5c8', ancho = 2) => { g.strokeStyle = color; g.lineWidth = ancho; g.beginPath(); g.moveTo(B.izq, yy); g.lineTo(B.der, yy); g.stroke(); };
  raya(y);
  if (!filas.length) { g.textAlign = 'left'; g.font = F(22); g.fillStyle = '#666'; g.fillText('Sin movimientos.', X.concepto, y + 40); y += 60; }
  for (const f of filas) {
    const base = y + 38;
    g.textAlign = 'left'; g.font = F(22); g.fillStyle = f.gris ? '#777' : '#222';
    g.fillText(f.fecha, X.fecha, base);
    f.lineas.forEach((l, i) => g.fillText(l, X.concepto, base + i * 30));
    g.font = F(18); g.fillStyle = '#666'; f.sub.forEach((l, i) => g.fillText(l, X.concepto, base + f.lineas.length * 30 - 4 + i * 24));
    g.textAlign = 'right'; g.font = F(22);
    g.fillStyle = '#a33a2e'; g.fillText(f.cargo, X.cargo, base);
    g.fillStyle = '#2e7d32'; g.fillText(f.abono, X.abono, base);
    g.font = F(22, !f.gris); g.fillStyle = f.gris ? '#777' : '#222'; g.fillText(f.saldo, X.saldo, base);
    y += f.alto; raya(y, '#eee8de', 1.5);
  }
  // Pie
  raya(y + 6, '#ddd5c8');
  g.textAlign = 'right'; g.font = F(26, true); g.fillStyle = c.saldo > 0 ? '#b03a2e' : '#2e7d32';
  g.fillText(c.saldo > 0 ? `Saldo pendiente: ${$m(c.saldo)}` : c.saldo < 0 ? `Saldo a su favor: ${$m(-c.saldo)}` : 'Cuenta liquidada ✔', W - M, y + 50);
  g.textAlign = 'center'; g.font = F(20); g.fillStyle = '#666';
  g.fillText(`¡Gracias por su preferencia! · ${NEGOCIO}`, W / 2, y + 92);
  return new Promise((ok) => cv.toBlob(ok, 'image/png'));
}
async function copiarImagen(texto, hacer = () => imagenComprobante(texto), archivo = 'comprobante.png') {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': hacer() })]);
    aviso('Imagen copiada. Pégala en WhatsApp con Ctrl + V');
  } catch (e) {
    // Si el navegador no deja copiar imágenes, se descarga el archivo
    const blob = await hacer();
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = archivo; a.click();
    aviso('No se pudo copiar; se descargó la imagen para que la adjuntes');
  }
}
function textoNota(v) {
  const L = [];
  L.push(`*${NEGOCIO.toUpperCase()}* · Nota #${v.id}`, fFecha(v.fecha));
  if (v.cliente) L.push(`Cliente: ${v.cliente}`);
  if (v.usuario) L.push(`Le atendió: ${v.usuario}`);
  L.push('');
  v.items.forEach((i) => L.push(`• ${i.cantidad} ${i.descripcion}${i.talla ? ' talla ' + i.talla : ''}: ${$m(i.importe)}${i.devuelto ? ` (regresó ${i.devuelto})` : ''}`));
  L.push('');
  if (v.descuento > 0) L.push(`Subtotal: ${$m(v.subtotal)}`, `Descuento: -${$m(v.descuento)}`);
  L.push(`*TOTAL: ${$m(v.total)}*`);
  if (v.credito_devolucion > 0) L.push(`Pagado con lo regresado: ${$m(v.credito_devolucion)}`);
  if (v.apartado_id) {
    L.push(`Pagado en el apartado #${v.apartado_id} ✅`);
  } else if (v.tipo === 'contado') {
    L.push(`Pagado (${METODOS[v.metodo]})`);
    if (v.recibido != null) L.push(`Recibido: ${$m(v.recibido)}`, `Cambio: ${$m(r2(v.recibido - v.total))}`);
    if (v.cliente_id && v.saldo_anterior > 0) L.push('', `Saldo pendiente de su cuenta: *${$m(v.saldo_anterior)}*`);
  } else {
    L.push('', '*Su cuenta:*', `Saldo anterior: ${$m(v.saldo_anterior)}`, `+ Esta compra: ${$m(v.total)}`);
    if (v.pago_inicial > 0) L.push(`− Abono / enganche: ${$m(v.pago_inicial)}`);
    L.push(`*= Saldo total pendiente: ${$m(v.saldo_despues)}*`);
    if (!v.cancelada && v.saldo_cliente !== v.saldo_despues) L.push(`(Saldo al día de hoy: ${$m(v.saldo_cliente)})`);
  }
  if (v.cancelada) L.push('', '*** NOTA CANCELADA ***');
  L.push('', '¡Gracias por su compra! 👞');
  return L.join('\n');
}

function htmlNota(v) {
  return `<div class="nota">
    <div style="text-align:center"><img src="/logo.png" alt="${NEGOCIO}" class="nota-logo"><br>Nota #${v.id}<br>${fFecha(v.fecha)}</div><hr>
    ${v.cliente ? `Cliente: ${esc(v.cliente)}<br>` : ''}${v.usuario ? `Atendió: ${esc(v.usuario)}<br>` : ''}
    <table>${v.items.map((i) => `<tr><td>${i.cantidad} ${esc(i.descripcion)}${i.talla ? ' talla ' + esc(i.talla) : ''}${i.devuelto ? ` <i>(regresó ${i.devuelto})</i>` : ''}</td><td style="text-align:right">${$m(i.importe)}</td></tr>`).join('')}</table><hr>
    ${v.descuento > 0 ? `Subtotal: ${$m(v.subtotal)}<br>Descuento: -${$m(v.descuento)}<br>` : ''}
    <b>TOTAL: ${$m(v.total)}</b><br>
    ${v.credito_devolucion > 0 ? `Pagado con lo regresado: ${$m(v.credito_devolucion)}<br>` : ''}
    ${v.apartado_id ? `Pagado en el apartado #${v.apartado_id}` : v.tipo === 'contado'
      ? `Pagado (${METODOS[v.metodo]})${v.recibido != null ? `<br>Recibido: ${$m(v.recibido)}<br>Cambio: ${$m(r2(v.recibido - v.total))}` : ''}${v.cliente_id && v.saldo_anterior > 0 ? `<hr>Saldo pendiente de su cuenta: <b>${$m(v.saldo_anterior)}</b>` : ''}`
      : `<hr><table>
          <tr><td>Saldo anterior</td><td style="text-align:right">${$m(v.saldo_anterior)}</td></tr>
          <tr><td>+ Esta compra</td><td style="text-align:right">${$m(v.total)}</td></tr>
          ${v.pago_inicial > 0 ? `<tr><td>− Abono / enganche</td><td style="text-align:right">${$m(v.pago_inicial)}</td></tr>` : ''}
          <tr><td><b>= Saldo pendiente</b></td><td style="text-align:right"><b>${$m(v.saldo_despues)}</b></td></tr></table>
        ${!v.cancelada && v.saldo_cliente !== v.saldo_despues ? `<div class="chico">Saldo al día de hoy: ${$m(v.saldo_cliente)}</div>` : ''}`}
    ${v.cancelada ? `<br><b>*** CANCELADA ***</b>${v.cancelada_por ? ' por ' + esc(v.cancelada_por) : ''}` : ''}
    ${v.devoluciones && v.devoluciones.length ? `<hr>${v.devoluciones.map((d) => `↩️ Cambio #${d.id} · ${fFecha(d.fecha, false)}: regresó ${$m(d.valor)}`).join('<br>')}` : ''}
    ${v.de_cambio ? `<hr>↩️ Cambio #${v.de_cambio.id} de la venta #${v.de_cambio.venta_id}` : ''}
    <hr><div style="text-align:center">¡Gracias por su compra!</div></div>`;
}

function mostrarVenta(v, { recienHecha = false, cambio = null, alCambiar } = {}) {
  const caja = abrirModal(`
    ${recienHecha ? `<h2 class="verde-t">✔ Venta registrada</h2>${cambio != null && cambio > 0 ? `<p style="font-size:22px">Cambio: <b>${$m(cambio)}</b></p>` : ''}` : `<h2>Venta #${v.id}</h2>`}
    ${htmlNota(v)}
    <div class="fila fin no-imprimir" style="margin-top:16px">
      ${!recienHecha && !v.cancelada && v.tipo !== 'adeudo' && !v.apartado_id && !v.prestamo_id && !(v.credito_devolucion > 0) && !(v.devoluciones || []).length ? '<button class="peligro solo-enc" data-cancelar>Cancelar venta</button>' : ''}
      ${!v.cancelada && ['contado', 'credito'].includes(v.tipo) && !v.prestamo_id && v.items.some((i) => i.cantidad > i.devuelto) ? '<button data-cambio>↩️ Cambio o devolución</button>' : ''}
      ${v.prestamo_id ? `<a class="btn" href="#/prestamo/${v.prestamo_id}" data-x2>Ver préstamo</a>` : ''}
      ${v.apartado_id ? `<a class="btn" href="#/apartado/${v.apartado_id}" data-x2>Ver apartado</a>` : ''}
      ${v.cliente_id ? `<a class="btn" href="#/cliente/${v.cliente_id}" data-x2>Ver cliente</a>` : ''}
      ${botonesWhats()}
      <button data-imprimir>🖨️ Imprimir nota</button>
      <button class="prim" data-x>Listo</button>
    </div>`);
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelectorAll('[data-x2]').forEach((a) => a.addEventListener('click', cerrarModal));
  caja.querySelector('[data-imprimir]').onclick = () => window.print();
  conectarWhats(caja, v.cliente_tel, () => textoNota(v));
  caja.querySelector('[data-cambio]')?.addEventListener('click', () => formCambio(v, alCambiar));
  caja.querySelector('[data-cancelar]')?.addEventListener('click', async () => {
    if (!(await confirmar(`Se cancelará la venta #${v.id} por ${$m(v.total)}. Los zapatos regresan al inventario${v.tipo === 'credito' ? ' y se le quita el cargo al cliente' : ''}. Si pagó algo en ese momento, devuélveselo.`, 'Sí, cancelar venta'))) return;
    try { await POST(`/api/ventas/${v.id}/cancelar`); aviso('Venta cancelada'); alCambiar ? alCambiar() : navegar(); } catch (e) { err(e); }
  });
  setTimeout(() => caja.querySelector('[data-x]').focus(), 40);
}
async function verVenta(id, alCambiar) { try { mostrarVenta(await GET('/api/ventas/' + id), { alCambiar }); } catch (e) { err(e); } }

// =====================================================================
// CLIENTES
// =====================================================================
rutas.clientes = async () => {
  const soloDeudores = location.hash.includes('deudores');
  app.innerHTML = `
    <div class="entre"><h1>Clientes y fiados</h1><button class="prim" id="nuevo">+ Nuevo cliente</button></div>
    <div class="panel">
      <div class="fila"><input id="q" class="crecer" placeholder="Buscar por nombre o teléfono…">
      <label style="flex-direction:row;align-items:center;gap:6px;color:var(--texto);font-size:15px"><input type="checkbox" id="deud" ${soloDeudores ? 'checked' : ''}> Solo los que deben</label></div>
      <div id="lista" style="margin-top:12px"></div>
    </div>`;
  const cargar = async () => {
    const lista = await GET(`/api/clientes?q=${encodeURIComponent($('#q').value.trim())}&deudores=${$('#deud').checked ? 1 : 0}`);
    const total = lista.reduce((s, c) => s + Math.max(0, c.saldo), 0);
    $('#lista').innerHTML = lista.length ? `
      <table><thead><tr><th>Cliente</th><th>Último abono</th><th class="num">Debe</th></tr></thead>
      <tbody>${lista.map((c) => c.saldo > 0 ? filaDeudor(c) : `<tr class="clic" data-cliente="${c.id}"><td><b>${esc(c.nombre)}</b> <span class="suave chico">${esc(c.telefono)}</span></td><td class="suave">${c.ultimo_abono ? fFecha(c.ultimo_abono, false) : ''}</td><td class="num suave">${c.saldo < 0 ? 'a favor ' + $m(-c.saldo) : '—'}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>${lista.length} clientes</td><td class="num">Total por cobrar</td><td class="num rojo">${$m(total)}</td></tr></tfoot></table>`
      : '<div class="vacio">No hay clientes que coincidan.</div>';
    $$('tr[data-cliente]').forEach((tr) => tr.onclick = () => location.hash = '#/cliente/' + tr.dataset.cliente);
  };
  let t;
  $('#q').oninput = () => { clearTimeout(t); t = setTimeout(cargar, 200); };
  $('#deud').onchange = cargar;
  $('#nuevo').onclick = () => formCliente(null, (c) => location.hash = '#/cliente/' + c.id);
  await cargar();
  $('#q').focus();
};

function formCliente(c, alGuardar, nombreInicial = '') {
  const caja = abrirModal(`
    <h2>${c ? 'Editar cliente' : 'Nuevo cliente'}</h2>
    <form class="form">
      <label style="grid-column:1/-1">Nombre<input name="nombre" required value="${esc(c?.nombre ?? nombreInicial)}"></label>
      <label>Teléfono<input name="telefono" value="${esc(c?.telefono ?? '')}"></label>
      <label style="grid-column:1/-1">Notas (dirección, referencias…)<textarea name="notas" rows="2">${esc(c?.notas ?? '')}</textarea></label>
      ${!c ? `<label style="grid-column:1/-1">¿Ya debía algo en el cuaderno? (opcional)<input name="adeudo" type="number" step="0.01" min="0" placeholder="0.00"></label>` : ''}
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Guardar</button></div>
    </form>`);
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      let r;
      if (c) r = await PUT('/api/clientes/' + c.id, f);
      else {
        try { r = await POST('/api/clientes', f); }
        catch (ex) {
          if (!/Ya existe/.test(ex.message)) throw ex;
          if (!(await confirmar(esc(ex.message) + '. ¿Es otra persona con el mismo nombre?', 'Sí, es otra persona', false))) return;
          r = await POST('/api/clientes', { ...f, forzar: true });
        }
        if (Number(f.adeudo) > 0) { const s = await POST(`/api/clientes/${r.id}/adeudo`, { monto: f.adeudo }); r.saldo = s.saldo; }
      }
      cerrarModal(); aviso('Cliente guardado'); alGuardar && alGuardar(r);
    } catch (ex) { err(ex); }
  };
}

function textoAbono(c, m) {
  const antes = m.saldo + m.monto;
  const L = [`*${NEGOCIO.toUpperCase()}* · Comprobante de abono #${m.id}`, fFecha(m.fecha), `Cliente: ${c.nombre}`];
  if (m.usuario) L.push(`Le atendió: ${m.usuario}`);
  L.push('', `Saldo anterior: ${$m(antes)}`, `− Abono (${METODOS[m.metodo]}): ${$m(m.monto)}`,
    m.saldo > 0 ? `*= Saldo pendiente: ${$m(m.saldo)}*` : '*= Cuenta liquidada* ✅');
  if (!m.cancelado && c.saldo !== m.saldo) L.push(`(Saldo al día de hoy: ${$m(c.saldo)})`);
  if (m.cancelado) L.push('', '*** ABONO CANCELADO ***');
  L.push('', '¡Gracias por su pago! 👞');
  return L.join('\n');
}
function mostrarAbono(c, m, recien = false) {
  const antes = m.saldo + m.monto;
  const caja = abrirModal(`
    ${recien ? `<h2 class="verde-t">✔ Abono registrado</h2>` : `<h2>Abono #${m.id}</h2>`}
    <div class="nota">
      <div style="text-align:center"><img src="/logo.png" alt="${NEGOCIO}" class="nota-logo"><br>Comprobante de abono #${m.id}<br>${fFecha(m.fecha)}</div><hr>
      Cliente: ${esc(c.nombre)}<br>${m.usuario ? `Atendió: ${esc(m.usuario)}<br>` : ''}<hr>
      <table>
        <tr><td>Saldo anterior</td><td style="text-align:right">${$m(antes)}</td></tr>
        <tr><td>− Abono (${METODOS[m.metodo]})</td><td style="text-align:right">${$m(m.monto)}</td></tr>
        <tr><td><b>= ${m.saldo > 0 ? 'Saldo pendiente' : 'Cuenta liquidada'}</b></td><td style="text-align:right"><b>${$m(m.saldo)}</b></td></tr>
      </table>
      ${!m.cancelado && c.saldo !== m.saldo ? `<div class="chico">Saldo al día de hoy: ${$m(c.saldo)}</div>` : ''}
      ${m.cancelado ? '<br><b>*** CANCELADO ***</b>' : ''}
      <hr><div style="text-align:center">¡Gracias por su pago!</div></div>
    <div class="fila fin no-imprimir" style="margin-top:16px">
      ${botonesWhats()}
      <button data-imprimir>🖨️ Imprimir</button>
      <button class="prim" data-x>Listo</button>
    </div>`);
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelector('[data-imprimir]').onclick = () => window.print();
  conectarWhats(caja, c.telefono, () => textoAbono(c, m));
}
async function verAbono(clienteId, abonoId, recien = false) {
  const c = await GET('/api/clientes/' + clienteId);
  const m = c.movimientos.find((x) => x.clase === 'abono' && x.id === Number(abonoId));
  if (m) mostrarAbono(c, m, recien);
}

function formAbono(c, alGuardar) {
  const caja = abrirModal(`
    <h2>Abono de ${esc(c.nombre)}</h2>
    <p>Debe: <b class="rojo" style="font-size:20px">${$m(c.saldo)}</b></p>
    <form class="form">
      <label>Monto del abono<input name="monto" type="number" step="0.01" min="0.01" max="${c.saldo}" required></label>
      <label>Forma de pago<select name="metodo">${opcionesMetodo()}</select></label>
      <label>Fecha<input name="fecha" type="date" value="${isoDia()}" max="${isoDia()}"></label>
      <label style="grid-column:1/-1">Notas (opcional)<input name="notas"></label>
      <p class="chico suave" style="grid-column:1/-1" data-queda></p>
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-todo>Liquidar todo</button><button type="button" data-x>Cancelar</button><button class="verde">Registrar abono</button></div>
    </form>`);
  const monto = caja.querySelector('[name=monto]');
  const queda = () => { caja.querySelector('[data-queda]').textContent = monto.value ? `Después del abono debe: ${$m(c.saldo - Number(monto.value))}` : ''; };
  monto.oninput = queda;
  caja.querySelector('[data-todo]').onclick = () => { monto.value = c.saldo; queda(); };
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (f.fecha === isoDia()) delete f.fecha;
    try {
      const r = await POST('/api/abonos', { ...f, cliente_id: c.id });
      cerrarModal(); aviso(r.saldo > 0 ? `Abono registrado. Ahora debe ${$m(r.saldo)}` : '¡Cuenta liquidada! 🎉');
      alGuardar && await alGuardar(r);
      await verAbono(c.id, r.id, true);
    } catch (ex) { err(ex); }
  };
}

rutas.cliente = async (id) => {
  const [c, aps, prs] = await Promise.all([GET('/api/clientes/' + id), GET('/api/apartados?cliente_id=' + id), GET('/api/prestamos?cliente_id=' + id)]);
  app.innerHTML = `
    <div class="entre no-imprimir"><a href="#/clientes" class="chico">← Clientes</a></div>
    <div class="solo-imprimir" style="text-align:center;margin-bottom:10px"><img src="/logo.png" alt="${NEGOCIO}" style="width:120px;height:120px"><div style="font-weight:700;font-size:20px">Estado de cuenta · ${fFecha(`${isoDia()} 00:00`, false)}</div></div>
    <div class="entre"><div><h1 style="margin-bottom:4px">${esc(c.nombre)}</h1>
      <div class="suave">${c.telefono ? '📞 ' + esc(c.telefono) : ''} <span class="no-imprimir">${c.notas ? ' · ' + esc(c.notas) : ''}</span></div></div>
      <div style="text-align:right"><div class="suave chico">${c.saldo < 0 ? 'Saldo a favor' : 'Debe'}</div><div class="total-grande ${c.saldo > 0 ? 'rojo' : 'verde-t'}">${$m(Math.abs(c.saldo))}</div></div>
    </div>
    <div class="fila no-imprimir" style="margin:14px 0">
      <button class="verde" id="abonar" ${c.saldo <= 0 ? 'disabled' : ''}>💰 Registrar abono</button>
      <button id="fiar">🛒 Venderle</button>
      <button id="apartarle">🏷️ Apartarle</button>
      <button id="prestarle" class="solo-enc">🤝 Prestarle pares</button>
      <button id="adeudo" class="solo-enc">📒 Agregar saldo del cuaderno</button>
      <button id="editar">✏️ Editar datos</button>
      <button id="imprimir">🖨️ Estado de cuenta</button>
      ${botonesWhats()}
      ${c.saldo <= 0 ? '<button class="peligro solo-enc" id="baja">Dar de baja</button>' : ''}
    </div>
    <div class="panel">
      <h2>Movimientos</h2>
      ${c.movimientos.length ? `<table class="edo"><thead><tr><th>Fecha</th><th>Concepto</th><th class="num">Cargo</th><th class="num">Abono</th><th class="num">Saldo</th><th class="no-imprimir"></th></tr></thead><tbody>
      ${c.movimientos.map((m) => m.clase === 'cargo' ? `
        <tr class="${m.cancelado ? 'cancelado' : ''}">
          <td>${fFecha(m.fecha)}</td>
          <td>${m.tipo === 'adeudo' ? (m.total < 0 ? '↩️ ' : '📒 ') + esc(m.notas) : `🛒 Compra #${m.id}: ${m.items.map((i) => esc(i.descripcion) + (i.talla ? ' talla ' + esc(i.talla) : '') + (i.cantidad > 1 ? ' x' + i.cantidad : '')).join(', ')}`}
            ${quien(m.usuario)}${m.pago_inicial > 0 ? `<div class="chico suave">Total ${$m(m.total)} − ${(m.notas || '').startsWith('Cambio #') ? 'lo regresado' : 'enganche'} ${$m(m.pago_inicial)}</div>` : ''}</td>
          ${m.total < 0 ? `<td></td><td class="num verde-t">${$m(-m.total)}</td>` : `<td class="num">${$m(m.total - m.pago_inicial)}</td><td></td>`}<td class="num">${m.cancelado ? '' : $m(m.saldo)}</td>
          <td class="no-imprimir">${m.tipo !== 'adeudo' ? `<button class="chico" data-venta="${m.id}">Ver</button>` : !m.cancelado && m.total > 0 ? `<button class="chico peligro solo-enc" data-canc-adeudo="${m.id}">Cancelar</button>` : ''}</td>
        </tr>` : `
        <tr class="${m.cancelado ? 'cancelado' : ''}">
          <td>${fFecha(m.fecha)}</td><td>💰 Abono (${METODOS[m.metodo]})${m.notas ? ' · ' + esc(m.notas) : ''}${quien(m.usuario)}</td>
          <td></td><td class="num verde-t">${$m(m.monto)}</td><td class="num">${m.cancelado ? '' : $m(m.saldo)}</td>
          <td class="no-imprimir"><button class="chico" data-ver-abono="${m.id}">Ver</button> ${!m.cancelado ? `<button class="chico peligro solo-enc" data-canc-abono="${m.id}">Cancelar</button>` : ''}</td>
        </tr>`).join('')}
      </tbody></table>` : '<div class="vacio">Sin movimientos a crédito.</div>'}
    </div>
    ${aps.length ? `<div class="panel no-imprimir"><h2>🏷️ Apartados</h2><table><tbody>
      ${aps.map((a) => `<tr class="clic ${a.estado === 'cancelado' ? 'cancelado' : ''}" data-ap="${a.id}"><td>${fFecha(a.fecha, false)}</td><td>Apartado #${a.id} <span class="chico">${esc(a.articulos || '')}</span></td>
        <td>${etiquetaApartado(a)}</td><td class="num">${a.estado === 'activo' ? `resta <b class="rojo">${$m(a.resta)}</b>` : $m(a.total)}</td></tr>`).join('')}
    </tbody></table></div>` : ''}
    ${prs.length ? `<div class="panel no-imprimir"><h2>🤝 Préstamos</h2><table><tbody>
      ${prs.map((p) => `<tr class="clic" data-pr="${p.id}"><td>${fFecha(p.fecha, false)}</td><td>Préstamo #${p.id} <span class="chico">${esc(p.articulos || '')}</span></td>
        <td>${p.estado === 'abierto' ? `<span class="etiqueta amarilla">${p.pendientes} pendientes</span>` : '<span class="etiqueta verde">Cerrado</span>'}</td></tr>`).join('')}
    </tbody></table></div>` : ''}
    ${c.contado.length ? `<div class="panel no-imprimir"><h2>Compras de contado</h2><table><tbody>
      ${c.contado.map((v) => `<tr class="clic ${v.cancelada ? 'cancelado' : ''}" data-venta="${v.id}"><td>${fFecha(v.fecha)}</td><td>Venta #${v.id}</td><td class="num">${$m(v.total)}</td></tr>`).join('')}
    </tbody></table></div>` : ''}`;
  const recargar = () => rutas.cliente(id);
  $('#abonar').onclick = () => formAbono(c, recargar);
  $('#fiar').onclick = () => { carrito.cliente = { id: c.id, nombre: c.nombre, saldo: c.saldo }; carrito.tipo = 'credito'; location.hash = '#/vender'; };
  $('#apartarle').onclick = () => { carrito.cliente = { id: c.id, nombre: c.nombre, saldo: c.saldo }; carrito.tipo = 'apartado'; location.hash = '#/vender'; };
  $$('tr[data-pr]').forEach((tr) => tr.onclick = () => location.hash = '#/prestamo/' + tr.dataset.pr);
  $('#prestarle').onclick = () => formPrestamo({ id: c.id, nombre: c.nombre });
  $$('tr[data-ap]').forEach((tr) => tr.onclick = () => location.hash = '#/apartado/' + tr.dataset.ap);
  $('#editar').onclick = () => formCliente(c, recargar);
  $('#imprimir').onclick = imprimirPagina;
  $$('[data-ver-abono]').forEach((b) => b.onclick = () => mostrarAbono(c, c.movimientos.find((x) => x.clase === 'abono' && x.id === Number(b.dataset.verAbono))));
  conectarWhats(app, c.telefono, () => {
    const movs = c.movimientos.filter((m) => !m.cancelado);   // vienen del más nuevo al más viejo
    const ultimos = movs.slice(0, 10).reverse();
    const L = [`Hola ${c.nombre} 👋`, `Te compartimos tu estado de cuenta en *${NEGOCIO}*:`, ''];
    if (ultimos.length) {
      if (movs.length > ultimos.length) L.push(`Saldo anterior: ${$m(ultimos[0].clase === 'cargo' ? ultimos[0].saldo - (ultimos[0].total - ultimos[0].pago_inicial) : ultimos[0].saldo + ultimos[0].monto)}`);
      ultimos.forEach((m) => {
        const f = fFecha(m.fecha, false);
        if (m.clase === 'cargo') {
          const art = m.tipo === 'adeudo' ? m.notas : m.items.map((i) => i.descripcion + (i.talla ? ' talla ' + i.talla : '')).join(', ');
          if (m.total < 0) { L.push(`↩️ ${f} · ${art}`, `   −${$m(-m.total)} → saldo ${$m(m.saldo)}`); return; }
          L.push(`🛒 ${f} · ${m.tipo === 'adeudo' ? art : 'Compra: ' + art}`);
          L.push(m.pago_inicial > 0 ? `   +${$m(m.total)} − enganche ${$m(m.pago_inicial)} → saldo ${$m(m.saldo)}` : `   +${$m(m.total)} → saldo ${$m(m.saldo)}`);
        } else {
          L.push(`💰 ${f} · Abono (${METODOS[m.metodo]})`, `   −${$m(m.monto)} → saldo ${$m(m.saldo)}`);
        }
      });
      L.push('');
    }
    L.push(c.saldo > 0 ? `*Saldo pendiente: ${$m(c.saldo)}*` : c.saldo < 0 ? `*Saldo a tu favor: ${$m(-c.saldo)}*` : '*Tu cuenta está liquidada* ✅');
    L.push('', '¡Gracias por tu preferencia!');
    return L.join('\n');
  }, () => copiarImagen('', () => imagenEstadoCuenta(c), `estado-cuenta-${c.nombre.replace(/[^\w]+/g, '-')}.png`));
  $('#baja')?.addEventListener('click', async () => {
    if (!(await confirmar(`${esc(c.nombre)} ya no aparecerá en la lista de clientes.`, 'Dar de baja'))) return;
    try { await POST(`/api/clientes/${c.id}/baja`); location.hash = '#/clientes'; } catch (e) { err(e); }
  });
  $('#adeudo').onclick = () => {
    const caja = abrirModal(`
      <h2>Saldo del cuaderno</h2><p class="suave chico">Úsalo para pasar lo que el cliente ya debía antes de usar el sistema.</p>
      <form class="form">
        <label>Monto<input name="monto" type="number" step="0.01" min="0.01" required></label>
        <label>Fecha<input name="fecha" type="date" value="${isoDia()}"></label>
        <label style="grid-column:1/-1">Concepto<input name="notas" value="Saldo anterior (cuaderno)"></label>
        <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Agregar</button></div>
      </form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try { await POST(`/api/clientes/${c.id}/adeudo`, Object.fromEntries(new FormData(e.target))); cerrarModal(); aviso('Saldo agregado'); recargar(); } catch (ex) { err(ex); }
    };
  };
  $$('[data-venta]').forEach((b) => b.onclick = () => verVenta(b.dataset.venta, recargar));
  $$('[data-canc-abono]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Se cancelará este abono y el cliente volverá a deber esa cantidad.', 'Cancelar abono'))) return;
    try { await POST(`/api/abonos/${b.dataset.cancAbono}/cancelar`); aviso('Abono cancelado'); recargar(); } catch (e) { err(e); }
  });
  $$('[data-canc-adeudo]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Se quitará este saldo del cuaderno.', 'Quitar saldo'))) return;
    try { await POST(`/api/ventas/${b.dataset.cancAdeudo}/cancelar`); aviso('Saldo quitado'); recargar(); } catch (e) { err(e); }
  });
};

// =====================================================================
// APARTADOS
// =====================================================================
function etiquetaApartado(a) {
  if (a.estado === 'entregado') return '<span class="etiqueta verde">Entregado</span>';
  if (a.estado === 'cancelado') return '<span class="etiqueta">Cancelado</span>';
  const dias = a.dias ?? Math.round((new Date(a.vence + 'T12:00') - new Date(isoDia() + 'T12:00')) / 864e5);
  if (dias < 0) return `<span class="etiqueta roja">Vencido hace ${-dias} ${dias === -1 ? 'día' : 'días'}</span>`;
  if (dias === 0) return '<span class="etiqueta roja">Vence hoy</span>';
  return `<span class="etiqueta ${dias <= 3 ? 'amarilla' : ''}">Vence en ${dias} ${dias === 1 ? 'día' : 'días'}</span>`;
}

function textoApartado(a) {
  const L = [`*${NEGOCIO.toUpperCase()}* · Apartado #${a.id}`, fFecha(a.fecha), `Cliente: ${a.cliente}`];
  if (a.usuario) L.push(`Le atendió: ${a.usuario}`);
  L.push('');
  a.items.forEach((i) => L.push(`• ${i.cantidad} ${i.descripcion}${i.talla ? ' talla ' + i.talla : ''}: ${$m(i.importe)}`));
  L.push('');
  if (a.descuento > 0) L.push(`Subtotal: ${$m(a.subtotal)}`, `Descuento: -${$m(a.descuento)}`);
  L.push(`*TOTAL: ${$m(a.total)}*`, '', '*Pagos:*');
  a.pagos.filter((p) => !p.cancelado).forEach((p) => L.push(p.tipo === 'devolucion'
    ? `${fFecha(p.fecha, false)} · Devolución: −${$m(p.monto)}`
    : `${fFecha(p.fecha, false)} · ${p.notas || 'Abono'} (${METODOS[p.metodo]}): ${$m(p.monto)}`));
  L.push(`Pagado: ${$m(a.pagado)}`);
  if (a.estado === 'activo') {
    L.push(a.resta > 0 ? `*= Resta: ${$m(a.resta)}*` : '*= Liquidado* ✅, listo para entregar', '', `Fecha límite para liquidar: *${fFecha(a.vence, false)}*`);
  } else if (a.estado === 'entregado') L.push('', `*ENTREGADO* ✅ ${fFecha(a.cerrado, false)}`);
  else L.push('', `*** APARTADO CANCELADO ***${a.devuelto > 0 ? ` · se devolvió ${$m(a.devuelto)}` : ''}`);
  L.push('', '¡Gracias por su preferencia! 👞');
  return L.join('\n');
}

function htmlApartado(a) {
  const fila = (t, v, neg = false) => `<tr><td>${neg ? '<b>' + t + '</b>' : t}</td><td style="text-align:right">${neg ? '<b>' + v + '</b>' : v}</td></tr>`;
  return `<div class="nota">
    <div style="text-align:center"><img src="/logo.png" alt="${NEGOCIO}" class="nota-logo"><br><b>APARTADO #${a.id}</b><br>${fFecha(a.fecha)}</div><hr>
    Cliente: ${esc(a.cliente)}<br>${a.usuario ? `Atendió: ${esc(a.usuario)}<br>` : ''}
    <table>${a.items.map((i) => fila(`${i.cantidad} ${esc(i.descripcion)}${i.talla ? ' talla ' + esc(i.talla) : ''}`, $m(i.importe))).join('')}</table><hr>
    <table>${a.descuento > 0 ? fila('Subtotal', $m(a.subtotal)) + fila('Descuento', '-' + $m(a.descuento)) : ''}${fila('TOTAL', $m(a.total), true)}</table><hr>
    <table>${a.pagos.filter((p) => !p.cancelado).map((p) => fila(`${fFecha(p.fecha, false)} ${p.tipo === 'devolucion' ? 'Devolución' : esc(p.notas || 'Abono')} (${METODOS[p.metodo]})`, (p.tipo === 'devolucion' ? '−' : '') + $m(p.monto))).join('')}
      ${fila('Pagado', $m(a.pagado))}
      ${a.estado === 'activo' ? fila(a.resta > 0 ? '= Resta' : '= Liquidado', $m(a.resta), true) : ''}</table>
    ${a.estado === 'activo' ? `<hr>Fecha límite para liquidar:<br><b>${fFecha(a.vence, false)}</b>` : ''}
    ${a.estado === 'entregado' ? `<hr><b>ENTREGADO</b> ${fFecha(a.cerrado)}${a.cerro ? ' · ' + esc(a.cerro) : ''}` : ''}
    ${a.estado === 'cancelado' ? `<hr><b>*** CANCELADO ***</b>${a.devuelto > 0 ? `<br>Se devolvió ${$m(a.devuelto)}` : ''}` : ''}
    <hr><div style="text-align:center">¡Gracias por su preferencia!</div></div>`;
}

function mostrarApartado(a, { recien = false } = {}) {
  const caja = abrirModal(`
    ${recien ? `<h2 class="verde-t">✔ Apartado registrado</h2>` : `<h2>Apartado #${a.id}</h2>`}
    ${htmlApartado(a)}
    <div class="fila fin no-imprimir" style="margin-top:16px">
      <a class="btn" href="#/apartado/${a.id}" data-x2>Ver apartado</a>
      ${botonesWhats()}
      <button data-imprimir>🖨️ Imprimir</button>
      <button class="prim" data-x>Listo</button>
    </div>`);
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelector('[data-x2]').onclick = cerrarModal;
  caja.querySelector('[data-imprimir]').onclick = () => window.print();
  conectarWhats(caja, a.cliente_tel, () => textoApartado(a));
  setTimeout(() => caja.querySelector('[data-x]').focus(), 40);
}

rutas.apartados = async () => {
  const ESTADOS = { activo: 'Pendientes', entregado: 'Entregados', cancelado: 'Cancelados', '': 'Todos' };
  let estado = 'activo';
  app.innerHTML = `
    <div class="entre"><h1>Apartados</h1><button class="prim" id="nuevo">+ Nuevo apartado</button></div>
    <div class="panel">
      <div class="fila"><div class="seg">${Object.entries(ESTADOS).map(([k, v]) => `<button data-e="${k}" class="${k === estado ? 'on' : ''}">${v}</button>`).join('')}</div>
        <input id="q" class="crecer" placeholder="Buscar por cliente, teléfono o número de apartado…"></div>
      <div id="lista" style="margin-top:12px"></div>
    </div>`;
  const cargar = async () => {
    const lista = await GET(`/api/apartados?estado=${estado}&q=${encodeURIComponent($('#q').value.trim())}`);
    const resta = lista.reduce((s, a) => s + a.resta, 0);
    $('#lista').innerHTML = lista.length ? `<table><thead><tr><th>#</th><th>Cliente</th><th>Artículos</th><th>Estado</th><th class="num">Total</th><th class="num">Pagado</th><th class="num">Resta</th></tr></thead><tbody>
      ${lista.map((a) => `<tr class="clic ${a.estado === 'cancelado' ? 'cancelado' : ''}" data-ap="${a.id}"><td>${a.id}</td>
        <td><b>${esc(a.cliente)}</b> <span class="suave chico">${esc(a.cliente_tel || '')}</span><div class="chico suave">${fFecha(a.fecha, false)}</div></td>
        <td class="chico">${esc(a.articulos || '')}</td><td>${etiquetaApartado(a)}${a.estado === 'activo' ? `<div class="chico suave">límite ${fFecha(a.vence, false)}</div>` : ''}</td>
        <td class="num">${$m(a.total)}</td><td class="num verde-t">${$m(a.pagado)}</td><td class="num ${a.resta > 0 ? 'rojo' : ''}"><b>${a.estado === 'activo' ? $m(a.resta) : '—'}</b></td></tr>`).join('')}
      </tbody>${estado === 'activo' ? `<tfoot><tr><td colspan="6">${lista.length} apartados pendientes · por cobrar</td><td class="num rojo">${$m(resta)}</td></tr></tfoot>` : ''}</table>`
      : `<div class="vacio">${estado === 'activo' ? 'No hay apartados pendientes.' : 'No hay apartados.'}</div>`;
    $$('tr[data-ap]').forEach((tr) => tr.onclick = () => location.hash = '#/apartado/' + tr.dataset.ap);
  };
  $$('[data-e]').forEach((b) => b.onclick = () => { estado = b.dataset.e; $$('[data-e]').forEach((x) => x.classList.toggle('on', x === b)); cargar(); });
  let t;
  $('#q').oninput = () => { clearTimeout(t); t = setTimeout(cargar, 200); };
  $('#nuevo').onclick = () => { carrito.tipo = 'apartado'; location.hash = '#/vender'; };
  await cargar();
};

rutas.apartado = async (id) => {
  const a = await GET('/api/apartados/' + id);
  const activo = a.estado === 'activo';
  app.innerHTML = `
    <a href="#/apartados" class="chico">← Apartados</a>
    <div class="entre"><div><h1 style="margin-bottom:4px">Apartado #${a.id} ${etiquetaApartado(a)}</h1>
      <div class="suave">👤 <a href="#/cliente/${a.cliente_id}">${esc(a.cliente)}</a>${a.cliente_tel ? ' · 📞 ' + esc(a.cliente_tel) : ''} · apartado el ${fFecha(a.fecha)}${quien(a.usuario)}
        ${activo ? `<br>Fecha límite para liquidar: <b>${fFecha(a.vence, false)}</b>` : ''}
        ${a.estado === 'entregado' ? `<br>Entregado el ${fFecha(a.cerrado)}${a.cerro ? ' por ' + esc(a.cerro) : ''}` : ''}
        ${a.estado === 'cancelado' ? `<br>Cancelado el ${fFecha(a.cerrado)}${a.cerro ? ' por ' + esc(a.cerro) : ''}${a.devuelto > 0 ? ` · se devolvió ${$m(a.devuelto)}` : ' · no se devolvió dinero'}` : ''}
        ${a.notas ? `<br><span class="chico">📝 ${esc(a.notas)}</span>` : ''}</div></div>
      ${activo ? `<div style="text-align:right"><div class="suave chico">Resta</div><div class="total-grande ${a.resta > 0 ? 'rojo' : 'verde-t'}">${$m(a.resta)}</div></div>` : ''}</div>
    <div class="fila" style="margin:14px 0">
      ${activo ? `<button class="verde" id="abonar" ${a.resta <= 0 ? 'disabled' : ''}>💰 Abonar</button>
        <button class="prim" id="entregar">📦 Entregar${a.resta > 0 ? ' y cobrar el resto' : ''}</button>
        <button class="solo-enc" id="vence">📅 Cambiar fecha límite</button>` : ''}
      ${a.venta_id ? `<button id="venta">🧾 Ver nota de venta #${a.venta_id}</button>` : ''}
      <button id="comprobante">🖨️ Comprobante</button>
      ${botonesWhats()}
      ${activo ? '<button class="peligro solo-enc" id="cancelar">Cancelar apartado</button>' : ''}
    </div>
    <div class="tarjetas">
      <div class="tarjeta"><div class="etq">Total</div><div class="num">${$m(a.total)}</div>${a.descuento > 0 ? `<div class="chico suave">con descuento de ${$m(a.descuento)}</div>` : ''}</div>
      <div class="tarjeta"><div class="etq">Pagado</div><div class="num verde-t">${$m(a.pagado)}</div></div>
      ${activo ? `<div class="tarjeta"><div class="etq">Resta</div><div class="num ${a.resta > 0 ? 'rojo' : 'verde-t'}">${$m(a.resta)}</div></div>` : ''}
    </div>
    <div class="cols">
      <div class="panel"><h2>Lo que se apartó</h2><table><thead><tr><th>Artículo</th><th class="num">Cant.</th><th class="num">Importe</th></tr></thead><tbody>
        ${a.items.map((i) => `<tr><td>${esc(i.descripcion)}${i.talla ? ` <span class="etiqueta">talla ${esc(i.talla)}</span>` : ''}</td><td class="num">${i.cantidad}</td><td class="num">${$m(i.importe)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="panel"><h2>Pagos</h2><table><tbody>
        ${a.pagos.map((p) => `<tr class="${p.cancelado ? 'cancelado' : ''}"><td>${fFecha(p.fecha)}</td>
          <td>${p.tipo === 'devolucion' ? '↩️ Devolución' : '💰 ' + esc(p.notas || 'Abono')} <span class="chico suave">${METODOS[p.metodo]}</span>${quien(p.usuario)}</td>
          <td class="num ${p.tipo === 'devolucion' ? 'rojo' : 'verde-t'}">${p.tipo === 'devolucion' ? '−' : ''}${$m(p.monto)}</td>
          <td class="num">${activo && p.tipo === 'pago' && !p.cancelado ? `<button class="chico peligro solo-enc" data-cp="${p.id}" title="Cancelar este pago">✕</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
    </div>`;
  const recargar = () => rutas.apartado(id);
  $('#comprobante').onclick = () => mostrarApartado(a);
  conectarWhats(app, a.cliente_tel, () => textoApartado(a));
  $('#venta')?.addEventListener('click', () => verVenta(a.venta_id, recargar));
  $('#abonar')?.addEventListener('click', () => {
    const caja = abrirModal(`<h2>Abono al apartado #${a.id}</h2>
      <p>${esc(a.cliente)} · resta <b class="rojo" style="font-size:20px">${$m(a.resta)}</b></p>
      <form class="form">
        <label>Monto<input name="monto" type="number" step="0.01" min="0.01" max="${a.resta}" required></label>
        <label>Forma de pago<select name="metodo">${opcionesMetodo()}</select></label>
        <label style="grid-column:1/-1">Notas (opcional)<input name="notas"></label>
        <p class="chico suave" style="grid-column:1/-1" data-queda></p>
        <div class="fila fin" style="grid-column:1/-1"><button type="button" data-todo>Liquidar todo</button><button type="button" data-x>Cancelar</button><button class="verde">Registrar abono</button></div>
      </form>`);
    const monto = caja.querySelector('[name=monto]');
    const queda = () => { caja.querySelector('[data-queda]').textContent = monto.value ? `Después del abono resta: ${$m(a.resta - Number(monto.value))}` : ''; };
    monto.oninput = queda;
    caja.querySelector('[data-todo]').onclick = () => { monto.value = a.resta; queda(); };
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = await POST(`/api/apartados/${a.id}/pagos`, Object.fromEntries(new FormData(e.target)));
        cerrarModal(); aviso(r.resta > 0 ? `Abono registrado. Resta ${$m(r.resta)}` : '¡Apartado liquidado! Ya se puede entregar 🎉');
        await recargar(); mostrarApartado(r);
      } catch (ex) { err(ex); }
    };
  });
  $('#entregar')?.addEventListener('click', () => {
    const caja = abrirModal(`<h2>📦 Entregar apartado #${a.id}</h2>
      <p>Se le entregan a <b>${esc(a.cliente)}</b>: ${a.items.map((i) => esc(i.descripcion) + (i.talla ? ' talla ' + esc(i.talla) : '')).join(', ')}.</p>
      <form class="form">
        ${a.resta > 0 ? `<p style="grid-column:1/-1;margin:0">Antes de entregar cobra lo que resta: <b class="rojo" style="font-size:20px">${$m(a.resta)}</b></p>
          <label>Forma de pago<select name="metodo" data-met>${opcionesMetodo()}</select></label>
          <label data-rec>Recibe (opcional)<input name="recibe" type="number" step="0.01" min="0"></label>
          <p style="grid-column:1/-1;font-size:18px;min-height:1em;margin:0" data-cambio></p>`
          : '<p style="grid-column:1/-1;margin:0" class="verde-t">✔ Ya está pagado completo.</p>'}
        <p class="chico suave" style="grid-column:1/-1;margin:0">Se registra como venta de hoy. Lo que pagó antes ya está contado en la caja de cada día; aquí solo entra lo que paga ahora.</p>
        <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="verde">${a.resta > 0 ? `Cobrar ${$m(a.resta)} y entregar` : 'Entregar'}</button></div>
      </form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    const met = caja.querySelector('[data-met]'), rec = caja.querySelector('[name=recibe]'), pc = caja.querySelector('[data-cambio]');
    const pinta = () => {
      if (!rec) return;
      caja.querySelector('[data-rec]').style.display = met.value === 'efectivo' ? '' : 'none';
      if (met.value !== 'efectivo' || rec.value === '') { pc.innerHTML = ''; return; }
      const c = r2(Number(rec.value) - a.resta);
      pc.className = c < 0 ? 'rojo' : 'verde-t';
      pc.innerHTML = c < 0 ? 'Faltan ' + $m(-c) : 'Cambio: <b>' + $m(c) + '</b>';
    };
    if (rec) { rec.oninput = pinta; met.onchange = pinta; }
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      if (rec && met.value === 'efectivo' && rec.value !== '' && Number(rec.value) < a.resta) return aviso('Lo que recibe es menor a lo que resta', true);
      const b = e.target.querySelector('button.verde'); b.disabled = true;
      try {
        const r = await POST(`/api/apartados/${a.id}/entregar`, { monto: a.resta, metodo: met ? met.value : 'efectivo' });
        aviso('Apartado entregado ✔');
        await recargar();
        mostrarVenta(r.venta, { recienHecha: true, cambio: rec && rec.value !== '' ? r2(Number(rec.value) - a.resta) : null });
      } catch (ex) { err(ex); b.disabled = false; }
    };
  });
  $('#vence')?.addEventListener('click', () => {
    const caja = abrirModal(`<h2>📅 Fecha límite del apartado #${a.id}</h2><form class="form">
      <label>Nueva fecha límite<input name="vence" type="date" required value="${a.vence}" min="${isoDia()}"></label>
      <div class="fila chico" style="grid-column:1/-1">${[7, 15, 30].map((n) => `<button type="button" data-mas="${n}">+${n} días</button>`).join('')}</div>
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Guardar</button></div></form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    $$('[data-mas]', caja).forEach((b) => b.onclick = () => {
      const base = a.vence < isoDia() ? new Date() : new Date(a.vence + 'T12:00');
      base.setDate(base.getDate() + Number(b.dataset.mas));
      caja.querySelector('[name=vence]').value = isoDia(base);
    });
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try { await POST(`/api/apartados/${a.id}/vence`, { vence: e.target.vence.value }); cerrarModal(); aviso('Fecha cambiada'); recargar(); } catch (ex) { err(ex); }
    };
  });
  $('#cancelar')?.addEventListener('click', () => {
    const caja = abrirModal(`<h2 class="rojo">Cancelar apartado #${a.id}</h2>
      <p>Los pares regresan al inventario. ${esc(a.cliente)} ha pagado <b>${$m(a.pagado)}</b>.</p>
      <form class="form">
        <label>¿Cuánto se le devuelve?<input name="devolver" type="number" step="0.01" min="0" max="${a.pagado}" value="${a.pagado}" required></label>
        <label>¿Cómo se le devuelve?<select name="metodo">${opcionesMetodo()}</select></label>
        <label style="grid-column:1/-1">Motivo (opcional)<input name="motivo" placeholder="Ya no lo quiso, no regresó…"></label>
        <p class="chico suave" style="grid-column:1/-1;margin:0">Si devuelven en efectivo, sale de la caja de hoy. Lo que no se devuelva se queda en la caja.</p>
        <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>No cancelar</button><button class="prim">Cancelar apartado</button></div>
      </form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try { await POST(`/api/apartados/${a.id}/cancelar`, Object.fromEntries(new FormData(e.target))); cerrarModal(); aviso('Apartado cancelado'); recargar(); } catch (ex) { err(ex); }
    };
  });
  $$('[data-cp]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Se cancelará este pago (por ejemplo, si se capturó por error). Si fue en efectivo, ya no contará en la caja.', 'Cancelar pago'))) return;
    try { await POST(`/api/apartados/pagos/${b.dataset.cp}/cancelar`); aviso('Pago cancelado'); recargar(); } catch (e) { err(e); }
  });
};

// =====================================================================
// CAMBIOS Y DEVOLUCIONES
// =====================================================================
function formCambio(v, alTerminar) {
  const factor = v.subtotal > 0 ? v.total / v.subtotal : 1;
  const disp = v.items.filter((i) => i.cantidad > i.devuelto).map((i) => ({ ...i, unit: r2(i.precio * factor), regresa: 0 }));
  const lleva = [];
  const st = { favor: v.tipo === 'credito' && v.cliente_id ? 'cuenta' : 'efectivo', pago: 'ahora', metodo: 'efectivo', recibido: '', notas: '' };
  if (disp.length === 1 && disp[0].cantidad - disp[0].devuelto === 1) disp[0].regresa = 1;
  const caja = abrirModal(`<h2>↩️ Cambio o devolución · venta #${v.id}</h2>
    <p class="suave chico" style="margin-top:-6px">${fFecha(v.fecha)}${v.cliente ? ' · ' + esc(v.cliente) : ''}${v.descuento > 0 ? ' · la venta tuvo descuento: cada par vale lo que realmente se pagó' : ''}</p>
    <div class="cols" style="gap:14px">
      <div><h3>1. ¿Qué regresa?</h3><div data-regresa></div></div>
      <div><h3>2. ¿Se lleva algo? <span class="suave chico">(si solo lo devuelve, déjalo vacío)</span></h3><div data-lleva></div><div data-buscar style="margin-top:8px"></div></div>
    </div>
    <div data-resumen style="margin-top:14px"></div>`, true);
  const pintar = () => {
    $('[data-regresa]', caja).innerHTML = `<table><tbody>${disp.map((i, k) => `<tr><td>${esc(i.descripcion)}${i.talla ? ` <span class="etiqueta">talla ${esc(i.talla)}</span>` : ''}
        <div class="chico suave">${$m(i.unit)} c/u · puede regresar ${i.cantidad - i.devuelto}</div></td>
      <td class="num"><input type="number" min="0" max="${i.cantidad - i.devuelto}" value="${i.regresa}" data-rg="${k}" style="width:64px"></td></tr>`).join('')}</tbody></table>`;
    $('[data-lleva]', caja).innerHTML = lleva.length ? `<table><tbody>${lleva.map((l, k) => `<tr><td>${esc(l.descripcion)} <span class="etiqueta">talla ${esc(l.talla)}</span></td>
      <td><input type="number" min="1" max="${l.max}" value="${l.cantidad}" data-lc="${k}" style="width:56px"></td>
      <td><input type="number" min="0" step="0.01" value="${l.precio}" data-lp="${k}" style="width:90px"></td>
      <td><button class="chico peligro" data-lq="${k}">✕</button></td></tr>`).join('')}</tbody></table>` : '<div class="chico suave">Busca abajo el modelo y toca la talla que se lleva.</div>';
    const valor = r2(disp.reduce((s, i) => s + i.regresa * i.unit, 0));
    const nuevos = r2(lleva.reduce((s, l) => s + l.cantidad * l.precio, 0));
    const dif = r2(nuevos - valor);
    let detalle = '';
    if (!valor) detalle = '<p class="suave">Marca cuántos pares regresa.</p>';
    else if (dif > 0) detalle = `<p style="font-size:18px">Paga la diferencia: <b class="rojo">${$m(dif)}</b></p>
      <div class="form">
        ${v.cliente_id ? `<label>¿Cómo?<select data-st="pago"><option value="ahora" ${st.pago === 'ahora' ? 'selected' : ''}>Paga ahora</option><option value="cuenta" ${st.pago === 'cuenta' ? 'selected' : ''}>Se le fía (a su cuenta)</option></select></label>` : ''}
        ${st.pago === 'ahora' ? `<label>Forma de pago<select data-st="metodo">${opcionesMetodo(st.metodo)}</select></label>
          ${st.metodo === 'efectivo' ? `<label>Recibe (opcional)<input type="number" min="0" step="0.01" data-st="recibido" value="${st.recibido}"></label>` : ''}` : ''}
      </div>${st.pago === 'ahora' && st.metodo === 'efectivo' && st.recibido !== '' ? `<p class="${Number(st.recibido) < dif ? 'rojo' : 'verde-t'}" style="font-size:18px">${Number(st.recibido) < dif ? 'Faltan ' + $m(dif - Number(st.recibido)) : 'Cambio: <b>' + $m(Number(st.recibido) - dif) + '</b>'}</p>` : ''}`;
    else if (dif < 0) detalle = `<p style="font-size:18px">A favor del cliente: <b class="verde-t">${$m(-dif)}</b></p>
      <div class="form"><label>¿Qué se hace con eso?<select data-st="favor">${Object.entries(METODOS).map(([k, t]) => `<option value="${k}" ${st.favor === k ? 'selected' : ''}>Se le devuelve en ${t.toLowerCase()}</option>`).join('')}
        ${v.cliente_id ? `<option value="cuenta" ${st.favor === 'cuenta' ? 'selected' : ''}>Se abona a su cuenta${v.saldo_cliente > 0 ? ` (debe ${$m(v.saldo_cliente)})` : ''}</option>` : ''}</select></label></div>
      ${!USR?.encargado ? `<p class="rojo chico">Devolver dinero solo lo pueden hacer los encargados. Que se lleve algo del mismo valor o pídele ayuda a un encargado.</p>` : ''}`;
    else detalle = '<p style="font-size:18px" class="verde-t">✔ Cambio parejo: no se cobra ni se devuelve nada.</p>';
    $('[data-resumen]', caja).innerHTML = `<div class="panel" style="margin:0;background:#faf6f1">
      <div class="entre"><span>Valor de lo que regresa</span><b>${$m(valor)}</b></div>
      <div class="entre"><span>Lo que se lleva</span><b>${$m(nuevos)}</b></div><hr style="border:none;border-top:1px solid var(--borde)">
      ${detalle}
      <label style="margin-top:8px">Motivo / notas (opcional)<input data-st="notas" value="${esc(st.notas)}" placeholder="No le quedó, defecto de fábrica…"></label>
      <div class="fila fin" style="margin-top:12px"><button data-x>Cancelar</button><button class="verde" data-ok ${!valor ? 'disabled' : ''}>Registrar ${lleva.length ? 'cambio' : 'devolución'}</button></div></div>`;
    $$('[data-rg]', caja).forEach((i) => i.onchange = () => { const it = disp[i.dataset.rg]; it.regresa = Math.max(0, Math.min(it.cantidad - it.devuelto, parseInt(i.value, 10) || 0)); pintar(); });
    $$('[data-lc]', caja).forEach((i) => i.onchange = () => { const l = lleva[i.dataset.lc]; l.cantidad = Math.max(1, Math.min(l.max, parseInt(i.value, 10) || 1)); pintar(); });
    $$('[data-lp]', caja).forEach((i) => i.onchange = () => { lleva[i.dataset.lp].precio = r2(i.value); pintar(); });
    $$('[data-lq]', caja).forEach((b) => b.onclick = () => { lleva.splice(b.dataset.lq, 1); pintar(); });
    $$('[data-st]', caja).forEach((el) => {
      el.onchange = () => { st[el.dataset.st] = el.value; if (el.dataset.st !== 'notas') pintar(); };
      if (el.dataset.st === 'recibido') el.oninput = () => { st.recibido = el.value; };
    });
    $('[data-x]', caja).onclick = cerrarModal;
    $('[data-ok]', caja).onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try {
        const d = await POST(`/api/ventas/${v.id}/devolucion`, {
          regresa: disp.filter((i) => i.regresa > 0).map((i) => ({ venta_item_id: i.id, cantidad: i.regresa })),
          items: lleva.map((l) => ({ variante_id: l.variante_id, cantidad: l.cantidad, precio: l.precio })),
          favor: st.favor, pago: st.pago, metodo: st.metodo, recibido: st.recibido === '' ? null : st.recibido, notas: st.notas,
        });
        aviso(lleva.length ? 'Cambio registrado' : 'Devolución registrada');
        alTerminar && await alTerminar();
        mostrarDevolucion(d, true);
      } catch (ex) { err(ex); b.disabled = false; }
    };
  };
  selectorProductos($('[data-buscar]', caja), (prod, va) => {
    const ya = lleva.find((l) => l.variante_id === va.id);
    if (ya) { if (ya.cantidad < ya.max) ya.cantidad++; }
    else lleva.push({ variante_id: va.id, descripcion: nombreProd(prod), talla: va.talla, cantidad: 1, precio: prod.precio, max: va.existencia });
    pintar();
  });
  pintar();
}

function textoDevolucion(d) {
  const L = [`*${NEGOCIO.toUpperCase()}* · ${d.venta_nueva_id ? 'Cambio' : 'Devolución'} #${d.id}`, fFecha(d.fecha)];
  if (d.cliente) L.push(`Cliente: ${d.cliente}`);
  if (d.usuario) L.push(`Le atendió: ${d.usuario}`);
  L.push('', `De la venta #${d.venta_id} (${fFecha(d.venta_fecha, false)})`, '*Regresa:*');
  d.regresa.forEach((i) => L.push(`• ${i.cantidad} ${i.descripcion}${i.talla ? ' talla ' + i.talla : ''}: ${$m(i.importe)}`));
  if (d.lleva.length) { L.push('*Se lleva:*'); d.lleva.forEach((i) => L.push(`• ${i.cantidad} ${i.descripcion}${i.talla ? ' talla ' + i.talla : ''}: ${$m(i.importe)}`)); }
  L.push('');
  if (d.cobrado > 0) L.push(`*Pagó la diferencia: ${$m(d.cobrado)}*`);
  else if (d.venta_nueva && d.venta_nueva.tipo === 'credito') L.push(`*Diferencia a su cuenta: ${$m(d.nuevos - d.valor)}*`);
  if (d.reembolso > 0) L.push(`*Se le devolvió: ${$m(d.reembolso)}* (${METODOS[d.reembolso_metodo].toLowerCase()})`);
  if (d.a_cuenta > 0) L.push(`*Se abonó a su cuenta: ${$m(d.a_cuenta)}*`);
  if (!d.cobrado && !d.reembolso && !d.a_cuenta && !(d.venta_nueva && d.venta_nueva.tipo === 'credito')) L.push('*Cambio parejo* ✅');
  if (d.cliente_id && (d.a_cuenta > 0 || (d.venta_nueva && d.venta_nueva.tipo === 'credito'))) L.push(d.saldo_cliente > 0 ? `Saldo pendiente: ${$m(d.saldo_cliente)}` : d.saldo_cliente < 0 ? `Saldo a su favor: ${$m(-d.saldo_cliente)}` : 'Cuenta liquidada ✅');
  L.push('', '¡Gracias por su preferencia! 👞');
  return L.join('\n');
}
function mostrarDevolucion(d, recien = false) {
  const fila = (t, val) => `<tr><td>${t}</td><td style="text-align:right">${val}</td></tr>`;
  const caja = abrirModal(`${recien ? `<h2 class="verde-t">✔ ${d.venta_nueva_id ? 'Cambio' : 'Devolución'} registrado</h2>` : `<h2>${d.venta_nueva_id ? 'Cambio' : 'Devolución'} #${d.id}</h2>`}
    ${recien && d.venta_nueva && d.venta_nueva.recibido != null ? `<p style="font-size:22px">Cambio: <b>${$m(r2(d.venta_nueva.recibido - d.cobrado))}</b></p>` : ''}
    <div class="nota">
      <div style="text-align:center"><img src="/logo.png" alt="${NEGOCIO}" class="nota-logo"><br><b>${d.venta_nueva_id ? 'CAMBIO' : 'DEVOLUCIÓN'} #${d.id}</b><br>${fFecha(d.fecha)}</div><hr>
      ${d.cliente ? `Cliente: ${esc(d.cliente)}<br>` : ''}${d.usuario ? `Atendió: ${esc(d.usuario)}<br>` : ''}De la venta #${d.venta_id}<hr>
      <b>Regresa:</b><table>${d.regresa.map((i) => fila(`${i.cantidad} ${esc(i.descripcion)}${i.talla ? ' talla ' + esc(i.talla) : ''}`, $m(i.importe))).join('')}</table>
      ${d.lleva.length ? `<b>Se lleva:</b><table>${d.lleva.map((i) => fila(`${i.cantidad} ${esc(i.descripcion)}${i.talla ? ' talla ' + esc(i.talla) : ''}`, $m(i.importe))).join('')}</table>` : ''}<hr>
      <table>
        ${d.cobrado > 0 ? fila('<b>Pagó la diferencia</b>', `<b>${$m(d.cobrado)}</b>`) : ''}
        ${d.venta_nueva && d.venta_nueva.tipo === 'credito' ? fila('<b>Diferencia a su cuenta</b>', `<b>${$m(d.nuevos - d.valor)}</b>`) : ''}
        ${d.reembolso > 0 ? fila(`<b>Se le devolvió (${METODOS[d.reembolso_metodo].toLowerCase()})</b>`, `<b>${$m(d.reembolso)}</b>`) : ''}
        ${d.a_cuenta > 0 ? fila('<b>Se abonó a su cuenta</b>', `<b>${$m(d.a_cuenta)}</b>`) : ''}
        ${!d.cobrado && !d.reembolso && !d.a_cuenta && !(d.venta_nueva && d.venta_nueva.tipo === 'credito') ? fila('<b>Cambio parejo</b>', '✔') : ''}
      </table>
      ${d.notas ? `<div class="chico">${esc(d.notas)}</div>` : ''}
      <hr><div style="text-align:center">¡Gracias por su preferencia!</div></div>
    <div class="fila fin no-imprimir" style="margin-top:16px">
      <button data-orig>Venta original #${d.venta_id}</button>
      ${botonesWhats()}<button data-imprimir>🖨️ Imprimir</button><button class="prim" data-x>Listo</button></div>`);
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelector('[data-orig]').onclick = () => verVenta(d.venta_id);
  caja.querySelector('[data-imprimir]').onclick = () => window.print();
  conectarWhats(caja, d.cliente_tel, () => textoDevolucion(d));
}
async function verDevolucion(id) { try { mostrarDevolucion(await GET('/api/devoluciones/' + id)); } catch (e) { err(e); } }

// =====================================================================
// PRÉSTAMOS A OTRAS TIENDAS
// =====================================================================
function formPrestamo(clienteInicial = null) {
  const st = { cliente: clienteInicial, items: [], notas: '' };
  const caja = abrirModal(`<h2>🤝 Prestar pares</h2>
    <p class="suave chico" style="margin-top:-6px">Los pares salen del inventario disponible hasta que los regresen o los paguen. Pon el precio al que se los dejas si se quedan con ellos.</p>
    <div data-cli></div>
    <div class="cols" style="gap:14px;margin-top:10px">
      <div><h3>Buscar modelo</h3><div data-buscar></div></div>
      <div><h3>Pares que se lleva</h3><div data-items></div></div>
    </div>
    <label style="margin-top:10px">Notas (opcional)<input data-notas placeholder="Para qué cliente, cuándo los regresa…"></label>
    <div class="fila fin" style="margin-top:12px"><button data-x>Cancelar</button><button class="prim" data-ok>Registrar préstamo</button></div>`, true);
  const pintarCli = () => {
    const z = $('[data-cli]', caja);
    if (st.cliente) {
      z.innerHTML = `<div class="entre panel" style="margin:0;padding:10px 12px"><div>¿A quién? <b>${esc(st.cliente.nombre)}</b></div><button class="chico" data-cambiar>Cambiar</button></div>`;
      $('[data-cambiar]', z).onclick = () => { st.cliente = null; pintarCli(); };
    } else {
      z.innerHTML = '<p class="chico suave" style="margin:0 0 4px">¿A quién se le prestan? (la tienda o persona; si es nueva, dala de alta con “+ Nuevo”)</p><div data-bc></div>';
      buscadorClientes($('[data-bc]', z), (c) => {
        st.cliente = c;
        const z2 = $('[data-cli]', caja);
        if (!z2) { formPrestamo(c); return; }   // el alta rápida cerró esta ventana: se vuelve a abrir con el cliente
        pintarCli();
      });
    }
  };
  const pintarItems = () => {
    const tot = st.items.reduce((s, i) => s + i.cantidad * i.precio, 0);
    $('[data-items]', caja).innerHTML = st.items.length ? `<table><thead><tr><th>Par</th><th>Cant.</th><th>Precio acordado</th><th></th></tr></thead><tbody>${st.items.map((i, k) => `<tr>
      <td>${esc(i.descripcion)} <span class="etiqueta">talla ${esc(i.talla)}</span><div class="chico suave">precio de venta ${$m(i.lista)}</div></td>
      <td><input type="number" min="1" max="${i.max}" value="${i.cantidad}" data-c="${k}" style="width:56px"></td>
      <td><input type="number" min="0" step="0.01" value="${i.precio}" data-p="${k}" style="width:90px"></td>
      <td><button class="chico peligro" data-q="${k}">✕</button></td></tr>`).join('')}</tbody>
      <tfoot><tr><td>${st.items.reduce((s, i) => s + i.cantidad, 0)} pares</td><td></td><td>${$m(tot)}</td><td></td></tr></tfoot></table>` : '<div class="chico suave">Toca la talla del modelo que se lleva.</div>';
    $$('[data-c]', caja).forEach((i) => i.onchange = () => { const it = st.items[i.dataset.c]; it.cantidad = Math.max(1, Math.min(it.max, parseInt(i.value, 10) || 1)); pintarItems(); });
    $$('[data-p]', caja).forEach((i) => i.onchange = () => { st.items[i.dataset.p].precio = r2(i.value); pintarItems(); });
    $$('[data-q]', caja).forEach((b) => b.onclick = () => { st.items.splice(b.dataset.q, 1); pintarItems(); });
  };
  selectorProductos($('[data-buscar]', caja), (prod, va) => {
    const ya = st.items.find((i) => i.variante_id === va.id);
    if (ya) { if (ya.cantidad < ya.max) ya.cantidad++; }
    else st.items.push({ variante_id: va.id, descripcion: nombreProd(prod), talla: va.talla, cantidad: 1, precio: prod.costo > 0 ? prod.costo : prod.precio, lista: prod.precio, max: va.existencia });
    pintarItems();
  });
  $('[data-x]', caja).onclick = cerrarModal;
  $('[data-ok]', caja).onclick = async (e) => {
    if (!st.cliente) return aviso('Elige a quién se le prestan', true);
    if (!st.items.length) return aviso('Agrega al menos un par', true);
    const b = e.currentTarget; b.disabled = true;
    try {
      const p = await POST('/api/prestamos', { cliente_id: st.cliente.id, notas: $('[data-notas]', caja).value,
        items: st.items.map((i) => ({ variante_id: i.variante_id, cantidad: i.cantidad, precio: i.precio })) });
      cerrarModal(); aviso('Préstamo registrado');
      location.hash = '#/prestamo/' + p.id;
    } catch (ex) { err(ex); b.disabled = false; }
  };
  pintarCli(); pintarItems();
}

function textoPrestamo(p) {
  const L = [`*${NEGOCIO.toUpperCase()}* · Préstamo #${p.id}`, fFecha(p.fecha), `Para: ${p.cliente}`, ''];
  p.items.forEach((i) => L.push(`• ${i.cantidad} ${i.descripcion} talla ${i.talla} · ${$m(i.precio)} c/u${i.regresados || i.pagados ? ` (regresó ${i.regresados}, pagó ${i.pagados})` : ''}`));
  L.push('');
  L.push(p.estado === 'abierto' ? `*Pendientes: ${p.pendientes} ${p.pendientes === 1 ? 'par' : 'pares'} · ${$m(p.valor_pendiente)}*` : '*Préstamo cerrado* ✅');
  L.push('', '¡Gracias! 👞');
  return L.join('\n');
}

rutas.prestamos = async () => {
  let estado = 'abierto';
  app.innerHTML = `
    <div class="entre"><h1>Préstamos a otras tiendas</h1><button class="prim solo-enc" id="nuevo">+ Prestar pares</button></div>
    <div class="panel">
      <div class="seg"><button data-e="abierto" class="on">Pendientes</button><button data-e="cerrado">Cerrados</button><button data-e="">Todos</button></div>
      <div id="lista" style="margin-top:12px"></div>
    </div>`;
  const cargar = async () => {
    const lista = await GET('/api/prestamos?estado=' + estado);
    const pares = lista.reduce((s, p) => s + p.pendientes, 0), valor = lista.reduce((s, p) => s + p.valor_pendiente, 0);
    $('#lista').innerHTML = lista.length ? `<table><thead><tr><th>#</th><th>A quién</th><th>Pares</th><th>Estado</th><th class="num">Pendientes</th><th class="num">Valor pendiente</th></tr></thead><tbody>
      ${lista.map((p) => `<tr class="clic" data-p="${p.id}"><td>${p.id}</td><td><b>${esc(p.cliente)}</b><div class="chico suave">${fFecha(p.fecha, false)}</div></td>
        <td class="chico">${esc(p.articulos || '')}</td>
        <td>${p.estado === 'abierto' ? `<span class="etiqueta ${p.dias >= 14 ? 'roja' : p.dias >= 7 ? 'amarilla' : ''}">hace ${p.dias} ${p.dias === 1 ? 'día' : 'días'}</span>` : '<span class="etiqueta verde">Cerrado</span>'}</td>
        <td class="num"><b>${p.pendientes}</b> de ${p.pares}</td><td class="num">${$m(p.valor_pendiente)}</td></tr>`).join('')}
      </tbody>${estado === 'abierto' ? `<tfoot><tr><td colspan="4">${lista.length} préstamos pendientes</td><td class="num">${pares}</td><td class="num">${$m(valor)}</td></tr></tfoot>` : ''}</table>`
      : `<div class="vacio">${estado === 'abierto' ? 'No hay pares prestados.' : 'No hay préstamos.'}</div>`;
    $$('tr[data-p]').forEach((tr) => tr.onclick = () => location.hash = '#/prestamo/' + tr.dataset.p);
  };
  $$('[data-e]').forEach((b) => b.onclick = () => { estado = b.dataset.e; $$('[data-e]').forEach((x) => x.classList.toggle('on', x === b)); cargar(); });
  $('#nuevo').onclick = () => formPrestamo();
  await cargar();
};

rutas.prestamo = async (id) => {
  const p = await GET('/api/prestamos/' + id);
  const abierto = p.estado === 'abierto';
  app.innerHTML = `
    <a href="#/prestamos" class="chico">← Préstamos</a>
    <div class="entre"><div><h1 style="margin-bottom:4px">Préstamo #${p.id} ${abierto ? '<span class="etiqueta amarilla">Pendiente</span>' : '<span class="etiqueta verde">Cerrado</span>'}</h1>
      <div class="suave">🤝 <a href="#/cliente/${p.cliente_id}">${esc(p.cliente)}</a>${p.cliente_tel ? ' · 📞 ' + esc(p.cliente_tel) : ''} · ${fFecha(p.fecha)}${quien(p.usuario)}
        ${p.notas ? `<br><span class="chico">📝 ${esc(p.notas)}</span>` : ''}</div></div>
      ${abierto ? `<div style="text-align:right"><div class="suave chico">Pendientes</div><div class="total-grande">${p.pendientes} ${p.pendientes === 1 ? 'par' : 'pares'}</div><div class="suave">${$m(p.valor_pendiente)}</div></div>` : ''}</div>
    <div class="fila" style="margin:14px 0">
      ${abierto ? '<button class="prim solo-enc" id="resolver">✅ Regresó o pagó…</button>' : ''}
      ${botonesWhats()}
    </div>
    <div class="cols">
      <div class="panel"><h2>Pares</h2><table><thead><tr><th>Par</th><th class="num">Prestados</th><th class="num">Regresó</th><th class="num">Pagó</th><th class="num">Pendientes</th><th class="num">Precio</th></tr></thead><tbody>
        ${p.items.map((i) => `<tr><td>${esc(i.descripcion)} <span class="etiqueta">talla ${esc(i.talla)}</span></td><td class="num">${i.cantidad}</td><td class="num">${i.regresados || ''}</td><td class="num">${i.pagados || ''}</td>
          <td class="num"><b class="${i.pendientes ? 'rojo' : ''}">${i.pendientes}</b></td><td class="num">${$m(i.precio)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="panel"><h2>Historial</h2><table><tbody>
        ${p.movs.map((m) => `<tr><td>${fFecha(m.fecha)}</td><td>${esc(m.detalle)}${quien(m.usuario)}</td><td>${m.venta_id ? `<button class="chico" data-venta="${m.venta_id}">Nota #${m.venta_id}</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
    </div>`;
  const recargar = () => rutas.prestamo(id);
  conectarWhats(app, p.cliente_tel, () => textoPrestamo(p));
  $$('[data-venta]').forEach((b) => b.onclick = () => verVenta(b.dataset.venta, recargar));
  $('#resolver')?.addEventListener('click', () => {
    const pend = p.items.filter((i) => i.pendientes > 0);
    const caja = abrirModal(`<h2>✅ Préstamo #${p.id}: ¿qué pasó con los pares?</h2>
      <p class="suave chico" style="margin-top:-6px">Por cada par pendiente, marca cuántos regresaron y cuántos se quedan (se pagan). Lo que no marques sigue pendiente.</p>
      <table><thead><tr><th>Par</th><th class="num">Pendientes</th><th class="num">Regresó</th><th class="num">Lo paga</th></tr></thead><tbody>
        ${pend.map((i) => `<tr><td>${esc(i.descripcion)} <span class="etiqueta">talla ${esc(i.talla)}</span><div class="chico suave">${$m(i.precio)} c/u</div></td><td class="num">${i.pendientes}</td>
          <td class="num"><input type="number" min="0" max="${i.pendientes}" value="0" data-rg="${i.id}" style="width:64px"></td>
          <td class="num"><input type="number" min="0" max="${i.pendientes}" value="0" data-pg="${i.id}" style="width:64px"></td></tr>`).join('')}
      </tbody></table>
      <div class="fila chico" style="margin-top:8px"><button data-todo-rg>Todos regresaron</button><button data-todo-pg>Todos se pagan</button></div>
      <div data-pago style="margin-top:10px"></div>
      <div class="fila fin" style="margin-top:12px"><button data-x>Cancelar</button><button class="verde" data-ok>Guardar</button></div>`, true);
    const val = (sel, idI) => parseInt($(`[${sel}="${idI}"]`, caja).value, 10) || 0;
    const st = { forma: 'ahora', metodo: 'efectivo' };
    const pintarPago = () => {
      const total = r2(pend.reduce((s, i) => s + val('data-pg', i.id) * i.precio, 0));
      $('[data-pago]', caja).innerHTML = total > 0 ? `<div class="panel" style="margin:0;background:#faf6f1"><p style="font-size:18px;margin:0 0 8px">Lo que paga: <b>${$m(total)}</b></p>
        <div class="form"><label>¿Cómo?<select data-st="forma"><option value="ahora" ${st.forma === 'ahora' ? 'selected' : ''}>Paga ahora</option><option value="cuenta" ${st.forma === 'cuenta' ? 'selected' : ''}>A su cuenta (fiado)</option></select></label>
        ${st.forma === 'ahora' ? `<label>Forma de pago<select data-st="metodo">${opcionesMetodo(st.metodo)}</select></label>` : ''}</div></div>` : '';
      $$('[data-st]', caja).forEach((el) => el.onchange = () => { st[el.dataset.st] = el.value; pintarPago(); });
    };
    const limitar = (i) => {
      const rg = $(`[data-rg="${i.id}"]`, caja), pg = $(`[data-pg="${i.id}"]`, caja);
      [rg, pg].forEach((x) => { x.value = Math.max(0, Math.min(i.pendientes, parseInt(x.value, 10) || 0)); });
      if (Number(rg.value) + Number(pg.value) > i.pendientes) pg.value = i.pendientes - Number(rg.value);
    };
    pend.forEach((i) => ['data-rg', 'data-pg'].forEach((a) => { $(`[${a}="${i.id}"]`, caja).onchange = () => { limitar(i); pintarPago(); }; }));
    $('[data-todo-rg]', caja).onclick = () => { pend.forEach((i) => { $(`[data-rg="${i.id}"]`, caja).value = i.pendientes; $(`[data-pg="${i.id}"]`, caja).value = 0; }); pintarPago(); };
    $('[data-todo-pg]', caja).onclick = () => { pend.forEach((i) => { $(`[data-pg="${i.id}"]`, caja).value = i.pendientes; $(`[data-rg="${i.id}"]`, caja).value = 0; }); pintarPago(); };
    $('[data-x]', caja).onclick = cerrarModal;
    $('[data-ok]', caja).onclick = async (e) => {
      const lineas = pend.map((i) => ({ item_id: i.id, regresa: val('data-rg', i.id), paga: val('data-pg', i.id) })).filter((l) => l.regresa || l.paga);
      if (!lineas.length) return aviso('No marcaste ningún par', true);
      const b = e.currentTarget; b.disabled = true;
      try {
        const r = await POST(`/api/prestamos/${p.id}/resolver`, { lineas, forma: st.forma, metodo: st.metodo });
        cerrarModal(); aviso(r.prestamo.estado === 'cerrado' ? 'Préstamo cerrado ✔' : 'Guardado');
        await recargar();
        if (r.venta) mostrarVenta(r.venta, { recienHecha: true });
      } catch (ex) { err(ex); b.disabled = false; }
    };
    pintarPago();
  });
};

// =====================================================================
// INVENTARIO
// =====================================================================
rutas.inventario = async () => {
  app.innerHTML = `
    <div class="entre"><h1>Inventario</h1><button class="prim solo-enc" id="nuevo">+ Nuevo modelo</button></div>
    <div class="panel">
      <div class="fila"><input id="q" class="crecer" placeholder="Buscar por marca, modelo, color o categoría…">
      <label style="flex-direction:row;align-items:center;gap:6px;color:var(--texto);font-size:15px"><input type="checkbox" id="inact"> Mostrar dados de baja</label></div>
      <div id="lista" style="margin-top:12px"></div>
    </div>`;
  const cargar = async () => {
    const lista = await GET(`/api/productos?q=${encodeURIComponent($('#q').value.trim())}&inactivos=${$('#inact').checked ? 1 : 0}`);
    const piezas = lista.reduce((s, p) => s + p.existencia, 0);
    $('#lista').innerHTML = lista.length ? `<table><thead><tr><th>Modelo</th><th>Tallas (pares)</th><th class="num">Pares</th><th class="num">Precio</th></tr></thead><tbody>
      ${lista.map((p) => `<tr class="clic" data-prod="${p.id}" ${!p.activo ? 'style="opacity:.5"' : ''}>
        <td><b>${esc(nombreProd(p))}</b>${p.categoria ? ` <span class="etiqueta">${esc(p.categoria)}</span>` : ''}${!p.activo ? ' <span class="etiqueta roja">de baja</span>' : ''}</td>
        <td><div class="tallas">${p.tallas.map((t) => `<span class="etiqueta ${t.existencia <= 0 ? 'roja' : ''}">${esc(t.talla)}: ${t.existencia}</span>`).join('')}</div></td>
        <td class="num"><b>${p.existencia}</b></td><td class="num">${$m(p.precio)}</td></tr>`).join('')}
      </tbody><tfoot><tr><td>${lista.length} modelos</td><td></td><td class="num">${piezas}</td><td></td></tr></tfoot></table>`
      : '<div class="vacio">Todavía no hay productos. Da de alta el primero con “+ Nuevo modelo”.</div>';
    $$('tr[data-prod]').forEach((tr) => tr.onclick = () => location.hash = '#/producto/' + tr.dataset.prod);
  };
  let t;
  $('#q').oninput = () => { clearTimeout(t); t = setTimeout(cargar, 200); };
  $('#inact').onchange = cargar;
  $('#nuevo').onclick = () => formProducto(null, (p) => location.hash = '#/producto/' + p.id);
  await cargar();
  $('#q').focus();
};

function formProducto(p, alGuardar) {
  const caja = abrirModal(`
    <h2>${p ? 'Editar modelo' : 'Nuevo modelo'}</h2>
    <form class="form" id="fp">
      <label>Marca<input name="marca" value="${esc(p?.marca ?? '')}" list="dl-marcas"></label>
      <label>Modelo<input name="modelo" required value="${esc(p?.modelo ?? '')}"></label>
      <label>Color<input name="color" value="${esc(p?.color ?? '')}"></label>
      <label>Categoría<input name="categoria" value="${esc(p?.categoria ?? '')}" list="dl-cat" placeholder="Dama, Caballero, Niño…"></label>
      <label>Precio de venta<input name="precio" type="number" step="0.01" min="0" required value="${p?.precio ?? ''}"></label>
      <label>Costo (opcional)<input name="costo" type="number" step="0.01" min="0" value="${p?.costo || ''}"></label>
      ${!p ? `
      <div style="grid-column:1/-1">
        <h3 style="margin-top:6px">Tallas y pares que tienes</h3>
        <div class="fila chico">Generar de <input type="number" id="tDe" step="0.5" value="22" style="width:70px"> a <input type="number" id="tA" step="0.5" value="27" style="width:70px">
          cada <select id="tPaso"><option value="0.5">medio número</option><option value="1">número entero</option></select>
          <button type="button" id="gen">Generar</button> <button type="button" id="otra">+ Otra talla</button></div>
        <div class="tallas" id="tallasNuevas" style="margin-top:10px"></div>
        <p class="chico suave">Deja en 0 las tallas que no tengas, o quítalas con ✕.</p>
      </div>` : ''}
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Guardar</button></div>
    </form>
    <datalist id="dl-cat"><option>Dama</option><option>Caballero</option><option>Niño</option><option>Niña</option><option>Escolar</option><option>Deportivo</option><option>Bota</option><option>Sandalia</option></datalist>`, true);
  caja.querySelector('[data-x]').onclick = cerrarModal;
  const tallas = [];
  const pintarTallas = () => {
    const cont = caja.querySelector('#tallasNuevas');
    if (!cont) return;
    tallas.sort((a, b) => ordenTalla(a.talla, b.talla));
    cont.innerHTML = tallas.map((t, i) => `<div class="talla ver" style="padding:6px"><b>${esc(t.talla)}</b>
      <input type="number" min="0" value="${t.existencia}" data-ex="${i}" style="width:60px;margin-top:4px;padding:4px">
      <div><button type="button" class="chico peligro" data-q="${i}" style="padding:0 6px;border:none">✕</button></div></div>`).join('') || '<span class="suave chico">Sin tallas todavía.</span>';
    $$('[data-ex]', cont).forEach((inp) => inp.oninput = () => tallas[inp.dataset.ex].existencia = parseInt(inp.value, 10) || 0);
    $$('[data-q]', cont).forEach((b) => b.onclick = () => { tallas.splice(b.dataset.q, 1); pintarTallas(); });
  };
  if (!p) {
    caja.querySelector('#gen').onclick = () => {
      const de = parseFloat(caja.querySelector('#tDe').value), a = parseFloat(caja.querySelector('#tA').value), paso = parseFloat(caja.querySelector('#tPaso').value);
      if (!(de <= a)) return aviso('Revisa el rango de tallas', true);
      for (let x = de; x <= a + 1e-9; x += paso) {
        const t = String(Math.round(x * 10) / 10);
        if (!tallas.some((y) => y.talla === t)) tallas.push({ talla: t, existencia: 0 });
      }
      pintarTallas();
    };
    caja.querySelector('#otra').onclick = () => {
      const t = prompt('Talla (por ejemplo 23.5, CH, M, G):');
      if (t && t.trim() && !tallas.some((y) => y.talla === t.trim())) { tallas.push({ talla: t.trim(), existencia: 0 }); pintarTallas(); }
    };
    pintarTallas();
  }
  caja.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      const r = p ? await PUT('/api/productos/' + p.id, f) : await POST('/api/productos', { ...f, tallas });
      cerrarModal(); aviso('Guardado'); alGuardar && alGuardar(r);
    } catch (ex) { err(ex); }
  };
}

rutas.producto = async (id) => {
  const p = await GET('/api/productos/' + id);
  const TIPOS = { inicial: 'Inicial', entrada: 'Entrada', ajuste: 'Ajuste', venta: 'Venta', cancelacion: 'Cancelación', apartado: 'Apartado', 'apartado-cancelado': 'Regresa de apartado', devolucion: 'Cambio / devolución', prestamo: 'Préstamo', 'prestamo-regreso': 'Regresó de préstamo' };
  app.innerHTML = `
    <a href="#/inventario" class="chico">← Inventario</a>
    <div class="entre"><div><h1 style="margin-bottom:4px">${esc(nombreProd(p))}</h1>
      <div class="suave">${p.categoria ? esc(p.categoria) + ' · ' : ''}Precio ${$m(p.precio)}${p.costo ? ' · Costo ' + $m(p.costo) : ''}${!p.activo ? ' · <span class="rojo">DADO DE BAJA</span>' : ''}</div></div>
      <div style="text-align:right"><div class="suave chico">Pares en existencia</div><div class="total-grande">${p.existencia}</div></div></div>
    <div class="fila" style="margin:14px 0">
      <button class="prim" id="entrada">📥 Llegó mercancía</button>
      <button id="editar" class="solo-enc">✏️ Editar datos</button>
      <button id="nuevaTalla" class="solo-enc">+ Agregar talla</button>
      <button id="activo" class="solo-enc ${p.activo ? 'peligro' : ''}">${p.activo ? 'Dar de baja' : 'Reactivar'}</button>
    </div>
    <div class="panel"><h2>Existencia por talla</h2>
      ${p.variantes.length ? `<table><thead><tr><th>Talla</th><th class="num">Pares</th><th></th></tr></thead><tbody>
        ${p.variantes.map((v) => `<tr><td><b>${esc(v.talla)}</b></td><td class="num"><b class="${v.existencia <= 0 ? 'rojo' : ''}">${v.existencia}</b></td>
          <td class="num"><button class="chico" data-ent="${v.id}">+ Entrada</button> <button class="chico solo-enc" data-aj="${v.id}">Ajustar conteo</button> <button class="chico peligro solo-enc" data-del="${v.id}" title="Borrar talla">✕</button></td></tr>`).join('')}
      </tbody></table>` : '<div class="vacio">Sin tallas. Agrega una.</div>'}
    </div>
    <div class="panel"><h2>Historial de movimientos</h2>
      ${p.movimientos.length ? `<table><thead><tr><th>Fecha</th><th>Talla</th><th>Movimiento</th><th class="num">Pares</th><th>Nota</th><th>Quién</th></tr></thead><tbody>
        ${p.movimientos.map((m) => `<tr><td>${fFecha(m.fecha)}</td><td>${esc(m.talla)}</td><td>${TIPOS[m.tipo] || m.tipo} ${esc(m.referencia)}</td>
          <td class="num ${m.cantidad < 0 ? 'rojo' : 'verde-t'}">${m.cantidad > 0 ? '+' : ''}${m.cantidad}</td><td class="suave">${esc(m.notas)}</td><td class="suave chico">${esc(m.usuario || '')}</td></tr>`).join('')}
      </tbody></table>` : '<div class="vacio">Sin movimientos.</div>'}
    </div>`;
  const recargar = () => rutas.producto(id);
  $('#editar').onclick = () => formProducto(p, recargar);
  $('#activo').onclick = async () => {
    if (p.activo && !(await confirmar('Ya no aparecerá en ventas ni en el inventario (no se borra el historial).', 'Dar de baja'))) return;
    try { await POST(`/api/productos/${p.id}/activo`, { activo: !p.activo }); recargar(); } catch (e) { err(e); }
  };
  $('#nuevaTalla').onclick = () => {
    const caja = abrirModal(`<h2>Agregar talla</h2><form class="form">
      <label>Talla<input name="talla" required></label><label>Pares<input name="existencia" type="number" min="0" value="0"></label>
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Agregar</button></div></form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try { await POST(`/api/productos/${p.id}/tallas`, Object.fromEntries(new FormData(e.target))); cerrarModal(); recargar(); } catch (ex) { err(ex); }
    };
  };
  // Entrada de mercancía de varias tallas a la vez
  $('#entrada').onclick = () => {
    const caja = abrirModal(`<h2>Llegó mercancía</h2><p class="suave chico">Escribe cuántos pares llegaron de cada talla.</p>
      <form><table><tbody>${p.variantes.map((v) => `<tr><td><b>${esc(v.talla)}</b> <span class="suave chico">(hay ${v.existencia})</span></td>
        <td class="num"><input type="number" min="0" data-v="${v.id}" placeholder="0" style="width:80px"></td></tr>`).join('')}</tbody></table>
      <label style="margin-top:10px">Nota (proveedor, factura…)<input name="notas"></label>
      <div class="fila fin" style="margin-top:12px"><button type="button" data-x>Cancelar</button><button class="prim">Guardar entrada</button></div></form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const notas = e.target.notas.value;
      const filas = $$('[data-v]', caja).filter((i) => parseInt(i.value, 10) > 0);
      if (!filas.length) return aviso('No escribiste ninguna cantidad', true);
      try {
        for (const i of filas) await POST(`/api/variantes/${i.dataset.v}/movimiento`, { tipo: 'entrada', cantidad: i.value, notas });
        cerrarModal(); aviso('Entrada registrada'); recargar();
      } catch (ex) { err(ex); }
    };
  };
  $$('[data-ent], [data-aj]').forEach((b) => b.onclick = () => {
    const esEntrada = !!b.dataset.ent;
    const v = p.variantes.find((x) => x.id == (b.dataset.ent || b.dataset.aj));
    const caja = abrirModal(`<h2>${esEntrada ? 'Entrada' : 'Ajustar conteo'} · talla ${esc(v.talla)}</h2>
      <p class="suave">Hay ${v.existencia} pares en el sistema.</p>
      <form class="form"><label>${esEntrada ? '¿Cuántos pares llegaron?' : '¿Cuántos pares hay realmente?'}<input name="cantidad" type="number" min="${esEntrada ? 1 : 0}" required></label>
      <label>Nota<input name="notas" placeholder="${esEntrada ? 'Proveedor…' : 'Conteo físico, par dañado…'}"></label>
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Guardar</button></div></form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try { await POST(`/api/variantes/${v.id}/movimiento`, { tipo: esEntrada ? 'entrada' : 'ajuste', ...Object.fromEntries(new FormData(e.target)) }); cerrarModal(); recargar(); } catch (ex) { err(ex); }
    };
  });
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Se borrará esta talla del modelo.', 'Borrar talla'))) return;
    try { await DEL('/api/variantes/' + b.dataset.del); recargar(); } catch (e) { err(e); }
  });
};

// =====================================================================
// VENTAS (historial)
// =====================================================================
rutas.ventas = async () => {
  const hoy = isoDia();
  app.innerHTML = `
    <h1>Ventas</h1>
    <div class="panel">
      <div class="fila"><label>Desde<input type="date" id="desde" value="${hoy}"></label><label>Hasta<input type="date" id="hasta" value="${hoy}"></label>
      <label style="flex-direction:row;align-items:center;gap:6px;color:var(--texto);font-size:15px;align-self:flex-end"><input type="checkbox" id="adeudos"> Incluir saldos del cuaderno</label></div>
      <div id="lista" style="margin-top:12px"></div>
    </div>`;
  const cargar = async () => {
    const lista = await GET(`/api/ventas?desde=${$('#desde').value}&hasta=${$('#hasta').value}&adeudos=${$('#adeudos').checked ? 1 : 0}`);
    const activas = lista.filter((v) => !v.cancelada);
    const tot = activas.reduce((s, v) => s + v.total, 0);
    $('#lista').innerHTML = lista.length ? `<table><thead><tr><th>#</th><th>Fecha</th><th>Tipo</th><th>Cliente</th><th>Artículos</th><th>Atendió</th><th class="num">Total</th></tr></thead><tbody>
      ${lista.map((v) => `<tr class="clic ${v.cancelada ? 'cancelado' : ''}" data-v="${v.id}"><td>${v.id}</td><td>${fFecha(v.fecha)}</td>
        <td>${v.prestamo_id ? `<span class="etiqueta">🤝 Préstamo #${v.prestamo_id}</span>` : v.credito_devolucion > 0 ? '<span class="etiqueta">↩️ Cambio</span>' : ''}${v.apartado_id ? `<span class="etiqueta verde">🏷️ Apartado #${v.apartado_id}</span>` : v.prestamo_id || v.credito_devolucion > 0 ? '' : v.tipo === 'contado' ? `<span class="etiqueta verde">Contado · ${METODOS[v.metodo]}</span>` : v.tipo === 'credito' ? '<span class="etiqueta amarilla">Fiado</span>' : '<span class="etiqueta">Cuaderno</span>'}</td>
        <td>${esc(v.cliente || '')}</td><td class="chico">${esc(v.articulos || '')}${v.cambios ? ` <span class="etiqueta amarilla">↩️ ${v.cambios === 1 ? 'tuvo un cambio' : `tuvo ${v.cambios} cambios`}</span>` : ''}</td><td class="chico suave">${esc(v.usuario || '')}</td><td class="num">${$m(v.total)}</td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="6">${activas.length} ventas</td><td class="num">${$m(tot)}</td></tr></tfoot></table>` : '<div class="vacio">No hay ventas en esas fechas.</div>';
    $$('tr[data-v]').forEach((tr) => tr.onclick = () => verVenta(tr.dataset.v, cargar));
  };
  $('#desde').onchange = $('#hasta').onchange = $('#adeudos').onchange = cargar;
  await cargar();
};

// =====================================================================
// CORTE DEL DÍA
// =====================================================================
rutas.corte = async (fechaParam) => {
  const fecha = fechaParam || isoDia();
  const c = await GET('/api/corte?fecha=' + fecha);
  const R = c.resumen;
  const K = c.caja;
  const ciego = !USR?.encargado && K.contado === null;
  const fila = (etq, g) => `<tr><td>${etq}</td>${Object.keys(METODOS).map((m) => `<td class="num">${$m(g[m])}</td>`).join('')}<td class="num"><b>${$m(Object.values(g).reduce((s, x) => s + x, 0))}</b></td></tr>`;
  app.innerHTML = `
    <div class="entre"><h1>Corte del día</h1>
      <div class="fila no-imprimir"><input type="date" id="fecha" value="${fecha}" max="${isoDia()}">${!K.abierta && fecha === isoDia() ? '<button class="prim" id="abrir-caja">🔓 Abrir caja</button>' : ''}${K.contado === null && (K.abierta || fecha !== isoDia()) ? '<button class="prim" id="cerrar-caja">🔒 Cerrar caja</button>' : ''}${K.contado !== null ? '<button class="solo-enc" id="reabrir">🔓 Reabrir caja</button>' : ''}<button id="imprimir">🖨️ Imprimir corte</button></div></div>
    <p class="suave" style="margin-top:-10px">${DIAS[new Date(fecha + 'T12:00').getDay()]} ${fFecha(fecha, false)}
      ${K.abierta ? ` · abrió ${esc(K.abrio || '—')} a las ${K.abierta.slice(11, 16)}` : ' · <b class="rojo">la caja no se abrió</b>'}${K.cerrada ? ` · cerró${K.cerro ? ` ${esc(K.cerro)}` : ''} a las ${K.cerrada.slice(11, 16)}` : ''}</p>
    <div class="tarjetas" ${ciego ? 'style="display:none"' : ''}>
      <div class="tarjeta"><div class="etq">Ventas del día</div><div class="num">${$m(R.venta_total)}</div><div class="chico suave">${R.piezas} pares/artículos · contado ${$m(R.venta_contado)} · fiado ${$m(R.venta_credito)}${R.devuelto ? ` · <span class="rojo">regresaron ${$m(R.devuelto)}</span>` : ''}</div></div>
      <div class="tarjeta"><div class="etq">Dinero que entró</div><div class="num verde-t">${$m(R.ingreso_total)}</div></div>
      <div class="tarjeta"><div class="etq">Gastos / salidas</div><div class="num rojo">${$m(R.gastos)}</div></div>
    </div>
    <div class="tarjetas">
      <div class="tarjeta clic" id="fondo"><div class="etq">🪙 Fondo con el que abrieron</div><div class="num">${$m(K.fondo)}</div>${K.usuario ? `<div class="chico suave">Capturó ${esc(K.usuario)}</div>` : ''}<div class="chico suave no-imprimir">${K.fondo ? 'Clic para cambiarlo' : 'Clic para capturarlo'}</div></div>
      ${ciego ? `<div class="tarjeta" style="border-color:var(--primario)"><div class="etq">💵 Efectivo que debe haber en caja</div><div class="num suave">🔒</div><div class="chico suave">Se muestra después de contar la caja</div></div>`
        : `<div class="tarjeta" style="border-color:var(--primario)"><div class="etq">💵 Efectivo que debe haber en caja</div><div class="num">${$m(K.esperado)}</div><div class="chico suave">fondo ${$m(K.fondo)} + efectivo ${$m(R.total_por_metodo.efectivo)} − gastos ${$m(R.gastos)}</div></div>`}
      <div class="tarjeta clic" id="contado"><div class="etq">🧮 Efectivo contado al cerrar</div>
        ${K.contado === null ? `<div class="num suave">—</div><div class="chico suave no-imprimir">Clic para capturar lo que contaron</div>`
          : `<div class="num">${$m(K.contado)}</div><div class="chico"><b class="${K.diferencia === 0 ? 'verde-t' : 'rojo'}">${K.diferencia === 0 ? '✔ Cuadra exacto' : K.diferencia > 0 ? '▲ Sobran ' + $m(K.diferencia) : '▼ Faltan ' + $m(-K.diferencia)}</b></div>`}
      </div>
    </div>
    <div class="panel" ${ciego ? 'style="display:none"' : ''}><h2>Entradas de dinero</h2>
      <table><thead><tr><th></th>${Object.values(METODOS).map((m) => `<th class="num">${m}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
        ${fila('Ventas de contado', R.entradas.contado)}${fila('Enganches de fiados', R.entradas.enganches)}${fila('Abonos de clientes', R.entradas.abonos)}${fila('Apartados (anticipos y abonos)', R.entradas.apartados)}${fila('Dinero devuelto a clientes', R.entradas.devoluciones)}
      </tbody><tfoot>${fila('Total', R.total_por_metodo)}</tfoot></table>
    </div>
    <div class="cols">
      <div class="panel"><h2>Ventas (${c.ventas.length})</h2>
        ${c.ventas.length ? `<table><tbody>${c.ventas.map((v) => `<tr class="clic ${v.cancelada ? 'cancelado' : ''}" data-v="${v.id}">
          <td>${v.fecha.slice(11, 16)}</td><td>${v.prestamo_id ? `🤝 Préstamo #${v.prestamo_id} · ${esc(v.cliente)}` : v.credito_devolucion > 0 ? `↩️ Cambio${v.cliente ? ' · ' + esc(v.cliente) : ''}` : v.apartado_id ? `🏷️ Entrega apartado #${v.apartado_id} · ${esc(v.cliente)}` : v.tipo === 'credito' ? '📒 ' + esc(v.cliente) : '💵'} <span class="chico">${v.items.map((i) => esc(i.descripcion) + (i.talla ? ' talla ' + esc(i.talla) : '')).join(', ')}</span>${quien(v.usuario)}</td>
          <td class="num">${$m(v.total)}</td></tr>`).join('')}</tbody></table>` : '<div class="vacio">Sin ventas.</div>'}
      </div>
      <div>
        <div class="panel"><h2>Abonos (${c.abonos.length})</h2>
          ${c.abonos.length ? `<table><tbody>${c.abonos.map((a) => `<tr class="${a.cancelado ? 'cancelado' : ''}"><td>${a.fecha.slice(11, 16)}</td><td>${esc(a.cliente)} <span class="chico suave">${METODOS[a.metodo]}</span>${quien(a.usuario)}</td><td class="num">${$m(a.monto)}</td></tr>`).join('')}</tbody></table>` : '<div class="vacio">Sin abonos.</div>'}
        </div>
        ${c.devoluciones.length ? `<div class="panel"><h2>Cambios y devoluciones (${c.devoluciones.length})</h2><table><tbody>${c.devoluciones.map((d) => `<tr class="clic" data-dev="${d.id}"><td>${d.fecha.slice(11, 16)}</td>
          <td>↩️ #${d.id} ${esc(d.cliente || '')} <span class="chico">regresó ${esc(d.regresa || '')}</span>${quien(d.usuario)}</td>
          <td class="num">${d.reembolso > 0 ? `<span class="rojo">−${$m(d.reembolso)}</span> <span class="chico suave">${METODOS[d.reembolso_metodo]}</span>` : d.cobrado > 0 ? `+${$m(d.cobrado)}` : d.a_cuenta > 0 ? '<span class="chico">a su cuenta</span>' : '<span class="chico suave">parejo</span>'}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${c.apartados.length ? `<div class="panel"><h2>Apartados (${c.apartados.length})</h2><table><tbody>${c.apartados.map((p) => `<tr class="clic ${p.cancelado ? 'cancelado' : ''}" data-ap="${p.apartado_id}"><td>${p.fecha.slice(11, 16)}</td>
          <td>#${p.apartado_id} ${esc(p.cliente)} <span class="chico suave">${p.tipo === 'devolucion' ? 'Devolución' : esc(p.notas || 'Abono')} · ${METODOS[p.metodo]}</span>${quien(p.usuario)}</td>
          <td class="num ${p.tipo === 'devolucion' ? 'rojo' : ''}">${p.tipo === 'devolucion' ? '−' : ''}${$m(p.monto)}</td></tr>`).join('')}</tbody></table></div>` : ''}
        <div class="panel"><div class="entre"><h2>Gastos y salidas de caja</h2><button class="chico no-imprimir" id="gasto">+ Gasto</button></div>
          ${c.gastos.length ? `<table><tbody>${c.gastos.map((g) => `<tr class="${g.cancelado ? 'cancelado' : ''}"><td>${g.fecha.slice(11, 16)}</td><td>${esc(g.concepto)}${quien(g.usuario)}</td><td class="num">${$m(g.monto)}</td>
            <td class="no-imprimir">${!g.cancelado ? `<button class="chico peligro solo-enc" data-cg="${g.id}">✕</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="vacio">Sin gastos.</div>'}
        </div>
      </div>
    </div>`;
  const recargar = () => rutas.corte(fecha);
  $('#fecha').onchange = (e) => location.hash = '#/corte/' + e.target.value;
  $('#imprimir').onclick = imprimirPagina;
  $$('tr[data-v]').forEach((tr) => tr.onclick = () => verVenta(tr.dataset.v, recargar));
  $$('tr[data-ap]').forEach((tr) => tr.onclick = () => location.hash = '#/apartado/' + tr.dataset.ap);
  $$('tr[data-dev]').forEach((tr) => tr.onclick = () => verDevolucion(tr.dataset.dev));
  const capturarCaja = (campo, titulo, ayuda, valor) => {
    const caja = abrirModal(`<h2>${titulo}</h2><form class="form">
      <p class="suave" style="grid-column:1/-1;margin:0">${ayuda}</p>
      <label>Monto<input name="monto" type="number" step="0.01" min="0" required value="${valor ?? ''}"></label>
      <div class="fila fin" style="grid-column:1/-1">${campo === 'contado' && valor !== null ? '<button type="button" data-borrar class="peligro">Borrar conteo</button>' : ''}<button type="button" data-x>Cancelar</button><button class="prim">Guardar</button></div></form>`);
    const inp = caja.querySelector('input'); inp.focus(); inp.select();
    caja.querySelector('[data-x]').onclick = cerrarModal;
    const guardar = async (v) => { try { await POST('/api/corte/caja', { fecha, [campo]: v }); cerrarModal(); recargar(); } catch (ex) { err(ex); } };
    const b = caja.querySelector('[data-borrar]'); if (b) b.onclick = () => guardar(null);
    caja.querySelector('form').onsubmit = (e) => { e.preventDefault(); guardar(inp.value); };
  };
  $('#fondo').onclick = () => capturarCaja('fondo', 'Fondo de caja', 'Efectivo con el que abrieron la caja este día (el cambio).', K.fondo || '');
  $('#contado').onclick = () => cerrarCaja(fecha, recargar, K.contado);
  $('#reabrir')?.addEventListener('click', () => reabrirCaja(fecha, recargar));
  $('#cerrar-caja')?.addEventListener('click', () => cerrarCaja(fecha, recargar));
  $('#abrir-caja')?.addEventListener('click', () => abrirCaja(recargar));
  $('#gasto').onclick = () => {
    const caja = abrirModal(`<h2>Gasto o salida de caja</h2><form class="form">
      <label style="grid-column:1/-1">Concepto<input name="concepto" required placeholder="Comida, luz, pago a proveedor, retiro…"></label>
      <label>Monto<input name="monto" type="number" step="0.01" min="0.01" required></label>
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Guardar</button></div></form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (fecha !== isoDia()) f.fecha = fecha;
      try { await POST('/api/gastos', f); cerrarModal(); recargar(); } catch (ex) { err(ex); }
    };
  };
  $$('[data-cg]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Se cancelará este gasto.', 'Cancelar gasto'))) return;
    try { await POST(`/api/gastos/${b.dataset.cg}/cancelar`); recargar(); } catch (e) { err(e); }
  });
};

// =====================================================================
// REPORTES
// =====================================================================
rutas.reportes = async () => {
  const hoy = new Date();
  const lunes = new Date(hoy); lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
  const iniMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  const iniMesAnt = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1), finMesAnt = new Date(hoy.getFullYear(), hoy.getMonth(), 0);
  const presets = { 'Hoy': [hoy, hoy], 'Esta semana': [lunes, hoy], 'Este mes': [iniMes, hoy], 'Mes pasado': [iniMesAnt, finMesAnt], 'Este año': [new Date(hoy.getFullYear(), 0, 1), hoy] };
  app.innerHTML = `
    <div class="entre"><h1>Reportes</h1><button id="imprimir" class="no-imprimir">🖨️ Imprimir</button></div>
    <div class="panel no-imprimir"><div class="fila">
      <div class="seg">${Object.keys(presets).map((k) => `<button data-pre="${k}">${k}</button>`).join('')}</div>
      <label>Desde<input type="date" id="desde"></label><label>Hasta<input type="date" id="hasta"></label>
    </div></div>
    <div id="rep"></div>`;
  const cargar = async () => {
    const d = await GET(`/api/reportes?desde=${$('#desde').value}&hasta=${$('#hasta').value}`);
    const T = d.totales;
    const max = Math.max(1, ...d.porDia.map((x) => x.contado + x.credito));
    $('#rep').innerHTML = `
      <p class="suave">Del ${fFecha(d.desde, false)} al ${fFecha(d.hasta, false)}</p>
      <div class="tarjetas">
        <div class="tarjeta"><div class="etq">Ventas totales</div><div class="num">${$m(T.contado + T.credito - T.devoluciones)}</div><div class="chico suave">${T.num_ventas} ventas · ${T.piezas - T.piezas_devueltas} pares/artículos${T.devoluciones ? ' · ya sin devoluciones' : ''}</div></div>
        ${T.devoluciones ? `<div class="tarjeta"><div class="etq">Devoluciones / cambios</div><div class="num rojo">−${$m(T.devoluciones)}</div><div class="chico suave">${T.piezas_devueltas} pares regresaron</div></div>` : ''}
        <div class="tarjeta"><div class="etq">De contado</div><div class="num">${$m(T.contado)}</div></div>
        <div class="tarjeta"><div class="etq">Fiado</div><div class="num">${$m(T.credito)}</div></div>
        <div class="tarjeta"><div class="etq">Abonos cobrados</div><div class="num verde-t">${$m(T.abonos)}</div></div>
        <div class="tarjeta"><div class="etq">Gastos</div><div class="num rojo">${$m(T.gastos)}</div></div>
        <div class="tarjeta"><div class="etq">Utilidad aprox.</div><div class="num">${$m(T.utilidad)}</div><div class="chico suave">venta − costo de lo vendido</div></div>
      </div>
      <div class="panel"><h2>Ventas por día</h2>
        <div class="chico suave" style="margin-bottom:8px"><span class="etiqueta" style="background:var(--primario);color:#fff">contado</span> <span class="etiqueta" style="background:#d9a77c">fiado</span></div>
        ${d.porDia.length ? `<div class="barras">${d.porDia.map((x) => `<div class="barra"><span>${fFecha(x.dia, false)}</span>
          <div class="b"><span class="c1" style="width:${x.contado / max * 100}%"></span><span class="c2" style="width:${x.credito / max * 100}%"></span></div>
          <span class="num">${$m(x.contado + x.credito)}</span></div>`).join('')}</div>` : '<div class="vacio">Sin ventas.</div>'}
      </div>
      <div class="cols">
        <div class="panel"><h2>Lo más vendido</h2>${d.top.length ? `<table><thead><tr><th>Modelo</th><th class="num">Pares</th><th class="num">Importe</th></tr></thead><tbody>
          ${d.top.map((t) => `<tr><td>${esc(t.descripcion)}</td><td class="num">${t.piezas}</td><td class="num">${$m(t.importe)}</td></tr>`).join('')}</tbody></table>` : '<div class="vacio">—</div>'}</div>
        <div class="panel"><h2>Tallas más vendidas</h2>${d.tallas.length ? `<table><tbody>
          ${d.tallas.map((t) => `<tr><td>Talla <b>${esc(t.talla)}</b></td><td class="num">${t.piezas} pares</td></tr>`).join('')}</tbody></table>` : '<div class="vacio">—</div>'}</div>
      </div>
      <div class="cols">
        <div class="panel"><h2>Valor del inventario (hoy)</h2>
          <table><tbody><tr><td>Pares en existencia</td><td class="num">${d.inventario.piezas}</td></tr>
          <tr><td>A precio de venta</td><td class="num">${$m(d.inventario.venta)}</td></tr>
          <tr><td>A costo</td><td class="num">${$m(d.inventario.costo)}</td></tr></tbody></table></div>
        <div class="panel"><h2>Tallas agotadas (${d.agotados.length})</h2>${d.agotados.length ? `<div class="lista-scroll" style="max-height:300px"><table><tbody>
          ${d.agotados.map((a) => `<tr class="clic" data-prod="${a.id}"><td>${esc(nombreProd(a))}</td><td>talla <b>${esc(a.talla)}</b></td></tr>`).join('')}</tbody></table></div>` : '<div class="vacio">Nada agotado 👍</div>'}</div>
      </div>`;
    $$('tr[data-prod]').forEach((tr) => tr.onclick = () => location.hash = '#/producto/' + tr.dataset.prod);
  };
  $$('[data-pre]').forEach((b) => b.onclick = () => {
    const [a, z] = presets[b.dataset.pre];
    $('#desde').value = isoDia(a); $('#hasta').value = isoDia(z);
    $$('[data-pre]').forEach((x) => x.classList.toggle('on', x === b));
    cargar();
  });
  $('#desde').onchange = $('#hasta').onchange = () => { $$('[data-pre]').forEach((x) => x.classList.remove('on')); cargar(); };
  $('#imprimir').onclick = imprimirPagina;
  $('[data-pre="Este mes"]').click();
};

// =====================================================================
// RESPALDOS
// =====================================================================
function fechaHora(iso) {
  const d = new Date(iso); const hoy = new Date();
  const ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
  const h = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === hoy.toDateString()) return 'hoy ' + h;
  if (d.toDateString() === ayer.toDateString()) return 'ayer ' + h;
  return fFecha(isoDia(d), false) + ' ' + h;
}
rutas.respaldos = async () => {
  const [r, dv, pn] = await Promise.all([GET('/api/respaldos'), GET('/api/respaldos/drive').catch(() => ({ configurado: false })), GET('/api/panico/estado').catch(() => ({ configurado: false }))]);
  const panelDrive = !dv.configurado
    ? `<div class="panel caja-estado aviso-caja"><div><b>☁️ Google Drive no está conectado</b><div class="chico suave">Los respaldos solo están en esta laptop. Si se descompone o se pierde, se pierde todo. Pídele a Piro que lo conecte.</div></div></div>`
    : `<div class="panel caja-estado ${dv.error && (!dv.ok || new Date(dv.intento) > new Date(dv.ok)) ? 'aviso-caja' : ''}"><div>
        <b>☁️ Google Drive conectado</b> · carpeta <i>${esc(dv.carpeta)}</i>
        <div>${dv.ok ? `Última subida: <b>${fechaHora(dv.ok)}</b> ✔ <span class="chico suave">(${esc(dv.archivo || '')})</span>` : 'Todavía no se ha subido ningún respaldo.'}</div>
        ${dv.error && (!dv.ok || new Date(dv.intento) > new Date(dv.ok)) ? `<div class="chico rojo">Último intento falló (${fechaHora(dv.intento)}): ${esc(dv.error)}. Revisen que haya internet.</div>` : ''}
        <div class="chico suave">Se sube solo cada día y al cerrar la caja.</div>
      </div><button id="subir-drive">☁️ Subir ahora</button></div>`;
  app.innerHTML = `
    <div class="entre"><h1>Respaldos</h1><button class="prim" id="ahora">💾 Respaldar ahora</button></div>
    ${panelDrive}
    <div class="panel">
      <p>El sistema guarda un respaldo automático cada día en esta laptop. Se conservan los últimos 60${dv.configurado ? ', y en Google Drive los de un año' : ''}.</p>
      <p class="chico suave">Carpeta de datos: <code>${esc(r.datos)}</code><br>Carpeta de respaldos: <code>${esc(r.carpeta)}</code></p>
    </div>
    <div class="panel">${r.archivos.length ? `<table><thead><tr><th>Archivo</th><th>Fecha</th><th class="num">Tamaño</th><th></th></tr></thead><tbody>
      ${r.archivos.map((a) => `<tr><td>${esc(a.archivo)}</td><td>${new Date(a.fecha).toLocaleString('es-MX')}</td><td class="num">${(a.tamano / 1024).toFixed(0)} KB</td>
        <td class="num"><a class="btn chico" href="/api/respaldos/${encodeURIComponent(a.archivo)}">Descargar</a></td></tr>`).join('')}
    </tbody></table>` : '<div class="vacio">Todavía no hay respaldos.</div>'}</div>
    <div class="panel caja-estado ${pn.configurado ? '' : 'aviso-caja'}"><div>
      <b>🚨 Botón de pánico</b> · ${pn.configurado ? `avisa por Telegram a: <b>${pn.destinos.map(esc).join(', ')}</b>` : 'todavía no está configurado en esta laptop. Pídele a Piro que lo configure.'}
      <div class="chico suave">Se activa apretando <b>F9 tres veces seguidas</b>, en cualquier pantalla del sistema (aunque nadie haya entrado). No cambia nada en la pantalla: manda el aviso y 3 fotos de la cámara.
      Cuando el aviso sale bien, aparece un puntito verde junto a la hora por 2 minutos. La laptop necesita internet.</div></div>
      ${pn.configurado ? '<button id="probar-panico">Enviar una prueba</button>' : ''}</div>
    <div class="panel" style="border-color:var(--rojo)">
      <div class="entre"><div><b class="rojo">⚠️ Poner el sistema en cero</b>
        <div class="chico suave">Borra ventas, fiados, abonos, apartados, préstamos, cambios, gastos y cortes de caja. Conserva los modelos, tallas y precios, pero deja todas las existencias en 0. Úsalo solo para arrancar de verdad después de las pruebas.</div></div>
        <button class="peligro" id="cero">Poner en cero…</button></div>
    </div>`;
  $('#cero').onclick = ponerEnCero;
  $('#probar-panico')?.addEventListener('click', async (e) => {
    if (!(await confirmar('Se enviará un mensaje de PRUEBA por Telegram con 3 fotos de la cámara. La primera vez Chrome pedirá permiso para usar la cámara: denle <b>Permitir</b>.', 'Enviar prueba', false))) return;
    const b = $('#probar-panico'); b.disabled = true; b.textContent = 'Enviando…';
    try {
      const r = await window.panicoActivar(true);
      aviso(r ? `Prueba enviada a ${r.enviados} de ${r.destinos} · ${r.fotos ? r.fotos + ' fotos' : (r.error || 'sin fotos')}` : 'Espera unos segundos');
    } catch (x) { err(x); }
    b.disabled = false; b.textContent = 'Enviar una prueba';
  });
  $('#ahora').onclick = async () => { try { await POST('/api/respaldos'); aviso('Respaldo creado'); rutas.respaldos(); } catch (e) { err(e); } };
  $('#subir-drive')?.addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Subiendo…';
    try { await POST('/api/respaldos/drive'); aviso('Respaldo subido a Google Drive'); } catch (x) { err(x); }
    rutas.respaldos();
  });
};

async function ponerEnCero() {
  let c;
  try { c = await GET('/api/sistema/conteo'); } catch (e) { return err(e); }
  const fila = (txt) => `<li>${txt}</li>`;
  const caja = abrirModal(`
    <h2 class="rojo">⚠️ Poner el sistema en cero</h2>
    <p><b>Se va a borrar:</b></p>
    <ul>
      ${fila(`${c.ventas} ventas (contado y fiado)`)}
      ${fila(`${c.abonos} abonos`)}
      ${fila(`${c.apartados} apartados, ${c.prestamos} préstamos y ${c.devoluciones} cambios`)}
      ${fila(`${c.gastos} gastos`)}
      ${fila(`${c.cajas} días de caja y cortes`)}
      ${fila('El historial de entradas y ajustes de inventario')}
    </ul>
    <p><b>Se conserva:</b> ${c.modelos} modelos y ${c.tallas} tallas con sus precios. Las existencias (${c.piezas} piezas) quedan en <b>0</b>. Los usuarios y sus NIP no cambian.</p>
    <label style="flex-direction:row;align-items:center;gap:6px;color:var(--texto);font-size:15px">
      <input type="checkbox" id="cero-cli" checked> También borrar los ${c.clientes} clientes</label>
    <p class="chico suave">Antes de borrar se guarda un respaldo por si hay que regresar.</p>
    <label>Para confirmar escribe <b>BORRAR</b><input id="cero-conf" autocomplete="off"></label>
    <div class="fila fin" style="margin-top:12px"><button data-no>Cancelar</button><button class="prim" id="cero-si" disabled>Poner en cero</button></div>`);
  const conf = $('#cero-conf', caja), si = $('#cero-si', caja);
  conf.oninput = () => { si.disabled = conf.value.trim().toUpperCase() !== 'BORRAR'; };
  caja.querySelector('[data-no]').onclick = cerrarModal;
  si.onclick = async () => {
    si.disabled = true; si.textContent = 'Respaldando y borrando…';
    try {
      const r = await POST('/api/sistema/poner-en-cero', { confirmacion: conf.value, clientes: $('#cero-cli', caja).checked });
      cerrarModal();
      vaciarCarrito();
      aviso(`Sistema en cero. Respaldo previo: ${r.respaldo}${r.drive_ok === false ? ' (no se pudo subir a Drive)' : ''}`);
      location.hash = '#/';
    } catch (e) { si.disabled = false; si.textContent = 'Poner en cero'; err(e); }
  };
}

// =====================================================================
// APERTURA Y CIERRE DE CAJA
// =====================================================================
function abrirCaja(alTerminar, opcional = false) {
  const caja = abrirModal(`<h2>🔓 Abrir caja</h2><form class="form">
    <p style="grid-column:1/-1;margin:0">¿Con cuánto efectivo empiezan hoy? (el cambio que hay en la caja)</p>
    <label>Fondo<input name="monto" type="number" step="0.01" min="0" required placeholder="0.00"></label>
    <div class="fila fin" style="grid-column:1/-1">${opcional ? '<button type="button" data-x>Ahorita no</button>' : '<button type="button" data-x>Cancelar</button>'}<button class="prim">Abrir caja</button></div></form>`);
  caja.querySelector('[data-x]').onclick = cerrarModal;
  caja.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    try { await POST('/api/corte/caja', { fecha: isoDia(), fondo: e.target.monto.value }); cerrarModal(); aviso('Caja abierta'); alTerminar && alTerminar(); } catch (ex) { err(ex); }
  };
}
async function reabrirCaja(fecha, alTerminar) {
  if (!(await confirmar('Se borra el conteo de efectivo y la caja vuelve a quedar abierta. Después tendrán que contar y cerrar otra vez.', 'Reabrir caja'))) return;
  try { await POST('/api/corte/caja', { fecha, contado: null }); aviso('Caja reabierta'); alTerminar && alTerminar(); } catch (e) { err(e); }
}
function cerrarCaja(fecha, alTerminar, valor = null) {
  const caja = abrirModal(`<h2>🔒 Cerrar caja</h2><form class="form">
    <p style="grid-column:1/-1;margin:0">Cuenten todo el efectivo de la caja (billetes y monedas, incluido el fondo) y escriban el total.</p>
    <label>Efectivo contado<input name="monto" type="number" step="0.01" min="0" required value="${valor ?? ''}"></label>
    <div class="fila fin" style="grid-column:1/-1">${valor !== null && USR?.encargado ? '<button type="button" data-borrar class="peligro">Reabrir caja</button>' : ''}<button type="button" data-x>Cancelar</button><button class="prim">Cerrar caja</button></div></form>`);
  caja.querySelector('[data-x]').onclick = cerrarModal;
  const guardar = async (v) => {
    try {
      await POST('/api/corte/caja', { fecha, contado: v });
      const c = await GET('/api/corte?fecha=' + fecha);
      if (v === null) { cerrarModal(); aviso('Caja reabierta'); return alTerminar && alTerminar(); }
      const dif = c.caja.diferencia;
      abrirModal(`<h2>${dif === 0 ? '✔ La caja cuadra' : dif > 0 ? '▲ Sobra dinero' : '▼ Falta dinero'}</h2>
        <table><tbody><tr><td>Debería haber</td><td class="num">${$m(c.caja.esperado)}</td></tr>
        <tr><td>Contaron</td><td class="num">${$m(c.caja.contado)}</td></tr>
        <tr><td><b>Diferencia</b></td><td class="num"><b class="${dif === 0 ? 'verde-t' : 'rojo'}">${dif === 0 ? '$0.00' : (dif > 0 ? '+' : '−') + $m(Math.abs(dif))}</b></td></tr></tbody></table>
        <div class="fila fin" style="margin-top:14px"><button class="prim" data-ok>Ver corte</button></div>`)
        .querySelector('[data-ok]').onclick = () => { cerrarModal(); alTerminar && alTerminar(); };
    } catch (ex) { err(ex); }
  };
  caja.querySelector('[data-borrar]')?.addEventListener('click', () => guardar(null));
  caja.querySelector('form').onsubmit = (e) => { e.preventDefault(); guardar(e.target.monto.value); };
}
// Al entrar: si la caja de hoy no está abierta, preguntar con cuánto abren
async function revisarCajaAlEntrar() {
  try {
    const c = await GET('/api/corte?fecha=' + isoDia());
    if (!c.caja.abierta) abrirCaja(() => navegar(), true);
  } catch {}
}

// =====================================================================
// USUARIOS
// =====================================================================
rutas.usuarios = async () => {
  if (!USR?.encargado) { location.hash = '#/inicio'; return; }
  const lista = await GET('/api/usuarios');
  app.innerHTML = `
    <div class="entre"><h1>Usuarios</h1><button class="prim" id="nuevo">+ Nuevo usuario</button></div>
    <div class="panel"><table><thead><tr><th>Nombre</th><th>Tipo</th><th>NIP</th><th>Estado</th><th></th></tr></thead><tbody>
      ${lista.map((u) => `<tr class="${u.activo ? '' : 'cancelado'}"><td><b>${esc(u.nombre)}</b></td>
        <td>${u.rol === 'encargado' ? '<span class="etiqueta verde">Encargado</span>' : '<span class="etiqueta">Apoyo</span>'}</td>
        <td>${u.tiene_nip ? '✔ Tiene NIP' : '<span class="suave">Lo crea al entrar</span>'}</td>
        <td>${u.activo ? 'Activo' : 'Desactivado'}</td>
        <td class="num"><button class="chico" data-ed="${u.id}">✏️ Editar</button> ${u.tiene_nip ? `<button class="chico" data-nip="${u.id}">Borrar NIP</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="panel chico suave">
      <p><b>Encargado:</b> puede hacer todo.</p>
      <p><b>Apoyo:</b> puede vender, fiar, cobrar abonos, apartar, abonar y entregar apartados, registrar gastos, dar entrada a mercancía y capturar el fondo y el conteo de caja.
      No puede cancelar (ventas, abonos ni apartados), cambiar la fecha límite de un apartado, bajar precios, dar descuentos, editar modelos, ajustar inventario, ni ver reportes, respaldos o usuarios.</p>
      <p>Si alguien olvida su NIP, dale <b>Borrar NIP</b> y lo crea de nuevo la próxima vez que entre.</p>
    </div>`;
  const form = (u) => {
    const caja = abrirModal(`<h2>${u ? 'Editar usuario' : 'Nuevo usuario'}</h2><form class="form">
      <label>Nombre<input name="nombre" required value="${esc(u?.nombre ?? '')}"></label>
      <label>Tipo<select name="rol"><option value="apoyo" ${u?.rol !== 'encargado' ? 'selected' : ''}>Apoyo</option><option value="encargado" ${u?.rol === 'encargado' ? 'selected' : ''}>Encargado</option></select></label>
      ${u ? `<label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}> Activo (aparece al entrar)</label>` : ''}
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Guardar</button></div></form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      try {
        if (u) await PUT('/api/usuarios/' + u.id, { ...f, activo: !!f.activo }); else await POST('/api/usuarios', f);
        cerrarModal(); rutas.usuarios(); refrescarUsuario();
      } catch (ex) { err(ex); }
    };
  };
  $('#nuevo').onclick = () => form(null);
  $$('[data-ed]').forEach((b) => b.onclick = () => form(lista.find((u) => String(u.id) === b.dataset.ed)));
  $$('[data-nip]').forEach((b) => b.onclick = async () => {
    const u = lista.find((x) => String(x.id) === b.dataset.nip);
    if (!(await confirmar(`${esc(u.nombre)} tendrá que crear un NIP nuevo la próxima vez que entre.`, 'Borrar NIP'))) return;
    try { await POST(`/api/usuarios/${u.id}/borrar-nip`); aviso('NIP borrado'); rutas.usuarios(); } catch (e) { err(e); }
  });
};

// ---------- sesión ----------
let USR = null;
// Foto opcional de cada usuario: public/fotos/<nombre sin acentos, minúsculas>.png (ej. martin.png).
// Si no hay foto, se muestra el emoji.
const slugNombre = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
const fotoUsuario = (u, clase, emoji = '👤') =>
  `<span class="${clase}"><img src="/fotos/${slugNombre(u.nombre)}.png" alt="" onerror="this.parentNode.classList.add('sin-foto');this.replaceWith('${emoji}')"></span>`;
function aplicarUsuario() {
  document.body.classList.toggle('apoyo', !!USR && !USR.encargado);
  $('#usuario').innerHTML = USR ? `<div class="usr-fila">${fotoUsuario(USR, 'usr-foto')}<div class="usr-nombre">${esc(USR.nombre)}</div></div>
    <button class="chico" id="cambiarUsr" title="Salir y cambiar de usuario">🚪 Salir</button> <button class="chico" id="miNip" title="Cambiar mi NIP">🔑</button>` : '';
  if (!USR) return;
  $('#cambiarUsr').onclick = async () => { try { await POST('/api/sesion/salir'); } catch {} USR = null; pantallaEntrar(); };
  $('#miNip').onclick = () => {
    const caja = abrirModal(`<h2>Cambiar mi NIP</h2><form class="form">
      <label>NIP actual<input name="actual" type="password" inputmode="numeric" maxlength="4" required></label>
      <label>NIP nuevo (4 números)<input name="nuevo" type="password" inputmode="numeric" maxlength="4" pattern="\\d{4}" required></label>
      <div class="fila fin" style="grid-column:1/-1"><button type="button" data-x>Cancelar</button><button class="prim">Guardar</button></div></form>`);
    caja.querySelector('[data-x]').onclick = cerrarModal;
    caja.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try { await POST('/api/sesion/nip', Object.fromEntries(new FormData(e.target))); cerrarModal(); aviso('NIP cambiado'); } catch (ex) { err(ex); }
    };
  };
}
async function refrescarUsuario() {
  const r = await GET('/api/sesion/yo');
  USR = r.usuario; aplicarUsuario();
}

async function pantallaEntrar() {
  USR = null; aplicarUsuario(); cerrarModal();
  const pant = $('#entrar');
  pant.classList.remove('oculto');
  let usuarios = [];
  try { usuarios = await GET('/api/sesion/usuarios'); } catch (e) { pant.innerHTML = `<div class="entrar-caja"><p class="rojo">${esc(e.message)}</p></div>`; return; }
  const elegir = () => {
    pant.innerHTML = `<div class="entrar-caja"><img src="/logo.png" alt="${NEGOCIO}" class="logo-entrar"><p class="suave">¿Quién va a atender?</p>
      <div class="entrar-usuarios">${usuarios.map((u) => `<button data-u="${u.id}">${fotoUsuario(u, 'entrar-foto', u.rol === 'encargado' ? '👤' : '🙋')}<span>${esc(u.nombre)}</span></button>`).join('')}</div></div>`;
    $$('[data-u]', pant).forEach((b) => b.onclick = () => pedirNip(usuarios.find((u) => String(u.id) === b.dataset.u)));
  };
  const pedirNip = (u) => {
    const nuevo = !u.tiene_nip;
    pant.innerHTML = `<div class="entrar-caja">${fotoUsuario(u, 'nip-foto', u.rol === 'encargado' ? '👤' : '🙋')}<div class="marca-grande">${esc(u.nombre)}</div>
      <form class="form-nip">
        <p class="suave">${nuevo ? 'Es tu primera vez: crea un NIP de 4 números y no lo olvides.' : 'Escribe tu NIP'}</p>
        <input name="nip" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••" required>
        ${nuevo ? '<input name="confirmar" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="Repite el NIP" required>' : ''}
        <div class="rojo chico" data-error></div>
        <div class="fila fin"><button type="button" data-atras>← Atrás</button><button class="prim">Entrar</button></div>
      </form></div>`;
    const f = $('form', pant);
    $('input', f).focus();
    $('[data-atras]', pant).onclick = elegir;
    $$('input', f).forEach((i) => i.addEventListener('input', () => {
      i.value = i.value.replace(/\D/g, '').slice(0, 4);
      if (!nuevo && i.value.length === 4) f.requestSubmit();
    }));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      try {
        const r = await POST('/api/sesion/entrar', { id: u.id, ...d });
        USR = r.usuario; aplicarUsuario();
        pant.classList.add('oculto'); pant.innerHTML = '';
        if (nuevo) aviso('NIP creado. ¡Bienvenido!');
        history.replaceState(null, '', '#/inicio'); await navegar();
        revisarCajaAlEntrar();
      } catch (ex) {
        $('[data-error]', pant).textContent = ex.message;
        $$('input', f).forEach((i) => (i.value = '')); $('input', f).focus();
      }
    };
  };
  elegir();
}

// ---------- bloqueo automático ----------
// Si nadie usa la laptop en 15 minutos, se cierra la sesión y se pide el NIP.
// Lo que esté en el carrito de venta no se pierde.
const BLOQUEO_MIN = 15;
let ultimoUso = Date.now();
['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
  window.addEventListener(ev, () => { ultimoUso = Date.now(); }, { passive: true, capture: true }));
setInterval(async () => {
  if (!USR || Date.now() - ultimoUso < BLOQUEO_MIN * 60000) return;
  try { await POST('/api/sesion/salir'); } catch {}
  USR = null; pantallaEntrar();
}, 30000);

// ---------- arranque ----------
(async () => {
  try { await refrescarUsuario(); } catch {}
  if (USR) { await navegar(); revisarCajaAlEntrar(); } else pantallaEntrar();
})();
