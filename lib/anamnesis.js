// Anamnesis nutricional (fichas de la Lic. Taís Löwe: Registro, Rutina a diario, Preferencias, Histórico de salud).
// Un único esquema define las preguntas: el portal las dibuja, el servidor las valida y el panel y la ficha
// imprimible las muestran. Para agregar o quitar una pregunta alcanza con editar este archivo.
//
// Tipos: text, textarea, time, number, choice (una opción), multi (varias, con "Otro" opcional),
//        yesno (con detalle si responde "Sí"), scale (0 a 10), recall (recordatorio de 24 h), meds (tabla de medicación).
// showIf: { field, in: [...] } muestra la pregunta solo si otra tiene alguno de esos valores.

const o = (pairs) => pairs.map(([id, label]) => ({ id, label }));

const SECTIONS = [
  {
    id: 'registro', step: 'objetivo', title: 'Registro nutricional',
    fields: [
      { id: 'focus', type: 'multi', label: '¿Querés trabajar además alguno de estos temas?', optional: true, other: true,
        options: o([['reeducacion', 'Reeducación alimentaria'], ['salud', 'Mejorar mi salud'], ['afecciones', 'Manejo de una afección clínica'], ['aumento_peso', 'Aumentar de peso'], ['embarazo', 'Embarazo o fertilidad']]) },
      { id: 'readiness', type: 'scale', min: 1, max: 10, label: 'Del 1 al 10, ¿qué tan preparada/o te sentís para cambiar tus hábitos?' },
      { id: 'challenges', type: 'multi', label: '¿Cuál es tu principal desafío en este momento?', other: true,
        options: o([['organizacion', 'Falta de organización'], ['tiempo', 'Falta de tiempo'], ['ansiedad', 'Ansiedad'], ['dulces', 'Antojos de dulces'], ['comer_fuera', 'Comer fuera'], ['constancia', 'Falta de constancia'], ['cocinar', 'Dificultad para cocinar']]) },
    ],
  },
  {
    id: 'peso', step: 'datos', title: 'Historial de peso', collapsible: true, hint: 'Opcional, pero me ayuda mucho a entender tu historia.',
    fields: [
      { id: 'usualWeight', type: 'number', unit: 'kg', min: 30, max: 300, label: 'Peso habitual', optional: true },
      { id: 'maxAdultWeight', type: 'number', unit: 'kg', min: 30, max: 300, label: 'Mayor peso en la vida adulta', optional: true },
      { id: 'minAdultWeight', type: 'number', unit: 'kg', min: 30, max: 300, label: 'Menor peso en la vida adulta', optional: true },
      { id: 'recentChange', type: 'choice', label: '¿Cambió tu peso en los últimos meses?', optional: true,
        options: o([['no', 'No'], ['aumento', 'Aumenté'], ['perdida', 'Bajé']]) },
      { id: 'changeKg', type: 'number', unit: 'kg', min: 1, max: 80, label: '¿Cuántos kilos?', optional: true, showIf: { field: 'recentChange', in: ['aumento', 'perdida'] } },
      { id: 'changeMonths', type: 'number', unit: 'meses', min: 1, max: 60, label: '¿En cuántos meses?', optional: true, showIf: { field: 'recentChange', in: ['aumento', 'perdida'] } },
      { id: 'changeIntentional', type: 'choice', label: '¿Fue intencional?', optional: true, options: o([['si', 'Sí'], ['no', 'No']]), showIf: { field: 'recentChange', in: ['aumento', 'perdida'] } },
    ],
  },
  {
    id: 'rutina', step: 'rutina', title: 'Rutina a diario',
    fields: [
      { id: 'wakeTime', type: 'time', label: '¿A qué hora te despertás?', half: true },
      { id: 'bedTime', type: 'time', label: '¿A qué hora te acostás?', half: true },
      { id: 'workHours', type: 'text', label: 'Horario de trabajo o estudio', placeholder: 'Ej.: lunes a viernes de 9 a 18 h', optional: true, max: 120 },
      { id: 'workFormat', type: 'choice', label: '¿En qué formato trabajás?', optional: true,
        options: o([['presencial', 'Presencial'], ['remoto', 'Remoto'], ['hibrido', 'Híbrido'], ['turnos', 'Por turnos'], ['no_aplica', 'No aplica']]) },
      { id: 'whoCooks', type: 'multi', label: '¿Quién prepara tus comidas?', optional: true,
        options: o([['yo', 'Yo'], ['familiar', 'Un familiar'], ['restaurante', 'Restaurante / comida comprada'], ['delivery', 'Delivery o viandas']]) },
      { id: 'workFridge', type: 'choice', label: '¿Tenés heladera y microondas en el trabajo?', optional: true,
        options: o([['si', 'Sí'], ['no', 'No'], ['no_aplica', 'No aplica']]) },
      { id: 'sleepQuality', type: 'choice', label: 'Calidad del sueño', optional: true,
        options: o([['mala', 'Mala'], ['regular', 'Regular'], ['buena', 'Buena'], ['excelente', 'Excelente']]) },
      { id: 'rested', type: 'choice', label: '¿Te despertás descansada/o?', optional: true,
        options: o([['nunca', 'Nunca'], ['a_veces', 'A veces'], ['a_menudo', 'A menudo'], ['siempre', 'Siempre']]) },
      { id: 'emotionalEating', type: 'choice', label: '¿Notás que el estrés o las emociones interfieren con lo que comés?', optional: true,
        options: o([['no', 'No'], ['a_veces', 'A veces'], ['a_menudo', 'A menudo'], ['siempre', 'Siempre']]) },
      { id: 'eatWithoutHunger', type: 'multi', label: '¿En qué situaciones solés comer aunque no tengas hambre?', optional: true, other: true,
        options: o([['ansiedad', 'Ansiedad'], ['tristeza', 'Tristeza'], ['estres', 'Estrés'], ['aburrimiento', 'Aburrimiento'], ['cansancio', 'Cansancio'], ['celebracion', 'Celebración']]) },
    ],
  },
  {
    id: 'organizacion', step: 'alimentacion', title: 'Organización de las comidas',
    fields: [
      { id: 'skipMeals', type: 'choice', label: '¿Solés saltearte comidas?', optional: true, options: o([['no', 'No'], ['a_veces', 'A veces'], ['seguido', 'Seguido']]) },
      { id: 'hungerPeriod', type: 'choice', label: '¿En qué momento del día sentís más hambre?', optional: true,
        options: o([['manana', 'Mañana'], ['mediodia', 'Mediodía'], ['tarde', 'Tarde'], ['noche', 'Noche']]) },
      { id: 'difficulties', type: 'multi', label: 'Principales dificultades con la alimentación', optional: true, other: true,
        options: o([['dulces', 'Dulces'], ['fritos', 'Comida frita'], ['gaseosas', 'Gaseosas'], ['pan_pastas', 'Pan y pastas'], ['porciones', 'Porciones grandes'], ['nocturnas', 'Comer de noche'], ['fines_semana', 'Fines de semana'], ['planificacion', 'Falta de planificación']]) },
    ],
  },
  {
    id: 'preferencias', step: 'alimentacion', title: 'Preferencias',
    fields: [
      { id: 'favoriteMeals', type: 'textarea', label: 'Comidas favoritas', optional: true, max: 400, placeholder: 'Ej.: milanesas con puré, ensalada César, pastas con salsa…' },
      { id: 'mustInclude', type: 'text', label: 'Alimentos que querés o necesitás incluir en tu plan', optional: true, max: 200, placeholder: 'Ej.: mate, frutos secos, pan integral…' },
    ],
  },
  {
    id: 'recordatorio', step: 'alimentacion', title: 'Recordatorio de 24 horas', collapsible: true,
    hint: 'Contame qué comiste y tomaste ayer, con cantidades aproximadas. Es opcional y me ayuda a ajustar el plan a tu realidad.',
    fields: [
      { id: 'recall24', type: 'recall', label: 'Lo que comiste ayer', optional: true,
        rows: o([['desayuno', 'Desayuno'], ['media_manana', 'Media mañana'], ['almuerzo', 'Almuerzo'], ['merienda', 'Merienda'], ['cena', 'Cena'], ['otros', 'Picoteos / otros']]) },
      { id: 'recallUsual', type: 'choice', label: '¿Representa tu rutina habitual?', optional: true, options: o([['si', 'Sí'], ['no', 'No']]) },
      { id: 'recallDiff', type: 'text', label: '¿Qué suele ser diferente?', optional: true, max: 200, showIf: { field: 'recallUsual', in: ['no'] } },
      { id: 'weekends', type: 'textarea', label: '¿Cómo comés los fines de semana?', optional: true, max: 400 },
    ],
  },
  {
    id: 'salud', step: 'salud', title: 'Histórico de salud',
    fields: [
      { id: 'medicalSupervision', type: 'yesno', label: '¿Estás bajo supervisión médica?', detail: '¿Por qué motivo?' },
      { id: 'surgeries', type: 'yesno', label: '¿Tuviste cirugías mayores o internaciones?', detail: '¿Cuáles y cuándo?' },
      { id: 'familyHistory', type: 'yesno', label: '¿Tenés antecedentes familiares de alguna enfermedad?', detail: 'Ej.: diabetes, hipertensión, colesterol, celiaquía…' },
      { id: 'meds', type: 'meds', label: '¿Tomás medicamentos regularmente?' },
      { id: 'supplements', type: 'yesno', label: '¿Usás vitaminas, suplementos o productos naturales?', detail: '¿Cuáles?' },
      { id: 'symptoms', type: 'multi', label: 'Síntomas que se presentan con frecuencia', optional: true,
        options: o([['reflujo', 'Acidez o reflujo'], ['gases', 'Gases'], ['hinchazon', 'Hinchazón abdominal'], ['dolor_abdominal', 'Dolor abdominal'], ['estrenimiento', 'Estreñimiento'], ['diarrea', 'Diarrea'], ['nauseas', 'Náuseas'], ['fatiga', 'Fatiga excesiva'], ['caida_cabello', 'Caída del cabello'], ['unas', 'Uñas débiles'], ['cefalea', 'Dolor de cabeza'], ['mareos', 'Mareos'], ['calambres', 'Calambres']]) },
      { id: 'bowel', type: 'choice', label: 'Frecuencia de las deposiciones', optional: true,
        options: o([['mas_1', 'Más de una vez al día'], ['1_dia', 'Una vez al día'], ['alternos', 'Día por medio'], ['menos_3', 'Menos de 3 veces por semana']]) },
    ],
  },
  {
    id: 'contacto', step: 'contacto', title: 'Datos de contacto',
    fields: [
      { id: 'emergencyContact', type: 'text', label: 'Contacto de emergencia', optional: true, max: 120, placeholder: 'Nombre y teléfono' },
      { id: 'howFound', type: 'choice', label: '¿Cómo me conociste?', optional: true, other: true,
        options: o([['instagram', 'Instagram'], ['referencia', 'Recomendación'], ['google', 'Google'], ['evento', 'Evento']]) },
    ],
  },
];

