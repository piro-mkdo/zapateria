// =====================================================================
// Botón de pánico: F9 tres veces seguidas.
// Manda el aviso por Telegram y luego 3 fotos de la cámara de la laptop.
// Es silencioso: no cambia nada en la pantalla (solo aparece un puntito
// junto a la hora cuando el aviso salió bien).
// =====================================================================
(() => {
  'use strict';
  const TECLA = 'F9', VECES = 3, VENTANA_MS = 2500;
  const FOTOS_EN = [700, 4000, 9000];   // ms después de activar
  let pulsos = [];
  let activo = false;
  let configurado = null;   // se revisa al abrir el sistema; si no está configurado, F9 no hace nada
  const revisar = () => fetch('/api/panico/estado').then((r) => r.json()).then((e) => { configurado = !!e.configurado; }).catch(() => {});
  revisar();

  async function enviar(url, cuerpo) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j;
  }

  async function tomarFotos(prueba) {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    } catch (e) { return { fotos: 0, error: 'No se pudo usar la cámara (' + e.name + ')' }; }
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.srcObject = stream;
    await video.play().catch(() => {});
    const inicio = Date.now();
    let fotos = 0;
    try {
      for (let i = 0; i < FOTOS_EN.length; i++) {
        const falta = FOTOS_EN[i] - (Date.now() - inicio);
        if (falta > 0) await new Promise((r) => setTimeout(r, falta));
        const w = video.videoWidth || 640, h = video.videoHeight || 480;
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(video, 0, 0, w, h);
        const imagen = cv.toDataURL('image/jpeg', 0.8);
        enviar('/api/panico/foto', { imagen, numero: `${i + 1}/${FOTOS_EN.length}`, prueba }).catch(() => {});
        fotos++;
      }
    } finally { stream.getTracks().forEach((t) => t.stop()); }
    return { fotos };
  }

  function marcarEnviado() {
    const r = document.getElementById('reloj');
    if (!r) return;
    r.classList.add('panico-ok');
    setTimeout(() => r.classList.remove('panico-ok'), 120000);
  }

  // prueba=true se usa desde Respaldos para revisar que todo funcione
  async function activar(prueba = false) {
    if (activo) return null;
    activo = true;
    try {
      const aviso = enviar('/api/panico', { prueba });
      const fotos = tomarFotos(prueba);
      const r = await aviso;
      if (!prueba) marcarEnviado();
      const f = await fotos;
      return { ...r, ...f };
    } finally { setTimeout(() => { activo = false; }, 3000); }
  }
  window.panicoActivar = activar;

  // Se escucha en "captura" para que funcione aunque estén escribiendo en un campo
  window.addEventListener('keydown', (e) => {
    if (e.key !== TECLA) return;
    e.preventDefault();
    const ahora = Date.now();
    pulsos = pulsos.filter((t) => ahora - t < VENTANA_MS);
    pulsos.push(ahora);
    if (pulsos.length >= VECES) {
      pulsos = [];
      // Si al abrir no estaba configurado, se vuelve a revisar por si lo configuraron después
      if (configurado === false) { revisar().then(() => { if (configurado) activar(false).catch(() => {}); }); return; }
      activar(false).catch(() => {});
    }
  }, true);
})();
