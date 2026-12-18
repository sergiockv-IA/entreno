import { leerRutina, esSesionRegistrable, _interno } from './parser.js';
import * as D from './datos.js';
import * as T from './temporizador.js';
import { vistaComida } from './comida.js';

const VERSION = '1.2.4';
const $vista = document.getElementById('vista');
const claveEj = _interno.claveEjercicio;

/* ================= Utilidades ================= */

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoyISO = () => iso(D.ahora());
const aFecha = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fmtFecha = s => { const d = aFecha(s); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };
const lunes = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

// Datos con valores por defecto: filas de sesión sin fecha válida (separadores, filas a medio escribir) se ignoran
// y las listas que falten quedan vacías, para que ninguna vista falle por un Sheet incompleto.
const FECHA_OK = /^\d{4}-\d{2}-\d{2}$/;
function datos() {
  const d = D.datos();
  if (!d) return d;
  d.sesiones = (Array.isArray(d.sesiones) ? d.sesiones : []).filter(s => s && FECHA_OK.test(String(s.Fecha || '')));
  if (!Array.isArray(d.registro)) d.registro = [];
  if (!Array.isArray(d.evaluacion)) d.evaluacion = [];
  if (!Array.isArray(d.reglas)) d.reglas = [];
  return d;
}

const tipo = s => s['Tipo de sesión'] || '';
const estadoDe = s => (s.Estado || 'Pendiente').trim() || 'Pendiente';
const claseEstado = e => ({ hecho: 'hecho', parcial: 'parcial', saltado: 'saltado' }[e.toLowerCase()] || 'pendiente');
const dolorDe = s => { const k = Object.keys(s).find(k => k.startsWith('Dolor')); return k ? s[k] : ''; };
const idSesion = s => encodeURIComponent(s.Fecha + '~' + tipo(s));
const buscarSesion = id => { const [f, t] = decodeURIComponent(id).split('~'); return (datos()?.sesiones || []).find(s => s.Fecha === f && tipo(s) === t); };
const minutosDe = txt => {
  const t = String(txt || '').toLowerCase();
  let m = t.match(/(\d+(?:[.,]\d+)?)\s*h/); if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 60);
  m = t.match(/(\d+)(?:\s*[–-]\s*(\d+))?\s*min/); if (m) return +(m[2] || m[1]);
  return 0;
};
const icono = {
  atras: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

function aviso(txt, ms = 2600) {
  const a = document.getElementById('aviso');
  a.textContent = txt; a.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => { a.hidden = true; }, ms);
}

function cabecera(titulo, sub = '', atras = '') {
  return `<div class="cabecera">
    ${atras ? `<a class="volver" href="${atras}" aria-label="Volver">${icono.atras}</a>` : ''}
    <div style="flex:1"><h1>${esc(titulo)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>
  </div>`;
}

function inicialesEj(nombre) {
  return nombre.split(/\s+/).filter(w => w.length > 2).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '•';
}

/* ================= Historial ================= */

function historialDe(clave) {
  return (datos()?.registro || []).filter(r => claveEj(r.ejercicio) === clave);
}
// Último valor registrado para la misma serie y lado
function ultimoValor(clave, serie, lado, antesDe) {
  const h = historialDe(clave).filter(r => r.fecha < antesDe);
  if (!h.length) return null;
  const f = h.reduce((m, r) => (r.fecha > m ? r.fecha : m), '');
  const mismas = h.filter(r => r.fecha === f);
  return mismas.find(r => +r.serie === serie && (r.lado || '') === (lado || '')) || mismas[mismas.length - 1];
}

const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? null : n; };
const kg = n => String(Math.round(n * 10) / 10);
const BLOQUE_SIN_PROGRESION = /cadera|core|calentamiento|evaluaci|pruebas/i;

/* ---------- Equipo (idea 2) ---------- */
const EQUIPO_INICIAL = [{ nombre: 'Mochila', kg: 8 }, { nombre: 'Chaleco', kg: 7.2 }];
const equipo = () => D.leer('entreno.equipo', EQUIPO_INICIAL);

/* ---------- Sugerencia de progresión (idea 3) ---------- */
// Doble progresión: si la última vez llegaste al tope del rango en todas las series, sube; si quedaste bajo el mínimo, repite.
function sugerencia(e, bloque, fecha) {
  if (BLOQUE_SIN_PROGRESION.test(bloque.nombre) || e.max == null) return null;
  const h = historialDe(e.clave).filter(r => r.fecha < fecha);
  if (!h.length) return null;
  const f = h.reduce((m, r) => (r.fecha > m ? r.fecha : m), '');
  const filas = h.filter(r => r.fecha === f);
  const reps = filas.map(r => num(r.reps)).filter(n => n !== null);
  if (!reps.length) return null;
  const peso = Math.max(0, ...filas.map(r => num(r.peso) || 0));
  const enTope = reps.every(n => n >= e.max);
  const bajo = reps.some(n => e.min != null && n < e.min);
  const cuando = fmtFecha(f);
  if (enTope) {
    if (e.porTiempo) return { tipo: 'subir', texto: `El ${cuando} aguantaste ${e.max} s en todas: hoy prueba ${e.max + 5} s.`, reps: e.max + 5 };
    if (e.conPeso || peso > 0) return { tipo: 'subir', texto: `El ${cuando} llegaste a ${e.max} en todas las series: sube a ${kg(peso + 1)} kg.`, peso: peso + 1 };
    return { tipo: 'subir', texto: `El ${cuando} llegaste a ${e.max} en todas: busca ${e.max + 1} (o pídele a Claude la siguiente variante).`, reps: e.max + 1 };
  }
  if (bajo) return { tipo: 'repetir', texto: `El ${cuando} quedaste bajo ${e.min} en alguna serie: repite ${peso ? kg(peso) + ' kg' : 'lo mismo'} hasta completarlas.` };
  return { tipo: 'mantener', texto: `Mantén ${peso ? kg(peso) + ' kg' : 'la carga'} y busca ${e.max} en todas las series.` };
}

/* ---------- Récords (idea 4) ---------- */
const cuentaParaRecord = r => !BLOQUE_SIN_PROGRESION.test(r.bloque || '') && !/^(AMRAP|Intervalos)/.test(r.ejercicio) && num(r.reps) !== null;

// Compara las filas de una sesión con todo lo anterior. Devuelve un récord por ejercicio (el más importante).
function recordsDe(filas, previas) {
  const out = {};
  for (const r of filas.filter(cuentaParaRecord)) {
    const k = claveEj(r.ejercicio);
    const ant = previas.filter(p => cuentaParaRecord(p) && claveEj(p.ejercicio) === k);
    if (!ant.length) continue; // la primera vez no cuenta como récord
    const p = num(r.peso) || 0, n = num(r.reps);
    const maxPeso = Math.max(0, ...ant.map(a => num(a.peso) || 0));
    const maxRepsConPeso = Math.max(0, ...ant.filter(a => (num(a.peso) || 0) >= p).map(a => num(a.reps)));
    let rec = null;
    if (p > maxPeso) rec = { tipo: 'peso', valor: p, antes: maxPeso, texto: `${kg(p)} kg (antes ${kg(maxPeso)})` };
    else if (n > maxRepsConPeso) rec = { tipo: 'reps', valor: n, antes: maxRepsConPeso, texto: `${n} ${/\bs\b|hold|plancha/i.test(r.ejercicio) ? 's' : 'reps'}${p ? ' con ' + kg(p) + ' kg' : ''} (antes ${maxRepsConPeso})` };
    if (rec && (!out[k] || (rec.tipo === 'peso' && (out[k].tipo !== 'peso' || rec.valor > out[k].valor)) || (rec.tipo === out[k].tipo && rec.valor > out[k].valor))) {
      out[k] = { ...rec, ejercicio: r.ejercicio };
    }
  }
  return Object.values(out);
}

// Mejores marcas históricas por ejercicio
function mejoresMarcas() {
  const reg = (datos()?.registro || []).filter(cuentaParaRecord);
  const por = {};
  for (const r of reg) {
    const k = claveEj(r.ejercicio);
    const x = (por[k] = por[k] || { nombre: r.ejercicio, peso: 0, fPeso: '', reps: 0, fReps: '', ultima: '', primera: r.fecha });
    if (r.fecha < x.primera) x.primera = r.fecha;
    const p = num(r.peso) || 0, n = num(r.reps) || 0;
    if (p > x.peso || (p === x.peso && p > 0 && r.fecha < x.fPeso)) { x.peso = p; x.fPeso = r.fecha; }
    if (n > x.reps) { x.reps = n; x.fReps = r.fecha; }
    if (r.fecha >= x.ultima) { x.ultima = r.fecha; x.nombre = r.ejercicio; }
  }
  return Object.values(por).sort((a, b) => b.ultima.localeCompare(a.ultima));
}

