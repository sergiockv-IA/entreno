// Genera dev/ejemplo.json: datos inventados para el modo demostración (?demo).
// Uso: node dev/generar-ejemplo.mjs
// Las fechas quedan alrededor de DEMO_HOY; al abrir la demo, datos.js las corre a la semana actual.

import { writeFileSync } from 'node:fs';
import { leerRutina } from '../js/parser.js';

const DEMO_HOY = '2026-12-18'; // viernes
const INICIO = '2026-11-02';   // lunes: inicio del plan de 12 semanas
const FIN_SESIONES = '2027-01-10';
const FIN_PLAN = '2027-01-24';

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const aFecha = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const sumar = (s, n) => { const x = aFecha(s); x.setDate(x.getDate() + n); return iso(x); };
const diaSem = s => aFecha(s).getDay(); // 0 = domingo
const semanaN = s => Math.floor((aFecha(s) - aFecha(INICIO)) / (7 * 864e5)); // 0, 1, 2…
const dias = (a, b) => { const r = []; for (let f = a; f <= b; f = sumar(f, 1)) r.push(f); return r; };

// Pseudoaleatorio fijo para que el archivo salga igual cada vez
let semilla = 7;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);

/* ================= Rutinas ================= */

const RUTINAS = {
  'Fuerza piernas': `Calentamiento (8 min): bicicleta suave, movilidad de cadera y 2 × 10 sentadillas sin peso.
1. Pareja 1 (4 series, alternando, 90 s de descanso):
- Sentadilla búlgara con mochila 8–10/lado
- Puente de glúteo a 1 pierna 12–15/lado
2. Pareja 2 (3 series, alternando, 60 s de descanso):
- Peso muerto rumano a 1 pierna con mochila 10–12/lado
- Talones a 1 pierna 15–20/lado
3. Core (2 rondas, 45 s de descanso):
- Plancha lateral 30 s/lado
- Dead bug 10/lado
4. Hollow hold (barquito): 2 × 40 s
Rodilla: si el dolor pasa de 3/10, baja la profundidad de la búlgara.`,

  Calistenia: `Calentamiento (5 min): círculos de hombros, colgado activo 2 × 20 s y 10 flexiones suaves.
1. Tirón y empuje (4 series, alternando, 90 s de descanso):
- Dominadas estrictas 4–6 (si en la última serie te sobran 2, súbele a 6)
- Flexiones con pies elevados 10–15
2. Accesorios (3 series, 60 s de descanso):
- Remo invertido en barra baja 10–12
- Fondos en paralelas 8–12
3. Finisher (8 min, 30 s de trabajo / 30 s de descanso):
- Burpees sin salto
- Escaladores`,

  Running: `Calentamiento: 10 min caminando rápido y movilidad de tobillos.
1. Intervalos: 8 × (2 min trote suave + 1 min caminata)
2. Vuelta a la calma: 5 min caminando y estiramiento de gemelos.
Ritmo conversacional: si no puedes hablar, baja el ritmo.`,

  'Krav Maga': `Clase en la academia
- Guardia y desplazamientos
- Defensas contra agarres
- Combinaciones en saco (3 rondas de 2 min)
- Estiramiento al final`,

  'Movilidad (opcional)': `Rutina corta en casa
- Gato-vaca 10
- Estiramiento de psoas 40 s/lado
- Rotaciones torácicas 10/lado
- Sentadilla profunda sostenida 60 s`,

  Cardio: `Caminata con carga
1. Caminata (60 min): con la mochila de 8 kg, ritmo constante, terreno con subidas.
Lleva agua y la merienda extra.`,
};

const PLAN_SEMANA = { // por día de la semana (1 = lunes)
  1: ['Fuerza piernas', '50 min', 'Casa'],
  2: ['Running', '35 min', 'Parque'],
  3: ['Calistenia', '45 min', 'Parque'],
  4: ['Krav Maga', '1 h', 'Academia'],
  5: ['Fuerza piernas', '50 min', 'Casa'],
  6: ['Movilidad (opcional)', '20 min', 'Casa'],
  0: ['Cardio', '1 h', 'Cerro'],
};

/* ================= Sesiones y registro ================= */

const sesiones = [];
const registro = [];
// Sesiones que no se hicieron completas (fechas antes de DEMO_HOY)
const SALTADAS = { '2026-11-25': 'Saltado', '2026-12-02': 'Parcial', '2026-12-12': 'Saltado' };
const NOTAS = {
  '2026-11-08': 'Garmin: 6,2 km · 1 h 04 min · FC media 118.',
  '2026-12-06': 'Garmin: 6,8 km · 1 h 01 min · FC media 121. Subida del cerro sin parar.',
  '2026-12-11': 'Me sentí fuerte. La búlgara ya no molesta la rodilla.',
  '2026-12-13': 'Garmin: 7,1 km · 1 h 02 min · FC media 119.',
};

