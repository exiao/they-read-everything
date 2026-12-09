// Every panel and card in the game, as DOM. No state and no network here: main.js passes data and callbacks in.
import { h, icon, num, cut } from './dom.js';
import { t } from './copy.js';
import { person, personLabel } from './people.js';
import { portrait } from './portraits.js';

export const button = (label, onclick, { kind = '', ic, ...rest } = {}) =>
  h('button', { type: 'button', class: `btn ${kind}`, onclick, ...rest }, ic && icon(ic), h('span', {}, label));
const closeButton = (fn) => h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: fn }, icon('close'));

// Somebody speaking to you: face, name, what they say, what you can do.
export function speaker({ who, mood, onClose, body, actions, cls = '' }) {
  const p = person(who);
  const label = personLabel(who);
  return h('section', { class: `panel talk-panel ${cls}`, role: 'dialog', 'aria-label': label, 'data-who': who },
    h('header', { class: 'who' },
      h('div', { class: 'face' }, portrait(who, mood)),
      h('div', { class: 'names' }, h('h2', { class: 'name' }, label), h('p', { class: 'role' }, p.role)),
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
export const words = (s, n) => {
  const w = String(s).split(/\s+/);
  if (w.length <= n) return s;
  // End where their sentence or clause ends, when that keeps most of it; else at n words.
  const at = w.slice(0, n).findLastIndex((x, i) => i >= n / 2 && /[.,;:?!)]$/.test(x));
  return `${w.slice(0, at >= 0 ? at + 1 : n).join(' ').replace(/[,;:]$/, '')}…`;
};

// A prototype, 3D world, interactive build, or code fix with a preview is ready to try; the rest is work to see.
export const tryable = (w, fallback = '') => {
  if (!w) return false;
  const k = w.kind || fallback;
  return ['page', 'world', 'game'].includes(k) || (k === 'code' && !!w.url);
};
export const kindLabel = (m) => { const k = m?.work?.kind || m?.deliverable?.kind || ''; return k ? t(`kind.${k}`) || k : ''; };

const copyOr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };

export function card(m, on, { full = false, meta = null } = {}) {
  const label = personLabel(m.who), kind = kindLabel(m);
  const stop = (k = '') => button(t('card.stop'), () => on.stop(m), { kind: k });
  const steeredV2 = !!m.steered && (m.work?.version || 1) > 1;
  const openChat = () => (on.chat ? on.chat(m) : on.go(m));
  const working = m.state === 'working' || m.state === 'queued';
  const state = {
    new: () => [
      full && h('p', { class: 'live' }, t('card.waits')),
      button(copyOr('card.chat', 'Chat'), openChat, { kind: 'primary' }),
    ],
    queued: () => [
      h('p', { class: 'live', 'aria-live': 'polite' }, m.line || t('card.waits')),
      stop('small'),
    ],
    working: () => [
      h('p', { class: 'live', 'aria-live': 'polite' }, h('span', { class: 'job-time tnum', 'data-since': m.startedAt }, ''), m.line || meta?.working || t('card.working')),
      stop('small'),
    ],
    ready: () => m.kept
      ? [button(t('card.kept'), () => on.see(m), { kind: 'kept' })]
      : [button(copyOr('card.open', 'Open'), () => on.see(m), { kind: 'primary', ic: 'go' })],
    failed: () => [
      h('p', { class: 'live bad' }, m.error ? cut(m.error, 90) : t('card.failed')),
      button(t('err.again'), () => on.again(m), { kind: 'primary' }),
      button(copyOr('card.chat', 'Chat'), openChat, { kind: 'small quiet' }),
    ],
  }[m.state] || (() => []);
  return h('article', { class: `card ${m.state}${m.kept ? ' kept' : ''}`, 'data-mission': m.id, 'data-who': m.who, 'aria-label': `${label}: ${m.title}` },
    h('header', {},
      portrait(m.who, m.state === 'ready' ? 'proud' : working ? 'working' : ''),
      h('b', { class: 'card-who' }, label),
      (steeredV2 || kind) && h('span', { class: 'card-badges' },
        steeredV2 && h('span', { class: 'card-v2' }, t('card.v2')),
        kind && h('span', { class: 'card-kind' }, kind))),
    h('h3', { class: 'card-title' }, m.title),
    m.why && h('p', { class: 'card-why' }, m.why),
    h('footer', { class: 'card-actions' }, state()));
}

// Mission brief shown right inside a teammate's Chat / Desk Sheet when you tap Chat or tap them in the studio.
export function deskBrief(m, on, { full = false, meta = null, opener = null, extra = null, showDetails = true } = {}) {
  const q = m.quote || {}, kind = kindLabel(m);
  const steeredV2 = !!m.steered && (m.work?.version || 1) > 1;
  const working = m.state === 'working' || m.state === 'queued';
  const badge = m.state === 'ready' ? (m.kept ? 'brief.kept' : 'brief.ready') : working ? 'brief.working' : m.state === 'failed' ? 'brief.failed' : 'brief.waiting';
  const stop = (k = '') => button(t('card.stop'), () => on.stop(m), { kind: k });
  const notNow = () => button(copyOr('card.not.now', 'Not now'), () => on.notNow?.(m), { kind: 'quiet' });
  const hasTechDetails = showDetails && !meta?.engine?.recorded && (meta?.engine?.label || meta?.place?.detail || meta?.command);
  const detailsEl = hasTechDetails
    ? h('details', { class: 'cmd-peek brief-cmd' },
        h('summary', {}, copyOr('guide.see.commands', 'Safety & commands')),
        h('div', { class: 'cmd-body' },
          (meta.engine?.label || meta.place?.detail || meta.estimate) && h('dl', { class: 'brief-run' },
            meta.engine?.label && [h('dt', {}, t('brief.runs')), h('dd', {}, meta.engine.label)],
            meta.place?.detail && [h('dt', {}, t('brief.lands')), h('dd', { title: meta.place.full || '' }, meta.place.detail)],
            meta.estimate && [h('dt', {}, t('brief.cost')), h('dd', {}, meta.estimate)]),
          meta.command && h('code', { class: 'cmd-code' }, meta.command),
          meta.safety && h('p', { class: 'cmd-safe' }, meta.safety)))
    : null;
  const actions = {
    new: () => [
      full && h('p', { class: 'live' }, t('card.waits')),
      button(copyOr('card.start', 'Start building'), () => on.go(m), { kind: 'primary', 'data-main': true }),
      on.notNow && notNow(),
    ],
    queued: () => [stop('small')],
    working: () => [stop('small')],
    ready: () => m.kept
      ? [button(t('card.kept'), () => on.see(m), { kind: 'kept', 'data-main': true })]
      : [button(copyOr('card.open', 'Open'), () => on.see(m), { kind: 'primary', ic: 'go', 'data-main': true })],
    failed: () => [
      h('p', { class: 'live bad' }, m.error ? cut(m.error, 110) : t('card.failed')),
      button(t('err.again'), () => on.again(m), { kind: 'primary', 'data-main': true }),
      on.notNow && notNow(),
    ],
  }[m.state] || (() => []);
  return h('section', { class: `desk-brief ${m.state}${m.kept ? ' kept' : ''}`, 'data-mission': m.id, 'data-who': m.who },
    h('div', { class: 'brief-top' },
      kind && h('span', { class: 'card-kind' }, kind),
      steeredV2 && h('span', { class: 'card-v2' }, t('card.v2')),
      h('span', { class: `brief-state ${m.kept ? 'kept' : m.state}` }, t(badge))),
    opener ? h('p', { class: 'brief-opener' }, opener) : h('h3', { class: 'brief-title' }, m.title),
    !opener && m.why && h('p', { class: 'brief-why' }, m.why),
    !opener && q.text && q.session && on.quote && h('figure', { class: 'card-quote brief-quote' }, h('blockquote', {},
      h('a', { href: '#', class: 'quote-link', title: t('card.quote'), onclick: (e) => { e.preventDefault(); on.quote(m); } }, `“${words(q.text, 18)}”`))),
    extra,
    detailsEl,
    working && h('p', { class: 'live', 'aria-live': 'polite' },
      m.startedAt && h('span', { class: 'job-time tnum', 'data-since': m.startedAt }, ''), m.line || meta?.working || t('card.working')),
    h('div', { class: 'brief-actions' }, actions()));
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
