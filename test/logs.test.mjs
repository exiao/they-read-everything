import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeHome } from './helper.mjs';
import { scanLogs, listLogs } from '../server/logs.mjs';

const T = new Date(Date.now() - 864e5).toISOString(), OLD = '2020-01-01T10:00:00.000Z';
const lines = (...l) => `${l.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n')}\n`;
const user = (uuid, content, extra = {}) => ({ type: 'user', uuid, sessionId: 's1', timestamp: T, cwd: '/nowhere/shop', message: { role: 'user', content }, ...extra });

test('Claude Code: typed lines only', async () => {
  const h = fakeHome();
  h.put('.claude/projects/-nowhere-shop/s1.jsonl', lines(
    { type: 'system', timestamp: T, cwd: '/nowhere/shop' },
    user('1', 'first real ask'),
    user('1', 'first real ask'), // a resumed chat repeats its lines
    user('2', [{ type: 'text', text: '<system-reminder>injected words</system-reminder>' }, { type: 'text', text: 'second real ask, mail me at a@b.com' }], { origin: { kind: 'human' } }),
    user('3', 'injected skill body', { isMeta: true }),
    user('4', 'injected by a helper', { isSidechain: true }),
    user('5', 'injected summary', { isCompactSummary: true }),
    user('6', 'injected peer message', { origin: { kind: 'peer', from: 'x' } }),
    user('7', '<task-notification>injected</task-notification>', { origin: { kind: 'task-notification' } }),
    user('8', [{ type: 'tool_result', tool_use_id: 't', content: 'injected command output' }]),
    user('9', 'injected by a program', { promptSource: 'sdk' }),
    user('10', 'too old to count', { timestamp: OLD }),
    { type: 'attachment', uuid: '11', timestamp: T, attachment: { type: 'queued_command', commandMode: 'prompt', source_uuid: 'q1', origin: { kind: 'human' }, prompt: 'typed while it worked' } },
    { type: 'attachment', uuid: '12', timestamp: T, attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: 'injected note' } },
    '{"type":"user", broken', `{"type":"user","message":{"role":"user","content":"${'x'.repeat(2.2 * 1024 * 1024)}"}}`,
    user('13', 'after the huge line'),
  ));
  h.put('.claude/projects/-nowhere-shop/robot.jsonl', lines(user('r1', 'injected run by a script', { entrypoint: 'sdk-cli' })));
  h.put('.claude/projects/-nowhere-shop/s1/subagents/agent-a.jsonl', lines(user('a1', 'injected sub agent prompt')));
  const r = await scanLogs({ home: h.home });
  assert.deepEqual(r.asks.map((a) => a.text), ['first real ask', 'second real ask, mail me at [redacted]', 'typed while it worked', 'after the huge line']);
  assert.ok(r.asks.every((a) => a.project === 'shop' && a.engine === 'claude' && a.path === null));
  assert.equal(r.sessions.filter((s) => s.asks === 0).length, 1); // the script run: counted, nobody typed in it
  h.done();
});

test('Codex: typed lines only', async () => {
  const h = fakeHome(), item = (text, extra = {}) => ({ timestamp: T, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }], ...extra } });
  const meta = (p) => ({ timestamp: T, type: 'session_meta', payload: { id: p.id, cwd: '/nowhere/cal', source: 'vscode', originator: 'Codex Desktop', thread_source: 'user', ...p } });
  h.put('.codex/sessions/2026/12/01/rollout-1.jsonl', lines(meta({ id: 'c1' }), item('# AGENTS.md instructions\ninjected'), item('<environment_context>injected</environment_context>'), item('move the block to tuesday'),
    { timestamp: T, type: 'event_msg', payload: { type: 'user_message', message: 'move the block to tuesday' } }, item('<skill>\n<name>injected</name></skill>'), item('<subagent_notification>injected</subagent_notification>'), item('no the other column')));
  h.put('.codex/sessions/2026/12/01/rollout-2.jsonl', lines(meta({ id: 'c2', source: 'exec', originator: 'codex_exec' }), item('injected run by a script')));
  h.put('.codex/sessions/2026/12/01/rollout-3.jsonl', lines(meta({ id: 'c3', source: { subagent: {} }, thread_source: 'subagent' }), item('injected helper prompt')));
  const r = await scanLogs({ home: h.home });
  assert.deepEqual(r.asks.map((a) => a.text), ['move the block to tuesday', 'no the other column']);
  assert.equal(r.sessions.length, 2); // a helper thread is part of the chat that started it
  h.done();
});

