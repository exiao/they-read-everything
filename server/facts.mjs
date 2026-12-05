// What can be counted without any AI: how much each ask matters, which asks repeat, and the facts people say as they walk in.
import { words, isCorrection, isComplaint, isAngry, trimTo, squash } from './text.mjs';

const MAKE = '\\b(?:make|build|create|design|draw|generate|produce|prototype|animate|turn|render|want|need|give me|mock up)\\b[^.?!\\n]{0,40}?';
// A new one ("a small game"), not work on one that exists ("make the game faster", "a name for the game").
const NEW = "\\b(?:an?|another|some|something|anything|new|few|two|three|\\d+|into)\\b(?:(?!\\b(?:of|for|in|from|the|this|that|about|to|with|on|my|our|your)\\b)[^.?!,\\n]){0,30}?";
const form = (nouns, also = '') => new RegExp(`${MAKE}${NEW}\\b(?:${nouns})\\b${also}`, 'i');
// Biggest first.
const ASKED = [
  ['game', form('video ?games?|games?|mini-?games?')],
  ['film', form('films?|movies?|videos?|trailers?|reels?')],
  ['world', new RegExp(`${MAKE}(?:${NEW}\\b(?:3-?d|three\\.?js)\\b|\\b(?:in|as|into) 3-?d\\b)`, 'i')],
  ['motion', form('animations?|animated|motion graphics?|gifs?', '|^\\W*animate\\b')],
  ['page', form('pages?|websites?|web ?sites?|prototypes?|mocks?|mock-?ups?|wireframes?|dashboards?|apps?|charts?|graphs?|diagrams?|screens?|pictures?|images?|illustrations?|sketch(?:es)?|posters?|infographics?|logos?|icons?|slides?|decks?|layouts?', '|\\b(?:the|this|that|day|week|view) (?:mock|mock-?up|prototype|wireframe)\\b')],
];
export const formAsked = (t) => /^(?:what|how|why|who|when|where|which|is|are|does|did)\b/i.test(t) ? 'words' : ASKED.find(([, re]) => re.test(t))?.[0] ?? 'words';

const set = (t) => new Set(words(t));
const overlap = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n || 1); };

/** Adds kind, form, importance (1 to 10) and the group of near-identical asks. In code: no model call. */
export function weigh(asks) {
  const byWord = new Map(), groups = [];
  for (const a of asks) {
    a.correction = isCorrection(a.text); a.angry = isAngry(a.text); a.form = formAsked(a.text.slice(0, 600)); a.group = null;
    const w = set(a.text.slice(0, 600));
    if (w.size < 3) continue;
    // Compare only with groups that share one of this ask's rarer words.
    const seen = new Set(); let best = null, score = 0;
    for (const x of w) for (const g of byWord.get(x) ?? []) { if (seen.has(g)) continue; seen.add(g); const s = overlap(w, g.w); if (s > score) { score = s; best = g; } }
    if (best && score >= (w.size < 6 ? 0.8 : 0.66)) { best.asks.push(a); a.group = best; } else {
      const g = { w, asks: [a] }; a.group = g; groups.push(g);
      for (const x of w) { const l = byWord.get(x) ?? []; if (l.length < 400) l.push(g); byWord.set(x, l); }
    }
  }
  const inSession = new Map();
  for (const a of asks) { const n = (inSession.get(a.sessionId) ?? 0) + 1; inSession.set(a.sessionId, n); a.nth = n; }
  for (const a of asks) {
    a.of = inSession.get(a.sessionId);
    const again = a.group ? new Set(a.group.asks.map((x) => x.sessionId)).size : 1;
    let n = 2;
    if (a.correction) n += 3;
    if (a.angry) n += 2;
    if (again > 1) n += Math.min(3, again);
    if (a.form !== 'words') n += 1;
    if (a.text.length > 300) n += 1;
    if (a.nth === 1 && a.text.length > 60) n += 1;
    if (/\b(?:source|where did|is (?:this|that) true|sent|shipped|board|ceo|customer|launch|deadline|by (?:monday|tuesday|wednesday|thursday|friday|tomorrow))\b/i.test(a.text)) n += 1;
    if (a.text.length < 15) n -= 1;
    a.importance = Math.max(1, Math.min(10, n));
  }
  return groups;
}

