// The guided first minutes: a tap during a guided wait cannot start work, a draft reveal is acknowledged only by
// See draft (and live play remembers it across a reload), and the demo's teammates stay away about twice as long.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canStop, guidedWaitBlocks, guidedSheetMissions, revealAcks, revealId, viewerGate } from '../web/ui/guide-rules.js';

const mission = (id, who, state, extra = {}) => ({ id, who, state, ...extra });

test('during a guided wait, an idle teammate only says hello; the builder and demo Omar still open', () => {
  const missions = [mission('m1', 'designer', 'working'), mission('m2', 'storyteller', 'new'), mission('m3', 'engineer', 'ready')];
  for (const stage of ['wait1', 'rebuilding1', 'wait_parallel']) {
    const guide = { active: true, stage };
    assert.equal(guidedWaitBlocks({ guide, missions, recorded: true }, 'storyteller'), true, `${stage}: idle teammate cannot open a brief and start work`);
    assert.equal(guidedWaitBlocks({ guide, missions, recorded: true }, 'engineer'), true, `${stage}: a finished draft waits too`);
    assert.equal(guidedWaitBlocks({ guide, missions, recorded: true }, 'designer'), false, `${stage}: the builder still opens (status and Stop)`);
    assert.equal(guidedWaitBlocks({ guide, missions, recorded: true }, 'investor'), false, `${stage}: demo Omar opens his help questions`);
    assert.equal(guidedWaitBlocks({ guide, missions, recorded: false }, 'investor'), true, `${stage}: live Omar could make a task, so he only says hello`);
  }
  assert.equal(guidedWaitBlocks({ guide: { active: true, stage: 'review1' }, missions }, 'storyteller'), false, 'outside a wait, taps work as always');
  assert.equal(guidedWaitBlocks({ guide: { active: false, stage: 'wait1' }, missions }, 'storyteller'), false, 'after the guide, taps work as always');
});

const memoryStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('during a guided wait, a busy teammate sheet offers only their running build', () => {
  const mine = [mission('a', 'designer', 'working'), mission('b', 'designer', 'new'), mission('c', 'designer', 'ready')];
  assert.deepEqual(guidedSheetMissions({ active: true, stage: 'wait1' }, mine).map((x) => x.id), ['a'], 'no second task to start mid-wait');
  assert.deepEqual(guidedSheetMissions({ active: true, stage: 'review1' }, mine).map((x) => x.id), ['a', 'b', 'c'], 'outside a wait the full sheet');
});

test('Stop only stops a running build, never a draft that finished while the sheet was open', () => {
  assert.equal(canStop(mission('a', 'designer', 'working')), true);
  assert.equal(canStop(mission('a', 'designer', 'queued')), true);
  assert.equal(canStop(mission('a', 'designer', 'ready')), false);
  assert.equal(canStop(mission('a', 'designer', 'new')), false);
  assert.equal(canStop(undefined), false, 'a draft already removed');
});

test('a reveal is acknowledged per work and version, only by acking, each under its own key', () => {
  const storage = memoryStorage();
  const m = { id: 'm1', workId: 'w1', work: { version: 1 } };
  const tabA = revealAcks(storage, 'team.revealed.live:'), tabB = revealAcks(storage, 'team.revealed.live:');
  assert.equal(tabA.has(m), false, 'a new draft shows its reveal');
  tabA.ack(m);
  tabB.ack({ id: 'm2', workId: 'w2', work: { version: 1 } });
  assert.equal(tabA.has({ ...m, work: { version: 2 } }), false, 'draft 2 gets its own reveal');
  const reloaded = revealAcks(storage, 'team.revealed.live:');
  assert.equal(reloaded.has(m), true, 'after a reload the seen draft opens straight away');
  assert.equal(reloaded.has({ id: 'm2', workId: 'w2', work: { version: 1 } }), true, 'a second tab did not overwrite the first');
  const demo = revealAcks(storage, null);
  assert.equal(demo.has(m), false, 'the demo starts fresh on every load');
  demo.ack({ id: 'm9', workId: 'w9', work: { version: 1 } });
  assert.equal(revealAcks(storage, null).has({ id: 'm9', workId: 'w9', work: { version: 1 } }), false, 'and keeps nothing');
  assert.equal(revealId(m), 'w1:v1');
});

