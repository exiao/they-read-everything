// The whole loop through the real server, with a stand-in for the AI (stub/claude): board, plan, go, redo, keep, kill, ending.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fakeHome } from './helper.mjs';

process.env.PATH = `${path.join(import.meta.dirname, 'stub')}${path.delimiter}${process.env.PATH}`; // read once, when engines.mjs loads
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

// A second repo, for a doc that lands on a branch.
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

test('code: plan, go, a branch of its own; redo makes a rule; kill takes branch and worktree away', async () => {
  const m = byKind('code'), plan = await post(`/api/mission/${m.id}/plan`);
  const qs = plan.find((e) => e.event === 'questions').data;
  assert.equal(qs.length, 1, 'at most one question'); assert.ok(qs.every((q) => q.options.length >= 2 && q.options.length <= 3));
  assert.equal(plan.at(-1).data.plan, 'I will read day-view.js and change the drag.');
  const { workId } = await post(`/api/mission/${m.id}/go`, { answers: { q1: 'Both', q2: 'Yes', q9: 'not asked' } });
  assert.equal((await post(`/api/mission/${m.id}/go`, {})).status, 409, 'one job per mission');
  const w = (await ready(workId)).data;
  assert.equal(w.landed.kind, 'branch'); assert.match(w.landed.diffStat, /1 file changed/); assert.match(w.diff, /\+\s+el\.onpointerdown/);
  assert.match(w.url, /\/try\.html$/, 'a change to what a page shows can be tried');
  const tried = await (await fetch(w.url)).text();
  assert.match(tried, /el\.onpointerdown/, 'the page with the changed script inside it'); assert.doesNotMatch(tried, /<script[^>]*\ssrc=/);
  const branch = 'team/make-the-day-view-drag-work-on-phones';
  assert.equal(git('rev-list', '--count', `main..${branch}`), '1'); assert.equal(git('rev-parse', `${branch}~1`), before.head, 'from their HEAD');
  assert.equal(git('log', '-1', '--format=%an', branch), 'Nell', 'author from the repo\'s own settings');
  const job = JSON.parse(fs.readFileSync(path.join(g.dir, 'work', workId, 'work.json'), 'utf8'));
  assert.match(job.mission.answers['Which phone first?'], /^Both$/); assert.equal(Object.keys(job.mission.answers).length, 1, 'only answers to questions that were asked');
  untouched();

  const r = await post(`/api/work/${workId}/redo`, { note: 'Phones first, always.' });
  assert.equal(r.version, 2);
  const mem = await (await fetch(url('/api/memory/engineer'))).json();
  assert.deepEqual(mem.rules.map((x) => x.text), ['Phones first, always.'], 'the note is a rule Kit keeps');
  const w2 = (await ready(workId)).data;
  assert.equal(w2.version, 2); assert.deepEqual(w2.rulesUsed, ['Phones first, always.'], 'and is seen to use, as the rule it keeps');
  assert.equal(git('rev-list', '--count', `main..${branch}`), '2'); assert.match(git('show', `${branch}:day-view.js`), /Phones first, always\./);
  untouched();

  assert.equal((await post(`/api/work/${workId}/kill`)).ok, true);
  assert.throws(() => git('show-ref', '--verify', `refs/heads/${branch}`), 'the branch is gone');
  assert.equal(git('worktree', 'list').split('\n').length, 1, 'the worktree is gone'); assert.ok(!fs.existsSync(path.join(g.dir, 'work', workId)));

  // Killed the moment it starts, while its worktree is still being made: nothing of it stays.
  const race = { id: 'k00000000bb', who: 'engineer', deliverable: { kind: 'code', file: null }, slug: 'race', title: 'Race', brief: '', why: '', quote: { text: 'x', t: '' }, project: { name: 'calendar', path: repo, git: true }, lands: '' };
  g.works.create(race); await g.works.kill('w00000000bb'); await new Promise((r) => setTimeout(r, 1500)); // whatever was under way has landed
  assert.throws(() => git('show-ref', '--verify', 'refs/heads/team/race'), 'its branch is gone'); assert.ok(!fs.existsSync(path.join(g.dir, 'work/w00000000bb')));
  untouched();
  untouched();
  const again = (await events(await fetch(url('/api/scan')))).at(-1).data;
  assert.ok(!again.missions.some((x) => x.id === m.id), 'killed is off the board for good');
});

