// Utilidades compartidas
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const escapeHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(msg, ms = 3200) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Error'), { status: res.status, data });
  return data;
}

let BRAND = null;
async function loadBrand() {
  if (BRAND) return BRAND;
  try { BRAND = await api('/api/config'); } catch { BRAND = {}; }
  $$('[data-cfg]').forEach((el) => {
    const v = BRAND[el.dataset.cfg];
    if (!v) return;
    el.textContent = v;
    if (el.dataset.cfgHref === 'wa' && BRAND.whatsappNumber) el.href = `https://wa.me/${BRAND.whatsappNumber}`;
    if (el.dataset.cfgHref === 'mail') el.href = `mailto:${v}`;
    if (el.dataset.cfgHref === 'ig') el.href = `https://instagram.com/${String(v).replace(/^@/, '')}`;
  });
  return BRAND;
}

function waLink(text) {
  const n = (BRAND && BRAND.whatsappNumber) || '';
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

// Revelado al hacer scroll
function initReveal() {
  const els = $$('.reveal, .steps, .locked-card');
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  els.forEach((e, i) => { e.style.transitionDelay = (e.classList.contains('reveal') ? (i % 4) * 70 : 0) + 'ms'; io.observe(e); });
}

// Botón flotante de WhatsApp (landing, portal y turnos)
async function initWaFab(text = 'Hola Taís, quiero hacerte una consulta.') {
  await loadBrand();
  if (!BRAND.whatsappNumber || $('.wa-fab')) return;
  const a = document.createElement('a');
  a.className = 'wa-fab';
  a.href = waLink(text);
  a.target = '_blank';
  a.rel = 'noopener';
  a.setAttribute('aria-label', 'Escribir por WhatsApp');
  a.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3Zm0 23.6c-2 0-3.9-.5-5.6-1.5l-.4-.2-3.9 1 1-3.8-.3-.4A10.6 10.6 0 1 1 16 26.6Zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5.9-1.6.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.4c.2.2 2.4 3.6 5.7 5 2.1.9 2.9 1 4 .8.6-.1 1.9-.8 2.2-1.5.3-.8.3-1.4.2-1.5-.1-.1-.3-.2-.6-.3Z"/></svg><span>WhatsApp</span>';
  document.body.appendChild(a);
}
