// The end of the day: one line from each teammate about what they learned. Quick model; when it says nothing, their rules speak.
import { run } from './engines.mjs';
import { fill, dayOf } from './prompts.mjs';
import { jsonStream, speech } from './text.mjs';
import { THING } from './cast.mjs';

export async function learned({ engine, cwd, cast, store, works, missions, now, firstName, signal }) {
  const done = new Map(works.map((w) => [w.missionId, w]));
  const lines = [
    ...missions.map((m) => { const w = done.get(m.id); return `${m.who}: "${m.title}" (${THING[m.deliverable.kind]}): ${!w ? 'not started' : w.state === 'ready' ? `delivered, ${w.landed?.where ?? ''}` : w.state}${w?.version > 1 ? `, redone ${w.version - 1} time${w.version > 2 ? 's' : ''}` : ''}`; }),
    ...store.data.killed.map((k) => `stopped: "${k.title}"`),
  ];
  const rules = cast.people.flatMap((p) => (store.data.rules[p.id] ?? []).map((r) => `to ${p.name}: ${r.text}`));
  // Only a teammate who worked today speaks (the work and the notes on it); old rules alone do not make anyone speak.
  const day = (t) => (t ? new Date(t).toLocaleDateString('en-CA') : null), today = day(Date.now());
  const busy = cast.people.filter((p) => missions.some((m) => { const w = m.who === p.id && done.get(m.id); return w && (day(w.startedAt) === today || day(w.madeAt) === today); })); // work from an earlier day stays quiet
  const out = [];
  if (busy.length) try {
    const { system, prompt } = fill(cast.prompt('ending'), { firstName: firstName ?? 'the player', today: dayOf(now), team: busy.map((p) => `${p.id} · ${p.name} · ${p.role}`).join('\n'), missions: lines.join('\n') || 'none', rules: rules.join('\n') || 'none' });
    await run({ id: engine, job: 'ending', system, prompt, cwd, signal, timeoutMs: 60000, onText: jsonStream((o) => { if (busy.some((p) => p.id === o.who) && o.text && !out.some((l) => l.who === o.who)) out.push({ who: o.who, text: speech(o.text, 90) }); }) });
  } catch (e) { if (signal?.aborted) throw e; }
  // A busy teammate the model missed says what they were taught; the others say nothing.
  return cast.people.map((p) => out.find((l) => l.who === p.id) ?? { who: p.id, text: busy.includes(p) ? store.rules(p.id).at(-1)?.text ?? '' : '' });
}
