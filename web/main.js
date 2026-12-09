// The game: the room, a board of missions from your own month, and the team that does them.
// Board → Go (the plan, then the work) or Stop → delivered, it lands in their folder on its own → Comment or Stop → Teach my AI.
// Tap anyone to talk; asking for work puts a card on the board.
import { createWorld } from './world/world.js';
import { createLiveApi } from './ui/api-live.js';
import { createRecordedApi } from './ui/api-recorded.js';
import { createStubApi } from './ui/api-stub.js';
import { loadCopy, t } from './ui/copy.js';
import { h, $, reduced, speech, cut, clock, num } from './ui/dom.js';
import { PEOPLE, person } from './ui/people.js';
import { button, speaker, plain, card, command, engineChoice } from './ui/panels.js';
import { portrait, paint, logo } from './ui/portraits.js';
import { renderWork, kindOf } from './ui/viewer.js';
import { logbook } from './ui/logbook.js';
import { thumb } from './ui/thumb.js';
import { beat, liveBeat, seen, remember } from './ui/guide.js';

const params = new URLSearchParams(location.search);
// The key is in the address once. After that it stays in this tab, not in the history.
const token = params.get('k') || (() => { try { return sessionStorage.getItem('team.k'); } catch { return null; } })();
if (params.has('k')) try { sessionStorage.setItem('team.k', token); const p = new URLSearchParams(params); p.delete('k'); history.replaceState(null, '', location.pathname + (p.size ? `?${p}` : '')); } catch { /* then it stays in the address */ }
const live = !!token && !params.has('sample');

const S = { phase: 'open', engines: [], engine: null, sample: !live, hasRead: false, scan: {}, missions: new Map(), view: null };
const open_ = ['new', 'working', 'failed']; // still to do; delivered work is done once it has been seen
let api, world, stopScan = () => {};
// The sample starts empty: each teammate holds their piece of Nell's month until you tap them (design/onboarding/spec.md).
const held = new Map();
const story = () => !!api?.recorded;
const el = { log: $('#logbook'), hud: $('#hud'), engine: $('#engine'), status: $('#status'), board: $('#board'), panel: $('#panel'), viewer: $('#viewer'), toast: $('#toast'), room: $('#room') };
const engineLabel = (id) => S.engines.find((e) => e.id === id)?.label || { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' }[id] || id || '';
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
  Object.assign(S, { engines: hello.engines || [], engine: hello.engine, from: hello.from || null, sample: !!hello.sample || !live, hasRead: !!hello.hasRead, route: hello.route !== false, routeSaved: hello.route !== false });
  const any = S.engines.some((e) => e.installed);
  if (!S.engines.find((e) => e.id === S.engine)?.installed) S.engine = S.engines.find((e) => e.installed)?.id || S.engine;
  const pick = async (id) => { S.engine = id; draw(); $(`[role=radio][data-id=${id}]`)?.focus(); try { await api.setEngine(id); } catch (e) { toast(e.message); } };
  const draw = () => open({ name: 'opening' }, h('section', { class: 'panel opening', 'aria-label': t('title') },
    h('h1', { class: 'logo' }, h('span', { class: 'sr-only' }, `${t('title')}, ${t('title.sub')}`), logo(t('title')), h('span', { class: 'sub', 'aria-hidden': 'true' }, t('title.sub'))),
    h('p', { class: 'lead' }, t(!any ? 'err.noengine.title' : S.sample ? 'open.line.sample' : 'open.line')),
    !any && h('p', {}, t('err.noengine')),
    any && h('p', { class: 'in' }, t(api.recorded ? 'open.recorded' : S.from ? 'open.in' : 'open.most', { engine: engineLabel(S.from || S.engine) })),
    S.engines.filter((e) => e.installed).length > 1 && engineChoice({ engines: S.engines, chosen: S.engine, onPick: pick }), // one agent: the line above already names it
    // Several agents: say, before anything is read, that each kind of work may go to another of them, and let them keep it on one.
    !api.recorded && S.engines.filter((e) => e.installed).length > 1 && h('label', { class: 'route' }, h('input', { type: 'checkbox', checked: S.route, disabled: !!S.starting, onchange: (e) => { const box = e.target, want = box.checked, n = S.routeAsk = (S.routeAsk ?? 0) + 1; S.route = want; S.saving = (S.saving ?? Promise.resolve()).catch(() => {}).then(() => api.setRoute(want)).then((r) => { S.routeSaved = r?.route ?? want; }, (err) => { toast(err.message); throw err; }).finally(() => { if (n === S.routeAsk) { S.route = S.routeSaved; box.checked = S.routeSaved; } }); } }), h('span', {}, t('open.route'))),
    // Start never reads before the latest routing choice is saved; if saving failed, it waits for them to look again.
    any ? button(t('open.start'), async (e) => { // the box is locked once Start is pressed, then every save still on its way is waited for
      if (S.starting) return; S.starting = true; const box = $('.route input'); if (box) box.disabled = true;
      let p, ok = true; do { p = S.saving; ok = !p || await p.then(() => true, () => false); } while (p !== S.saving);
      S.starting = false; if (box) box.disabled = false;
      if (ok && S.route === S.routeSaved) enter(); }, { kind: 'primary wide', 'data-main': true }) : button(t('err.again'), opening, { kind: 'primary wide', 'data-main': true }),
    ));
  draw();
}

