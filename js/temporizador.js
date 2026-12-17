// Temporizador circular a pantalla completa: descansos, ejercicios por tiempo, intervalos 40/20 y AMRAP.

const caja = () => document.getElementById('temporizador');
const R = 140, CIRC = 2 * Math.PI * R;

/* ---------- Sonido (Safari en iPhone no permite vibrar desde una web) ---------- */
let audio = null;
export function desbloquearAudio() {
  if (!audio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audio = new AC();
  }
  if (audio && audio.state === 'suspended') audio.resume();
}
function pitido(frec = 880, dur = 0.12, vol = 0.25) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = frec; o.type = 'sine';
  g.gain.setValueAtTime(vol, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + dur);
}
const avisoFinal = () => { pitido(1046, 0.18); setTimeout(() => pitido(1318, 0.3), 200); };

/* ---------- Pantalla encendida ---------- */
let bloqueo = null;
export async function mantenerPantalla(si) {
  try {
    if (si && 'wakeLock' in navigator && !bloqueo) {
      bloqueo = await navigator.wakeLock.request('screen');
      bloqueo.addEventListener('release', () => { bloqueo = null; });
    } else if (!si && bloqueo) { await bloqueo.release(); bloqueo = null; }
  } catch { /* no disponible */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.body.classList.contains('entrenando')) mantenerPantalla(true);
});

/* ---------- Motor ---------- */
function fmt(s) {
  s = Math.max(0, Math.ceil(s));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s);
}

function pintar({ titulo, nombre, restante, total, unidad, siguiente, modo, controles, extra }) {
  const c = caja();
  const off = CIRC * (1 - Math.max(0, restante) / total);
  const firma = JSON.stringify([titulo, nombre, siguiente, modo, extra, controles.map(b => b.texto)]);
  if (c.dataset.firma === firma && !c.hidden) {
    c.querySelector('.num').textContent = fmt(restante);
    c.querySelector('.unidad').textContent = unidad || (restante >= 60 ? 'minutos' : 'segundos');
    c.querySelector('.avance').setAttribute('stroke-dashoffset', off);
    return;
  }
  c.dataset.firma = firma;
  c.className = 'temporizador ' + (modo || '');
  c.innerHTML = `
    <div class="titulo">${titulo || ''}</div>
    <div class="ejercicio-actual">${nombre || ''}</div>
    <div class="anillo">
      <svg viewBox="0 0 300 300"><circle class="pista" cx="150" cy="150" r="${R}"/>
        <circle class="avance" cx="150" cy="150" r="${R}" stroke-dasharray="${CIRC}" stroke-dashoffset="${off}"/></svg>
      <div class="centro"><div class="num">${fmt(restante)}</div><div class="unidad">${unidad || (restante >= 60 ? 'minutos' : 'segundos')}</div></div>
    </div>
    ${extra || ''}
    <div class="siguiente">${siguiente || ''}</div>
    <div class="controles">${controles.map((b, i) => `<button class="boton ${b.clase || ''}" data-i="${i}">${b.texto}</button>`).join('')}</div>`;
  c.querySelectorAll('[data-i]').forEach(b => b.onclick = () => controles[+b.dataset.i].accion());
  c.hidden = false;
}

// Corre una cuenta regresiva basada en la hora real (sigue bien aunque el iPhone bloquee la pantalla un momento).
function correr({ segundos, vista, alTerminar, pitar = true }) {
  let fin = Date.now() + segundos * 1000, ultimoSeg = null, parado = false;
  const ctl = {
    sumar(s) { fin += s * 1000; },
    parar() { parado = true; clearInterval(t); },
    restante: () => (fin - Date.now()) / 1000,
  };
  const tick = () => {
    if (parado) return;
    const r = ctl.restante();
    const seg = Math.ceil(r);
    if (pitar && seg !== ultimoSeg && seg <= 3 && seg > 0) pitido(660, 0.08);
    ultimoSeg = seg;
    vista(r);
    if (r <= 0) { ctl.parar(); if (pitar) avisoFinal(); alTerminar(); }
  };
  const t = setInterval(tick, 200);
  tick();
  return ctl;
}