for (const f of dias(INICIO, FIN_SESIONES)) {
  const [t, tiempo, lugar] = PLAN_SEMANA[diaSem(f)];
  const pasada = f < DEMO_HOY;
  let estado = '';
  if (pasada) {
    estado = SALTADAS[f] || 'Hecho';
    if (t === 'Movilidad (opcional)') estado = semanaN(f) % 2 ? 'Hecho' : '';
  }
  const sem = semanaN(f);
  // Dolor de rodilla: baja con las semanas
  const dolor = pasada && ['Hecho', 'Parcial'].includes(estado)
    ? String(Math.max(0, Math.round((3.5 - sem * 0.45 + azar() * 1.2) * 2) / 2)) : '';
  sesiones.push({
    Fecha: f, 'Tipo de sesión': t, 'Tiempo aprox': tiempo, Lugar: lugar,
    Rutina: RUTINAS[t], Estado: estado, 'Dolor rodilla (0–10)': dolor, Notas: NOTAS[f] || '',
  });
  if (!pasada || !['Hecho', 'Parcial'].includes(estado)) continue;

  // Series registradas: progresan semana a semana
  const r = leerRutina(RUTINAS[t]);
  const id = 'demo' + f.replace(/-/g, '');
  r.bloques.forEach((b, bi) => {
    if (estado === 'Parcial' && bi > 1) return;
    const nb = (b.numero ? b.numero + '. ' : '') + b.nombre;
    if (b.tipo === 'series') b.ejercicios.forEach(e => {
      const n = b.params.series || 1;
      for (let k = 1; k <= n; k++) for (const l of (e.porLado ? ['Izq', 'Der'] : [''])) {
        let reps = '';
        if (e.min != null) {
          const avance = Math.min(1, sem / 6);
          let v = e.min + (e.max - e.min) * avance - (k - 1) * 0.6 + (l === 'Izq' ? -0.4 : 0);
          if (e.porTiempo) v = e.min + sem * 2 - (k - 1) * 2;
          reps = String(Math.max(1, Math.round(v)));
        }
        const peso = e.conPeso ? String(8 + Math.floor(sem / 2)) : '';
        registro.push({ fecha: f, sesion: t, bloque: nb, ejercicio: e.nombre, serie: k, lado: l, reps, peso, _id: id });
      }
    });
    if (b.tipo === 'intervalos' && b.params.intervalos) {
      registro.push({ fecha: f, sesion: t, bloque: nb, ejercicio: `Intervalos ${b.params.trabajo}/${b.params.pausa} (completados)`, serie: 1, lado: '', reps: String(Math.min(b.params.intervalos, 5 + Math.floor(sem / 2))), peso: '', _id: id });
    }
  });
}

/* ================= Composición corporal ================= */

const composicion = [];
for (let f = sumar(INICIO, 5), i = 0; f <= DEMO_HOY; f = sumar(f, 7), i++) { // sábados
  const peso = 68 + i * 0.22 + (azar() - 0.5) * 0.3;
  composicion.push({
    Fecha: f,
    'Peso (kg)': peso.toFixed(1),
    'Grasa (%)': (17.8 - i * 0.12 + (azar() - 0.5) * 0.3).toFixed(1),
    'Masa muscular (kg)': (53.1 + i * 0.2).toFixed(1),
    'Masa magra (kg)': (55.9 + i * 0.21).toFixed(1),
    'Grasa visceral': i < 4 ? '7' : '6',
    'Tipo de cuerpo': 'Estándar',
    'Edad corporal': String(34 - Math.floor(i / 3)),
  });
}
// Pesaje extra a mitad de la última semana (martes)
{
  const u = composicion[composicion.length - 1];
  composicion.push({ ...u, Fecha: sumar(DEMO_HOY, -3), 'Peso (kg)': (+u['Peso (kg)'] + 0.2).toFixed(1), 'Grasa (%)': (+u['Grasa (%)'] - 0.1).toFixed(1) });
}

/* ================= Evaluación mensual ================= */

const evaluacion = [
  ['Prueba', 'Unidad', 'Noviembre', 'Diciembre', 'Enero'],
  ['Dominadas estrictas', 'reps', '4', '6', ''],
  ['Flexiones', 'reps', '22', '27', ''],
  ['Sentadilla búlgara', 'reps por lado', '12 izq - 14 der', '15 izq - 16 der', ''],
  ['Plancha', 's', '75', '95', ''],
  ['Salto largo', 'cm', '185', '192', ''],
  ['Trote continuo', 'min', '12', '18', ''],
];

const reglas = [
  'Si el dolor de rodilla pasa de 3/10, para el ejercicio y cámbialo por la versión sin peso.',
  'Doble progresión: cuando llegues al tope del rango en todas las series, sube 1 kg o pasa a la siguiente variante.',
  'Si te saltas una sesión, no la recuperes doble: sigue con la que toca.',
  'Duerme al menos 7 h antes de los días de fuerza.',
];

