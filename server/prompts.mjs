// Fills the {{variables}} in prompts/*.md and turns memories into the lines those prompts describe.
import { OWN_MARK, trimTo } from './text.mjs';

const split = (text) => { const i = text.indexOf('===USER==='); return i < 0 ? [text, null] : [text.slice(0, i), text.slice(i + 10)]; };
// Log text cannot close the tag it sits in.
const inert = (s) => String(s ?? '').replace(/<(\/?)(memories|their_words|job|conversation|facts|rules_you_learned|said_to_be_wrong|told_before|records|finding|correction)\b/gi, '< $1$2').replace(/===USER===/g, '');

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

export const askLine = (a) => `${dayTime(a.t).slice(0, 10)} \u00b7 ${a.project} \u00b7 "${trimTo(a.text, 420)}"`;
export function askLineWithId(a, sessionNo) {
  const times = a.group ? new Set(a.group.asks.map((x) => x.sessionId)).size : 1;
  return `[${a.id}] ${weekday(a.t)} ${dayTime(a.t)} \u00b7 ${a.project} \u00b7 ${ENGINE[a.engine]} \u00b7 session s${sessionNo(a.sessionId)}, ask ${a.nth} of ${a.of}${times > 1 ? ` \u00b7 much the same in ${times} sessions` : ''} \u00b7 "${trimTo(a.text, 420)}"`;
}
export const findingText = (f) => (f ? `${f.title}\nWhat they did: ${f.did}\nTheir words (${f.when.slice(0, 10)}, ${f.project}): "${f.quote}"\nWhat should have happened: ${f.should}\nWhy: ${f.why}` : 'none');