const FIELDS = SECTIONS.flatMap((s) => s.fields);
const byId = Object.fromEntries(FIELDS.map((f) => [f.id, f]));

// ---------------------------------------------------------------- Validación
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ids = (f) => f.options.map((x) => x.id);

function sanitize(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const f of FIELDS) {
    const v = src[f.id];
    if (v == null || v === '') continue;
    let val;
    switch (f.type) {
      case 'text': case 'textarea': val = str(v, f.max || (f.type === 'textarea' ? 600 : 200)); break;
      case 'time': val = /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : ''; break;
      case 'number': { const n = Number(v); val = Number.isFinite(n) && n >= f.min && n <= f.max ? Math.round(n * 10) / 10 : ''; break; }
      case 'scale': { const n = Math.round(Number(v)); val = n >= (f.min ?? 0) && n <= (f.max ?? 10) ? n : ''; break; }
      case 'choice': val = ids(f).includes(v) || (f.other && v === 'otro') ? v : ''; break;
      case 'multi': val = Array.isArray(v) ? [...new Set(v.filter((x) => ids(f).includes(x) || (f.other && x === 'otro')))] : []; if (!val.length) val = ''; break;
      case 'yesno':
        if (v && (v.answer === 'si' || v.answer === 'no')) val = { answer: v.answer, detail: v.answer === 'si' ? str(v.detail, 300) : '' };
        break;
      case 'recall':
        if (v && typeof v === 'object') {
          val = {};
          for (const r of f.rows) {
            const row = v[r.id] || {};
            const food = str(row.food, 240), amount = str(row.amount, 80);
            if (food || amount) val[r.id] = { food, amount };
          }
          if (!Object.keys(val).length) val = '';
        }
        break;
      case 'meds':
        if (v && (v.answer === 'si' || v.answer === 'no')) {
          const rows = v.answer === 'si' && Array.isArray(v.rows) ? v.rows.slice(0, 8)
            .map((r) => ({ name: str(r && r.name, 80), dose: str(r && r.dose, 60), reason: str(r && r.reason, 100) }))
            .filter((r) => r.name) : [];
          val = { answer: v.answer, rows };
        }
        break;
    }
    if (val === '' || val == null) continue;
    out[f.id] = val;
    if (f.other && (val === 'otro' || (Array.isArray(val) && val.includes('otro')))) {
      const t = str(src[f.id + 'Other'], 120);
      if (t) out[f.id + 'Other'] = t;
    }
  }
  // Preguntas condicionadas: se descartan si no corresponde mostrarlas
  for (const f of FIELDS) {
    if (f.showIf && out[f.id] != null && !f.showIf.in.includes(out[f.showIf.field])) delete out[f.id];
  }
  return out;
}

