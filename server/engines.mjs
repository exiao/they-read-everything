// One adapter per coding agent. The player's own sign-in does the work; this file decides what it may touch.
//   run({ id, system, prompt, cwd, tools: 'none' | 'make', readDirs, job: 'talk' | 'read' | 'make', onText, onTool, onBytes, signal, timeoutMs })
//   -> { text, delivered }   delivered 'files' = it wrote in cwd, 'text' = the file is inside the answer
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LABEL = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini' };
const SIGN_IN = { claude: 'claude', codex: 'codex login', gemini: 'agy' };

const DIRS = [...(process.env.PATH ?? '').split(path.delimiter), path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), '.claude/local'), '/opt/homebrew/bin', '/usr/local/bin'];
const exts = process.platform === 'win32' ? ['.cmd', '.exe', ''] : [''];
export function which(name) { for (const d of DIRS) for (const e of exts) { const p = path.join(d, name + e); try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile()) return p; } catch { /* next */ } } return null; }

/** A child gets only what it needs to run and to find its own sign-in, never the other keys in the player's shell. */
const BASIC = /^(?:HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TZ|TERM|TMPDIR|TEMP|TMP|XDG_\w+|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES(?:\(X86\))?|HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_(?:FILE|DIR)|CLAUDE_CONFIG_DIR|CODEX_HOME)$/i;
const OWN = { claude: /^ANTHROPIC_(?:API_KEY|AUTH_TOKEN|BASE_URL)$/, codex: /^(?:OPENAI|CODEX)_API_KEY$/, gemini: /^(?:GEMINI|GOOGLE)_API_KEY$/ };
export function cleanEnv(env = process.env, id = null) {
  const out = {};
  for (const [k, v] of Object.entries(env)) if (BASIC.test(k) || OWN[id]?.test(k)) out[k] = v;
  out.PATH = [...new Set(DIRS)].filter(Boolean).join(path.delimiter);
  return out;
}
/** The agent this game was started from, if any: that is the one the player is in right now. */
export const startedFrom = (env = process.env) => env.CLAUDECODE ? 'claude' : env.CODEX_THREAD_ID || env.CODEX_SANDBOX ? 'codex' : env.GEMINI_CLI || env.ANTIGRAVITY_CONVERSATION_ID ? 'gemini' : null;

const live = new Set();
/** Own process group, so that stopping it stops whatever it started too. */
export function startProcess(cmd, args, opts = {}) {
  const p = spawn(cmd, args, { ...opts, detached: process.platform !== 'win32' });
  live.add(p);
  const gone = () => { live.delete(p); };
  p.once('exit', gone); p.once('error', gone);
  return p;
}
const signalGroup = (p, sig) => { try { process.kill(-p.pid, sig); return true; } catch { try { return p.kill(sig); } catch { return false; } } };
export function killGroup(p, graceMs = 1500) {
  if (!p.pid) return;
  signalGroup(p, 'SIGTERM');
  setTimeout(() => signalGroup(p, 'SIGKILL'), graceMs).unref(); // the group can outlive its leader
}
export function killAll() { for (const p of live) signalGroup(p, 'SIGKILL'); }

export class EngineError extends Error {
  constructor(code, message, engine) { super(message); this.code = code; this.engine = engine; if (code === 'signin' || code === 'missing') this.run = SIGN_IN[engine]; }
  toJSON() { return { code: this.code, message: this.message, engine: this.engine, run: this.run }; }
}
export function explain(engine, raw) {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  const label = LABEL[engine];
  if (/log ?in\b|logged out|sign(?:ed)?[ -]?in|unauthori[sz]ed|\b401\b|invalid (?:api key|authentication)|credentials?|authenticat/i.test(s)) return new EngineError('signin', `${label} is not signed in.`, engine);
  if (/usage limit|rate.?limit|\b429\b|quota|hit your limit|out of credits|overloaded|\b529\b/i.test(s)) return new EngineError('limit', `${label} says you have used up your limit for now.`, engine);
  return new EngineError('failed', s ? `${label} stopped: ${s.slice(0, 160)}` : `${label} stopped without an answer.`, engine);
}

