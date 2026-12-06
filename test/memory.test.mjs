import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { retrieve, createStore } from '../server/memory.mjs';
import { weigh, countAsks } from '../server/asks.mjs';
import { checkMission, factCheck, recordsOf, slugOf, landsFor } from '../server/read.mjs';
import { oneSentence } from '../server/plan.mjs';
import { scanLogs } from '../server/logs.mjs';
import { askLine } from '../server/prompts.mjs';
import { loadCast } from '../server/cast.mjs';
import { sessionOf } from '../server/sessions.mjs';
import { fakeHome } from './helper.mjs';

const ask = (id, text, day, sessionId = `s${id}`, project = 'shop', p = null) => ({ id: `m${id}`, t: `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`, engine: 'claude', project, path: p, sessionId, file: `/chats/${sessionId}.jsonl`, text });
const now = '2026-11-30T10:00:00.000Z';
const TEAM = path.resolve(import.meta.dirname, '..');

test('relevance beats importance beats recency', () => {
  const m = [{ ...ask(1, 'fix the pricing page layout', 2), importance: 5 }, { ...ask(2, 'send the invoice', 29), importance: 5 }, { ...ask(3, 'rename the folder', 20), importance: 9 }];
  assert.deepEqual(retrieve(m, { topic: 'pricing pages', now }).map((x) => x.id), ['m1', 'm3', 'm2']);
  assert.equal(retrieve(m, { topic: '', now, limit: 1 })[0].id, 'm3');
  assert.deepEqual(retrieve([], { topic: 'x' }), []);
});
test('the same ask many times takes two places, not all of them', () => {
  const asks = Array.from({ length: 10 }, (_, i) => ask(i, 'write my weekly update for margo five bullets', i + 1)).concat(ask(20, 'plan the waitlist launch', 12));
  weigh(asks);
  assert.equal(retrieve(asks, { topic: 'weekly update', now, limit: 5 }).length, 3);
  assert.ok(asks[0].importance > asks[10].importance);
});
test('two folders with the same name are never read as one', () => {
  const a = (id, p) => ({ ...ask(id, 'fix the chart on it', 1), project: 'dashboard', path: p });
  const of = (...l) => countAsks(l, l.map((x) => ({ id: x.sessionId, asks: 1 }))).projects[0].path;
  assert.equal(of(a(1, '/a/dashboard'), a(2, '/b/dashboard')), null);
  assert.equal(of(a(1, '/a/dashboard'), a(2, '/a/dashboard')), '/a/dashboard');
});

/** A month with a git project, a plain folder, and lines typed in it. */
function month() {
  const h = fakeHome(), repo = path.join(h.home, 'code/calendar'), plain = path.join(h.home, 'work/deposits');
  fs.mkdirSync(repo, { recursive: true }); fs.mkdirSync(plain, { recursive: true });
  fs.writeFileSync(path.join(repo, 'day.js'), 'drag()\n');
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  g('init', '-q', '-b', 'main'); g('add', '-A'); g('-c', 'user.name=T', '-c', 'user.email=t@x', 'commit', '-q', '-m', 'one');
  const asks = [ask(1, 'drag still doesnt work on my phone', 5, 'a', 'calendar', repo), ask(2, 'ok leave it ill ask gus', 5, 'a', 'calendar', repo), ask(3, 'margo is asking where 31% comes from', 12, 'b', 'deposits', plain), ask(4, 'margo is asking where 31% comes from again', 19, 'c', 'deposits', plain), ask(5, 'write my weekly update', 20, 'd', 'notes')];
  weigh(asks);
  const store = createStore(h.home), { projects } = countAsks(asks, []);
  return { h, repo, plain, ctx: () => ({ asks, byId: new Map(asks.map((a) => [a.id, a])), cast: loadCast(TEAM), projects, store, used: new Set(), load: new Map(), engine: 'claude', workRoot: path.join(h.home, '.ambition-team/work') }) };
}
const raw = (o = {}) => ({ kind: 'mission', who: 'engineer', title: 'Make the day view drag work on phones today please', why: 'You asked on the 5th and left it for Gus, and nobody did it since then at all.', quote: 'drag still doesnt work on my phone', quoteFrom: 'm1', evidence: ['m1', 'm2', 'm99'], deliverable: 'code', file: null, project: 'calendar', brief: 'Use pointer events.', ...o });

