// The game: ties the room, the conversations, the jobs and the things people bring you.
// One thing is open at a time. When nothing is, next() always names one thing to do.
import { createWorld } from './world/world.js';
import { createLiveApi } from './ui/api-live.js';
import { createRecordedApi } from './ui/api-recorded.js';
import { loadCopy, t } from './ui/copy.js';
import { h, $, wait, reduced, speech, cut, clock, num, icon } from './ui/dom.js';
import { PEOPLE, person, TAKES, LADDER, biggerThan, ownIdea } from './ui/people.js';
import { button, speaker, plain, receipt, found, why, offerBox, makeButton, rules, mine, sayBox, textArea, command, engineChoice, copyText, flash } from './ui/panels.js';
import * as hud from './ui/hud.js';
import { portrait, paint, logo } from './ui/portraits.js';
import { renderWork } from './ui/viewer.js';
import { thumb } from './ui/thumb.js';

const params = new URLSearchParams(location.search);
// The key is in the address once. After that it stays in this tab, not in the history.
const token = params.get('k') || (() => { try { return sessionStorage.getItem('team.k'); } catch { return null; } })();
if (params.has('k')) try { sessionStorage.setItem('team.k', token); const p = new URLSearchParams(params); p.delete('k'); history.replaceState(null, '', location.pathname + (p.size ? `?${p}` : '')); } catch { /* then it stays in the address */ }
const live = !!token && !params.has('sample');

const S = {
  phase: 'open', // open → reading → room
  engines: [], engine: null, sample: !live,
  scan: {}, facts: [], chatter: [], findings: [], read: null,
  here: new Set(), // who has come in
  heard: new Set(), seen: new Set(recall('seen')),
  jobs: new Map(), talks: {}, drafts: {}, memory: {},
  view: null, coming: null, carry: null, kitDone: recall('kit').length > 0, ownDone: false, ended: recall('ended').length > 0, hinted: recall('hinted').length > 0,
  lines: [], lineAt: 0, met: 0, touched: Date.now(),
};
let api, world, stopScan = () => {};
const el = { hud: $('#hud'), corner: $('#corner'), ladder: $('#ladder'), tray: $('#tray'), scan: $('#scan'), next: $('#next'), caption: $('#caption'), panel: $('#panel'), viewer: $('#viewer'), toast: $('#toast'), room: $('#room') };

// ---------- small things ----------
function recall(k) { try { return JSON.parse(localStorage.getItem('team.' + k)) || []; } catch { return []; } }
function remember(k, v) { if (!live) return; try { localStorage.setItem('team.' + k, JSON.stringify([...v])); } catch { /* private window */ } }
const engineLabel = (id) => S.engines.find((e) => e.id === id)?.label || { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' }[id] || id || '';
const voice = (who, slot) => t(`person.${who}.${slot}`);
const settle = (p, ms = 7000) => Promise.race([Promise.resolve(p).catch(() => {}), wait(ms)]); // the room may never hold the game up
const jobs = () => [...S.jobs.values()];
const running = (j) => ['queued', 'working', 'rendering'].includes(j.state);
const busyJob = (who) => jobs().find((j) => j.who === who && running(j));
const waitingJob = (who) => { const l = jobs().filter((j) => (!who || j.who === who) && j.state === 'ready' && !j.seen); return l.find((j) => !j.later) || l[0]; };
const failedJob = (who) => jobs().find((j) => (!who || j.who === who) && j.state === 'failed');
const unheard = (who) => S.findings.find((f) => (!who || f.who === who) && !S.heard.has(f.id));
const made = () => new Set(jobs().filter((j) => j.work || j.prev).map((j) => (j.format === 'labels' ? 'words' : j.format)));
const kept = () => jobs().filter((j) => j.work?.kept);

let wake = []; // anything waiting for "something changed"
const changed = () => new Promise((r) => wake.push(r));
const roomFree = async () => { while (S.view) await changed(); };

function toast(text, ms = 2600) {
  el.toast.textContent = text;
  el.toast.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.toast.classList.remove('on'), ms);
}

// ---------- opening and closing the one thing on screen ----------
function open(view, node, { who = null, focus = '[data-main]', full = false } = {}) {
  if (S.arriving) { node.classList.add('arriving'); setTimeout(() => node.classList.remove('arriving'), 500); } // it came to you: the tap you were just making is not an answer to it
  S.view?.onClose?.();
  S.view = { ...view, who };
  const box = full ? el.viewer : el.panel;
  if (!full) el.viewer.replaceChildren();
  el.caption.replaceChildren();
  el.toast.classList.remove('on');
  el.panel.replaceChildren();
  box.replaceChildren(node);
  const body = $('.body', node);
  if (body) { const more = () => { node.classList.toggle('more', body.scrollHeight - body.scrollTop - body.clientHeight > 12); node.classList.toggle('scrolled', body.scrollTop > 4); }; body.addEventListener('scroll', more, { passive: true }); new ResizeObserver(more).observe(body); more(); }
  document.body.dataset.view = full ? 'viewer' : view.name;
  world.focus(full ? null : who, { inset: roomLeft(node) });
  const target = focus && $(focus, node);
  if (target) target.focus({ preventScroll: true });
  else { node.tabIndex = -1; node.focus({ preventScroll: true }); }
  refresh();
}
// Tells the camera which part of the screen the panel covers.
function roomLeft(node) {
  const b = node.getBoundingClientRect();
  return innerWidth < 820 ? { bottom: Math.min(innerHeight * 0.72, innerHeight - b.top) } : { right: innerWidth - b.left };
}
function close() {
  if (!S.view) return;
  S.view.onClose?.();
  S.view = null;
  el.panel.replaceChildren();
  el.viewer.replaceChildren();
  delete document.body.dataset.view;
  world.focus(null);
  el.room.focus({ preventScroll: true });
  if (S.phase === 'room' && !S.hinted) { S.hinted = true; remember('hinted', ['yes']); toast(t(matchMedia('(pointer: coarse)').matches ? 'room.hint' : 'room.hint.keys'), 6500); }
  S.touched = Date.now();
  refresh();
}
// A line longer than one bubble is said in two.
async function aloud(who, text) {
  for (const part of bubbles(text)) { world.say(who, part, { ms: 2700 }); await wait(2800); }
}
// What someone says can be finished with a tap or Enter before anything else happens.
let speaking = null, faceBeat = 0;
const says = (text, opts) => (speaking = speech(text, opts));
el.panel.addEventListener('click', (e) => { if (speaking?.typing && !e.target.closest('button,input,textarea,label,summary')) speaking.finish(); });

// ---------- 1. the opening ----------
async function opening() {
  S.phase = 'open';
  world.setDaylight(0);
  let hello;
  try { hello = await api.hello(); } catch (e) { return serverGone(opening, e); }
  Object.assign(S, { engines: hello.engines || [], engine: hello.engine, sample: !!hello.sample || !live, hasRead: !!hello.hasRead });
  const any = S.engines.some((e) => e.installed);
  if (!S.engines.find((e) => e.id === S.engine)?.installed) S.engine = S.engines.find((e) => e.installed)?.id || S.engine;
  const pick = async (id) => {
    S.engine = id;
    draw();
    $(`[role=radio][data-id=${id}]`)?.focus();
    try { await api.setEngine(id); } catch (e) { toast(e.message); }
  };
  const read = async (id, on) => {
    try { const r = await api.reads(id, on); S.engines = r.engines; S.hasRead = r.hasRead; } catch (e) { toast(e.message); }
    draw();
    $(`[role=checkbox][data-id=${id}]`)?.focus();
  };
  const draw = () => {
    const line = S.hasRead ? 'open.line.back' : S.sample ? 'open.line.sample' : 'open.line';
    const card = h('section', { class: 'panel opening', 'aria-label': t('title') },
      h('h1', { class: 'logo' }, h('span', { class: 'sr-only' }, t('title')), logo(t('title'))),
      h('p', { class: 'lead' }, t(any ? line : 'err.noengine.title')),
      !any && h('p', {}, t('err.noengine')),
      any && !api.recorded && engineChoice({ engines: S.engines, chosen: S.engine, onPick: pick, onRead: !S.sample && read }),
      any ? button(t(S.hasRead ? 'open.start.back' : 'open.start'), () => enter(), { kind: 'primary wide', 'data-main': true })
        : button(t('err.again'), opening, { kind: 'primary wide', 'data-main': true }),
      any && h('p', { class: 'small' }, t(api.recorded ? 'open.private.recorded' : S.sample ? 'open.private.sample' : 'open.private')),
      !S.sample && button(t('open.sample'), useSample, { kind: 'small wide' }));
    open({ name: 'opening' }, card);
  };
  draw();
}

