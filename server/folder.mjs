// The player's project folder, when they said it may be read: text files only, no hidden ones, no secrets, nothing huge.
import fs from 'node:fs';
import path from 'node:path';
import { redact } from './text.mjs';
import { retrieve } from './memory.mjs';

const SECRETISH = /^\.|secret|credential|password|token|\.(?:pem|key|p12)$|^id_(?:rsa|ed25519)|^hosts\.yml$/i;
const SKIP = /^(?:node_modules|dist|build|vendor|Pods|venv|target|coverage|__pycache__|DerivedData)$/;
// Text a person or an AI can read: writing, data, and code.
const TEXT = /\.(?:md|txt|csv|tsv|json|html|yml|yaml|vtt|srt|log|js|mjs|cjs|jsx|ts|tsx|css|scss|py|rb|go|rs|swift|kt|java|sql|sh|toml|xml|svelte|vue|php|c|h|cc|cpp|cs)$/i;
/** fn(path, name): return false to stop. */
function walk(dir, depth, fn, d = dir) {
  let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return true; }
  for (const e of list) {
    if (SECRETISH.test(e.name) || SKIP.test(e.name)) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (depth > 0 && walk(dir, depth - 1, fn, p) === false) return false; } else if (e.isFile() && TEXT.test(e.name) && fn(p, path.relative(dir, p)) === false) return false;
  }
  return true;
}
/** Names only, for the reading: what they already had. */
export function fileNames(dir, max = 24, depth = 2) { const out = []; walk(dir, depth, (p, n) => { out.push(redact(n)); return out.length < max; }); return out; }
export function folderTexts(dir) {
  let total = 0; const out = [];
  walk(dir, 5, (p, name) => { try { const s = fs.statSync(p); if (s.size < 2e6) { out.push({ name, text: fs.readFileSync(p, 'utf8'), t: s.mtime.toISOString() }); total += s.size; } } catch { /* unreadable */ } return out.length < 3000 && total < 3e7; });
  return out;
}
/** For an agent that may not open the folder: the files that bear on the job, redacted, inside the request. */
export function packFolder(files, topic, max = 130000) {
  let left = max;
  const best = retrieve(files.map((f) => ({ ...f, body: f.text, text: `${f.name.repeat(2)} ${f.text.slice(0, 4000)}` })), { topic, limit: 14 });
  return best.map((f) => { const s = redact(f.body).slice(0, Math.min(left, 45000)); left -= s.length; return s ? `<file name="${f.name}"${s.length < f.body.length ? ' note="only the first part"' : ''}>\n${s}\n</file>` : ''; }).filter(Boolean).join('\n');
}
