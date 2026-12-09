// The logbook: your own chats, read from this computer by the local server (SPEC2.md, "the trace viewer").
// A list of sessions, search over what you typed, and one session as numbered turns. Tool calls fold away.
import { h, day, num, cut } from './dom.js';
import { t } from './copy.js';
import { button } from './panels.js';
import { markdown } from './viewer.js';
import { portrait } from './portraits.js';
import { person } from './people.js';

// at: {session, turn} to open one chat on one highlighted line. Returns the screen.
// intro: Wren's one line, the first time it opens.
export function logbook(api, { at, intro = '', onClose } = {}) {
  const list = h('div', { class: 'log-list', role: 'list' });
  const read = h('div', { class: 'log-read', tabIndex: -1 });
  const box = h('input', { type: 'search', class: 'log-search', placeholder: t('log.search'), 'aria-label': t('log.search'), enterkeyhint: 'search', autocomplete: 'off' });
  const el = h('section', { class: 'viewer logbook', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('log.title') },
    h('header', { class: 'view-head' }, h('div', {}, h('h2', {}, t('log.title')), intro && h('p', { class: 'log-intro', 'data-who': 'expert' }, portrait('expert'), h('span', {}, h('b', {}, person('expert').name), ' ', intro))), button(t('view.close'), onClose, { kind: 'small', ic: 'close' })),
    h('div', { class: 'log-body' }, h('div', { class: 'log-side' }, h('form', { role: 'search', onsubmit: (e) => { e.preventDefault(); find(box.value.trim()); } }, box), list), read));
  let asked = 0, open = null;

  async function find(q = '') {
    const n = ++asked;
    let r;
    try { r = await api.sessions(q); } catch (e) { r = { sessions: [], error: e.message }; }
    if (n !== asked) return;
    const all = r.sessions || [];
    list.replaceChildren(...(all.length ? all.map(row) : [h('p', { class: 'small log-none' }, r.error || t(q ? 'log.nohits' : r.read === false ? 'log.notyet' : 'log.empty'))]));
    if (!open && all[0] && matchMedia('(min-width: 820px)').matches) show(all[0].id, all[0].hits?.[0]?.turn, false); // wide: one is always open
  }
  const row = (s) => h('button', { type: 'button', role: 'listitem', class: 'log-row', 'data-id': s.id, 'aria-current': String(s.id === open), onclick: () => show(s.id, s.hits?.[0]?.turn) },
    h('span', { class: 'log-row-top' }, h('b', {}, s.label || s.engine), h('span', {}, s.project || ''), h('time', {}, day(s.start || s.end))),
    h('span', { class: 'log-row-title' }, s.title || '…'),
    s.hits?.length ? h('span', { class: 'log-hit' }, cut(s.hits[0].text, 110)) : h('span', { class: 'log-row-n tnum' }, t('log.typed', { n: num(s.typed) })));

  async function show(id, turn, look = true) {
    open = id;
    for (const b of list.querySelectorAll('.log-row')) b.setAttribute('aria-current', String(b.dataset.id === id));
    el.dataset.reading = '';
    read.replaceChildren(h('p', { class: 'small log-none' }, '…'));
    let r;
    try { r = await api.session(id); } catch (e) { read.replaceChildren(h('p', { class: 'small log-none' }, e.message)); return; }
    if (open !== id) return;
    if (!r) return read.replaceChildren(h('p', { class: 'small log-none' }, t('log.gone')));
    const s = r.session || {};
    read.replaceChildren(
      h('header', { class: 'log-head' }, button(t('back'), () => { delete el.dataset.reading; list.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus(); }, { kind: 'small log-back' }),
        h('div', {}, h('h3', {}, s.title || ''), h('p', { class: 'small' }, [s.label || s.engine, s.project, day(s.start)].filter(Boolean).join(' · ')))),
      h('ol', { class: 'turns' }, (r.turns || []).map((x) => h('li', { class: 'turn', id: `turn-${x.n}`, 'data-n': x.n, 'aria-current': x.n === turn ? 'true' : null },
        h('p', { class: 'turn-you' }, h('span', { class: 'turn-n tnum' }, x.n), x.you),
        x.n === at?.turn && at?.why && id === at.session && h('p', { class: 'turn-why' }, h('b', {}, at.title), ' ', at.why),
        x.pasted && h('details', { class: 'pasted' }, h('summary', {}, t('log.pasted')), h('pre', {}, x.pasted)),
        x.tools?.length > 0 && h('details', { class: 'tools' }, h('summary', {}, t('log.tools', { n: num(x.tools.length) })), h('ul', {}, x.tools.map((k) => h('li', {}, h('b', {}, k.name), ' ', k.detail || '')))),
        x.ai && h('div', { class: 'turn-ai' }, markdown(x.ai))))));
    const hit = turn && read.querySelector(`#turn-${turn}`);
    (hit || read).scrollIntoView?.({ block: hit ? 'start' : 'center' }); // a long answer under it would push their line off the top
    if (look) read.focus({ preventScroll: true });
  }

  find();
  if (at?.session) show(at.session, at.turn);
  return el;
}
