// Finds the AI chats on this computer and turns them into asks: things the person typed, with time and project.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';

const DAY = 864e5, CAP_MS = 20000;
const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };

/** Every chat file changed since `since`, per engine. Listing only: fast enough for the opening screen. */
export function listLogs(home, since = 0) {
  const files = [];
  const add = (engine, file) => { try { const s = fs.statSync(file); if (s.mtimeMs >= since) files.push({ engine, file, size: s.size, mtime: s.mtimeMs }); } catch { /* gone */ } };
  for (const d of ls(path.join(home, '.claude/projects'))) {
    if (!d.isDirectory()) continue; // only the top level: subagents/ and tool-results/ sit below it
    for (const f of ls(path.join(home, '.claude/projects', d.name))) if (f.isFile() && f.name.endsWith('.jsonl') && !f.name.startsWith('agent-')) add('claude', path.join(home, '.claude/projects', d.name, f.name));
  }
  const walk = (d, depth) => { for (const e of ls(d)) { const p = path.join(d, e.name); if (e.isDirectory() && depth < 5) walk(p, depth + 1); else if (/\.jsonl(?:\.zst)?$/.test(e.name)) add('codex', p); } };
  walk(path.join(home, '.codex/sessions'), 0);
  for (const d of ls(path.join(home, '.gemini/tmp'))) for (const f of ls(path.join(home, '.gemini/tmp', d.name, 'chats'))) if (/\.jsonl?$/.test(f.name)) add('gemini', path.join(home, '.gemini/tmp', d.name, 'chats', f.name));
  add('gemini', path.join(home, '.gemini/antigravity-cli/history.jsonl'));
  return files;
}

/** The project a folder belongs to: the git root, or the main checkout when the folder is a worktree. */
export function projectFinder(home, sample = null) {
  const cache = new Map(), real = os.homedir();
  const tooWide = (p) => [home, real].some((h) => h === p || h.startsWith(p + path.sep)) || /^\/(?:private\/)?(?:tmp|var)\b|^\/$/.test(p) || /[/\\](?:Documents|Desktop|Downloads|Library|Projects|Code|code|src|repos|dev|work)$/.test(p);
  const find = (cwd) => {
    if (sample) { // made-up folders that ship with the game
      if (cwd === sample.home) return { name: 'home', path: null };
      const dir = path.join(home, path.relative(sample.home, cwd));
      return { name: path.basename(cwd), path: dir.startsWith(home + path.sep) && fs.existsSync(dir) ? dir : null };
    }
    let dir = cwd.replace(/[/\\]\.(?:claude|codex)[/\\]worktrees[/\\][^/\\]+.*$/, '');
    const moved = /[/\\]\.codex[/\\]worktrees[/\\][^/\\]+[/\\]([^/\\]+)/.exec(cwd);
    if (/^\/(?:private\/)?(?:tmp|var)\/|[/\\]Library[/\\]Application Support[/\\]/.test(cwd) || /[/\\]\.ambition-team\b/.test(cwd)) return { name: 'scratch', path: null };
    for (let d = cwd, n = 0; n < 12 && d !== path.dirname(d); d = path.dirname(d), n++) {
      const g = path.join(d, '.git');
      let st; try { st = fs.statSync(g); } catch { continue; }
      if (st.isFile()) { try { const m = /gitdir:\s*(.+?)[/\\]\.git[/\\]worktrees[/\\]/.exec(fs.readFileSync(g, 'utf8')); d = m ? m[1] : d; } catch { /* keep d */ } }
      dir = d; break;
    }
    const name = tooWide(dir) ? (dir === home || dir === real ? 'your home folder' : path.basename(dir)) : moved && dir === cwd ? moved[1] : path.basename(dir);
    let ok = false; try { ok = !tooWide(dir) && fs.statSync(dir).isDirectory(); } catch { /* moved or deleted */ }
    return { name: name || 'somewhere', path: ok ? dir : null };
  };
  return (cwd) => { if (!cwd) return { name: 'somewhere', path: null }; let r = cache.get(cwd); if (!r) cache.set(cwd, r = find(cwd)); return r; };
}