// ---------- 2. reading ----------
function enter() {
  close();
  stopScan();
  Object.assign(S, { phase: 'reading', scan: { startedAt: Date.now() } });
  el.hud.hidden = false;
  el.log.hidden = false;
  el.engine.hidden = true; // the start screen and the guide say whose month it is
  el.engine.textContent = t('hud.sample');
  if (story()) return storyStart();
  stopScan = api.scan({}, onScan);
  comeIn();
  tick();
}
// The sample: no reading. The six walk in to an empty board, and the guide takes it from there.
async function storyStart() {
  held.clear();
  for (const m of api.missions || []) held.set(m.id, m);
  Object.assign(S.scan, { over: true }, { story: true });
  S.hasRead = true; S.phase = 'board';
  el.log.hidden = !guideOff();
  drawBoard();
  for (const p of PEOPLE) await settle(Promise.race([world.arrive(p.id), new Promise((r) => setTimeout(r, 900))]));
  world.disperse();
  if (guideOff()) pins();
  S.walkedIn = true;
  steer();
}
const heldBy = (who) => [...held.values()].find((m) => m.who === who);
function pull(who) { // they bring their card to the board
  const m = heldBy(who);
  if (!m) return false;
  held.delete(m.id);
  addMission(m);
  showCard(S.missions.get(m.id));
  return true;
}
const pins = () => { for (const p of PEOPLE) if (heldBy(p.id) && !missions().some((m) => m.who === p.id && m.state === 'working')) world.setMood(p.id, 'alert'); };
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
    if (w.state === 'ready') Object.assign(m, { work: w, state: 'ready', seen: true });
    else if (w.state === 'failed') Object.assign(m, { state: 'failed', error: w.error || '' });
    else { m.state = 'working'; follow(m); }
    if (m.state === 'working') busyWith(m); else world.setMood(m.who, 'idle');
  }
  drawBoard();
}

