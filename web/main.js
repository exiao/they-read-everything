// The game: the room, a board of missions from your own month, and the team that does them.
// Board → Kick off or Kill → plan → work → delivered → Keep or Redo with a note. Tap anyone to talk; asking for work puts a card on the board.
import { createWorld } from './world/world.js';
import { createLiveApi } from './ui/api-live.js';
import { createRecordedApi } from './ui/api-recorded.js';
import { createStubApi } from './ui/api-stub.js';
import { loadCopy, t } from './ui/copy.js';
import { h, $, reduced, speech, cut, clock, num } from './ui/dom.js';
import { PEOPLE, person } from './ui/people.js';
import { button, speaker, plain, card, command, flash, engineChoice } from './ui/panels.js';
import { portrait, paint, logo } from './ui/portraits.js';
import { renderWork, kindOf } from './ui/viewer.js';
import { logbook } from './ui/logbook.js';
import { thumb } from './ui/thumb.js';

const params = new URLSearchParams(location.search);
// The key is in the address once. After that it stays in this tab, not in the history.
const token = params.get('k') || (() => { try { return sessionStorage.getItem('team.k'); } catch { return null; } })();
if (params.has('k')) try { sessionStorage.setItem('team.k', token); const p = new URLSearchParams(params); p.delete('k'); history.replaceState(null, '', location.pathname + (p.size ? `?${p}` : '')); } catch { /* then it stays in the address */ }
const live = !!token && !params.has('sample');

const S = { phase: 'open', engines: [], engine: null, sample: !live, hasRead: false, scan: {}, missions: new Map(), view: null };
const open_ = ['new', 'planning', 'working', 'ready', 'failed'];
let api, world, stopScan = () => {};
const el = { log: $('#logbook'), hud: $('#hud'), engine: $('#engine'), status: $('#status'), board: $('#board'), panel: $('#panel'), viewer: $('#viewer'), toast: $('#toast'), room: $('#room') };
const engineLabel = (id) => S.engines.find((e) => e.id === id)?.label || { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' }[id] || id || '';
const voice = (who, slot) => t(`person.${who}.${slot}`);
const missions = () => [...S.missions.values()];
const EMOJI = { doc: '📝', table: '📊', page: '🖼️', code: '🔧', film: '🎬', game: '🕹️' };
const busyWith = (m) => world.setMood(m.who, 'working', EMOJI[m.deliverable?.kind]);
const settle = (p, ms = 7000) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, ms))]); // the room never holds the game up

function toast(text, ms = 2600) {
  el.toast.textContent = text;
  el.toast.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.toast.classList.remove('on'), ms);
}

// ---------- the one thing open at a time ----------
function open(view, node, { who = null, full = false, focus = '[data-main]' } = {}) {
  S.view?.onClose?.();
  S.view?.ro?.disconnect();
  S.view = { ...view, who, full };
  el.panel.replaceChildren(full ? '' : node);
  el.viewer.replaceChildren(full ? node : '');
  document.body.dataset.view = view.name;
  world.view({ bottom: 0 });
  // The room shows its person in whatever the panel leaves free, also when the panel grows.
  const frame = () => world.focus(full ? null : who, { inset: innerWidth < 820 ? { bottom: Math.min(innerHeight * 0.72, innerHeight - node.getBoundingClientRect().top) } : { right: innerWidth - node.getBoundingClientRect().left } });
  frame();
  if (!full) (S.view.ro = new ResizeObserver(frame)).observe(node);
  const target = focus && $(focus, node);
  (target || Object.assign(node, { tabIndex: -1 })).focus({ preventScroll: true });
}
function close() {
  if (!S.view) return;
  S.view.onClose?.();
  S.view.ro?.disconnect();
  S.view = null;
  el.panel.replaceChildren();
  el.viewer.replaceChildren();
  delete document.body.dataset.view;
  world.focus(null);
  el.room.focus({ preventScroll: true });
  drawBoard();
}
let speaking = null;
const says = (text) => (speaking = speech(text));

