import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createGame, cleanFirstName } from '../server/game.mjs';
import { startProcess, killGroup, childEnv, run, chooseEngine, commandSummary, commandCatalog, extractUsage, usageSnapshot, resetUsage } from '../server/engines.mjs';
import { kitFiles, writeKit } from '../server/kit.mjs';
import { fileFromAnswer, doneLine, madeLine, parseCsv, unsaid, forAgent, onlyKind, suggestions } from '../server/make.mjs';
import { forbidden, portable, seal } from '../server/seal.mjs';
import { readMade, putMade } from '../server/web.mjs';
import { planLine } from '../server/plan.mjs';
import { fakeHome } from './helper.mjs';

const call = (port, p, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => { let s = ''; res.on('data', (d) => { s += d; }).on('end', () => ok({ code: res.statusCode, headers: res.headers, body: s })); });
  r.on('error', no); r.end(body);
});

test('the two ports', async (t) => {
  const h = fakeHome(), file = h.put('.claude/projects/p/a.jsonl', `${JSON.stringify({ type: 'user', uuid: '1', timestamp: new Date().toISOString(), cwd: '/nowhere/shop', message: { content: 'hello there' } })}\n`);
  // A finished piece of work from an earlier day.
  const id = 'w0123456789';
  h.put(`.ambition-team/work/${id}/work.json`, JSON.stringify({ id, who: 'designer', kind: 'page', file: 'index.html', slug: 'a-page', mode: 'folder', title: 'A page', state: 'ready', version: 1, madeAt: '2026-12-01', rulesUsed: [] }));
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
    assert.equal((await call(g.port, `/api/work/${id}/comment${k}`, { method: 'POST', headers: json, body: JSON.stringify({ note: 'x'.repeat(70000) }) })).code, 413);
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
    assert.equal((await call(g.madePort, new URL(w.url).pathname)).code, 404);
    assert.equal(readMade(v, 'index.html'), null); fs.rmSync(page); fs.linkSync(secret, page); assert.equal(readMade(v, 'index.html'), null, 'nor a second name for a file elsewhere');
    putMade(v, 'index.html', 'new'); assert.equal(fs.readFileSync(secret, 'utf8'), 'no'); assert.equal(readMade(v, 'index.html').toString(), 'new');
  });
  await t.test('odd requests', async () => {
    const post = (p, b) => call(g.port, `${p}${k}`, { method: 'POST', headers: json, body: JSON.stringify(b) });
    assert.equal((await call(g.port, `/api/%E0%A4%A${k}`)).code, 400);
    assert.equal((await post('/api/mission/knothere0000/go', {})).code, 404, 'no mission that is not on the board');
    assert.equal((await post('/api/reads', { id: 'claude', on: false })).code, 200); assert.equal(JSON.parse((await call(g.port, `/api/hello${k}`)).body).engines.find((e) => e.id === 'claude').read, false); await post('/api/reads', { id: 'claude', on: true });
    for (const gone of ['/api/own', '/api/make', '/api/kit', `/api/work/${id}/bigger`, `/api/finding/${id}/wrong`, `/api/work/${id}/keep`, `/api/work/${id}/kill`, `/api/work/${id}/redo`, `/api/work/${id}/stop`, '/api/mission/knothere0000/plan', '/api/mission/knothere0000/kill']) assert.equal((await post(gone, {})).code, 404, gone);
    assert.equal((await call(g.port, `/api/work/${id}/copy${k}`)).code, 404, 'no Save copy');
    assert.equal((await call(g.port, `/api/lines${k}`)).code, 404);
  });
  await t.test('the same game twice: the second one finds the first', async () => {
    await assert.rejects(createGame({ home: h.home, quiet: true }), { code: 'open', url: g.url });  });
  await t.test('events from the start, unknown work', async () => {
    assert.match((await call(g.port, `/api/work/${id}/events${k}`)).body, /event: status[\s\S]*event: ready/);
    assert.equal((await call(g.port, `/api/work/${id}/events${k}`, { headers: { 'last-event-id': '2' } })).code, 204);
    assert.equal((await call(g.port, `/api/work/nope/comment${k}`, { method: 'POST', headers: json, body: '{"note":"x"}' })).code, 404);
  });
  await t.test('TEAM_HOME: state, logs and skills all stay inside it', async () => {
    assert.ok(g.dir.startsWith(h.home)); assert.ok(fs.existsSync(path.join(h.home, '.ambition-team/memory.json')));
    assert.equal(JSON.parse((await call(g.port, `/api/hello${k}`)).body).engines.find((e) => e.id === 'claude').sessions, 1);
    const files = JSON.parse((await call(g.port, `/api/ending${k}`)).body).files;
    assert.equal(files.length, 7, 'six skills and the instructions file'); assert.ok(files.every((f) => f.path.startsWith(h.home)));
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
  const o = { home: h.home, engine: 'claude', cast: { people, format: () => ({ label: 'Page', body: '# x\nOne page' }) }, store: { rules: () => rules, data: { rules: {} } } };
  const r = writeKit(o);
  assert.equal(r.paths.filter((p) => p.endsWith('SKILL.md')).length, 1); assert.equal(r.skipped.length, 2);
  assert.equal(fs.readFileSync(mine, 'utf8'), 'my own designer'); assert.equal(fs.readFileSync(elsewhere, 'utf8'), 'linked');
  assert.match(fs.readFileSync(r.paths[0], 'utf8'), /^---\nname: team-marketer\n[\s\S]*Shorter\./);
  rules = [{ text: 'Longer.' }];
  assert.equal(writeKit(o).paths.filter((p) => p.endsWith('SKILL.md')).length, 1, 'its own file is brought up to date');
  assert.ok(kitFiles(o)[2].text.includes('Longer.')); assert.ok(!kitFiles({ ...o, sample: true })[2].text.includes('Longer.'), 'what somebody made up taught them stays in the sample');
  fs.appendFileSync(r.paths[0], '\nmy own line\n'); assert.equal(writeKit(o).paths.filter((p) => p.endsWith('SKILL.md')).length, 0); assert.match(fs.readFileSync(r.paths[0], 'utf8'), /my own line/);
  h.done();
});
test('AGENTS.md lines: only the game\'s own block is ever added or replaced', () => {
  const h = fakeHome(), file = h.put('.codex/AGENTS.md', '# Mine\nNever push.'), people = [{ id: 'engineer', name: 'Kit', description: 'd', body: 'B', makes: ['code'] }];
  const store = { rules: () => [], data: { rules: { engineer: [{ text: 'Phones first.' }] } } }, o = { home: h.home, engine: 'codex', cast: { people, format: () => ({ label: 'Code', body: 'x' }) }, store };
  assert.ok(writeKit(o).paths.includes(file));
  const once = fs.readFileSync(file, 'utf8');
  assert.match(once, /^# Mine\nNever push\.\n\n<!-- ambition-team start [0-9a-f]{12} -->\n## My team\n[\s\S]*team-engineer \(Kit: code\)[\s\S]*- Phones first\. \(Kit\)\n<!-- ambition-team end -->\n$/);
  store.data.rules.engineer.push({ text: 'Smaller diffs.' }); writeKit(o);
  const twice = fs.readFileSync(file, 'utf8');
  assert.equal(twice.match(/ambition-team start/g).length, 1, 'replaced, not added again'); assert.match(twice, /^# Mine\nNever push\./); assert.match(twice, /Smaller diffs/);
  fs.writeFileSync(file, twice.replace('Smaller diffs.', 'Smaller diffs, I said.')); store.data.rules.engineer.push({ text: 'Third.' });
  assert.ok(!writeKit(o).paths.includes(file), 'a block they edited is theirs'); assert.match(fs.readFileSync(file, 'utf8'), /I said/);
  fs.rmSync(file); fs.symlinkSync(h.put('dotfiles/AGENTS.md', 'linked'), file);
  assert.ok(!writeKit(o).paths.includes(file)); assert.equal(fs.readFileSync(path.join(h.home, 'dotfiles/AGENTS.md'), 'utf8'), 'linked');
  assert.equal(kitFiles({ ...o, sample: true }).some((f) => f.kind === 'agents'), false, 'the sample never writes in their instructions');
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
  const s = seal(bad); assert.doesNotMatch(s, /<link|<iframe srcdoc|http-equiv="refresh/); assert.doesNotMatch(seal('<!-- <script> --><iframe srcdoc="x"></iframe><!-- </script> --><i title="<script>"></i><frame><i title="</script>"></i>'), /<i?frame/, 'also between things that only look like scripts'); assert.equal(s.split('\n').length, bad.split('\n').length, 'line numbers in errors stay right');
  assert.match(portable('<!doctype html><p>"a" & b</p>', 'T <x>'), /Content-Security-Policy[^>]*connect-src 'none'[\s\S]*sandbox="allow-scripts allow-pointer-lock"[\s\S]*&quot;a&quot; &amp; b/);
});

test('a redo that fails leaves the version they had', async () => {
  const h = fakeHome(), id = 'w0123456789';
  h.put(`.ambition-team/work/${id}/work.json`, JSON.stringify({ id, who: 'marketer', kind: 'doc', file: 'a-text.md', slug: 'a-text', mode: 'folder', title: 'A text', brief: 'b', state: 'working', version: 2, rulesUsed: [], good: { state: 'ready', version: 1, summary: 'The first one.', suggest: ['Shorter'], rulesUsed: [] } }));
  h.put(`.ambition-team/work/${id}/v1/a-text.md`, 'the good one');
  const g = await createGame({ home: h.home, quiet: true }), [w] = g.works.list();
  assert.deepEqual([w.state, w.version, w.text, w.suggest], ['ready', 1, 'the good one', ['Shorter']]);
  await g.close(); h.done();
});

test('tables and say: comments', () => {
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"x, y","say ""hi""\n there"\n\n1,2'), { columns: ['a', 'b'], rows: [['x, y', 'say "hi"\n there'], ['1', '2']] });
  assert.equal(unsaid('<p>\n  <!-- say: The towels first. -->\n<b>x</b><script>/* say: Fast. */ go()</script>'), '<p>\n<b>x</b><script>go()</script>');
});
test('suggested comments: at most three, at most six words each, nothing secret, no repeats', () => {
  assert.deepEqual(suggestions(['Lead with the 9.6%.', 'lead with the 9.6%', 'Mail it to margo@tubside.example', 'Paste key sk-ant-abcdefghijklmnopqrstuvwxyz0123', 'This one is far too long to tap on', 'Shorter, for a phone', 7, 'One more', 'And a fourth']),
    ['Lead with the 9.6%', 'Shorter, for a phone', 'One more']);
  assert.deepEqual(suggestions('Shorter'), []); assert.deepEqual(suggestions(undefined), []);
  // A backtick or quote lost in formatting must not show a password: redacted as it came and again after, and dropped if either touches it.
  for (const x of ['Say the password is `correct horse battery`', 'the `password`: hunter two three', 'Use **password: "correct horse"**']) assert.deepEqual(suggestions([x]), [], x);
});
test('the plan: redacted as it came and again once cut to one sentence; a plan a secret still shows in is not said', () => {
  assert.equal(planLine('I check it; the password is `correct horse battery`. Then more.', 'T.'), 'I check it; the password is [redacted].');
  assert.equal(planLine('I log in with the `password`: hunter two three. Then I count.', 'Recount it.'), 'Recount it.');
  assert.equal(planLine('I read day-view.js first. Then I swap mouse for pointer events.', 'T.'), 'I read day-view.js first.');
  assert.deepEqual(doneLine('DONE {"summary":"s","suggest":["A","B"]}').suggest, ['A', 'B']);
});
test('answers that carry the file inside', () => {
  assert.equal(fileFromAnswer('ok\n<<<FILE index.html\n<p>a</p>\nFILE>>>\nDONE {"summary":"s"}', 'index.html'), '<p>a</p>');
  assert.equal(fileFromAnswer('ok\n```html\n<p>b</p>\n```', 'index.html'), '<p>b</p>');
  assert.equal(doneLine('DONE {bad\nDONE {"summary":"s","rulesUsed":[1]}').summary, 's');
  // "made" for the reveal: a string is kept (trimmed, capped); anything else is ignored and the build still counts.
  assert.equal(madeLine(doneLine('DONE {"made":"  A screen of six stops.  ","summary":"s"}')), 'A screen of six stops.');
  for (const made of ['{"a":1}', '["x"]', '42', 'null', 'true', '"   "']) assert.equal(madeLine(doneLine(`DONE {"made":${made},"summary":"s"}`)), null, made);
  assert.equal(madeLine(null), null);
  assert.ok(madeLine({ made: 'x '.repeat(200) }).length <= 141, 'capped');
});

test('the seal comes before every byte of the page, whatever its start looks like, here and in the hosted build', () => {
  const head = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">';
  for (const start of ['<!-- a --!><script>first()</script><!-- b -->', '<!--><script>first()</script><!-- -->', '<!-- x -- ><script>first()</script>-->', '']) {
    for (const h of ['', head]) {
      const s = seal(`${start}<!doctype html><p>page</p>`, h);
      assert.ok(s.startsWith(`<!doctype html>${h}<script>`), start); assert.ok(s.indexOf('first()') < 0 || s.indexOf('first()') > s.indexOf('</script>'), 'the guard runs first');
    }
  }
});
test('what goes back to the agent from the check has no address and no secret, only the kind and its own file and line', () => {
  const own = 'http://127.0.0.1:5555/m/w0123456789/abcdefghijklmnopqrstuvwx/v2/';
  const s = forAgent(`Error: fetch https://user:pw@api.private-corp.example/v1/x?token=abc failed at ${own}try.html:12:5; file:///Users/sam/secret/plan.md; ws://localhost:3000/live; data:text/html,hi; api_key="abc def ghi"`, own);
  assert.doesNotMatch(s, /private-corp|token|user:pw|Users\/sam|3000|abc def|127\.0\.0\.1|w0123456789/);
  assert.match(s, /\[an address on the internet\]/); assert.match(s, /try\.html:12:5/); assert.match(s, /\[a file on this computer\]/); assert.match(s, /\[an address on this computer\]/); assert.match(s, /\[a data: address\]/);
});
test('of an exception only its type and line go to the agent: none of its words', () => {
  assert.equal(onlyKind('Error: TypeError: cannot read the salary of Margo Fischer (line 12)'), 'Error: TypeError (line 12)');
  assert.equal(onlyKind('Error: our Q3 layoffs list is private (line 3)'), 'Error: Error (line 3)');
  assert.doesNotMatch(onlyKind('console.error: Margo Fischer 4111'), /Margo|4111/); assert.doesNotMatch(onlyKind('renderFrame(3): secret plan'), /secret/);
});

test('chooseEngine: 0-session starting agent does not override an installed agent with chats; saved choice and active starting agent win', () => {
  const mixed = [
    { id: 'claude', installed: true, sessions: 147 },
    { id: 'codex', installed: true, sessions: 510 },
    { id: 'gemini', installed: true, sessions: 0 },
  ];
  assert.equal(chooseEngine(mixed, null, 'gemini'), 'codex', '0-session from agent falls back to most-used installed agent');
  assert.equal(chooseEngine(mixed, 'gemini', 'codex'), 'gemini', 'explicit saved choice still wins even with 0 sessions');
  assert.equal(chooseEngine(mixed, null, 'claude'), 'claude', 'from agent with sessions still wins');
  assert.equal(chooseEngine(mixed, null, null), 'codex', 'without from, most-used installed agent wins');
  assert.equal(chooseEngine(mixed, 'unknown', 'gemini'), 'codex', 'missing saved choice falls back cleanly');

  const empty = [
    { id: 'claude', installed: true, sessions: 0 },
    { id: 'gemini', installed: true, sessions: 0 },
  ];
  assert.equal(chooseEngine(empty, null, 'gemini'), 'gemini', 'from agent wins when no installed agent has sessions');
  assert.equal(chooseEngine(empty, null, null), 'claude', 'first installed wins when no sessions and no from');

  const uninstalledMost = [
    { id: 'codex', installed: false, sessions: 510 },
    { id: 'gemini', installed: true, sessions: 0 },
  ];
  assert.equal(chooseEngine(uninstalledMost, null, 'gemini'), 'gemini', 'ignores uninstalled agents');
  assert.equal(chooseEngine([{ id: 'codex', installed: false, sessions: 10 }], null, 'codex'), null);

  const withNeon = [
    { id: 'neon', installed: true, hosted: true, sessions: 0 },
    ...mixed,
  ];
  assert.equal(chooseEngine(withNeon, null, 'claude'), 'neon', 'prefers Neon when available and no explicit engine saved');
  assert.equal(chooseEngine(withNeon, 'claude', 'codex'), 'claude', 'explicit saved engine overrides Neon');
  const neonOff = [
    { id: 'neon', installed: false, hosted: true, sessions: 0 },
    ...mixed,
  ];
  assert.equal(chooseEngine(neonOff, null, null), 'codex', 'falls back to local CLIs when Neon is unavailable');
});

test('cleanFirstName strips system suffixes and capitalizes login slugs without changing real names', () => {
  assert.equal(cleanFirstName('aman-remote'), 'Aman');
  assert.equal(cleanFirstName('aman-mac-mini'), 'Aman');
  assert.equal(cleanFirstName('aman-mac'), 'Aman');
  assert.equal(cleanFirstName('aman-admin'), 'Aman');
  assert.equal(cleanFirstName('aman_remote'), 'Aman');
  assert.equal(cleanFirstName('aman_khan'), 'Aman');
  assert.equal(cleanFirstName('Aman-Remote'), 'Aman');
  assert.equal(cleanFirstName('Eric Xiao'), 'Eric');
  assert.equal(cleanFirstName('Mary-Jane Watson'), 'Mary-Jane');
  assert.equal(cleanFirstName("O'Brien"), "O'Brien");
  assert.equal(cleanFirstName('mary-jane'), 'Mary-Jane');
  assert.equal(cleanFirstName('josé-remote'), 'José');
  assert.equal(cleanFirstName('root'), null);
  assert.equal(cleanFirstName('admin'), null);
  assert.equal(cleanFirstName('a-remote'), null);
  assert.equal(cleanFirstName(''), null);
});

test('extractUsage parses Claude, Codex, and Gemini events and returns null when omitted', () => {
  assert.deepEqual(
    extractUsage('claude', {
      type: 'result',
      result: 'done',
      usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 4000, cache_creation_input_tokens: 500 },
      total_cost_usd: 0.0425,
    }),
    { inputTokens: 1200, outputTokens: 300, cachedTokens: 4500, totalTokens: 6000, costUsd: 0.0425 },
  );
  assert.equal(extractUsage('claude', { type: 'assistant', message: { usage: { input_tokens: 10 } } }), null);
  assert.equal(extractUsage('claude', { type: 'result', result: 'ok' }), null);
  assert.deepEqual(
    extractUsage('claude', { type: 'result', usage: { input_tokens: 50, output_tokens: 20 }, total_cost_usd: Number.NaN }),
    { inputTokens: 50, outputTokens: 20, cachedTokens: 0, totalTokens: 70, costUsd: null },
  );

  assert.deepEqual(
    extractUsage('codex', {
      type: 'turn.completed',
      usage: { input_tokens: 9000, cached_input_tokens: 6000, output_tokens: 450 },
    }),
    { inputTokens: 9000, outputTokens: 450, cachedTokens: 6000, totalTokens: 9450, costUsd: null },
  );
  assert.equal(extractUsage('codex', { type: 'item.completed', item: { type: 'agent_message', text: 'hi' } }), null);
  assert.equal(extractUsage('codex', { type: 'turn.completed', usage: {} }), null);

  assert.deepEqual(
    extractUsage('gemini', {
      event: 'result',
      result: { status: 'SUCCESS', response: 'ok', usage: { input_tokens: 1500, output_tokens: 250, cached_tokens: 300 } },
    }),
    { inputTokens: 1500, outputTokens: 250, cachedTokens: 300, totalTokens: 1750, costUsd: null },
  );
  assert.deepEqual(
    extractUsage('gemini', {
      event: 'result',
      result: { stats: { promptTokenCount: 2200, candidatesTokenCount: 310, cachedContentTokenCount: 800 } },
    }),
    { inputTokens: 2200, outputTokens: 310, cachedTokens: 800, totalTokens: 2510, costUsd: null },
  );
  assert.deepEqual(
    extractUsage('gemini', { usage: { inputTokens: 400, outputTokens: 90 } }),
    { inputTokens: 400, outputTokens: 90, cachedTokens: 0, totalTokens: 490, costUsd: null },
  );
  assert.equal(extractUsage('gemini', { event: 'result', result: { status: 'SUCCESS', response: 'ok' } }), null);

  for (const bad of [null, undefined, '', 42, {}, []]) {
    assert.equal(extractUsage('claude', bad), null);
    assert.equal(extractUsage('codex', bad), null);
    assert.equal(extractUsage('gemini', bad), null);
  }
});

test('commandSummary and commandCatalog are accurate and never leak secrets or temp paths', () => {
  assert.equal(
    commandSummary('claude', 'make', 'make'),
    'claude -p --model opus --effort low --tools Read,Write,Edit,Glob,Grep (no shell, no web, no .env)',
  );
  assert.equal(
    commandSummary('claude', 'read', 'none'),
    'claude -p --model sonnet --effort low --tools "" (text only, no files)',
  );
  assert.equal(
    commandSummary('codex', 'make', 'make'),
    'codex exec --ephemeral -c model_reasoning_effort="low" -c web_search="disabled" (work-folder sandbox, no network)',
  );
  assert.equal(
    commandSummary('codex', 'read', 'none'),
    'codex exec --ephemeral -s read-only -c model_reasoning_effort="low" (read-only, no shell)',
  );
  assert.equal(
    commandSummary('gemini', 'make', 'make'),
    'agy --sandbox --effort low -p ... (text only, all file & web tools blocked)',
  );
  assert.equal(
    commandSummary('gemini', 'read', 'none'),
    'agy --sandbox --effort low -p ... (text only, all file & web tools blocked)',
  );
  assert.match(commandSummary('neon', 'read', 'none'), /Gemini 4 Argon.*LOW thinking.*direct API/i);
  assert.match(commandSummary('neon', 'check', 'none'), /Gemini 4 Neon.*LOW thinking.*direct API/i);
  assert.match(commandSummary('neon', 'make', 'make', 'doc'), /Gemini 4 Argon.*LOW thinking.*direct API/i);
  assert.match(commandSummary('neon', 'make', 'make'), /Gemini 4 Neon.*MEDIUM thinking.*direct API/i);

  const cat = commandCatalog();
  assert.deepEqual(Object.keys(cat.engines).sort(), ['claude', 'codex', 'gemini', 'neon']);
  assert.equal(cat.estimates.length, 3);
  assert.match(cat.planNote, /flat monthly subscriptions/i);
  for (const summary of [
    cat.engines.neon.read, cat.engines.neon.make,
    cat.engines.claude.read, cat.engines.claude.make,
    cat.engines.codex.read, cat.engines.codex.make,
    cat.engines.gemini.read, cat.engines.gemini.make,
  ]) {
    assert.doesNotMatch(summary, /\/tmp\/|\/var\/|ambition-team-|sk-ant-|sk-proj-|Users\//);
  }
});

test('GET /api/hello exposes commands, rules, route=false default and GET /api/usage reports the session ledger behind token auth', async (t) => {
  resetUsage();
  const h = fakeHome();
  const g = await createGame({ home: h.home, quiet: true }), k = `?k=${g.token}`;
  t.after(async () => { await g.close(); h.done(); resetUsage(); });

  const helloRes = await call(g.port, `/api/hello${k}`);
  assert.equal(helloRes.code, 200);
  const hello = JSON.parse(helloRes.body);
  assert.equal(hello.route, false, 'multi-engine routing defaults to off so the game stays on one consistent model');
  assert.deepEqual(hello.rules, []);
  assert.ok(hello.commands?.engines?.neon?.make);
  assert.ok(hello.commands?.engines?.claude?.make);
  assert.ok(hello.commands?.engines?.codex?.read);
  assert.ok(hello.commands?.engines?.gemini?.read);
  assert.equal(hello.commands.estimates.length, 3);
  assert.equal(typeof hello.commands.planNote, 'string');

  assert.equal((await call(g.port, '/api/usage')).code, 403);
  assert.equal((await call(g.port, '/api/usage?k=wrong')).code, 403);

  const usageRes = await call(g.port, `/api/usage${k}`);
  assert.equal(usageRes.code, 200);
  const usage = JSON.parse(usageRes.body);
  assert.equal(usage.sample, false);
  assert.equal(usage.recorded, false);
  assert.equal(usage.calls, 0);
  assert.equal(usage.totalTokens, 0);
  assert.equal(usage.hasReportedUsage, false);
  assert.deepEqual(usage.runs, []);
  assert.deepEqual(usage.commands, commandCatalog());
  assert.equal(usageSnapshot().calls, 0);
});

test('run() records command summary and extracted usage into usageSnapshot()', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-usage-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fakeClaude = path.join(dir, 'claude');
  fs.writeFileSync(
    fakeClaude,
    `#!/bin/sh\nprintf '{"type":"result","result":"ok","usage":{"input_tokens":100,"output_tokens":40,"cache_read_input_tokens":200,"cache_creation_input_tokens":10},"total_cost_usd":0.015}\\n'\n`,
    { mode: 0o755 },
  );
  const enginesUrl = new URL('../server/engines.mjs', import.meta.url).href;
  const script = `
    import { run, usageSnapshot, resetUsage } from ${JSON.stringify(enginesUrl)};
    resetUsage();
    const out = await run({ id: 'claude', job: 'read', tools: 'none', system: 'sys', prompt: 'secret prompt text', cwd: ${JSON.stringify(dir)} });
    const snap = usageSnapshot();
    resetUsage();
    const afterReset = usageSnapshot();
    console.log(JSON.stringify({ out, snap, afterReset }));
  `;
  const raw = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, TEAM_AGENT_DIRS: dir },
    encoding: 'utf8',
  });
  const { out, snap, afterReset } = JSON.parse(raw);
  assert.equal(out.text, 'ok');
  assert.equal(snap.calls, 1);
  assert.equal(snap.inputTokens, 100);
  assert.equal(snap.outputTokens, 40);
  assert.equal(snap.cachedTokens, 210);
  assert.equal(snap.totalTokens, 350);
  assert.equal(snap.costUsd, 0.015);
  assert.equal(snap.hasReportedUsage, true);
  assert.equal(snap.runs.length, 1);
  assert.equal(snap.runs[0].engine, 'claude');
  assert.equal(snap.runs[0].ok, true);
  assert.equal(snap.runs[0].command, commandSummary('claude', 'read', 'none'));
  assert.doesNotMatch(snap.runs[0].command, /secret prompt text/);
  assert.equal(afterReset.calls, 0);
  assert.deepEqual(afterReset.runs, []);
});
