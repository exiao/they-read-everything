import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { retrieve, createStore } from '../server/memory.mjs';
import { weigh, countFacts, formAsked, oldLines } from '../server/facts.mjs';
import { checkFinding, fixLengths, factCheck, revise } from '../server/read.mjs';
import { scanLogs } from '../server/logs.mjs';
import { askLine } from '../server/prompts.mjs';
import { loadCast } from '../server/cast.mjs';
import { speechFilter } from '../server/talk.mjs';
import { fakeHome } from './helper.mjs';

const ask = (id, text, day, sessionId = `s${id}`, project = 'shop') => ({ id: `m${id}`, t: `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`, engine: 'claude', project, path: null, sessionId, text });
const now = '2026-11-30T10:00:00.000Z';

test('relevance beats importance beats recency', () => {
  const m = [{ ...ask(1, 'fix the pricing page layout', 2), importance: 5 }, { ...ask(2, 'send the invoice', 29), importance: 5 }, { ...ask(3, 'rename the folder', 20), importance: 9 }];
  assert.deepEqual(retrieve(m, { topic: 'pricing pages', now }).map((x) => x.id), ['m1', 'm3', 'm2']);
  assert.equal(retrieve(m, { topic: '', now, limit: 1 })[0].id, 'm3');
  assert.deepEqual(retrieve([], { topic: 'x' }), []);
});
test('the same ask many times takes two places, not all of them', () => {
  const asks = Array.from({ length: 10 }, (_, i) => ask(i, 'write my weekly update for margo five bullets', i + 1)).concat(ask(20, 'plan the waitlist launch', 12));
  weigh(asks);
  const got = retrieve(asks, { topic: 'weekly update', now, limit: 5 });
  assert.equal(got.length, 3);
  assert.ok(asks[0].importance > asks[10].importance);
});
test('facts are counted from the asks', () => {
  const asks = [ask(1, 'write my weekly update for margo five bullets', 5, 'a'), ask(2, 'write my weekly update for margo in five bullets', 12, 'b'), ask(3, 'no, shorter', 12, 'b'), ask(4, 'wrong week', 12, 'b')];
  const { facts, counts, projects } = countFacts(asks, [{ id: 'a', asks: 1 }, { id: 'b', asks: 3 }, { id: 'c', asks: 0 }], weigh(asks));
  assert.equal(counts.sessions, 2); assert.equal(counts.ranAlone, 1); assert.equal(counts.corrections, 2);
  assert.equal(projects[0].sessions, 2);
  assert.ok(facts.some((f) => /in 2 different chats/.test(f.text) && f.evidence.length === 2));
  assert.equal(countFacts(...((l) => [l, [], weigh(l)])([ask(1, '$code-review , $ponytail $test-audit', 5, 'a'), ask(2, '$code-review , $ponytail $test-audit', 6, 'b')])).facts.some((f) => /different chats/.test(f.text)), false, 'picking the same skills is not the same ask');
  assert.ok(facts.some((f) => /did not find one for something to look at/.test(f.text)));
  assert.equal(formAsked('build me a landing page'), 'page'); assert.equal(formAsked('what do other booking apps charge'), 'words'); assert.equal(formAsked('make a short video of this'), 'film');
  for (const t of ['make the game faster', 'a name for the game', 'what is a landing page', 'write an email about the video']) assert.equal(formAsked(t), 'words', t);
  assert.equal(formAsked('make the blocks draggable in the day view mock'), 'page'); assert.equal(formAsked('make something in 3D'), 'world');
});