/* ---------- Racha semanal (idea 7) ---------- */
const cuentaComoHecha = s => ['hecho', 'parcial'].includes(claseEstado(estadoDe(s)));
const esOpcional = s => /opcional/i.test(tipo(s));
function semana(ses, ini) {
  const fin = new Date(ini); fin.setDate(ini.getDate() + 6);
  const de = ses.filter(s => s.Fecha >= iso(ini) && s.Fecha <= iso(fin));
  const hechas = de.filter(cuentaComoHecha).length;
  const programadas = de.filter(s => !esOpcional(s) || cuentaComoHecha(s)).length;
  return { de, hechas, programadas, cumple: programadas > 0 && hechas / programadas >= 0.75 };
}
function racha(ses) {
  if (!ses.length) return { semanas: 0 };
  const primera = aFecha([...ses].sort((a, b) => a.Fecha.localeCompare(b.Fecha))[0].Fecha);
  let ini = lunes(D.ahora()); ini.setDate(ini.getDate() - 7);
  let n = 0;
  while (ini >= lunes(primera)) {
    const w = semana(ses, ini);
    if (w.programadas) { if (w.cumple) n++; else break; }
    ini.setDate(ini.getDate() - 7);
  }
  return { semanas: n };
}

/* ================= Vistas ================= */

const rutas = {
  hoy: vistaHoy,
  comida: (...a) => vistaComida($vista, a, { cabecera, aviso, piePagina }),
  calendario: vistaCalendario,
  sesion: vistaSesion,
  entrenar: vistaEntrenar,
  cerrar: vistaCerrar,
  progreso: vistaProgreso,
  mas: vistaMas,
  evaluacion: vistaEvaluacion,
  ajustes: vistaAjustes,
};

