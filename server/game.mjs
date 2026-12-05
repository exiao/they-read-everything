// The game's own server, without the command line: createGame(options) -> { url, port, madePort, token, close }
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listLogs, scanLogs } from './logs.mjs';
import { weigh, countFacts, firstFact, oldLines } from './facts.mjs';
import { createStore, readJson, writeJson } from './memory.mjs';
import { loadCast, FORMATS, THING } from './cast.mjs';
import { detect, chooseEngine, warmUp, startedFrom, sweep, EngineError, killAll } from './engines.mjs';
import { reflect } from './read.mjs';
import { talk, correct, lastWords } from './talk.mjs';
import { createWorkshop } from './make.mjs';
import { closeBrowser, CHECK } from './chrome.mjs';
import { rules as madeRules, seal } from './seal.mjs';
import { kitFiles, writeKit } from './kit.mjs';
import { redact, speech, squash, trimTo } from './text.mjs';
import { fromHere, send, fileIn, sendFile, sse, readBody, readMade, openMade } from './web.mjs';

export const TEAM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (status, message) => Object.assign(new Error(message), { status });

const ask = (cmd, args) => new Promise((r) => execFile(cmd, args, { timeout: 1500 }, (e, out) => r(e ? '' : out.trim())));
async function realFirstName() {
  const name = await ask('git', ['config', '--global', 'user.name']) || (process.platform === 'darwin' ? await ask('id', ['-F']) : '');
  const first = name.split(/\s+/)[0] ?? '';
  return /^\p{L}[\p{L}'-]{1,20}$/u.test(first) ? first : null;
}

/** What made things may do. The sandbox part keeps them sealed even when the address is opened directly. */
export const madeHeaders = (port) => ({
  // 'self' alone means nothing to some browsers once a page is sandboxed
  'content-security-policy': `${madeRules(`'self' http://127.0.0.1:${port}`)}; sandbox allow-scripts allow-pointer-lock`,
  'access-control-allow-origin': '*', 'referrer-policy': 'no-referrer', 'x-dns-prefetch-control': 'off', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), clipboard-read=()',
});

/** One game per folder: two would save over each other. -> the address of the one that is open, or null */
async function alreadyOpen(file) {
  const r = readJson(file, null); if (!r?.url) return null;
  try { const u = new URL(r.url); return (await fetch(`${u.origin}/api/hello${u.search}`, { signal: AbortSignal.timeout(3000) })).ok ? r.url : null; } catch { return null; }
}

/**
 * home       where state and skills go (TEAM_HOME, else the real home)
 * dataHome   where the chats are read from (--data, else home)
 * sample     use the bundled month; its state is kept apart
 * Throws { code: 'open', url } when the same game is already running.
 */