const raw = (over = {}) => ({ who: 'marketer', title: 'Same update again', did: 'You typed it 9 times.', quote: 'five bullets, no emojis', quoteFrom: 'm2', evidence: ['m1', 'm2', 'm99'], should: 'Save it.', why: 'It costs a morning.', offer: { format: 'words', title: 'T', line: 'L', brief: 'B', project: 'shop' }, ...over });
const TEAM = path.resolve(import.meta.dirname, '..');
function setup() {
  const h = fakeHome(), asks = [ask(1, 'write the update. Five bullets', 5, 'a'), ask(2, 'again please. Five  bullets, no emojis', 12, 'b', 'update'), ask(3, 'something else entirely', 13, 'c')];
  weigh(asks);
  const ctx = { asks, byId: new Map(asks.map((a) => [a.id, a])), cast: loadCast(TEAM), projects: [{ name: 'shop', path: '/x/shop' }], store: createStore(h.home) };
  return { h, ctx };
}
test('a finding keeps only what was really typed, with the date, project and count of the log', () => {
  const { h, ctx } = setup();
  const { finding: f } = checkFinding(raw({ evidence: ['m1', 'm2', 'm3', 'm99'] }), ctx);
  assert.equal(f.quote, 'Five bullets, no emojis'); assert.equal(f.when, ctx.asks[1].t); assert.equal(f.project, 'update');
  assert.equal(f.times, 2, 'the number beside the quote counts chats where those words were typed, not all that was cited'); assert.equal(f.evidence.length, 3); assert.doesNotMatch(f.did, /9/);
  assert.equal(f.offer.projectPath, '/x/shop');
  assert.equal(checkFinding(raw({ quoteFrom: 'm3' }), ctx).finding.when, ctx.asks[1].t, 'right words, wrong id: the date of the real one');
  assert.equal(checkFinding(raw({ quote: 'I never check anything' }), ctx).reason, 'quote');
  assert.equal(checkFinding(raw(), { ...ctx, used: new Set([f.quote.slice(0, 5), 'm2']) }).reason, 'same line twice');
  assert.equal(checkFinding(raw({ who: 'nobody' }), ctx).reason, 'shape');
  ctx.store.addTold(f); assert.equal(checkFinding(raw({ title: 'The same in other words' }), ctx).reason, 'told before');
  ctx.store.addWrong(f, 'I was on holiday');
  assert.equal(checkFinding(raw(), ctx).reason, 'wrong before');
  h.done();
});
test('rules, memories and what was called wrong survive a restart', () => {
  const h = fakeHome(), s = createStore(h.home);
  s.addRule('designer', 'Never blue. Write to me@x.com', 'A page'); s.remember('designer', 'kept', 'They kept it'); s.remember(null, 'told', 'All know');
  const again = createStore(h.home);
  assert.equal(again.rules('designer')[0].text, 'Never blue. Write to [redacted]');
  s.addRule('investor', 'Under 60 words for Margo', 'x'); assert.equal(s.rules('marketer').length, 0); s.shareRule('investor', 'Under 60 words for Margo'); assert.deepEqual(createStore(h.home).rules('marketer').map((r) => [r.by, r.text]), [['investor', 'Under 60 words for Margo']], 'what holds for everybody reaches everybody');
  assert.equal(again.known('designer').length, 2); assert.equal(again.known('engineer').length, 1);
  h.done();
});
test('talk: offers are held back, and no quotation that nobody typed keeps its marks, however it arrives', () => {
  const real = 'five bullets, no emojis', text = `You typed "${real}" \u2014 and "I love typing this every week." Then 'this was never typed by anyone', didn't you. It's "${real}" again.\nOFFER {"format":"page","title":"T"}\nRULE {"text":"R","everyone":true}\n`;
  for (const size of [1, 3, 7, 1000]) {
    let out = ''; const f = speechFilter((d) => { out += d; }, (q) => q === real);
    for (let i = 0; i < text.length; i += size) f.push(text.slice(i, i + size));
    assert.deepEqual(f.end(), { OFFER: [{ format: 'page', title: 'T' }], RULE: [{ text: 'R', everyone: true }], CLAIM: [] });
    assert.equal(out.trim(), `You typed "${real}", and I love typing this every week. Then this was never typed by anyone, didn't you. It's "${real}" again.`, `${size} at a time`);
  }
});
test('a correction changes only what it names', () => {
  const f = { title: 'T', did: 'You spent 20:25 to 21:56 on it.', should: 's', why: 'w', offer: { title: 'The offer', line: 'l', brief: 'b' } }, r = revise(f, { title: 'Two hours on boxes' });
  assert.deepEqual(r, { ...f, title: '91 minutes on boxes' }); assert.equal(revise(f, { offer: { title: 'New' } }).offer.title, 'New');
});
test('lengths of time come from the clock', () => {
  assert.equal(fixLengths('Two hours nudging the boxes', [], 'You spent 20:25 to 21:56 on it'), '91 minutes nudging the boxes');
  assert.equal(fixLengths('An hour and a half on the boxes', [91 * 6e4]), 'An hour and a half on the boxes');
  assert.equal(fixLengths('You sent it 33 minutes later', [1927e3]), 'You sent it 33 minutes later'); assert.equal(fixLengths('You sent it 40 minutes later', [1927e3]), 'You sent it 32 minutes later');
  assert.equal(fixLengths('a 15 minute slot and a 2 minute film', [6e6]), 'a 15 minute slot and a 2 minute film');
});
test('one message sent twice within ten minutes is one chat', () => {
  const at = (id, min, s) => ({ ...ask(id, 'write the weekly update for margo', 5, s), t: `2026-11-05T10:${String(min).padStart(2, '0')}:00.000Z` }), asks = [at(1, 0, 'a'), at(2, 2, 'b'), at(3, 40, 'c')];
  const g = weigh(asks), h = fakeHome(), ctx = { asks, byId: new Map(asks.map((a) => [a.id, a])), cast: loadCast(TEAM), projects: [], store: createStore(h.home) };
  assert.equal(checkFinding(raw({ quote: 'weekly update for margo', quoteFrom: 'm1', evidence: [] }), ctx).finding.times, 2); assert.equal(g.length, 1); h.done();
});
test('the AI\'s own sentence, pasted back, is never told as theirs', async () => {
  const h = fakeHome(), T = (m) => new Date(Date.now() - 864e5 + m * 6e4).toISOString(), said = 'The deposit screen asks for the card twice and loses the date.';
  h.put('.claude/projects/p/s1.jsonl', [{ type: 'assistant', timestamp: T(0), message: { content: [{ type: 'text', text: said }] } }, { type: 'user', uuid: '1', timestamp: T(1), cwd: '/nowhere/shop', message: { content: `what about this: the deposit screen asks for the card twice and loses the date` } }, { type: 'user', uuid: '2', timestamp: T(2), cwd: '/nowhere/shop', message: { content: 'ok leave it then' } }].map((x) => JSON.stringify(x)).join('\n'));
  const r = await scanLogs({ home: h.home }); weigh(r.asks);
  const ctx = { asks: r.asks, byId: new Map(r.asks.map((a) => [a.id, a])), cast: loadCast(TEAM), projects: [], store: createStore(h.home) }, f = (o) => checkFinding(raw({ evidence: [], ...o }), ctx).finding, opts = { engine: 'nothing', cwd: h.home, cast: ctx.cast, asks: r.asks, facts: [], days: 30 };
  assert.equal(await factCheck(f({ quote: 'asks for the card twice and loses the date', quoteFrom: 'm1' }), opts), null);
  assert.ok(await factCheck(f({ quote: 'ok leave it then', quoteFrom: 'm2' }), opts)); h.done();
});
test('memories say which day is today, and which words were pasted', () => {
  assert.match(askLine({ t: now, project: 'shop', text: 'hello', pasted: 'their mail' }, now), /^Mon 2026-11-30, today \u00b7 shop \u00b7 "hello" \u00b7 pasted with it, written by somebody else: "their mail"$/);
  const asks = [ask(1, 'why is this STILL blue??', 5), ask(2, '[redacted] is the key to it', 6)]; weigh(asks); assert.deepEqual(oldLines(asks, loadCast(TEAM).people).map((l) => l.quote), ['why is this STILL blue??']);
});
test('the note to developers in a prompt file stays out of the prompt', () => {
  const c = loadCast(TEAM);
  assert.match(c.prompt('make'), /^# The job/); assert.match(c.prompt('make'), /say: The towels/); assert.match(c.prompt('make'), /===USER===/);
  assert.match(c.person('designer').body, /^# Ines/); assert.ok(c.formats.every((f) => f.owner && f.file && c.person(f.owner).makes.includes(f.id)));
});
