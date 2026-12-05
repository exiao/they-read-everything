// Reads one log file at a time and sends back only what the person typed, already redacted.
// Logs run to gigabytes: look for a few byte patterns first, parse only the lines that hold them.
import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { typedText, typedParts, redact, squash, words } from './text.mjs';

const NL = 10, MAX_LINE = 2 * 1024 * 1024, HEAD = 256 * 1024, CHUNK = 8 * 1024 * 1024, KEEP = 1500;
const { cutoff = 0 } = workerData ?? {};

const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c) ? c.filter((p) => p && (p.type === 'text' || p.type === 'input_text') && typeof p.text === 'string').map((p) => p.text).join('\n') : '';
const iso = (t) => { const d = new Date(typeof t === 'number' && t < 1e11 ? t * 1000 : t); return Number.isNaN(+d) ? null : d.toISOString(); };

// Their own words, and beside them, kept apart, what they pasted. A message that is nothing but a paste is not something they said.
// `cut`: the typed text was longer than what is kept, so the fact check knows it cannot read all of it.
const entry = (raw) => { const { text, pasted } = typedParts(raw); if (!text) return null; const t = redact(text); return { text: t.slice(0, KEEP), ...(t.length > KEEP && { cut: true }), ...(pasted && { pasted: redact(pasted).slice(0, 400) }) }; };

/** Calls onLine(buffer) for each line that holds one of the needles. Lines over 2 MB are skipped. */
function eachLine(file, needles, onLine, onHead) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(CHUNK + MAX_LINE);
    let carry = 0, first = true, skipping = false;
    for (;;) {
      const n = fs.readSync(fd, buf, carry, first && onHead ? HEAD : CHUNK, null);
      const len = carry + n;
      if (first && onHead && onHead(buf.subarray(0, len)) === false) return;
      first = false;
      let end = n === 0 ? len : buf.lastIndexOf(NL, len - 1) + 1;
      if (len > 0 && end > 0) {
        let from = 0;
        if (skipping) { from = buf.indexOf(NL) + 1; skipping = false; }
        const region = buf.subarray(from, end);
        const starts = new Set();
        for (const needle of needles) {
          for (let at = region.indexOf(needle); at >= 0;) {
            const s = at === 0 ? 0 : region.lastIndexOf(NL, at) + 1;
            let e = region.indexOf(NL, at); if (e < 0) e = region.length;
            if (!starts.has(s)) { starts.add(s); if (e - s <= MAX_LINE) onLine(region.subarray(s, e)); }
            at = region.indexOf(needle, e);
          }
        }
      }
      if (n === 0) return;
      carry = len - end;
      if (carry > MAX_LINE) { carry = 0; skipping = true; } else buf.copy(buf, 0, end, len);
    }
  } finally { fs.closeSync(fd); }
}

const B = (s) => Buffer.from(s);
const TOOL_RESULT = B('"tool_use_id"'), CLAUDE = [B('"type":"user"'), B('"type": "user"'), B('"queued_command"')];
const CODEX = [B('"role":"user"'), B('"role": "user"'), B('"user_message"')];

function claude(file) {
  const out = { asks: [], cwd: null, sessionId: path.basename(file, '.jsonl'), at: null, own: false };
  const head = (b) => {
    const s = b.toString('utf8', 0, Math.min(b.length, HEAD));
    out.cwd = /"cwd":\s*"((?:[^"\\]|\\.)*)"/.exec(s)?.[1] ?? null;
    out.at = /"timestamp":\s*"([^"]+)"/.exec(s)?.[1] ?? null;
    // Started by a program (claude -p, the SDK): nobody typed in it.
    if (/"entrypoint":\s*"sdk/.test(s)) return false;
  };
  const seen = new Set();
  const add = (id, t, cwd, text) => {
    const at = iso(t), typed = at && +new Date(at) >= cutoff && !seen.has(id) && entry(text);
    if (!typed) return;
    if (id) seen.add(id);
    out.asks.push({ t: at, cwd: typeof cwd === 'string' && cwd ? cwd : out.cwd, uid: id, ...typed });
  };
  eachLine(file, CLAUDE, (line) => {
    if (line.includes(TOOL_RESULT)) return;
    let o; try { o = JSON.parse(line.toString('utf8')); } catch { return; }
    // Typed while the AI was still working: kept as an attachment, not a user line.
    if (o.type === 'attachment' && o.attachment?.type === 'queued_command') {
      const a = o.attachment;
      if (a.commandMode && a.commandMode !== 'prompt') return;
      if (a.isMeta || (a.origin && a.origin.kind !== 'human')) return;
      return add(a.source_uuid ?? o.uuid, a.timestamp ?? o.timestamp, o.cwd, textOf(a.prompt));
    }
    if (o.type !== 'user' || !o.message || o.isMeta || o.isSidechain || o.isCompactSummary || o.isVisibleInTranscriptOnly) return;
    if (o.origin ? o.origin.kind !== 'human' : (o.promptSource === 'system' || o.promptSource === 'sdk' || o.rowSource === 'harness' || (o.turnOrigin?.kind ?? o.turnOrigin) === 'host_synthetic')) return;
    if (Array.isArray(o.message.content) && o.message.content.some((p) => p?.type === 'tool_result')) return;
    add(o.uuid, o.timestamp, o.cwd, textOf(o.message.content));
  }, head);
  return out;
}