// From the made-up month to their own.
function openOwn() {
  S.ownDone = true;
  const go = async (e) => { const b = e.currentTarget; b.disabled = true; try { location.href = (await api.own()).url; } catch (err) { b.disabled = false; toast(err.message); } };
  open({ name: 'own' }, plain({ title: t('own.title'), onClose: close,
    body: api.recorded ? [h('p', {}, t('own.recorded')), command(t('own.prompt'))] : h('p', { class: 'speech' }, t('own.line')),
    actions: api.recorded ? button(t('back'), close, { ic: 'back', 'data-main': true }) : [button(t('own.button'), go, { kind: 'primary', 'data-main': true }), button(t('back'), close, { ic: 'back' })] }));
}

// The bundled month needs no AI and no logs when its recording is here; otherwise say how to start it.
async function useSample() {
  const there = await fetch('./recorded/index.json', { method: 'HEAD' }).then((r) => r.ok, () => false);
  if (there) { params.set('sample', '1'); return location.search = params; }
  open({ name: 'trouble' }, plain({ title: t('hud.sample'), body: [h('p', {}, t('err.sample.run')), command(t('run.local') + ' --sample')],
    actions: button(t('back'), S.phase === 'open' ? opening : close, { kind: 'primary', 'data-main': true }) }));
}

// ---------- 2. they come in ----------
function enter(fresh = false) {
  close();
  stopScan();
  const back = S.hasRead && !fresh;
  Object.assign(S, { phase: 'reading', scan: { startedAt: Date.now() }, facts: [], chatter: [], findings: [], read: null });
  el.hud.hidden = false;
  world.setDaylight(back ? 0.6 : 0.2);
  stopScan = api.scan({ fresh }, onScan);
  refresh();
  comeIn(back);
}

function onScan(event, d) {
  const s = S.scan;
  if (event === 'progress') {
    Object.assign(s, d);
    if (d.totalFiles) world.setDaylight(0.2 + 0.35 * Math.min(1, d.files / d.totalFiles));
  } else if (event === 'fact') { if (d.text) S.facts.push(d); }
  else if (event === 'reading') { s.reading = true; s.readingAt = Date.now(); }
  else if (event === 'finding') addFinding(d.finding || d);
  else if (event === 'chatter') S.chatter.push(d);
  else if (event === 'done') {
    S.read = d.read || d;
    (S.read.findings || []).forEach(addFinding);
    if (!S.chatter.length) S.chatter = [...(S.read.chatter || [])];
    s.over = true; S.hasRead = true;
  } else if (event === 'error' || event === 'broken') { s.over = true; s.error = d; }
  refresh();
}
function addFinding(f) {
  if (!f?.id || S.findings.some((x) => x.id === f.id)) return;
  S.findings.push(f);
  if (f.heard) S.heard.add(f.id);
  if (S.phase !== 'room' || S.heard.has(f.id)) return;
  if (!busyJob(f.who)) world.setMood(f.who, 'alert');
  // It can arrive while you are already standing with them.
  if (S.view?.name === 'talk' && S.view.who === f.who) { if (S.talks[f.who].length < 2 && !S.drafts[f.who]) openFinding(f); else S.view.update(); }
}

let entrance = 0;
async function comeIn(back) {
  const run = ++entrance, stale = () => run !== entrance;
  let door = Promise.resolve();
  const arriving = {};
  // One at a time through the door, but nobody waits for anyone's speech.
  const arrive = (who) => (arriving[who] ??= (door = door.then(async () => {
    if (S.here.has(who)) return;
    const there = settle(world.arrive(who));
    await Promise.race([there, wait(back ? 150 : 900)]);
    S.here.add(who);
  })));

  if (back && world.settle) { world.settle(); PEOPLE.forEach((p) => S.here.add(p.id)); }
  if (!back) {
    let told = 0, next = 0;
    for (;;) {
      await roomFree();
      if (stale()) return;
      S.facts.forEach((f) => arrive(f.who));
      const fact = S.facts[next];
      // Once somebody has something real to say, a few facts are enough; the rest keep theirs for when you ask.
      if (fact && !(S.findings.length && told >= 3)) {
        next++;
        await arrive(fact.who);
        if (stale()) return;
        await tell(fact);
        told++;
      } else if (S.scan.reading || S.scan.over) break;
      else await changed();
    }
  }
  PEOPLE.forEach((p) => arrive(p.id));
  await Promise.race([door, wait(5000)]);
  if (stale()) return;

  if (back) await Promise.race([(async () => { while (!S.scan.over) await changed(); })(), wait(900)]); // read earlier today: the answer is already there
  if (!S.scan.over && !S.findings.length) {
    await settle(world.gather());
    await argue(stale);
  }
  while (!S.scan.over && !S.findings.length) await changed();
  if (stale()) return;
  world.disperse();
  S.phase = 'room';
  api.lines?.().then((l) => { S.lines = l || []; refresh(); }, () => {});
  PEOPLE.forEach((p) => S.here.add(p.id));
  world.setDaylight(0.6);
  S.findings.forEach((f) => !S.heard.has(f.id) && world.setMood(f.who, 'alert'));
  refresh();
  if (!S.findings.length) { await roomFree(); return stale() || S.findings.length ? null : nothingToSay(); }
  const first = unheard();
  if (first && !back) comeOver(first.who, () => openFinding(first));
}

// A fact, said out loud by whoever just walked in. Tap to go on.
function tell(fact) {
  return new Promise((done) => {
    const line = says(fact.text);
    let over = false;
    const finish = () => { if (over) return; over = true; clearTimeout(timer); if (card.isConnected) el.caption.replaceChildren(); refresh(); done(); };
    const next = () => (line.typing ? line.finish() : finish());
    let timer;
    const card = h('button', { type: 'button', class: 'caption-card', onclick: next }, portrait(fact.who), h('span', { class: 'caption-text' }, h('b', { class: 'name' }, person(fact.who).name), line.el), icon('go'));
    el.caption.replaceChildren(card);
    world.setMood(fact.who, 'alert');
    setTimeout(() => world.setMood(fact.who, 'idle'), 2500);
    line.done.then(() => (timer = setTimeout(finish, 1300 + fact.text.length * 28)));
    // If the player opens something, the line gives way.
    changed().then(function check() { if (!card.isConnected) finish(); else if (!over) changed().then(check); });
  });
}