test('Keep: a branch stays and its worktree goes; a file goes in their folder and never over another', async () => {
  const d = byKind('doc');
  assert.equal((await post(`/api/mission/${d.id}/go`, {})).status, 409, 'no Go before the plan');
  await post(`/api/mission/${d.id}/plan`);
  const { workId: docId } = await post(`/api/mission/${d.id}/go`, {});
  assert.equal(d.project.git, true); assert.match(d.lands, /^weekly-update\.md on branch team\//);
  const dw = (await ready(docId)).data;
  assert.equal(dw.landed.kind, 'branch'); assert.match(dw.text, /^# Save the weekly update/);
  assert.equal(ngit('worktree', 'list').split('\n').length, 1, 'its work is on the branch, and the attempt\'s worktree is gone, so they can check the branch out');
  const dk = await post(`/api/work/${docId}/keep`);
  assert.equal(dk.kept, true); assert.equal(ngit('worktree', 'list').split('\n').length, 1);
  assert.match(ngit('show', `${dw.landed.where.split(' ')[0]}:weekly-update.md`), /^# Save the weekly update/, 'and the branch stays');
  assert.equal(ngit('status', '--porcelain'), ''); assert.equal(ngit('symbolic-ref', '--short', 'HEAD'), 'main');
  assert.equal((await post(`/api/work/${docId}/kill`)).status, 409, 'kept work is not killed');
  // They work on the kept branch, then send it back and kill it: their commit keeps the branch.
  const db = dw.landed.where.split(' ')[0];
  ngit('checkout', '-q', db); ngit('-c', 'user.name=N', '-c', 'user.email=n@x', 'commit', '-q', '--allow-empty', '-m', 'mine'); const theirs = ngit('rev-parse', 'HEAD'); ngit('checkout', '-q', 'main');
  await post(`/api/work/${docId}/redo`, { note: 'Shorter.' }); await ready(docId);
  assert.equal((await post(`/api/work/${docId}/kill`)).ok, true);
  assert.equal(ngit('merge-base', '--is-ancestor', theirs, db), '', 'a branch with a commit of theirs on it stays');

  const t = byKind('table'), mine = path.join(t.project.path, t.deliverable.file);
  fs.writeFileSync(mine, 'mine\n');
  await post(`/api/mission/${t.id}/plan`);
  const { workId } = await post(`/api/mission/${t.id}/go`, {});
  const w = (await ready(workId)).data;
  assert.equal(w.landed.kind, 'local'); assert.deepEqual(w.data.columns, ['salon', 'no-shows', 'of bookings']);
  const k = await post(`/api/work/${workId}/keep`);
  assert.equal(k.landed.kind, 'file'); assert.ok(k.landed.where.endsWith('no-show-recount-2.csv'), k.landed.where);
  assert.equal(fs.readFileSync(mine, 'utf8'), 'mine\n', 'never over what was there');
  assert.match(fs.readFileSync(path.join(t.project.path, 'no-show-recount-2.csv'), 'utf8'), /^salon,no-shows/);
  assert.equal((await post(`/api/work/${workId}/keep`)).landed.where, k.landed.where, 'keeping twice copies once');
});

const job = (n, title) => ({ id: `k00000000${n}`, who: 'marketer', deliverable: { kind: 'doc', file: `${n}.md` }, slug: title.toLowerCase().replace(/ /g, '-'), title, brief: '', why: '', quote: { text: title, t: '' }, project: { name: 'weekly-update', path: notes, git: true }, lands: '' });

test('a version once kept stays: Redo after Keep, then Kill, leaves its branch and commit', async () => {
  const w = g.works.create(job('cc', 'Kept then redone')), branch = 'team/kept-then-redone';
  await ready(w.id); const v1 = g.works.get(w.id).repo.commits[0];
  assert.equal((await post(`/api/work/${w.id}/keep`)).kept, true);
  assert.equal((await post(`/api/work/${w.id}/redo`, { note: 'Shorter.' })).version, 2); await ready(w.id);
  const k = await post(`/api/work/${w.id}/kill`); assert.equal(k.ok, true, 'the second version is not kept, so it can be killed');
  assert.equal(ngit('merge-base', '--is-ancestor', v1, branch), '', 'and the kept version stays on its branch');
  // Keep and Kill sent at once are done one after the other: what is said to be kept is never gone.
  const e = g.works.create(job('ee', 'Kept or killed')); await ready(e.id);
  const [kept, killed] = await Promise.all([post(`/api/work/${e.id}/keep`), post(`/api/work/${e.id}/kill`)]);
  const there = (() => { try { return !!ngit('show-ref', '--verify', 'refs/heads/team/kept-or-killed'); } catch { return false; } })();
  if (kept.kept) { assert.equal(killed.status, 409); assert.ok(there, 'kept, so its branch is there'); } else { assert.equal(killed.ok, true); assert.ok(!there); }
});

test('an attempt that is stopped leaves its worktree exactly as it was, the card says where, and Kill leaves it too', async () => {
  const w = g.works.create(job('dd', 'A slow one')), branch = 'team/a-slow-one';
  for (let i = 0; i < 100 && !(w.state === 'working' && w.tree); i++) await new Promise((r) => setTimeout(r, 50));
  const tree = w.tree.workTree;
  fs.writeFileSync(path.join(tree, 'half.md'), 'half done\n'); fs.appendFileSync(path.join(tree, 'x.md'), 'mine\n'); // what it (or they) had done so far
  await post(`/api/work/${w.id}/stop`); const end = await ready(w.id);
  assert.equal(end.data.state, 'failed'); assert.ok(end.data.error.includes(path.basename(tree)), end.data.error);
  assert.equal(fs.readFileSync(path.join(tree, 'half.md'), 'utf8'), 'half done\n'); assert.match(fs.readFileSync(path.join(tree, 'x.md'), 'utf8'), /mine/);
  assert.match((await (await fetch(url('/api/work'))).json()).find((x) => x.id === w.id).left[0], /tree-1-/);
  const k = await post(`/api/work/${w.id}/kill`);
  assert.equal(k.ok, true); assert.match(k.left[0], /tree-1-/, 'Kill says it is still there');
  assert.equal(fs.readFileSync(path.join(tree, 'half.md'), 'utf8'), 'half done\n'); assert.match(ngit('worktree', 'list'), /tree-1-/);
  assert.ok(!fs.existsSync(path.join(g.dir, 'work', w.id, 'work.json')), 'the job itself is gone');
  assert.throws(() => ngit('show-ref', '--verify', `refs/heads/${branch}`), 'and its branch, which had nothing on it');
});

test('never under somebody: Redo on a branch they have checked out, or a branch checked out while it works, is refused and nothing is lost', async () => {
  const w = g.works.create(job('a1', 'Checked out')), branch = 'team/checked-out';
  await ready(w.id); await post(`/api/work/${w.id}/keep`);
  const theirs = path.join(h.home, 'their-checkout'); ngit('worktree', 'add', '-q', theirs, branch); const tip = ngit('rev-parse', branch);
  const r = await post(`/api/work/${w.id}/redo`, { note: 'Again.' });
  assert.equal(r.status, 409); assert.match(r.error, /Switch away from team\/checked-out first/); assert.equal(ngit('rev-parse', branch), tip);
  ngit('worktree', 'remove', theirs);
  // They check it out while a new attempt works: its commit is not published, and it is kept, with its worktree, under a ref.
  const v = g.works.create(job('b2', 'Published late')), b2 = 'team/published-late';
  for (let i = 0; i < 200 && !v.tree; i++) await new Promise((x) => setTimeout(x, 10));
  const tree = v.tree.workTree, other = path.join(h.home, 'their-checkout-2'); ngit('worktree', 'add', '-q', other, b2); const base = ngit('rev-parse', b2);
  const end = (await ready(v.id)).data;
  assert.equal(end.state, 'failed'); assert.match(end.error, /Switch away from team\/published-late first/); assert.equal(ngit('rev-parse', b2), base, 'their branch did not move');
  const listed = (await (await fetch(url('/api/work'))).json()).find((x) => x.id === v.id).left, ref = listed.find((x) => x.startsWith('refs/team-recover/'));
  assert.ok(fs.existsSync(tree), 'the worktree stays'); assert.ok(ref, JSON.stringify(listed)); assert.match(ngit('show', `${ref}:b2.md`), /Published late/, 'the finished commit is kept under a ref');
  ngit('worktree', 'remove', other);
});

test('Save a copy of a Gemini code job: its patch file', async () => {
  const r = await fetch(url('/api/work/w00000000aa/copy'));
  assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition'), /fix-drag\.patch/); assert.match(await r.text(), /^diff --git/);
});

test('a new reading keeps work that was started and not judged yet on the board', async () => {
  const p = byKind('film'); await post(`/api/mission/${p.id}/plan`);
  const { workId } = await post(`/api/mission/${p.id}/go`, {}); await ready(workId);
  const again = (await events(await fetch(url('/api/scan?fresh=1')))).at(-1).data;
  assert.equal(again.missions.filter((m) => m.id === p.id && m.workId === workId).length, 1, 'still on the board, once');
  assert.equal(again.missions.filter((m) => m.quote.text === p.quote.text).length, 1, 'and not read again as a new one');
  assert.equal((await post(`/api/mission/${p.id}/kill`)).ok, true, 'so it can still be killed');
});

test('a card started while a new reading runs is on the board that reading puts up', async () => {
  const p = (await events(await fetch(url('/api/scan')))).at(-1).data.missions.find((m) => !m.workId);
  await post(`/api/mission/${p.id}/plan`);
  const res = await fetch(url('/api/scan?fresh=1')), reader = res.body.getReader(), dec = new TextDecoder();
  let text = '', started = null;
  for (let r; !(r = await reader.read()).done;) { text += dec.decode(r.value, { stream: true }); if (!started && /event: reading\n/.test(text)) started = post(`/api/mission/${p.id}/go`, {}); }
  const { workId } = await started, done = [...text.matchAll(/event: (.*)\ndata: (.*)/g)].at(-1);
  assert.ok(workId, 'started from the old board while the new one was read');
  assert.equal(done[1], 'done'); assert.ok(JSON.parse(done[2]).missions.some((m) => m.id === p.id && m.workId === workId), 'and still on the board after it');
  assert.ok((await events(await fetch(url('/api/scan')))).at(-1).data.missions.some((m) => m.id === p.id), 'also when the page is opened again');
  await ready(workId);
});

test('the ending: one line each, and the skills; never their instructions file from the sample', async () => {
  const e = await (await fetch(url('/api/ending'))).json();
  assert.equal(e.lines.length, 6); assert.ok(e.lines.every((l) => l.text));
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
  assert.ok(board.some((x) => x.id === m.id), 'on the board, to Kick off or Kill');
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
