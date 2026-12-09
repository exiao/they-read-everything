// The reading: one model call reads the month and proposes up to five Missions. Code checks every one of them:
// the quote was typed (verbatim), its date and project come from the log, the chat count is counted, the folder and
// its git state are looked at on disk, the file name and where it lands are decided here. Then a quick fact check.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run, cannotWork } from './engines.mjs';
import { retrieve } from './memory.mjs';
import { fill, inert, askLineWithId, dayOf, dayTime, weekday } from './prompts.mjs';
import { findQuote, jsonStream, speech, squash, trimTo, words, stem, redact } from './text.mjs';
import { chatsOf, distinct, sittings, spoken } from './asks.mjs';
import { aiTurns } from './logs.mjs';
import { fileNames } from './folder.mjs';
import { headOf } from './git.mjs';
import { KINDS, EXT } from './cast.mjs';
import crypto from 'node:crypto';
import { sessionOf } from './sessions.mjs';

const PER_PERSON = 10, ALL = 180, TURNS = 55, MOST = 5, BIG = new Set(['world', 'film', 'game']);
// What the fact check may read: every typed line from just before the first cited one to the end of each cited chat. A chat
// too long for this is not checked in part: its card stays off the board.
const RECORD_BUDGET = 60000;

/** ~/code/shop for a folder in the home folder; the whole path otherwise (also the game's own folder under TEAM_HOME). */
export const tilde = (p) => (p && (p === os.homedir() || p.startsWith(os.homedir() + path.sep)) ? `~${p.slice(os.homedir().length)}` : p);
export const slugOf = (s, max = 40) => { const w = squash(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return (w.length <= max ? w : w.slice(0, max).replace(/-[^-]*$/, '')) || 'work'; };
/** The job a mission becomes has the same number, so that where it lands is known before it starts. */
export const workIdOf = (m) => `w${m.id.slice(1)}`;
const LINK = /^(?:a|an|the|of|to|for|and|or|but|with|without|where|when|that|which|who|in|on|at|by|from|so|your|their|its|is|are|was|into|about)$/i;
/** At most n words, never ending on one that leads somewhere ("the", "where"). */
const upTo = (s, n, more = '') => {
  let w = speech(s, 300).split(/\s+/); if (w.length <= n) return w.join(' ');
  w = [w[0], ...w.slice(1).filter((x) => !/^(?:a|an|the)$/i.test(x))]; // "a", "an" and "the" go before any word that means something
  if (w.length <= n) return w.join(' ');
  let l = w.slice(0, n);
  // Cut where a clause ends, if one does far enough in, so that it never stops in the middle of a thought.
  const end = l.findLastIndex((x, i) => i >= 4 && /[,;:.!?]$/.test(x));
  if (end >= 0) return l.slice(0, end + 1).join(' ').replace(/[,;:]$/, '.');
  while (l.length > 3 && LINK.test(l.at(-1).replace(/[,;:]$/, ''))) l.pop();
  return l.join(' ').replace(/[,;:]$/, '') + more;
};

/**
 * How a job meets the project:
 *   repo    code, on a new branch of their git project
 *   patch   code with Gemini, which cannot be held to one folder: a patch file
 *   folder  anything else with a project folder (git or not): made apart, then copied in under a free name when it is delivered
 *   local   no folder: it stays with the team
 */
export function placeOf({ kind, project: p }, engine) {
  if (kind === 'code') return engine === 'gemini' || engine === 'neon' ? 'patch' : 'repo';
  return p?.path ? 'folder' : 'local';
}
/** Where a mission ends up. Decided here, never by the model. */
export function landsFor(m, { engine, engineFor, workRoot }) {
  const { project: p, deliverable: d } = m; engine = engineFor?.(d.kind) ?? engine;
  const local = (file) => tilde(path.join(workRoot, workIdOf(m), file));
  return {
    patch: () => local(`${m.slug}.patch`),
    repo: () => `branch team/${m.slug} in ${tilde(p.path)}`,
    folder: () => tilde(path.join(p.path, d.file)),
    local: () => local(d.file),
  }[placeOf({ kind: d.kind, project: p }, engine)]();
}
/** Titles and reasons within their length, and the branch name and landing place that follow from the title. */
export function settle(m, ctx) {
  const title = upTo(m.said.title, 8), why = upTo(m.said.why, 14, '…'), slug = slugOf(title);
  const file = m.deliverable.kind === 'code' ? null : m.fileFrom ? m.deliverable.file : `${slugOf(title, 50)}${EXT[m.deliverable.kind]}`;
  const out = { ...m, title, why, slug, deliverable: { ...m.deliverable, file } };
  return { ...out, lands: landsFor(out, ctx) };
}
/** What the board and the recording see. The brief and the evidence stay in the server. */
export const publicMission = (m) => m && ({ id: m.id, who: m.who, from: m.from ?? 'month', title: m.title, why: m.why, quote: m.quote, deliverable: m.deliverable, project: { name: m.project.name, path: m.project.path, git: m.project.git }, lands: m.lands, workId: m.workId ?? null });

/** Folder and git state, looked at now. A folder that is gone, or two folders under one name, cannot be used. */
async function onDisk(p) {
  if (!p?.path) return { name: p?.name ?? null, path: null, git: false };
  let dir = false; try { dir = fs.statSync(p.path).isDirectory(); } catch { /* gone */ }
  return { name: p.name, path: dir ? p.path : null, git: dir && !!(await headOf(p.path)) };
}
/** The busiest projects as they are on disk now, and the lines a prompt shows for them. */
export const projectsOnDisk = (projects) => Promise.all(projects.slice(0, 20).map(async (p) => ({ ...p, ...(await onDisk(p)) })));
export const projectLines = (shown) => shown.map((p) => `${p.name} · ${p.sessions} chats · folder: ${p.path ? 'yes' : 'no'} · git: ${p.git ? 'yes' : 'no'}${p.path ? ` · files: ${fileNames(p.path, 30, 3).join(', ') || 'none'}` : ''}`).join('\n') || 'none';

/**
 * Turns what the model said into a Mission, or { reason } when it cannot stand.
 * ctx: { asks, byId, cast, projects, store, used, load: Map(who -> n), engine, workRoot }
 */
export async function checkMission(raw, ctx) {
  const { asks, byId, cast, projects, store, used, load } = ctx, no = (reason) => ({ mission: null, reason });
  if (!cast.person(raw?.who) || !raw.title || !raw.why) return no('shape');
  const kind = KINDS.includes(raw.deliverable?.kind ?? raw.deliverable) ? raw.deliverable?.kind ?? raw.deliverable : null;
  if (!kind) return no('kind');
  const q = squash(raw.quote);
  if (q.length < 4) return no('quote');
  let ask = byId.get(raw.quoteFrom), quote = ask && findQuote(ask.text, q);
  if (!quote) { const other = q.length >= 12 && asks.find((a) => findQuote(a.text, q)); if (other) { ask = other; quote = findQuote(other.text, q); } } // the right words under the wrong id
  if (!quote) return no('quote');
  if (quote.length > 160) quote = trimTo(quote, 160);
  if (used.has(quote) || used.has(ask.id)) return no('same line twice');

  const cited = new Map([[ask.id, ask]]);
  for (const e of Array.isArray(raw.evidence) ? raw.evidence : []) { const a = byId.get(typeof e === 'string' ? e : e?.id); if (a) cited.set(a.id, a); }
  for (const a of ask.group?.asks ?? []) if (cited.size < 12) cited.set(a.id, a);
  const list = distinct([...cited.values()]);
  // The number beside the quote: chats where those same words were typed, and nothing else that was cited.
  const qw = new Set(words(quote)), alike = (a) => a.group === ask.group || (qw.size > 2 && words(a.text).filter((x) => qw.has(x)).length >= qw.size * 0.5);
  const chats = Math.max(chatsOf(ask.group?.asks ?? [ask]), chatsOf(list.filter(alike)));

  const title = speech(raw.title, 120), why = speech(raw.why, 200), brief = squash(raw.brief ?? '').slice(0, 2400); // capped after the check, which may shorten them
  if (store.isKilled({ title, quote })) return no('killed before');
  const named = projects.find((p) => p.name === raw.project) ?? projects.find((p) => p.name === ask.project) ?? { name: ask.project, path: ask.path };
  const project = await onDisk(named);
  if (kind === 'code' && !project.git) return no('code needs a repo');

  // Who does it: the one the model chose if they make this and are free, else whoever makes it and cares most about it.
  const topic = new Set(words(`${title} ${why} ${brief}`).map(stem));
  const fit = (p) => p.focus.flatMap((f) => words(f)).map(stem).filter((w) => topic.has(w)).length;
  const free = (p) => p.makes.includes(kind); // who is full is decided when the card stands (readMissions), where a held card can give up its slot
  const chosen = cast.person(raw.who), who = free(chosen) ? chosen : cast.people.filter(free).sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || fit(b) - fit(a))[0];
  if (!who) return no('nobody free');

  const hex = crypto.randomBytes(5).toString('hex'), asked = squash(String(raw.file ?? '').replace(/\.[a-z0-9]+$/i, ''));
  const file = kind === 'code' || !/[a-z0-9]/i.test(asked) ? null : `${slugOf(asked, 50)}${EXT[kind]}`; // else named after the title
  const m = settle({
    id: `k${hex}`, workId: null, who: who.id, said: { title, why }, fileFrom: !!file,
    quote: { text: quote, t: ask.t, project: ask.project, chats, session: ask.file ? sessionOf(ask) : null, turn: ask.file ? ask.nth : null },
    deliverable: { kind, file }, project, brief,
    evidence: list.map((a) => ({ quote: a === ask ? quote : trimTo(a.text, 160), when: a.t, sessionId: a.sessionId })),
  }, ctx);
  used.add(quote).add(ask.id); // the teammate's load is counted when the card stands (readMissions), not when it is proposed
  return { mission: m };
}