// While the model reads, they argue over what they already know. All of it true, none of it filler numbers.
async function argue(stale) {
  const facts = S.facts.filter((f) => f.text.length < 150);
  const done = () => stale() || S.scan.over || S.findings.length;
  for (let n = 0; !done() && n < 60; n++) {
    const f = facts[n % (facts.length || 1)];
    const a = f?.who || PEOPLE[n % 6].id;
    const b = PEOPLE.filter((p) => p.id !== a)[(n * 2 + 1) % 5].id;
    const lines = [...(f ? bubbles(f.text) : [voice(a, 'waiting')]).map((text) => ({ who: a, text })), { who: b, text: voice(b, n % 2 ? 'react2' : 'react1') }];
    await Promise.race([settle(world.chat(a, b, lines), 14000), (async () => { while (!done()) await changed(); })()]);
    if (!done()) await Promise.race([wait(2600), changed().then(() => wait(600))]);
  }
}
// One bubble at a time, broken where a sentence ends if it can be.
const bubbles = (text, max = 60) => {
  const out = [''];
  for (const s of text.match(/[^.?!]+[.?!]*["\u201d]?\s*/g) || [text]) {
    if ((out.at(-1) + s).trim().length <= max) { out[out.length - 1] += s; continue; }
    if (out.at(-1)) out.push('');
    for (const w of s.trim().split(/\s+/)) (out.at(-1) + w).length > max ? out.push(w + ' ') : (out[out.length - 1] += w + ' ');
  }
  return out.map((x) => x.trim()).filter(Boolean).slice(0, 4);
};

function nothingToSay() {
  const err = S.scan.error, counts = S.read?.counts || {};
  if (err) return readTrouble(err);
  if (!(counts.sessions ?? S.scan.sessions ?? 0)) {
    return open({ name: 'trouble' }, plain({ title: t('err.empty.title'), onClose: close,
      body: h('p', {}, t('err.empty', { days: S.read?.days || 30 })),
      actions: [button(t('err.anyway'), () => openTalk('marketer'), { kind: 'primary', 'data-main': true }), !S.sample && button(t('err.sample'), useSample)] }));
  }
  comeOver('investor', () => openTalk('investor', t('err.nofindings')));
}

function readTrouble(err) {
  if (err.code === 'server') return serverGone(() => enter());
  const signin = isSignIn(err);
  const e = S.engines.find((x) => x.id === (err.engine || S.engine));
  open({ name: 'trouble' }, plain({
    title: signin ? t('err.signin.title', { engine: engineLabel(e?.id) }) : t('err.read.title'), onClose: close,
    body: signin ? [h('p', {}, t('err.signin')), command(signInCommand(err, e?.id))] : [h('p', {}, t('err.read')), (err.message || err.error) && h('p', { class: 'small' }, t('err.reason', { error: cut(err.message || err.error, 120) }))],
    actions: [button(t('err.again'), () => enter(), { kind: 'primary', 'data-main': true }), ...otherEngines(e?.id, () => enter()), button(t('err.anyway'), () => openTalk('marketer')), !S.sample && button(t('err.sample'), useSample)],
  }));
}
const isSignIn = (err) => /sign-?in|auth|login|logged/i.test(`${err.code || ''} ${err.reason || ''}`) || /not (signed|logged) in|log ?in|sign ?in|unauthori[sz]ed|\b401\b/i.test(err.message || err.error || '');
const signInCommand = (err, id) => err.run || err.command || { claude: 'claude', codex: 'codex login', gemini: 'agy' }[id] || 'claude';
const otherEngines = (not, then) => S.engines.filter((e) => e.installed && e.id !== not).slice(0, 2).map((e) =>
  button(t('err.switch', { engine: e.label }), async () => { S.engine = e.id; try { await api.setEngine(e.id); } catch { /* the next call will say */ } then(); }));

function serverGone(again, e) {
  open({ name: 'trouble' }, plain({ title: t('err.server.title'), body: [h('p', {}, e?.code === '403' ? e.message : t('err.server')), command(t('run.local'))], actions: button(t('err.again'), () => { close(); again(); }, { kind: 'primary', 'data-main': true }) }));
}

// ---------- the room ----------
async function comeOver(who, then, opts) {
  if (S.coming || S.view || S.carry) return;
  S.coming = who;
  refresh();
  await settle(world.approach(who, { ...opts, quick: S.met++ > 0 }));
  S.coming = null;
  if (!S.view && !S.walking && !S.carry) { S.arriving = true; then(); S.arriving = false; } // a player on their way to someone else is not stopped
  refresh();
}
let going = 0;
async function goTo(who, then) {
  const mineNow = ++going;
  S.touched = Date.now();
  S.walking = S.coming === who ? null : who; // never leave an earlier walk marked as still going
  await settle(world.movePlayerTo(who), 4000);
  if (mineNow !== going) return;
  S.walking = null;
  if (!S.view) then();
}

function visit(who) {
  if (!S.here.has(who)) return;
  if (S.carry) { const l = S.carry.list.filter((x) => x.who === who); if (l.length) return l.length === 1 ? give(l[0].format, who) : whichForm(l); }
  const w = waitingJob(who), j = (w && !w.later && w) || busyJob(who) || failedJob(who); // what they put off waits on the desk and in the list
  if (j) return openJob(j);
  const f = unheard(who);
  if (f && S.phase === 'room') return openFinding(f);
  openTalk(who);
}
function openJob(j) {
  if (j.state === 'ready') return j.seen ? openViewer(j) : handover(j);
  if (j.state === 'failed') return openFailed(j);
  openWorking(j);
}

// The one next thing. Always returns something.
function next() {
  const go = (who, then) => ({ who, go: () => goTo(who, then) });
  const name = (w) => person(w).name;
  const ready = waitingJob(), bad = failedJob(), f = unheard(), busy = jobs().filter(running);
  const cat = { pic: h('span', { class: 'next-icon cat' }, catFace()), text: t('next.cat'), go: () => goTo('cat', openCat) };
  if (S.coming) return { text: t('next.coming', { name: name(S.coming) }), ...go(S.coming, () => {}) };
  if (ready && !ready.later) return { text: t('next.ready', { name: name(ready.who) }), ...go(ready.who, () => handover(ready)) };
  if (bad) return { text: t('next.failed', { name: name(bad.who) }), ...go(bad.who, () => openFailed(bad)) };
  if (f && !busyJob(f.who)) return { text: t('next.finding', { name: name(f.who) }), ...go(f.who, () => openFinding(f)) };
  if (ready) return { text: t('next.ready', { name: name(ready.who) }), ...go(ready.who, () => handover(ready)) };
  const free = PEOPLE.filter((p) => !busyJob(p.id));
  const fresh = free.find((p) => !S.talks[p.id]?.length) || free[0];
  if (busy.length && S.lineAt < Math.min(3, S.lines.length)) return cat;
  if (busy.length && fresh) return { text: t('next.working', { name: name(busy[0].who), other: fresh.name }), ...go(fresh.id, () => visit(fresh.id)) };
  if (!fresh) return { text: t('next.watch', { name: name(busy[0].who) }), ...go(busy[0].who, () => openJob(busy[0])) }; // all six at work
  if (S.sample && kept().length && !S.ownDone) return { who: null, text: t('own.title'), go: openOwn };
  if (!S.sample && kept().length && !S.kitDone) return { who: null, text: t('next.kit'), go: openKit };
  const grow = kept().find((j) => (api.biggerFrom ? api.biggerFrom(j.id) : biggerThan(j.format)).some((f) => f !== 'labels') && !jobs().some((x) => x.from === j.id));
  if (grow) return { who: grow.who, text: t('next.kept', { title: `“${cut(grow.title, 22)}”` }), go: () => pickUp(grow) };
  return { text: t('next.ask', { name: fresh.name }), ...go(fresh.id, () => visit(fresh.id)) };
}

// Drawn again only when it would look different, so that nothing blinks or loses the keyboard.
function draw(box, nodes) {
  const next = h('div', {}, nodes), key = next.innerHTML.replace(/\d+:\d\d/g, '');
  if (box.drawn !== key) { box.drawn = key; box.replaceChildren(...next.childNodes); }
}
let queued = 0;
function refresh() {
  wake.splice(0).forEach((r) => r());
  if (queued) return;
  queued = requestAnimationFrame(() => {
    queued = 0;
    document.body.dataset.phase = S.phase;
    draw(el.corner, [
      h('button', { type: 'button', class: 'tag', onclick: openEngines }, t('hud.using', { engine: engineLabel(S.engine) })),
      S.sample ? h('button', { type: 'button', class: 'tag flat', onclick: openOwn }, t('hud.sample')) : '',
      kept().length && S.phase === 'room' ? h('button', { type: 'button', class: 'tag', onclick: openKit }, icon('door'), t('next.kit')) : '']);
    draw(el.ladder, [S.phase === 'room' ? hud.ladder(made(), openShelf) : '']);
    draw(el.tray, hud.tray(jobs().filter((j) => running(j) || j.state === 'failed' || (j.state === 'ready' && !j.seen)).slice(-4), (j) => S.jobs.has(j.id) && openJob(S.jobs.get(j.id))));
    const reading = S.phase === 'reading' && !S.scan.over;
    el.scan.hidden = !reading;
    draw(el.next, [S.phase !== 'room' || S.view || S.walking === 'all' ? '' : S.carry ? hud.carrying(S.carry.list, (f, who) => give(f, who), putDown) : hud.nextButton({ ...next(), go: () => next().go() })]);
    world.cat?.(S.phase === 'room' && S.lineAt < S.lines.length && !S.lineAt && jobs().some(running));
    tick();
  });
}
function tick() {
  if (!el.scan.hidden) el.scan.replaceChildren(...hud.scanNote(S.scan, engineLabel(S.engine)).filter(Boolean));
  for (const n of document.querySelectorAll('[data-job]')) {
    const j = S.jobs.get(n.dataset.job);
    if (j && !['ready', 'failed'].includes(j.state)) n.textContent = clock(hud.elapsed(j));
  }
  if (S.phase === 'room') world.setDaylight(Math.min(0.95, 0.55 + (Date.now() - S.scan.startedAt) / 3.6e6));
  if (S.phase !== 'room' || S.view || S.coming || S.walking || S.carry) return;
  // Left alone, the room comes to you: first finished work, then bad news, then what nobody has told you yet.
  const idle = Date.now() - S.touched;
  const ready = waitingJob(), bad = failedJob();
  const f = S.findings.find((x) => !S.heard.has(x.id) && !x.offered && !busyJob(x.who));
  if (!S.ended && !S.ending && idle > 2500 && (!ready || ready.later) && LADDER.every((x) => made().has(x))) ending();
  else if (ready && !ready.offered && idle > 1500) { ready.offered = true; comeOver(ready.who, () => ready.state === 'ready' && !ready.seen && handover(ready), { carry: pictureOf(ready) }); }
  else if (bad && !bad.offered && idle > 2500) { bad.offered = true; comeOver(bad.who, () => bad.state === 'failed' && openFailed(bad)); }
  else if (f && idle > 9000) { f.offered = true; comeOver(f.who, () => !S.heard.has(f.id) && openFinding(f)); }
  else if (!f && idle > 9000 && S.chatter.length) overhear();
}
async function overhear() {
  const c = S.chatter.shift();
  S.touched = Date.now();
  if (busyJob(c.a) || busyJob(c.b)) return;
  await settle(world.chat(c.a, c.b, c.lines.flatMap((l) => bubbles(l.text).map((text) => ({ who: l.who, text })))), 30000);
}

// ---------- 3. the finding ----------
// No folder switch for an AI that is not allowed into folders.
const reads = (o) => (api.recorded || S.engines.find((e) => e.id === S.engine)?.readsFolders === false ? { ...o, projectPath: null } : o);
function openFinding(f, again = false) {
  if (!S.heard.has(f.id)) { S.heard.add(f.id); api.heard?.(f.id).catch(() => {}); }
  if (!busyJob(f.who)) world.setMood(f.who, 'idle');
  const o = f.offer && reads({ ...f.offer, who: f.offer.who || f.who });
  const line = says(f.did);
  if (again) line.finish();
  open({ name: 'finding' }, speaker({ who: f.who, mood: 'alert', onClose: close, cls: 'claim',
    body: [h('h3', { class: 'told' }, f.title), line.el, receipt(f, { engineLabel })],
    actions: [o && h('p', { class: 'offer-title' }, o.title), o && makeButton(o, (_, readProject) => make({ who: o.who, findingId: f.id, offerId: o.id, readProject }, o)),
      button(t('find.more.why'), () => openWhy(f), { kind: 'small' }), button(t('find.wrong'), () => openWrong(f), { kind: 'small' })],
  }), { who: f.who });
}
function openWhy(f) {
  open({ name: 'finding' }, speaker({ who: f.who, onClose: close, body: why(f, engineLabel),
    actions: [button(t('back'), () => openFinding(f, true), { kind: 'primary', ic: 'back', 'data-main': true }), button(t('find.more'), () => openTalk(f.who, null, t('find.more.say')))] }), { who: f.who });
}
// What is true goes to the one who said it. They answer, and the claim comes back put right, or not at all.
function openWrong(f) {
  let text = '';
  const drop = async () => {
    S.findings = S.findings.filter((x) => x !== f);
    world.setMood(f.who, 'sorry');
    setTimeout(() => busyJob(f.who) || world.setMood(f.who, 'idle'), 4000);
    openTalk(f.who, voice(f.who, 'sorry'), null, 'sorry');
    try { await api.wrong(f.id); delete S.memory[f.who]; } catch (e) { toast(e.message); }
  };
  const send = () => (text.trim() && api.correct ? openTalk(f.who, null, text.trim(), null, f) : drop());
  open({ name: 'finding' }, speaker({ who: f.who, onClose: close, body: [says(t('find.wrong.ask')).el, textArea({ hint: t('find.wrong.hint'), onInput: (v) => (text = v) })],
    actions: [button(t('find.wrong.send'), send, { kind: 'primary' }), button(t('back'), () => openFinding(f, true), { ic: 'back' })] }), { who: f.who, focus: 'textarea' });
}

// ---------- the cat ----------
// It brings lines they typed in the month. Nobody has written anything about them: they are only theirs.
function catFace() { const src = world.catPicture(), c = h('canvas', { width: src.width, height: src.height, 'aria-hidden': 'true' }); c.getContext('2d').drawImage(src, 0, 0); return c; }
function openCat() {
  const l = S.lines[S.lineAt % (S.lines.length || 1)];
  if (!l) return;
  S.lineAt++;
  world.say('cat', '');
  open({ name: 'cat' }, plain({ title: t('cat.title'), onClose: close, cls: 'cat-panel', body: found(l, engineLabel), pic: catFace(),
    actions: [button(t('cat.ask', { name: person(l.who).name }), () => { close(); goTo(l.who, () => openTalk(l.who, null, `${t('cat.say')} “${l.quote}”`)); }, { kind: 'primary', 'data-main': true }),
      S.lines.length > 1 && button(t('cat.another'), openCat)] }), { who: 'cat' });
}

// ---------- 4. anyone, any time ----------
function openTalk(who, first, ask, mood, about_ = null) {
  const p = person(who);
  const log = (S.talks[who] ||= []);
  const about = () => S.findings.find((x) => x.who === who && !S.heard.has(x.id)) || S.findings.find((x) => x.who === who);
  const fact = S.facts.find((x) => x.who === who);
  if (first) log.push({ them: first });
  else if (!log.length && !ask) log.push({ them: S.phase === 'reading' ? [fact?.text, voice(who, 'waiting')].filter(Boolean).join(' ') : voice(who, 'hello') });

  const list = h('div', { class: 'log', role: 'log' });
  const under = h('div', { class: 'under' });
  let stop = null;
  const offer = (o) => offerBox(reads({ ...o, who: o.who || who }), (o2, readProject) => make({ who: o2.who, ...(o2.id ? { offerId: o2.id } : { title: o2.title, brief: o2.brief, format: o2.format }), readProject }, o2), who);
  const bottom = () => { list.parentElement && (list.parentElement.scrollTop = 1e6); };
  const draw = (typeLast) => {
    list.replaceChildren(...log.flatMap((e, i) => {
      const last = i === log.length - 1;
      return [e.me && mine(e.me), e.them && (last && typeLast ? says(e.them).el : h('p', { class: 'speech' }, e.them)), last && e.offers?.map(offer)];
    }).flat().filter(Boolean));
    asks();
    bottom();
  };
  const asks = () => {
    const last = log.at(-1), f = about();
    const used = new Set(log.map((e) => e.me));
    const ideas = (api.asks?.(who) || [1, 2, 3].map((n) => voice(who, 'ask' + n))).filter((x) => !used.has(x)).slice(0, last?.offers?.length ? 0 : 3);
    under.replaceChildren(...[
      !last?.offers?.length && rules(who, S.memory[who]),
      h('div', { class: 'asks' }, f && S.phase === 'room' && (!last?.offers?.length || last.put) && button(t(S.heard.has(f.id) ? 'talk.heard' : 'talk.unheard'), () => openFinding(f), { kind: 'small' }), ['signin', 'limit', 'missing'].includes(last?.error) && otherEngines(S.engine, () => say(last.me, last.claim)), ideas.map((x) => button(x, () => say(x), { kind: 'small' })))].filter(Boolean));
  };
  const say = (text, claim = null) => {
    stop?.();
    const entry = { me: text, them: '', offers: [], claim };
    log.push(entry);
    draw();
    under.replaceChildren();
    const dots = h('span', { class: 'thinking', 'aria-hidden': true }, h('i'), h('i'), h('i'));
    const line = says('');
    line.el.prepend(dots);
    list.append(line.el);
    bottom();
    world.setMood(who, 'thinking');
    let over = false;
    const finish = async (broken, code) => {
      if (over) return;
      over = true;
      stop = null;
      dots.remove();
      if (broken) { entry.error = code; if (entry.them) broken = ' ' + broken; entry.them += broken; line.append(broken); }
      line.end();
      if (!busyJob(who)) world.setMood(who, 'idle');
      await line.done;
      // "Make me a…" always ends in something you can press, even if they only talked about it.
      const own = !entry.offers.length && !broken && !api.recorded && ownIdea(text, who);
      if (own) entry.offers.push({ ...own, line: t('talk.own') });
      if (S.view?.list !== list) return;
      entry.offers.forEach((o) => list.append(offer(o)));
      asks();
      if (entry.offers.length) return bottom();
      const asked = [...list.querySelectorAll('.mine')].at(-1); // start of the answer stays in view
      if (asked) asked.parentElement.parentElement.scrollTop = asked.offsetTop - 12;
    };
    const call = claim ? (on) => api.correct(claim.id, text, on) : (on) => api.talk(who, text, on);
    stop = call((event, d) => {
      if (over) return;
      if (event === 'finding') { // the claim, as it stands after what they said
        S.findings = S.findings.flatMap((x) => (x.id !== claim.id ? [x] : d.finding ? [d.finding] : []));
        if (d.finding?.offer) { entry.offers.push(d.finding.offer); entry.put = true; }
        delete S.memory[who];
      } else if (event === 'rule') {
        (S.memory[who] ||= { rules: [] }).rules = [...(S.memory[who].rules || []), d];
        if (d.all) tellAll(who);
      }
      if (event === 'delta') { dots.remove(); entry.them += d.text; line.append(d.text); bottom(); }
      else if (event === 'offer') entry.offers.push(d.offer || d);
      else if (event === 'done') { if (!entry.them && d.text) { entry.them = d.text; line.append(d.text); } finish(entry.them ? null : t('talk.lost')); }
      else if (event === 'error' || event === 'broken') finish(isSignIn(d) ? `${t('err.signin.title', { engine: engineLabel(d.engine || S.engine) })}. ${t('err.signin')} ${signInCommand(d, d.engine || S.engine)}` : ['limit', 'missing', 'server'].includes(d.code) ? d.message || d.error   : t('talk.lost'), isSignIn(d) ? 'signin' : d.code || 'lost');
    });
  };
  const bar = sayBox({ name: p.name, draft: S.drafts[who], onDraft: (v) => (S.drafts[who] = v), onSay: say });
  const touch = matchMedia('(pointer: coarse)').matches; // no keyboard jumping up uninvited
  open({ name: 'talk', list, update: () => { if (!stop) asks(); }, onClose: () => {
    stop?.();
    const last = log.at(-1);
    if (last.me && !last.them) { log.pop(); S.drafts[who] = last.me; } // left before they answered: the question is still in the box
    if (!busyJob(who)) world.setMood(who, 'idle');
  } },
    speaker({ who, mood, onClose: close, cls: 'conversation', body: [list, under], actions: bar }), { who, focus: touch ? null : '.say input' });
  draw(true);
  if (ask) say(ask, about_);
  if (!S.memory[who]) api.memory(who).then((m) => { S.memory[who] = m; if (S.view?.list === list && !stop) { asks(); bottom(); } }, () => {});
}

// What holds for everybody goes round: the next one to write to Margo knows it too.
function tellAll(who) { for (const p of PEOPLE) if (p.id !== who) delete S.memory[p.id]; aloud(who, t('rule.everyone')); }

// ---------- 5. making things ----------
// `call` starts the job on the server and is kept, so a failed job can be tried again exactly as asked.
async function start({ who, format, title, from = null, prev = null, call, line, carried = null }) {
  close();
  const job = { id: 'new-' + Math.random().toString(36).slice(2), who, format, title, from, prev, state: 'queued', files: [], startedAt: Date.now() };
  job.again = () => { S.jobs.delete(job.id); if (prev) S.jobs.set(prev.id, prev); return start({ who, format, title, from, prev, call, line }); };
  if (prev) S.jobs.delete(prev.id);
  S.jobs.set(job.id, job);
  if (line) aloud(who, line);
  // Handed on by someone else: they sit down to it once it is in their hands.
  job.atDesk = settle(carried, 12000).then(() => { job.atDesk = null; if (S.jobs.get(job.id) === job && busyJob(job.who) === job) world.setMood(job.who, 'working'); });
  refresh();
  try {
    const r = await call();
    if (job.stopped) { if (r?.id || prev) api.stop(r?.id || prev.id).catch(() => {}); return job; } // stopped before the program had answered
    S.jobs.delete(job.id);
    if (!r?.id && !prev) throw new Error('No job came back.');
    job.id = r.id || prev.id;
    if (r.who && r.who !== job.who) { world.setMood(job.who, 'idle'); job.who = r.who; world.setMood(r.who, 'working'); }
    S.jobs.set(job.id, job);
    follow(job);
  } catch (e) {
    S.jobs.set(job.id, job);
    fail(job, e);
  }
  refresh();
  return job;
}
const make = (body, o) => {
  const who = o.who || body.who;
  return start({ who, format: o.format, title: o.title, line: voice(who, 'onit'), call: () => api.make(body) });
};

function follow(job) {
  let shown = 0, later;
  job.stopFollowing = api.events(job.id, (event, d) => {
    if (S.jobs.get(job.id) !== job) return;
    if (event === 'status') {
      if (d.state === 'failed') { clearTimeout(later); world.say(job.who, ''); return fail(job, d); }
      if (d.state === 'ready') return;
      if (d.state === 'working' && job.state === 'queued' && !job.back) job.startedAt = Date.now();
      job.state = d.state;
      job.error = null;
      if (!job.atDesk && busyJob(job.who) === job) world.setMood(job.who, 'working');
    } else if (event === 'say') {
      job.line = d.text;
      job.said = [...(job.said || []), d.text].slice(-5);
      // After a reload the whole story replays at once; only the newest line is worth saying.
      clearTimeout(later);
      later = setTimeout(() => { shown = Date.now(); if (S.jobs.get(job.id) === job && job.state !== 'ready' && !S.view?.full) world.say(job.who, cut(d.text, 60), { ms: 4500 }); }, Math.max(150, 1500 - (Date.now() - shown)));
    } else if (event === 'think') {
      job.line = voice(job.who, `think${((d.n - 1) % 5) + 1}`);
      if (Date.now() - shown > 4000 && !S.view?.full) { shown = Date.now(); world.say(job.who, cut(job.line, 60), { ms: 4500 }); }
    } else if (event === 'file') {
      job.files = [...job.files.filter((x) => x.name !== d.name), d];
    } else if (event === 'ready') {
      const work = d.work || d;
      if (job.prev && work.version <= (job.prev.work?.version || 0)) return; // the replay of the last version
      clearTimeout(later);
      finished(job, work);
    }
    if (S.view?.job === job) { if (S.view.update) S.view.update(); }
    refresh();
  }, job.prev?.work?.version || 0);
}
function finished(job, work) {
  Object.assign(job, { work, state: 'ready', format: work.format || job.format, title: work.title || job.title, who: work.who || job.who, seen: false, offered: false, prev: null });
  if (S.jobs.get(work.id) !== job && work.id) { S.jobs.delete(job.id); job.id = work.id; S.jobs.set(job.id, job); }
  world.setMood(job.who, 'done');
  hang();
  if (work.shared && !job.back) tellAll(job.who);
  if (S.view?.job === job) handover(job);
}
function fail(job, e) {
  Object.assign(job, { state: 'failed', error: e.error || e.message || '', errorInfo: e, offered: false });
  world.setMood(job.who, 'sorry');
  if (S.view?.job === job) openFailed(job);
  refresh();
  // A redo that failed after the page was opened again: the version they had is still there.
  if (!job.prev && !api.recorded) api.work().then((l) => { const w = (l || []).find((x) => x.id === job.id); if (w?.state === 'ready') job.prev = { ...job, work: w, state: 'ready', seen: true, error: null, prev: null }; }, () => {});
}
async function stopJob(job) {
  job.stopFollowing?.();
  job.stopped = true;
  S.jobs.delete(job.id);
  if (job.prev) S.jobs.set(job.prev.id, job.prev);
  if (!busyJob(job.who)) world.setMood(job.who, 'idle');
  close();
  toast(t('work.stopped', { name: person(job.who).name }));
  if (!job.id.startsWith('new-')) try { await api.stop(job.id); } catch (e) { if (e.code === 'server') toast(e.message); }
}
function hang() {
  world.setWork(jobs().filter((j) => j.work).map((j) => ({ id: j.id, who: j.who, format: j.format, thumb: pictureOf(j), kept: !!j.work.kept })));
  world.setDoorSign?.(kept().length > 0);
}
const pictureOf = (job) => job.work?.thumb || (job.drawn ||= thumb(job)); // a real picture of it when the program took one

function openWorking(job) {
  const p = person(job.who);
  const line = h('p', { class: 'speech' }), before = h('ol', { class: 'said' }); // what they are really doing, as they say it
  const files = h('ul', { class: 'files' });
  const update = () => {
    line.textContent = job.state === 'working' && !job.line ? voice(job.who, 'onit') : hud.jobLine(job);
    before.replaceChildren(...(job.said || []).filter((x) => x !== job.line).slice(-3).map((x) => h('li', {}, x)));
    files.replaceChildren(...job.files.slice(-3).map((f) => h('li', {}, t('work.file', { file: f.name }), f.bytes ? h('span', { class: 'tnum' }, ` ${Math.max(1, Math.round(f.bytes / 1024))} KB`) : '')));
  };
  update();
  const real = api.realSeconds?.(job.id);
  open({ name: 'working', job, update }, speaker({ who: job.who, onClose: close,
    body: [before, line, h('div', { class: 'desk' }, h('p', { class: 'desk-title' }, h('span', { class: 'chip' }, t('format.' + job.format)), job.title, h('span', { class: 'job-time', 'data-job': job.id }, clock(hud.elapsed(job)))), files, real && h('p', { class: 'small' }, t('rec.speed', { time: clock(real) })))],
    actions: [button(t('work.leave'), close, { kind: 'primary', 'data-main': true }), button(t('work.stop'), () => stopJob(job))],
  }), { who: p.id });
}
function openFailed(job) {
  const err = job.errorInfo || {};
  const signin = isSignIn({ ...err, message: job.error });
  const id = err.engine || S.engine;
  job.offered = true;
  const drop = () => { S.jobs.delete(job.id); if (job.prev) S.jobs.set(job.prev.id, job.prev); world.setMood(job.who, 'idle'); close(); };
  // The program still has the brief and the note, also when this page does not.
  const again = job.again || (() => { S.jobs.delete(job.id); return start({ who: job.who, format: job.format, title: job.title, from: job.from, prev: job.prev || null, line: voice(job.who, 'onit'), call: () => api.back(job.id, '') }); });
  const recorded = err.code === 'recorded';
  open({ name: 'failed', job }, speaker({ who: job.who, mood: 'sorry', onClose: close,
    body: [says(recorded ? job.error : voice(job.who, 'failed')).el, signin ? [h('p', {}, t('err.signin.title', { engine: engineLabel(id) }) + '. ' + t('err.signin')), command(signInCommand(err, id))] : !recorded && job.error && h('p', { class: 'small reason' }, t('err.reason', { error: cut(job.error, 130) }))],
    actions: recorded ? button(t('err.drop'), drop, { kind: 'primary', 'data-main': true }) : [button(t('err.again'), again, { kind: 'primary', 'data-main': true }), ...otherEngines(id, again), button(t('err.drop'), drop)],
  }), { who: job.who });
}

// ---------- 6. the handover ----------
function handover(job) {
  world.setMood(job.who, 'proud');
  job.offered = true;
  open({ name: 'handover', job, onClose: () => { job.later = true; } }, speaker({ who: job.who, mood: 'proud', onClose: close,
    body: [says(job.work.summary || voice(job.who, 'ready')).el, h('button', { type: 'button', class: 'parcel', onclick: () => openViewer(job) }, picture(job), h('span', {}, h('span', { class: 'chip' }, t('format.' + job.format)), h('b', {}, job.title)))],
    actions: [button(t('hand.show'), () => openViewer(job), { kind: 'primary', 'data-main': true }), button(t('hand.later'), () => { if (!busyJob(job.who)) world.setMood(job.who, 'idle'); close(); })],
  }), { who: job.who });
}
function picture(job) {
  const src = job.work?.thumb;
  return src ? h('img', { class: 'shot', src, alt: '', onerror: (e) => e.target.replaceWith(thumb(job)) }) : thumb(job);
}
function seen(job) {
  job.seen = true;
  S.seen.add(`${job.id}@${job.work.version || 1}`);
  remember('seen', S.seen);
  if (!busyJob(job.who)) world.setMood(job.who, 'idle');
}

function openViewer(job) {
  const w = job.work, p = person(job.who);
  if (!w) return openJob(job);
  seen(job);
  const stage = h('div', { class: 'stage' }, renderWork({ ...w, makerName: p.name }));
  const foot = h('footer', { class: 'view-foot' });
  const main = () => {
    const bigger = biggerThan(job.format).some((f) => f !== 'labels');
    foot.replaceChildren(
      h('div', { class: 'view-says', onclick: (e) => e.currentTarget.classList.toggle('all') }, portrait(job.who), h('div', {},
        h('p', {}, w.summary || voice(job.who, 'ready')),
        w.rulesUsed?.length ? h('p', { class: 'remembered' }, t('view.remembered', { rule: w.rulesUsed.map((r) => r.text || r).join(' ') })) : null)),
      h('div', { class: 'view-actions' },
        bigger && button(t('view.bigger'), () => pickUp(job) || sheetOf(t('rec.make')), { kind: 'primary', ic: 'up' }),
        button(t(w.kept ? 'view.kept' : 'view.keep'), () => keep(job), { ic: 'keep', kind: bigger ? '' : 'primary', disabled: !!w.kept }),
        button(t('view.back'), back, { ic: 'redo' })));
  };
  const sheetOf = (title, ...body) => {
    foot.replaceChildren(h('div', { class: 'view-sheet' }, h('div', { class: 'sheet-head' }, h('h3', {}, title), h('button', { type: 'button', class: 'x', 'aria-label': t('back'), onclick: () => { main(); $('.btn', foot)?.focus(); } }, icon('close'))), ...body));
    ($('textarea', foot) || $('.btn,.taker', foot))?.focus();
  };
  const back = () => {
    if (api.recorded && !api.canRedo?.(job.id)) return sheetOf(t('view.back'), h('p', {}, t('rec.back', { name: p.name })));
    const note = api.redoText?.(job.id);
    const box = textArea({ hint: t('back.hint'), value: note || S.drafts['work' + job.id], fixed: note, onInput: (v) => (S.drafts['work' + job.id] = v) });
    sheetOf(t('back.ask'), box, h('div', { class: 'back-row' }, h('p', { class: 'small' }, note ? t('rec.note') : t('back.remember', { name: p.name })),
      button(t('back.send'), () => { const text = box.value.trim(); if (!text) return box.focus(); delete S.drafts['work' + job.id]; sendBack(job, text); }, { kind: 'primary', ic: 'redo' })));
  };
  const facts = [w.version > 1 && t('view.version', { n: w.version }), w.seconds && t('view.made', { time: clock(w.seconds), engine: engineLabel(w.engine) })].filter(Boolean).join('. ');
  main();
  open({ name: 'viewer', job, full: true }, h('section', { class: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': job.title },
    h('header', { class: 'view-head' },
      h('div', {}, h('h2', {}, job.title), facts && h('p', { class: 'small tnum' }, facts)),
      job.format === 'words' && w.text && button(t('copy'), (e) => copyWords(e.currentTarget, w.text), { kind: 'small' }),
      job.format !== 'words' && api.copyUrl && h('a', { class: 'btn small save', href: api.copyUrl(job.id), download: '', 'aria-label': t('view.save'), onclick: (e) => flash(e.currentTarget, t('view.saved')) }, icon('save'), h('span', {}, t('view.save'))),
      button(t('view.close'), close, { kind: 'small', ic: 'close' })),
    stage, foot), { full: true, who: job.who, focus: job.format === 'words' || job.format === 'labels' ? '.stage > *' : null });
}
async function copyWords(btn, text) { await copyText(text, $('.sheet'), $('.sheet')?.innerHTML); flash(btn, t('view.copied')); }
async function keep(job) {
  job.work.kept = true;
  close();
  hang();
  world.setMood(job.who, 'proud');
  aloud(job.who, voice(job.who, 'kept'));
  setTimeout(() => busyJob(job.who) || world.setMood(job.who, 'idle'), 4500);
  refresh();
  try { await api.keep(job.id); } catch (e) { job.work.kept = false; hang(); refresh(); toast(e.message); }
}
function sendBack(job, text) {
  let told = false; // trying again after a failure must not teach them the same rule twice
  const mem = (S.memory[job.who] ||= { rules: [] });
  (mem.rules ||= []).push({ text, at: new Date().toISOString() }); // shown at once; the server's own wording replaces it on the next visit
  start({ who: job.who, format: job.format, title: job.title, from: job.from, prev: job, line: voice(job.who, 'sentback'), call: async () => { const r = await api.back(job.id, told ? '' : text); told = true; return r; } }).then(() => { delete S.memory[job.who]; });
}
// Going bigger is done by hand: you pick the piece up and take it to somebody.
function pickUp(job) {
  const can = api.biggerFrom?.(job.id);
  const list = biggerThan(job.format).filter((f) => f !== 'labels' && (!can || can.includes(f))).map((format) => ({ format, who: api.takerOf?.(job.id, format) || TAKES[format] }));
  if (!list.length) return false;
  S.carry = { job, list };
  close();
  world.hold?.('player', pictureOf(job));
  for (const who of new Set(list.map((x) => x.who))) if (!busyJob(who)) world.say(who, list.filter((x) => x.who === who).map((x) => t('format.' + x.format)).join(' / '), { ms: 36e5 });
  refresh();
  return true;
}
function letGo() { for (const { who } of S.carry?.list || []) if (!busyJob(who)) world.say(who, ''); S.carry = null; }
function putDown() { letGo(); world.hold?.('player', null); S.touched = Date.now(); refresh(); }
function give(format, who) { const { job } = S.carry; letGo(); goBigger(job, format, who); }
const whichForm = (l) => open({ name: 'which' }, speaker({ who: l[0].who, onClose: close, body: h('div', { class: 'takers' }, l.map((x) => h('button', { type: 'button', class: 'taker', onclick: () => { close(); give(x.format, x.who); } }, portrait(x.who), h('span', {}, h('b', {}, t('format.' + x.format)), h('span', {}, person(x.who).name))))) }), { who: l[0].who });
function goBigger(job, format, who) {
  const was = job.work.kept; // if the program does not take it, it was not kept either
  job.work.kept = true; // good enough to take further is good enough to hang up (the server does the same)
  hang();
  close();
  const carried = world.handOff('player', who, pictureOf(job));
  settle(carried, 12000).then(() => busyJob(who) && aloud(who, voice(who, 'takeover')));
  start({ who, format, title: job.title, from: job.id, call: () => api.bigger(job.id, format).catch((e) => { job.work.kept = was; hang(); throw e; }), carried });
}

// ---------- everything made, and the end ----------
function openShelf() {
  const rows = [...LADDER].reverse().map((f) => {
    const l = jobs().filter((j) => j.work && (j.format === f || (f === 'words' && j.format === 'labels'))), who = TAKES[f];
    return h('li', { class: l.length ? 'lit' : '' }, h('h3', {}, t('format.' + f)),
      l.length ? h('div', { class: 'pieces' }, l.map((j) => h('button', { type: 'button', class: 'piece', onclick: () => openJob(j) }, picture(j), h('span', {}, j.title))))
        : button(t('shelf.ask', { name: person(who).name }), () => { close(); goTo(who, () => visit(who)); }, { kind: 'small' }));
  });
  open({ name: 'shelf' }, plain({ title: t('shelf.title'), onClose: close, cls: 'shelf', body: h('ol', { class: 'forms' }, rows) }), { focus: null });
}
// Every form has been made. They come together and say one last thing each, and you get a picture of the room.
async function ending() {
  if (S.ending) return;
  S.ending = true; S.coming = 'all'; S.walking = 'all';
  refresh();
  let end = { title: '', lines: [] };
  const words = api.ending().then((e) => { end = e || end; }, () => {});
  settle(world.movePlayerTo('whiteboard'), 5000);
  await Promise.all([settle(world.gather(), 9000), settle(words, 40000)]);
  S.coming = S.walking = null;
  const quiet = () => { S.ending = false; world.disperse(); }; // something else was opened: it comes again later
  for (const l of end.lines) { if (S.view) return quiet(); await tell(l); }
  if (S.view) return quiet();
  const title = end.title || t('shelf.title'), pic = roomPicture(title);
  world.disperse(); S.ended = true; remember('ended', ['yes']);
  open({ name: 'end' }, plain({ title, onClose: close, cls: 'end', body: h('div', { class: 'keepsake' }, pic),
    actions: [h('a', { class: 'btn', href: pic.toDataURL('image/png'), download: 'the-room.png', onclick: (e) => flash(e.currentTarget, t('view.saved')) }, icon('save'), h('span', {}, t('end.save'))),
      S.sample ? button(t('own.title'), openOwn, { kind: 'primary', 'data-main': true }) : button(t('next.kit'), openKit, { kind: 'primary', 'data-main': true })] }));
}
function roomPicture(title) {
  const c = world.still(1200, 720), out = h('canvas', { width: 1200, height: 840, role: 'img', 'aria-label': title }), g = out.getContext('2d');
  g.fillStyle = '#2b2135'; g.fillRect(0, 0, 1200, 840); g.drawImage(c, 0, 0);
  g.fillStyle = '#ffd275'; g.font = '800 46px Figtree, system-ui, sans-serif'; g.fillText(title, 44, 790, 800);
  g.fillStyle = '#f6e7c8'; g.font = '650 24px Figtree, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText(t('title'), 1156, 788);
  return out;
}

// ---------- which AI, and taking them home ----------
function openEngines() {
  const draw = () => open({ name: 'engines' }, plain({ title: t('engine.title'), onClose: close,
    body: [h('p', {}, t('engine.line')), engineChoice({ engines: S.engines, chosen: S.engine,
      onPick: async (id) => { S.engine = id; draw(); $(`[role=radio][data-id=${id}]`)?.focus(); try { await api.setEngine(id); } catch (e) { toast(e.message); } },
      onRead: !S.sample && (async (id, on) => { try { S.engines = (await api.reads(id, on)).engines; } catch (e) { toast(e.message); } draw(); $(`[role=checkbox][data-id=${id}]`)?.focus(); }) })],
    actions: [button(t('back'), close, { kind: 'primary', ic: 'back', 'data-main': true }), !api.recorded && S.phase === 'room' && button(t('engine.again'), () => enter(true)), !S.sample && button(t('open.sample'), useSample)] }));
  draw();
}
async function openKit() {
  const title = t('kit.sign');
  const faces = (of = () => null) => h('ul', { class: 'six' }, PEOPLE.map((p) => h('li', {}, portrait(p.id), h('div', {}, h('b', {}, p.name), h('p', {}, voice(p.id, 'askme')), of(p.id)))));
  if (api.recorded) return open({ name: 'kit' }, plain({ title, onClose: () => { S.kitDone = true; close(); }, body: [h('p', {}, t('own.recorded')), command(t('own.prompt')), faces()], actions: button(t('back'), () => { S.kitDone = true; close(); }, { ic: 'back', 'data-main': true }) }));
  let files;
  try { const k = await api.kit(); files = Array.isArray(k) ? k : k.files || []; } catch (e) { return e.code === 'server' ? serverGone(openKit) : toast(e.message); }
  const pathOf = (f) => (typeof f === 'string' ? f : f.path).replace(/^(\/Users|\/home)\/[^/]+\//, '~/');
  const ours = files.filter((f) => f.state !== 'foreign');
  const body = (f) => f.text || f.content;
  const engine = engineLabel(S.engine);
  const write = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const r = await api.writeKit(S.engine);
      S.kitDone = true;
      remember('kit', ['done']);
      const paths = r.paths || r.files || files;
      open({ name: 'kit' }, plain({ title: t('kit.done'), onClose: close, body: [h('p', {}, t('kit.call', { engine })), command(t(S.engine === 'codex' ? 'kit.example.codex' : 'kit.example')), h('ul', { class: 'paths' }, paths.map((x) => h('li', {}, pathOf(x))))], actions: button(t('view.close'), close, { kind: 'primary', 'data-main': true }) }));
    } catch (err) { b.disabled = false; toast(err.message); }
  };
  open({ name: 'kit' }, plain({ title, onClose: () => { S.kitDone = true; close(); },
    body: [h('p', {}, t('kit.line', { engine })), S.sample && h('p', { class: 'small' }, t('kit.sample')),
      faces((id) => { const r = files.find((f) => f.who === id)?.rules; return r?.length ? h('p', { class: 'learned' }, r.at(-1)) : null; }),
      h('details', { class: 'where' }, h('summary', {}, t('kit.where')), h('ul', { class: 'paths' }, ours.map((f) => h('li', {}, body(f) ? h('details', {}, h('summary', {}, pathOf(f)), h('pre', {}, body(f))) : pathOf(f))))), ours.length < files.length && h('p', { class: 'small' }, t('kit.skipped', { n: files.length - ours.length }))],
    actions: button(t('kit.button', { n: num(ours.length) }), write, { kind: 'primary', 'data-main': true }) }));
}

// ---------- start ----------
function listen() {
  world.on('tap', ({ kind, id }) => {
    S.touched = Date.now();
    if (S.view?.name === 'opening' || S.view?.full) return;
    if (kind === 'person') { if (S.view?.who !== id) { close(); goTo(id, () => visit(id)); } }
    else if (kind === 'work') { const j = S.jobs.get(id); if (j) openJob(j); }
    else if (kind === 'spot' && id === 'door' && S.phase === 'room' && kept().length) openKit();
    else if (kind === 'spot' && id === 'cat' && S.phase === 'room' && S.lines.length && !S.carry) setTimeout(() => { if (!S.view) openCat(); }, 650);
    else if (kind === 'spot' && ['whiteboard', 'wall', 'screens', 'shelf', 'film', 'arcade'].includes(id) && S.phase === 'room' && jobs().some((j) => j.work)) openShelf();
    else if (kind === 'floor') { going++; S.walking = null; if (S.view && S.view.name !== 'trouble') close(); }
  });
  // Typing belongs to the text box, and Enter on a button belongs to the button, not the room.
  $('#ui').addEventListener('keydown', (e) => {
    const typing = e.target.matches('input[type=text],textarea');
    if (e.key === 'Enter' && speaking?.typing && e.target.matches('.panel .btn') && !e.target.closest('.say')) { speaking.finish(); e.preventDefault(); }
    const walk = /^(Arrow|[wasdWASD]$)/.test(e.key);
    if (walk && !typing && S.view && !S.view.full && !['opening', 'trouble'].includes(S.view.name) && !e.target.matches('[role=radio]')) return close();
    if (typing || !walk) if (e.key !== 'Escape') e.stopPropagation();
  });
  addEventListener('keydown', (e) => {
    S.touched = Date.now();
    if (e.key === 'Escape' && S.carry && !S.view) return putDown();
    if (e.key !== 'Escape' || !S.view || S.view.name === 'opening') return;
    const sheet = S.view.full && $('.view-sheet .x');
    sheet ? sheet.click() : close();
  });
  addEventListener('keydown', () => (document.body.dataset.keys = ''), true); // focus rings are for people using keys
  addEventListener('pointerdown', () => { S.touched = Date.now(); delete document.body.dataset.keys; }, true);
  setInterval(tick, 1000);
  // iPhones lay the keyboard over the page: lift whatever is being typed into.
  const vv = window.visualViewport;
  vv?.addEventListener('resize', () => $('#ui').style.setProperty('--keys', `${Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop))}px`));
}

// Things made before this page was opened: hang them up, and pick up jobs still running.
async function restore() {
  let list = [];
  try { list = (await api.work()) || []; } catch { return; }
  for (const w of Array.isArray(list) ? list : list.work || []) {
    const job = { id: w.id, who: w.who, format: w.format, title: w.title, from: w.from, state: w.state, files: [], startedAt: +new Date(w.startedAt || w.madeAt) || Date.now(), back: w.state !== 'ready' };
    if (w.state === 'ready') Object.assign(job, { work: w, seen: w.kept || S.seen.has(`${w.id}@${w.version || 1}`) });
    else if (w.state === 'failed') continue;
    S.jobs.set(job.id, job);
    if (w.state !== 'ready') follow(job);
  }
  jobs().filter((j) => j.state === 'ready' && !j.seen).slice(0, -1).forEach((j) => (j.offered = true)); // one person walks over, the rest wait at their desks
  hang();
  refresh();
}

async function boot() {
  await loadCopy();
  document.title = t('title');
  world = createWorld(el.room, { people: PEOPLE.map(({ id, name, role }) => ({ id, name, role })), reducedMotion: reduced.matches });
  api = live ? createLiveApi(token) : await createRecordedApi('./recorded/');
  listen();
  if (params.has('probe')) window.__team = { S, world, api, next };
  await opening();
  restore();
}
boot();

// Faces move while they talk.
setInterval(() => {
  const face = $('.face .portrait') || $('.caption-card .portrait');
  if (!face) return;
  const talking = speaking?.typing && speaking.el.isConnected;
  faceBeat = (faceBeat + 1) % 30;
  paint(face, talking && !reduced.matches && faceBeat % 2 ? 1 : 0, !talking && faceBeat === 29);
}, 130);
