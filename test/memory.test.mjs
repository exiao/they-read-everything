import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { retrieve, createStore } from '../server/memory.mjs';
import { weigh, countFacts, formAsked } from '../server/facts.mjs';
import { checkFinding } from '../server/read.mjs';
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
  assert.ok(facts.some((f) => /not one was for something to look at/.test(f.text)));
  assert.equal(formAsked('build me a landing page'), 'page'); assert.equal(formAsked('what do other booking apps charge'), 'words'); assert.equal(formAsked('make a short video of this'), 'film');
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
  const { finding: f } = checkFinding(raw(), ctx);
  assert.equal(f.quote, 'Five bullets, no emojis'); assert.equal(f.when, ctx.asks[1].t); assert.equal(f.project, 'update');
  assert.equal(f.times, 2); assert.equal(f.evidence.length, 2); assert.doesNotMatch(f.did, /9/);
  assert.equal(f.offer.projectPath, '/x/shop');
  assert.equal(checkFinding(raw({ quoteFrom: 'm3' }), ctx).finding.when, ctx.asks[1].t, 'right words, wrong id: the date of the real one');
  assert.equal(checkFinding(raw({ quote: 'I never check anything' }), ctx).reason, 'quote');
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
  assert.equal(again.known('designer').length, 2); assert.equal(again.known('engineer').length, 1);
  h.done();
});
test('talk: offers are held back, invented quotations lose their marks', () => {
  let out = ''; const f = speechFilter((d) => { out += d; }, (q) => q === 'five bullets, no emojis');
  for (const c of 'You typed "five bullets, no emojis" \u2014 and "I love typing this every week".\nOFFER {"format":"page","title":"T"}\n') f.push(c);
  const offers = f.end();
  assert.equal(out.trim(), 'You typed "five bullets, no emojis", and I love typing this every week.');
  assert.deepEqual(offers, [{ format: 'page', title: 'T' }]);
});
test('the note to developers in a prompt file stays out of the prompt', () => {
  const c = loadCast(TEAM);
  assert.match(c.prompt('make'), /^# The job/); assert.match(c.prompt('make'), /say: The towels/); assert.match(c.prompt('make'), /===USER===/);
  assert.match(c.person('designer').body, /^# Ines/); assert.ok(c.formats.every((f) => f.owner && f.file && c.person(f.owner).makes.includes(f.id)));
});
