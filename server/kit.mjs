// Writes the team for the player's own agent: six skills, and a few lines in its instructions file (AGENTS.md, CLAUDE.md, GEMINI.md).
// Never touches a file it did not write, or one they have changed since. In the instructions file it only ever
// adds or replaces its own marked block, and leaves alone a block they have edited.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MARK = /<!-- written by ambition-team ([0-9a-f]{12}): replaced by the game unless you change this file -->/;
const hash = (s) => crypto.createHash('sha256').update(s.replace(MARK, '')).digest('hex').slice(0, 12);
const marked = (s) => s.replace('MARK', `<!-- written by ambition-team ${hash(s.replace('MARK', ''))}: replaced by the game unless you change this file -->`);
const FOLDER = { claude: '.claude/skills', codex: '.codex/skills', gemini: '.gemini/skills' };
const AGENTS = { claude: '.claude/CLAUDE.md', codex: '.codex/AGENTS.md', gemini: '.gemini/GEMINI.md' };
const BLOCK = /<!-- ambition-team start ([0-9a-f]{12}) -->\n([\s\S]*?)<!-- ambition-team end -->\n?/;

const text = (p, rules, cast) => marked(`---
name: team-${p.id}
description: ${JSON.stringify(p.description)}
---
MARK

${p.body}

## What they have taught you

${rules.length ? rules.map((r) => `- ${r.text}`).join('\n') : '- Nothing yet.'}

## What you hand over

Do the real work in the current project, then say in one sentence what to look at first.

${p.makes.map((f) => `- **${cast.format(f).label}**: ${cast.format(f).body.split('\n').filter((l) => l.trim() && !l.startsWith('#'))[0] ?? ''}`).join('\n')}
`);

/** The lines for the instructions file: how to hand work over, who is there, and every note they gave. */
export function agentsLines({ cast, store, sample = false }) {
  const rules = sample ? [] : cast.people.flatMap((p) => (store.data.rules[p.id] ?? []).map((r) => `  - ${r.text} (${p.name})`));
  return [
    '## My team',
    '- Hand work over instead of doing it step by step in the chat: say what finished looks like, the limits, and how to check it. Then let it run.',
    `- Use the team's skills for it: ${cast.people.map((p) => `team-${p.id} (${p.name}: ${p.makes.join(', ')})`).join(', ')}.`,
    ...(rules.length ? ['- What I told them when I sent work back. Keep to it:', ...rules] : []),
  ];
}

function state(file) {
  let st; try { st = fs.lstatSync(file); } catch { return 'new'; }
  if (!st.isFile()) return 'foreign'; // a link or a folder: somebody else's
  const s = fs.readFileSync(file, 'utf8'), m = MARK.exec(s);
  return m && m[1] === hash(s) ? 'ours' : 'foreign';
}
/** new: no file. add: a file of theirs, the block goes at the end. ours: our block, unchanged since. foreign: a link, or a block they edited. */
function agentsState(file) {
  let st; try { st = fs.lstatSync(file); } catch { return 'new'; }
  if (!st.isFile()) return 'foreign';
  const m = BLOCK.exec(fs.readFileSync(file, 'utf8'));
  return !m ? 'add' : m[1] === hash(m[2]) ? 'ours' : 'foreign';
}

/** sample: the rules were given by somebody made up, and do not belong in anybody's real AI. Nor do lines in their instructions file. */
export function kitFiles({ home, engine, cast, store, sample = false }) {
  // Hosted 'neon' has no local skill folder of its own; map cleanly to a local coding agent directory (claude fallback).
  const target = FOLDER[engine] ? engine : 'claude';
  const dir = path.join(home, FOLDER[target]);
  const skills = cast.people.map((p) => {
    const folder = path.join(dir, `team-${p.id}`), file = path.join(folder, 'SKILL.md');
    let linked = false; try { linked = fs.lstatSync(folder).isSymbolicLink(); } catch { /* not there yet */ }
    const rules = sample ? [] : store.rules(p.id);
    return { kind: 'skill', who: p.id, path: file, state: linked ? 'foreign' : state(file), rules: rules.map((r) => r.text), text: text(p, rules, cast) };
  });
  if (sample) return skills;
  const file = path.join(home, AGENTS[target]), lines = agentsLines({ cast, store });
  return [...skills, { kind: 'agents', path: file, state: agentsState(file), lines, text: lines.join('\n') }];
}
export function writeKit(opts) {
  const paths = [], skipped = [];
  for (const f of kitFiles(opts)) {
    if (f.state === 'foreign') { skipped.push({ path: f.path, why: f.kind === 'agents' ? 'The team\'s lines in this file were changed by you, or it is a link.' : 'This file was already there, and the game did not write it or you have changed it.' }); continue; }
    fs.mkdirSync(path.dirname(f.path), { recursive: true });
    let body = f.text;
    if (f.kind === 'agents') {
      const block = `<!-- ambition-team start ${hash(`${f.text}\n`)} -->\n${f.text}\n<!-- ambition-team end -->\n`, now = f.state === 'new' ? '' : fs.readFileSync(f.path, 'utf8');
      body = BLOCK.test(now) ? now.replace(BLOCK, () => block) : `${now}${now && !now.endsWith('\n') ? '\n' : ''}${now ? '\n' : ''}${block}`;
    }
    const tmp = `${f.path}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, body); fs.renameSync(tmp, f.path);
    paths.push(f.path);
  }
  return { paths, skipped };
}