export async function createGame({ home = process.env.TEAM_HOME || os.homedir(), dataHome, sample = false, days = 30, port = 0, quiet = false } = {}) {
  const meta = sample ? readJson(path.join(TEAM, 'sample/sample.json'), {}) : null;
  const logs = sample ? path.join(TEAM, 'sample/home') : dataHome ? path.resolve(dataHome) : home;
  const dir = path.join(home, '.ambition-team', sample ? 'sample' : '');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.chmodSync(path.join(home, '.ambition-team'), 0o700);
  const scratch = path.join(dir, 'desk'); fs.mkdirSync(scratch, { recursive: true, mode: 0o700 }); // empty folder that talk and read calls start in
  const lock = path.join(dir, 'open.json'), there = await alreadyOpen(lock);
  if (there) throw Object.assign(new Error('The game is already open.'), { code: 'open', url: there });
  sweep();
  const token = crypto.randomBytes(24).toString('base64url');
  // Work addresses carry their own signature, so that one made thing cannot open another.
  const sign = (id) => crypto.createHmac('sha256', token).update(id).digest('base64url').slice(0, 24);

  const store = createStore(dir), cast = loadCast(TEAM), versions = new Map();
  const firstName = sample ? meta.firstName ?? null : await realFirstName();
  const people = cast.people.map(({ id, name, role, makes }) => ({ id, name, role, makes }));
  let engines = [], asks = readJson(path.join(dir, 'asks.json'), []), read = readJson(path.join(dir, 'read.json'), null), scanning = null, madePort = 0, own = null;
  const regroup = () => weigh(asks);
  regroup();
  const today = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA');
  const now = () => (sample ? read?.now ?? meta.now ?? new Date().toISOString() : new Date().toISOString());
  const skipped = () => store.data.skip.join();
  const fresh = (r) => r && r.days === days && (r.skip ?? '') === skipped() && (sample || today(r.at) === today());
  const publicRead = (r) => r && { ...r, findings: r.findings.filter((f) => !store.isWrong(f)).map((f) => ({ ...f, heard: store.wasTold(f) })) };

  async function look() {
    const files = listLogs(logs, sample ? 0 : Date.now() - days * 864e5);
    engines = (await detect(files, versions)).map((e) => ({ ...e, current: e.id === startedFrom(), read: !store.data.skip.includes(e.id) }));
    return files.filter((f) => !store.data.skip.includes(f.engine));
  }
  const engineNow = () => { const id = chooseEngine(engines, store.data.engine); if (!id) throw new EngineError('missing', 'There is no Claude Code, Codex or Gemini on this computer.', 'claude'); return id; };

  const works = createWorkshop({ dir, cast, store, engineNow, context: () => ({ asks, now: now(), read, firstName }), madeUrl: (id, v, file) => `http://127.0.0.1:${madePort}/m/${id}/${sign(id)}/v${v}/${file}` });

  // One scan at a time; everyone who opens /api/scan hears it from the start.
  function startScan() {
    const s = { log: [], subs: new Set(), over: false, ctl: new AbortController() }, skip = skipped();
    const emit = (event, data) => { if (s.ctl.signal.aborted) return; const e = { event, data }; s.log.push(e); for (const f of s.subs) f(e); };
    const end = () => { s.over = true; if (scanning === s) scanning = null; for (const f of s.subs) f(null); };
    (async () => {
      const files = await look();
      emit('people', { people });
      const first = firstFact(files); if (first) emit('fact', first);
      let lastProgress = null;
      const r = await scanLogs({ home: logs, days, skip: store.data.skip, signal: s.ctl.signal, sample: sample ? { home: meta.home ?? '/Users/nell', now: meta.now } : null, onProgress: (p) => { lastProgress = p; emit('progress', p); } });
      if (s.ctl.signal.aborted) return;
      const groups = weigh(r.asks);
      const { facts, counts, projects } = countFacts(r.asks, r.sessions, groups);
      asks = r.asks;
      writeJson(path.join(dir, 'asks.json'), asks.map(({ id, t, engine, project, path: p, git, sessionId, file, text, pasted }) => ({ id, t, engine, project, path: p, git, sessionId, file, text, pasted })));
      const before = new Set((read?.facts ?? []).map((f) => f.text)); // nobody says the same thing again tomorrow
      facts.filter((f) => !before.has(f.text)).forEach((f) => emit('fact', f));
      Object.assign(counts, { files: r.covered.files, totalFiles: r.covered.totalFiles, unread: r.covered.unread, all: r.covered.all, scanMs: r.covered.ms });
      const result = { at: new Date().toISOString(), now: r.now, days, skip, engines: engines.map(({ id, label, sessions, share }) => ({ id, label, sessions, share })), engine: null, counts, projects, facts: first ? [first, ...facts] : facts, findings: [], chatter: [], domain: '' };
      if (!asks.length) { read = result; emit('done', result); return; }
      try {
        result.engine = engineNow();
        emit('reading', { engine: result.engine });
        const t0 = Date.now();
        const out = await reflect({ engine: result.engine, cwd: scratch, cast, store, asks, now: r.now, days, facts: result.facts, projects, firstName, signal: s.ctl.signal, onFinding: (f) => { result.findings.push(f); read = result; emit('finding', f); }, onChatter: (c) => emit('chatter', c) });
        Object.assign(result, { chatter: out.chatter, domain: out.domain }); counts.readMs = Date.now() - t0; counts.dropped = out.dropped;
        if (!out.findings.length) throw new EngineError('failed', 'The answer had nothing in it that could be checked.', result.engine);
        read = result; writeJson(path.join(dir, 'read.json'), read);
        emit('done', publicRead(read));
      } catch (e) {
        if (s.ctl.signal.aborted) return; // another reading has taken its place
        read = result;
        emit('error', e instanceof EngineError ? e.toJSON() : { code: 'failed', message: e.message, engine: result.engine });
        emit('done', publicRead(result));
      }
    })().catch((e) => { if (!quiet) console.error('The reading stopped:', e.message); emit('error', { code: 'failed', message: e.message }); }).finally(end);
    return s;
  }
  async function scanRoute(req, res, url) {
    const out = sse(req, res);
    if (scanning && url.searchParams.get('fresh') === '1') { scanning.ctl.abort(); scanning = null; }
    if (!scanning && url.searchParams.get('fresh') !== '1' && fresh(read) && read.findings.length) {
      const r = publicRead(read);
      out.event('people', { people });
      out.event('progress', { files: r.counts.files, totalFiles: r.counts.totalFiles, sessions: r.counts.sessions, asks: r.counts.asks });
      r.facts.forEach((f) => out.event('fact', f)); out.event('reading', { engine: r.engine, cached: true });
      r.findings.forEach((f) => out.event('finding', f)); r.chatter.forEach((c) => out.event('chatter', c));
      out.event('done', r); return out.end();
    }
    const s = (scanning ??= startScan());
    const on = (e) => (e ? out.event(e.event, e.data) : out.end());
    s.log.forEach(on); if (s.over) return out.end();
    s.subs.add(on); res.on('close', () => s.subs.delete(on));
  }

  async function talkRoute(req, res, b) {
    if (!cast.person(b.who)) throw fail(404, 'Nobody here has that name.');
    if (!squash(b.text)) throw fail(400, 'Say something first.');
    if (!engines.length) await look();
    const engine = engineNow(), out = sse(req, res), ctl = new AbortController();
    res.on('close', () => ctl.abort());
    try {
      await talk({ engine, cwd: scratch, cast, store, asks, now: now(), read, who: b.who, text: String(b.text), firstName, works: works.list(), signal: ctl.signal, onDelta: (text) => out.event('delta', { text }), onOffer: (o) => out.event('offer', o), onRule: (r) => out.event('rule', r) });
      out.event('done', {});
    } catch (e) { out.event('error', e instanceof EngineError ? e.toJSON() : { code: 'failed', message: e.message, engine }); }
    out.end();
  }

  /** "That's not right", with what is true. The one who said it answers, and the claim changes or goes. */
  async function correctRoute(req, res, f, text) {
    const engine = engineNow(), out = sse(req, res), ctl = new AbortController();
    res.on('close', () => ctl.abort());
    try {
      await correct({ engine, cwd: scratch, cast, store, asks, now: now(), days, facts: read.facts, finding: f, text, firstName, signal: ctl.signal, onDelta: (d) => out.event('delta', { text: d }), onFinding: (next) => {
        if (next) { read.findings = read.findings.map((x) => (x.id === f.id ? next : x)); store.addOffer(next.offer); store.addTold(next); writeJson(path.join(dir, 'read.json'), read); }
        out.event('finding', { finding: next && { ...next, heard: true } });
      } });
      out.event('done', {});
    } catch (e) { out.event('error', e instanceof EngineError ? e.toJSON() : { code: 'failed', message: e.message, engine }); }
    out.end();
  }

  async function makeRoute(b) {
    if (!engines.length) await look();
    engineNow();
    const finding = read?.findings?.find((f) => f.id === b.findingId || (b.offerId && f.offer.id === b.offerId));
    const offer = b.offerId ? store.data.offers[b.offerId] ?? finding?.offer : finding?.offer ?? (b.title || b.brief ? { title: b.title || trimTo(b.brief, 50), brief: b.brief || b.title, format: b.format, project: b.project } : null);
    if (!offer) throw fail(404, 'That offer is gone. Ask again.');
    const format = FORMATS.includes(b.format) && !b.offerId && !b.findingId ? b.format : offer.format;
    // Only somebody who makes that form can make it.
    const who = [b.who, offer.who, cast.format(format)?.owner].find((x) => cast.person(x)?.makes.includes(format) || (cast.person(x) && !cast.format(format)));
    if (!who) throw fail(400, 'Who should make it?');
    // Folder paths are only ever taken from the logs, never from the request.
    const project = read?.projects?.find((p) => p.name === offer.project);
    const w = works.create({ who, format: FORMATS.includes(format) ? format : cast.person(who).makes[0], title: offer.title, brief: offer.brief, project: offer.project ?? null, projectPath: project?.path ?? null, readProject: b.readProject === true, finding, from: b.from ? works.get(b.from).id : null });
    return { id: w.id, who: w.who };
  }
  function biggerRoute(id, b) {
    const w = works.get(id), f = cast.format(b.format);
    if (!f || FORMATS.indexOf(f.id) <= FORMATS.indexOf(w.format)) throw fail(400, 'That is not a bigger form.');
    if (w.state !== 'ready') throw fail(409, 'It is not finished.');
    works.keep(id); // good enough to take further is good enough to hang up
    const maker = cast.person(b.who)?.makes.includes(f.id) ? b.who : f.owner;
    const n = works.create({ who: maker, format: f.id, title: w.title, brief: `The same idea as "${w.title}" (${THING[w.format]}), now as ${THING[f.id]}. The first brief was: ${w.brief}`.slice(0, 3000), project: w.project, projectPath: w.projectPath, readProject: w.readProject, finding: w.finding, from: w.id, fromVersion: w.version });
    store.remember(w.who, 'bigger', `They took "${w.title}" further: from ${THING[w.format]} to ${THING[f.id]}, made by ${cast.person(maker).name}.`, 7);
    return { id: n.id, who: maker };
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

  async function api(req, res, url) {
    const given = Buffer.from(String(req.headers.k ?? req.headers['x-k'] ?? url.searchParams.get('k') ?? '')), want = Buffer.from(token);
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) throw fail(403, 'Open the game from the address in the terminal.');
    let parts; try { parts = url.pathname.split('/').map(decodeURIComponent); } catch { throw fail(400, 'That is not an address.'); }
    const [, , a, id, act] = parts, post = req.method === 'POST';
    if (!post && req.method !== 'GET') throw fail(405, 'No.');
    const b = post ? await readBody(req) : null, said = (x, max = 300) => (typeof x === 'string' ? speech(redact(x), max) : '');
    const key = `${req.method} ${a}${act ? `/${act}` : ''}`;
    switch (key) {
      case 'GET hello': await look(); return send(res, 200, { engines, engine: chooseEngine(engines, store.data.engine), sample, hasRead: !!(fresh(read) && read.findings.length), user: { firstName }, people });
      case 'POST engine': { if (!engines.length) await look(); if (!engines.some((e) => e.id === b.id && e.installed)) throw fail(400, 'That one is not on this computer.'); store.data.engine = b.id; store.save(); warmUp(b.id); return send(res, 200, { engine: b.id }); }
      case 'POST reads': { // which AI's chats may be read
        if (!['claude', 'codex', 'gemini'].includes(b.id)) throw fail(400, 'Which one?');
        store.data.skip = [...store.data.skip.filter((x) => x !== b.id), ...(b.on === false ? [b.id] : [])].sort(); store.save(); await look();
        // Turned off means not used from now on, also in what was already read.
        if (b.on === false && asks.some((x) => x.engine === b.id)) { asks = asks.filter((x) => x.engine !== b.id); regroup(); writeJson(path.join(dir, 'asks.json'), asks.map(({ group, ...x }) => x)); read = null; fs.rmSync(path.join(dir, 'read.json'), { force: true }); }
        return send(res, 200, { engines, hasRead: !!(fresh(read) && read.findings.length) });
      }
      case 'POST own': { // from the sample month to their own
        if (!sample) throw fail(400, 'These are your own chats.');
        own ??= await createGame({ home, days, quiet }).catch((e) => { if (e.code !== 'open') throw e; return { url: e.url, close() {} }; });
        return send(res, 200, { url: own.url });
      }
      case 'GET lines': return send(res, 200, oldLines(asks, cast.people));
      case 'POST ending': {
        if (store.data.ending) return send(res, 200, store.data.ending);
        const e = await lastWords({ engine: engineNow(), cwd: scratch, cast, store, read, works: works.list(), now: now(), firstName });
        if (e) { store.data.ending = e; store.save(); }
        return send(res, 200, e ?? { lines: [], title: '' });
      }
      case 'GET scan': return scanRoute(req, res, url);
      case 'POST talk': return talkRoute(req, res, b);
      case 'POST make': return send(res, 200, await makeRoute(b));
      case 'GET work': return send(res, 200, works.list());
      case 'GET work/events': return eventsRoute(req, res, id);
      case 'GET work/copy': { const f = works.copy(id); res.writeHead(200, { 'content-type': f.type, 'content-disposition': `attachment; filename="${f.name}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }); return res.end(f.body); }
      case 'POST work/keep': return send(res, 200, works.keep(id));
      case 'POST work/back': { const w = works.back(id, said(b.text)); return send(res, 200, { id: w.id, who: w.who, version: w.version }); }
      case 'POST work/bigger': return send(res, 200, biggerRoute(id, b));
      case 'POST work/stop': return send(res, 200, works.stop(id));
      case 'GET memory': {
        if (!cast.person(id)) throw fail(404, 'Nobody here has that name.');
        return send(res, 200, { rules: store.rules(id), facts: store.data.memories.filter((m) => m.kind === 'wrong' && m.text.startsWith(`${cast.person(id).name} said`)).map((m) => ({ text: m.text.split('They corrected it: ')[1] })).filter((m) => m.text), memories: store.known(id).slice(-30).reverse().map((m) => ({ text: m.text, kind: m.kind, at: m.t })) });
      }
      case 'POST finding/wrong': {
        const f = read?.findings?.find((x) => x.id === id); if (!f) throw fail(404, 'They did not say that.');
        if (said(b.text)) return correctRoute(req, res, f, said(b.text, 600));
        if (!store.isWrong(f)) { store.addWrong(f, ''); store.remember(f.who, 'wrong', `You said "${f.title}" and they said it was not right.`, 9); }
        return send(res, 200, { ok: true });
      }
      case 'POST finding/heard': { const f = read?.findings?.find((x) => x.id === id); if (f) store.addTold(f); return send(res, 200, { ok: !!f }); }
      case 'GET kit': return send(res, 200, { engine: engineNow(), files: kitFiles({ home, engine: engineNow(), cast, store, sample }), sample });
      case 'POST kit': { const engine = ['claude', 'codex', 'gemini'].includes(b.engine) ? b.engine : engineNow(); return send(res, 200, { engine, ...writeKit({ home, engine, cast, store, sample }) }); }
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
      if (!fromHere(req, game.address().port) && !(recorded && req.headers.origin === 'null' && fromHere({ headers: { host: req.headers.host } }, game.address().port))) throw fail(403, 'Not from here.');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'No.');
      const file = recorded ? fileIn(path.join(TEAM, 'sample/recorded'), url.pathname.slice(10)) : fileIn(path.join(TEAM, 'web'), url.pathname === '/' ? '/index.html' : url.pathname);
      if (!file) throw fail(404, 'There is nothing here.');
      if (recorded && file.endsWith('.html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...madeHeaders(game.address().port) }); return res.end(seal(fs.readFileSync(file, 'utf8'))); }
      const made = `http://127.0.0.1:${madePort}`;
      sendFile(req, res, file, recorded && !file.endsWith('.json') ? madeHeaders(game.address().port) : {
        'content-security-policy': `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${made}; media-src 'self' blob: ${made}; font-src 'self' data:; connect-src 'self'; frame-src 'self' ${made}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
        'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin',
      });
    } catch (e) { problem(res, e); }
  });
  // Port two: made things, nothing else. Another origin, so they can never read the game's pages or call its API.
  const made = http.createServer((req, res) => {
    try {
      const host = req.headers.host;
      if (host !== `127.0.0.1:${madePort}` && host !== `localhost:${madePort}`) throw fail(403, 'Not from here.');
      if (req.method !== 'GET' && req.method !== 'HEAD') throw fail(405, 'No.');
      const m = /^\/m\/(w[0-9a-f]{10})\/([\w-]{24})\/v(\d{1,3})\/([^?#]+)/.exec(req.url);
      const ok = m && crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(sign(m[1])));
      // The thing itself, its picture, the 3D library. Whatever else a maker left in the folder stays there.
      const root = ok && works.versionDir(m[1], +m[3]), name = root && [cast.format(works.get(m[1]).format).file, 'shot.jpg', 'film.mp4', 'three.module.js'].find((n) => n === m[4]);
      if (!name || !fileIn(root, name)) throw fail(404, 'There is nothing here.');
      // Opened as a page of its own it could move itself anywhere. In the game's frame it cannot.
      if (req.headers['sec-fetch-dest'] === 'document' && req.headers['x-check'] !== CHECK) throw fail(403, 'Open it in the game.');
      if (name.endsWith('.mp4')) { const m = openMade(root, name); if (!m) throw fail(404, 'There is nothing here.'); return sendFile(req, res, path.join(root, name), madeHeaders(madePort), m); }
      const body = readMade(root, name);
      if (!body) throw fail(404, 'There is nothing here.');
      if (name.endsWith('.html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...madeHeaders(madePort) }); return res.end(req.method === 'HEAD' ? '' : seal(body.toString())); }
      sendFile(req, res, path.join(root, name), madeHeaders(madePort));
    } catch (e) { problem(res, e); }
  });
  const listen = (s, p) => new Promise((ok, no) => { s.once('error', no); s.listen(p, '127.0.0.1', () => ok(s.address().port)); });
  madePort = await listen(made, 0);
  const gamePort = await listen(game, port).catch(async (e) => { if (e.code !== 'EADDRINUSE') throw e; return listen(game, 0); });
  const url = `http://127.0.0.1:${gamePort}/?k=${token}`;
  writeJson(lock, { url, pid: process.pid });
  const warm = look().then(() => warmUp(chooseEngine(engines, store.data.engine))).catch(() => {}); // so the first hello is quick

  return {
    url, port: gamePort, madePort, token, dir, works, store, cast, ready: warm,
    async close() { await own?.close(); scanning?.ctl.abort(); works.stopAll(); killAll(); fs.rmSync(lock, { force: true }); await closeBrowser(); for (const s of [game, made]) { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } },
  };
}
