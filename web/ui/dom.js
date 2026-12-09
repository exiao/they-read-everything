// Small DOM helpers. All outside text goes in as text nodes, never as HTML.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((k) => k != null && k !== false && k !== ''));
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const num = (n) => Number(n || 0).toLocaleString('en-US');
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
export function day(iso) {
  // A bare date must not slip a day west of London.
  const d = new Date(/^\d{4}-\d\d-\d\d$/.test(iso || '') ? iso + 'T12:00' : iso);
  return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
export const cut = (s, n) => ((s = String(s || '')), s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');

// Icons: one 24-unit grid, one 2px stroke.
const ICONS = {
  close: 'M6 6l12 12M18 6L6 18',
  go: 'M10 6l6 6-6 6',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'icon');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name]);
  s.append(p);
  return s;
}

// Spoken text. Types on for the eye; a screen reader gets the whole line at once.
// append() is for lines that arrive in pieces; finish() shows everything there is.
export function speech(text = '', { cps = 55, cls = '', steady = false } = {}) {
  const shown = h('span');
  const rest = h('span', { class: 'untyped' });
  const full = h('span', { class: 'sr-only' }, text);
  const el = h('p', { class: `speech ${cls}` }, full, h('span', { 'aria-hidden': 'true' }, shown, rest));
  let all = text, n = 0, f = 0, last = 0, raf = 0, open = false, ended;
  const done = new Promise((r) => (ended = r));
  const paint = () => { shown.textContent = all.slice(0, n); rest.textContent = all.slice(n); };
  // Speed is characters per second of elapsed time, so a 120 Hz screen types no faster than a 60 Hz one.
  const tick = (now) => {
    raf = 0;
    if (!el.isConnected && last) return ended();
    if (reduced.matches) return api.finish(); // reduced motion switched on mid-line
    // A streamed answer may run ahead: type faster the further behind we are. A prewritten line (steady) never hurries.
    const speed = steady ? cps : cps + Math.max(0, all.length - n - 80) * 1.5;
    f = Math.min(all.length, f + (last ? Math.min(0.1, (now - last) / 1000) : 0) * speed);
    n = Math.floor(f);
    last = now;
    paint();
    if (n < all.length) raf = requestAnimationFrame(tick);
    else { last = 0; if (!open) ended(); }
  };
  const kick = () => { if (reduced.matches || document.hidden) return api.finish(); raf ||= requestAnimationFrame(tick); };
  const api = {
    el, done,
    get typing() { return n < all.length; },
    get text() { return all; },
    append(more) { open = true; all += more; paint(); kick(); },
    end() { open = false; full.textContent = all; if (n >= all.length) ended(); },
    finish() { if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; n = f = all.length; paint(); if (!open) ended(); },
  };
  paint();
  if (text) kick(); 
  return api;
}
