// Sección Alimentación: lógica del día (funciones puras, probadas en dev/probar-comida.mjs) y pantallas.
// Todos los números (kcal, proteína, extras, peso base y meta) salen de la hoja "Config alimentación".

import * as D from './datos.js';

/* ================= Utilidades ================= */

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const aFecha = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const lunesDe = s => { const x = aFecha(s); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return iso(x); };
const sumarDias = (s, n) => { const x = aFecha(s); x.setDate(x.getDate() + n); return iso(x); };
const diasEntre = (a, b) => Math.round((aFecha(b) - aFecha(a)) / 864e5);
const DIAS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_C = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaLarga = s => { const d = aFecha(s); const t = `${DIAS_L[d.getDay()]} ${d.getDate()} de ${MESES_L[d.getMonth()]}`; return t[0].toUpperCase() + t.slice(1); };
const miles = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const kg = n => n.toFixed(1).replace('.', ',');
const kg2 = n => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',');
const minuscula = s => s ? s[0].toLowerCase() + s.slice(1) : s;

// Acepta "68,5", "68.5" o números. Vacío o texto → NaN.
export const num = v => {
  const s = String(v ?? '').trim().replace(/\s/g, '');
  return s ? parseFloat(s.replace(',', '.')) : NaN;
};

/* ================= Lógica ================= */

export const TIPOS_ENTRENO = ['Fuerza piernas', 'Calistenia', 'Running', 'Krav Maga'];
export const COMIDAS = [
  { nombre: 'Desayuno', hora: '7–8 am', tipo: 'Desayuno', clave: 'desayuno' },
  { nombre: 'Merienda 1', hora: '10–10:30 am', tipo: 'Merienda', clave: 'merienda' },
  { nombre: 'Almuerzo', hora: '1–2 pm', tipo: null, clave: 'almuerzo' },
  { nombre: 'Merienda 2', hora: '4–5 pm', tipo: 'Merienda', clave: 'merienda' },
  { nombre: 'Cena', hora: '7–8 pm', tipo: null, clave: 'cena' },
];
export const MERIENDA_EXTRA = { nombre: 'Merienda extra', hora: 'Día de caminata', tipo: 'Merienda', clave: 'merienda' };
export const EXTRAS_POST = ['+ 1 banano', '+ Papa', '+ Arroz'];

const vacio = () => ({ plan: [], opciones: [], config: {}, registro: [] });
const alDe = d => ({ ...vacio(), ...(d?.alimentacion || {}) });
export const cfg = (a, k) => { const n = num(a.config?.[k]); return isNaN(n) ? 0 : n; };
// Acepta Sí, Si, sí, TRUE (casilla de verificación), x o 1.
export const esHecho = v => /^(s[ií]|true|verdadero|x|1)$/i.test(String(v ?? '').trim());
const saltada = s => String(s.Estado || '').trim().toLowerCase() === 'saltado';
const activa = o => !/^no$/i.test(String(o.Activa || '').trim());
export const opcionesDe = (a, tipo) => a.opciones.filter(o => o.Tipo === tipo && activa(o));
const regDe = (a, fecha, comida) => a.registro.find(r => r.Fecha === fecha && r.Comida === comida) || null;

export function entrenoDe(sesiones, fecha) {
  return (sesiones || []).find(s => s.Fecha === fecha && TIPOS_ENTRENO.includes(s['Tipo de sesión']) && !saltada(s)) || null;
}
export function cardioDomingo(sesiones, fecha) {
  return aFecha(fecha).getDay() === 0 && (sesiones || []).some(s => s.Fecha === fecha && s['Tipo de sesión'] === 'Cardio' && !saltada(s));
}

// Semana A/B: la de la fila del día o, si falta, la de otro día de esa misma semana del plan.
function semanaDe(a, fecha) {
  const p = a.plan.find(x => x.Fecha === fecha);
  if (p?.Semana) return p.Semana.trim();
  const l = lunesDe(fecha);
  return a.plan.find(x => x.Semana && lunesDe(x.Fecha) === l)?.Semana.trim() || '';
}

function ultimaOpcion(a, comida, antesDe) {
  const r = a.registro.filter(x => x.Comida === comida && x.Fecha < antesDe && x['Opción'])
    .sort((x, y) => (x.Fecha + (x.Actualizado || '')).localeCompare(y.Fecha + (y.Actualizado || ''))).pop();
  return r ? r['Opción'] : null;
}

