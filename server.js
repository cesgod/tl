// Servidor: landing, portal de planes y panel de administración.
// Uso: node server.js
// Variables de entorno opcionales:
//   PORT            puerto (default: config.json o 3000)
//   ADMIN_PASSWORD  contraseña del panel (tiene prioridad sobre config.json)
//   DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD  si están, los datos se guardan en MySQL
//   DATA_DIR        sin MySQL: carpeta donde se guarda plans.json (usar un disco persistente en producción)
//   TRUST_PROXY=1   cuando corre detrás de un proxy/hosting (Render, Railway, Nginx): usa la IP real y cookies seguras
//   TRUST_PROXY=cloudflare  igual, pero toma la IP que informa Cloudflare (hosting Node.js de GoDaddy)
//   NODE_ENV=production  bloquea el panel si la contraseña sigue siendo la de ejemplo

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const engine = require('./lib/engine');
const { DISLIKE_OPTIONS } = require('./lib/foods');
const { planDocument, shoppingDocument, anamnesisDocument } = require('./lib/render');
const schedule = require('./lib/schedule');
const { shoppingWithEquivalents, exchanges } = require('./lib/shopping');
const anamnesis = require('./lib/anamnesis');
const { createStore } = require('./lib/store');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const CONFIG_FILE = path.join(ROOT, 'config.json');

const config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
const PORT = Number(process.env.PORT) || config.port || 3000;
// Se recortan espacios y saltos de línea que suelen colarse al pegar el valor en el hosting
const ENV_PASSWORD = String(process.env.ADMIN_PASSWORD || '').trim();
const ADMIN_PASSWORD = ENV_PASSWORD || String(config.adminPassword || '').trim();
const PASSWORD_SOURCE = ENV_PASSWORD ? 'env' : 'config';
const PLACEHOLDER_PASSWORD = 'cambiar-esta-clave';
// Algunos hostings no dejan definir NODE_ENV: si hay base MySQL también se considera producción
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.DB_HOST);
const CLOUDFLARE = process.env.TRUST_PROXY === 'cloudflare';
const TRUST_PROXY = CLOUDFLARE || process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';
// En producción no se permite entrar con la contraseña de ejemplo
const ADMIN_ENABLED = Boolean(ADMIN_PASSWORD) && !(IS_PROD && ADMIN_PASSWORD === PLACEHOLDER_PASSWORD);

// ---------------------------------------------------------------- Almacenamiento
// Completa lo que falte (bases creadas con versiones anteriores)
function normalize(d) {
  const settings = { ...schedule.defaultSettings(config.timezone), ...(d.settings || {}) };
  settings.timezone = config.timezone || settings.timezone;
  // Mercado Pago no opera en Paraguay: se quita también de configuraciones ya guardadas
  settings.payments = settings.payments.filter((x) => x.id !== 'mercadopago');
  return { ...d, seq: d.seq || 0, plans: d.plans || [], appointments: d.appointments || [], apptSeq: d.apptSeq || 0, settings };
}
const store = createStore({ dataDir: DATA_DIR, normalize });
// Los asigna store.run() en cada pedido, que se atienden de a uno
let db = null;
let save = null;
const findPlan = (code) => db.plans.find((p) => p.code === code);
const findAppt = (id) => db.appointments.find((a) => a.id === id);
function tokenEq(given, expected) {
  return typeof given === 'string' && typeof expected === 'string' && given.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

// ---------------------------------------------------------------- Sesiones admin
const sessions = new Map(); // token -> expiresAt
const SESSION_MS = 1000 * 60 * 60 * 12;

function sha(s) {
  return crypto.createHash('sha256').update(String(s)).digest();
}
function checkPassword(pw) {
  return crypto.timingSafeEqual(sha(pw), sha(ADMIN_PASSWORD));
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((c) => {
    const i = c.indexOf('=');
    return [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1).trim())];
  }));
}
function isAdmin(req) {
  const t = cookies(req).tl_admin;
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}

