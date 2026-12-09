// The game's own server, without the command line: createGame(options) -> { url, port, madePort, token, close }
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listLogs, scanLogs } from './logs.mjs';
import { weigh, countAsks } from './asks.mjs';
import { createStore, readJson, writeJson } from './memory.mjs';
import { loadCast } from './cast.mjs';
import { detect, chooseEngine, engineFor, reviewerFor, cannotWork, warmUp, startedFrom, sweep, EngineError, killAll, usageSnapshot, commandCatalog } from './engines.mjs';
import { readMissions, publicMission, landsFor } from './read.mjs';
import { makePlan } from './plan.mjs';
import { talkTo } from './talk.mjs';
import { listSessions, readSession } from './sessions.mjs';
import { learned } from './ending.mjs';
import { createWorkshop } from './make.mjs';
import { git } from './git.mjs';
import { closeBrowser, CHECK } from './chrome.mjs';
import { rules as madeRules, seal } from './seal.mjs';
import { kitFiles, writeKit } from './kit.mjs';
import { redact, speech } from './text.mjs';
import { fromHere, send, fileIn, sendFile, sse, readBody, readMade, openMade } from './web.mjs';

/** A board saved by an older build may hold the check's free-text reasons; they never leave the server. */
const stripReasons = (r) => (r?.left ? { ...r, left: r.left.map(({ who, title, reason }) => ({ who, title, reason })) } : r);

export const TEAM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (status, message) => Object.assign(new Error(message), { status });

