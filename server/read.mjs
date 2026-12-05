// The reflection: one model call that reads the strongest memories per person and says one true thing each.
// The shapes it must return are checked here. A quote the player never typed does not get through.
import { run } from './engines.mjs';
import { newId, retrieve } from './memory.mjs';
import { fill, askLineWithId, dayTime, weekday } from './prompts.mjs';
import { findQuote, jsonStream, speech, squash, trimTo, words } from './text.mjs';
import { FORMATS } from './cast.mjs';

const PER_PERSON = 14, ALL = 250;
const SHAPE = `Return only JSON, one object per line, no code fence:
{"kind":"finding","who":"<person id>","title":"max 8 words","did":"You ... one sentence","quote":"their exact words, max 160 characters, from one memory","quoteFrom":"m0","evidence":["m0"],"should":"one sentence","why":"one sentence","offer":{"format":"words|labels|page|motion|world|film|game","title":"","line":"what you say offering it","brief":"90 to 160 words for the maker","project":null}} (six: one for each person, the strongest first)
{"kind":"chatter","a":"<person id>","b":"<person id>","lines":[{"who":"<person id>","text":"max 60 characters"}]} (two)
{"kind":"domain","domain":"their field, at most 5 words"}`;

const COUNT = /\b(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a dozen|dozens of|twenty)\s+(times|sessions|chats|conversations)\b/gi;

/** Turns what the model said into a Finding, or null with a reason. Dates, projects and counts come from the logs. */
export function checkFinding(raw, { asks, byId, cast, projects, store, used = new Set() }) {
  const no = (reason) => ({ finding: null, reason });
  const person = cast.person(raw?.who);
  if (!person || !raw.title || !raw.did || !raw.should || !raw.why) return no('shape');
  const q = squash(raw.quote);
  if (q.length < 4) return no('quote');
  let ask = byId.get(raw.quoteFrom), quote = ask && findQuote(ask.text, q);
  if (!quote) { // the right words under the wrong id
    const other = q.length >= 12 && asks.find((a) => findQuote(a.text, q));
    if (other) { ask = other; quote = findQuote(other.text, q); }
  }
  if (!quote && ask) { // near miss: use what they really typed, if it is plainly the same sentence
    const w = words(q), real = new Set(words(ask.text));
    if (w.length >= 3 && w.filter((x) => real.has(x)).length / w.length >= 0.8) quote = trimTo(ask.text, 160);
  }
  if (!quote) return no('quote');
  if (quote.length > 160) quote = trimTo(quote, 160);

  // Everything cited must exist, and the near-identical asks the code found count as well.
  const cited = new Map([[ask.id, ask]]);
  for (const e of Array.isArray(raw.evidence) ? raw.evidence : []) { const a = byId.get(typeof e === 'string' ? e : e?.from ?? e?.id); if (a) cited.set(a.id, a); }
  for (const a of ask.group?.asks ?? []) if (cited.size < 12) cited.set(a.id, a);
  const list = [...cited.values()].sort((a, b) => (a.t < b.t ? -1 : 1));
  const times = new Set(list.map((a) => a.sessionId)).size;

  // A count that the evidence does not carry is taken out of the sentence.
  const NAMES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const counted = (s, max) => speech(s, max).replace(COUNT, (m, n, unit) => {
    const real = unit.toLowerCase() === 'times' ? list.length : times;
    if (Number(n) === real || NAMES[real] === n.toLowerCase()) return m;
    return unit.toLowerCase() === 'times' ? (real > 1 ? `${real} times` : 'once') : real > 1 ? `${real} ${unit}` : `one ${unit.slice(0, -1)}`;
  });
  const id = newId('f');
  const o = raw.offer ?? {};
  const format = person.makes.includes(o.format) ? o.format : FORMATS.includes(o.format) ? cast.format(o.format).owner === person.id ? o.format : person.makes[0] : person.makes[0];
  const project = projects.find((p) => p.name === o.project) ?? projects.find((p) => p.name === ask.project) ?? { name: ask.project, path: null };
  const finding = {
    id, who: person.id, title: speech(raw.title, 80), did: counted(raw.did, 260), quote, when: ask.t, project: ask.project, times,
    should: speech(raw.should, 280), why: counted(raw.why, 240),
    evidence: list.map((a) => ({ quote: a === ask ? quote : trimTo(a.text, 160), when: a.t, project: a.project, engine: a.engine, sessionId: a.sessionId })),
    offer: { id: newId('o'), who: person.id, format, title: speech(o.title || raw.title, 80), brief: squash(o.brief || raw.should).slice(0, 2400), line: speech(o.line || raw.should, 200), project: project.name, projectPath: project.path, findingId: id },
  };
  if (store.isWrong(finding)) return no('wrong before');
  if (store.wasTold(finding)) return no('told before');
  if (used.has(quote)) return no('same quote twice');
  used.add(quote);
  return { finding };
}