function clientIp(req) {
  if (TRUST_PROXY) {
    // Cloudflare siempre reescribe esta cabecera: el visitante no puede falsificarla
    const cf = CLOUDFLARE && String(req.headers['cf-connecting-ip'] || '').trim();
    if (cf) return cf;
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || '';
}
function isHttps(req) {
  return Boolean(req.socket.encrypted) || (TRUST_PROXY && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');
}
function sessionCookie(req, value, maxAge) {
  return `tl_admin=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
}

// Límite simple de intentos por IP
const hits = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [id, arr] of hits) if (!arr.length || now - arr[arr.length - 1] > 60 * 60 * 1000) hits.delete(id);
  for (const [t, exp] of sessions) if (exp < now) sessions.delete(t);
}, 10 * 60 * 1000).unref();
function rateLimited(req, key, max, windowMs) {
  const id = key + ':' + clientIp(req);
  const now = Date.now();
  const arr = (hits.get(id) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(id, arr);
  return arr.length > max;
}

// ---------------------------------------------------------------- Utilidades HTTP
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json',
};

function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}

// Se lee una sola vez y antes de tomar la base, para que una conexión lenta no frene a las demás
function readBody(req) {
  if (!req.bodyPromise) req.bodyPromise = parseBody(req);
  return req.bodyPromise;
}
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 100 * 1024) { reject(new Error('too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('bad_json')); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const routes = { '/': '/index.html', '/portal': '/portal.html', '/admin': '/admin.html', '/turnos': '/turnos.html' };
  const rel = routes[pathname] || pathname;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Prohibido');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'No encontrado');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(buf);
  });
}

function publicConfig() {
  const c = config.brand;
  return { ...c, whatsappNumber: String(c.whatsapp || '').replace(/\D/g, '') };
}

function summary(p) {
  const d = p.input;
  const t = p.result ? p.result.targets : {};
  const next = db.appointments
    .filter((a) => a.planCode === p.code && a.status !== 'cancelado' && a.status !== 'realizado' && a.status !== 'ausente')
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  return {
    code: p.code,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    status: p.status,
    pending: !p.result, // faltan medidas (consulta presencial)
    modality: d.personal.modality || 'online',
    contact: p.contact || null,
    name: d.personal.name,
    email: d.personal.email,
    phone: d.personal.phone,
    sex: d.personal.sex,
    age: d.personal.age,
    weight: d.personal.weight,
    height: d.personal.height,
    goal: d.goal.type,
    goalLabel: engine.labels.GOALS[d.goal.type].label,
    diet: d.food.diet,
    kcal: t.kcal || null,
    protein: t.protein || null,
    carbs: t.carbs || null,
    fat: t.fat || null,
    tdee: t.tdee || null,
    flags: p.result ? p.result.flags.length : 0,
    nextAppointment: next ? { id: next.id, date: next.date, time: next.time } : null,
    notes: p.notes || '',
  };
}

// ---------------------------------------------------------------- Turnos
function bookingInfo() {
  const s = db.settings;
  return {
    types: Object.entries(schedule.TYPES).map(([id, v]) => ({ id, label: v.label, price: s.prices[id] || '' })),
    modes: Object.entries(schedule.MODES).map(([id, label]) => ({ id, label })),
    payments: s.payments.filter((x) => x.enabled).map(({ id, label }) => ({ id, label })),
    paymentNote: s.paymentNote,
    slotMinutes: s.slotMinutes,
    timezone: s.timezone,
    address: config.brand.address,
  };
}

function validateAppointment(b, { admin } = {}) {
  const errors = [];
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const a = {
    type: schedule.TYPES[b.type] ? b.type : 'primera',
    mode: b.mode === 'online' ? 'online' : 'presencial',
    date: schedule.DATE.test(b.date) ? b.date : '',
    time: schedule.HHMM.test(b.time) ? b.time : '',
    name: str(b.name, 80),
    phone: str(b.phone, 40),
    email: str(b.email, 120),
    payment: str(b.payment, 30),
    notes: str(b.notes, 500),
  };
  if (!a.date) errors.push('Fecha');
  if (!a.time) errors.push('Horario');
  if (a.name.length < 2) errors.push('Nombre');
  if (!admin && a.phone.replace(/\D/g, '').length < 6) errors.push('WhatsApp');
  if (a.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) errors.push('Email');
  const payments = db.settings.payments.filter((x) => x.enabled).map((x) => x.id);
  if (a.payment && !payments.includes(a.payment) && !admin) a.payment = '';
  return { errors, a };
}

function apptView(a) {
  const { token, ...rest } = a;
  return {
    ...rest,
    typeLabel: (schedule.TYPES[a.type] || {}).label,
    modeLabel: schedule.MODES[a.mode],
    statusLabel: schedule.STATUSES[a.status],
    paymentLabel: (db.settings.payments.find((x) => x.id === a.payment) || {}).label || '',
    gcalInvite: schedule.googleCalendarUrl(a, db.settings, config.brand, { invite: true }),
  };
}

function createAppointment(a, extra) {
  db.apptSeq += 1;
  const now = new Date().toISOString();
  const appt = {
    id: 'T-' + String(db.apptSeq).padStart(4, '0'),
    token: crypto.randomBytes(12).toString('hex'),
    createdAt: now,
    updatedAt: now,
    duration: db.settings.slotMinutes,
    status: 'pendiente',
    meetLink: '',
    adminNotes: '',
    planCode: null,
    ...a,
    ...extra,
  };
  db.appointments.push(appt);
  return appt;
}

function csvCell(v) {
  const s = String(v == null ? '' : v);
  const safe = /^[=+\-@]/.test(s) && !/^[+\-][\d\s().-]+$/.test(s) ? "'" + s : s; // evita inyección de fórmulas
  return '"' + safe.replace(/"/g, '""') + '"';
}

const STATUSES = ['nuevo', 'contacto_solicitado', 'en_seguimiento', 'entregado', 'descartado'];

// ---------------------------------------------------------------- API
async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (m === 'GET' && p === '/api/config') return send(res, 200, publicConfig());
  // Diagnóstico sin datos sensibles: de dónde sale la contraseña y si el panel está activo
  if (m === 'GET' && p === '/api/health') {
    const storageOk = await store.ping().then(() => true, () => false);
    return send(res, 200, { ok: true, storage: store.kind, storageOk, storageTls: store.tls, admin: ADMIN_ENABLED ? 'enabled' : 'disabled', passwordSource: PASSWORD_SOURCE, production: IS_PROD });
  }

  if (m === 'GET' && p === '/api/options') {
    const L = engine.labels;
    const map = (o, f = (v) => v) => Object.entries(o).map(([id, v]) => ({ id, label: f(v) }));
    return send(res, 200, {
      goals: map(L.GOALS, (v) => v.label),
      occupation: map(L.OCCUPATION, (v) => v.label),
      steps: map(L.STEPS, (v) => v.label),
      trainings: map(L.TRAINING_TYPES, (v) => v.label),
      conditions: map(L.CONDITIONS),
      allergens: map(L.ALLERGENS),
      diets: map(L.DIETS),
      foods: DISLIKE_OPTIONS,
      anamnesis: anamnesis.schema(),
    });
  }

  if (m === 'POST' && p === '/api/plans') {
    if (rateLimited(req, 'plan', 10, 60 * 60 * 1000)) return send(res, 429, { error: 'Demasiadas solicitudes. Probá de nuevo más tarde.' });
    const body = await readBody(req);
    const { errors, data } = engine.validate(body);
    if (errors.length) return send(res, 400, { error: 'Revisá estos datos: ' + errors.join(', '), fields: errors });
    db.seq += 1;
    const code = 'TL-' + String(db.seq).padStart(4, '0');
    const token = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();
    const seed = crypto.randomInt(1, 2 ** 31);
    const result = engine.generate(data, seed);
    db.plans.push({ code, token, seed, createdAt: now, updatedAt: now, status: 'nuevo', input: data, result, notes: '' });
    await save();
    // Solo se devuelve el código: el plan queda reservado para la consulta.
    return send(res, 201, { code, token, name: data.personal.name.split(' ')[0], pending: !result, modality: data.personal.modality });
  }

  // ---- Turnos (público)
  if (m === 'GET' && p === '/api/booking-info') return send(res, 200, bookingInfo());

  if (m === 'GET' && p === '/api/availability') {
    const mode = url.searchParams.get('mode') === 'online' ? 'online' : 'presencial';
    return send(res, 200, schedule.availability(db.settings, db.appointments, mode));
  }

  if (m === 'POST' && p === '/api/appointments') {
    if (rateLimited(req, 'appt', 6, 60 * 60 * 1000)) return send(res, 429, { error: 'Demasiadas reservas desde esta conexión. Escribinos por WhatsApp.' });
    const body = await readBody(req);
    if (body.website) return send(res, 201, { ok: true }); // trampa para bots
    const { errors, a } = validateAppointment(body);
    if (errors.length) return send(res, 400, { error: 'Revisá estos datos: ' + errors.join(', ') });
    if (!schedule.isBookable(db.settings, db.appointments, a.date, a.time, a.mode)) {
      return send(res, 409, { error: 'Ese horario ya no está disponible. Elegí otro, por favor.' });
    }
    const plan = body.planCode ? findPlan(String(body.planCode)) : null;
    const linked = plan && tokenEq(body.planToken, plan.token) ? plan : null;
    const appt = createAppointment(a, { source: 'web', planCode: linked ? linked.code : null });
    if (linked) {
      linked.contact = { channel: 'turno', appointment: appt.id, at: appt.createdAt, preferredTime: `${a.date} ${a.time}` };
      if (linked.status === 'nuevo') linked.status = 'contacto_solicitado';
      linked.updatedAt = appt.createdAt;
    }
    await save();
    return send(res, 201, {
      id: appt.id,
      token: appt.token,
      date: appt.date,
      time: appt.time,
      type: appt.type,
      mode: appt.mode,
      typeLabel: schedule.TYPES[appt.type].label,
      modeLabel: schedule.MODES[appt.mode],
      paymentLabel: (db.settings.payments.find((x) => x.id === appt.payment) || {}).label || '',
      paymentNote: db.settings.paymentNote,
      gcalUrl: schedule.googleCalendarUrl(appt, db.settings, config.brand),
      icsUrl: `/api/appointments/${appt.id}/ics?t=${appt.token}`,
      planLinked: Boolean(linked),
    });
  }

  const icsMatch = p.match(/^\/api\/appointments\/(T-\d{4,})\/ics$/);
  if (m === 'GET' && icsMatch) {
    const appt = findAppt(icsMatch[1]);
    if (!appt || !tokenEq(url.searchParams.get('t'), appt.token)) return send(res, 404, 'No encontrado');
    return send(res, 200, schedule.ics(appt, db.settings, config.brand), {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="turno-${appt.id}.ics"`,
    });
  }

  const contactMatch = p.match(/^\/api\/plans\/(TL-\d{4,})\/contact$/);
  if (m === 'POST' && contactMatch) {
    const plan = findPlan(contactMatch[1]);
    const body = await readBody(req);
    if (!plan || !tokenEq(body.token, plan.token)) return send(res, 404, { error: 'Plan no encontrado' });
    plan.contact = {
      channel: body.channel === 'callback' ? 'callback' : 'whatsapp',
      preferredTime: typeof body.preferredTime === 'string' ? body.preferredTime.slice(0, 60) : '',
      at: new Date().toISOString(),
    };
    if (plan.status === 'nuevo') plan.status = 'contacto_solicitado';
    plan.updatedAt = new Date().toISOString();
    await save();
    return send(res, 200, { ok: true });
  }

  // ---- Admin
  if (m === 'POST' && p === '/api/admin/login') {
    if (!ADMIN_ENABLED) return send(res, 503, { error: 'Panel deshabilitado: configurá la variable ADMIN_PASSWORD en el hosting.' });
    if (rateLimited(req, 'login', 8, 15 * 60 * 1000)) return send(res, 429, { error: 'Demasiados intentos. Esperá unos minutos.' });
    const body = await readBody(req);
    if (typeof body.password !== 'string' || !checkPassword(body.password.trim())) return send(res, 401, { error: 'Contraseña incorrecta' });
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, Date.now() + SESSION_MS);
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, token, SESSION_MS / 1000) });
  }
  if (m === 'POST' && p === '/api/admin/logout') {
    sessions.delete(cookies(req).tl_admin);
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }

  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(req)) return send(res, 401, { error: 'No autorizado' });

    if (m === 'GET' && p === '/api/admin/session') return send(res, 200, { ok: true });

    if (m === 'GET' && p === '/api/admin/plans') {
      return send(res, 200, { plans: db.plans.map(summary).reverse(), statuses: STATUSES });
    }

    // ---- Agenda
    if (m === 'GET' && p === '/api/admin/appointments') {
      const list = db.appointments.map(apptView).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      return send(res, 200, { appointments: list, statuses: schedule.STATUSES, types: schedule.TYPES, modes: schedule.MODES, today: schedule.partsInTz(new Date(), db.settings.timezone).date });
    }
    if (m === 'POST' && p === '/api/admin/appointments') {
      const body = await readBody(req);
      const plan = body.planCode ? findPlan(String(body.planCode)) : null;
      if (plan) {
        body.name = body.name || plan.input.personal.name;
        body.phone = body.phone || plan.input.personal.phone;
        body.email = body.email || plan.input.personal.email;
      }
      const { errors, a } = validateAppointment(body, { admin: true });
      if (errors.length) return send(res, 400, { error: 'Revisá estos datos: ' + errors.join(', ') });
      if (schedule.isTaken(db.appointments, a.date, a.time) && !body.force) {
        return send(res, 409, { error: 'Ya hay un turno en ese horario.', conflict: true });
      }
      const status = schedule.STATUSES[body.status] ? body.status : 'confirmado';
      const appt = createAppointment(a, { source: 'admin', status, planCode: plan ? plan.code : null, meetLink: typeof body.meetLink === 'string' ? body.meetLink.trim().slice(0, 200) : '' });
      if (plan && plan.status === 'nuevo') { plan.status = 'en_seguimiento'; plan.updatedAt = appt.createdAt; }
      await save();
      return send(res, 201, { appointment: apptView(appt) });
    }
    const apptMatch = p.match(/^\/api\/admin\/appointments\/(T-\d{4,})(\/ics)?$/);
    if (apptMatch) {
      const appt = findAppt(apptMatch[1]);
      if (!appt) return send(res, 404, { error: 'Turno no encontrado' });
      if (apptMatch[2] && m === 'GET') {
        return send(res, 200, schedule.ics(appt, db.settings, config.brand), {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': `attachment; filename="turno-${appt.id}.ics"`,
        });
      }
      if (m === 'PATCH') {
        const body = await readBody(req);
        if (schedule.STATUSES[body.status]) appt.status = body.status;
        if (typeof body.meetLink === 'string') appt.meetLink = body.meetLink.trim().slice(0, 200);
        if (typeof body.adminNotes === 'string') appt.adminNotes = body.adminNotes.slice(0, 1000);
        if (body.mode === 'online' || body.mode === 'presencial') appt.mode = body.mode;
        if (schedule.TYPES[body.type]) appt.type = body.type;
        if (body.date || body.time) {
          const date = schedule.DATE.test(body.date) ? body.date : appt.date;
          const time = schedule.HHMM.test(body.time) ? body.time : appt.time;
          if ((date !== appt.date || time !== appt.time) && schedule.isTaken(db.appointments, date, time, appt.id) && !body.force) {
            return send(res, 409, { error: 'Ya hay un turno en ese horario.', conflict: true });
          }
          appt.date = date;
          appt.time = time;
        }
        appt.updatedAt = new Date().toISOString();
        await save();
        return send(res, 200, { appointment: apptView(appt) });
      }
      if (m === 'DELETE') {
        db.appointments = db.appointments.filter((x) => x.id !== appt.id);
        await save();
        return send(res, 200, { ok: true });
      }
    }

    // ---- Configuración de agenda y pagos
    if (p === '/api/admin/settings') {
      if (m === 'GET') return send(res, 200, { settings: db.settings, types: schedule.TYPES });
      if (m === 'PUT') {
        const body = await readBody(req);
        db.settings = schedule.sanitizeSettings(body, db.settings);
        await save();
        return send(res, 200, { settings: db.settings });
      }
    }

    if (m === 'GET' && p === '/api/admin/export.csv') {
      const cols = ['code', 'createdAt', 'status', 'modality', 'pending', 'name', 'email', 'phone', 'sex', 'age', 'weight', 'height', 'goalLabel', 'diet', 'tdee', 'kcal', 'protein', 'carbs', 'fat', 'notes'];
      const rows = [cols.join(',')].concat(db.plans.map(summary).map((s) => cols.map((c) => csvCell(s[c])).join(',')));
      return send(res, 200, '﻿' + rows.join('\r\n'), {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="planes-tais-lowe-${new Date().toISOString().slice(0, 10)}.csv"`,
      });
    }

    const one = p.match(/^\/api\/admin\/plans\/(TL-\d{4,})(\/download|\/shopping|\/anamnesis)?$/);
    if (one) {
      const plan = findPlan(one[1]);
      if (!plan) return send(res, 404, { error: 'Plan no encontrado' });

      if (one[2] === '/anamnesis' && m === 'GET') {
        const safe = plan.input.personal.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
        const inline = url.searchParams.get('inline') === '1';
        return send(res, 200, anamnesisDocument(plan, config.brand), {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="anamnesis-${plan.code}-${safe}.html"`,
        });
      }
      if (one[2] && m === 'GET') {
        if (!plan.result) return send(res, 409, 'Este plan todavía no tiene medidas: cargalas en el panel para generarlo.');
        const isShop = one[2] === '/shopping';
        const html = isShop ? shoppingDocument(plan, config.brand) : planDocument(plan, config.brand);
        const inline = url.searchParams.get('inline') === '1';
        const safeName = plan.input.personal.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
        return send(res, 200, html, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${isShop ? 'compras' : 'plan'}-${plan.code}-${safeName}.html"`,
        });
      }
      if (m === 'GET') {
        const { token, ...rest } = plan;
        const equivalents = plan.result ? { shopping: shoppingWithEquivalents(plan.result), exchanges: exchanges(plan.input) } : null;
        const appointments = db.appointments.filter((a) => a.planCode === plan.code).map(apptView);
        return send(res, 200, { ...rest, summary: summary(plan), equivalents, appointments, anamnesis: anamnesis.describe(plan.input.anamnesis) });
      }
      if (m === 'PATCH') {
        const body = await readBody(req);
        if (STATUSES.includes(body.status)) plan.status = body.status;
        if (typeof body.notes === 'string') plan.notes = body.notes.slice(0, 2000);
        // Medidas tomadas en consulta -> se (re)calcula el plan
        if (body.measures && typeof body.measures === 'object') {
          const ms = body.measures;
          const inRange = (v, a, b) => { const n = Number(v); return Number.isFinite(n) && n >= a && n <= b ? Math.round(n * 10) / 10 : null; };
          const weight = inRange(ms.weight, 30, 300);
          const height = inRange(ms.height, 120, 230);
          if (weight == null || height == null) return send(res, 400, { error: 'Ingresá peso (30–300 kg) y altura (120–230 cm).' });
          const waist = ms.waist === '' || ms.waist == null ? null : inRange(ms.waist, 40, 200);
          if (ms.waist !== '' && ms.waist != null && waist == null) return send(res, 400, { error: 'La cintura debe estar entre 40 y 200 cm.' });
          const age = ms.age != null && ms.age !== '' ? inRange(ms.age, 14, 99) : plan.input.personal.age;
          Object.assign(plan.input.personal, { weight, height, waist, age: age || plan.input.personal.age });
          plan.measuredAt = new Date().toISOString();
          plan.result = engine.generate(plan.input, plan.seed || crypto.randomInt(1, 2 ** 31));
        }
        if (body.regenerate && plan.result) {
          plan.seed = crypto.randomInt(1, 2 ** 31);
          plan.result = engine.generate(plan.input, plan.seed);
        }
        plan.updatedAt = new Date().toISOString();
        await save();
        return send(res, 200, { ok: true, summary: summary(plan) });
      }
      if (m === 'DELETE') {
        db.plans = db.plans.filter((x) => x.code !== plan.code);
        db.appointments.forEach((a) => { if (a.planCode === plan.code) a.planCode = null; });
        await save();
        return send(res, 200, { ok: true });
      }
    }
  }

  return send(res, 404, { error: 'No encontrado' });
}

