// Every panel and card in the game, as DOM. No state and no network here: main.js passes data and callbacks in.
import { h, icon, day, num, cut } from './dom.js';
import { t } from './copy.js';
import { person } from './people.js';
import { portrait } from './portraits.js';

export const button = (label, onclick, { kind = '', ic, ...rest } = {}) =>
  h('button', { type: 'button', class: `btn ${kind}`, onclick, ...rest }, ic && icon(ic), h('span', {}, label));
const closeButton = (fn) => h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: fn }, icon('close'));

// Somebody speaking to you: face, name, what they say, what you can do.
export function speaker({ who, mood, onClose, body, actions, cls = '' }) {
  const p = person(who);
  return h('section', { class: `panel talk-panel ${cls}`, role: 'dialog', 'aria-label': p.name, 'data-who': who },
    h('header', { class: 'who' },
      h('div', { class: 'face' }, portrait(who, mood)),
      h('div', { class: 'names' }, h('h2', { class: 'name' }, p.name), h('p', { class: 'role' }, p.role)),
      onClose && closeButton(onClose)),
    h('div', { class: 'body' }, body),
    actions && h('footer', { class: 'actions' }, actions));
}

export function plain({ title, onClose, body, actions, cls = '' }) {
  return h('section', { class: `panel ${cls}`, role: 'dialog', 'aria-label': title },
    h('header', { class: 'who' }, h('h2', { class: 'plain-title' }, title), onClose && closeButton(onClose)),
    h('div', { class: 'body' }, body),
    actions && h('footer', { class: 'actions' }, actions));
}


// One mission on the board. What it shows and what you can press depends on how far it has got.
// full: three are working already, so this one waits for a free desk.
/** At most n words: the whole line is one tap away, in the logbook. */
const words = (s, n) => {
  const w = String(s).split(/\s+/);
  if (w.length <= n) return s;
  // End where their sentence or clause ends, when that keeps most of it; else at n words.
  const at = w.slice(0, n).findLastIndex((x, i) => i >= n / 2 && /[.,;:?!)]$/.test(x));
  return `${w.slice(0, at >= 0 ? at + 1 : n).join(' ').replace(/[,;:]$/, '')}…`;
};

// A page, a game or a code change with a page to open is a prototype to try; the rest is work to see.
const tryable = (w) => !!w && (['page', 'world', 'game'].includes(w.kind) || (w.kind === 'code' && !!w.url));

export function card(m, on, { full = false, later = true } = {}) {
  const p = person(m.who), q = m.quote || {}, stop = (kind = '') => button(t('card.stop'), () => on.stop(m), { kind });
  const state = {
    new: () => [full && h('p', { class: 'live' }, t('card.waits')), button(t('card.go'), () => on.go(m), { kind: 'primary' }), later && button(t('card.later'), () => on.stop(m))], // nothing started yet: not Stop
    working: () => [h('p', { class: 'live', 'aria-live': 'polite' }, h('span', { class: 'job-time tnum', 'data-since': m.startedAt }, ''), m.line || t('card.working')), stop('small')],
    ready: () => [button(t(tryable(m.work) ? 'view.try' : 'card.see'), () => on.see(m), { kind: 'primary', ic: 'go' }), stop()],
    failed: () => [h('p', { class: 'live bad' }, m.error ? cut(m.error, 90) : t('card.failed')), button(t('card.go'), () => on.again(m), { kind: 'primary' }), stop()],
  }[m.state] || (() => []);
  return h('article', { class: `card ${m.state}`, 'data-mission': m.id, 'data-who': m.who, 'aria-label': `${p.name}: ${m.title}` },
    h('header', {}, portrait(m.who, m.state === 'ready' ? 'proud' : m.state === 'working' ? 'working' : ''), h('b', { class: 'card-who' }, p.name)),
    h('h3', { class: 'card-title' }, m.title),
    q.text && h('figure', { class: 'card-quote' }, h('blockquote', {}, q.session && on.quote
      ? h('a', { href: '#', class: 'quote-link', title: t('card.quote'), onclick: (e) => { e.preventDefault(); on.quote(m); } }, `“${words(q.text, 16)}”`)
      : h('span', {}, `“${words(q.text, 16)}”`)),
      ),
    h('footer', { class: 'card-actions' }, state()));
}

export function command(text) {
  const b = h('button', { type: 'button', class: 'btn small', onclick: async () => {
    await copyText(text, b.previousSibling); flash(b, t('copied'));
  } }, h('span', {}, t('copy')));
  return h('div', { class: 'command' }, h('code', {}, text), b);
}

/** Copies, also where the browser keeps the clipboard from us. */
async function copyText(text, shown) {
  try { await navigator.clipboard.writeText(text); } catch { getSelection().selectAllChildren(shown); document.execCommand('copy'); }
}
/** The button says for two seconds what it has done. */
export function flash(b, text) { const s = b.querySelector('span') || b, was = b.dataset.was ??= s.textContent; s.textContent = text; b.classList.add('done'); clearTimeout(b.t); b.t = setTimeout(() => { s.textContent = was; b.classList.remove('done'); }, 2000); }

// Who does the work: one of the AIs on this computer, with how many chats it holds.
export function engineChoice({ engines, chosen, onPick }) {
  const here = engines.filter((e) => e.installed);
  return h('div', { class: 'engines', role: 'radiogroup', 'aria-label': t('open.who') },
    h('div', { class: 'chips' }, here.map((e) => h('button', { type: 'button', role: 'radio', class: 'engine', 'data-id': e.id, 'aria-checked': String(e.id === chosen), onclick: () => onPick(e.id) },
      h('span', { class: 'dot', 'aria-hidden': true }), h('span', { class: 'engine-name' }, e.label), e.sessions > 0 && h('span', { class: 'engine-n tnum' }, num(e.sessions))))));
}