test('opening a draft goes through its reveal until See draft is pressed', () => {
  const acks = revealAcks();
  const m = { id: 'm1', workId: 'w1', work: { version: 1 } };
  assert.equal(viewerGate({ m, acks, view: null }), 'reveal', 'first open shows the reveal');
  const onReveal = { name: 'reveal', reveal: revealId(m) };
  assert.equal(viewerGate({ m, acks, view: onReveal }), 'stay', 'a second open while it is on screen stays on it');
  assert.equal(viewerGate({ m, acks, view: null }), 'reveal', 'dismissed without See draft: the reveal comes back');
  acks.ack(m); // See draft
  assert.equal(viewerGate({ m, acks, view: null }), 'viewer', 'after See draft, straight to the draft');
  assert.equal(viewerGate({ m: { ...m, work: { version: 2 } }, acks, view: null }), 'reveal', 'draft 2 has its own reveal');
  assert.equal(viewerGate({ m: { id: 'm3', workId: 'w3', work: { version: 1 }, kept: true }, acks, view: null }), 'viewer', 'kept work opens directly');
});

test('the demo build plays about twice as slow as the recording, never past 12 seconds', async (t) => {
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
  globalThis.document ??= { baseURI: 'http://localhost/' };
  const index = JSON.parse(fs.readFileSync(new URL('../sample/recorded/index.json', import.meta.url), 'utf8'));
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => (String(u).endsWith('index.json') ? { ok: true, json: async () => index } : { ok: false });
  t.after(() => { globalThis.fetch = realFetch; });
  const { createRecordedApi } = await import('../web/ui/api-recorded.js');
  const api = await createRecordedApi('./recorded/');
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const timeToReady = async (missionId, rebuild) => {
    const { workId } = await api.go(missionId);
    if (rebuild) await api.comment(workId, '', { fix: 'a' });
    let readyAt = null, now = 0;
    api.events(workId, (event) => { if (event === 'ready') readyAt = now; }, rebuild ? 1 : 0);
    while (readyAt === null && now < 30000) { now += 50; mock.timers.tick(50); for (let i = 0; i < 20; i++) await Promise.resolve(); }
    return readyAt;
  };
  for (const e of index.works.filter((x) => !x.redoes)) {
    const raw = e.events.at(-1).t, ms = await timeToReady(e.missionId, false);
    const want = Math.min(raw * 2, 12000);
    assert.ok(Math.abs(ms - want) <= 200, `${e.missionId}: draft 1 ready after ${ms} ms, want about ${want} ms (recorded ${raw} ms)`);
  }
  const v2 = await timeToReady('m_daytrip_proto', true);
  assert.ok(Math.abs(v2 - 3500) <= 200, `draft 2 ready after ${v2} ms, want about 3500 ms`);
});

test('a long recording is capped: teammates are never away past 12 seconds', async (t) => {
  const index = { engine: 'claude', engines: [], scan: [], works: [{ missionId: 'm_long', work: { id: 'w_long', kind: 'doc', text: 'x' }, events: [
    { t: 10, event: 'status', data: { state: 'working' } }, { t: 400, event: 'plan', data: { text: 'plan' } }, { t: 9000, event: 'ready', data: {} },
  ] }] };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => (String(u).endsWith('index.json') ? { ok: true, json: async () => index } : { ok: false });
  t.after(() => { globalThis.fetch = realFetch; });
  const { createRecordedApi } = await import('../web/ui/api-recorded.js');
  const api = await createRecordedApi('./long/');
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const { workId } = await api.go('m_long');
  let readyAt = null, now = 0;
  api.events(workId, (event) => { if (event === 'ready') readyAt = now; });
  while (readyAt === null && now < 40000) { now += 50; mock.timers.tick(50); for (let i = 0; i < 20; i++) await Promise.resolve(); }
  assert.ok(Math.abs(readyAt - 12000) <= 200, `ready after ${readyAt} ms, want about 12000 ms (2x the 8.5 s replay would be 17000)`);
});