/** Todo lo que se muestra de un día: comidas con su opción, kcal y proteína, meta y lo que llevas. */
export function diaComida(d, fecha) {
  const a = alDe(d);
  const ses = d?.sesiones || [];
  const plan = a.plan.find(x => x.Fecha === fecha) || null;
  const platoPlan = (plan?.['Plato del día'] || '').trim();
  const entreno = entrenoDe(ses, fecha);
  const extraDom = cardioDomingo(ses, fecha);
  const kExtra = cfg(a, 'kcal_extra_entreno');
  const lista = extraDom ? [...COMIDAS, MERIENDA_EXTRA] : COMIDAS;
  const meriendas = []; // [nombre comida, opción, hecha] en orden
  const comidas = [];
  // Opciones ya registradas en alguna merienda del día: la sugerencia de las demás no las repite.
  const regMeriendas = lista.filter(c => c.tipo === 'Merienda').map(c => regDe(a, fecha, c.nombre)?.['Opción']).filter(Boolean);

  for (const c of lista) {
    let r = regDe(a, fecha, c.nombre);
    if (r && !esHecho(r.Hecho) && !r['Opción']) r = null; // des-seleccionada: vuelve a la sugerencia
    const base = { kcal: cfg(a, 'kcal_' + c.clave), prot: cfg(a, 'prot_' + c.clave) };
    const it = { ...c, base, hecho: esHecho(r?.Hecho), registrada: !!r, postEntreno: !!entreno && c.nombre === 'Merienda 2', extra: r?.Extra || '' };
    const kR = num(r?.Kcal), pR = num(r?.['Proteína (g)']);

    if (c.tipo) {
      const ops = opcionesDe(a, c.tipo);
      const ocupadas = c.tipo === 'Merienda' ? [...meriendas.map(m => m[1]), ...regMeriendas] : [];
      let nombre = r?.['Opción'] || ultimaOpcion(a, c.nombre, fecha);
      if (!r && (!nombre || ocupadas.includes(nombre) || !ops.some(o => o.Nombre === nombre))) {
        nombre = (ops.find(o => !ocupadas.includes(o.Nombre)) || ops[0])?.Nombre || '';
      }
      const op = a.opciones.find(o => o.Tipo === c.tipo && o.Nombre === nombre);
      if (c.tipo === 'Merienda') meriendas.push([c.nombre, nombre, it.hecho]);
      if (!it.postEntreno) it.extra = '';
      it.opcion = nombre;
      it.desc = op ? op['Descripción'] + (it.extra ? ` ${it.extra}` : '') : (nombre || 'Sin opciones en el catálogo');
      it.kcal = !isNaN(kR) ? kR : (op ? num(op.Kcal) || 0 : base.kcal) + (it.extra ? kExtra : 0);
      it.prot = !isNaN(pR) ? pR : (op ? num(op['Proteína (g)']) || 0 : base.prot);
    } else {
      it.extra = '';
      if (c.nombre === 'Almuerzo') {
        it.plato = platoPlan;
        it.opcion = r?.['Opción'] || platoPlan;
        it.desc = it.opcion || 'Sin plato definido';
      } else {
        const alm = comidas.find(x => x.nombre === 'Almuerzo')?.opcion || '';
        it.plato = alm ? `Lo del almuerzo: ${minuscula(alm)}, porción ¾` : '';
        it.opcion = r?.['Opción'] || it.plato;
        it.desc = it.opcion || 'Sin plato definido';
      }
      it.kcal = !isNaN(kR) ? kR : base.kcal;
      it.prot = !isNaN(pR) ? pR : base.prot;
    }
    comidas.push(it);
  }
  // Opciones de las otras meriendas del día: solo bloquean si ya están hechas.
  for (const it of comidas) if (it.tipo === 'Merienda') it.otras = meriendas.filter(m => m[0] !== it.nombre);

  const meta = comidas.reduce((s, c) => s + c.base.kcal, 0) + (entreno ? kExtra : 0);
  const protMeta = comidas.reduce((s, c) => s + c.base.prot, 0);
  const hechas = comidas.filter(c => c.hecho);
  return {
    fecha, semana: semanaDe(a, fecha), plato: platoPlan, notas: plan?.Notas || '',
    entreno, extraDom, kExtra, comidas, meta, protMeta,
    llevas: hechas.reduce((s, c) => s + c.kcal, 0), protLlevas: hechas.reduce((s, c) => s + c.prot, 0),
  };
}