const ask = (cmd, args) => new Promise((r) => execFile(cmd, args, { timeout: 1500 }, (e, out) => r(e ? '' : out.trim())));
const SYSTEM_SUFFIX = /(?:-(?:remote|mac(?:book|mini|pro|air)?|mini|pro|air|admin|local|work|dev|mbp|laptop|desktop|pc|user|box|host|home|vm|cloud|server|\d+))+$/i;
const GENERIC_USER = /^(?:root|admin|administrator|user|guest|owner|system|default|nobody|ubuntu|debian)$/i;
export function cleanFirstName(raw) {
  let first = String(raw ?? '').trim().split(/\s+/)[0] ?? '';
  first = first.replace(/_.*$/, '').replace(SYSTEM_SUFFIX, '');
  if (!/^\p{L}[\p{L}'-]{1,20}$/u.test(first) || /[-']$/.test(first) || GENERIC_USER.test(first)) return null;
  if (first === first.toLowerCase()) return first.replace(/(^|[-'])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
  return first;
}
async function realFirstName() {
  const gitName = cleanFirstName(await ask('git', ['config', '--global', 'user.name']));
  if (gitName) return gitName;
  return process.platform === 'darwin' ? cleanFirstName(await ask('id', ['-F'])) : null;
}

/** What made things may do. The sandbox part keeps them sealed even when the address is opened directly. */
export const madeHeaders = (port, publicHost = null) => ({
  // 'self' alone means nothing to some browsers once a page is sandboxed
  'content-security-policy': `${madeRules(`'self' http://127.0.0.1:${port}${publicHost ? ` https://${publicHost}:${port}` : ''}`)}; sandbox allow-scripts allow-pointer-lock`,
  'access-control-allow-origin': '*', 'referrer-policy': 'no-referrer', 'x-dns-prefetch-control': 'off', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), clipboard-read=()',
});

/** One game per folder: two would save over each other. -> the address of the one that is open, or null */
async function alreadyOpen(file) {
  const r = readJson(file, null); if (!r?.url) return null;
  try { const u = new URL(r.url); return (await fetch(`${u.origin}/api/hello${u.search}`, { signal: AbortSignal.timeout(3000) })).ok ? r.url : null; } catch { return null; }
}

/**
 * The sample's folders, copied into the state folder once, so that playing never changes the repo. The calendar mock
 * becomes a git repository with a first commit, so a code mission ends on a real branch there.
 */
export async function sampleFolders(work) {
  const from = path.join(TEAM, 'sample/home/work');
  for (const name of fs.readdirSync(from)) {
    const to = path.join(work, name);
    if (fs.existsSync(to)) continue;
    fs.cpSync(path.join(from, name), to, { recursive: true });
    if (name !== 'calendar') continue;
    await git(to, ['init', '-q', '-b', 'main']);
    await git(to, ['config', 'user.name', 'Nell']); await git(to, ['config', 'user.email', 'nell@tubside.example']);
    await git(to, ['add', '-A']); await git(to, ['commit', '-q', '--no-verify', '-m', 'Day view mock, as Gus left it']);
  }
}

/**
 * home       where state and skills go (TEAM_HOME, else the real home)
 * dataHome   where the chats are read from (--data, else home)
 * sample     use the bundled month; its state is kept apart
 * Throws { code: 'open', url } when the same game is already running.
 */
export async function createGame({ home = process.env.TEAM_HOME || os.homedir(), dataHome, sample = false, days = 30, port = 0, madePort: fixedMadePort = 0, publicHost = process.env.TEAM_PUBLIC_HOST || null, quiet = false } = {}) {
  const meta = sample ? readJson(path.join(TEAM, 'sample/sample.json'), {}) : null;
  const logs = sample ? path.join(TEAM, 'sample/home') : dataHome ? path.resolve(dataHome) : home;
  const dir = path.join(home, '.ambition-team', sample ? 'sample' : '');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.chmodSync(path.join(home, '.ambition-team'), 0o700);
  const scratch = path.join(dir, 'desk'); fs.mkdirSync(scratch, { recursive: true, mode: 0o700 }); // empty folder that quick calls start in
  const lock = path.join(dir, 'open.json'), there = await alreadyOpen(lock);
  if (there) throw Object.assign(new Error('The game is already open.'), { code: 'open', url: there });
  sweep();
  const workRoot = path.join(dir, 'work');
  if (sample) await sampleFolders(workRoot);
  const token = crypto.randomBytes(24).toString('base64url');
  // Work addresses carry their own signature, so that one made thing cannot open another.
  const sign = (id) => crypto.createHmac('sha256', token).update(id).digest('base64url').slice(0, 24);

  const store = createStore(dir), cast = loadCast(TEAM), versions = new Map();
  const firstName = sample ? meta.firstName ?? null : await realFirstName();
  const people = cast.people.map(({ id, name, role, makes }) => ({ id, name, role, makes }));
  let engines = [], asks = readJson(path.join(dir, 'asks.json'), []), read = stripReasons(readJson(path.join(dir, 'read.json'), null)), scanning = null, madePort = 0;
  const talks = new Map(); // who -> the last lines of the conversation with them, this session only
  weigh(asks);
  const today = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA');
  const now = () => (sample ? read?.now ?? meta.now ?? new Date().toISOString() : new Date().toISOString());
  const skipped = () => store.data.skip.join();
  const fresh = (r) => r && r.days === days && (r.skip ?? '') === skipped() && Array.isArray(r.missions) && (sample || today(r.at) === today());
  const board = (r) => (r?.missions ?? []).filter((m) => !store.isKilled(m));
  const publicRead = (r) => r && { ...r, missions: board(r).map(publicMission), left: (r.left ?? []).map(({ who, title, reason }) => ({ who, title, reason })) };
  const saveRead = () => writeJson(path.join(dir, 'read.json'), read);
  const mission = (id) => { const m = board(read).find((x) => x.id === id); if (!m) throw fail(404, 'That mission is not on the board.'); return m; };

  async function look() {
    const files = listLogs(logs, sample ? 0 : Date.now() - days * 864e5);
    engines = (await detect(files, versions)).map((e) => ({ ...e, current: e.id === startedFrom(), read: e.id === 'neon' ? false : !store.data.skip.includes(e.id) }));
    return files.filter((f) => !store.data.skip.includes(f.engine));
  }
  const down = new Set(), routing = () => store.data.route === true;
  const others = () => engines.filter((e) => !down.has(e.id));
  const engineNow = () => { const id = chooseEngine(others(), store.data.engine); if (!id) throw new EngineError('missing', 'There is no Gemini 4 (Neon + Argon), Claude Code, Codex or Gemini available.', 'claude'); return id; };
  const bestLocalAgent = () => {
    const local = others().filter((e) => ['claude', 'codex', 'gemini'].includes(e.id));
    const top = [...local].filter((e) => (e.sessions ?? 0) > 0).sort((a, b) => (b.sessions ?? 0) - (a.sessions ?? 0))[0];
    if (top) return top.id;
    return local.find((e) => e.installed)?.id ?? 'claude';
  };

  // Stay on one consistent model/account by default unless the player explicitly opts into multi-engine routing (store.data.route === true).
  // An agent that turned out signed out or out of its limit is left out until the game starts again.
  const pick = (kind) => (routing() ? engineFor(kind, others(), engineNow()) : engineNow());
  const madeOrigin = () => (publicHost ? `https://${publicHost}:${madePort}` : `http://127.0.0.1:${madePort}`);
  const works = createWorkshop({ dir, cast, store, engineNow, engineFor: pick, onDown: (id) => down.add(id), canWatch: () => routing() && others().some((e) => e.id === 'gemini' && e.installed), context: () => ({ asks, now: now(), read, firstName }), madeUrl: (id, v, file) => `${madeOrigin()}/m/${id}/${sign(id)}/v${v}/${file}`, checkUrl: (id, v, file) => `http://127.0.0.1:${madePort}/m/${id}/${sign(id)}/v${v}/${file}` });

  // One scan at a time; everyone who opens /api/scan hears it from the start.
  function startScan() {
    const s = { log: [], subs: new Set(), over: false, ctl: new AbortController() }, skip = skipped();
    const emit = (event, data) => { if (s.ctl.signal.aborted) return; const e = { event, data }; s.log.push(e); for (const f of s.subs) f(e); };
    const end = () => { s.over = true; if (scanning === s) scanning = null; for (const f of s.subs) f(null); };
    (async () => {
      await look();
      emit('people', { people });
      const r = await scanLogs({ home: logs, days, skip: store.data.skip, signal: s.ctl.signal, sample: sample ? { home: meta.home ?? '/Users/nell', now: meta.now, work: workRoot } : null, onProgress: (p) => emit('progress', p) });
      if (s.ctl.signal.aborted) return;
      weigh(r.asks);
      const { counts, projects } = countAsks(r.asks, r.sessions);
      asks = r.asks;
      writeJson(path.join(dir, 'asks.json'), asks.map(({ id, t, engine, project, path: p, git: g, sessionId, file, text, pasted, cut }) => ({ id, t, engine, project, path: p, git: g, sessionId, file, text, pasted, cut })));
      Object.assign(counts, { files: r.covered.files, totalFiles: r.covered.totalFiles, unread: r.covered.unread, all: r.covered.all, scanMs: r.covered.ms });
      // Work already started stays on the board until it is stopped, also through a new reading.
      const open = new Set(works.list().map((w) => w.id)), carried = board(read).filter((m) => open.has(m.workId));
      const result = { at: new Date().toISOString(), now: r.now, days, skip, engines: engines.map(({ id, label, sessions, share }) => ({ id, label, sessions, share })), engine: null, counts, projects, missions: [...carried], domain: '' };
      carried.forEach((m) => emit('mission', publicMission(m)));
      // A card started while this reading ran is on the old board only: it comes along whenever this one is put up.
      const publish = () => {
        const open = new Set(works.list().map((w) => w.id)), have = new Set(result.missions.map((m) => m.id));
        if (read !== result) for (const m of board(read)) if (m.workId && open.has(m.workId) && !have.has(m.id)) { result.missions.push(m); emit('mission', publicMission(m)); }
        read = result;
      };
      if (!asks.length) { publish(); emit('done', publicRead(result)); return; }
      try {
        result.engine = engineNow();
        emit('reading', { engine: result.engine });
        const t0 = Date.now();
        const runRead = (eng) => readMissions({ engine: eng, reviewer: routing() ? reviewerFor(others(), eng) : eng, engineFor: pick, onDown: (id) => down.add(id), cwd: scratch, cast, store, asks, now: r.now, days, projects, firstName, workRoot, signal: s.ctl.signal, onBoard: carried, onMission: (m) => { result.missions.push(m); publish(); emit('mission', publicMission(m)); } });
        let out;
        try {
          out = await runRead(result.engine);
        } catch (e) {
          if (result.engine === 'neon' && cannotWork(e) && !s.ctl.signal.aborted) {
            down.add('neon');
            const localId = others().some((x) => x.installed && x.id !== 'neon') ? bestLocalAgent() : null;
            if (localId && others().some((x) => x.id === localId && x.installed)) {
              result.engine = localId;
              emit('reading', { engine: localId, fallbackFrom: 'neon', reason: e.message });
              out = await runRead(localId);
            } else {
              throw e;
            }
          } else {
            throw e;
          }
        }
        result.domain = out.domain; result.left = out.left; counts.readMs = Date.now() - t0; counts.dropped = out.dropped;
        if (!out.missions.length) throw out.agentError ?? new EngineError('failed', 'The answer had nothing in it that could be checked.', result.engine);
        publish(); saveRead();
        emit('done', publicRead(read));
      } catch (e) {
        if (s.ctl.signal.aborted) return; // another reading has taken its place
        publish();
        emit('error', e instanceof EngineError ? e.toJSON() : { code: 'failed', message: e.message, engine: result.engine });
        emit('done', publicRead(result));
      }
    })().catch((e) => { if (!quiet) console.error('The reading stopped:', e.message); emit('error', { code: 'failed', message: e.message }); }).finally(end);
    return s;
  }
  async function scanRoute(req, res, url) {
    const out = sse(req, res), again = url.searchParams.get('fresh') === '1';
    if (scanning && again) { scanning.ctl.abort(); scanning = null; }
    if (!scanning && !again && fresh(read) && read.missions.length) {
      const r = publicRead(read);
      out.event('people', { people });
      out.event('progress', { files: r.counts.files, totalFiles: r.counts.totalFiles, sessions: r.counts.sessions, asks: r.counts.asks });
      out.event('reading', { engine: r.engine, cached: true });
      r.missions.forEach((m) => out.event('mission', m));
      out.event('done', r); return out.end();
    }
    const s = (scanning ??= startScan());
    const on = (e) => (e ? out.event(e.event, e.data) : out.end());
    s.log.forEach(on); if (s.over) return out.end();
    s.subs.add(on); res.on('close', () => s.subs.delete(on));
  }

  /** Go: the plan in one sentence (the quick model), said as the first line of the work; then the job, in the project. */
  async function goRoute(m) {
    if (m.workId) throw fail(409, 'That one is already started.');
    if (!engines.length) await look();
    const engine = engineNow();
    m.lands = landsFor(m, { engine: pick(m.deliverable.kind), workRoot }); // where the agent that will do it puts it
    const w = works.create(m, { planner: (signal) => makePlan({ engine, cwd: scratch, cast, store, asks, mission: m, made: works.teamSoFar(), now: now(), firstName, signal }) });
    m.workId = w.id; saveRead(); store.addStarted(m);
    store.remember(m.who, 'started', `They pressed Go on "${m.title}".`, 5);
    return { workId: w.id };
  }
  function eventsRoute(req, res, id) {
    const w = works.get(id), ended = () => ['ready', 'failed'].includes(w.state), past = works.events(w);
    const last = +(req.headers['last-event-id'] ?? 0);
    if (last && ended() && last >= past.length) { res.writeHead(204); return res.end(); } // tells EventSource to stop asking
    const out = sse(req, res);
    const final = (e) => e.event === 'ready' || (e.event === 'status' && e.data.state === 'failed');
    const on = (e) => { out.event(e.event, e.data, e.n); if (final(e)) { w.subs.delete(on); out.end(); } };
    for (const e of [...past]) { if (e.n > last || last > past.length) on(e); if (final(e)) return; }
    w.subs.add(on); res.on('close', () => w.subs.delete(on));
  }
  /** Talking to one teammate: their answer streams; anything asked of them becomes a mission on the board. */
  async function talkRoute(req, res, b) {
    const p = cast.person(b.who), text = typeof b.text === 'string' ? speech(redact(b.text), 1000) : '';
    if (!p) throw fail(404, 'Nobody here has that name.');
    if (!text) throw fail(400, 'Say something.');
    if (!read && p.id !== 'investor') throw fail(409, 'They have not read your month yet.');
    if (!engines.length) await look();
    const engine = engineNow(), out = sse(req, res), ctl = new AbortController(), history = talks.get(p.id) ?? [];
    res.on('close', () => ctl.abort());
    try {
      const r = await talkTo({ engine, engineFor: pick, cwd: scratch, cast, store, asks, board: board(read), made: works.teamSoFar(), projects: read?.projects ?? [], who: p.id, text, history, now: now(), firstName, workRoot, allowMission: Boolean(read), signal: ctl.signal, onDelta: (t) => out.event('delta', { text: t }) });
      talks.set(p.id, [...history, { who: 'player', text }, { who: p.id, text: r.said }].slice(-6));
      store.remember(p.id, 'talk', `They said to ${p.name}: ${text}`, 5);
      if (r.mission && read) { read.missions.push(r.mission); saveRead(); out.event('mission', publicMission(r.mission)); }
      out.event('done', { text: r.said });
    } catch (e) { out.event('error', e instanceof EngineError ? e.toJSON() : { code: 'failed', message: e.message, engine }); }
    out.end();
  }
  async function endingRoute(write, b = {}) {
    if (!engines.length) await look();
    const requested = ['neon', 'claude', 'codex', 'gemini'].includes(b.engine) ? b.engine : null;
    const engine = requested ?? engineNow();
    const runEngine = requested && engines.some((e) => e.id === requested && e.installed) ? requested : (chooseEngine(engines, store.data.engine) ?? engine);
    // Said again only when something happened since.
    const sig = JSON.stringify([today(), works.list().map((w) => [w.id, w.version, w.state]), store.data.killed.length, Object.values(store.data.rules).flat().length]);
    if (store.data.ending?.sig !== sig) store.data.ending = { sig, lines: await learned({ engine: runEngine, cwd: scratch, cast, store, works: works.list(), missions: read?.missions ?? [], now: now(), firstName }) };
    store.save();
    const kitEngine = engine === 'neon' ? bestLocalAgent() : engine;
    const kit = { home, engine: kitEngine, cast, store, sample };
    const files = kitFiles(kit).map(({ kind, who, path: p, state, lines }) => ({ kind, who, path: p, state, ...(lines && { lines }) }));
    return { lines: store.data.ending.lines, engine, kitEngine, files, sample, ...(write && writeKit(kit)) };
  }

  async function api(req, res, url) {
    const given = Buffer.from(String(req.headers.k ?? req.headers['x-k'] ?? url.searchParams.get('k') ?? '')), want = Buffer.from(token);
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) throw fail(403, 'Open the game from the address in the terminal.');
    let parts; try { parts = url.pathname.split('/').map(decodeURIComponent); } catch { throw fail(400, 'That is not an address.'); }
    const [, , a, id, act] = parts, post = req.method === 'POST';
    if (!post && req.method !== 'GET') throw fail(405, 'No.');
    const b = post ? await readBody(req) : null;
    const sub = a === 'rules' && id && !act ? id : act;
    const key = `${req.method} ${a}${sub ? `/${sub}` : ''}`;
    switch (key) {
      case 'GET hello': await look(); return send(res, 200, { engines, engine: chooseEngine(engines, store.data.engine), route: routing(), sample, hasRead: !!(fresh(read) && read.missions.length), from: startedFrom(), user: { firstName }, people, rules: store.allRules(), commands: commandCatalog() });
      case 'GET usage': return send(res, 200, { sample, recorded: false, ...usageSnapshot() });
      case 'GET rules': return send(res, 200, { rules: store.allRules() });
      case 'POST rules': {
        const p = cast.person(b?.who);
        if (!p) throw fail(404, 'Nobody here has that name.');
        const r = store.addRule(p.id, typeof b?.text === 'string' ? b.text : '', typeof b?.from === 'string' ? b.from : '', !!b?.all);
        if (!r) throw fail(400, 'Say the rule to save.');
        if (typeof b?.workId === 'string' && b.workId) works.markRuleSaved(b.workId, r.text);
        store.remember(p.id, 'rule', `They saved a rule for ${r.all ? 'the whole team' : p.name}: ${r.text}`, 9);
        return send(res, 200, { ok: true, rule: r, rules: store.allRules() });
      }
      case 'POST rules/dismiss': {
        if (typeof b?.workId !== 'string' || !b.workId) throw fail(400, 'Which piece of work?');
        works.dismissProposedRule(b.workId);
        return send(res, 200, { ok: true });
      }
      case 'POST rules/remove': {
        if (b?.who && !cast.person(b.who)) throw fail(404, 'Nobody here has that name.');
        const text = typeof b?.text === 'string' ? b.text : '';
        if (!text.trim()) throw fail(400, 'Which rule?');
        const removed = store.removeRule(b?.who || null, text);
        return send(res, 200, { ok: true, removed, rules: store.allRules() });
      }
      case 'POST engine': { if (!engines.length) await look(); if (!engines.some((e) => e.id === b.id && e.installed)) throw fail(400, 'That one is not on this computer.'); store.data.engine = b.id; store.save(); warmUp(b.id); return send(res, 200, { engine: b.id }); }
      case 'POST route': { if (typeof b?.on !== 'boolean') throw fail(400, 'on is true or false.'); store.data.route = b.on; store.save(); return send(res, 200, { route: routing() }); } // off: the player's own agent does everything
      case 'POST reads': { // which AI's chats may be read
        if (!['claude', 'codex', 'gemini'].includes(b.id)) throw fail(400, 'Which one?');
        store.data.skip = [...store.data.skip.filter((x) => x !== b.id), ...(b.on === false ? [b.id] : [])].sort(); store.save(); await look();
        // Turned off means not used from now on, also in what was already read.
        if (b.on === false && asks.some((x) => x.engine === b.id)) { asks = asks.filter((x) => x.engine !== b.id); weigh(asks); writeJson(path.join(dir, 'asks.json'), asks.map(({ group, ...x }) => x)); read = null; fs.rmSync(path.join(dir, 'read.json'), { force: true }); }
        return send(res, 200, { engines, hasRead: !!(fresh(read) && read.missions.length) });
      }
      case 'GET scan': return scanRoute(req, res, url);
      case 'POST talk': return talkRoute(req, res, b);
      case 'POST mission/go': return send(res, 200, await goRoute(mission(id)));
      case 'POST mission/stop': { // off the board for good; nothing the game made is deleted, and `left` says where it is (works.stop)
        const m = mission(id);
        const r = m.workId && works.list().some((w) => w.id === m.workId) ? await works.stop(m.workId) : { ok: true, left: [] };
        store.addKilled(m); store.remember(m.who, 'stopped', `They stopped "${m.title}" from the board.`, 6);
        return send(res, 200, r);
      }
      case 'GET sessions': { // the viewer: their own chats, read from the files on this computer when asked
        if (!id) return send(res, 200, { ...listSessions(read ? asks : [], url.searchParams.get('q') ?? ''), read: !!read });
        const r = read && await readSession(asks, id); if (!r) throw fail(404, 'There is no such chat.');
        return send(res, 200, r);
      }
      case 'GET work': return send(res, 200, works.list());
      case 'GET work/events': works.get(id); return eventsRoute(req, res, id);
      case 'POST work/comment': { const w = await works.redo(id, typeof b.note === 'string' ? speech(redact(b.note), 600) : ''); return send(res, 200, { id: w.id, who: w.who, version: w.version }); }
      case 'GET memory': {
        if (!cast.person(id)) throw fail(404, 'Nobody here has that name.');
        return send(res, 200, { rules: store.rules(id), memories: store.known(id).slice(-30).reverse().map((m) => ({ text: m.text, kind: m.kind, at: m.t })) });
      }
      case 'GET ending': return send(res, 200, await endingRoute(false));
      case 'POST ending': return send(res, 200, await endingRoute(true, b));
      default: throw fail(404, 'There is nothing here.');
    }
  }

  const problem = (res, e) => {
    if (res.headersSent) return res.end();
    if (!e.status && !(e instanceof EngineError) && !quiet) console.error(e);
    send(res, e.status ?? (e instanceof EngineError ? 503 : 500), e instanceof EngineError ? { ...e.toJSON(), error: e.message } : { error: e.status ? e.message : 'Something broke in the game.', message: e.status ? e.message : 'Something broke in the game.', code: String(e.status ?? 500) });
  };

  // Port one: the game. The page itself holds nothing private, so only /api needs the token.
  const game = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1'), recorded = url.pathname.startsWith('/recorded/');
      // A sealed frame that loads a script sends "Origin: null". That is fine for the recording, which is public, and for nothing else.
      if (!fromHere(req, game.address().port, publicHost) && !(recorded && req.headers.origin === 'null' && fromHere({ headers: { host: req.headers.host } }, game.address().port, publicHost))) throw fail(403, 'Not from here.');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'No.');
      const file = recorded ? fileIn(path.join(TEAM, 'sample/recorded'), url.pathname.slice(10)) : fileIn(path.join(TEAM, 'web'), url.pathname === '/' ? '/index.html' : url.pathname);
      if (!file) throw fail(404, 'There is nothing here.');
      if (recorded && file.endsWith('.html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...madeHeaders(game.address().port, publicHost) }); return res.end(seal(fs.readFileSync(file, 'utf8'))); }
      const made = `http://127.0.0.1:${madePort}${publicHost ? ` https://${publicHost}:${madePort}` : ''}`;
      sendFile(req, res, file, recorded && !file.endsWith('.json') ? madeHeaders(game.address().port, publicHost) : {
        'content-security-policy': `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${made}; media-src 'self' blob: ${made}; font-src 'self' data:; connect-src 'self'; frame-src 'self' ${made}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
        'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin',
      });
    } catch (e) { problem(res, e); }
  });
  // Port two: made things, nothing else. Another origin, so they can never read the game's pages or call its API.
  const made = http.createServer((req, res) => {
    try {
      const host = req.headers.host;
      if (host !== `127.0.0.1:${madePort}` && host !== `localhost:${madePort}` && !(publicHost && host === `${publicHost}:${madePort}`)) throw fail(403, 'Not from here.');
      if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'No.');
      const m = /^\/m\/(w[0-9a-f]{10})\/([\w-]{24})\/v(\d{1,3})\/([^?#]+)/.exec(req.url);
      const ok = m && crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(sign(m[1])));
      // The thing itself, its picture, the 3D library. Whatever else a maker left in the folder stays there.
      const root = ok && works.versionDir(m[1], +m[3]), name = root && works.servable(m[1]).find((n) => n === m[4]);
      if (!name || !fileIn(root, name)) throw fail(404, 'There is nothing here.');
      // Opened as a page of its own it could move itself anywhere. In the game's frame it cannot.
      if (req.headers['sec-fetch-dest'] === 'document' && req.headers['x-check'] !== CHECK) throw fail(403, 'Open it in the game.');
      if (name.endsWith('.mp4')) { const m = openMade(root, name); if (!m) throw fail(404, 'There is nothing here.'); return sendFile(req, res, path.join(root, name), madeHeaders(madePort, publicHost), m); }
      const body = readMade(root, name);
      if (!body) throw fail(404, 'There is nothing here.');
      if (name.endsWith('.html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...madeHeaders(madePort, publicHost) }); return res.end(req.method === 'HEAD' ? '' : seal(body.toString())); }
      sendFile(req, res, path.join(root, name), madeHeaders(madePort, publicHost));
    } catch (e) { problem(res, e); }
  });
  const listen = (s, p) => new Promise((ok, no) => { s.once('error', no); s.listen(p, '127.0.0.1', () => ok(s.address().port)); });
  madePort = await listen(made, fixedMadePort).catch(async (e) => { if (e.code !== 'EADDRINUSE' || !fixedMadePort) throw e; return listen(made, 0); });
  const gamePort = await listen(game, port).catch(async (e) => { if (e.code !== 'EADDRINUSE') throw e; return listen(game, 0); });
  const url = `http://127.0.0.1:${gamePort}/?k=${token}`;
  const publicUrl = publicHost ? `https://${publicHost}:${gamePort}/?k=${token}` : null;
  writeJson(lock, { url, pid: process.pid });
  const warm = look().then(() => warmUp(chooseEngine(engines, store.data.engine))).catch(() => {}); // so the first hello is quick

  return {
    url, publicUrl, port: gamePort, madePort, token, dir, works, store, cast, ready: warm,
    async close() { scanning?.ctl.abort(); works.stopAll(); killAll(); fs.rmSync(lock, { force: true }); await closeBrowser(); for (const s of [game, made]) { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } },
  };
}