test('a mission keeps only what was really typed, with the date, project and chat count of the log', async () => {
  const { h, repo, ctx } = month();
  const { mission: m } = await checkMission(raw(), ctx());
  assert.deepEqual(m.quote, { text: 'drag still doesnt work on my phone', t: '2026-11-05T10:00:00.000Z', project: 'calendar', chats: 1, session: sessionOf({ engine: 'claude', sessionId: 'a' }), turn: 1 }, 'and the turn the viewer opens at');
  assert.equal(m.title.split(' ').length, 8, 'at most 8 words'); assert.ok(m.why.split(' ').length <= 14, 'at most 14 words');
  assert.deepEqual(m.project, { name: 'calendar', path: repo, git: true }, 'folder and git state from disk');
  assert.equal(m.lands, `branch team/${m.slug} in ${repo}`); assert.equal(m.deliverable.file, null); assert.equal(m.evidence.length, 2, 'ids that are not in the log are not evidence');
  const c = ctx();
  assert.equal((await checkMission(raw({ quote: 'drag works fine on my phone' }), c)).reason, 'quote', 'words they never typed');
  assert.equal((await checkMission(raw({ quoteFrom: 'm3' }), c)).mission.quote.t, '2026-11-05T10:00:00.000Z', 'right words, wrong id: the date of the real one');
  assert.equal((await checkMission(raw(), c)).reason, 'same line twice');
  const t = await checkMission(raw({ who: 'investor', deliverable: 'table', file: 'Recount 31%.CSV', quote: 'where 31% comes from', quoteFrom: 'm3', project: 'deposits' }), ctx());
  assert.equal(t.mission.quote.chats, 2, 'chats where those words were typed, counted by code'); assert.equal(t.mission.deliverable.file, 'recount-31.csv');
  assert.equal(t.mission.lands, path.join(t.mission.project.path, 'recount-31.csv'));
  assert.equal((await checkMission(raw({ project: 'deposits', quote: 'where 31% comes from', quoteFrom: 'm3' }), ctx())).reason, 'code needs a repo');
  const none = await checkMission(raw({ who: 'marketer', deliverable: 'doc', file: 'update.md', quote: 'write my weekly update', quoteFrom: 'm5', project: null }), ctx());
  assert.match(none.mission.lands, /\.ambition-team\/work\/w[0-9a-f]{10}\/update\.md$/, 'no folder: it stays with the team');
  assert.match(landsFor(m, { engine: 'gemini', workRoot: '/w' }), new RegExp(`^/w/w${m.id.slice(1)}/${m.slug}\\.patch$`), 'Gemini cannot be held to one folder: a code mission is a patch file');
  h.done();
});
test('missions go to who makes that kind, each person at most twice', async () => {
  const { h, ctx } = month(), c = ctx(), q = ['drag still doesnt work on my phone', 'ok leave it ill ask gus', 'where 31% comes from', 'write my weekly update'];
  const got = [];
  // A card that stands counts against its teammate (readMissions does this once the check passes).
  for (const [i, quote] of q.entries()) { const m = (await checkMission(raw({ who: 'investor', quote, quoteFrom: `m${i + 1}`, deliverable: 'page', file: 'x.html', project: null }), c)).mission; if (m) c.load.set(m.who, (c.load.get(m.who) ?? 0) + 1); got.push(m?.who); }
  assert.ok(got.every((who) => loadCast(TEAM).person(who).makes.includes('page')), 'Omar does not make pages: someone who does gets it');
  assert.ok(Object.values(Object.groupBy(got, (x) => x)).every((l) => l.length <= 2), JSON.stringify(got));
  h.done();
});
test('killed missions never come back, nor the same work in other words', async () => {
  const { h, ctx } = month(), c = ctx(), { mission: m } = await checkMission(raw(), c);
  c.store.addKilled(m);
  assert.equal((await checkMission(raw(), ctx())).reason, 'killed before');
  assert.equal((await checkMission(raw({ title: 'Something else' }), ctx())).reason, 'killed before', 'same quote');
  assert.equal(createStore(c.store.dir).isKilled(m), true, 'after a restart too');
  h.done();
});
test('a plan is one sentence, also when a quoted label ends in a full stop', () => {
  assert.equal(oneSentence('I read day-view.js first. Then I swap mouse for pointer events. A third sentence.'), 'I read day-view.js first.');
  assert.equal(oneSentence('I rename "Save." to "Send." in the form, then check it. Then more.'), 'I rename "Save." to "Send." in the form, then check it.');
});
test('a redo note becomes a rule that survives a restart; a rule for everyone reaches the others', () => {
  const h = fakeHome(), s = createStore(h.home);
  s.addRule('designer', 'Never blue. Write to me@x.com', 'A page'); s.remember('designer', 'kept', 'They kept it'); s.remember(null, 'started', 'All know');
  const again = createStore(h.home);
  assert.equal(again.rules('designer')[0].text, 'Never blue. Write to [redacted]');
  s.addRule('investor', 'Under 60 words for Margo', 'x'); assert.equal(s.rules('marketer').length, 0); s.shareRule('investor', 'Under 60 words for Margo'); assert.deepEqual(createStore(h.home).rules('marketer').map((r) => r.text), ['Under 60 words for Margo']);
  assert.equal(again.known('designer').length, 2); assert.equal(again.known('engineer').length, 1);
  h.done();
});
test('the AI\'s own sentence, pasted back, is never a mission', async () => {
  const h = fakeHome(), T = (m) => new Date(Date.now() - 864e5 + m * 6e4).toISOString(), said = 'The deposit screen asks for the card twice and loses the date.';
  h.put('.claude/projects/p/s1.jsonl', [{ type: 'assistant', timestamp: T(0), message: { content: [{ type: 'text', text: said }] } }, { type: 'user', uuid: '1', timestamp: T(1), cwd: '/nowhere/shop', message: { content: 'asks for the card twice and loses the date' } }, { type: 'user', uuid: '2', timestamp: T(2), cwd: '/nowhere/shop', message: { content: 'ok leave it then' } }].map((x) => JSON.stringify(x)).join('\n'));
  const r = await scanLogs({ home: h.home }); weigh(r.asks);
  const ctx = { asks: r.asks, byId: new Map(r.asks.map((a) => [a.id, a])), cast: loadCast(TEAM), projects: [], store: createStore(h.home), used: new Set(), load: new Map(), engine: 'claude', workRoot: h.home };
  const m = async (o) => (await checkMission(raw({ evidence: [], deliverable: 'doc', file: 'a.md', project: null, ...o }), { ...ctx, used: new Set(), load: new Map() })).mission;
  const opts = { engine: 'nothing', cwd: h.home, cast: ctx.cast, asks: r.asks, days: 30 };
  assert.equal(await factCheck(await m({ quote: 'asks for the card twice and loses the date', quoteFrom: 'm1' }), opts), null);
  const own = await m({ quote: 'ok leave it then', quoteFrom: 'm2' });
  assert.equal((await recordsOf(own, { asks: r.asks })).echo, false, 'their own words are no echo');
  const off = await factCheck(own, opts);
  assert.ok(!off?.id && off?.err?.code === 'missing', 'but a check that cannot run keeps it off the board, and says which agent could not'); h.done();
});
test('memories say which day is today, and which words were pasted', () => {
  assert.match(askLine({ t: now, project: 'shop', text: 'hello', pasted: 'their mail' }, now), /^Mon 2026-11-30, today · shop · "hello" · pasted with it, written by somebody else: "their mail"$/);
  assert.equal(slugOf('Recount the no-show rate, without TEST salons!'), 'recount-the-no-show-rate-without-test'); assert.equal(slugOf('??'), 'work');
});
test('the note to developers in a prompt file stays out of the prompt; everyone makes something the game knows', () => {
  const c = loadCast(TEAM);
  assert.match(c.prompt('make'), /^# The job/); assert.match(c.prompt('make'), /===USER===/); assert.match(c.prompt('plan'), /^# Before you start/);
  assert.match(c.person('designer').body, /^# Ines/);
  assert.ok(c.people.every((p) => p.makes.length >= 2)); assert.ok(c.formats.every((f) => f.label && f.body && c.people.some((p) => p.makes.includes(f.id))));
});
test('a rule said again is stored redacted, and that stored text is what is handed back for display and later prompts', () => {
  const h = fakeHome(), s = createStore(h.home);
  s.addRule('designer', 'Shorter.', 'A page');
  const kept = s.replaceRule('designer', 'Shorter.', 'Always short; the password is "correct horse battery"');
  assert.equal(kept, s.rules('designer')[0].text); assert.doesNotMatch(kept, /horse/);
  assert.equal(s.replaceRule('designer', 'not a rule', 'x'), null);
  h.done();
});

test('at the end only who worked today speaks; an old rule alone keeps a teammate quiet', async () => {
  const { learned } = await import('../server/ending.mjs');
  const h = fakeHome(), cast = loadCast(TEAM), store = createStore(h.home), [a, b] = cast.people;
  store.addRule(a.id, 'Lead with the number', 'old'); store.addRule(b.id, 'Keep it to one screen', 'old');
  const missions = [{ id: 'k1', who: a.id, title: 'Recount it', deliverable: { kind: 'table' } }];
  const lines = await learned({ engine: 'nothing', cwd: h.home, cast, store, works: [{ missionId: 'k1', state: 'ready', version: 1, startedAt: new Date().toISOString() }], missions, now: new Date().toISOString() });
  assert.equal(lines.find((l) => l.who === a.id).text, 'Lead with the number', 'worked today: their rule speaks when the model is silent');
  assert.equal(lines.find((l) => l.who === b.id).text, '', 'only an old rule: quiet');
  const yesterday = await learned({ engine: 'nothing', cwd: h.home, cast, store, works: [{ missionId: 'k1', state: 'ready', version: 1, startedAt: new Date(Date.now() - 2 * 864e5).toISOString() }], missions, now: new Date().toISOString() });
  assert.ok(yesterday.every((l) => !l.text), 'work from an earlier day: quiet');
  h.done();
});

test('a reviewer that is signed out hands the check to the player\'s own agent', async () => {
  const { cannotWork } = await import('../server/engines.mjs');
  assert.ok(cannotWork({ code: 'signin' }) && cannotWork({ code: 'limit' }) && cannotWork({ code: 'missing' }));
  assert.ok(!cannotWork({ code: 'failed' }) && !cannotWork({ code: 'stopped' }) && !cannotWork(null));
});

test('TEAM_AGENT_DIRS hides agents only, never ffmpeg or Chrome', () => {
  const out = execFileSync(process.execPath, ['-e', "import('./server/engines.mjs').then((m) => console.log(m.which('node') ? 'found' : 'none'))"], { env: { ...process.env, TEAM_AGENT_DIRS: '/nowhere' }, cwd: path.resolve(import.meta.dirname, '..') }).toString().trim();
  assert.equal(out, 'found');
});
