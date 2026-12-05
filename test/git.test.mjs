// The game's branches and attempt worktrees against scratch repos: nothing the player has is ever lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { addBranch, addAttempt, advance, commitAll, changesIn, removeWorktree } from '../server/git.mjs';
import { createWorkshop } from '../server/make.mjs';
import { createStore } from '../server/memory.mjs';
import { fakeHome } from './helper.mjs';

const ID = 'w0123456789';
const setup = async (slug) => {
  const h = fakeHome(), repo = path.join(h.home, 'repo'), git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  fs.mkdirSync(repo); git('init', '-q', '-b', 'main'); fs.writeFileSync(path.join(repo, 'a.txt'), 'a\n'); fs.writeFileSync(path.join(repo, '.gitignore'), '*.local\n');
  git('add', '-A'); git('-c', 'user.name=P', '-c', 'user.email=p@x', 'commit', '-q', '-m', 'first');
  const b = await addBranch(repo, slug), t = await addAttempt(repo, path.join(h.home, `.ambition-team/work/${ID}/tree-1-a`), b.branch);
  fs.writeFileSync(path.join(t.workTree, 'b.txt'), 'the game\n');
  const c = await commitAll(t, 'the game made b'); await advance(repo, b.branch, c, t.from);
  return { h, repo, git, b: { ...b, commits: [c] }, t };
};
const has = (git, branch) => { try { git('show-ref', '--verify', '-q', `refs/heads/${branch}`); return true; } catch { return false; } };

test('the game never checks its branch out; an attempt is a detached worktree, and the branch moves only from where it began', async () => {
  const { h, repo, git, b, t } = await setup('first');
  assert.equal(git('symbolic-ref', '--short', 'HEAD'), 'main'); assert.doesNotMatch(git('worktree', 'list', '--porcelain'), new RegExp(`branch refs/heads/${b.branch}`));
  assert.equal(git('rev-parse', b.branch), b.commits[0]);
  const t2 = await addAttempt(repo, path.join(h.home, `.ambition-team/work/${ID}/tree-2-a`), b.branch);
  git('branch', '-f', b.branch, 'main'); // they move it meanwhile
  fs.writeFileSync(path.join(t2.workTree, 'c.txt'), 'x\n'); const c2 = await commitAll(t2, 'again');
  await assert.rejects(advance(repo, b.branch, c2, t2.from)); assert.equal(git('rev-parse', b.branch), git('rev-parse', 'main'), 'theirs stays');
  assert.equal(await removeWorktree(repo, t), true); h.done();
});

test('a worktree with anything but its last commit in it is never removed: changed, new, staged or ignored files', async () => {
  for (const [what, edit] of [['changed', (d) => fs.appendFileSync(path.join(d, 'a.txt'), 'theirs\n')], ['new', (d) => fs.writeFileSync(path.join(d, 'notes.md'), 'theirs\n')], ['ignored', (d) => fs.writeFileSync(path.join(d, 'db.local'), 'theirs\n')], ['staged', (d) => { fs.writeFileSync(path.join(d, 'st.md'), 'theirs\n'); execFileSync('git', ['-C', d, 'add', 'st.md']); }]]) {
    const { h, repo, git, t } = await setup(`x-${what}`);
    edit(t.workTree);
    assert.equal(await removeWorktree(repo, t), false, what);
    assert.ok(fs.existsSync(t.workTree), `${what}: the worktree stays`); assert.match(git('worktree', 'list'), /tree-1-a/);
    h.done();
  }
});

test('status is read NUL-separated: odd names and the first line keep every character', async () => {
  const { h, t } = await setup('names');
  fs.appendFileSync(path.join(t.workTree, 'b.txt'), 'more\n'); // " M b.txt": a leading space that a trim would eat
  fs.mkdirSync(path.join(t.workTree, 'site')); fs.writeFileSync(path.join(t.workTree, 'site/in dex "x".html'), '<p>');
  assert.deepEqual((await changesIn(t)).sort(), ['b.txt', 'site/in dex "x".html']);
  h.done();
});