/**
 * Reads everything in parallel, newest first, for 20 seconds at most.
 * `sample` {home, now}: the bundled month. Its dates are old, so "now" is its own.
 */
export async function scanLogs({ home, days = 30, sample = null, onProgress = () => {}, capMs = CAP_MS, threads = Math.max(2, Math.min(8, os.cpus().length - 2)) }) {
  const started = Date.now(), cutoff = sample ? 0 : started - days * DAY;
  const files = listLogs(home, cutoff).sort((a, b) => b.mtime - a.mtime);
  const p = { files: 0, totalFiles: files.length, sessions: 0, asks: 0 };
  onProgress({ ...p });
  const project = projectFinder(home, sample);
  const asks = [], sessions = [], uids = new Set();
  let next = 0, unread = 0, stopped = false;

  const take = (f, r) => {
    p.files++;
    if (r.unread || r.failed) { unread++; return; }
    const mine = r.asks.filter((a) => !a.uid || (!uids.has(a.uid) && uids.add(a.uid))); // a resumed chat repeats its history
    const at = r.asks[0]?.t ?? r.at;
    if (r.child) return; // a helper another chat started: part of that chat
    const proj = project(mine[0]?.cwd ?? r.cwd);
    if (/\.ambition-team\b/.test(r.cwd ?? '')) return;
    if (mine.length) { p.sessions++; p.asks += mine.length; } else if (r.asks.length) return;
    if (f.file.endsWith('history.jsonl')) {
      for (const id of new Set(mine.map((a) => a.sessionId))) { const l = mine.filter((a) => a.sessionId === id); sessions.push({ id, engine: f.engine, at: l[0].t, project: project(l[0].cwd).name, asks: l.length }); }
    } else if (mine.length || at) sessions.push({ id: r.sessionId, engine: f.engine, at, project: proj.name, asks: mine.length });
    for (const a of mine) { const pr = project(a.cwd ?? r.cwd); asks.push({ t: a.t, engine: f.engine, project: pr.name, path: pr.path, sessionId: a.sessionId ?? r.sessionId, text: a.text }); }
  };

  await new Promise((resolve) => {
    if (!files.length) return resolve();
    const pool = [];
    let busy = 0, last = 0;
    const finish = () => { if (stopped) return; stopped = true; clearTimeout(timer); Promise.all(pool.map((w) => w.terminate())).then(resolve); };
    const timer = setTimeout(finish, capMs);
    const give = (w) => { if (next >= files.length) { if (!busy) finish(); return; } busy++; const i = next++; w.postMessage({ i, engine: files[i].engine, file: files[i].file }); };
    for (let n = 0; n < Math.min(threads, files.length); n++) {
      const w = new Worker(new URL('./scan-worker.mjs', import.meta.url), { workerData: { cutoff } });
      w.on('message', (r) => { if (stopped) return; busy--; take(files[r.i], r); if (Date.now() - last > 120) { last = Date.now(); onProgress({ ...p }); } give(w); });
      w.on('error', (e) => { busy--; pool.splice(pool.indexOf(w), 1); if (!pool.length) { console.error('The log reader stopped:', e.message); finish(); } });
      pool.push(w); give(w);
    }
  });
  asks.sort((a, b) => (a.t < b.t ? -1 : 1));
  asks.forEach((a, i) => { a.id = `m${i + 1}`; });
  onProgress({ ...p });
  const now = sample ? sample.now ?? asks.at(-1)?.t : new Date().toISOString();
  return { asks, sessions, now, covered: { files: p.files, totalFiles: files.length, unread, ms: Date.now() - started, all: p.files === files.length && !unread } };
}
