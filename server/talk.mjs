// Talking to a teammate: their answer streams in their voice, and anything the player asks them to do becomes a mission
// on the board, checked by the same code as the month's (kind, who makes it, the folder and git state on disk, where it lands).
import { run } from './engines.mjs';
import { retrieve } from './memory.mjs';
import { fill, askLine, dayOf } from './prompts.mjs';
import { speech, squash } from './text.mjs';
import { checkMission, projectsOnDisk, projectLines, settle } from './read.mjs';
import { markedStream } from './plan.mjs';

/**
 * -> { said, mission | null }. `text` is already redacted. `history`: [{who, text}] of this conversation, oldest first.
 * The mission's quote is what they said just now, dated now, in the project the teammate chose.
 */
export async function talkTo({ engine, engineFor = null, cwd, cast, store, asks, board, made = 'none', projects, who, text, history = [], now, firstName, workRoot, signal, onDelta }) {
  const p = cast.person(who), shown = await projectsOnDisk(projects);
  const memories = retrieve(asks, { focus: p.focus, topic: [text, ...history.map((h) => h.text)].join(' '), now, limit: 16, perGroup: 2 }).sort((a, b) => (a.t < b.t ? -1 : 1));
  const { system, prompt } = fill(cast.prompt('talk'), {
    firstName: firstName ?? 'the player', today: dayOf(now, now), makes: p.makes.join(', '),
    team: cast.people.map((x) => `${x.id} · ${x.name} · ${x.role} · makes ${x.makes.join(', ')}`).join('\n'),
    projects: projectLines(shown),
    board: board.map((m) => `${cast.person(m.who)?.name}: ${m.title} (${m.deliverable.kind})`).join('\n') || 'nothing yet',
    made,
    rules: store.rules(who).map((r, i) => `${i + 1}. ${r.text}`).join('\n') || 'none yet',
    memories: memories.map((a) => askLine(a, now)).join('\n') || 'none',
    history: history.map((h) => `${h.who === 'player' ? 'They' : p.name}: ${h.text}`).join('\n') || 'none',
    text,
  }, { before: p.body });
  const s = markedStream('MISSION', onDelta);
  await run({ id: engine, job: 'talk', system, prompt, cwd, onText: s.push, signal, timeoutMs: 90000 });
  const { said, json } = s.end();
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { said: speech(said, 500), mission: null };

  // Their words now are the quote, as one typed line of a chat of its own.
  const ask = { id: 'said-now', t: now, engine, project: json.project ?? null, path: shown.find((x) => x.name === json.project)?.path ?? null, sessionId: 'talk', text: squash(text), group: null };
  const ctx = { asks: [ask], byId: new Map([[ask.id, ask]]), cast, projects: shown, store, used: new Set(), load: new Map(), engine, engineFor, workRoot };
  const { mission } = await checkMission({ ...json, who, quote: ask.text, quoteFrom: ask.id, evidence: [] }, ctx);
  return { said: speech(said, 500), mission: mission && settle({ ...mission, from: 'talk' }, ctx) };
}