function codexLines(lines, out) {
  const seen = new Set();
  return (raw) => {
    let o; try { o = JSON.parse(raw); } catch { return; }
    const p = o.payload ?? o;
    let text, id = p.id;
    if (p.type === 'message' && p.role === 'user') text = textOf(p.content);
    else if (p.type === 'user_message') { text = p.message; id = null; } else return;
    const at = iso(p.internal_chat_message_metadata_passthrough?.create_time ?? o.timestamp) ?? out.at;
    const typed = typedText(text);
    if (!typed || !at || +new Date(at) < cutoff) return;
    // The same message can be logged twice, as an item and as an event.
    const key = `${typed.slice(0, 200)}|${Math.floor(+new Date(at) / 5000)}`, prev = `${typed.slice(0, 200)}|${Math.floor(+new Date(at) / 5000) - 1}`;
    if ((id && seen.has(id)) || seen.has(key) || seen.has(prev)) return;
    if (id) seen.add(id); seen.add(key);
    const e = entry(text); if (e) out.asks.push({ t: at, cwd: out.cwd, uid: id, ...e });
  };
}

function codexMeta(firstLine, out) {
  let m; try { m = JSON.parse(firstLine); } catch { return true; }
  const p = m.payload ?? m;
  out.cwd = typeof p.cwd === 'string' ? p.cwd : null; out.at = p.timestamp ?? m.timestamp ?? null; out.sessionId = p.id ?? p.session_id ?? out.sessionId;
  // "exec" is a program calling Codex; a thread spawned by another thread was not typed either.
  if (typeof p.source === 'object' || (p.thread_source && p.thread_source !== 'user')) { out.child = true; return false; }
  return !(p.source === 'exec' || p.originator === 'codex_exec');
}

async function codex(file) {
  const out = { asks: [], cwd: null, sessionId: path.basename(file).replace(/\.jsonl(?:\.zst)?$/, ''), at: null };
  if (file.endsWith('.zst')) {
    if (!zlib.createZstdDecompress) return { ...out, unread: true }; // needs Node 22.15
    let rest = '', first = true, on;
    const stream = fs.createReadStream(file).pipe(zlib.createZstdDecompress());
    for await (const chunk of stream) {
      rest += chunk.toString('latin1'); // latin1 keeps bytes whole across chunks
      let nl;
      while ((nl = rest.indexOf('\n')) >= 0) {
        const line = rest.slice(0, nl); rest = rest.slice(nl + 1);
        if (first) { first = false; if (!codexMeta(Buffer.from(line, 'latin1').toString('utf8'), out)) { stream.destroy(); return out; } on = codexLines(null, out); } else if (line.length < MAX_LINE && /"role":\s?"user"|"user_message"/.test(line)) on(Buffer.from(line, 'latin1').toString('utf8'));
      }
      if (rest.length > MAX_LINE * 2) rest = '';
    }
    return out;
  }
  const on = codexLines(null, out);
  eachLine(file, CODEX, (b) => on(b.toString('utf8')), (b) => { const nl = b.indexOf(NL); return codexMeta(b.toString('utf8', 0, nl < 0 ? b.length : nl), out); });
  return out;
}

