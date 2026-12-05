// What can be counted without any AI: how much each ask matters, which asks repeat, and the facts people say as they walk in.
import { words, isCorrection, isAngry, trimTo, squash } from './text.mjs';

const MAKE = '\\b(?:make|made|build|create|design|draw|generate|produce|prototype|animate|turn|render|write|code|want|need|give me)\\b[^.?!\\n]{0,70}?';
// Biggest first.
const ASKED = [
  ['game', new RegExp(`${MAKE}\\b(?:video ?game|games?)\\b(?! ?plan)`, 'i')],
  ['film', new RegExp(`${MAKE}\\b(?:films?|movies?|videos?|trailer|sizzle reel|reels?)\\b`, 'i')],
  ['world', new RegExp(`${MAKE}\\b(?:3d|three\\.?js|3-d)\\b`, 'i')],
  ['motion', new RegExp(`${MAKE}\\b(?:animations?|animated|motion graphics?|gif)\\b|\\banimate\\b`, 'i')],
  ['page', new RegExp(`${MAKE}\\b(?:web ?pages?|websites?|landing pages?|html|prototypes?|mock-?ups?|wireframes?|dashboards?|apps?|charts?|diagrams?|screens?)\\b`, 'i')],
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

/** Said at once, from the file listing, while the real reading starts. */
export function firstFact(files) {
  const n = {}; for (const f of files) n[f.engine] = (n[f.engine] ?? 0) + 1;
  const parts = Object.entries(n).sort((a, b) => b[1] - a[1]).filter(([e, c]) => c > 1 || e !== 'gemini').map(([e, c]) => `${num(c)} from ${ENGINE[e]}`);
  return parts.length ? { who: 'engineer', text: `${num(files.length)} chat files on this computer. ${parts.join(', ')}. Opening them all.` } : null;
}

/** Local hours. A night belongs to the day before until 5 in the morning. */
const lateness = (t) => { const d = new Date(t); const h = d.getHours() + d.getMinutes() / 60; return h < 5 ? h + 24 : h; };
const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function countFacts(asks, sessions, groups) {
  const out = [], add = (who, text, ev) => out.push(ev ? { who, text, evidence: ev } : { who, text });
  const yours = sessions.filter((s) => s.asks);
  if (!asks.length) return { facts: [], counts: { sessions: 0, asks: 0 }, projects: [] };

  // Two folders with one name: nobody can say which is meant, so neither is read.
  const pm = new Map();
  for (const a of asks) { const p = pm.get(a.project) ?? { name: a.project, path: null, ids: new Set(), asks: 0 }; if (p.path && a.path && a.path !== p.path) p.mixed = true; p.path ??= a.path; p.ids.add(a.sessionId); p.asks++; pm.set(a.project, p); }
  const projects = [...pm.values()].map(({ ids, mixed, ...p }) => ({ ...p, path: mixed ? null : p.path, sessions: ids.size })).sort((a, b) => b.asks - a.asks);
  const named = projects.filter((p) => !['scratch', 'your home folder', 'somewhere', 'home'].includes(p.name));
  const top = named[0];
  if (top) add('investor', top.asks > asks.length * 0.3 ? `${num(top.asks)} of the ${num(asks.length)} things you typed were about ${top.name}.` : `You typed ${num(asks.length)} things into ${num(named.length)} projects. The most went to ${top.name}.`);

  const own = (t) => words(t.replace(/(?<!\S)[/$@][\w:./-]+/g, ' ')).length > 2; // not only the names of skills and files
  const rep = groups.filter((g) => own(g.asks[0].text)).map((g) => ({ g, chats: new Set(g.asks.map((a) => a.sessionId)).size })).filter((x) => x.chats > 1 && x.g.asks[0].text.length < 400).sort((a, b) => b.chats - a.chats || b.g.asks.length - a.g.asks.length)[0];
  if (rep) { const last = rep.g.asks.reduce((a, b) => (b.text.length < a.text.length ? b : a)); add('marketer', `You typed \u201c${trimTo(last.text, 70)}\u201d, or close to it, in ${rep.chats} different chats.`, rep.g.asks.slice(-6).map(evidence)); }

  const big = ['game', 'film', 'world', 'motion', 'page'].map((f) => asks.filter((a) => a.form === f)).find((l) => l.length);
  const toSee = asks.filter((a) => a.form !== 'words').length;
  if (big) { const a = big.at(-1); add('designer', `The biggest thing you asked for was ${FORM[a.form]}. ${num(toSee)} of your ${num(asks.length)} asks ${toSee === 1 ? 'was' : 'were'} for something to look at.`, [evidence(a)]); } else add('designer', `${num(asks.length)} asks, and not one was for something to look at. Words, every time.`);

  const late = asks.reduce((a, b) => (lateness(b.t) > lateness(a.t) ? b : a));
  if (lateness(late.t) >= 21) add('storyteller', `${ORD.format(new Date(+new Date(late.t) - 5 * 36e5))}, ${clock(late.t)}. You were still typing to your AI.`, [evidence(late)]);

  const wrong = asks.filter((a) => a.correction);
  if (wrong.length > 1) add('expert', `You told your AI it was wrong ${num(wrong.length)} times.`, wrong.slice(-6).map(evidence));

  const bySession = new Map(); for (const a of asks) bySession.set(a.sessionId, [...(bySession.get(a.sessionId) ?? []), a]);
  // Sitting time: gaps of more than half an hour mean the person went away.
  let sat = { ms: 0 };
  for (const l of bySession.values()) { let ms = 0; for (let i = 1; i < l.length; i++) { const g = new Date(l[i].t) - new Date(l[i - 1].t); if (g < 18e5) ms += g; } if (ms > sat.ms) sat = { ms, l }; }
  if (sat.ms > 15 * 6e4) { const m = Math.round(sat.ms / 6e4); add('engineer', `You sat with one chat for ${m < 90 ? `${m} minutes` : `${(m / 60).toFixed(1).replace('.0', '')} hours`}. ${sat.l.length} messages, all yours.`, [evidence(sat.l[0])]); }

  const alone = sessions.length - yours.length;
  add('investor', alone ? `${num(alone)} of ${num(sessions.length)} chats ran with nobody typing in them.` : `${num(yours.length)} chats, and you were typing in every one. Nothing ran without you.`);

  const days = new Set(asks.map((a) => a.t.slice(0, 10))).size;
  // Said in this order as they walk in: what nobody else could know about you first, totals last.
  const ORDER = ['storyteller', 'expert', 'marketer', 'engineer', 'designer', 'investor'];
  out.sort((a, b) => ORDER.indexOf(a.who) - ORDER.indexOf(b.who));
  return { facts: out.map((f) => ({ ...f, text: squash(f.text) })), projects: projects.slice(0, 40), counts: { files: 0, sessions: yours.length, ranAlone: alone, asks: asks.length, corrections: wrong.length, days } };
}
