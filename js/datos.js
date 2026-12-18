// Datos: configuración, caché local, cola de envíos sin conexión y comunicación con el Apps Script.

const K = { cfg: 'entreno.cfg', datos: 'entreno.datos', cola: 'entreno.cola', activa: 'entreno.activa' };

export function leer(clave, def = null) {
  try { const v = localStorage.getItem(K[clave] || clave); return v ? JSON.parse(v) : def; } catch { return def; }
}
export function guardar(clave, valor) {
  if (valor === null || valor === undefined) localStorage.removeItem(K[clave] || clave);
  else localStorage.setItem(K[clave] || clave, JSON.stringify(valor));
}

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

// Error devuelto por el Apps Script (respondió, pero con error). Se distingue de la falta de conexión.
export class ErrorServidor extends Error {
  constructor(detalle) {
    super('El Apps Script respondió con un error: ' + detalle);
    this.name = 'ErrorServidor';
    this.detalle = detalle;
  }
}
export const esErrorServidor = e => e instanceof ErrorServidor;

async function llamar(cuerpo) {
  const { url, token } = config();
  // text/plain evita la petición previa CORS que Apps Script no responde
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...cuerpo, token }),
    redirect: 'follow',
  });
  if (!r.ok) throw new ErrorServidor(`HTTP ${r.status}${r.status === 404 ? ' (revisa la URL del Apps Script)' : ''}`);
  const txt = await r.text();
  let j;
  try { j = JSON.parse(txt); }
  catch {
    // Suele pasar cuando el script falla antes de responder o la implementación no es pública (devuelve una página HTML)
    throw new ErrorServidor('respuesta inesperada (no es JSON). Revisa que la implementación esté publicada con acceso "Cualquier persona".');
  }
  if (!j || !j.ok) throw new ErrorServidor((j && j.error) || 'error sin detalle');
  return j;
}

// Texto para el aviso tras un envío
export function mensajeEnvio(res, textoOk) {
  if (res.enviado) return textoOk;
  if (res.error) return `⚠️ ${res.error} Quedó guardado en el teléfono; puedes reintentar en Más › Conexión.`;
  return 'Sin conexión: se enviará cuando vuelva internet.';
}

export async function cargar() {
  if (esDemo()) {
    if (datos()) return datos();
    const r = await fetch('../dev/ejemplo.json');
    const d = await r.json();
    guardar('datos', d);
    return d;
  }
  await sincronizar();
  const j = await llamar({ tipo: 'leer' });
  // Volver a aplicar lo que siga en cola para no "perder" registros recién hechos
  const d = j.datos;
  for (const e of leer('cola', [])) aplicarLocal(d, e);
  guardar('datos', d);
  return d;
}

// Guarda un envío: se aplica de inmediato en el teléfono y se manda cuando haya conexión.
export async function enviar(envio) {
  envio.id = envio.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  const d = datos();
  if (d) { aplicarLocal(d, envio); guardar('datos', d); }
  if (esDemo()) return { enviado: true };
  const cola = leer('cola', []);
  cola.push(envio);
  guardar('cola', cola);
  try { await sincronizar(); return { enviado: true }; }
  catch (e) { return esErrorServidor(e) ? { enviado: false, error: e.message + '.' } : { enviado: false }; }
}

let sincronizando = null;
export function sincronizar() {
  if (esDemo() || !configurada()) return Promise.resolve();
  if (sincronizando) return sincronizando;
  sincronizando = (async () => {
    let cola = leer('cola', []);
    while (cola.length) {
      const j = await llamar(cola[0]);
      cola = leer('cola', []).slice(1);
      guardar('cola', cola);
      if (j.datos && !cola.length) guardar('datos', j.datos);
    }
  })().finally(() => { sincronizando = null; });
  return sincronizando;
}
export const pendientes = () => leer('cola', []).length;

function aplicarLocal(d, e) {
  if (e.tipo === 'sesion') {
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
    const m = d.evaluacion;
    let c = m[0].indexOf(e.columna);
    if (c < 0) { c = m[0].length; m.forEach((f, i) => { f[c] = i === 0 ? e.columna : ''; }); }
    for (const f of m.slice(1)) if (e.valores[f[0]] !== undefined) f[c] = e.valores[f[0]];
  }
}
