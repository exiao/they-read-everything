// Writes the team as skills for the player's own agent. Never touches a file it did not write.
import fs from 'node:fs';
import path from 'node:path';

export const MARK = '<!-- written by ambition-team: safe to replace -->';
const FOLDER = { claude: '.claude/skills', codex: '.codex/skills', gemini: '.gemini/skills' };

const text = (p, rules, cast) => `---
name: team-${p.id}
description: ${JSON.stringify(p.description)}
---
${MARK}

${p.body}

## What they have taught you

${rules.length ? rules.map((r) => `- ${r.text}`).join('\n') : '- Nothing yet.'}

## What you make

Make the real thing as a file in the current project, then say in one sentence what to look at first.

${p.makes.map((f) => `- **${cast.format(f).label}**: ${cast.format(f).body.split('\n').filter((l) => l.trim() && !l.startsWith('#'))[0] ?? ''}`).join('\n')}
`;

function state(file) {
  let st; try { st = fs.lstatSync(file); } catch { return 'new'; }
  if (!st.isFile()) return 'foreign'; // a link or a folder: somebody else's
  return fs.readFileSync(file, 'utf8').includes(MARK) ? 'ours' : 'foreign';
}
export function kitFiles({ home, engine, cast, store }) {
  const dir = path.join(home, FOLDER[engine] ?? FOLDER.claude);
  return cast.people.map((p) => {
    const folder = path.join(dir, `team-${p.id}`), file = path.join(folder, 'SKILL.md');
    let linked = false; try { linked = fs.lstatSync(folder).isSymbolicLink(); } catch { /* not there yet */ }
    const s = linked ? 'foreign' : state(file);
    return { who: p.id, path: file, state: s, text: text(p, store.rules(p.id), cast) };
  });
}
export function writeKit(opts) {
  const paths = [], skipped = [];
  for (const f of kitFiles(opts)) {
    if (f.state === 'foreign') { skipped.push({ path: f.path, why: 'This file was already there and the game did not write it.' }); continue; }
    fs.mkdirSync(path.dirname(f.path), { recursive: true });
    const tmp = `${f.path}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, f.text); fs.renameSync(tmp, f.path);
    paths.push(f.path);
  }
  return { paths, skipped };
}
