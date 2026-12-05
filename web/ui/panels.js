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

export function plain({ title, onClose, body, actions, cls = '' }) {
  return h('section', { class: `panel ${cls}`, role: 'dialog', 'aria-label': title },
    h('header', { class: 'who' }, h('h2', { class: 'plain-title' }, title), onClose && closeButton(onClose)),
    h('div', { class: 'body' }, body),
    actions && h('footer', { class: 'actions' }, actions));
}

const meta = (e) => h('p', { class: 'meta' },
  e.when && h('time', { datetime: e.when }, day(e.when)),
  e.project && h('span', { class: 'project' }, e.project),
  e.engine && h('span', {}, e.engineLabel || e.engine));

const quote = (text) => h('blockquote', { class: 'quote' }, h('span', {}, text));

// The receipt: your own words, then, once you ask, the other two lines.
export function receipt(f, { full, engineLabel }) {
  const first = f.evidence?.find((e) => e.quote === f.quote) || f.evidence?.[0];
  return h('div', { class: `slip ${full ? 'full' : 'printing'}` },
    h('dl', {},
      h('div', {}, h('dt', {}, t('find.you'), f.times > 1 && h('span', { class: 'times' }, t('find.times', { n: num(f.times) }))),
        h('dd', {}, quote(f.quote), meta({ when: f.when, project: f.project, engineLabel: engineLabel(first?.engine) }))),
      full && h('div', {}, h('dt', {}, t('find.should')), h('dd', {}, f.should)),
      full && h('div', {}, h('dt', {}, t('find.why')), h('dd', {}, f.why))));
}

export function receiptsList(f, engineLabel) {
  return h('ol', { class: 'receipts' }, (f.evidence || []).map((e) =>
    h('li', {}, quote(e.quote), meta({ ...e, engineLabel: engineLabel(e.engine) }))));
}

// An offer: what it is, what it will read, one button.
export function offerBox(offer, onMake) {
  return h('div', { class: 'offer' },
    offer.line && h('p', { class: 'offer-line' }, offer.line),
    h('p', { class: 'offer-title' }, h('span', { class: 'chip' }, t('format.' + offer.format)), offer.title),
    makeButton(offer, onMake));
}
export function makeButton(offer, onMake) {
  const box = h('input', { type: 'checkbox', checked: true, role: 'switch' });
  return [
    button(t('make.' + offer.format), (e) => { e.currentTarget.disabled = true; onMake(offer, !!offer.projectPath && box.checked); }, { kind: 'primary wide', 'data-main': true }),
    offer.projectPath && h('label', { class: 'folder' }, box, h('span', { class: 'switch', 'aria-hidden': true }), h('span', {}, t('find.folder', { project: cut(offer.project, 28) }))),
  ];
}

export function rules(who, list) {
  if (!list?.length) return null;
  return h('div', { class: 'rules' }, h('h3', {}, t('talk.remembers', { name: person(who).name })),
    h('ul', {}, list.slice(-3).reverse().map((r) => h('li', {}, r.text))));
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
    try { await navigator.clipboard.writeText(text); b.firstChild.textContent = t('view.copied'); } catch { getSelection().selectAllChildren(b.previousSibling); }
  } }, h('span', {}, t('copy')));
  return h('div', { class: 'command' }, h('code', {}, text), b);
}

export function engineChoice({ engines, chosen, onPick }) {
  return h('div', { class: 'engines', role: 'radiogroup', 'aria-label': t('open.engine.use') }, engines.map((e) =>
    h('button', { type: 'button', role: 'radio', class: 'engine', disabled: !e.installed, 'aria-checked': String(e.id === chosen), onclick: () => onPick(e.id) },
      h('span', { class: 'dot', 'aria-hidden': true }),
      h('span', { class: 'engine-name' }, e.label),
      h('span', { class: 'engine-n' }, e.installed ? t('open.engine.sessions', { n: num(e.sessions) }) : t('open.engine.missing')))));
}

export { speech };