test('after a restart an interrupted attempt is left exactly as it was, staged changes too', async () => {
  const { h, repo, git, b } = await setup('restart');
  const dir = path.join(h.home, '.ambition-team'), t = await addAttempt(repo, path.join(dir, `work/${ID}/tree-2-a`), b.branch);
  fs.writeFileSync(path.join(t.workTree, 'b.txt'), 'staged\n'); execFileSync('git', ['-C', t.workTree, 'add', 'b.txt']); fs.writeFileSync(path.join(t.workTree, 'b.txt'), 'edited after\n');
  const job = { id: ID, who: 'engineer', kind: 'code', mode: 'repo', slug: 'restart', title: 'Restart', state: 'working', version: 2, repo: b, tree: t, good: { state: 'ready', version: 1 }, project: { name: 'repo', path: repo, git: true } };
  fs.writeFileSync(path.join(dir, `work/${ID}/work.json`), JSON.stringify(job));
  const works = createWorkshop({ dir, cast: null, store: createStore(dir), context: () => ({}), madeUrl: () => '', engineNow: () => 'claude' });
  await new Promise((r) => setTimeout(r, 300));
  const w = works.get(ID), v = works.view(w);
  assert.equal(execFileSync('git', ['-C', t.workTree, 'diff', '--cached', '--', 'b.txt'], { encoding: 'utf8' }).includes('+staged'), true, 'what was staged is still staged');
  assert.equal(fs.readFileSync(path.join(t.workTree, 'b.txt'), 'utf8'), 'edited after\n');
  assert.deepEqual(v.left.length, 1); assert.match(v.left[0], /tree-2-a$/); assert.equal(w.state, 'ready');
  assert.match(git('worktree', 'list'), /tree-2-a/);
  h.done();
});

test('Stop deletes nothing: not the branch, not an old checkout, not a worktree, not the delivered files, not the job folder', async () => {
  const { h, repo, git, b } = await setup('legacy');
  const dir = path.join(h.home, '.ambition-team'), jobDir = path.join(dir, `work/${ID}`), store = createStore(dir), folder = path.join(h.home, 'project');
  const old = path.join(jobDir, 'repo'), clean = path.join(jobDir, 'tree-9-z');
  git('worktree', 'add', '-q', '--detach', old, b.branch); fs.writeFileSync(path.join(old, 'mine.md'), 'mine\n');
  git('worktree', 'add', '-q', '--detach', clean, b.branch);
  fs.mkdirSync(path.join(jobDir, 'v1'), { recursive: true }); fs.writeFileSync(path.join(jobDir, 'v1/page.html'), '<p>');
  fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'plan.md'), 'as written\n'); fs.writeFileSync(path.join(folder, 'plan-2.md'), 'as written, then edited\n');
  fs.writeFileSync(path.join(jobDir, 'work.json'), JSON.stringify({ id: ID, who: 'engineer', kind: 'code', mode: 'repo', slug: 'legacy', title: 'Legacy', state: 'ready', version: 2, repo: b, landedAt: [path.join(folder, 'plan.md'), path.join(folder, 'plan-2.md')], project: { name: 'repo', path: repo, git: true } }));
  const works = createWorkshop({ dir, cast: null, store, context: () => ({}), madeUrl: () => '', engineNow: () => 'claude' });
  const r = await works.stop(ID);
  assert.equal(git('rev-parse', b.branch), b.commits[0], 'the branch stays where it was');
  for (const f of [path.join(old, 'mine.md'), clean, path.join(jobDir, 'v1/page.html'), path.join(jobDir, 'work.json'), path.join(folder, 'plan.md'), path.join(folder, 'plan-2.md')]) assert.ok(fs.existsSync(f), f);
  assert.match(git('worktree', 'list'), /tree-9-z/);
  assert.ok(r.left.includes(path.join(folder, 'plan.md')) && r.left.includes(path.join(folder, 'plan-2.md')), 'and says where the work is'); assert.ok(r.left.some((x) => x.startsWith('team/legacy in ')));
  assert.deepEqual((await works.stop(ID)).left, r.left, 'twice is the same'); assert.equal(works.get(ID).stopped, true);
  h.done();
});

test('the branch never moves through a symbolic ref: a team/ name that points at their branch is refused, and theirs stays', async () => {
  const h = fakeHome(), repo = path.join(h.home, 'aliased'), g = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
  fs.mkdirSync(repo); g('init', '-q', '-b', 'main'); g('-c', 'user.email=a@b', '-c', 'user.name=a', 'commit', '-q', '--allow-empty', '-m', 'base');
  const base = g('rev-parse', 'main'); g('-c', 'user.email=a@b', '-c', 'user.name=a', 'commit', '-q', '--allow-empty', '-m', 'the game'); const made = g('rev-parse', 'HEAD'); g('reset', '-q', '--hard', base);
  g('symbolic-ref', 'refs/heads/team/alias', 'refs/heads/main');
  await assert.rejects(advance(repo, 'team/alias', made, base), /points at another branch/);
  assert.equal(g('rev-parse', 'main'), base, 'their branch did not move'); assert.equal(g('symbolic-ref', 'refs/heads/team/alias'), 'refs/heads/main');
  h.done();
});
