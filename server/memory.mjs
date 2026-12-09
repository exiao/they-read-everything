// Memory after Park et al., Generative Agents (arXiv 2304.03442): observations scored by recency, importance and relevance.
// asks.json = what they typed (from the logs). memory.json = what happened in the game.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { words, stem, redact, squash } from './text.mjs';

export const newId = (p) => `${p}${crypto.randomBytes(5).toString('hex')}`;

export function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** The weights are the ones in the paper's code: recency 0.5, relevance 3, importance 2. */
export function retrieve(memories, { focus = [], topic = '', now = new Date().toISOString(), limit = 20, perGroup = 2 } = {}) {
  if (!memories.length) return [];
  const topicWords = new Set(words(topic).map(stem)), focusWords = new Set(focus.flatMap((f) => words(f)).map(stem));
  const bags = memories.map((m) => new Set(words(m.text).map(stem)));
  const df = new Map(); for (const b of bags) for (const w of b) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w) => Math.log(1 + memories.length / (df.get(w) ?? 1));
  const raw = memories.map((m, i) => {
    let rel = 0;
    for (const w of bags[i]) { if (topicWords.has(w)) rel += 2 * idf(w); else if (focusWords.has(w)) rel += idf(w); }
    return { rec: 0.995 ** Math.max(0, (new Date(now) - new Date(m.t)) / 36e5), imp: m.importance ?? 5, rel: rel / Math.sqrt(8 + bags[i].size) };
  });
  const norm = (k) => { const v = raw.map((r) => r[k]), lo = Math.min(...v), hi = Math.max(...v); return (x) => (hi > lo ? (x - lo) / (hi - lo) : 0.5); };
  const [r, p, l] = [norm('rec'), norm('imp'), norm('rel')];
  const scored = memories.map((m, i) => ({ m, score: 0.5 * r(raw[i].rec) + 2 * p(raw[i].imp) + 3 * l(raw[i].rel) })).sort((a, b) => b.score - a.score);
  const used = new Map(), out = [];
  for (const { m, score } of scored) {
    const n = used.get(m.group) ?? 0;
    if (m.group && n >= perGroup) continue; // the same ask ten times is one memory, not ten
    if (m.group) used.set(m.group, n + 1);
    out.push({ ...m, score });
    if (out.length >= limit) break;
  }
  return out;
}

/** What happened in the game: rules they earned, missions started and stopped. */
export function createStore(dir) {
  const file = path.join(dir, 'memory.json');
  const d = { rules: {}, memories: [], killed: [], started: [], engine: null, skip: [], ending: null, ...readJson(file, {}) };
  const save = () => writeJson(file, d);
  const same = (a, b) => a.quote === b.quote || a.title.toLowerCase() === b.title.toLowerCase();
  const note = (m) => ({ title: m.title, quote: m.quote?.text ?? m.quote, at: new Date().toISOString() });
  const store = {
    data: d, dir, save,
    /** What they told this person, and what they told somebody else that holds for everybody. */
    rules: (who) => Object.entries(d.rules).flatMap(([by, l]) => l.filter((r) => by === who || r.all).map((r) => ({ ...r, by }))).sort((a, b) => (a.at < b.at ? -1 : 1)),
    /** All rules across every teammate sorted by `at`, deduplicated nicely. */
    allRules() {
      const items = [];
      for (const [who, list] of Object.entries(d.rules)) {
        for (const r of Array.isArray(list) ? list : []) {
          const text = typeof r?.text === 'string' ? r.text.trim() : '';
          if (!text) continue;
          items.push({ who, text, from: r.from ?? '', at: r.at ?? '', all: !!r.all });
        }
      }
      items.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      const seen = new Set(), out = [];
      for (const item of items) {
        const key = `${item.all ? '*' : item.who}|${item.text.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(item);
      }
      return out;
    },
    addRule(who, text, from, all = false) {
      const t = typeof text === 'string' ? redact(squash(text)).slice(0, 300) : ''; if (!t) return null;
      const r = { text: t, from, at: new Date().toISOString(), all };
      d.rules[who] = [...(d.rules[who] ?? []).filter((x) => x.text.toLowerCase() !== t.toLowerCase()), r].slice(-20);
      save(); return { ...r, by: who };
    },
    /** Removes a rule by case-insensitive trimmed text match for `who`, or across all teammates when `!who`. */
    removeRule(who, text) {
      const needle = typeof text === 'string' ? squash(text).toLowerCase() : '';
      if (!needle) return false;
      const targets = who ? [who] : Object.keys(d.rules);
      let removed = false;
      for (const id of targets) {
        const list = d.rules[id];
        if (!Array.isArray(list) || !list.length) continue;
        const next = list.filter((x) => squash(x?.text ?? '').toLowerCase() !== needle);
        if (next.length !== list.length) {
          if (next.length) d.rules[id] = next;
          else delete d.rules[id];
          removed = true;
        }
      }
      if (removed) save();
      return removed;
    },
    /** The rule a note became, said again as what holds for any piece. -> the rule as stored (redacted), or null when it was not there. */
    replaceRule(who, from, to) {
      const r = d.rules[who]?.find((x) => x.text === from), t = redact(squash(to)).slice(0, 300); if (!r || !t) return null;
      d.rules[who] = d.rules[who].filter((x) => x === r || x.text.toLowerCase() !== t.toLowerCase()); r.text = t; save(); return t;
    },
    shareRule(who, text) { const r = d.rules[who]?.find((x) => x.text === text); if (!r || r.all) return false; r.all = true; save(); return true; },
    /** who = null: the whole room knows. */
    remember(who, kind, text, importance = 6) {
      d.memories.push({ id: newId('g'), who, kind, text: redact(squash(text)).slice(0, 500), t: new Date().toISOString(), importance });
      if (d.memories.length > 400) d.memories.splice(0, d.memories.length - 400);
      save();
    },
    known: (who) => d.memories.filter((m) => !m.who || m.who === who),
    /** Stopped (`killed`, as it was first called): never on the board again, nor the same work in other words. Started: not offered twice. */
    addKilled(m) { if (!store.isKilled(note(m))) { d.killed = [...d.killed, note(m)].slice(-100); save(); } },
    isKilled: (m) => d.killed.some((k) => same(k, note(m))),
    addStarted(m) { if (!d.started.some((k) => same(k, note(m)))) { d.started = [...d.started, note(m)].slice(-100); save(); } },
  };
  return store;
}
