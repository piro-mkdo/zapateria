#!/usr/bin/env node
// Importa un catálogo CSV de modelos al sistema de la zapatería.
// Uso (en la Terminal de la laptop, con el sistema corriendo):
//   node ~/zapateria/scripts/importar-catalogo.js ~/zapateria/catalogos/liz-bajio.csv
//
// Columnas esperadas:
//   Codigo_Estilo, Marca, Nombre_Comercial, Categoria, Genero, Corrida_MX,
//   Color, Material_Corte, Material_Forro, Material_Suela, Precio_Lista_Ref
//
// - Crea un modelo por renglón con todas las tallas de la corrida (de medio en medio) en existencia 0.
// - El código de estilo va al final del modelo (ej. "Zapato Casual Confort #90401") para poder buscarlo.
// - Si el modelo ya existe (misma marca, modelo y color) lo salta, así que se puede correr varias veces.
const fs = require('fs');

const archivo = process.argv[2];
const URL = process.env.ZAPATERIA_URL || `http://localhost:${process.env.PORT || 3030}`;
if (!archivo) {
  console.error('Uso: node importar-catalogo.js archivo.csv');
  process.exit(1);
}

function parseCSV(texto) {
  texto = texto.replace(/^﻿/, '');
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some((x) => x.trim() !== '')) filas.push(fila);
      fila = [];
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some((x) => x.trim() !== '')) filas.push(fila);
  const enc = filas.shift().map((h) => h.trim());
  return filas.map((f) => Object.fromEntries(enc.map((h, i) => [h, (f[i] || '').trim()])));
}

function corrida(texto) {
  const m = String(texto).match(/([\d.]+)\s*-\s*([\d.]+)/);
  if (!m) return [];
  const desde = parseFloat(m[1]), hasta = parseFloat(m[2]);
  const tallas = [];
  for (let t = desde; t <= hasta + 0.001; t += 0.5) {
    tallas.push(Number.isInteger(t) ? String(t) : t.toFixed(1));
  }
  return tallas;
}

async function api(ruta, opciones = {}) {
  const r = await fetch(URL + ruta, { headers: { 'Content-Type': 'application/json' }, ...opciones });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || `HTTP ${r.status}`);
  return datos;
}

(async () => {
  try {
    await api('/api/version');
  } catch {
    console.error(`!!!!! El sistema no responde en ${URL}. Revisa con: systemctl --user status zapateria`);
    process.exit(1);
  }

  const renglones = parseCSV(fs.readFileSync(archivo, 'utf8'));
  const existentes = await api('/api/productos?inactivos=1');
  const clave = (p) => [p.marca, p.modelo, p.color].map((x) => String(x).toLowerCase()).join('|');
  const ya = new Set(existentes.map(clave));

  let creados = 0, saltados = 0, errores = 0;
  for (const r of renglones) {
    const codigo = r.Codigo_Estilo;
    const producto = {
      marca: r.Marca,
      modelo: codigo ? `${r.Nombre_Comercial} #${codigo}` : r.Nombre_Comercial,
      color: r.Color,
      categoria: [r.Genero, r.Categoria].filter(Boolean).join(' · '),
      precio: parseFloat(r.Precio_Lista_Ref) || 0,
      costo: 0,
      tallas: corrida(r.Corrida_MX).map((talla) => ({ talla, existencia: 0 })),
    };
    const nombre = `${producto.marca} ${producto.modelo} ${producto.color}`;
    if (ya.has(clave(producto))) {
      console.log(`  = ya existe: ${nombre}`);
      saltados++;
      continue;
    }
    try {
      await api('/api/productos', { method: 'POST', body: JSON.stringify(producto) });
      ya.add(clave(producto));
      console.log(`  + ${nombre} (${producto.tallas.length} tallas, $${producto.precio})`);
      creados++;
    } catch (e) {
      console.log(`  ! ERROR en ${nombre}: ${e.message}`);
      errores++;
    }
  }
  console.log(`===== IMPORTACIÓN TERMINADA: ${creados} nuevos, ${saltados} ya existían, ${errores} con error =====`);
  if (errores) process.exit(1);
})();
