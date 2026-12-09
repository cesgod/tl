// Panel: agenda de turnos y configuración (disponibilidad, Meet, pagos)
(function () {
  const A = () => window.TLAdmin;
  let APPTS = [], META = null, SETTINGS = null, TYPES = {};
  let when = 'next';
  let booted = false;

  const DOW = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const MODE_OPT = { ambas: 'Presencial y online', presencial: 'Solo presencial', online: 'Solo online' };
  const addDays = (d, n) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
  const longDay = (d) => { const s = new Date(d + 'T12:00:00Z').toLocaleDateString('es-PY', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }); return s[0].toUpperCase() + s.slice(1); };
  const brandName = () => (BRAND && BRAND.name) || 'Taís Löwe';

  // ---------------------------------------------------------------- Carga
  async function loadAppts(silent) {
    try {
      const r = await api('/api/admin/appointments');
      APPTS = r.appointments; META = r;
      if (!$('#agStatus').options[1]) {
        $('#agStatus').insertAdjacentHTML('beforeend', Object.entries(r.statuses).map(([k, l]) => `<option value="${k}">${l}</option>`).join(''));
      }
      renderAgenda();
    } catch (e) { if (!silent) toast('No se pudo cargar la agenda'); }
  }
  async function loadSettings() {
    const r = await api('/api/admin/settings');
    SETTINGS = r.settings; TYPES = r.types;
    await loadBrand();
    renderSettings();
  }

  // ---------------------------------------------------------------- Agenda
  function renderAgenda() {
    const today = META.today;
    const active = APPTS.filter((a) => a.status !== 'cancelado');
    const todayN = active.filter((a) => a.date === today).length;
    const weekN = active.filter((a) => a.date >= today && a.date <= addDays(today, 7)).length;
    const pend = APPTS.filter((a) => a.status === 'pendiente' && a.date >= today).length;
    $('#agendaBadge').hidden = !pend;
    $('#agendaBadge').textContent = pend;
    $('#agKpis').innerHTML = [
      { cls: 'main', label: 'Hoy', v: todayN, s: longDay(today) },
      { label: 'Próximos 7 días', v: weekN, s: 'Turnos activos' },
      { cls: pend ? 'alert' : '', label: 'Por confirmar', v: pend, s: 'Reservados desde la web', f: 'pendiente' },
    ].map((k) => `<button type="button" class="kpi ${k.cls || ''}" data-agf="${k.f || ''}"><span class="label">${k.label}</span><div class="v">${k.v}</div><small>${k.s}</small></button>`).join('');

    const st = $('#agStatus').value;
    let list = APPTS.filter((a) => !st || a.status === st);
    if (when === 'next') list = list.filter((a) => a.date >= today);
    if (when === 'past') list = list.filter((a) => a.date < today).reverse();
    $('#agCount').textContent = `· ${list.length}`;
    if (!list.length) { $('#agList').innerHTML = '<p class="empty">No hay turnos para mostrar.</p>'; return; }
    let lastDay = '';
    $('#agList').innerHTML = list.map((a) => {
      const head = a.date !== lastDay ? `<h4 class="ag-day${a.date === today ? ' today' : ''}">${a.date === today ? 'Hoy · ' : ''}${longDay(a.date)}</h4>` : '';
      lastDay = a.date;
      return head + `
        <article class="ag-item st-${a.status}" data-id="${a.id}">
          <div class="ag-time"><strong>${a.time}</strong><span>${a.duration || ''} min</span></div>
          <div class="ag-who">
            <strong>${escapeHtml(a.name)}</strong>
            <span>${escapeHtml(a.typeLabel)} · ${a.mode === 'online' ? 'Online · Meet' : 'Presencial'}${a.paymentLabel ? ' · ' + escapeHtml(a.paymentLabel) : ''}</span>
            <span class="mini">${a.id}${a.planCode ? ` · plan <button type="button" class="lnk" data-plan="${a.planCode}">${a.planCode}</button>` : ''}${a.source === 'web' ? ' · reservado en la web' : ''}${a.notes ? ' · “' + escapeHtml(a.notes.slice(0, 60)) + (a.notes.length > 60 ? '…' : '') + '”' : ''}</span>
          </div>
          <select class="status ap-status st-${a.status}" data-id="${a.id}" aria-label="Estado del turno ${a.id}">${Object.entries(META.statuses).map(([k, l]) => `<option value="${k}"${k === a.status ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <div class="ag-acts">
            ${waBtn(a, 'confirm')}
            <button type="button" class="btn btn-ghost btn-sm" data-edit="${a.id}">Abrir</button>
          </div>
        </article>`;
    }).join('');
  }

  function meetFor(a) { return a.meetLink || (SETTINGS && SETTINGS.meetLink) || ''; }
  function waMessage(a, kind) {
    const first = a.name.split(' ')[0];
    const when = `${longDay(a.date).toLowerCase()} a las ${a.time} h`;
    const where = a.mode === 'online'
      ? (meetFor(a) ? `Es online por Google Meet, este es el enlace: ${meetFor(a)}` : 'Es online por Google Meet; te envío el enlace por acá antes de la consulta.')
      : `Te espero en el consultorio${BRAND && BRAND.address && !/^\[/.test(BRAND.address) ? ': ' + BRAND.address : ''}.`;
    const pays = SETTINGS ? SETTINGS.payments.filter((p) => p.enabled && (a.mode !== 'online' || p.id !== 'efectivo')).map((p) => p.label.replace(/\s*\(.*\)$/, '')) : [];
    const list = pays.map((x) => (/^mercado pago/i.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1)));
    const pay = list.length ? ` Podés abonar con ${list.length > 1 ? list.slice(0, -1).join(', ') + ' o ' + list[list.length - 1] : list[0]}.` : '';
    if (kind === 'reminder') return `Hola ${first}, te recuerdo tu turno de mañana con ${brandName()}: ${when}. ${where} ¡Nos vemos!`;
    return `Hola ${first}, soy ${brandName()}. Te confirmo tu turno (${a.typeLabel}) el ${when}. ${where}${pay} Si necesitás reprogramar, avisame por acá.`;
  }
  function waHref(a, kind) {
    const n = (a.phone || '').replace(/\D/g, '');
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(waMessage(a, kind))}` : '';
  }
  function waBtn(a, kind) {
    const h = waHref(a, kind);
    return h ? `<a class="btn btn-gold btn-sm" href="${h}" target="_blank" rel="noopener">${kind === 'reminder' ? 'Recordatorio' : 'Confirmar por WhatsApp'}</a>` : '';
  }

  async function patchAppt(id, body, msg) {
    try {
      const r = await api(`/api/admin/appointments/${id}`, { method: 'PATCH', body });
      APPTS[APPTS.findIndex((x) => x.id === id)] = r.appointment;
      renderAgenda();
      if (msg) toast(msg);
      A().reloadPlans();
      return r.appointment;
    } catch (e) {
      if (e.data && e.data.conflict && confirm(e.message + ' ¿Guardar igual (sobreturno)?')) return patchAppt(id, { ...body, force: true }, msg);
      toast(e.message);
      return null;
    }
  }

  // ---- Detalle / edición
  function openAppt(id) {
    const a = APPTS.find((x) => x.id === id);
    if (!a) return;
    const meet = meetFor(a);
    A().openPanel(`
      <span class="d-code">${a.id}</span>
      <h2 id="dName">${escapeHtml(a.name)}</h2>
      <p class="d-sub">${escapeHtml(a.typeLabel)} · ${longDay(a.date)} · ${a.time} h</p>
      <div class="d-actions">
        ${waBtn(a, 'confirm')}
        ${waBtn(a, 'reminder')}
      </div>
      ${a.mode === 'online' ? `
      <div class="d-sec d-meet"><h4>Google Meet</h4>
        ${meet ? `<p class="hint" style="margin:0 0 10px">Enlace: <a href="${escapeHtml(meet)}" target="_blank" rel="noopener">${escapeHtml(meet)}</a></p>` : '<p class="hint" style="margin:0 0 10px">Todavía no hay enlace. Creá el evento en Google Calendar, tocá “Agregar videoconferencia de Google Meet” y guardalo: el paciente recibe la invitación. Después pegá el enlace acá para incluirlo en los mensajes.</p>'}
        <a class="btn btn-primary btn-sm" href="${a.gcalInvite}" target="_blank" rel="noopener">Crear evento en Google Calendar</a>
      </div>` : ''}
      <form class="d-sec ap-form" id="apForm">
        <h4>Datos del turno</h4>
        <div class="grid-2">
          <div class="field"><label for="apDate">Día</label><input class="input" id="apDate" type="date" value="${a.date}" required></div>
          <div class="field"><label for="apTime">Hora</label><input class="input" id="apTime" type="time" value="${a.time}" step="300" required></div>
          <div class="field"><label for="apType">Tipo</label><select class="input" id="apType">${Object.entries(META.types).map(([k, v]) => `<option value="${k}"${k === a.type ? ' selected' : ''}>${v.label}</option>`).join('')}</select></div>
          <div class="field"><label for="apMode">Modalidad</label><select class="input" id="apMode"><option value="presencial"${a.mode === 'presencial' ? ' selected' : ''}>Presencial</option><option value="online"${a.mode === 'online' ? ' selected' : ''}>Online · Meet</option></select></div>
        </div>
        <div class="field mt"><label for="apMeet">Enlace de Meet de este turno <span class="opt">(opcional)</span></label><input class="input" id="apMeet" type="url" value="${escapeHtml(a.meetLink || '')}" placeholder="https://meet.google.com/…"></div>
        <div class="field mt"><label for="apNotes">Notas internas</label><textarea class="input" id="apNotes" rows="3" maxlength="1000">${escapeHtml(a.adminNotes || '')}</textarea></div>
        <button class="btn btn-primary btn-sm" type="submit" style="margin-top:12px">Guardar cambios</button>
      </form>
      <div class="d-sec"><h4>Contacto</h4>
        <div class="kv"><span>WhatsApp</span><span>${escapeHtml(a.phone || '—')}</span></div>
        <div class="kv"><span>Email</span><span>${a.email ? `<a href="mailto:${escapeHtml(a.email)}">${escapeHtml(a.email)}</a>` : '—'}</span></div>
        <div class="kv"><span>Pago elegido</span><span>${escapeHtml(a.paymentLabel || '—')}</span></div>
        ${a.notes ? `<div class="kv"><span>Mensaje del paciente</span><span>${escapeHtml(a.notes)}</span></div>` : ''}
        ${a.planCode ? `<div class="kv"><span>Plan</span><span><button type="button" class="lnk" data-plan="${a.planCode}">${a.planCode}</button></span></div>` : ''}
      </div>
      <div class="d-actions">
        <a class="btn btn-ghost btn-sm" href="/api/admin/appointments/${a.id}/ics">Descargar .ics</a>
        ${a.planCode ? `<button type="button" class="btn btn-ghost btn-sm" id="apFollow">Agendar seguimiento</button>` : ''}
      </div>
      <button class="d-danger" id="apDel">Eliminar turno</button>`, (root) => {
      $('#apForm', root).addEventListener('submit', async (e) => {
        e.preventDefault();
        const r = await patchAppt(a.id, {
          date: $('#apDate').value, time: $('#apTime').value, type: $('#apType').value, mode: $('#apMode').value,
          meetLink: $('#apMeet').value, adminNotes: $('#apNotes').value,
        }, 'Turno actualizado');
        if (r) openAppt(a.id);
      });
      const f = $('#apFollow', root);
      if (f) f.addEventListener('click', () => newAppointment({ planCode: a.planCode, name: a.name, phone: a.phone, email: a.email, mode: a.mode, type: 'seguimiento', daysAhead: 28, from: a.date }));
      $('#apDel', root).addEventListener('click', async () => {
        if (!confirm(`¿Eliminar el turno ${a.id} de ${a.name}? Si solo no va a venir, mejor marcalo como “Cancelado”.`)) return;
        try { await api(`/api/admin/appointments/${a.id}`, { method: 'DELETE' }); A().closePanel(); toast('Turno eliminado'); loadAppts(); A().reloadPlans(); }
        catch { toast('No se pudo eliminar'); }
      });
    });
  }

  // ---- Nuevo turno (también desde un plan)
  function newAppointment(pre = {}) {
    const base = pre.from || (META && META.today) || new Date().toISOString().slice(0, 10);
    const date = addDays(base, pre.daysAhead || 1);
    const plans = A().plans();
    A().openPanel(`
      <span class="d-code">Nuevo turno</span>
      <h2 id="dName">${pre.name ? escapeHtml(pre.name) : 'Agendar turno'}</h2>
      <p class="d-sub">${pre.planCode ? 'Asociado al plan ' + pre.planCode : 'Cargá un turno coordinado por WhatsApp, teléfono o en persona.'}</p>
      <form class="d-sec ap-form" id="nForm" novalidate>
        <div class="field"><label for="nPlan">Plan asociado <span class="opt">(opcional)</span></label>
          <select class="input" id="nPlan"><option value="">Sin plan</option>${plans.map((p) => `<option value="${p.code}"${p.code === pre.planCode ? ' selected' : ''}>${p.code} · ${escapeHtml(p.name)}</option>`).join('')}</select></div>
        <div class="grid-2 mt">
          <div class="field"><label for="nName">Nombre</label><input class="input" id="nName" value="${escapeHtml(pre.name || '')}" maxlength="80"></div>
          <div class="field"><label for="nPhone">WhatsApp</label><input class="input" id="nPhone" value="${escapeHtml(pre.phone || '')}" maxlength="40"></div>
          <div class="field"><label for="nDate">Día</label><input class="input" id="nDate" type="date" value="${date}"></div>
          <div class="field"><label for="nTime">Hora</label><input class="input" id="nTime" type="time" value="10:00" step="300"></div>
          <div class="field"><label for="nType">Tipo</label><select class="input" id="nType">${Object.entries((META && META.types) || TYPES).map(([k, v]) => `<option value="${k}"${k === (pre.type || 'seguimiento') ? ' selected' : ''}>${v.label}</option>`).join('')}</select></div>
          <div class="field"><label for="nMode">Modalidad</label><select class="input" id="nMode"><option value="presencial">Presencial</option><option value="online"${pre.mode === 'online' ? ' selected' : ''}>Online · Meet</option></select></div>
        </div>
        <div class="field mt"><label for="nEmail">Email <span class="opt">(para la invitación de Meet)</span></label><input class="input" id="nEmail" type="email" value="${escapeHtml(pre.email || '')}" maxlength="120"></div>
        <div class="field mt"><label for="nStatus">Estado</label><select class="input" id="nStatus"><option value="confirmado">Confirmado</option><option value="pendiente">Pendiente de confirmar</option></select></div>
        <div class="field mt"><label for="nNotes">Notas internas</label><textarea class="input" id="nNotes" rows="2" maxlength="1000"></textarea></div>
        <p class="hint" id="nFree"></p>
        <button class="btn btn-primary" type="submit" style="margin-top:8px">Agendar</button>
      </form>`, (root) => {
      const free = async () => {
        try {
          const r = await api('/api/availability?mode=' + $('#nMode').value);
          const day = r.days.find((d) => d.date === $('#nDate').value);
          $('#nFree').innerHTML = day ? 'Libres ese día: ' + day.slots.map((t) => `<button type="button" class="lnk" data-t="${t}">${t}</button>`).join(' · ') : 'Ese día no hay horarios libres en la agenda pública (igual podés cargarlo).';
        } catch {}
      };
      $('#nFree', root).addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) $('#nTime').value = b.dataset.t; });
      ['#nDate', '#nMode'].forEach((s) => $(s, root).addEventListener('change', free));
      free();
      $('#nPlan', root).addEventListener('change', () => {
        const p = plans.find((x) => x.code === $('#nPlan').value);
        if (!p) return;
        $('#nName').value = p.name; $('#nPhone').value = p.phone; $('#nEmail').value = p.email;
        $('#nMode').value = p.modality === 'online' ? 'online' : 'presencial';
      });
      const submit = async (force) => {
        const body = {
          planCode: $('#nPlan').value, name: $('#nName').value, phone: $('#nPhone').value, email: $('#nEmail').value,
          date: $('#nDate').value, time: $('#nTime').value, type: $('#nType').value, mode: $('#nMode').value,
          status: $('#nStatus').value, adminNotes: $('#nNotes').value, force,
        };
        try {
          const r = await api('/api/admin/appointments', { method: 'POST', body });
          if (body.adminNotes) await api(`/api/admin/appointments/${r.appointment.id}`, { method: 'PATCH', body: { adminNotes: body.adminNotes } });
          toast(`Turno ${r.appointment.id} agendado`);
          await loadAppts(true);
          A().reloadPlans();
          openAppt(r.appointment.id);
        } catch (e) {
          if (e.data && e.data.conflict && confirm(e.message + ' ¿Agendar igual (sobreturno)?')) return submit(true);
          toast(e.message);
        }
      };
      $('#nForm', root).addEventListener('submit', (e) => { e.preventDefault(); submit(false); });
    });
  }

  // ---------------------------------------------------------------- Configuración
  function rangeRow(r) {
    return `<div class="cfg-range">
      <input class="input" type="time" step="900" value="${r.from}" data-k="from" aria-label="Desde">
      <span>a</span>
      <input class="input" type="time" step="900" value="${r.to}" data-k="to" aria-label="Hasta">
      <select class="input" data-k="mode" aria-label="Modalidad">${Object.entries(MODE_OPT).map(([k, l]) => `<option value="${k}"${k === r.mode ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <button type="button" class="rm" data-rm aria-label="Quitar franja">×</button>
    </div>`;
  }
  function renderSettings() {
    const s = SETTINGS;
    $('#cfgWeek').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((d) => `
      <div class="cfg-day" data-day="${d}">
        <strong>${DOW[d]}</strong>
        <div class="cfg-ranges">${(s.week[d] || []).map(rangeRow).join('') || '<span class="hint closed">Sin atención</span>'}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-add>+ Franja</button>
      </div>`).join('');
    $('#cfgSlot').value = s.slotMinutes;
    $('#cfgNotice').value = s.minNoticeHours;
    $('#cfgAhead').value = s.maxDaysAhead;
    $('#cfgMeet').value = s.meetLink || '';
    $('#cfgPayNote').value = s.paymentNote || '';
    renderBlocked();
    $('#cfgPays').innerHTML = s.payments.map(payRow).join('');
    $('#cfgPrices').innerHTML = Object.entries(TYPES).map(([k, v]) => `<div class="field"><label for="pr-${k}">Valor · ${v.label}</label><input class="input" id="pr-${k}" data-price="${k}" value="${escapeHtml(s.prices[k] || '')}" placeholder="Ej.: $ 25.000" maxlength="40"></div>`).join('');
  }
  const payRow = (p) => `<div class="cfg-pay" data-id="${escapeHtml(p.id)}">
      <label class="switch"><input type="checkbox"${p.enabled ? ' checked' : ''} aria-label="Activar ${escapeHtml(p.label)}"><span></span></label>
      <input class="input" value="${escapeHtml(p.label)}" maxlength="60" aria-label="Nombre del medio de pago">
      <button type="button" class="rm" data-rmpay aria-label="Quitar">×</button>
    </div>`;
  function renderBlocked() {
    $('#cfgBlocked').innerHTML = SETTINGS.blocked.length
      ? SETTINGS.blocked.map((d) => `<span class="tag known"><span>${longDay(d)}</span><button type="button" data-unblock="${d}" aria-label="Desbloquear">×</button></span>`).join('')
      : '<span class="hint">No hay días bloqueados.</span>';
  }
  function collectSettings() {
    const week = {};
    $$('.cfg-day').forEach((el) => {
      week[el.dataset.day] = $$('.cfg-range', el).map((r) => ({ from: $('[data-k=from]', r).value, to: $('[data-k=to]', r).value, mode: $('[data-k=mode]', r).value }));
    });
    return {
      week,
      slotMinutes: $('#cfgSlot').value, minNoticeHours: $('#cfgNotice').value, maxDaysAhead: $('#cfgAhead').value,
      blocked: SETTINGS.blocked,
      meetLink: $('#cfgMeet').value.trim(),
      payments: $$('.cfg-pay').map((el) => ({ id: el.dataset.id, label: $('input:not([type=checkbox])', el).value, enabled: $('input[type=checkbox]', el).checked })),
      paymentNote: $('#cfgPayNote').value,
      prices: Object.fromEntries($$('[data-price]').map((i) => [i.dataset.price, i.value])),
    };
  }
  function bindSettings() {
    $('#cfgWeek').addEventListener('click', (e) => {
      const day = e.target.closest('.cfg-day');
      if (e.target.closest('[data-add]')) {
        const box = $('.cfg-ranges', day);
        const closed = $('.closed', box); if (closed) closed.remove();
        const last = $$('.cfg-range', box).pop();
        const from = last ? $('[data-k=to]', last).value : '09:00';
        const h = Math.min(23, +from.slice(0, 2) + 3);
        box.insertAdjacentHTML('beforeend', rangeRow({ from, to: String(h).padStart(2, '0') + ':00', mode: 'ambas' }));
      }
      if (e.target.closest('[data-rm]')) {
        const box = e.target.closest('.cfg-ranges');
        e.target.closest('.cfg-range').remove();
        if (!$('.cfg-range', box)) box.innerHTML = '<span class="hint closed">Sin atención</span>';
      }
    });
    $('#cfgBlockAdd').addEventListener('click', () => {
      const d = $('#cfgBlockDate').value;
      if (!d) return toast('Elegí una fecha');
      if (!SETTINGS.blocked.includes(d)) SETTINGS.blocked = [...SETTINGS.blocked, d].sort();
      renderBlocked();
      $('#cfgBlockDate').value = '';
    });
    $('#cfgBlocked').addEventListener('click', (e) => {
      const b = e.target.closest('[data-unblock]');
      if (b) { SETTINGS.blocked = SETTINGS.blocked.filter((d) => d !== b.dataset.unblock); renderBlocked(); }
    });
    $('#cfgPayAdd').addEventListener('click', () => {
      $('#cfgPays').insertAdjacentHTML('beforeend', payRow({ id: 'pago' + Date.now().toString(36), label: '', enabled: true }));
      $$('.cfg-pay input:not([type=checkbox])').pop().focus();
    });
    $('#cfgPays').addEventListener('click', (e) => { if (e.target.closest('[data-rmpay]')) e.target.closest('.cfg-pay').remove(); });
    $('#cfgForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = collectSettings();
      if (body.meetLink && !/^https:\/\/meet\.google\.com\/[\w-]+/.test(body.meetLink)) { $('#cfgMeet').classList.add('invalid'); return toast('El enlace de Meet debe empezar con https://meet.google.com/'); }
      $('#cfgMeet').classList.remove('invalid');
      try {
        const r = await api('/api/admin/settings', { method: 'PUT', body });
        SETTINGS = r.settings;
        renderSettings();
        toast('Configuración guardada');
      } catch (err) { toast(err.message || 'No se pudo guardar'); }
    });
  }

  // ---------------------------------------------------------------- Eventos generales
  document.addEventListener('click', (e) => {
    const plan = e.target.closest('[data-plan]');
    if (plan) { A().openPlan(plan.dataset.plan); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) { openAppt(ed.dataset.edit); return; }
    const item = e.target.closest('.ag-item');
    if (item && !e.target.closest('a, button, select')) openAppt(item.dataset.id);
    const k = e.target.closest('[data-agf]');
    if (k) { $('#agStatus').value = k.dataset.agf; when = 'next'; $$('#agWhen button').forEach((b) => b.classList.toggle('on', b.dataset.when === 'next')); renderAgenda(); }
    const w = e.target.closest('#agWhen [data-when]');
    if (w) { when = w.dataset.when; $$('#agWhen button').forEach((b) => b.classList.toggle('on', b === w)); renderAgenda(); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches('select.ap-status')) patchAppt(e.target.dataset.id, { status: e.target.value }, 'Estado actualizado');
    if (e.target.id === 'agStatus') renderAgenda();
  });

  window.TLAgenda = {
    async boot() {
      if (booted) return;
      booted = true;
      bindSettings();
      $('#agNew').addEventListener('click', () => newAppointment({}));
      await Promise.all([loadAppts(true), loadSettings().catch(() => {})]);
      setInterval(() => loadAppts(true), 60000);
    },
    show(name) {
      if (name === 'agenda') loadAppts(true);
      if (name === 'config' && SETTINGS) renderSettings();
    },
    newAppointment: (pre) => { if (!META) loadAppts(true).then(() => newAppointment(pre)); else newAppointment(pre); },
  };
})();