export function envioComida(fecha, it, hecho = it.hecho) {
  return { tipo: 'comida', fecha, comida: it.nombre, opcion: it.opcion || '', extra: it.extra || '', kcal: it.kcal, prot: it.prot, hecho: hecho ? 'Sí' : 'No' };
}

/* ---------- Peso ---------- */

/** Promedio por semana (lunes a domingo) de los pesajes de la hoja Composición. */
export function promediosSemanales(comp) {
  const g = {};
  for (const r of comp || []) {
    const p = num(r['Peso (kg)']);
    if (!r.Fecha || isNaN(p)) continue;
    const l = lunesDe(r.Fecha);
    (g[l] = g[l] || []).push(p);
  }
  return Object.keys(g).sort().map(l => ({ lunes: l, prom: g[l].reduce((a, b) => a + b, 0) / g[l].length, n: g[l].length }));
}

const r2 = x => Math.round(x * 100) / 100;

/** Cambios de la última racha de semanas consecutivas con datos (la más reciente al final). */
export function cambiosRecientes(sem) {
  const ds = [];
  for (let i = sem.length - 1; i > 0 && diasEntre(sem[i - 1].lunes, sem[i].lunes) === 7; i--) ds.unshift(r2(sem[i].prom - sem[i - 1].prom));
  return ds;
}

/** 0 = sigues igual, 1 = suma ~200 kcal, 2 = quita ~150 kcal, -1 = ninguna (sin datos suficientes). */
export function reglaAjuste(sem) {
  const ds = cambiosRecientes(sem);
  const ult = n => ds.slice(-n);
  if (ds.length >= 3 && ult(3).every(x => x > 0.4)) return 2;
  if (ds.length >= 2 && ult(2).every(x => x < 0.1)) return 1;
  if (ds.length >= 1 && ds[ds.length - 1] >= 0.15 && ds[ds.length - 1] <= 0.3) return 0;
  return -1;
}

export const REGLAS = [
  ['Sube 0,15–0,3 kg por semana', 'Sigues igual'],
  ['Sube menos de 0,1 kg durante 2 semanas', 'Suma ~200 kcal'],
  ['Sube más de 0,4 kg por semana durante 3 semanas', 'Quita ~150 kcal'],
];

/* ================= Pantallas ================= */

let ctx = null;               // { cabecera, aviso, piePagina, vista }
let abierto = null;           // Semana: día expandido
let semSel = 0;               // Semana: 0 = esta semana, 1 = próxima
let cambio = null;            // Cambiar comida: { clave, opcion, extra, texto }
let recien = null;            // Hoy: { comida, texto } recién guardada, se resalta una vez

// En modo demostración se puede fijar el día con ?demo&hoy=AAAA-MM-DD
const hoy = () => {
  const q = new URLSearchParams(location.search).get('hoy');
  return D.esDemo() && /^\d{4}-\d{2}-\d{2}$/.test(q || '') ? q : iso(new Date());
};

export function vistaComida(vista, args, c) {
  ctx = { ...c, vista };
  const [sub, ...resto] = args;
  const d = D.datos();
  if (!d) { vista.innerHTML = ctx.cabecera('Alimentación') + '<div class="vacio">Cargando tu plan…</div>'; return; }
  if (!d.alimentacion) {
    vista.innerHTML = ctx.cabecera('Alimentación') + segmentos('hoy') +
      '<div class="tarjeta"><h3>Falta actualizar el script</h3><div class="meta">El Sheet todavía no envía las hojas de alimentación. Publica la nueva versión del Apps Script (ver INSTALACION.md).</div></div>';
    return;
  }
  if (sub === 'semana') return vistaSemana(d);
  if (sub === 'peso') return vistaPeso(d);
  if (sub === 'cambiar') return vistaCambiar(d, decodeURIComponent(resto[0] || ''));
  return vistaHoy(d);
}

