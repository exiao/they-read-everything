import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createGame } from '../server/game.mjs';
import { startProcess, killGroup, childEnv, run } from '../server/engines.mjs';
import { kitFiles, writeKit } from '../server/kit.mjs';
import { checkLabels, fileFromAnswer, doneLine } from '../server/make.mjs';
import { forbidden, portable, seal } from '../server/seal.mjs';
import { readMade, putMade } from '../server/web.mjs';
import { fakeHome } from './helper.mjs';

const call = (port, p, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => { let s = ''; res.on('data', (d) => { s += d; }).on('end', () => ok({ code: res.statusCode, headers: res.headers, body: s })); });
  r.on('error', no); r.end(body);
});

test('the two ports', async (t) => {
  const h = fakeHome(), file = h.put('.claude/projects/p/a.jsonl', `${JSON.stringify({ type: 'user', uuid: '1', timestamp: new Date().toISOString(), cwd: '/nowhere/shop', message: { content: 'hello there' } })}\n`);
  // A finished piece of work from an earlier day.
  const id = 'w0123456789';
  h.put(`.ambition-team/work/${id}/work.json`, JSON.stringify({ id, who: 'designer', format: 'page', title: 'A page', state: 'ready', version: 1, madeAt: '2026-12-01', rulesUsed: [] }));
  h.put(`.ambition-team/work/${id}/v1/index.html`, '<p>made</p>'); h.put(`.ambition-team/work/${id}/v1/.hidden.html`, 'no'); h.put('.ambition-team/work/outside.html', 'no');
  h.put('secret.html', 'no'); fs.symlinkSync(path.join(h.home, 'secret.html'), path.join(h.home, `.ambition-team/work/${id}/v1/link.html`));
  const g = await createGame({ home: h.home, quiet: true }), k = `?k=${g.token}`, json = { 'content-type': 'application/json' };
  t.after(async () => { await g.close(); h.done(); });

  await t.test('token, Host and Origin', async () => {
    assert.equal((await call(g.port, `/api/hello${k}`)).code, 200);
    assert.equal((await call(g.port, '/api/hello', { headers: { k: g.token } })).code, 200);
    assert.equal((await call(g.port, '/api/hello')).code, 403);
    assert.equal((await call(g.port, '/api/hello?k=wrong')).code, 403);
    assert.equal((await call(g.port, `/api/hello${k}`, { headers: { host: 'evil.example' } })).code, 403);
    assert.equal((await call(g.port, `/api/hello${k}`, { headers: { host: `evil.example:${g.port}` } })).code, 403);
    for (const origin of ['https://evil.example', 'null', `http://127.0.0.1:${g.madePort}`]) assert.equal((await call(g.port, `/api/hello${k}`, { headers: { origin } })).code, 403, origin);
    assert.equal((await call(g.port, `/api/hello${k}`, { headers: { origin: `http://localhost:${g.port}`, host: `localhost:${g.port}` } })).code, 200);
    assert.equal((await call(g.port, `/api/engine${k}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"id":"claude"}' })).code, 415);
    assert.equal((await call(g.port, `/api/talk${k}`, { method: 'POST', headers: json, body: JSON.stringify({ text: 'x'.repeat(70000) }) })).code, 413);
  });
  await t.test('the game page cannot be framed or read outside its folder', async () => {
    for (const p of ['/../server.mjs', '/%2e%2e/server.mjs', '/..%2fserver.mjs', '/ui/%2e%2e/%2e%2e/SPEC.md', '/recorded/../../server.mjs']) assert.notEqual((await call(g.port, p)).code, 200, p);
  });
  await t.test('made things: signed address, no way out, sealed', async () => {
    const [w] = JSON.parse((await call(g.port, `/api/work${k}`)).body);
    const u = new URL(w.url); assert.equal(+u.port, g.madePort);
    const r = await call(g.madePort, u.pathname);
    assert.match(r.body, /^<!doctype html><script>.*<\/script><p>made<\/p>$/s, 'the guard is the first thing in the page');
    assert.match(r.headers['content-security-policy'], /default-src 'none'.*connect-src 'none'.*trusted-types default.*sandbox allow-scripts/);
    assert.equal((await call(g.madePort, u.pathname, { headers: { 'sec-fetch-dest': 'document' } })).code, 403, 'not as a page of its own');
    h.put(`.ambition-team/work/${id}/v1/second.html`, 'left over'); assert.equal((await call(g.madePort, u.pathname.replace('index', 'second'))).code, 404);
    const base = u.pathname.replace('index.html', '');
    for (const p of ['../work.json', '..%2fwork.json', '%2e%2e/%2e%2e/outside.html', '..%5c..%5coutside.html', '.hidden.html', 'link.html', '../../../../secret.html', '', '%00index.html', '%zz']) assert.equal((await call(g.madePort, base + p)).code, 404, p);
    assert.equal((await call(g.madePort, u.pathname.replace(/\/m\/(w\w+)\/[\w-]{24}/, `/m/$1/${'A'.repeat(24)}`))).code, 404);
    assert.equal((await call(g.madePort, u.pathname, { headers: { host: 'evil.example' } })).code, 403);
    assert.equal((await call(g.madePort, `/api/hello${k}`)).code, 404);
    assert.equal((await call(g.madePort, u.pathname, { method: 'POST' })).code, 405);
    h.put(`.ambition-team/work/${id}/v1/film.mp4`, '0123456');
    const part = await call(g.madePort, u.pathname.replace('index.html', 'film.mp4'), { headers: { range: 'bytes=1-3' } });
    assert.equal(part.code, 206); assert.equal(part.body, '123');
  });
  await t.test('a link where a made file should be is not followed, for reading or writing', async () => {
    const v = path.join(h.home, `.ambition-team/work/${id}/v1`), secret = path.join(h.home, 'secret.html'), page = path.join(v, 'index.html');
    fs.rmSync(page); fs.symlinkSync(secret, page);
    const [w] = JSON.parse((await call(g.port, `/api/work${k}`)).body);
    assert.equal((await call(g.madePort, new URL(w.url).pathname)).code, 404); assert.equal((await call(g.port, `/api/work/${id}/copy${k}`)).code, 404);
    assert.equal(readMade(v, 'index.html'), null); fs.rmSync(page); fs.linkSync(secret, page); assert.equal(readMade(v, 'index.html'), null, 'nor a second name for a file elsewhere');
    putMade(v, 'index.html', 'new'); assert.equal(fs.readFileSync(secret, 'utf8'), 'no'); assert.equal(readMade(v, 'index.html').toString(), 'new');
  });
  await t.test('odd requests', async () => {
    const post = (p, b) => call(g.port, `${p}${k}`, { method: 'POST', headers: json, body: JSON.stringify(b) });
    assert.equal((await call(g.port, `/api/%E0%A4%A${k}`)).code, 400);
    assert.equal((await post(`/api/work/${id}/bigger`, { format: 'words' })).code, 400, 'words are not bigger than a page');
    assert.equal((await post('/api/reads', { id: 'claude', on: false })).code, 200); assert.equal(JSON.parse((await call(g.port, `/api/hello${k}`)).body).engines.find((e) => e.id === 'claude').read, false); await post('/api/reads', { id: 'claude', on: true });
    assert.equal((await post('/api/own', {})).code, 400);
  });
  await t.test('the same game twice: the second one finds the first', async () => {
    await assert.rejects(createGame({ home: h.home, quiet: true }), { code: 'open', url: g.url });  });
  await t.test('keep, events from the start, unknown work', async () => {
    assert.equal(JSON.parse((await call(g.port, `/api/work/${id}/keep${k}`, { method: 'POST', headers: json, body: '{}' })).body).kept, true);
    assert.match((await call(g.port, `/api/work/${id}/events${k}`)).body, /event: status[\s\S]*event: ready/);
    assert.equal((await call(g.port, `/api/work/${id}/events${k}`, { headers: { 'last-event-id': '2' } })).code, 204);
    assert.equal((await call(g.port, `/api/work/nope/keep${k}`, { method: 'POST', headers: json, body: '{}' })).code, 404);
    assert.equal(JSON.parse((await call(g.port, `/api/memory/designer${k}`)).body).memories[0].kind, 'kept');
  });
  await t.test('TEAM_HOME: state, logs and skills all stay inside it', async () => {
    assert.ok(g.dir.startsWith(h.home)); assert.ok(fs.existsSync(path.join(h.home, '.ambition-team/memory.json')));
    assert.equal(JSON.parse((await call(g.port, `/api/hello${k}`)).body).engines.find((e) => e.id === 'claude').sessions, 1);
    const files = JSON.parse((await call(g.port, `/api/kit${k}`)).body).files;
    assert.equal(files.length, 6); assert.ok(files.every((f) => f.path.startsWith(h.home)));
    assert.equal(fs.readFileSync(file, 'utf8').includes('hello there'), true);
    process.env.TEAM_HOME = h.home; const g2 = await createGame({ quiet: true, sample: true }); delete process.env.TEAM_HOME;
    assert.ok(g2.dir.startsWith(h.home)); await g2.close();
  });
});

test('skills: a file the game did not write, or they have changed, is never replaced', () => {
  const h = fakeHome(), mine = h.put('.claude/skills/team-designer/SKILL.md', 'my own designer'), elsewhere = h.put('elsewhere/SKILL.md', 'linked');
  fs.symlinkSync(path.dirname(elsewhere), path.join(h.home, '.claude/skills/team-engineer'));
  const people = ['designer', 'engineer', 'marketer'].map((id) => ({ id, name: id, description: `"${id}": one`, body: 'Body', makes: ['page'] }));
  let rules = [{ text: 'Shorter.' }];
  const o = { home: h.home, engine: 'claude', cast: { people, format: () => ({ label: 'Page', body: '# x\nOne page' }) }, store: { rules: () => rules } };
  const r = writeKit(o);
  assert.equal(r.paths.length, 1); assert.equal(r.skipped.length, 2);
  assert.equal(fs.readFileSync(mine, 'utf8'), 'my own designer'); assert.equal(fs.readFileSync(elsewhere, 'utf8'), 'linked');
  assert.match(fs.readFileSync(r.paths[0], 'utf8'), /^---\nname: team-marketer\n[\s\S]*Shorter\./);
  rules = [{ text: 'Longer.' }];
  assert.equal(writeKit(o).paths.length, 1, 'its own file is brought up to date');
  assert.ok(kitFiles(o)[2].text.includes('Longer.')); assert.ok(!kitFiles({ ...o, sample: true })[2].text.includes('Longer.'), 'what somebody made up taught them stays in the sample');
  fs.appendFileSync(r.paths[0], '\nmy own line\n'); assert.equal(writeKit(o).paths.length, 0); assert.match(fs.readFileSync(r.paths[0], 'utf8'), /my own line/);
  h.done();
});

test('stopping a job stops everything it started', async () => {
  const p = startProcess('/bin/sh', ['-c', 'sleep 60 & echo $!; trap "" TERM; wait; sleep 60'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const child = +(await new Promise((r) => p.stdout.once('data', (d) => r(String(d)))));
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  assert.ok(alive(child));
  killGroup(p, 300);
  await new Promise((r) => setTimeout(r, 900));
  assert.ok(!alive(child)); assert.ok(!alive(p.pid));
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(run({ id: 'nothing', signal: ctl.signal }), { code: 'missing' });
});
test('a child agent gets the basics and its own sign-in, nothing else', () => {
  const env = { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CODEX_THREAD_ID: 'x', CODEX_HOME: '/c', HOME: '/h', TEAM_HOME: '/t', OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a', STRIPE_SECRET_KEY: 's', GITHUB_TOKEN: 'g', AWS_SECRET_ACCESS_KEY: 'w', LANG: 'en' };
  assert.deepEqual(Object.keys(childEnv('codex', env)).sort(), ['CODEX_HOME', 'HOME', 'LANG', 'OPENAI_API_KEY', 'PATH']);
  assert.deepEqual(Object.keys(childEnv('claude', env)).sort(), ['ANTHROPIC_API_KEY', 'HOME', 'LANG', 'PATH']);
  assert.deepEqual(Object.keys(childEnv(null, env)).sort(), ['HOME', 'LANG', 'PATH']);
  assert.ok(childEnv('claude', { ...env, CLAUDE_CODE_USE_BEDROCK: '1' }).AWS_SECRET_ACCESS_KEY, 'Bedrock signs in with them');
});
test('made pages: the ways round the seal are named, and gone from what is served', () => {
  const bad = '<!doctype html>\n<html><head><link rel="preconnect" href="//x"><meta http-equiv="refresh" content="0;//x"></head><iframe srcdoc="x"></iframe><script>new RTCPeerConnection()</script>';
  assert.deepEqual(forbidden(bad), ['<link>', '<iframe>', 'RTCPeerConnection']); assert.deepEqual(forbidden('<p>a link in a frame</p>'), []);
  const s = seal(bad); assert.doesNotMatch(s, /<link|<iframe srcdoc|http-equiv="refresh/); assert.match(seal('<p>x</p><script>el.textContent = "<iframe>"</script>'), /"<iframe>"/, 'words in a script stay as written'); assert.equal(s.split('\n').length, bad.split('\n').length, 'line numbers in errors stay right');
  assert.match(portable('<!doctype html><p>"a" & b</p>', 'T <x>'), /Content-Security-Policy[^>]*connect-src 'none'[\s\S]*sandbox="allow-scripts allow-pointer-lock"[\s\S]*&quot;a&quot; &amp; b/);
});

test('a redo that fails leaves the version they had', async () => {
  const h = fakeHome(), id = 'w0123456789';
  h.put(`.ambition-team/work/${id}/work.json`, JSON.stringify({ id, who: 'marketer', format: 'words', title: 'A text', brief: 'b', state: 'working', version: 2, kept: false, rulesUsed: [], good: { state: 'ready', version: 1, kept: true, summary: 'The first one.', rulesUsed: [] } }));
  h.put(`.ambition-team/work/${id}/v1/work.md`, 'the good one');
  const g = await createGame({ home: h.home, quiet: true }), [w] = g.works.list();
  assert.deepEqual([w.state, w.version, w.kept, w.text], ['ready', 1, true, 'the good one']);
  const c = g.works.copy(id); assert.deepEqual([c.name, String(c.body)], ['a-text.md', 'the good one']);
  await g.close(); h.done();
});

test('labels: rows that are not in the source do not get through', () => {
  const d = { title: 'T', labels: [{ name: 'Left over this' }, { name: 'Loud' }], rows: [['"Deposit, please"', 'Left over this'], ['cheaper for small salons\u2026', 'loud'], ['Reminder by text', 'Loud'], ['my dog ate it', 'Loud'], ['We want an AI chatbot', 'Loud'], ['x', 'No such label']].map(([item, label]) => ({ item, label })) };
  const source = '1,"Deposit, please"\n2,Cheaper for small salons and so on\n3,reminder by text\n4,My dog ate it';
  const r = checkLabels(JSON.stringify(d), source, true);
  assert.equal(r.data.rows.length, 4); assert.equal(r.data.rows[1].label, 'Loud'); assert.equal(r.problems.length, 2);
  assert.match(checkLabels('{', '').problems[0], /not valid JSON/);
});
test('answers that carry the file inside', () => {
  assert.equal(fileFromAnswer('ok\n<<<FILE index.html\n<p>a</p>\nFILE>>>\nDONE {"summary":"s"}', 'index.html'), '<p>a</p>');
  assert.equal(fileFromAnswer('ok\n```html\n<p>b</p>\n```', 'index.html'), '<p>b</p>');
  assert.equal(doneLine('DONE {bad\nDONE {"summary":"s","rulesUsed":[1]}').summary, 's');
});

test('two folders with the same name are never read as one', async () => {
  const { countFacts } = await import('../server/facts.mjs');
  const ask = (id, p) => ({ id, t: '2026-12-01T10:00:00Z', engine: 'claude', project: 'dashboard', path: p, sessionId: id, text: 'fix the chart on it', form: 'words' });
  const of = (...l) => countFacts(l, l.map((a) => ({ id: a.id, asks: 1 })), l.map((a) => ({ asks: [a] }))).projects[0].path;
  assert.equal(of(ask('1', '/a/dashboard'), ask('2', '/b/dashboard')), null);
  assert.equal(of(ask('1', '/a/dashboard'), ask('2', '/a/dashboard')), '/a/dashboard');
});