const cerrar = () => { const c = caja(); c.hidden = true; c.innerHTML = ''; c.dataset.firma = ''; };

/** Descanso entre series. Resuelve cuando termina o se salta. */
export function descanso(segundos, siguiente = '') {
  return new Promise(res => {
    let total = segundos;
    const ctl = correr({
      segundos,
      vista: r => pintar({
        titulo: 'Descanso', restante: r, total, siguiente: siguiente ? 'Sigue: ' + siguiente : '', modo: 'descanso',
        controles: [
          { texto: '+15 s', accion: () => { ctl.sumar(15); total += 15; } },
          { texto: 'Saltar', clase: 'primario', accion: () => { ctl.parar(); cerrar(); res(); } },
        ],
      }),
      alTerminar: () => { cerrar(); res(); },
    });
  });
}

/** Ejercicio por tiempo (plancha, hollow). Resuelve con los segundos hechos. */
export function porTiempo(segundos, nombre) {
  return new Promise(res => {
    // 3 s de preparación
    const prep = correr({
      segundos: 3, pitar: true,
      vista: r => pintar({ titulo: 'Prepárate', nombre, restante: r, total: 3, unidad: 'segundos', modo: 'descanso',
        controles: [{ texto: 'Cancelar', accion: () => { prep.parar(); cerrar(); res(null); } }] }),
      alTerminar: () => {
        const ctl = correr({
          segundos,
          vista: r => pintar({ titulo: 'Aguanta', nombre, restante: r, total: segundos, modo: 'trabajo',
            controles: [
              { texto: 'Cancelar', accion: () => { ctl.parar(); cerrar(); res(null); } },
              { texto: 'Terminé', clase: 'primario', accion: () => { ctl.parar(); cerrar(); res(Math.round(segundos - Math.max(0, ctl.restante()))); } },
            ] }),
          alTerminar: () => { cerrar(); res(segundos); },
        });
      },
    });
  });
}

/** Intervalos de trabajo/descanso (finisher 40/20). Resuelve con los intervalos completados. */
export function intervalos({ trabajo, pausa, n, ejercicios }) {
  return new Promise(res => {
    let i = 0, ctl = null, hechos = 0;
    const nombreDe = k => ejercicios.length ? ejercicios[k % ejercicios.length] : 'Trabajo';
    const salir = () => { if (ctl) ctl.parar(); cerrar(); res(hechos); };
    const fase = (esTrabajo) => {
      const seg = esTrabajo ? trabajo : pausa;
      ctl = correr({
        segundos: seg,
        vista: r => pintar({
          titulo: `${esTrabajo ? 'Trabajo' : 'Descanso'} · ${i + 1} de ${n}`,
          nombre: esTrabajo ? nombreDe(i) : 'Respira',
          restante: r, total: seg, modo: esTrabajo ? 'trabajo' : 'descanso',
          siguiente: esTrabajo ? '' : 'Sigue: ' + nombreDe(i + 1),
          controles: [{ texto: 'Terminar', accion: salir }],
        }),
        alTerminar: () => {
          if (esTrabajo) { hechos = i + 1; if (i + 1 >= n) { cerrar(); res(hechos); } else fase(false); }
          else { i++; fase(true); }
        },
      });
    };
    fase(true);
  });
}

/** AMRAP: cuenta regresiva con contador de rondas. Resuelve con las rondas. */
export function amrap(minutos, ejercicios) {
  return new Promise(res => {
    let rondas = 0;
    const total = minutos * 60;
    const lista = ejercicios.join(' · ');
    const ctl = correr({
      segundos: total,
      vista: r => pintar({
        titulo: 'Tantas rondas como puedas', nombre: lista, restante: r, total, unidad: r >= 60 ? 'minutos' : 'segundos', modo: 'trabajo',
        extra: `<div class="contador-rondas">Rondas: <b>${rondas}</b></div>`,
        controles: [
          { texto: 'Terminar', accion: () => { ctl.parar(); cerrar(); res(rondas); } },
          { texto: '+1 ronda', clase: 'lima', accion: () => { rondas++; pitido(990, 0.06); } },
        ],
      }),
      alTerminar: () => { cerrar(); res(rondas); },
    });
  });
}