const num = (n) => n.toLocaleString('en-GB');
const ORD = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const ENGINE = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' };
const FORM = { game: 'a game', film: 'a film', world: 'something in 3D', motion: 'an animation', page: 'a page' };
const evidence = (a) => ({ quote: trimTo(a.text, 160), when: a.t, project: a.project, engine: a.engine, sessionId: a.sessionId });

/** Their chats with this ask, as a person would count them: one message sent twice in ten minutes is one. */
export const distinct = (asks) => [...asks].sort((a, b) => (a.t < b.t ? -1 : 1)).filter((a, i, l) => !l.slice(0, i).some((b) => b.text === a.text && new Date(a.t) - new Date(b.t) < 6e5));
export const chatsOf = (asks) => new Set(distinct(asks).map((a) => a.sessionId)).size;
const some = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** Said at once, from the file listing, while the real reading starts. */
export function firstFact(files) {
  const n = {}; for (const f of files) n[f.engine] = (n[f.engine] ?? 0) + 1;
  const parts = Object.entries(n).sort((a, b) => b[1] - a[1]).filter(([e, c]) => c > 1 || e !== 'gemini').map(([e, c]) => `${num(c)} from ${ENGINE[e]}`);
  return parts.length ? { who: 'engineer', text: `${some(files.length, 'chat file')} on this computer. ${parts.join(', ')}. Opening ${files.length === 1 ? 'it' : 'them all'}.` } : null;
}

/** Local hours. A night belongs to the day before until 5 in the morning. */
const lateness = (t) => { const d = new Date(t); const h = d.getHours() + d.getMinutes() / 60; return h < 5 ? h + 24 : h; };
const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Stretches of one chat with no gap of half an hour. */
export function sittings(bySession) {
  const out = [];
  for (const l of bySession.values()) for (let i = 1, from = 0; i <= l.length; i++) if (i === l.length || new Date(l[i].t) - new Date(l[i - 1].t) >= 18e5) { out.push({ ms: new Date(l[i - 1].t) - new Date(l[from].t), asks: l.slice(from, i) }); from = i; }
  return out;
}
export const spoken = (ms) => { const m = Math.round(ms / 6e4); return m < 100 ? `${m} minute${m === 1 ? '' : 's'}` : `${(m / 60).toFixed(1).replace('.0', '')} hours`; };

/** Lines worth meeting again: short, said with feeling, or late at night. The cat brings them. Nobody has written anything about them. */
export function oldLines(asks, people, limit = 24) {
  const focus = people.map((p) => ({ id: p.id, w: new Set(p.focus.flatMap((f) => words(f))) }));
  const good = distinct(asks).filter((a) => a.text.length >= 14 && a.text.length <= 130 && words(a.text).length > 1 && !/\[redacted\]|https?:|^[/$@]|\u2026|\/\w+\/\w+/.test(a.text));
  const score = (a) => (a.angry ? 4 : 0) + (isComplaint(a.text) ? 2 : 0) + (lateness(a.t) >= 23 ? 3 : 0) + (chatsOf(a.group?.asks ?? [a]) > 1 ? 2 : 0) + (/[?]$/.test(a.text) ? 1 : 0) + (a.text.length < 70 ? 1 : 0) + (a.form !== 'words' ? 1 : 0);
  const used = new Map(), out = [];
  for (const a of good.map((x) => [score(x), x]).sort((x, y) => y[0] - x[0]).map((x) => x[1])) {
    const key = a.group ?? a, day = a.t.slice(0, 10); if (used.has(key) || (used.get(day) ?? 0) > 2) continue;
    used.set(key, 1); used.set(day, (used.get(day) ?? 0) + 1);
    const w = words(a.text), who = focus.map((f) => ({ id: f.id, n: w.filter((x) => f.w.has(x)).length })).sort((x, y) => y.n - x.n || (x.id < y.id ? -1 : 1));
    out.push({ ...evidence(a), who: who[0].n ? who[0].id : people[out.length % people.length].id }); if (out.length >= limit) break;
  }
  return out;
}

