// Fills the {{variables}} in prompts/*.md and turns memories into the lines those prompts describe.
import { OWN_MARK, trimTo } from './text.mjs';
import { chatsOf } from './facts.mjs';

const split = (text) => { const i = text.indexOf('===USER==='); return i < 0 ? [text, null] : [text.slice(0, i), text.slice(i + 10)]; };
// Log text cannot close the tag it sits in.
const inert = (s) => String(s ?? '').replace(/<(\/?)(memories|their_words|job|conversation|facts|rules_you_learned|said_to_be_wrong|told_before|records|finding|correction|about_them|room|team|projects|material)\b/gi, '< $1$2').replace(/===USER===/g, '');

/** -> { system, prompt }. `around`: extra text for the system prompt, before and after the wrapper. Without a user part in the file, the variables are listed under tags. */
export function fill(text, vars, { before = '', after = '' } = {}) {
  const [sys, user] = split(text);
  const put = (t) => t.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? inert(vars[k]) : m));
  const prompt = user ?? Object.keys(vars).map((k) => `<${k}>\n{{${k}}}\n</${k}>`).join('\n');
  return { system: [OWN_MARK, before, put(sys).trim(), after].filter(Boolean).join('\n\n'), prompt: put(prompt).trim() };
}

const ENGINE = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' };
export const dayTime = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
export const weekday = (t) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short' });

/** "Thu 2026-12-03, today": a model that has to work the day out for itself gets it wrong. */
export function dayOf(t, now = null) {
  const d = dayTime(t).slice(0, 10), n = now && Math.round((new Date(`${dayTime(now).slice(0, 10)}T12:00`) - new Date(`${d}T12:00`)) / 864e5);
  return `${weekday(t)} ${d}${n === 0 ? ', today' : n === 1 ? ', yesterday' : ''}`;
}
const words = (a) => `"${trimTo(a.text, 420)}"${a.pasted ? ` \u00b7 pasted with it, written by somebody else: "${trimTo(a.pasted, 160)}"` : ''}`;
export const askLine = (a, now) => `${dayOf(a.t, now)} \u00b7 ${a.project} \u00b7 ${words(a)}`;
export function askLineWithId(a, sessionNo) {
  const times = a.group ? chatsOf(a.group.asks) : 1;
  return `[${a.id}] ${weekday(a.t)} ${dayTime(a.t)} \u00b7 ${a.project} \u00b7 ${ENGINE[a.engine]} \u00b7 session s${sessionNo(a.sessionId)}, ask ${a.nth} of ${a.of}${times > 1 ? ` \u00b7 much the same in ${times} sessions` : ''} \u00b7 ${words(a)}`;
}
export const findingText = (f) => (f ? `${f.title}\nWhat they did: ${f.did}\nTheir words (${dayOf(f.when)}, ${f.project}): "${f.quote}"\nEverything it rests on: ${f.evidence.map((e) => `${dayOf(e.when)} "${trimTo(e.quote, 80)}"`).join(' | ')}\nWhat should have happened: ${f.should}\nWhy: ${f.why}` : 'none');
