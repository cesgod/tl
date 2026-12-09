// Formulario de anamnesis: dibuja las preguntas a partir del esquema del servidor (lib/anamnesis.js),
// las muestra/oculta según las respuestas y devuelve/restaura los valores.
window.AnamForm = (function () {
  let SECTIONS = [];
  const fid = (id) => 'a_' + id;
  const chip = (type, name, value, label, cls = '') =>
    `<label class="chip ${cls}"><input type="${type}" name="${name}" value="${value}"><span>${escapeHtml(label)}</span></label>`;

  function fieldHtml(f) {
    const n = fid(f.id);
    const opt = f.optional ? ' <span class="opt">(opcional)</span>' : '';
    const show = f.showIf ? ` data-show-field="${f.showIf.field}" data-show-in="${f.showIf.in.join(',')}"` : '';
    const head = (forId) => forId ? `<label for="${forId}">${escapeHtml(f.label)}${opt}</label>` : `<span class="label">${escapeHtml(f.label)}${opt}</span>`;
    const otherInput = f.other ? `<div class="other-field" data-other-for="${f.id}" hidden><input class="input" id="${n}Other" maxlength="120" placeholder="¿Cuál?" aria-label="${escapeHtml(f.label)}: otro"></div>` : '';
    let body = '';
    switch (f.type) {
      case 'text':
        body = head(n) + `<input class="input" id="${n}" maxlength="${f.max || 200}"${f.placeholder ? ` placeholder="${escapeHtml(f.placeholder)}"` : ''}>`; break;
      case 'textarea':
        body = head(n) + `<textarea class="input" id="${n}" rows="2" maxlength="${f.max || 600}"${f.placeholder ? ` placeholder="${escapeHtml(f.placeholder)}"` : ''}></textarea>`; break;
      case 'time':
        body = head(n) + `<input class="input" id="${n}" type="time" step="900">`; break;
      case 'number':
        body = head(n) + `<div class="unit-input narrow"><input class="input" id="${n}" type="number" inputmode="decimal" min="${f.min}" max="${f.max}" step="0.1"><span>${escapeHtml(f.unit || '')}</span></div>`; break;
      case 'choice':
        body = head() + `<div class="chips">${f.options.map((o) => chip('radio', n, o.id, o.label)).join('')}${f.other ? chip('radio', n, 'otro', 'Otro') : ''}</div>` + otherInput; break;
      case 'multi':
        body = head() + `<div class="chips">${f.options.map((o) => chip('checkbox', n, o.id, o.label)).join('')}${f.other ? chip('checkbox', n, 'otro', 'Otro') : ''}</div>` + otherInput; break;
      case 'scale': {
        const min = f.min ?? 0, max = f.max ?? 10;
        let c = '';
        for (let i = min; i <= max; i++) c += chip('radio', n, i, String(i), 'num');
        body = head() + `<div class="chips scale">${c}</div><div class="scale-legend"><span>Nada</span><span>Totalmente</span></div>`; break;
      }
      case 'yesno':
        body = head() + `<div class="chips">${chip('radio', n, 'si', 'Sí')}${chip('radio', n, 'no', 'No')}</div>
          <div class="other-field" data-yes-for="${f.id}" hidden><input class="input" id="${n}Detail" maxlength="300" placeholder="${escapeHtml(f.detail || '¿Cuál?')}" aria-label="${escapeHtml(f.label)}: detalle"></div>`; break;
      case 'meds':
        body = head() + `<div class="chips">${chip('radio', n, 'si', 'Sí')}${chip('radio', n, 'no', 'No')}</div>
          <div class="meds" data-yes-for="${f.id}" hidden>
            <div class="meds-head"><span>Medicamento</span><span>Dosis</span><span>Para qué</span><span></span></div>
            <div class="meds-rows" id="${n}Rows"></div>
            <button type="button" class="btn btn-ghost btn-sm" data-add-med="${f.id}">+ Agregar medicamento</button>
          </div>`; break;
      case 'recall':
        body = `<div class="recall"><div class="recall-head"><span>Momento</span><span>Comida y bebidas</span><span>Cantidad aprox.</span></div>${f.rows.map((r) => `
          <div class="recall-row"><strong>${escapeHtml(r.label)}</strong>
            <input class="input" id="${n}_${r.id}_food" maxlength="240" aria-label="${escapeHtml(r.label)}: qué comiste">
            <input class="input" id="${n}_${r.id}_amount" maxlength="80" aria-label="${escapeHtml(r.label)}: cantidad"></div>`).join('')}</div>`; break;
    }
    return `<div class="field af${f.half ? ' half' : ''}" data-f="${f.id}"${show}>${body}</div>`;
  }

  function sectionHtml(s) {
    const fields = [];
    for (let i = 0; i < s.fields.length; i++) {
      const f = s.fields[i];
      if (f.half && s.fields[i + 1] && s.fields[i + 1].half) { fields.push(`<div class="grid-2">${fieldHtml(f)}${fieldHtml(s.fields[i + 1])}</div>`); i++; }
      else fields.push(fieldHtml(f));
    }
    const inner = `${s.hint ? `<p class="hint anam-hint">${escapeHtml(s.hint)}</p>` : ''}<div class="anam-fields">${fields.join('')}</div>`;
    return s.collapsible
      ? `<details class="anam-sec" data-sec="${s.id}"><summary><span class="anam-title">${escapeHtml(s.title)}</span><span class="opt">opcional</span></summary>${inner}</details>`
      : `<div class="anam-sec" data-sec="${s.id}"><h3 class="anam-title">${escapeHtml(s.title)}</h3>${inner}</div>`;
  }

  function medRow(fId, r = {}) {
    const n = fid(fId);
    const div = document.createElement('div');
    div.className = 'med-row';
    div.innerHTML = `<input class="input" data-k="name" maxlength="80" placeholder="Ej.: levotiroxina" aria-label="Medicamento" value="${escapeHtml(r.name || '')}">
      <input class="input" data-k="dose" maxlength="60" placeholder="50 mcg/día" aria-label="Dosis" value="${escapeHtml(r.dose || '')}">
      <input class="input" data-k="reason" maxlength="100" placeholder="Tiroides" aria-label="Para qué" value="${escapeHtml(r.reason || '')}">
      <button type="button" class="rm" aria-label="Quitar medicamento">×</button>`;
    div.querySelector('.rm').addEventListener('click', () => { div.remove(); if (!$$(`#${n}Rows .med-row`).length) addMed(fId); });
    $(`#${n}Rows`).appendChild(div);
    return div;
  }
  const addMed = (fId, r) => medRow(fId, r);

  // ---------- Visibilidad
  const val1 = (id) => { const el = $(`input[name=${fid(id)}]:checked`); return el ? el.value : ''; };
  function sync() {
    $$('.af[data-show-field]').forEach((el) => {
      el.hidden = !el.dataset.showIn.split(',').includes(val1(el.dataset.showField));
    });
    $$('[data-other-for]').forEach((el) => {
      el.hidden = !$(`input[name=${fid(el.dataset.otherFor)}][value=otro]:checked`);
    });
    $$('[data-yes-for]').forEach((el) => {
      const was = el.hidden;
      el.hidden = val1(el.dataset.yesFor) !== 'si';
      if (was && !el.hidden && el.classList.contains('meds') && !$('.med-row', el)) addMed(el.dataset.yesFor);
    });
  }

  function render(schema) {
    SECTIONS = schema;
    $$('.anam[data-anam-step]').forEach((slot) => {
      slot.innerHTML = SECTIONS.filter((s) => s.step === slot.dataset.anamStep).map(sectionHtml).join('');
    });
    document.addEventListener('change', (e) => { if (e.target.closest('.anam')) sync(); });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-add-med]');
      if (b) { const r = addMed(b.dataset.addMed); r.querySelector('input').focus(); }
    });
    sync();
  }

  // ---------- Lectura
  function collect() {
    const out = {};
    for (const s of SECTIONS) for (const f of s.fields) {
      const n = fid(f.id);
      const el = $('#' + n);
      let v;
      switch (f.type) {
        case 'text': case 'textarea': case 'time': case 'number': v = el ? el.value.trim() : ''; break;
        case 'choice': case 'scale': v = val1(f.id); break;
        case 'multi': v = $$(`input[name=${n}]:checked`).map((i) => i.value); if (!v.length) v = ''; break;
        case 'yesno': { const a = val1(f.id); v = a ? { answer: a, detail: a === 'si' ? $(`#${n}Detail`).value.trim() : '' } : ''; break; }
        case 'meds': {
          const a = val1(f.id);
          v = a ? { answer: a, rows: a === 'si' ? $$(`#${n}Rows .med-row`).map((r) => Object.fromEntries($$('[data-k]', r).map((i) => [i.dataset.k, i.value.trim()]))).filter((r) => r.name) : [] } : '';
          break;
        }
        case 'recall': {
          v = {};
          f.rows.forEach((r) => {
            const food = $(`#${n}_${r.id}_food`).value.trim(), amount = $(`#${n}_${r.id}_amount`).value.trim();
            if (food || amount) v[r.id] = { food, amount };
          });
          if (!Object.keys(v).length) v = '';
          break;
        }
      }
      if (v !== '' && v != null) out[f.id] = v;
      if (f.other) { const o = $(`#${n}Other`); if (o && o.value.trim()) out[f.id + 'Other'] = o.value.trim(); }
    }
    return out;
  }

  // Texto de medicación para compatibilidad con el resto del sistema
  const medsText = (a) => (a.meds && a.meds.answer === 'si' ? a.meds.rows.map((r) => [r.name, r.dose, r.reason && `(${r.reason})`].filter(Boolean).join(' ')).join('; ') : '');

  // ---------- Restauración (borrador)
  function restore(a) {
    if (!a) return;
    const setRadio = (n, v) => { const el = $(`input[name=${n}][value="${v}"]`); if (el) el.checked = true; };
    for (const s of SECTIONS) for (const f of s.fields) {
      const v = a[f.id];
      const n = fid(f.id);
      if (f.other && a[f.id + 'Other'] && $(`#${n}Other`)) $(`#${n}Other`).value = a[f.id + 'Other'];
      if (v == null) continue;
      switch (f.type) {
        case 'text': case 'textarea': case 'time': case 'number': if ($('#' + n)) $('#' + n).value = v; break;
        case 'choice': case 'scale': setRadio(n, v); break;
        case 'multi': (v || []).forEach((x) => setRadio(n, x)); break;
        case 'yesno': setRadio(n, v.answer); if (v.detail) $(`#${n}Detail`).value = v.detail; break;
        case 'meds': setRadio(n, v.answer); (v.rows || []).forEach((r) => addMed(f.id, r)); break;
        case 'recall': Object.entries(v).forEach(([k, r]) => {
          const fo = $(`#${n}_${k}_food`), am = $(`#${n}_${k}_amount`);
          if (fo) fo.value = r.food || ''; if (am) am.value = r.amount || '';
          const det = fo && fo.closest('details'); if (det) det.open = true;
        }); break;
      }
      const det = $(`[data-f="${f.id}"]`) && $(`[data-f="${f.id}"]`).closest('details');
      if (det) det.open = true;
    }
    sync();
  }

  // ---------- Validación liviana
  function validate(step) {
    for (const s of SECTIONS.filter((x) => x.step === step)) for (const f of s.fields) {
      const box = $(`[data-f="${f.id}"]`);
      if (!box || box.hidden) continue;
      if (!f.optional) {
        const n = fid(f.id);
        const empty = ['choice', 'scale', 'multi', 'yesno', 'meds'].includes(f.type)
          ? !$(`input[name=${n}]:checked`)
          : !($('#' + n) && $('#' + n).value.trim());
        if (empty) {
          const el = $(`input[name=${n}]`) || $('#' + n);
          return { el: ['time', 'text', 'textarea', 'number'].includes(f.type) ? el : box, msg: `Falta responder: ${f.label}` };
        }
      }
      if (f.type === 'number') {
        const el = $('#' + fid(f.id));
        if (el.value && !(+el.value >= f.min && +el.value <= f.max)) return { el, msg: `${f.label}: entre ${f.min} y ${f.max} ${f.unit || ''}`.trim() };
      }
    }
    return null;
  }

  return { render, collect, restore, sync, validate, medsText };
})();