export const checkChatter = (raw, cast) => {
  const lines = (Array.isArray(raw?.lines) ? raw.lines : []).map((l) => ({ who: l?.who, text: speech(l?.text, 90) })).filter((l) => (l.who === raw.a || l.who === raw.b) && l.text).slice(0, 5);
  return cast.person(raw?.a) && cast.person(raw?.b) && raw.a !== raw.b && lines.length > 1 ? { a: raw.a, b: raw.b, lines } : null;
};

/** Before anyone says it: is every claim round the quote carried by what was typed? Corrects the words, or drops it. */
export async function factCheck(f, { engine, cwd, cast, asks, facts, days, signal }) {
  const ids = new Set(f.evidence.map((e) => `${e.when}|${e.sessionId}`)), sessions = new Set(f.evidence.map((e) => e.sessionId)), near = [];
  for (const id of sessions) { const l = asks.filter((a) => a.sessionId === id); l.forEach((a, i) => { if ([-2, -1, 0, 1, 2].some((d) => l[i + d] && ids.has(`${l[i + d].t}|${id}`))) near.push(a); }); }
  const n = new Map([...sessions].map((id, i) => [id, i + 1]));
  const records = [...facts.map((x) => `Counted: ${x.text}`), ...near.sort((a, b) => (a.t < b.t ? -1 : 1)).slice(0, 50).map((a) => `${weekday(a.t)} ${dayTime(a.t)} \u00b7 ${a.project} \u00b7 chat ${n.get(a.sessionId)}, message ${a.nth} of ${a.of} \u00b7 "${trimTo(a.text, 700)}"`)].join('\n');
  const { system, prompt } = fill(cast.prompt('check'), { days, records, finding: JSON.stringify({ title: f.title, did: f.did, quote: f.quote, should: f.should, why: f.why }) });
  let r = null;
  try { await run({ id: engine, job: 'talk', system, prompt, cwd, onText: jsonStream((o) => { r ??= o; }), signal, timeoutMs: 20000 }); } catch (e) { if (signal?.aborted) throw e; }
  if (!r) return f; // no answer in time: the quote, date and project were checked by code
  if (r.ok === false) return null;
  const put = (k, max) => (typeof r[k] === 'string' && r[k].trim() ? speech(r[k], max) : f[k]);
  return { ...f, title: put('title', 80), did: put('did', 260), should: put('should', 280), why: put('why', 240) };
}

