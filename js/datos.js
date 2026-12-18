// Datos: configuración, caché local, cola de envíos sin conexión y comunicación con el Apps Script.

const K = { cfg: 'entreno.cfg', datos: 'entreno.datos', cola: 'entreno.cola', activa: 'entreno.activa', rechazados: 'entreno.rechazados' };

// En modo demo los datos van aparte para no mezclarlos con los del Sheet.
const claveDe = clave => clave === 'datos' && esDemo() ? 'entreno.demo' : (K[clave] || clave);

export function leer(clave, def = null) {
  try { const v = localStorage.getItem(claveDe(clave)); return v ? JSON.parse(v) : def; } catch { return def; }
}
export function guardar(clave, valor) {
  if (valor === null || valor === undefined) localStorage.removeItem(claveDe(clave));
  else localStorage.setItem(claveDe(clave), JSON.stringify(valor));
  if (clave === 'cola' || clave === 'rechazados') avisarCola();
}

// Avisa a la interfaz que cambió el estado de la cola (para el indicador de sincronización).
function avisarCola() {
  try { window.dispatchEvent(new Event('entreno-cola')); } catch {}
}

const LIMITE_MS = 20000; // tiempo máximo de espera por llamada al Apps Script

export const esDemo = () => new URLSearchParams(location.search).has('demo');
export const config = () => leer('cfg', {});
export const configurada = () => esDemo() || !!(config().url && config().token);

// Enlace de configuración: ...index.html#/config?u=<url>&t=<token>
export function configDesdeEnlace() {
  const h = location.hash;
  if (!h.startsWith('#/config?')) return false;
  const q = new URLSearchParams(h.slice('#/config?'.length));
  if (q.get('u') && q.get('t')) {
    guardar('cfg', { url: q.get('u'), token: q.get('t') });
    history.replaceState(null, '', location.pathname + location.search + '#/hoy');
    return true;
  }
  return false;
}

export const datos = () => leer('datos', null);

// El Apps Script respondió algo inutilizable (HTTP con error o una página que no es JSON).
// Es un problema de configuración, no del registro: el envío se queda en la cola y no se aparta.
export class ErrorServidor extends Error {
  constructor(detalle) {
    super('El Apps Script respondió con un error: ' + detalle);
    this.name = 'ErrorServidor';
  }
}
export const esErrorServidor = e => e instanceof ErrorServidor;

async function llamar(cuerpo) {
  const { url, token } = config();
  // Con señal débil una petición puede quedar colgada: se corta a los 20 s.
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const reloj = ctrl ? setTimeout(() => ctrl.abort(), LIMITE_MS) : null;
  let r, j;
  try {
    // text/plain evita la petición previa CORS que Apps Script no responde
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...cuerpo, token }),
      redirect: 'follow',
      signal: ctrl?.signal,
    });
    if (!r.ok) throw new ErrorServidor(`HTTP ${r.status}${r.status === 404 ? ' (revisa la URL del Apps Script)' : ''}`);
    const txt = await r.text();
    try { j = JSON.parse(txt); }
    catch {
      // Suele pasar cuando el script falla antes de responder o la implementación no es pública (devuelve una página HTML)
      throw new ErrorServidor('respuesta inesperada (no es JSON). Revisa que la implementación esté publicada con acceso "Cualquier persona"');
    }
    if (!j || typeof j !== 'object') throw new ErrorServidor('respuesta vacía');
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error('El Sheet tardó demasiado en responder');
    throw e;
  } finally { clearTimeout(reloj); }
  if (!j.ok) {
    // El servidor respondió pero no aceptó el envío: no es un problema de conexión
    const e = new Error(j.error || 'Error del servidor');
    e.rechazado = true;
    throw e;
  }
  return j;
}

// Envíos recientes (en memoria) para volver a aplicarlos si una lectura del Sheet
// empezó antes de que el servidor los registrara.
let secuencia = 0;
let recientes = [];          // { n, envio }
const lecturas = new Set();  // secuencia al iniciar cada lectura en curso

function podarRecientes() {
  const min = lecturas.size ? Math.min(...lecturas) : secuencia;
  recientes = recientes.filter(r => r.n > min);
}