function gemini(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const out = { asks: [], cwd: null, sessionId: path.basename(file).replace(/\.jsonl?$/, ''), at: null };
  if (path.basename(file) === 'history.jsonl') { // Antigravity: one line per thing typed
    for (const line of raw.split('\n')) {
      let o; try { o = JSON.parse(line); } catch { continue; }
      const at = iso(o.timestamp), typed = o.type === 'slash_command' ? null : entry(o.display);
      if (typed && at && +new Date(at) >= cutoff) out.asks.push({ t: at, cwd: typeof o.workspace === 'string' ? o.workspace.replace(/^file:\/\//, '') : null, sessionId: o.conversationId ?? `agy-${at.slice(0, 10)}`, ...typed });
    }
    return out;
  }
  const items = [];
  if (file.endsWith('.jsonl')) { for (const l of raw.split('\n')) { try { items.push(JSON.parse(l)); } catch { /* broken line */ } } } else { try { const o = JSON.parse(raw); out.sessionId = o.sessionId ?? out.sessionId; out.at = o.startTime; items.push(...(Array.isArray(o) ? o : o.messages ?? [])); } catch { /* broken file */ } }
  try { out.cwd = fs.readFileSync(path.join(path.dirname(file), '..', '.project_root'), 'utf8').trim(); } catch { /* older versions do not say */ }
  for (const m of items) {
    if (m.type !== 'user' && m.role !== 'user') continue;
    const c = m.content ?? m.parts;
    const at = iso(m.timestamp) ?? out.at, typed = entry(typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p?.text ?? '').join('\n') : m.message ?? '');
    if (typed && at && +new Date(at) >= cutoff) out.asks.push({ t: at, cwd: out.cwd, uid: m.id, ...typed });
  }
  return out;
}

/**
 * For the fact check: what the AI had said just before some of their messages, how it began and how it ended its answer
 * (up to `until`, their next message), the last thing it said in the whole chat, and whether a quote is really the AI's own
 * text that they pasted back. at: [{ t, until?, quote }] -> [{ said, next, end, final, echo }]
 */
const flatWords = (s) => ` ${words(s).join(' ')} `;
async function turns(engine, file, at) {
  const out = at.map(() => ({ said: '', next: '', end: '', echo: false })), quotes = at.map((a) => (words(a.quote).length >= 5 ? flatWords(a.quote) : null));
  let final = '';
  const said = (t, text) => {
    if (!t || !text?.trim()) return;
    final = text;
    const w = quotes.some(Boolean) ? flatWords(text) : '';
    at.forEach((a, i) => {
      if (t < a.t) { out[i].said = text; if (quotes[i] && w.includes(quotes[i])) out[i].echo = true; }
      else if (t > a.t && (!a.until || t < a.until)) { if (!out[i].next) out[i].next = text; else out[i].end = text; }
    });
  };
  const codexLine = (s) => { let o; try { o = JSON.parse(s); } catch { return; } const p = o.payload ?? o; if (p.type === 'message' && p.role === 'assistant') said(iso(o.timestamp), (p.content ?? []).map((c) => c.text ?? '').join('\n')); else if (p.type === 'agent_message' && p.message) said(iso(o.timestamp), p.message); };
  if (engine === 'claude') eachLine(file, [B('"type":"assistant"'), B('"type": "assistant"')], (l) => { if (!l.includes('"text"')) return; let o; try { o = JSON.parse(l.toString('utf8')); } catch { return; } if (o.type === 'assistant' && !o.isSidechain) said(iso(o.timestamp), textOf(o.message?.content)); });
  else if (engine === 'codex' && !file.endsWith('.zst')) eachLine(file, [B('"role":"assistant"'), B('"role": "assistant"'), B('"agent_message"')], (l) => codexLine(l.toString('utf8')));
  else if (engine === 'codex' && zlib.createZstdDecompress) { let rest = ''; for await (const c of fs.createReadStream(file).pipe(zlib.createZstdDecompress())) { rest += c.toString('latin1'); const l = rest.split('\n'); rest = l.pop(); for (const x of l) if (/"role":\s?"assistant"|"agent_message"/.test(x)) codexLine(Buffer.from(x, 'latin1').toString('utf8')); } }
  else if (engine === 'gemini' && !file.endsWith('history.jsonl')) { // Antigravity's history holds only what was typed
    const raw = fs.readFileSync(file, 'utf8'); let items = [];
    if (file.endsWith('.jsonl')) { for (const l of raw.split('\n')) { try { items.push(JSON.parse(l)); } catch { /* broken line */ } } } else { try { const o = JSON.parse(raw); items = Array.isArray(o) ? o : o.messages ?? []; } catch { /* broken file */ } }
    for (const m of items) { if (!['gemini', 'model', 'assistant'].includes(m?.type ?? m?.role)) continue; const c = m.content ?? m.parts; said(iso(m.timestamp), typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p?.text ?? '').join('\n') : ''); }
  }
  // The end of what it said before is where the question or the offer was; the start of what came after is the answer,
  // and the end of that answer is where it says whether it worked.
  const head = (x, n) => { const s = squash(redact(x)); return s.length > n ? `${s.slice(0, n)}\u2026` : s; }, tail = (x, n) => { const s = squash(redact(x)); return s.length > n ? `\u2026${s.slice(-n)}` : s; };
  return out.map((o) => ({ echo: o.echo, said: tail(o.said, 420), next: head(o.next, 420), end: tail(o.end, 600), final: tail(final, 600) }));
}

/**
 * For the viewer: what the AI said and which tools it called in one chat, in order, redacted. Tool results are never read.
 * -> [{ t, text } | { t, tool, detail }]
 */
const DETAIL = ['file_path', 'path', 'command', 'cmd', 'pattern', 'query', 'url', 'description', 'prompt', 'skill'];
const detailOf = (input) => {
  let v = input; if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* a plain string */ } }
  const patched = typeof v === 'string' && [...v.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)].map((m) => m[1].trim());
  if (patched?.length) v = patched.join(', ');
  if (v && typeof v === 'object') { const k = DETAIL.find((x) => v[x] != null); v = k ? v[k] : ''; }
  return squash(redact(Array.isArray(v) ? v.join(' ') : String(v ?? '').split('\n').find((l) => l.trim()) ?? '')).slice(0, 120);
};
async function steps(engine, file) {
  const out = [], text = (t, s) => { const x = redact(String(s ?? '')).trim(); if (t && x) out.push({ t, text: x.slice(0, 4000) }); }, tool = (t, name, input) => { if (t && name) out.push({ t, tool: String(name).slice(0, 40), detail: detailOf(input) }); };
  if (engine === 'claude') {
    eachLine(file, [B('"type":"assistant"'), B('"type": "assistant"')], (l) => {
      let o; try { o = JSON.parse(l.toString('utf8')); } catch { return; }
      if (o.type !== 'assistant' || o.isSidechain) return;
      const t = iso(o.timestamp);
      for (const c of Array.isArray(o.message?.content) ? o.message.content : []) { if (c?.type === 'text') text(t, c.text); else if (c?.type === 'tool_use') tool(t, c.name, c.input); }
    });
  } else if (engine === 'codex') {
    const seen = new Set();
    const on = (s) => {
      let o; try { o = JSON.parse(s); } catch { return; }
      const p = o.payload ?? o, t = iso(o.timestamp);
      if (p.type === 'message' && p.role === 'assistant') { const x = (Array.isArray(p.content) ? p.content : []).map((c) => (typeof c?.text === 'string' ? c.text : '')).join('\n'); if (!seen.has(x)) { seen.add(x); text(t, x); } }
      else if (p.type === 'agent_message' && p.message && !seen.has(p.message)) { seen.add(p.message); text(t, p.message); }
      else if (p.type === 'function_call' || p.type === 'custom_tool_call') tool(t, p.name, p.arguments ?? p.input);
      else if (p.type === 'local_shell_call') tool(t, 'shell', p.action?.command);
    };
    const want = /"role":\s?"assistant"|"agent_message"|"function_call"|"custom_tool_call"|"local_shell_call"/;
    if (!file.endsWith('.zst')) eachLine(file, [B('"role":"assistant"'), B('"role": "assistant"'), B('"agent_message"'), B('"function_call"'), B('"custom_tool_call"'), B('"local_shell_call"')], (l) => { if (want.test(l.toString('latin1', 0, 400))) on(l.toString('utf8')); });
    else if (zlib.createZstdDecompress) { let rest = ''; for await (const c of fs.createReadStream(file).pipe(zlib.createZstdDecompress())) { rest += c.toString('latin1'); const l = rest.split('\n'); rest = l.pop(); for (const x of l) if (x.length < MAX_LINE && want.test(x)) on(Buffer.from(x, 'latin1').toString('utf8')); } }
  } else if (!file.endsWith('history.jsonl')) { // Antigravity's history holds only what was typed
    const raw = fs.readFileSync(file, 'utf8'); let items = [];
    if (file.endsWith('.jsonl')) { for (const l of raw.split('\n')) { try { items.push(JSON.parse(l)); } catch { /* broken line */ } } } else { try { const o = JSON.parse(raw); items = Array.isArray(o) ? o : o.messages ?? []; } catch { /* broken file */ } }
    for (const m of items) {
      if (!['gemini', 'model', 'assistant'].includes(m.type ?? m.role)) continue;
      const t = iso(m.timestamp), c = m.content ?? m.parts;
      text(t, typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p?.text ?? '').join('\n') : '');
      for (const call of Array.isArray(m.toolCalls) ? m.toolCalls : []) tool(t, call.name ?? call.displayName, call.args);
    }
  }
  return out.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
}

export const readers = { claude, codex, gemini };
parentPort?.on('message', async ({ i, engine, file, at, session }) => {
  if (session) return parentPort.postMessage({ steps: await steps(engine, file).catch(() => null) });
  if (at) return parentPort.postMessage({ turns: await turns(engine, file, at).catch(() => []) });
  let r; try { r = await readers[engine](file); } catch { r = { asks: [], failed: true }; }
  parentPort.postMessage({ i, ...r });
});