const CLAUDE_MODEL = { talk: 'sonnet', read: 'sonnet', make: 'opus' };
// Opus at low effort made pages, worlds, games and films as good as at medium, in three quarters of the time.
const EFFORT = { talk: 'low', read: 'low', make: 'low' };
const SECRET_FILES = ['.env*', '*.pem', '*.key', '*.p12', '*.pfx', 'id_rsa*', 'id_ed25519*', '*credential*', '*secret*', '.npmrc', '.netrc', '.git/config', '*.keystore', 'service-account*.json'];

const abs = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

const ADAPTERS = {
  claude: {
    bin: () => which('claude'),
    folders: true,
    start({ job, systemFile, prompt, cwd, tools, readDirs }) {
      const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--system-prompt-file', systemFile, '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--model', CLAUDE_MODEL[job], '--effort', EFFORT[job]];
      if (tools === 'make') {
        // Writes: the work folder only. Reads: the work folder and, if the player said yes, one project folder. Everything else is refused (checked by hand against 2.1.337).
        const dirs = readDirs.flatMap((d) => [...new Set([path.resolve(d), abs(d)])]);
        const deny = [...SECRET_FILES.map((f) => `Read(//**/${f})`), ...dirs.flatMap((d) => [`Edit(/${d}/**)`, `Write(/${d}/**)`])];
        args.push('--tools', 'Read,Write,Edit,Glob,Grep', '--permission-mode', 'acceptEdits', '--settings', JSON.stringify({ permissions: { deny } }));
        if (dirs.length) args.push('--add-dir', ...dirs);
      } else args.push('--tools', '');
      return { cmd: this.bin(), args, input: prompt, cwd };
    },
    read(o, s, on) {
      if (o.type === 'stream_event') {
        const e = o.event;
        if (e.type === 'content_block_start') { s.tool = { name: e.content_block?.name, json: '' }; if (e.content_block?.type === 'text' && s.text) { s.text += '\n'; on.text('\n'); } }
        else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') { s.text += e.delta.text; on.text(e.delta.text); }
        else if (e.type === 'content_block_delta' && e.delta.type === 'thinking_delta') on.think(e.delta.estimated_tokens ?? 0);
        else if (e.type === 'content_block_delta' && e.delta.type === 'input_json_delta') { s.tool.json += e.delta.partial_json; if (s.tool.name === 'Write' || s.tool.name === 'Edit') on.bytes(s.tool.json); }
      } else if (o.type === 'assistant') {
        for (const c of o.message?.content ?? []) {
          if (c.type === 'text') on.said(c.text);
          if (c.type === 'tool_use') on.tool({ name: c.name, file: c.input?.file_path ?? c.input?.path ?? c.input?.pattern });
        }
      } else if (o.type === 'result') { s.done = true; s.final = o.result ?? ''; if (o.is_error) s.error = o.result || o.subtype || 'error'; }
    },
  },
  codex: {
    bin: () => which('codex'),
    folders: true,
    start({ job, system, prompt, cwd, tools, readDirs }) {
      const extra = ['--disable', 'apps', '--disable', 'plugins', '--disable', 'skill_search', '--disable', 'multi_agent', '--disable', 'memories', '--disable', 'browser_use', '--disable', 'computer_use', '--disable', 'image_generation'];
      const args = ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '-C', cwd, '-c', `model_reasoning_effort="${EFFORT[job]}"`, '-c', 'web_search="disabled"', '-c', 'shell_environment_policy.inherit="core"', ...extra];
      if (tools === 'make') {
        // "-s workspace-write" lets the shell read the whole disk, so this uses a permission profile instead:
        // write the work folder, read system basics and one allowed project folder, no network, no secrets files.
        const fsRules = { ':minimal': 'read', ':project_roots': { '.': 'write' } };
        for (const d of new Set(['/tmp', '/private/tmp', os.tmpdir(), abs(os.tmpdir())])) if (!abs(cwd).startsWith(abs(d) + path.sep)) fsRules[d] = 'none'; // other programs keep private files there
        for (const d of readDirs.map(abs)) { fsRules[d] = 'read'; for (const f of SECRET_FILES) fsRules[`${d}/**/${f}`] = 'none'; }
        const toml = (v) => typeof v === 'string' ? JSON.stringify(v) : `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}=${toml(x)}`).join(',')}}`;
        args.push('-c', 'default_permissions="team"', '-c', `permissions.team.filesystem=${toml(fsRules)}`);
      } else args.push('-s', 'read-only', '--disable', 'shell_tool', '--disable', 'unified_exec');
      return { cmd: this.bin(), args: [...args, '-'], input: `${system}\n\n${prompt}`, cwd };
    },
    read(o, s, on) {
      const it = o.item;
      if (o.type === 'item.completed' && it?.type === 'agent_message') { if (s.text) on.text('\n'); s.text += (s.text ? '\n' : '') + it.text; s.final = it.text; on.text(it.text); on.said(it.text); }
      else if (o.type === 'item.started' && it?.type === 'command_execution') on.tool({ name: 'Read', file: null });
      else if (it?.type === 'file_change') on.tool({ name: 'Write', file: it.changes?.[0]?.path });
      else if (o.type === 'turn.completed') s.done = true;
      else if (o.type === 'turn.failed') s.error = o.error?.message ?? 'failed';
      else if (o.type === 'error' && !/reconnect|retry/i.test(o.message ?? '')) s.warn = o.message;
    },
  },
  gemini: {
    bin: () => which('agy') ?? which('gemini'),
    // Its file rules can be refused but not narrowed to one folder in print mode, so it gets no folder at all:
    // every tool is denied and the finished file comes back as text. Web search has no deny rule; a search ends the run.
    folders: false,
    // Talk needs the quickest model this sign-in has; everything else uses the player's own default.
    async prepare() { this.quick ??= await new Promise((r) => execFile(this.bin(), ['models'], { timeout: 8000, env: cleanEnv() }, (e, out) => r(e ? '' : ['carbon-low', 'flash-low', 'hydrogen-medium', 'neon-low'].map((n) => new RegExp(`^gemini-\\S*${n}\\b`, 'm').exec(out)?.[0]).find(Boolean) ?? ''))); },
    start({ job, system, prompt, cwd }) {
      const bin = this.bin(), all = `${system}\n\nAnswer directly. Do not use any tools.\n\n${prompt}`;
      if (/agy(?:\.\w+)?$/.test(bin)) {
        const deny = ['read_file(*)', 'write_file(*)', 'command(*)', 'unsandboxed(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)', 'search_web(*)'];
        return { cmd: bin, args: ['--output-format', 'stream-json', '--input-format', 'stream-json', '--sandbox', '--disable-slash-commands', '--settings', JSON.stringify({ permissions: { deny } }), ...(job === 'talk' && this.quick ? ['--model', this.quick] : ['--effort', EFFORT[job]]), '-p', ''], input: `${JSON.stringify({ event: 'user', message: { role: 'user', content: all } })}\n`, cwd };
      }
      // The older Gemini CLI: without a person to approve, it may only read its own working folder, which is empty here.
      return { cmd: bin, args: ['-p', '', '-o', 'text', '-e', 'none'], input: all, cwd, plain: true };
    },
    read(o, s, on) {
      const u = o.step_update;
      if (u?.text_delta) { s.text += u.text_delta; on.text(u.text_delta); }
      else if (u?.step_type === 'tool' && /search_web|read_url|browser/.test(u.tool_name ?? '')) { s.error = 'it tried to use the web'; on.abort(); }
      else if (o.event === 'result') { s.done = true; s.final = o.result?.response ?? ''; if (!s.text) { s.text = s.final; on.text(s.final); } if (o.result?.status !== 'SUCCESS') s.error = o.result?.error || o.result?.status; }
    },
  },
};

export const warmUp = (id) => { if (ADAPTERS[id]?.bin()) ADAPTERS[id].prepare?.(); };
export const canReadFolders = (id) => !!ADAPTERS[id]?.folders;

export async function run({ id, job = 'talk', system, prompt, cwd, tools = 'none', readDirs = [], onText = () => {}, onSaid = () => {}, onTool = () => {}, onBytes = () => {}, onThink = () => {}, signal, timeoutMs = 120000 }) {
  const a = ADAPTERS[id];
  if (!a?.bin()) throw new EngineError('missing', `${LABEL[id] ?? id} is not on this computer.`, id);
  if (signal?.aborted) throw new EngineError('stopped', 'Stopped.', id);
  await a.prepare?.();
  return new Promise((resolve, reject) => {
    // Anyone on this computer can list command lines, so nothing personal goes into one: prompts go through stdin and a private file.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ambition-team-')), systemFile = path.join(tmp, 'system.md');
    fs.writeFileSync(systemFile, system, { mode: 0o600 });
    const { cmd, args, input, cwd: dir, plain } = a.start({ job, systemFile, system, prompt, cwd, tools, readDirs: a.folders ? readDirs : [] });
    const p = startProcess(cmd, args, { cwd: dir, env: cleanEnv(process.env, id), stdio: ['pipe', 'pipe', 'pipe'] });
    const s = { text: '', final: '', error: null, done: false };
    let buf = '', err = '', ended = false, why = null;
    const end = (fn, v) => { if (ended) return; ended = true; clearTimeout(timer); fs.rmSync(tmp, { recursive: true, force: true }); signal?.removeEventListener('abort', stop); fn(v); };
    const stop = () => { why = new EngineError('stopped', 'Stopped.', id); killGroup(p); };
    const timer = setTimeout(() => { why = new EngineError('timeout', `${LABEL[id]} took too long.`, id); killGroup(p); }, timeoutMs);
    signal?.addEventListener('abort', stop);
    const on = { text: onText, said: onSaid, tool: onTool, bytes: onBytes, think: onThink, abort: () => killGroup(p) };
    p.stdin.on('error', () => {}); p.stdin.end(input);
    p.stdout.setEncoding('utf8').on('data', (d) => {
      if (plain) { s.text += d; onText(d); return; }
      buf += d; let nl;
      while ((nl = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, nl); buf = buf.slice(nl + 1); if (line[0] !== '{') continue; let o; try { o = JSON.parse(line); } catch { continue; } try { a.read(o, s, on); } catch (e) { s.error ??= e.message; } }
    });
    p.stderr.setEncoding('utf8').on('data', (d) => { err = (err + d).slice(-3000); });
    p.on('error', (e) => end(reject, explain(id, e.message)));
    p.on('close', (code) => {
      if (why) return end(reject, why);
      if (s.error) return end(reject, explain(id, s.error));
      if ((code !== 0 && !s.done) || (!s.text && !s.final && tools === 'none')) return end(reject, code === null ? new EngineError('failed', `${LABEL[id]} was closed before it finished.`, id) : explain(id, s.warn || err || `exit ${code}`));
      end(resolve, { text: s.text || s.final, final: s.final || s.text, delivered: a.folders ? 'files' : 'text' });
    });
  });
}

const version = (bin) => new Promise((r) => execFile(bin, ['--version'], { timeout: 5000, env: cleanEnv() }, (e, out) => r(e ? null : /\d+\.\d+[\w.-]*/.exec(out)?.[0] ?? null)));

/** Installed engines, and how much the player really uses each (by listing chat files). */
export async function detect(files, versions = new Map()) {
  const total = files.length || 1;
  return Promise.all(Object.keys(ADAPTERS).map(async (id) => {
    const bin = ADAPTERS[id].bin(), mine = files.filter((f) => f.engine === id);
    if (bin && !versions.has(id)) versions.set(id, await version(bin));
    const last = mine.reduce((m, f) => Math.max(m, f.mtime), 0);
    return { id, label: LABEL[id], installed: !!bin, version: versions.get(id) ?? null, sessions: mine.length, lastUsed: last ? new Date(last).toISOString() : null, share: Math.round((mine.length / total) * 100) / 100 };
  }));
}
export function chooseEngine(engines, saved, from = startedFrom()) {
  const ok = engines.filter((e) => e.installed);
  return (ok.find((e) => e.id === saved) ?? ok.find((e) => e.id === from) ?? [...ok].sort((a, b) => b.sessions - a.sessions)[0])?.id ?? null;
}
