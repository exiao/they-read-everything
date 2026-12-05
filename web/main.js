// The game: ties the room, the conversations, the jobs and the things people bring you.
// One thing is open at a time. When nothing is, next() always names one thing to do.
import { createWorld } from './world/world.js';
import { createLiveApi } from './ui/api-live.js';
import { createRecordedApi } from './ui/api-recorded.js';
import { loadCopy, t } from './ui/copy.js';
import { h, $, wait, reduced, speech, cut, clock, num, icon } from './ui/dom.js';
import { PEOPLE, person, TAKES, biggerThan, ownIdea } from './ui/people.js';
import { button, speaker, plain, receipt, receiptsList, offerBox, makeButton, rules, mine, sayBox, textArea, command, engineChoice } from './ui/panels.js';
import * as hud from './ui/hud.js';
import { portrait, paint, logo } from './ui/portraits.js';
import { renderWork } from './ui/viewer.js';
import { thumb } from './ui/thumb.js';

const params = new URLSearchParams(location.search);
const token = params.get('k');
const live = !!token && !params.has('sample');

const S = {
  phase: 'open', // open → reading → room
  engines: [], engine: null, sample: !live,
  scan: {}, facts: [], chatter: [], findings: [], read: null,
  here: new Set(), // who has come in
  heard: new Set(), seen: new Set(recall('seen')),
  jobs: new Map(), talks: {}, drafts: {}, memory: {},
  view: null, coming: null, kitDone: recall('kit').length > 0, touched: Date.now(),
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
const waitingJob = (who) => jobs().find((j) => (!who || j.who === who) && j.state === 'ready' && !j.seen);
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
  if (S.phase === 'room' && !S.hinted) { S.hinted = true; toast(t(matchMedia('(pointer: coarse)').matches ? 'room.hint' : 'room.hint.keys'), 6500); }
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
    $('.engine[aria-checked=true]')?.focus();
    try { await api.setEngine(id); } catch (e) { toast(e.message); }
  };
  const draw = () => {
    const line = S.hasRead ? 'open.line.back' : S.sample ? 'open.line.sample' : 'open.line';
    const card = h('section', { class: 'panel opening', 'aria-label': t('title') },
      h('h1', { class: 'logo' }, h('span', { class: 'sr-only' }, t('title')), logo(t('title'))),
      h('p', { class: 'lead' }, t(any ? line : 'err.noengine.title')),
      !any && h('p', {}, t('err.noengine')),
      !S.sample || any ? engineChoice({ engines: S.engines, chosen: S.engine, onPick: pick }) : null,
      any ? button(t(S.hasRead ? 'open.start.back' : 'open.start'), () => enter(), { kind: 'primary wide', 'data-main': true })
        : button(t('err.again'), opening, { kind: 'primary wide', 'data-main': true }),
      any && h('p', { class: 'small' }, t(api.recorded ? 'open.private.recorded' : S.sample ? 'open.private.sample' : 'open.private')),
      !S.sample && button(t('open.sample'), useSample, { kind: 'small wide' }));
    open({ name: 'opening' }, card);
  };
  draw();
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
const bubbles = (text, max = 58) => {
  const out = [''];
  for (const w of text.split(/\s+/)) (out.at(-1) + ' ' + w).trim().length > max ? out.push(w) : (out[out.length - 1] = (out.at(-1) + ' ' + w).trim());
  return out.slice(0, 3);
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
  if (S.coming || S.view) return;
  S.coming = who;
  refresh();
  await settle(world.approach(who, opts));
  S.coming = null;
  if (!S.view && !S.walking) then(); // a player on their way to someone else is not stopped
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
  const j = waitingJob(who) || busyJob(who) || failedJob(who);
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
  if (S.coming) return { text: t('next.coming', { name: name(S.coming) }), ...go(S.coming, () => {}) };
  if (ready) return { text: t('next.ready', { name: name(ready.who) }), ...go(ready.who, () => handover(ready)) };
  if (bad) return { text: t('next.failed', { name: name(bad.who) }), ...go(bad.who, () => openFailed(bad)) };
  if (f && !busyJob(f.who)) return { text: t('next.finding', { name: name(f.who) }), ...go(f.who, () => openFinding(f)) };
  const free = PEOPLE.filter((p) => !busyJob(p.id));
  const fresh = free.find((p) => !S.talks[p.id]?.length) || free[0];
  if (busy.length && fresh) return { text: t('next.working', { name: name(busy[0].who), other: fresh.name }), ...go(fresh.id, () => visit(fresh.id)) };
  if (!fresh) return { text: t('next.watch', { name: name(busy[0].who) }), ...go(busy[0].who, () => openJob(busy[0])) }; // all six at work
  if (kept().length && !S.kitDone) return { who: null, text: t('next.kit'), go: openKit };
  const grow = kept().find((j) => (api.biggerFrom ? api.biggerFrom(j.id) : biggerThan(j.format)).length && !jobs().some((x) => x.from === j.id));
  if (grow) return { who: grow.who, text: t('next.kept', { title: `“${cut(grow.title, 22)}”` }), go: () => openViewer(grow, 'bigger') };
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
      S.sample ? h('span', { class: 'tag flat' }, t('hud.sample')) : '',
      kept().length && S.phase === 'room' ? h('button', { type: 'button', class: 'tag', onclick: openKit }, icon('door'), t('next.kit')) : '']);
    draw(el.ladder, [S.phase === 'room' ? hud.ladder(made()) : '']);
    draw(el.tray, hud.tray(jobs().filter((j) => running(j) || j.state === 'failed' || (j.state === 'ready' && !j.seen)).slice(-4), (j) => S.jobs.has(j.id) && openJob(S.jobs.get(j.id))));
    const reading = S.phase === 'reading' && !S.scan.over;
    el.scan.hidden = !reading;
    draw(el.next, [S.phase === 'room' && !S.view ? hud.nextButton({ ...next(), go: () => next().go() }) : '']);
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
  if (S.phase !== 'room' || S.view || S.coming || S.walking) return;
  // Left alone, the room comes to you: first finished work, then bad news, then what nobody has told you yet.
  const idle = Date.now() - S.touched;
  const ready = waitingJob(), bad = failedJob();
  const f = S.findings.find((x) => !S.heard.has(x.id) && !x.offered && !busyJob(x.who));
  if (ready && !ready.offered && idle > 1500) { ready.offered = true; comeOver(ready.who, () => ready.state === 'ready' && !ready.seen && handover(ready), { carry: pictureOf(ready) }); }
  else if (bad && !bad.offered && idle > 2500) { bad.offered = true; comeOver(bad.who, () => bad.state === 'failed' && openFailed(bad)); }
  else if (f && idle > 9000) { f.offered = true; comeOver(f.who, () => !S.heard.has(f.id) && openFinding(f)); }
  else if (!f && idle > 14000 && S.chatter.length) overhear();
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
function openFinding(f, step = 'told') {
  const done = step === 'why';
  if (!S.heard.has(f.id)) { S.heard.add(f.id); api.heard?.(f.id).catch(() => {}); }
  if (!busyJob(f.who)) world.setMood(f.who, 'idle');
  const wrong = button(t('find.wrong'), () => openWrong(f));
  const receipts = f.evidence?.length > 1 && button(t('find.receipts'), () => openReceipts(f, step));
  const o = f.offer && reads({ ...f.offer, who: f.offer.who || f.who });
  const more = button(t('find.more'), () => openTalk(f.who, null, t('find.more.say')), o ? {} : { kind: 'primary', 'data-main': true });
  const line = says(done ? o?.line || '' : f.did);
  open({ name: 'finding' }, speaker({ who: f.who, mood: done ? '' : 'alert', onClose: close,
    body: done ? receipt(f, { full: true, engineLabel }) : [h('h3', { class: 'told' }, f.title), line.el, receipt(f, { engineLabel })],
    actions: done ? [o?.line && line.el, o && makeButton(o, (_, readProject) => make({ who: o.who, findingId: f.id, offerId: o.id, readProject }, o)), more, wrong]
      : [button(t('find.next'), () => openFinding(f, 'why'), { kind: 'primary', 'data-main': true }), receipts, wrong],
  }), { who: f.who });
}
function openReceipts(f, step) {
  open({ name: 'finding' }, speaker({ who: f.who, onClose: close, body: [h('h3', { class: 'told' }, t('find.receipts.title')), receiptsList(f, engineLabel)],
    actions: button(t('back'), () => openFinding(f, step), { kind: 'primary', ic: 'back', 'data-main': true }) }), { who: f.who });
}
function openWrong(f) {
  let text = '';
  const send = async () => {
    S.findings = S.findings.filter((x) => x !== f);
    world.setMood(f.who, 'sorry');
    setTimeout(() => busyJob(f.who) || world.setMood(f.who, 'idle'), 4000);
    openTalk(f.who, voice(f.who, 'sorry'), null, 'sorry');
    try { await api.wrong(f.id, text.trim()); delete S.memory[f.who]; } catch (e) { toast(e.message); }
  };
  open({ name: 'finding' }, speaker({ who: f.who, onClose: close, body: [says(t('find.wrong.ask')).el, textArea({ hint: t('find.wrong.hint'), onInput: (v) => (text = v) })],
    actions: [button(t('find.wrong.send'), send, { kind: 'primary' }), button(t('back'), () => openFinding(f, 'why'), { ic: 'back' })] }), { who: f.who, focus: 'textarea' });
}