function render() {
  if (D.configDesdeEnlace()) { cargarDatos(); }
  const [ruta, ...args] = (location.hash.replace(/^#\/?/, '') || 'hoy').split('/');
  const fn = rutas[ruta] || vistaHoy;
  if (!D.configurada() && ruta !== 'ajustes') { location.hash = '#/ajustes'; return; }
  document.body.classList.toggle('entrenando', ruta === 'entrenar' || ruta === 'cerrar');
  if (ruta !== 'entrenar') T.mantenerPantalla(false);
  const tab = { sesion: 'hoy', entrenar: 'hoy', cerrar: 'hoy', evaluacion: 'mas', ajustes: 'mas' }[ruta] || ruta;
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('activa', a.dataset.tab === tab));
  $vista.classList.remove('con-barra');
  fn(...args);
  marcarSync();
  if (!render.mismaRuta) window.scrollTo(0, 0);
}

// Indicador en la pestaña «Más»: ámbar con registros por enviar, rojo si el Sheet rechazó alguno.
function marcarSync() {
  const mas = document.querySelector('.tabs a[data-tab="mas"]');
  if (!mas) return;
  const n = D.pendientes(), r = D.rechazados().length;
  mas.classList.toggle('con-cola', !!n && !r);
  mas.classList.toggle('con-error', !!r);
  mas.setAttribute('aria-label', 'Más' + (r ? ` · ${r} rechazado(s)` : n ? ` · ${n} por enviar` : ''));
}
window.addEventListener('entreno-cola', marcarSync);
let rutaAnterior = '';
window.addEventListener('hashchange', () => { render.mismaRuta = location.hash === rutaAnterior; rutaAnterior = location.hash; render(); });

/* ---------- Hoy ---------- */
function vistaHoy() {
  const d = datos();
  if (!d) { $vista.innerHTML = cabecera('Hoy') + '<div class="vacio">Cargando tu plan…</div>'; return; }
  const hoy = hoyISO();
  const ses = [...d.sesiones].sort((a, b) => a.Fecha.localeCompare(b.Fecha));
  const activa = D.leer('activa');
  const proxima = ses.find(s => s.Fecha >= hoy && claseEstado(estadoDe(s)) === 'pendiente');
  const ahora = D.ahora();
  const saludo = ahora.getHours() < 12 ? 'Buenos días' : ahora.getHours() < 19 ? 'Buenas tardes' : 'Buenas noches';

  let html = cabecera(saludo, `${DIAS[ahora.getDay()]} ${ahora.getDate()} de ${MESES_L[ahora.getMonth()]}`);

  if (activa) {
    const s = buscarSesion(activa.id);
    if (s) html += `<a class="tarjeta destacada" style="display:block;border-color:#3b4a1a" href="#/entrenar/${activa.id}">
      <div class="meta">Sesión en curso</div><h3>${esc(tipo(s))} · ${fmtFecha(s.Fecha)}</h3>
      <div class="chips"><span class="estado hecho">Continuar</span></div></a>`;
  }

  if (proxima) {
    const r = leerRutina(proxima.Rutina);
    const cuando = proxima.Fecha === hoy ? 'Hoy' : fmtFecha(proxima.Fecha);
    html += `<h2>${proxima.Fecha === hoy ? 'Tu sesión de hoy' : 'Próxima sesión'}</h2>
    <a class="tarjeta destacada" style="display:block" href="#/sesion/${idSesion(proxima)}">
      <div class="meta">${cuando}</div>
      <h3 style="font-size:24px;margin:2px 0 4px">${esc(tipo(proxima))}</h3>
      <div class="chips"><span class="chip">${esc(proxima['Tiempo aprox'] || '')}</span><span class="chip">${esc(proxima.Lugar || '')}</span>
      ${r.bloques.filter(b => b.tipo !== 'texto').length ? `<span class="chip">${r.bloques.filter(b => b.tipo !== 'texto').length} bloques</span>` : ''}</div>
      <div style="margin-top:14px">${r.bloques.slice(0, 5).map(b => `<div class="meta" style="padding:3px 0">${b.numero ? b.numero + '. ' : ''}${esc(b.nombre)}${b.params.series ? ` · ${b.params.series}×` : ''}</div>`).join('')}</div>
    </a>`;
    if (!activa) {
      html += `<div class="barra-accion"><a class="boton primario" href="#/sesion/${idSesion(proxima)}">Ver sesión</a></div>`;
      $vista.classList.add('con-barra');
    }
  } else {
    html += `<div class="tarjeta"><h3>No hay sesiones pendientes</h3><div class="meta">Cuando Claude cargue el plan del próximo mes aparecerá aquí.</div></div>`;
  }

  // Racha y semana actual (idea 7)
  const l = lunes(D.ahora());
  const w = semana(ses, l);
  if (w.de.length) {
    const rc = racha(ses);
    const esperadas = w.de.filter(s => s.Fecha < hoy && !esOpcional(s)).length;
    const hechasHastaHoy = w.de.filter(s => s.Fecha <= hoy && cuentaComoHecha(s)).length;
    const abajo = Math.ceil(esperadas * 0.75) - hechasHastaHoy;
    html += `<h2>Racha</h2><div class="tarjeta"><div class="racha">
      <div class="num">${rc.semanas}</div>
      <div style="flex:1"><b>${rc.semanas === 1 ? 'semana seguida' : 'semanas seguidas'}</b>
        <div class="meta">cumpliendo al menos el 75 % del plan</div></div></div>
      <div class="meta" style="margin-top:14px">Esta semana: ${w.hechas} de ${w.programadas}</div>
      <div class="segmentos">${w.de.filter(s => !esOpcional(s) || cuentaComoHecha(s)).map(s => `<i class="${claseEstado(estadoDe(s)) === 'hecho' ? 'ok' : claseEstado(estadoDe(s)) === 'parcial' ? 'parcial' : ''}"></i>`).join('')}</div>
      ${abajo > 0 ? `<div class="alerta-suave">Vas ${abajo} ${abajo === 1 ? 'sesión' : 'sesiones'} abajo esta semana. ${proxima && proxima.Fecha <= iso(new Date(l.getTime() + 6 * 864e5)) ? `La próxima es ${esc(tipo(proxima))} (${fmtFecha(proxima.Fecha)}).` : ''}</div>` : ''}
    </div>`;
    html += `<h2>Esta semana</h2>` + w.de.map(filaSesion).join('');
  }
  // Atrasadas
  const atrasadas = ses.filter(s => s.Fecha < hoy && s.Fecha >= iso(l) && claseEstado(estadoDe(s)) === 'pendiente');
  if (atrasadas.length) html += `<div class="nota" style="margin:4px 4px 0">Tienes ${atrasadas.length} sesión(es) de esta semana sin registrar.</div>`;

  html += piePagina();
  $vista.innerHTML = html;
}

function filaSesion(s) {
  const e = estadoDe(s);
  return `<a class="tarjeta fila-sesion" href="#/sesion/${idSesion(s)}">
    <div><div class="fecha">${fmtFecha(s.Fecha)}</div><b>${esc(tipo(s))}</b></div>
    <span class="estado ${claseEstado(e)}">${esc(e)}</span></a>`;
}

function piePagina() {
  const d = datos();
  const n = D.pendientes();
  const leido = d?.leido ? new Date(d.leido) : null;
  return `<div class="sync">${D.esDemo() ? 'Modo demostración · ' : ''}${n ? `${n} registro(s) por enviar · ` : ''}${leido ? `Actualizado ${leido.toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</div>`;
}

/* ---------- Detalle de sesión ---------- */
function vistaSesion(id) {
  const s = buscarSesion(id);
  if (!s) { $vista.innerHTML = cabecera('Sesión', '', '#/hoy') + '<div class="vacio">No encontré esta sesión.</div>'; return; }
  const r = leerRutina(s.Rutina);
  const e = estadoDe(s);
  const dolor = dolorDe(s);
  let html = cabecera(tipo(s), `${fmtFecha(s.Fecha)} · ${esc(s['Tiempo aprox'] || '')} · ${esc(s.Lugar || '')}`, history.length > 1 ? 'javascript:history.back()' : '#/hoy');
  html += `<div class="chips" style="margin:-8px 0 16px"><span class="estado ${claseEstado(e)}">${esc(e)}</span>${dolor !== '' ? `<span class="chip">Rodilla ${esc(dolor)}/10</span>` : ''}</div>`;
  if (r.intro.length) html += `<div class="tarjeta nota">${esc(r.intro.join('\n'))}</div>`;
  html += r.bloques.map(bloqueLectura).join('');

  const hechas = (datos().registro || []).filter(x => x.fecha === s.Fecha && x.sesion === tipo(s));
  const recs = recordsDe(hechas, (datos().registro || []).filter(x => x.fecha < s.Fecha));
  if (recs.length) {
    html += `<div class="tarjeta trofeo"><h3>🏆 ${recs.length === 1 ? 'Nuevo récord' : recs.length + ' récords nuevos'}</h3>
      ${recs.map(x => `<div class="record"><span>${esc(x.ejercicio)}</span><b style="color:var(--lima);white-space:nowrap">${esc(x.texto)}</b></div>`).join('')}</div>`;
  }
  if (hechas.length) {
    html += `<h2>Lo que registraste</h2><div class="tarjeta">` + resumenRegistro(hechas) + `</div>`;
  }
  if (s.Notas) html += `<h2>Notas${/garmin/i.test(s.Notas) ? ' y Garmin' : ''}</h2><div class="tarjeta nota">${esc(s.Notas)}</div>`;

  if (claseEstado(e) === 'pendiente') {
    const registrable = esSesionRegistrable(r);
    html += `<div style="margin-top:8px"><a class="boton ancho peligro" href="#/cerrar/${id}?saltada">Marcar como saltada</a></div>`;
    html += `<div class="barra-accion">${registrable
      ? `<a class="boton primario" href="#/entrenar/${id}">Empezar sesión</a>`
      : `<a class="boton primario" href="#/cerrar/${id}">Registrar sesión</a>`}</div>`;
    $vista.classList.add('con-barra');
  }
  $vista.innerHTML = html;
}

function paramsTexto(b) {
  const p = b.params, t = [];
  if (b.tipo === 'intervalos') t.push(`${p.minutos} min · ${p.trabajo}/${p.pausa} s`);
  else if (b.tipo === 'amrap') t.push(`${p.minutos} min · AMRAP`);
  else {
    if (p.series) t.push(`${p.series} ${/circuito|cadera|core/i.test(b.nombre) ? 'rondas' : 'series'}`);
    if (p.descanso) t.push(`${p.descanso} s`);
  }
  return t.join(' · ');
}

function bloqueLectura(b) {
  const cab = `<div class="bloque-cab"><b>${b.numero ? b.numero + '. ' : ''}${esc(b.nombre)}</b><span>${paramsTexto(b)}</span></div>`;
  let cuerpo = '';
  if (b.ejercicios.length && b.tipo !== 'lista') {
    cuerpo = b.ejercicios.map(e => `<div class="ejercicio"><div class="miniatura">${inicialesEj(e.nombre)}</div>
      <div><div class="nombre">${esc(e.nombre)}</div><div class="detalle">${esc([e.objetivo + (e.porLado ? '/lado' : ''), e.conPeso ? 'con peso' : '', e.nota].filter(Boolean).join(' · '))}</div></div></div>`).join('');
  } else if (b.tipo === 'lista') {
    cuerpo = `<div class="tarjeta texto-bloque">${b.ejercicios.map(e => '• ' + esc(e.texto)).join('\n')}</div>`;
  } else {
    cuerpo = `<div class="tarjeta texto-bloque">${esc(b.detalle || b.encabezado)}</div>`;
  }
  const notas = b.notas.length ? `<div class="nota" style="margin:0 4px">${esc(b.notas.join('\n'))}</div>` : '';
  return `<div class="bloque">${cab}${cuerpo}${notas}</div>`;
}

function resumenRegistro(filas) {
  const por = {};
  for (const f of filas) (por[f.ejercicio] = por[f.ejercicio] || []).push(f);
  return Object.entries(por).map(([ej, fs]) => {
    const t = fs.map(f => `${f.lado ? f.lado[0] : ''}${f.reps}${+f.peso ? '×' + f.peso + 'kg' : ''}`).join('  ');
    return `<div style="padding:6px 0;border-bottom:1px solid var(--borde)"><div class="nombre" style="font-weight:600">${esc(ej)}</div><div class="meta">${esc(t)}</div></div>`;
  }).join('');
}

/* ---------- Entrenar (sesión en curso) ---------- */
function activaPara(id, s) {
  let a = D.leer('activa');
  if (!a || a.id !== id) {
    if (a && a.id !== id && !confirm('Tienes otra sesión en curso sin cerrar. ¿Descartarla y empezar esta?')) { location.hash = '#/entrenar/' + a.id; return null; }
    a = { id, fecha: s.Fecha, sesion: tipo(s), inicio: Date.now(), series: {}, bloques: {} };
    D.guardar('activa', a);
  }
  return a;
}

function idSerie(bi, ei, n, lado) { return `${bi}-${ei}-${n}-${lado || ''}`; }

function vistaEntrenar(id) {
  const s = buscarSesion(id);
  if (!s) { location.hash = '#/hoy'; return; }
  const a = activaPara(id, s);
  if (!a) return;
  T.mantenerPantalla(true);
  const r = leerRutina(s.Rutina);

  let html = cabecera(tipo(s), `<span class="cronometro" id="crono">0:00</span> · ${fmtFecha(s.Fecha)}`, `#/sesion/${id}`);
  if (r.intro.length) html += `<div class="tarjeta nota">${esc(r.intro.join('\n'))}</div>`;

  r.bloques.forEach((b, bi) => {
    html += `<div class="bloque"><div class="bloque-cab"><b>${b.numero ? b.numero + '. ' : ''}${esc(b.nombre)}</b><span>${paramsTexto(b)}</span></div>`;
    if (b.tipo === 'series' && b.ejercicios.length) {
      b.ejercicios.forEach((e, ei) => { html += tarjetaEjercicio(a, s, b, bi, e, ei); });
    } else if (b.tipo === 'intervalos' || b.tipo === 'amrap') {
      const hecho = a.bloques[bi];
      html += `<div class="tarjeta">
        ${b.ejercicios.map(e => `<div class="meta" style="padding:2px 0">• ${esc(e.texto)}</div>`).join('')}
        <div style="display:flex;gap:8px;margin-top:12px;align-items:center">
          <button class="boton lima" data-finisher="${bi}" style="flex:1">${hecho !== undefined ? 'Repetir' : 'Iniciar'} ${b.tipo === 'amrap' ? `AMRAP ${b.params.minutos} min` : `${b.params.minutos} min ${b.params.trabajo}/${b.params.pausa}`}</button>
          ${b.tipo === 'amrap' ? `<div class="campo-con-unidad" style="width:96px"><input class="campo" inputmode="numeric" data-rondas="${bi}" value="${hecho ?? ''}" placeholder="0"><small>rond.</small></div>` : ''}
        </div>
        ${hecho !== undefined && b.tipo === 'intervalos' ? `<div class="objetivo" style="margin-top:8px;color:var(--lima)">Hecho: ${hecho} de ${b.params.intervalos} intervalos</div>` : ''}
      </div>`;
    } else {
      const hecho = a.bloques[bi];
      const texto = b.tipo === 'lista' ? b.ejercicios.map(e => '• ' + e.texto).join('\n') : (b.detalle || b.encabezado);
      html += `<div class="tarjeta" style="display:flex;gap:12px;align-items:flex-start">
        <div class="texto-bloque" style="flex:1">${esc(texto)}</div>
        <button class="check ${hecho ? 'hecho' : ''}" data-bloque="${bi}" aria-label="Hecho">${icono.check}</button></div>`;
    }
    if (b.notas.length) html += `<div class="nota" style="margin:0 4px">${esc(b.notas.join('\n'))}</div>`;
    html += `</div>`;
  });

  html += `<div class="barra-accion"><a class="boton primario" href="#/cerrar/${id}">Terminar sesión</a></div>`;
  $vista.classList.add('con-barra');
  $vista.innerHTML = html;
  conectarEntrenar(id, s, r);
}

function tarjetaEjercicio(a, s, b, bi, e, ei) {
  const n = b.params.series || 1;
  const lados = e.porLado ? ['Izq', 'Der'] : [''];
  const sug = sugerencia(e, b, s.Fecha);
  let filas = '';
  for (let k = 1; k <= n; k++) {
    for (const lado of lados) {
      const sid = idSerie(bi, ei, k, lado);
      const v = a.series[sid] || {};
      const prev = ultimoValor(e.clave, k, lado, s.Fecha);
      const phReps = sug?.reps ?? (prev?.reps || (e.max ?? ''));
      const phPeso = sug?.peso != null ? kg(sug.peso) : (prev && +prev.peso ? prev.peso : '');
      const etq = `S${k}${lado ? ' ' + lado : ''}`;
      const reps = `<div class="campo-con-unidad"><input class="campo" inputmode="decimal" data-reps="${sid}" value="${v.reps ?? ''}" placeholder="${esc(phReps)}"><small>${e.porTiempo ? 's' : 'reps'}</small></div>`;
      const peso = e.conPeso ? `<div class="campo-con-unidad"><input class="campo" inputmode="decimal" data-peso="${sid}" value="${v.peso ?? ''}" placeholder="${esc(phPeso)}"><small>kg</small></div>` : '';
      const tiempo = e.porTiempo && !e.conPeso ? `<button class="btn-tiempo" data-tiempo="${sid}">▶ ${e.max || 30} s</button>` : '';
      const sinPeso = !e.conPeso && !tiempo;
      filas += `<div class="serie ${sinPeso ? 'sin-peso' : ''} ${v.hecho ? 'hecha' : ''}" data-fila="${sid}">
        <span class="etq">${etq}</span>${tiempo}${reps}${peso}
        <button class="check ${v.hecho ? 'hecho' : ''}" data-check="${sid}" data-bi="${bi}" data-ei="${ei}" data-k="${k}" data-lado="${lado}" aria-label="Serie hecha">${icono.check}</button></div>`;
    }
  }
  const prev = ultimoValor(e.clave, 1, e.porLado ? 'Izq' : '', s.Fecha);
  return `<div class="tarjeta">
    <div style="display:flex;gap:12px;align-items:center">
      <div class="miniatura">${inicialesEj(e.nombre)}</div>
      <div style="flex:1"><div class="nombre" style="font-weight:600">${esc(e.nombre)}</div>
      <div class="objetivo">Meta: ${esc(e.objetivo || '—')}${e.porLado ? '/lado' : ''}${e.nota ? ' · ' + esc(e.nota) : ''}</div>
      ${prev ? `<div class="ultima">Última vez (${fmtFecha(prev.fecha)}): ${esc(prev.reps)}${+prev.peso ? ' × ' + esc(prev.peso) + ' kg' : ''}</div>` : ''}</div>
    </div>
    ${sug ? `<div class="sugerencia ${sug.tipo}">${sug.tipo === 'subir' ? '↑ ' : sug.tipo === 'repetir' ? '↻ ' : '→ '}${esc(sug.texto)}</div>` : ''}
    ${e.conPeso ? `<div class="equipo" data-equipo="${bi}-${ei}">${equipo().map(q => `<button data-kg="${q.kg}">${esc(q.nombre)} ${kg(q.kg)} kg</button>`).join('')}${equipo().length > 1 ? `<button data-kg="${equipo().reduce((t, q) => t + q.kg, 0)}">Todo ${kg(equipo().reduce((t, q) => t + q.kg, 0))} kg</button>` : ''}</div>` : ''}
    ${filas}</div>`;
}

function conectarEntrenar(id, s, r) {
  const a = () => D.leer('activa');
  const guardarSerie = (sid, cambios) => { const x = a(); x.series[sid] = { ...(x.series[sid] || {}), ...cambios }; D.guardar('activa', x); };

  // Cronómetro de la sesión
  const crono = document.getElementById('crono');
  clearInterval(vistaEntrenar.t);
  vistaEntrenar.t = setInterval(() => {
    if (!document.body.contains(crono)) return clearInterval(vistaEntrenar.t);
    const seg = Math.floor((Date.now() - a().inicio) / 1000);
    crono.textContent = seg >= 3600 ? `${Math.floor(seg / 3600)}:${pad(Math.floor(seg / 60) % 60)}:${pad(seg % 60)}` : `${Math.floor(seg / 60)}:${pad(seg % 60)}`;
  }, 1000);

  $vista.querySelectorAll('[data-reps],[data-peso]').forEach(inp => {
    inp.addEventListener('change', () => {
      const sid = inp.dataset.reps || inp.dataset.peso;
      guardarSerie(sid, { [inp.dataset.reps ? 'reps' : 'peso']: inp.value.replace(',', '.') });
    });
  });

  const marcar = async (btn, conDescanso = true) => {
    T.desbloquearAudio();
    const sid = btn.dataset.check;
    const fila = btn.closest('.serie');
    const ya = a().series[sid]?.hecho;
    if (ya) { guardarSerie(sid, { hecho: false }); btn.classList.remove('hecho'); fila.classList.remove('hecha'); return; }
    const iR = fila.querySelector('[data-reps]'), iP = fila.querySelector('[data-peso]');
    if (!iR.value && iR.placeholder) iR.value = iR.placeholder;
    if (iP && !iP.value && iP.placeholder) iP.value = iP.placeholder;
    guardarSerie(sid, { hecho: true, reps: iR.value.replace(',', '.'), peso: iP ? iP.value.replace(',', '.') : '' });
    btn.classList.add('hecho'); fila.classList.add('hecha');

    const bi = +btn.dataset.bi, ei = +btn.dataset.ei, k = +btn.dataset.k, lado = btn.dataset.lado;
    const b = r.bloques[bi];
    if (!conDescanso || lado === 'Izq') return; // de izquierda a derecha sin descanso
    // Siguiente: en parejas se alterna entre ejercicios
    const nEj = b.ejercicios.length;
    let sig = '';
    if (ei + 1 < nEj) sig = b.ejercicios[ei + 1].nombre;
    else if (k < (b.params.series || 1)) sig = b.ejercicios[0].nombre + ` (serie ${k + 1})`;
    else { const nb = r.bloques[bi + 1]; sig = nb ? nb.nombre : ''; }
    const ultimaDelBloque = ei + 1 >= nEj && k >= (b.params.series || 1);
    const seg = b.params.descanso || 60;
    if (!ultimaDelBloque) await T.descanso(seg, sig);
    else await T.descanso(Math.max(seg, 60), sig);
  };

  $vista.querySelectorAll('[data-check]').forEach(btn => btn.addEventListener('click', () => marcar(btn)));

  // Botones de equipo: llenan los kg de las series aún no hechas de ese ejercicio
  $vista.querySelectorAll('[data-equipo]').forEach(caja => caja.querySelectorAll('[data-kg]').forEach(btn => btn.addEventListener('click', () => {
    const [bi, ei] = caja.dataset.equipo.split('-');
    const valor = kg(+btn.dataset.kg);
    caja.querySelectorAll('button').forEach(x => x.classList.toggle('activo', x === btn));
    $vista.querySelectorAll(`[data-peso^="${bi}-${ei}-"]`).forEach(inp => {
      const sid = inp.dataset.peso;
      if (a().series[sid]?.hecho) return;
      inp.value = valor;
      guardarSerie(sid, { peso: valor });
    });
  })));

  $vista.querySelectorAll('[data-tiempo]').forEach(btn => btn.addEventListener('click', async () => {
    T.desbloquearAudio();
    const fila = btn.closest('.serie');
    const ck = fila.querySelector('[data-check]');
    const b = r.bloques[+ck.dataset.bi], e = b.ejercicios[+ck.dataset.ei];
    const seg = await T.porTiempo(e.max || 30, `${e.nombre}${ck.dataset.lado ? ' · ' + ck.dataset.lado : ''}`);
    if (seg === null) return;
    fila.querySelector('[data-reps]').value = seg;
    if (!a().series[ck.dataset.check]?.hecho) await marcar(ck);
  }));

  $vista.querySelectorAll('[data-bloque]').forEach(btn => btn.addEventListener('click', () => {
    const x = a(); const bi = btn.dataset.bloque;
    x.bloques[bi] = !x.bloques[bi]; D.guardar('activa', x);
    btn.classList.toggle('hecho', !!x.bloques[bi]);
  }));

  $vista.querySelectorAll('[data-finisher]').forEach(btn => btn.addEventListener('click', async () => {
    T.desbloquearAudio();
    const bi = +btn.dataset.finisher, b = r.bloques[bi];
    const nombres = b.ejercicios.map(e => e.texto);
    const res = b.tipo === 'amrap'
      ? await T.amrap(b.params.minutos || 10, nombres)
      : await T.intervalos({ trabajo: b.params.trabajo, pausa: b.params.pausa, n: b.params.intervalos || 8, ejercicios: b.ejercicios.map(e => e.nombre) });
    const x = a(); x.bloques[bi] = res; D.guardar('activa', x);
    render.mismaRuta = true; render();
  }));

  $vista.querySelectorAll('[data-rondas]').forEach(inp => inp.addEventListener('change', () => {
    const x = a(); x.bloques[inp.dataset.rondas] = inp.value === '' ? undefined : +inp.value; D.guardar('activa', x);
  }));
}

/* ---------- Cerrar sesión ---------- */
function vistaCerrar(idConQuery) {
  const [id, q] = idConQuery.split('?');
  const s = buscarSesion(id);
  if (!s) { location.hash = '#/hoy'; return; }
  const r = leerRutina(s.Rutina);
  const a = D.leer('activa');
  const propia = a && a.id === id ? a : null;
  const saltada = q === 'saltada';

  // Conteo de series
  let total = 0, hechas = 0;
  r.bloques.forEach((b, bi) => {
    if (b.tipo === 'series') b.ejercicios.forEach((e, ei) => {
      for (let k = 1; k <= (b.params.series || 1); k++) for (const l of (e.porLado ? ['Izq', 'Der'] : [''])) {
        total++; if (propia?.series[idSerie(bi, ei, k, l)]?.hecho) hechas++;
      }
    });
  });
  const sugerido = saltada ? 'Saltado' : (!total || hechas >= total ? 'Hecho' : hechas ? 'Parcial' : 'Hecho');
  const min = propia ? Math.round((Date.now() - propia.inicio) / 60000) : null;

  let html = cabecera(saltada ? 'Sesión saltada' : 'Cerrar sesión', `${esc(tipo(s))} · ${fmtFecha(s.Fecha)}`, saltada ? `#/sesion/${id}` : (propia ? `#/entrenar/${id}` : `#/sesion/${id}`));
  if (propia && total) {
    html += `<div class="grid2" style="margin-bottom:12px">
      <div class="tarjeta kpi"><div class="etq">Series</div><div class="valor">${hechas}<small>/${total}</small></div></div>
      <div class="tarjeta kpi"><div class="etq">Tiempo</div><div class="valor">${min}<small> min</small></div></div></div>`;
  }
  html += `<div class="tarjeta"><label class="campo-et" style="margin-top:0">Estado</label>
    <div class="opciones" id="estado">${['Hecho', 'Parcial', 'Saltado'].map(e => `<button class="opcion ${e === sugerido ? 'activa' : ''}" data-v="${e}">${e}</button>`).join('')}</div>
    <div id="caja-dolor" ${saltada ? 'hidden' : ''}>
    <label class="campo-et">Dolor de rodilla (0–10)</label>
    <div class="opciones dolor" id="dolor">${['0', '0.5', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].map(v => `<button class="opcion" data-v="${v}">${v}</button>`).join('')}</div>
    <div class="nota" id="alerta-dolor" style="margin-top:8px" hidden>Pasaste el máximo de 3/10: la próxima vez camina y repite esta sesión.</div></div>
  </div>
  <div class="barra-accion"><button class="boton primario" id="guardar">Guardar en el Sheet</button></div>`;
  if (propia) html += `<button class="boton ancho peligro" id="descartar" style="margin-top:4px">Descartar lo registrado</button>`;
  $vista.classList.add('con-barra');
  $vista.innerHTML = html;

  let estado = sugerido, dolor = '';
  const grupo = (cont, al) => cont.querySelectorAll('.opcion').forEach(b => b.onclick = () => {
    cont.querySelectorAll('.opcion').forEach(x => x.classList.remove('activa', 'alto'));
    b.classList.add('activa'); al(b.dataset.v, b);
  });
  grupo(document.getElementById('estado'), v => { estado = v; document.getElementById('caja-dolor').hidden = v === 'Saltado'; });
  grupo(document.getElementById('dolor'), (v, b) => { dolor = v; const alto = +v > 3; b.classList.toggle('alto', alto); document.getElementById('alerta-dolor').hidden = !alto; });

  const desc = document.getElementById('descartar');
  if (desc) desc.onclick = () => { if (confirm('¿Borrar las series de esta sesión sin guardarlas?')) { D.guardar('activa', null); location.hash = '#/hoy'; } };

  document.getElementById('guardar').onclick = async (ev) => {
    if (estado !== 'Saltado' && dolor === '') { aviso('Marca el dolor de rodilla (0 si no hubo).'); return; }
    ev.target.disabled = true; ev.target.textContent = 'Guardando…';
    const series = [];
    if (propia && estado !== 'Saltado') {
      r.bloques.forEach((b, bi) => {
        const nb = (b.numero ? b.numero + '. ' : '') + b.nombre;
        if (b.tipo === 'series') b.ejercicios.forEach((e, ei) => {
          for (let k = 1; k <= (b.params.series || 1); k++) for (const l of (e.porLado ? ['Izq', 'Der'] : [''])) {
            const v = propia.series[idSerie(bi, ei, k, l)];
            if (v?.hecho) series.push({ bloque: nb, ejercicio: e.nombre, serie: k, lado: l, reps: v.reps, peso: v.peso || '' });
          }
        });
        const fb = propia.bloques[bi];
        if ((b.tipo === 'amrap' || b.tipo === 'intervalos') && fb !== undefined && fb !== null) {
          series.push({ bloque: nb, ejercicio: b.tipo === 'amrap' ? `AMRAP ${b.params.minutos} min (rondas)` : `Intervalos ${b.params.trabajo}/${b.params.pausa} (completados)`, serie: 1, lado: '', reps: fb, peso: '' });
        }
      });
    }
    const previas = (datos()?.registro || []).filter(x => x.fecha < s.Fecha);
    const recs = recordsDe(series.map(x => ({ ...x, fecha: s.Fecha })), previas);
    // enviar() deja el registro en la cola antes de esperar a la red: se puede borrar la sesión
    // en curso y salir de inmediato, así no queda a medias si iOS suspende la app.
    const envio = D.enviar({ tipo: 'sesion', fecha: s.Fecha, sesion: tipo(s), estado, dolor: estado === 'Saltado' ? '' : dolor, series });
    if (propia) D.guardar('activa', null);
    const trofeo = recs.length ? `🏆 ${recs.length === 1 ? 'Nuevo récord' : recs.length + ' récords nuevos'} · ` : '';
    aviso(trofeo + 'Guardado ✓', recs.length ? 4000 : 2600);
    location.hash = '#/sesion/' + id;
    const ruta = '#/sesion/' + id;
    envio.then(res => {
      if (res.enviado) return;
      aviso(trofeo + D.avisoNoEnviado(res), res.error ? 6000 : 4000);
      if (res.rechazado && location.hash === ruta) render();
    });
  };
}

/* ---------- Calendario ---------- */
function vistaCalendario(mesTxt) {
  const d = datos();
  if (!d) { $vista.innerHTML = cabecera('Calendario') + '<div class="vacio">Cargando…</div>'; return; }
  // Acepta "AAAA-MM"; un mes fuera de rango (00, 13…) se normaliza y uno ilegible cae al mes actual
  const mt = /^(\d{4})-(\d{1,2})$/.exec(mesTxt || '');
  const base = mt ? new Date(+mt[1], +mt[2] - 1, 1) : D.ahora();
  const y = base.getFullYear(), m = base.getMonth();
  const prev = new Date(y, m - 1, 1), sig = new Date(y, m + 1, 1);
  const mesRuta = x => `#/calendario/${x.getFullYear()}-${pad(x.getMonth() + 1)}`;
  const deMes = d.sesiones.filter(s => s.Fecha.startsWith(`${y}-${pad(m + 1)}`)).sort((a, b) => a.Fecha.localeCompare(b.Fecha));
  const porDia = {};
  deMes.forEach(s => (porDia[+s.Fecha.slice(8)] = porDia[+s.Fecha.slice(8)] || []).push(s));

  const hechas = deMes.filter(s => ['hecho', 'parcial'].includes(claseEstado(estadoDe(s)))).length;
  let html = cabecera('Calendario', `${hechas} de ${deMes.length} sesiones hechas`);
  html += `<div class="tarjeta"><div class="mes-nav">
    <a class="volver" href="${mesRuta(prev)}" aria-label="Mes anterior">${icono.atras}</a>
    <b>${MESES_L[m]} ${y}</b>
    <a class="volver" href="${mesRuta(sig)}" aria-label="Mes siguiente" style="transform:scaleX(-1)">${icono.atras}</a></div>
    <div class="cal">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<div class="dsem">${x}</div>`).join('')}`;
  const primero = (new Date(y, m, 1).getDay() + 6) % 7;
  const diasMes = new Date(y, m + 1, 0).getDate();
  for (let i = 0; i < primero; i++) html += '<div></div>';
  const hoy = hoyISO();
  for (let dia = 1; dia <= diasMes; dia++) {
    const lista = porDia[dia] || [];
    const f = `${y}-${pad(m + 1)}-${pad(dia)}`;
    const cls = ['dia', lista.length ? 'con-sesion' : '', f === hoy ? 'hoy' : ''].join(' ');
    const puntos = lista.map(s => `<span class="punto ${claseEstado(estadoDe(s))}"></span>`).join('');
    html += lista.length
      ? lista.length === 1
        ? `<a class="${cls}" href="#/sesion/${idSesion(lista[0])}">${dia}<span style="display:flex;gap:3px">${puntos}</span></a>`
        : `<a class="${cls}" href="#" data-ir-dia="${f}" aria-label="${lista.length} sesiones">${dia}<span style="display:flex;gap:3px">${puntos}</span></a>`
      : `<div class="${cls}">${dia}</div>`;
  }
  html += `</div></div>`;
  html += `<div class="chips" style="margin:0 4px 14px">
    <span class="chip"><span class="punto hecho" style="display:inline-block;margin-right:5px"></span>Hecho</span>
    <span class="chip"><span class="punto parcial" style="display:inline-block;margin-right:5px"></span>Parcial</span>
    <span class="chip"><span class="punto saltado" style="display:inline-block;margin-right:5px"></span>Saltado</span>
    <span class="chip"><span class="punto pendiente" style="display:inline-block;margin-right:5px"></span>Pendiente</span></div>`;
  html += deMes.length ? deMes.map(s => `<div data-fecha="${s.Fecha}">${filaSesion(s)}</div>`).join('') : '<div class="vacio">Sin sesiones este mes.</div>';
  $vista.innerHTML = html;
  // Día con varias sesiones: lleva a sus filas en la lista de abajo y las resalta
  $vista.querySelectorAll('[data-ir-dia]').forEach(a => a.onclick = e => {
    e.preventDefault();
    const filas = [...$vista.querySelectorAll(`[data-fecha="${a.dataset.irDia}"]`)];
    if (!filas.length) return;
    filas[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    filas.forEach(f => { f.style.transition = 'opacity .3s'; f.style.opacity = '.4'; setTimeout(() => { f.style.opacity = ''; }, 350); });
  });
}

/* ---------- Progreso ---------- */
let progresoSel = null, progresoModo = 'peso';
function vistaProgreso() {
  const d = datos();
  if (!d) { $vista.innerHTML = cabecera('Progreso') + '<div class="vacio">Cargando…</div>'; return; }
  const ahora = D.ahora(), hoy = hoyISO();
  const mesPref = hoy.slice(0, 7);
  const delMes = d.sesiones.filter(s => s.Fecha.startsWith(mesPref));
  const hechasMes = delMes.filter(s => ['hecho', 'parcial'].includes(claseEstado(estadoDe(s)))).length;
  const pct = delMes.length ? hechasMes / delMes.length : 0;
  const R = 30, C = 2 * Math.PI * R;

  const l = lunes(ahora);
  const minSemana = d.sesiones.filter(s => s.Fecha >= iso(l) && s.Fecha <= hoy && ['hecho', 'parcial'].includes(claseEstado(estadoDe(s))))
    .reduce((t, s) => t + minutosDe(s['Tiempo aprox']) * (claseEstado(estadoDe(s)) === 'parcial' ? 0.5 : 1), 0);

  // Rodilla
  const conDolor = d.sesiones.filter(s => dolorDe(s) !== '' && s.Fecha <= hoy).sort((a, b) => a.Fecha.localeCompare(b.Fecha));
  const ultDolor = conDolor.length ? conDolor[conDolor.length - 1] : null;

  // Sesiones hechas por semana (últimas 6)
  const semanas = [];
  for (let i = 5; i >= 0; i--) {
    const ini = new Date(l); ini.setDate(l.getDate() - 7 * i);
    const fin = new Date(ini); fin.setDate(ini.getDate() + 6);
    const n = d.sesiones.filter(s => s.Fecha >= iso(ini) && s.Fecha <= iso(fin) && ['hecho', 'parcial'].includes(claseEstado(estadoDe(s)))).length;
    semanas.push({ etq: `${ini.getDate()}/${ini.getMonth() + 1}`, n, actual: i === 0 });
  }
  const maxN = Math.max(4, ...semanas.map(x => x.n));

  let html = cabecera('Progreso', `${MESES_L[ahora.getMonth()]} ${ahora.getFullYear()}`);
  html += `<div class="grid2">
    <div class="tarjeta"><div class="kpi"><div class="etq">Sesiones del mes</div></div>
      <div class="aro" style="margin-top:8px"><svg viewBox="0 0 76 76"><circle class="pista" cx="38" cy="38" r="${R}"/><circle class="avance" cx="38" cy="38" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/></svg>
      <div class="kpi"><div class="valor">${hechasMes}<small>/${delMes.length}</small></div></div></div></div>
    <div class="tarjeta kpi"><div class="etq">Esta semana</div><div class="valor">${minSemana}<small> min</small></div>
      <div class="etq" style="margin-top:10px">Rodilla (última)</div><div class="valor" style="font-size:24px;color:${ultDolor && +dolorDe(ultDolor) > 3 ? 'var(--rojo)' : 'var(--lima)'}">${ultDolor ? esc(dolorDe(ultDolor)) : '—'}<small>/10</small></div></div>
  </div>
  <div class="tarjeta" style="margin-top:12px"><div class="kpi"><div class="etq">Sesiones por semana</div></div>
    <div class="barras">${semanas.map(x => `<div class="b ${x.actual ? 'actual' : ''}"><i style="height:${(x.n / maxN) * 70}px"></i><span>${x.etq}</span></div>`).join('')}</div></div>`;

  html += seccionComposicion(d);

  // Por ejercicio
  const reg =(d.registro || []).filter(r => !/^(AMRAP|Intervalos)/.test(r.ejercicio));
  const claves = {};
  reg.forEach(r => { const k = claveEj(r.ejercicio); if (!claves[k] || r.fecha >= claves[k].fecha) claves[k] = { nombre: r.ejercicio, fecha: r.fecha }; });
  const lista = Object.entries(claves).sort((a, b) => b[1].fecha.localeCompare(a[1].fecha));
  html += `<h2>Por ejercicio</h2>`;
  if (!lista.length) {
    html += `<div class="tarjeta nota">Aquí verás la evolución de peso y repeticiones de cada ejercicio cuando registres tus primeras sesiones.</div>`;
  } else {
    if (!progresoSel || !claves[progresoSel]) progresoSel = lista[0][0];
    const h = reg.filter(r => claveEj(r.ejercicio) === progresoSel);
    const porFecha = {};
    h.forEach(r => {
      const f = (porFecha[r.fecha] = porFecha[r.fecha] || { peso: 0, reps: 0, vol: 0 });
      f.peso = Math.max(f.peso, +r.peso || 0); f.reps = Math.max(f.reps, +r.reps || 0); f.vol += (+r.reps || 0) * (+r.peso || 0);
    });
    const puntos = Object.entries(porFecha).sort((a, b) => a[0].localeCompare(b[0]));
    const conPeso = puntos.some(p => p[1].peso > 0);
    if (!conPeso) progresoModo = 'reps';
    const ult = puntos[puntos.length - 1][1];
    const max = Math.max(...puntos.map(p => p[1][progresoModo]));
    html += `<div class="tarjeta">
      <select class="selector" id="sel-ej">${lista.map(([k, v]) => `<option value="${esc(k)}" ${k === progresoSel ? 'selected' : ''}>${esc(v.nombre)}</option>`).join('')}</select>
      <div class="stats3"><div>Última vez<b>${progresoModo === 'peso' ? ult.peso + ' kg' : ult.reps}</b></div><div>Máximo<b>${progresoModo === 'peso' ? max + ' kg' : max}</b></div><div>Sesiones<b>${puntos.length}</b></div></div>
      ${conPeso ? `<div class="segmento" id="modo"><button data-m="peso" class="${progresoModo === 'peso' ? 'activo' : ''}">Peso</button><button data-m="reps" class="${progresoModo === 'reps' ? 'activo' : ''}">Reps</button></div>` : ''}
      <div class="grafica">${graficaLinea(puntos.map(p => ({ x: p[0], y: p[1][progresoModo] })), progresoModo === 'peso' ? 'kg' : '')}</div></div>`;
  }

  // Récords personales
  const marcas = mejoresMarcas();
  if (marcas.length) {
    const hace7 = iso(new Date(D.ahora().getTime() - 7 * 864e5));
    html += `<h2>Récords personales</h2><div class="tarjeta">${marcas.slice(0, 12).map(m => {
      // "Nuevo" solo si la marca superó registros anteriores (no la primera vez que haces el ejercicio)
      const f = m.peso ? m.fPeso : m.fReps;
      const nuevo = f >= hace7 && f > m.primera;
      return `<div class="record"><div><div>${esc(m.nombre)}</div>${nuevo ? '<div class="nuevo">NUEVO ESTA SEMANA</div>' : ''}</div>
        <div style="text-align:right;white-space:nowrap">${m.peso ? `<b>${kg(m.peso)} kg</b><div class="meta">${fmtFecha(m.fPeso)}</div>` : `<b>${m.reps} reps</b><div class="meta">${fmtFecha(m.fReps)}</div>`}</div></div>`;
    }).join('')}</div>`;
  }

  // Rodilla
  if (conDolor.length > 1) {
    html += `<h2>Dolor de rodilla</h2><div class="tarjeta"><div class="grafica">${graficaLinea(conDolor.map(s => ({ x: s.Fecha, y: +dolorDe(s) })), '', 10, 3)}</div>
    <div class="nota">La línea punteada marca el máximo permitido (3/10).</div></div>`;
  }
  $vista.innerHTML = html;

  document.querySelectorAll('[data-comp]').forEach(t => t.onclick = () => { compSel = t.dataset.comp; render.mismaRuta = true; vistaProgreso(); });
  const sel = document.getElementById('sel-ej');
  if (sel) sel.onchange = () => { progresoSel = sel.value; render.mismaRuta = true; vistaProgreso(); };
  document.querySelectorAll('#modo button').forEach(b => b.onclick = () => { progresoModo = b.dataset.m; vistaProgreso(); });
}

// Composición corporal (la escribe Claude en la hoja "Composición" con la imagen semanal de la báscula)
const METRICAS = [
  { col: 'Peso (kg)', etq: 'Peso', unidad: 'kg', mejor: 0 },
  { col: 'Grasa (%)', etq: 'Grasa corporal', unidad: '%', mejor: -1 },
  { col: 'Masa muscular (kg)', etq: 'Masa muscular', unidad: 'kg', mejor: 1 },
  { col: 'Grasa visceral', etq: 'Grasa visceral', unidad: '', mejor: -1 },
];
let compSel = 'Peso (kg)';
function seccionComposicion(d) {
  const filas = (d.composicion || []).filter(f => f.Fecha).sort((a, b) => a.Fecha.localeCompare(b.Fecha));
  let html = '<h2>Composición corporal</h2>';
  if (!filas.length) return html + `<div class="tarjeta nota">Mándale a Claude por el chat la imagen de tu báscula cada semana y aquí verás peso, grasa y masa muscular.</div>`;
  const ult = filas[filas.length - 1], ant = filas[filas.length - 2];
  html += `<div class="grid2">${METRICAS.map(m => {
    const v = num(ult[m.col]), p = ant ? num(ant[m.col]) : null;
    let delta = '';
    if (v !== null && p !== null) {
      const dlt = Math.round((v - p) * 10) / 10;
      const clase = dlt === 0 || m.mejor === 0 ? 'neutro' : (Math.sign(dlt) === m.mejor ? 'bien' : 'mal');
      delta = `<div class="delta ${clase}">${dlt > 0 ? '▲ +' : dlt < 0 ? '▼ ' : '= '}${dlt === 0 ? 'sin cambio' : kg(dlt) + (m.unidad ? ' ' + m.unidad : '')}</div>`;
    }
    return `<div class="tarjeta kpi ${compSel === m.col ? 'sel' : ''}" data-comp="${esc(m.col)}" style="cursor:pointer">
      <div class="etq">${m.etq}</div><div class="valor">${v !== null ? kg(v) : '—'}<small>${m.unidad ? ' ' + m.unidad : ''}</small></div>${delta}</div>`;
  }).join('')}</div>`;
  const met = METRICAS.find(m => m.col === compSel) || METRICAS[0];
  const pts = filas.map(f => ({ x: f.Fecha, y: num(f[met.col]) })).filter(p => p.y !== null);
  html += `<div class="tarjeta" style="margin-top:12px"><div class="kpi"><div class="etq">${met.etq}${met.unidad ? ' (' + met.unidad + ')' : ''} · ${pts.length} ${pts.length === 1 ? 'medición' : 'mediciones'}</div></div>
    ${pts.length > 1 ? `<div class="grafica">${graficaLinea(pts, met.unidad)}</div>` : '<div class="nota" style="margin-top:8px">La gráfica aparece desde la segunda medición.</div>'}
    <div class="nota" style="margin-top:6px">Última: ${fmtFecha(ult.Fecha)}${ult['Tipo de cuerpo'] ? ' · Tipo de cuerpo: ' + esc(ult['Tipo de cuerpo']) : ''}${ult['Edad corporal'] ? ' · Edad corporal: ' + esc(ult['Edad corporal']) : ''}</div></div>`;
  return html;
}

// Gráfica de línea con área (referencia 1)
function graficaLinea(pts, unidad = '', yMaxFijo = null, limite = null) {
  const W = 340, H = 180, pl = 30, pr = 12, pt = 14, pb = 26;
  if (!pts.length) return '';
  const ys = pts.map(p => p.y);
  let yMin = 0, yMax = yMaxFijo ?? (Math.max(...ys) * 1.15 || 1);
  // Valores que cambian poco (peso corporal, kg de mochila): acercar la escala para que se note el cambio
  const lo = Math.min(...ys), hi = Math.max(...ys), rango = hi - lo;
  if (yMaxFijo === null && lo > 0 && rango < lo * 0.3) {
    const m = Math.max(rango, lo * 0.02, 0.5);
    yMin = Math.max(0, lo - m * 1.2); yMax = hi + m * 0.8;
  }
  const X = i => pts.length === 1 ? (pl + W - pr) / 2 : pl + (i * (W - pl - pr)) / (pts.length - 1);
  const Y = v => pt + (1 - (v - yMin) / (yMax - yMin)) * (H - pt - pb);
  const linea = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  const area = `${linea} L${X(pts.length - 1).toFixed(1)},${H - pb} L${X(0).toFixed(1)},${H - pb} Z`;
  const ticks = [0, 0.5, 1].map(t => yMin + t * (yMax - yMin));
  const cada = Math.ceil(pts.length / 5);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c6f25a" stop-opacity=".28"/><stop offset="1" stop-color="#c6f25a" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map(v => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#26282c" stroke-width="1"/><text x="${pl - 6}" y="${Y(v) + 4}" fill="#5a5a5f" font-size="10" text-anchor="end">${Math.round(v * 10) / 10}</text>`).join('')}
    ${limite !== null ? `<line x1="${pl}" x2="${W - pr}" y1="${Y(limite)}" y2="${Y(limite)}" stroke="#ff6b6b" stroke-dasharray="4 4" stroke-width="1"/>` : ''}
    <path d="${area}" fill="url(#ga)"/>
    <path d="${linea}" fill="none" stroke="#c6f25a" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.y)}" r="${i === pts.length - 1 ? 4 : 2.5}" fill="${i === pts.length - 1 ? '#fff' : '#c6f25a'}"/>`).join('')}
    ${pts.map((p, i) => (i % cada === 0 || i === pts.length - 1) ? `<text x="${X(i)}" y="${H - 8}" fill="#5a5a5f" font-size="10" text-anchor="middle">${+p.x.slice(8)}/${+p.x.slice(5, 7)}</text>` : '').join('')}
  </svg>`;
}

/* ---------- Más: evaluación, reglas, ajustes ---------- */
function vistaMas() {
  const d = datos();
  let html = cabecera('Más');
  const nRech = D.rechazados().length, nCola = D.pendientes();
  if (nRech || nCola) html += `<a class="tarjeta" href="#/ajustes" style="display:block;border-color:var(${nRech ? '--rojo' : '--ambar'})">
    <b>${nRech ? `${nRech} registro(s) rechazados por el Sheet` : `${nCola} registro(s) por enviar`}</b>
    <div class="meta">${nRech ? 'No se guardaron. Toca para ver el motivo, reintentar o descartar.' : 'Se envían solos cuando haya conexión. Toca para enviar ahora.'}</div></a>`;
  if (d) {
    const ev = d.evaluacion || [];
    html += `<h2>Evaluación mensual</h2><div class="tarjeta"><div class="tabla-wrap"><table>
      <tr>${(ev[0] || []).filter((_, i) => i !== 1).map(h => `<th>${esc(h)}</th>`).join('')}</tr>
      ${ev.slice(1).map(f => `<tr>${f.filter((_, i) => i !== 1).map((c, i) => `<td class="${i ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}
    </table></div><a class="boton ancho" href="#/evaluacion" style="margin-top:12px">Registrar evaluación</a></div>`;
    html += `<h2>Reglas del plan</h2>` + (d.reglas || []).map(t => `<div class="tarjeta texto-bloque">${esc(t)}</div>`).join('');
  }
  html += `<h2>App</h2><a class="tarjeta fila-sesion" href="#/ajustes"><b>Conexión, equipo y ajustes</b><span class="meta">›</span></a>`;
  html += `<button class="boton ancho" id="refrescar">Actualizar plan desde el Sheet</button>`;
  html += piePagina() + `<div class="sync">Versión ${VERSION}</div>`;
  $vista.innerHTML = html;
  document.getElementById('refrescar').onclick = async () => { await cargarDatos(true); };
}

function vistaEvaluacion() {
  const d = datos();
  if (!d) { location.hash = '#/mas'; return; }
  const ev = d.evaluacion;
  if (ev.length < 2 || !Array.isArray(ev[0])) {
    $vista.innerHTML = cabecera('Evaluación', '', '#/mas') + '<div class="vacio">El Sheet no tiene la tabla de evaluación (pruebas y unidades). Pídele a Claude que la cargue.</div>';
    return;
  }
  const enc = ev[0];
  // Primera columna (desde la 3.ª) sin datos; si no hay, se crea "Mes N"
  let col = -1;
  for (let c = 2; c < enc.length; c++) if (ev.slice(1).every(f => !f[c])) { col = c; break; }
  // Nombre nuevo: siguiente "Mes N" que no exista (antes repetía el último y sobrescribía el mes 2)
  let nombreCol = col >= 0 ? enc[col] : '';
  if (!nombreCol) {
    let n = Math.max(0, ...enc.map(h => +((/^mes\s*(\d+)$/i.exec(String(h).trim()) || [])[1] || 0))) + 1;
    while (enc.includes(`Mes ${n}`)) n++;
    nombreCol = `Mes ${n}`;
  }
  const colPrev = (col >= 0 ? col : enc.length) - 1;
  let html = cabecera('Evaluación', `Columna: ${esc(nombreCol)}`, '#/mas');
  html += `<div class="tarjeta">` + ev.slice(1).map((f, i) => `
    <label class="campo-et">${esc(f[0])} <span style="color:var(--tenue)">· ${esc(f[1])}</span></label>
    <input class="campo izq" data-prueba="${esc(f[0])}" placeholder="${esc(f[colPrev] ? 'Antes: ' + f[colPrev] : '')}" ${/izq|der|lado/i.test(f[1] + f[0]) && /sentadilla/i.test(f[0]) ? '' : 'inputmode="decimal"'}>`).join('') + `</div>
    <div class="nota" style="margin:0 4px">Descansa 3 min entre cada prueba. Para pruebas por lado escribe, por ejemplo, "15 izq - 18 der".</div>
    <div class="barra-accion"><button class="boton primario" id="guardar-ev">Guardar evaluación</button></div>`;
  $vista.classList.add('con-barra');
  $vista.innerHTML = html;
  document.getElementById('guardar-ev').onclick = async (ev2) => {
    const valores = {};
    $vista.querySelectorAll('[data-prueba]').forEach(i => { if (i.value.trim()) valores[i.dataset.prueba] = i.value.trim(); });
    if (!Object.keys(valores).length) { aviso('Escribe al menos un resultado.'); return; }
    ev2.target.disabled = true;
    const res = await D.enviar({ tipo: 'evaluacion', columna: nombreCol, valores });
    aviso(res.enviado ? 'Evaluación guardada ✓' : D.avisoNoEnviado(res), res.rechazado || res.error ? 6000 : undefined);
    location.hash = '#/mas';
  };
}

function vistaAjustes() {
  const c = D.config();
  let html = cabecera('Conexión', D.configurada() ? 'Conectada al Sheet' : 'Configura la conexión una vez', D.configurada() ? '#/mas' : '');
  // En el iPhone, la app instalada no comparte datos con Safari: por eso se pega aquí el enlace de configuración.
  html += `<div class="tarjeta">
    <label class="campo-et" style="margin-top:0">Pega aquí el enlace de configuración que te dio Claude</label>
    <input class="campo izq" id="enlace" placeholder="https://sergiockv-ia.github.io/entreno/#/config?…" autocapitalize="off" autocorrect="off">
    <div style="display:flex;gap:8px;margin-top:12px">
      <button class="boton" id="pegar" style="flex:1">Pegar</button>
      <button class="boton primario" id="conectar" style="flex:1">Conectar</button>
    </div>
  </div>
  <h2>O llena los datos a mano</h2>
  <div class="tarjeta">
    <label class="campo-et" style="margin-top:0">URL de la app web de Apps Script</label>
    <input class="campo izq" id="url" value="${esc(c.url || '')}" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off">
    <label class="campo-et">Token</label>
    <input class="campo izq" id="token" value="${esc(c.token || '')}" autocapitalize="off" autocorrect="off">
    <button class="boton primario ancho" id="guardar-cfg" style="margin-top:14px">Guardar y probar</button>
  </div>
  `;
  if (D.pendientes()) html += `<div class="tarjeta" style="margin-top:12px"><b>${D.pendientes()} registro(s) por enviar</b><button class="boton ancho" id="reintentar" style="margin-top:10px">Enviar ahora</button></div>`;
  const rech = D.rechazados();
  if (rech.length) html += `<div class="tarjeta" style="margin-top:12px"><b>${rech.length} registro(s) rechazados por el Sheet</b>
    <div class="meta">No se guardaron y ya no bloquean los demás envíos.</div>
    ${rech.map(r => `<div class="meta">· ${esc(r.envio.fecha || '')} ${esc(r.envio.sesion || r.envio.comida || r.envio.columna || r.envio.tipo)}: ${esc(r.error)}</div>`).join('')}
    <div style="display:flex;gap:8px;margin-top:10px"><button class="boton" id="reintentar-rech" style="flex:1">Reintentar</button><button class="boton" id="descartar-rech" style="flex:1">Descartar</button></div></div>`;
  if (D.configurada()) {
    html += `<h2>Mi equipo</h2><div class="tarjeta"><div class="meta">Aparece como botones en los ejercicios con peso: un toque llena los kg de las series que faltan.</div>
      <div id="lista-equipo">${equipo().map((q, i) => filaEquipo(q, i)).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:12px"><button class="boton" id="agregar-eq" style="flex:1">Agregar</button><button class="boton primario" id="guardar-eq" style="flex:1">Guardar equipo</button></div></div>`;
  }
  $vista.innerHTML = html;
  const lista = document.getElementById('lista-equipo');
  if (lista) {
    const conectarQuitar = () => lista.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => b.closest('.fila-equipo').remove());
    conectarQuitar();
    document.getElementById('agregar-eq').onclick = () => { lista.insertAdjacentHTML('beforeend', filaEquipo({ nombre: '', kg: '' }, lista.children.length)); conectarQuitar(); };
    document.getElementById('guardar-eq').onclick = () => {
      const eq = [...lista.querySelectorAll('.fila-equipo')].map(f => ({ nombre: f.querySelector('[data-n]').value.trim(), kg: num(f.querySelector('[data-k]').value) }))
        .filter(q => q.nombre && q.kg);
      D.guardar('entreno.equipo', eq);
      aviso('Equipo guardado ✓');
    };
  }
  const enlace = document.getElementById('enlace');
  document.getElementById('pegar').onclick = async () => {
    try { enlace.value = (await navigator.clipboard.readText()).trim(); }
    catch { aviso('No pude leer el portapapeles: mantén presionado el campo y elige Pegar.'); enlace.focus(); }
  };
  document.getElementById('conectar').onclick = async () => {
    const txt = enlace.value.trim();
    const i = txt.indexOf('?', txt.indexOf('#/config'));
    const q = new URLSearchParams(i >= 0 ? txt.slice(i + 1) : '');
    if (!q.get('u') || !q.get('t')) { aviso('Ese no parece el enlace de configuración. Debe contener "#/config?u=".'); return; }
    D.guardar('cfg', { url: q.get('u'), token: q.get('t') });
    const ok = await cargarDatos(true);
    if (ok) location.hash = '#/hoy';
  };
  document.getElementById('guardar-cfg').onclick = async () => {
    D.guardar('cfg', { url: document.getElementById('url').value.trim(), token: document.getElementById('token').value.trim() });
    const ok = await cargarDatos(true);
    if (ok) location.hash = '#/hoy';
  };
  const dr = document.getElementById('descartar-rech');
  if (dr) dr.onclick = () => { if (confirm('¿Descartar los registros rechazados? No se guardarán en el Sheet.')) { D.descartarRechazados(); render(); } };
  const rr = document.getElementById('reintentar-rech');
  if (rr) rr.onclick = async () => {
    try { await D.reintentarRechazados(); aviso(D.rechazados().length ? 'El Sheet los volvió a rechazar.' : 'Enviado ✓'); }
    catch (e) { aviso('No se pudo enviar: ' + e.message); }
    render();
  };
  const re = document.getElementById('reintentar');
  if (re) re.onclick = async () => { try { await D.sincronizar(); aviso(D.rechazados().length ? 'Enviado. Hay registros rechazados por el Sheet.' : 'Enviado ✓'); } catch (e) { aviso('No se pudo enviar. ' + (D.esErrorServidor(e) ? e.message + '.' : 'Sin conexión: ' + e.message), 6000); } render(); };
}