/**
 * Everything the logs hold round what a mission rests on: the cited lines and what was typed round them, every later line of
 * those chats, what the AI said before each cited line, how its answer began and ended, and the last thing it said in the chat.
 * The outcome of an ask is often at the end of the turn or further down the chat, so the check needs all of it.
 */
export async function recordsOf(m, { asks, narrow = false }) {
  const when = m.quote?.t ?? m.when, key = new Set(m.evidence.map((e) => `${e.when}|${e.sessionId}`)), isCited = (a) => key.has(`${a.t}|${a.sessionId}`), chats = [...new Set(m.evidence.map((e) => e.sessionId))];
  const lists = chats.map((id) => asks.filter((a) => a.sessionId === id));
  // The check: every line from just before the first cited one to the end, whole (a withdrawal can be anywhere further down,
  // at the end of a long message too). The plan (`narrow`): only the cited lines and the two either side of each.
  const near = lists.flatMap((l) => { const first = l.findIndex(isCited); return first < 0 ? [] : narrow ? l.filter((a, i) => l.slice(Math.max(0, i - 2), i + 3).some(isCited)) : l.slice(Math.max(0, first - 2)); });
  const said = (a) => (narrow ? trimTo(a.text, tag.has(a.id) ? 700 : 300) : squash(a.text));
  const cited = near.filter(isCited), nextOf = (a) => { const l = lists.find((x) => x.includes(a)); return l?.[l.indexOf(a) + 1]?.t ?? null; };
  const turns = await aiTurns(cited.map((a) => ({ id: a.id, t: a.t, until: nextOf(a), file: a.file, engine: a.engine, quote: m.evidence.find((e) => e.when === a.t && e.sessionId === a.sessionId).quote })));
  const no = new Map(chats.map((id, i) => [id, i + 1])), tag = new Map(cited.sort((a, b) => (a.t < b.t ? -1 : 1)).map((a, i) => [a.id, `c${i + 1}`]));
  const lasted = lists.flatMap((l, i) => sittings(new Map([[0, l]])).filter((x) => x.ms > 3e5 && x.asks.some(isCited)).map((x) => `Counted: chat ${i + 1}, ${dayOf(x.asks[0].t)}, ${dayTime(x.asks[0].t).slice(11)} to ${dayTime(x.asks.at(-1).t).slice(11)}: ${spoken(x.ms)}, ${x.asks.length} messages.`));
  const line = (a) => { const t = tag.has(a.id) && turns.get(a.id); return `${t?.said ? `(the AI had just said: "${t.said}")\n` : ''}${tag.has(a.id) ? `[${tag.get(a.id)}] ` : ''}${weekday(a.t)} ${dayTime(a.t)} · ${a.project} · chat ${no.get(a.sessionId)}, message ${a.nth} of ${a.of} · "${said(a)}"${a.cut ? " [the message goes on; the rest was not kept]" : ""}${a.pasted ? ` · pasted with it, not their words: "${trimTo(a.pasted, 200)}"` : ''}${t?.next ? `\n(the AI answered: "${t.next}")` : ''}${t?.end ? `\n(the AI ended that answer with: "${t.end}")` : ''}`; };
  const finals = chats.map((id) => { const t = cited.filter((a) => a.sessionId === id).map((a) => turns.get(a.id)).find((x) => x?.final); return t ? `(the last thing the AI said in chat ${no.get(id)}: "${t.final}")` : null; }).filter(Boolean);
  const text = [...lasted, ...near.sort((a, b) => (a.t < b.t ? -1 : 1)).map(line), ...(narrow ? [] : finals)].join('\n'), tooLong = text.length > RECORD_BUDGET; // a message kept only in part says so in its line, and the check counts it as unknown (check.md)
  return { text: tooLong ? text.slice(0, RECORD_BUDGET) : text, tooLong, tag, echo: cited.some((a) => turns.get(a.id)?.echo && a.t === when) };
}

