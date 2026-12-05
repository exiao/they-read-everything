// Writes the team as skills for the player's own agent. Never touches a file it did not write, or one they have changed since.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MARK = /<!-- written by ambition-team ([0-9a-f]{12}): replaced by the game unless you change this file -->/;
const hash = (s) => crypto.createHash('sha256').update(s.replace(MARK, '')).digest('hex').slice(0, 12);
const marked = (s) => s.replace('MARK', `<!-- written by ambition-team ${hash(s.replace('MARK', ''))}: replaced by the game unless you change this file -->`);
const FOLDER = { claude: '.claude/skills', codex: '.codex/skills', gemini: '.gemini/skills' };

const text = (p, rules, cast) => marked(`---
name: team-${p.id}
description: ${JSON.stringify(p.description)}
---
MARK

${p.body}

## What they have taught you

${rules.length ? rules.map((r) => `- ${r.text}`).join('\n') : '- Nothing yet.'}

## What you make

Make the real thing as a file in the current project, then say in one sentence what to look at first.

${p.makes.map((f) => `- **${cast.format(f).label}**: ${cast.format(f).body.split('\n').filter((l) => l.trim() && !l.startsWith('#'))[0] ?? ''}`).join('\n')}
`);

function state(file) {
  let st; try { st = fs.lstatSync(file); } catch { return 'new'; }
  if (!st.isFile()) return 'foreign'; // a link or a folder: somebody else's
  const s = fs.readFileSync(file, 'utf8'), m = MARK.exec(s);
  return m && m[1] === hash(s) ? 'ours' : 'foreign';
}
/** sample: the rules were given by somebody made up, and do not belong in anybody's real AI. */
export function kitFiles({ home, engine, cast, store, sample = false }) {
  const dir = path.join(home, FOLDER[engine] ?? FOLDER.claude);
  return cast.people.map((p) => {
    const folder = path.join(dir, `team-${p.id}`), file = path.join(folder, 'SKILL.md');
    let linked = false; try { linked = fs.lstatSync(folder).isSymbolicLink(); } catch { /* not there yet */ }
    const s = linked ? 'foreign' : state(file);
    const rules = sample ? [] : store.rules(p.id);
    return { who: p.id, path: file, state: s, rules: rules.map((r) => r.text), text: text(p, rules, cast) };
  });
}
export function writeKit(opts) {
  const paths = [], skipped = [];
  for (const f of kitFiles(opts)) {
    if (f.state === 'foreign') { skipped.push({ path: f.path, why: 'This file was already there, and the game did not write it or you have changed it.' }); continue; }
    fs.mkdirSync(path.dirname(f.path), { recursive: true });
    const tmp = `${f.path}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, f.text); fs.renameSync(tmp, f.path);
    paths.push(f.path);
  }
  return { paths, skipped };
}
