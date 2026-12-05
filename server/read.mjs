// The reflection: one model call that reads the strongest memories per person and says one true thing each.
// The shapes it must return are checked here. A quote the player never typed does not get through.
import { run } from './engines.mjs';
import { newId, retrieve } from './memory.mjs';
import { fill, askLineWithId, dayOf, dayTime, weekday } from './prompts.mjs';
import { findQuote, jsonStream, speech, squash, trimTo, words } from './text.mjs';
import { chatsOf, distinct, sittings, spoken } from './facts.mjs';
import { aiTurns } from './logs.mjs';
import { fileNames } from './folder.mjs';
import { FORMATS } from './cast.mjs';

const PER_PERSON = 14, ALL = 250;
const SHAPE = `Return only JSON, one object per line, no code fence:
{"kind":"finding","who":"<person id>","title":"max 8 words","did":"You ... one sentence","quote":"their exact words, max 160 characters, from one memory","quoteFrom":"m0","evidence":["m0"],"should":"one sentence","why":"one sentence","offer":{"format":"words|labels|page|motion|world|film|game","title":"","line":"what you say offering it","brief":"90 to 160 words for the maker","project":null}} (six: one for each person, the strongest first)
{"kind":"chatter","a":"<person id>","b":"<person id>","lines":[{"who":"<person id>","text":"max 60 characters"}]} (five)
{"kind":"domain","domain":"their field, at most 5 words"}`;

const COUNT = /\b(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a dozen|dozens of|twenty)\s+(times|sessions|chats|conversations)\b/gi;

const N = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5 };
const LASTED = /\b(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|half an)( and a half)? (hours?|minutes?)\b( and a half)?(?! (?:slot|script|call|film|video|game|read|appointment|version|demo|walk))/gi;
const RANGE = /\b([01]?\d|2[0-3]):([0-5]\d)\s*(?:to|until|and|-)\s*([01]?\d|2[0-3]):([0-5]\d)\b/;
/** "Two hours" beside "20:25 to 21:56": a length of time is worked out here, never taken from the model. real: the lengths the records hold, in ms, the likeliest first. */
export function fixLengths(text, real, from = text) {
  const r = RANGE.exec(from), span = r && (((+r[3] * 60 + +r[4]) - (+r[1] * 60 + +r[2]) + 1440) % 1440) * 6e4, all = span ? [span] : real;
  if (!all.length) return text;
  return text.replace(LASTED, (m, n, half, unit, after) => {
    const ms = ((Number(n) || N[n.toLowerCase().split(' ')[0]] || 1) + (half || after ? 0.5 : 0)) * (/^h/i.test(unit) ? 36e5 : 6e4);
    if (all.some((x) => Math.abs(x - ms) <= Math.max(6e4, x * 0.07))) return m;
    return spoken(all[0]);
  });
}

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
  const list = distinct([...cited.values()]), chats = new Set(list.map((a) => a.sessionId)).size;
  // Printed beside the quote, so it counts chats where that same thing was typed, and nothing else that was cited.
  const qw = new Set(words(quote)), alike = (a) => a.group === ask.group || (qw.size > 2 && words(a.text).filter((x) => qw.has(x)).length >= qw.size * 0.5);
  const times = Math.max(chatsOf(ask.group?.asks ?? [ask]), chatsOf(list.filter(alike)));

  // A count that the evidence does not carry is taken out of the sentence.
  const NAMES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const counted = (s, max) => speech(s, max).replace(COUNT, (m, n, unit) => {
    const real = unit.toLowerCase() === 'times' ? Math.max(times, list.length) : times > 1 ? times : chats;
    if ([real, times, chats].some((x) => x > 1 && (Number(n) === x || NAMES[x] === n.toLowerCase()))) return m;
    return unit.toLowerCase() === 'times' ? (real > 1 ? `${real} times` : 'once') : real > 1 ? `${real} ${unit}` : `one ${unit.slice(0, -1)}`;
  });
  // How long things took: between the first and the last cited line of one chat, and the sittings those lines were in.
  const mine = asks.filter((a) => a.sessionId === ask.sessionId), inChat = list.filter((a) => a.sessionId === ask.sessionId), gap = (a, b) => new Date(b.t) - new Date(a.t);
  const sat = sittings(new Map([[0, mine]])).filter((x) => x.asks.some((a) => cited.has(a.id))).map((x) => x.ms);
  const real = [inChat.length > 1 ? gap(inChat[0], inChat.at(-1)) : 0, ...sat, ...list.slice(1).map((a, i) => gap(list[i], a))].filter((x) => x > 6e4 && x < 864e5);
  const lasted = (s) => fixLengths(s, real, `${raw.title} ${raw.did}`);
  const id = newId('f');
  const o = raw.offer ?? {};
  const format = person.makes.includes(o.format) ? o.format : FORMATS.includes(o.format) ? cast.format(o.format).owner === person.id ? o.format : person.makes[0] : person.makes[0];
  const project = projects.find((p) => p.name === o.project) ?? projects.find((p) => p.name === ask.project) ?? { name: ask.project, path: null };
  // The folder of the line they are shown, when the material is said to be in that project.
  if (project.name === ask.project && ask.path) Object.assign(project, { path: ask.path, git: ask.git });
  const finding = {
    id, who: person.id, title: lasted(speech(raw.title, 80)), did: lasted(counted(raw.did, 260)), quote, when: ask.t, project: ask.project, times,
    should: speech(raw.should, 280), why: counted(raw.why, 240),
    evidence: list.map((a) => ({ quote: a === ask ? quote : trimTo(a.text, 160), when: a.t, project: a.project, engine: a.engine, sessionId: a.sessionId })),
    offer: { id: newId('o'), who: person.id, format, title: speech(o.title || raw.title, 80), brief: squash(o.brief || raw.should).slice(0, 2400), line: speech(o.line || raw.should, 200), project: project.name, projectPath: project.path, git: !!project.git, findingId: id },
  };
  if (store.isWrong(finding)) return no('wrong before');
  if (store.wasTold(finding)) return no('told before');
  if (used.has(quote) || used.has(ask.id)) return no('same line twice');
  used.add(quote).add(ask.id);
  return { finding };
}

