// Documentos descargables (HTML listo para imprimir / guardar como PDF), con la identidad de marca:
//  - planDocument: plan completo
//  - shoppingDocument: lista de compras con equivalencias e intercambios, para entregar al paciente

const { labels } = require('./engine');
const iso = require('./iso');
const { describe } = require('./anamnesis');
const { FOODS } = require('./foods');
const { shoppingWithEquivalents, exchanges, VEG_NOTE } = require('./shopping');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (iso) => new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });

const CSS = `
  :root{--verde:#55613E;--oliva:#8A9668;--dorado:#C4A04A;--champan:#EAD9A6;--salvia:#8A9668;--crema:#F8F5EF;--lino:#E8DDC8;--tinta:#2E3424}
  *{box-sizing:border-box}
  body{margin:0;background:var(--crema);color:var(--tinta);font:300 15px/1.5 Jost,Calibri,sans-serif;font-variant-numeric:lining-nums}
  .page{max-width:900px;margin:0 auto;background:#FFFFFF;padding:48px 56px}
  header.doc{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--champan);padding-bottom:20px;margin-bottom:28px}
  .brand{display:flex;align-items:center;gap:14px;color:var(--verde)}
  .brand svg{width:40px;height:auto;color:var(--oliva)}
  .logo{font-family:'Fraunces',Georgia,serif;font-weight:500;font-size:30px;line-height:.95;letter-spacing:-.02em;color:var(--verde)}
  .desc{font-size:8.5px;font-weight:500;letter-spacing:.42em;margin-top:6px;color:var(--oliva)}
  .meta{text-align:right;font-size:12px;color:var(--salvia)}
  h1{font-family:'Fraunces',Georgia,serif;font-weight:500;font-size:44px;line-height:1;margin:0 0 4px;color:var(--verde)}
  h2{font-family:'Fraunces',Georgia,serif;font-weight:500;font-size:26px;color:var(--verde);margin:36px 0 12px}
  h3{font-family:'Fraunces',Georgia,serif;font-weight:500;font-size:22px;color:var(--verde);margin:0 0 10px;display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
  h4{font-size:11px;letter-spacing:.25em;text-transform:uppercase;font-weight:500;color:var(--verde);margin:0 0 8px}
  .kicker{font-size:11px;letter-spacing:.3em;text-transform:uppercase;color:var(--salvia)}
  .muted{color:#6b7a70}
  .band{background:var(--oliva);color:var(--crema);border-radius:18px;padding:24px 28px;display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin:20px 0}
  .band .k{font-size:10px;letter-spacing:.25em;text-transform:uppercase;color:var(--champan)}
  .band .v{font-family:'Fraunces',Georgia,serif;font-size:32px;line-height:1.1}
  .band .v small{font-size:14px;font-family:Jost,sans-serif;color:var(--champan)}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:20px}
  .card{border:1px solid var(--champan);border-radius:14px;padding:16px 18px}
  .kv{display:flex;justify-content:space-between;border-bottom:1px dashed #e4dcc6;padding:4px 0;font-size:14px}
  .kv:last-child{border:0}
  ul{margin:0;padding-left:18px}
  .recs li{margin-bottom:8px}
  .flags{background:#f6f0e0;border-left:3px solid var(--oliva);padding:14px 18px;border-radius:8px;margin-top:16px}
  .day{break-inside:avoid;border-top:1px solid var(--champan);padding-top:18px;margin-top:22px}
  .day-tot{font-family:Jost,sans-serif;font-size:12px;color:var(--salvia);font-weight:400}
  .meal{margin-bottom:12px}
  .meal-h{display:flex;justify-content:space-between;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--verde);border-bottom:1px solid #eee3c8;padding-bottom:3px;margin-bottom:4px}
  .meal-h span{color:var(--oliva)}
  .meal-h em{font-style:normal;color:var(--oliva);font-weight:400;letter-spacing:.04em;margin-left:8px}
  .meal ul{list-style:none;padding:0}
  .meal li{display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:2px 0}
  .meal li span:last-child{color:#5d6b62;white-space:nowrap}
  table.t{width:100%;border-collapse:collapse;font-size:14px;margin-bottom:22px;break-inside:auto}
  table.t caption{text-align:left;font-size:11px;letter-spacing:.25em;text-transform:uppercase;font-weight:500;color:var(--verde);padding:0 0 6px}
  table.t th{text-align:left;font-size:10px;letter-spacing:.15em;text-transform:uppercase;font-weight:400;color:var(--salvia);border-bottom:1px solid var(--dorado);padding:4px 6px}
  table.t td{padding:5px 6px;border-bottom:1px dashed #e4dcc6;vertical-align:top}
  table.t tr{break-inside:avoid}
  table.t td.r{white-space:nowrap;color:#3f4a43}
  .ref{font-size:12px;color:var(--salvia);font-weight:400;letter-spacing:0;text-transform:none}
  .check{display:inline-block;width:12px;height:12px;border:1px solid var(--salvia);border-radius:3px;margin-right:8px;vertical-align:-1px}
  .note{font-size:13px;color:#6b7a70;margin:-10px 0 22px}
  footer.doc{margin-top:40px;border-top:1px solid var(--dorado);padding-top:14px;font-size:11px;color:var(--salvia);display:flex;justify-content:space-between;gap:16px}
  .sec-band{background:var(--lino);color:var(--verde);text-align:center;font-size:12px;letter-spacing:.28em;text-transform:uppercase;font-weight:500;padding:10px 14px;border-radius:4px;margin:34px 0 16px;break-after:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .print{position:fixed;right:20px;bottom:20px;background:var(--oliva);color:var(--crema);border:0;border-radius:999px;padding:12px 22px;font:500 13px Jost,sans-serif;letter-spacing:.1em;cursor:pointer}
  @media (max-width:700px){.page{padding:28px 18px}.band{grid-template-columns:1fr 1fr}.grid2{grid-template-columns:1fr}}
  @media print{body{background:#fff}.page{padding:0;max-width:none}.print{display:none}.band{-webkit-print-color-adjust:exact;print-color-adjust:exact}h2{break-after:avoid}}
`;