export function countFacts(asks, sessions, groups) {
  const out = [], add = (who, text, ev) => out.push(ev ? { who, text, evidence: ev } : { who, text });
  const yours = sessions.filter((s) => s.asks);
  if (!asks.length) return { facts: [], counts: { sessions: 0, asks: 0 }, projects: [] };

  // Two folders with one name: nobody can say which is meant, so neither is read.
  const pm = new Map();
  for (const a of asks) { const p = pm.get(a.project) ?? { name: a.project, path: null, git: false, ids: new Set(), asks: 0 }; if (p.path && a.path && a.path !== p.path) p.mixed = true; if (!p.path && a.path) Object.assign(p, { path: a.path, git: !!a.git }); p.ids.add(a.sessionId); p.asks++; pm.set(a.project, p); }
  const projects = [...pm.values()].map(({ ids, mixed, ...p }) => ({ ...p, ...(mixed && { path: null, git: false }), sessions: ids.size })).sort((a, b) => b.asks - a.asks);
  const named = projects.filter((p) => !['scratch', 'your home folder', 'somewhere', 'home'].includes(p.name));
  const top = named[0];
  if (top) add('investor', top.asks > asks.length * 0.3 ? `${num(top.asks)} of the ${num(asks.length)} things you typed were about ${top.name}.` : `You typed ${some(asks.length, 'thing')} into ${some(named.length, 'project')}. The most went to ${top.name}.`);

  const own = (t) => words(t.replace(/(?<!\S)[/$@][\w:./-]+/g, ' ')).length > 2; // not only the names of skills and files
  const rep = groups.filter((g) => own(g.asks[0].text)).map((g) => ({ g, chats: chatsOf(g.asks) })).filter((x) => x.chats > 1 && x.g.asks[0].text.length < 400).sort((a, b) => b.chats - a.chats || b.g.asks.length - a.g.asks.length)[0];
  if (rep) { const last = rep.g.asks.reduce((a, b) => (b.text.length < a.text.length ? b : a)); add('marketer', `You typed \u201c${trimTo(last.text, 70)}\u201d, or close to it, in ${rep.chats} different chats.`, rep.g.asks.slice(-6).map(evidence)); }

  const big = ['game', 'film', 'world', 'motion', 'page'].map((f) => asks.filter((a) => a.form === f)).find((l) => l.length);
  const toSee = asks.filter((a) => a.form !== 'words').length;
  if (big) { const a = big.at(-1); add('designer', `The biggest thing you asked for was ${FORM[a.form]}. About ${num(toSee)} of your ${num(asks.length)} asks ${toSee === 1 ? 'was' : 'were'} for something to look at.`, [evidence(a)]); } else add('designer', `${some(asks.length, 'ask')}. I did not find one for something to look at.`);

  const late = asks.reduce((a, b) => (lateness(b.t) > lateness(a.t) ? b : a));
  if (lateness(late.t) >= 21) add('storyteller', `${new Date(late.t).getHours() < 5 ? 'The night of ' : ''}${ORD.format(new Date(+new Date(late.t) - 5 * 36e5))}, ${clock(late.t)}. You were still typing to your AI.`, [evidence(late)]);

  const wrong = asks.filter((a) => isComplaint(a.text));
  if (wrong.length > 1) add('expert', `You told your AI it got something wrong about ${num(wrong.length)} times.`, wrong.slice(-6).map(evidence));

  const bySession = new Map(); for (const a of asks) bySession.set(a.sessionId, [...(bySession.get(a.sessionId) ?? []), a]);
  const sat = sittings(bySession).sort((a, b) => b.ms - a.ms)[0];
  if (sat?.ms > 15 * 6e4) add('engineer', `You sat with one chat for ${spoken(sat.ms)} without a real break. ${some(sat.asks.length, 'message')}, all yours.`, [evidence(sat.asks[0])]);

  const alone = sessions.length - yours.length;
  add('investor', alone ? `${num(alone)} of ${num(sessions.length)} chats ran with nobody typing in ${alone === 1 ? 'it' : 'them'}.` : `${some(yours.length, 'chat')}, and you were typing in every one. Nothing ran without you.`);

  const days = new Set(asks.map((a) => a.t.slice(0, 10))).size;
  // Said in this order as they walk in: what nobody else could know about you first, totals last.
  const ORDER = ['storyteller', 'expert', 'marketer', 'engineer', 'designer', 'investor'];
  out.sort((a, b) => ORDER.indexOf(a.who) - ORDER.indexOf(b.who));
  return { facts: out.map((f) => ({ ...f, text: squash(f.text) })), projects: projects.slice(0, 40), counts: { files: 0, sessions: yours.length, ranAlone: alone, asks: asks.length, corrections: wrong.length, days } };
}
