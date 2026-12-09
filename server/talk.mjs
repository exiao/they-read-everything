// Talking to a teammate: their answer streams in their voice, and anything the player asks them to do becomes a mission
// on the board, checked by the same code as the month's (kind, who makes it, the folder and git state on disk, where it lands).
import { run } from './engines.mjs';
import { retrieve } from './memory.mjs';
import { fill, askLine, dayOf } from './prompts.mjs';
import { speech, squash } from './text.mjs';
import { checkMission, projectsOnDisk, projectLines, settle } from './read.mjs';
import { markedStream } from './plan.mjs';

const MENTOR_NOTE = [
  'As Studio Mentor, you also help with any question about how this game works, what each teammate does, whether their real files and git branches are safe (existing files are never overwritten, code changes stay on a separate team/ branch or patch, secrets are stripped locally before anything leaves their computer, and Stop deletes nothing), or what to try next.',
  'When they ask about the game, the squad, safety, or what to try next, answer in 1 to 2 super simple, friendly sentences in plain everyday words and do NOT emit a MISSION line. Only emit a MISSION line when they actually ask for real project work.',
].join(' ');

const WORK_VERB = /\b(?:make|write|draft|build|create|fix|recount|sort|compare|analy[sz]e|audit|check|review|list|summarize|summarise|update|edit|change|redesign|add|remove|prototype|calculate|plan\s+(?:our|my|the)|table|doc|document|spreadsheet|csv|memo|report|patch)\b/i;
const MENTOR_Q = /\b(?:how\s+(?:does|do)\s+(?:this\s+game|the\s+game|it|i\s+play|i\s+win)|what\s+is\s+this\s+game|how\s+to\s+play|what\s+do(?:es)?\s+(?:each\s+|the\s+|my\s+)?(?:teammates?|squad|team|ines|kit|dot|milo|wren|omar)\s+do|who\s+(?:is|are)\s+(?:on\s+)?(?:my\s+|the\s+)?(?:team|squad)|(?:are|is)\s+my\s+(?:real\s+)?(?:(?:work|files?|code|repos?|git|branch(?:es)?|data|logs?)(?:\s+(?:and|or)\s+|\s+)?)+safe|will\s+(?:this|you|it)\s+(?:touch|overwrite|delete|break)\s+my|what\s+should\s+i\s+(?:do|try)\s+(?:next|right\s+now|first))\b/i;

export function isMentorQuestion(text) {
  const s = String(text ?? '').trim();
  return MENTOR_Q.test(s) && !WORK_VERB.test(s);
}

/**
 * -> { said, mission | null }. `text` is already redacted. `history`: [{who, text}] of this conversation, oldest first.
 * The mission's quote is what they said just now, dated now, in the project the teammate chose.
 */
export async function talkTo({ engine, engineFor = null, cwd, cast, store, asks, board, made = 'none', projects, who, text, history = [], now, firstName, workRoot, allowMission = true, signal, onDelta }) {
  const p = cast.person(who), shown = await projectsOnDisk(projects);
  const memories = retrieve(asks, { focus: p.focus, topic: [text, ...history.map((h) => h.text)].join(' '), now, limit: 16, perGroup: 2 }).sort((a, b) => (a.t < b.t ? -1 : 1));
  const mentorAfter = who === 'investor'
    ? (allowMission ? MENTOR_NOTE : `${MENTOR_NOTE} Their month has not been read yet, so just answer warmly and never emit a MISSION line right now.`)
    : '';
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
  }, { before: p.body, after: mentorAfter });
  const s = markedStream('MISSION', onDelta);
  await run({ id: engine, job: 'talk', system, prompt, cwd, onText: s.push, signal, timeoutMs: 90000 });
  const { said, json } = s.end();
  if (!allowMission || !json || typeof json !== 'object' || Array.isArray(json)) return { said: speech(said, 500), mission: null };
  if (who === 'investor' && isMentorQuestion(text)) return { said: speech(said, 500), mission: null };

  // Their words now are the quote, as one typed line of a chat of its own.
  const ask = { id: 'said-now', t: now, engine, project: json.project ?? null, path: shown.find((x) => x.name === json.project)?.path ?? null, sessionId: 'talk', text: squash(text), group: null };
  const ctx = { asks: [ask], byId: new Map([[ask.id, ask]]), cast, projects: shown, store, used: new Set(), load: new Map(), engine, engineFor, workRoot };
  const { mission } = await checkMission({ ...json, who, quote: ask.text, quoteFrom: ask.id, evidence: [] }, ctx);
  return { said: speech(said, 500), mission: mission && settle({ ...mission, from: 'talk' }, ctx) };
}