function shell(title, meta, body, brand) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;1,9..144,400&family=Jost:wght@300;400;500&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<button class="print" onclick="window.print()">Imprimir / guardar PDF</button>
<div class="page">
  <header class="doc">
    <div class="brand">${iso.svg()}<div><div class="logo">Taís<br>Löwe</div><div class="desc">NUTRICIONISTA</div></div></div>
    <div class="meta">${meta}</div>
  </header>
  ${body}
  <footer class="doc">
    <span>Lic. Taís Löwe · Nutricionista${brand.whatsapp ? ' · ' + esc(brand.whatsapp) : ''}${brand.instagram ? ' · ' + esc(brand.instagram) : ''}</span>
    <span>Plan orientativo generado a partir de los datos declarados. Debe ser revisado y validado en consulta.</span>
  </footer>
</div>
</body>
</html>`;
}

// Lista de compras: lo que se consume en la semana y cuánto comprar
function shoppingSection(rec) {
  return shoppingWithEquivalents(rec.result).map((g) => `
    <table class="t">
      <caption>${esc(g.group)}</caption>
      <thead><tr><th>Alimento</th><th>Consumo semanal</th><th>Comprar</th></tr></thead>
      <tbody>${g.items.map((i) => `<tr><td><span class="check"></span>${esc(i.name)}</td><td class="r">${esc(i.consumed)}</td><td class="r">${esc(i.purchase)}</td></tr>`).join('')}</tbody>
    </table>`).join('');
}

// Intercambios: alimentos equivalentes a una porción de referencia, filtrados por la dieta del plan
function exchangesSection(rec) {
  return exchanges(rec.input).map((g) => `
    <table class="t">
      <caption>${esc(g.title)} <span class="ref">· equivale a ${esc(g.ref)}</span></caption>
      <thead><tr><th>Alimento</th><th>Cantidad equivalente</th><th>kcal</th></tr></thead>
      <tbody>${g.rows.map((r) => `<tr><td>${esc(r.name)}${r.note ? ` <span class="muted">(${esc(r.note)})</span>` : ''}</td><td class="r">${esc(r.amount)}</td><td class="r">${r.kcal}</td></tr>`).join('')}</tbody>
    </table>`).join('') + `<p class="note">${esc(VEG_NOTE)}</p>`;
}

function planDocument(rec, brand) {
  const d = rec.input;
  const r = rec.result;
  const t = r.targets;

  const trainings = t.trainingDetail.length
    ? t.trainingDetail.map((x) => `<li>${esc(x.label)} · ${x.days}×/sem · ${x.minutes} min · intensidad ${esc(x.intensity)} <span class="muted">(≈ ${x.kcalSession} kcal/sesión)</span></li>`).join('')
    : '<li>Sin entrenamiento estructurado declarado</li>';

  const days = r.week.days.map((day) => `
    <section class="day">
      <h3>${esc(day.day)} <span class="day-tot">${day.totals.kcal} kcal · P ${day.totals.p} g · H ${day.totals.c} g · G ${day.totals.f} g</span></h3>
      ${day.meals.map((m) => `
        <div class="meal">
          <div class="meal-h"><strong>${esc(m.name)}${m.time ? `<em>${esc(m.time)} h</em>` : ''}</strong><span>${m.totals.kcal} kcal</span></div>
          <ul>${m.items.map((it) => `<li><span>${esc(it.name)}</span><span>${esc(it.amount)}</span></li>`).join('')}</ul>
        </div>`).join('')}
    </section>`).join('');

  const recs = r.recommendations.map((x) => `<li><strong>${esc(x.area)}.</strong> ${esc(x.text)}</li>`).join('');
  const flags = r.flags.length ? `<div class="flags"><h4>Para revisar en consulta</h4><ul>${r.flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : '';

  const pref = [
    labels.DIETS[d.food.diet],
    d.food.allergies.length ? 'Sin: ' + d.food.allergies.map((a) => labels.ALLERGENS[a]).join(', ') : null,
    `${d.food.meals} comidas/día`,
    d.food.cooking === 'rapido' ? 'Preparaciones rápidas' : null,
  ].filter(Boolean).join(' · ');

  const body = `
  <div class="kicker">Plan alimentario personalizado</div>
  <h1>${esc(d.personal.name)}</h1>
  <div class="muted">${esc(labels.GOALS[d.goal.type].label)} · ritmo ${esc(d.goal.pace)}${d.goal.targetWeight ? ` · peso objetivo ${d.goal.targetWeight} kg` : ''} · consulta ${d.personal.modality === 'presencial' ? 'presencial' : 'online'}</div>

  <div class="band">
    <div><div class="k">Energía</div><div class="v">${t.kcal} <small>kcal</small></div></div>
    <div><div class="k">Proteínas</div><div class="v">${t.protein} <small>g · ${t.macroPct.p}%</small></div></div>
    <div><div class="k">Hidratos</div><div class="v">${t.carbs} <small>g · ${t.macroPct.c}%</small></div></div>
    <div><div class="k">Grasas</div><div class="v">${t.fat} <small>g · ${t.macroPct.f}%</small></div></div>
  </div>

  <div class="grid2">
    <div class="card">
      <h4>Datos de la persona</h4>
      <div class="kv"><span>Sexo · edad</span><span>${d.personal.sex === 'F' ? 'Femenino' : 'Masculino'} · ${d.personal.age} años</span></div>
      <div class="kv"><span>Peso · altura</span><span>${d.personal.weight} kg · ${d.personal.height} cm</span></div>
      ${d.personal.waist ? `<div class="kv"><span>Cintura</span><span>${d.personal.waist} cm</span></div>` : ''}
      ${rec.measuredAt ? `<div class="kv"><span>Medidas tomadas en consulta</span><span>${fmtDate(rec.measuredAt)}</span></div>` : ''}
      <div class="kv"><span>IMC</span><span>${t.bmi} · ${esc(t.bmiLabel)}</span></div>
      ${t.bodyFat ? `<div class="kv"><span>% grasa estimado (RFM)</span><span>${t.bodyFat}%</span></div>` : ''}
      <div class="kv"><span>Contacto</span><span>${esc(d.personal.phone)}</span></div>
      <div class="kv"><span>Email</span><span>${esc(d.personal.email)}</span></div>
    </div>
    <div class="card">
      <h4>Gasto energético</h4>
      <div class="kv"><span>Metabolismo basal</span><span>${t.bmr} kcal</span></div>
      <div class="kv"><span>Factor de actividad diaria</span><span>× ${t.neatFactor}</span></div>
      <div class="kv"><span>Ejercicio (promedio diario)</span><span>+ ${t.eatDay} kcal</span></div>
      <div class="kv"><span>Gasto total estimado</span><span><strong>${t.tdee} kcal</strong></span></div>
      <div class="kv"><span>Ajuste por objetivo</span><span>${t.adjustmentPct > 0 ? '+' : ''}${t.adjustmentPct}%</span></div>
      <div class="kv"><span>Cambio estimado</span><span>${t.weeklyChangeKg > 0 ? '+' : ''}${t.weeklyChangeKg} kg/sem${t.weeksToTarget ? ` · ~${t.weeksToTarget} semanas` : ''}</span></div>
      <div class="kv"><span>Agua · fibra</span><span>${String(t.waterL).replace('.', ',')} L · ${t.fiber} g</span></div>
    </div>
  </div>

  <h2>Movimiento y entrenamiento</h2>
  <div class="grid2">
    <div class="card">
      <h4>Patrón diario</h4>
      <div class="kv"><span>Ocupación</span><span>${esc(labels.OCCUPATION[d.movement.occupation].label)}</span></div>
      <div class="kv"><span>Pasos</span><span>${esc(labels.STEPS[d.movement.steps].label)}</span></div>
      <div class="kv"><span>Sueño</span><span>${d.movement.sleep} h</span></div>
      <div class="kv"><span>Estrés (0–10)</span><span>${d.movement.stress}</span></div>
    </div>
    <div class="card"><h4>Entrenamiento (${t.trainMinutesWeek} min/sem)</h4><ul>${trainings}</ul></div>
  </div>

  <h2>Cómo llegar al objetivo</h2>
  <ul class="recs">${recs}</ul>
  ${flags}
  ${d.goal.motivation ? `<p class="muted"><em>Motivación: “${esc(d.goal.motivation)}”</em></p>` : ''}
  ${d.health.notes ? `<p class="muted"><em>Notas de salud: ${esc(d.health.notes)}</em></p>` : ''}

  <h2>Plan semanal</h2>
  <div class="muted">${esc(pref)} · Promedio real del plan: ${r.week.average.kcal} kcal · P ${r.week.average.p} g · H ${r.week.average.c} g · G ${r.week.average.f} g</div>
  ${days}

  <h2>Lista de compras semanal</h2>
  ${shoppingSection(rec)}

  <h2>Equivalencias e intercambios</h2>
  <p class="note" style="margin-top:0">Para variar el menú: cada alimento de una tabla puede reemplazar a otro de la misma tabla en la cantidad indicada.</p>
  ${exchangesSection(rec)}`;

  return shell(`Plan alimentario ${rec.code} · ${d.personal.name}`, `Plan ${esc(rec.code)}<br>${fmtDate(rec.createdAt)}`, body, brand);
}

