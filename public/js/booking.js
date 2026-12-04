// Reserva de turnos: tipo + modalidad → día y horario → datos y pago → confirmación
(async function () {
  const qs = new URLSearchParams(location.search);
  let prefill = {};
  try { prefill = JSON.parse(sessionStorage.getItem('tl_booking_prefill') || '{}') || {}; } catch {}
  if (qs.get('plan')) { prefill.plan = qs.get('plan'); prefill.token = qs.get('t') || prefill.token; }

  const state = {
    step: 0,
    type: qs.get('tipo') || (prefill.plan ? 'plan' : 'primera'),
    mode: qs.get('modo') || qs.get('mode') || prefill.mode || '',
    date: '', time: '', payment: '',
    avail: null, month: null,
  };

  const [brand, info] = await Promise.all([loadBrand(), api('/api/booking-info').catch(() => null)]);
  if (!info) { toast('No pudimos cargar la agenda. Escribinos por WhatsApp.', 8000); return; }

  // ---------- Formato de fechas (las fechas son del consultorio, se muestran tal cual)
  const asDate = (d) => new Date(d + 'T12:00:00Z');
  const fmt = (d, o) => new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', ...o }).format(asDate(d));
  const longDate = (d) => { const s = fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }); return s[0].toUpperCase() + s.slice(1); };

  // ---------- Paso 1: tipo y modalidad
  const types = info.types.filter((t) => t.id !== 'plan' || prefill.plan || state.type === 'plan');
  const TYPE_TXT = {
    primera: 'Evaluación completa, objetivos, hábitos y plan de trabajo.',
    seguimiento: 'Control de avances, ajustes del plan y medidas.',
    plan: 'Revisamos juntos el plan que armaste en el portal y lo ajustamos.',
  };
  if (!types.some((t) => t.id === state.type)) state.type = types[0].id;
  $('#typeCards').innerHTML = types.map((t) => `
    <label class="choice"><input type="radio" name="type" value="${t.id}"${t.id === state.type ? ' checked' : ''}>
      <span class="box"><strong>${escapeHtml(t.label)}</strong>
      <small>${escapeHtml(TYPE_TXT[t.id] || '')}</small>
      ${t.price ? `<small class="bk-price">${escapeHtml(t.price)}</small>` : ''}</span></label>`).join('');
  if (state.mode) { const r = $(`input[name=mode][value="${state.mode}"]`); if (r) r.checked = true; else state.mode = ''; }
  if (info.address && !/^\[/.test(info.address)) $('#addrLine').textContent = `${info.address}. Ahí tomamos tus medidas.`;

  if (prefill.plan) { $('#linkedNote').hidden = false; $('#linkedCode').textContent = prefill.plan; }
  $('#waAlt').href = waLink(`Hola Taís, quiero coordinar un turno${prefill.plan ? ` (mi plan es ${prefill.plan})` : ''}.`);

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'type') state.type = t.value;
    if (t.name === 'mode') {
      if (state.mode !== t.value) { state.mode = t.value; state.avail = null; state.date = ''; state.time = ''; }
    }
    if (t.name === 'slot') { state.time = t.value; }
    if (t.name === 'payment') state.payment = t.value;
  });

  // ---------- Paso 2: calendario
  async function loadAvailability() {
    $('#calGrid').innerHTML = '<p class="hint bk-loading">Cargando horarios…</p>';
    state.avail = await api('/api/availability?mode=' + state.mode);
    state.byDate = Object.fromEntries(state.avail.days.map((d) => [d.date, d.slots]));
    if (!state.month) state.month = (state.avail.days[0] ? state.avail.days[0].date : state.avail.today).slice(0, 7);
    if (!state.date && state.avail.days[0]) state.date = state.avail.days[0].date;
    $('#tzNote').textContent = 'Horarios de Argentina (hora del consultorio).';
    renderCalendar();
    renderSlots();
  }

  function renderCalendar() {
    const [y, m] = state.month.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const lead = (first.getUTCDay() + 6) % 7; // lunes primero
    const label = fmt(state.month + '-01', { month: 'long', year: 'numeric' });
    $('#monthLabel').textContent = label[0].toUpperCase() + label.slice(1);
    let html = '<span></span>'.repeat(lead);
    for (let d = 1; d <= daysIn; d++) {
      const date = `${state.month}-${String(d).padStart(2, '0')}`;
      const has = Boolean(state.byDate[date]);
      const cls = ['bk-day', has ? 'has' : '', date === state.date ? 'sel' : '', date === state.avail.today ? 'today' : ''].join(' ');
      html += `<button type="button" class="${cls}" data-date="${date}"${has ? '' : ' disabled'} aria-label="${longDate(date)}${has ? '' : ', sin horarios'}">${d}</button>`;
    }
    $('#calGrid').innerHTML = html;
    $('#prevMonth').disabled = state.month <= state.avail.today.slice(0, 7);
    $('#nextMonth').disabled = state.month >= state.avail.until.slice(0, 7);
  }

  function renderSlots() {
    const slots = state.byDate[state.date] || [];
    if (!state.avail.days.length) {
      $('#slotTitle').textContent = 'Sin horarios por ahora';
      $('#slotHint').textContent = 'No quedan turnos libres en esta modalidad. Escribime por WhatsApp y lo coordinamos.';
      $('#slotChips').innerHTML = `<a class="btn btn-ghost btn-sm" href="${waLink('Hola Taís, quiero un turno ' + state.mode + ' y no encontré horarios libres.')}" target="_blank" rel="noopener">Escribir por WhatsApp</a>`;
      return;
    }
    if (!slots.length) { $('#slotTitle').textContent = 'Elegí un día'; $('#slotHint').hidden = false; $('#slotChips').innerHTML = ''; return; }
    if (!slots.includes(state.time)) state.time = '';
    $('#slotTitle').textContent = longDate(state.date);
    $('#slotHint').hidden = true;
    $('#slotChips').innerHTML = slots.map((t) =>
      `<label class="chip"><input type="radio" name="slot" value="${t}"${t === state.time ? ' checked' : ''}><span>${t}</span></label>`).join('');
  }

  $('#calGrid').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-date]');
    if (!b || b.disabled) return;
    state.date = b.dataset.date; state.time = '';
    renderCalendar(); renderSlots();
    if (matchMedia('(max-width: 760px)').matches) $('.bk-slots').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const shiftMonth = (n) => {
    const [y, m] = state.month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    state.month = d.toISOString().slice(0, 7);
    renderCalendar();
  };
  $('#prevMonth').addEventListener('click', () => shiftMonth(-1));
  $('#nextMonth').addEventListener('click', () => shiftMonth(1));

  // ---------- Paso 3: datos y pago
  $('#bName').value = prefill.name || '';
  $('#bPhone').value = prefill.phone || '';
  $('#bEmail').value = prefill.email || '';
  function renderPayments() {
    const pays = info.payments.filter((p) => state.mode !== 'online' || p.id !== 'efectivo');
    $('#payWrap').hidden = !pays.length;
    if (!pays.some((p) => p.id === state.payment)) state.payment = '';
    $('#payChips').innerHTML = pays.map((p) =>
      `<label class="chip"><input type="radio" name="payment" value="${p.id}"${p.id === state.payment ? ' checked' : ''}><span>${escapeHtml(p.label)}</span></label>`).join('');
    $('#payNote').textContent = info.paymentNote || '';
  }
  function renderSummary() {
    const type = info.types.find((t) => t.id === state.type);
    $('#pickSummary').innerHTML = `
      <div><span class="label">Consulta</span><strong>${escapeHtml(type.label)}</strong></div>
      <div><span class="label">Modalidad</span><strong>${state.mode === 'online' ? 'Online · Google Meet' : 'Presencial'}</strong></div>
      <div><span class="label">Cuándo</span><strong>${longDate(state.date)} · ${state.time} h</strong></div>
      ${type.price ? `<div><span class="label">Valor</span><strong>${escapeHtml(type.price)}</strong></div>` : ''}`;
    $('#emailOpt').textContent = state.mode === 'online' ? '(para la invitación de Meet)' : '(opcional)';
  }

  // ---------- Navegación
  function go(i) {
    state.step = i;
    $$('.bk-step').forEach((s) => (s.hidden = +s.dataset.step !== i));
    $$('#bkSteps li').forEach((li) => {
      const n = +li.dataset.i;
      li.classList.toggle('current', n === i);
      li.classList.toggle('done', n < i);
    });
    $('#progressBar').style.width = ((i + 1) / 4) * 100 + '%';
    if (i === 1 && !state.avail) loadAvailability().catch(() => toast('No pudimos cargar los horarios. Probá de nuevo.'));
    if (i === 2) { renderSummary(); renderPayments(); }
    if (state.rendered) window.scrollTo({ top: $('#bkSteps').offsetTop - 100, behavior: 'smooth' });
    state.rendered = true;
  }
  function canLeave(i) {
    if (i === 0 && !state.mode) { toast('Elegí si querés la consulta presencial u online'); return false; }
    if (i === 1 && !(state.date && state.time)) { toast('Elegí un día y un horario'); return false; }
    return true;
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-next]')) { if (canLeave(state.step)) go(state.step + 1); }
    if (e.target.closest('[data-prev]')) go(state.step - 1);
    const li = e.target.closest('#bkSteps li.done');
    if (li) go(+li.dataset.i);
  });

  // ---------- Envío
  $('#bkForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#bName'), phone = $('#bPhone'), email = $('#bEmail');
    [name, phone, email].forEach((x) => x.classList.remove('invalid'));
    if (name.value.trim().length < 2) { name.classList.add('invalid'); name.focus(); return toast('Ingresá tu nombre'); }
    if (phone.value.replace(/\D/g, '').length < 6) { phone.classList.add('invalid'); phone.focus(); return toast('Ingresá tu WhatsApp para confirmar el turno'); }
    if (email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { email.classList.add('invalid'); email.focus(); return toast('Revisá el email'); }
    const btn = $('#bkSubmit');
    btn.disabled = true;
    try {
      const r = await api('/api/appointments', {
        method: 'POST',
        body: {
          type: state.type, mode: state.mode, date: state.date, time: state.time,
          name: name.value, phone: phone.value, email: email.value, payment: state.payment,
          notes: $('#bNotes').value, website: $('#bWebsite').value,
          planCode: prefill.plan || '', planToken: prefill.token || '',
        },
      });
      showDone(r, name.value.trim());
    } catch (err) {
      toast(err.message, 6000);
      if (err.status === 409) { state.avail = null; state.time = ''; go(1); }
    } finally {
      btn.disabled = false;
    }
  });

  function showDone(r, fullName) {
    try { sessionStorage.removeItem('tl_booking_prefill'); } catch {}
    $$('.bk-step, #bkSteps, #bkHead').forEach((el) => (el.hidden = true));
    $('#progressBar').style.width = '100%';
    $('#bkDone').hidden = false;
    $('#dId').textContent = r.id;
    $('#dName').textContent = fullName.split(' ')[0];
    $('#dMeet').textContent = r.mode === 'online' ? ' y te envío el enlace de Google Meet' : '';
    const rows = [
      ['Consulta', r.typeLabel], ['Modalidad', r.modeLabel], ['Día', longDate(r.date)], ['Horario', r.time + ' h'],
      r.paymentLabel ? ['Pago', r.paymentLabel] : null,
      r.mode === 'presencial' && info.address && !/^\[/.test(info.address) ? ['Dirección', info.address] : null,
      r.planLinked ? ['Plan asociado', prefill.plan] : null,
    ].filter(Boolean);
    $('#dList').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');
    $('#dPayNote').textContent = r.paymentNote || '';
    $('#dWa').href = waLink(`Hola Taís, reservé el turno ${r.id}: ${r.typeLabel}, ${r.mode === 'online' ? 'online por Meet' : 'presencial'}, ${longDate(r.date)} a las ${r.time} h. Mi nombre es ${fullName}.`);
    $('#dGcal').href = r.gcalUrl;
    $('#dIcs').href = r.icsUrl;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  go(0);
  initWaFab('Hola Taís, quiero consultarte por un turno.');
})();