test('Gemini and Antigravity: typed lines only', async () => {
  const h = fakeHome();
  h.put('.gemini/tmp/abc/chats/session-1.json', JSON.stringify({ sessionId: 'g1', startTime: T, messages: [{ id: '1', timestamp: T, type: 'user', content: 'name three risks' }, { id: '2', timestamp: T, type: 'gemini', content: 'injected answer' }, { id: '3', timestamp: T, type: 'user', content: [{ text: '<session_context>injected</session_context>' }] }] }));
  h.put('.gemini/tmp/abc/.project_root', '/nowhere/risks');
  h.put('.gemini/antigravity-cli/history.jsonl', lines({ display: 'draft the note', timestamp: +new Date(T), workspace: '/nowhere/notes', conversationId: 'x' }, { display: '/model', timestamp: +new Date(T), workspace: '/nowhere/notes', type: 'slash_command' }));
  const r = await scanLogs({ home: h.home });
  assert.deepEqual(r.asks.map((a) => `${a.project}: ${a.text}`).sort(), ['notes: draft the note', 'risks: name three risks']);
  h.done();
});

test('listing skips what is not a chat, and an empty home is fine', async () => {
  const h = fakeHome();
  assert.deepEqual((await scanLogs({ home: h.home })).asks, []);
  h.put('.claude/projects/p/a.jsonl', '{}'); h.put('.claude/projects/p/a/tool-results/b.jsonl', '{}'); h.put('.claude/projects/p/notes.txt', 'x');
  assert.equal(listLogs(h.home).length, 1);
  h.done();
});

test('the viewer reads what the AI said and the tools it called, redacted, never what the tools returned', async () => {
  const { weigh } = await import('../server/asks.mjs'), { listSessions, readSession } = await import('../server/sessions.mjs');
  const h = fakeHome(), later = (s) => new Date(Date.parse(T) + s * 1000).toISOString(), key = ['ghp_', 'abcdEFGH1234abcdEFGH5678'].join('');
  const ai = (s, content) => ({ type: 'assistant', timestamp: later(s), message: { role: 'assistant', content } });
  h.put('.claude/projects/-nowhere-shop/s1.jsonl', lines(
    user('1', 'set up the deploy'),
    ai(1, [{ type: 'text', text: `I will use ${key} from your notes.` }, { type: 'tool_use', name: 'Bash', input: { command: `curl -H "Authorization: token ${key}" x` } }]),
    user('2', [{ type: 'tool_result', tool_use_id: 't', content: 'the tool said private things' }], { timestamp: later(2) }),
    ai(3, [{ type: 'tool_use', name: 'Read', input: { file_path: '/nowhere/shop/deploy.yml' } }]),
    user('3', 'now check it', { timestamp: later(10) }),
    ai(11, [{ type: 'text', text: 'Checked.' }]),
  ));
  const r = await scanLogs({ home: h.home }); weigh(r.asks);
  const [s] = listSessions(r.asks).sessions, v = await readSession(r.asks, s.id), all = JSON.stringify(v);
  assert.deepEqual(v.turns.map((t) => [t.n, t.you, t.tools.map((x) => x.name)]), [[1, 'set up the deploy', ['Bash', 'Read']], [2, 'now check it', []]]);
  assert.equal(v.turns[1].ai, 'Checked.'); assert.equal(v.turns[0].tools[1].detail, '/nowhere/shop/deploy.yml');
  assert.ok(!all.includes(key.slice(4)), 'keys are taken out'); assert.ok(!all.includes('private things'), 'what a tool returned is never shown');
  assert.deepEqual(listSessions(r.asks, 'CHECK').sessions[0].hits, [{ turn: 2, text: 'now check it' }]);
  assert.equal(listSessions(r.asks, 'check deploy').sessions.length, 0, 'every word in one line');
  h.done();
});

