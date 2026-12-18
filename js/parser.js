// Convierte el texto de la columna "Rutina" en bloques y ejercicios.
// Contrato de formato: ver app/DISENO.md ("Formato de rutina").

const RE_BLOQUE_NUM = /^(\d+)\.\s*(.+)$/;

function numero(s) {
  return parseFloat(String(s).replace(',', '.'));
}

// "4–5", "12-15", "8" → {min, max}
function rango(txt) {
  const m = String(txt).match(/(\d+(?:[.,]\d+)?)\s*(?:[–-]\s*(\d+(?:[.,]\d+)?))?/);
  if (!m) return null;
  const min = numero(m[1]);
  const max = m[2] ? numero(m[2]) : min;
  return { min, max };
}

// Lee el paréntesis o el texto tras ":" de un encabezado de bloque.
function leerParametros(txt) {
  const p = { series: null, descanso: null, minutos: null, trabajo: null, pausa: null, amrap: false };
  if (!txt) return p;
  const s = txt.toLowerCase();
  let m = s.match(/(\d+)\s*(series|serie|rondas|ronda|vueltas|vuelta)\b/);
  if (m) p.series = parseInt(m[1], 10);
  m = s.match(/(\d+)\s*×/);
  if (!p.series && m) p.series = parseInt(m[1], 10);
  m = s.match(/(\d+)\s*s de trabajo\s*\/\s*(\d+)\s*s de descanso/);
  if (m) { p.trabajo = +m[1]; p.pausa = +m[2]; }
  m = s.match(/(\d+)(?:\s*[–-]\s*(\d+))?\s*s de descanso/);
  if (m && !p.trabajo) p.descanso = +(m[2] || m[1]);
  m = s.match(/(\d+)\s*min de descanso/);
  if (m) p.descanso = +m[1] * 60;
  if (p.descanso === null && !p.trabajo) {
    // "(2 series, alternando, 60 s)" o "45 s de descanso entre rondas"
    m = s.match(/(\d+)(?:\s*[–-]\s*(\d+))?\s*s\b(?!\s*\/)/);
    if (m && p.series) p.descanso = +(m[2] || m[1]);
  }
  m = s.match(/(\d+)\s*min\b(?! de descanso)/);
  if (m) p.minutos = +m[1];
  if (/tantas rondas|amrap/.test(s)) p.amrap = true;
  return p;
}

// "- Dominadas estrictas 4–5 (si en la última serie te sobran 2, súbele a 5)"
function leerEjercicio(linea) {
  let t = linea.replace(/^\s*-\s*/, '').trim();
  const original = t;
  let nota = '';
  // separar notas entre paréntesis
  t = t.replace(/\s*\(([^)]*)\)/g, (_, n) => { nota += (nota ? ' · ' : '') + n; return ''; }).trim();
  // separar texto tras ";" o ", solo..." como nota
  const corte = t.match(/^(.*?\d[^,;]*?)([,;]\s*(?:solo|rodilla|si)\b.*)$/i);
  if (corte) { nota += (nota ? ' · ' : '') + corte[2].replace(/^[,;]\s*/, ''); t = corte[1].trim(); }

  let nombre = t, objetivo = '', min = null, max = null;
  const porLado = /\/\s*lado/.test(t);
  let porTiempo = false;

  // Caso "Flexiones con pies elevados: tu máximo menos 2"
  const dosPuntos = t.indexOf(':');
  if (dosPuntos > 0) {
    nombre = t.slice(0, dosPuntos).trim();
    objetivo = t.slice(dosPuntos + 1).trim();
    const r = rango(objetivo.replace(/menos\s*\d+/, ''));
    if (r && !/máximo/.test(objetivo)) { min = r.min; max = r.max; }
  } else {
    // Número al inicio: "6 burpees sin salto"
    let m = t.match(/^(\d+(?:\s*[–-]\s*\d+)?)\s+(.+)$/);
    if (m) {
      const r = rango(m[1]); min = r.min; max = r.max;
      nombre = m[2]; objetivo = m[1];
    } else {
      // Último número del texto es el objetivo: "... bajando en 3 s 10/lado"
      const re = /(\d+(?:[.,]\d+)?(?:\s*[–-]\s*\d+(?:[.,]\d+)?)?)(\s*s\b)?(\s*\/\s*lado)?/g;
      let ult = null, x;
      while ((x = re.exec(t)) !== null) ult = x;
      if (ult && ult.index + ult[0].length >= t.replace(/\s+$/, '').length - 1) {
        const r = rango(ult[1]); min = r.min; max = r.max;
        porTiempo = !!ult[2];
        objetivo = ult[0].trim();
        nombre = t.slice(0, ult.index).replace(/[,\s]+$/, '').trim();
        // "Plancha lateral elevando la pierna 30 s/lado" ok; "Dominadas estrictas 4" ok
      }
    }
  }
  if (/\b\d+\s*s\b/.test(objetivo)) porTiempo = true;
  nombre = nombre.replace(/\s*\/\s*lado/, '');
  if (nombre) nombre = nombre[0].toUpperCase() + nombre.slice(1);

  return {
    texto: original,
    nombre: nombre || original,
    objetivo: objetivo.replace(/\s*\/\s*lado/, '').trim(),
    min, max, porLado, porTiempo,
    conPeso: /mochila|chaleco|peso/i.test(original),
    nota,
    clave: claveEjercicio(nombre || original),
  };
}