// ---------- 4. anyone, any time ----------
function openTalk(who, first, ask, mood) {
  const p = person(who);
  const log = (S.talks[who] ||= []);
  const about = () => S.findings.find((x) => x.who === who && !S.heard.has(x.id)) || S.findings.find((x) => x.who === who);
  const fact = S.facts.find((x) => x.who === who);
  if (first) log.push({ them: first });
  else if (!log.length && !ask) log.push({ them: S.phase === 'reading' ? [fact?.text, voice(who, 'waiting')].filter(Boolean).join(' ') : voice(who, 'hello') });

  const list = h('div', { class: 'log', role: 'log' });
  const under = h('div', { class: 'under' });
  let stop = null;
  const offer = (o) => offerBox(reads({ ...o, who: o.who || who }), (o2, readProject) => make({ who: o2.who, ...(o2.id ? { offerId: o2.id } : { title: o2.title, brief: o2.brief, format: o2.format }), readProject }, o2));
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
      !last?.offers?.length && rules(who, S.memory[who]?.rules),
      h('div', { class: 'asks' }, f && S.phase === 'room' && !last?.offers?.length && button(t(S.heard.has(f.id) ? 'talk.heard' : 'talk.unheard'), () => openFinding(f), { kind: 'small' }), ['signin', 'limit', 'missing'].includes(last?.error) && otherEngines(S.engine, () => say(last.me)), ideas.map((x) => button(x, () => say(x), { kind: 'small' })))].filter(Boolean));
  };
  const say = (text) => {
    stop?.();
    const entry = { me: text, them: '', offers: [] };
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
    stop = api.talk(who, text, (event, d) => {
      if (over) return;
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
  if (ask) say(ask);
  if (!S.memory[who]) api.memory(who).then((m) => { S.memory[who] = m; if (S.view?.list === list && !stop) { asks(); bottom(); } }, () => {});
}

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
      if (d.state === 'working' && job.state === 'queued') job.startedAt = Date.now();
      job.state = d.state;
      job.error = null;
      if (!job.atDesk && busyJob(job.who) === job) world.setMood(job.who, 'working');
    } else if (event === 'say') {
      job.line = d.text;
      // After a reload the whole story replays at once; only the newest line is worth saying.
      clearTimeout(later);
      later = setTimeout(() => { shown = Date.now(); if (S.jobs.get(job.id) === job && job.state !== 'ready' && !S.view?.full) world.say(job.who, cut(d.text, 60), { ms: 4500 }); }, Math.max(150, 1500 - (Date.now() - shown)));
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
  if (S.view?.job === job) handover(job);
}
function fail(job, e) {
  Object.assign(job, { state: 'failed', error: e.error || e.message || '', errorInfo: e, offered: false });
  world.setMood(job.who, 'sorry');
  if (S.view?.job === job) openFailed(job);
  refresh();
}
async function stopJob(job) {
  job.stopFollowing?.();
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
  const line = h('p', { class: 'speech' }); // what they are really doing, as they say it
  const files = h('ul', { class: 'files' });
  const update = () => {
    line.textContent = job.state === 'working' && !job.line ? voice(job.who, 'onit') : hud.jobLine(job);
    files.replaceChildren(...job.files.slice(-3).map((f) => h('li', {}, t('work.file', { file: f.name }), f.bytes ? h('span', { class: 'tnum' }, ` ${Math.max(1, Math.round(f.bytes / 1024))} KB`) : '')));
  };
  update();
  const real = api.realSeconds?.(job.id);
  open({ name: 'working', job, update }, speaker({ who: job.who, onClose: close,
    body: [line, h('div', { class: 'desk' }, h('p', { class: 'desk-title' }, h('span', { class: 'chip' }, t('format.' + job.format)), job.title, h('span', { class: 'job-time', 'data-job': job.id }, clock(hud.elapsed(job)))), files, real && h('p', { class: 'small' }, t('rec.speed', { time: clock(real) })))],
    actions: [button(t('work.leave'), close, { kind: 'primary', 'data-main': true }), button(t('work.stop'), () => stopJob(job))],
  }), { who: p.id });
}
function openFailed(job) {
  const err = job.errorInfo || {};
  const signin = isSignIn({ ...err, message: job.error });
  const id = err.engine || S.engine;
  job.offered = true;
  const drop = () => { S.jobs.delete(job.id); if (job.prev) S.jobs.set(job.prev.id, job.prev); world.setMood(job.who, 'idle'); close(); };
  const again = job.again || (() => { S.jobs.delete(job.id); return make({ who: job.who, title: job.title, brief: job.title, format: job.format, ...(job.from && { from: job.from }), readProject: false }, job); });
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
  open({ name: 'handover', job }, speaker({ who: job.who, mood: 'proud', onClose: close,
    body: [says(job.work.summary || voice(job.who, 'ready')).el, h('button', { type: 'button', class: 'parcel', onclick: () => openViewer(job) }, picture(job), h('span', {}, h('span', { class: 'chip' }, t('format.' + job.format)), h('b', {}, job.title)))],
    actions: [button(t('hand.show'), () => openViewer(job), { kind: 'primary', 'data-main': true }), button(t('hand.later'), () => { seen(job); close(); })],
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

function openViewer(job, sheet = null) {
  const w = job.work, p = person(job.who);
  if (!w) return openJob(job);
  seen(job);
  const stage = h('div', { class: 'stage' }, renderWork({ ...w, makerName: p.name }));
  const foot = h('footer', { class: 'view-foot' });
  const main = () => {
    const bigger = biggerThan(job.format).length > 0;
    foot.replaceChildren(
      h('div', { class: 'view-says', onclick: (e) => e.currentTarget.classList.toggle('all') }, portrait(job.who), h('div', {},
        h('p', {}, w.summary || voice(job.who, 'ready')),
        w.rulesUsed?.length ? h('p', { class: 'remembered' }, t('view.remembered', { rule: w.rulesUsed.map((r) => r.text || r).join(' ') })) : null)),
      h('div', { class: 'view-actions' },
        bigger && button(t('view.bigger'), grow, { kind: 'primary', ic: 'up' }),
        button(t(w.kept ? 'view.kept' : 'view.keep'), () => keep(job), { ic: 'keep', kind: bigger ? '' : 'primary', disabled: !!w.kept }),
        button(t('view.back'), back, { ic: 'redo' })));
  };
  const sheetOf = (title, ...body) => {
    foot.replaceChildren(h('div', { class: 'view-sheet' }, h('div', { class: 'sheet-head' }, h('h3', {}, title), h('button', { type: 'button', class: 'x', 'aria-label': t('back'), onclick: () => { main(); $('.btn', foot)?.focus(); } }, icon('close'))), ...body));
    ($('textarea', foot) || $('.btn,.taker', foot))?.focus();
  };
  const grow = () => {
    const can = api.biggerFrom?.(job.id);
    const list = biggerThan(job.format).filter((f) => !can || can.includes(f));
    if (!list.length) return sheetOf(t(can && biggerThan(job.format).length ? 'rec.make' : 'bigger.top'));
    sheetOf(t('bigger.ask'),
      h('div', { class: 'takers' }, list.map((f) => { const who = api.takerOf?.(job.id, f) || TAKES[f]; return h('button', { type: 'button', class: 'taker', onclick: () => goBigger(job, f, who) }, portrait(who), h('span', {}, h('b', {}, t('format.' + f)), h('span', {}, person(who).name))); })),
      can && h('p', { class: 'small' }, t('rec.bigger')));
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
      job.format !== 'words' && api.copyUrl && h('a', { class: 'btn small', href: api.copyUrl(job.id), download: '' }, t('view.save')),
      button(t('view.close'), close, { kind: 'small', ic: 'close' })),
    stage, foot), { full: true, who: job.who, focus: job.format === 'words' || job.format === 'labels' ? '.stage > *' : null });
  if (sheet === 'bigger') grow();
}
async function copyWords(btn, text) {
  const html = $('.sheet')?.innerHTML || '';
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
  } catch { try { await navigator.clipboard.writeText(text); } catch { return getSelection().selectAllChildren($('.sheet')); } }
  btn.querySelector('span').textContent = t('view.copied');
  setTimeout(() => (btn.querySelector('span').textContent = t('copy')), 1800);
}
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
function goBigger(job, format, who) {
  job.work.kept = true; // good enough to take further is good enough to hang up (the server does the same)
  hang();
  close();
  const carried = who !== job.who && world.handOff(job.who, who, pictureOf(job));
  if (carried) settle(carried, 12000).then(() => busyJob(who) && aloud(who, voice(who, 'takeover')));
  start({ who, format, title: job.title, from: job.id, call: () => api.bigger(job.id, format), carried, line: carried ? null : voice(who, 'onit') });
}

// ---------- which AI, and taking them home ----------
function openEngines() {
  const draw = () => open({ name: 'engines' }, plain({ title: t('engine.title'), onClose: close,
    body: [h('p', {}, t('engine.line')), engineChoice({ engines: S.engines, chosen: S.engine, onPick: async (id) => { S.engine = id; draw(); $('.engine[aria-checked=true]')?.focus(); try { await api.setEngine(id); } catch (e) { toast(e.message); } } })],
    actions: [button(t('back'), close, { kind: 'primary', ic: 'back', 'data-main': true }), !api.recorded && S.phase === 'room' && button(t('engine.again'), () => enter(true)), !S.sample && button(t('open.sample'), useSample)] }));
  draw();
}
async function openKit() {
  const title = t('kit.sign');
  if (api.recorded) return open({ name: 'kit' }, plain({ title, onClose: () => { S.kitDone = true; close(); }, body: [h('p', {}, t('kit.line', { engine: engineLabel(S.engine) })), h('p', {}, t('kit.recorded')), command(t('run.local'))], actions: button(t('back'), () => { S.kitDone = true; close(); }, { kind: 'primary', ic: 'back', 'data-main': true }) }));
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
    body: [h('p', {}, t('kit.line', { engine })), h('h3', {}, t('kit.files')), h('ul', { class: 'paths' }, ours.map((f) => h('li', {}, body(f) ? h('details', {}, h('summary', {}, pathOf(f)), h('pre', {}, body(f))) : pathOf(f)))), ours.length < files.length && h('p', { class: 'small' }, t('kit.skipped', { n: files.length - ours.length }))],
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
    const job = { id: w.id, who: w.who, format: w.format, title: w.title, from: w.from, state: w.state, files: [], startedAt: w.madeAt && w.state !== 'ready' ? +new Date(w.madeAt) || Date.now() : Date.now() };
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