function filaEquipo(q) {
  return `<div class="fila-equipo">
    <input class="campo izq" data-n value="${esc(q.nombre)}" placeholder="Nombre (ej. Mochila pesada)">
    <div class="campo-con-unidad"><input class="campo" data-k inputmode="decimal" value="${q.kg === '' ? '' : kg(q.kg)}" placeholder="0"><small>kg</small></div>
    <button class="check" data-quitar aria-label="Quitar" style="font-size:18px;color:var(--suave)">×</button></div>`;
}

/* ================= Arranque ================= */

async function cargarDatos(avisar = false) {
  if (!D.configurada()) return false;
  try {
    await D.cargar();
    if (avisar) aviso('Plan actualizado ✓');
    render.mismaRuta = true;
    if (!location.hash.startsWith('#/entrenar') && !location.hash.startsWith('#/cerrar') && !location.hash.startsWith('#/evaluacion')) render();
    return true;
  } catch (e) {
    // Un error del Apps Script se avisa siempre; la falta de conexión solo si se pidió actualizar o no hay datos
    if (D.esErrorServidor(e)) aviso('No pude leer el Sheet. ' + e.message + '.', 6000);
    else if (e.rechazado) aviso('No pude leer el Sheet. El Apps Script respondió con un error: ' + e.message, 6000);
    else if (avisar || !D.datos()) aviso('No pude leer el Sheet: sin conexión (' + e.message + ').', 4000);
    return false;
  }
}

window.addEventListener('online', () => D.sincronizar().catch(e => { if (D.esErrorServidor(e)) aviso('No se pudo enviar. ' + e.message + '.', 6000); }));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  // cargarDatos() ya intenta enviar la cola; durante el entrenamiento solo se envía, sin recargar la vista.
  if (!document.body.classList.contains('entrenando')) cargarDatos();
  else D.sincronizar().catch(() => {});
});
document.addEventListener('touchstart', T.desbloquearAudio, { once: true, passive: true });

if ('serviceWorker' in navigator && !D.esDemo()) navigator.serviceWorker.register('sw.js').catch(() => {});

rutaAnterior = location.hash;
render();
cargarDatos();
