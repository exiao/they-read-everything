// The plan: one sentence in the teammate's voice, said as the first line of the work when they press Go.
// The quick model, with the project folder read for it (read only, same fences: no hidden files, no secrets, redacted).
import { run } from './engines.mjs';
import { fill, dayOf } from './prompts.mjs';
import { recordsOf } from './read.mjs';
import { fileNames, folderTexts, packFolder } from './folder.mjs';
import { speech, squash, redact } from './text.mjs';
import { THING } from './cast.mjs';


/** One sentence. */
export const oneSentence = (s) => (speech(s, 600).split(/(?<=[.?!]["”’)]?)\s+(?=["“‘(]?[A-Z])/)[0] || '').trim(); // one sentence: what they will make

/**
 * Speech, then a line that starts with `mark` and carries JSON. Passes the speech through as it arrives and holds back
 * what could be the start of that line. end() -> { said, json } (json: what followed the mark, parsed, or null).
 */
export function markedStream(mark, onText) {
  let all = '', sent = 0;
  const upTo = (final) => { const at = all.indexOf(mark); return at >= 0 ? at : final ? all.length : Math.max(sent, all.length - mark.length); };
  const flush = (final) => { const end = upTo(final); if (end > sent) { onText(all.slice(sent, end).replace(/\s*[—–]\s*/g, ', ').replace(/\*\*/g, '')); sent = end; } };
  return {
    push(chunk) { all += chunk; flush(false); },
    end() {
      flush(true);
      const at = all.indexOf(mark), raw = at >= 0 ? /[[{][\s\S]*[\]}]/.exec(all.slice(at))?.[0] : null;
      let json = null; try { json = JSON.parse(raw); } catch { /* none, then */ }
      return { said: at >= 0 ? all.slice(0, at) : all, json };
    },
  };
}
/** The folder as the plan sees it: names, and the text of the files that bear on the mission. */
export function folderFor(m, max = 40000) {
  if (!m.project.path) return 'none';
  const names = fileNames(m.project.path, 80, 4), pack = packFolder(folderTexts(m.project.path), `${m.title} ${m.brief} ${m.quote.text}`, max);
  return `Files: ${names.join(', ') || 'none'}\n\n${pack}`;
}

export async function makePlan({ engine, cwd, cast, store, asks, mission: m, made = 'none', now, firstName, signal }) {
  const p = cast.person(m.who), rec = await recordsOf(m, { asks, narrow: true }); // the cited turns and their neighbours, not the whole chat the check reads
  const { system, prompt } = fill(cast.prompt('plan'), {
    firstName: firstName ?? 'the player', today: dayOf(now),
    mission: [`${m.title}`, `Why: ${m.why}`, `Their words (${dayOf(m.quote.t)}, ${m.quote.project}): "${m.quote.text}"`, `You hand over: ${THING[m.deliverable.kind]}${m.deliverable.file ? `, ${m.deliverable.file}` : ''}`, `It lands: ${m.lands}`, `Brief: ${m.brief}`].join('\n'),
    records: rec.text, made, rules: store.rules(m.who).map((r, i) => `${i + 1}. ${r.text}`).join('\n') || 'none yet', files: redact(folderFor(m)),
  }, { before: p.body });
  let said = '';
  await run({ id: engine, job: 'plan', system, prompt, cwd, onText: (d) => { said += d; }, signal, timeoutMs: 90000 });
  return planLine(said, squash(`${m.title}.`));
}
/**
 * The plan as it is shown and goes into the brief: redacted as it came, then cut to one sentence, then checked again (a lost
 * backtick or quote can show a secret the first pass did not see). One the second pass still touches is not said at all.
 */
export function planLine(raw, fallback) {
  const line = oneSentence(redact(raw));
  return line && redact(line) === line ? line : redact(fallback); // the title is redacted too
}