export const checkChatter = (raw, cast) => {
  const lines = (Array.isArray(raw?.lines) ? raw.lines : []).map((l) => ({ who: l?.who, text: speech(l?.text, 90) })).filter((l) => (l.who === raw.a || l.who === raw.b) && l.text).slice(0, 5);
  return cast.person(raw?.a) && cast.person(raw?.b) && raw.a !== raw.b && lines.length > 1 ? { a: raw.a, b: raw.b, lines } : null;
};

/** Everything the logs hold about what a finding says: the cited lines, what was typed round them, what the AI had just said, how long it took. */
export async function recordsOf(f, { asks, facts = [], days }) {
  const key = new Set(f.evidence.map((e) => `${e.when}|${e.sessionId}`)), isCited = (a) => key.has(`${a.t}|${a.sessionId}`), chats = [...new Set(f.evidence.map((e) => e.sessionId))];
  const lists = chats.map((id) => asks.filter((a) => a.sessionId === id)), near = lists.flatMap((l) => l.filter((a, i) => [-2, -1, 0, 1, 2].some((d) => l[i + d] && isCited(l[i + d]))));
  const cited = near.filter(isCited), turns = await aiTurns(cited.map((a) => ({ id: a.id, t: a.t, file: a.file, engine: a.engine, quote: f.evidence.find((e) => e.when === a.t && e.sessionId === a.sessionId).quote })));
  const no = new Map(chats.map((id, i) => [id, i + 1])), tag = new Map(cited.sort((a, b) => (a.t < b.t ? -1 : 1)).map((a, i) => [a.id, `c${i + 1}`]));
  const lasted = lists.flatMap((l, i) => sittings(new Map([[0, l]])).filter((x) => x.ms > 3e5 && x.asks.some(isCited)).map((x) => `Counted: chat ${i + 1}, ${dayOf(x.asks[0].t)}, ${dayTime(x.asks[0].t).slice(11)} to ${dayTime(x.asks.at(-1).t).slice(11)}: ${spoken(x.ms)}, ${x.asks.length} messages.`));
  const line = (a) => `${tag.has(a.id) && turns.get(a.id)?.said ? `(the AI had just said: "${turns.get(a.id).said}")\n` : ''}${tag.has(a.id) ? `[${tag.get(a.id)}] ` : ''}${weekday(a.t)} ${dayTime(a.t)} \u00b7 ${a.project} \u00b7 chat ${no.get(a.sessionId)}, message ${a.nth} of ${a.of} \u00b7 "${trimTo(a.text, 700)}"${a.pasted ? ` \u00b7 pasted with it, not their words: "${trimTo(a.pasted, 200)}"` : ''}`;
  const all = [...facts.map((x) => `Counted: ${x.text}`), ...lasted, ...near.sort((a, b) => (a.t < b.t ? -1 : 1)).slice(0, 50).map(line)];
  return { text: all.join('\n'), tag, echo: cited.some((a) => turns.get(a.id)?.echo && a.t === f.when), days };
}