export async function reflect({ engine, cwd, cast, store, asks, now, days, facts, projects, firstName, signal, onFinding, onChatter, onDomain }) {
  const byId = new Map(asks.map((a) => [a.id, a])), sessions = new Map();
  const sessionNo = (id) => { if (!sessions.has(id)) sessions.set(id, sessions.size + 1); return sessions.get(id); };
  const line = (a) => askLineWithId(a, sessionNo), byTime = (l) => [...l].sort((a, b) => (a.t < b.t ? -1 : 1)).map(line).join('\n');
  let memories;
  if (asks.length <= ALL) memories = byTime(asks); // a small month fits: no choosing, no grouping
  else {
    // The strongest per person, each with the ask before and after it, and the last days, because that is where stories end.
    const inSession = new Map(); for (const a of asks) inSession.set(a.sessionId, [...(inSession.get(a.sessionId) ?? []), a]);
    const shown = new Set(), group = (title, list) => { const l = list.filter((a) => !shown.has(a.id)); l.forEach((a) => shown.add(a.id)); return `## ${title}\n${byTime(l)}`; };
    memories = cast.people.map((p) => group(`for ${p.id}`, [...new Set(retrieve(asks, { focus: p.focus, now, limit: PER_PERSON }).flatMap((m) => { const l = inSession.get(m.sessionId), i = m.nth - 1; return [l[i - 1], l[i], l[i + 1]].filter(Boolean); }))])).join('\n\n');
    const late = asks.filter((a) => new Date(now) - new Date(a.t) < 5 * 864e5 && a.text.length > 12).sort((a, b) => b.importance - a.importance).slice(0, 90);
    memories += `\n\n${group('the last five days', late)}`;
  }
  const game = store.data.memories.filter((m) => ['kept', 'rule', 'bigger', 'told'].includes(m.kind)).slice(-12);
  if (game.length) memories += `\n\n## what happened in this studio before (not typed to an AI, never to be quoted)\n${game.map((m) => m.text).join('\n')}`;
  const text = cast.prompt('read');
  const { system, prompt } = fill(text, {
    firstName: firstName ?? 'the player', days, today: now.slice(0, 10),
    people: cast.people.map((p) => `${p.id} \u00b7 ${p.name} \u00b7 ${p.role} \u00b7 makes ${p.makes.join(', ')}`).join('\n'),
    projects: projects.slice(0, 20).map((p) => `${p.name} \u00b7 ${p.sessions} sessions \u00b7 ${p.asks} asks \u00b7 folder can be read: ${p.path ? 'yes' : 'no'}`).join('\n'),
    facts: facts.map((f) => f.text).join('\n'),
    wrong: store.data.wrong.map((w) => `${w.title}${w.text ? ` (they said: ${w.text})` : ''}`).join('\n') || 'none',
    told: store.data.told.map((w) => `${w.at.slice(0, 10)}: ${w.title} ("${w.quote}")`).join('\n') || 'nothing yet',
    memories,
  }, { after: text.includes('"kind":"finding"') ? 'Every finding line carries its complete "offer" object: format, title, line, the 90 to 160 word brief, project. A finding without one cannot be used.' : SHAPE });

  const out = { findings: [], chatter: [], domain: '', dropped: {} }, used = new Set();
  const ctx = { asks, byId, cast, projects, store, used };
  let said = Promise.resolve(); // checked side by side, said in order
  const bare = []; // findings that came without an offer wait for one more short call
  const take = (raw) => {
    const kind = raw.kind ?? raw.type ?? (raw.quote ? 'finding' : raw.lines ? 'chatter' : raw.domain ? 'domain' : null);
    if (kind === 'finding') {
      if (!raw.offer?.brief && raw.who) { bare.push(raw); return; }
      const { finding, reason } = checkFinding(raw, ctx);
      if (!finding) { out.dropped[reason] = (out.dropped[reason] ?? 0) + 1; return; }
      const checked = factCheck(finding, { engine, cwd, cast, asks, facts, days, signal });
      checked.catch(() => {});
      said = said.then(async () => { const f = await checked; if (!f) { out.dropped.check = (out.dropped.check ?? 0) + 1; return; } out.findings.push(f); store.addOffer(f.offer); onFinding(f); });
      said.catch(() => {});
    } else if (kind === 'chatter') { const c = checkChatter(raw, cast); if (c) { out.chatter.push(c); onChatter(c); } } else if (kind === 'domain') { out.domain = speech(raw.domain, 60); onDomain?.(out.domain); }
  };
  const feed = jsonStream(take);
  await run({ id: engine, job: 'read', system, prompt, cwd, onText: feed, signal, timeoutMs: 240000 });
  if (bare.length) {
    const left = bare.splice(0), got = new Set();
    const again = `${prompt}\n\nThese findings are written but have no offer. Return each one again, unchanged, one JSON object per line, now with its "offer":\n${left.map((r) => JSON.stringify(r)).join('\n')}`;
    await run({ id: engine, job: 'read', system, prompt: again, cwd, onText: jsonStream((raw) => { if (raw.who && raw.offer?.brief) { got.add(raw.who); take({ kind: 'finding', ...raw }); } }), signal, timeoutMs: 120000 });
    out.dropped.offer = left.filter((r) => !got.has(r.who)).length || undefined;
  }
  await said;
  return out;
}
