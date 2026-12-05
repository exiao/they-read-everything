// Every panel in the game, as DOM. No state and no network here: main.js passes data and callbacks in.
import { h, icon, speech, day, num, cut } from './dom.js';
import { t } from './copy.js';
import { person } from './people.js';
import { portrait } from './portraits.js';

export const button = (label, onclick, { kind = '', ic, ...rest } = {}) =>
  h('button', { type: 'button', class: `btn ${kind}`, onclick, ...rest }, ic && icon(ic), h('span', {}, label));

// Frame shared by everyone who speaks: face, name, what they say, what you can do.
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
const closeButton = (fn) => h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: fn }, icon('close'));

export function plain({ title, onClose, body, actions, pic, cls = '' }) {
  return h('section', { class: `panel ${cls}`, role: 'dialog', 'aria-label': title },
    h('header', { class: 'who' }, pic && h('div', { class: 'face' }, pic), h('h2', { class: 'plain-title' }, title), onClose && closeButton(onClose)),
    h('div', { class: 'body' }, body),
    actions && h('footer', { class: 'actions' }, actions));
}

const meta = (e) => h('p', { class: 'meta' },
  e.when && h('time', { datetime: e.when }, day(e.when)),
  e.project && h('span', { class: 'project' }, e.project),
  e.engine && h('span', {}, e.engineLabel || e.engine));

const quote = (text) => h('blockquote', { class: 'quote' }, h('span', {}, text));

// The receipt: your own words, and right under them what should have happened.
export function receipt(f, { engineLabel }) {
  const first = f.evidence?.find((e) => e.quote === f.quote) || f.evidence?.[0];
  return h('div', { class: 'slip printing' },
    h('dl', {},
      h('div', {}, h('dt', {}, t('find.you'), f.times > 1 && h('span', { class: 'times' }, t('find.times', { n: num(f.times) }))),
        h('dd', {}, quote(f.quote), meta({ when: f.when, project: f.project, engineLabel: engineLabel(first?.engine) }))),
      h('div', {}, h('dt', {}, t('find.should')), h('dd', { class: 'should' }, f.should))));
}
// One line of theirs on its own: what the cat brings.
export const found = (e, engineLabel) => h('div', { class: 'slip' }, quote(e.quote), meta({ ...e, engineLabel: engineLabel(e.engine) }));

export function why(f, engineLabel) {
  const rest = (f.evidence || []).filter((e) => e.quote !== f.quote || e.when !== f.when);
  return [h('h3', { class: 'told' }, t('find.why')), h('p', { class: 'speech' }, f.why),
    rest.length && h('ol', { class: 'receipts' }, rest.map((e) => h('li', {}, quote(e.quote), meta({ ...e, engineLabel: engineLabel(e.engine) }))))];
}

// An offer: what it is, what it will read, one button.
export function offerBox(offer, onMake, here = offer.who) {
  return h('div', { class: 'offer' },
    offer.line && h('p', { class: 'offer-line' }, offer.line),
    offer.who !== here && h('p', { class: 'offer-by' }, portrait(offer.who), t('offer.by', { name: person(offer.who).name })), // not the one you are talking to
    h('p', { class: 'offer-title' }, h('span', { class: 'chip' }, t('format.' + offer.format)), offer.title),
    makeButton(offer, onMake));
}
export function makeButton(offer, onMake) {
  const box = h('input', { type: 'checkbox', checked: offer.git !== false, role: 'switch' });
  return [
    button(t('make.' + offer.format), (e) => { e.currentTarget.disabled = true; onMake(offer, !!offer.projectPath && box.checked); }, { kind: 'primary wide', 'data-main': true }),
    offer.projectPath && h('label', { class: 'folder' }, box, h('span', { class: 'switch', 'aria-hidden': true }), h('span', {}, t('find.folder', { project: cut(offer.project, 28) }))),
  ];
}

// What they were told: how you want things, also by way of somebody else, and where they had it wrong.
export function rules(who, mem) {
  const list = [...(mem?.facts || []), ...(mem?.rules || [])];
  if (!list.length) return null;
  return h('div', { class: 'rules' }, h('h3', {}, t('talk.remembers', { name: person(who).name })),
    h('ul', {}, list.slice(-3).reverse().map((r) => h('li', {}, r.by && r.by !== who && portrait(r.by), h('span', {}, r.text)))));
}

// One exchange in a conversation.
export const mine = (text) => h('p', { class: 'mine' }, h('span', { class: 'sr-only' }, t('find.you') + ': '), text);

export function sayBox({ name, draft, onDraft, onSay }) {
  const input = h('input', { type: 'text', value: draft || '', placeholder: t('talk.placeholder', { name }), 'aria-label': t('talk.placeholder', { name }), maxlength: '600', autocomplete: 'off', enterkeyhint: 'send', oninput: (e) => onDraft(e.target.value) });
  input.value = draft || '';
  return h('form', { class: 'say', onsubmit: (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) return input.focus(); input.value = ''; onDraft(''); onSay(v); } },
    input, h('button', { class: 'btn', type: 'submit' }, h('span', {}, t('talk.send'))));
}

export function textArea({ hint, value = '', onInput, fixed }) {
  return h('textarea', { rows: '3', readOnly: !!fixed, placeholder: hint, 'aria-label': hint, maxlength: '800', oninput: (e) => onInput?.(e.target.value) }, value);
}

export function command(text) {
  const b = h('button', { type: 'button', class: 'btn small', onclick: async () => {
    await copyText(text, b.previousSibling); flash(b, t('view.copied'));
  } }, h('span', {}, t('copy')));
  return h('div', { class: 'command' }, h('code', {}, text), b);
}

/** Copies, also where the browser keeps the clipboard from us. */
export async function copyText(text, shown, html) {
  try { if (html) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]); else await navigator.clipboard.writeText(text); } catch {
    getSelection().selectAllChildren(shown); document.execCommand('copy');
  }
}
/** The button says for two seconds what it has done. */
export function flash(b, text) { const s = b.querySelector('span') || b, was = b.dataset.was ??= s.textContent; s.textContent = text; b.classList.add('done'); clearTimeout(b.t); b.t = setTimeout(() => { s.textContent = was; b.classList.remove('done'); }, 2000); }

// Two different things: whose chats are read, and who does the work.
export function engineChoice({ engines, chosen, onPick, onRead }) {
  const here = engines.filter((e) => e.installed), chats = engines.filter((e) => e.sessions);
  const row = (title, role, list) => h('div', { class: 'engines', role, 'aria-label': title }, h('h3', {}, title), h('div', { class: 'chips' }, list));
  const chip = (e, role, on, onclick, more) => h('button', { type: 'button', role, class: 'engine', 'data-id': e.id, 'aria-checked': String(on), onclick }, h('span', { class: 'dot', 'aria-hidden': true }), h('span', { class: 'engine-name' }, e.label), more && h('span', { class: 'engine-n' }, more));
  return [
    onRead && chats.length > 0 && row(t('open.reads'), 'group', chats.map((e) => chip(e, 'checkbox', e.read !== false, () => onRead(e.id, e.read === false), num(e.sessions)))),
    row(t('open.made'), 'radiogroup', here.map((e) => chip(e, 'radio', e.id === chosen, () => onPick(e.id)))),
  ];
}

export { speech };