function shoppingDocument(rec, brand) {
  const d = rec.input;
  const body = `
  <div class="kicker">Lista de compras semanal</div>
  <h1>${esc(d.personal.name)}</h1>
  <div class="muted">${esc(labels.DIETS[d.food.diet])} · ${d.food.meals} comidas por día · cantidades para 7 días</div>

  <h2>Qué comprar</h2>
  <p class="note" style="margin-top:0">“Consumo” es lo que se come en la semana (cocido o listo). “Comprar” ya contempla la cocción, la merma y los envases habituales.</p>
  ${shoppingSection(rec)}

  <h2>Equivalencias e intercambios</h2>
  <p class="note" style="margin-top:0">Si no conseguís un alimento, reemplazalo por otro de la misma tabla en la cantidad indicada.</p>
  ${exchangesSection(rec)}`;
  return shell(`Lista de compras ${rec.code} · ${d.personal.name}`, `Plan ${esc(rec.code)}<br>${fmtDate(new Date().toISOString())}`, body, brand);
}

// Ficha de anamnesis: todo lo que declaró la persona, ordenado como las fichas de consulta
function anamnesisDocument(rec, brand) {
  const d = rec.input;
  const L = labels;
  const row = (k, v) => (v == null || v === '' ? '' : `<tr><th>${esc(k)}</th><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`);
  const table = (title, rows) => (rows.trim() ? `<div class="sec-band">${esc(title)}</div><table class="qa">${rows}</table>` : '');
  const tr = d.movement.trainings || [];

  const base = [
    table('Datos personales', [
      row('Nombre', d.personal.name),
      row('Sexo · edad', `${d.personal.sex === 'F' ? 'Femenino' : 'Masculino'} · ${d.personal.age} años`),
      row('Peso · altura', d.personal.weight ? `${d.personal.weight} kg · ${d.personal.height} cm${d.personal.waist ? ` · cintura ${d.personal.waist} cm` : ''}` : 'A medir en consulta'),
      row('WhatsApp', d.personal.phone),
      row('Email', d.personal.email),
      row('Modalidad', d.personal.modality === 'presencial' ? 'Presencial' : 'Online'),
    ].join('')),
    table('Objetivo', [
      row('Objetivo principal', L.GOALS[d.goal.type] && L.GOALS[d.goal.type].label),
      row('Ritmo', d.goal.pace),
      row('Peso objetivo', d.goal.targetWeight ? `${d.goal.targetWeight} kg` : ''),
      row('¿Qué espera lograr?', d.goal.motivation),
    ].join('')),
    table('Movimiento', [
      row('Actividad principal', L.OCCUPATION[d.movement.occupation] && L.OCCUPATION[d.movement.occupation].label),
      row('Pasos diarios', L.STEPS[d.movement.steps] && L.STEPS[d.movement.steps].label),
      row('Entrenamientos', tr.length ? tr.map((x) => `${(L.TRAINING_TYPES[x.type] || {}).label || x.type} ${x.days}×/sem, ${x.minutes} min, intensidad ${x.intensity}`).join('\n') : 'Sin entrenamiento estructurado'),
      row('Horas de sueño', `${d.movement.sleep} h`),
      row('Estrés (0–10)', d.movement.stress),
    ].join('')),
    table('Alimentación declarada', [
      row('Tipo de alimentación', L.DIETS[d.food.diet]),
      row('Alergias / intolerancias', d.food.allergies.map((a) => L.ALLERGENS[a]).join(', ')),
      row('Comidas por día', d.food.meals),
      row('No le gustan', [(d.food.dislikes || []).map((id) => (FOODS.find((f) => f.id === id) || {}).name || id).join(', '), d.food.dislikesText].filter(Boolean).join(' · ')),
    ].join('')),
    table('Salud', [
      row('Afecciones', [(d.health.conditions || []).map((c) => L.CONDITIONS[c] || c).join(', '), d.health.conditionsOther].filter(Boolean).join(' · ')),
      row('Medicación', d.health.medication),
      row('Otras notas', d.health.notes),
    ].join('')),
  ];

  const anam = describe(d.anamnesis).map((s) => {
    if (s.id === 'recordatorio') {
      const r = s.rows.find((x) => x.type === 'recall');
      const recall = r ? `<table class="t recall"><thead><tr><th>Momento</th><th>Comida y bebidas</th><th>Cantidad</th></tr></thead><tbody>${r.rows.filter((x) => r.raw[x.id]).map((x) => `<tr><td>${esc(x.label)}</td><td>${esc(r.raw[x.id].food)}</td><td class="r">${esc(r.raw[x.id].amount)}</td></tr>`).join('')}</tbody></table>` : '';
      return `<div class="sec-band">${esc(s.title)}</div>${recall}<table class="qa">${s.rows.filter((x) => x.type !== 'recall').map((x) => row(x.label, x.value)).join('')}</table>`;
    }
    return table(s.title, s.rows.map((x) => row(x.label, x.value)).join(''));
  });

  const body = `
  <style>
    table.qa{width:100%;border-collapse:collapse;font-size:14px}
    table.qa th{width:46%;text-align:left;font-weight:400;color:#6A6E5C;padding:7px 10px 7px 0;border-bottom:1px dashed #E4DCCB;vertical-align:top}
    table.qa td{padding:7px 0;border-bottom:1px dashed #E4DCCB;color:var(--tinta)}
    table.recall{margin:0 0 10px}
  </style>
  <div class="kicker">Ficha de anamnesis nutricional</div>
  <h1>${esc(d.personal.name)}</h1>
  <div class="muted">Completada en el portal el ${fmtDate(rec.createdAt)}${rec.measuredAt ? ` · medidas tomadas en consulta el ${fmtDate(rec.measuredAt)}` : ''}</div>
  ${base.join('')}
  ${anam.length ? anam.join('') : '<p class="note" style="margin-top:20px">Este registro se creó antes de la ficha completa: completar el resto en consulta.</p>'}
  ${rec.result && rec.result.flags.length ? `<div class="flags"><h4>Para revisar en consulta</h4><ul>${rec.result.flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}`;
  return shell(`Anamnesis ${rec.code} · ${d.personal.name}`, `Plan ${esc(rec.code)}<br>${fmtDate(new Date().toISOString())}`, body, brand);
}

module.exports = { planDocument, shoppingDocument, anamnesisDocument, esc };