// Agrupa variantes del mismo ejercicio entre meses: "Sentadilla búlgara con mochila" ≈ "Sentadilla búlgara con la mochila más pesada"
function claveEjercicio(nombre) {
  return nombre.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\/\s*lado/g, '')
    .split(/\s+con\s+(?:la\s+|el\s+)?(?:mochila|chaleco)|,|\(/)[0]
    .replace(/\s+/g, ' ').trim();
}

function tipoBloque(nombre, params, ejercicios) {
  const n = nombre.toLowerCase();
  if (/finisher/.test(n)) {
    if (params.trabajo) return 'intervalos';
    if (params.amrap) return 'amrap';
    if (params.series) return 'series';
    // "Finisher (10 min):" con lista y sin más datos: temporizador de 10 min contando rondas
    if (ejercicios.length && params.minutos) return 'amrap';
    return ejercicios.length ? 'lista' : 'texto';
  }
  // "AMRAP (12 min):" / "Circuito (tantas rondas como puedas en 15 min):" con lista
  if (params.amrap && params.minutos && ejercicios.length && !params.series && !params.trabajo) return 'amrap';
  if (ejercicios.length && params.series) return 'series';
  if (ejercicios.length) return 'lista';
  if (params.series) return 'series';
  return 'texto';
}

export function leerRutina(texto) {
  const lineas = String(texto || '').split(/\r?\n/).map(l => l.replace(/\s+$/, ''));
  const intro = [];
  const bloques = [];
  let actual = null;

  const cerrar = () => { if (actual) { finalizar(actual); bloques.push(actual); actual = null; } };

  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i].trim();
    if (!l) continue;
    if (l.startsWith('- ')) {
      if (!actual) {
        // viñetas sin encabezado (Krav Maga, caminatas): bloque de lista
        const titulo = intro.length ? intro.pop() : 'Indicaciones';
        actual = nuevoBloque(titulo);
      }
      actual.lineas.push(l);
      continue;
    }
    const mNum = l.match(RE_BLOQUE_NUM);
    const sigEsLista = (lineas[i + 1] || '').trim().startsWith('- ');
    if (mNum || (sigEsLista && /:$|:\s/.test(l))) {
      cerrar();
      actual = nuevoBloque(mNum ? mNum[2] : l, mNum ? +mNum[1] : null);
      continue;
    }
    if (actual) { actual.notas.push(l); cerrar(); }
    else intro.push(l);
  }
  cerrar();
  return { intro, bloques };
}

function nuevoBloque(encabezado, numeroBloque = null) {
  // "Pareja 1 (4 series, alternando, 90 s de descanso):"  |  "Hollow hold (barquito): 2 × 40 s"  |  "Calentamiento (5 min): texto"
  let nombre = encabezado, params = '', detalle = '';
  const m = encabezado.match(/^([^(:]+?)\s*(?:\(([^)]*)\))?\s*:\s*(.*)$/);
  if (m) { nombre = m[1].trim(); params = m[2] || ''; detalle = m[3] || ''; }
  else {
    const m2 = encabezado.match(/^([^(]+?)\s*\(([^)]*)\)\s*$/);
    if (m2) { nombre = m2[1].trim(); params = m2[2]; }
  }
  return { numero: numeroBloque, nombre, encabezado, paramsTexto: params, detalle, lineas: [], notas: [] };
}

function finalizar(b) {
  const p = leerParametros(b.paramsTexto);
  // "Circuito sin equipo: 5 rondas, 1 min de descanso entre rondas"
  if (b.detalle && b.lineas.length) Object.assign(p, Object.fromEntries(Object.entries(leerParametros(b.detalle)).filter(([, v]) => v)));
  // Bloque de una línea solo si el detalle empieza con "N × número": "3 × 40 s", "3 × 15–20/lado".
  // "8 × (2 min trote + 1 min caminata)" o "colgado activo 2 × 30 s, ..." quedan como texto.
  const unaLinea = !b.lineas.length && b.detalle && b.detalle.match(/^\s*(\d+)\s*×\s*\d/);
  if (!b.lineas.length) { p.series = unaLinea ? +unaLinea[1] : null; p.descanso = unaLinea ? p.descanso : null; }
  // "Finisher AMRAP (10 min):": el AMRAP puede venir en el nombre y no en el paréntesis
  if (/\bamrap\b|tantas rondas/i.test(b.nombre)) {
    p.amrap = true;
    if (!p.minutos) p.minutos = leerParametros(b.nombre).minutos; // "Finisher AMRAP 10 min:"
  }
  b.params = p;
  b.ejercicios = b.lineas.map(leerEjercicio);
  b.tipo = tipoBloque(b.nombre, p, b.ejercicios);

  // Bloque de una línea con series: "Hollow hold (barquito): 2 × 40 s" / "Talones a 1 pierna con mochila: 3 × 15–20/lado"
  if (unaLinea) {
    const resto = b.detalle.replace(/^\s*\d+\s*×\s*/, '');
    const ej = leerEjercicio('- ' + b.nombre + ' ' + resto);
    ej.nombre = b.nombre; ej.clave = claveEjercicio(b.nombre);
    b.ejercicios = [ej];
  }
  if (b.tipo === 'intervalos' && p.minutos && p.trabajo) {
    p.intervalos = Math.round((p.minutos * 60) / (p.trabajo + p.pausa));
  }
  delete b.lineas;
}

export function esSesionRegistrable(rutina) {
  return rutina.bloques.some(b => ['series', 'intervalos', 'amrap'].includes(b.tipo));
}

export const _interno = { leerEjercicio, leerParametros, claveEjercicio, rango };