// Rutas que no usan la base
const NO_DB = new Set(['/api/config', '/api/health', '/api/options', '/api/admin/login', '/api/admin/logout', '/api/admin/session']);
async function handleApi(req, res, url) {
  const p = url.pathname;
  const writes = req.method !== 'GET' && req.method !== 'HEAD';
  if (writes) await readBody(req);
  if (NO_DB.has(p) || (p.startsWith('/api/admin/') && !isAdmin(req))) return api(req, res, url);
  return store.run(writes, (data, commit) => {
    db = data;
    save = commit;
    return api(req, res, url);
  });
}

// ---------------------------------------------------------------- Servidor
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // Cabeceras de seguridad para todas las respuestas
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (IS_PROD && isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método no permitido');
    return serveStatic(req, res, url.pathname);
  } catch (e) {
    if (e.message === 'bad_json' || e.message === 'too_large') return send(res, 400, { error: 'Solicitud inválida' });
    console.error(e);
    if (res.headersSent) return res.end();
    return send(res, 500, { error: 'Error interno' });
  }
});

// No se atiende a nadie hasta que la base esté lista
async function start() {
  for (let attempt = 1; ; attempt++) {
    try { await store.init(); break; } catch (e) {
      console.error(`No se pudo preparar la base (intento ${attempt}): ${e.message}`);
      if (attempt >= 5) process.exit(1);
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
  server.listen(PORT, () => {
    console.log(`Taís Löwe · servidor en http://localhost:${PORT}`);
    console.log(`  Landing: /   Portal: /portal   Admin: /admin`);
    console.log(`  Datos en: ${store.location}`);
    console.log(`  Contraseña del panel tomada de: ${PASSWORD_SOURCE === 'env' ? 'variable ADMIN_PASSWORD' : 'config.json'}`);
    if (!ADMIN_ENABLED) console.log('  ⚠ Panel deshabilitado: definí ADMIN_PASSWORD (en producción no se acepta la contraseña de ejemplo)');
    else if (ADMIN_PASSWORD === PLACEHOLDER_PASSWORD) console.log('  ⚠ Cambiá la contraseña de admin en config.json o con ADMIN_PASSWORD');
  });
}
start();

// Cierre ordenado (los hostings envían SIGTERM al redeployar)
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => store.close().finally(() => process.exit(0))));