/* ================= Alimentación ================= */

const PLATOS = [
  'Pollo a la plancha con arroz y ensalada', 'Carne molida con papa y vegetales', 'Pescado al horno con puré de papa',
  'Pasta con atún y tomate', 'Pollo guisado con arroz y aguacate', 'Lentejas con arroz y huevo', 'Libre (comida fuera)',
];
const plan = dias(INICIO, FIN_PLAN).map(f => ({
  Fecha: f,
  Semana: semanaN(f) % 2 ? 'B' : 'A',
  'Plato del día': PLATOS[(diaSem(f) + 6 + (semanaN(f) % 2) * 3) % 7],
  Notas: diaSem(f) === 0 ? 'Prepara las proteínas de la semana.' : '',
}));

const opciones = [
  { Tipo: 'Desayuno', Nombre: 'Huevos con arepa', 'Descripción': '3 huevos revueltos, 1 arepa mediana y 1 fruta', Kcal: '560', 'Proteína (g)': '28', Activa: 'Sí' },
  { Tipo: 'Desayuno', Nombre: 'Avena con proteína', 'Descripción': '60 g de avena, 1 scoop de proteína, banano y mantequilla de maní', Kcal: '590', 'Proteína (g)': '35', Activa: 'Sí' },
  { Tipo: 'Desayuno', Nombre: 'Tostadas con queso', 'Descripción': '2 tostadas integrales, queso blanco, jamón de pavo y café con leche', Kcal: '520', 'Proteína (g)': '30', Activa: 'Sí' },
  { Tipo: 'Desayuno', Nombre: 'Panqueques', 'Descripción': 'Panqueques de avena y huevo con miel', Kcal: '540', 'Proteína (g)': '26', Activa: 'No' },
  { Tipo: 'Merienda', Nombre: 'Yogur griego', 'Descripción': '1 yogur griego con granola y fresas', Kcal: '300', 'Proteína (g)': '18', Activa: 'Sí' },
  { Tipo: 'Merienda', Nombre: 'Batido de proteína', 'Descripción': '1 scoop de proteína con leche y 1 banano', Kcal: '320', 'Proteína (g)': '30', Activa: 'Sí' },
  { Tipo: 'Merienda', Nombre: 'Sándwich de pavo', 'Descripción': 'Pan integral, pavo, queso y tomate', Kcal: '340', 'Proteína (g)': '22', Activa: 'Sí' },
  { Tipo: 'Merienda', Nombre: 'Frutos secos y fruta', 'Descripción': '30 g de maní o almendras y 1 manzana', Kcal: '280', 'Proteína (g)': '8', Activa: 'Sí' },
];

const config = {
  kcal_desayuno: '550', prot_desayuno: '30',
  kcal_merienda: '300', prot_merienda: '18',
  kcal_almuerzo: '750', prot_almuerzo: '45',
  kcal_cena: '600', prot_cena: '38',
  kcal_extra_entreno: '250',
  peso_base: '68,0', peso_meta: '70,5',
};

// Comidas registradas: los últimos 5 días completos y el desayuno de hoy
const regComida = [];
const opPor = tipo => opciones.filter(o => o.Tipo === tipo && o.Activa === 'Sí');
for (const f of dias(sumar(DEMO_HOY, -5), DEMO_HOY)) {
  const i = diaSem(f);
  const plato = plan.find(p => p.Fecha === f)['Plato del día'];
  const filas = [
    ['Desayuno', opPor('Desayuno')[i % 3]],
    ['Merienda 1', opPor('Merienda')[i % 4]],
    ['Almuerzo', { Nombre: plato, Kcal: config.kcal_almuerzo, 'Proteína (g)': config.prot_almuerzo }],
    ['Merienda 2', opPor('Merienda')[(i + 1) % 4]],
    ['Cena', { Nombre: `Lo del almuerzo: ${plato[0].toLowerCase() + plato.slice(1)}, porción ¾`, Kcal: config.kcal_cena, 'Proteína (g)': config.prot_cena }],
  ];
  for (const [comida, op] of f === DEMO_HOY ? filas.slice(0, 1) : filas) {
    regComida.push({ Fecha: f, Comida: comida, 'Opción': op.Nombre, Extra: '', Kcal: op.Kcal, 'Proteína (g)': op['Proteína (g)'], Hecho: 'Sí', Actualizado: `${f} 20:00` });
  }
}

const datos = {
  demoHoy: DEMO_HOY,
  leido: `${DEMO_HOY}T07:30:00`,
  sesiones, registro, composicion, evaluacion, reglas,
  alimentacion: { plan, opciones, config, registro: regComida },
};

writeFileSync(new URL('./ejemplo.json', import.meta.url), JSON.stringify(datos, null, 1) + '\n');
console.log(`ejemplo.json: ${sesiones.length} sesiones, ${registro.length} series, ${composicion.length} pesajes, ${plan.length} días de plan`);
