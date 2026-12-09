import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  run,
  detect,
  chooseEngine,
  cannotWork,
  canReadFolders,
  neonProxyUrl,
  neonModelFor,
  neonThinkingLevel,
  checkNeonHealth,
  resetNeonHealthCache,
  usageSnapshot,
  resetUsage,
  commandSummary,
} from '../server/engines.mjs';
import { isMentorQuestion, talkTo } from '../server/talk.mjs';
import { checkMission, factCheckBatch, parseBatchVerdicts, placeOf, landsFor } from '../server/read.mjs';
import { createStore } from '../server/memory.mjs';
import { scanLogs } from '../server/logs.mjs';
import { weigh, countAsks } from '../server/asks.mjs';
import { loadCast } from '../server/cast.mjs';
import { createGame } from '../server/game.mjs';
import { fakeHome } from './helper.mjs';

const TEAM = path.resolve(import.meta.dirname, '..');

function startServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      try {
        await handler(req, res, body);
      } catch (e) {
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
      });
    });
  });
}

function saveEnv(keys) {
  const saved = {};
  for (const k of keys) saved[k] = process.env[k];
  return () => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  };
}

test('neonProxyUrl stays offline in hermetic TEAM_AGENT_DIRS tests and honors TEAM_NEON_PROXY=off', async () => {
  assert.equal(neonProxyUrl({ TEAM_AGENT_DIRS: '/stub' }), null);
  assert.equal(neonProxyUrl({ TEAM_AGENT_DIRS: '/stub', TEAM_NEON_PROXY: 'http://127.0.0.1:9999/' }), 'http://127.0.0.1:9999');
  assert.equal(neonProxyUrl({ TEAM_NEON_PROXY: 'off' }), null);
  assert.equal(neonProxyUrl({ TEAM_NEON_PROXY: 'false' }), null);
  assert.match(neonProxyUrl({}), /^https:\/\/ambition-game-neon-proxy\./);
  assert.equal(canReadFolders('neon'), false);
  assert.equal(placeOf({ kind: 'code', project: { path: '/repo' } }, 'neon'), 'patch');
  assert.match(landsFor({ id: 'k0123456789', slug: 'fix-bug', project: { path: '/repo' }, deliverable: { kind: 'code', file: null } }, { engine: 'neon', workRoot: '/w' }), /^\/w\/w0123456789\/fix-bug\.patch$/);
});