// ---------- 3. the board ----------
const on = { go, stop, see: openViewer, quote: (m) => openLog({ session: m.quote.session, turn: m.quote.turn, title: m.title, why: m.why }), again: (m) => (m.workId ? comment(m, '') : go(m)) };
function drawBoard() {
  const list = missions();
  world.setBoard(list.map((m) => ({ id: m.id, who: m.who, state: m.state === 'ready' ? (m.seen ? 'seen' : 'ready') : m.state === 'working' ? 'working' : 'new' })));
  const shown = S.phase !== 'open' && S.phase !== 'end' && (list.length > 0 || story());
  el.board.hidden = !shown;
  if (!shown) return world.view({ bottom: 0 });
  const had = document.activeElement?.closest?.('.card')?.dataset.mission, hadText = document.activeElement?.textContent, x = $('.cards', el.board)?.scrollLeft ?? 0;
  const full = list.filter((m) => m.state === 'working').length >= 3; // three at once; the next one waits for a free desk
  const later = !story() || guideOff(); // in the sample's story every card is needed
  el.board.replaceChildren(
    h('header', { class: 'board-head' }, team(), S.scan.over && (!story() || guideOff() || S.guide?.last) ? button(t('board.done'), ending, { kind: 'small', 'data-done': true }) : ''),
    list.length ? h('div', { class: 'cards', role: 'list' }, list.map((m) => Object.assign(card(m, on, { full, later }), { role: 'listitem' }))) : '');
  if (list.length) $('.cards', el.board).scrollLeft = x;
  // The keyboard stays where it was when a card changes under it.
  if (had) { const c = el.board.querySelector(`[data-mission="${CSS.escape(had)}"]`); ([...(c?.querySelectorAll('button') || [])].find((b) => b.textContent === hadText) || c?.querySelector('button'))?.focus({ preventScroll: true }); }
  if (!S.view) world.view({ bottom: el.board.getBoundingClientRect().height });
  document.body.style.setProperty('--board-h', `${el.board.getBoundingClientRect().height}px`);
  tick();
  if (S.guide && !S.view) point();
}
// The six, always one tap away, also on a phone where the room shows only a slice of them.
const team = () => h('ul', { class: 'team', 'aria-label': t('board.team') }, PEOPLE.map((p) => {
  const busy = missions().find((m) => m.who === p.id && m.state === 'working');
  return h('li', {}, h('button', { type: 'button', class: 'mate', 'data-who': p.id, 'aria-label': t('talk.hint', { name: p.name }), onclick: () => meet(p.id) },
    portrait(p.id, busy ? 'working' : ''), h('span', { class: 'mate-name' }, p.name), h('span', { class: 'mate-role' }, p.short), busy && h('i', { class: 'mate-busy', 'aria-hidden': 'true' }, EMOJI[busy.deliverable?.kind])));
}));
// Somebody bringing work they have not seen yet opens it; anybody else, a conversation.
function meet(id) {
  ended();
  const m = missions().find((x) => x.who === id && x.state === 'ready' && !x.seen);
  if (m) { close(); openViewer(m); return; }
  if (story() && !guideOff()) { // the guide is on someone: they go first, and the rest say so
    const g = S.guide;
    if (g?.mate === id && !g.talk && heldBy(id)) { close(); pull(id); return; }
    if (g?.next && g.next !== id && (heldBy(id) || id === 'engineer')) { close(); return talk(id, t('guide.wait', { name: person(g.next).name })); }
  } else if (story() && heldBy(id)) { close(); pull(id); return; }
  if (S.view?.who !== id) { close(); talk(id); }
}
function showCard(m, take = true) { // take: also the keyboard, and a flash
  const c = m && el.board.querySelector(`[data-mission="${CSS.escape(m.id)}"]`);
  if (!c) return;
  c.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
  if (!take) return;
  c.querySelector('button')?.focus({ preventScroll: true });
  c.classList.remove('lit'); void c.offsetWidth; c.classList.add('lit');
}

// ---------- 4. go: the plan is the first thing they say, then the work ----------
async function go(m) {
  close();
  Object.assign(m, { state: 'working', startedAt: Date.now(), line: '', error: null });
  busyWith(m);
  drawBoard();
  try {
    const r = await api.go(m.id);
    m.workId = r.workId || r.id;
    follow(m);
  } catch (e) { fail(m, e); }
}