// ---------------------------------------------------------------- Lectura humana
const optLabel = (f, id) => (f.options.find((x) => x.id === id) || {}).label || (id === 'otro' ? 'Otro' : id);
function valueText(a, f) {
  const v = a[f.id];
  if (v == null) return '';
  const other = a[f.id + 'Other'];
  switch (f.type) {
    case 'number': return `${String(v).replace('.', ',')} ${f.unit || ''}`.trim();
    case 'scale': return `${v} / ${f.max ?? 10}`;
    case 'time': return `${v} h`;
    case 'choice': return v === 'otro' ? (other || 'Otro') : optLabel(f, v);
    case 'multi': return v.map((x) => (x === 'otro' ? (other ? `Otro: ${other}` : 'Otro') : optLabel(f, x))).join(' · ');
    case 'yesno': return v.answer === 'si' ? `Sí${v.detail ? ' — ' + v.detail : ''}` : 'No';
    case 'meds': return v.answer === 'si' ? (v.rows.length ? v.rows.map((r) => [r.name, r.dose, r.reason && `(${r.reason})`].filter(Boolean).join(' ')).join(' · ') : 'Sí') : 'No';
    case 'recall': return f.rows.filter((r) => v[r.id]).map((r) => `${r.label}: ${[v[r.id].food, v[r.id].amount].filter(Boolean).join(' — ')}`).join('\n');
    default: return String(v);
  }
}

// Secciones con sus respuestas (para el panel y la ficha). Incluye las vacías si includeEmpty.
function describe(a, { includeEmpty = false } = {}) {
  a = a || {};
  return SECTIONS.map((s) => ({
    id: s.id,
    title: s.title,
    rows: s.fields
      .filter((f) => includeEmpty ? !(f.showIf && !f.showIf.in.includes(a[f.showIf.field])) : a[f.id] != null)
      .map((f) => ({ id: f.id, label: f.label, type: f.type, value: valueText(a, f), raw: a[f.id] ?? null, rows: f.rows || null })),
  })).filter((s) => includeEmpty || s.rows.length);
}

// Versión para el formulario del portal (sin funciones)
const schema = () => SECTIONS;

module.exports = { SECTIONS, FIELDS, byId, sanitize, describe, valueText, schema };
