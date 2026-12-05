// What people say: a conversation, an answer to "that's not right", and the last word about the month.
import { THING } from './cast.mjs';
import { run } from './engines.mjs';
import { newId, retrieve } from './memory.mjs';
import { fill, askLine, dayOf, findingText } from './prompts.mjs';
import { recordsOf, revise } from './read.mjs';
import { findQuote, jsonStream, redact, speech, squash } from './text.mjs';

const HELD = /^\s*(?:[*`-]+\s*)?(?:OFFER|RULE|CLAIM)\b/, HELD_START = ['OFFER', 'RULE', 'CLAIM'];
/** Where a quotation starts that has not ended yet, or -1. The marks before it on the line come in pairs. */
function openQuote(line) {
  const marks = [...line.matchAll(/["“”]/g)];
  if (marks.length % 2) return marks.at(-1).index;
  const rest = line.replace(/(?<!\w)['‘](?:[^'‘’]|(?<=\w)['’](?=\w))+['’](?!\w)/g, (m) => ' '.repeat(m.length));
  return /(?<![\w'’])['‘](?=\w|$)[^'‘]*$/.exec(rest)?.index ?? -1;
}
/**
 * Passes speech through as it arrives. Holds back the OFFER, RULE and CLAIM lines, and holds a quotation until it ends:
 * words in quotation marks that nobody typed lose the marks. Long dashes become commas.
 */
export function speechFilter(onText, isReal) {
  let line = '', sent = 0, held = '', holding = false;
  const honest = (m, q) => (q.trim().split(/\s+/).length < 4 || isReal(q) ? m : q);
  const flush = (final) => {
    if (holding) return;
    let upto = line.length;
    if (!final) {
      const open = openQuote(line);
      if (open >= sent && line.length - open < 400) upto = open;
      const dash = /\s*[—–]?\s*$/.exec(line); if (dash) upto = Math.min(upto, dash.index);
      const start = line.trimStart(); if (start.length < 6 && HELD_START.some((w) => w.startsWith(start.slice(0, 5)))) return;
    }
    if (upto <= sent) return;
    const out = line.slice(sent, upto).replace(/["“]([^"“”]{2,400})["”]/g, honest).replace(/(?<!\w)['‘]((?:[^'‘’]|(?<=\w)['’](?=\w)){2,400})['’](?!\w)/g, honest).replace(/\s*[—–]\s*/g, ', ').replace(/\*\*|^#+\s/g, '');
    sent = upto; if (out) onText(out);
  };
  const push = (chunk) => {
    for (const part of chunk.split(/(\n)/)) {
      if (part === '\n') { flush(true); if (!holding && line.trim()) onText('\n'); if (holding) held += '\n'; holding = false; line = ''; sent = 0; continue; }
      if (!part) continue;
      line += part;
      if (holding) held += part; else if (HELD.test(line)) { holding = true; held += line; } else flush(false);
    }
  };
  /** -> { OFFER: [...], RULE: [...], CLAIM: [...] } */
  return { push, end() { flush(true); const out = { OFFER: [], RULE: [], CLAIM: [] }; for (const m of held.matchAll(/(OFFER|RULE|CLAIM)[^{\n]*(\{.*\})/g)) try { out[m[1]].push(JSON.parse(m[2])); } catch { /* not whole */ } return out; } };
}

export async function talk({ engine, cwd, cast, store, asks, now, read, who, text, firstName, works, signal, onDelta, onOffer, onRule = () => {} }) {
  const p = cast.person(who), said = redact(squash(text)).slice(0, 2000);
  const finding = read?.findings?.find((f) => f.who === who && !store.isWrong(f));
  const recent = (store.data.talks[who] ?? []).slice(-10);
  const topic = [said, ...recent.slice(-3).map((t) => t.text)].join(' ');
  const typed = retrieve(asks, { focus: p.focus, topic, now, limit: 14 }).sort((a, b) => (a.t < b.t ? -1 : 1));
  const game = retrieve(store.known(who), { focus: p.focus, topic, limit: 8 });
  const made = works.filter((w) => w.state === 'ready').slice(-6).map((w) => `${cast.person(w.who)?.name} made ${THING[w.format]} called "${w.title}"${w.summary ? ` and said: ${w.summary}` : ''}${w.kept ? ' They kept it.' : ''}`);
  const { system, prompt } = fill(cast.prompt('talk'), {
    firstName: firstName ?? 'the player', today: dayOf(now), domain: read?.domain || 'not known yet', makes: p.makes.join(', '),
    team: cast.people.map((x) => `${x.name}, ${x.role.toLowerCase()}, makes ${x.makes.join(', ')}`).join('\n'),
    rules: store.rules(who).map((r) => r.text).join('\n') || 'none yet', finding: findingText(finding),
    memories: [...typed.map((a) => askLine(a, now)), ...game.map((m) => `In this game: ${m.text}`), ...made].join('\n') || 'nothing yet',
    history: recent.map((t) => `${t.from === 'player' ? 'Player' : p.name}: ${t.text}`).join('\n') || '(just started)',
    text: said,
  }, { before: p.body });

  let reply = '';
  const isReal = (q) => findQuote(said, q) || recent.some((t) => findQuote(t.text, q)) || asks.some((a) => findQuote(a.text, q)) || [finding?.title, finding?.did, finding?.should, finding?.why].some((s) => s && findQuote(s, q));
  const f = speechFilter((d) => { reply += d; onDelta(d); }, isReal);
  await run({ id: engine, job: 'talk', system, prompt, cwd, onText: f.push, signal, timeoutMs: 90000 });
  const lines = f.end(), offers = lines.OFFER.slice(0, 2).map((o) => {
    // A form that they do not make goes to the person who does, instead of quietly turning into one that they do.
    const format = cast.format(o.format) ? o.format : p.makes[0], maker = p.makes.includes(format) ? who : cast.format(format).owner;
    const project = read?.projects?.find((x) => x.name === o.project) ?? { name: null, path: null };
    return store.addOffer({ id: newId('o'), who: maker, format, title: speech(o.title || said, 80), brief: squash(o.brief || said).slice(0, 2400), line: speech(o.line || '', 200), project: project.name, projectPath: project.path, git: !!project.git });
  });
  offers.forEach(onOffer);
  // A rule is what they say here, not one read in their records: most of its words are in what they just typed.
  const theirs = (t) => { const w = String(t ?? '').toLowerCase().match(/[a-z0-9%]{3,}/g) ?? [], s = said.toLowerCase(); return w.length > 0 && w.filter((x) => s.includes(x)).length >= Math.min(2, w.length) && w.filter((x) => s.includes(x)).length * 2 >= w.length; };
  for (const r of lines.RULE.slice(0, 1).filter((x) => theirs(x.text))) { const rule = store.addRule(who, r.text, 'said in the room', r.everyone === true); if (rule) onRule(rule); }
  store.said(who, 'player', said); store.said(who, who, reply);
  store.remember(who, 'told', `They said to ${p.name}: ${said}`, said.length > 60 ? 6 : 4);
  return { reply: reply.trim(), offers };
}

/** They said what was wrong with it. One answer: what was right and what was not, and the claim put right, or taken back. */
export async function correct({ engine, cwd, cast, store, asks, now, days, facts, finding, text, firstName, signal, onDelta, onFinding }) {
  const p = cast.person(finding.who), said = redact(squash(text)).slice(0, 600), rec = await recordsOf(finding, { asks, facts });
  const { system, prompt } = fill(cast.prompt('correct'), { firstName: firstName ?? 'the player', today: dayOf(now), days, records: rec.text, finding: JSON.stringify({ title: finding.title, did: finding.did, quote: finding.quote, should: finding.should, why: finding.why, offer: { title: finding.offer.title, line: finding.offer.line, brief: finding.offer.brief } }), correction: said }, { before: p.body });
  let reply = '';
  const f = speechFilter((d) => { reply += d; onDelta(d); }, (q) => findQuote(said, q) || asks.some((a) => findQuote(a.text, q)));
  await run({ id: engine, job: 'talk', system, prompt, cwd, onText: f.push, signal, timeoutMs: 60000 });
  // No CLAIM line: nothing was decided, and the claim stays as it was.
  const claim = f.end().CLAIM[0], keep = !claim || claim.keep !== false, next = keep ? (claim ? revise(finding, claim) : finding) : null;
  store.said(finding.who, 'player', said); store.said(finding.who, finding.who, reply);
  // The whole room knows it from now on, so nobody builds on the mistake.
  store.remember(null, 'wrong', `${p.name} said "${finding.title}". They corrected it: ${said}`, 10);
  if (!keep) store.addWrong(finding, said);
  onFinding(next);
  return next;
}

/** When all six forms have been made: everybody says one thing about the month. */
export async function lastWords({ engine, cwd, cast, store, read, works, now, firstName, signal }) {
  const made = works.filter((w) => w.state === 'ready').map((w) => `${cast.person(w.who)?.name}: ${THING[w.format]} called "${w.title}"${w.summary ? `, "${w.summary}"` : ''}`);
  const { system, prompt } = fill(cast.prompt('ending'), {
    firstName: firstName ?? 'the player', today: dayOf(now), team: cast.people.map((p) => `${p.id} · ${p.name} · ${p.role}`).join('\n'),
    findings: (read?.findings ?? []).filter((f) => !store.isWrong(f)).map((f) => `${f.who}: ${findingText(f)}`).join('\n\n') || 'none',
    made: made.join('\n') || 'nothing', rules: cast.people.flatMap((p) => (store.data.rules[p.id] ?? []).map((r) => `to ${p.name}: ${r.text}`)).join('\n') || 'none',
  });
  const out = { title: '', lines: [] };
  await run({ id: engine, job: 'talk', system, prompt, cwd, signal, timeoutMs: 60000, onText: jsonStream((o) => { if (o.title) out.title = speech(o.title, 60); else if (cast.person(o.who) && o.text && !out.lines.some((l) => l.who === o.who)) out.lines.push({ who: o.who, text: speech(o.text, 90) }); }) });
  return out.lines.length ? out : null;
}