// ---------- 1. open ----------
async function opening() {
  let hello;
  try { hello = await api.hello(); } catch (e) { return serverGone(opening, e); }
  Object.assign(S, { engines: hello.engines || [], engine: hello.engine, from: hello.from || null, sample: !!hello.sample || !live, hasRead: !!hello.hasRead });
  const any = S.engines.some((e) => e.installed);
  if (!S.engines.find((e) => e.id === S.engine)?.installed) S.engine = S.engines.find((e) => e.installed)?.id || S.engine;
  const pick = async (id) => { S.engine = id; draw(); $(`[role=radio][data-id=${id}]`)?.focus(); try { await api.setEngine(id); } catch (e) { toast(e.message); } };
  const draw = () => open({ name: 'opening' }, h('section', { class: 'panel opening', 'aria-label': t('title') },
    h('h1', { class: 'logo' }, h('span', { class: 'sr-only' }, `${t('title')}, ${t('title.sub')}`), logo(t('title')), h('span', { class: 'sub', 'aria-hidden': 'true' }, t('title.sub'))),
    h('p', { class: 'lead' }, t(!any ? 'err.noengine.title' : S.sample ? 'open.line.sample' : 'open.line')),
    !any && h('p', {}, t('err.noengine')),
    any && h('p', { class: 'in' }, t(api.recorded ? 'open.recorded' : S.from ? 'open.in' : 'open.most', { engine: engineLabel(S.from || S.engine) })),
    S.engines.filter((e) => e.installed).length > 1 && engineChoice({ engines: S.engines, chosen: S.engine, onPick: pick }), // one agent: the line above already names it
    any ? button(t('open.start'), enter, { kind: 'primary wide', 'data-main': true }) : button(t('err.again'), opening, { kind: 'primary wide', 'data-main': true }),
    any && !api.recorded && h('p', { class: 'small' }, t(S.sample ? 'open.private.sample' : 'open.private'))));
  draw();
}