// ---------- talk: anyone, any time. Asking for work puts a card on the board. ----------
function talk(who, wait = '') {
  const p = person(who), said = h('div', { class: 'said', 'aria-live': 'polite' });
  const fixed = api.recorded ? api.talkLine(who) : null; // a recording can only say what was really said
  const box = h('input', { type: 'text', maxlength: '400', enterkeyhint: 'send', autocomplete: 'off', placeholder: fixed ? '' : t(api.recorded ? 'rec.talk' : 'talk.hint', { name: p.name }), 'aria-label': t('talk.hint', { name: p.name }), 'data-main': true, readOnly: !!fixed, disabled: api.recorded && !fixed });
  if (fixed && !wait) box.value = fixed;
  if (wait) box.disabled = true;
  const send = h('button', { type: 'submit', class: `btn primary${S.guide?.talk && S.guide.mate === who && !wait ? ' pulse' : ''}`, disabled: (api.recorded && !fixed) || !!wait }, h('span', {}, t('talk.send')));
  if (wait) said.append(speech(wait).el);
  let stopTalk = () => {}, asked = false; // a recording asks its one line once
  const busy = () => missions().some((x) => x.who === who && x.state === 'working');
  const ask = (text) => {
    stopTalk();
    const line = says(''), dots = h('span', { class: 'thinking', 'aria-hidden': true }, h('i'), h('i'), h('i'));
    line.el.prepend(dots);
    said.replaceChildren(h('p', { class: 'you' }, text), line.el);
    box.value = ''; send.disabled = true; send.classList.remove('pulse');
    if (fixed) { asked = true; box.placeholder = t('rec.talk'); box.disabled = true; }
    if (!busy()) world.setMood(who, 'thinking');
    stopTalk = api.talk(who, text, (event, d) => {
      if (event === 'delta') { dots.remove(); line.append(d.text || ''); }
      else if (event === 'mission') {
        const m = d.mission || d;
        addMission(m);
        const c = S.missions.get(m.id) && card(S.missions.get(m.id), { ...on, stop: (x) => { c.remove(); stop(x); } }, { later: !story() || guideOff() });
        if (c && story() && !guideOff()) $('.btn.primary', c)?.classList.add('pulse');
        if (c) said.append(c);
      } else if (['done', 'error', 'broken'].includes(event)) {
        dots.remove();
        if (event !== 'done' || !line.text.trim()) line.append((line.text ? ' ' : '') + (d.message || d.error || (event === 'done' ? '' : t('talk.lost'))));
        line.end(); send.disabled = asked;
        if (!busy()) world.setMood(who, 'idle');
      }
    });
  };
  const mine = missions().filter((x) => x.who === who), doing = mine.find((x) => x.state === 'working'), next = mine.find((x) => x.state === 'new');
  const words = !api.recorded && h('div', { class: 'words', 'aria-label': p.role }, (p.words || []).map((w) => h('button', { type: 'button', class: 'word', onclick: () => { box.value = box.value.trim() ? `${box.value.trim()} ${w}` : `${w}: `; box.focus(); } }, w)));
  const now_ = !wait && h('dl', { class: 'now' }, doing && [h('dt', {}, t('talk.now')), h('dd', {}, doing.title)],
    h('dt', {}, t('talk.next')), h('dd', {}, next ? next.title : t('talk.free')));
  open({ name: 'talk', onClose: () => { stopTalk(); if (!busy()) world.setMood(who, 'idle'); } },
    speaker({ who, onClose: close, cls: 'talk', body: [now_, said, words, h('form', { class: 'say', onsubmit: (e) => { e.preventDefault(); const text = box.value.trim(); if (text) ask(text); else box.focus(); } }, box, send)] }), { who });
}