test('neon hosted proxy: health check, Argon vs Neon routing, SSE streaming, thinkingLevel LOW vs MEDIUM, usage recording, and 401/402/429/503 errors', async (t) => {
  const restore = saveEnv(['GEMINI_API_KEY', 'TEAM_NEON_PROXY', 'TEAM_NEON_PASS', 'TEAM_NEON_USE_PROXY', 'TEAM_AGENT_DIRS', 'TEAM_NEON_MODEL', 'TEAM_COPY_MODEL']);
  const requests = [];
  let mode = 'ok';
  let healthEnabled = true;

  const srv = await startServer((req, res, body) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, enabled: healthEnabled, model: 'gemini-4-neon', copyModel: 'gemini-4-argon', models: ['gemini-4-neon', 'gemini-4-argon'], remainingToday: 17, dailyLimit: 50 }));
      return;
    }
    if (req.url === '/v1/generate') {
      const parsed = JSON.parse(body || '{}');
      requests.push({ pass: req.headers['x-ambition-pass'], body: parsed });
      if (mode === '402') {
        res.writeHead(402, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ code: 'credits', message: 'Billing limit' }));
        return;
      }
      if (mode === '429') {
        res.writeHead(429, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ code: 'limit', message: 'Daily cap hit.' }));
        return;
      }
      if (mode === '503') {
        res.writeHead(503, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ code: 'disabled', message: 'Paused for maintenance.' }));
        return;
      }
      if (mode === '401') {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ code: 'auth', message: 'Bad pass.' }));
        return;
      }
      if (mode === 'sse-credits') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('event: error\ndata: {"code":"credits","status":402,"message":"out"}\n\n');
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('event: delta\ndata: {"text":"Hello "}\n\n');
      res.write('event: delta\ndata: {"text":"Neon!"}\n\n');
      res.write('event: done\ndata: {"text":"Hello Neon!","usage":{"inputTokens":120,"outputTokens":35,"cachedTokens":20,"totalTokens":155}}\n\n');
      res.end();
      return;
    }
    res.writeHead(404); res.end();
  });

  t.after(async () => { await srv.close(); restore(); resetNeonHealthCache(); resetUsage(); });

  delete process.env.GEMINI_API_KEY;
  process.env.TEAM_AGENT_DIRS = '/nowhere';
  process.env.TEAM_NEON_PROXY = srv.url;
  process.env.TEAM_NEON_PASS = 'custom-pass-123';
  resetNeonHealthCache();
  resetUsage();

  // Health & detect
  const enginesUp = await detect([]);
  const neonUp = enginesUp.find((e) => e.id === 'neon');
  assert.equal(neonUp.installed, true);
  assert.equal(neonUp.hosted, true);
  assert.equal(neonUp.label, 'Gemini 4 (Neon + Argon)');
  assert.equal(neonUp.model, 'gemini-4-neon');
  assert.equal(neonUp.copyModel, 'gemini-4-argon');
  assert.deepEqual(neonUp.models, ['gemini-4-neon', 'gemini-4-argon']);
  assert.equal(neonUp.remainingToday, 17);
  assert.equal(chooseEngine(enginesUp, null, null), 'neon');

  // Health disabled -> installed: false
  healthEnabled = false;
  resetNeonHealthCache();
  const hDisabled = await checkNeonHealth(srv.url, { force: true });
  assert.equal(hDisabled.enabled, false);
  const enginesDown = await detect([]);
  assert.equal(enginesDown.find((e) => e.id === 'neon').installed, false);
  healthEnabled = true;
  resetNeonHealthCache();

  // Model & thinkingLevel routing helper checks (including env overrides)
  assert.equal(neonModelFor('read'), 'gemini-4-argon');
  assert.equal(neonModelFor('talk'), 'gemini-4-argon');
  assert.equal(neonModelFor('plan'), 'gemini-4-argon');
  assert.equal(neonModelFor('ending'), 'gemini-4-argon');
  assert.equal(neonModelFor('make', 'doc'), 'gemini-4-argon');
  assert.equal(neonModelFor('check'), 'gemini-4-neon');
  assert.equal(neonModelFor('make', 'page'), 'gemini-4-neon');
  assert.equal(neonModelFor('make', 'code'), 'gemini-4-neon');
  assert.equal(neonModelFor('make', 'world'), 'gemini-4-neon');
  assert.equal(neonModelFor('talk', null, { TEAM_COPY_MODEL: 'gemini-4-neon' }), 'gemini-4-neon');
  assert.equal(neonModelFor('make', 'page', { TEAM_NEON_MODEL: 'gemini-4-argon' }), 'gemini-4-argon');
  assert.equal(neonThinkingLevel('read'), 'LOW');
  assert.equal(neonThinkingLevel('check'), 'LOW');
  assert.equal(neonThinkingLevel('make', 'doc'), 'LOW');
  assert.equal(neonThinkingLevel('make', 'page'), 'MEDIUM');

  // Read job -> Argon, LOW thinking, 8192 maxOutputTokens
  const deltas = [];
  const rRead = await run({ id: 'neon', job: 'read', system: 'sys-read', prompt: 'hi-read', onText: (d) => deltas.push(d) });
  assert.equal(rRead.text, 'Hello Neon!');
  assert.equal(rRead.delivered, 'text');
  assert.deepEqual(deltas, ['Hello ', 'Neon!']);
  assert.equal(requests.at(-1).pass, 'custom-pass-123');
  assert.equal(requests.at(-1).body.model, 'gemini-4-argon');
  assert.equal(requests.at(-1).body.job, 'read');
  assert.equal(requests.at(-1).body.thinkingLevel, 'LOW');
  assert.equal(requests.at(-1).body.maxOutputTokens, 8192);
  assert.equal(requests.at(-1).body.stream, true);

  // Check job -> Neon, LOW thinking, 8192 maxOutputTokens
  await run({ id: 'neon', job: 'check', system: 'sys-check', prompt: 'hi-check' });
  assert.equal(requests.at(-1).body.model, 'gemini-4-neon');
  assert.equal(requests.at(-1).body.job, 'check');
  assert.equal(requests.at(-1).body.thinkingLevel, 'LOW');
  assert.equal(requests.at(-1).body.maxOutputTokens, 8192);

  // Make doc deliverable -> Argon, LOW thinking, 16384 maxOutputTokens
  await run({ id: 'neon', job: 'make', kind: 'doc', system: 'sys-doc', prompt: 'hi-doc', tools: 'none' });
  assert.equal(requests.at(-1).body.model, 'gemini-4-argon');
  assert.equal(requests.at(-1).body.kind, 'doc');
  assert.equal(requests.at(-1).body.thinkingLevel, 'LOW');
  assert.equal(requests.at(-1).body.maxOutputTokens, 16384);

  // Make interactive job -> Neon, MEDIUM thinking, 16384 maxOutputTokens
  const rMake = await run({ id: 'neon', job: 'make', kind: 'page', system: 'sys-make', prompt: 'hi-make', tools: 'none' });
  assert.equal(rMake.text, 'Hello Neon!');
  assert.equal(requests.at(-1).body.model, 'gemini-4-neon');
  assert.equal(requests.at(-1).body.kind, 'page');
  assert.equal(requests.at(-1).body.thinkingLevel, 'MEDIUM');
  assert.equal(requests.at(-1).body.maxOutputTokens, 16384);

  const snap = usageSnapshot();
  assert.equal(snap.calls, 4);
  assert.equal(snap.inputTokens, 480);
  assert.equal(snap.outputTokens, 140);
  assert.equal(snap.runs[0].command, commandSummary('neon', 'make', 'none', 'page'));
  assert.equal(snap.runs[1].command, commandSummary('neon', 'make', 'none', 'doc'));
  assert.equal(snap.runs[2].command, commandSummary('neon', 'check', 'none'));
  assert.equal(snap.runs[3].command, commandSummary('neon', 'read', 'none'));

  // Error mappings
  mode = '402';
  await assert.rejects(run({ id: 'neon', job: 'talk', system: 's', prompt: 'p' }), (e) => {
    assert.equal(e.code, 'limit');
    assert.equal(e.engine, 'neon');
    assert.match(e.message, /out of credits/i);
    assert.equal(cannotWork(e), true);
    return true;
  });

  mode = '429';
  await assert.rejects(run({ id: 'neon', job: 'talk', system: 's', prompt: 'p' }), (e) => {
    assert.equal(e.code, 'limit');
    assert.equal(e.message, 'Daily cap hit.');
    assert.equal(cannotWork(e), true);
    return true;
  });

  mode = '503';
  await assert.rejects(run({ id: 'neon', job: 'talk', system: 's', prompt: 'p' }), (e) => {
    assert.equal(e.code, 'missing');
    assert.equal(e.message, 'Paused for maintenance.');
    assert.equal(cannotWork(e), true);
    return true;
  });

  mode = '401';
  await assert.rejects(run({ id: 'neon', job: 'talk', system: 's', prompt: 'p' }), (e) => {
    assert.equal(e.code, 'signin');
    assert.equal(e.message, 'Bad pass.');
    assert.equal(cannotWork(e), true);
    return true;
  });

  mode = 'sse-credits';
  await assert.rejects(run({ id: 'neon', job: 'talk', system: 's', prompt: 'p' }), (e) => {
    assert.equal(e.code, 'limit');
    assert.match(e.message, /out of credits/i);
    return true;
  });
});