// ---------- 2. reading ----------
function enter() {
  close();
  stopScan();
  Object.assign(S, { phase: 'reading', scan: { startedAt: Date.now() } });
  el.hud.hidden = false;
  el.log.hidden = false;
  el.engine.hidden = !S.sample;
  el.engine.textContent = t('hud.sample');
  stopScan = api.scan({}, onScan);
  comeIn();
  tick();
}
function onScan(event, d) {
  const s = S.scan;
  if (event === 'progress') Object.assign(s, d);
  else if (event === 'reading') { s.reading = true; s.readingAt = Date.now(); }
  else if (event === 'mission') addMission(d.mission || d);
  else if (event === 'done') { const read = d.read || d; (read.missions || []).forEach(addMission); s.over = true; S.hasRead = true; restore(); }
  else if (event === 'error' || event === 'broken') { s.over = true; s.error = d; }
  if (s.over) afterRead();
  tick();
}
function addMission(m) {
  if (!m?.id || S.missions.has(m.id)) return;
  S.missions.set(m.id, { ...m, state: 'new' });
  if (S.phase === 'reading' && !S.view) S.phase = 'board';
  world.setMood(m.who, 'alert');
  drawBoard();
  if (S.phase === 'board') introduceLog();
}
async function comeIn() {
  if (S.hasRead) world.settle();
  else for (const p of PEOPLE) await settle(Promise.race([world.arrive(p.id), new Promise((r) => setTimeout(r, 900))]));
  if (!S.scan.over) world.gather(); // they work it out at the board while your AI reads
}
function afterRead() {
  if (S.phase === 'end') return;
  world.disperse();
  S.phase = 'board';
  missions().forEach((m) => m.state === 'new' && world.setMood(m.who, 'alert'));
  if (S.missions.size) return drawBoard();
  const err = S.scan.error;
  if (err && err.code === 'server') return serverGone(enter, err);
  const signin = err && isSignIn(err);
  open({ name: 'trouble' }, plain({ title: err ? (signin ? t('err.signin.title', { engine: engineLabel(err.engine || S.engine) }) : t('err.read.title')) : t('err.empty.title'),
    body: [h('p', {}, err ? t(signin ? 'err.signin' : 'err.read') : t('err.empty')), signin && command(err.run || { claude: 'claude', codex: 'codex login', gemini: 'agy' }[err.engine || S.engine] || 'claude'),
      err?.message && !signin && h('p', { class: 'small' }, cut(err.message || err.error, 140))],
    actions: [button(t('err.again'), enter, { kind: 'primary', 'data-main': true }), !S.sample && button(t('err.sample'), useSample)] }));
}
const isSignIn = (e) => /sign-?in|auth|login/i.test(`${e.code || ''} ${e.reason || ''}`) || /not (signed|logged) in|log ?in|sign ?in|unauthori[sz]ed|\b401\b/i.test(e.message || e.error || '');
function serverGone(again, e) {
  open({ name: 'trouble' }, plain({ title: t('err.server.title'), body: [h('p', {}, e?.code === '403' ? e.message : t('err.server')), command(t('run.local'))],
    actions: button(t('err.again'), () => { close(); again(); }, { kind: 'primary', 'data-main': true }) }));
}
// The bundled month needs no AI and no logs when its recording is here; otherwise say how to start it.
async function useSample() {
  if (await fetch('./recorded/index.json', { method: 'HEAD' }).then((r) => r.ok, () => false)) { params.set('sample', '1'); location.search = params; return; }
  open({ name: 'trouble' }, plain({ title: t('hud.sample'), body: [h('p', {}, t('err.sample.run')), command(t('run.local') + ' --sample')], actions: button(t('close'), close, { kind: 'primary', 'data-main': true }) }));
}
// Work started before this page was opened: back on its card, and followed again if it is still going.
async function restore() {
  let list = [];
  try { list = (await api.work()) || []; } catch { return; }
  for (const w of Array.isArray(list) ? list : list.work || []) {
    const m = S.missions.get(w.missionId);
    if (!m || m.state !== 'new') continue;
    Object.assign(m, { workId: w.id, startedAt: +new Date(w.startedAt || w.madeAt) || Date.now() });
    if (w.state === 'ready') Object.assign(m, { work: w, state: w.kept ? 'kept' : 'ready' });
    else if (w.state === 'failed') Object.assign(m, { state: 'failed', error: w.error || '' });
    else { m.state = 'working'; follow(m); }
    if (m.state === 'working') busyWith(m); else world.setMood(m.who, 'idle');
  }
  drawBoard();
}

// ---------- 3. the board ----------
const on = { kickoff, kill, stop, see: openViewer, quote: (m) => openLog({ session: m.quote.session, turn: m.quote.turn }), again: (m) => (m.workId ? redo(m, '') : go(m, m.answers || {})) };
function drawBoard() {
  const list = missions();
  world.setBoard(list.map((m) => ({ id: m.id, who: m.who, state: m.state === 'kept' ? 'kept' : m.state === 'ready' ? 'ready' : m.state === 'working' ? 'working' : 'new' })));
  const shown = S.phase !== 'open' && S.phase !== 'end' && list.length > 0;
  el.board.hidden = !shown;
  if (!shown) return world.view({ bottom: 0 });
  const had = document.activeElement?.closest?.('.card')?.dataset.mission, hadText = document.activeElement?.textContent, x = $('.cards', el.board)?.scrollLeft ?? 0;
  const full = list.filter((m) => m.state === 'working').length >= 3; // three at once; the next one waits for a free desk
  el.board.replaceChildren(
    h('header', { class: 'board-head' }, team(), S.scan.over ? button(t('board.done'), ending, { kind: 'small' }) : ''),
    h('div', { class: 'cards', role: 'list' }, list.map((m) => Object.assign(card(m, on, { full }), { role: 'listitem' }))));
  $('.cards', el.board).scrollLeft = x;
  // The keyboard stays where it was when a card changes under it.
  if (had) { const c = el.board.querySelector(`[data-mission="${CSS.escape(had)}"]`); ([...(c?.querySelectorAll('button') || [])].find((b) => b.textContent === hadText) || c?.querySelector('button'))?.focus({ preventScroll: true }); }
  if (!S.view) world.view({ bottom: el.board.getBoundingClientRect().height });
  tick();
}
// The six, always one tap away, also on a phone where the room shows only a slice of them.
const team = () => h('ul', { class: 'team', 'aria-label': t('board.team') }, PEOPLE.map((p) => {
  const busy = missions().find((m) => m.who === p.id && m.state === 'working');
  return h('li', {}, h('button', { type: 'button', class: 'mate', 'data-who': p.id, 'aria-label': t('talk.hint', { name: p.name }), onclick: () => meet(p.id) },
    portrait(p.id, busy ? 'working' : ''), h('span', { class: 'mate-name' }, p.name), busy && h('i', { class: 'mate-busy', 'aria-hidden': 'true' }, EMOJI[busy.deliverable?.kind])));
}));
// Somebody bringing work opens it; anybody else, a conversation.
function meet(id) {
  const m = missions().find((x) => x.who === id && x.state === 'ready');
  if (m) { close(); openViewer(m); } else if (S.view?.who !== id) { close(); talk(id); }
}
function showCard(m) {
  const c = m && el.board.querySelector(`[data-mission="${CSS.escape(m.id)}"]`);
  if (!c) return;
  c.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
  c.querySelector('button')?.focus({ preventScroll: true });
  c.classList.remove('lit'); void c.offsetWidth; c.classList.add('lit');
}

