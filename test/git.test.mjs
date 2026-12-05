// The game's branches and attempt worktrees against scratch repos: nothing the player has is ever lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { addBranch, addAttempt, advance, commitAll, changesIn, removeWorktree, dropBranch } from '../server/git.mjs';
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

test('Kill deletes only as git branch -D does: never a branch checked out anywhere, or in the middle of a rebase', async () => {
  const { h, repo, git, b, t } = await setup('in-use');
  await removeWorktree(repo, t);
  const theirs = path.join(h.home, 'theirs'); git('worktree', 'add', '-q', theirs, b.branch);
  await dropBranch(repo, b); assert.ok(has(git, b.branch), 'checked out in their worktree');
  // Mid-rebase: the worktree's HEAD is detached, and git still knows whose branch it is.
  fs.writeFileSync(path.join(repo, 'b.txt'), 'main says\n'); git('add', '-A'); git('-c', 'user.name=P', '-c', 'user.email=p@x', 'commit', '-q', '-m', 'conflict');
  try { execFileSync('git', ['-C', theirs, '-c', 'user.name=P', '-c', 'user.email=p@x', 'rebase', 'main'], { stdio: 'ignore' }); } catch { /* stops on the conflict */ }
  assert.throws(() => execFileSync('git', ['-C', theirs, 'symbolic-ref', '-q', 'HEAD'], { stdio: 'ignore' }), 'detached while it rebases');
  await dropBranch(repo, b); assert.ok(has(git, b.branch), 'in the middle of a rebase');
  execFileSync('git', ['-C', theirs, 'rebase', '--abort']); git('worktree', 'remove', theirs);
  await dropBranch(repo, { ...b, kept: true }); assert.ok(has(git, b.branch), 'kept once, kept');
  await dropBranch(repo, b); assert.ok(!has(git, b.branch), 'in use nowhere, only the game\'s commits: gone');
  h.done();
});

test('after a restart an interrupted attempt is left exactly as it was, staged changes too; a job kept before the marker stays kept', async () => {
  const { h, repo, git, b } = await setup('restart');
  const dir = path.join(h.home, '.ambition-team'), t = await addAttempt(repo, path.join(dir, `work/${ID}/tree-2-a`), b.branch);
  fs.writeFileSync(path.join(t.workTree, 'b.txt'), 'staged\n'); execFileSync('git', ['-C', t.workTree, 'add', 'b.txt']); fs.writeFileSync(path.join(t.workTree, 'b.txt'), 'edited after\n');
  const job = { id: ID, who: 'engineer', kind: 'code', mode: 'repo', slug: 'restart', title: 'Restart', state: 'working', version: 2, repo: b, tree: t, kept: false, good: { state: 'ready', version: 1, kept: true }, project: { name: 'repo', path: repo, git: true } };
  fs.writeFileSync(path.join(dir, `work/${ID}/work.json`), JSON.stringify(job));
  const works = createWorkshop({ dir, cast: null, store: createStore(dir), context: () => ({}), madeUrl: () => '', engineNow: () => 'claude' });
  await new Promise((r) => setTimeout(r, 300));
  const w = works.get(ID), v = works.view(w);
  assert.equal(execFileSync('git', ['-C', t.workTree, 'diff', '--cached', '--', 'b.txt'], { encoding: 'utf8' }).includes('+staged'), true, 'what was staged is still staged');
  assert.equal(fs.readFileSync(path.join(t.workTree, 'b.txt'), 'utf8'), 'edited after\n');
  assert.deepEqual(v.left.length, 1); assert.match(v.left[0], /tree-2-a$/); assert.equal(w.repo.kept, true, 'kept by v1 before the marker existed');
  assert.match(git('worktree', 'list'), /tree-2-a/);
  h.done();
});

test('Kill never deletes by hand a folder that is or holds a git checkout: the old work/<id>/repo, or a .git deeper in', async () => {
  const { h, repo, git, b } = await setup('legacy');
  const dir = path.join(h.home, '.ambition-team'), jobDir = path.join(dir, `work/${ID}`), store = createStore(dir);
  const old = path.join(jobDir, 'repo'), clean = path.join(jobDir, 'tree-9-z');
  git('worktree', 'add', '-q', '--detach', old, b.branch); fs.writeFileSync(path.join(old, 'mine.md'), 'mine\n'); // from before: dirty
  git('worktree', 'add', '-q', '--detach', clean, b.branch); // a clean one goes
  fs.mkdirSync(path.join(jobDir, 'v1/sub/.git'), { recursive: true }); fs.writeFileSync(path.join(jobDir, 'v1/page.html'), '<p>');
  fs.writeFileSync(path.join(jobDir, 'work.json'), JSON.stringify({ id: ID, who: 'engineer', kind: 'code', mode: 'repo', slug: 'legacy', title: 'Legacy', state: 'ready', version: 1, repo: b, kept: false, project: { name: 'repo', path: repo, git: true } }));
  const works = createWorkshop({ dir, cast: null, store, context: () => ({}), madeUrl: () => '', engineNow: () => 'claude' });
  const r = await works.kill(ID);
  assert.equal(fs.readFileSync(path.join(old, 'mine.md'), 'utf8'), 'mine\n', 'the old dirty checkout stays'); assert.match(git('worktree', 'list'), /work\/w0123456789\/repo/);
  assert.ok(!fs.existsSync(clean), 'the clean one is removed by git'); assert.ok(fs.existsSync(path.join(jobDir, 'v1/sub/.git')), 'a .git deeper in stays');
  assert.ok(!fs.existsSync(path.join(jobDir, 'work.json')), 'the job itself goes');
  assert.equal(r.left.length, 2); assert.ok(r.left.some((x) => x.endsWith('/repo')) && r.left.some((x) => x.endsWith('/v1')));
  h.done();
});

test('Kill never follows a team/ branch that is an alias for another branch', async () => {
  const h = fakeHome(), repo = path.join(h.home, 'aliased'), g = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
  fs.mkdirSync(repo); g('init', '-q', '-b', 'main'); g('-c', 'user.email=a@b', '-c', 'user.name=a', 'commit', '-q', '--allow-empty', '-m', 'base');
  g('symbolic-ref', 'refs/heads/team/alias', 'refs/heads/main');
  await dropBranch(repo, { branch: 'team/alias', base: g('rev-parse', 'main'), commits: [] });
  assert.ok(g('rev-parse', '--verify', 'refs/heads/main'), 'their branch stays');
  assert.equal(g('symbolic-ref', 'refs/heads/team/alias'), 'refs/heads/main', 'and so does the alias');
  h.done();
});
