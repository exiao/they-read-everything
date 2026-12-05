// What can be counted without any AI: how much each ask matters, which asks repeat, which projects there are.
import { words, isCorrection, isAngry, squash } from './text.mjs';

const set = (t) => new Set(words(t));
const overlap = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n || 1); };

/** Adds importance (1 to 10) and the group of near-identical asks. In code: no model call. */
export function weigh(asks) {
  const byWord = new Map(), groups = [];
  for (const a of asks) {
    a.correction = isCorrection(a.text); a.angry = isAngry(a.text); a.group = null;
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
    if (a.text.length > 300) n += 1;
    if (a.nth === 1 && a.text.length > 60) n += 1;
    // Work that is waiting on something, or that somebody else is waiting for.
    if (/\b(?:source|where did|is (?:this|that) true|sent|shipped|board|ceo|customer|launch|deadline|decide|decision|still|leave it|later|tomorrow|next week|by (?:monday|tuesday|wednesday|thursday|friday))\b/i.test(a.text)) n += 1;
    if (a.text.length < 15) n -= 1;
    a.importance = Math.max(1, Math.min(10, n));
  }
  return groups;
}

/** Their chats with this ask, as a person would count them: one message sent twice in ten minutes is one. */
export const distinct = (asks) => [...asks].sort((a, b) => (a.t < b.t ? -1 : 1)).filter((a, i, l) => !l.slice(0, i).some((b) => b.text === a.text && new Date(a.t) - new Date(b.t) < 6e5));
export const chatsOf = (asks) => new Set(distinct(asks).map((a) => a.sessionId)).size;

/** Stretches of one chat with no gap of half an hour. */
export function sittings(bySession) {
  const out = [];
  for (const l of bySession.values()) for (let i = 1, from = 0; i <= l.length; i++) if (i === l.length || new Date(l[i].t) - new Date(l[i - 1].t) >= 18e5) { out.push({ ms: new Date(l[i - 1].t) - new Date(l[from].t), asks: l.slice(from, i) }); from = i; }
  return out;
}
export const spoken = (ms) => { const m = Math.round(ms / 6e4); return m < 100 ? `${m} minute${m === 1 ? '' : 's'}` : `${(m / 60).toFixed(1).replace('.0', '')} hours`; };

/** Projects with their folders, busiest first, and the counts the opening screen shows. Two folders with one name: neither is read. */
export function countAsks(asks, sessions) {
  const pm = new Map();
  for (const a of asks) { const p = pm.get(a.project) ?? { name: a.project, path: null, git: false, ids: new Set(), asks: 0 }; if (p.path && a.path && a.path !== p.path) p.mixed = true; if (!p.path && a.path) Object.assign(p, { path: a.path, git: !!a.git }); p.ids.add(a.sessionId); p.asks++; pm.set(a.project, p); }
  const projects = [...pm.values()].map(({ ids, mixed, ...p }) => ({ ...p, ...(mixed && { path: null, git: false }), sessions: ids.size })).sort((a, b) => b.asks - a.asks);
  const yours = sessions.filter((s) => s.asks);
  return { projects: projects.slice(0, 40), counts: { sessions: yours.length, asks: asks.length, days: new Set(asks.map((a) => squash(a.t).slice(0, 10))).size } };
}