// ---------- 4. plan ----------
/** A plan is one sentence (as the server cuts it; recordings too). */
const short = (s) => (s.split(/(?<=[.?!])\s+/)[0] || '').trim();

function kickoff(m) {
  m.state = 'planning';
  const answers = {};
  // The plan opens with what should have happened, in their voice, so the card's why is not said twice.
  const line = says(''), dots = h('span', { class: 'thinking', 'aria-hidden': true }, h('i'), h('i'), h('i'));
  line.el.prepend(dots);
  const qs = h('div', { class: 'questions' });
  let asked = [], planned = false;
  const goBtn = button(t('plan.go'), () => go(m, answers), { kind: 'primary wide', 'data-main': true, disabled: true });
  const ready = () => { goBtn.disabled = !planned || asked.some((q) => !answers[q.id]); goBtn.title = planned && goBtn.disabled ? t('plan.pick') : ''; };
  const ask = (list) => { asked = list.slice(0, 1); qs.replaceChildren(...asked.map((q) => h('fieldset', { class: 'q' }, h('legend', {}, q.text),
    h('div', { class: 'options', role: 'radiogroup', 'aria-label': q.text }, (q.options || []).slice(0, 3).map((o) => h('button', { type: 'button', role: 'radio', class: 'option', 'aria-checked': 'false',
      onclick: (e) => { answers[q.id] = o; for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-checked', String(b === e.currentTarget)); ready(); } }, o)))))); ready(); };
  const stopPlan = api.plan(m.id, (event, d) => {
    if (event === 'delta') { dots.remove(); if (!/[.?!]\s/.test(line.text + ' ')) line.append((d.text || '').replace(/([.?!])\s[\s\S]*$/, '$1')); } // one sentence: nothing past its end shows
    else if (event === 'questions') ask(Array.isArray(d) ? d : d.questions || []);
    else if (event === 'done') { // the server's final two sentences replace whatever streamed past them
      dots.remove(); line.end(); planned = true; ready();
      const plan = short(d.plan || d.text || '');
      if (plan && plan.trim() !== line.text.trim()) { const f = speech(plan); line.el.replaceWith(f.el); f.finish(); }
    }
    else if (event === 'error' || event === 'broken') {
      dots.remove(); line.append((line.text ? ' ' : '') + (d.message || d.error || t('plan.lost'))); line.end();
      if (d.code !== 'recorded') goBtn.replaceWith(button(t('err.again'), () => { close(); kickoff(m); }, { kind: 'primary wide', 'data-main': true }));
    }
  });
  world.setMood(m.who, 'idle');
  world.approach(m.who);
  open({ name: 'plan', onClose: () => { stopPlan(); if (m.state === 'planning') m.state = 'new'; } },
    speaker({ who: m.who, onClose: close, cls: 'plan', body: [h('h3', { class: 'told' }, m.title), line.el, qs], actions: goBtn }), { who: m.who, focus: null });
}
async function go(m, answers) {
  m.answers = answers;
  close();
  Object.assign(m, { state: 'working', startedAt: Date.now(), line: '', error: null });
  busyWith(m);
  world.say(m.who, voice(m.who, 'onit'), { ms: 3200 });
  drawBoard();
  try {
    const r = await api.go(m.id, answers);
    m.workId = r.workId || r.id;
    follow(m);
  } catch (e) { fail(m, e); }
}

// ---------- talk: anyone, any time. Asking for work puts a card on the board. ----------
function talk(who) {
  const p = person(who), said = h('div', { class: 'said', 'aria-live': 'polite' });
  const fixed = api.recorded ? api.talkLine(who) : null; // a recording can only say what was really said
  const box = h('input', { type: 'text', maxlength: '400', enterkeyhint: 'send', autocomplete: 'off', placeholder: fixed ? '' : t(api.recorded ? 'rec.none' : 'talk.hint', { name: p.name }), 'aria-label': t('talk.hint', { name: p.name }), 'data-main': true, readOnly: !!fixed, disabled: api.recorded && !fixed });
  if (fixed) box.value = fixed;
  const send = h('button', { type: 'submit', class: 'btn primary', disabled: api.recorded && !fixed }, h('span', {}, t('talk.send')));
  let stopTalk = () => {};
  const busy = () => missions().some((x) => x.who === who && x.state === 'working');
  const ask = (text) => {
    stopTalk();
    const line = says(''), dots = h('span', { class: 'thinking', 'aria-hidden': true }, h('i'), h('i'), h('i'));
    line.el.prepend(dots);
    said.replaceChildren(h('p', { class: 'you' }, text), line.el);
    box.value = fixed || ''; send.disabled = true;
    if (!busy()) world.setMood(who, 'thinking');
    stopTalk = api.talk(who, text, (event, d) => {
      if (event === 'delta') { dots.remove(); line.append(d.text || ''); }
      else if (event === 'mission') {
        const m = d.mission || d;
        addMission(m);
        const c = S.missions.get(m.id) && card(S.missions.get(m.id), { ...on, kill: (x) => { c.remove(); kill(x); } });
        if (c) said.append(c);
      } else if (['done', 'error', 'broken'].includes(event)) {
        dots.remove();
        if (event !== 'done' || !line.text.trim()) line.append((line.text ? ' ' : '') + (d.message || d.error || (event === 'done' ? '' : t('talk.lost'))));
        line.end(); send.disabled = false;
        if (!busy()) world.setMood(who, 'idle');
      }
    });
  };
  const mine = missions().filter((x) => x.who === who), doing = mine.find((x) => x.state === 'working'), next = mine.find((x) => x.state === 'new' || x.state === 'ready');
  const now_ = h('dl', { class: 'now' }, doing && [h('dt', {}, t('talk.now')), h('dd', {}, doing.title)],
    h('dt', {}, t('talk.next')), h('dd', {}, next ? next.title : t('talk.free')));
  open({ name: 'talk', onClose: () => { stopTalk(); if (!busy()) world.setMood(who, 'idle'); } },
    speaker({ who, onClose: close, cls: 'talk', body: [now_, said, h('form', { class: 'say', onsubmit: (e) => { e.preventDefault(); const text = box.value.trim(); if (text) ask(text); else box.focus(); } }, box, send)] }), { who });
}

// ---------- 5. working ----------
function follow(m, after = 0) {
  m.stopEvents?.();
  let said = 0;
  m.stopEvents = api.events(m.workId, (event, d) => {
    if (S.missions.get(m.id) !== m || m.state !== 'working') return;
    if (event === 'status' && d.state === 'failed') return fail(m, d);
    if (event === 'say' && d.text) {
      m.line = d.text;
      const n = $(`[data-mission="${CSS.escape(m.id)}"] .live`, el.board);
      if (n) n.lastChild.textContent = d.text; // only the line changes, so nothing under the keyboard moves
      if (Date.now() - said > 2500) { said = Date.now(); world.say(m.who, cut(d.text, 60), { ms: 4000 }); }
    } else if (event === 'ready') {
      const w = d.work || d;
      if ((w.version || 1) > after) delivered(m, w);
    }
  }, after);
}
function fail(m, e) {
  Object.assign(m, { state: 'failed', error: e.error || e.message || '' });
  world.setMood(m.who, 'sorry');
  drawBoard();
}
async function stop(m) {
  m.stopEvents?.();
  Object.assign(m, { state: m.work ? (m.work.kept ? 'kept' : 'ready') : 'failed', error: '' }); // a stopped job is tried again, not started anew
  world.setMood(m.who, 'idle');
  drawBoard();
  try { await api.stop(m.workId); } catch (e) { toast(e.message); }
}

// ---------- 6. delivered ----------
const pictureOf = (m) => m.work?.thumb || thumb({ kind: kindOf(m.work || m.deliverable || {}), title: m.title });
async function delivered(m, work) {
  m.stopEvents?.();
  Object.assign(m, { work, state: 'ready' });
  drawBoard();
  world.setMood(m.who, 'done');
  if (S.view) return;
  await settle(world.approach(m.who, { carry: pictureOf(m) }), 9000); // they bring it
  world.say(m.who, cut(work.summary || voice(m.who, 'ready'), 60), { ms: 4500 });
  if (!S.view) showCard(m);
}
function openViewer(m) {
  const w = m.work;
  if (!w) return;
  world.focus(null);
  const p = person(m.who), landed = w.landed || {};
  const where = landed.where || w.lands || m.lands;
  const foot = h('footer', { class: 'view-foot' });
  const main = () => foot.replaceChildren(
    h('div', { class: 'view-says' }, portrait(m.who, 'proud'), h('div', {},
      h('p', {}, w.summary || voice(m.who, 'ready')),
      w.rulesUsed?.length ? h('p', { class: 'remembered' }, t('view.remembered', { rule: w.rulesUsed.map((r) => r.text || r).join(' · ') })) : null,
      where && h('p', { class: 'landed' }, h('span', {}, t('view.landed.' + (landed.kind || 'file'))), ' ', h('code', {}, where)),
      landed.diffStat && h('pre', { class: 'stat' }, landed.diffStat),
      w.left?.length && h('p', { class: 'landed small' }, h('span', {}, t('view.left')), ' ', h('code', {}, w.left.join(', '))),
      api.realSeconds?.(m.workId) && h('p', { class: 'small' }, t('rec.speed', { time: clock(api.realSeconds(m.workId)) })))),
    h('div', { class: 'view-actions' },
      m.state === 'kept' ? h('p', { class: 'done' }, t('card.kept')) : button(t('view.keep'), () => keep(m), { kind: 'primary', ic: 'keep', 'data-main': true }),
      landed.kind === 'local' && api.copyUrl && h('a', { class: 'btn', href: api.copyUrl(m.workId), download: '', title: t('view.save.hint'), onclick: (e) => flash(e.currentTarget, t('view.saved')) }, h('span', {}, t('view.save'))),
      button(t('view.redo'), noteSheet, { ic: 'redo' })));
  const noteSheet = () => {
    const fixed = api.recorded ? api.redoNote(m.workId) : null;
    if (api.recorded && !fixed) return foot.replaceChildren(h('div', { class: 'view-sheet' }, h('p', {}, t('rec.none')), button(t('back'), main, { 'data-main': true })));
    const box = h('textarea', { rows: '2', maxlength: '600', placeholder: t('redo.hint'), 'aria-label': t('redo.hint'), readOnly: !!fixed }, fixed || '');
    foot.replaceChildren(h('form', { class: 'view-sheet', onsubmit: (e) => { e.preventDefault(); const note = box.value.trim(); if (!note) return box.focus(); redo(m, note); } },
      box, h('div', { class: 'back-row' }, h('p', { class: 'small' }, t(fixed ? 'rec.note' : 'redo.remember', { name: p.name })),
        button(t('back'), main), h('button', { type: 'submit', class: 'btn primary' }, h('span', {}, t('redo.send'))))));
    box.focus();
  };
  main();
  open({ name: 'viewer' }, h('section', { class: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': m.title },
    h('header', { class: 'view-head' }, h('div', {}, h('h2', {}, m.title), w.version > 1 && h('p', { class: 'small tnum' }, t('view.version', { n: num(w.version) }))),
      button(t('view.close'), close, { kind: 'small', ic: 'close' })),
    h('div', { class: 'stage' }, renderWork({ ...w, kind: w.kind || m.deliverable?.kind })), foot), { full: true });
}
async function keep(m) {
  close();
  Object.assign(m, { state: 'kept' });
  m.work.kept = true;
  world.setMood(m.who, 'proud');
  world.say(m.who, voice(m.who, 'kept'), { ms: 3000 });
  drawBoard();
  try { const r = await api.keep(m.workId); if (r?.landed) m.work.landed = r.landed; } catch (e) { toast(e.message); }
  setTimeout(() => world.setMood(m.who, 'idle'), 3500);
  boardEmpty();
}
async function redo(m, note) {
  close();
  const after = m.work?.version || 0;
  Object.assign(m, { state: 'working', startedAt: Date.now(), line: '' });
  busyWith(m);
  world.say(m.who, voice(m.who, 'redo'), { ms: 3200 });
  drawBoard();
  try { const r = await api.redo(m.workId, note); m.workId = r?.workId || r?.id || m.workId; follow(m, after); }
  catch (e) { Object.assign(m, { state: m.work ? 'ready' : 'failed' }); world.setMood(m.who, 'idle'); drawBoard(); toast(e.message); }
}
// Killing is focus: it leaves the board for good, and so do its branch and files.
async function kill(m) {
  m.stopEvents?.();
  S.missions.delete(m.id);
  world.setMood(m.who, 'idle');
  world.say(m.who, voice(m.who, 'killed'), { ms: 2600 });
  drawBoard();
  try { const r = await (m.workId ? api.killWork(m.workId) : api.kill(m.id)); if (r?.left?.length) toast(t('kill.left', { where: r.left.join(', ') }), 6000); } catch (e) { S.missions.set(m.id, m); drawBoard(); toast(e.message); return; } // refused: it stays
  boardEmpty();
}
const boardEmpty = () => S.scan.over && !missions().some((m) => open_.includes(m.state)) && setTimeout(() => !S.view && ending(), 1200);

// ---------- the logbook: everything they read, on this computer ----------
function openLog(at) {
  told();
  if (S.view?.name === 'logbook' && !at) return close();
  close();
  open({ name: 'logbook' }, logbook(api, { at, sample: S.sample, onClose: close }), { full: true, focus: '.log-search' });
}
const told = () => { $('.callout')?.remove(); try { localStorage.setItem('team.logbook', '1'); } catch { /* then Wren may say it again */ } };
// The first time the board fills, Wren walks over and points at it. After that nobody mentions it.
async function introduceLog() {
  try { if (localStorage.getItem('team.logbook') || introduceLog.done) return; } catch { /* say it */ }
  introduceLog.done = true;
  await settle(world.approach('expert'), 6000);
  if (S.view || $('.callout')) return;
  const line = voice('expert', 'logbook');
  world.setMood('expert', 'alert');
  document.body.append(h('aside', { class: 'callout', 'data-who': 'expert', role: 'status' }, portrait('expert'),
    h('p', {}, h('b', {}, person('expert').name), ' ', line), h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: told }, '×')));
}

// ---------- 7. ending ----------
// After the sample month: how to play your own.
const own = () => api.recorded ? [h('p', { class: 'small' }, t('end.own')), command(t('own.prompt'))] : [h('p', { class: 'small' }, t('end.own.local')), command(t('run.local'))];
async function ending() {
  if (S.phase === 'end') return;
  S.phase = 'end';
  close();
  drawBoard();
  world.gather();
  let lines = [];
  try { lines = (await api.learned()).lines || []; } catch { /* the faces still come */ }
  const said = (who) => lines.find((l) => l.who === who)?.text;
  const back = () => { S.phase = 'board'; close(); world.disperse(); };
  const teach = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const r = await api.teach(S.engine);
      const paths = (r.paths || r.files || []).map((f) => (typeof f === 'string' ? f : f.path).replace(/^(\/Users|\/home)\/[^/]+\//, '~/'));
      // The folder once, then what is in it.
      const at = paths.length ? paths.reduce((a, x) => { while (!x.startsWith(a)) a = a.slice(0, a.lastIndexOf('/', a.length - 2) + 1); return a; }, paths[0].slice(0, paths[0].lastIndexOf('/') + 1)) : '';
      open({ name: 'end' }, plain({ title: t('end.taught'), onClose: back, cls: 'end',
        body: [S.sample && h('p', {}, t('end.sample')), at && h('p', { class: 'small' }, h('code', {}, at)), h('ul', { class: 'paths' }, paths.map((x) => h('li', {}, x.slice(at.length)))), S.sample && own()],
        actions: button(t('close'), back, { kind: 'primary', 'data-main': true }) }));
    } catch (err) { b.disabled = false; toast(err.message); }
  };
  open({ name: 'end', onClose: () => { if (S.phase === 'end') { S.phase = 'board'; world.disperse(); } } }, plain({ title: t('end.title'), onClose: back, cls: 'end',
    body: [h('ul', { class: 'six' }, PEOPLE.map((p) => h('li', { class: said(p.id) ? '' : 'quiet' }, portrait(p.id), h('div', {}, h('b', {}, p.name), said(p.id) && h('p', {}, said(p.id)))))),
      S.sample && own()],
    actions: !api.recorded && button(t('end.teach'), teach, { kind: 'primary wide', 'data-main': true }) }));
}

// ---------- every second ----------
function tick() {
  const s = S.scan, reading = S.phase !== 'open' && !s.over;
  el.status.hidden = !reading;
  if (reading) el.status.textContent = s.reading ? t('scan.reading', { engine: engineLabel(S.engine), time: clock((Date.now() - s.readingAt) / 1000) })
    : s.totalFiles ? t('scan.files', { n: num(s.files), total: num(s.totalFiles) }) : t('scan.starting');
  for (const n of document.querySelectorAll('[data-since]')) n.textContent = clock(Math.max(0, (Date.now() - n.dataset.since) / 1000));
}

function listen() {
  world.on('tap', ({ kind, id }) => {
    if (S.view?.name === 'opening' || S.view?.full) return;
    if (kind === 'person') {
      world.movePlayerTo(id);
      meet(id);
    } else if (kind === 'spot' && id === 'whiteboard') { close(); showCard(missions().find((x) => open_.includes(x.state)) || missions()[0]); }
    else if (kind === 'floor' && S.view && S.view.name !== 'trouble' && S.view.name !== 'end') close();
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.view && S.view.name !== 'opening') { e.preventDefault(); close(); }
  });
  addEventListener('keydown', () => (document.body.dataset.keys = ''), true); // focus rings are for people using keys
  addEventListener('pointerdown', () => delete document.body.dataset.keys, true);
  new ResizeObserver(() => !S.view && !el.board.hidden && world.view({ bottom: el.board.getBoundingClientRect().height })).observe(el.board);
  setInterval(tick, 1000);
  // Faces move while they talk.
  let beat = 0;
  setInterval(() => {
    const face = $('.face .portrait');
    if (!face) return;
    const talking = speaking?.typing && speaking.el.isConnected;
    beat = (beat + 1) % 30;
    paint(face, talking && !reduced.matches && beat % 2 ? 1 : 0, !talking && beat === 29);
  }, 130);
}

async function boot() {
  await loadCopy();
  document.title = `${t('title')}, ${t('title.sub')}`;
  el.log.setAttribute('aria-label', t('log.title'));
  el.log.addEventListener('click', () => openLog());
  world = createWorld(el.room, { people: PEOPLE, reducedMotion: reduced.matches });
  try { api = params.has('stub') ? createStubApi() : live ? createLiveApi(token) : await createRecordedApi('./recorded/'); } catch (e) { return serverGone(() => location.reload(), e); }
  listen();
  if (params.has('probe')) window.__team = { S, world, api };
  await opening();
}
boot();