test('neon direct Google API: x-goog-api-key, routes Argon for copy/doc and Neon for check/make, skips thought parts, extracts usageMetadata, never leaks key', async (t) => {
  const restore = saveEnv(['GEMINI_API_KEY', 'TEAM_NEON_API_BASE', 'TEAM_NEON_USE_PROXY', 'TEAM_AGENT_DIRS', 'TEAM_NEON_MODEL', 'TEAM_COPY_MODEL']);
  const seen = [];
  const fakeKey = 'test-fake-gemini-key-for-direct-neon-0001';

  const srv = await startServer((req, res, body) => {
    seen.push({ url: req.url, key: req.headers['x-goog-api-key'], body: JSON.parse(body || '{}') });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'secret internal reasoning', thought: true }, { text: 'Direct ' }] } }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'answer!' }] } }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 55, cachedContentTokenCount: 40, totalTokenCount: 355 } })}\n\n`);
    res.end();
  });

  t.after(async () => { await srv.close(); restore(); resetUsage(); });

  process.env.TEAM_AGENT_DIRS = '/nowhere';
  process.env.GEMINI_API_KEY = fakeKey;
  process.env.TEAM_NEON_API_BASE = srv.url;
  delete process.env.TEAM_NEON_USE_PROXY;
  delete process.env.TEAM_NEON_MODEL;
  delete process.env.TEAM_COPY_MODEL;
  resetUsage();

  const engines = await detect([]);
  const neon = engines.find((e) => e.id === 'neon');
  assert.equal(neon.installed, true);
  assert.equal(neon.hosted, false);

  const chunks = [];
  const out = await run({ id: 'neon', job: 'make', kind: 'world', system: 'Be concise', prompt: 'Build it', onText: (d) => chunks.push(d) });
  assert.equal(out.text, 'Direct answer!');
  assert.deepEqual(chunks, ['Direct ', 'answer!'], 'thought: true parts are skipped');
  assert.equal(seen[0].url, '/v1beta/models/gemini-4-neon:streamGenerateContent?alt=sse');
  assert.equal(seen[0].key, fakeKey);
  assert.equal(seen[0].body.generationConfig.thinkingConfig.thinkingLevel, 'MEDIUM');
  assert.equal(seen[0].body.generationConfig.maxOutputTokens, 16384);
  assert.equal(seen[0].body.systemInstruction.parts[0].text, 'Be concise');

  // Copy/doc direct calls hit gemini-4-argon at LOW thinking; check hits gemini-4-neon at LOW
  await run({ id: 'neon', job: 'talk', system: 'Be warm', prompt: 'Say hi' });
  assert.equal(seen[1].url, '/v1beta/models/gemini-4-argon:streamGenerateContent?alt=sse');
  assert.equal(seen[1].body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');

  await run({ id: 'neon', job: 'make', kind: 'doc', system: 'Write doc', prompt: 'Draft note' });
  assert.equal(seen[2].url, '/v1beta/models/gemini-4-argon:streamGenerateContent?alt=sse');
  assert.equal(seen[2].body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  assert.equal(seen[2].body.generationConfig.maxOutputTokens, 16384);

  await run({ id: 'neon', job: 'check', system: 'Verify', prompt: 'Check it' });
  assert.equal(seen[3].url, '/v1beta/models/gemini-4-neon:streamGenerateContent?alt=sse');
  assert.equal(seen[3].body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');

  const snap = usageSnapshot();
  assert.equal(snap.calls, 4);
  assert.equal(snap.inputTokens, 1200);
  assert.equal(snap.outputTokens, 220);
  assert.equal(snap.cachedTokens, 160);
  assert.equal(snap.totalTokens, 1420);
  assert.ok(!JSON.stringify(snap).includes(fakeKey), 'API key never appears in usage snapshot');
});

test('local agy adapter prefers gemini-pro-orchestrator-argon for copy/talk/read/doc when available and falls back to neon-low/medium', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-agy-argon-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const logFile = path.join(dir, 'args.log');
  const fakeAgy = path.join(dir, 'agy');
  fs.writeFileSync(
    fakeAgy,
    `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'models') {
  console.log('gemini-4-neon-medium           Gemini 4 Neon (Medium)\\ngemini-4-neon-low              Gemini 4 Neon (Low)\\ngemini-pro-orchestrator-argon  Orchestrator (Argon)\\n');
  process.exit(0);
}
fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(args) + '\\n');
process.stdout.write(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'ok' } }) + '\\n');
`,
    { mode: 0o755 },
  );
  const enginesUrl = new URL('../server/engines.mjs', import.meta.url).href;
  const script = `
    import { run } from ${JSON.stringify(enginesUrl)};
    await run({ id: 'gemini', job: 'read', system: 's', prompt: 'p', cwd: ${JSON.stringify(dir)} });
    await run({ id: 'gemini', job: 'talk', system: 's', prompt: 'p', cwd: ${JSON.stringify(dir)} });
    await run({ id: 'gemini', job: 'make', kind: 'doc', system: 's', prompt: 'p', cwd: ${JSON.stringify(dir)} });
    await run({ id: 'gemini', job: 'check', system: 's', prompt: 'p', cwd: ${JSON.stringify(dir)} });
    await run({ id: 'gemini', job: 'make', kind: 'page', system: 's', prompt: 'p', cwd: ${JSON.stringify(dir)} });
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, TEAM_AGENT_DIRS: dir, TEAM_NEON_PROXY: 'off' },
    encoding: 'utf8',
  });
  const calls = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const picked = calls.map((c) => c[c.indexOf('--model') + 1]);
  assert.deepEqual(picked, [
    'gemini-pro-orchestrator-argon',
    'gemini-pro-orchestrator-argon',
    'gemini-pro-orchestrator-argon',
    'gemini-4-neon-low',
    'gemini-4-neon-medium',
  ]);
});

