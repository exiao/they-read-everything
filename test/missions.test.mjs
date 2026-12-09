// The whole loop through the real server, with a stand-in for the AI (stub/claude): board, Go (plan, then work), delivered, comment, stop, ending.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fakeHome } from './helper.mjs';

process.env.PATH = `${path.join(import.meta.dirname, 'stub')}${path.delimiter}${process.env.PATH}`; process.env.TEAM_AGENT_DIRS = path.join(import.meta.dirname, 'stub'); // only the stub Claude: no real Codex or Gemini gets routed work. Read once, when engines.mjs loads
const { createGame } = await import('../server/game.mjs');

const h = fakeHome();
// A Gemini code job from an earlier day: its change is a patch file.
const patchJob = path.join(h.home, '.ambition-team/sample/work/w00000000aa');
fs.mkdirSync(path.join(patchJob, 'v1'), { recursive: true });
fs.writeFileSync(path.join(patchJob, 'work.json'), JSON.stringify({ id: 'w00000000aa', missionId: 'k00000000aa', who: 'engineer', kind: 'code', file: null, slug: 'fix-drag', mode: 'patch', title: 'Fix drag', state: 'ready', version: 1, rulesUsed: [] }));
fs.writeFileSync(path.join(patchJob, 'v1/fix-drag.patch'), 'diff --git a/x b/x\n--- a/x\n+++ b/x\n');
const g = await createGame({ home: h.home, sample: true, quiet: true });
const url = (p) => `http://127.0.0.1:${g.port}${p}${p.includes('?') ? '&' : '?'}k=${g.token}`;
const events = async (r) => [...(await r.text()).matchAll(/event: (.*)\ndata: (.*)/g)].map((m) => ({ event: m[1], data: JSON.parse(m[2]) }));
const post = async (p, b = {}) => { const r = await fetch(url(p), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return r.headers.get('content-type')?.includes('event-stream') ? events(r) : { ...(await r.json()), status: r.status }; };
const ready = async (id) => (await events(await fetch(url(`/api/work/${id}/events`)))).at(-1);
const repo = path.join(g.dir, 'work/calendar'), git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
test.after(async () => { await g.close(); h.done(); });

// What the player has, before anything happens: a checkout, another branch, a remote.
const remote = path.join(h.home, 'remote.git');
execFileSync('git', ['init', '-q', '--bare', remote]); git('remote', 'add', 'origin', remote); git('push', '-q', 'origin', 'main'); git('branch', 'gus/old');
const before = { head: git('rev-parse', 'HEAD'), branch: git('symbolic-ref', '--short', 'HEAD'), file: fs.readFileSync(path.join(repo, 'day-view.js'), 'utf8'), gus: git('rev-parse', 'gus/old'), remote: execFileSync('git', ['-C', remote, 'show-ref'], { encoding: 'utf8' }) };
const untouched = () => {
  assert.equal(git('rev-parse', 'HEAD'), before.head, 'their checkout is where it was'); assert.equal(git('symbolic-ref', '--short', 'HEAD'), before.branch);
  assert.equal(git('status', '--porcelain'), '', 'nothing changed in their folder'); assert.equal(fs.readFileSync(path.join(repo, 'day-view.js'), 'utf8'), before.file);
  assert.equal(git('rev-parse', 'gus/old'), before.gus, 'other branches stay'); assert.equal(execFileSync('git', ['-C', remote, 'show-ref'], { encoding: 'utf8' }), before.remote, 'nothing pushed');
};

// A second repo: a doc there lands as a file in the folder, not on a branch.
const notes = path.join(g.dir, 'work/weekly-update'), ngit = (...a) => execFileSync('git', ['-C', notes, ...a], { encoding: 'utf8' }).trim();
ngit('init', '-q', '-b', 'main'); ngit('add', '-A'); ngit('-c', 'user.name=N', '-c', 'user.email=n@x', 'commit', '-q', '-m', 'sent');
await post('/api/engine', { id: 'claude' });
const scan = await events(await fetch(url('/api/scan'))), read = scan.at(-1).data, asks = JSON.parse(fs.readFileSync(path.join(g.dir, 'asks.json'), 'utf8'));
const byKind = (k) => read.missions.find((m) => m.deliverable.kind === k);

test('the board: at most five missions, every quote typed in the log on that day in that project', () => {
  assert.equal(scan.filter((e) => e.event === 'mission').length, read.missions.length);
  assert.ok(read.missions.length >= 3 && read.missions.length <= 5);
  for (const m of read.missions) {
    const a = asks.find((x) => x.text.includes(m.quote.text));
    assert.ok(a, m.quote.text); assert.equal(a.t, m.quote.t); assert.equal(a.project, m.quote.project); assert.ok(m.quote.chats >= 1);
    assert.ok(m.title.split(' ').length <= 8 && m.why.split(' ').length <= 14); assert.equal(m.brief, undefined, 'the brief stays in the server');
  }
  assert.ok(!read.missions.some((m) => /never typed/.test(m.quote.text)), 'a quote nobody typed is dropped');
  assert.ok(!read.missions.some((m) => m.deliverable.kind === 'code' && m.project.name === 'waitlist'), 'code only where there is a repo');
  assert.deepEqual(byKind('code').project, { name: 'calendar', path: repo, git: true });
  assert.match(byKind('code').lands, /^branch team\/make-the-day-view-drag-work-on-phones in /);
  assert.ok(Object.values(Object.groupBy(read.missions, (m) => m.who)).every((l) => l.length <= 2));
});

test('code: Go says the plan, then works on a branch of its own; a comment makes a rule; Stop takes the card away and deletes nothing', async () => {
  const m = byKind('code'), { workId } = await post(`/api/mission/${m.id}/go`);
  assert.equal((await post(`/api/mission/${m.id}/go`)).status, 409, 'one job per mission');
  const evs = await events(await fetch(url(`/api/work/${workId}/events`))), plan = evs.findIndex((e) => e.event === 'plan');
  assert.equal(evs[plan]?.data.text, 'I will read day-view.js and change the drag.', 'the plan, in one sentence');
  assert.ok(plan < evs.findIndex((e) => e.event === 'say'), 'said before any work'); assert.equal(evs[plan - 1].data.state, 'working', 'while it is working');
  const w = evs.at(-1).data;
  assert.equal(w.plan, 'I will read day-view.js and change the drag.');
  assert.deepEqual(w.suggest, ['Lead with the 9.6%', 'Shorter, for a phone', 'One more'], 'three suggested comments, short, no secret');
  assert.equal(w.landed.kind, 'branch'); assert.match(w.landed.diffStat, /1 file changed/); assert.deepEqual(w.landed.files.map((f) => f.file), ['day-view.js']); assert.match(w.diff, /\+\s+el\.onpointerdown/);
  assert.match(w.url, /\/try\.html$/, 'a change to what a page shows can be tried');
  const tried = await (await fetch(w.url)).text();
  assert.match(tried, /el\.onpointerdown/, 'the page with the changed script inside it'); assert.doesNotMatch(tried, /<script[^>]*\ssrc=/);
  const branch = 'team/make-the-day-view-drag-work-on-phones';
  assert.equal(git('rev-list', '--count', `main..${branch}`), '1'); assert.equal(git('rev-parse', `${branch}~1`), before.head, 'from their HEAD');
  assert.equal(git('log', '-1', '--format=%an', branch), 'Nell', 'author from the repo\'s own settings');
  const job = JSON.parse(fs.readFileSync(path.join(g.dir, 'work', workId, 'work.json'), 'utf8'));
  assert.equal(job.mission.plan, w.plan, 'the plan goes into the brief'); assert.equal(job.planner, undefined);
  untouched();

  const r = await post(`/api/work/${workId}/comment`, { note: w.suggest[1] });
  assert.equal(r.version, 2);
  const memBefore = await (await fetch(url('/api/memory/engineer'))).json();
  assert.deepEqual(memBefore.rules, [], 'a comment is NOT auto-saved as a permanent rule');
  const e2 = await events(await fetch(url(`/api/work/${workId}/events`))), w2 = e2.at(-1).data;
  assert.ok(!e2.some((e) => e.event === 'plan'), 'no second plan'); assert.equal(w2.version, 2);
  assert.deepEqual(w2.rulesUsed, [], 'rulesUsed only cites already-saved rules');
  assert.equal(w2.lastNote, 'Shorter, for a phone');
  assert.deepEqual(w2.proposedRule, { text: 'Shorter, for a phone', everyone: false, saved: false, dismissed: false }, 'reusable feedback comes back as a proposal');
  const saved = await post('/api/rules', { who: 'engineer', text: w2.proposedRule.text, from: w2.title, all: false, workId });
  assert.equal(saved.ok, true); assert.deepEqual(saved.rules.map((x) => x.text), ['Shorter, for a phone']);
  const mem = await (await fetch(url('/api/memory/engineer'))).json();
  assert.deepEqual(mem.rules.map((x) => x.text), ['Shorter, for a phone'], 'explicitly saved proposal becomes a rule Kit keeps');
  const workAfterSave = (await (await fetch(url('/api/work'))).json()).find((x) => x.id === workId);
  assert.equal(workAfterSave.proposedRule.saved, true, 'work marks the proposal saved');
  assert.equal(git('rev-list', '--count', `main..${branch}`), '2'); assert.match(git('show', `${branch}:day-view.js`), /Shorter, for a phone/);
  untouched();

  const tip = git('rev-parse', branch), k = await post(`/api/mission/${m.id}/stop`);
  assert.equal(k.ok, true); assert.ok(k.left.some((x) => x.startsWith(`${branch} in `)), 'Stop says where the work is');
  assert.equal(git('rev-parse', branch), tip, 'and deletes nothing: the branch stays'); assert.ok(fs.existsSync(path.join(g.dir, 'work', workId, 'work.json')));

  // Stopped the moment it starts, while its worktree is still being made: it stops, and nothing is deleted.
  g.works.create(codeJob('bb', 'Race')); await g.works.stop('w00000000bb'); await new Promise((r) => setTimeout(r, 1500)); // whatever was under way has landed
  assert.ok(['failed', 'ready'].includes(g.works.get('w00000000bb').state) && g.works.get('w00000000bb').stopped); assert.ok(fs.existsSync(path.join(g.dir, 'work/w00000000bb')));
  untouched();
  const again = (await events(await fetch(url('/api/scan')))).at(-1).data;
  assert.ok(!again.missions.some((x) => x.id === m.id), 'stopped is off the board for good');
});

const codeJob = (n, title) => ({ id: `k00000000${n}`, who: 'engineer', deliverable: { kind: 'code', file: null }, slug: title.toLowerCase().replace(/ /g, '-'), title, brief: '', why: '', quote: { text: title, t: '' }, project: { name: 'calendar', path: repo, git: true }, lands: '' });
const docJob = (n, title) => ({ id: `k00000000${n}`, who: 'marketer', deliverable: { kind: 'doc', file: `${n}.md` }, slug: title.toLowerCase().replace(/ /g, '-'), title, brief: '', why: '', quote: { text: title, t: '' }, project: { name: 'weekly-update', path: notes, git: true }, lands: '' });

test('delivered work lands in their folder on its own, never over another; Stop deletes none of it', async () => {
  // A doc in a git project: a file in their folder, as it is delivered. No branch, nothing committed, nothing else changed.
  const d = byKind('doc'), sent = fs.readFileSync(path.join(notes, 'sent.md'), 'utf8');
  assert.equal(d.project.git, true); assert.equal(d.lands, `${d.project.path}/weekly-update.md`);
  const { workId: docId } = await post(`/api/mission/${d.id}/go`);
  const dw = (await ready(docId)).data, landed = path.join(notes, 'weekly-update.md');
  assert.deepEqual([dw.landed.kind, dw.landed.file], ['file', 'weekly-update.md']); assert.match(fs.readFileSync(landed, 'utf8'), /^# Save the weekly update/);
  assert.equal(dw.made, 'A doc for save the weekly update as an instruction.', 'the builder\'s one-line "what this is" reaches the reveal');
  assert.equal(ngit('status', '--porcelain'), '?? weekly-update.md', 'only the new file'); assert.equal(ngit('branch', '--list', 'team/*'), '', 'and no branch');
  assert.equal(fs.readFileSync(path.join(notes, 'sent.md'), 'utf8'), sent);
  const k = await post(`/api/mission/${d.id}/stop`);
  assert.ok(k.left.includes(landed), 'Stop says where it is'); assert.ok(fs.existsSync(landed), 'and it stays'); fs.rmSync(landed);

  // A table next to a file of theirs with the same name: it lands beside it. A comment lands the next version beside that.
  const t = byKind('table'), mine = path.join(t.project.path, t.deliverable.file);
  fs.writeFileSync(mine, 'mine\n');
  const { workId } = await post(`/api/mission/${t.id}/go`);
  const w = (await ready(workId)).data, v1 = path.join(t.project.path, 'no-show-recount-2.csv');
  assert.deepEqual([w.landed.kind, w.landed.file], ['file', 'no-show-recount-2.csv']); assert.deepEqual(w.data.columns, ['salon', 'no-shows', 'of bookings']);
  assert.equal(fs.readFileSync(mine, 'utf8'), 'mine\n', 'never over what was there'); assert.match(fs.readFileSync(v1, 'utf8'), /^salon,no-shows/);
  await post(`/api/work/${workId}/comment`, { note: 'Put the row that hurts first.' });
  const w2 = (await ready(workId)).data, v2 = path.join(t.project.path, 'no-show-recount-3.csv');
  assert.equal(w2.landed.file, 'no-show-recount-3.csv'); assert.match(fs.readFileSync(v2, 'utf8'), /row that hurts/);
  // Stop: both versions stay where they landed, edited or not, and it says where.
  fs.appendFileSync(v1, 'my own row,1,1\n');
  const s = await post(`/api/mission/${t.id}/stop`);
  assert.ok(s.left.includes(v1) && s.left.includes(v2), JSON.stringify(s.left));
  assert.match(fs.readFileSync(v1, 'utf8'), /my own row/); assert.match(fs.readFileSync(v2, 'utf8'), /row that hurts/); assert.equal(fs.readFileSync(mine, 'utf8'), 'mine\n');
  fs.rmSync(v1); fs.rmSync(v2); fs.rmSync(mine);
});

test('Comment and Stop sent at once are done one after the other: no new version lands after Stop, and nothing is deleted', async () => {
  const e = g.works.create(docJob('ee', 'Commented or stopped')); await ready(e.id);
  const file = path.join(notes, 'ee.md'); assert.ok(fs.existsSync(file));
  const [c, k] = await Promise.all([post(`/api/work/${e.id}/comment`, { note: 'Shorter.' }), g.works.stop(e.id)]);
  assert.equal(k.ok, true); assert.ok(c.status === 200 || c.status === 404, JSON.stringify(c));
  await new Promise((r) => setTimeout(r, 600));
  assert.ok(fs.existsSync(file)); assert.ok(!fs.readdirSync(notes).some((f) => /^ee-\d\.md$/.test(f)), 'no second version landed');
  assert.equal((await post(`/api/work/${e.id}/comment`, { note: 'Again.' })).status, 404, 'a stopped card takes no comment');
  fs.rmSync(file);
});

test('an attempt that is stopped leaves its worktree exactly as it was, and Stop says where', async () => {
  const w = g.works.create(codeJob('dd', 'A slow one')), branch = 'team/a-slow-one';
  for (let i = 0; i < 100 && !(w.state === 'working' && w.tree); i++) await new Promise((r) => setTimeout(r, 50));
  const tree = w.tree.workTree;
  fs.writeFileSync(path.join(tree, 'half.md'), 'half done\n'); fs.appendFileSync(path.join(tree, 'day-view.js'), '// mine\n'); // what it (or they) had done so far
  const k = await g.works.stop(w.id);
  assert.equal(k.ok, true); assert.ok(k.left.some((x) => /tree-1-/.test(x)), 'Stop says it is still there');
  assert.equal(fs.readFileSync(path.join(tree, 'half.md'), 'utf8'), 'half done\n'); assert.match(fs.readFileSync(path.join(tree, 'day-view.js'), 'utf8'), /mine/); assert.match(git('worktree', 'list'), /tree-1-/);
  assert.ok(fs.existsSync(path.join(g.dir, 'work', w.id, 'work.json')), 'the job stays'); assert.ok(git('rev-parse', branch), 'and its branch');
  untouched();
});

test('never under somebody: a comment on a branch they have checked out, or a branch checked out while it works, is refused and nothing is lost', async () => {
  const w = g.works.create(codeJob('a1', 'Checked out')), branch = 'team/checked-out';
  await ready(w.id);
  const theirs = path.join(h.home, 'their-checkout'); git('worktree', 'add', '-q', theirs, branch); const tip = git('rev-parse', branch);
  const r = await post(`/api/work/${w.id}/comment`, { note: 'Again.' });
  assert.equal(r.status, 409); assert.match(r.error, /Switch away from team\/checked-out first/); assert.equal(git('rev-parse', branch), tip);
  git('worktree', 'remove', theirs);
  // They check it out while a new attempt works: its commit is not published, and it is kept, with its worktree, under a ref.
  const v = g.works.create(codeJob('b2', 'Published late')), b2 = 'team/published-late';
  for (let i = 0; i < 200 && !v.tree; i++) await new Promise((x) => setTimeout(x, 10));
  const tree = v.tree.workTree, other = path.join(h.home, 'their-checkout-2'); git('worktree', 'add', '-q', other, b2); const base = git('rev-parse', b2);
  const end = (await ready(v.id)).data;
  assert.equal(end.state, 'failed'); assert.match(end.error, /Switch away from team\/published-late first/); assert.equal(git('rev-parse', b2), base, 'their branch did not move');
  const listed = (await (await fetch(url('/api/work'))).json()).find((x) => x.id === v.id).left, ref = listed.find((x) => x.startsWith('refs/team-recover/'));
  assert.ok(fs.existsSync(tree), 'the worktree stays'); assert.ok(ref, JSON.stringify(listed)); assert.match(git('show', `${ref}:day-view.js`), /onpointerdown/, 'the finished commit is kept under a ref');
  git('worktree', 'remove', other);
  untouched();
});

test('a Gemini code job from an earlier day shows its patch', async () => {
  const w = (await (await fetch(url('/api/work'))).json()).find((x) => x.id === 'w00000000aa');
  assert.match(w.diff, /^diff --git/);
});

test('a new reading keeps work that was started on the board, until it is stopped', async () => {
  const p = byKind('film');
  const { workId } = await post(`/api/mission/${p.id}/go`); await ready(workId);
  const again = (await events(await fetch(url('/api/scan?fresh=1')))).at(-1).data;
  assert.equal(again.missions.filter((m) => m.id === p.id && m.workId === workId).length, 1, 'still on the board, once');
  assert.equal(again.missions.filter((m) => m.quote.text === p.quote.text).length, 1, 'and not read again as a new one');
  assert.equal((await post(`/api/mission/${p.id}/stop`)).ok, true, 'so it can still be stopped');
});

test('a card started while a new reading runs is on the board that reading puts up', async () => {
  const p = (await post('/api/talk', { who: 'expert', text: 'write up what the groomers really said' })).find((e) => e.event === 'mission').data; // a card on the board, not started
  const res = await fetch(url('/api/scan?fresh=1')), reader = res.body.getReader(), dec = new TextDecoder();
  let text = '', started = null;
  for (let r; !(r = await reader.read()).done;) { text += dec.decode(r.value, { stream: true }); if (!started && /event: reading\n/.test(text)) started = post(`/api/mission/${p.id}/go`); }
  const { workId } = await started, done = [...text.matchAll(/event: (.*)\ndata: (.*)/g)].at(-1);
  assert.ok(workId, 'started from the old board while the new one was read');
  assert.equal(done[1], 'done'); assert.ok(JSON.parse(done[2]).missions.some((m) => m.id === p.id && m.workId === workId), 'and still on the board after it');
  assert.ok((await events(await fetch(url('/api/scan')))).at(-1).data.missions.some((m) => m.id === p.id), 'also when the page is opened again');
  await ready(workId);
});

test('the ending: a line from each teammate who worked, the rest quiet, and the skills; never their instructions file from the sample', async () => {
  const e = await (await fetch(url('/api/ending'))).json();
  assert.equal(e.lines.length, 6); assert.ok(e.lines.some((l) => l.text), 'who worked speaks'); assert.ok(e.lines.some((l) => !l.text), 'who did nothing stays quiet');
  const w = await post('/api/ending');
  assert.equal(w.paths.length, 6); assert.ok(w.paths.every((p) => p.startsWith(h.home) && p.endsWith('SKILL.md')));
  assert.ok(!fs.existsSync(path.join(h.home, '.claude/CLAUDE.md')));
});

test('talking: an answer in their voice, and what they are asked to do is a mission on the board', async () => {
  const small = await post('/api/talk', { who: 'expert', text: 'how are you' });
  assert.ok(small.some((e) => e.event === 'delta')); assert.ok(!small.some((e) => e.event === 'mission'), 'small talk is no mission');
  const r = await post('/api/talk', { who: 'expert', text: 'write up what the groomers really said' });
  const m = r.find((e) => e.event === 'mission').data;
  assert.equal(m.who, 'expert'); assert.equal(m.from, 'talk'); assert.equal(m.quote.text, 'write up what the groomers really said');
  assert.equal(m.quote.session, null, 'said here, so not in a chat'); assert.match(m.lands, /what-groomers-said\.md$/);
  assert.ok(!r.find((e) => e.event === 'delta').data.text.includes('MISSION'), 'the mission line is never spoken');
  const board = (await events(await fetch(url('/api/scan')))).at(-1).data.missions;
  assert.ok(board.some((x) => x.id === m.id), 'on the board, to Go or Stop');
});

test('the viewer: their chats from the files, searched, each quote on the board opens at its own turn', async () => {
  assert.equal((await fetch(`http://127.0.0.1:${g.port}/api/sessions`)).status, 403, 'same token');
  const { sessions, read: r } = await (await fetch(url('/api/sessions'))).json();
  assert.equal(r, true); assert.ok(sessions.length >= 40);
  assert.ok(sessions.every((s, i) => /^s[0-9a-f]{12}$/.test(s.id) && s.typed >= 1 && s.title && (!i || sessions[i - 1].end >= s.end)), 'newest first');
  const found = (await (await fetch(url('/api/sessions?q=no%20shows'))).json()).sessions;
  assert.ok(found.length >= 2 && found.every((s) => s.hits.length && s.hits.every((h) => /no shows/i.test(h.text))));
  for (const m of read.missions) {
    const v = await (await fetch(url(`/api/sessions/${m.quote.session}`))).json();
    const turn = v.turns.find((t) => t.n === m.quote.turn);
    assert.ok(turn.you.includes(m.quote.text), 'the quote is in the turn it points at'); assert.equal(turn.t, m.quote.t);
  }
  const deposits = sessions.find((s) => /^heres the bookings export/.test(s.title));
  const v = await (await fetch(url(`/api/sessions/${deposits.id}`))).json();
  assert.ok(v.turns.some((t) => /31%/.test(t.ai)), 'what the AI said'); assert.ok(v.turns.every((t, i) => t.n === i + 1 && Array.isArray(t.tools)));
  const codex = sessions.find((s) => s.engine === 'codex'), cv = await (await fetch(url(`/api/sessions/${codex.id}`))).json();
  assert.ok(cv.turns.some((t) => t.ai || t.tools.length), 'Codex chats too');
  assert.equal((await fetch(url('/api/sessions/s000000000000'))).status, 404);
});