export async function cargar() {
  if (esDemo()) {
    const hoy = hoyDemo();
    if (datos()?.demoSemana === lunesISO(hoy)) return datos();
    const r = await fetch('dev/ejemplo.json');
    if (!r.ok) throw new Error('No encontré dev/ejemplo.json (HTTP ' + r.status + ')');
    const d = moverDemo(await r.json(), hoy);
    guardar('datos', d);
    return d;
  }
  // Si el envío falla (sin conexión) igual se intenta leer; lo pendiente se vuelve a aplicar abajo.
  try { await sincronizar(); } catch {}
  const desde = secuencia;
  lecturas.add(desde);
  let j;
  try { j = await llamar({ tipo: 'leer' }); } finally { lecturas.delete(desde); }
  // Volver a aplicar lo que siga en cola y lo enviado mientras se leía,
  // para no "perder" registros o checks recién hechos.
  const d = j.datos;
  const cola = leer('cola', []);
  const enCola = new Set(cola.map(e => e.id));
  const otraVez = [...cola, ...recientes.filter(r => r.n > desde && !enCola.has(r.envio.id)).map(r => r.envio)];
  for (const e of otraVez) { try { aplicarLocal(d, e); } catch (err) { console.warn('No se pudo aplicar en local', err); } }
  podarRecientes();
  guardar('datos', d);
  return d;
}

/* ---------- Modo demo ---------- */
// dev/ejemplo.json trae fechas alrededor de "demoHoy". Se corren semanas enteras (para no cambiar el día
// de la semana) hasta la semana actual, y lo que quede en el futuro vuelve a estar pendiente.
const pad = n => String(n).padStart(2, '0');
const isoDe = x => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
const fechaDe = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const sumarDias = (s, n) => { const x = fechaDe(s); x.setDate(x.getDate() + n); return isoDe(x); };
const lunesISO = s => sumarDias(s, -((fechaDe(s).getDay() + 6) % 7));
// En modo demo se puede fijar el día con ?demo&hoy=AAAA-MM-DD (para capturas y pruebas). Fechas imposibles se ignoran.
export function ahora() {
  const q = new URLSearchParams(location.search).get('hoy');
  if (esDemo() && /^\d{4}-\d{2}-\d{2}$/.test(q || '') && isoDe(fechaDe(q)) === q) {
    const x = new Date(), f = fechaDe(q);
    f.setHours(x.getHours(), x.getMinutes(), x.getSeconds());
    return f;
  }
  return new Date();
}
const hoyDemo = () => isoDe(ahora());

export function moverDemo(d, hoy) {
  const ancla = d.demoHoy || hoy;
  const n = Math.round((fechaDe(lunesISO(hoy)) - fechaDe(lunesISO(ancla))) / 864e5);
  const mover = f => (f && /^\d{4}-\d{2}-\d{2}/.test(f) ? sumarDias(f.slice(0, 10), n) + f.slice(10) : f);
  const al = d.alimentacion;
  for (const s of d.sesiones || []) {
    s.Fecha = mover(s.Fecha);
    if (s.Fecha >= hoy) { s.Estado = ''; s['Dolor rodilla (0–10)'] = ''; }
  }
  d.registro = (d.registro || []).map(r => ({ ...r, fecha: mover(r.fecha) })).filter(r => r.fecha < hoy);
  d.composicion = (d.composicion || []).map(r => ({ ...r, Fecha: mover(r.Fecha) })).filter(r => r.Fecha <= hoy);
  if (al) {
    for (const p of al.plan || []) p.Fecha = mover(p.Fecha);
    al.registro = (al.registro || []).map(r => ({ ...r, Fecha: mover(r.Fecha), Actualizado: mover(r.Actualizado) })).filter(r => r.Fecha < hoy || (r.Fecha === hoy && r.Comida === 'Desayuno'));
  }
  d.leido = mover(d.leido);
  d.demoSemana = lunesISO(hoy);
  return d;
}

// Guarda un envío: se aplica de inmediato en el teléfono y se manda cuando haya conexión.
export async function enviar(envio) {
  envio.id = envio.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  // Primero se encola (para no perderlo aunque falle lo demás) y después se aplica en local.
  // Todo esto ocurre antes del primer await: quien llame puede seguir sin esperar a la red.
  if (!esDemo()) {
    recientes.push({ n: ++secuencia, envio });
    const cola = leer('cola', []);
    cola.push(envio);
    guardar('cola', cola);
  }
  const d = datos();
  if (d) {
    try { aplicarLocal(d, envio); guardar('datos', d); }
    catch (e) { console.warn('No se pudo aplicar en local', e); }
  }
  if (esDemo()) return { enviado: true };
  try { await sincronizar(); }
  catch (e) { return esErrorServidor(e) ? { enviado: false, error: e.message } : { enviado: false }; }
  const r = rechazados().find(x => x.envio.id === envio.id);
  if (!r) return { enviado: true };
  // El cambio local no llegó al Sheet: se vuelve a leer para no mostrar algo que no se guardó.
  try { await cargar(); } catch {}
  return { enviado: false, rechazado: r.error };
}

