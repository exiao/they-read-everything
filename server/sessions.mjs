// The trace viewer: the player's own chats, read from the log files on this computer when asked. Nothing is copied or
// kept. What they typed comes from the reading (same filter, same redaction, same numbering as the quotes on the board);
// what the AI said and the tools it called are read from the chat file for that one chat, and redacted.
import crypto from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { squash, words } from './text.mjs';

const LABEL = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' };
const AI_MAX = 4000, TOOLS_MAX = 40, HITS = 5, MOST = 100;

/** The viewer's id for the chat an ask was typed in. The same on every start, so a link on a card keeps working. */
export const sessionOf = (a) => `s${crypto.createHash('sha1').update(`${a.engine}:${a.sessionId}`).digest('hex').slice(0, 12)}`;

/** Chats with their typed lines, in order, by viewer id. */
function byChat(asks) {
  const out = new Map();
  for (const a of asks) { const id = sessionOf(a); if (!out.has(id)) out.set(id, []); out.get(id).push(a); }
  for (const l of out.values()) l.sort((a, b) => a.nth - b.nth);
  return out;
}
const summary = (id, l) => ({ id, engine: l[0].engine, label: LABEL[l[0].engine] ?? l[0].engine, project: l[0].project, start: l[0].t, end: l.at(-1).t, title: squash(l[0].text).slice(0, 80), typed: l.length });

/** Around the first place every word of the search appears. */
function snippet(text, terms) {
  const low = text.toLowerCase(), at = Math.max(0, Math.min(...terms.map((w) => low.indexOf(w)).filter((i) => i >= 0)));
  const from = Math.max(0, at - 50), s = squash(text.slice(from, from + 160));
  return `${from ? '…' : ''}${s}`;
}

/** -> { sessions } newest first; with q, only chats where every word of q is in something typed, each with its hits. */
export function listSessions(asks, q = '') {
  const terms = [...new Set(words(q))], chats = byChat(asks), out = [];
  for (const [id, l] of chats) {
    if (!terms.length) { out.push(summary(id, l)); continue; }
    const hits = l.filter((a) => { const low = a.text.toLowerCase(); return terms.every((w) => low.includes(w)); });
    if (hits.length) out.push({ ...summary(id, l), hits: hits.slice(0, HITS).map((a) => ({ turn: a.nth, text: snippet(a.text, terms) })) });
  }
  return { sessions: out.sort((a, b) => (a.end < b.end ? 1 : -1)).slice(0, terms.length ? MOST : undefined) };
}

/** What the AI did in one chat file, from a worker so a big file never holds the game up. -> steps, or [] after `ms`. */
function stepsOf(engine, file, ms = 15000) {
  return new Promise((done) => {
    const w = new Worker(new URL('./scan-worker.mjs', import.meta.url));
    const end = (v) => { clearTimeout(timer); w.terminate().then(() => done(v), () => done(v)); }, timer = setTimeout(() => end([]), ms);
    w.on('message', (r) => end(r.steps ?? [])); w.on('error', () => end([]));
    w.postMessage({ engine, file, session: true });
  });
}

/** -> { session, turns } or null. Each turn: what was typed, then what the AI said and the tools it called until the next typed line. */
export async function readSession(asks, id) {
  const l = byChat(asks).get(id); if (!l) return null;
  const steps = l[0].file ? await stepsOf(l[0].engine, l[0].file) : [];
  const turns = l.map((a) => ({ n: a.nth, t: a.t, you: a.text, ...(a.pasted && { pasted: a.pasted }), ai: '', tools: [] }));
  let i = -1;
  for (const s of steps) {
    while (i + 1 < l.length && s.t >= l[i + 1].t) i++;
    if (i < 0) continue; // before anything was typed in the period read
    const turn = turns[i];
    if (s.text) { if (turn.ai.length < AI_MAX) turn.ai = `${turn.ai ? `${turn.ai}\n\n` : ''}${s.text}`.slice(0, AI_MAX); } else if (turn.tools.length < TOOLS_MAX) turn.tools.push({ name: s.tool, detail: s.detail });
  }
  return { session: summary(id, l), turns };
}