test('the fact check sees how the turn ended, every later line, and the AI\'s last words; a cwd that is not text is skipped', async () => {
  const { weigh } = await import('../server/asks.mjs'), { recordsOf } = await import('../server/read.mjs');
  const h = fakeHome(), at = (m) => new Date(Date.now() - 864e5 + m * 60000).toISOString();
  const ai = (m, text) => ({ type: 'assistant', uuid: `a${m}`, sessionId: 's1', timestamp: at(m), message: { role: 'assistant', content: [{ type: 'text', text }] } });
  h.put('.claude/projects/-nowhere-shop/s1.jsonl', lines(
    user('1', 'make the bookings table by salon', { timestamp: at(1) }), ai(2, 'Starting on the table.'), ai(3, 'I tested it and fixed the totals. The table is done.'),
    user('2', 'thanks', { timestamp: at(4), cwd: 42 }), ai(5, 'Glad it helps.'),
    user('3', 'never mind the chart, scrap that', { timestamp: at(6), cwd: { not: 'text' } }), ai(7, 'Dropped the chart.'),
  ));
  const r = await scanLogs({ home: h.home }); weigh(r.asks);
  assert.equal(r.asks.length, 3, 'a cwd that is not text does not stop the reading');
  const a = r.asks[0], rec = await recordsOf({ quote: { t: a.t }, evidence: [{ quote: a.text, when: a.t, sessionId: a.sessionId }] }, { asks: r.asks });
  assert.match(rec.text, /the AI answered: "Starting on the table\."/); assert.match(rec.text, /ended that answer with: "I tested it and fixed the totals/);
  assert.match(rec.text, /never mind the chart, scrap that/); assert.match(rec.text, /last thing the AI said in chat 1: "Dropped the chart\."/);
  h.done();
});

test('the fact check reads every later typed line of a long chat, or none of it: a withdrawal in the middle is never cut out', async () => {
  const { weigh } = await import('../server/asks.mjs'), { recordsOf, factCheck } = await import('../server/read.mjs');
  const h = fakeHome(), at = (m) => new Date(Date.now() - 864e5 + m * 60000).toISOString();
  const chat = (n, size) => Array.from({ length: n }, (_, i) => user(String(i + 1), i === 0 ? 'make the bookings table by salon' : i === 40 ? 'actually never mind the bookings table, drop it' : `line ${i} ${'and more '.repeat(size)}`, { timestamp: at(i) }));
  h.put('.claude/projects/-nowhere-shop/s1.jsonl', lines(...chat(90, 2)));
  let r = await scanLogs({ home: h.home }); weigh(r.asks);
  const m = (a) => ({ quote: { t: a.t, text: a.text }, said: { title: 'x', why: 'y' }, deliverable: { kind: 'table' }, evidence: [{ quote: a.text, when: a.t, sessionId: a.sessionId }] });
  const rec = await recordsOf(m(r.asks[0]), { asks: r.asks });
  assert.equal(rec.tooLong, false); assert.match(rec.text, /never mind the bookings table, drop it/); assert.match(rec.text, /line 89 /);
  // The plan reads only the cited line and the two either side of it.
  const plan = await recordsOf(m(r.asks[0]), { asks: r.asks, narrow: true });
  assert.match(plan.text, /make the bookings table by salon/); assert.match(plan.text, /line 2 /); assert.doesNotMatch(plan.text, /line 3 |never mind|line 89 /);
  // Too long to read whole: not read in part, and kept off the board.
  h.put('.claude/projects/-nowhere-shop/s1.jsonl', lines(...chat(400, 30)));
  r = await scanLogs({ home: h.home }); weigh(r.asks);
  assert.equal((await recordsOf(m(r.asks[0]), { asks: r.asks })).tooLong, true);
  assert.deepEqual(await factCheck(m(r.asks[0]), { engine: 'nothing', cwd: h.home, cast: null, asks: r.asks, days: 30 }), { tooLong: true }, 'kept off the board, and the reading says why');
  h.done();
});

test('a withdrawal at the end of a long message reaches the fact check whole', async () => {
  const { weigh } = await import('../server/asks.mjs'), { recordsOf } = await import('../server/read.mjs');
  const h = fakeHome(), at = (m) => new Date(Date.now() - 864e5 + m * 60000).toISOString();
  h.put('.claude/projects/-nowhere-shop/s1.jsonl', lines(user('1', 'make the bookings table by salon', { timestamp: at(1) }), user('2', `${'here is what I think about the week. '.repeat(30)}so never mind the bookings table, drop it`, { timestamp: at(2) })));
  const r = await scanLogs({ home: h.home }); weigh(r.asks); const a = r.asks[0];
  const rec = await recordsOf({ quote: { t: a.t }, evidence: [{ quote: a.text, when: a.t, sessionId: a.sessionId }] }, { asks: r.asks });
  assert.match(rec.text, /so never mind the bookings table, drop it/);
  // Longer than what is kept of a typed message: the check is told the rest was not kept (check.md then holds the card back).
  h.put('.claude/projects/-nowhere-shop/s1.jsonl', lines(user('1', 'make the bookings table by salon', { timestamp: at(1) }), user('2', `${'here is what I think about the week. '.repeat(60)}so never mind the bookings table, drop it`, { timestamp: at(2) })));
  const r2 = await scanLogs({ home: h.home }); weigh(r2.asks); const b = r2.asks[0];
  assert.match((await recordsOf({ quote: { t: b.t }, evidence: [{ quote: b.text, when: b.t, sessionId: b.sessionId }] }, { asks: r2.asks })).text, /the rest was not kept/);
  h.done();
});