/** Before it goes on the board: is it still to do, and does the record carry every word of the reason? Corrects, or drops it. */
export async function factCheck(m, { engine, fallback = engine, onDown = () => {}, cwd, cast, asks, days, now = null, signal }) {
  const rec = await recordsOf(m, { asks });
  if (rec.echo) return null; // the AI's own sentence, pasted back
  if (rec.tooLong) return { tooLong: true }; // part of a chat is no check: a later line that takes it back could be in the part not read
  const { system, prompt } = fill(cast.prompt('check'), { days, today: now ? dayOf(now) : 'not known', records: rec.text, mission: JSON.stringify({ title: m.said.title, why: m.said.why, quote: m.quote.text, kind: m.deliverable.kind, brief: m.brief }) });
  let r = null;
  // Each attempt keeps its own answer, and only an attempt that finished gives the verdict.
  const ask = async (id) => { let got = null; await run({ id, job: 'check', system, prompt, cwd, onText: jsonStream((o) => { got ??= o; }), signal, timeoutMs: 45000 }); return got; };
  try { r = await ask(engine); } catch (e) {
    if (signal?.aborted) throw e;
    if (!cannotWork(e)) return null;
    // The reviewer cannot work now (signed out, out of its limit): the player's own agent checks instead.
    if (fallback === engine) return { err: e };
    onDown(engine);
    try { r = await ask(fallback); } catch (e2) { if (signal?.aborted) throw e2; return { err: e2 }; } // the reading says why the board is empty
  }
  if (!r) return null; // unchecked is not on the board: whether it is still to do is the one thing code cannot see
  if (r.ok === false) return { no: redact(speech(String(r.reason ?? ''), 120)) };
  const put = (k) => (typeof r[k] === 'string' && r[k].trim() ? speech(r[k], 200) : m.said[k]);
  return { ...m, said: { title: put('title'), why: put('why') }, brief: typeof r.brief === 'string' && r.brief.length > 80 ? squash(r.brief).slice(0, 2400) : m.brief };
}