test('local agy adapter prefers gemini-4-neon-low for quick jobs and gemini-4-neon-medium for make', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-agy-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const logFile = path.join(dir, 'args.log');
  const fakeAgy = path.join(dir, 'agy');
  fs.writeFileSync(
    fakeAgy,
    `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'models') {
  console.log('gemini-3-flash-low\\ngemini-4-neon-low\\ngemini-4-neon-medium\\n');
  process.exit(0);
}
fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(args) + '\\n');
process.stdout.write(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'ok' } }) + '\\n');
`,
    { mode: 0o755 },
  );
  const enginesUrl = new URL('../server/engines.mjs', import.meta.url).href;
  const script = `
    import { run } from ${JSON.stringify(enginesUrl)};
    await run({ id: 'gemini', job: 'read', system: 's', prompt: 'p', cwd: ${JSON.stringify(dir)} });
    await run({ id: 'gemini', job: 'make', system: 's', prompt: 'p', cwd: ${JSON.stringify(dir)} });
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, TEAM_AGENT_DIRS: dir, TEAM_NEON_PROXY: 'off' },
    encoding: 'utf8',
  });
  const calls = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(calls.length, 2);
  assert.equal(calls[0][calls[0].indexOf('--model') + 1], 'gemini-4-neon-low');
  assert.equal(calls[1][calls[1].indexOf('--model') + 1], 'gemini-4-neon-medium');
});

test('parseBatchVerdicts handles JSON object, fenced JSON, raw array, and NDJSON', () => {
  assert.deepEqual(
    parseBatchVerdicts('{"results":[{"id":"k1","ok":true},{"id":"k2","ok":false,"reason":"done"}]}'),
    [{ id: 'k1', ok: true }, { id: 'k2', ok: false, reason: 'done' }],
  );
  assert.deepEqual(
    parseBatchVerdicts('```json\n[{"id":"k1","ok":true,"title":"Short title"}]\n```'),
    [{ id: 'k1', ok: true, title: 'Short title' }],
  );
  assert.deepEqual(
    parseBatchVerdicts('Checked:\n{"id":"k1","ok":true}\n{"id":"k2","ok":false,"reason":"withdrawn"}\n'),
    [{ id: 'k1', ok: true }, { id: 'k2', ok: false, reason: 'withdrawn' }],
  );
  assert.equal(parseBatchVerdicts('Not JSON at all'), null);
});

test('factCheckBatch verifies multiple missions in ONE LLM call, drops echoes in code, and drops ok:false items', async (t) => {
  const restore = saveEnv(['GEMINI_API_KEY', 'TEAM_NEON_PROXY', 'TEAM_AGENT_DIRS', 'TEAM_NEON_USE_PROXY']);
  const h = fakeHome();
  const T = (m) => new Date(Date.now() - 864e5 + m * 6e4).toISOString();
  const echoSaid = 'The checkout button vanishes on narrow screens.';
  h.put('.claude/projects/p/s1.jsonl', [
    { type: 'assistant', timestamp: T(0), message: { content: [{ type: 'text', text: echoSaid }] } },
    { type: 'user', uuid: '1', timestamp: T(1), cwd: '/nowhere/shop', message: { content: 'checkout button vanishes on narrow screens' } },
    { type: 'user', uuid: '2', timestamp: T(2), cwd: '/nowhere/shop', message: { content: 'draft the launch email for friday' } },
    { type: 'user', uuid: '3', timestamp: T(3), cwd: '/nowhere/shop', message: { content: 'recount the refund numbers by salon' } },
    { type: 'user', uuid: '4', timestamp: T(4), cwd: '/nowhere/shop', message: { content: 'actually never mind the refund recount, already fixed it' } },
    { type: 'user', uuid: '5', timestamp: T(5), cwd: '/nowhere/shop', message: { content: 'build a waitlist mockup for gus' } },
  ].map((x) => JSON.stringify(x)).join('\n'));

  const scanned = await scanLogs({ home: h.home });
  weigh(scanned.asks);
  const cast = loadCast(TEAM), store = createStore(h.home);
  const { projects } = countAsks(scanned.asks, scanned.sessions);
  const ctx = { asks: scanned.asks, byId: new Map(scanned.asks.map((a) => [a.id, a])), cast, projects, store, used: new Set(), load: new Map(), engine: 'neon', workRoot: path.join(h.home, 'work') };

  const mk = async (o) => (await checkMission({ kind: 'mission', evidence: [], project: null, brief: 'Do this piece cleanly for the team.', ...o }, ctx)).mission;
  const mEcho = await mk({ who: 'designer', title: 'Fix vanished button', why: 'You mentioned it.', quote: 'checkout button vanishes on narrow screens', quoteFrom: scanned.asks[0].id, deliverable: 'page', file: 'btn.html' });
  const mKeep = await mk({ who: 'marketer', title: 'Draft launch email', why: 'You asked for it.', quote: 'draft the launch email for friday', quoteFrom: scanned.asks[1].id, deliverable: 'doc', file: 'launch.md' });
  const mDrop = await mk({ who: 'investor', title: 'Recount refund numbers', why: 'Still unchecked.', quote: 'recount the refund numbers by salon', quoteFrom: scanned.asks[2].id, deliverable: 'table', file: 'refunds.csv' });
  const mEdit = await mk({ who: 'designer', title: 'Build waitlist thing', why: 'You wanted to show it to Gus soon.', quote: 'build a waitlist mockup for gus', quoteFrom: scanned.asks[4].id, deliverable: 'page', file: null });

  let llmCalls = 0;
  let lastPrompt = '';
  const srv = await startServer((req, res, body) => {
    if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true,"enabled":true}'); return; }
    if (req.url === '/v1/generate') {
      llmCalls++;
      const parsed = JSON.parse(body || '{}');
      lastPrompt = parsed.prompt;
      const responseJson = JSON.stringify({
        results: [
          { id: mKeep.id, ok: true },
          { id: mDrop.id, ok: false, reason: 'Withdrawn in message 4' },
          { id: mEdit.id, ok: true, title: 'Build the waitlist mockup for Gus', why: 'You asked to show Gus the waitlist flow.' },
        ],
      });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`event: delta\ndata: ${JSON.stringify({ text: responseJson })}\n\n`);
      res.write(`event: done\ndata: ${JSON.stringify({ text: responseJson })}\n\n`);
      res.end();
      return;
    }
    res.writeHead(404); res.end();
  });

  t.after(async () => { await srv.close(); h.done(); restore(); resetNeonHealthCache(); });

  delete process.env.GEMINI_API_KEY;
  process.env.TEAM_AGENT_DIRS = '/nowhere';
  process.env.TEAM_NEON_PROXY = srv.url;
  resetNeonHealthCache();

  const out = await factCheckBatch([mEcho, mKeep, mDrop, mEdit], {
    engine: 'neon',
    cwd: h.home,
    workRoot: path.join(h.home, 'work'),
    cast,
    asks: scanned.asks,
    days: 30,
    now: new Date().toISOString(),
  });

  assert.equal(llmCalls, 1, 'all surviving candidates checked in ONE single LLM call');
  assert.ok(!lastPrompt.includes(mEcho.id), 'echo candidate dropped in code before hitting LLM');
  assert.equal(out.results[0].echo, true);
  assert.equal(out.results[0].ok, false);
  assert.equal(out.results[1].ok, true);
  assert.equal(out.results[2].ok, false);
  assert.equal(out.results[2].why, 'Withdrawn in message 4');
  assert.equal(out.results[3].ok, true);
  assert.equal(out.results[3].mission.title, 'Build the waitlist mockup for Gus');
  assert.equal(out.results[3].mission.why, 'You asked to show Gus the waitlist flow.');
  assert.equal(out.results[3].mission.deliverable.file, 'build-the-waitlist-mockup-for-gus.html');
  assert.deepEqual(out.missions.map((m) => m.id), [mKeep.id, mEdit.id]);
});

test('factCheckBatch falls back cleanly to parallel single factCheck when batch output is unparseable', async (t) => {
  const restore = saveEnv(['GEMINI_API_KEY', 'TEAM_NEON_PROXY', 'TEAM_AGENT_DIRS', 'TEAM_NEON_USE_PROXY']);
  const h = fakeHome();
  const T = (m) => new Date(Date.now() - 864e5 + m * 6e4).toISOString();
  h.put('.claude/projects/p/s1.jsonl', [
    { type: 'user', uuid: '1', timestamp: T(1), cwd: '/nowhere/shop', message: { content: 'draft the launch email for friday' } },
    { type: 'user', uuid: '2', timestamp: T(2), cwd: '/nowhere/shop', message: { content: 'build a waitlist mockup for gus' } },
  ].map((x) => JSON.stringify(x)).join('\n'));

  const scanned = await scanLogs({ home: h.home });
  weigh(scanned.asks);
  const cast = loadCast(TEAM), store = createStore(h.home);
  const { projects } = countAsks(scanned.asks, scanned.sessions);
  const ctx = { asks: scanned.asks, byId: new Map(scanned.asks.map((a) => [a.id, a])), cast, projects, store, used: new Set(), load: new Map(), engine: 'neon', workRoot: path.join(h.home, 'work') };
  const m1 = (await checkMission({ kind: 'mission', who: 'marketer', title: 'Draft launch email', why: 'Asked.', quote: 'draft the launch email for friday', quoteFrom: scanned.asks[0].id, evidence: [], deliverable: 'doc', file: 'a.md', project: null, brief: 'Write it.' }, ctx)).mission;
  const m2 = (await checkMission({ kind: 'mission', who: 'designer', title: 'Build waitlist', why: 'Asked.', quote: 'build a waitlist mockup for gus', quoteFrom: scanned.asks[1].id, evidence: [], deliverable: 'page', file: 'b.html', project: null, brief: 'Make it.' }, ctx)).mission;

  let calls = 0;
  const srv = await startServer((req, res, body) => {
    if (req.url === '/v1/generate') {
      calls++;
      const parsed = JSON.parse(body || '{}');
      const isBatch = parsed.system.includes('You check a batch of candidate missions');
      const reply = isBatch ? 'garbled non-json output' : '{"ok":true}';
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`event: delta\ndata: ${JSON.stringify({ text: reply })}\n\n`);
      res.write(`event: done\ndata: ${JSON.stringify({ text: reply })}\n\n`);
      res.end();
      return;
    }
    res.writeHead(404); res.end();
  });

  t.after(async () => { await srv.close(); h.done(); restore(); });

  delete process.env.GEMINI_API_KEY;
  process.env.TEAM_AGENT_DIRS = '/nowhere';
  process.env.TEAM_NEON_PROXY = srv.url;

  const out = await factCheckBatch([m1, m2], { engine: 'neon', cwd: h.home, workRoot: path.join(h.home, 'work'), cast, asks: scanned.asks, days: 30, now: new Date().toISOString() });
  assert.equal(calls, 3, '1 failed batch call + 2 parallel fallback calls');
  assert.deepEqual(out.missions.map((m) => m.id), [m1.id, m2.id]);
});

test('smart rule proposals & rules API: redo does not auto-save, POST/GET/dismiss/remove work, and Neon ending writes to top local CLI', async (t) => {
  const restore = saveEnv(['GEMINI_API_KEY', 'TEAM_NEON_PROXY', 'TEAM_AGENT_DIRS', 'TEAM_NEON_USE_PROXY']);
  const h = fakeHome();
  // Seed Codex logs so Codex is the player's most-used local CLI for Teach my AI
  const T = new Date(Date.now() - 864e5).toISOString();
  for (let i = 1; i <= 2; i++) {
    h.put(`.codex/sessions/2026/12/01/rollout-${i}.jsonl`, [
      JSON.stringify({ timestamp: T, type: 'session_meta', payload: { id: `c${i}`, cwd: '/nowhere/cal', source: 'vscode', originator: 'Codex Desktop', thread_source: 'user' } }),
      JSON.stringify({ timestamp: T, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `codex ask ${i}` }] } }),
    ].join('\n') + '\n');
  }
  const workId = 'w0123456789';
  h.put(`.ambition-team/work/${workId}/work.json`, JSON.stringify({
    id: workId, missionId: 'k0123456789', who: 'marketer', kind: 'doc', file: 'note.md', slug: 'note', mode: 'local',
    title: 'Weekly update', brief: 'Write weekly update.', mission: { why: 'Asked.', quote: 'weekly update', t: T, plan: 'Draft it.' },
    project: { name: null, path: null, git: false }, state: 'ready', version: 1, madeAt: T, rulesUsed: [],
  }));
  h.put(`.ambition-team/work/${workId}/v1/note.md`, '# Weekly update\n\nFirst draft with details and numbers for the whole team.\n');

  const proxyCalls = [];
  const srv = await startServer((req, res, body) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, enabled: true, model: 'gemini-4-neon', copyModel: 'gemini-4-argon', models: ['gemini-4-neon', 'gemini-4-argon'], remainingToday: 25 }));
      return;
    }
    if (req.url === '/v1/generate') {
      const parsed = JSON.parse(body || '{}');
      proxyCalls.push(parsed);
      let reply = '';
      if (parsed.system.includes('They are standing together')) {
        reply = '{"who":"marketer","text":"Keep updates short and plain."}\n';
      } else {
        reply = '<<<FILE note.md\n# Weekly update\n\nShort plain update with no jargon for Margo on her phone.\nFILE>>>\nDONE {"summary":"Cut the jargon and kept it short.","commit":"Tighten weekly update","rulesUsed":[],"proposedRule":{"text":"Use plain everyday words with no jargon","everyone":true},"suggest":["Lead with revenue"]}\n';
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`event: delta\ndata: ${JSON.stringify({ text: reply })}\n\n`);
      res.write(`event: done\ndata: ${JSON.stringify({ text: reply, usage: { inputTokens: 80, outputTokens: 40, totalTokens: 120 } })}\n\n`);
      res.end();
      return;
    }
    res.writeHead(404); res.end();
  });

  delete process.env.GEMINI_API_KEY;
  process.env.TEAM_AGENT_DIRS = '/nowhere';
  process.env.TEAM_NEON_PROXY = srv.url;
  resetNeonHealthCache();

  const g = await createGame({ home: h.home, quiet: true });
  t.after(async () => { await g.close(); await srv.close(); h.done(); restore(); resetNeonHealthCache(); });

  const u = (p) => `http://127.0.0.1:${g.port}${p}${p.includes('?') ? '&' : '?'}k=${g.token}`;
  const getJson = async (p) => (await fetch(u(p))).json();
  const postJson = async (p, b = {}) => {
    const r = await fetch(u(p), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    return { status: r.status, body: await r.json() };
  };

  // Hello defaults: Neon selected, route=false, rules=[]
  const hello = await getJson('/api/hello');
  assert.equal(hello.engine, 'neon');
  assert.equal(hello.route, false);
  assert.deepEqual(hello.rules, []);
  assert.equal((await postJson('/api/engine', { id: 'neon' })).status, 200);

  // Comment triggers v2 redo with Neon; does NOT auto-save to rules
  const commentRes = await postJson(`/api/work/${workId}/comment`, { note: 'Please use plain everyday words, no jargon.' });
  assert.equal(commentRes.status, 200);
  assert.equal(commentRes.body.version, 2);
  assert.deepEqual((await getJson('/api/rules')).rules, [], 'redo never auto-saves feedback as a rule');

  // Wait for SSE ready event
  const evText = await (await fetch(u(`/api/work/${workId}/events`))).text();
  const readyMatch = [...evText.matchAll(/event: (.*)\ndata: (.*)/g)].at(-1);
  assert.equal(readyMatch[1], 'ready');
  const w2 = JSON.parse(readyMatch[2]);
  assert.equal(w2.engine, 'neon');
  assert.deepEqual(w2.rulesUsed, []);
  assert.equal(w2.lastNote, 'Please use plain everyday words, no jargon.');
  assert.deepEqual(w2.proposedRule, {
    text: 'Use plain everyday words with no jargon',
    everyone: true,
    saved: false,
    dismissed: false,
  });

  // Still not saved in /api/rules until user explicitly accepts
  assert.deepEqual((await getJson('/api/rules')).rules, []);

  // Dismiss proposal
  const dis = await postJson('/api/rules/dismiss', { workId });
  assert.equal(dis.status, 200);
  assert.equal(dis.body.ok, true);
  assert.equal((await getJson('/api/work')).find((x) => x.id === workId).proposedRule.dismissed, true);

  // Save rule explicitly via POST /api/rules
  const saved = await postJson('/api/rules', { who: 'marketer', text: 'Use plain everyday words with no jargon', from: 'Weekly update', all: true, workId });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.ok, true);
  assert.equal(saved.body.rules.length, 1);
  assert.equal(saved.body.rules[0].who, 'marketer');
  assert.equal(saved.body.rules[0].all, true);
  assert.equal((await getJson('/api/hello')).rules.length, 1);
  const workSaved = (await getJson('/api/work')).find((x) => x.id === workId);
  assert.equal(workSaved.proposedRule.saved, true);
  assert.equal(workSaved.proposedRule.dismissed, false);

  // Remove rule (case-insensitive trimmed match)
  const rem = await postJson('/api/rules/remove', { who: 'marketer', text: '  USE PLAIN EVERYDAY WORDS WITH NO JARGON  ' });
  assert.equal(rem.status, 200);
  assert.equal(rem.body.ok, true);
  assert.equal(rem.body.removed, true);
  assert.deepEqual(rem.body.rules, []);
  assert.deepEqual((await getJson('/api/rules')).rules, []);

  // Store unit check for allRules() + removeRule(null, ...)
  const s = createStore(h.home);
  s.addRule('designer', 'Keep buttons large', 'UI');
  s.addRule('engineer', 'Keep buttons large', 'Code');
  assert.equal(s.allRules().length, 2);
  assert.equal(s.removeRule(null, 'keep buttons large'), true);
  assert.deepEqual(s.allRules(), []);

  // Ending with engine='neon' installs kit into most-used local CLI (.codex)
  const endingRes = await postJson('/api/ending', { engine: 'neon' });
  assert.equal(endingRes.status, 200);
  assert.equal(endingRes.body.engine, 'neon');
  assert.equal(endingRes.body.kitEngine, 'codex');
  assert.ok(endingRes.body.paths.some((p) => p.endsWith('.codex/AGENTS.md')));
  assert.ok(endingRes.body.paths.some((p) => p.includes('.codex/skills/team-marketer/SKILL.md')));
  // Doc redo routed to gemini-4-argon at LOW thinking
  assert.equal(proxyCalls.length, 1);
  assert.equal(proxyCalls[0].model, 'gemini-4-argon');
  assert.equal(proxyCalls[0].job, 'make');
  assert.equal(proxyCalls[0].kind, 'doc');
  assert.equal(proxyCalls[0].thinkingLevel, 'LOW');
});