/** Before anyone says it: is every claim round the quote carried by the chat? Corrects the words, or drops it. */
export async function factCheck(f, { engine, cwd, cast, asks, facts, days, signal }) {
  const rec = await recordsOf(f, { asks, facts });
  if (rec.echo) return null; // the AI's own sentence, pasted back
  const { system, prompt } = fill(cast.prompt('check'), { days, records: rec.text, finding: JSON.stringify({ title: f.title, did: f.did, quote: f.quote, should: f.should, why: f.why, offer: { title: f.offer.title, line: f.offer.line, brief: f.offer.brief } }) });
  let r = null;
  try { await run({ id: engine, job: 'talk', system, prompt, cwd, onText: jsonStream((o) => { r ??= o; }), signal, timeoutMs: 25000 }); } catch (e) { if (signal?.aborted) throw e; }
  if (!r) return f; // no answer in time: the quote, date and project were checked by code
  if (r.ok === false) return null;
  const drop = new Set((Array.isArray(r.drop) ? r.drop : []).flatMap((c) => [...rec.tag].filter(([, t]) => t === c).map(([id]) => id)).map((id) => { const a = asks.find((x) => x.id === id); return `${a.t}|${a.sessionId}`; }));
  const evidence = f.evidence.filter((e) => !drop.has(`${e.when}|${e.sessionId}`));
  return evidence.some((e) => e.when === f.when) ? revise({ ...f, evidence }, r) : null;
}
/** Puts the changed sentences in. What was not sent back stays. */
export function revise(f, r) {
  const put = (o, k, max, t = r) => (typeof t?.[k] === 'string' && t[k].trim() ? speech(t[k], max) : o[k]), words = `${put(f, 'title', 80)} ${put(f, 'did', 260)}`;
  const fix = (s) => (RANGE.test(words) ? fixLengths(s, [], words) : s), brief = typeof r.offer?.brief === 'string' && r.offer.brief.length > 80 ? squash(r.offer.brief).slice(0, 2400) : f.offer.brief;
  return { ...f, title: fix(put(f, 'title', 80)), did: fix(put(f, 'did', 260)), should: put(f, 'should', 280), why: put(f, 'why', 240), offer: { ...f.offer, title: put(f.offer, 'title', 80, r.offer ?? {}), line: put(f.offer, 'line', 200, r.offer ?? {}), brief } };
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
  const text = cast.prompt('read'); let n;
  const most = asks.length < 30 ? Math.max(1, Math.min(6, sessions.size || new Set(asks.map((a) => a.sessionId)).size)) : 6; // little typed: few things to say
  const { system, prompt } = fill(text, {
    firstName: firstName ?? 'the player', days, today: dayOf(now),
    people: cast.people.map((p) => `${p.id} \u00b7 ${p.name} \u00b7 ${p.role} \u00b7 makes ${p.makes.join(', ')}`).join('\n'),
    projects: projects.slice(0, 20).map((p) => `${p.name} \u00b7 ${p.sessions} sessions \u00b7 ${p.asks} asks \u00b7 folder can be read: ${p.path ? 'yes' : 'no'}${p.git && (n = fileNames(p.path)).length ? ` \u00b7 text files in it: ${n.join(', ')}` : ''}`).join('\n'),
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
      said = said.then(async () => { const f = await checked; if (!f) { out.dropped.check = (out.dropped.check ?? 0) + 1; return; } if (out.findings.length >= most) return; out.findings.push(f); store.addOffer(f.offer); onFinding(f); });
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
