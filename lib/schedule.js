// Agenda: disponibilidad semanal, turnos libres, zona horaria del consultorio y eventos de calendario.

const DEFAULT_TZ = 'America/Argentina/Buenos_Aires';

const TYPES = {
  primera: { label: 'Primera consulta', minutes: 60 },
  seguimiento: { label: 'Control / seguimiento', minutes: 40 },
  plan: { label: 'Entrega del plan alimentario', minutes: 45 },
};
const MODES = { presencial: 'Presencial · consultorio', online: 'Online · Google Meet' };
const STATUSES = { pendiente: 'Pendiente de confirmar', confirmado: 'Confirmado', realizado: 'Realizado', ausente: 'No asistió', cancelado: 'Cancelado' };

const range = (from, to, mode = 'ambas') => ({ from, to, mode });
function defaultSettings(tz) {
  const weekday = [range('09:00', '13:00'), range('15:00', '19:00')];
  return {
    timezone: tz || DEFAULT_TZ,
    slotMinutes: 60,
    minNoticeHours: 12,
    maxDaysAhead: 45,
    // 0 = domingo … 6 = sábado
    week: { 0: [], 1: weekday, 2: weekday, 3: weekday, 4: weekday, 5: [range('09:00', '13:00')], 6: [] },
    blocked: [],
    meetLink: '',
    payments: [
      { id: 'transferencia', label: 'Transferencia bancaria', enabled: true },
      { id: 'mercadopago', label: 'Mercado Pago', enabled: true },
      { id: 'efectivo', label: 'Efectivo (solo presencial)', enabled: true },
      { id: 'tarjeta', label: 'Tarjeta de débito o crédito', enabled: false },
    ],
    paymentNote: 'Los datos para el pago te llegan por WhatsApp al confirmar el turno.',
    prices: { primera: '', seguimiento: '', plan: '' },
  };
}

// ---------------------------------------------------------------- Validación de configuración
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const toHHMM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const clean = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '');

function sanitizeSettings(input, current) {
  const s = { ...current };
  const n = (v, a, b, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(b, Math.max(a, Math.round(x))) : d; };
  if (input.slotMinutes != null) s.slotMinutes = n(input.slotMinutes, 15, 180, current.slotMinutes);
  if (input.minNoticeHours != null) s.minNoticeHours = n(input.minNoticeHours, 0, 168, current.minNoticeHours);
  if (input.maxDaysAhead != null) s.maxDaysAhead = n(input.maxDaysAhead, 1, 180, current.maxDaysAhead);
  if (input.week && typeof input.week === 'object') {
    const week = {};
    for (let d = 0; d < 7; d++) {
      if (input.week[d] === undefined) { week[d] = current.week[d] || []; continue; }
      const ranges = Array.isArray(input.week[d]) ? input.week[d] : [];
      week[d] = ranges
        .filter((r) => r && HHMM.test(r.from) && HHMM.test(r.to) && toMin(r.to) > toMin(r.from))
        .slice(0, 6)
        .map((r) => range(r.from, r.to, ['presencial', 'online'].includes(r.mode) ? r.mode : 'ambas'));
    }
    s.week = week;
  }
  if (Array.isArray(input.blocked)) s.blocked = [...new Set(input.blocked.filter((d) => DATE.test(d)))].sort().slice(-200);
  if (input.meetLink != null) {
    const link = clean(input.meetLink, 200);
    s.meetLink = /^https:\/\/meet\.google\.com\/[\w-]+/.test(link) || link === '' ? link : current.meetLink;
  }
  if (Array.isArray(input.payments)) {
    s.payments = input.payments.slice(0, 10)
      .map((p, i) => ({ id: clean(p.id, 30) || `pago${i}`, label: clean(p.label, 60), enabled: Boolean(p.enabled) }))
      .filter((p) => p.label);
  }
  if (input.paymentNote != null) s.paymentNote = clean(input.paymentNote, 300);
  if (input.prices && typeof input.prices === 'object') {
    s.prices = Object.fromEntries(Object.keys(TYPES).map((k) => [k, clean(input.prices[k], 40)]));
  }
  return s;
}