test('Omar (investor) doubles as Studio Mentor: preserves cast metadata, answers game/safety questions without MISSION, and routes talk to Argon', async (t) => {
  const cast = loadCast(TEAM);
  const omar = cast.person('investor');
  assert.equal(omar.name, 'Omar');
  assert.ok(omar.role && omar.role.length > 0);
  assert.deepEqual(omar.makes, ['table', 'doc']);
  assert.ok(omar.focus.length > 10);
  assert.ok(omar.description && omar.description.length > 10);
  assert.match(omar.body, /Studio Mentor/i);

  assert.equal(isMentorQuestion('What is this game?'), true);
  assert.equal(isMentorQuestion('How do I play and win?'), true);
  assert.equal(isMentorQuestion('Is my real work safe?'), true);
  assert.equal(isMentorQuestion('Are my files and git branches safe?'), true);
  assert.equal(isMentorQuestion('What do my teammates do?'), true);
  assert.equal(isMentorQuestion('What should I try next?'), true);
  assert.equal(isMentorQuestion('Write a table comparing our pricing bets'), false);
  assert.equal(isMentorQuestion('What should I do next? Draft a roadmap doc for Q3'), false);

  const restore = saveEnv(['GEMINI_API_KEY', 'TEAM_NEON_PROXY', 'TEAM_AGENT_DIRS', 'TEAM_NEON_USE_PROXY']);
  const h = fakeHome();
  const seen = [];
  const srv = await startServer((req, res, body) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, enabled: true, model: 'gemini-4-neon', copyModel: 'gemini-4-argon', models: ['gemini-4-neon', 'gemini-4-argon'] }));
      return;
    }
    if (req.url === '/v1/generate') {
      const parsed = JSON.parse(body || '{}');
      seen.push(parsed);
      // Even if a model accidentally appends a MISSION line to a mentor question, talkTo suppresses it for Omar.
      const reply = 'Your real files stay untouched, and code edits stay on a separate branch.\nMISSION {"title":"Write safety guide","why":"You asked.","deliverable":"doc","file":"safety.md","project":null,"brief":"Explain safety."}\n';
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`event: delta\ndata: ${JSON.stringify({ text: reply })}\n\n`);
      res.write(`event: done\ndata: ${JSON.stringify({ text: reply })}\n\n`);
      res.end();
      return;
    }
    res.writeHead(404); res.end();
  });

  delete process.env.GEMINI_API_KEY;
  process.env.TEAM_AGENT_DIRS = '/nowhere';
  process.env.TEAM_NEON_PROXY = srv.url;
  resetNeonHealthCache();

  const g = await createGame({ home: h.home, quiet: true });
  t.after(async () => { await g.close(); await srv.close(); h.done(); restore(); resetNeonHealthCache(); });

  const u = (p) => `http://127.0.0.1:${g.port}${p}${p.includes('?') ? '&' : '?'}k=${g.token}`;

  // Talking to Omar works even before the month has been read (Studio Mentor during onboarding)
  const talkRes = await fetch(u('/api/talk'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ who: 'investor', text: 'Are my files and git branches safe?' }),
  });
  assert.equal(talkRes.status, 200);
  const evText = await talkRes.text();
  const evs = [...evText.matchAll(/event: (.*)\ndata: (.*)/g)].map((m) => ({ event: m[1], data: JSON.parse(m[2]) }));
  assert.ok(evs.some((e) => e.event === 'done' && /untouched/i.test(e.data.text)));
  assert.equal(evs.some((e) => e.event === 'mission'), false, 'mentor question never emits a mission');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].model, 'gemini-4-argon', 'talk routes to gemini-4-argon');
  assert.equal(seen[0].thinkingLevel, 'LOW');
  assert.match(seen[0].system, /Studio Mentor/i);

  // Other teammates still require the month read first
  const otherRes = await fetch(u('/api/talk'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ who: 'designer', text: 'Build a page' }),
  });
  assert.equal(otherRes.status, 409);

  // Even after the month is read (allowMission: true), mentor questions suppress accidental MISSION,
  // while actual project work requests to Omar still produce a MISSION.
  const store = createStore(h.home);
  const now = new Date().toISOString();
  const mentorAfterRead = await talkTo({
    engine: 'neon', cwd: h.home, cast, store, asks: [], board: [], projects: [], who: 'investor',
    text: 'What do my teammates do?', now, firstName: 'Aman', workRoot: path.join(h.home, 'work'),
    allowMission: true, onDelta: () => {},
  });
  assert.equal(mentorAfterRead.mission, null, 'mentor question suppresses accidental MISSION even when allowMission is true');

  const workRequest = await talkTo({
    engine: 'neon', cwd: h.home, cast, store, asks: [], board: [], projects: [], who: 'investor',
    text: 'Write a pricing tradeoff memo for our launch', now, firstName: 'Aman', workRoot: path.join(h.home, 'work'),
    allowMission: true, onDelta: () => {},
  });
  assert.ok(workRequest.mission, 'real project work request to Omar still creates a mission');
  assert.equal(workRequest.mission.who, 'investor');
  assert.equal(workRequest.mission.deliverable.kind, 'doc');
});
