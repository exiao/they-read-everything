// The end of the day: one line from each teammate about what they learned. Quick model; when it says nothing, their rules speak.
import { run } from './engines.mjs';
import { fill, dayOf } from './prompts.mjs';
import { jsonStream, speech } from './text.mjs';
import { THING } from './cast.mjs';

export async function learned({ engine, cwd, cast, store, works, missions, now, firstName, signal }) {
  const done = new Map(works.map((w) => [w.missionId, w]));
  const lines = [
    ...missions.map((m) => { const w = done.get(m.id); return `${m.who}: "${m.title}" (${THING[m.deliverable.kind]}): ${!w ? 'not started' : w.kept ? `kept, ${w.landed?.where ?? ''}` : w.state === 'ready' ? 'delivered, not kept yet' : w.state}${w?.version > 1 ? `, redone ${w.version - 1} time${w.version > 2 ? 's' : ''}` : ''}`; }),
    ...store.data.killed.map((k) => `killed: "${k.title}"`),
  ];
  const rules = cast.people.flatMap((p) => (store.data.rules[p.id] ?? []).map((r) => `to ${p.name}: ${r.text}`));
  const out = [];
  try {
    const { system, prompt } = fill(cast.prompt('ending'), { firstName: firstName ?? 'the player', today: dayOf(now), team: cast.people.map((p) => `${p.id} · ${p.name} · ${p.role}`).join('\n'), missions: lines.join('\n') || 'none', rules: rules.join('\n') || 'none' });
    await run({ id: engine, job: 'talk', system, prompt, cwd, signal, timeoutMs: 60000, onText: jsonStream((o) => { if (cast.person(o.who) && o.text && !out.some((l) => l.who === o.who)) out.push({ who: o.who, text: speech(o.text, 90) }); }) });
  } catch (e) { if (signal?.aborted) throw e; }
  // Nobody is left without a line: what they were taught, or nothing.
  return cast.people.map((p) => out.find((l) => l.who === p.id) ?? { who: p.id, text: store.rules(p.id).at(-1)?.text ?? '' });
}