// ---------------------------------------------------------------- Zona horaria
function partsInTz(date, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
}
// "2026-12-10" + "15:00" en la zona del consultorio -> Date (instante UTC)
function zonedToUtc(dateStr, timeStr, tz) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = partsInTz(new Date(guess), tz);
  const [py, pmo, pd] = p.date.split('-').map(Number);
  const asUtc = Date.UTC(py, pmo - 1, pd, Math.floor(p.minutes / 60), p.minutes % 60);
  return new Date(guess - (asUtc - guess));
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const weekdayOf = (dateStr) => new Date(dateStr + 'T12:00:00Z').getUTCDay();

// ---------------------------------------------------------------- Disponibilidad
function slotsForDay(settings, dateStr, mode) {
  const ranges = settings.week[weekdayOf(dateStr)] || [];
  const out = [];
  for (const r of ranges) {
    if (mode && r.mode !== 'ambas' && r.mode !== mode) continue;
    for (let m = toMin(r.from); m + settings.slotMinutes <= toMin(r.to); m += settings.slotMinutes) out.push(toHHMM(m));
  }
  return [...new Set(out)].sort();
}

function isTaken(appointments, date, time, ignoreId) {
  return appointments.some((a) => a.date === date && a.time === time && a.status !== 'cancelado' && (!ignoreId || a.id !== ignoreId));
}

function availability(settings, appointments, mode, now = new Date()) {
  const tz = settings.timezone;
  const today = partsInTz(now, tz).date;
  const earliest = now.getTime() + settings.minNoticeHours * 3600 * 1000;
  const days = [];
  for (let i = 0; i <= settings.maxDaysAhead; i++) {
    const date = addDays(today, i);
    if (settings.blocked.includes(date)) continue;
    const slots = slotsForDay(settings, date, mode).filter((t) =>
      zonedToUtc(date, t, tz).getTime() >= earliest && !isTaken(appointments, date, t));
    if (slots.length) days.push({ date, slots });
  }
  return { timezone: tz, today, until: addDays(today, settings.maxDaysAhead), days };
}

function isBookable(settings, appointments, date, time, mode, now = new Date()) {
  const a = availability(settings, appointments, mode, now);
  const day = a.days.find((d) => d.date === date);
  return Boolean(day && day.slots.includes(time));
}

// ---------------------------------------------------------------- Calendario (.ics y Google Calendar)
const icsDate = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsEsc = (s) => String(s || '').replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');

function eventInfo(appt, settings, brand) {
  const start = zonedToUtc(appt.date, appt.time, settings.timezone);
  const end = new Date(start.getTime() + (appt.duration || settings.slotMinutes) * 60000);
  const online = appt.mode === 'online';
  const title = `${TYPES[appt.type] ? TYPES[appt.type].label : 'Consulta'} · ${brand.name || 'Taís Löwe'} Nutricionista`;
  const meet = appt.meetLink || settings.meetLink;
  const location = online ? (meet || 'Google Meet (el enlace llega al confirmar)') : (brand.address || 'Consultorio');
  const details = [
    `Turno ${appt.id}`,
    online ? (meet ? `Enlace de Google Meet: ${meet}` : 'Consulta online por Google Meet. El enlace llega al confirmar el turno.') : `Consultorio: ${brand.address || ''}`,
    brand.whatsapp ? `WhatsApp: ${brand.whatsapp}` : '',
  ].filter(Boolean).join('\n');
  return { start, end, title, location, details };
}

function ics(appt, settings, brand) {
  const e = eventInfo(appt, settings, brand);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tais Lowe//Turnos//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appt.id}-${appt.createdAt}@taislowe`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(e.end)}`,
    `SUMMARY:${icsEsc(e.title)}`,
    `LOCATION:${icsEsc(e.location)}`,
    `DESCRIPTION:${icsEsc(e.details)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Recordatorio de turno', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

// Enlace "Crear evento en Google Calendar". Con el email del paciente como invitado,
// Google Calendar permite agregar la videollamada de Meet y envía la invitación.
function googleCalendarUrl(appt, settings, brand, { invite } = {}) {
  const e = eventInfo(appt, settings, brand);
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: invite ? `${e.title.split(' · ')[0]} · ${appt.name}` : e.title,
    dates: `${icsDate(e.start)}/${icsDate(e.end)}`,
    details: e.details,
    location: e.location,
    ctz: settings.timezone,
  });
  if (invite && appt.email) q.set('add', appt.email);
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}

module.exports = {
  TYPES, MODES, STATUSES, DATE, HHMM,
  defaultSettings, sanitizeSettings, availability, isBookable, isTaken, partsInTz, ics, googleCalendarUrl, addDays,
};