function segmentos(act) {
  const t = [['hoy', 'Hoy', '#/comida'], ['semana', 'Semana', '#/comida/semana'], ['peso', 'Peso', '#/comida/peso']];
  return `<nav class="segmento ancho" aria-label="Secciones de alimentación">${t.map(([k, n, h]) =>
    `<a href="${h}" class="${k === act ? 'activo' : ''}"${k === act ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
}

const svgCheck = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const svgFlecha = '<svg class="com-flecha" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const svgPesa = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12"/></svg>';

// Aviso si el envío no llegó al Sheet. Si el Sheet lo rechazó, se vuelve a pintar Hoy (sin el cambio) solo si sigues ahí.
function noEnviado(res, ruta) {
  if (res.enviado) return;
  ctx.aviso(D.avisoNoEnviado ? D.avisoNoEnviado(res) : 'Sin conexión: se enviará cuando vuelva internet.');
  if (res.rechazado && location.hash === ruta) vistaHoy(D.datos());
}

/* ---------- Hoy ---------- */
function vistaHoy(d) {
  const f = hoy();
  const dia = diaComida(d, f);
  const falta = Math.max(0, dia.meta - dia.llevas);
  const pct = dia.meta ? Math.min(1, dia.llevas / dia.meta) : 0;
  const C = 2 * Math.PI * 44;
  const pPct = dia.protMeta ? Math.min(100, Math.round(dia.protLlevas / dia.protMeta * 100)) : 0;

  let html = ctx.cabecera('Alimentación', fechaLarga(f)) + segmentos('hoy');
  html += `<div class="tarjeta com-resumen">
    <div class="com-top">
      <div class="com-aro" role="img" aria-label="Faltan ${miles(falta)} kcal de ${miles(dia.meta)}">
        <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="pista" cx="50" cy="50" r="44"/>
          ${pct > 0 ? `<circle class="avance" cx="50" cy="50" r="44" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"/>` : ''}</svg>
        <div class="centro"><b>${miles(falta)}</b><span>kcal faltan</span></div>
      </div>
      <div class="com-cifras">
        <div><div class="meta">Llevas hoy</div><div class="com-llevas"><b>${miles(dia.llevas)}</b> <span>de ${miles(dia.meta)} kcal</span></div></div>
        <div><div class="com-prot"><span>Proteína</span><b>${Math.round(dia.protLlevas)} / ${Math.round(dia.protMeta)} g</b></div>
          <div class="com-barra"><i style="width:${pPct}%"></i></div></div>
      </div>
    </div>
    ${dia.entreno ? `<div class="com-entreno">${svgPesa}<div><b>Hoy: ${esc(minuscula(dia.entreno['Tipo de sesión']))}</b><div class="meta">La merienda 2 pasa a post-entreno</div></div><span class="com-pill">+${miles(dia.kExtra)} kcal</span></div>` : ''}
    ${dia.extraDom ? `<div class="com-entreno">${svgPesa}<div><b>Hoy: caminata con carga</b><div class="meta">Se suma una merienda extra</div></div><span class="com-pill">+${miles(dia.comidas.at(-1).base.kcal)} kcal</span></div>` : ''}
  </div>`;
  if (!dia.plato) html += `<div class="nota" style="margin:0 4px 8px">Sin plato definido para hoy en "Plan alimentación".</div>`;

  html += '<h2>Comidas de hoy</h2>' + dia.comidas.map((c, i) => `
    <div class="com-fila${c.hecho ? ' hecha' : ''}${recien?.comida === c.nombre ? ' recien' : ''}">
      <button class="com-check" data-i="${i}" aria-pressed="${c.hecho}" aria-label="${c.hecho ? 'Desmarcar' : 'Marcar como hecha'}: ${esc(c.nombre)}">${svgCheck}</button>
      <a class="com-info" href="#/comida/cambiar/${encodeURIComponent(c.nombre)}" aria-label="Cambiar ${esc(c.nombre)}">
        <div class="com-txt">
          <div class="com-nombre"><b>${esc(c.nombre)}</b><span>${esc(c.hora)}</span>${c.postEntreno ? '<span class="com-pill chica">post-entreno</span>' : ''}</div>
          <div class="com-desc">${esc(c.desc)}</div>${recien?.comida === c.nombre ? `<div class="com-guardado" role="status">${esc(recien.texto)} ✓</div>` : ''}
        </div>
        <div class="com-kcal"><b>${miles(c.kcal)}</b><small>${Math.round(c.prot)} g</small></div>${svgFlecha}
      </a>
    </div>`).join('');
  html += ctx.piePagina();
  ctx.vista.innerHTML = html;
  recien = null;

  ctx.vista.querySelectorAll('.com-check').forEach(b => b.onclick = () => {
    const it = dia.comidas[+b.dataset.i];
    // Se marca en local al instante (sin esperar al Sheet), así no tapa otra pantalla si cambias de pestaña.
    const envio = D.enviar(envioComida(f, it, !it.hecho));
    vistaHoy(D.datos());
    envio.then(res => noEnviado(res, '#/comida'));
  });
}

/* ---------- Cambiar comida ---------- */
function vistaCambiar(d, nombre) {
  const f = hoy();
  const dia = diaComida(d, f);
  const it = dia.comidas.find(c => c.nombre === nombre);
  if (!it) { location.hash = '#/comida'; return; }
  const a = alDe(d);
  const clave = f + '|' + nombre;
  if (cambio?.clave !== clave) cambio = { clave, opcion: it.opcion, extra: it.extra, texto: it.opcion };

  const sub = `${it.hora} · ${minuscula(fechaLarga(f))}${it.postEntreno ? ' · post-entreno' : ''}`;
  let html = ctx.cabecera(`Cambiar ${minuscula(nombre)}`, esc(sub), '#/comida');
  let kcal, prot, etiqueta;

  if (it.postEntreno) {
    html += `<div class="tarjeta"><div class="com-prot"><b>Extra post-entreno</b><span>suma ≈ ${miles(dia.kExtra)} kcal</span></div>
      <div class="com-extras">${EXTRAS_POST.map(x => `<button class="opcion${cambio.extra === x ? ' activa' : ''}" data-extra="${esc(x)}" aria-pressed="${cambio.extra === x}">${esc(x)}</button>`).join('')}</div></div>`;
  }

  if (it.tipo) {
    const ops = opcionesDe(a, it.tipo);
    const otraDe = n => it.otras?.find(m => m[1] === n);
    // Se bloquea la opción que otra merienda ya comió; si todas lo están, no se bloquea ninguna.
    const libre = ops.some(o => !otraDe(o.Nombre)?.[2]);
    const usada = n => libre && otraDe(n)?.[2] ? otraDe(n) : null;
    if (usada(cambio.opcion) || !ops.some(o => o.Nombre === cambio.opcion)) cambio.opcion = ops.find(o => !usada(o.Nombre))?.Nombre || '';
    html += `<h2>Opciones de ${it.tipo === 'Desayuno' ? 'desayuno' : 'merienda'}</h2>`;
    html += ops.length ? ops.map(o => {
      const u = usada(o.Nombre), plan = !u && otraDe(o.Nombre);
      const s = o.Nombre === cambio.opcion;
      return `<button class="com-op${s ? ' sel' : ''}" data-op="${esc(o.Nombre)}" ${u ? 'disabled' : ''} aria-pressed="${s}">
        <span class="radio" aria-hidden="true"></span>
        <span class="com-txt"><b>${esc(o.Nombre)}</b><span class="com-desc">${esc(o['Descripción'])}</span></span>
        <span class="com-kcal">${u ? `<small>Ya la comiste en ${esc(minuscula(u[0]))}</small>` : `<b>${miles(num(o.Kcal) || 0)} kcal</b><small>${plan ? `Planeada para ${esc(minuscula(plan[0]))}` : `≈ ${Math.round(num(o['Proteína (g)']) || 0)} g`}</small>`}</span>
      </button>`;
    }).join('') : '<div class="tarjeta meta">No hay opciones activas en "Opciones comida".</div>';
    const op = ops.find(o => o.Nombre === cambio.opcion);
    kcal = (op ? num(op.Kcal) || 0 : it.base.kcal) + (it.postEntreno && cambio.extra ? dia.kExtra : 0);
    prot = op ? num(op['Proteína (g)']) || 0 : it.base.prot;
    etiqueta = cambio.opcion + (it.postEntreno && cambio.extra ? ` ${cambio.extra}` : '');
  } else {
    html += `<div class="tarjeta"><div class="meta">Plato del día</div><h3 style="margin-top:2px">${esc(it.plato || 'Sin plato definido')}</h3>
      ${it.plato ? `<button class="boton chico" id="usar-plan" style="margin-top:10px">Usar el plato del día</button>` : ''}
      <label class="campo-et" for="otro">¿Comiste otra cosa? Escríbela</label>
      <input class="campo izq" id="otro" value="${esc(cambio.texto)}" placeholder="Ej.: pasta con pollo" autocomplete="off"></div>`;
    kcal = it.base.kcal; prot = it.base.prot;
    etiqueta = cambio.texto.trim() || it.plato;
  }
  const textoUsar = t => t ? `Usar «${t.length > 26 ? t.slice(0, 25) + '…' : t}» · ${miles(kcal)} kcal · ≈ ${Math.round(prot)} g` : (it.tipo ? 'Elige una opción' : 'Escribe qué comiste');
  if (it.registrada && it.opcion) html += `<button class="boton chico com-quitar" id="quitar">Quitar selección: no la he comido</button>
    <div class="meta" style="margin:6px 4px 0;font-size:13px">Vuelve a la sugerencia y no cuenta en las calorías de hoy.</div>`;
  html += `<div class="barra-accion"><button class="boton lima" id="usar" ${etiqueta ? '' : 'disabled'}>${esc(textoUsar(etiqueta))}</button></div>`;
  ctx.vista.innerHTML = html;
  ctx.vista.classList.add('con-barra');

  const otra = () => vistaCambiar(D.datos(), nombre);
  ctx.vista.querySelectorAll('[data-op]').forEach(b => b.onclick = () => { cambio.opcion = b.dataset.op; otra(); });
  ctx.vista.querySelectorAll('[data-extra]').forEach(b => b.onclick = () => { cambio.extra = cambio.extra === b.dataset.extra ? '' : b.dataset.extra; otra(); });
  const campo = ctx.vista.querySelector('#otro');
  if (campo) campo.oninput = () => {
    cambio.texto = campo.value;
    const t = campo.value.trim() || it.plato, usar = ctx.vista.querySelector('#usar');
    usar.textContent = textoUsar(t);
    usar.disabled = !t;
  };
  const plan = ctx.vista.querySelector('#usar-plan');
  if (plan) plan.onclick = () => { cambio.texto = it.plato; otra(); };

  const quitar = ctx.vista.querySelector('#quitar');
  if (quitar) quitar.onclick = () => {
    const envio = D.enviar(envioComida(f, { ...it, opcion: '', extra: '', kcal: 0, prot: 0 }, false));
    cambio = null;
    recien = { comida: nombre, texto: 'Selección quitada' };
    ctx.aviso('Selección quitada ✓');
    location.hash = '#/comida';
    envio.then(res => noEnviado(res, '#/comida'));
  };

  ctx.vista.querySelector('#usar').onclick = async () => {
    const nuevo = { ...it, kcal, prot, extra: it.postEntreno ? cambio.extra : '' };
    nuevo.opcion = it.tipo ? cambio.opcion : (cambio.texto.trim() || it.plato);
    // Se guarda en local al instante; el Sheet se sincroniza en segundo plano.
    const envio = D.enviar(envioComida(f, nuevo, true));
    cambio = null;
    recien = { comida: nombre, texto: 'Guardado' };
    ctx.aviso('Guardado ✓');
    location.hash = '#/comida';
    envio.then(res => noEnviado(res, '#/comida'));
  };
}

/* ---------- Semana ---------- */
// Semanas de lunes a domingo según la columna Fecha de "Plan alimentación" (la columna Semana no se usa).
const rangoSemana = l => {
  const i = aFecha(l), fn = aFecha(sumarDias(l, 6));
  return i.getMonth() === fn.getMonth() ? `${i.getDate()}–${fn.getDate()} ${MESES[fn.getMonth()]}` : `${i.getDate()} ${MESES[i.getMonth()]} – ${fn.getDate()} ${MESES[fn.getMonth()]}`;
};

function vistaSemana(d) {
  const a = alDe(d);
  const f = hoy();
  const lHoy = lunesDe(f);
  const kExtra = cfg(a, 'kcal_extra_entreno');
  const lunes = sumarDias(lHoy, 7 * semSel);
  const conPlan = a.plan.some(p => p.Fecha && lunesDe(p.Fecha) === lunes);
  const sem = conPlan ? { lunes } : null;

  let html = ctx.cabecera('Alimentación', 'Un plato al día · almuerzo y cena (porción ¾)') + segmentos('semana');
  html += `<div class="com-semcab"><div class="meta">${semSel ? 'Próxima' : 'Esta semana'} · <b style="color:var(--texto)">${rangoSemana(lunes)}</b></div>
    <div class="segmento">${[[0, 'Esta semana'], [1, 'Próxima']].map(([n, t]) => `<button data-sem="${n}" class="${semSel === n ? 'activo' : ''}" aria-pressed="${semSel === n}">${t}</button>`).join('')}</div></div>`;

  if (!sem) {
    html += `<div class="tarjeta meta">No hay platos para ${semSel ? 'la próxima semana' : 'esta semana'} (${rangoSemana(lunes)}) en la hoja "Plan alimentación".</div>`;
  } else {
    if (abierto === null || abierto.slice(0, 10) !== sem.lunes) abierto = sem.lunes + '|' + (lunesDe(f) === sem.lunes ? diasEntre(sem.lunes, f) : -1);
    const ab = +abierto.split('|')[1];
    for (let i = 0; i < 7; i++) {
      const fe = sumarDias(sem.lunes, i);
      const p = a.plan.find(x => x.Fecha === fe);
      const plato = (p?.['Plato del día'] || '').trim();
      const ent = entrenoDe(d.sesiones, fe);
      const otra = (d.sesiones || []).find(s => s.Fecha === fe && !saltada(s));
      const etq = ent ? `${ent['Tipo de sesión']} · +${miles(kExtra)} kcal` : cardioDomingo(d.sesiones, fe) ? 'Caminata con carga · merienda extra' : otra ? otra['Tipo de sesión'] : 'Día base';
      const esHoy = fe === f, abre = ab === i;
      html += `<button class="com-dia${esHoy ? ' hoy' : ''}${abre ? ' abierto' : ''}" data-dia="${i}" aria-expanded="${abre}">
        <span class="com-fecha"><small>${DIAS_C[aFecha(fe).getDay()]}</small><b>${aFecha(fe).getDate()}</b></span>
        <span class="com-txt"><small class="${ent || cardioDomingo(d.sesiones, fe) ? 'lima' : ''}">${esc(etq)}</small>
          <span class="com-desc">${esc(plato || 'Sin plato definido')}</span>
          ${abre && plato ? `<span class="meta">Cena: lo mismo, porción ¾</span>` : ''}
          ${abre && p?.Notas ? `<span class="meta">${esc(p.Notas)}</span>` : ''}</span>
        <svg class="com-flecha abajo" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </button>`;
    }
  }
  ctx.vista.innerHTML = html + ctx.piePagina();
  ctx.vista.querySelectorAll('[data-sem]').forEach(b => b.onclick = () => { semSel = +b.dataset.sem; abierto = null; vistaSemana(D.datos()); });
  ctx.vista.querySelectorAll('[data-dia]').forEach(b => b.onclick = () => {
    const i = +b.dataset.dia;
    abierto = sem.lunes + '|' + (+abierto.split('|')[1] === i ? -1 : i);
    vistaSemana(D.datos());
  });
}

/* ---------- Peso ---------- */
function vistaPeso(d) {
  const a = alDe(d);
  const f = hoy();
  const comp = (d.composicion || []).filter(r => r.Fecha).sort((x, y) => x.Fecha.localeCompare(y.Fecha));
  const sem = promediosSemanales(comp);
  const lHoy = lunesDe(f);
  const base = num(a.config.peso_base), meta = num(a.config.peso_meta);
  const inicioPlan = a.plan.map(p => p.Fecha).filter(Boolean).sort()[0];
  const ini = inicioPlan ? lunesDe(inicioPlan) : (sem[0]?.lunes || lHoy);
  const nSem = Math.floor(diasEntre(ini, lHoy) / 7) + 1;

  const esta = sem.find(s => s.lunes === lHoy);
  const previa = sem.find(s => s.lunes === sumarDias(lHoy, -7));
  const delta = esta && previa ? r2(esta.prom - previa.prom) : null;

  let html = ctx.cabecera('Alimentación', nSem >= 1 && nSem <= 12 ? `Semana ${nSem} de 12` : 'Peso y ajustes') + segmentos('peso');

  // Promedio + gráfica
  html += `<div class="tarjeta"><div class="com-prot" style="align-items:flex-end">
      <div><div class="meta">Promedio de la semana</div>
        <div class="com-llevas"><b style="font-size:30px">${esta ? kg2(esta.prom) : '—'}</b> <span>kg</span>
        ${delta !== null ? `<span class="delta ${delta >= 0 ? 'bien' : 'mal'}" style="display:inline">${delta >= 0 ? '+' : '−'}${kg2(Math.abs(delta))} kg</span>` : ''}</div>
        ${!esta ? '<div class="meta">Aún sin pesajes esta semana</div>' : ''}</div>
      <div class="meta" style="text-align:right;font-size:12px">Base ${isNaN(base) ? 'pendiente' : kg(base) + ' kg'}<br>Meta ${isNaN(meta) ? '—' : kg(meta) + ' kg'}</div>
    </div>${graficaPeso(sem, ini, base, meta)}</div>`;

  // Pesajes martes y viernes de esta semana
  const casilla = (n, off) => {
    const fe = sumarDias(lHoy, off);
    const r = comp.filter(x => x.Fecha === fe).at(-1);
    const p = num(r?.['Peso (kg)']);
    return `<div class="com-pesaje${isNaN(p) ? ' falta' : ''}"><small>${n}</small><b>${isNaN(p) ? 'Enviar foto' : kg(p)}</b></div>`;
  };
  html += `<div class="tarjeta"><div class="com-prot"><b>Pesaje en ayunas</b><span>Mar y Vie · foto de la báscula a Claude</span></div>
    <div class="com-pesajes">${casilla('MAR', 1)}${casilla('VIE', 4)}</div></div>`;

  // Tabla de ajuste
  const regla = reglaAjuste(sem);
  html += `<div class="tarjeta"><b style="font-size:15px">Qué hacer con el promedio</b>
    <div style="margin-top:8px">${REGLAS.map((r, i) => `<div class="com-regla${i === regla ? ' activa' : ''}"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('')}</div>
    ${regla < 0 ? '<div class="meta" style="margin-top:8px;font-size:13px">Faltan semanas seguidas con pesajes para aplicar una regla.</div>' : ''}</div>`;

  const u = comp.filter(r => !isNaN(num(r['Peso (kg)']))).at(-1);
  if (u) {
    const g = num(u['Grasa (%)']), m = num(u['Masa magra (kg)']);
    html += `<div class="tarjeta com-ultima"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>
      <div><b>Última báscula · ${aFecha(u.Fecha).getDate()} ${MESES[aFecha(u.Fecha).getMonth()]}</b>
      <div class="meta">${kg(num(u['Peso (kg)']))} kg${isNaN(g) ? '' : ` · ${kg(g)} % grasa`}${isNaN(m) ? '' : ` · ${kg(m)} kg masa magra`}</div></div></div>`;
  }
  ctx.vista.innerHTML = html + ctx.piePagina();
}

function graficaPeso(sem, ini, base, meta) {
  const conBase = !isNaN(base);
  const pts = sem.map(s => ({ x: diasEntre(ini, s.lunes) / 7 + 1, y: s.prom })).filter(p => p.x >= 1);
  if (!conBase && !pts.length) return '<div class="meta" style="margin-top:10px">Peso base pendiente (promedio del 28 dic al 3 ene). La gráfica aparece con los primeros pesajes.</div>';
  const W = 326, H = 120, abajo = 18;
  const xMax = Math.max(12, ...pts.map(p => p.x));
  const todos = [...pts.map(p => p.y), ...(conBase ? [base, base + 0.25 * 12] : []), ...(!isNaN(meta) ? [meta] : [])];
  const yMin = Math.min(...todos) - 0.3, yMax = Math.max(...todos) + 0.3;
  const X = x => (x / xMax * (W - 8) + 4).toFixed(1);
  const Y = y => ((H - abajo) - (y - yMin) / (yMax - yMin) * (H - abajo - 6)).toFixed(1);
  let s = `<svg class="com-grafica" viewBox="0 0 ${W} ${H}" role="img" aria-label="Promedio semanal de peso${conBase ? ` desde ${kg(base)} kg` : ''}${isNaN(meta) ? '' : `, meta ${kg(meta)} kg en la semana 12`}">`;
  if (conBase) {
    s += `<polygon points="${X(0)},${Y(base)} ${X(12)},${Y(base + 0.25 * 12)} ${X(12)},${Y(base + 0.15 * 12)}" class="banda"/>`;
    if (!isNaN(meta)) s += `<line x1="${X(0)}" y1="${Y(base)}" x2="${X(12)}" y2="${Y(meta)}" class="meta-l"/>`;
  }
  const serie = [...(conBase ? [{ x: 0, y: base }] : []), ...pts];
  if (serie.length > 1) s += `<polyline points="${serie.map(p => `${X(p.x)},${Y(p.y)}`).join(' ')}" class="linea"/>`;
  s += serie.map((p, i) => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${i === serie.length - 1 ? 5 : 3.2}" class="${i === serie.length - 1 ? 'ultimo' : 'punto'}"/>`).join('');
  s += `<text x="${X(0)}" y="${H - 3}">${conBase ? 'Base' : 'Sem. 1'}</text><text x="${X(12)}" y="${H - 3}" text-anchor="end">Sem. 12</text></svg>`;
  s += `<div class="com-leyenda"><span><i class="l"></i>Tu promedio</span>${conBase && !isNaN(meta) ? '<span><i class="m"></i>Meta</span>' : ''}${conBase ? '<span><i class="b"></i>+0,15–0,25 kg/sem</span>' : ''}</div>`;
  if (!conBase) s += '<div class="meta" style="font-size:12px;margin-top:4px">Peso base pendiente (3 ene): la meta y la banda aparecen cuando esté en "Config alimentación".</div>';
  return s;
}
