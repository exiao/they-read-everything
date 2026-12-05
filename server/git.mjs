// Real work in a git project, without touching what the player has: a new branch team/<slug>, never checked out by the game.
// Each attempt (the first one and every Redo) runs in a fresh worktree of its own, detached at the branch's tip; the server
// commits there and moves the branch only if it is still where the attempt began. Nothing is ever reset, cleaned or forced:
// a worktree goes only by a plain `git worktree remove`, and only when it holds nothing but its last commit.
// It never pushes, never checks anything out in the player's folder, never moves another branch.
// Every command runs without the repo's hooks, fsmonitor, signing or external diff tools. One thing still runs as it does for
// any checkout: a clean or smudge filter that the player's own git config sets for the repo (git-lfs is one; its download is off).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { childEnv } from './engines.mjs';

const SAFE = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'protocol.allow=never', '-c', 'core.sshCommand=false', '-c', 'credential.helper='];
const env = () => ({ ...childEnv(null), GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' });

/** -> stdout, or throws with git's own words. `at`: a folder (-C), or { gitDir, workTree } once a worktree exists. */
export function git(at, args, { ok = [0] } = {}) {
  const where = typeof at === 'string' ? ['-C', at] : [`--git-dir=${at.gitDir}`, `--work-tree=${at.workTree}`];
  return new Promise((resolve, reject) => execFile('git', [...SAFE, ...where, ...args], { env: env(), maxBuffer: 32e6, timeout: 60000 }, (e, out, err) => {
    const code = e ? (typeof e.code === 'number' ? e.code : 1) : 0;
    if (ok.includes(code)) resolve(out); else reject(Object.assign(new Error(String(err || e?.message).trim().split('\n').at(-1) || 'git failed'), { code }));
  }));
}

/** The commit a folder is at, when it is the top of a git repository with at least one commit. Else null. */
export async function headOf(dir) {
  try {
    const top = (await git(dir, ['rev-parse', '--show-toplevel'])).trim();
    if (fs.realpathSync(top) !== fs.realpathSync(dir)) return null; // a folder inside somebody's bigger repo is not its own project
    return (await git(dir, ['rev-parse', '--verify', '-q', 'HEAD^{commit}'])).trim() || null;
  } catch { return null; }
}

const exists = (repo, branch) => git(repo, ['show-ref', '--verify', '-q', `refs/heads/${branch}`]).then(() => true, () => false);

/** A new branch team/<slug> (team/<slug>-2 if taken) at the repo's HEAD, checked out nowhere. -> { branch, base } */
export async function addBranch(repo, slug) {
  const base = await headOf(repo); if (!base) throw new Error('That folder has no commit to start from.');
  let branch = `team/${slug}`;
  for (let n = 2; await exists(repo, branch); n++) branch = `team/${slug}-${n}`;
  await git(repo, ['branch', '--no-track', branch, base]);
  return { branch, base };
}
/**
 * One attempt: a fresh worktree at `workTree`, detached at the branch's tip. -> { workTree, gitDir, from }.
 * gitDir is read now, before any agent has been in the folder, and used from then on.
 */
export async function addAttempt(repo, workTree, branch) {
  const from = (await git(repo, ['rev-parse', '--verify', '-q', `refs/heads/${branch}^{commit}`])).trim();
  await git(repo, ['worktree', 'add', '-q', '--detach', workTree, from]);
  return { workTree, from, gitDir: (await git(workTree, ['rev-parse', '--absolute-git-dir'])).trim() };
}
/** Commits whatever changed in the worktree. -> the new commit, or null when nothing changed. */
export async function commitAll(w, message) {
  const at = { gitDir: w.gitDir, workTree: w.workTree };
  await git(at, ['add', '-A']);
  if (!(await git(at, ['status', '--porcelain'])).trim()) return null;
  const args = ['commit', '-q', '--no-verify', '-m', message];
  // Author from the repo's own settings; a repo without any gets a plain one.
  await git(at, args).catch(() => git(at, ['-c', 'user.name=The team', '-c', 'user.email=team@localhost', ...args]));
  return (await git(at, ['rev-parse', 'HEAD'])).trim();
}
/** What changed on the branch since it was made: the short summary, the files, and the change itself. */
export async function diffOf(repo, w, max = 80000) {
  const at = repo, range = [w.base, `refs/heads/${w.branch}`];
  const stat = (await git(at, ['diff', '--no-ext-diff', '--no-textconv', '--shortstat', ...range])).trim();
  const files = (await git(at, ['diff', '--no-ext-diff', '--no-textconv', '--numstat', ...range])).trim().split('\n').filter(Boolean).map((l) => { const [a, d, ...f] = l.split('\t'); return { file: f.join('\t'), added: +a || 0, removed: +d || 0 }; });
  const text = await git(at, ['diff', '--no-ext-diff', '--no-textconv', '--no-color', ...range]);
  return { stat, files, text: text.length > max ? `${text.slice(0, max)}\n[… the rest is on the branch]` : text };
}
/**
 * What is in the worktree that is not in its last commit: changed, new and ignored files, as paths. NUL-separated, so that
 * no name is misread. `ignored`: also files git ignores (a removed worktree takes those with it; a reset does not).
 */
export async function changesIn(w, { ignored = false } = {}) {
  const out = await git({ gitDir: w.gitDir, workTree: w.workTree }, ['status', '--porcelain=v1', '-z', '--untracked-files=all', ...(ignored ? ['--ignored=traditional'] : [])]);
  const parts = out.split('\0'), paths = [];
  for (let i = 0; i < parts.length; i++) { const e = parts[i]; if (e.length < 4) continue; paths.push(e.slice(3)); if (/^[RC]/.test(e)) i++; } // a rename names its old path next
  return paths;
}
/**
 * An attempt's worktree goes, by a plain `git worktree remove`, only when it holds nothing but its last commit (no changed,
 * new or ignored file, looked at right before). Anything else in it is not known to be the game's, so it stays. -> true when gone.
 */
export async function removeWorktree(repo, w) {
  if (!fs.existsSync(w.workTree)) { await git(repo, ['worktree', 'prune']).catch(() => {}); return true; }
  const left = await changesIn(w, { ignored: true }).catch(() => null);
  if (!left || left.length) return false;
  try { await git(repo, ['worktree', 'remove', w.workTree]); } catch { return false; } // git itself refuses a tree that changed since
  return true;
}
/**
 * Whether a branch is in use in any worktree of the repo: checked out, or in the middle of a rebase or bisect there (then
 * HEAD is detached, and only the worktree's own files say whose branch it is). Uncertain is in use.
 */
export async function inUse(repo, branch) {
  const ref = `refs/heads/${branch}`;
  try {
    if ((await git(repo, ['worktree', 'list', '--porcelain'])).split('\n').includes(`branch ${ref}`)) return true;
    const common = (await git(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim(), linked = path.join(common, 'worktrees');
    const dirs = [common, ...(fs.existsSync(linked) ? fs.readdirSync(linked).map((d) => path.join(linked, d)) : [])];
    const says = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } };
    return dirs.some((d) => [`ref: ${ref}`, ref, branch].some((x) => [says(path.join(d, 'HEAD')), says(path.join(d, 'rebase-merge/head-name')), says(path.join(d, 'rebase-apply/head-name')), says(path.join(d, 'BISECT_START'))].includes(x)));
  } catch { return true; }
}
/** The branch moves to `commit`, only while nobody has it checked out and it is still at `from`. Throws otherwise. */
export async function advance(repo, branch, commit, from) {
  if (await inUse(repo, branch)) throw Object.assign(new Error(`Switch away from ${branch} first.`), { status: 409 });
  await git(repo, ['update-ref', `refs/heads/${branch}`, commit, from]);
}
/**
 * Not kept: the branch goes. Only ever a team/ branch, never one with a kept version on it, never one in use in any
 * worktree, only while every commit on it since `base` is one the game made (`commits`), and only if its tip is still the
 * one that was looked at (update-ref -d with that tip: one step, in git).
 */
export async function dropBranch(repo, { branch, base, commits = [], kept }) {
  if (kept || !/^team\/[a-z0-9-]+$/.test(branch ?? '')) return;
  if (await git(repo, ['symbolic-ref', '-q', `refs/heads/${branch}`]).then(() => true, () => false)) return; // an alias for another branch: never
  const tip = (await git(repo, ['rev-parse', '--verify', '-q', `refs/heads/${branch}^{commit}`]).catch(() => '')).trim();
  if (!/^[0-9a-f]{40,64}$/.test(tip)) return;
  const on = (await git(repo, ['rev-list', `${base}..${tip}`]).catch(() => null))?.trim().split('\n').filter(Boolean);
  if (!on || !on.every((c) => commits.includes(c)) || (await inUse(repo, branch))) return;
  await git(repo, ['update-ref', '--no-deref', '-d', `refs/heads/${branch}`, tip]).catch(() => {});
}