// ---------- 5. working ----------
function follow(m, after = 0) {
  m.stopEvents?.();
  let said = 0;
  m.stopEvents = api.events(m.workId, (event, d) => {
    if (S.missions.get(m.id) !== m || m.state !== 'working') return;
    if (event === 'status' && d.state === 'failed') return fail(m, d);
    if (event === 'plan' && d.text) { // the plan: their first line, and it stays a while, so they hear it and can still Stop
      m.line = d.text; m.planUntil = Date.now() + 6000;
      const n = $(`[data-mission="${CSS.escape(m.id)}"] .live`, el.board);
      if (n) n.lastChild.textContent = d.text;
      said = Date.now() + 3500; world.say(m.who, d.text, { ms: 6000 });
    } else if (event === 'say' && d.text) {
      if (Date.now() < (m.planUntil || 0)) return;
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
// ---------- 6. delivered ----------
const pictureOf = (m) => m.work?.thumb || thumb({ kind: kindOf(m.work || m.deliverable || {}), title: m.title });
async function delivered(m, work) {
  m.stopEvents?.();
  Object.assign(m, { work, state: 'ready' });
  drawBoard();
  world.setMood(m.who, 'done');
  if (S.view) return;
  await settle(world.approach(m.who, { carry: pictureOf(m) }), 9000); // they bring it
  if (work.summary) world.say(m.who, cut(work.summary, 60), { ms: 4500 });
  if (!S.view) showCard(m);
}
function openViewer(m) {
  const w = m.work;
  if (!w) return;
  m.seen = true;
  world.focus(null);
  const landed = w.landed || {};
  // What they see is a file they can open, or a prototype to try. Branches and folders are only in the title.
  const names = landed.file ? [landed.file] : (landed.files || []).map((f) => f.file);
  const where = [landed.where || w.lands || m.lands, landed.diffStat].filter(Boolean).join('\n');
  const fixed = api.recorded ? api.redoNote(m.workId) : null; // a recording can only send the comment really sent
  const tips = api.recorded ? (fixed ? [fixed] : []) : (w.suggest || []).slice(0, 3);
  const box = h('textarea', { rows: '1', maxlength: '600', placeholder: t('redo.hint'), 'aria-label': t('redo.hint'), disabled: api.recorded });
  const send = (note) => comment(m, note);
  const say = api.recorded && !fixed ? h('p', { class: 'small' }, t('rec.nocomment')) : h('form', { class: 'comment', onsubmit: (e) => { e.preventDefault(); const note = box.value.trim(); if (!note) return box.focus(); send(note); } },
    tips.length ? h('div', { class: 'words suggest' }, tips.map((x) => h('button', { type: 'button', class: `word${S.guide?.see === m.id ? ' pulse' : ''}`, onclick: () => send(x) }, x))) : null,
    h('div', { class: 'comment-row' }, box, h('button', { type: 'submit', class: 'btn primary', disabled: api.recorded }, h('span', {}, t('view.comment')))),
    h('p', { class: 'small' }, t(fixed ? 'rec.note' : 'redo.remember')));
  const foot = h('footer', { class: 'view-foot' },
    h('div', { class: 'view-says' }, portrait(m.who, 'proud'), h('div', {},
      w.summary && h('p', {}, w.summary),
      w.rulesUsed?.length ? h('p', { class: 'remembered' }, t('view.remembered', { rule: w.rulesUsed.map((r) => r.text || r).join(' · ') })) : null,
      names.length ? h('p', { class: 'landed' }, h('code', { title: where }, names.join(', '))) : null,
      w.left?.length && h('p', { class: 'landed small' }, h('span', {}, t('view.left')), ' ', h('code', {}, w.left.join(', '))),
      api.realSeconds?.(m.workId) && h('p', { class: 'small' }, t('rec.speed', { time: clock(api.realSeconds(m.workId)) })))),
    h('div', { class: 'view-actions' }, button(t('card.stop'), () => { close(); stop(m); }, { kind: 'small' })),
    say);
  open({ name: 'viewer', onClose: boardEmpty }, h('section', { class: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': m.title },
    h('header', { class: 'view-head' }, h('div', {}, h('h2', {}, m.title), w.version > 1 && h('p', { class: 'small tnum' }, t('view.version', { n: num(w.version) }))),
      button(t('view.close'), close, { kind: 'small', ic: 'close' })),
    h('div', { class: 'stage' }, renderWork({ ...w, kind: w.kind || m.deliverable?.kind })), foot), { full: true, focus: '.word, textarea' });
}
// Comment: what they say becomes the redo note and a rule this teammate keeps. The new version lands too.
async function comment(m, note) {
  close();
  const after = m.work?.version || 0;
  Object.assign(m, { state: 'working', startedAt: Date.now(), line: '', seen: false });
  busyWith(m);
  drawBoard();
  try { const r = await api.comment(m.workId, note); m.workId = r?.workId || r?.id || m.workId; follow(m, after); }
  catch (e) { Object.assign(m, { state: m.work ? 'ready' : 'failed' }); world.setMood(m.who, 'idle'); drawBoard(); toast(e.message); }
}
// Stop is focus: the card leaves the board for good. Nothing the game made is deleted; the toast says where it is.
async function stop(m) {
  m.stopEvents?.();
  S.missions.delete(m.id);
  world.setMood(m.who, 'idle');
  drawBoard();
  try {
    const r = await api.stop(m.id);
    const where = (r?.left || []).filter((x) => !x.includes('.ambition-team')); // their folders first; the team's own only when that is all there is
    if (r?.left?.length) toast((where.length ? where : r.left).join(', '), 6000);
  } catch (e) { S.missions.set(m.id, m); drawBoard(); toast(e.message); return; } // refused: it stays
  if (story() && m.from !== 'talk') { const { state, work, workId, seen: _s, line, error, ...was } = m; held.set(m.id, was); if (guideOff()) pins(); } // a replay: they can bring it again
  boardEmpty();
}
const boardEmpty = () => S.scan.over && !(story() && (held.size || !guideOff())) && !missions().some((m) => open_.includes(m.state)) && setTimeout(() => !S.view && ending(), 1200);

// ---------- the logbook: everything they read, on this computer ----------
function openLog(at) {
  if (S.view?.name === 'logbook' && !at) return close();
  close();
  const intro = !seen('team.logbook') && t(story() ? 'log.intro.sample' : 'log.intro'); // Wren says what it is, the first time only
  remember('team.logbook');
  open({ name: 'logbook' }, logbook(api, { at, intro, onClose: close }), { full: true, focus: '.log-search' });
}
// ---------- the guide: one teammate, one line, one thing to tap (design/onboarding/spec.md) ----------
const guideOff = () => seen(story() ? 'team.guide' : 'team.guide.live');
function steer() {
  if (S.phase !== 'board' || (story() && !S.walkedIn)) return;
  const g = S.guide?.last ? S.guide : guideOff() ? null : story() ? beat(missions()) : liveBeat(missions()); // the last line stays until they act on it
  if (story() && !guideOff() && missions().some((m) => m.who === 'investor' && (m.work?.version || 0) >= 2)) el.log.hidden = false; // after a card has come from her chat
  if (g?.key === S.guide?.key) return;
  const was = S.guide;
  S.guide = g;
  if (was?.key === 'live') remember('team.guide.live'); // said once: gone with their first Go or Not now
  $('.callout')?.remove();
  for (const n of document.querySelectorAll('.pulse')) n.classList.remove('pulse');
  if (was?.mate && was.mate !== g?.mate) { world.focus(null); if (!missions().some((m) => m.who === was.mate && m.state === 'working')) world.setMood(was.mate, 'idle'); }
  if (!g) return;
  if (g.last) { remember('team.guide'); el.log.hidden = false; pins(); drawBoard(); }
  if (g.say) document.body.append(h('aside', { class: 'callout', 'data-who': g.who, role: 'status' }, portrait(g.who),
    h('p', {}, h('b', {}, person(g.who).name), ' ', t(g.say)), h('button', { type: 'button', class: 'x', 'aria-label': t('guide.skip'), onclick: skip }, '×')));
  point();
}
// The ring goes on the real thing: a face in the row, Go, See work or Try it, or Done for today. Keyboard users are taken there.
function point() {
  const g = S.guide;
  if (!g || S.view) return;
  const on = g.mate ? $(`.mate[data-who="${g.mate}"]`, el.board) : g.last ? $('[data-done]', el.board)
    : (g.go || g.see) && $(`[data-mission="${CSS.escape(g.go || g.see)}"] .btn.primary`, el.board);
  for (const n of document.querySelectorAll('.pulse')) if (n !== on) n.classList.remove('pulse');
  on?.classList.add('pulse');
  if (g.mate) { world.setMood(g.mate, 'alert'); world.focus(g.mate, { inset: { bottom: el.board.getBoundingClientRect().height + ($('.callout')?.offsetHeight || 0) + 20 } }); }
  else if (g.go || g.see) showCard(S.missions.get(g.go || g.see), false);
  if (on && 'keys' in document.body.dataset && (document.activeElement === el.room || document.activeElement === document.body || el.board.contains(document.activeElement))) on.focus({ preventScroll: true });
}
// The last line goes once they tap a teammate or Done for today.
const ended = () => { if (S.guide?.last) { S.guide = null; $('.callout')?.remove(); for (const n of document.querySelectorAll('.pulse')) n.classList.remove('pulse'); } };
function skip() {
  remember(story() ? 'team.guide' : 'team.guide.live');
  $('.callout')?.remove();
  for (const n of document.querySelectorAll('.pulse')) n.classList.remove('pulse');
  if (S.guide?.mate) world.focus(null);
  S.guide = null;
  el.log.hidden = false;
  if (story()) pins();
  drawBoard();
  el.room.focus({ preventScroll: true });
}

// ---------- 7. ending ----------
// After the sample month: how to play your own.
const own = () => api.recorded ? [h('p', { class: 'small' }, t('end.own')), command(t('own.prompt'))] : [h('p', { class: 'small' }, t('end.own.local')), command(t('run.local'))];
async function ending() {
  if (S.phase === 'end') return;
  ended();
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
  if (!S.view) steer();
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
    else if (e.key === 'Escape' && !S.view && $('.callout')) { e.preventDefault(); skip(); }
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
