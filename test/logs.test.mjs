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
