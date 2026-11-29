// ============================================================================
// CALCULADORA FLOTANTE (copiada de SAM y pasada a JavaScript normal)
// - Botón redondo 🧮 abajo a la derecha: abre y cierra.
// - Se arrastra desde la barra "⠿⠿⠿ mover" y recuerda dónde la dejaste.
// - Teclado (cuando el cursor no está en una caja de texto):
//     números, + - * /, Enter o = resultado, Backspace borra, Supr = AC, Esc cierra
//     I = +IVA, Shift + I = −IVA
// - Botones de IVA 16%: +IVA (sin IVA -> con IVA), −IVA (con IVA -> sin IVA), IVA (solo el IVA)
// ============================================================================
(function () {
  const TASA_IVA = 0.16;

  const COLOR = {
    fondo: '#1a1a1a',
    pantalla: '#0d0d0d',
    numero: '#3a332d',
    gris: '#5a5149',
    primario: '#8a4b23',   // café de la zapatería
    ivaFondo: '#4a3424',
    ivaBorde: '#8a5a36',
    ivaTexto: '#f3dcc4',
    descripcion: '#e9b98f',
  };

  let abierta = false;
  let pantalla = '0';
  let operacion = '';
  let valorAnterior = '';
  let esperandoOperando = false;
  let descripcion = '';

  const redondear = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const fmt2 = (n) => n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatear = (n) => {
    const num = parseFloat(n);
    if (isNaN(num)) return n;
    if (Number.isInteger(num)) return num.toLocaleString('es-MX');
    return num.toLocaleString('es-MX', { maximumFractionDigits: 8 });
  };
  const operar = (prev, actual, op) => {
    if (op === '+') return prev + actual;
    if (op === '-') return prev - actual;
    if (op === 'x') return prev * actual;
    if (op === '/') return actual === 0 ? 0 : prev / actual;
    return actual;
  };

  // ---------- Elementos ----------
  const estilos = document.createElement('style');
  estilos.textContent = `
    #calc-boton {
      position: fixed; bottom: 24px; right: 24px; z-index: 20000;
      width: 52px; height: 52px; border-radius: 50%; border: none; cursor: pointer;
      background: ${COLOR.primario}; color: #fff; font-size: 22px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.25);
      display: flex; align-items: center; justify-content: center;
    }
    #calc-boton:hover { filter: brightness(1.1); }
    #calc {
      position: fixed; bottom: 88px; right: 24px; z-index: 20001;
      background: ${COLOR.fondo}; border-radius: 16px; padding: 16px; width: 268px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.4); font-family: system-ui, sans-serif;
    }
    #calc.oculto { display: none; }
    #calc .calc-barra { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; cursor: grab; user-select: none; }
    #calc .calc-barra:active { cursor: grabbing; }
    #calc .calc-mover { color: #666; font-size: 12px; }
    #calc .calc-pendiente { color: #999; font-size: 12px; font-family: monospace; }
    #calc .calc-cerrar { background: none; border: none; color: #777; cursor: pointer; font-size: 16px; }
    #calc .calc-pantalla { background: ${COLOR.pantalla}; border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; text-align: right; }
    #calc .calc-desc { color: #aaa; font-size: 10px; font-family: monospace; margin-bottom: 2px; min-height: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #calc .calc-desc.activa { color: ${COLOR.descripcion}; }
    #calc .calc-valor { color: #fff; font-size: 28px; font-family: monospace; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #calc .calc-iva { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 8px; }
    #calc .calc-iva button { padding: 9px 0; border-radius: 8px; border: 1px solid ${COLOR.ivaBorde}; cursor: pointer; font-size: 12px; font-weight: 700; background: ${COLOR.ivaFondo}; color: ${COLOR.ivaTexto}; }
    #calc .calc-teclas { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    #calc .calc-teclas button { padding: 14px 0; border-radius: 8px; border: none; cursor: pointer; font-size: 16px; font-weight: 600; color: #fff; background: ${COLOR.numero}; }
    #calc .calc-teclas button.gris { background: ${COLOR.gris}; }
    #calc .calc-teclas button.op { background: ${COLOR.primario}; }
    #calc .calc-teclas button.op.activa { background: #fff; color: ${COLOR.primario}; }
    #calc button:hover { filter: brightness(1.15); }
  `;
  document.head.appendChild(estilos);

  const boton = document.createElement('button');
  boton.id = 'calc-boton';
  boton.type = 'button';
  boton.title = 'Calculadora (también puedes usar el teclado)';
  boton.textContent = '🧮';

  const calc = document.createElement('div');
  calc.id = 'calc';
  calc.className = 'oculto';
  calc.innerHTML = `
    <div class="calc-barra">
      <span class="calc-mover">⠿⠿⠿ mover</span>
      <span class="calc-pendiente"></span>
      <button type="button" class="calc-cerrar" title="Cerrar (Esc)">✕</button>
    </div>
    <div class="calc-pantalla">
      <div class="calc-desc"></div>
      <div class="calc-valor">0</div>
    </div>
    <div class="calc-iva">
      <button type="button" data-iva="mas" title="Sumar IVA 16% (tecla I)">+IVA</button>
      <button type="button" data-iva="menos" title="Quitar IVA 16% (Shift + I)">−IVA</button>
      <button type="button" data-iva="solo" title="Solo el IVA 16% del monto">IVA</button>
    </div>
    <div class="calc-teclas">
      <button type="button" class="gris" data-acc="ac">AC</button>
      <button type="button" class="gris" data-acc="signo">+/-</button>
      <button type="button" class="gris" data-acc="porc">%</button>
      <button type="button" class="op" data-op="/">/</button>
      <button type="button" data-num="7">7</button>
      <button type="button" data-num="8">8</button>
      <button type="button" data-num="9">9</button>
      <button type="button" class="op" data-op="x">x</button>
      <button type="button" data-num="4">4</button>
      <button type="button" data-num="5">5</button>
      <button type="button" data-num="6">6</button>
      <button type="button" class="op" data-op="-">-</button>
      <button type="button" data-num="1">1</button>
      <button type="button" data-num="2">2</button>
      <button type="button" data-num="3">3</button>
      <button type="button" class="op" data-op="+">+</button>
      <button type="button" class="gris" data-acc="borrar">⌫</button>
      <button type="button" data-num="0">0</button>
      <button type="button" data-num=".">,</button>
      <button type="button" class="op" data-acc="igual">=</button>
    </div>
  `;

  const $ = (s) => calc.querySelector(s);

  // ---------- Pintar ----------
  function pintar() {
    $('.calc-valor').textContent = formatear(pantalla);
    $('.calc-pendiente').textContent = valorAnterior ? `${formatear(valorAnterior)} ${operacion}` : '';
    const d = $('.calc-desc');
    d.textContent = descripcion || 'Enter = resultado · Esc = cerrar';
    d.classList.toggle('activa', !!descripcion);
    calc.querySelectorAll('[data-op]').forEach((b) => b.classList.toggle('activa', b.dataset.op === operacion));
  }

  // ---------- Lógica (igual que en SAM) ----------
  function presionarNumero(num) {
    if (esperandoOperando) {
      pantalla = num === '.' ? '0.' : num;
      esperandoOperando = false;
      descripcion = '';
    } else {
      if (num === '.' && pantalla.includes('.')) return;
      pantalla = pantalla === '0' && num !== '.' ? num : pantalla + num;
    }
    pintar();
  }

  function presionarOperacion(op) {
    const actual = parseFloat(pantalla);
    if (valorAnterior !== '' && !esperandoOperando) {
      const resultado = operar(parseFloat(valorAnterior), actual, operacion);
      pantalla = String(resultado);
      valorAnterior = String(resultado);
    } else {
      valorAnterior = pantalla;
    }
    operacion = op;
    esperandoOperando = true;
    pintar();
  }

  function calcular() {
    if (!operacion || valorAnterior === '') return;
    const resultado = operar(parseFloat(valorAnterior), parseFloat(pantalla), operacion);
    descripcion = formatear(valorAnterior) + ' ' + operacion + ' ' + formatear(pantalla) + ' =';
    pantalla = String(resultado);
    valorAnterior = '';
    operacion = '';
    esperandoOperando = true;
    pintar();
  }

  // Si hay una operación pendiente (ej. 100 + 50), primero se resuelve y el IVA va sobre el resultado
  function valorBase() {
    const actual = parseFloat(pantalla) || 0;
    if (operacion && valorAnterior !== '' && !esperandoOperando) {
      return operar(parseFloat(valorAnterior), actual, operacion);
    }
    return actual;
  }

  function aplicarIVA(tipo) {
    const base = valorBase();
    let resultado = base;
    if (tipo === 'mas') {
      resultado = redondear(base * (1 + TASA_IVA));
      descripcion = fmt2(base) + ' + IVA 16% =';
    } else if (tipo === 'menos') {
      resultado = redondear(base / (1 + TASA_IVA));
      descripcion = fmt2(base) + ' − IVA 16% =';
    } else {
      resultado = redondear(base * TASA_IVA);
      descripcion = 'IVA 16% de ' + fmt2(base) + ' =';
    }
    pantalla = String(resultado);
    valorAnterior = '';
    operacion = '';
    esperandoOperando = true;
    pintar();
  }

  function limpiar() {
    pantalla = '0'; operacion = ''; valorAnterior = ''; esperandoOperando = false; descripcion = '';
    pintar();
  }
  function toggleSigno() { pantalla = String(parseFloat(pantalla) * -1); pintar(); }
  function porcentaje() { pantalla = String(parseFloat(pantalla) / 100); pintar(); }
  function borrar() {
    if (esperandoOperando) return;
    pantalla = pantalla.length > 1 ? pantalla.slice(0, -1) : '0';
    if (pantalla === '-') pantalla = '0';
    pintar();
  }

  // ---------- Abrir / cerrar ----------
  function abrir() {
    abierta = true;
    calc.classList.remove('oculto');
    boton.blur(); // si no, Enter "da clic" en el botón y la vuelve a cerrar
  }
  function cerrar() {
    abierta = false;
    calc.classList.add('oculto');
  }
  boton.addEventListener('click', () => (abierta ? cerrar() : abrir()));
  $('.calc-cerrar').addEventListener('click', cerrar);

  // ---------- Clics en los botones ----------
  // mousedown con preventDefault: el botón no se queda enfocado y Enter no lo vuelve a presionar
  calc.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  calc.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.classList.contains('calc-cerrar')) return;
    if (b.dataset.num !== undefined) presionarNumero(b.dataset.num);
    else if (b.dataset.op) presionarOperacion(b.dataset.op);
    else if (b.dataset.iva) aplicarIVA(b.dataset.iva);
    else if (b.dataset.acc === 'ac') limpiar();
    else if (b.dataset.acc === 'signo') toggleSigno();
    else if (b.dataset.acc === 'porc') porcentaje();
    else if (b.dataset.acc === 'borrar') borrar();
    else if (b.dataset.acc === 'igual') calcular();
  });

  // ---------- Arrastrar (recuerda la posición) ----------
  const CLAVE_POS = 'zapateria-calc-pos';
  function ponerPos(x, y) {
    const maxX = window.innerWidth - calc.offsetWidth;
    const maxY = window.innerHeight - 40;
    calc.style.left = Math.max(0, Math.min(x, maxX)) + 'px';
    calc.style.top = Math.max(0, Math.min(y, maxY)) + 'px';
    calc.style.right = 'auto';
    calc.style.bottom = 'auto';
  }
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_POS) || 'null');
    if (guardada && typeof guardada.x === 'number') {
      calc.style.left = guardada.x + 'px'; calc.style.top = guardada.y + 'px';
      calc.style.right = 'auto'; calc.style.bottom = 'auto';
    }
  } catch (e) { /* sin posición guardada */ }

  let arrastrando = false;
  let offX = 0, offY = 0;
  $('.calc-barra').addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    arrastrando = true;
    const r = calc.getBoundingClientRect();
    offX = e.clientX - r.left;
    offY = e.clientY - r.top;
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!arrastrando) return;
    ponerPos(e.clientX - offX, e.clientY - offY);
  });
  window.addEventListener('mouseup', () => {
    if (!arrastrando) return;
    arrastrando = false;
    try { localStorage.setItem(CLAVE_POS, JSON.stringify({ x: parseInt(calc.style.left, 10), y: parseInt(calc.style.top, 10) })); } catch (e) { /* nada */ }
  });

  // ---------- Teclado ----------
  window.addEventListener('keydown', (e) => {
    if (!abierta) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Si hay una ventana abierta del sistema (modal), dejarla trabajar
    const modal = document.getElementById('modal');
    if (modal && !modal.classList.contains('oculto')) return;

    let manejada = true;
    if (e.key >= '0' && e.key <= '9') presionarNumero(e.key);
    else if (e.key === '.' || e.key === ',') presionarNumero('.');
    else if (e.key === '+') presionarOperacion('+');
    else if (e.key === '-') presionarOperacion('-');
    else if (e.key === '*') presionarOperacion('x');
    else if (e.key === '/') presionarOperacion('/');
    else if (e.key === 'Enter' || e.key === '=') calcular();
    else if (e.key === 'Backspace') borrar();
    else if (e.key === 'Escape') cerrar();
    else if (e.key === 'Delete') limpiar();
    else if (e.key === 'i') aplicarIVA('mas');
    else if (e.key === 'I') aplicarIVA('menos');
    else manejada = false;

    if (manejada) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  document.body.appendChild(boton);
  document.body.appendChild(calc);
  pintar();
})();