/** Robustly parses batch fact-check verdicts from {"results":[...]}, a JSON array, or NDJSON lines. */
export function parseBatchVerdicts(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  const validItem = (x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.ok === 'boolean';
  const tryJson = (raw) => {
    try {
      const v = JSON.parse(raw);
      if (Array.isArray(v)) { const items = v.filter(validItem); return items.length ? items : null; }
      if (v && typeof v === 'object' && Array.isArray(v.results)) { const items = v.results.filter(validItem); return items.length ? items : null; }
      if (validItem(v)) return [v];
    } catch { /* try next shape */ }
    return null;
  };
  const unfenced = s.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
  const direct = tryJson(unfenced);
  if (direct) return direct;
  const objMatch = /\{[\s\S]*"results"\s*:\s*\[[\s\S]*\][\s\S]*\}/.exec(unfenced);
  if (objMatch) { const got = tryJson(objMatch[0]); if (got) return got; }
  const arrMatch = /\[[\s\S]*\]/.exec(unfenced);
  if (arrMatch) { const got = tryJson(arrMatch[0]); if (got) return got; }
  const collected = [];
  const feed = jsonStream((o) => {
    if (Array.isArray(o?.results)) { for (const x of o.results) if (validItem(x)) collected.push(x); }
    else if (validItem(o)) collected.push(o);
  });
  feed(unfenced);
  return collected.length ? collected : null;
}

/**
 * Checks a batch of candidate missions in ONE fast LLM call using prompts/check-batch.md.
 * Builds all log records in parallel in Node, drops echoes and over-budget chats immediately,
 * and falls back cleanly to parallel single factCheck() calls if check-batch is absent or unparseable.
 */
export async function factCheckBatch(candidates, ctx) {
  const { engine, fallback = engine, mainEngine = engine, engineFor = null, workRoot = null, onDown = () => {}, cwd, cast, asks, days, now = null, signal } = ctx;
  if (!candidates?.length) return { results: [], missions: [], agentError: null };

  const settleCtx = { engine: mainEngine, engineFor, workRoot: workRoot ?? cwd ?? '' };
  const prepared = await Promise.all(candidates.map(async (m, idx) => ({ m, idx, rec: await recordsOf(m, { asks }) })));
  const results = new Array(candidates.length);
  const surviving = [];

  for (const item of prepared) {
    if (item.rec.echo) {
      results[item.idx] = { id: item.m.id, ok: false, mission: null, echo: true, reason: 'check' };
    } else if (item.rec.tooLong) {
      results[item.idx] = { id: item.m.id, ok: false, mission: null, tooLong: true, reason: 'chat too long to check' };
    } else {
      surviving.push(item);
    }
  }

  if (!surviving.length) return { results, missions: [], agentError: null };

  let batchTemplate = null;
  try { batchTemplate = cast?.prompt?.('check-batch') || null; } catch { batchTemplate = null; }

  let verdictsById = null;
  let agentError = null;

  if (batchTemplate) {
    const itemsText = surviving.map(({ m, rec }) => {
      const payload = JSON.stringify({ id: m.id, title: m.said.title, why: m.said.why, quote: m.quote.text, kind: m.deliverable.kind, brief: m.brief });
      return `<item id="${m.id}">\n<mission>\n${inert(payload)}\n</mission>\n<records>\n${inert(rec.text)}\n</records>\n</item>`;
    }).join('\n\n');
    const { system, prompt } = fill(batchTemplate, {
      days,
      today: now ? dayOf(now) : 'not known',
      items: itemsText,
    }, { trusted: new Set(['items']) });

    const askBatch = async (id) => {
      const res = await run({ id, job: 'check', system, prompt, cwd, signal, timeoutMs: 90000 });
      return parseBatchVerdicts(res.final || res.text);
    };

    let parsed = null;
    try {
      parsed = await askBatch(engine);
    } catch (e) {
      if (signal?.aborted) throw e;
      if (cannotWork(e)) {
        if (fallback === engine) agentError = e;
        else {
          onDown(engine);
          try { parsed = await askBatch(fallback); } catch (e2) {
            if (signal?.aborted) throw e2;
            agentError = e2;
          }
        }
      }
    }

    if (parsed?.length) {
      const wantIds = new Set(surviving.map((x) => x.m.id));
      const map = new Map();
      for (const v of parsed) if (wantIds.has(v.id) && !map.has(v.id)) map.set(v.id, v);
      if (map.size > 0) verdictsById = map;
    }
  }

  if (agentError) {
    for (const { m, idx } of surviving) {
      results[idx] = { id: m.id, ok: false, mission: null, reason: 'agent could not check', err: agentError };
    }
    return { results, missions: [], agentError };
  }

  if (verdictsById) {
    for (const { m, idx } of surviving) {
      const r = verdictsById.get(m.id);
      if (!r) {
        results[idx] = { id: m.id, ok: false, mission: null, reason: 'check' };
      } else if (r.ok === false) {
        results[idx] = { id: m.id, ok: false, mission: null, reason: 'check', why: redact(speech(String(r.reason ?? ''), 120)) };
      } else {
        const put = (k) => (typeof r[k] === 'string' && r[k].trim() ? speech(r[k], 200) : m.said[k]);
        const updated = {
          ...m,
          said: { title: put('title'), why: put('why') },
          brief: typeof r.brief === 'string' && r.brief.length > 80 ? squash(r.brief).slice(0, 2400) : m.brief,
        };
        results[idx] = { id: m.id, ok: true, mission: settle(updated, settleCtx) };
      }
    }
  } else {
    // Fallback cleanly to parallel single factCheck() calls if check-batch prompt is missing or response could not be parsed.
    const checkedAll = await Promise.all(surviving.map(async ({ m, idx }) => {
      const res = await factCheck(m, { engine, fallback, onDown, cwd, cast, asks, days, now, signal });
      if (res?.err) return { idx, entry: { id: m.id, ok: false, mission: null, reason: 'agent could not check', err: res.err } };
      if (res?.tooLong) return { idx, entry: { id: m.id, ok: false, mission: null, tooLong: true, reason: 'chat too long to check' } };
      if (res?.no !== undefined) return { idx, entry: { id: m.id, ok: false, mission: null, reason: 'check', why: res.no } };
      if (!res) return { idx, entry: { id: m.id, ok: false, mission: null, reason: 'check' } };
      return { idx, entry: { id: m.id, ok: true, mission: settle(res, settleCtx) } };
    }));
    for (const { idx, entry } of checkedAll) {
      results[idx] = entry;
      if (entry.err && !agentError) agentError = entry.err;
    }
  }

  return {
    results,
    missions: results.filter((r) => r?.ok && r.mission).map((r) => r.mission),
    agentError,
  };
}

/** The lines the model reads: all of a small month; the strongest per person and the last five days of a big one. The AI's turns round the ones that matter. */
async function memoriesFor(asks, { cast, now }) {
  const sessions = new Map(), sessionNo = (id) => { if (!sessions.has(id)) sessions.set(id, sessions.size + 1); return sessions.get(id); };
  let chosen, groups = null;
  if (asks.length <= ALL) chosen = asks;
  else {
    const inSession = new Map(); for (const a of asks) inSession.set(a.sessionId, [...(inSession.get(a.sessionId) ?? []), a]);
    const shown = new Set(), take = (list) => list.filter((a) => a && !shown.has(a.id) && shown.add(a.id));
    groups = cast.people.map((p) => [`for ${p.id}`, take(retrieve(asks, { focus: p.focus, now, limit: PER_PERSON }).flatMap((m) => { const l = inSession.get(m.sessionId), i = m.nth - 1; return [l[i - 1], asks.find((a) => a.id === m.id), l[i + 1], l[i + 2]]; }))]);
    groups.push(['the last five days', take(asks.filter((a) => new Date(now) - new Date(a.t) < 5 * 864e5 && a.text.length > 12).sort((a, b) => b.importance - a.importance).slice(0, 90))]);
    chosen = groups.flatMap(([, l]) => l);
  }
  // What the AI said round the lines that matter most: the last line of a chat, corrections, repeats, the long ones.
  const last = new Set(), seen = new Map(); for (const a of chosen) seen.set(a.sessionId, a); for (const a of seen.values()) last.add(a.id);
  const worth = [...chosen].sort((a, b) => (last.has(b.id) - last.has(a.id)) || b.importance - a.importance).slice(0, TURNS);
  const turns = await aiTurns(worth.map((a) => ({ id: a.id, t: a.t, file: a.file, engine: a.engine })));
  const line = (a) => { const t = turns.get(a.id), q = (s) => `"${trimTo(s, 300)}"`; return `${askLineWithId(a, sessionNo)}${t?.said || t?.next ? `\n    ${t.said ? `AI before: ${q(t.said)}` : ''}${t.said && t.next ? '   ' : ''}${t.next ? `AI after: ${q(t.next)}` : ''}` : ''}`; };
  const byTime = (l) => [...l].sort((a, b) => (a.t < b.t ? -1 : 1)).map(line).join('\n');
  return groups ? groups.map(([title, l]) => `## ${title}\n${byTime(l)}`).join('\n\n') : byTime(chosen);
}

/**
 * -> { missions, domain, dropped: {reason: n}, left: [{who, title, reason}] }. onMission(m) is called for each that passes, in order.
 * workRoot: where jobs without a folder keep their files (for `lands`).
 */
export async function readMissions({ engine, reviewer = engine, engineFor = null, onDown = () => {}, cwd, cast, store, asks, now, days, projects, firstName, workRoot, signal, onBoard = [], onMission = () => {} }) {
  const byId = new Map(asks.map((a) => [a.id, a])), memories = await memoriesFor(asks, { cast, now });
  if (signal?.aborted) throw Object.assign(new Error('Stopped.'), { code: 'stopped' });
  const shown = await projectsOnDisk(projects);
  // The second reading, when the check leaves the board short, is told what the first found already done or on the board.
  const ask = (also = []) => fill(cast.prompt('read'), {
    firstName: firstName ?? 'the player', days, today: dayOf(now),
    people: cast.people.map((p) => `${p.id} · ${p.name} · ${p.role} · makes ${p.makes.join(', ')} · cares about: ${p.focus.slice(0, 14).join(', ')}`).join('\n'),
    projects: projectLines(shown),
    killed: store.data.killed.map((k) => `${k.title} ("${k.quote}")`).join('\n') || 'none',
    done: [...store.data.started.map((k) => `${k.title} ("${k.quote}")`), ...also].join('\n') || 'none',
    memories,
  });

  const out = { missions: [], domain: '', dropped: {}, left: [] }, ctx = { asks, byId, cast, projects: shown, store, used: new Set(onBoard.map((m) => m.quote.text)), load: new Map(), engine, engineFor, workRoot };
  const reasons = new Map(); // why the check said no: only for the second reading, never sent or saved
  // The same piece of work: in the same project, and asked for in the same exchange or named almost the same. Cards carried over count too.
  const like = (a, b) => { const t = new Set(words(a).map(stem)), o = new Set(words(b).map(stem)); return [...t].filter((x) => o.has(x)).length / Math.max(1, Math.max(t.size, o.size)); };
  // One chat can hold many pieces of work, so the same chat alone is not enough: the quotes must be within a few messages.
  // Named almost the same, in the same project. Work that is the same in other words is the reading's to avoid.
  const sameWork = (m, x) => (m.project?.name ?? null) === (x.project?.name ?? null) && like(m.title, x.title) >= 0.8;
  const taken = (m) => [...onBoard, ...out.missions, ...(spare ? [spare] : [])].some((x) => sameWork(m, x));
  const PER_READ = 9;
  const drop = (reason, raw, why) => { out.dropped[reason] = (out.dropped[reason] ?? 0) + 1; if (raw?.title && reason !== 'more than five') { const title = redact(speech(raw.title, 120)); out.left.push({ who: raw.who, title, reason }); if (why) reasons.set(title, why); } };
  let spare = null;

  const runRound = async (also = [], roundNum = 1) => {
    let offered = 0;
    const valid = [];
    let checks = Promise.resolve();
    const take = (raw) => {
      if (raw.kind === 'domain' || (raw.domain && !raw.who)) { out.domain = speech(raw.domain, 60); return; }
      if (!raw.who) return;
      if (++offered > PER_READ) return drop('more than nine', raw); // bounds the checks one reading can start
      checks = checks.then(async () => {
        const { mission, reason } = await checkMission(raw, ctx);
        if (!mission) return drop(reason, raw);
        valid.push({ raw, mission });
      }).catch((e) => drop(e.message, raw));
    };
    const { system, prompt } = ask(also);
    const call = run({ id: engine, job: 'read', system, prompt, cwd, onText: jsonStream(take), signal, timeoutMs: 240000 });
    if (roundNum === 1) await call;
    else await call.catch((e) => { if (signal?.aborted) throw e; });
    await checks;
    if (signal?.aborted || !valid.length) return;

    const batch = await factCheckBatch(valid.map((v) => v.mission), {
      engine: reviewer,
      fallback: engine,
      mainEngine: engine,
      engineFor,
      workRoot,
      onDown,
      cwd,
      cast,
      asks,
      days,
      now,
      signal,
    });
    if (batch.agentError) out.agentError = batch.agentError;
    for (let i = 0; i < valid.length; i++) {
      const { raw } = valid[i], res = batch.results[i];
      if (!res?.ok || !res.mission) { drop(res?.reason || 'check', raw, res?.why); continue; }
      const m = res.mission;
      if (out.missions.length >= MOST) { drop('more than five', raw); continue; }
      if (taken(m)) { drop('same work', raw); continue; }
      // Each teammate does at most two: if this one is full, another who makes this kind takes it.
      const freed = BIG.has(m.deliverable.kind) && spare ? spare.who : null; // a film, world or game replaces the held card and takes its slot
      const full = (id) => (ctx.load.get(id) ?? 0) - (id === freed ? 1 : 0) >= 2;
      if (full(m.who)) { const other = cast.people.find((p) => p.makes.includes(m.deliverable.kind) && !full(p.id)); if (!other) { drop('nobody free', raw); continue; } m.who = other.id; }
      const count = (x, n) => ctx.load.set(x.who, (ctx.load.get(x.who) ?? 0) + n);
      // The last place on the board waits for a film, a world or a game, if four cards of words, rows, pages and code came first.
      const big = BIG.has(m.deliverable.kind), last = out.missions.length === MOST - 1 && !out.missions.some((x) => BIG.has(x.deliverable.kind));
      if (last && !big) { if (spare) drop('more than five', raw); else { spare = m; count(m, 1); } continue; }
      if (big && spare) { drop('more than five', spare); count(spare, -1); spare = null; }
      count(m, 1); out.missions.push(m); onMission(m);
    }
  };

  await runRound([], 1);
  if (out.missions.length + (spare ? 1 : 0) < 3 && !signal?.aborted) { // only run a 2nd round if fewer than 3 solid missions passed
    out.rounds = 2;
    await runRound([...out.missions.map((m) => `${m.title} (on the board now)`), ...out.left.map((l) => `${l.title} (${reasons.get(l.title) || 'done or not wanted'})`)], 2);
  }
  if (spare) { out.missions.push(spare); onMission(spare); }
  return out;
}