// Mensaje para el usuario cuando un envío no llegó al Sheet.
export const avisoNoEnviado = res => res.rechazado
  ? 'El Sheet rechazó el registro: ' + res.rechazado + '. Revísalo en Más.'
  : res.error
    ? `⚠️ ${res.error}. Quedó guardado en el teléfono y se reintentará; revisa la conexión en Más.`
    : 'Sin conexión: se enviará cuando vuelva internet.';

let sincronizando = null;
export function sincronizar() {
  if (esDemo() || !configurada()) return Promise.resolve();
  if (sincronizando) return sincronizando;
  sincronizando = (async () => {
    let cola = leer('cola', []);
    while (cola.length) {
      const envio = cola[0];
      let j = null;
      try {
        j = await llamar(envio);
      } catch (e) {
        // Sin conexión: se deja en cola y se reintenta más tarde.
        // Rechazado por el Sheet: se aparta para no bloquear el resto.
        if (!e.rechazado) { programarReintento(); throw e; }
        apartar(envio, e.message);
      }
      cola = leer('cola', []).filter(x => x.id !== envio.id);
      guardar('cola', cola);
      if (j && j.datos && !cola.length) guardar('datos', j.datos);
    }
    espera = 0;
  })().finally(() => { sincronizando = null; });
  return sincronizando;
}

// Reintento automático con espera creciente (30 s, 1, 2, 4… hasta 10 min) mientras haya cola.
// En iOS el evento 'online' casi nunca llega, así que no basta con esperarlo.
let espera = 0, reintento = null;
function programarReintento() {
  if (reintento || typeof setTimeout === 'undefined') return;
  espera = Math.min(espera ? espera * 2 : 30000, 600000);
  reintento = setTimeout(() => {
    reintento = null;
    if (pendientes()) sincronizar().catch(() => {});
  }, espera);
}
export const pendientes = () => leer('cola', []).length;

// Envíos que el Sheet rechazó: se guardan aparte para que el usuario los vea y descarte.
export const rechazados = () => leer('rechazados', []);
function apartar(envio, error) {
  const lista = rechazados().filter(x => x.envio.id !== envio.id);
  lista.push({ envio, error, fecha: new Date().toISOString() });
  guardar('rechazados', lista.slice(-20));
  recientes = recientes.filter(r => r.envio.id !== envio.id);
}
export function descartarRechazados() { guardar('rechazados', null); }
// Vuelve a poner en cola los rechazados (por ejemplo, después de corregir el Sheet).
export function reintentarRechazados() {
  const r = rechazados();
  if (!r.length) return Promise.resolve();
  guardar('cola', [...leer('cola', []), ...r.map(x => x.envio)]);
  guardar('rechazados', null);
  return sincronizar();
}

function aplicarLocal(d, e) {
  if (e.tipo === 'sesion') {
    d.sesiones = d.sesiones || [];
    d.registro = d.registro || [];
    const s = d.sesiones.find(x => x.Fecha === e.fecha && x['Tipo de sesión'] === e.sesion);
    if (s) {
      if (e.estado) s.Estado = e.estado;
      const kDolor = Object.keys(s).find(k => k.startsWith('Dolor')) || 'Dolor rodilla (0–10)';
      if (e.dolor !== null && e.dolor !== undefined && e.dolor !== '') s[kDolor] = String(e.dolor);
    }
    const ya = d.registro.some(r => r._id === e.id);
    if (!ya) for (const x of e.series || []) d.registro.push({ fecha: e.fecha, sesion: e.sesion, ...x, _id: e.id });
  } else if (e.tipo === 'comida') {
    const al = d.alimentacion = d.alimentacion || { plan: [], opciones: [], config: {}, registro: [] };
    let r = al.registro.find(x => x.Fecha === e.fecha && x.Comida === e.comida);
    if (!r) { r = { Fecha: e.fecha, Comida: e.comida }; al.registro.push(r); }
    Object.assign(r, { 'Opción': e.opcion, Extra: e.extra, Kcal: String(e.kcal), 'Proteína (g)': String(e.prot), Hecho: e.hecho, Actualizado: new Date().toISOString().slice(0, 16).replace('T', ' ') });
  } else if (e.tipo === 'evaluacion') {
    const m = d.evaluacion = d.evaluacion?.length ? d.evaluacion : [['Prueba', 'Unidad']];
    let c = m[0].indexOf(e.columna);
    if (c < 0) { c = m[0].length; m.forEach((f, i) => { f[c] = i === 0 ? e.columna : ''; }); }
    for (const f of m.slice(1)) if (e.valores[f[0]] !== undefined) f[c] = e.valores[f[0]];
  }
}
